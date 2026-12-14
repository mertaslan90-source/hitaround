import {
  FLOOR_YS,
  TOWER_LEFT_X,
  TOWER_RIGHT_X,
  TOWER_RADIUS,
  WORLD_H,
  WORLD_W,
  getOutfit,
  getStage,
} from "./config.js";
import { t } from "./i18n.js";
import { drawArticulatedSoldier } from "./soldierRig.js";

const BG_PATHS = [
  "/assets/bg/bg_desert.webp",
  "/assets/bg/bg_jungle.webp",
  "/assets/bg/bg_battleship.webp",
  "/assets/bg/bg_winter.webp",
  "/assets/bg/bg_city.webp",
  "/assets/bg/bg_space.webp",
  "/assets/bg/bg_airraid.webp",
  "/assets/bg/bg_sky.webp",
];

const VEHICLE_PATHS = {
  tank_desert: "/assets/vehicles/tank_desert.webp",
  tank_winter: "/assets/vehicles/tank_winter.webp",
  jet_mig: "/assets/vehicles/jet_mig.webp",
  heli_mi8: "/assets/vehicles/heli_mi8.webp",
  battleship: "/assets/vehicles/battleship.webp",
  spaceship: "/assets/vehicles/spaceship.webp",
  bomber: "/assets/vehicles/bomber.webp",
  transport: "/assets/vehicles/transport.webp",
};

const OUTFIT_IDS = ["desert", "jungle", "naval", "sky_pilot", "galactic_o2"];
const POSE_IDS = ["cover", "fire", "climb", "back"];

export class GameRenderer {
  constructor(canvas, towerTextures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.towerTextures = towerTextures;

    this.bgCache = new Map();
    for (const path of BG_PATHS) {
      const img = new Image();
      img.src = path;
      this.bgCache.set(path, img);
    }

    this.vehicleCache = new Map();
    for (const [key, path] of Object.entries(VEHICLE_PATHS)) {
      const img = new Image();
      img.src = path;
      this.vehicleCache.set(key, img);
    }

    this.soldierCache = new Map();
    for (const oid of OUTFIT_IDS) {
      for (const pose of POSE_IDS) {
        const key = `${oid}_${pose}`;
        const img = new Image();
        img.src = `/assets/soldiers/${key}.webp`;
        this.soldierCache.set(key, img);
      }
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
    const count = stage.particleType === "stars" || stage.particleType === "nebula" ? 75 : 46;
    for (let i = 0; i < count; i++) {
      this.ambient.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        vx: (Math.random() - 0.5) * 26,
        vy: stage.particleType === "embers" ? -(24 + Math.random() * 44) : 28 + Math.random() * 56,
        size: 1.5 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  handleEvent(evt, stageIndex) {
    const stage = getStage(stageIndex);
    if (evt.type === "shot") {
      this._spawnMuzzleParticles(evt.x, evt.y, evt.dir, evt.color, evt.ammoType);
      this.lights.push({
        x: evt.x,
        y: evt.y,
        color: evt.ammoType === "plasma" ? "#78e0c8" : "#ffba52",
        radius: evt.ammoType === "explosive" || evt.ammoType === "rail" ? 160 : 95,
        intensity: evt.ammoType === "explosive" || evt.ammoType === "rail" ? 0.95 : 0.6,
        life: 0.16,
        maxLife: 0.16,
      });
      this.casings.push({
        x: evt.x - evt.dir * 8,
        y: evt.y + 4,
        vx: -evt.dir * (45 + Math.random() * 45),
        vy: -(75 + Math.random() * 45),
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 16,
        life: 0.9,
      });
      if (evt.ammoType === "explosive" || evt.ammoType === "rail") {
        this.shake = Math.max(this.shake, 7);
      }
    } else if (evt.type === "tower_decal") {
      this.towerTextures.stampDecal(evt.team, evt.y, evt.hitU, evt.ammoType, evt.strength, evt.craterRadius);
      this._spawnImpactParticles(evt.x, evt.y, evt.ammoType, stage);
      if (evt.ammoType === "explosive") {
        this.shake = Math.max(this.shake, 16);
        this.lights.push({
          x: evt.x,
          y: evt.y,
          color: "#ff9933",
          radius: 240,
          intensity: 1.0,
          life: 0.36,
          maxLife: 0.36,
        });
      }
    } else if (evt.type === "hit") {
      this.shake = Math.max(this.shake, 7);
      this.popups.push({
        x: evt.x,
        y: evt.y - 12,
        vy: -36,
        text: evt.shielded ? `ARM -${evt.damage}` : `-${evt.damage}`,
        color: evt.shielded ? "#a3d497" : "#ffd27a",
        life: 0.95,
      });
    } else if (evt.type === "bleed" || evt.type === "bleed_drip") {
      const count = evt.type === "bleed" ? 14 : 4;
      for (let i = 0; i < count; i++) {
        this.particles.push({
          x: evt.x,
          y: evt.y,
          vx: (evt.dir || 0) * (20 + Math.random() * 75) + (Math.random() - 0.5) * 58,
          vy: evt.type === "bleed" ? -(20 + Math.random() * 52) : 16 + Math.random() * 28,
          size: 1.8 + Math.random() * 2.2,
          color: i % 2 === 0 ? "#c92a2a" : "#6e1010",
          gravity: 250,
          life: 0.48 + Math.random() * 0.32,
          maxLife: 0.8,
        });
      }
      if (evt.type === "bleed" && evt.team !== undefined) {
        this.towerTextures.stampBlood(evt.team, evt.y + 10, (Math.random() - 0.5) * 0.8);
      }
    } else if (evt.type === "gas_deploy") {
      this._spawnGasBurst(evt.x, evt.y, evt.kind);
    } else if (evt.type === "airstrike_call") {
      this.shake = Math.max(this.shake, 11);
      this.popups.push({
        x: WORLD_W / 2,
        y: 108,
        vy: -12,
        text: "CAS AIRSTRIKE!",
        color: "#ff9b3d",
        life: 1.6,
        big: true,
      });
    } else if (evt.type === "ko") {
      this.shake = Math.max(this.shake, 16);
      this.popups.push({
        x: evt.x,
        y: evt.y - 16,
        vy: -24,
        text: "K.O!",
        color: "#e04838",
        life: 1.4,
        big: true,
      });
    }
  }

  _spawnMuzzleParticles(x, y, dir, color, ammoType) {
    const count = ammoType === "buckshot" ? 12 : 6;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: dir * (70 + Math.random() * 120),
        vy: (Math.random() - 0.5) * 70,
        size: i % 2 === 0 ? 3.5 : 2,
        color: i % 2 === 0 ? "#fff4c2" : color,
        gravity: 32,
        life: 0.16 + Math.random() * 0.12,
        maxLife: 0.28,
      });
    }
  }

