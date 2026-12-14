/**
 * Detailed 8-Bit Military Pixel Art Sprites (drawn directly on 225x400 pixel grid).
 * Every figure, weapon, vehicle, and rim highlight snaps strictly to integer pixels.
 */

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function drawPixelWeapon(ctx, weaponId, muzzleFlash = 0, rimColor = null) {
  // Anchor at soldier shoulder/hands (0, 0), pointing +X
  if (weaponId === "sniper") {
    // Barrett M82A1 .50 BMG
    px(ctx, -3, -2, 14, 3, "#1a1f1b"); // receiver & stock
    px(ctx, 2, 1, 3, 2, "#2d332d"); // heavy mag
    px(ctx, 3, -4, 6, 2, "#39423a"); // scope
    px(ctx, 11, -1, 8, 1, "#262c27"); // long fluted barrel
    px(ctx, 18, -2, 3, 3, "#121512"); // square muzzle brake
    if (rimColor) px(ctx, 1, -2, 11, 1, rimColor);
  } else if (weaponId === "rocket") {
    // RPG-7V2
    px(ctx, -5, -2, 14, 3, "#36402e"); // launch tube
    px(ctx, 0, -2, 6, 3, "#6b4728"); // wood heatguard
    px(ctx, 9, -3, 5, 4, "#4a5c39"); // HEAT warhead cone
    px(ctx, 14, -2, 2, 2, "#788f5e");
    if (rimColor) px(ctx, -3, -2, 13, 1, rimColor);
  } else if (weaponId === "shotgun") {
    // Benelli M4
    px(ctx, -3, -2, 13, 3, "#1c211d");
    px(ctx, 4, 1, 5, 1, "#3d453e"); // pump forend
    px(ctx, 10, -2, 5, 2, "#29302a");
    if (rimColor) px(ctx, 0, -2, 11, 1, rimColor);
  } else if (weaponId === "smg") {
    // HK MP7A1
    px(ctx, -2, -2, 9, 3, "#1c211e");
    px(ctx, 2, 1, 2, 3, "#2b332d"); // grip mag
    px(ctx, 7, -1, 3, 1, "#3b453e");
    if (rimColor) px(ctx, 0, -2, 7, 1, rimColor);
  } else if (weaponId === "plasma") {
    // XM-29 Rail Lance
    px(ctx, -3, -2, 14, 3, "#222926");
    px(ctx, 3, -1, 8, 1, "#78e0c8"); // glowing coil
    px(ctx, 11, -2, 3, 3, "#3a4540");
    if (rimColor) px(ctx, 0, -2, 11, 1, "#a6f7e2");
  } else {
    // M4A1 Carbine 5.56
    px(ctx, -3, -2, 11, 3, "#1c211c");
    px(ctx, 2, 1, 2, 3, "#2e362e"); // curved STANAG mag
    px(ctx, 2, -3, 4, 1, "#3b453b"); // optic rail
    px(ctx, 8, -1, 5, 1, "#2a302a"); // barrel
    if (rimColor) px(ctx, 0, -2, 10, 1, rimColor);
  }

  // Chaotic 8-bit muzzle flash
  if (muzzleFlash > 0.1) {
    const tipX = weaponId === "sniper" ? 21 : weaponId === "rocket" ? 16 : 14;
    px(ctx, tipX, -3, 5, 5, "#fff4c2");
    px(ctx, tipX + 2, -2, 6, 3, "#f59e0b");
    px(ctx, tipX + 5, -1, 4, 1, "#ef4444");
  }
}

