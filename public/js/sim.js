import {
  FLOOR_YS,
  FLOORS,
  TOWER_LEFT_X,
  TOWER_RIGHT_X,
  TOWER_RADIUS,
  WORLD_W,
  WORLD_H,
  attackPrepMultiplier,
  getWeapon,
  getGadget,
  getStage,
} from "./config.js";

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function normalizeAngle(a) {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

export class GameSimulation {
  constructor(options = {}) {
    this.stageIndex = options.stageIndex ?? 0;
    this.stage = getStage(this.stageIndex);
    this.isDemo = Boolean(options.isDemo);
    this.isAuthority = options.isAuthority !== false;
    this.onEvent = options.onEvent || (() => {});
    this.slots = options.slots || this._defaultSoloSlots(options.playerLoadout, options.aiDifficulty || "medium");

    this.round = 1;
    this.teamScores = [0, 0];
    this.roundOver = false;
    this.roundOverTimer = 0;
    this.matchOver = false;
    this.winnerTeam = null;
    this.tick = 0;
    this.time = 0;

    this.soldiers = [];
    this.projectiles = [];
    this.inputs = new Map();
    this.aiMemory = new Map();

    this._initRound();
  }

  _defaultSoloSlots(playerLoadout = {}, aiDifficulty = "medium") {
    return [
      {
        slotIndex: 0,
        team: 0,
        mode: "human",
        name: playerLoadout.name || "Sen",
        level: playerLoadout.level || 1,
        loadout: playerLoadout,
        aiDiff: aiDifficulty,
      },
      {
        slotIndex: 1,
        team: 0,
        mode: "ai",
        name: "Müttefik AI",
        level: 2,
        loadout: { weaponId: "carbine", gadgetId: "shield", outfitId: "desert", skillLevel: 2 },
        aiDiff: aiDifficulty,
      },
      {
        slotIndex: 2,
        team: 1,
        mode: "ai",
        name: "Rakip AI 1",
        level: 2,
        loadout: { weaponId: "smg", gadgetId: "grenade", outfitId: "desert", skillLevel: 2 },
        aiDiff: aiDifficulty,
      },
      {
        slotIndex: 3,
        team: 1,
        mode: "ai",
        name: "Rakip AI 2",
        level: 2,
        loadout: { weaponId: "carbine", gadgetId: "turbo_spin", outfitId: "desert", skillLevel: 2 },
        aiDiff: aiDifficulty,
      },
    ];
  }

  _coverAngleForSlot(slotIndex) {
    // Teammates on the same tower stand on slightly offset rear angles so both fit behind the cylinder on one floor!
    return slotIndex % 2 === 0 ? Math.PI - 0.34 : -(Math.PI - 0.34);
  }

  _initRound() {
    this.projectiles = [];
    this.roundOver = false;
    this.roundOverTimer = 0;

    const startFloors = [1, 3, 1, 3];
    const aiWeapons = ["carbine", "smg", "shotgun", "sniper", "rocket", "plasma"];
    const aiOutfits = ["desert", "jungle", "naval", "sky_pilot", "galactic_o2"];

    this.soldiers = this.slots.map((slot, i) => {
      const team = slot.team ?? (i < 2 ? 0 : 1);
      const loadout = slot.loadout || {};
      const weaponId = loadout.weaponId || (slot.mode === "human" ? "carbine" : aiWeapons[(i + this.stageIndex) % Math.min(aiWeapons.length, 2 + Math.floor(this.stageIndex / 2))]);
      const gadgetId = loadout.gadgetId || ["grenade", "shield", "turbo_spin", "med_stim"][i % 4];
      const outfitId = this.stage.requiresOxygenSuit
        ? "galactic_o2"
        : loadout.outfitId || aiOutfits[Math.min(aiOutfits.length - 1, Math.floor(this.stageIndex / 3))];
      const skillLevel = loadout.skillLevel || Math.max(1, Math.min(10, 1 + Math.floor(this.stageIndex * 0.6)));
      const weapon = getWeapon(weaponId);
      const floor = startFloors[i];
      const coverTheta = this._coverAngleForSlot(i);

      const prevKills = this.soldiers[i]?.kills || 0;

      return {
        id: i,
        team,
        name: slot.name || `Bot ${i + 1}`,
        isAI: this.isDemo || slot.mode !== "human",
        aiDiff: slot.aiDiff || "medium",
        floor,
        y: FLOOR_YS[floor],
        theta: coverTheta,
        targetTheta: coverTheta,
        state: "cover", // 'cover' | 'peeking' | 'firing' | 'spiral_up' | 'spiral_down' | 'dead'
        spiralStartFloor: floor,
        spiralTargetFloor: floor,
        spiralProgress: 0,
        spiralDir: i % 2 === 0 ? 1 : -1,
        prepTimer: 0,
        prepDuration: weapon.basePrep * attackPrepMultiplier(skillLevel),
        fireCooldown: 0,
        burstRemaining: 0,
        burstTimer: 0,
        ammo: weapon.magSize,
        maxAmmo: weapon.magSize,
        reloadTimer: 0,
        hp: 100,
        maxHp: 100,
        shieldHp: 0,
        shieldTimer: 0,
        turboTimer: 0,
        gadgetCooldown: 0,
        adrenaline: 0.25,
        breathPhase: Math.random() * Math.PI * 2,
        recoil: 0,
        flinch: 0,
        muzzleFlash: 0,
        aimY: FLOOR_YS[floor],
        weaponId,
        gadgetId,
        outfitId,
        skillLevel,
        queuedPeek: false,
        slotBlockedTimer: 0,
        kills: prevKills,
      };
    });

    this.aiMemory.clear();
    for (const s of this.soldiers) {
      this.inputs.set(s.id, { action: "cover", aimY: s.y, gadget: false, weaponId: null });
      this.aiMemory.set(s.id, {
        thinkTimer: Math.random() * 0.3,
        desiredAction: "cover",
        desiredAimY: s.y,
        peekDuration: 0.9,
        coverDuration: 0.8,
        modeTimer: 0.6 + Math.random() * 0.8,
      });
    }
  }

  setInput(soldierId, input) {
    const s = this.soldiers[soldierId];
    if (!s || s.isAI) return;
    const prev = this.inputs.get(soldierId) || { action: "cover", aimY: s.y, gadget: false };
    this.inputs.set(soldierId, {
      action: input.action || prev.action,
      aimY: typeof input.aimY === "number" ? clamp(input.aimY, 60, WORLD_H - 60) : prev.aimY,
      gadget: Boolean(input.gadget) || prev.gadget,
      weaponId: input.weaponId || null,
    });
  }

  consumeGadgetFlag(soldierId) {
    const inp = this.inputs.get(soldierId);
    if (inp) inp.gadget = false;
  }

  getTowerX(team) {
    return team === 0 ? TOWER_LEFT_X : TOWER_RIGHT_X;
  }

  /**
   * Computes world 2.5D coordinates of a soldier around their cylindrical tower.
   * theta = 0 means facing enemy tower (inner exposed edge).
   * theta = ±PI means tucked behind tower (cover).
   */
  getSoldierWorldPos(s) {
    const towerX = this.getTowerX(s.team);
    const dir = s.team === 0 ? 1 : -1;
    const orbitR = TOWER_RADIUS + 13;
    const x = towerX + dir * Math.cos(s.theta) * orbitR;
    const depthZ = Math.cos(s.theta); // +1 inner/exposed, 0 front/back side, -1 rear behind pipe
    const frontSign = Math.sin(s.theta); // >0 camera-facing front side, <0 back side
    return { x, y: s.y, depthZ, frontSign, towerX, dir };
  }

  /**
   * Rule: "bir katta aynı anda iki kişi borunun arkasına geçebilir ama
   * içeriye bakan ateşe açık tarafta bir kişi durabiliyor."
   */
  isInnerSlotOccupied(team, floor, excludeId) {
    return this.soldiers.some(
      (other) =>
        other.id !== excludeId &&
        other.team === team &&
        other.state !== "dead" &&
        other.floor === floor &&
        (other.state === "peeking" || other.state === "firing")
    );
  }

  isExposedToFire(s) {
    if (s.state === "dead") return false;
    // Exposed whenever leaning out to inner side OR rotating across the front/inner arc during a spiral climb!
    return Math.cos(s.theta) > -0.15;
  }

  step(dt) {
    this.tick += 1;
    this.time += dt;

    if (!this.isAuthority) {
      // Client-side smooth visual interpolation when not host
      this._stepVisualsOnly(dt);
      return;
    }

    if (this.matchOver) return;

    if (this.roundOver) {
      this.roundOverTimer -= dt;
      this._stepProjectiles(dt);
      if (this.roundOverTimer <= 0) {
        if (this.isDemo) {
          this.teamScores = [0, 0];
          this.round = 1;
          this._initRound();
        } else if (this.teamScores[0] >= 2 || this.teamScores[1] >= 2) {
          this.matchOver = true;
          this.winnerTeam = this.teamScores[0] >= 2 ? 0 : 1;
          this._emit({
            type: "match_end",
            winnerTeam: this.winnerTeam,
            teamScores: [...this.teamScores],
            kills: this.soldiers.map((s) => s.kills),
          });
        } else {
          this.round += 1;
          this._initRound();
          this._emit({ type: "round_start", round: this.round, teamScores: [...this.teamScores] });
        }
      }
      return;
    }

    for (const s of this.soldiers) {
      if (s.state === "dead") continue;
      if (s.isAI) this._updateAI(s, dt);
      this._stepSoldier(s, dt);
    }

    this._stepProjectiles(dt);
    this._checkRoundEnd();
  }

  _stepVisualsOnly(dt) {
    for (const s of this.soldiers) {
      if (s.state === "dead") continue;
      const breathRate = 2.6 + s.adrenaline * 5.2 + (1 - s.hp / s.maxHp) * 3.5;
      s.breathPhase += dt * breathRate;
      s.recoil = Math.max(0, s.recoil - dt * 5.5);
      s.flinch = Math.max(0, s.flinch - dt * 4.5);
      s.muzzleFlash = Math.max(0, s.muzzleFlash - dt * 14);
      s.slotBlockedTimer = Math.max(0, s.slotBlockedTimer - dt);
    }
    this._stepProjectiles(dt, true);
  }

  _stepSoldier(s, dt) {
    const inp = this.inputs.get(s.id) || { action: "cover", aimY: s.y, gadget: false };
    const weapon = getWeapon(s.weaponId);

    // Optional weapon switch
    if (inp.weaponId && inp.weaponId !== s.weaponId && s.state === "cover") {
      s.weaponId = inp.weaponId;
      const nw = getWeapon(s.weaponId);
      s.ammo = nw.magSize;
      s.maxAmmo = nw.magSize;
      s.reloadTimer = 0;
      s.prepDuration = nw.basePrep * attackPrepMultiplier(s.skillLevel);
    }

    // Timers & physical breathing
    s.fireCooldown = Math.max(0, s.fireCooldown - dt);
    s.gadgetCooldown = Math.max(0, s.gadgetCooldown - dt);
    s.shieldTimer = Math.max(0, s.shieldTimer - dt);
    if (s.shieldTimer <= 0) s.shieldHp = 0;
    s.turboTimer = Math.max(0, s.turboTimer - dt);
    s.slotBlockedTimer = Math.max(0, s.slotBlockedTimer - dt);
    s.recoil = Math.max(0, s.recoil - dt * 5.5);
    s.flinch = Math.max(0, s.flinch - dt * 4.5);
    s.muzzleFlash = Math.max(0, s.muzzleFlash - dt * 14);

    // Realistic adrenaline & rapid breathing dynamics
    const dangerBoost = s.state === "peeking" || s.state === "firing" || s.state.startsWith("spiral") ? 0.25 : -0.12;
    const lowHpBoost = (1 - s.hp / s.maxHp) * 0.65;
    s.adrenaline = clamp(s.adrenaline + dangerBoost * dt + (lowHpBoost - s.adrenaline) * dt * 0.5, 0.15, 1.0);
    const breathRate = 2.6 + s.adrenaline * 5.2 + (1 - s.hp / s.maxHp) * 3.8;
    s.breathPhase += dt * breathRate;

    // Gadget activation
    if (inp.gadget && s.gadgetCooldown <= 0) {
      this._activateGadget(s, inp);
    }
    this.consumeGadgetFlag(s.id);

    // Reload handling
    if (s.reloadTimer > 0) {
      s.reloadTimer -= dt;
      if (s.reloadTimer <= 0) {
        s.reloadTimer = 0;
        s.ammo = weapon.magSize;
      }
    }

    // Handle active helical climbing / descending
    if (s.state === "spiral_up" || s.state === "spiral_down") {
      const speedMult = s.turboTimer > 0 ? 1.95 : 1.0;
      const spiralDur = 0.92 / speedMult;
      s.spiralProgress += dt / spiralDur;
      const p = clamp(s.spiralProgress, 0, 1);
      const eased = smoothstep(p);
      s.y = lerp(FLOOR_YS[s.spiralStartFloor], FLOOR_YS[s.spiralTargetFloor], eased);

      // Full 360° orbit around the cylinder: Cover(PI) -> Front(PI/2) -> Inner EXPOSED(0) -> Rear(-PI/2) -> Cover(-PI)
      const startTheta = this._coverAngleForSlot(s.id);
      s.theta = normalizeAngle(startTheta + s.spiralDir * p * Math.PI * 2);

      if (p >= 1) {
        s.floor = s.spiralTargetFloor;
        s.y = FLOOR_YS[s.floor];
        s.theta = this._coverAngleForSlot(s.id);
        s.state = "cover";
        s.spiralProgress = 0;
      }
      return;
    }

    // Initiating spiral climb/descent
    if (inp.action === "up" && s.floor < FLOORS - 1) {
      s.state = "spiral_up";
      s.spiralStartFloor = s.floor;
      s.spiralTargetFloor = s.floor + 1;
      s.spiralProgress = 0;
      s.spiralDir = -1; // passes front -> exposed inner -> rear
      s.queuedPeek = false;
      s.prepTimer = 0;
      s.burstRemaining = 0;
      this._emit({ type: "spiral", soldierId: s.id, dir: 1 });
      return;
    }

    if (inp.action === "down" && s.floor > 0) {
      s.state = "spiral_down";
      s.spiralStartFloor = s.floor;
      s.spiralTargetFloor = s.floor - 1;
      s.spiralProgress = 0;
      s.spiralDir = 1;
      s.queuedPeek = false;
      s.prepTimer = 0;
      s.burstRemaining = 0;
      this._emit({ type: "spiral", soldierId: s.id, dir: -1 });
      return;
    }

    // Peek & Attack vs Cover
    if (inp.action === "peek") {
      // Check inner slot occupancy rule (1 teammate per floor on the exposed inner edge!)
      if (s.state === "cover" && this.isInnerSlotOccupied(s.team, s.floor, s.id)) {
        s.queuedPeek = true;
        s.slotBlockedTimer = 0.45;
        this._stayInCover(s, dt);
        return;
      }

      s.queuedPeek = false;
      if (s.state === "cover") {
        s.state = "peeking";
        s.prepDuration = weapon.basePrep * attackPrepMultiplier(s.skillLevel);
        s.prepTimer = 0;
      }

      // Aim smoothly toward target Y (with subtle auto-assist if close to an enemy floor)
      s.aimY = this._computeSmartAim(s, inp.aimY);

      // Move smoothly around front arc toward inner edge (theta -> 0)
      const peekMoveSpeed = 14.5 / attackPrepMultiplier(s.skillLevel) ** 0.35;
      s.theta = this._moveTowardFront(s.theta, 0, peekMoveSpeed * dt);

      if (Math.abs(s.theta) < 0.25) {
        if (s.state === "peeking") {
          s.prepTimer += dt;
          if (s.prepTimer >= s.prepDuration) {
            s.state = "firing";
          }
        }
        if (s.state === "firing") {
          this._handleFiring(s, weapon, dt);
        }
      }
      return;
    }

    // Default: retreat smoothly back into cover behind cylinder
    s.queuedPeek = false;
    s.prepTimer = 0;
    s.burstRemaining = 0;
    this._stayInCover(s, dt);
  }

  _stayInCover(s, dt) {
    s.state = "cover";
    const coverAngle = this._coverAngleForSlot(s.id);
    // Always retreat along the front arc (positive sin) or shortest safe path
    const retreatSpeed = 16.0;
    s.theta = this._moveTowardFront(s.theta, coverAngle, retreatSpeed * dt);

    // Auto-reload partially empty magazine when tucked safely in cover
    if (s.ammo < s.maxAmmo && s.reloadTimer <= 0 && Math.abs(Math.abs(s.theta) - Math.abs(coverAngle)) < 0.2) {
      if (s.ammo === 0) {
        s.reloadTimer = getWeapon(s.weaponId).reloadTime;
      }
    }
  }

  _moveTowardFront(current, target, step) {
    // Move through positive front hemisphere (0..PI) so peeking looks clean and never clips inside pipe
    const curAbs = Math.abs(current);
    const tgtAbs = Math.abs(target);
    const sign = target === 0 ? (current >= 0 ? 1 : -1) : Math.sign(target);
    if (Math.abs(curAbs - tgtAbs) <= step) {
      return target;
    }
    const nextAbs = curAbs + (tgtAbs > curAbs ? step : -step);
    return sign * nextAbs;
  }

  _computeSmartAim(s, rawAimY) {
    const enemies = this.soldiers.filter((e) => e.team !== s.team && e.state !== "dead");
    if (!enemies.length) return rawAimY;

    // Gentle magnetic snap toward nearest exposed enemy if rawAimY is near their floor
    let bestY = rawAimY;
    let bestDist = 52;
    for (const e of enemies) {
      const bonus = this.isExposedToFire(e) ? 20 : 0;
      const d = Math.abs(e.y - rawAimY) - bonus;
      if (d < bestDist) {
        bestDist = d;
        bestY = lerp(rawAimY, e.y, 0.58);
      }
    }
    return clamp(bestY, 55, WORLD_H - 55);
  }

  _handleFiring(s, weapon, dt) {
    if (s.reloadTimer > 0) return;
    if (s.ammo <= 0) {
      s.reloadTimer = weapon.reloadTime;
      return;
    }

    if (s.burstRemaining > 0) {
      s.burstTimer -= dt;
      if (s.burstTimer <= 0) {
        this._spawnWeaponShot(s, weapon);
        s.burstRemaining -= 1;
        s.burstTimer = weapon.burstInterval;
      }
      return;
    }

    if (s.fireCooldown <= 0) {
      this._spawnWeaponShot(s, weapon);
      s.burstRemaining = Math.max(0, (weapon.burstCount || 1) - 1);
      s.burstTimer = weapon.burstInterval;
      s.fireCooldown = weapon.fireCooldown;
    }
  }

  _spawnWeaponShot(s, weapon) {
    if (s.ammo <= 0) {
      s.reloadTimer = weapon.reloadTime;
      return;
    }
    s.ammo -= 1;
    if (s.ammo === 0) {
      s.reloadTimer = weapon.reloadTime;
    }

    const pos = this.getSoldierWorldPos(s);
    const dir = s.team === 0 ? 1 : -1;
    const muzzleX = pos.x + dir * 20;
    const muzzleY = s.y - 16;

    const targetX = this.getTowerX(1 - s.team) - dir * (TOWER_RADIUS * 0.45);
    const dx = targetX - muzzleX;
    const dy = s.aimY - 14 - muzzleY;
    const g = weapon.gravity * this.stage.gravityScale;
    const speed = weapon.speedPx;

    // Gravity-compensated launch angle so shots feel crisp and accurate
    const flightT = Math.abs(dx) / speed;
    const compensatedDy = dy - 0.5 * g * flightT * flightT;
    const baseAngle = Math.atan2(compensatedDy, dx);

    const pellets = weapon.pellets || 1;
    for (let p = 0; p < pellets; p++) {
      const ang = baseAngle + (Math.random() - 0.5) * weapon.spread * 2;
      const spd = speed * (pellets > 1 ? 0.92 + Math.random() * 0.16 : 1);
      this.projectiles.push({
        id: `${this.tick}_${s.id}_${p}`,
        ownerId: s.id,
        team: s.team,
        x: muzzleX,
        y: muzzleY,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        gravity: g,
        damage: weapon.damage,
        splashRadius: weapon.splashRadius || 0,
        splashDamage: weapon.splashDamage || 0,
        ammoType: weapon.ammoType,
        strength: weapon.strength,
        craterRadius: weapon.craterRadius,
        color: weapon.color,
        life: 3.0,
      });
    }

    s.recoil = 1.0;
    s.muzzleFlash = 1.0;
    s.adrenaline = clamp(s.adrenaline + 0.12, 0, 1);

    this._emit({
      type: "shot",
      soldierId: s.id,
      team: s.team,
      x: muzzleX,
      y: muzzleY,
      dir,
      ammoType: weapon.ammoType,
      color: weapon.color,
    });
  }

  _activateGadget(s, inp) {
    const gadget = getGadget(s.gadgetId);
    s.gadgetCooldown = gadget.cooldown;

    if (s.gadgetId === "shield") {
      s.shieldHp = 45;
      s.shieldTimer = 3.5;
      this._emit({ type: "gadget", soldierId: s.id, gadgetId: "shield" });
    } else if (s.gadgetId === "turbo_spin") {
      s.turboTimer = 5.0;
      this._emit({ type: "gadget", soldierId: s.id, gadgetId: "turbo_spin" });
    } else if (s.gadgetId === "med_stim") {
      s.hp = Math.min(s.maxHp, s.hp + 38);
      s.adrenaline = 0.2;
      this._emit({ type: "gadget", soldierId: s.id, gadgetId: "med_stim" });
    } else if (s.gadgetId === "grenade") {
      const pos = this.getSoldierWorldPos(s);
      const dir = s.team === 0 ? 1 : -1;
      const targetX = this.getTowerX(1 - s.team);
      const dx = targetX - pos.x;
      const dy = (inp.aimY || s.y) - (pos.y - 18);
      const g = 290 * this.stage.gravityScale;
      const tFlight = 0.72;
      const vx = dx / tFlight;
      const vy = (dy - 0.5 * g * tFlight * tFlight) / tFlight;

      this.projectiles.push({
        id: `${this.tick}_g_${s.id}`,
        ownerId: s.id,
        team: s.team,
        x: pos.x + dir * 12,
        y: pos.y - 20,
        vx,
        vy,
        gravity: g,
        damage: 34,
        splashRadius: 52,
        splashDamage: 24,
        ammoType: "explosive",
        strength: 95,
        craterRadius: 16,
        color: "#fb923c",
        life: 2.5,
        isGrenade: true,
      });
      this._emit({ type: "gadget", soldierId: s.id, gadgetId: "grenade" });
    }
  }

  _stepProjectiles(dt, visualOnly = false) {
    const alive = [];
    for (const p of this.projectiles) {
      p.life -= dt;
      if (p.life <= 0) continue;

      const prevX = p.x;
      const prevY = p.y;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;

      if (p.x < -30 || p.x > WORLD_W + 30 || p.y > WORLD_H + 30 || p.y < -60) continue;

      if (visualOnly) {
        alive.push(p);
        continue;
      }

      // 1. Check hit against exposed enemy soldiers
      let hitHandled = false;
      for (const e of this.soldiers) {
        if (e.team === p.team || e.state === "dead") continue;
        if (!this.isExposedToFire(e)) continue;

        const ep = this.getSoldierWorldPos(e);
        const bodyCenterY = ep.y - 18;
        const dist = this._pointToSegmentDist(ep.x, bodyCenterY, prevX, prevY, p.x, p.y);
        if (dist <= 18) {
          this._damageSoldier(e, p.damage, p.ownerId, p);
          if (p.splashRadius > 0) {
            this._applySplash(p.x, p.y, p.team, p.splashRadius, p.splashDamage * 0.5, p.ownerId, e.id);
          }
          hitHandled = true;
          break;
        }
      }
      if (hitHandled) continue;

      // 2. Check collision with opposing cylindrical tower surface
      const enemyTeam = 1 - p.team;
      const enemyTowerX = this.getTowerX(enemyTeam);
      if (Math.abs(p.x - enemyTowerX) <= TOWER_RADIUS) {
        // Compute relative horizontal hit position across visible cylinder width [-1, 1]
        const hitU = clamp((p.x - enemyTowerX) / TOWER_RADIUS, -0.92, 0.92);
        this._emit({
          type: "tower_decal",
          team: enemyTeam,
          x: p.x,
          y: p.y,
          hitU,
          ammoType: p.ammoType,
          strength: p.strength,
          craterRadius: p.craterRadius,
          color: p.color,
        });
        if (p.splashRadius > 0) {
          this._applySplash(p.x, p.y, p.team, p.splashRadius, p.splashDamage, p.ownerId, -1);
        }
        continue;
      }

      alive.push(p);
    }
    this.projectiles = alive;
  }

  _applySplash(x, y, attackerTeam, radius, damage, ownerId, ignoreId) {
    for (const e of this.soldiers) {
      if (e.team === attackerTeam || e.state === "dead" || e.id === ignoreId) continue;
      const ep = this.getSoldierWorldPos(e);
      const d = Math.hypot(ep.x - x, ep.y - 18 - y);
      // Even covered enemies near the tower edge take partial splash from rockets/grenades
      if (d <= radius) {
        const coverFactor = this.isExposedToFire(e) ? 1.0 : 0.48;
        const falloff = 1 - d / (radius * 1.25);
        this._damageSoldier(e, Math.max(4, damage * falloff * coverFactor), ownerId, null);
      }
    }
  }

  _damageSoldier(target, amount, attackerId, proj) {
    let dmg = amount;
    if (target.shieldHp > 0) {
      const absorbed = Math.min(target.shieldHp, dmg);
      target.shieldHp -= absorbed;
      dmg -= absorbed;
      if (target.shieldHp <= 0) target.shieldTimer = 0;
    }

    target.hp = Math.max(0, target.hp - dmg);
    target.flinch = 1.0;
    target.adrenaline = 1.0;

    const pos = this.getSoldierWorldPos(target);
    this._emit({
      type: "hit",
      targetId: target.id,
      attackerId,
      damage: Math.round(amount),
      x: pos.x,
      y: pos.y - 22,
      shielded: dmg < amount,
    });

    if (target.hp <= 0) {
      target.state = "dead";
      const attacker = this.soldiers[attackerId];
      if (attacker) attacker.kills += 1;
      this._emit({ type: "ko", targetId: target.id, attackerId, x: pos.x, y: pos.y - 20 });
    }
  }

  _pointToSegmentDist(px, py, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  }

  _checkRoundEnd() {
    const team0Alive = this.soldiers.some((s) => s.team === 0 && s.state !== "dead");
    const team1Alive = this.soldiers.some((s) => s.team === 1 && s.state !== "dead");
    if (!team0Alive || !team1Alive) {
      const roundWinner = team0Alive ? 0 : 1;
      this.teamScores[roundWinner] += 1;
      this.roundOver = true;
      this.roundOverTimer = 2.1;
      this._emit({
        type: "round_end",
        roundWinner,
        round: this.round,
        teamScores: [...this.teamScores],
      });
    }
  }

  _updateAI(s, dt) {
    const mem = this.aiMemory.get(s.id);
    if (!mem) return;
    mem.thinkTimer -= dt;
    mem.modeTimer -= dt;

    const enemies = this.soldiers.filter((e) => e.team !== s.team && e.state !== "dead");
    if (!enemies.length) {
      this.inputs.set(s.id, { action: "cover", aimY: s.y, gadget: false });
      return;
    }

    const diffMult = s.aiDiff === "hard" ? 1.25 : s.aiDiff === "easy" ? 0.65 : 1.0;

    if (mem.thinkTimer <= 0) {
      mem.thinkTimer = (0.18 + Math.random() * 0.16) / diffMult;

      // Pick priority target: prefer exposed or spiraling enemies!
      const exposedEnemy = enemies.find((e) => this.isExposedToFire(e));
      const target = exposedEnemy || enemies[Math.floor(Math.random() * enemies.length)];
      mem.desiredAimY = target.y + (Math.random() - 0.5) * (s.aiDiff === "hard" ? 10 : 28);

      // Incoming threat check
      const threat = this.projectiles.some(
        (p) => p.team !== s.team && Math.abs(p.x - this.getTowerX(s.team)) < 120 && Math.abs(p.y - s.y) < 55
      );

      // Teammate coordination: check if teammate holds the inner slot on our floor
      const slotTaken = this.isInnerSlotOccupied(s.team, s.floor, s.id);

      let gadgetNow = false;
      if (s.gadgetCooldown <= 0 && Math.random() < 0.25 * diffMult) {
        if (s.gadgetId === "med_stim" && s.hp < 55) gadgetNow = true;
        else if (s.gadgetId === "shield" && s.state === "peeking") gadgetNow = true;
        else if (s.gadgetId === "grenade" && exposedEnemy) gadgetNow = true;
        else if (s.gadgetId === "turbo_spin" && slotTaken) gadgetNow = true;
      }

      if (s.reloadTimer > 0 || (threat && Math.random() < 0.72 * diffMult)) {
        mem.desiredAction = "cover";
      } else if (slotTaken && Math.random() < 0.65) {
        // Move to a free floor to create 2-angle crossfire!
        mem.desiredAction = s.floor < 2 ? "up" : s.floor > 2 ? "down" : Math.random() < 0.5 ? "up" : "down";
      } else if (mem.modeTimer <= 0) {
        if (mem.desiredAction === "cover") {
          const roll = Math.random();
          if (roll < 0.66 || exposedEnemy) {
            mem.desiredAction = "peek";
            mem.modeTimer = (0.85 + Math.random() * 0.9) * (s.aiDiff === "easy" ? 0.8 : 1.0);
          } else {
            mem.desiredAction = s.floor === 0 ? "up" : s.floor === FLOORS - 1 ? "down" : Math.random() < 0.5 ? "up" : "down";
            mem.modeTimer = 0.5;
          }
        } else {
          mem.desiredAction = "cover";
          mem.modeTimer = (0.55 + Math.random() * 0.75) / diffMult;
        }
      }

      this.inputs.set(s.id, {
        action: mem.desiredAction,
        aimY: mem.desiredAimY,
        gadget: gadgetNow,
      });
    }
  }

  _emit(evt) {
    this.onEvent(evt);
  }

  exportSnapshot() {
    return {
      tick: this.tick,
      round: this.round,
      teamScores: this.teamScores,
      roundOver: this.roundOver,
      matchOver: this.matchOver,
      winnerTeam: this.winnerTeam,
      soldiers: this.soldiers.map((s) => [
        s.id,
        s.floor,
        Math.round(s.y * 10) / 10,
        Math.round(s.theta * 1000) / 1000,
        s.state,
        s.hp,
        s.shieldHp,
        s.ammo,
        Math.round(s.reloadTimer * 100) / 100,
        Math.round(s.prepTimer * 100) / 100,
        Math.round(s.prepDuration * 100) / 100,
        Math.round(s.aimY),
        s.weaponId,
        s.outfitId,
        s.queuedPeek ? 1 : 0,
        s.kills,
        Math.round(s.gadgetCooldown * 10) / 10,
      ]),
      projectiles: this.projectiles.map((p) => [
        Math.round(p.x * 10) / 10,
        Math.round(p.y * 10) / 10,
        Math.round(p.vx),
        Math.round(p.vy),
        p.gravity,
        p.ammoType,
        p.color,
      ]),
    };
  }

  applySnapshot(snap) {
    if (!snap) return;
    this.tick = snap.tick;
    this.round = snap.round;
    this.teamScores = snap.teamScores || this.teamScores;
    this.roundOver = Boolean(snap.roundOver);
    this.matchOver = Boolean(snap.matchOver);
    this.winnerTeam = snap.winnerTeam ?? null;

    if (Array.isArray(snap.soldiers)) {
      for (const row of snap.soldiers) {
        const s = this.soldiers[row[0]];
        if (!s) continue;
        s.floor = row[1];
        s.y = row[2];
        s.theta = row[3];
        s.state = row[4];
        s.hp = row[5];
        s.shieldHp = row[6];
        s.ammo = row[7];
        s.reloadTimer = row[8];
        s.prepTimer = row[9];
        s.prepDuration = row[10];
        s.aimY = row[11];
        s.weaponId = row[12];
        s.outfitId = row[13];
        s.queuedPeek = Boolean(row[14]);
        s.kills = row[15];
        s.gadgetCooldown = row[16];
      }
    }

    if (Array.isArray(snap.projectiles)) {
      this.projectiles = snap.projectiles.map((p, idx) => ({
        id: `net_${idx}`,
        x: p[0],
        y: p[1],
        vx: p[2],
        vy: p[3],
        gravity: p[4],
        ammoType: p[5],
        color: p[6],
        life: 1.0,
      }));
    }
  }
}