  _spawnImpactParticles(x, y, ammoType, stage) {
    const isBoom = ammoType === "explosive";
    const count = isBoom ? 32 : 9;
    const chipColor = ammoType === "plasma" ? "#78e0c8" : stage.towerLight;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * (isBoom ? 250 : 120),
        vy: (Math.random() - 0.7) * (isBoom ? 240 : 115),
        size: isBoom ? 3 + Math.random() * 5 : 2 + Math.random() * 2,
        color: isBoom ? (i % 3 === 0 ? "#fff4c2" : i % 2 === 0 ? "#f97316" : "#38332e") : chipColor,
        gravity: isBoom ? 185 : 320,
        life: isBoom ? 0.5 + Math.random() * 0.45 : 0.26 + Math.random() * 0.18,
        maxLife: 0.95,
      });
    }
    if (isBoom) {
      for (let s = 0; s < 10; s++) {
        this.particles.push({
          x: x + (Math.random() - 0.5) * 28,
          y: y + (Math.random() - 0.5) * 18,
          vx: (Math.random() - 0.5) * 38,
          vy: -(32 + Math.random() * 48),
          size: 9 + (s % 4) * 4,
          smokePuff: true,
          color: s % 2 === 0 ? "rgba(38, 36, 33, 0.72)" : "rgba(74, 70, 64, 0.62)",
          gravity: -14,
          life: 1.0 + Math.random() * 0.55,
          maxLife: 1.55,
        });
      }
    }
  }

  _spawnGasBurst(x, y, kind) {
    const colA = kind === "teargas" ? "rgba(168, 179, 54, 0.68)" : "rgba(158, 168, 158, 0.68)";
    const colB = kind === "teargas" ? "rgba(108, 117, 34, 0.58)" : "rgba(94, 102, 94, 0.58)";
    for (let i = 0; i < 16; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y + (Math.random() - 0.5) * 20,
        vx: (Math.random() - 0.5) * 65,
        vy: -(16 + Math.random() * 36),
        size: 10 + (i % 4) * 4,
        smokePuff: true,
        color: i % 2 === 0 ? colA : colB,
        gravity: -8,
        life: 0.9 + Math.random() * 0.4,
        maxLife: 1.3,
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
          x: Math.random() * WORLD_W,
          y: Math.random() * (WORLD_H * 0.55),
          vx: (Math.random() < 0.5 ? 1 : -1) * (190 + Math.random() * 170),
          vy: 56 + Math.random() * 64,
          life: 0.55,
        });
        if (Math.random() < 0.65) {
          const ex = 60 + Math.random() * (WORLD_W - 120);
          const ey = 130 + Math.random() * 360;
          this.bgExplosions.push({ x: ex, y: ey, life: 0.6, maxLife: 0.6, color: "#ff9933" });
          this.lights.push({ x: ex, y: ey, color: "#ff9933", radius: 140, intensity: 0.48, life: 0.25, maxLife: 0.25 });
        }
      } else if (
        stage.liveScene === "city_bombers" ||
        stage.liveScene === "airraid_bombers" ||
        stage.liveScene === "battleship_cannons" ||
        stage.liveScene === "sky_dogfight"
      ) {
        this.bgSpawnTimer = 1.1 + Math.random() * 1.4;
        const ex = 130 + Math.random() * 190;
        const ey = stage.liveScene === "battleship_cannons" ? 410 + Math.random() * 120 : 220 + Math.random() * 290;
        this.bgExplosions.push({ x: ex, y: ey, life: 0.7, maxLife: 0.7, color: "#ff8c2b" });
        this.lights.push({ x: ex, y: ey, color: "#ff9b3d", radius: 180, intensity: 0.55, life: 0.3, maxLife: 0.3 });
      } else {
        this.bgSpawnTimer = 1.8 + Math.random() * 1.5;
        if (Math.random() < 0.55) {
          const ex = 140 + Math.random() * 170;
          const ey = 510 + Math.random() * 130;
          this.bgExplosions.push({ x: ex, y: ey, life: 0.55, maxLife: 0.55, color: "#f59e0b" });
          this.lights.push({ x: ex, y: ey, color: "#f59e0b", radius: 140, intensity: 0.35, life: 0.22, maxLife: 0.22 });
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
        a.y += 450 * dt;
      } else if (stage.particleType === "snow") {
        a.x += Math.sin(a.phase) * 28 * dt;
        a.y += 66 * dt;
      } else if (stage.particleType === "stars" || stage.particleType === "nebula") {
        // twinkle
      } else {
        a.x += (a.vx + Math.sin(a.phase) * 16) * dt;
        a.y += a.vy * dt;
      }
      if (a.y > WORLD_H + 10) {
        a.y = -10;
        a.x = Math.random() * WORLD_W;
      } else if (a.y < -10) {
        a.y = WORLD_H + 10;
        a.x = Math.random() * WORLD_W;
      }
      if (a.x < -10) a.x = WORLD_W + 10;
      if (a.x > WORLD_W + 10) a.x = -10;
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
      c.rot += c.vrot * dt;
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
        best = { x: l.x, y: l.y, color: l.color, radius: l.radius, intensity: eff };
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

    const ctx = this.ctx;
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.scale(targetW / WORLD_W, targetH / WORLD_H);

    if (this.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    const lightFlash = this._dominantLight();

    this._drawLiveBackground(ctx, stage, sim.time);
    this._drawLowFog(ctx, stage, sim.time);
    this._drawAmbient(ctx, stage, sim.time);

    const entries = sim.soldiers.map((s) => ({
      s,
      pos: sim.getSoldierWorldPos(s),
    }));

    const isBehindTower = (e) =>
      e.pos.frontSign < -0.15 && Math.abs(e.pos.x - e.pos.towerX) < TOWER_RADIUS + 12;

    // 1. Back-half 3D spiral stairs behind both towers
    this._drawSpiralStairsPass(ctx, 0, TOWER_LEFT_X, stage, "back");
    this._drawSpiralStairsPass(ctx, 1, TOWER_RIGHT_X, stage, "back");

    // 2. Soldiers climbing behind towers (using real rear-view `back` sprite)
    for (const e of entries) {
      if (e.s.state !== "dead" && isBehindTower(e)) {
        this._drawSoldier(ctx, sim, stage, e, true, lightFlash);
      }
    }

    // 3. Illustrated Cylindrical Tower Columns with craters & bloodstains
    this._drawTowerColumn(ctx, 0, TOWER_LEFT_X, stage, lightFlash);
    this._drawTowerColumn(ctx, 1, TOWER_RIGHT_X, stage, lightFlash);

    // 4. Front-half 3D spiral stairs, steel handrail & 5 floor landings
    this._drawSpiralStairsPass(ctx, 0, TOWER_LEFT_X, stage, "front");
    this._drawSpiralStairsPass(ctx, 1, TOWER_RIGHT_X, stage, "front");
    this._drawFloorLandings(ctx, 0, TOWER_LEFT_X, stage);
    this._drawFloorLandings(ctx, 1, TOWER_RIGHT_X, stage);

    // 5. Front / Outer-Cover / Inner-Exposed Soldiers
    for (const e of entries) {
      if (e.s.state !== "dead" && !isBehindTower(e)) {
        this._drawSoldier(ctx, sim, stage, e, false, lightFlash);
      }
    }

    // 6. Active Airstrike MiG-29 Jets diving diagonally!
    this._drawAirstrikeJets(ctx, sim);

    // 7. Projectiles, Volumetric Smoke, CS Tear Gas, Particles, & Chaotic Lighting Blooms
    this._drawProjectiles(ctx, sim.projectiles);
    this._drawZones(ctx, sim, sim.time);
    this._drawParticles(ctx);
    this._drawChaoticLightBlooms(ctx);

    this._drawPopups(ctx);

    if (this.thumbGesture && this.thumbGesture.active) {
      this._drawThumbCompass(ctx, this.thumbGesture);
    }

    ctx.restore();
  }

  _drawSpriteVehicle(ctx, key, x, y, width, dir = 1, angle = 0) {
    const img = this.vehicleCache.get(key);
    if (!img || !img.complete || img.naturalWidth === 0) return false;
    const h = (img.naturalHeight / img.naturalWidth) * width;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(dir, 1);
    ctx.rotate(angle);
    ctx.drawImage(img, -width / 2, -h / 2, width, h);
    ctx.restore();
    return true;
  }

  _drawLiveBackground(ctx, stage, time) {
    const bgImg = stage.bgImage ? this.bgCache.get(stage.bgImage) : null;
    if (bgImg && bgImg.complete && bgImg.naturalWidth > 0) {
      ctx.drawImage(bgImg, 0, 0, WORLD_W, WORLD_H);
      ctx.fillStyle = stage.sky[0];
      ctx.globalAlpha = 0.14;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
      ctx.globalAlpha = 1;
    } else {
      const grad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
      grad.addColorStop(0, stage.sky[0]);
      grad.addColorStop(0.55, stage.sky[1]);
      grad.addColorStop(1, stage.sky[2]);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }

    const scene = stage.liveScene;

    if (scene === "desert_tanks") {
      const t1x = ((time * 28) % (WORLD_W + 180)) - 90;
      const t2x = WORLD_W - ((time * 22 + 180) % (WORLD_W + 180)) + 90;
      this._drawSpriteVehicle(ctx, "tank_desert", t1x, 695, 118, 1);
      this._drawSpriteVehicle(ctx, "tank_desert", t2x, 742, 92, -1);
      if (Math.floor(time * 2.2) % 7 === 0) {
        this._drawGlowFlare(ctx, t1x + 56, 676, 28, "#ffba52");
      }
    } else if (scene === "winter_tanks") {
      const t1x = ((time * 24) % (WORLD_W + 180)) - 90;
      this._drawSpriteVehicle(ctx, "tank_winter", t1x, 718, 118, 1);
      if (Math.floor(time * 2) % 6 === 0) {
        this._drawGlowFlare(ctx, t1x + 56, 698, 28, "#ffba52");
      }
    } else if (scene === "battleship_cannons") {
      const bx = 225 + Math.sin(time * 0.55) * 16;
      const by = 528 + Math.sin(time * 1.1) * 3;
      this._drawSpriteVehicle(ctx, "battleship", bx, by, 210, 1);
      if (Math.floor(time * 2.5) % 5 === 0) {
        this._drawGlowFlare(ctx, bx + 56, by - 4, 34, "#ff9933");
      }
      // Animated ocean shimmer
      ctx.fillStyle = "rgba(255, 165, 80, 0.16)";
      for (let i = 0; i < 6; i++) {
        const wx = ((time * 32 + i * 75) % (WORLD_W + 60)) - 30;
        ctx.fillRect(wx, 575 + i * 32, 34, 2);
      }
    } else if (scene === "jungle_heli") {
      const hx = ((time * 48) % (WORLD_W + 170)) - 85;
      const hy = 205 + Math.sin(time * 2) * 8;
      this._drawSpriteVehicle(ctx, "heli_mi8", hx, hy, 128, 1, 0.04);
      // Rotor blur disc
      ctx.strokeStyle = "rgba(210, 225, 205, 0.35)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(hx + 4, hy - 18, 56 * (0.65 + 0.35 * Math.abs(Math.sin(time * 26))), 4, 0, 0, Math.PI * 2);
      ctx.stroke();
      // Distant burning wreck orange glow reflection
      this._drawGlowFlare(ctx, 225, 706, 26 + Math.sin(time * 9) * 4, "#e06d2b");
    } else if (scene === "city_bombers" || scene === "airraid_bombers") {
      const j1x = ((time * 128) % (WORLD_W + 180)) - 90;
      const j1y = 250 - (j1x / WORLD_W) * 70;
      const key = scene === "airraid_bombers" ? "bomber" : "jet_mig";
      this._drawSpriteVehicle(ctx, key, j1x, j1y, 108, 1, -0.18);
      if (scene === "airraid_bombers") {
        const b2x = ((time * 95 + 180) % (WORLD_W + 160)) - 80;
        this._drawSpriteVehicle(ctx, "bomber", b2x, 320 - (b2x / WORLD_W) * 55, 72, 1, -0.14);
      }
    } else if (scene === "launch_rockets" || scene === "volcano_eruption") {
      const ry = 650 - ((time * 74) % 600);
      this._drawSpriteVehicle(ctx, "jet_mig", 225, ry, 84, 1, -Math.PI / 2);
      this._drawGlowFlare(ctx, 225, ry + 36, 28, "#ff9933");
    } else if (scene === "sky_dogfight" || scene === "stratosphere_jets") {
      const t1x = ((time * 78) % (WORLD_W + 190)) - 95;
      const key1 = scene === "sky_dogfight" ? "transport" : "jet_mig";
      this._drawSpriteVehicle(ctx, key1, t1x, 220, 128, 1, 0.04);
      const j2x = WORLD_W - ((time * 120 + 60) % (WORLD_W + 170)) + 85;
      this._drawSpriteVehicle(ctx, "jet_mig", j2x, 340, 96, -1, 0.08);
    } else if (scene === "lunar_spacebattle" || scene === "nebula_spacebattle") {
      for (const st of this.shootingStars) {
        ctx.strokeStyle = "rgba(220, 248, 225, 0.85)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(st.x - st.vx * 0.055, st.y - st.vy * 0.055);
        ctx.stroke();
      }
      const s1 = ((time * 96) % (WORLD_W + 160)) - 80;
      const s2 = WORLD_W - ((time * 86 + 110) % (WORLD_W + 160)) + 80;
      this._drawSpriteVehicle(ctx, "spaceship", s1, 240 + Math.sin(time * 2) * 24, 108, 1, 0.05);
      this._drawSpriteVehicle(ctx, "spaceship", s2, 360 + Math.cos(time * 2.1) * 20, 94, -1, 0.06);
    }

    // Active distant battlefield explosions
    for (const ex of this.bgExplosions) {
      const k = 1 - ex.life / ex.maxLife;
      const r = 12 + k * 28;
      this._drawGlowFlare(ctx, ex.x, ex.y, r, ex.color, 1 - k * 0.75);
    }
  }

  _drawGlowFlare(ctx, x, y, r, color, alpha = 0.85) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    const g = ctx.createRadialGradient(x, y, 1, x, y, r);
    g.addColorStop(0, "#fff8d6");
    g.addColorStop(0.35, color);
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawLowFog(ctx, stage, time) {
    ctx.save();
    for (let i = 0; i < 6; i++) {
      const fx = ((time * (14 + i * 2) + i * 88) % (WORLD_W + 180)) - 90;
      const fy = 550 + i * 42;
      const g = ctx.createRadialGradient(fx, fy, 4, fx, fy, 75);
      g.addColorStop(0, stage.requiresOxygenSuit ? "rgba(120,224,200,0.08)" : "rgba(205,218,200,0.12)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(fx, fy, 78, 18, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawAmbient(ctx, stage, time) {
    const pt = stage.particleType;
    ctx.save();
    for (const a of this.ambient) {
      if (pt === "stars" || pt === "nebula") {
        ctx.fillStyle = Math.sin(time * 2 + a.phase) > 0 ? "rgba(232,240,232,0.8)" : "rgba(108,122,110,0.45)";
        ctx.fillRect(a.x, a.y, 1.8, 1.8);
      } else if (pt === "rain") {
        ctx.strokeStyle = "rgba(195,215,205,0.52)";
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x - 3, a.y + 12);
        ctx.stroke();
      } else if (pt === "snow") {
        ctx.fillStyle = "rgba(238,244,248,0.82)";
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt === "embers") {
        ctx.fillStyle = "rgba(245,140,45,0.82)";
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(215,190,145,0.28)";
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawTowerColumn(ctx, team, towerX, stage, lightFlash) {
    const r = TOWER_RADIUS;
    const x0 = towerX - r;
    const w = r * 2;

    ctx.fillStyle = "rgba(0,0,0,0.46)";
    ctx.fillRect(x0 + 6, 0, w, WORLD_H);

    ctx.drawImage(team === 0 ? this.towerTextures.leftCanvas : this.towerTextures.rightCanvas, x0, 0, w, WORLD_H);

    if (lightFlash && lightFlash.intensity > 0.2) {
      ctx.save();
      ctx.fillStyle = lightFlash.color;
      ctx.globalAlpha = Math.min(0.28, lightFlash.intensity * 0.28);
      ctx.fillRect(team === 0 ? x0 + w - 5 : x0, 0, 5, WORLD_H);
      ctx.restore();
    }

    ctx.strokeStyle = "#0a0d0a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0, WORLD_H);
    ctx.moveTo(x0 + w, 0);
    ctx.lineTo(x0 + w, WORLD_H);
    ctx.stroke();
  }

  _drawSpiralStairsPass(ctx, team, towerX, stage, pass) {
    const dir = team === 0 ? 1 : -1;
    const innerR = TOWER_RADIUS - 2;
    const outerR = TOWER_RADIUS + 20;
    const stepsPerFloor = 16;

    const treadTop = stage.towerLight;
    const treadFront = stage.collarColor;
    const darkInk = "#0a0d0a";

    let prevRailX = null;
    let prevRailY = null;

    for (let f = 0; f < FLOOR_YS.length - 1; f++) {
      const yBottom = FLOOR_YS[f];
      const yTop = FLOOR_YS[f + 1];

      for (let s = 0; s <= stepsPerFloor; s++) {
        const frac = s / stepsPerFloor;
        const y = Math.round(yBottom + (yTop - yBottom) * frac);
        const phi = Math.PI - frac * Math.PI * 2;
        const frontSin = Math.sin(phi);
        const isFront = frontSin >= 0;

        const xIn = towerX + dir * Math.cos(phi) * innerR;
        const xOut = towerX + dir * Math.cos(phi) * outerR;
        const railY = y - 16;

        if ((pass === "front" && isFront) || (pass === "back" && !isFront)) {
          const minX = Math.round(Math.min(xIn, xOut));
          const spanW = Math.max(8, Math.round(Math.abs(xOut - xIn)));

          if (isFront) {
            ctx.fillStyle = "rgba(0,0,0,0.34)";
            ctx.fillRect(minX, y + 5, spanW, 4);
          }

          ctx.fillStyle = darkInk;
          ctx.fillRect(minX - 1, y - 1, spanW + 2, 7);
          ctx.fillStyle = isFront ? treadTop : stage.towerDark;
          ctx.fillRect(minX, y, spanW, 2.5);
          ctx.fillStyle = treadFront;
          ctx.fillRect(minX, y + 2.5, spanW, 3);

          // Vertical steel baluster post
          ctx.fillStyle = darkInk;
          ctx.fillRect(Math.round(xOut) - 1, railY, 3, 16);
          ctx.fillStyle = isFront ? "#93a090" : "#495247";
          ctx.fillRect(Math.round(xOut), railY, 1.5, 15);

          if (prevRailX !== null) {
            ctx.strokeStyle = darkInk;
            ctx.lineWidth = 4;
            ctx.beginPath();
            ctx.moveTo(prevRailX, prevRailY);
            ctx.lineTo(Math.round(xOut), railY);
            ctx.stroke();

            ctx.strokeStyle = isFront ? "#b3bfb0" : "#4e574c";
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
      }
      prevRailX = null;
      prevRailY = null;
    }
  }

  _drawFloorLandings(ctx, team, towerX, stage) {
    const r = TOWER_RADIUS;
    const w = r * 2;
    for (let f = 0; f < FLOOR_YS.length; f++) {
      const fy = FLOOR_YS[f];
      const cw = w + 38;
      const cx0 = towerX - cw / 2;

      ctx.fillStyle = stage.collarColor;
      ctx.beginPath();
      ctx.moveTo(cx0, fy);
      ctx.lineTo(cx0 + cw, fy);
      ctx.lineTo(cx0 + cw - 8, fy + 15);
      ctx.lineTo(cx0 + 8, fy + 15);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(cx0 + 2, fy, cw - 4, 2.5);
      ctx.fillStyle = team === 0 ? "#78a86f" : "#c93b2b";
      ctx.fillRect(cx0 + 10, fy + 5, cw - 20, 2.5);

      ctx.strokeStyle = "#0a0d0a";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx0, fy);
      ctx.lineTo(cx0 + cw, fy);
      ctx.lineTo(cx0 + cw - 8, fy + 15);
      ctx.lineTo(cx0 + 8, fy + 15);
      ctx.closePath();
      ctx.stroke();
    }
  }

  _drawSoldier(ctx, sim, stage, entry, isRear, lightFlash) {
    const { s, pos } = entry;
    const outfitId = stage.requiresOxygenSuit ? "galactic_o2" : s.outfitId || "desert";
    const outfit = getOutfit(outfitId);
    const sx = pos.x;
    const sy = pos.y;
    const facingDir = s.team === 0 ? 1 : -1;
    const breath = Math.sin(s.breathPhase);
    const breathAmp = 1.0 + s.adrenaline * 1.4 + (1 - s.hp / s.maxHp) * 1.5;
    const aimAngle =
      s.state === "peeking" || s.state === "firing"
        ? Math.atan2(s.aimY - s.y, Math.abs(TOWER_RIGHT_X - TOWER_LEFT_X))
        : -0.25;

    let pose = "cover";
    if (isRear) pose = "back";
    else if (s.state === "spiral_up" || s.state === "spiral_down") pose = "climb";
    else if (s.state === "peeking" || s.state === "firing" || (s.peekBlend ?? 0) > 0.45) pose = "fire";

    const sprite = this.soldierCache.get(`${outfit.id}_${pose}`);

    if (sprite && sprite.complete && sprite.naturalWidth > 0) {
      this._drawIllustratedSoldierSprite(ctx, sprite, s, stage, sx, sy, facingDir, breath, breathAmp, aimAngle, isRear, lightFlash);
    } else {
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
    }

    this._drawSoldierOverhead(ctx, sim, s, sx, sy, isRear);
  }

  _drawIllustratedSoldierSprite(ctx, sprite, s, stage, sx, sy, facingDir, breath, breathAmp, aimAngle, isRear, lightFlash) {
    const climbing = s.state === "spiral_up" || s.state === "spiral_down";
    const firing = s.state === "peeking" || s.state === "firing";

    const strideBob = climbing ? Math.abs(Math.sin((s.stairPhase || 0) * Math.PI * 0.5)) * 4.5 : 0;
    const breathScaleY = 1 + breath * 0.018 * breathAmp;
    const breathScaleX = 1 + breath * 0.012 * breathAmp;
    const recoilX = -s.recoil * 5.0 - s.flinch * 4.5;
    const tilt = climbing
      ? Math.sin((s.stairPhase || 0) * Math.PI * 0.5) * 0.05
      : firing
        ? aimAngle * 0.16 - s.recoil * 0.05 - s.flinch * 0.14
        : -s.flinch * 0.14;

    const drawSize = 86; // crisp ~72px tall illustrated soldier inside 128x128 frame

    ctx.save();
    ctx.translate(sx, sy);

    // Ground/stair contact shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.ellipse(0, 0, 14, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    if (isRear) ctx.globalAlpha = 0.88;
    ctx.scale(facingDir, 1);
    ctx.translate(recoilX, -strideBob);
    ctx.rotate(tilt);
    ctx.scale(breathScaleX, breathScaleY);

    ctx.drawImage(sprite, -drawSize / 2, -drawSize + 2, drawSize, drawSize);

    // Boot-to-Helmet visual gear cues (NVG phosphor glint + plate sheen)
    const helmT = s.gear?.helmet || 0;
    if (helmT >= 2 && !isRear && !stage.requiresOxygenSuit) {
      ctx.fillStyle = "rgba(163, 212, 151, 0.9)";
      ctx.beginPath();
      ctx.arc(8, -64, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cold breath vapor in snow/altitude stages
    if (stage.coldBreath && !stage.requiresOxygenSuit && breath > 0.35 && !isRear) {
      ctx.fillStyle = `rgba(230, 238, 235, ${((breath - 0.35) * 0.45).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(14 + breath * 5, -56 - breath * 3, 4 + breath * 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Muzzle blast cone on illustrated firing pose
    if (s.muzzleFlash > 0.08 && !isRear) {
      const mx = 28;
      const my = -48 + Math.sin(aimAngle) * 10;
      const f = s.muzzleFlash;
      const mg = ctx.createRadialGradient(mx, my, 1, mx + 8, my, 20 * f + 6);
      mg.addColorStop(0, "rgba(255, 248, 210, 0.98)");
      mg.addColorStop(0.45, "rgba(245, 158, 11, 0.85)");
      mg.addColorStop(1, "rgba(239, 68, 68, 0)");
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.ellipse(mx + 8 * f, my, 18 * f + 5, 8 * f + 3, aimAngle * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle chaotic light flash highlight over character
    if (lightFlash && lightFlash.intensity > 0.25) {
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = lightFlash.color;
      ctx.globalAlpha = Math.min(0.24, lightFlash.intensity * 0.24);
      ctx.beginPath();
      ctx.ellipse(4, -38, 16, 32, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ballistic armor plate defensive barrier
    if (s.shieldHp > 0) {
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 0.85;
      ctx.strokeStyle = "#a3d497";
      ctx.fillStyle = "rgba(120, 168, 111, 0.14)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-18, -74, 36, 74, 4);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  _drawSoldierOverhead(ctx, sim, s, sx, sy, isRear) {
    const oy = sy - 78;
    const isLocal = s.id === this.localPlayerId;

    if (isLocal) {
      ctx.fillStyle = "#a3d497";
      ctx.beginPath();
      ctx.moveTo(sx, oy - 9);
      ctx.lineTo(sx - 5, oy - 16);
      ctx.lineTo(sx + 5, oy - 16);
      ctx.closePath();
      ctx.fill();
    }

    const bw = 34;
    ctx.fillStyle = "rgba(10, 13, 10, 0.88)";
    ctx.fillRect(sx - bw / 2 - 1, oy - 6, bw + 2, 6);
    const pct = Math.max(0, s.hp / s.maxHp);
    ctx.fillStyle = s.team === 0 ? "#78a86f" : "#c93b2b";
    ctx.fillRect(sx - bw / 2, oy - 5, bw * pct, 4);

    if (s.state === "peeking" && s.prepDuration > 0 && !isRear) {
      const pp = Math.min(1, s.prepTimer / s.prepDuration);
      ctx.fillStyle = "#d4742c";
      ctx.fillRect(sx - 14, oy - 10, 28 * pp, 2.5);
    }

    if (isLocal && (s.state === "peeking" || s.state === "firing")) {
      const tx = sim.getTowerX(1 - s.team);
      const ty = s.aimY - 34;
      ctx.save();
      ctx.strokeStyle = "rgba(163, 212, 151, 0.55)";
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 6]);
      ctx.beginPath();
      ctx.moveTo(sx + (s.team === 0 ? 18 : -18), sy - 38);
      ctx.lineTo(tx, ty);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "#a3d497";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(tx, ty, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    if ((s.queuedPeek || s.slotBlockedTimer > 0) && isLocal) {
      ctx.fillStyle = "#d4742c";
      ctx.fillRect(sx - 34, oy - 26, 68, 13);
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
      const startX = a.targetTeam === 1 ? 25 : WORLD_W - 25;
      const endX = a.targetTeam === 1 ? WORLD_W - 45 : 45;
      const jx = startX + (endX - startX) * progress;
      const jy = 30 + progress * 96;
      const dir = a.targetTeam === 1 ? 1 : -1;
      this._drawSpriteVehicle(ctx, "jet_mig", jx, jy, 118, dir, 0.24);
      this._drawGlowFlare(ctx, jx - dir * 52, jy - 8, 22, "#ff9933", 0.75);
    }
  }

  _drawProjectiles(ctx, projectiles) {
    ctx.save();
    for (const pr of projectiles) {
      if (pr.isAirstrikeBomb) {
        ctx.fillStyle = "#262b26";
        ctx.beginPath();
        ctx.ellipse(pr.x, pr.y, 6, 3.5, Math.atan2(pr.vy, pr.vx), 0, Math.PI * 2);
        ctx.fill();
        this._drawGlowFlare(ctx, pr.x - pr.vx * 0.01, pr.y - pr.vy * 0.01, 10, "#ff9b3d", 0.8);
      } else if (pr.ammoType === "explosive" || pr.canisterType) {
        ctx.fillStyle = pr.color || "#d4742c";
        ctx.beginPath();
        ctx.arc(pr.x, pr.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        this._drawGlowFlare(ctx, pr.x, pr.y, 9, pr.color || "#ff9b3d", 0.6);
      } else {
        ctx.strokeStyle = pr.color || "#ffd27a";
        ctx.lineWidth = pr.ammoType === "rail" ? 3 : 2.2;
        ctx.beginPath();
        ctx.moveTo(pr.x, pr.y);
        ctx.lineTo(pr.x - pr.vx * 0.028, pr.y - pr.vy * 0.028);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  _drawZones(ctx, sim, time) {
    for (const z of sim.smokeZones) {
      const fade = Math.min(1, z.life / 1.2);
      ctx.save();
      ctx.globalAlpha = 0.76 * fade;
      for (let i = 0; i < 11; i++) {
        const ang = i * 0.58 + time * 0.65;
        const ox = z.x + Math.cos(ang) * (z.radius * 0.44);
        const oy = z.y + Math.sin(ang * 1.3) * (z.radius * 0.34);
        const sz = 22 + (i % 4) * 6;
        const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, sz);
        g.addColorStop(0, i % 2 === 0 ? "rgba(135, 145, 134, 0.9)" : "rgba(68, 74, 68, 0.85)");
        g.addColorStop(1, "rgba(68, 74, 68, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ox, oy, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const z of sim.gasZones) {
      const fade = Math.min(1, z.life / 1.2);
      ctx.save();
      ctx.globalAlpha = 0.66 * fade;
      for (let i = 0; i < 11; i++) {
        const ang = i * 0.58 - time * 0.85;
        const ox = z.x + Math.cos(ang) * (z.radius * 0.42);
        const oy = z.y + Math.sin(ang * 1.2) * (z.radius * 0.32);
        const sz = 20 + (i % 3) * 7;
        const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, sz);
        g.addColorStop(0, i % 2 === 0 ? "rgba(168, 179, 54, 0.9)" : "rgba(96, 105, 26, 0.8)");
        g.addColorStop(1, "rgba(96, 105, 26, 0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(ox, oy, sz, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (const c of this.casings) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = "#e6b85c";
      ctx.fillRect(-2, -1, 4, 2);
      ctx.restore();
    }

    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.smokePuff ? pt.size : pt.size * 0.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawChaoticLightBlooms(ctx) {
    if (!this.lights.length) return;
    ctx.save();
    ctx.globalCompositeOperation = "screen";
    for (const l of this.lights) {
      const k = l.life / l.maxLife;
      const r = (l.radius || 120) * (0.85 + 0.2 * (1 - k));
      ctx.globalAlpha = Math.min(0.32, l.intensity * k * 0.32);
      const g = ctx.createRadialGradient(l.x, l.y, 4, l.x, l.y, r);
      g.addColorStop(0, l.color);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(l.x, l.y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawPopups(ctx) {
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = pop.big ? "bold 18px monospace" : "bold 13px monospace";
      ctx.textAlign = "center";
      ctx.fillStyle = "#0a0d0a";
      ctx.fillText(pop.text, pop.x + 2, pop.y + 2);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  _drawThumbCompass(ctx, g) {
    ctx.save();
    ctx.strokeStyle = "rgba(163, 212, 151, 0.55)";
    ctx.lineWidth = 2;
    ctx.strokeRect(g.startX - 30, g.startY - 30, 60, 60);

    const dx = g.curX - g.startX;
    const dy = g.curY - g.startY;
    const dist = Math.hypot(dx, dy);
    const maxR = 28;
    const nx = dist > maxR ? g.startX + (dx / dist) * maxR : g.curX;
    const ny = dist > maxR ? g.startY + (dy / dist) * maxR : g.curY;

    ctx.fillStyle = g.action === "peek" ? "#d4742c" : g.action === "up" || g.action === "down" ? "#a3d497" : "#78a86f";
    ctx.fillRect(nx - 10, ny - 10, 20, 20);
    ctx.restore();
  }
}
