import { upgradeWebSocket } from "@netlify/server";
import { createRoomHub } from "../../server.mjs";

const hub = createRoomHub();
const leaderboard = [];

export default async (req) => {
  const url = new URL(req.url);

  if (url.pathname === "/ws" && req.headers.get("upgrade")?.toLowerCase() === "websocket") {
    const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 });
    let client = null;
    socket.onopen = () => {
      client = hub.connect((data) => {
        if (socket.readyState === 1) socket.send(data);
      });
    };
    socket.onmessage = (e) => {
      if (client) hub.onMessage(client, String(e.data));
    };
    socket.onclose = () => {
      if (client) hub.disconnect(client);
    };
    return response;
  }

  if (url.pathname === "/api/stats") {
    return Response.json(hub.stats());
  }

  if (url.pathname === "/api/leaderboard") {
    if (req.method === "POST") {
      try {
        const body = await req.json();
        const name = String(body?.name || "Oyuncu").slice(0, 20);
        const existing = leaderboard.find((e) => e.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          existing.level = Math.max(existing.level, Number(body.level) || 1);
          existing.wins = Math.max(existing.wins, Number(body.wins) || 0);
          existing.kills = Math.max(existing.kills, Number(body.kills) || 0);
          existing.maxStage = Math.max(existing.maxStage, Number(body.maxStage) || 1);
        } else {
          leaderboard.push({
            name,
            level: Number(body.level) || 1,
            wins: Number(body.wins) || 0,
            kills: Number(body.kills) || 0,
            maxStage: Number(body.maxStage) || 1,
          });
        }
        leaderboard.sort((a, b) => (b.wins - a.wins) || (b.level - a.level));
      } catch {
        return Response.json({ error: "Invalid JSON" }, { status: 400 });
      }
    }
    return Response.json({ entries: leaderboard.slice(0, 25) });
  }

  return new Response("Not Found", { status: 404 });
};

export const config = {
  path: ["/ws", "/api/*"],
};
