/**
 * High-Detail Hi-Bit Articulated Military Soldier Rig (450x800 canvas, ~68px tall).
 * Uses exact 2-bone analytic Inverse Kinematics (IK) for knees & elbows,
 * 1:1 stair-stepping leg kinematics, breathing heave, recoil kickback,
 * boot-to-helmet modular gear, and chaotic battlefield rim-lighting.
 */

function snap2(v) {
  return Math.round(v / 2) * 2;
}

function r2(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

/**
 * Analytic 2-bone Inverse Kinematics solver in 2D.
 * bendDir (+1 or -1) controls knee/elbow flexion direction.
 */
export function solveIK2(ax, ay, tx, ty, L1, L2, bendDir = 1) {
  const dx = tx - ax;
  const dy = ty - ay;
  const rawD = Math.hypot(dx, dy);
  const minD = Math.abs(L1 - L2) + 0.5;
  const maxD = L1 + L2 - 0.25;
  const d = Math.max(minD, Math.min(maxD, rawD));
  const baseAng = Math.atan2(dy, dx);
  const cosA = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const angA = Math.acos(cosA);
  const jointAng = baseAng + bendDir * angA;
  const jx = ax + Math.cos(jointAng) * L1;
  const jy = ay + Math.sin(jointAng) * L1;
  const ex = ax + (dx / Math.max(0.001, rawD)) * d;
  const ey = ay + (dy / Math.max(0.001, rawD)) * d;
  return { jx, jy, ex, ey };
}

function drawLimbSegment(ctx, x1, y1, x2, y2, thickness, fillCol, shadeCol, outlineCol = "#0b0e0b") {
  const ang = Math.atan2(y2 - y1, x2 - x1);
  const len = Math.hypot(x2 - x1, y2 - y1);
  ctx.save();
  ctx.translate(Math.round(x1), Math.round(y1));
  ctx.rotate(ang);
  r2(ctx, -1, -thickness / 2 - 1, len + 2, thickness + 2, outlineCol);
  r2(ctx, 0, -thickness / 2, len, thickness, fillCol);
  r2(ctx, 1, 0, Math.max(1, len - 2), Math.max(1, Math.floor(thickness / 2)), shadeCol);
  ctx.restore();
}

export function drawHiBitWeapon(ctx, weaponId, muzzleFlash = 0, rimColor = null) {
  // Anchor at rear pistol grip / shoulder stock interface (0, 0), pointing +X
  // Returns lead-hand grip offset { handX, handY } for 2-bone arm IK!
  let leadX = 14;
  let leadY = 0;

  if (weaponId === "sniper") {
    // Barrett M82A1 .50 BMG (~46px long)
    r2(ctx, -10, -3, 10, 6, "#171c17"); // heavy stock + recoil pad
    r2(ctx, -2, -4, 18, 5, "#232923"); // upper/lower receiver
    r2(ctx, -1, 1, 4, 5, "#151815"); // pistol grip
    r2(ctx, 5, 1, 7, 6, "#2c332c"); // .50 BMG box mag
    r2(ctx, 2, -8, 12, 4, "#1b201b"); // high-power optic scope
    r2(ctx, 3, -7, 2, 2, "#6fa882"); // lens glint
    r2(ctx, 16, -3, 21, 3, "#2b322b"); // fluted barrel + handguard
    r2(ctx, 18, 0, 3, 5, "#1a1e1a"); // folded bipod
    r2(ctx, 37, -4, 6, 5, "#141814"); // iconic rectangular tank muzzle brake
    if (rimColor) r2(ctx, -2, -4, 38, 1, rimColor);
    leadX = 19;
    leadY = 0;
  } else if (weaponId === "rocket") {
    // RPG-7V2 (~42px)
    r2(ctx, -14, -3, 30, 5, "#36402e"); // steel launch tube
    r2(ctx, -16, -4, 4, 7, "#242b1e"); // flared venturi exhaust
    r2(ctx, -2, -3, 12, 5, "#6b4728"); // wood heatguard
    r2(ctx, 1, 2, 3, 5, "#242b1e"); // rear grip
    r2(ctx, 9, 2, 3, 4, "#242b1e"); // front grip
    r2(ctx, 16, -5, 10, 9, "#465936"); // PG-7V HEAT warhead cone
    r2(ctx, 26, -3, 5, 5, "#677d52"); // nose probe
    if (rimColor) r2(ctx, -12, -3, 38, 1, rimColor);
    leadX = 10;
    leadY = 3;
  } else if (weaponId === "shotgun") {
    // Benelli M4 Tactical (~36px)
    r2(ctx, -10, -2, 10, 5, "#1b1f1b"); // stock
    r2(ctx, 0, -4, 13, 5, "#252b25"); // receiver
    r2(ctx, 0, 1, 3, 5, "#141814"); // pistol grip
    r2(ctx, 13, -3, 15, 2, "#353d35"); // barrel
    r2(ctx, 13, -1, 12, 3, "#1d221d"); // mag tube & forend
    r2(ctx, 4, -5, 4, 1, "#505c50"); // ghost ring sight
    if (rimColor) r2(ctx, 0, -4, 26, 1, rimColor);
    leadX = 16;
    leadY = 1;
  } else if (weaponId === "smg") {
    // HK MP7A1 (~26px)
    r2(ctx, -7, -2, 7, 4, "#1a1f1b"); // collapsed stock
    r2(ctx, 0, -4, 13, 5, "#232924"); // polymer body
    r2(ctx, 2, 1, 3, 6, "#161a16"); // grip + mag
    r2(ctx, 9, 1, 2, 4, "#2b332d"); // folding foregrip
    r2(ctx, 13, -3, 7, 2, "#2f3830"); // barrel/suppressor
    r2(ctx, 3, -6, 5, 2, "#364038"); // micro red-dot
    if (rimColor) r2(ctx, 0, -4, 18, 1, rimColor);
    leadX = 10;
    leadY = 2;
  } else if (weaponId === "plasma") {
    // XM-29 Rail Lance (~36px)
    r2(ctx, -9, -3, 9, 5, "#1e2422");
    r2(ctx, 0, -4, 24, 6, "#28302d");
    r2(ctx, 4, -2, 16, 2, "#78e0c8"); // glowing cyan rail core
    r2(ctx, 2, 2, 3, 5, "#171c1a");
    r2(ctx, 24, -3, 5, 4, "#3b4743");
    if (rimColor) r2(ctx, 0, -4, 26, 1, "#a6f7e2");
    leadX = 14;
    leadY = 1;
  } else {
    // M4A1 Carbine 5.56mm NATO (~34px)
    r2(ctx, -9, -3, 9, 5, "#1b201b"); // crane stock
    r2(ctx, 0, -4, 12, 5, "#262d26"); // receiver
    r2(ctx, 0, 1, 3, 5, "#151915"); // pistol grip
    r2(ctx, 5, 1, 4, 6, "#2e362e"); // curved 30rd STANAG mag
    r2(ctx, 3, -7, 6, 3, "#1d241d"); // holographic sight
    r2(ctx, 12, -4, 10, 4, "#2d362d"); // quad-rail handguard
    r2(ctx, 22, -3, 8, 2, "#1f241f"); // barrel + flash hider
    if (rimColor) r2(ctx, 0, -4, 28, 1, rimColor);
    leadX = 15;
    leadY = 0;
  }

  // Multi-layered chaotic 8-bit muzzle flash
  if (muzzleFlash > 0.08) {
    const tipX =
      weaponId === "sniper" ? 43 : weaponId === "rocket" ? 31 : weaponId === "shotgun" ? 28 : weaponId === "smg" ? 20 : 30;
    const f = muzzleFlash;
    r2(ctx, tipX, -4, Math.round(7 * f + 3), 7, "#fff4c2");
    r2(ctx, tipX + 3, -3, Math.round(11 * f + 4), 5, "#f59e0b");
    r2(ctx, tipX + 7, -1, Math.round(13 * f + 4), 2, "#ef4444");
  }

  return { leadX, leadY };
}

export function drawArticulatedSoldier(ctx, opts) {
  const {
    x,
    y,
    facingDir,
    outfit,
    gear = { boots: 0, legs: 0, armor: 0, helmet: 0 },
    weaponId,
    team,
    state,
    theta,
    breath,
    breathAmp,
    aimAngle,
    muzzleFlash,
    recoil,
    flinch,
    peekBlend = 0,
    stairPhase = 0,
    isRear,
    requiresO2,
    coldBreath,
    shieldHp = 0,
    hp = 100,
    maxHp = 100,
    lightFlash,
  } = opts;

  const isGalactic = requiresO2 || outfit.o2Suit;
  const climbing = state === "spiral_up" || state === "spiral_down";
  const wounded = hp < maxHp * 0.45;
  const rimColor =
    lightFlash && lightFlash.intensity > 0.18
      ? lightFlash.color
      : muzzleFlash > 0.2
        ? "#ffd27a"
        : null;

  // 1:1 Body Kinematics
  const crouchDrop = climbing ? 1 : lerp(5, 2, peekBlend) + (wounded ? 2 : 0);
  const breathY = breath * 0.95 * breathAmp;
  const recoilKickX = -recoil * 4.5 - flinch * 4.0;
  const hipX = recoilKickX * 0.4;
  const hipY = -27 + crouchDrop + breathY * 0.45;

  const torsoLean = climbing
    ? 0.12
    : lerp(0.08, 0.16, peekBlend) - flinch * 0.24 - recoil * 0.09 + (wounded ? 0.08 : 0);
  const shoulderX = hipX + Math.sin(torsoLean) * 19;
  const shoulderY = hipY - Math.cos(torsoLean) * 19 + breathY * 0.65;

  // 2-Bone Leg IK Targets (feet planted realistically on stair treads or floor landing!)
  let backFootX, backFootY, frontFootX, frontFootY;
  let backToeTilt = 0;
  let frontToeTilt = 0;

  if (climbing) {
    const dirClimb = state === "spiral_up" ? 1 : -1;
    const pA = stairPhase * Math.PI * 0.5;
    const pB = pA + Math.PI;
    const liftA = Math.max(0, Math.sin(pA)) * 8.5;
    const liftB = Math.max(0, Math.sin(pB)) * 8.5;
    const stepA = Math.cos(pA) * 7.5;
    const stepB = Math.cos(pB) * 7.5;

    backFootX = -2 + stepA;
    backFootY = 0 - liftA + (dirClimb > 0 ? Math.sin(pA) * -2 : 0);
    frontFootX = 3 + stepB;
    frontFootY = 0 - liftB + (dirClimb > 0 ? Math.sin(pB) * -2 : 0);
    backToeTilt = liftA > 2 ? -0.22 : 0;
    frontToeTilt = liftB > 2 ? -0.22 : 0;
  } else {
    // Cover crouch -> braced wide combat firing stance
    backFootX = lerp(-6, -10, peekBlend);
    backFootY = 0;
    frontFootX = lerp(6, 11, peekBlend);
    frontFootY = 0;
  }

  const L_THIGH = 14.5;
  const L_SHIN = 14.5;
  const legBackIK = solveIK2(hipX - 2, hipY, backFootX, backFootY, L_THIGH, L_SHIN, -1);
  const legFrontIK = solveIK2(hipX + 2, hipY, frontFootX, frontFootY, L_THIGH, L_SHIN, -1);

  // Rifle pose & 2-Bone Arm IK
  const rifleCarryAngle = climbing ? -0.58 : lerp(-0.48, aimAngle, peekBlend);
  const rifleAnchorX = shoulderX + lerp(3, 6, peekBlend) - recoil * 4.5;
  const rifleAnchorY = shoulderY + lerp(5, 2, peekBlend) - recoil * 1.0;

  // Rear & lead hand world positions
  const rearHandX = rifleAnchorX + Math.cos(rifleCarryAngle) * 1;
  const rearHandY = rifleAnchorY + Math.sin(rifleCarryAngle) * 1 + 2;
  const leadDist = weaponId === "smg" ? 10 : weaponId === "rocket" ? 10 : 15;
  const leadHandX = rifleAnchorX + Math.cos(rifleCarryAngle) * leadDist;
  const leadHandY = rifleAnchorY + Math.sin(rifleCarryAngle) * leadDist + 1;

  const armRearIK = solveIK2(shoulderX - 2, shoulderY + 2, rearHandX, rearHandY, 11, 11, 1);
  const armLeadIK = solveIK2(shoulderX + 3, shoulderY + 2, leadHandX, leadHandY, 11.5, 11.5, 1);

  const bootT = gear.boots || 0;
  const legT = gear.legs || 0;
  const armorT = gear.armor || 0;
  const helmT = gear.helmet || 0;

  const bootMain = isGalactic ? "#cad6ce" : bootT >= 2 ? "#4a3c2c" : bootT === 1 ? "#5e4b34" : "#1f221d";
  const bootShade = "#0f120f";
  const pantsMain = isGalactic ? "#bcc7bf" : outfit.primary;
  const pantsShade = isGalactic ? "#6a786e" : outfit.secondary;

  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(facingDir, 1);
  if (isRear) ctx.globalAlpha = 0.88;

  // Ground / stair contact shadow
  r2(ctx, -10, -2, 22, 3, "rgba(0,0,0,0.48)");

  // ---- 1. REAR LEG & BOOT ----
  drawLimbSegment(ctx, hipX - 2, hipY, legBackIK.jx, legBackIK.jy, 6, pantsShade, "#141814");
  drawLimbSegment(ctx, legBackIK.jx, legBackIK.jy, legBackIK.ex, legBackIK.ey - 2, 5, pantsShade, "#141814");
  if (legT >= 1) r2(ctx, legBackIK.jx - 2, legBackIK.jy - 2, 5, 4, "#1d241c"); // knee pad
  drawBoot(ctx, legBackIK.ex, legBackIK.ey, bootMain, bootShade, bootT, isGalactic, backToeTilt);

  // ---- 2. BACK ARM (behind torso, holding handguard when not rear-facing) ----
  if (!isRear) {
    drawLimbSegment(ctx, shoulderX + 2, shoulderY + 2, armLeadIK.jx, armLeadIK.jy, 5, outfit.secondary, "#141814");
    drawLimbSegment(ctx, armLeadIK.jx, armLeadIK.jy, armLeadIK.ex, armLeadIK.ey, 4, outfit.secondary, "#141814");
  }

  // ---- 3. FRONT LEG & BOOT ----
  drawLimbSegment(ctx, hipX + 2, hipY, legFrontIK.jx, legFrontIK.jy, 6, pantsMain, pantsShade);
  drawLimbSegment(ctx, legFrontIK.jx, legFrontIK.jy, legFrontIK.ex, legFrontIK.ey - 2, 5, pantsMain, pantsShade);
  if (legT >= 1) {
    r2(ctx, legFrontIK.jx - 2, legFrontIK.jy - 2, 5, 5, "#1f261e"); // sculpted knee pad
    r2(ctx, legFrontIK.jx - 1, legFrontIK.jy - 1, 3, 2, "#3a4538");
  }
  if (legT >= 2) {
    // Ballistic thigh holster & shin greave
    r2(ctx, hipX, hipY + 3, 5, 6, "#4d3c28");
    r2(ctx, legFrontIK.jx - 2, legFrontIK.jy + 3, 5, 6, "#394537");
  }
  drawBoot(ctx, legFrontIK.ex, legFrontIK.ey, bootMain, bootShade, bootT, isGalactic, frontToeTilt);

  // ---- 4. BACKPACK / O2 TANKS & TORSO ----
  ctx.save();
  ctx.translate(Math.round(hipX), Math.round(hipY));
  ctx.rotate(torsoLean);

  // Military backpack or Galactic twin O2 tanks (drawn on back; prominent in rear climbing view!)
  if (isGalactic) {
    r2(ctx, -12, -21, 7, 16, "#b4bfb6");
    r2(ctx, -11, -19, 3, 12, "#78e0c8");
    r2(ctx, -12, -21, 7, 2, "#e8f0e8");
  } else {
    r2(ctx, -11, -20, 7, 15, outfit.secondary);
    r2(ctx, -10, -18, 5, 6, "#3a4537"); // top pack flap
    r2(ctx, -10, -11, 5, 4, "#544129"); // sleeping roll / pouch
    r2(ctx, -10, -27, 1, 8, "#6a7a67"); // tactical radio whip antenna
  }

  // Muscular armored torso (with visible breathing expansion)
  const chestExp = breath > 0.3 ? 1 : 0;
  const torsoW = 13 + chestExp;
  r2(ctx, -7, -21, torsoW + 2, 22, "#0b0e0b"); // ink outline
  r2(ctx, -6, -20, torsoW, 20, pantsMain);
  // Multi-tone camo mottling
  r2(ctx, -5, -18, 4, 4, pantsShade);
  r2(ctx, 1, -12, 4, 4, pantsShade);
  r2(ctx, -3, -7, 3, 3, outfit.accent);

  // Plate carrier vest (Tier 0..3)
  const vestCol = isGalactic ? "#dfe6df" : armorT >= 2 ? "#283326" : armorT === 1 ? "#3c4a38" : "#4f3e2b";
  r2(ctx, -5, -19, torsoW - 2, 13, vestCol);
  // 3 MOLLE magazine pouches
  r2(ctx, -3, -12, 2, 5, "#59432d");
  r2(ctx, 0, -12, 2, 5, "#59432d");
  r2(ctx, 3, -12, 2, 5, "#59432d");
  if (armorT >= 1) {
    r2(ctx, -6, -20, 6, 4, vestCol); // reinforced shoulder pauldron
  }
  if (armorT >= 2) {
    r2(ctx, 1, -18, 6, 6, "#5a6b54"); // heavy ceramic chest strike plate
  }
  // Unit IFF patch
  r2(ctx, -3, -17, 3, 3, team === 0 ? "#78a86f" : "#c93b2b");

  // ---- 5. HEAD, BALACLAVA & HELMET / NVG / O2 BUBBLE ----
  const headY = -33 + (peekBlend > 0.4 ? 1 : 0);
  // Neck & head contour
  r2(ctx, -4, headY + 1, 10, 12, "#0b0e0b");
  r2(ctx, -3, headY + 2, 8, 10, "#1d221d"); // balaclava
  if (!isRear && !isGalactic) {
    // Realistic shadowed eye-slit & cheek
    r2(ctx, 1, headY + 5, 4, 3, "#cfa682");
    r2(ctx, 3, headY + 6, 1, 1, "#0d0f0d");
  }

  // Helmet shell
  const helmCol = isGalactic ? "#e4ece4" : outfit.helmet;
  r2(ctx, -5, headY - 2, 12, 6, "#0b0e0b");
  r2(ctx, -4, headY - 1, 10, 5, helmCol);
  r2(ctx, -3, headY - 2, 8, 2, outfit.accent);
  r2(ctx, -5, headY + 3, 4, 4, helmCol); // rear nape shell

  if (isGalactic) {
    // Pressurized EVA bubble dome
    r2(ctx, -2, headY, 9, 9, "#326e66");
    r2(ctx, 0, headY + 1, 6, 6, "#78e0c8");
    r2(ctx, 3, headY + 2, 2, 2, "#ffffff");
  } else if (!isRear) {
    // Ear-pro headset + rail
    r2(ctx, -2, headY + 4, 3, 3, "#2b302b");
    if (helmT >= 1) {
      // Tactical goggles
      r2(ctx, 0, headY + 4, 6, 3, "#141a14");
      r2(ctx, 2, headY + 5, 3, 1, "#78a86f");
    }
    if (helmT >= 2) {
      // Dual flip-down NVG tubes with phosphor green lens
      r2(ctx, 3, headY, 6, 3, "#171c17");
      r2(ctx, 7, headY + 1, 2, 2, "#a3d497");
    }
  }

  // Chaotic battlefield 1-2px rim lighting on helmet & torso silhouette!
  if (rimColor) {
    r2(ctx, 5, headY - 1, 2, 5, rimColor);
    r2(ctx, torsoW - 6, -19, 2, 13, rimColor);
  }

  // Cold breath vapor in snow/altitude stages
  if (coldBreath && !isGalactic && breath > 0.35 && !isRear) {
    r2(ctx, 7 + Math.round(breath * 3), headY + 6 - Math.round(breath * 2), 3, 3, "rgba(228,236,232,0.58)");
  }

  ctx.restore(); // end torso/head rotation

  // ---- 6. REAL-LIFE HI-BIT WEAPON & FRONT TRIGGER ARM ----
  if (!isRear) {
    ctx.save();
    ctx.translate(Math.round(rifleAnchorX), Math.round(rifleAnchorY));
    ctx.rotate(rifleCarryAngle);
    drawHiBitWeapon(ctx, weaponId, muzzleFlash, rimColor);
    ctx.restore();

    // Front trigger arm solved by 2-bone IK
    drawLimbSegment(ctx, shoulderX - 1, shoulderY + 2, armRearIK.jx, armRearIK.jy, 5, pantsMain, pantsShade);
    drawLimbSegment(ctx, armRearIK.jx, armRearIK.jy, armRearIK.ex, armRearIK.ey, 4, pantsMain, pantsShade);
    r2(ctx, armRearIK.ex - 2, armRearIK.ey - 2, 4, 4, "#1a1f1a"); // gloved trigger hand
    r2(ctx, leadHandX - 2, leadHandY - 2, 4, 4, "#1a1f1a"); // gloved lead hand
  }

  // ---- 7. BALLISTIC ARMOR PLATE FIELD ----
  if (shieldHp > 0) {
    ctx.strokeStyle = "#a3d497";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(-14, -66, 28, 66);
  }

  ctx.restore();
}

function drawBoot(ctx, fx, fy, bootMain, bootShade, bootT, isGalactic, tilt = 0) {
  ctx.save();
  ctx.translate(Math.round(fx), Math.round(fy));
  ctx.rotate(tilt);
  r2(ctx, -4, -6, 9, 6, "#0b0e0b"); // outline
  r2(ctx, -3, -5, 7, 4, bootMain);
  r2(ctx, -3, -2, 8, 2, bootShade); // heavy lugged sole
  if (bootT >= 1 || isGalactic) {
    r2(ctx, -3, -6, 4, 2, isGalactic ? "#78e0c8" : "#8c6239"); // ankle strap / cuff
  }
  ctx.restore();
}
