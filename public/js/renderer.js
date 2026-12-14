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
  drawPixelSoldier,
  drawPixelSpaceship,
  drawPixelTank,
} from "./pixelSprites.js";

function p(v) {
  return Math.round(v * PX_SCALE);
}

export class GameRenderer {
  constructor(canvas, towerTextures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.towerTextures = towerTextures;

    // Unified 8-bit pixel framebuffer (225x400)
    this.pxCanvas = document.createElement("canvas");
    this.pxCanvas.width = PX_W;
    this.pxCanvas.height = PX_H;
    this.pxCtx = this.pxCanvas.getContext("2d");
    this.pxCtx.imageSmoothingEnabled = false;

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
    const count = stage.particleType === "stars" || stage.particleType === "nebula" ? 65 : 36;
    for (let i = 0; i < count; i++) {
      this.ambient.push({
        x: Math.random() * PX_W,
        y: Math.random() * PX_H,
        vx: (Math.random() - 0.5) * 14,
        vy: stage.particleType === "embers" ? -(12 + Math.random() * 22) : 14 + Math.random() * 28,
        size: 1,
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
        intensity: evt.ammoType === "explosive" || evt.ammoType === "rail" ? 0.95 : 0.55,
        life: 0.14,
        maxLife: 0.14,
      });
      this.casings.push({
        x: p(evt.x) - evt.dir * 4,
        y: p(evt.y) + 2,
        vx: -evt.dir * (20 + Math.random() * 22),
        vy: -(36 + Math.random() * 22),
        life: 0.8,
      });
      if (evt.ammoType === "explosive" || evt.ammoType === "rail") {
        this.shake = Math.max(this.shake, 4.5);
      }
    } else if (evt.type === "tower_decal") {
      this.towerTextures.stampDecal(evt.team, evt.y, evt.hitU, evt.ammoType, evt.strength, evt.craterRadius);
      this._spawnImpactParticles(p(evt.x), p(evt.y), evt.ammoType, stage);
      if (evt.ammoType === "explosive") {
        this.shake = Math.max(this.shake, 11);
        this.lights.push({
          x: p(evt.x),
          y: p(evt.y),
          color: "#ff9933",
          intensity: 1.0,
          life: 0.32,
          maxLife: 0.32,
        });
      }
    } else if (evt.type === "hit") {
      this.shake = Math.max(this.shake, 5);
      this.popups.push({
        x: p(evt.x),
        y: p(evt.y) - 4,
        vy: -18,
        text: evt.shielded ? `ARM -${evt.damage}` : `-${evt.damage}`,
        color: evt.shielded ? "#a3d497" : "#ffd27a",
        life: 0.95,
      });
    } else if (evt.type === "bleed" || evt.type === "bleed_drip") {
      const bx = p(evt.x);
      const by = p(evt.y);
      const count = evt.type === "bleed" ? 10 : 3;
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: bx,
          y: by,
          vx: (evt.dir || 0) * (10 + Math.random() * 35) + (Math.random() - 0.5) * 28,
          vy: evt.type === "bleed" ? -(10 + Math.random() * 25) : 8 + Math.random() * 14,
          size: 1,
          color: i % 2 === 0 ? "#c92a2a" : "#7a1212",
          gravity: 120,
          life: 0.45 + Math.random() * 0.3,
          maxLife: 0.75,
        });
      }
      if (evt.type === "bleed" && evt.team !== undefined) {
        this.towerTextures.stampBlood(evt.team, evt.y + 8, (Math.random() - 0.5) * 0.8);
      }
    } else if (evt.type === "gas_deploy") {
      this._spawnGasBurst(p(evt.x), p(evt.y), evt.kind);
    } else if (evt.type === "airstrike_call") {
      this.shake = Math.max(this.shake, 6);
      this.popups.push({
        x: PX_W / 2,
        y: 52,
        vy: -6,
        text: "CAS AIRSTRIKE!",
        color: "#ff9b3d",
        life: 1.5,
        big: true,
      });
    } else if (evt.type === "ko") {
      this.shake = Math.max(this.shake, 10);
      this.popups.push({
        x: p(evt.x),
        y: p(evt.y) - 8,
        vy: -12,
        text: "K.O!",
        color: "#e04838",
        life: 1.4,
        big: true,
      });
    }
  }

  _spawnMuzzleParticles(x, y, dir, color, ammoType) {
    const count = ammoType === "buckshot" ? 9 : 4;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: dir * (35 + Math.random() * 55),
        vy: (Math.random() - 0.5) * 35,
        size: i % 2 === 0 ? 2 : 1,
        color: i % 2 === 0 ? "#fff4c2" : color,
        gravity: 16,
        life: 0.16 + Math.random() * 0.1,
        maxLife: 0.26,
      });
    }
  }

  _spawnImpactParticles(x, y, ammoType, stage) {
    const isBoom = ammoType === "explosive";
    const count = isBoom ? 26 : 6;
    const chipColor = ammoType === "plasma" ? "#78e0c8" : stage.towerLight;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * (isBoom ? 120 : 60),
        vy: (Math.random() - 0.7) * (isBoom ? 115 : 55),
        size: isBoom ? (i % 3 === 0 ? 3 : 2) : 1,
        color: isBoom ? (i % 3 === 0 ? "#fff4c2" : i % 2 === 0 ? "#f97316" : "#3a3530") : chipColor,
        gravity: isBoom ? 95 : 160,
        life: isBoom ? 0.45 + Math.random() * 0.4 : 0.25 + Math.random() * 0.18,
        maxLife: 0.85,
      });
    }
    if (isBoom) {
      // Rising dark pixel smoke plumes after blast
      for (let s = 0; s < 7; s++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 14,
          y: y + (Math.random() - 0.5) * 8,
          vx: (Math.random() - 0.5) * 18,
          vy: -(16 + Math.random() * 22),
          size: 4 + (s % 3),
          color: s % 2 === 0 ? "#2b2a27" : "#4a4640",
          gravity: -6,
          life: 0.9 + Math.random() * 0.5,
          maxLife: 1.4,
        });
      }
    }
  }

  _spawnGasBurst(x, y, kind) {
    const colA = kind === "teargas" ? "#9ba632" : "#9ea89e";
    const colB = kind === "teargas" ? "#6c7522" : "#5e665e";
    for (let i = 0; i < 14; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 12,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 32,
        vy: -(8 + Math.random() * 18),
        size: 3 + (i % 3),
        color: i % 2 === 0 ? colA : colB,
        gravity: -4,
        life: 0.8 + Math.random() * 0.4,
        maxLife: 1.2,
      });
    }
  }

  stepEffects(dt, stage, time) {
    this.shake = Math.max(0, this.shake - dt * 26);

    // Periodic live background explosions / shooting stars
    this.bgSpawnTimer -= dt;
    if (this.bgSpawnTimer <= 0) {
      if (stage.liveScene === "lunar_spacebattle" || stage.liveScene === "nebula_spacebattle") {
        this.bgSpawnTimer = 0.7 + Math.random() * 1.1;
        this.shootingStars.push({
          x: Math.random() * PX_W,
          y: Math.random() * (PX_H * 0.55),
          vx: (Math.random() < 0.5 ? 1 : -1) * (95 + Math.random() * 85),
          vy: 28 + Math.random() * 32,
          life: 0.55,
        });
        if (Math.random() < 0.65) {
          const ex = 30 + Math.random() * (PX_W - 60);
          const ey = 65 + Math.random() * 180;
          this.bgExplosions.push({ x: ex, y: ey, life: 0.55, maxLife: 0.55, color: "#ff9933" });
          this.lights.push({ x: ex, y: ey, color: "#ff9933", intensity: 0.45, life: 0.25, maxLife: 0.25 });
        }
      } else if (stage.liveScene === "city_bombers" || stage.liveScene === "battleship_cannons") {
        this.bgSpawnTimer = 1.2 + Math.random() * 1.4;
        const ex = 65 + Math.random() * 95;
        const ey = stage.liveScene === "battleship_cannons" ? 210 + Math.random() * 65 : 190 + Math.random() * 90;
        this.bgExplosions.push({ x: ex, y: ey, life: 0.65, maxLife: 0.65, color: "#ff8c2b" });
        this.lights.push({ x: ex, y: ey, color: "#ff9b3d", intensity: 0.55, life: 0.3, maxLife: 0.3 });
      } else {
        this.bgSpawnTimer = 1.8 + Math.random() * 1.5;
        if (Math.random() < 0.55) {
          const ex = 75 + Math.random() * 75;
          const ey = 250 + Math.random() * 60;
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

    // Ambient atmosphere motion
    for (const a of this.ambient) {
      a.phase += dt * 2.2;
      if (stage.particleType === "rain") {
        a.x -= 48 * dt;
        a.y += 220 * dt;
      } else if (stage.particleType === "snow") {
        a.x += Math.sin(a.phase) * 14 * dt;
        a.y += 32 * dt;
      } else if (stage.particleType === "stars" || stage.particleType === "nebula") {
        // twinkle
      } else {
        a.x += (a.vx + Math.sin(a.phase) * 8) * dt;
        a.y += a.vy * dt;
      }
      if (a.y > PX_H + 5) {
        a.y = -5;
        a.x = Math.random() * PX_W;
      } else if (a.y < -5) {
        a.y = PX_H + 5;
        a.x = Math.random() * PX_W;
      }
      if (a.x < -5) a.x = PX_W + 5;
      if (a.x > PX_W + 5) a.x = -5;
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
      c.vy += 190 * dt;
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

    if (this.shake > 0.2) {
      pctx.translate(
        Math.round((Math.random() - 0.5) * this.shake * PX_SCALE),
        Math.round((Math.random() - 0.5) * this.shake * PX_SCALE)
      );
    }

    const lightFlash = this._dominantLight();

    this._drawLiveBackground(pctx, stage, sim.time);
    this._drawLowFog(pctx, stage, sim.time);
    this._drawAmbient(pctx, stage, sim.time);

    const entries = sim.soldiers.map((s) => ({ s, pos: sim.getSoldierWorldPos(s) }));

    // 1. Rear soldiers behind towers
    for (const e of entries) {
      if (e.s.state !== "dead" && e.pos.depthZ < -0.15) {
        this._drawSoldier(pctx, sim, stage, e, true, lightFlash);
      }
    }

    // 2. Both 8-bit scarred cylindrical towers + 5 collar platforms
    this._drawTower(pctx, 0, p(TOWER_LEFT_X), stage, lightFlash);
    this._drawTower(pctx, 1, p(TOWER_RIGHT_X), stage, lightFlash);

    // 3. Front / exposed soldiers
    for (const e of entries) {
      if (e.s.state !== "dead" && e.pos.depthZ >= -0.15) {
        this._drawSoldier(pctx, sim, stage, e, false, lightFlash);
      }
    }

    // 4. Active Airstrike Fighter Jets diving diagonally!
    this._drawAirstrikeJets(pctx, sim);

    // 5. Projectiles, Smoke Clouds, CS Tear Gas Clouds, Particles, Popups
    this._drawProjectiles(pctx, sim.projectiles);
    this._drawZones(pctx, sim, sim.time);
    this._drawParticles(pctx);

    // 6. Universal Chaotic Lighting Flash Overlay across ALL assets
    if (lightFlash && lightFlash.intensity > 0.25) {
      pctx.fillStyle = lightFlash.color;
      pctx.globalAlpha = Math.min(0.18, lightFlash.intensity * 0.18);
      pctx.fillRect(0, 0, PX_W, PX_H);
      pctx.globalAlpha = 1;
    }

    this._drawPopups(pctx);

    if (this.thumbGesture && this.thumbGesture.active) {
      this._drawThumbCompass(pctx, this.thumbGesture);
    }

    pctx.restore();

    // Blit 225x400 8-bit framebuffer crisply onto main display canvas
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(this.pxCanvas, 0, 0, targetW, targetH);
  }

  _drawLiveBackground(ctx, stage, time) {
    // 8-bit dithered vertical sky bands
    const bands = 16;
    const bandH = Math.ceil(PX_H / bands);
    for (let i = 0; i < bands; i++) {
      ctx.fillStyle = i < 5 ? stage.sky[0] : i < 11 ? stage.sky[1] : stage.sky[2];
      ctx.fillRect(0, i * bandH, PX_W, bandH);
      if (i === 4 || i === 10) {
        ctx.fillStyle = i === 4 ? stage.sky[1] : stage.sky[2];
        for (let dx = 0; dx < PX_W; dx += 2) {
          ctx.fillRect(dx, i * bandH + 2, 1, 2);
        }
      }
    }

    const scene = stage.liveScene;

    if (scene === "desert_tanks") {
      // Distant ruined desert towers/dunes + marching 8-bit tanks firing!
      ctx.fillStyle = "#5c3f24";
      ctx.fillRect(0, 305, PX_W, 95);
      ctx.fillStyle = "#7a5330";
      ctx.fillRect(0, 325, PX_W, 75);

      const t1x = ((time * 16) % (PX_W + 80)) - 40;
      const t2x = PX_W - ((time * 12 + 90) % (PX_W + 80)) + 40;
      const flash1 = Math.floor(time * 2.2) % 7 === 0;
      drawPixelTank(ctx, t1x, 342, 1, flash1, false);
      drawPixelTank(ctx, t2x, 366, -1, false, false);
    } else if (scene === "winter_tanks") {
      // Ruined snow-covered city street + advancing winter-camo tanks
      ctx.fillStyle = "#343d45";
      ctx.fillRect(68, 130, 30, 220);
      ctx.fillRect(128, 155, 28, 195);
      ctx.fillStyle = "#8ea1ad";
      ctx.fillRect(0, 335, PX_W, 65);
      const t1x = ((time * 13) % (PX_W + 70)) - 35;
      drawPixelTank(ctx, t1x, 354, 1, Math.floor(time * 2) % 6 === 0, true);
    } else if (scene === "battleship_cannons") {
      // Boiling orange-dark billowing smoke plume + broadside battleships + glowing waves!
      for (let i = 0; i < 6; i++) {
        const sy = 180 - ((time * 14 + i * 28) % 150);
        const sx = 112 + Math.sin(time + i) * 14;
        ctx.fillStyle = i % 2 === 0 ? "rgba(212,133,59,0.55)" : "rgba(42,35,32,0.65)";
        ctx.fillRect(Math.round(sx - 18), Math.round(sy), 36, 18);
      }
      const firing = Math.floor(time * 2.5) % 5 === 0;
      drawPixelBattleship(ctx, 112 + Math.sin(time * 0.6) * 10, 290, firing);
      // Animated glowing sea waves
      for (let row = 0; row < 5; row++) {
        const wy = 294 + row * 22;
        ctx.fillStyle = row % 2 === 0 ? "#1b2833" : "#273b4a";
        ctx.fillRect(0, wy, PX_W, 24);
        ctx.fillStyle = "#d4853b";
        for (let wx = (Math.floor(time * 20 + row * 9) % 18) - 18; wx < PX_W; wx += 18) {
          ctx.fillRect(wx, wy + 4, 8, 2);
        }
      }
    } else if (scene === "jungle_heli") {
      // Pine silhouettes + sweeping UH-60 helicopter + reflective puddle ground
      ctx.fillStyle = "#162117";
      for (let tx = 60; tx < 170; tx += 18) {
        const th = 70 + (tx % 35);
        ctx.fillRect(tx, 330 - th, 4, th);
        ctx.fillRect(tx - 5, 330 - th + 10, 14, 14);
      }
      const hx = ((time * 26) % (PX_W + 70)) - 35;
      drawPixelHelicopter(ctx, hx, 102 + Math.sin(time * 2) * 5, time);
      ctx.fillStyle = "#1d261e";
      ctx.fillRect(0, 330, PX_W, 70);
      // Burning wreck flicker
      ctx.fillStyle = Math.floor(time * 8) % 2 === 0 ? "#e06d2b" : "#9c3814";
      ctx.fillRect(108, 344, 10, 6);
    } else if (scene === "city_bombers") {
      // Bombed skyline + diving fighter jets + rising black smoke
      const bldgs = [
        [68, 210, 22],
        [94, 175, 26],
        [124, 198, 24],
        [146, 225, 20],
      ];
      for (const [bx, by, bw] of bldgs) {
        ctx.fillStyle = "#1c211e";
        ctx.fillRect(bx, by, bw, PX_H - by);
        ctx.fillStyle = "#323b35";
        ctx.fillRect(bx + 2, by + 2, bw - 4, 3);
      }
      const jx = ((time * 68) % (PX_W + 80)) - 40;
      const jy = 128 - (jx / PX_W) * 35;
      drawPixelJet(ctx, jx, jy, -0.22, true);
    } else if (scene === "launch_rockets" || scene === "volcano_eruption") {
      ctx.fillStyle = "#1f1410";
      ctx.fillRect(0, 315, PX_W, 85);
      const ry = 320 - ((time * 38) % 290);
      ctx.fillStyle = "#aeb8b0";
      ctx.fillRect(110, Math.round(ry), 5, 18);
      ctx.fillStyle = "#ff9933";
      ctx.fillRect(111, Math.round(ry + 18), 3, 12);
    } else if (scene === "sky_dogfight" || scene === "stratosphere_jets") {
      const j1 = ((time * 72) % (PX_W + 70)) - 35;
      const j2 = PX_W - ((time * 64 + 40) % (PX_W + 70)) + 35;
      drawPixelJet(ctx, j1, 118, 0.08, true);
      drawPixelJet(ctx, j2, 165, Math.PI - 0.1, true);
    } else if (scene === "lunar_spacebattle" || scene === "nebula_spacebattle") {
      // Nebula dither bands
      ctx.fillStyle = "rgba(70,110,75,0.22)";
      ctx.fillRect(50, 95, 125, 44);
      ctx.fillStyle = "rgba(120,224,200,0.12)";
      ctx.fillRect(75, 155, 85, 34);

      // Shooting stars
      for (const st of this.shootingStars) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(st.x), Math.round(st.y), 2, 1);
        ctx.fillStyle = "#a3d497";
        ctx.fillRect(Math.round(st.x - st.vx * 0.04), Math.round(st.y - st.vy * 0.04), 2, 1);
      }

      // Dogfighting spaceships!
      const s1 = ((time * 52) % (PX_W + 60)) - 30;
      const s2 = PX_W - ((time * 46 + 50) % (PX_W + 60)) + 30;
      drawPixelSpaceship(ctx, s1, 120 + Math.sin(time * 2) * 14, 1, "#78e0c8");
      drawPixelSpaceship(ctx, s2, 175 + Math.cos(time * 2.2) * 12, -1, "#e05b44");

      if (scene === "lunar_spacebattle") {
        ctx.fillStyle = "#3a4045";
        ctx.fillRect(0, 355, PX_W, 45);
      }
    }

    // Active background explosions
    for (const ex of this.bgExplosions) {
      const k = 1 - ex.life / ex.maxLife;
      const r = Math.round(4 + k * 11);
      ctx.fillStyle = k < 0.4 ? "#fff4c2" : k < 0.75 ? ex.color : "#38322e";
      ctx.fillRect(Math.round(ex.x - r / 2), Math.round(ex.y - r / 2), r, r);
    }
  }

  _drawLowFog(ctx, stage, time) {
    // Creeping 8-bit tactical ground fog between towers
    ctx.fillStyle = stage.requiresOxygenSuit ? "rgba(120,224,200,0.06)" : "rgba(195,210,190,0.11)";
    for (let i = 0; i < 6; i++) {
      const fx = ((time * (6 + i) + i * 42) % (PX_W + 60)) - 30;
      const fy = 280 + i * 20;
      ctx.fillRect(Math.round(fx), fy, 42, 4);
    }
  }

  _drawAmbient(ctx, stage, time) {
    const pt = stage.particleType;
    for (const a of this.ambient) {
      const ax = Math.round(a.x);
      const ay = Math.round(a.y);
      if (pt === "stars" || pt === "nebula") {
        ctx.fillStyle = Math.sin(time * 2 + a.phase) > 0 ? "#e8f0e8" : "#6c7a6e";
        ctx.fillRect(ax, ay, 1, 1);
      } else if (pt === "rain") {
        ctx.fillStyle = "rgba(180,205,190,0.52)";
        ctx.fillRect(ax, ay, 1, 4);
      } else if (pt === "snow") {
        ctx.fillStyle = "rgba(235,242,245,0.8)";
        ctx.fillRect(ax, ay, 1, 1);
      } else if (pt === "embers") {
        ctx.fillStyle = "rgba(245,140,45,0.78)";
        ctx.fillRect(ax, ay, 1, 1);
      } else {
        ctx.fillStyle = "rgba(215,190,145,0.3)";
        ctx.fillRect(ax, ay, 1, 1);
      }
    }
  }

  _drawTower(ctx, team, towerX, stage, lightFlash) {
    const tex = team === 0 ? this.towerTextures.leftCanvas : this.towerTextures.rightCanvas;
    const r = p(TOWER_RADIUS); // 22
    const x0 = towerX - r;
    const w = r * 2; // 44

    // Pipe drop shadow
    ctx.fillStyle = "rgba(0,0,0,0.45)";
    ctx.fillRect(x0 + 3, 0, w, PX_H);

    // Persistent pixel decal-scarred texture
    ctx.drawImage(tex, x0, 0, w, PX_H);

    // Chaotic light flash rim on tower edge
    if (lightFlash && lightFlash.intensity > 0.25) {
      ctx.fillStyle = lightFlash.color;
      ctx.globalAlpha = Math.min(0.35, lightFlash.intensity * 0.35);
      ctx.fillRect(team === 0 ? x0 + w - 2 : x0, 0, 2, PX_H);
      ctx.globalAlpha = 1;
    }

    // Crisp 1px tower frame lines
    ctx.fillStyle = "#0a0d0a";
    ctx.fillRect(x0, 0, 1, PX_H);
    ctx.fillRect(x0 + w - 1, 0, 1, PX_H);

    // Subtle helical pipe guide steps
    ctx.fillStyle = "rgba(200,235,184,0.16)";
    for (let f = 0; f < FLOOR_YS.length - 1; f++) {
      const y1 = p(FLOOR_YS[f]);
      const y2 = p(FLOOR_YS[f + 1]);
      for (let s = 0; s < 10; s++) {
        const tVal = s / 10;
        const gx = Math.round(x0 + 3 + (w - 6) * tVal);
        const gy = Math.round(y1 + (y2 - y1) * tVal);
        ctx.fillRect(gx, gy, 2, 1);
      }
    }

    // 5 Trapezoidal Ring-Collar Platforms
    for (let f = 0; f < FLOOR_YS.length; f++) {
      const fy = p(FLOOR_YS[f]);
      const cw = w + 12;
      const cx0 = towerX - Math.floor(cw / 2);

      ctx.fillStyle = stage.collarColor;
      ctx.fillRect(cx0, fy, cw, 5);
      ctx.fillRect(cx0 + 3, fy + 5, cw - 6, 3);

      // Top highlight + unit color strip
      ctx.fillStyle = "rgba(255,255,255,0.24)";
      ctx.fillRect(cx0, fy, cw, 1);
      ctx.fillStyle = team === 0 ? "#78a86f" : "#c93b2b";
      ctx.fillRect(cx0 + 4, fy + 3, cw - 8, 1);

      ctx.fillStyle = "#0a0d0a";
      ctx.fillRect(cx0, fy + 5, 3, 1);
      ctx.fillRect(cx0 + cw - 3, fy + 5, 3, 1);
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

    if (s.state === "spiral_up" || s.state === "spiral_down") {
      ctx.strokeStyle = s.turboTimer > 0 ? "#78e0c8" : "#a3d497";
      ctx.lineWidth = 1;
      ctx.strokeRect(sx - 10, sy - 24, 20, 24);
    }

    drawPixelSoldier(ctx, {
      x: sx,
      y: sy,
      facingDir,
      outfit,
      gear: s.gear,
      weaponId: s.weaponId,
      team: s.team,
      state: s.state,
      breath,
      breathAmp,
      aimAngle,
      muzzleFlash: s.muzzleFlash,
      recoil: s.recoil,
      flinch: s.flinch,
      spiralProgress: s.spiralProgress,
      isRear,
      requiresO2: stage.requiresOxygenSuit,
      coldBreath: stage.coldBreath,
      shieldHp: s.shieldHp,
      lightFlash,
    });

    this._drawSoldierOverhead(ctx, sim, s, sx, sy, isRear);
  }

  _drawSoldierOverhead(ctx, sim, s, sx, sy, isRear) {
    const oy = sy - 31;
    const isLocal = s.id === this.localPlayerId;

    if (isLocal) {
      ctx.fillStyle = "#a3d497";
      ctx.fillRect(sx - 2, oy - 7, 4, 2);
      ctx.fillRect(sx - 1, oy - 5, 2, 2);
    }

    // Crisp 8-bit HP bar
    const bw = 16;
    ctx.fillStyle = "#0a0d0a";
    ctx.fillRect(sx - bw / 2 - 1, oy - 3, bw + 2, 4);
    const pct = Math.max(0, s.hp / s.maxHp);
    ctx.fillStyle = s.team === 0 ? "#78a86f" : "#c93b2b";
    ctx.fillRect(sx - bw / 2, oy - 2, Math.round(bw * pct), 2);

    // Attack prep bar
    if (s.state === "peeking" && s.prepDuration > 0 && !isRear) {
      const pp = Math.min(1, s.prepTimer / s.prepDuration);
      ctx.fillStyle = "#d4742c";
      ctx.fillRect(sx - 6, oy - 5, Math.round(12 * pp), 1);
    }

    // Aiming sightline & pixel reticle for local player
    if (isLocal && (s.state === "peeking" || s.state === "firing")) {
      const tx = p(sim.getTowerX(1 - s.team));
      const ty = p(s.aimY - 16);
      ctx.strokeStyle = "rgba(163, 212, 151, 0.5)";
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(sx + (s.team === 0 ? 8 : -8), sy - 14);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "#a3d497";
      ctx.strokeRect(tx - 4, ty - 4, 8, 8);
    }

    if ((s.queuedPeek || s.slotBlockedTimer > 0) && isLocal) {
      ctx.fillStyle = "#d4742c";
      ctx.fillRect(sx - 16, oy - 14, 32, 7);
      ctx.fillStyle = "#0a0d0a";
      ctx.font = "bold 5px monospace";
      ctx.textAlign = "center";
      ctx.fillText(t(this.lang, "turnWait"), sx, oy - 9);
    }
  }

  _drawAirstrikeJets(ctx, sim) {
    for (const a of sim.airstrikes) {
      const progress = a.t / 1.4;
      if (progress < 0 || progress > 1.2) continue;
      // Jet dives diagonally from upper corner over target tower!
      const startX = a.targetTeam === 1 ? 15 : PX_W - 15;
      const endX = a.targetTeam === 1 ? PX_W - 25 : 25;
      const jx = startX + (endX - startX) * progress;
      const jy = 12 + progress * 48;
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
        ctx.fillRect(x - 2, y - 2, 4, 4);
        ctx.fillStyle = "#ff9b3d";
        ctx.fillRect(x - 1, y - 4, 2, 2);
      } else if (pr.ammoType === "explosive" || pr.canisterType) {
        ctx.fillStyle = pr.color || "#d4742c";
        ctx.fillRect(x - 2, y - 2, 4, 4);
        ctx.fillStyle = "#fff4c2";
        ctx.fillRect(x, y, 1, 1);
      } else {
        ctx.fillStyle = pr.color || "#ffd27a";
        ctx.fillRect(x - 1, y - 1, 3, 2);
      }
    }
  }

  _drawZones(ctx, sim, time) {
    // M18 Dense Pixel Smoke Clouds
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
        const sz = 12 + (i % 4) * 3;
        ctx.fillStyle = i % 2 === 0 ? "#859185" : "#4a524a";
        ctx.fillRect(ox - sz / 2, oy - sz / 2, sz, sz);
      }
      ctx.restore();
    }

    // CS Toxic Olive-Yellow Tear Gas Clouds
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
        const sz = 11 + (i % 3) * 4;
        ctx.fillStyle = i % 2 === 0 ? "#a8b336" : "#67701d";
        ctx.fillRect(ox - sz / 2, oy - sz / 2, sz, sz);
      }
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (const c of this.casings) {
      ctx.fillStyle = "#e6b85c";
      ctx.fillRect(Math.round(c.x), Math.round(c.y), 2, 1);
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
      ctx.font = pop.big ? "bold 10px monospace" : "bold 7px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0a0d0a";
      ctx.fillText(pop.text, Math.round(pop.x) + 1, Math.round(pop.y) + 1);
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
    ctx.lineWidth = 1;
    ctx.strokeRect(sx - 15, sy - 15, 30, 30);

    const dx = cx - sx;
    const dy = cy - sy;
    const dist = Math.hypot(dx, dy);
    const maxR = 14;
    const nx = Math.round(dist > maxR ? sx + (dx / dist) * maxR : cx);
    const ny = Math.round(dist > maxR ? sy + (dy / dist) * maxR : cy);

    ctx.fillStyle = g.action === "peek" ? "#d4742c" : g.action === "up" || g.action === "down" ? "#a3d497" : "#78a86f";
    ctx.fillRect(nx - 5, ny - 5, 10, 10);
    ctx.restore();
  }
}
