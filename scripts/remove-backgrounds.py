#!/usr/bin/env python3
"""Remove photo backgrounds in a Wardrove data repo (free, runs locally).

For every active item whose main photo has not been cleaned yet:
  * cut the garment out with rembg (ISNet model), put it on a white background,
    and frame it consistently (4:5, small margin);
  * save it as photos/<id>-nobg.jpg (+ thumbnail) and make it the MAIN photo;
  * keep the original photo as the next photo (nothing is deleted).

Photos that already have a plain light background (e.g. shop packshots) are
skipped, and so are cut-outs that look wrong (almost empty / almost full mask).

Usage:
  pip install "rembg[cpu]" pillow
  python scripts/remove-backgrounds.py /path/to/wardrove-data [--only ID ...] [--force] [--sheet out.jpg]
Then review the before/after sheet and commit the data repo.
"""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

from PIL import Image, ImageOps, ImageStat

PHOTO_MAX = 1600
THUMB_MAX = 480
MARGIN = 0.07  # empty space around the garment, relative to its size
SUFFIX = "-nobg"


def is_plain_background(img: Image.Image) -> bool:
    """True when the photo border is already near-uniform white/light grey."""
    g = img.convert("L")
    w, h = g.size
    band = max(4, min(w, h) // 30)
    strips = [g.crop((0, 0, w, band)), g.crop((0, h - band, w, h)), g.crop((0, 0, band, h)), g.crop((w - band, 0, w, h))]
    for s in strips:
        st = ImageStat.Stat(s)
        if st.mean[0] < 232 or st.stddev[0] > 10:
            return False
    return True


def cut_out(img: Image.Image, session) -> Image.Image | None:
    from rembg import remove

    rgba = remove(img, session=session, post_process_mask=True)
    alpha = rgba.split()[3]
    coverage = sum(alpha.histogram()[129:]) / (alpha.width * alpha.height)
    if coverage < 0.03 or coverage > 0.97:
        return None  # the model did not find a clear garment
    bbox = alpha.point(lambda p: 255 if p > 24 else 0).getbbox()
    if not bbox:
        return None
    x0, y0, x1, y1 = bbox
    bw, bh = x1 - x0, y1 - y0
    # 4:5 portrait canvas with a margin, garment centred.
    side_w = bw * (1 + 2 * MARGIN)
    side_h = bh * (1 + 2 * MARGIN)
    if side_w / side_h > 4 / 5:
        side_h = side_w * 5 / 4
    else:
        side_w = side_h * 4 / 5
    canvas = Image.new("RGB", (round(side_w), round(side_h)), (255, 255, 255))
    garment = rgba.crop(bbox)
    canvas.paste(garment, (round((side_w - bw) / 2), round((side_h - bh) / 2)), garment)
    return canvas


def fit(img: Image.Image, max_edge: int) -> Image.Image:
    scale = min(1.0, max_edge / max(img.size))
    if scale >= 1:
        return img
    return img.resize((round(img.width * scale), round(img.height * scale)), Image.LANCZOS)


def contact_sheet(pairs: list[tuple[str, Image.Image, Image.Image]], out: Path) -> None:
    from PIL import ImageDraw

    cell_w, cell_h, label = 240, 300, 22
    sheet = Image.new("RGB", (cell_w * 2 + 30, (cell_h + label + 10) * len(pairs) + 10), (230, 230, 230))
    d = ImageDraw.Draw(sheet)
    for i, (name, before, after) in enumerate(pairs):
        y = 10 + i * (cell_h + label + 10)
        d.text((10, y), name[:60], fill=(0, 0, 0))
        for j, im in enumerate((before, after)):
            t = ImageOps.contain(im, (cell_w, cell_h))
            sheet.paste(t, (10 + j * (cell_w + 10) + (cell_w - t.width) // 2, y + label))
    sheet.save(out, quality=85)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("repo", type=Path, help="local clone of the wardrove data repo")
    ap.add_argument("--only", nargs="*", help="item ids to process")
    ap.add_argument("--force", action="store_true", help="also process photos that look already clean")
    ap.add_argument("--sheet", type=Path, help="write a before/after contact sheet here")
    ap.add_argument("--model", default="isnet-general-use")
    args = ap.parse_args()

    from rembg import new_session

    wardrobe_path = args.repo / "wardrobe.json"
    data = json.loads(wardrobe_path.read_text(encoding="utf-8"))
    session = new_session(args.model)
    now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

    done, skipped, failed = [], [], []
    pairs = []
    for item in data.get("items", []):
        iid, name = item.get("id"), item.get("name") or item.get("id")
        if args.only and iid not in args.only:
            continue
        if item.get("status", "active") != "active":
            continue
        photo = item.get("photo", "")
        if SUFFIX in Path(photo).stem:
            skipped.append((name, "already cleaned"))
            continue
        src = args.repo / photo
        if not src.exists():
            failed.append((name, f"missing file {photo}"))
            continue
        img = ImageOps.exif_transpose(Image.open(src)).convert("RGB")
        if not args.force and is_plain_background(img):
            skipped.append((name, "already has a plain background"))
            continue
        clean = cut_out(img, session)
        if clean is None:
            failed.append((name, "could not find the garment clearly"))
            continue
        new_photo, new_thumb = f"photos/{iid}{SUFFIX}.jpg", f"thumbs/{iid}{SUFFIX}.jpg"
        fit(clean, PHOTO_MAX).save(args.repo / new_photo, quality=88, optimize=True)
        fit(clean, THUMB_MAX).save(args.repo / new_thumb, quality=80, optimize=True)
        # Clean photo first, then the original and any other photos.
        original = {"photo": item["photo"], "thumb": item["thumb"]}
        item["extraPhotos"] = [original] + [p for p in item.get("extraPhotos", []) if p.get("photo") != new_photo]
        item["photo"], item["thumb"] = new_photo, new_thumb
        item["updatedAt"] = now
        done.append(name)
        pairs.append((name, img, clean))

    if done:
        items = sorted(data["items"], key=lambda i: (i.get("createdAt", ""), i.get("id", "")))
        data["items"] = items
        wardrobe_path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    if args.sheet and pairs:
        contact_sheet(pairs, args.sheet)

    print(f"Cleaned {len(done)}: " + ", ".join(done) if done else "Cleaned 0")
    for n, why in skipped:
        print(f"  skipped {n}: {why}")
    for n, why in failed:
        print(f"  FAILED  {n}: {why}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
