#!/usr/bin/env python3
"""Extract clean RGBA sprite cutouts, high-res backdrops, tower skins, and illustrated weapons."""

from __future__ import annotations

from collections import deque
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
PUBLIC_ASSETS = ROOT / "public" / "assets"
BRAIN_DIR = Path("/Users/mertaslan/.gemini/antigravity/brain/197005ef-1576-4df3-a638-c233c9f0f9cc")
CONTACT_PATH = BRAIN_DIR / "scratch" / "asset_contact_sheet.png"

BACKDROPS = {
    "bg_desert": BRAIN_DIR / "bg_desert_1797277833839.jpg",
    "bg_jungle": BRAIN_DIR / "bg_jungle_1797277832278.jpg",
    "bg_battleship": BRAIN_DIR / "bg_battleship_1797277836007.jpg",
    "bg_winter": BRAIN_DIR / "bg_winter_1797277834438.jpg",
    "bg_city": BRAIN_DIR / "bg_city_1797277832476.jpg",
    "bg_space": BRAIN_DIR / "bg_space_1797277834641.jpg",
    "bg_airraid": BRAIN_DIR / "warzone_dusk_backdrop_1797278920271.jpg",
    "bg_sky": BRAIN_DIR / "military_sky_backdrop_1797278920910.jpg",
}

SOLDIER_SHEETS = {
    "desert": BRAIN_DIR / "desert_commando_spritesheet_2x2_1797278906302.jpg",
    "jungle": BRAIN_DIR / "spec_ops_commando_sprite_sheet_1797278914310.jpg",
    "naval": BRAIN_DIR / "naval_assault_marine_spritesheet_2x2_1797278905725.jpg",
    "sky_pilot": BRAIN_DIR / "commando_sprite_sheet_2x2_1797278905108.jpg",
    "galactic_o2": BRAIN_DIR / "eva_combat_astronaut_spritesheet_1797278909574.jpg",
}

VEHICLE_SHEETS = {
    "v1": {
        "path": BRAIN_DIR / "military_vehicles_sprite_sheet_1797278922261.jpg",
        "names": ["tank_desert", "tank_winter", "jet_mig", "heli_mi8"],
    },
    "v2": {
        "path": BRAIN_DIR / "military_vehicles_2x2_spritesheet_1797278929670.jpg",
        "names": ["battleship", "spaceship", "bomber", "transport"],
    },
}

TOWERS_SHEET = BRAIN_DIR / "tower_texture_strips_1797278922930.jpg"


def remove_magenta_bg(cell: Image.Image, hard_tol: float = 90.0, soft_tol: float = 155.0) -> Image.Image:
    """Flood-fill from cell edges removing solid magenta/studio background and desaturating pink fringe."""
    rgba = np.array(cell.convert("RGBA"), dtype=np.float32)
    h, w, _ = rgba.shape
    rgb = rgba[:, :, :3]

    # Sample top-left corner for exact studio key color (usually ~255, 0, 255)
    key = np.median(rgb[:8, :8].reshape(-1, 3), axis=0)

    # Color distance in RGB + magenta dominance score (R + B - 2*G)
    dist = np.linalg.norm(rgb - key, axis=2)
    mag_dom = (rgb[:, :, 0] + rgb[:, :, 2]) * 0.5 - rgb[:, :, 1]

    is_bg_seed = (dist < soft_tol) | (mag_dom > 75.0)
    visited = np.zeros((h, w), dtype=bool)
    q: deque[tuple[int, int]] = deque()

    for x in range(w):
        if is_bg_seed[0, x]:
            visited[0, x] = True
            q.append((0, x))
        if is_bg_seed[h - 1, x]:
            visited[h - 1, x] = True
            q.append((h - 1, x))
    for y in range(h):
        if is_bg_seed[y, 0] and not visited[y, 0]:
            visited[y, 0] = True
            q.append((y, 0))
        if is_bg_seed[y, w - 1] and not visited[y, w - 1]:
            visited[y, w - 1] = True
            q.append((y, w - 1))

    while q:
        cy, cx = q.popleft()
        for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
            if 0 <= ny < h and 0 <= nx < w and not visited[ny, nx] and is_bg_seed[ny, nx]:
                visited[ny, nx] = True
                q.append((ny, nx))

    alpha = np.full((h, w), 255.0, dtype=np.float32)
    # Hard remove solid exterior magenta
    hard_mask = visited & ((dist < hard_tol) | (mag_dom > 110.0))
    alpha[hard_mask] = 0.0

    # Feathered transition for anti-aliased edge pixels in visited region
    soft_mask = visited & ~hard_mask
    t = np.clip((dist[soft_mask] - hard_tol) / max(1.0, soft_tol - hard_tol), 0.0, 1.0)
    alpha[soft_mask] = t * 255.0

    # Despill magenta tint from boundary pixels (clamp R and B toward G on magenta-leaning edge pixels)
    edge_band = (alpha > 0) & (alpha < 252) & (mag_dom > 20.0)
    if np.any(edge_band):
        g_val = rgba[edge_band, 1]
        rgba[edge_band, 0] = np.minimum(rgba[edge_band, 0], g_val + 18.0)
        rgba[edge_band, 2] = np.minimum(rgba[edge_band, 2], g_val + 18.0)

    # Also clear any enclosed magenta pockets (e.g. between arms/rigging/propeller blur)
    inner_mag = (~visited) & ((dist < 85.0) | (mag_dom > 68.0))
    alpha[inner_mag] = 0.0

    # Universal despill across ALL semi-transparent or pinkish pixels (zero purple rigging/prop halo!)
    pink_tint = (alpha > 0) & (mag_dom > 12.0)
    if np.any(pink_tint):
        g_val = rgba[pink_tint, 1]
        rgba[pink_tint, 0] = np.minimum(rgba[pink_tint, 0], g_val + 14.0)
        rgba[pink_tint, 2] = np.minimum(rgba[pink_tint, 2], g_val + 14.0)
        if np.any(alpha[pink_tint] < 245):
            alpha[pink_tint] = np.minimum(alpha[pink_tint], 180.0)

    rgba[:, :, 3] = alpha
    return Image.fromarray(np.clip(rgba, 0, 255).astype(np.uint8), "RGBA")