export function drawPixelSoldier(ctx, opts) {
  const {
    x,
    y,
    facingDir,
    outfit,
    gear = { boots: 0, legs: 0, armor: 0, helmet: 0 },
    weaponId,
    team,
    state,
    breath,
    breathAmp,
    aimAngle,
    muzzleFlash,
    recoil,
    flinch,
    spiralProgress,
    isRear,
    requiresO2,
    coldBreath,
    lightFlash, // { color, intensity, dirX }
  } = opts;

  const isGalactic = requiresO2 || outfit.o2Suit;
  const rx = Math.round(x - recoil * facingDir * 2);
  const breathY = Math.round(breath * 0.55 * breathAmp);
  const ry = Math.round(y + breathY);

  const rimColor =
    lightFlash && lightFlash.intensity > 0.18
      ? lightFlash.color
      : muzzleFlash > 0.2
        ? "#ffd27a"
        : null;

  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(facingDir, 1);
  if (isRear) ctx.globalAlpha = 0.72;

  // Ground shadow
  px(ctx, -6, 0, 12, 2, "rgba(0,0,0,0.45)");

  // Walk stride on pipe spin
  const stride = state.startsWith("spiral") ? Math.round(Math.sin(spiralProgress * Math.PI * 6) * 2) : 0;

  // 1. BOOTS (Boot-to-Helmet tier 0..3)
  const bootT = gear.boots || 0;
  const bootMain = isGalactic ? "#c8d4cc" : bootT >= 2 ? "#423729" : bootT === 1 ? "#594832" : "#1c1f1a";
  const bootSole = "#0d0f0d";
  const bootAccent = isGalactic ? "#78e0c8" : bootT >= 2 ? "#8c6239" : "#2e332c";
  // Back leg & boot
  px(ctx, -4 + stride, -9, 3, 6, outfit.secondary);
  px(ctx, -4 + stride, -3, 4, 2, bootMain);
  px(ctx, -4 + stride, -1, 5, 1, bootSole);
  // Front leg & boot
  px(ctx, 1 - stride, -9, 3, 6, outfit.primary);
  px(ctx, 1 - stride, -3, 4, 2, bootMain);
  px(ctx, 1 - stride, -1, 5, 1, bootSole);
  if (bootT >= 1) {
    px(ctx, 1 - stride, -4, 3, 1, bootAccent);
  }

  // 2. LEG RIG / KNEEPADS (Tier 0..3)
  const legT = gear.legs || 0;
  if (legT >= 1) {
    px(ctx, 2 - stride, -7, 2, 2, "#1f261e"); // tactical knee pad
  }
  if (legT >= 2) {
    px(ctx, -4 + stride, -7, 2, 2, "#404d3d"); // ballistic greave
    px(ctx, 0 - stride, -8, 2, 3, "#544129"); // thigh rig
  }

  // 3. BACKPACK / TWIN GALACTIC O2 TANKS
  if (isGalactic) {
    px(ctx, -8, -19, 4, 10, "#aeb8b0");
    px(ctx, -7, -18, 2, 7, "#78e0c8"); // glowing O2 gauge
    px(ctx, -8, -19, 4, 1, "#e6ede8");
  } else {
    px(ctx, -7, -18, 3, 8, outfit.secondary);
    px(ctx, -7, -21, 1, 3, "#596956"); // tactical radio whip antenna
  }

  // 4. TORSO & ARMOR CARRIER (heaves with breathing)
  const chestGrow = breath > 0.35 ? 1 : 0;
  const armorT = gear.armor || 0;
  const leanX = state === "peeking" || state === "firing" ? 1 : flinch > 0.3 ? -1 : 0;

  px(ctx, -4 + leanX, -19, 8 + chestGrow, 10, outfit.primary);
  // Camo pixel mottling
  px(ctx, -3 + leanX, -17, 2, 2, outfit.secondary);
  px(ctx, 1 + leanX, -14, 2, 2, outfit.secondary);

  // Plate carrier vest (scales visually with armor tier)
  const vestColor = isGalactic ? "#dde4dd" : armorT >= 2 ? "#2b3629" : armorT === 1 ? "#3e4d39" : "#4a3b29";
  px(ctx, -3 + leanX, -18, 7 + chestGrow, 7, vestColor);
  if (armorT >= 1) {
    // Magazine pouches & shoulder pads
    px(ctx, -2 + leanX, -14, 5, 2, "#59432d");
    px(ctx, -4 + leanX, -19, 3, 2, vestColor);
  }
  if (armorT >= 2) {
    px(ctx, 2 + leanX, -18, 3, 4, "#667860"); // heavy chest ceramic plate
  }
  // Subtle unit IFF armband (Alfa olive-blue / Bravo rust-red)
  px(ctx, -1 + leanX, -17, 2, 2, team === 0 ? "#78a86f" : "#c93b2b");

  // 5. HEAD, BALACLAVA & HELMET/NVG (Tier 0..3)
  const helmT = gear.helmet || 0;
  const headX = -2 + leanX;
  const headY = -26;

  // Face / Balaclava
  px(ctx, headX, headY + 2, 6, 5, "#1f241f");
  if (!isRear && !isGalactic) {
    px(ctx, headX + 3, headY + 3, 3, 2, "#cfa682"); // realistic skin eye-slit
    px(ctx, headX + 4, headY + 3, 1, 1, "#0d0f0d"); // eye
  }

  // Helmet shell
  const helmCol = isGalactic ? "#e2eae2" : outfit.helmet;
  px(ctx, headX - 1, headY, 8, 3, helmCol);
  px(ctx, headX, headY - 1, 6, 1, outfit.accent);
  px(ctx, headX - 1, headY + 3, 2, 2, helmCol); // nape guard

  if (isGalactic) {
    // Pressurized EVA bubble visor
    px(ctx, headX + 1, headY + 1, 6, 5, "#3a7d75");
    px(ctx, headX + 2, headY + 2, 4, 3, "#78e0c8");
    px(ctx, headX + 4, headY + 1, 2, 1, "#ffffff");
  } else if (!isRear) {
    if (helmT >= 1) {
      // Tactical goggles on helmet/eyes
      px(ctx, headX + 3, headY + 2, 4, 2, "#141c14");
      px(ctx, headX + 4, headY + 2, 2, 1, "#78a86f");
    }
    if (helmT >= 2) {
      // Flip-down NVG optics mount + glowing green phosphor lens
      px(ctx, headX + 5, headY, 3, 2, "#191f19");
      px(ctx, headX + 7, headY + 1, 1, 1, "#a3d497");
    }
  }

  // Universal chaotic lighting 1px rim highlight on silhouette!
  if (rimColor) {
    px(ctx, headX + 6, headY, 1, 3, rimColor);
    px(ctx, 4 + leanX, -18, 1, 7, rimColor);
    px(ctx, 4 - stride, -4, 1, 3, rimColor);
  }

  // Visible cold breath vapor
  if (coldBreath && !isGalactic && breath > 0.35 && !isRear) {
    px(ctx, headX + 7 + Math.round(breath * 2), headY + 3 - Math.round(breath), 2, 2, "rgba(225,235,230,0.65)");
  }

  // 6. ARTICULATED ARMS & REAL-LIFE 8-BIT WEAPON
  if (!isRear) {
    ctx.save();
    ctx.translate(1 + leanX, -14);
    ctx.rotate(aimAngle);
    drawPixelWeapon(ctx, weaponId, muzzleFlash, rimColor);
    // Forearm & gloved hand gripping rifle
    px(ctx, -2, -1, 4, 3, outfit.primary);
    px(ctx, 3, 0, 2, 2, "#1a1f1a");
    ctx.restore();
  }

  // 7. BALLISTIC ARMOR PLATE OVERLAY
  if (opts.shieldHp > 0) {
    ctx.strokeStyle = "#78a86f";
    ctx.lineWidth = 1;
    ctx.strokeRect(-7, -27, 15, 27);
  }

  ctx.restore();
}

