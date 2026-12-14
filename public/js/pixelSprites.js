/**
 * Hi-Bit Military Vehicle Sprites (scaled for 450x800 canvas, 2px crisp pixel art).
 */

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

export function drawPixelTank(ctx, x, y, dir = 1, firing = false, snow = false) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  ctx.save();
  ctx.translate(rx, ry);
  ctx.scale(dir, 1);

  const hull = snow ? "#a8b5bd" : "#61593f";
  const dark = snow ? "#4d5961" : "#2e2a1e";
  const hi = snow ? "#dce6eb" : "#857b59";
  const track = "#151815";

  // Heavy caterpillar treads & roadwheels
  px(ctx, -28, -8, 56, 8, track);
  for (let wx = -24; wx <= 20; wx += 9) {
    px(ctx, wx, -6, 6, 4, "#424a42");
    px(ctx, wx + 2, -5, 2, 2, "#6a756a");
  }
  // Armored lower & upper hull
  px(ctx, -26, -15, 52, 7, hull);
  px(ctx, -22, -16, 44, 2, dark);
  // Sloped ERA Turret
  px(ctx, -16, -25, 30, 9, hull);
  px(ctx, -12, -27, 18, 2, hi);
  px(ctx, -14, -22, 6, 4, dark); // ERA block
  // Main 125mm Cannon & thermal shroud
  px(ctx, 14, -23, 28, 4, dark);
  px(ctx, 26, -24, 4, 5, hull);
  px(ctx, -10, -29, 4, 2, dark); // commander cupola

  if (firing) {
    px(ctx, 42, -27, 10, 10, "#fff4c2");
    px(ctx, 48, -25, 14, 6, "#f59e0b");
    px(ctx, 56, -23, 8, 2, "#ef4444");
  }
  ctx.restore();
}

export function drawPixelJet(ctx, x, y, angle = 0, afterburner = true) {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);

  // Sleek MiG-29 / F-16 silhouette (~52px)
  px(ctx, -24, -4, 46, 6, "#282f33");
  px(ctx, -22, -2, 42, 2, "#465259");
  px(ctx, -10, -12, 12, 8, "#353e42"); // twin tail fin
  px(ctx, -6, 2, 18, 5, "#1b2024"); // swept wing
  px(ctx, 6, -6, 12, 3, "#8ca394"); // cockpit canopy
  px(ctx, 22, -2, 8, 2, "#546166"); // nose pitot

  if (afterburner) {
    px(ctx, -34, -3, 10, 5, "#ff9933");
    px(ctx, -40, -2, 8, 3, "#fff3b0");
  }
  ctx.restore();
}

export function drawPixelBattleship(ctx, x, y, cannonFlash = false) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  // Heavy dreadnought hull
  px(ctx, rx - 58, ry - 9, 116, 9, "#262c30");
  px(ctx, rx - 52, ry - 11, 104, 4, "#444e57");
  // Pagoda mast & bridge
  px(ctx, rx - 18, ry - 26, 32, 15, "#363e45");
  px(ctx, rx - 11, ry - 40, 18, 14, "#49545e");
  px(ctx, rx - 6, ry - 52, 8, 12, "#2a3136");
  px(ctx, rx - 2, ry - 64, 2, 12, "#7b8791");
  // Main battery turrets
  px(ctx, rx + 22, ry - 16, 14, 5, "#525b63");
  px(ctx, rx + 34, ry - 15, 14, 2, "#1b2024");
  px(ctx, rx - 38, ry - 16, 14, 5, "#525b63");
  px(ctx, rx - 52, ry - 15, 14, 2, "#1b2024");

  if (cannonFlash) {
    px(ctx, rx + 48, ry - 20, 12, 10, "#fff4c2");
    px(ctx, rx + 56, ry - 18, 14, 6, "#ea580c");
  }
}

export function drawPixelHelicopter(ctx, x, y, time) {
  const rx = Math.round(x);
  const ry = Math.round(y);
  // UH-60 Tactical Helicopter (~62px)
  px(ctx, rx - 18, ry - 8, 32, 11, "#1e261f");
  px(ctx, rx + 6, ry - 6, 10, 6, "#5e7a64");
  px(ctx, rx - 36, ry - 4, 18, 4, "#19201a");
  px(ctx, rx - 38, ry - 10, 4, 8, "#2c362d");
  px(ctx, rx - 10, ry + 3, 20, 2, "#111411");
  const bladeW = Math.floor(time * 24) % 2 === 0 ? 60 : 34;
  px(ctx, rx - bladeW / 2, ry - 12, bladeW, 2, "#8ca394");
}

export function drawPixelSpaceship(ctx, x, y, dir = 1, accent = "#78e0c8") {
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(dir, 1);
  px(ctx, -14, -4, 28, 8, "#3a4245");
  px(ctx, -8, -8, 12, 16, "#23282b");
  px(ctx, 4, -2, 8, 4, accent);
  px(ctx, -20, -2, 6, 4, "#ff8c2b");
  ctx.restore();
}
