import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.resolve(__dirname, "public");
const DATA_DIR = path.resolve(__dirname, "data");
const LEADERBOARD_PATH = path.join(DATA_DIR, "leaderboard.json");
const ROOM_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".mjs": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};

fs.mkdirSync(DATA_DIR, { recursive: true });
if (!fs.existsSync(LEADERBOARD_PATH)) fs.writeFileSync(LEADERBOARD_PATH, "[]");

function loadLeaderboard() {
  try {
    const arr = JSON.parse(fs.readFileSync(LEADERBOARD_PATH, "utf-8"));
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function upsertLeaderboard(payload = {}) {
  const name = String(payload.name || "Oyuncu").trim().slice(0, 20) || "Oyuncu";
  const level = Math.max(1, Math.min(999, Number(payload.level) || 1));
  const wins = Math.max(0, Math.min(999999, Number(payload.wins) || 0));
  const kills = Math.max(0, Math.min(999999, Number(payload.kills) || 0));
  const maxStage = Math.max(1, Math.min(14, Number(payload.maxStage) || 1));

  const entries = loadLeaderboard();
  const existing = entries.find((e) => (e.name || "").toLowerCase() === name.toLowerCase());
  if (existing) {
    existing.name = name;
    existing.level = Math.max(existing.level || 1, level);
    existing.wins = Math.max(existing.wins || 0, wins);
    existing.kills = Math.max(existing.kills || 0, kills);
    existing.maxStage = Math.max(existing.maxStage || 1, maxStage);
    existing.updatedAt = Math.floor(Date.now() / 1000);
  } else {
    entries.push({ name, level, wins, kills, maxStage, updatedAt: Math.floor(Date.now() / 1000) });
  }
  entries.sort((a, b) => (b.wins - a.wins) || (b.level - a.level) || (b.kills - a.kills));
  const top = entries.slice(0, 25);
  fs.writeFileSync(LEADERBOARD_PATH, JSON.stringify(top, null, 2));
  return top;
}

export function createRoomHub() {
  const clients = new Map();
  const rooms = new Map();
  let queue = [];
  let queueStagePref = 0;
  let queueDeadline = null;
  let queueTimer = null;

  const genId = (len = 8) =>
    Array.from({ length: len }, () => "abcdefghijklmnopqrstuvwxyz0123456789"[Math.floor(Math.random() * 36)]).join("");

  const genCode = () => {
    for (let i = 0; i < 50; i++) {
      const code = Array.from({ length: 4 }, () => ROOM_ALPHABET[Math.floor(Math.random() * ROOM_ALPHABET.length)]).join("");
      if (!rooms.has(code)) return code;
    }
    return genId(6).toUpperCase();
  };

  const send = (c, obj) => {
    if (!c || c.closed) return;
    try {
      c.sendRaw(JSON.stringify(obj));
    } catch {
      c.closed = true;
    }
  };

  const broadcastAll = (obj) => {
    for (const c of clients.values()) send(c, obj);
  };

  const broadcastRoom = (room, obj, excludeId = null) => {
    for (const s of room.slots) {
      if (s.playerId && s.playerId !== excludeId) send(clients.get(s.playerId), obj);
    }
  };

  const defaultSlots = (host) => [
    { slotIndex: 0, team: 0, mode: "human", playerId: host.id, name: host.name, level: host.level, loadout: host.loadout, aiDiff: "medium" },
    { slotIndex: 1, team: 0, mode: "ai", playerId: null, name: "AI Müttefik", level: 1, loadout: {}, aiDiff: "medium" },
    { slotIndex: 2, team: 1, mode: "ai", playerId: null, name: "AI Rakip 1", level: 1, loadout: {}, aiDiff: "medium" },
    { slotIndex: 3, team: 1, mode: "ai", playerId: null, name: "AI Rakip 2", level: 1, loadout: {}, aiDiff: "medium" },
  ];

  const updateProfile = (c, msg) => {
    if (typeof msg.name === "string" && msg.name.trim()) c.name = msg.name.trim().slice(0, 20);
    if (msg.level !== undefined) c.level = Math.max(1, Math.min(999, Number(msg.level) || 1));
    if (msg.loadout && typeof msg.loadout === "object") c.loadout = msg.loadout;
  };

  const removeFromQueue = (c) => {
    queue = queue.filter((id) => id !== c.id);
    if (queue.length === 0 && queueTimer) {
      clearInterval(queueTimer);
      queueTimer = null;
      queueDeadline = null;
    }
  };

  const leaveRoom = (c) => {
    const code = c.roomCode;
    if (!code || !rooms.has(code)) {
      c.roomCode = null;
      c.slotIndex = null;
      return;
    }
    const room = rooms.get(code);
    for (const s of room.slots) {
      if (s.playerId === c.id) {
        s.mode = room.status === "lobby" ? "open" : "ai";
        s.playerId = null;
        s.name = s.mode === "open" ? "Açık Oyuncu" : `AI Bot ${s.slotIndex + 1}`;
        s.loadout = {};
      }
    }
    c.roomCode = null;
    c.slotIndex = null;
    const humans = room.slots.filter((s) => s.playerId && clients.has(s.playerId));
    if (humans.length === 0) {
      rooms.delete(code);
      return;
    }
    if (room.hostId === c.id) room.hostId = humans[0].playerId;
    broadcastRoom(room, { type: "room_state", room });
  };

  const launchQuickmatch = () => {
    const batch = queue.filter((id) => clients.has(id)).slice(0, 4);
    queue = queue.filter((id) => !batch.includes(id));
    if (queueTimer) {
      clearInterval(queueTimer);
      queueTimer = null;
      queueDeadline = null;
    }
    if (!batch.length) return;
    const code = genCode();
    const host = clients.get(batch[0]);
    const slots = defaultSlots(host);
    const order = [0, 2, 1, 3];
    batch.forEach((pid, idx) => {
      const c = clients.get(pid);
      const sIdx = order[idx];
      slots[sIdx] = {
        ...slots[sIdx],
        mode: "human",
        playerId: c.id,
        name: c.name,
        level: c.level,
        loadout: c.loadout,
      };
      c.roomCode = code;
      c.slotIndex = sIdx;
    });
    const room = { code, hostId: host.id, stageIndex: queueStagePref, aiDifficulty: "medium", status: "playing", slots };
    rooms.set(code, room);
    broadcastRoom(room, { type: "match_start", room, seed: Math.floor(Math.random() * 999999) + 1 });
  };

  const broadcastQueue = () => {
    const rem = Math.max(0, ((queueDeadline || Date.now()) - Date.now()) / 1000);
    for (const id of queue) {
      send(clients.get(id), { type: "queue_status", count: queue.length, needed: 4, secondsRemaining: Number(rem.toFixed(1)) });
    }
  };

  return {
    stats() {
      return { onlinePlayers: clients.size, activeRooms: rooms.size, queueSize: queue.length, serverTime: Date.now() / 1000 };
    },
    connect(sendRaw) {
      const id = genId(10);
      const client = { id, name: `Oyuncu-${id.slice(0, 4)}`, level: 1, loadout: {}, roomCode: null, slotIndex: null, closed: false, sendRaw };
      clients.set(id, client);
      return client;
    },
    disconnect(client) {
      client.closed = true;
      clients.delete(client.id);
      removeFromQueue(client);
      leaveRoom(client);
      broadcastAll({ type: "online_count", onlineCount: clients.size });
    },
    onMessage(client, rawText) {
      let msg;
      try {
        msg = JSON.parse(rawText);
      } catch {
        return;
      }
      if (!msg || typeof msg !== "object") return;
      switch (msg.type) {
        case "hello":
          updateProfile(client, msg);
          send(client, { type: "welcome", playerId: client.id, onlineCount: clients.size, serverTime: Date.now() / 1000 });
          broadcastAll({ type: "online_count", onlineCount: clients.size });
          break;
        case "ping":
          send(client, { type: "pong", t: msg.t || 0, serverTime: Date.now() / 1000 });
          break;
        case "quickmatch":
          leaveRoom(client);
          updateProfile(client, msg);
          queueStagePref = Math.max(0, Math.min(13, Number(msg.stagePref) || 0));
          if (!queue.includes(client.id)) queue.push(client.id);
          queue = queue.filter((id) => clients.has(id));
          if (queue.length >= 4) {
            launchQuickmatch();
          } else {
            if (!queueTimer) {
              queueDeadline = Date.now() + 5000;
              queueTimer = setInterval(() => {
                if (!queue.length) {
                  clearInterval(queueTimer);
                  queueTimer = null;
                  return;
                }
                if (Date.now() >= queueDeadline) launchQuickmatch();
                else broadcastQueue();
              }, 1000);
            }
            broadcastQueue();
          }
          break;
        case "cancel_quickmatch":
          removeFromQueue(client);
          send(client, { type: "queue_cancelled" });
          break;
        case "create_room": {
          removeFromQueue(client);
          leaveRoom(client);
          updateProfile(client, msg);
          const code = genCode();
          const stageIndex = Math.max(0, Math.min(13, Number(msg.stageIndex) || 0));
          const aiDifficulty = ["easy", "medium", "hard"].includes(msg.aiDifficulty) ? msg.aiDifficulty : "medium";
          const slots = defaultSlots(client);
          slots.forEach((s) => { if (s.mode === "ai") s.aiDiff = aiDifficulty; });
          const room = { code, hostId: client.id, stageIndex, aiDifficulty, status: "lobby", slots };
          rooms.set(code, room);
          client.roomCode = code;
          client.slotIndex = 0;
          send(client, { type: "room_state", room, youSlot: 0 });
          break;
        }
        case "join_room": {
          removeFromQueue(client);
          leaveRoom(client);
          updateProfile(client, msg);
          const code = String(msg.code || "").trim().toUpperCase();
          const room = rooms.get(code);
          if (!room) return send(client, { type: "error", code: "ROOM_NOT_FOUND", message: "Oda bulunamadı" });
          if (room.status !== "lobby") return send(client, { type: "error", code: "MATCH_ACTIVE", message: "Maç zaten başlamış" });
          const target = room.slots.find((s) => s.mode === "open") || room.slots.find((s) => s.mode === "ai");
          if (!target) return send(client, { type: "error", code: "ROOM_FULL", message: "Oda dolu" });
          Object.assign(target, { mode: "human", playerId: client.id, name: client.name, level: client.level, loadout: client.loadout });
          client.roomCode = code;
          client.slotIndex = target.slotIndex;
          broadcastRoom(room, { type: "room_state", room });
          break;
        }
        case "configure_slot": {
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id || room.status !== "lobby") return;
          const s = room.slots[Number(msg.slotIndex)];
          if (!s || s.mode === "human") return;
          s.mode = msg.mode === "open" ? "open" : "ai";
          if (["easy", "medium", "hard"].includes(msg.aiDiff)) s.aiDiff = msg.aiDiff;
          s.name = s.mode === "open" ? "Açık Oyuncu" : `AI Bot ${s.slotIndex + 1}`;
          broadcastRoom(room, { type: "room_state", room });
          break;
        }
        case "switch_slot": {
          const room = rooms.get(client.roomCode);
          if (!room || room.status !== "lobby" || client.slotIndex === null) return;
          const tgt = room.slots[Number(msg.targetSlot)];
          if (!tgt || tgt.mode === "human" || tgt.slotIndex === client.slotIndex) return;
          const cur = room.slots[client.slotIndex];
          const prevMode = tgt.mode;
          const prevDiff = tgt.aiDiff;
          Object.assign(tgt, { mode: "human", playerId: client.id, name: client.name, level: client.level, loadout: client.loadout });
          Object.assign(cur, {
            mode: prevMode,
            aiDiff: prevDiff,
            playerId: null,
            name: prevMode === "open" ? "Açık Oyuncu" : `AI Bot ${cur.slotIndex + 1}`,
            loadout: {},
          });
          client.slotIndex = tgt.slotIndex;
          broadcastRoom(room, { type: "room_state", room });
          break;
        }
        case "update_room_settings": {
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id) return;
          if (msg.stageIndex !== undefined) room.stageIndex = Math.max(0, Math.min(13, Number(msg.stageIndex) || 0));
          if (["easy", "medium", "hard"].includes(msg.aiDifficulty)) {
            room.aiDifficulty = msg.aiDifficulty;
            room.slots.forEach((s) => { if (s.mode === "ai") s.aiDiff = room.aiDifficulty; });
          }
          broadcastRoom(room, { type: "room_state", room });
          break;
        }
        case "start_match": {
          const room = rooms.get(client.roomCode);
          if (!room || room.hostId !== client.id) return;
          room.slots.forEach((s) => {
            if (s.mode === "open") {
              s.mode = "ai";
              s.name = `AI Bot ${s.slotIndex + 1}`;
              s.aiDiff = room.aiDifficulty;
            }
          });
          room.status = "playing";
          broadcastRoom(room, { type: "match_start", room, seed: Math.floor(Math.random() * 999999) + 1 });
          break;
        }
        case "input": {
          const room = rooms.get(client.roomCode);
          if (!room || client.slotIndex === null) return;
          const host = clients.get(room.hostId);
          if (host && host.id !== client.id) {
            send(host, {
              type: "peer_input",
              fromSlot: client.slotIndex,
              seq: msg.seq || 0,
              action: msg.action || "cover",
              aimY: msg.aimY,
              weaponId: msg.weaponId,
              gadget: Boolean(msg.gadget),
            });
          }
          break;
        }
        case "state_snapshot": {
          const room = rooms.get(client.roomCode);
          if (room && room.hostId === client.id) broadcastRoom(room, { type: "state_snapshot", tick: msg.tick || 0, data: msg.data }, client.id);
          break;
        }
        case "match_event": {
          const room = rooms.get(client.roomCode);
          if (room && room.hostId === client.id) broadcastRoom(room, { type: "match_event", event: msg.event }, client.id);
          break;
        }
        case "leave_room":
          leaveRoom(client);
          break;
      }
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const hub = createRoomHub();
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
  const server = http.createServer((req, res) => {
    const urlPath = decodeURIComponent((req.url || "/").split("?")[0]);
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders);
      return res.end();
    }
    if (req.method === "GET" && urlPath === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
      return res.end('{"ok":true}');
    }
    if (req.method === "GET" && urlPath === "/api/stats") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
      return res.end(JSON.stringify(hub.stats()));
    }
    if (req.method === "GET" && urlPath === "/api/leaderboard") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
      return res.end(JSON.stringify({ entries: loadLeaderboard() }));
    }
    if (req.method === "POST" && urlPath === "/api/leaderboard") {
      let body = "";
      req.on("data", (chunk) => { body += chunk; });
      req.on("end", () => {
        try {
          const entries = upsertLeaderboard(JSON.parse(body || "{}"));
          res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", ...corsHeaders });
          res.end(JSON.stringify({ entries }));
        } catch {
          res.writeHead(400, { "Content-Type": "application/json", ...corsHeaders });
          res.end('{"error":"Invalid JSON"}');
        }
      });
      return;
    }

    const rel = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
    const candidate = path.resolve(PUBLIC_DIR, rel);
    if (!candidate.startsWith(PUBLIC_DIR) || !fs.existsSync(candidate) || fs.statSync(candidate).isDirectory()) {
      res.writeHead(404);
      return res.end("Not Found");
    }
    const ext = path.extname(candidate).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream", "Cache-Control": "no-cache" });
    fs.createReadStream(candidate).pipe(res);
  });

  const wss = new WebSocketServer({ server, path: "/ws" });
  wss.on("connection", (ws) => {
    const client = hub.connect((data) => { if (ws.readyState === 1) ws.send(data); });
    ws.on("message", (buf) => hub.onMessage(client, buf.toString("utf-8")));
    ws.on("close", () => hub.disconnect(client));
  });

  const port = Number(process.env.PORT || 8765);
  server.listen(port, "0.0.0.0", () => {
    console.log(`HITAROUND Node server listening on http://0.0.0.0:${port}`);
  });
}