export function drawPixelTank(ctx, x, y, dir = 1, firing = false, snow = false) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(dir, 1);

  const hull = snow ? "#a8b5bd" : "#5e573e";
  const dark = snow ? "#4d5961" : "#2e2a1e";
  const track = "#161a16";

  // Treads
  px(ctx, -14, -4, 28, 4, track);
  for (let wx = -12; wx <= 10; wx += 5) {
    px(ctx, wx, -3, 3, 2, "#444c44");
  }
  // Hull
  px(ctx, -13, -8, 26, 4, hull);
  px(ctx, -11, -8, 22, 1, dark);
  // Sloped ERA Turret
  px(ctx, -8, -13, 15, 5, hull);
  px(ctx, -6, -14, 9, 1, snow ? "#d9e3e8" : "#807756");
  // Main 125mm Cannon
  px(ctx, 7, -12, 14, 2, dark);
  px(ctx, 13, -12, 2, 2, hull);

  if (firing) {
    px(ctx, 21, -14, 5, 5, "#fff4c2");
    px(ctx, 24, -13, 6, 3, "#f59e0b");
  }
  ctx.restore();
}

export function drawPixelJet(ctx, x, y, angle = 0, afterburner = true) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);

  // Sleek MiG/F-16 silhouette
  px(ctx, -12, -2, 24, 3, "#2a3033");
  px(ctx, -4, -6, 6, 4, "#3b4347"); // tail fin
  px(ctx, -2, 1, 9, 3, "#1c2124"); // swept wing
  px(ctx, 4, -3, 5, 1, "#8ca394"); // cockpit canopy
  px(ctx, 12, -1, 4, 1, "#4e595e"); // nose cone

  if (afterburner) {
    px(ctx, -17, -2, 5, 3, "#ff9933");
    px(ctx, -20, -1, 4, 1, "#fff3b0");
  }
  ctx.restore();
}

