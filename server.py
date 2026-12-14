#!/usr/bin/env python3
"""HITAROUND HTTP + RFC 6455 WebSocket Multiplayer Server (Zero external deps)."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import json
import mimetypes
import os
import random
import string
import struct
import time
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urlparse

BASE_DIR = Path(__file__).resolve().parent
PUBLIC_DIR = BASE_DIR / "public"
DATA_DIR = BASE_DIR / "data"
LEADERBOARD_PATH = DATA_DIR / "leaderboard.json"

WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"
ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
MAX_FRAME_SIZE = 1024 * 1024  # 1 MB safety limit

mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("application/json", ".json")


class ClientConn:
    """Represents a connected WebSocket player."""

    def __init__(self, player_id: str, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        self.id = player_id
        self.reader = reader
        self.writer = writer
        self.name = f"Oyuncu-{player_id[:4]}"
        self.level = 1
        self.loadout: dict[str, Any] = {}
        self.room_code: str | None = None
        self.slot_index: int | None = None
        self.in_queue = False
        self.closed = False
        self.write_lock = asyncio.Lock()


class GameServer:
    """Manages HTTP static serving, REST endpoints, rooms, and global matchmaking."""

    def __init__(self, public_dir: Path = PUBLIC_DIR, data_dir: Path = DATA_DIR) -> None:
        self.public_dir = public_dir.resolve()
        self.data_dir = data_dir.resolve()
        self.leaderboard_path = self.data_dir / "leaderboard.json"
        self.clients: dict[str, ClientConn] = {}
        self.rooms: dict[str, dict[str, Any]] = {}
        self.queue: list[str] = []
        self.queue_stage_pref: int = 0
        self.queue_timer_task: asyncio.Task[None] | None = None
        self.queue_deadline: float | None = None
        self.data_dir.mkdir(parents=True, exist_ok=True)
        if not self.leaderboard_path.exists():
            self._save_leaderboard([])

    def _load_leaderboard(self) -> list[dict[str, Any]]:
        try:
            raw = self.leaderboard_path.read_text(encoding="utf-8")
            data = json.loads(raw)
            if isinstance(data, list):
                return data
        except Exception:
            pass
        return []

    def _save_leaderboard(self, entries: list[dict[str, Any]]) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.leaderboard_path.write_text(json.dumps(entries, ensure_ascii=False, indent=2), encoding="utf-8")

    def upsert_leaderboard(self, payload: dict[str, Any]) -> list[dict[str, Any]]:
        name = str(payload.get("name", "Oyuncu")).strip()[:20] or "Oyuncu"
        level = max(1, min(999, int(payload.get("level", 1))))
        wins = max(0, min(999999, int(payload.get("wins", 0))))
        kills = max(0, min(999999, int(payload.get("kills", 0))))
        max_stage = max(1, min(14, int(payload.get("maxStage", 1))))

        entries = self._load_leaderboard()
        existing = next((e for e in entries if e.get("name", "").lower() == name.lower()), None)
        if existing:
            existing["name"] = name
            existing["level"] = max(int(existing.get("level", 1)), level)
            existing["wins"] = max(int(existing.get("wins", 0)), wins)
            existing["kills"] = max(int(existing.get("kills", 0)), kills)
            existing["maxStage"] = max(int(existing.get("maxStage", 1)), max_stage)
            existing["updatedAt"] = int(time.time())
        else:
            entries.append(
                {
                    "name": name,
                    "level": level,
                    "wins": wins,
                    "kills": kills,
                    "maxStage": max_stage,
                    "updatedAt": int(time.time()),
                }
            )
        entries.sort(key=lambda e: (e.get("wins", 0), e.get("level", 1), e.get("kills", 0)), reverse=True)
        entries = entries[:25]
        self._save_leaderboard(entries)
        return entries

    async def send_ws(self, client: ClientConn, payload: dict[str, Any]) -> None:
        if client.closed:
            return
        data = json.dumps(payload, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
        frame = encode_ws_frame(0x1, data)
        async with client.write_lock:
            if client.closed:
                return
            try:
                client.writer.write(frame)
                await client.writer.drain()
            except Exception:
                client.closed = True

    async def broadcast_all(self, payload: dict[str, Any]) -> None:
        tasks = [self.send_ws(c, payload) for c in list(self.clients.values()) if not c.closed]
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    async def broadcast_online_count(self) -> None:
        await self.broadcast_all({"type": "online_count", "onlineCount": len(self.clients)})

    def _gen_id(self, length: int = 8) -> str:
        return "".join(random.choices(string.ascii_lowercase + string.digits, k=length))

    def _gen_room_code(self) -> str:
        for _ in range(50):
            code = "".join(random.choices(ROOM_ALPHABET, k=4))
            if code not in self.rooms:
                return code
        return "".join(random.choices(ROOM_ALPHABET, k=6))

    def _default_slots(self, host_client: ClientConn) -> list[dict[str, Any]]:
        return [
            {
                "slotIndex": 0,
                "team": 0,
                "mode": "human",
                "playerId": host_client.id,
                "name": host_client.name,
                "level": host_client.level,
                "loadout": host_client.loadout,
                "aiDiff": "medium",
            },
            {
                "slotIndex": 1,
                "team": 0,
                "mode": "ai",
                "playerId": None,
                "name": "AI Müttefik",
                "level": 1,
                "loadout": {},
                "aiDiff": "medium",
            },
            {
                "slotIndex": 2,
                "team": 1,
                "mode": "ai",
                "playerId": None,
                "name": "AI Rakip 1",
                "level": 1,
                "loadout": {},
                "aiDiff": "medium",
            },
            {
                "slotIndex": 3,
                "team": 1,
                "mode": "ai",
                "playerId": None,
                "name": "AI Rakip 2",
                "level": 1,
                "loadout": {},
                "aiDiff": "medium",
            },
        ]

    def _serialize_room(self, room: dict[str, Any]) -> dict[str, Any]:
        return {
            "code": room["code"],
            "hostId": room["hostId"],
            "stageIndex": room["stageIndex"],
            "aiDifficulty": room["aiDifficulty"],
            "status": room["status"],
            "slots": room["slots"],
        }

    async def broadcast_room(self, room: dict[str, Any], payload: dict[str, Any], exclude_id: str | None = None) -> None:
        tasks = []
        for slot in room["slots"]:
            pid = slot.get("playerId")
            if pid and pid != exclude_id and pid in self.clients:
                tasks.append(self.send_ws(self.clients[pid], payload))
        if tasks:
            await asyncio.gather(*tasks, return_exceptions=True)

    async def remove_from_queue(self, client: ClientConn) -> None:
        if client.id in self.queue:
            self.queue.remove(client.id)
        client.in_queue = False
        if not self.queue and self.queue_timer_task and not self.queue_timer_task.done():
            self.queue_timer_task.cancel()
            self.queue_timer_task = None
            self.queue_deadline = None

    async def leave_room(self, client: ClientConn) -> None:
        code = client.room_code
        if not code or code not in self.rooms:
            client.room_code = None
            client.slot_index = None
            return

        room = self.rooms[code]
        for slot in room["slots"]:
            if slot.get("playerId") == client.id:
                slot["mode"] = "open" if room["status"] == "lobby" else "ai"
                slot["playerId"] = None
                slot["name"] = "Açık Yer" if slot["mode"] == "open" else f"AI Bot {slot['slotIndex'] + 1}"
                slot["loadout"] = {}

        client.room_code = None
        client.slot_index = None

        human_slots = [s for s in room["slots"] if s.get("playerId") and s["playerId"] in self.clients]
        if not human_slots:
            self.rooms.pop(code, None)
            return

        if room["hostId"] == client.id:
            room["hostId"] = human_slots[0]["playerId"]

        await self.broadcast_room(room, {"type": "room_state", "room": self._serialize_room(room)})

    async def handle_quickmatch(self, client: ClientConn, msg: dict[str, Any]) -> None:
        await self.leave_room(client)
        self._update_client_profile(client, msg)
        stage_pref = max(0, min(13, int(msg.get("stagePref", 0))))
        self.queue_stage_pref = stage_pref

        if client.id not in self.queue:
            self.queue.append(client.id)
        client.in_queue = True

        # Clean dead clients from queue
        self.queue = [pid for pid in self.queue if pid in self.clients and not self.clients[pid].closed]

        if len(self.queue) >= 4:
            await self._launch_quickmatch_room()
            return

        if self.queue_deadline is None or self.queue_timer_task is None or self.queue_timer_task.done():
            self.queue_deadline = time.time() + 5.0
            self.queue_timer_task = asyncio.create_task(self._quickmatch_countdown())

        await self._broadcast_queue_status()

    async def _broadcast_queue_status(self) -> None:
        rem = max(0.0, (self.queue_deadline or time.time()) - time.time())
        payload = {
            "type": "queue_status",
            "count": len(self.queue),
            "needed": 4,
            "secondsRemaining": round(rem, 1),
        }
        for pid in list(self.queue):
            c = self.clients.get(pid)
            if c and not c.closed:
                await self.send_ws(c, payload)

    async def _quickmatch_countdown(self) -> None:
        try:
            while self.queue and time.time() < (self.queue_deadline or 0):
                await self._broadcast_queue_status()
                await asyncio.sleep(1.0)
            if self.queue:
                await self._launch_quickmatch_room()
        except asyncio.CancelledError:
            pass

    async def _launch_quickmatch_room(self) -> None:
        batch_ids = [pid for pid in self.queue[:4] if pid in self.clients and not self.clients[pid].closed]
        self.queue = [pid for pid in self.queue if pid not in batch_ids]
        if self.queue_timer_task and not self.queue_timer_task.done():
            self.queue_timer_task.cancel()
        self.queue_timer_task = None
        self.queue_deadline = None

        if not batch_ids:
            return

        code = self._gen_room_code()
        host_client = self.clients[batch_ids[0]]
        slots = self._default_slots(host_client)

        # Balance humans across Team 0 and Team 1: [0, 2, 1, 3]
        assignment_order = [0, 2, 1, 3]
        for idx, pid in enumerate(batch_ids):
            c = self.clients[pid]
            c.in_queue = False
            s_idx = assignment_order[idx]
            slots[s_idx]["mode"] = "human"
            slots[s_idx]["playerId"] = c.id
            slots[s_idx]["name"] = c.name
            slots[s_idx]["level"] = c.level
            slots[s_idx]["loadout"] = c.loadout
            c.room_code = code
            c.slot_index = s_idx

        room = {
            "code": code,
            "hostId": host_client.id,
            "stageIndex": self.queue_stage_pref,
            "aiDifficulty": "medium",
            "status": "playing",
            "slots": slots,
        }
        self.rooms[code] = room
        await self.broadcast_room(
            room,
            {
                "type": "match_start",
                "room": self._serialize_room(room),
                "seed": random.randint(1, 999999),
            },
        )

    def _update_client_profile(self, client: ClientConn, msg: dict[str, Any]) -> None:
        if "name" in msg:
            name = str(msg["name"]).strip()[:20]
            if name:
                client.name = name
        if "level" in msg:
            try:
                client.level = max(1, min(999, int(msg["level"])))
            except Exception:
                pass
        if isinstance(msg.get("loadout"), dict):
            client.loadout = msg["loadout"]

    async def handle_message(self, client: ClientConn, raw_text: str) -> None:
        try:
            msg = json.loads(raw_text)
        except Exception:
            await self.send_ws(client, {"type": "error", "message": "Invalid JSON"})
            return

        if not isinstance(msg, dict):
            return
        mtype = msg.get("type")

        if mtype == "hello":
            self._update_client_profile(client, msg)
            await self.send_ws(
                client,
                {
                    "type": "welcome",
                    "playerId": client.id,
                    "onlineCount": len(self.clients),
                    "serverTime": time.time(),
                },
            )
            await self.broadcast_online_count()

        elif mtype == "ping":
            await self.send_ws(client, {"type": "pong", "t": msg.get("t", 0), "serverTime": time.time()})

        elif mtype == "quickmatch":
            await self.handle_quickmatch(client, msg)

        elif mtype == "cancel_quickmatch":
            await self.remove_from_queue(client)
            await self.send_ws(client, {"type": "queue_cancelled"})

        elif mtype == "create_room":
            await self.remove_from_queue(client)
            await self.leave_room(client)
            self._update_client_profile(client, msg)
            code = self._gen_room_code()
            stage_idx = max(0, min(13, int(msg.get("stageIndex", 0))))
            ai_diff = msg.get("aiDifficulty", "medium")
            if ai_diff not in ("easy", "medium", "hard"):
                ai_diff = "medium"
            slots = self._default_slots(client)
            for s in slots:
                if s["mode"] == "ai":
                    s["aiDiff"] = ai_diff
            room = {
                "code": code,
                "hostId": client.id,
                "stageIndex": stage_idx,
                "aiDifficulty": ai_diff,
                "status": "lobby",
                "slots": slots,
            }
            self.rooms[code] = room
            client.room_code = code
            client.slot_index = 0
            await self.send_ws(client, {"type": "room_state", "room": self._serialize_room(room), "youSlot": 0})

        elif mtype == "join_room":
            await self.remove_from_queue(client)
            await self.leave_room(client)
            self._update_client_profile(client, msg)
            code = str(msg.get("code", "")).strip().upper()
            room = self.rooms.get(code)
            if not room:
                await self.send_ws(client, {"type": "error", "code": "ROOM_NOT_FOUND", "message": "Oda bulunamadı"})
                return
            if room["status"] != "lobby":
                await self.send_ws(client, {"type": "error", "code": "MATCH_ACTIVE", "message": "Maç zaten başlamış"})
                return

            target_slot = next((s for s in room["slots"] if s["mode"] == "open"), None)
            if target_slot is None:
                target_slot = next((s for s in room["slots"] if s["mode"] == "ai"), None)
            if target_slot is None:
                await self.send_ws(client, {"type": "error", "code": "ROOM_FULL", "message": "Oda dolu"})
                return

            target_slot["mode"] = "human"
            target_slot["playerId"] = client.id
            target_slot["name"] = client.name
            target_slot["level"] = client.level
            target_slot["loadout"] = client.loadout
            client.room_code = code
            client.slot_index = target_slot["slotIndex"]
            await self.broadcast_room(room, {"type": "room_state", "room": self._serialize_room(room)})

        elif mtype == "configure_slot":
            room = self.rooms.get(client.room_code or "")
            if not room or room["hostId"] != client.id or room["status"] != "lobby":
                return
            idx = int(msg.get("slotIndex", -1))
            if not (0 <= idx < 4):
                return
            slot = room["slots"][idx]
            if slot["mode"] == "human":
                return
            new_mode = msg.get("mode", "ai")
            if new_mode not in ("ai", "open"):
                new_mode = "ai"
            ai_diff = msg.get("aiDiff", slot.get("aiDiff", "medium"))
            if ai_diff not in ("easy", "medium", "hard"):
                ai_diff = "medium"
            slot["mode"] = new_mode
            slot["aiDiff"] = ai_diff
            slot["name"] = "Açık Oyuncu" if new_mode == "open" else f"AI Bot {idx + 1}"
            await self.broadcast_room(room, {"type": "room_state", "room": self._serialize_room(room)})

        elif mtype == "switch_slot":
            room = self.rooms.get(client.room_code or "")
            if not room or room["status"] != "lobby" or client.slot_index is None:
                return
            target_idx = int(msg.get("targetSlot", -1))
            if not (0 <= target_idx < 4) or target_idx == client.slot_index:
                return
            cur_slot = room["slots"][client.slot_index]
            tgt_slot = room["slots"][target_idx]
            if tgt_slot["mode"] == "human":
                return
            prev_mode = tgt_slot["mode"]
            prev_diff = tgt_slot["aiDiff"]
            tgt_slot["mode"] = "human"
            tgt_slot["playerId"] = client.id
            tgt_slot["name"] = client.name
            tgt_slot["level"] = client.level
            tgt_slot["loadout"] = client.loadout

            cur_slot["mode"] = prev_mode
            cur_slot["aiDiff"] = prev_diff
            cur_slot["playerId"] = None
            cur_slot["name"] = "Açık Oyuncu" if prev_mode == "open" else f"AI Bot {cur_slot['slotIndex'] + 1}"
            cur_slot["loadout"] = {}
            client.slot_index = target_idx
            await self.broadcast_room(room, {"type": "room_state", "room": self._serialize_room(room)})

        elif mtype == "update_room_settings":
            room = self.rooms.get(client.room_code or "")
            if not room or room["hostId"] != client.id:
                return
            if "stageIndex" in msg:
                room["stageIndex"] = max(0, min(13, int(msg["stageIndex"])))
            if msg.get("aiDifficulty") in ("easy", "medium", "hard"):
                room["aiDifficulty"] = msg["aiDifficulty"]
                for s in room["slots"]:
                    if s["mode"] == "ai":
                        s["aiDiff"] = room["aiDifficulty"]
            await self.broadcast_room(room, {"type": "room_state", "room": self._serialize_room(room)})

        elif mtype == "start_match":
            room = self.rooms.get(client.room_code or "")
            if not room or room["hostId"] != client.id:
                return
            # Convert any remaining 'open' slots to 'ai' at match start
            for s in room["slots"]:
                if s["mode"] == "open":
                    s["mode"] = "ai"
                    s["name"] = f"AI Bot {s['slotIndex'] + 1}"
                    s["aiDiff"] = room["aiDifficulty"]
            room["status"] = "playing"
            await self.broadcast_room(
                room,
                {
                    "type": "match_start",
                    "room": self._serialize_room(room),
                    "seed": random.randint(1, 999999),
                },
            )

        elif mtype == "input":
            room = self.rooms.get(client.room_code or "")
            if not room or client.slot_index is None:
                return
            host = self.clients.get(room["hostId"])
            if host and host.id != client.id:
                await self.send_ws(
                    host,
                    {
                        "type": "peer_input",
                        "fromSlot": client.slot_index,
                        "seq": msg.get("seq", 0),
                        "action": msg.get("action", "cover"),
                        "aimY": msg.get("aimY"),
                        "weaponId": msg.get("weaponId"),
                        "gadget": msg.get("gadget", False),
                    },
                )

        elif mtype == "state_snapshot":
            room = self.rooms.get(client.room_code or "")
            if not room or room["hostId"] != client.id:
                return
            await self.broadcast_room(
                room,
                {"type": "state_snapshot", "tick": msg.get("tick", 0), "data": msg.get("data")},
                exclude_id=client.id,
            )

        elif mtype == "match_event":
            room = self.rooms.get(client.room_code or "")
            if not room or room["hostId"] != client.id:
                return
            await self.broadcast_room(
                room,
                {"type": "match_event", "event": msg.get("event")},
                exclude_id=client.id,
            )

        elif mtype == "leave_room":
            await self.leave_room(client)

    async def handle_connection(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        client: ClientConn | None = None
        try:
            raw_head = await asyncio.wait_for(reader.readuntil(b"\r\n\r\n"), timeout=10.0)
        except Exception:
            writer.close()
            return

        head_text = raw_head.decode("latin1", errors="replace")
        lines = head_text.split("\r\n")
        if not lines:
            writer.close()
            return
        req_parts = lines[0].split(" ")
        if len(req_parts) < 2:
            writer.close()
            return
        method, raw_target = req_parts[0].upper(), req_parts[1]
        headers: dict[str, str] = {}
        for line in lines[1:]:
            if ":" in line:
                k, v = line.split(":", 1)
                headers[k.strip().lower()] = v.strip()

        parsed = urlparse(raw_target)
        path = unquote(parsed.path)

        # WebSocket Upgrade on /ws
        if path == "/ws" and headers.get("upgrade", "").lower() == "websocket":
            ws_key = headers.get("sec-websocket-key")
            if not ws_key:
                await send_http_response(writer, 400, "text/plain", b"Missing Sec-WebSocket-Key")
                return
            accept_val = base64.b64encode(hashlib.sha1((ws_key + WS_MAGIC).encode("ascii")).digest()).decode("ascii")
            resp = (
                "HTTP/1.1 101 Switching Protocols\r\n"
                "Upgrade: websocket\r\n"
                "Connection: Upgrade\r\n"
                f"Sec-WebSocket-Accept: {accept_val}\r\n\r\n"
            ).encode("ascii")
            writer.write(resp)
            await writer.drain()

            pid = self._gen_id(10)
            client = ClientConn(pid, reader, writer)
            self.clients[pid] = client
            try:
                await self._ws_loop(client)
            finally:
                client.closed = True
                self.clients.pop(pid, None)
                await self.remove_from_queue(client)
                await self.leave_room(client)
                await self.broadcast_online_count()
                try:
                    writer.close()
                except Exception:
                    pass
            return

        # Read HTTP body if Content-Length present
        content_len = int(headers.get("content-length", "0") or "0")
        body = b""
        if content_len > 0:
            if content_len > MAX_FRAME_SIZE:
                await send_http_response(writer, 413, "application/json", b'{"error":"Payload too large"}')
                return
            body = await reader.readexactly(content_len)

        await self._handle_http(method, path, body, writer)

    async def _ws_loop(self, client: ClientConn) -> None:
        while not client.closed:
            try:
                opcode, payload = await read_ws_frame(client.reader)
            except (asyncio.IncompleteReadError, ConnectionResetError, BrokenPipeError):
                break
            except ValueError:
                break

            if opcode == 0x8:  # Close
                async with client.write_lock:
                    try:
                        client.writer.write(encode_ws_frame(0x8, b""))
                        await client.writer.drain()
                    except Exception:
                        pass
                break
            elif opcode == 0x9:  # Ping
                async with client.write_lock:
                    try:
                        client.writer.write(encode_ws_frame(0xA, payload))
                        await client.writer.drain()
                    except Exception:
                        break
            elif opcode == 0xA:  # Pong
                continue
            elif opcode == 0x1:  # Text
                text = payload.decode("utf-8", errors="replace")
                await self.handle_message(client, text)

    async def _handle_http(self, method: str, path: str, body: bytes, writer: asyncio.StreamWriter) -> None:
        try:
            if method == "OPTIONS":
                await send_http_response(writer, 204, "text/plain", b"")
                return

            if method == "GET" and path == "/healthz":
                await send_http_response(writer, 200, "application/json", b'{"ok":true}')
                return

            if method == "GET" and path == "/api/stats":
                data = {
                    "onlinePlayers": len(self.clients),
                    "activeRooms": len(self.rooms),
                    "queueSize": len(self.queue),
                    "serverTime": time.time(),
                }
                await send_http_response(writer, 200, "application/json", json.dumps(data).encode("utf-8"))
                return

            if method == "GET" and path == "/api/leaderboard":
                entries = self._load_leaderboard()
                await send_http_response(
                    writer, 200, "application/json", json.dumps({"entries": entries}, ensure_ascii=False).encode("utf-8")
                )
                return

            if method == "POST" and path == "/api/leaderboard":
                try:
                    payload = json.loads(body.decode("utf-8"))
                except Exception:
                    await send_http_response(writer, 400, "application/json", b'{"error":"Invalid JSON"}')
                    return
                entries = self.upsert_leaderboard(payload if isinstance(payload, dict) else {})
                await send_http_response(
                    writer, 200, "application/json", json.dumps({"entries": entries}, ensure_ascii=False).encode("utf-8")
                )
                return

            if method not in ("GET", "HEAD"):
                await send_http_response(writer, 405, "text/plain", b"Method Not Allowed")
                return

            rel = "index.html" if path in ("", "/") else path.lstrip("/")
            candidate = (self.public_dir / rel).resolve()
            if not str(candidate).startswith(str(self.public_dir)):
                await send_http_response(writer, 403, "text/plain", b"Forbidden")
                return
            if candidate.is_dir():
                candidate = candidate / "index.html"
            if not candidate.exists() or not candidate.is_file():
                await send_http_response(writer, 404, "text/plain", b"Not Found")
                return

            mime, _ = mimetypes.guess_type(str(candidate))
            ctype = mime or "application/octet-stream"
            if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
                ctype = f"{ctype}; charset=utf-8"
            content = b"" if method == "HEAD" else candidate.read_bytes()
            await send_http_response(writer, 200, ctype, content, cache="no-cache")
        finally:
            try:
                writer.close()
            except Exception:
                pass


async def send_http_response(
    writer: asyncio.StreamWriter,
    status: int,
    content_type: str,
    body: bytes,
    cache: str = "no-store",
) -> None:
    reasons = {
        200: "OK",
        204: "No Content",
        400: "Bad Request",
        403: "Forbidden",
        404: "Not Found",
        405: "Method Not Allowed",
        413: "Payload Too Large",
    }
    reason = reasons.get(status, "OK")
    header = (
        f"HTTP/1.1 {status} {reason}\r\n"
        f"Content-Type: {content_type}\r\n"
        f"Content-Length: {len(body)}\r\n"
        f"Cache-Control: {cache}\r\n"
        "Access-Control-Allow-Origin: *\r\n"
        "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n"
        "Access-Control-Allow-Headers: Content-Type\r\n"
        "Connection: close\r\n\r\n"
    ).encode("ascii")
    writer.write(header + body)
    await writer.drain()


async def read_ws_frame(reader: asyncio.StreamReader) -> tuple[int, bytes]:
    """Read a single RFC 6455 WebSocket frame (handles fragmented continuation)."""
    fragments: list[bytes] = []
    first_opcode: int | None = None

    while True:
        b1, b2 = await reader.readexactly(2)
        fin = bool(b1 & 0x80)
        opcode = b1 & 0x0F
        masked = bool(b2 & 0x80)
        length = b2 & 0x7F

        if length == 126:
            length = struct.unpack("!H", await reader.readexactly(2))[0]
        elif length == 127:
            length = struct.unpack("!Q", await reader.readexactly(8))[0]

        if length > MAX_FRAME_SIZE:
            raise ValueError("Frame exceeds MAX_FRAME_SIZE")

        mask_key = await reader.readexactly(4) if masked else b""
        payload = await reader.readexactly(length) if length else b""
        if masked and payload:
            payload = bytes(b ^ mask_key[i % 4] for i, b in enumerate(payload))

        if opcode >= 0x8:
            # Control frames (ping/pong/close) can be interleaved and are never fragmented
            return opcode, payload

        if first_opcode is None:
            first_opcode = opcode
        fragments.append(payload)
        if fin:
            return first_opcode, b"".join(fragments)


def encode_ws_frame(opcode: int, payload: bytes) -> bytes:
    """Encode an unmasked server-to-client RFC 6455 frame."""
    b1 = 0x80 | (opcode & 0x0F)
    length = len(payload)
    if length < 126:
        header = struct.pack("!BB", b1, length)
    elif length < 65536:
        header = struct.pack("!BBH", b1, 126, length)
    else:
        header = struct.pack("!BBQ", b1, 127, length)
    return header + payload


async def main() -> None:
    port = int(os.environ.get("PORT", "8765"))
    host = os.environ.get("HOST", "0.0.0.0")
    gs = GameServer()
    try:
        server = await asyncio.start_server(gs.handle_connection, host, port)
    except PermissionError:
        host = "127.0.0.1"
        server = await asyncio.start_server(gs.handle_connection, host, port)

    addrs = ", ".join(str(sock.getsockname()) for sock in server.sockets or [])
    print(f"HITAROUND server listening on http://{host}:{port} ({addrs})")
    async with server:
        await server.serve_forever()


if __name__ == "__main__":
    try:
        asyncio.run(main())
    except KeyboardInterrupt:
        pass
