import { PX_H, PX_SCALE, TOWER_RADIUS } from "./config.js";

const TEX_W = Math.round(TOWER_RADIUS * 2 * PX_SCALE); // 44 px
const TEX_H = PX_H;                                   // 400 px

export class TowerTextures {
  constructor() {
    this.leftCanvas = document.createElement("canvas");
    this.leftCanvas.width = TEX_W;
    this.leftCanvas.height = TEX_H;
    this.leftCtx = this.leftCanvas.getContext("2d");
    this.leftCtx.imageSmoothingEnabled = false;

    this.rightCanvas = document.createElement("canvas");
    this.rightCanvas.width = TEX_W;
    this.rightCanvas.height = TEX_H;
    this.rightCtx = this.rightCanvas.getContext("2d");
    this.rightCtx.imageSmoothingEnabled = false;

    this.currentBiome = null;
  }

  initStage(stage) {
    this.currentBiome = stage.biome;
    this._paintBaseTower(this.leftCtx, stage, 0);
    this._paintBaseTower(this.rightCtx, stage, 1);
  }

  _paintBaseTower(ctx, stage, seedOffset) {
    ctx.clearRect(0, 0, TEX_W, TEX_H);

    // Quantized 8-bit cylindrical shading bands
    for (let x = 0; x < TEX_W; x++) {
      const u = x / TEX_W;
      let col = stage.towerBase;
      if (u < 0.14 || u > 0.84) col = stage.towerDark;
      else if (u >= 0.18 && u <= 0.40) col = stage.towerLight;
      ctx.fillStyle = col;
      ctx.fillRect(x, 0, 1, TEX_H);
    }

    const biome = stage.biome;
    const isStone = ["yellow_stone", "jungle", "pyramids", "glacier", "hydro_dam"].includes(biome);
    const isMetal = ["battleship", "harbor", "volcano", "launch_pad", "cloud_fleet", "stratosphere", "lunar_orbit"].includes(biome);

    if (isStone) {
      const rowH = 11;
      for (let row = 0; row * rowH < TEX_H; row++) {
        const y = row * rowH;
        const offset = (row % 2) * 10;
        ctx.fillStyle = "rgba(10,12,10,0.45)";
        ctx.fillRect(0, y, TEX_W, 1);
        ctx.fillStyle = "rgba(255,245,210,0.16)";
        ctx.fillRect(0, y + 1, TEX_W, 1);

        for (let col = -1; col < 4; col++) {
          const bx = col * 20 + offset;
          const shade = ((row * 7 + col * 13 + seedOffset * 5) % 7) - 3;
          ctx.fillStyle = shade > 0 ? "rgba(255,240,190,0.10)" : "rgba(10,10,8,0.14)";
          ctx.fillRect(bx + 1, y + 2, 18, rowH - 2);
          ctx.fillStyle = "rgba(10,12,10,0.42)";
          ctx.fillRect(bx, y, 1, rowH);
        }
      }

      if (biome === "jungle") {
        ctx.fillStyle = "#2d4a26";
        for (let i = 0; i < 24; i++) {
          const vx = ((i * 15 + seedOffset * 9) % (TEX_W - 8)) + 2;
          const vy = (i * 23) % (TEX_H - 16);
          ctx.fillRect(vx, vy, 4, 6);
          ctx.fillRect(vx + 1, vy + 6, 2, 4);
        }
      } else if (biome === "glacier") {
        ctx.fillStyle = "rgba(225,235,240,0.42)";
        for (let i = 0; i < 26; i++) {
          const fx = (i * 11 + seedOffset * 7) % TEX_W;
          const fy = (i * 21) % TEX_H;
          ctx.fillRect(fx, fy, 8, 2);
        }
      }
    } else if (isMetal) {
      const panelH = 22;
      for (let y = 0; y < TEX_H; y += panelH) {
        ctx.fillStyle = "rgba(8,10,10,0.55)";
        ctx.fillRect(0, y, TEX_W, 1);
        ctx.fillStyle = "rgba(220,235,225,0.18)";
        ctx.fillRect(0, y + 1, TEX_W, 1);
        const vx = Math.round(((y / panelH) % 2 === 0 ? 0.35 : 0.65) * TEX_W);
        ctx.fillStyle = "rgba(8,10,10,0.45)";
        ctx.fillRect(vx, y, 1, panelH);

        // Pixel rivets
        ctx.fillStyle = "rgba(220,230,220,0.35)";
        for (let rx = 4; rx < TEX_W - 2; rx += 7) {
          ctx.fillRect(rx, y + 3, 1, 1);
          ctx.fillRect(rx, y + panelH - 3, 1, 1);
        }
      }

      if (biome === "harbor" || biome === "launch_pad") {
        ctx.fillStyle = "#c98c2c";
        for (let y = 60; y < TEX_H; y += 134) {
          ctx.fillRect(0, y, TEX_W, 5);
          ctx.fillStyle = "#161a16";
          for (let sx = 0; sx < TEX_W; sx += 8) {
            ctx.fillRect(sx, y, 4, 5);
          }
          ctx.fillStyle = "#c98c2c";
        }
      }
    } else {
      for (let y = 0; y < TEX_H; y += 17) {
        ctx.fillStyle = "rgba(8,10,8,0.55)";
        ctx.fillRect(0, y, TEX_W, 1);
        ctx.fillStyle = biome === "deep_nebula" ? "rgba(120,224,200,0.28)" : "rgba(163,212,151,0.22)";
        ctx.fillRect(4, y + 4, TEX_W - 8, 1);
      }
    }

    // Gritty 8-bit dither texture grain
    for (let i = 0; i < 220; i++) {
      const gx = (i * 19 + seedOffset * 11) % TEX_W;
      const gy = (i * 37 + seedOffset * 17) % TEX_H;
      ctx.fillStyle = i % 2 === 0 ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.08)";
      ctx.fillRect(gx, gy, 1, 1);
    }
  }

  stampDecal(team, worldY, hitU, ammoType = "bullet", strength = 45, craterRadius = 5) {
    const ctx = team === 0 ? this.leftCtx : this.rightCtx;
    const cx = Math.round((hitU * 0.5 + 0.5) * TEX_W);
    const cy = Math.round(Math.max(4, Math.min(TEX_H - 4, worldY * PX_SCALE)));
    const r = Math.max(1, Math.round(craterRadius * PX_SCALE * (0.75 + strength / 160)));

    if (ammoType === "explosive") {
      // Jagged 8-bit pixel blast crater
      ctx.fillStyle = "#161412";
      for (let dy = -r - 2; dy <= r + 2; dy++) {
        for (let dx = -r - 2; dx <= r + 2; dx++) {
          const d = Math.hypot(dx, dy);
          if (d <= r) {
            ctx.fillStyle = d <= r * 0.55 ? "#0a0a08" : "#26211c";
            ctx.fillRect(cx + dx, cy + dy, 1, 1);
          } else if (d <= r + 2 && (dx + dy) % 2 === 0) {
            ctx.fillStyle = "rgba(15,12,10,0.65)";
            ctx.fillRect(cx + dx, cy + dy, 1, 1);
          }
        }
      }
      // Chipped bright edge pixels
      ctx.fillStyle = "rgba(255,230,180,0.4)";
      ctx.fillRect(cx - r, cy - 1, 1, 2);
      ctx.fillRect(cx + r, cy, 1, 2);
    } else if (ammoType === "plasma") {
      ctx.fillStyle = "#111a18";
      ctx.fillRect(cx - r, cy - r, r * 2 + 1, r * 2 + 1);
      ctx.fillStyle = "#78e0c8";
      ctx.fillRect(cx - 1, cy - 1, 2, 2);
    } else {
      ctx.fillStyle = "#12100e";
      ctx.fillRect(cx - Math.floor(r / 2), cy - Math.floor(r / 2), Math.max(2, r), Math.max(2, r));
      ctx.fillStyle = "rgba(255,235,195,0.35)";
      ctx.fillRect(cx + 1, cy + 1, 1, 1);
      if (strength >= 45) {
        ctx.fillStyle = "rgba(12,10,8,0.7)";
        ctx.fillRect(cx - 2, cy, 1, 1);
        ctx.fillRect(cx + 2, cy - 1, 1, 1);
      }
    }
  }

  stampBlood(team, worldY, hitU) {
    const ctx = team === 0 ? this.leftCtx : this.rightCtx;
    const cx = Math.round((hitU * 0.5 + 0.5) * TEX_W);
    const cy = Math.round(Math.max(4, Math.min(TEX_H - 6, worldY * PX_SCALE)));
    ctx.fillStyle = "#8a1818";
    ctx.fillRect(cx - 1, cy, 3, 2);
    ctx.fillStyle = "#b82525";
    ctx.fillRect(cx, cy + 2, 1, 2);
  }
}
