import {
  FLOOR_YS,
  PX_H,
  PX_SCALE,
  PX_W,
  TOWER_LEFT_X,
  TOWER_RIGHT_X,
  TOWER_RADIUS,
  WORLD_H,
  WORLD_W,
  getOutfit,
  getStage,
} from "./config.js";
import { t } from "./i18n.js";
import {
  drawPixelBattleship,
  drawPixelHelicopter,
  drawPixelJet,
  drawPixelSpaceship,
  drawPixelTank,
} from "./pixelSprites.js";
import { drawArticulatedSoldier } from "./soldierRig.js";

function p(v) {
  return Math.round(v * PX_SCALE);
}

const BG_PATHS = [
  "/assets/bg/bg_desert.webp",
  "/assets/bg/bg_jungle.webp",
  "/assets/bg/bg_battleship.webp",
  "/assets/bg/bg_winter.webp",
  "/assets/bg/bg_city.webp",
  "/assets/bg/bg_space.webp",
];

export class GameRenderer {
  constructor(canvas, towerTextures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.towerTextures = towerTextures;

    // 450x800 Hi-Bit Pixel Buffer (imageSmoothingEnabled = false)
    this.pxCanvas = document.createElement("canvas");
    this.pxCanvas.width = PX_W;
    this.pxCanvas.height = PX_H;
    this.pxCtx = this.pxCanvas.getContext("2d");
    this.pxCtx.imageSmoothingEnabled = false;

    this.bgCache = new Map();
    for (const path of BG_PATHS) {
      const img = new Image();
      img.src = path;
      this.bgCache.set(path, img);
    }

    this.particles = [];
    this.casings = [];
    this.popups = [];
    this.ambient = [];
    this.shootingStars = [];
    this.bgExplosions = [];
    this.lights = [];
    this.shake = 0;
    this.lastBiome = null;
    this.thumbGesture = null;
    this.lang = "tr";
    this.localPlayerId = 0;
    this.bgSpawnTimer = 0;
  }

  setLang(lang) {
    this.lang = lang;
  }

  setLocalPlayerId(id) {
    this.localPlayerId = id ?? 0;
  }

  setThumbGesture(g) {
    this.thumbGesture = g;
  }

  resetForStage(stageIndex) {
    const stage = getStage(stageIndex);
    this.towerTextures.initStage(stage);
    this.particles = [];
    this.casings = [];
    this.popups = [];
    this.lights = [];
    this.bgExplosions = [];
    this.shootingStars = [];
    this.shake = 0;
    this.lastBiome = stage.biome;
    this._seedAmbient(stage);
  }

