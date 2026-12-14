#!/usr/bin/env python3
"""Automated integration tests for HITAROUND HTTP + RFC 6455 WebSocket server."""

import asyncio
import base64
import json
import os
import struct
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from server import GameServer, encode_ws_frame, read_ws_frame  # noqa: E402


async def http_request(host: str, port: int, method: str, path: str, body: bytes = b"") -> tuple[int, dict[str, str], bytes]:
    reader, writer = await asyncio.open_connection(host, port)
    req = (
        f"{method} {path} HTTP/1.1\r\n"
        f"Host: {host}:{port}\r\n"
        f"Content-Length: {len(body)}\r\n"
        "Connection: close\r\n\r\n"
    ).encode("ascii") + body
    writer.write(req)
    await writer.drain()
    raw = await reader.read()
    writer.close()
    head, resp_body = raw.split(b"\r\n\r\n", 1)
    lines = head.decode("latin1").split("\r\n")
    status = int(lines[0].split(" ")[1])
    headers = {}
    for line in lines[1:]:
        if ":" in line:
            k, v = line.split(":", 1)
            headers[k.strip().lower()] = v.strip()
    return status, headers, resp_body


def make_masked_frame(opcode: int, payload: bytes) -> bytes:
    mask = os.urandom(4)
    b1 = 0x80 | opcode
    length = len(payload)
    if length < 126:
        header = struct.pack("!BB", b1, 0x80 | length)
    elif length < 65536:
        header = struct.pack("!BBH", b1, 0x80 | 126, length)
    else:
        header = struct.pack("!BBQ", b1, 0x80 | 127, length)
    masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
    return header + mask + masked