def crop_and_normalize_soldier(img: Image.Image, size: int = 128, target_h: int = 104) -> Image.Image:
    bbox = img.getbbox()
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    if not bbox:
        return out
    cropped = img.crop(bbox)
    cw, ch = cropped.size
    scale = min((size - 10) / cw, target_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    ox = (size - nw) // 2
    oy = size - nh - 2  # Boots anchored cleanly at bottom edge (y=126)
    out.paste(resized, (ox, oy), resized)
    return out


def crop_and_normalize_vehicle(img: Image.Image, max_w: int = 240, max_h: int = 140) -> Image.Image:
    bbox = img.getbbox()
    if not bbox:
        return Image.new("RGBA", (max_w, max_h), (0, 0, 0, 0))
    cropped = img.crop(bbox)
    cw, ch = cropped.size
    scale = min(max_w / cw, max_h / ch)
    nw = max(1, int(round(cw * scale)))
    nh = max(1, int(round(ch * scale)))
    return cropped.resize((nw, nh), Image.Resampling.LANCZOS)


def process_backdrops() -> None:
    out_dir = PUBLIC_ASSETS / "bg"
    out_dir.mkdir(parents=True, exist_ok=True)
    for name, src in BACKDROPS.items():
        im = Image.open(src).convert("RGB")
        w, h = im.size
        target_ratio = 9 / 16
        if w / h > target_ratio:
            nw = int(h * target_ratio)
            left = (w - nw) // 2
            im = im.crop((left, 0, left + nw, h))
        else:
            nh = int(w / target_ratio)
            top = (h - nh) // 2
            im = im.crop((0, top, w, top + nh))
        im_hi = im.resize((540, 960), Image.Resampling.LANCZOS)
        out_path = out_dir / f"{name}.webp"
        im_hi.save(out_path, "WEBP", quality=85, method=4)
        print(f"bg/{name}.webp: {out_path.stat().st_size // 1024} KB")


def process_soldiers() -> list[tuple[str, Image.Image]]:
    out_dir = PUBLIC_ASSETS / "soldiers"
    out_dir.mkdir(parents=True, exist_ok=True)
    poses = ["cover", "fire", "climb", "back"]
    samples: list[tuple[str, Image.Image]] = []

    for outfit_id, src in SOLDIER_SHEETS.items():
        sheet = Image.open(src).convert("RGB")
        w, h = sheet.size
        hw, hh = w // 2, h // 2
        boxes = [
            (0, 0, hw, hh),
            (hw, 0, w, hh),
            (0, hh, hw, h),
            (hw, hh, w, h),
        ]
        for pose_name, box in zip(poses, boxes):
            cell = sheet.crop(box)
            clean = remove_magenta_bg(cell)
            norm = crop_and_normalize_soldier(clean)
            out_path = out_dir / f"{outfit_id}_{pose_name}.webp"
            norm.save(out_path, "WEBP", quality=88, method=4)
            if pose_name in ("fire", "back"):
                samples.append((f"{outfit_id}_{pose_name}", norm))
        print(f"soldiers/{outfit_id}_*.webp exported (4 poses)")
    return samples


def process_vehicles() -> list[tuple[str, Image.Image]]:
    out_dir = PUBLIC_ASSETS / "vehicles"
    out_dir.mkdir(parents=True, exist_ok=True)
    samples: list[tuple[str, Image.Image]] = []

    for key, info in VEHICLE_SHEETS.items():
        sheet = Image.open(info["path"]).convert("RGB")
        w, h = sheet.size
        hw, hh = w // 2, h // 2
        boxes = [
            (0, 0, hw, hh),
            (hw, 0, w, hh),
            (0, hh, hw, h),
            (hw, hh, w, h),
        ]
        for vname, box in zip(info["names"], boxes):
            cell = sheet.crop(box)
            clean = remove_magenta_bg(cell)
            max_w = 320 if vname == "battleship" else 220
            max_h = 160 if vname == "battleship" else 130
            norm = crop_and_normalize_vehicle(clean, max_w=max_w, max_h=max_h)
            out_path = out_dir / f"{vname}.webp"
            norm.save(out_path, "WEBP", quality=88, method=4)
            samples.append((vname, norm))
            print(f"vehicles/{vname}.webp: {norm.size}")
    return samples


def process_towers() -> list[tuple[str, Image.Image]]:
    out_dir = PUBLIC_ASSETS / "towers"
    out_dir.mkdir(parents=True, exist_ok=True)
    sheet = Image.open(TOWERS_SHEET).convert("RGB")
    w, h = sheet.size
    col_w = w // 4
    names = ["stone", "steel", "concrete", "space"]
    samples: list[tuple[str, Image.Image]] = []

    for idx, tname in enumerate(names):
        # Trim 2% inner edges of each column to avoid seam bleed
        x0 = idx * col_w + 4
        x1 = (idx + 1) * col_w - 4
        col = sheet.crop((x0, 0, x1, h)).resize((104, 800), Image.Resampling.LANCZOS)
        out_path = out_dir / f"{tname}.webp"
        col.save(out_path, "WEBP", quality=86, method=4)
        samples.append((f"tower_{tname}", col.resize((52, 160), Image.Resampling.LANCZOS)))
        print(f"towers/{tname}.webp saved")
    return samples


def generate_weapon_icons() -> list[tuple[str, Image.Image]]:
    """Render crisp shaded 2x-supersampled realistic military weapon illustrations."""
    out_dir = PUBLIC_ASSETS / "weapons"
    out_dir.mkdir(parents=True, exist_ok=True)
    samples: list[tuple[str, Image.Image]] = []

    W, H = 320, 128  # 2x supersampled -> saved as 160x64
    ink = (12, 14, 12, 255)
    metal_deep = (26, 30, 27, 255)
    metal_dark = (40, 46, 41, 255)
    metal_mid = (66, 75, 66, 255)
    metal_hi = (126, 138, 122, 255)
    metal_shine = (165, 178, 158, 255)
    olive_wood = (82, 92, 58, 255)
    olive_dark = (52, 60, 38, 255)
    wood_brown = (128, 84, 44, 255)
    wood_hi = (162, 112, 66, 255)
    tan_accent = (168, 138, 92, 255)
    tan_dark = (118, 94, 58, 255)
    cyan_glow = (120, 232, 206, 255)
    lens_green = (128, 204, 142, 255)

    def box(d: ImageDraw.ImageDraw, x1: int, y1: int, x2: int, y2: int, fill, outline=ink, w=2):
        d.rectangle([x1, y1, x2, y2], fill=fill, outline=outline, width=w)

    def add_rail(d: ImageDraw.ImageDraw, x1: int, y1: int, x2: int, step: int = 8):
        for rx in range(x1, x2, step):
            d.rectangle([rx, y1 - 3, rx + 4, y1], fill=metal_hi, outline=ink, width=1)

    def render_one(wid: str) -> Image.Image:
        im = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        d = ImageDraw.Draw(im)

        if wid == "carbine":
            # M4A1 SOPMOD Carbine (shaded stock, bolt port, ribbed handguard, EOTech, STANAG mag)
            d.polygon([(16, 52), (68, 52), (68, 72), (24, 86), (16, 80)], fill=metal_dark, outline=ink)
            box(d, 22, 57, 56, 65, metal_mid, outline=None)
            box(d, 68, 51, 158, 72, metal_mid)
            d.line([(72, 54), (154, 54)], fill=metal_shine, width=3)
            box(d, 108, 56, 134, 64, metal_deep, outline=metal_hi, w=1)  # ejection port
            d.polygon([(74, 72), (92, 72), (83, 104), (66, 104)], fill=metal_dark, outline=ink)
            d.polygon([(112, 72), (132, 72), (141, 114), (121, 116)], fill=metal_mid, outline=ink)
            d.line([(122, 76), (130, 110)], fill=metal_hi, width=2)
            # Holo optic + front sight
            box(d, 96, 35, 132, 51, metal_dark)
            d.rectangle([103, 39, 118, 46], fill=lens_green)
            add_rail(d, 160, 52, 232, 8)
            box(d, 158, 52, 234, 70, metal_dark)
            for rx in range(164, 228, 9):
                d.line([(rx, 54), (rx, 68)], fill=metal_hi, width=2)
            d.polygon([(234, 53), (246, 36), (252, 36), (252, 53)], fill=metal_dark, outline=ink)
            box(d, 234, 57, 286, 64, metal_mid)
            box(d, 286, 55, 304, 66, metal_deep)

        elif wid == "smg":
            # HK MP7A1 PDW
            box(d, 38, 54, 74, 66, metal_dark)
            box(d, 74, 44, 198, 72, metal_mid)
            d.line([(80, 47), (192, 47)], fill=metal_shine, width=3)
            box(d, 132, 52, 158, 60, metal_deep, outline=metal_hi, w=1)
            d.polygon([(106, 72), (128, 72), (121, 114), (100, 114)], fill=metal_dark, outline=ink)
            box(d, 168, 72, 182, 99, metal_dark)
            add_rail(d, 92, 44, 186, 8)
            box(d, 120, 30, 154, 43, metal_dark)
            d.rectangle([128, 34, 144, 39], fill=lens_green)
            box(d, 198, 52, 268, 65, metal_deep)
            d.line([(204, 55), (262, 55)], fill=metal_hi, width=2)

        elif wid == "shotgun":
            # Benelli M4 Tactical
            d.polygon([(16, 58), (78, 52), (78, 73), (22, 94)], fill=metal_dark, outline=ink)
            box(d, 78, 48, 164, 70, metal_mid)
            d.line([(82, 51), (160, 51)], fill=metal_shine, width=3)
            box(d, 108, 54, 136, 62, metal_deep, outline=metal_hi, w=1)
            d.polygon([(78, 70), (96, 70), (88, 100), (70, 100)], fill=metal_dark, outline=ink)
            box(d, 164, 50, 296, 58, metal_mid)
            d.line([(168, 52), (290, 52)], fill=metal_shine, width=2)
            box(d, 164, 59, 270, 70, metal_dark)
            for rx in range(172, 232, 10):
                d.line([(rx, 61), (rx, 68)], fill=metal_hi, width=2)
            box(d, 114, 38, 148, 48, metal_dark)

        elif wid == "sniper":
            # Barrett M82A1 .50 BMG
            box(d, 14, 54, 72, 76, metal_dark)
            box(d, 20, 58, 64, 66, metal_mid, outline=None)
            box(d, 72, 50, 176, 74, tan_accent)
            d.line([(76, 53), (170, 53)], fill=wood_hi, width=3)
            box(d, 72, 65, 176, 74, tan_dark, outline=None)
            d.polygon([(78, 74), (94, 74), (86, 103), (70, 103)], fill=metal_dark, outline=ink)
            box(d, 112, 74, 154, 105, metal_dark)
            d.line([(124, 78), (124, 100)], fill=metal_hi, width=2)
            add_rail(d, 80, 50, 170, 8)
            box(d, 90, 27, 162, 46, metal_dark)
            d.line([(94, 31), (158, 31)], fill=metal_shine, width=2)
            box(d, 78, 24, 94, 48, metal_mid)
            box(d, 158, 23, 180, 49, metal_mid)
            d.rectangle([168, 27, 176, 45], fill=lens_green)
            box(d, 176, 54, 280, 65, metal_mid)
            d.line([(180, 56), (276, 56)], fill=metal_shine, width=2)
            d.line([(204, 65), (192, 99)], fill=metal_dark, width=5)
            d.line([(212, 65), (228, 99)], fill=metal_dark, width=5)
            box(d, 280, 47, 308, 71, metal_deep)
            d.rectangle([286, 52, 292, 66], fill=metal_hi)
            d.rectangle([297, 52, 303, 66], fill=metal_hi)

        elif wid == "rocket":
            # RPG-7V2
            box(d, 16, 48, 32, 76, metal_dark)
            box(d, 32, 54, 212, 70, olive_wood)
            d.line([(36, 56), (208, 56)], fill=metal_shine, width=2)
            box(d, 82, 52, 162, 72, wood_brown)
            d.line([(86, 55), (158, 55)], fill=wood_hi, width=2)
            box(d, 108, 72, 122, 98, metal_dark)
            box(d, 170, 72, 184, 96, metal_dark)
            d.polygon([(212, 54), (248, 37), (296, 56), (296, 68), (248, 87), (212, 70)], fill=olive_wood, outline=ink)
            d.line([(218, 57), (248, 42)], fill=metal_shine, width=2)
            d.rectangle([244, 46, 256, 78], fill=olive_dark)
            d.rectangle([296, 58, 308, 66], fill=metal_hi, outline=ink)

        elif wid == "plasma":
            # XM-29 Rail Lance
            d.polygon([(20, 52), (82, 48), (82, 74), (30, 90)], fill=metal_dark, outline=ink)
            box(d, 82, 44, 254, 74, metal_mid)
            d.line([(88, 47), (248, 47)], fill=metal_shine, width=3)
            box(d, 98, 53, 236, 64, cyan_glow, outline=ink)
            d.line([(104, 57), (230, 57)], fill=(225, 255, 248, 255), width=2)
            d.polygon([(88, 74), (106, 74), (98, 102), (82, 102)], fill=metal_dark, outline=ink)
            box(d, 254, 48, 298, 68, metal_deep)
            box(d, 130, 31, 178, 44, metal_dark)
            d.rectangle([140, 35, 168, 40], fill=cyan_glow)

        final = im.resize((160, 64), Image.Resampling.LANCZOS)
        out_path = out_dir / f"{wid}.webp"
        final.save(out_path, "WEBP", quality=90, method=4)
        samples.append((f"wpn_{wid}", final))
        return final

    for wid in ("carbine", "smg", "shotgun", "sniper", "rocket", "plasma"):
        render_one(wid)
        print(f"weapons/{wid}.webp saved")
    return samples


def build_contact_sheet(samples: list[tuple[str, Image.Image]]) -> None:
    CONTACT_PATH.parent.mkdir(parents=True, exist_ok=True)
    cols = 6
    cell_w, cell_h = 150, 145
    rows = (len(samples) + cols - 1) // cols
    sheet = Image.new("RGB", (cols * cell_w, rows * cell_h), (24, 32, 22))
    draw = ImageDraw.Draw(sheet)

    for idx, (label, img) in enumerate(samples):
        r, c = divmod(idx, cols)
        x0, y0 = c * cell_w, r * cell_h
        # Checkerboard behind transparent cutouts so any fringe shows immediately
        for cy in range(y0 + 8, y0 + cell_h - 20, 12):
            for cx in range(x0 + 8, x0 + cell_w - 8, 12):
                col = (34, 44, 31) if ((cx + cy) // 12) % 2 == 0 else (44, 56, 40)
                draw.rectangle([cx, cy, min(x0 + cell_w - 8, cx + 11), min(y0 + cell_h - 20, cy + 11)], fill=col)

        copy = img.copy().convert("RGBA")
        copy.thumbnail((cell_w - 16, cell_h - 32), Image.Resampling.LANCZOS)
        px = x0 + (cell_w - copy.width) // 2
        py = y0 + (cell_h - 22 - copy.height) // 2 + 4
        sheet.paste(copy, (px, py), copy)
        draw.rectangle([x0, y0, x0 + cell_w - 1, y0 + cell_h - 1], outline=(100, 140, 92))
        draw.text((x0 + 6, y0 + cell_h - 16), label[:20], fill=(200, 235, 184))

    sheet.save(CONTACT_PATH, "PNG")
    print(f"Contact sheet saved: {CONTACT_PATH}")


def main() -> None:
    process_backdrops()
    samples = []
    samples.extend(process_soldiers())
    samples.extend(process_vehicles())
    samples.extend(process_towers())
    samples.extend(generate_weapon_icons())
    build_contact_sheet(samples)


if __name__ == "__main__":
    main()
