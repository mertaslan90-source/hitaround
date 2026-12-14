export class NetClient {
  constructor() {
    this.ws = null;
    this.connected = false;
    this.playerId = null;
    this.onlineCount = 1;
    this.pingMs = null;
    this.handlers = new Map();
    this.seq = 0;
    this.reconnectTimer = null;
    this.pingInterval = null;
    this.lastProfile = null;
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type)?.delete(fn);
  }

  _emit(type, payload) {
    const set = this.handlers.get(type);
    if (set) {
      for (const fn of set) fn(payload);
    }
  }

  connect(profile) {
    this.lastProfile = profile;
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const customServer = params.get("server");
    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    let url = `${proto}//${window.location.host}/ws`;
    if (customServer) {
      if (customServer.startsWith("ws://") || customServer.startsWith("wss://")) {
        url = customServer;
      } else {
        url = customServer.replace(/^http/, "ws").replace(/\/+$/, "") + "/ws";
      }
    }
    try {
      this.ws = new WebSocket(url);
    } catch {
      this.connected = false;
      this._emit("connection", { connected: false });
      return;
    }

    this.ws.onopen = () => {
      this.connected = true;
      this._emit("connection", { connected: true });
      this.send("hello", {
        name: profile.name,
        level: profile.level,
        loadout: {
          weaponId: profile.equippedWeapon,
          gadgetId: profile.equippedGadget,
          outfitId: profile.equippedOutfit,
          skillLevel: profile.skillLevel,
        },
      });
      if (this.pingInterval) clearInterval(this.pingInterval);
      this.pingInterval = setInterval(() => {
        if (this.connected) this.send("ping", { t: performance.now() });
      }, 4000);
    };

    this.ws.onmessage = (e) => {
      let msg;
      try {
        msg = JSON.parse(e.data);
      } catch {
        return;
      }
      if (!msg || !msg.type) return;

      if (msg.type === "welcome") {
        this.playerId = msg.playerId;
        this.onlineCount = msg.onlineCount ?? 1;
      } else if (msg.type === "online_count") {
        this.onlineCount = msg.onlineCount ?? 1;
      } else if (msg.type === "pong") {
        this.pingMs = Math.max(1, Math.round(performance.now() - (msg.t || performance.now())));
      }
      this._emit(msg.type, msg);
    };

    this.ws.onclose = () => {
      this.connected = false;
      if (this.pingInterval) clearInterval(this.pingInterval);
      this._emit("connection", { connected: false });
      if (!this.reconnectTimer) {
        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          if (this.lastProfile) this.connect(this.lastProfile);
        }, 3000);
      }
    };

    this.ws.onerror = () => {
      // Handled by onclose
    };
  }

  send(type, payload = {}) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify({ type, ...payload }));
    return true;
  }

  sendInput(input) {
    this.seq += 1;
    return this.send("input", { seq: this.seq, ...input });
  }
}