class TestWSClient:
    def __init__(self, host: str, port: int) -> None:
        self.host = host
        self.port = port
        self.reader: asyncio.StreamReader | None = None
        self.writer: asyncio.StreamWriter | None = None

    async def connect(self) -> None:
        self.reader, self.writer = await asyncio.open_connection(self.host, self.port)
        key = base64.b64encode(os.urandom(16)).decode("ascii")
        req = (
            f"GET /ws HTTP/1.1\r\n"
            f"Host: {self.host}:{self.port}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        ).encode("ascii")
        self.writer.write(req)
        await self.writer.drain()
        head = await self.reader.readuntil(b"\r\n\r\n")
        assert b"101 Switching Protocols" in head

    async def send_json(self, obj: dict) -> None:
        assert self.writer is not None
        frame = make_masked_frame(0x1, json.dumps(obj).encode("utf-8"))
        self.writer.write(frame)
        await self.writer.drain()

    async def recv_until(self, target_type: str, timeout: float = 3.0) -> dict:
        assert self.reader is not None
        deadline = asyncio.get_event_loop().time() + timeout
        while True:
            rem = deadline - asyncio.get_event_loop().time()
            if rem <= 0:
                raise AssertionError(f"Timeout waiting for message type={target_type}")
            opcode, payload = await asyncio.wait_for(read_ws_frame(self.reader), timeout=rem)
            if opcode == 0x1:
                msg = json.loads(payload.decode("utf-8"))
                if msg.get("type") == target_type:
                    return msg

    async def close(self) -> None:
        if self.writer:
            try:
                self.writer.write(make_masked_frame(0x8, b""))
                await self.writer.drain()
                self.writer.close()
            except Exception:
                pass


async def run_tests() -> None:
    with tempfile.TemporaryDirectory() as tmpdir:
        gs = GameServer(public_dir=ROOT / "public", data_dir=Path(tmpdir))
        srv = await asyncio.start_server(gs.handle_connection, "127.0.0.1", 0)
        port = srv.sockets[0].getsockname()[1]

        async with srv:
            # 1. HTTP static & API tests
            status, headers, body = await http_request("127.0.0.1", port, "GET", "/")
            assert status == 200 and b"HIT" in body and "text/html" in headers.get("content-type", "")

            status, _, body = await http_request("127.0.0.1", port, "GET", "/css/style.css")
            assert status == 200 and b"#game-canvas" in body

            status, _, body = await http_request("127.0.0.1", port, "GET", "/js/main.js")
            assert status == 200 and b"GameSimulation" in body

            status, _, body = await http_request("127.0.0.1", port, "GET", "/healthz")
            assert status == 200 and json.loads(body.decode("utf-8")).get("ok") is True

            status, opt_headers, _ = await http_request("127.0.0.1", port, "OPTIONS", "/api/leaderboard")
            assert status == 204
            assert opt_headers.get("access-control-allow-origin") == "*"
            assert "POST" in opt_headers.get("access-control-allow-methods", "")

            status, _, body = await http_request("127.0.0.1", port, "GET", "/api/stats")
            assert status == 200
            stats = json.loads(body.decode("utf-8"))
            assert "onlinePlayers" in stats

            status, _, body = await http_request(
                "127.0.0.1",
                port,
                "POST",
                "/api/leaderboard",
                json.dumps({"name": "Tester", "level": 5, "wins": 3, "kills": 9, "maxStage": 4}).encode("utf-8"),
            )
            assert status == 200
            lb = json.loads(body.decode("utf-8"))
            assert len(lb["entries"]) == 1 and lb["entries"][0]["name"] == "Tester"

            # 2. WebSocket dual-client room & protocol tests
            c1 = TestWSClient("127.0.0.1", port)
            c2 = TestWSClient("127.0.0.1", port)
            await c1.connect()
            await c2.connect()

            await c1.send_json({"type": "hello", "name": "Mert", "level": 4})
            w1 = await c1.recv_until("welcome")
            assert w1["playerId"]

            await c2.send_json({"type": "hello", "name": "Ali", "level": 3})
            w2 = await c2.recv_until("welcome")
            assert w2["onlineCount"] == 2

            await c1.send_json({"type": "ping", "t": 12345})
            pong = await c1.recv_until("pong")
            assert pong["t"] == 12345

            # Create room + toggle slot + join room
            await c1.send_json({"type": "create_room", "stageIndex": 2, "aiDifficulty": "hard"})
            r1 = await c1.recv_until("room_state")
            code = r1["room"]["code"]
            assert len(code) >= 4
            assert r1["room"]["stageIndex"] == 2

            await c1.send_json({"type": "configure_slot", "slotIndex": 2, "mode": "open"})
            r1_cfg = await c1.recv_until("room_state")
            assert r1_cfg["room"]["slots"][2]["mode"] == "open"

            await c2.send_json({"type": "join_room", "code": code})
            r2 = await c2.recv_until("room_state")
            assert r2["room"]["slots"][2]["playerId"] == w2["playerId"]

            # Start match
            await c1.send_json({"type": "start_match"})
            m1 = await c1.recv_until("match_start")
            m2 = await c2.recv_until("match_start")
            assert m1["room"]["status"] == "playing" and m2["room"]["code"] == code

            # Input relay peer -> host
            await c2.send_json({"type": "input", "seq": 1, "action": "peek", "aimY": 274})
            pin = await c1.recv_until("peer_input")
            assert pin["fromSlot"] == 2 and pin["action"] == "peek"

            # Large snapshot (>500 bytes, verifies 16-bit WS framing)
            big_payload = {"tick": 42, "soldiers": [[i, 1, 542, 0.1, "peeking", 100] for i in range(4)], "pad": "x" * 600}
            await c1.send_json({"type": "state_snapshot", "tick": 42, "data": big_payload})
            snap = await c2.recv_until("state_snapshot")
            assert snap["tick"] == 42 and len(snap["data"]["pad"]) == 600

            # Host migration on disconnect
            await c1.close()
            r_migrated = await c2.recv_until("room_state")
            assert r_migrated["room"]["hostId"] == w2["playerId"]

            # Quickmatch test
            await c2.send_json({"type": "leave_room"})
            await c2.send_json({"type": "quickmatch", "stagePref": 0})
            qs = await c2.recv_until("queue_status")
            assert qs["count"] == 1
            await c2.send_json({"type": "cancel_quickmatch"})
            qc = await c2.recv_until("queue_cancelled")
            assert qc["type"] == "queue_cancelled"

            await c2.close()

    print("ALL SERVER & WEBSOCKET TESTS PASSED!")


if __name__ == "__main__":
    asyncio.run(run_tests())