  _seedAmbient(stage) {
    this.ambient = [];
    const count = stage.particleType === "stars" || stage.particleType === "nebula" ? 75 : 44;
    for (let i = 0; i < count; i++) {
      this.ambient.push({
        x: Math.random() * PX_W,
        y: Math.random() * PX_H,
        vx: (Math.random() - 0.5) * 28,
        vy: stage.particleType === "embers" ? -(24 + Math.random() * 44) : 28 + Math.random() * 56,
        size: 2,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  handleEvent(evt, stageIndex) {
    const stage = getStage(stageIndex);
    if (evt.type === "shot") {
      this._spawnMuzzleParticles(p(evt.x), p(evt.y), evt.dir, evt.color, evt.ammoType);
      this.lights.push({
        x: p(evt.x),
        y: p(evt.y),
        color: evt.ammoType === "plasma" ? "#78e0c8" : "#ffba52",
        intensity: evt.ammoType === "explosive" || evt.ammoType === "rail" ? 0.95 : 0.58,
        life: 0.14,
        maxLife: 0.14,
      });
      this.casings.push({
        x: p(evt.x) - evt.dir * 8,
        y: p(evt.y) + 4,
        vx: -evt.dir * (40 + Math.random() * 45),
        vy: -(72 + Math.random() * 45),
        life: 0.85,
      });
      if (evt.ammoType === "explosive" || evt.ammoType === "rail") {
        this.shake = Math.max(this.shake, 7);
      }
    } else if (evt.type === "tower_decal") {
      this.towerTextures.stampDecal(evt.team, evt.y, evt.hitU, evt.ammoType, evt.strength, evt.craterRadius);
      this._spawnImpactParticles(p(evt.x), p(evt.y), evt.ammoType, stage);
      if (evt.ammoType === "explosive") {
        this.shake = Math.max(this.shake, 16);
        this.lights.push({
          x: p(evt.x),
          y: p(evt.y),
          color: "#ff9933",
          intensity: 1.0,
          life: 0.34,
          maxLife: 0.34,
        });
      }
    } else if (evt.type === "hit") {
      this.shake = Math.max(this.shake, 8);
      this.popups.push({
        x: p(evt.x),
        y: p(evt.y) - 10,
        vy: -36,
        text: evt.shielded ? `ARM -${evt.damage}` : `-${evt.damage}`,
        color: evt.shielded ? "#a3d497" : "#ffd27a",
        life: 0.95,
      });
    } else if (evt.type === "bleed" || evt.type === "bleed_drip") {
      const bx = p(evt.x);
      const by = p(evt.y);
      const count = evt.type === "bleed" ? 12 : 4;
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: bx,
          y: by,
          vx: (evt.dir || 0) * (20 + Math.random() * 70) + (Math.random() - 0.5) * 56,
          vy: evt.type === "bleed" ? -(20 + Math.random() * 50) : 16 + Math.random() * 28,
          size: 2,
          color: i % 2 === 0 ? "#c92a2a" : "#7a1212",
          gravity: 240,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
        });
      }
      if (evt.type === "bleed" && evt.team !== undefined) {
        this.towerTextures.stampBlood(evt.team, evt.y + 12, (Math.random() - 0.5) * 0.8);
      }
    } else if (evt.type === "gas_deploy") {
      this._spawnGasBurst(p(evt.x), p(evt.y), evt.kind);
    } else if (evt.type === "airstrike_call") {
      this.shake = Math.max(this.shake, 10);
      this.popups.push({
        x: PX_W / 2,
        y: 104,
        vy: -12,
        text: "CAS AIRSTRIKE!",
        color: "#ff9b3d",
        life: 1.6,
        big: true,
      });
    } else if (evt.type === "ko") {
      this.shake = Math.max(this.shake, 16);
      this.popups.push({
        x: p(evt.x),
        y: p(evt.y) - 16,
        vy: -24,
        text: "K.O!",
        color: "#e04838",
        life: 1.4,
        big: true,
      });
    }
  }

  _spawnMuzzleParticles(x, y, dir, color, ammoType) {
    const count = ammoType === "buckshot" ? 12 : 5;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: dir * (70 + Math.random() * 110),
        vy: (Math.random() - 0.5) * 70,
        size: i % 2 === 0 ? 4 : 2,
        color: i % 2 === 0 ? "#fff4c2" : color,
        gravity: 32,
        life: 0.16 + Math.random() * 0.1,
        maxLife: 0.26,
      });
    }
  }

  _spawnImpactParticles(x, y, ammoType, stage) {
    const isBoom = ammoType === "explosive";
    const count = isBoom ? 30 : 8;
    const chipColor = ammoType === "plasma" ? "#78e0c8" : stage.towerLight;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * (isBoom ? 240 : 120),
        vy: (Math.random() - 0.7) * (isBoom ? 230 : 110),
        size: isBoom ? (i % 3 === 0 ? 6 : 4) : 2,
        color: isBoom ? (i % 3 === 0 ? "#fff4c2" : i % 2 === 0 ? "#f97316" : "#3a3530") : chipColor,
        gravity: isBoom ? 190 : 320,
        life: isBoom ? 0.45 + Math.random() * 0.4 : 0.25 + Math.random() * 0.18,
        maxLife: 0.85,
      });
    }
    if (isBoom) {
      for (let s = 0; s < 8; s++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 28,
          y: y + (Math.random() - 0.5) * 16,
          vx: (Math.random() - 0.5) * 36,
          vy: -(32 + Math.random() * 44),
          size: 8 + (s % 3) * 4,
          color: s % 2 === 0 ? "#2b2a27" : "#4a4640",
          gravity: -12,
          life: 0.9 + Math.random() * 0.5,
          maxLife: 1.4,
        });
      }
    }
  }

  _spawnGasBurst(x, y, kind) {
    const colA = kind === "teargas" ? "#9ba632" : "#9ea89e";
    const colB = kind === "teargas" ? "#6c7522" : "#5e665e";
    for (let i = 0; i < 16; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 64,
        vy: -(16 + Math.random() * 36),
        size: 6 + (i % 3) * 3,
        color: i % 2 === 0 ? colA : colB,
        gravity: -8,
        life: 0.8 + Math.random() * 0.4,
        maxLife: 1.2,
      });
    }
  }

  stepEffects(dt, stage, time) {
    this.shake = Math.max(0, this.shake - dt * 42);

    this.bgSpawnTimer -= dt;
    if (this.bgSpawnTimer <= 0) {
      if (stage.liveScene === "lunar_spacebattle" || stage.liveScene === "nebula_spacebattle") {
        this.bgSpawnTimer = 0.7 + Math.random() * 1.1;
        this.shootingStars.push({
          x: Math.random() * PX_W,
          y: Math.random() * (PX_H * 0.55),
          vx: (Math.random() < 0.5 ? 1 : -1) * (190 + Math.random() * 170),
          vy: 56 + Math.random() * 64,
          life: 0.55,
        });
        if (Math.random() < 0.65) {
          const ex = 60 + Math.random() * (PX_W - 120);
          const ey = 130 + Math.random() * 360;
          this.bgExplosions.push({ x: ex, y: ey, life: 0.55, maxLife: 0.55, color: "#ff9933" });
          this.lights.push({ x: ex, y: ey, color: "#ff9933", intensity: 0.45, life: 0.25, maxLife: 0.25 });
        }
      } else if (stage.liveScene === "city_bombers" || stage.liveScene === "battleship_cannons") {
        this.bgSpawnTimer = 1.2 + Math.random() * 1.4;
        const ex = 130 + Math.random() * 190;
        const ey = stage.liveScene === "battleship_cannons" ? 420 + Math.random() * 130 : 380 + Math.random() * 180;
        this.bgExplosions.push({ x: ex, y: ey, life: 0.65, maxLife: 0.65, color: "#ff8c2b" });
        this.lights.push({ x: ex, y: ey, color: "#ff9b3d", intensity: 0.55, life: 0.3, maxLife: 0.3 });
      } else {
        this.bgSpawnTimer = 1.8 + Math.random() * 1.5;
        if (Math.random() < 0.55) {
          const ex = 150 + Math.random() * 150;
          const ey = 500 + Math.random() * 120;
          this.bgExplosions.push({ x: ex, y: ey, life: 0.5, maxLife: 0.5, color: "#f59e0b" });
          this.lights.push({ x: ex, y: ey, color: "#f59e0b", intensity: 0.35, life: 0.22, maxLife: 0.22 });
        }
      }
    }

    this.shootingStars = this.shootingStars.filter((s) => {
      s.life -= dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      return s.life > 0;
    });
    this.bgExplosions = this.bgExplosions.filter((e) => {
      e.life -= dt;
      return e.life > 0;
    });
    this.lights = this.lights.filter((l) => {
      l.life -= dt;
      return l.life > 0;
    });

    for (const a of this.ambient) {
      a.phase += dt * 2.2;
      if (stage.particleType === "rain") {
        a.x -= 96 * dt;
        a.y += 440 * dt;
      } else if (stage.particleType === "snow") {
        a.x += Math.sin(a.phase) * 28 * dt;
        a.y += 64 * dt;
      } else if (stage.particleType === "stars" || stage.particleType === "nebula") {
        // twinkle
      } else {
        a.x += (a.vx + Math.sin(a.phase) * 16) * dt;
        a.y += a.vy * dt;
      }
      if (a.y > PX_H + 10) {
        a.y = -10;
        a.x = Math.random() * PX_W;
      } else if (a.y < -10) {
        a.y = PX_H + 10;
        a.x = Math.random() * PX_W;
      }
      if (a.x < -10) a.x = PX_W + 10;
      if (a.x > PX_W + 10) a.x = -10;
    }

    this.particles = this.particles.filter((pt) => {
      pt.life -= dt;
      if (pt.life <= 0) return false;
      pt.vy += pt.gravity * dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      return true;
    });

    this.casings = this.casings.filter((c) => {
      c.life -= dt;
      if (c.life <= 0) return false;
      c.vy += 380 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      return true;
    });

    this.popups = this.popups.filter((pop) => {
      pop.life -= dt;
      if (pop.life <= 0) return false;
      pop.y += pop.vy * dt;
      return true;
    });
  }

  _dominantLight() {
    let best = null;
    for (const l of this.lights) {
      const eff = l.intensity * (l.life / l.maxLife);
      if (!best || eff > best.intensity) {
        best = { x: l.x, y: l.y, color: l.color, intensity: eff };
      }
    }
    return best;
  }

  render(sim, dt = 1 / 60) {
    const stage = getStage(sim.stageIndex);
    if (this.lastBiome !== stage.biome) {
      this.resetForStage(sim.stageIndex);
    }
    this.stepEffects(dt, stage, sim.time);

    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const pctx = this.pxCtx;
    pctx.save();
    pctx.imageSmoothingEnabled = false;

    if (this.shake > 0.4) {
      pctx.translate(
        Math.round((Math.random() - 0.5) * this.shake),
        Math.round((Math.random() - 0.5) * this.shake)
      );
    }

    const lightFlash = this._dominantLight();

    this._drawLiveBackground(pctx, stage, sim.time);
    this._drawLowFog(pctx, stage, sim.time);
    this._drawAmbient(pctx, stage, sim.time);

    const entries = sim.soldiers.map((s) => ({
      s,
      pos: sim.getSoldierWorldPos(s),
    }));

    const isBehindTower = (e) =>
      e.pos.frontSign < -0.15 && Math.abs(e.pos.x - e.pos.towerX) < TOWER_RADIUS + 12;

    // 1. Back-half spiral stairs wrapping BEHIND both cylinders
    this._drawSpiralStairsPass(pctx, 0, p(TOWER_LEFT_X), stage, "back");
    this._drawSpiralStairsPass(pctx, 1, p(TOWER_RIGHT_X), stage, "back");

    // 2. Soldiers climbing behind the towers
    for (const e of entries) {
      if (e.s.state !== "dead" && isBehindTower(e)) {
        this._drawSoldier(pctx, sim, stage, e, true, lightFlash);
      }
    }

    // 3. Cylindrical Tower Columns (with persistent craters, decals, & blood)
    this._drawTowerColumn(pctx, 0, p(TOWER_LEFT_X), stage, lightFlash);
    this._drawTowerColumn(pctx, 1, p(TOWER_RIGHT_X), stage, lightFlash);

    // 4. Front-half spiral stairs, handrails, and 5 floor landings IN FRONT of towers
    this._drawSpiralStairsPass(pctx, 0, p(TOWER_LEFT_X), stage, "front");
    this._drawSpiralStairsPass(pctx, 1, p(TOWER_RIGHT_X), stage, "front");
    this._drawFloorLandings(pctx, 0, p(TOWER_LEFT_X), stage);
    this._drawFloorLandings(pctx, 1, p(TOWER_RIGHT_X), stage);

    // 5. Front / Outer-Cover / Inner-Exposed Soldiers
    for (const e of entries) {
      if (e.s.state !== "dead" && !isBehindTower(e)) {
        this._drawSoldier(pctx, sim, stage, e, false, lightFlash);
      }
    }

    // 6. Active Airstrike Jets diving diagonally
    this._drawAirstrikeJets(pctx, sim);

    // 7. Projectiles, Smoke, CS Gas, Particles, & Chaotic Lighting Flash
    this._drawProjectiles(pctx, sim.projectiles);
    this._drawZones(pctx, sim, sim.time);
    this._drawParticles(pctx);

    if (lightFlash && lightFlash.intensity > 0.25) {
      pctx.fillStyle = lightFlash.color;
      pctx.globalAlpha = Math.min(0.16, lightFlash.intensity * 0.16);
      pctx.fillRect(0, 0, PX_W, PX_H);
      pctx.globalAlpha = 1;
    }

    this._drawPopups(pctx);

    if (this.thumbGesture && this.thumbGesture.active) {
      this._drawThumbCompass(pctx, this.thumbGesture);
    }

    pctx.restore();

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(this.pxCanvas, 0, 0, targetW, targetH);
  }

  _drawLiveBackground(ctx, stage, time) {
    const bgImg = stage.bgImage ? this.bgCache.get(stage.bgImage) : null;
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, 0, 0, PX_W, PX_H);
      // Subtle atmospheric tint per stage so every theater feels distinct
      ctx.fillStyle = stage.sky[0];
      ctx.globalAlpha = 0.18;
      ctx.fillRect(0, 0, PX_W, PX_H);
      ctx.globalAlpha = 1;
    } else {
      const bands = 16;
      const bandH = Math.ceil(PX_H / bands);
      for (let i = 0; i < bands; i++) {
        ctx.fillStyle = i < 5 ? stage.sky[0] : i < 11 ? stage.sky[1] : stage.sky[2];
        ctx.fillRect(0, i * bandH, PX_W, bandH);
      }
    }

    const scene = stage.liveScene;

    if (scene === "desert_tanks") {
      const t1x = ((time * 32) % (PX_W + 140)) - 70;
      const t2x = PX_W - ((time * 24 + 180) % (PX_W + 140)) + 70;
      const flash1 = Math.floor(time * 2.2) % 7 === 0;
      drawPixelTank(ctx, t1x, 704, 1, flash1, false);
      drawPixelTank(ctx, t2x, 748, -1, false, false);
    } else if (scene === "winter_tanks") {
      const t1x = ((time * 26) % (PX_W + 140)) - 70;
      drawPixelTank(ctx, t1x, 728, 1, Math.floor(time * 2) % 6 === 0, true);
    } else if (scene === "battleship_cannons") {
      const firing = Math.floor(time * 2.5) % 5 === 0;
      drawPixelBattleship(ctx, 225 + Math.sin(time * 0.6) * 18, 560, firing);
    } else if (scene === "jungle_heli") {
      const hx = ((time * 52) % (PX_W + 140)) - 70;
      drawPixelHelicopter(ctx, hx, 196 + Math.sin(time * 2) * 10, time);
      ctx.fillStyle = Math.floor(time * 8) % 2 === 0 ? "#e06d2b" : "#9c3814";
      ctx.fillRect(216, 706, 18, 10);
    } else if (scene === "city_bombers") {
      const jx = ((time * 136) % (PX_W + 160)) - 80;
      const jy = 250 - (jx / PX_W) * 70;
      drawPixelJet(ctx, jx, jy, -0.22, true);
    } else if (scene === "launch_rockets" || scene === "volcano_eruption") {
      const ry = 640 - ((time * 76) % 580);
      ctx.fillStyle = "#aeb8b0";
      ctx.fillRect(220, Math.round(ry), 10, 34);
      ctx.fillStyle = "#ff9933";
      ctx.fillRect(222, Math.round(ry + 34), 6, 22);
    } else if (scene === "sky_dogfight" || scene === "stratosphere_jets") {
      const j1 = ((time * 144) % (PX_W + 140)) - 70;
      const j2 = PX_W - ((time * 128 + 80) % (PX_W + 140)) + 70;
      drawPixelJet(ctx, j1, 236, 0.08, true);
      drawPixelJet(ctx, j2, 330, Math.PI - 0.1, true);
    } else if (scene === "lunar_spacebattle" || scene === "nebula_spacebattle") {
      for (const st of this.shootingStars) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(st.x), Math.round(st.y), 4, 2);
        ctx.fillStyle = "#a3d497";
        ctx.fillRect(Math.round(st.x - st.vx * 0.04), Math.round(st.y - st.vy * 0.04), 4, 2);
      }
      const s1 = ((time * 104) % (PX_W + 120)) - 60;
      const s2 = PX_W - ((time * 92 + 100) % (PX_W + 120)) + 60;
      drawPixelSpaceship(ctx, s1, 240 + Math.sin(time * 2) * 28, 1, "#78e0c8");
      drawPixelSpaceship(ctx, s2, 350 + Math.cos(time * 2.2) * 24, -1, "#e05b44");
    }

    for (const ex of this.bgExplosions) {
      const k = 1 - ex.life / ex.maxLife;
      const r = Math.round(8 + k * 22);
      ctx.fillStyle = k < 0.4 ? "#fff4c2" : k < 0.75 ? ex.color : "#38322e";
      ctx.fillRect(Math.round(ex.x - r / 2), Math.round(ex.y - r / 2), r, r);
    }
  }

  _drawLowFog(ctx, stage, time) {
    ctx.fillStyle = stage.requiresOxygenSuit ? "rgba(120,224,200,0.06)" : "rgba(195,210,190,0.10)";
    for (let i = 0; i < 6; i++) {
      const fx = ((time * (12 + i * 2) + i * 84) % (PX_W + 120)) - 60;
      const fy = 560 + i * 40;
      ctx.fillRect(Math.round(fx), fy, 84, 8);
    }
  }

  _drawAmbient(ctx, stage, time) {
    const pt = stage.particleType;
    for (const a of this.ambient) {
      const ax = Math.round(a.x);
      const ay = Math.round(a.y);
      if (pt === "stars" || pt === "nebula") {
        ctx.fillStyle = Math.sin(time * 2 + a.phase) > 0 ? "#e8f0e8" : "#6c7a6e";
        ctx.fillRect(ax, ay, 2, 2);
      } else if (pt === "rain") {
        ctx.fillStyle = "rgba(180,205,190,0.52)";
        ctx.fillRect(ax, ay, 2, 9);
      } else if (pt === "snow") {
        ctx.fillStyle = "rgba(235,242,245,0.82)";
        ctx.fillRect(ax, ay, 2, 2);
      } else if (pt === "embers") {
        ctx.fillStyle = "rgba(245,140,45,0.8)";
        ctx.fillRect(ax, ay, 2, 2);
      } else {
        ctx.fillStyle = "rgba(215,190,145,0.3)";
        ctx.fillRect(ax, ay, 2, 2);
      }
    }
  }

  _drawTowerColumn(ctx, team, towerX, stage, lightFlash) {
    const r = p(TOWER_RADIUS); // 46
    const x0 = towerX - r;
    const w = r * 2; // 92

    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(x0 + 5, 0, w, PX_H);

    ctx.drawImage(team === 0 ? this.towerTextures.leftCanvas : this.towerTextures.rightCanvas, x0, 0, w, PX_H);

    if (lightFlash && lightFlash.intensity > 0.25) {
      ctx.fillStyle = lightFlash.color;
      ctx.globalAlpha = Math.min(0.32, lightFlash.intensity * 0.32);
      ctx.fillRect(team === 0 ? x0 + w - 4 : x0, 0, 4, PX_H);
      ctx.globalAlpha = 1;
    }

    ctx.fillStyle = "#0a0d0a";
    ctx.fillRect(x0, 0, 2, PX_H);
    ctx.fillRect(x0 + w - 2, 0, 2, PX_H);
  }

  /**
   * Draws a continuous 3D-wrapping spiral staircase around the cylindrical tower!
   * pass = 'back' draws rear treads (behind pipe); pass = 'front' draws front treads & handrail.
   */
  _drawSpiralStairsPass(ctx, team, towerX, stage, pass) {
    const dir = team === 0 ? 1 : -1;
    const innerR = TOWER_RADIUS - 2;
    const outerR = TOWER_RADIUS + 20;
    const midR = (innerR + outerR) * 0.5;
    const stepsPerFloor = 16;

    const treadTop = stage.towerLight;
    const treadFront = stage.collarColor;
    const railCol = "#8a9486";
    const darkInk = "#0a0d0a";

    let prevRailX = null;
    let prevRailY = null;

    for (let f = 0; f < FLOOR_YS.length - 1; f++) {
      const yBottom = FLOOR_YS[f];
      const yTop = FLOOR_YS[f + 1];

      for (let s = 0; s <= stepsPerFloor; s++) {
        const frac = s / stepsPerFloor;
        const y = Math.round(yBottom + (yTop - yBottom) * frac);
        // Matches sim.js spiral_up helix: PI (cover) -> +PI/2 (front) -> 0 (inner) -> -PI/2 (rear) -> -PI (next cover)
        const phi = Math.PI - frac * Math.PI * 2;
        const frontSin = Math.sin(phi);
        const isFront = frontSin >= 0;

        const xIn = towerX + dir * Math.cos(phi) * innerR;
        const xOut = towerX + dir * Math.cos(phi) * outerR;
        const xMid = towerX + dir * Math.cos(phi) * midR;
        const railY = y - 16;

        if ((pass === "front" && isFront) || (pass === "back" && !isFront)) {
          const minX = Math.round(Math.min(xIn, xOut));
          const spanW = Math.max(8, Math.round(Math.abs(xOut - xIn)));

          // Cast shadow onto cylinder wall for front treads
          if (isFront) {
            ctx.fillStyle = "rgba(0,0,0,0.34)";
            ctx.fillRect(minX, y + 4, spanW, 4);
          }

          // Steel/stone stair tread + beveled riser + under-bracket
          ctx.fillStyle = darkInk;
          ctx.fillRect(minX - 1, y - 1, spanW + 2, 7);
          ctx.fillStyle = isFront ? treadTop : stage.towerDark;
          ctx.fillRect(minX, y, spanW, 2);
          ctx.fillStyle = treadFront;
          ctx.fillRect(minX, y + 2, spanW, 3);

          // Vertical baluster post & helical handrail
          ctx.fillStyle = darkInk;
          ctx.fillRect(Math.round(xOut) - 1, railY, 3, 16);
          ctx.fillStyle = railCol;
          ctx.fillRect(Math.round(xOut), railY, 1, 15);

          if (prevRailX !== null) {
            ctx.strokeStyle = darkInk;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(prevRailX, prevRailY);
            ctx.lineTo(Math.round(xOut), railY);
            ctx.stroke();

            ctx.strokeStyle = isFront ? "#adb8a9" : "#4e574c";
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(prevRailX, prevRailY);
            ctx.lineTo(Math.round(xOut), railY);
            ctx.stroke();
          }
          prevRailX = Math.round(xOut);
          prevRailY = railY;
        } else {
          prevRailX = null;
          prevRailY = null;
        }

        // Keep midR reference available if needed
        void xMid;
      }
      prevRailX = null;
      prevRailY = null;
    }
  }

  _drawFloorLandings(ctx, team, towerX, stage) {
    const r = p(TOWER_RADIUS);
    const w = r * 2;
    for (let f = 0; f < FLOOR_YS.length; f++) {
      const fy = p(FLOOR_YS[f]);
      const cw = w + 38; // wide fortified cover + inner firing landing
      const cx0 = towerX - Math.floor(cw / 2);

      ctx.fillStyle = "#0a0d0a";
      ctx.fillRect(cx0 - 1, fy - 1, cw + 2, 17);
      ctx.fillStyle = stage.collarColor;
      ctx.fillRect(cx0, fy, cw, 10);
      ctx.fillRect(cx0 + 6, fy + 10, cw - 12, 5);

      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(cx0, fy, cw, 2);
      ctx.fillStyle = team === 0 ? "#78a86f" : "#c93b2b";
      ctx.fillRect(cx0 + 8, fy + 5, cw - 16, 2);
    }
  }

  _drawSoldier(ctx, sim, stage, entry, isRear, lightFlash) {
    const { s, pos } = entry;
    const outfit = getOutfit(stage.requiresOxygenSuit ? "galactic_o2" : s.outfitId);
    const sx = p(pos.x);
    const sy = p(pos.y);
    const facingDir = s.team === 0 ? 1 : -1;
    const breath = Math.sin(s.breathPhase);
    const breathAmp = 1.0 + s.adrenaline * 1.4 + (1 - s.hp / s.maxHp) * 1.5;
    const aimAngle =
      s.state === "peeking" || s.state === "firing"
        ? Math.atan2(s.aimY - s.y, Math.abs(TOWER_RIGHT_X - TOWER_LEFT_X))
        : -0.35;

    drawArticulatedSoldier(ctx, {
      x: sx,
      y: sy,
      facingDir,
      outfit,
      gear: s.gear,
      weaponId: s.weaponId,
      team: s.team,
      state: s.state,
      theta: s.theta,
      breath,
      breathAmp,
      aimAngle,
      muzzleFlash: s.muzzleFlash,
      recoil: s.recoil,
      flinch: s.flinch,
      peekBlend: s.peekBlend ?? 0,
      stairPhase: s.stairPhase ?? 0,
      isRear,
      requiresO2: stage.requiresOxygenSuit,
      coldBreath: stage.coldBreath,
      shieldHp: s.shieldHp,
      hp: s.hp,
      maxHp: s.maxHp,
      lightFlash,
    });

    this._drawSoldierOverhead(ctx, sim, s, sx, sy, isRear);
  }

  _drawSoldierOverhead(ctx, sim, s, sx, sy, isRear) {
    const oy = sy - 74;
    const isLocal = s.id === this.localPlayerId;

    if (isLocal) {
      ctx.fillStyle = "#a3d497";
      ctx.fillRect(sx - 4, oy - 14, 8, 3);
      ctx.fillRect(sx - 2, oy - 11, 4, 3);
    }

    const bw = 32;
    ctx.fillStyle = "#0a0d0a";
    ctx.fillRect(sx - bw / 2 - 1, oy - 6, bw + 2, 6);
    const pct = Math.max(0, s.hp / s.maxHp);
    ctx.fillStyle = s.team === 0 ? "#78a86f" : "#c93b2b";
    ctx.fillRect(sx - bw / 2, oy - 5, Math.round(bw * pct), 4);

    if (s.state === "peeking" && s.prepDuration > 0 && !isRear) {
      const pp = Math.min(1, s.prepTimer / s.prepDuration);
      ctx.fillStyle = "#d4742c";
      ctx.fillRect(sx - 12, oy - 10, Math.round(24 * pp), 2);
    }

    if (isLocal && (s.state === "peeking" || s.state === "firing")) {
      const tx = p(sim.getTowerX(1 - s.team));
      const ty = p(s.aimY - 32);
      ctx.strokeStyle = "rgba(163, 212, 151, 0.55)";
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(sx + (s.team === 0 ? 18 : -18), sy - 32);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "#a3d497";
      ctx.strokeRect(tx - 8, ty - 8, 16, 16);
    }

    if ((s.queuedPeek || s.slotBlockedTimer > 0) && isLocal) {
      ctx.fillStyle = "#d4742c";
      ctx.fillRect(sx - 32, oy - 26, 64, 13);
      ctx.fillStyle = "#0a0d0a";
      ctx.font = "bold 9px monospace";
      ctx.textAlign = "center";
      ctx.fillText(t(this.lang, "turnWait"), sx, oy - 16);
    }
  }

  _drawAirstrikeJets(ctx, sim) {
    for (const a of sim.airstrikes) {
      const progress = a.t / 1.4;
      if (progress < 0 || progress > 1.2) continue;
      const startX = a.targetTeam === 1 ? 30 : PX_W - 30;
      const endX = a.targetTeam === 1 ? PX_W - 50 : 50;
      const jx = startX + (endX - startX) * progress;
      const jy = 26 + progress * 96;
      const ang = a.targetTeam === 1 ? 0.25 : Math.PI - 0.25;
      drawPixelJet(ctx, jx, jy, ang, true);
    }
  }

  _drawProjectiles(ctx, projectiles) {
    for (const pr of projectiles) {
      const x = p(pr.x);
      const y = p(pr.y);
      if (pr.isAirstrikeBomb) {
        ctx.fillStyle = "#262b26";
        ctx.fillRect(x - 4, y - 4, 8, 8);
        ctx.fillStyle = "#ff9b3d";
        ctx.fillRect(x - 2, y - 8, 4, 4);
      } else if (pr.ammoType === "explosive" || pr.canisterType) {
        ctx.fillStyle = pr.color || "#d4742c";
        ctx.fillRect(x - 4, y - 4, 8, 8);
        ctx.fillStyle = "#fff4c2";
        ctx.fillRect(x - 1, y - 1, 2, 2);
      } else {
        ctx.fillStyle = pr.color || "#ffd27a";
        ctx.fillRect(x - 3, y - 2, 6, 3);
      }
    }
  }

  _drawZones(ctx, sim, time) {
    for (const z of sim.smokeZones) {
      const zx = p(z.x);
      const zy = p(z.y);
      const zr = p(z.radius);
      const fade = Math.min(1, z.life / 1.2);
      ctx.save();
      ctx.globalAlpha = 0.72 * fade;
      for (let i = 0; i < 10; i++) {
        const ang = i * 0.63 + time * 0.7;
        const ox = Math.round(zx + Math.cos(ang) * (zr * 0.45));
        const oy = Math.round(zy + Math.sin(ang * 1.3) * (zr * 0.35));
        const sz = 24 + (i % 4) * 6;
        ctx.fillStyle = i % 2 === 0 ? "#859185" : "#4a524a";
        ctx.fillRect(ox - sz / 2, oy - sz / 2, sz, sz);
      }
      ctx.restore();
    }

    for (const z of sim.gasZones) {
      const zx = p(z.x);
      const zy = p(z.y);
      const zr = p(z.radius);
      const fade = Math.min(1, z.life / 1.2);
      ctx.save();
      ctx.globalAlpha = 0.62 * fade;
      for (let i = 0; i < 10; i++) {
        const ang = i * 0.63 - time * 0.9;
        const ox = Math.round(zx + Math.cos(ang) * (zr * 0.42));
        const oy = Math.round(zy + Math.sin(ang * 1.2) * (zr * 0.32));
        const sz = 22 + (i % 3) * 8;
        ctx.fillStyle = i % 2 === 0 ? "#a8b336" : "#67701d";
        ctx.fillRect(ox - sz / 2, oy - sz / 2, sz, sz);
      }
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (const c of this.casings) {
      ctx.fillStyle = "#e6b85c";
      ctx.fillRect(Math.round(c.x), Math.round(c.y), 4, 2);
    }

    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(Math.round(pt.x), Math.round(pt.y), pt.size, pt.size);
      ctx.restore();
    }
  }

  _drawPopups(ctx) {
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = pop.big ? "bold 18px monospace" : "bold 13px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0a0d0a";
      ctx.fillText(pop.text, Math.round(pop.x) + 2, Math.round(pop.y) + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, Math.round(pop.x), Math.round(pop.y));
      ctx.restore();
    }
  }

  _drawThumbCompass(ctx, g) {
    const sx = p(g.startX);
    const sy = p(g.startY);
    const cx = p(g.curX);
    const cy = p(g.curY);
    ctx.save();
    ctx.strokeStyle = "rgba(163, 212, 151, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(sx - 30, sy - 30, 60, 60);

    const dx = cx - sx;
    const dy = cy - sy;
    const dist = Math.hypot(dx, dy);
    const maxR = 28;
    const nx = Math.round(dist > maxR ? sx + (dx / dist) * maxR : cx);
    const ny = Math.round(dist > maxR ? sy + (dy / dist) * maxR : cy);

    ctx.fillStyle = g.action === "peek" ? "#d4742c" : g.action === "up" || g.action === "down" ? "#a3d497" : "#78a86f";
    ctx.fillRect(nx - 10, ny - 10, 20, 20);
    ctx.restore();
  }
}
