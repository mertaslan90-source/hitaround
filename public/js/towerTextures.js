import { TOWER_RADIUS, WORLD_H } from "./config.js";

const TEX_W = TOWER_RADIUS * 2; // 88 px
const TEX_H = WORLD_H;          // 800 px

export class TowerTextures {
  constructor() {
    this.leftCanvas = document.createElement("canvas");
    this.leftCanvas.width = TEX_W;
    this.leftCanvas.height = TEX_H;
    this.leftCtx = this.leftCanvas.getContext("2d");

    this.rightCanvas = document.createElement("canvas");
    this.rightCanvas.width = TEX_W;
    this.rightCanvas.height = TEX_H;
    this.rightCtx = this.rightCanvas.getContext("2d");

    this.currentBiome = null;
  }

  initStage(stage) {
    this.currentBiome = stage.biome;
    this._paintBaseTower(this.leftCtx, stage, 0);
    this._paintBaseTower(this.rightCtx, stage, 1);
  }

  _paintBaseTower(ctx, stage, seedOffset) {
    ctx.clearRect(0, 0, TEX_W, TEX_H);

    // Base horizontal cylindrical gradient so stone/steel already has volume
    const grad = ctx.createLinearGradient(0, 0, TEX_W, 0);
    grad.addColorStop(0.0, stage.towerDark);
    grad.addColorStop(0.28, stage.towerLight);
    grad.addColorStop(0.55, stage.towerBase);
    grad.addColorStop(1.0, stage.towerDark);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, TEX_W, TEX_H);

    const biome = stage.biome;
    const isStone = ["yellow_stone", "jungle", "pyramids", "glacier", "hydro_dam"].includes(biome);
    const isMetal = ["battleship", "harbor", "volcano", "launch_pad", "cloud_fleet", "stratosphere", "lunar_orbit"].includes(biome);

