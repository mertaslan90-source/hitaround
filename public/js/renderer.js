import {
  FLOOR_YS,
  TOWER_LEFT_X,
  TOWER_RIGHT_X,
  TOWER_RADIUS,
  WORLD_H,
  WORLD_W,
  getOutfit,
  getStage,
  getWeapon,
} from "./config.js";
import { t } from "./i18n.js";

export class GameRenderer {
  constructor(canvas, towerTextures) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.towerTextures = towerTextures;
    this.particles = [];
    this.casings = [];
    this.popups = [];
    this.ambient = [];
    this.shake = 0;
    this.lastBiome = null;
    this.thumbGesture = null; // { active, startX, startY, curX, curY, action }
    this.lang = "tr";
    this.localPlayerId = 0;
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
    this.shake = 0;
    this.lastBiome = stage.biome;
    this._seedAmbient(stage);
  }

  _seedAmbient(stage) {
    this.ambient = [];
    const count = stage.particleType === "stars" || stage.particleType === "nebula" ? 55 : 28;
    for (let i = 0; i < count; i++) {
      this.ambient.push({
        x: Math.random() * WORLD_W,
        y: Math.random() * WORLD_H,
        vx: (Math.random() - 0.5) * 28,
        vy: stage.particleType === "embers" || stage.particleType === "steam" ? -(18 + Math.random() * 35) : 16 + Math.random() * 38,
        size: 1.5 + Math.random() * 3.5,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  handleEvent(evt, stageIndex) {
    const stage = getStage(stageIndex);
    if (evt.type === "shot") {
      this._spawnMuzzleParticles(evt.x, evt.y, evt.dir, evt.color, evt.ammoType);
      this.casings.push({
        x: evt.x - evt.dir * 8,
        y: evt.y + 4,
        vx: -evt.dir * (40 + Math.random() * 45),
        vy: -(75 + Math.random() * 45),
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 14,
        life: 0.9,
      });
      if (evt.ammoType === "explosive" || evt.ammoType === "rail") {
        this.shake = Math.max(this.shake, 3.5);
      }
    } else if (evt.type === "tower_decal") {
      this.towerTextures.stampDecal(evt.team, evt.y, evt.hitU, evt.ammoType, evt.strength, evt.craterRadius);
      this._spawnImpactParticles(evt.x, evt.y, evt.ammoType, stage);
      if (evt.ammoType === "explosive") {
        this.shake = Math.max(this.shake, 9);
      }
    } else if (evt.type === "hit") {
      this.shake = Math.max(this.shake, 4.5);
      this.popups.push({
        x: evt.x,
        y: evt.y - 8,
        vy: -36,
        text: evt.shielded ? `🛡️ -${evt.damage}` : `-${evt.damage}`,
        color: evt.shielded ? "#38bdf8" : "#fef08a",
        life: 0.95,
      });
      for (let i = 0; i < 8; i++) {
        this.particles.push({
          x: evt.x,
          y: evt.y,
          vx: (Math.random() - 0.5) * 130,
          vy: (Math.random() - 0.5) * 130,
          size: 2.5 + Math.random() * 2.5,
          color: evt.shielded ? "#38bdf8" : "#fb7185",
          gravity: 160,
          life: 0.35 + Math.random() * 0.2,
          maxLife: 0.55,
        });
      }
    } else if (evt.type === "ko") {
      this.shake = Math.max(this.shake, 10);
      this.popups.push({
        x: evt.x,
        y: evt.y - 16,
        vy: -26,
        text: "K.O!",
        color: "#f43f5e",
        life: 1.4,
        big: true,
      });
    }
  }

  _spawnMuzzleParticles(x, y, dir, color, ammoType) {
    const count = ammoType === "buckshot" ? 9 : 5;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: dir * (70 + Math.random() * 110),
        vy: (Math.random() - 0.5) * 70,
        size: 2 + Math.random() * 3,
        color: i % 2 === 0 ? "#fef08a" : color,
        gravity: 30,
        life: 0.16 + Math.random() * 0.12,
        maxLife: 0.28,
      });
    }
  }

  _spawnImpactParticles(x, y, ammoType, stage) {
    const isBoom = ammoType === "explosive";
    const count = isBoom ? 22 : 7;
    const chipColor = ammoType === "plasma" ? "#22d3ee" : stage.towerLight;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * (isBoom ? 220 : 120),
        vy: (Math.random() - 0.7) * (isBoom ? 210 : 110),
        size: isBoom ? 3 + Math.random() * 5 : 2 + Math.random() * 2.5,
        color: isBoom && i % 2 === 0 ? "#fb923c" : chipColor,
        gravity: isBoom ? 240 : 320,
        life: isBoom ? 0.55 + Math.random() * 0.35 : 0.28 + Math.random() * 0.2,
        maxLife: 0.9,
      });
    }
    if (isBoom) {
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: 10,
        ring: true,
        color: "#fde047",
        gravity: 0,
        life: 0.32,
        maxLife: 0.32,
      });
    }
  }

  stepEffects(dt, stage) {
    this.shake = Math.max(0, this.shake - dt * 28);

    // Ambient atmosphere motion
    for (const a of this.ambient) {
      a.phase += dt * 2.2;
      if (stage.particleType === "rain") {
        a.x -= 45 * dt;
        a.y += 420 * dt;
      } else if (stage.particleType === "stars" || stage.particleType === "nebula") {
        // Twinkle in place
      } else {
        a.x += (a.vx + Math.sin(a.phase) * 12) * dt;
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

    // Active particles
    const nextP = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.ring) p.size += 120 * dt;
      nextP.push(p);
    }
    this.particles = nextP;

    // Brass casings
    const nextC = [];
    for (const c of this.casings) {
      c.life -= dt;
      if (c.life <= 0) continue;
      c.vy += 380 * dt;
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.rot += c.vrot * dt;
      nextC.push(c);
    }
    this.casings = nextC;

    // Floating damage / KO popups
    const nextPop = [];
    for (const pop of this.popups) {
      pop.life -= dt;
      if (pop.life <= 0) continue;
      pop.y += pop.vy * dt;
      nextPop.push(pop);
    }
    this.popups = nextPop;
  }

  render(sim, dt = 1 / 60) {
    const stage = getStage(sim.stageIndex);
    if (this.lastBiome !== stage.biome) {
      this.resetForStage(sim.stageIndex);
    }
    this.stepEffects(dt, stage);

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const rect = this.canvas.getBoundingClientRect();
    const targetW = Math.max(1, Math.round(rect.width * dpr));
    const targetH = Math.max(1, Math.round(rect.height * dpr));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(targetW / WORLD_W, targetH / WORLD_H);

    // Subtle impact camera shake
    if (this.shake > 0.2) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }

    this._drawBackground(ctx, stage, sim.time);
    this._drawAmbient(ctx, stage, sim.time);

    // Compute world info for all 4 soldiers
    const soldierEntries = sim.soldiers.map((s) => ({
      s,
      pos: sim.getSoldierWorldPos(s),
    }));

    // 1. Rear soldiers behind the pipe (depthZ < -0.15)
    for (const entry of soldierEntries) {
      if (entry.s.state !== "dead" && entry.pos.depthZ < -0.15) {
        this._drawSoldier(ctx, sim, stage, entry, true);
      }
    }

    // 2. Both cylindrical towers (full top-to-bottom height with scarred surface decals & 5 ring collars)
    this._drawTower(ctx, 0, TOWER_LEFT_X, stage);
    this._drawTower(ctx, 1, TOWER_RIGHT_X, stage);

    // 3. Front / Inner-exposed soldiers (depthZ >= -0.15)
    for (const entry of soldierEntries) {
      if (entry.s.state !== "dead" && entry.pos.depthZ >= -0.15) {
        this._drawSoldier(ctx, sim, stage, entry, false);
      }
    }

    // 4. Projectiles, casings, particles, popups
    this._drawProjectiles(ctx, sim.projectiles);
    this._drawParticles(ctx);
    this._drawPopups(ctx);

    // 5. One-thumb floating compass when active
    if (this.thumbGesture && this.thumbGesture.active) {
      this._drawThumbCompass(ctx, this.thumbGesture);
    }

    ctx.restore();
  }

  _drawBackground(ctx, stage, time) {
    // Rich vertical sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    sky.addColorStop(0, stage.sky[0]);
    sky.addColorStop(0.55, stage.sky[1]);
    sky.addColorStop(1, stage.sky[2]);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    const b = stage.biome;

    if (b === "yellow_stone" || b === "pyramids") {
      // Sun disc
      ctx.fillStyle = "rgba(255, 248, 214, 0.72)";
      ctx.beginPath();
      ctx.arc(WORLD_W * 0.52, 165, 42, 0, Math.PI * 2);
      ctx.fill();

      // Distant canyon mesas or pyramids
      ctx.fillStyle = "rgba(146, 64, 14, 0.35)";
      if (b === "pyramids") {
        ctx.beginPath();
        ctx.moveTo(60, 680);
        ctx.lineTo(175, 470);
        ctx.lineTo(295, 680);
        ctx.moveTo(220, 680);
        ctx.lineTo(325, 510);
        ctx.lineTo(435, 680);
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.moveTo(0, 620);
        ctx.lineTo(80, 520);
        ctx.lineTo(165, 520);
        ctx.lineTo(210, 585);
        ctx.lineTo(285, 500);
        ctx.lineTo(360, 500);
        ctx.lineTo(450, 610);
        ctx.lineTo(450, 800);
        ctx.lineTo(0, 800);
        ctx.fill();
      }
      // Rolling desert dunes
      ctx.fillStyle = "rgba(180, 83, 9, 0.35)";
      ctx.beginPath();
      ctx.moveTo(0, 705);
      ctx.quadraticCurveTo(140, 660, 260, 710);
      ctx.quadraticCurveTo(360, 745, 450, 695);
      ctx.lineTo(450, 800);
      ctx.lineTo(0, 800);
      ctx.fill();
    } else if (b === "jungle") {
      // Misty jungle ridge silhouettes & giant canopy leaves
      ctx.fillStyle = "rgba(6, 78, 59, 0.45)";
      ctx.beginPath();
      ctx.moveTo(0, 600);
      ctx.quadraticCurveTo(120, 520, 230, 580);
      ctx.quadraticCurveTo(340, 630, 450, 550);
      ctx.lineTo(450, 800);
      ctx.lineTo(0, 800);
      ctx.fill();

      ctx.fillStyle = "rgba(4, 47, 46, 0.55)";
      for (let x = 30; x < WORLD_W; x += 95) {
        ctx.beginPath();
        ctx.arc(x, 750, 75, Math.PI, 0);
        ctx.fill();
      }
    } else if (b === "battleship") {
      // Distant naval superstructure & rolling ocean waves
      ctx.fillStyle = "rgba(30, 41, 59, 0.55)";
      ctx.fillRect(150, 535, 150, 80);
      ctx.fillRect(195, 475, 55, 65);
      ctx.fillRect(218, 425, 6, 50);

      // Animated ocean wave layers
      for (let layer = 0; layer < 3; layer++) {
        const baseY = 635 + layer * 48;
        ctx.fillStyle = layer === 0 ? "rgba(14, 116, 144, 0.65)" : layer === 1 ? "rgba(8, 76, 108, 0.78)" : "rgba(15, 23, 42, 0.85)";
        ctx.beginPath();
        ctx.moveTo(0, WORLD_H);
        for (let x = 0; x <= WORLD_W; x += 25) {
          const wy = baseY + Math.sin(x * 0.03 + time * (1.8 + layer * 0.5) + layer) * 8;
          ctx.lineTo(x, wy);
        }
        ctx.lineTo(WORLD_W, WORLD_H);
        ctx.closePath();
        ctx.fill();
      }
    } else if (b === "harbor" || b === "hydro_dam") {
      ctx.fillStyle = "rgba(15, 23, 42, 0.35)";
      ctx.fillRect(160, 480, 12, 220);
      ctx.fillRect(160, 480, 115, 10);
      ctx.fillRect(280, 510, 10, 190);
      ctx.fillStyle = "rgba(14, 165, 233, 0.32)";
      ctx.fillRect(0, 685, WORLD_W, 115);
    } else if (b === "glacier") {
      ctx.fillStyle = "rgba(255, 255, 255, 0.45)";
      ctx.beginPath();
      ctx.moveTo(0, 660);
      ctx.lineTo(130, 460);
      ctx.lineTo(235, 595);
      ctx.lineTo(340, 440);
      ctx.lineTo(450, 640);
      ctx.lineTo(450, 800);
      ctx.lineTo(0, 800);
      ctx.fill();
    } else if (b === "volcano") {
      ctx.fillStyle = "rgba(24, 24, 27, 0.7)";
      ctx.beginPath();
      ctx.moveTo(0, 740);
      ctx.lineTo(175, 510);
      ctx.lineTo(275, 510);
      ctx.lineTo(450, 740);
      ctx.lineTo(450, 800);
      ctx.lineTo(0, 800);
      ctx.fill();
      ctx.fillStyle = "rgba(249, 115, 22, 0.75)";
      ctx.fillRect(0, 745, WORLD_W, 55);
    } else if (b === "neon_city") {
      const buildings = [
        [15, 430, 50],
        [75, 360, 48],
        [170, 390, 52],
        [235, 310, 58],
        [305, 410, 45],
        [385, 350, 60],
      ];
      buildings.forEach(([bx, by, bw], idx) => {
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fillRect(bx, by, bw, WORLD_H - by);
        ctx.fillStyle = idx % 2 === 0 ? "rgba(34, 211, 238, 0.45)" : "rgba(244, 63, 94, 0.45)";
        for (let wy = by + 16; wy < WORLD_H - 30; wy += 24) {
          ctx.fillRect(bx + 8, wy, bw - 16, 4);
        }
      });
    } else if (b === "launch_pad") {
      ctx.fillStyle = "rgba(248, 250, 252, 0.25)";
      ctx.beginPath();
      ctx.arc(225, 760, 95, Math.PI, 0);
      ctx.fill();
      ctx.fillStyle = "rgba(148, 163, 184, 0.4)";
      ctx.fillRect(212, 340, 26, 360);
      ctx.beginPath();
      ctx.moveTo(212, 340);
      ctx.lineTo(225, 290);
      ctx.lineTo(238, 340);
      ctx.fill();
    } else if (b === "cloud_fleet") {
      // Passing sky airships & glowing cloud deck
      const shipX = ((time * 18) % (WORLD_W + 140)) - 70;
      ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
      ctx.beginPath();
      ctx.ellipse(shipX, 235, 48, 18, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
      for (let cx = 0; cx <= WORLD_W; cx += 65) {
        ctx.beginPath();
        ctx.arc(cx, 745, 55, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (b === "stratosphere") {
      // Glowing curved blue Earth horizon below
      const earthGrad = ctx.createRadialGradient(WORLD_W / 2, 1340, 560, WORLD_W / 2, 1340, 720);
      earthGrad.addColorStop(0, "#1d4ed8");
      earthGrad.addColorStop(0.82, "#38bdf8");
      earthGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
      ctx.fillStyle = earthGrad;
      ctx.beginPath();
      ctx.arc(WORLD_W / 2, 1340, 700, Math.PI * 1.1, Math.PI * 1.9);
      ctx.fill();
    } else if (b === "lunar_orbit") {
      // Glowing Blue Earth in space + cratered lunar surface at bottom
      const earth = ctx.createRadialGradient(215, 200, 12, 225, 210, 56);
      earth.addColorStop(0, "#60a5fa");
      earth.addColorStop(1, "#1e3a8a");
      ctx.fillStyle = earth;
      ctx.beginPath();
      ctx.arc(225, 210, 54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(52, 211, 153, 0.45)";
      ctx.beginPath();
      ctx.arc(212, 198, 18, 0, Math.PI * 2);
      ctx.arc(240, 224, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#475569";
      ctx.beginPath();
      ctx.ellipse(WORLD_W / 2, 815, 280, 95, 0, Math.PI, 0);
      ctx.fill();
    } else if (b === "deep_nebula") {
      // Vivid cosmic nebula clouds
      const neb1 = ctx.createRadialGradient(160, 260, 10, 160, 260, 175);
      neb1.addColorStop(0, "rgba(192, 132, 252, 0.36)");
      neb1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb1;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);

      const neb2 = ctx.createRadialGradient(290, 520, 10, 290, 520, 165);
      neb2.addColorStop(0, "rgba(34, 211, 238, 0.28)");
      neb2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = neb2;
      ctx.fillRect(0, 0, WORLD_W, WORLD_H);
    }
  }

  _drawAmbient(ctx, stage, time) {
    const pt = stage.particleType;
    ctx.save();
    for (const a of this.ambient) {
      if (pt === "stars" || pt === "nebula") {
        const alpha = 0.35 + 0.55 * Math.abs(Math.sin(time * 1.8 + a.phase));
        ctx.fillStyle = `rgba(255,255,255,${alpha.toFixed(2)})`;
        ctx.fillRect(a.x, a.y, a.size * 0.65, a.size * 0.65);
      } else if (pt === "rain") {
        ctx.strokeStyle = "rgba(186, 230, 253, 0.42)";
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x - 3, a.y + 12);
        ctx.stroke();
      } else if (pt === "embers") {
        ctx.fillStyle = "rgba(251, 146, 60, 0.75)";
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.6, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt === "snow") {
        ctx.fillStyle = "rgba(255, 255, 255, 0.78)";
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt === "leaves") {
        ctx.fillStyle = "rgba(163, 230, 53, 0.6)";
        ctx.beginPath();
        ctx.ellipse(a.x, a.y, a.size, a.size * 0.45, a.phase, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = "rgba(255, 245, 220, 0.25)";
        ctx.beginPath();
        ctx.arc(a.x, a.y, a.size * 0.55, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawTower(ctx, team, towerX, stage) {
    const tex = team === 0 ? this.towerTextures.leftCanvas : this.towerTextures.rightCanvas;
    const x0 = towerX - TOWER_RADIUS;
    const w = TOWER_RADIUS * 2;

    // Drop shadow behind pipe
    ctx.fillStyle = "rgba(0,0,0,0.28)";
    ctx.fillRect(x0 + 5, 0, w, WORLD_H);

    // Draw persistent battle-scarred cylindrical skin
    ctx.drawImage(tex, x0, 0, w, WORLD_H);

    // Cylindrical 3D specular highlight & edge wrap shadow
    const cylShade = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    cylShade.addColorStop(0.0, "rgba(0,0,0,0.40)");
    cylShade.addColorStop(0.24, "rgba(255,255,255,0.22)");
    cylShade.addColorStop(0.50, "rgba(255,255,255,0.03)");
    cylShade.addColorStop(0.84, "rgba(0,0,0,0.34)");
    cylShade.addColorStop(1.0, "rgba(0,0,0,0.52)");
    ctx.fillStyle = cylShade;
    ctx.fillRect(x0, 0, w, WORLD_H);

    // Subtle helical guide lines between floors showing climb spirals
    ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1.5;
    for (let f = 0; f < FLOOR_YS.length - 1; f++) {
      ctx.beginPath();
      ctx.moveTo(x0 + 4, FLOOR_YS[f]);
      ctx.bezierCurveTo(
        x0 + w * 0.35,
        FLOOR_YS[f] - 35,
        x0 + w * 0.65,
        FLOOR_YS[f + 1] + 35,
        x0 + w - 4,
        FLOOR_YS[f + 1]
      );
      ctx.stroke();
    }

    // Crisp side outlines
    ctx.strokeStyle = "rgba(15, 23, 42, 0.65)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0, WORLD_H);
    ctx.moveTo(x0 + w, 0);
    ctx.lineTo(x0 + w, WORLD_H);
    ctx.stroke();

    // 5 Trapezoidal Ring-Collar Platforms wrapping around the pipe (inspired by Sketch 2!)
    for (let f = 0; f < FLOOR_YS.length; f++) {
      const fy = FLOOR_YS[f];
      const collarW = w + 26;
      const cx0 = towerX - collarW / 2;

      // Beveled collar body
      ctx.fillStyle = stage.collarColor;
      ctx.beginPath();
      ctx.moveTo(cx0, fy);
      ctx.lineTo(cx0 + collarW, fy);
      ctx.lineTo(cx0 + collarW - 9, fy + 16);
      ctx.lineTo(cx0 + 9, fy + 16);
      ctx.closePath();
      ctx.fill();

      // Top rim highlight & team color accent strip
      ctx.fillStyle = "rgba(255,255,255,0.22)";
      ctx.fillRect(cx0 + 2, fy, collarW - 4, 3);

      ctx.fillStyle = team === 0 ? "rgba(56, 189, 248, 0.72)" : "rgba(251, 113, 133, 0.72)";
      ctx.fillRect(cx0 + 10, fy + 6, collarW - 20, 3);

      ctx.strokeStyle = "rgba(15, 23, 42, 0.8)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(cx0, fy);
      ctx.lineTo(cx0 + collarW, fy);
      ctx.lineTo(cx0 + collarW - 9, fy + 16);
      ctx.lineTo(cx0 + 9, fy + 16);
      ctx.closePath();
      ctx.stroke();
    }
  }

  _drawSoldier(ctx, sim, stage, entry, isRear) {
    const { s, pos } = entry;
    const outfit = getOutfit(stage.requiresOxygenSuit ? "galactic_o2" : s.outfitId);
    const weapon = getWeapon(s.weaponId);

    const facingDir = s.team === 0 ? 1 : -1;
    const breath = Math.sin(s.breathPhase);
    const breathAmp = 1.0 + s.adrenaline * 1.4 + (1 - s.hp / s.maxHp) * 1.5;
    const bobY = breath * 0.85 * breathAmp;
    const scaleX = (1 + breath * 0.025 * breathAmp) * (isRear ? 0.88 : 1.0);
    const scaleY = isRear ? 0.88 : 1.0;

    // Helical spiral spin indicator trail
    if (s.state === "spiral_up" || s.state === "spiral_down") {
      ctx.save();
      ctx.strokeStyle = s.turboTimer > 0 ? "rgba(34, 211, 238, 0.6)" : "rgba(255,255,255,0.32)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y - 18, 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(pos.x - s.recoil * facingDir * 3.5, pos.y + bobY);
    if (isRear) {
      ctx.globalAlpha = s.id === this.localPlayerId ? 0.55 : 0.35;
    }
    ctx.scale(scaleX * facingDir, scaleY);

    // Slight forward lean when peeking/attacking
    const lean = s.state === "peeking" || s.state === "firing" ? 0.14 : s.flinch * -0.18;
    ctx.rotate(lean);

    // Ground shadow on ring-collar
    ctx.fillStyle = "rgba(0,0,0,0.34)";
    ctx.beginPath();
    ctx.ellipse(0, 1, 13, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Slightly-stocky stylized proportions (~42px tall, chunky shoulders & boots, NOT tall/lanky)
    // 1. Boots & sturdy short legs
    const walkSwing = s.state.startsWith("spiral") ? Math.sin(s.spiralProgress * Math.PI * 6) * 4.5 : 0;
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(-7 + walkSwing, -10, 6, 10);
    ctx.fillRect(1 - walkSwing, -10, 6, 10);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-8 + walkSwing, -3, 8, 4);
    ctx.fillRect(0 - walkSwing, -3, 8, 4);

    // 2. Backpack / Twin Galactic Oxygen Tanks
    if (outfit.o2Suit || stage.requiresOxygenSuit) {
      ctx.fillStyle = "#cbd5e1";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(-14, -27, 7, 15, 3);
      ctx.fill();
      ctx.stroke();
      // Glowing cyan O2 gauge strip
      ctx.fillStyle = "#22d3ee";
      ctx.fillRect(-12.5, -24, 3, 9);
    } else {
      ctx.fillStyle = outfit.secondary;
      ctx.beginPath();
      ctx.roundRect(-12, -25, 6, 12, 2);
      ctx.fill();
    }

    // 3. Chunky armored torso (expands subtly with rapid breathing)
    const chestW = 19 + breath * 0.65 * breathAmp;
    ctx.fillStyle = outfit.primary;
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(-chestW / 2, -28, chestW, 18, 5);
    ctx.fill();
    ctx.stroke();

    // Team chest stripe
    ctx.fillStyle = s.team === 0 ? "#38bdf8" : "#fb7185";
    ctx.fillRect(-chestW / 2 + 2, -22, chestW - 4, 4);

    // 4. Head & Helmet / Oxygen Bubble Visor
    ctx.fillStyle = outfit.helmet;
    ctx.beginPath();
    ctx.arc(1, -35, 9.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (outfit.o2Suit || stage.requiresOxygenSuit) {
      // Pressurized transparent galactic bubble dome
      ctx.fillStyle = "rgba(56, 189, 248, 0.45)";
      ctx.strokeStyle = "#e2e8f0";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(2, -35, 11.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // Visor shine
      ctx.fillStyle = "rgba(255,255,255,0.7)";
      ctx.beginPath();
      ctx.ellipse(5, -39, 3.2, 1.8, -0.5, 0, Math.PI * 2);
      ctx.fill();
    } else if (!isRear) {
      // Tactical visor / goggles
      ctx.fillStyle = outfit.visor;
      ctx.beginPath();
      ctx.roundRect(1, -38.5, 9, 5.5, 2.5);
      ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillRect(3, -37.5, 4, 1.5);
    }

    // Visible cold breath vapor in Glacier / Sky stages!
    if (stage.coldBreath && !stage.requiresOxygenSuit && breath > 0.35 && !isRear) {
      ctx.fillStyle = `rgba(255,255,255,${((breath - 0.35) * 0.65).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(13 + breath * 4, -32 - breath * 2, 3.5 + breath * 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Weapon & articulated arm (when not facing completely away)
    if (!isRear) {
      const aimAngle =
        s.state === "peeking" || s.state === "firing"
          ? Math.atan2(s.aimY - s.y, Math.abs(TOWER_RIGHT_X - TOWER_LEFT_X))
          : -0.38;
      ctx.save();
      ctx.translate(4, -20);
      ctx.rotate(aimAngle);
      this._drawWeaponSprite(ctx, weapon);

      // Volumetric muzzle flash
      if (s.muzzleFlash > 0.1) {
        ctx.fillStyle = `rgba(254, 240, 138, ${s.muzzleFlash.toFixed(2)})`;
        ctx.beginPath();
        ctx.ellipse(24, -1, 9 * s.muzzleFlash, 5 * s.muzzleFlash, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. Active Energy Shield Bubble
    if (s.shieldHp > 0) {
      ctx.strokeStyle = "rgba(56, 189, 248, 0.85)";
      ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, -21, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();

    // HUD Overlays anchored above soldier (unflipped)
    this._drawSoldierOverhead(ctx, sim, s, pos, isRear);
  }

  _drawWeaponSprite(ctx, weapon) {
    ctx.fillStyle = "#1e293b";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1.2;

    if (weapon.id === "rocket") {
      ctx.fillStyle = "#3f6212";
      ctx.fillRect(-4, -5, 25, 7);
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(19, -4.5, 4, 6);
    } else if (weapon.id === "sniper") {
      ctx.fillRect(-2, -3.5, 27, 4.5);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(6, -6, 8, 2.5);
    } else if (weapon.id === "plasma") {
      ctx.fillStyle = "#334155";
      ctx.fillRect(-2, -4, 22, 6);
      ctx.fillStyle = "#22d3ee";
      ctx.fillRect(5, -2.5, 13, 2.5);
    } else if (weapon.id === "shotgun") {
      ctx.fillStyle = "#78350f";
      ctx.fillRect(-3, -3, 18, 5);
      ctx.fillStyle = "#334155";
      ctx.fillRect(4, -4, 14, 3);
    } else {
      ctx.fillRect(-2, -3.5, 19, 5);
      ctx.fillStyle = weapon.color;
      ctx.fillRect(6, -2, 6, 2);
    }
  }

  _drawSoldierOverhead(ctx, sim, s, pos, isRear) {
    const oy = pos.y - 54;
    const isLocal = s.id === this.localPlayerId;

    // Local player arrow marker
    if (isLocal) {
      ctx.fillStyle = "#fde047";
      ctx.beginPath();
      ctx.moveTo(pos.x, oy - 11);
      ctx.lineTo(pos.x - 5, oy - 18);
      ctx.lineTo(pos.x + 5, oy - 18);
      ctx.closePath();
      ctx.fill();
    }

    // HP Bar
    const barW = 32;
    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(pos.x - barW / 2 - 1, oy - 6, barW + 2, 6);
    const pct = Math.max(0, s.hp / s.maxHp);
    ctx.fillStyle = s.team === 0 ? "#38bdf8" : "#fb7185";
    ctx.fillRect(pos.x - barW / 2, oy - 5, barW * pct, 4);

    // Attack Prep Gauge ("tatlı atağa çıkış" wind-up circle)
    if (s.state === "peeking" && s.prepDuration > 0 && !isRear) {
      const p = Math.min(1, s.prepTimer / s.prepDuration);
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(pos.x, oy - 18, 8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p);
      ctx.stroke();
    }

    // Subtle aiming trajectory line + VELO/STRENGTH cue for local player while peeking/firing
    if (isLocal && (s.state === "peeking" || s.state === "firing")) {
      const targetX = sim.getTowerX(1 - s.team);
      ctx.save();
      ctx.setLineDash([5, 5]);
      ctx.strokeStyle = "rgba(253, 224, 71, 0.48)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(pos.x + (s.team === 0 ? 18 : -18), pos.y - 18);
      ctx.lineTo(targetX, s.aimY - 16);
      ctx.stroke();

      // Crosshair on target tower
      ctx.setLineDash([]);
      ctx.strokeStyle = "#fde047";
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(targetX, s.aimY - 16, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Turn-taking occupancy warning ("SIRA BEKLE" when teammate holds the inner edge!)
    if ((s.queuedPeek || s.slotBlockedTimer > 0) && isLocal) {
      ctx.fillStyle = "rgba(245, 158, 11, 0.92)";
      ctx.beginPath();
      ctx.roundRect(pos.x - 32, oy - 24, 64, 15, 4);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 9px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(t(this.lang, "turnWait"), pos.x, oy - 13);
    }

    // Reloading badge
    if (s.reloadTimer > 0 && isLocal) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.beginPath();
      ctx.roundRect(pos.x - 24, oy - 24, 48, 14, 4);
      ctx.fill();
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 8.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(t(this.lang, "reloading"), pos.x, oy - 14);
    }
  }

  _drawProjectiles(ctx, projectiles) {
    for (const p of projectiles) {
      ctx.save();
      if (p.ammoType === "explosive") {
        ctx.fillStyle = p.isGrenade ? "#22c55e" : "#ef4444";
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(p.x - p.vx * 0.015, p.y - p.vy * 0.015, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.ammoType === "plasma") {
        ctx.shadowColor = "#22d3ee";
        ctx.shadowBlur = 10;
        ctx.strokeStyle = "#22d3ee";
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.025, p.y - p.vy * 0.025);
        ctx.stroke();
      } else {
        ctx.strokeStyle = p.color || "#fde047";
        ctx.lineWidth = p.ammoType === "rail" ? 3.2 : 2.3;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.028, p.y - p.vy * 0.028);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (const c of this.casings) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(c.rot);
      ctx.fillStyle = "#fbbf24";
      ctx.fillRect(-2, -1, 4, 2);
      ctx.restore();
    }

    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.ring) {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawPopups(ctx) {
    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = pop.big ? "900 18px system-ui, sans-serif" : "800 13px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.strokeStyle = "rgba(15, 23, 42, 0.9)";
      ctx.lineWidth = 3;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }
  }

  _drawThumbCompass(ctx, g) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.fillStyle = "rgba(15, 23, 42, 0.28)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(g.startX, g.startY, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Thumb nub
    const dx = g.curX - g.startX;
    const dy = g.curY - g.startY;
    const dist = Math.hypot(dx, dy);
    const maxR = 32;
    const nx = dist > maxR ? g.startX + (dx / dist) * maxR : g.curX;
    const ny = dist > maxR ? g.startY + (dy / dist) * maxR : g.curY;

    ctx.fillStyle = g.action === "peek" ? "#fde047" : g.action === "up" || g.action === "down" ? "#38bdf8" : "#e2e8f0";
    ctx.beginPath();
    ctx.arc(nx, ny, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
