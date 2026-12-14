import {
  FLOOR_YS,
  FLOORS,
  ORDNANCE,
  TOWER_LEFT_X,
  TOWER_RIGHT_X,
  TOWER_RADIUS,
  WORLD_W,
  WORLD_H,
  attackPrepMultiplier,
  getGearBonus,
  getStage,
  getWeapon,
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
    this.smokeZones = [];
    this.gasZones = [];
    this.airstrikes = [];
    this.airstrikeUsedBySlot = [false, false, false, false];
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
        name: playerLoadout.name || "ALFA-1",
        level: playerLoadout.level || 1,
        loadout: playerLoadout,
        aiDiff: aiDifficulty,
      },
      {
        slotIndex: 1,
        team: 0,
        mode: "ai",
        name: "ALFA-2 (AI)",
        level: 2,
        loadout: { weaponId: "carbine", gadgetId: "shield", outfitId: "desert", skillLevel: 2 },
        aiDiff: aiDifficulty,
      },
      {
        slotIndex: 2,
        team: 1,
        mode: "ai",
        name: "BRAVO-1 (AI)",
        level: 2,
        loadout: { weaponId: "smg", gadgetId: "grenade", outfitId: "desert", skillLevel: 2 },
        aiDiff: aiDifficulty,
      },
      {
        slotIndex: 3,
        team: 1,
        mode: "ai",
        name: "BRAVO-2 (AI)",
        level: 2,
        loadout: { weaponId: "carbine", gadgetId: "turbo_spin", outfitId: "desert", skillLevel: 2 },
        aiDiff: aiDifficulty,
      },
    ];
  }

  _coverAngleForSlot(slotIndex) {
    return slotIndex % 2 === 0 ? Math.PI - 0.34 : -(Math.PI - 0.34);
  }

  _initRound() {
    this.projectiles = [];
    this.smokeZones = [];
    this.gasZones = [];
    this.airstrikes = [];
    this.roundOver = false;
    this.roundOverTimer = 0;

    if (this.isDemo) {
      this.airstrikeUsedBySlot = [false, false, false, false];
    }

    const startFloors = [1, 3, 1, 3];
    const aiWeapons = ["carbine", "smg", "shotgun", "sniper", "rocket", "plasma"];
    const aiOutfits = ["desert", "jungle", "naval", "sky_pilot", "galactic_o2"];

    this.soldiers = this.slots.map((slot, i) => {
      const team = slot.team ?? (i < 2 ? 0 : 1);
      const loadout = slot.loadout || {};
      const weaponId =
        loadout.weaponId ||
        (slot.mode === "human"
          ? "carbine"
          : aiWeapons[(i + this.stageIndex) % Math.min(aiWeapons.length, 2 + Math.floor(this.stageIndex / 2))]);
      const gadgetId = loadout.gadgetId || ["grenade", "shield", "turbo_spin", "med_stim"][i % 4];
      const outfitId = this.stage.requiresOxygenSuit
        ? "galactic_o2"
        : loadout.outfitId || aiOutfits[Math.min(aiOutfits.length - 1, Math.floor(this.stageIndex / 3))];
      const skillLevel = loadout.skillLevel || Math.max(1, Math.min(10, 1 + Math.floor(this.stageIndex * 0.6)));
      const aiTier = Math.min(3, Math.floor(this.stageIndex / 4));
      const gear = loadout.gear || { boots: aiTier, legs: aiTier, armor: aiTier, helmet: aiTier };
      const gearBonus = getGearBonus(gear);

      const weapon = getWeapon(weaponId);
      const floor = startFloors[i];
      const coverTheta = this._coverAngleForSlot(i);
      const prevKills = this.soldiers[i]?.kills || 0;
      const maxHp = 100 + gearBonus.maxHpBonus;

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
        state: "cover",
        spiralStartFloor: floor,
        spiralTargetFloor: floor,
        spiralProgress: 0,
        spiralDir: i % 2 === 0 ? 1 : -1,
        stairPhase: 0,
        stepTimer: 0,
        peekBlend: 0,
        prepTimer: 0,
        prepDuration: weapon.basePrep * attackPrepMultiplier(skillLevel) * gearBonus.prepSpeedMult,
        fireCooldown: 0,
        burstRemaining: 0,
        burstTimer: 0,
        ammo: weapon.magSize,
        maxAmmo: weapon.magSize,
        reloadTimer: 0,
        hp: maxHp,
        maxHp,
        shieldHp: 0,
        shieldTimer: 0,
        turboTimer: 0,
        gadgetCooldown: 0,
        ordnanceCd: { frag: 0, smoke: 0, teargas: 0, plate: 0 },
        airstrikeUsed: Boolean(this.airstrikeUsedBySlot[i]),
        bleedTimer: 0,
        bleedDps: 0,
        bleedTick: 0,
        inGas: false,
        inSmoke: false,
        adrenaline: 0.25,
        breathPhase: Math.random() * Math.PI * 2,
        recoil: 0,
        flinch: 0,
        muzzleFlash: 0,
        aimY: FLOOR_YS[floor],
        weaponId,
        gadgetId,
        outfitId,
        gear,
        skillLevel,
        queuedPeek: false,
        slotBlockedTimer: 0,
        kills: prevKills,
      };
    });

    this.aiMemory.clear();
    for (const s of this.soldiers) {
      this.inputs.set(s.id, { action: "cover", aimY: s.y, gadget: false, ordnance: null, weaponId: null });
      this.aiMemory.set(s.id, {
        thinkTimer: Math.random() * 0.3,
        desiredAction: "cover",
        desiredAimY: s.y,
        modeTimer: 0.6 + Math.random() * 0.8,
      });
    }
  }

  setInput(soldierId, input) {
    const s = this.soldiers[soldierId];
    if (!s || s.isAI) return;
    const prev = this.inputs.get(soldierId) || { action: "cover", aimY: s.y, gadget: false, ordnance: null, weaponId: null };
    this.inputs.set(soldierId, {
      action: input.action || prev.action,
      aimY: typeof input.aimY === "number" ? clamp(input.aimY, 60, WORLD_H - 60) : prev.aimY,
      gadget: Boolean(input.gadget) || prev.gadget,
      ordnance: input.ordnance || prev.ordnance,
      weaponId: input.weaponId || prev.weaponId,
    });
  }

  consumeTransientFlags(soldierId) {
    const inp = this.inputs.get(soldierId);
    if (inp) {
      inp.gadget = false;
      inp.ordnance = null;
      inp.weaponId = null;
    }
  }

  getTowerX(team) {
    return team === 0 ? TOWER_LEFT_X : TOWER_RIGHT_X;
  }

  getSoldierWorldPos(s) {
    const towerX = this.getTowerX(s.team);
    const dir = s.team === 0 ? 1 : -1;
    const orbitR = TOWER_RADIUS + 14;
    const x = towerX + dir * Math.cos(s.theta) * orbitR;
    const depthZ = Math.cos(s.theta);
    const frontSign = Math.sin(s.theta);
    return { x, y: s.y, depthZ, frontSign, towerX, dir };
  }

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
    return Math.cos(s.theta) > -0.15;
  }

  step(dt) {
    this.tick += 1;
    this.time += dt;

    if (!this.isAuthority) {
      this._stepVisualsOnly(dt);
      return;
    }

    if (this.matchOver) return;

    if (this.roundOver) {
      this.roundOverTimer -= dt;
      this._stepProjectiles(dt);
      this._stepZonesAndAirstrikes(dt);
      if (this.roundOverTimer <= 0) {
        if (this.isDemo) {
          this.teamScores = [0, 0];
          this.round = 1;
          this.airstrikeUsedBySlot = [false, false, false, false];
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

    this._stepZonesAndAirstrikes(dt);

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
      const wantPeek = s.state === "peeking" || s.state === "firing" ? 1 : 0;
      s.peekBlend = clamp(s.peekBlend + (wantPeek - s.peekBlend) * Math.min(1, dt * 10), 0, 1);
      if (s.state === "spiral_up" || s.state === "spiral_down") {
        s.stairPhase = (s.stairPhase + dt * 15) % 16;
      }
    }
    this._stepProjectiles(dt, true);
    this._stepZonesOnly(dt);
  }

  _stepZonesOnly(dt) {
    this.smokeZones = this.smokeZones.filter((z) => {
      z.life -= dt;
      return z.life > 0;
    });
    this.gasZones = this.gasZones.filter((z) => {
      z.life -= dt;
      return z.life > 0;
    });
    this.airstrikes = this.airstrikes.filter((a) => {
      a.t += dt;
      return a.t < a.duration;
    });
  }

  _stepZonesAndAirstrikes(dt) {
    this.smokeZones = this.smokeZones.filter((z) => {
      z.life -= dt;
      return z.life > 0;
    });
    this.gasZones = this.gasZones.filter((z) => {
      z.life -= dt;
      return z.life > 0;
    });

    // Advance diagonal airstrikes
    const nextStrikes = [];
    for (const a of this.airstrikes) {
      a.t += dt;
      // Drop 5 diagonal bombs onto the inner hostile side of enemy tower (top floor -> bottom floor)
      while (a.bombsSpawned < 5 && a.t >= 0.42 + a.bombsSpawned * 0.21) {
        const idx = a.bombsSpawned;
        a.bombsSpawned += 1;
        const enemyTowerX = this.getTowerX(a.targetTeam);
        const dirFromEnemy = a.targetTeam === 0 ? 1 : -1; // inner hostile face
        const targetX = enemyTowerX + dirFromEnemy * (TOWER_RADIUS * 0.85);
        const targetY = FLOOR_YS[4 - idx] - 6;

        // Spawn from upper corner toward enemy tower's inner face
        const spawnX = a.targetTeam === 1 ? 65 + idx * 14 : WORLD_W - 65 - idx * 14;
        const spawnY = -28 - idx * 12;
        const flightTime = 0.36;

        this.projectiles.push({
          id: `${this.tick}_air_${idx}`,
          ownerId: a.callerId,
          team: a.team,
          x: spawnX,
          y: spawnY,
          vx: (targetX - spawnX) / flightTime,
          vy: (targetY - spawnY) / flightTime,
          gravity: 110,
          damage: 42,
          splashRadius: 56,
          splashDamage: 22,
          ammoType: "explosive",
          strength: 100,
          craterRadius: 19,
          color: "#ff9b3d",
          life: 2.0,
          isAirstrikeBomb: true,
        });
        this._emit({ type: "bomb_whistle", x: spawnX, y: spawnY });
      }
      if (a.t < a.duration) nextStrikes.push(a);
    }
    this.airstrikes = nextStrikes;
  }

  _stepSoldier(s, dt) {
    const inp = this.inputs.get(s.id) || { action: "cover", aimY: s.y, gadget: false, ordnance: null, weaponId: null };
    const gearBonus = getGearBonus(s.gear);

    // Live weapon swap from bottom War Console
    if (inp.weaponId && inp.weaponId !== s.weaponId) {
      s.weaponId = inp.weaponId;
      const nw = getWeapon(s.weaponId);
      s.ammo = nw.magSize;
      s.maxAmmo = nw.magSize;
      s.reloadTimer = 0;
      s.burstRemaining = 0;
      s.prepDuration = nw.basePrep * attackPrepMultiplier(s.skillLevel) * gearBonus.prepSpeedMult;
    }

    const weapon = getWeapon(s.weaponId);

    // Timers & physical breathing
    s.fireCooldown = Math.max(0, s.fireCooldown - dt);
    s.gadgetCooldown = Math.max(0, s.gadgetCooldown - dt);
    for (const k of Object.keys(s.ordnanceCd)) {
      s.ordnanceCd[k] = Math.max(0, s.ordnanceCd[k] - dt);
    }
    s.shieldTimer = Math.max(0, s.shieldTimer - dt);
    if (s.shieldTimer <= 0) s.shieldHp = 0;
    s.turboTimer = Math.max(0, s.turboTimer - dt);
    s.slotBlockedTimer = Math.max(0, s.slotBlockedTimer - dt);
    s.recoil = Math.max(0, s.recoil - dt * 5.5);
    s.flinch = Math.max(0, s.flinch - dt * 4.5);
    s.muzzleFlash = Math.max(0, s.muzzleFlash - dt * 14);

    // Zone checks (Smoke & Tear Gas)
    const pos = this.getSoldierWorldPos(s);
    s.inSmoke = this.smokeZones.some((z) => Math.hypot(z.x - pos.x, z.y - pos.y) <= z.radius);
    s.inGas = this.gasZones.some(
      (z) => z.targetTeam === s.team && Math.hypot(z.x - pos.x, z.y - pos.y) <= z.radius
    );

    if (s.inGas) {
      const resist = this.stage.requiresOxygenSuit ? 0.85 : gearBonus.gasResist;
      const gasDmg = 5.5 * (1 - resist) * dt;
      s.hp = Math.max(1, s.hp - gasDmg); // gas weakens & coughs; direct hit finishes
      s.adrenaline = clamp(s.adrenaline + 0.5 * dt, 0.2, 1.0);
      if (Math.random() < dt * 2.2) s.flinch = Math.max(s.flinch, 0.55);
    }

    // Active tactical bleeding
    if (s.bleedTimer > 0) {
      s.bleedTimer = Math.max(0, s.bleedTimer - dt);
      s.bleedTick += dt;
      s.hp = Math.max(0, s.hp - s.bleedDps * dt);
      if (s.bleedTick >= 0.28) {
        s.bleedTick = 0;
        this._emit({ type: "bleed_drip", targetId: s.id, x: pos.x, y: pos.y - 18 });
      }
      if (s.hp <= 0) {
        s.state = "dead";
        this._emit({ type: "ko", targetId: s.id, attackerId: -1, x: pos.x, y: pos.y - 20 });
        return;
      }
    }

    // Adrenaline & breathing
    const dangerBoost = s.state === "peeking" || s.state === "firing" || s.state.startsWith("spiral") ? 0.25 : -0.12;
    const lowHpBoost = (1 - s.hp / s.maxHp) * 0.65;
    s.adrenaline = clamp(s.adrenaline + dangerBoost * dt + (lowHpBoost - s.adrenaline) * dt * 0.5, 0.15, 1.0);
    const breathRate = 2.6 + s.adrenaline * 5.2 + (1 - s.hp / s.maxHp) * 3.8;
    s.breathPhase += dt * breathRate;

    // Console Ordnance / Legacy Gadget Activation
    if (inp.ordnance) {
      this._activateOrdnance(s, inp.ordnance, inp.aimY);
    } else if (inp.gadget && s.gadgetCooldown <= 0) {
      const mapLegacy = { grenade: "frag", shield: "plate", turbo_spin: "turbo_spin", med_stim: "med_stim" };
      this._activateOrdnance(s, mapLegacy[s.gadgetId] || "frag", inp.aimY);
      s.gadgetCooldown = ORDNANCE.frag.cooldown;
    }
    this.consumeTransientFlags(s.id);

    // Reload handling
    if (s.reloadTimer > 0) {
      s.reloadTimer -= dt;
      if (s.reloadTimer <= 0) {
        s.reloadTimer = 0;
        s.ammo = weapon.magSize;
      }
    }

    // Helical climb/descend along the physical 3D spiral staircase (linear tread elevation)
    if (s.state === "spiral_up" || s.state === "spiral_down") {
      const speedMult = (s.turboTimer > 0 ? 1.95 : 1.0) * gearBonus.spiralSpeedMult;
      const spiralDur = 0.96 / speedMult;
      s.spiralProgress += dt / spiralDur;
      s.peekBlend = Math.max(0, s.peekBlend - dt * 8);

      const p = clamp(s.spiralProgress, 0, 1);
      s.y = lerp(FLOOR_YS[s.spiralStartFloor], FLOOR_YS[s.spiralTargetFloor], p);
      s.stairPhase = p * 16;

      s.stepTimer += dt * speedMult;
      if (s.stepTimer >= 0.16) {
        s.stepTimer = 0;
        this._emit({ type: "footstep", soldierId: s.id, team: s.team });
      }

      const startTheta = this._coverAngleForSlot(s.id);
      s.theta = normalizeAngle(startTheta + s.spiralDir * p * Math.PI * 2);

      if (p >= 1) {
        s.floor = s.spiralTargetFloor;
        s.y = FLOOR_YS[s.floor];
        s.theta = this._coverAngleForSlot(s.id);
        s.state = "cover";
        s.spiralProgress = 0;
        s.stairPhase = 0;
      }
      return;
    }

    if (inp.action === "up" && s.floor < FLOORS - 1) {
      s.state = "spiral_up";
      s.spiralStartFloor = s.floor;
      s.spiralTargetFloor = s.floor + 1;
      s.spiralProgress = 0;
      s.spiralDir = -1;
      s.stepTimer = 0.12;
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
      s.stepTimer = 0.12;
      s.queuedPeek = false;
      s.prepTimer = 0;
      s.burstRemaining = 0;
      this._emit({ type: "spiral", soldierId: s.id, dir: -1 });
      return;
    }

    // Peek & Attack
    if (inp.action === "peek") {
      if (s.state === "cover" && this.isInnerSlotOccupied(s.team, s.floor, s.id)) {
        s.queuedPeek = true;
        s.slotBlockedTimer = 0.45;
        this._stayInCover(s, dt, gearBonus);
        return;
      }

      s.queuedPeek = false;
      const gasPenalty = s.inGas ? 1.65 : 1.0;
      s.prepDuration = weapon.basePrep * attackPrepMultiplier(s.skillLevel) * gearBonus.prepSpeedMult * gasPenalty;

      if (s.state === "cover") {
        s.state = "peeking";
        s.prepTimer = 0;
      }

      s.aimY = this._computeSmartAim(s, inp.aimY);
      const peekMoveSpeed = (14.5 * gearBonus.peekSpeedMult) / attackPrepMultiplier(s.skillLevel) ** 0.35;
      s.theta = this._moveTowardFront(s.theta, 0, peekMoveSpeed * dt);
      s.peekBlend = clamp(s.peekBlend + dt * 9.5, 0, 1);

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

    s.queuedPeek = false;
    s.prepTimer = 0;
    s.burstRemaining = 0;
    this._stayInCover(s, dt, gearBonus);
  }

  _stayInCover(s, dt, gearBonus) {
    s.state = "cover";
    s.peekBlend = clamp(s.peekBlend - dt * 9.0, 0, 1);
    const coverAngle = this._coverAngleForSlot(s.id);
    const retreatSpeed = 16.0 * (gearBonus?.peekSpeedMult || 1.0);
    s.theta = this._moveTowardFront(s.theta, coverAngle, retreatSpeed * dt);

    if (s.ammo < s.maxAmmo && s.reloadTimer <= 0 && Math.abs(Math.abs(s.theta) - Math.abs(coverAngle)) < 0.2) {
      if (s.ammo === 0) {
        s.reloadTimer = getWeapon(s.weaponId).reloadTime;
      }
    }
  }

  _moveTowardFront(current, target, step) {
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

    const flightT = Math.abs(dx) / speed;
    const compensatedDy = dy - 0.5 * g * flightT * flightT;
    const baseAngle = Math.atan2(compensatedDy, dx);

    const smokeJitter = s.inSmoke || this.smokeZones.some((z) => Math.abs(z.x - targetX) < z.radius && Math.abs(z.y - s.aimY) < z.radius) ? 0.12 : 0;
    const totalSpread = weapon.spread + smokeJitter;

    const pellets = weapon.pellets || 1;
    for (let p = 0; p < pellets; p++) {
      const ang = baseAngle + (Math.random() - 0.5) * totalSpread * 2;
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

  _activateOrdnance(s, type, aimY) {
    if (type === "airstrike") {
      if (s.airstrikeUsed) return;
      s.airstrikeUsed = true;
      this.airstrikeUsedBySlot[s.id] = true;
      this.airstrikes.push({
        team: s.team,
        targetTeam: 1 - s.team,
        callerId: s.id,
        t: 0,
        duration: 2.3,
        bombsSpawned: 0,
      });
      this._emit({ type: "airstrike_call", team: s.team, targetTeam: 1 - s.team, callerId: s.id });
      return;
    }

    if (type === "plate") {
      if (s.ordnanceCd.plate > 0) return;
      s.ordnanceCd.plate = ORDNANCE.plate.cooldown;
      s.shieldHp = 45;
      s.shieldTimer = 4.5;
      this._emit({ type: "gadget", soldierId: s.id, gadgetId: "shield" });
      return;
    }

    if (type === "turbo_spin") {
      s.turboTimer = 5.0;
      this._emit({ type: "gadget", soldierId: s.id, gadgetId: "turbo_spin" });
      return;
    }

    if (type === "med_stim") {
      s.hp = Math.min(s.maxHp, s.hp + 38);
      s.bleedTimer = 0;
      s.adrenaline = 0.2;
      this._emit({ type: "gadget", soldierId: s.id, gadgetId: "med_stim" });
      return;
    }

    // Throwing canisters: frag | smoke | teargas
    if (!ORDNANCE[type] || s.ordnanceCd[type] > 0) return;
    s.ordnanceCd[type] = ORDNANCE[type].cooldown;

    const pos = this.getSoldierWorldPos(s);
    const dir = s.team === 0 ? 1 : -1;
    const targetX = this.getTowerX(1 - s.team) - dir * (TOWER_RADIUS * 0.4);
    const dx = targetX - pos.x;
    const dy = (aimY || s.y) - (pos.y - 18);
    const g = 290 * this.stage.gravityScale;
    const tFlight = type === "smoke" ? 0.56 : 0.72;
    const vx = dx / tFlight;
    const vy = (dy - 0.5 * g * tFlight * tFlight) / tFlight;

    this.projectiles.push({
      id: `${this.tick}_ord_${type}_${s.id}`,
      ownerId: s.id,
      team: s.team,
      x: pos.x + dir * 12,
      y: pos.y - 20,
      vx,
      vy,
      gravity: g,
      damage: type === "frag" ? 36 : 4,
      splashRadius: type === "frag" ? 54 : 0,
      splashDamage: type === "frag" ? 24 : 0,
      ammoType: type === "frag" ? "explosive" : type,
      strength: type === "frag" ? 95 : 20,
      craterRadius: type === "frag" ? 16 : 2,
      color: type === "smoke" ? "#cbd5cb" : type === "teargas" ? "#c2b838" : "#d4742c",
      life: 2.5,
      canisterType: type,
    });
    this._emit({ type: "gadget", soldierId: s.id, gadgetId: type });
  }

  _deployCanister(p) {
    if (p.canisterType === "smoke") {
      this.smokeZones.push({
        x: p.x,
        y: p.y,
        radius: 74,
        life: 6.5,
        maxLife: 6.5,
      });
      this._emit({ type: "gas_deploy", kind: "smoke", x: p.x, y: p.y });
    } else if (p.canisterType === "teargas") {
      this.gasZones.push({
        team: p.team,
        targetTeam: 1 - p.team,
        x: p.x,
        y: p.y,
        radius: 66,
        life: 6.5,
        maxLife: 6.5,
      });
      this._emit({ type: "gas_deploy", kind: "teargas", x: p.x, y: p.y });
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

      if (p.x < -40 || p.x > WORLD_W + 40 || p.y > WORLD_H + 40 || p.y < -90) continue;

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
          if (p.canisterType === "smoke" || p.canisterType === "teargas") {
            this._deployCanister(p);
          } else {
            this._damageSoldier(e, p.damage, p.ownerId, p);
            if (p.splashRadius > 0) {
              this._applySplash(p.x, p.y, p.team, p.splashRadius, p.splashDamage * 0.5, p.ownerId, e.id);
            }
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
        if (p.canisterType === "smoke" || p.canisterType === "teargas") {
          this._deployCanister(p);
          continue;
        }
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
      if (d <= radius) {
        const coverFactor = this.isExposedToFire(e) ? 1.0 : 0.48;
        const falloff = 1 - d / (radius * 1.25);
        this._damageSoldier(e, Math.max(4, damage * falloff * coverFactor), ownerId, null);
      }
    }
  }

  _damageSoldier(target, amount, attackerId, proj) {
    const gearBonus = getGearBonus(target.gear);
    let dmg = amount * (1 - gearBonus.dmgReduction);
    let absorbed = 0;

    if (target.shieldHp > 0) {
      absorbed = Math.min(target.shieldHp, dmg);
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
      damage: Math.round(dmg),
      x: pos.x,
      y: pos.y - 22,
      shielded: absorbed > 0 && dmg < 1,
    });

    // Unshielded direct damage triggers realistic 8-bit bleeding!
    if (dmg >= 6 && target.hp > 0) {
      target.bleedTimer = Math.max(target.bleedTimer, 2.4 * gearBonus.bleedMult);
      target.bleedDps = dmg >= 28 ? 3.2 : 1.8;
      this._emit({
        type: "bleed",
        targetId: target.id,
        team: target.team,
        x: pos.x,
        y: pos.y - 18,
        dir: target.team === 0 ? -1 : 1,
        amount: dmg,
      });
    }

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
      this.inputs.set(s.id, { action: "cover", aimY: s.y, gadget: false, ordnance: null });
      return;
    }

    const diffMult = s.aiDiff === "hard" ? 1.25 : s.aiDiff === "easy" ? 0.65 : 1.0;

    if (mem.thinkTimer <= 0) {
      mem.thinkTimer = (0.18 + Math.random() * 0.16) / diffMult;

      const exposedEnemy = enemies.find((e) => this.isExposedToFire(e));
      const target = exposedEnemy || enemies[Math.floor(Math.random() * enemies.length)];
      mem.desiredAimY = target.y + (Math.random() - 0.5) * (s.aiDiff === "hard" ? 10 : 28);

      const threat = this.projectiles.some(
        (p) => p.team !== s.team && Math.abs(p.x - this.getTowerX(s.team)) < 120 && Math.abs(p.y - s.y) < 55
      );

      const slotTaken = this.isInnerSlotOccupied(s.team, s.floor, s.id);

      let ordnanceNow = null;
      if (Math.random() < 0.18 * diffMult) {
        if (s.hp < 60 && s.ordnanceCd.plate <= 0) ordnanceNow = "plate";
        else if (exposedEnemy && s.ordnanceCd.frag <= 0 && Math.random() < 0.5) ordnanceNow = "frag";
        else if (s.ordnanceCd.teargas <= 0 && Math.random() < 0.35) ordnanceNow = "teargas";
        else if (s.ordnanceCd.smoke <= 0 && Math.random() < 0.25) ordnanceNow = "smoke";
        else if (s.aiDiff === "hard" && !s.airstrikeUsed && this.time > 8 && Math.random() < 0.12) ordnanceNow = "airstrike";
      }

      // Evade tear gas by climbing/descending!
      if (s.inGas && Math.random() < 0.7) {
        mem.desiredAction = s.floor < FLOORS - 1 ? "up" : "down";
        mem.modeTimer = 0.6;
      } else if (s.reloadTimer > 0 || (threat && Math.random() < 0.72 * diffMult)) {
        mem.desiredAction = "cover";
      } else if (slotTaken && Math.random() < 0.65) {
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
        gadget: false,
        ordnance: ordnanceNow,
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
        Math.round(s.hp),
        Math.round(s.shieldHp),
        s.ammo,
        Math.round(s.reloadTimer * 100) / 100,
        Math.round(s.prepTimer * 100) / 100,
        Math.round(s.prepDuration * 100) / 100,
        Math.round(s.aimY),
        s.weaponId,
        s.outfitId,
        s.queuedPeek ? 1 : 0,
        s.kills,
        Math.round(s.bleedTimer * 10) / 10,
        s.airstrikeUsed ? 1 : 0,
        { ...s.ordnanceCd },
        s.gear,
        s.inGas ? 1 : 0,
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
      smokeZones: this.smokeZones.map((z) => [Math.round(z.x), Math.round(z.y), z.radius, Math.round(z.life * 10) / 10]),
      gasZones: this.gasZones.map((z) => [z.targetTeam, Math.round(z.x), Math.round(z.y), z.radius, Math.round(z.life * 10) / 10]),
      airstrikes: this.airstrikes.map((a) => [a.team, a.targetTeam, Math.round(a.t * 100) / 100, a.duration]),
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
        s.bleedTimer = row[16] || 0;
        s.airstrikeUsed = Boolean(row[17]);
        if (row[18]) s.ordnanceCd = row[18];
        if (row[19]) s.gear = row[19];
        s.inGas = Boolean(row[20]);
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

    if (Array.isArray(snap.smokeZones)) {
      this.smokeZones = snap.smokeZones.map((z) => ({ x: z[0], y: z[1], radius: z[2], life: z[3], maxLife: 6.5 }));
    }
    if (Array.isArray(snap.gasZones)) {
      this.gasZones = snap.gasZones.map((z) => ({ targetTeam: z[0], x: z[1], y: z[2], radius: z[3], life: z[4], maxLife: 6.5 }));
    }
    if (Array.isArray(snap.airstrikes)) {
      this.airstrikes = snap.airstrikes.map((a) => ({ team: a[0], targetTeam: a[1], t: a[2], duration: a[3] }));
    }
  }
}
