import { TOWER_RADIUS, WORLD_H } from "./config.js";

const TEX_W = TOWER_RADIUS * 2; // 92
const TEX_H = WORLD_H;          // 800

const TOWER_TEX_PATHS = [
  "/assets/towers/stone.webp",
  "/assets/towers/steel.webp",
  "/assets/towers/concrete.webp",
  "/assets/towers/space.webp",
];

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

    this.imgCache = new Map();
    this.currentStage = null;
    this.paintedLoaded = false;

    for (const path of TOWER_TEX_PATHS) {
      const img = new Image();
      img.onload = () => {
        if (this.currentStage && this.currentStage.towerTexture === path && !this.paintedLoaded) {
          this.initStage(this.currentStage);
        }
      };
      img.src = path;
      this.imgCache.set(path, img);
    }
  }

  initStage(stage) {
    this.currentStage = stage;
    const texImg = stage.towerTexture ? this.imgCache.get(stage.towerTexture) : null;
    this.paintedLoaded = Boolean(texImg && texImg.complete && texImg.naturalWidth > 0);
    this._paintBaseTower(this.leftCtx, stage, texImg, false);
    this._paintBaseTower(this.rightCtx, stage, texImg, true);
  }

  _paintBaseTower(ctx, stage, texImg, mirror) {
    ctx.clearRect(0, 0, TEX_W, TEX_H);

    if (texImg && texImg.complete && texImg.naturalWidth > 0) {
      ctx.save();
      if (mirror) {
        ctx.translate(TEX_W, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(texImg, 0, 0, TEX_W, TEX_H);
      ctx.restore();

      // Subtle atmospheric stage tint
      ctx.fillStyle = stage.towerBase;
      ctx.globalAlpha = 0.14;
      ctx.fillRect(0, 0, TEX_W, TEX_H);
      ctx.globalAlpha = 1;
    } else {
      const grad = ctx.createLinearGradient(0, 0, TEX_W, 0);
      grad.addColorStop(0.0, stage.towerDark);
      grad.addColorStop(0.28, stage.towerLight);
      grad.addColorStop(0.65, stage.towerBase);
      grad.addColorStop(1.0, stage.towerDark);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, TEX_W, TEX_H);
    }

    // Cylindrical edge depth wrap shadow
    const wrap = ctx.createLinearGradient(0, 0, TEX_W, 0);
    wrap.addColorStop(0.0, "rgba(6, 8, 6, 0.58)");
    wrap.addColorStop(0.20, "rgba(255, 250, 235, 0.08)");
    wrap.addColorStop(0.55, "rgba(0, 0, 0, 0.04)");
    wrap.addColorStop(0.84, "rgba(6, 8, 6, 0.42)");
    wrap.addColorStop(1.0, "rgba(6, 8, 6, 0.65)");
    ctx.fillStyle = wrap;
    ctx.fillRect(0, 0, TEX_W, TEX_H);
  }

  stampDecal(team, worldY, hitU, ammoType = "bullet", strength = 45, craterRadius = 5) {
    const ctx = team === 0 ? this.leftCtx : this.rightCtx;
    const cx = Math.round((hitU * 0.5 + 0.5) * TEX_W);
    const cy = Math.round(Math.max(8, Math.min(TEX_H - 8, worldY)));
    const r = Math.max(2.5, craterRadius * (0.75 + strength / 160));

    ctx.save();
    if (ammoType === "explosive") {
      // Heavy blackened blast crater with chipped rim and radiating fracture cracks
      const soot = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 2.1);
      soot.addColorStop(0, "rgba(10, 8, 6, 0.96)");
      soot.addColorStop(0.55, "rgba(28, 22, 18, 0.85)");
      soot.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = soot;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 2.1, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#0b0908";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(12, 10, 8, 0.85)";
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 8; i++) {
        const ang = (i / 8) * Math.PI * 2 + Math.random() * 0.4;
        const len = r * (1.2 + Math.random() * 1.1);
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(ang) * len * 0.55, cy + Math.sin(ang) * len * 0.55);
        ctx.lineTo(cx + Math.cos(ang + 0.16) * len, cy + Math.sin(ang + 0.16) * len);
        ctx.stroke();
      }

      ctx.strokeStyle = "rgba(245, 225, 185, 0.42)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.9, 0.25, Math.PI * 1.15);
      ctx.stroke();
    } else if (ammoType === "plasma") {
      const burn = ctx.createRadialGradient(cx, cy, 1, cx, cy, r * 1.65);
      burn.addColorStop(0, "rgba(120, 232, 206, 0.95)");
      burn.addColorStop(0.45, "rgba(16, 28, 24, 0.92)");
      burn.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = burn;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.65, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Crisp realistic bullet bore hole + stone/metal spall rim
      ctx.fillStyle = "rgba(14, 12, 10, 0.92)";
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.82, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "rgba(255, 238, 200, 0.35)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.95, 0.25, Math.PI * 1.1);
      ctx.stroke();

      if (strength >= 44) {
        ctx.strokeStyle = "rgba(15, 12, 10, 0.72)";
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const ang = Math.random() * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + Math.cos(ang) * r * 1.8, cy + Math.sin(ang) * r * 1.8);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  stampBlood(team, worldY, hitU) {
    const ctx = team === 0 ? this.leftCtx : this.rightCtx;
    const cx = Math.round((hitU * 0.5 + 0.5) * TEX_W);
    const cy = Math.round(Math.max(8, Math.min(TEX_H - 14, worldY)));
    ctx.save();
    ctx.fillStyle = "rgba(130, 18, 18, 0.85)";
    ctx.beginPath();
    ctx.ellipse(cx, cy, 4.2, 2.8, 0.2, 0, Math.PI * 2);
    ctx.fill();
    // Vertical blood drip streak
    ctx.strokeStyle = "rgba(165, 24, 24, 0.75)";
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(cx, cy + 2);
    ctx.lineTo(cx + (Math.random() - 0.5) * 2, cy + 9);
    ctx.stroke();
    ctx.restore();
  }
}