    if (isStone) {
      const rowH = 22;
      for (let row = 0; row * rowH < TEX_H; row++) {
        const y = row * rowH;
        const offset = (row % 2) * 20;
        // Mortar horizontal groove
        ctx.fillStyle = "rgba(0,0,0,0.22)";
        ctx.fillRect(0, y, TEX_W, 1.5);
        ctx.fillStyle = "rgba(255,255,255,0.12)";
        ctx.fillRect(0, y + 1.5, TEX_W, 1);

        for (let col = -1; col < 4; col++) {
          const bx = col * 40 + offset;
          const shade = ((row * 7 + col * 13 + seedOffset * 5) % 9) - 4;
          ctx.fillStyle = shade > 0 ? `rgba(255,245,200,${shade * 0.025})` : `rgba(30,20,5,${Math.abs(shade) * 0.03})`;
          ctx.fillRect(bx + 1, y + 2, 38, rowH - 3);
          ctx.fillStyle = "rgba(0,0,0,0.20)";
          ctx.fillRect(bx, y, 1.5, rowH);
        }
      }

      if (biome === "jungle") {
        // Hanging moss patches & vines
        ctx.fillStyle = "rgba(34, 197, 94, 0.38)";
        for (let i = 0; i < 18; i++) {
          const vx = ((i * 29 + seedOffset * 17) % (TEX_W - 18)) + 6;
          const vy = (i * 47) % (TEX_H - 40);
          ctx.beginPath();
          ctx.ellipse(vx, vy, 9, 16, 0.2, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (biome === "glacier") {
        // Frost patches
        ctx.fillStyle = "rgba(255, 255, 255, 0.28)";
        for (let i = 0; i < 20; i++) {
          const fx = (i * 23 + seedOffset * 11) % TEX_W;
          const fy = (i * 41) % TEX_H;
          ctx.fillRect(fx, fy, 18, 6);
        }
      } else if (biome === "pyramids") {
        // Subtle carved sandstone bands
        ctx.strokeStyle = "rgba(92, 66, 24, 0.35)";
        ctx.lineWidth = 1.5;
        for (let y = 80; y < TEX_H; y += 134) {
          ctx.strokeRect(10, y - 16, TEX_W - 20, 20);
        }
      }
    } else if (isMetal) {
      // Riveted armor panels & seams
      const panelH = 44;
      for (let y = 0; y < TEX_H; y += panelH) {
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.fillRect(0, y, TEX_W, 2);
        ctx.fillStyle = "rgba(255,255,255,0.16)";
        ctx.fillRect(0, y + 2, TEX_W, 1.5);
        // Vertical seam
        const vx = ((y / panelH) % 2 === 0 ? 0.35 : 0.65) * TEX_W;
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.fillRect(vx, y, 2, panelH);

        // Rivets along seams
        ctx.fillStyle = "rgba(255,255,255,0.32)";
        for (let rx = 8; rx < TEX_W - 4; rx += 14) {
          ctx.beginPath();
          ctx.arc(rx, y + 7, 1.6, 0, Math.PI * 2);
          ctx.arc(rx, y + panelH - 6, 1.6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (biome === "harbor" || biome === "launch_pad") {
        // Hazard yellow/orange caution stripes
        ctx.fillStyle = "rgba(250, 204, 21, 0.55)";
        for (let y = 120; y < TEX_H; y += 268) {
          ctx.fillRect(0, y, TEX_W, 12);
          ctx.fillStyle = "rgba(15, 23, 42, 0.7)";
          for (let sx = -12; sx < TEX_W + 12; sx += 16) {
            ctx.beginPath();
            ctx.moveTo(sx, y);
            ctx.lineTo(sx + 8, y);
            ctx.lineTo(sx + 2, y + 12);
            ctx.lineTo(sx - 6, y + 12);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = "rgba(250, 204, 21, 0.55)";
        }
      } else if (biome === "volcano") {
        // Glowing magma-heated vents
        ctx.fillStyle = "rgba(249, 115, 22, 0.45)";
        for (let y = 70; y < TEX_H; y += 130) {
          ctx.fillRect(14, y, TEX_W - 28, 4);
        }
      }
    } else {
      // Neon city / Deep Nebula tech conduit ribs
      for (let y = 0; y < TEX_H; y += 34) {
        ctx.fillStyle = "rgba(0,0,0,0.4)";
        ctx.fillRect(0, y, TEX_W, 2);
        ctx.fillStyle = biome === "deep_nebula" ? "rgba(167, 139, 250, 0.35)" : "rgba(56, 189, 248, 0.32)";
        ctx.fillRect(8, y + 8, TEX_W - 16, 3);
      }
    }

    // Subtle stone/surface grain speckles
    for (let i = 0; i < 240; i++) {
      const gx = (i * 37 + seedOffset * 19) % TEX_W;
      const gy = (i * 73 + seedOffset * 29) % TEX_H;
      ctx.fillStyle = i % 2 === 0 ? "rgba(0,0,0,0.12)" : "rgba(255,255,255,0.08)";
      ctx.fillRect(gx, gy, 2, 2);
    }
  }

  /**
   * Stamps permanent bullet holes, stone cracks, plasma scorches, or explosive craters
   * proportional to weapon strength and ammo type!
   */
  stampDecal(team, y, hitU, ammoType = "bullet", strength = 45, craterRadius = 5) {
    const ctx = team === 0 ? this.leftCtx : this.rightCtx;
    const cx = (hitU * 0.5 + 0.5) * TEX_W;
    const cy = Math.max(8, Math.min(TEX_H - 8, y));
    const r = Math.max(2.5, craterRadius * (0.7 + strength / 160));

    ctx.save();
    if (ammoType === "explosive") {
      // Big blackened blast crater with chipped stone/metal rim
      const blast = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 1.9);
      blast.addColorStop(0, "rgba(10, 8, 6, 0.96)");
      blast.addColorStop(0.55, "rgba(28, 22, 18, 0.85)");
      blast.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = blast;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      // Inner deep pit
      ctx.fillStyle = "#0c0a09";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
      ctx.fill();

      // Radiating fracture cracks
      ctx.strokeStyle = "rgba(12, 10, 9, 0.82)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 7; i++) {
        const ang = (i / 7) * Math.PI * 2 + Math.random() * 0.5;
        const len = r * (1.2 + Math.random() * 1.1);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * len * 0.55, cy + Math.sin(ang) * len * 0.55);
        ctx.lineTo(cx + Math.cos(ang + 0.18) * len, cy + Math.sin(ang + 0.18) * len);
        ctx.stroke();
      }

      // Chipped bright rim highlight
      ctx.strokeStyle = "rgba(255, 235, 190, 0.45)";
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.92, 0.2, Math.PI * 1.15);
      ctx.stroke();
    } else if (ammoType === "plasma") {
      // Glowing molten plasma burn crater
      const glow = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 1.6);
      glow.addColorStop(0, "rgba(34, 211, 238, 0.95)");
      glow.addColorStop(0.45, "rgba(15, 23, 42, 0.9)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.6, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Bullet / Buckshot / Rail hole with shadow depth & light rim
      ctx.fillStyle = "rgba(18, 14, 10, 0.92)";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.85, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 240, 200, 0.38)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.95, 0.25, Math.PI * 1.1);
      ctx.stroke();

      // Short crack lines for higher strength rounds
      if (strength >= 40) {
        ctx.strokeStyle = "rgba(20, 15, 10, 0.68)";
        ctx.lineWidth = 1.1;
        for (let i = 0; i < 3; i++) {
          const ang = Math.random() * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * r * 1.7, cy + Math.sin(ang) * r * 1.7);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }
}