export function drawPixelBattleship(ctx, x, y, cannonFlash = false) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  // Hull
  px(ctx, rx - 32, ry - 5, 64, 5, "#282e33");
  px(ctx, rx - 28, ry - 6, 56, 2, "#465059");
  // Pagoda superstructure
  px(ctx, rx - 10, ry - 14, 18, 8, "#3a424a");
  px(ctx, rx - 6, ry - 22, 10, 8, "#4c5661");
  px(ctx, rx - 3, ry - 28, 4, 6, "#2c3338");
  px(ctx, rx - 1, ry - 34, 1, 6, "#7b8791"); // mast
  // Turrets
  px(ctx, rx + 12, ry - 9, 7, 3, "#525b63");
  px(ctx, rx + 18, ry - 8, 8, 1, "#1b2024");
  px(ctx, rx - 21, ry - 9, 7, 3, "#525b63");
  px(ctx, rx - 28, ry - 8, 7, 1, "#1b2024");

  if (cannonFlash) {
    px(ctx, rx + 25, ry - 11, 6, 5, "#fff4c2");
    px(ctx, rx + 29, ry - 10, 6, 3, "#ea580c");
  }
}

export function drawPixelHelicopter(ctx, x, y, time) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  // Fuselage
  px(ctx, rx - 10, ry - 4, 18, 6, "#1f2921");
  px(ctx, rx + 3, ry - 3, 5, 3, "#607d67"); // cockpit glass
  px(ctx, rx - 20, ry - 2, 10, 2, "#1a211b"); // tail boom
  px(ctx, rx - 21, ry - 5, 2, 4, "#2d382f"); // tail fin
  px(ctx, rx - 6, ry + 2, 12, 1, "#111411"); // skids
  // Spinning main rotor blur
  const bladeW = Math.floor(time * 24) % 2 === 0 ? 32 : 18;
  px(ctx, rx - bladeW / 2, ry - 6, bladeW, 1, "#8ca394");
}

export function drawPixelSpaceship(ctx, x, y, dir = 1, accent = "#78e0c8") {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(dir, 1);
  px(ctx, -7, -2, 14, 4, "#3b4245");
  px(ctx, -4, -4, 6, 8, "#252a2d");
  px(ctx, 2, -1, 4, 2, accent);
  px(ctx, -10, -1, 3, 2, "#ff8c2b"); // thruster
  ctx.restore();
}
