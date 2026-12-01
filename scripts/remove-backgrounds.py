#!/usr/bin/env python3
"""Remove photo backgrounds in a Wardrove data repo (free, runs locally).

For every active item whose main photo has not been cleaned yet:
  * cut the garment out with rembg, put it on a white background,
    and frame it consistently (4:5, small margin);
  * save it as photos/<id>-nobg.jpg (+ thumbnail) and make it the MAIN photo;
  * keep the original photo as the next photo (nothing is deleted).

Two models are combined by default (ISNet + BiRefNet-lite): only what both see
as the garment is kept, which removes sofas, floors and feet that one of them
gets wrong. Use --prefer ID=MODEL when a single model does better on an item,
and --single-colour ID[=TOL] to strip leftover sofa/floor from one-colour garments.

Photos that already have a plain light background (e.g. shop packshots) are
skipped, and so are cut-outs that look wrong (almost empty / almost full mask).

Usage:
  pip install "rembg[cpu]" pillow scipy
  python scripts/remove-backgrounds.py /path/to/wardrove-data [--only ID ...] [--force]
      [--prefer ID=birefnet-general-lite] [--sheet out.jpg]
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


def main_parts(alpha: Image.Image) -> Image.Image:
    """Drop stray bits (a shoe tip, a sofa corner): keep the largest shape and any
    shape at least a fifth of its size (so a pair of shoes stays a pair)."""
    import numpy as np
    from scipy import ndimage

    a = np.asarray(alpha)
    labels, n = ndimage.label(a > 128)
    if n <= 1:
        return alpha
    sizes = ndimage.sum(np.ones_like(a), labels, index=range(1, n + 1))
    keep = {i + 1 for i, size in enumerate(sizes) if size >= 0.2 * sizes.max()}
    # Grow the kept shapes a little so their soft edges survive.
    mask = ndimage.binary_dilation(np.isin(labels, list(keep)), iterations=3)
    return Image.fromarray(np.where(mask, a, 0).astype(np.uint8), mode="L")


def single_colour(img: Image.Image, mask: Image.Image, tol: float = 70) -> Image.Image:
    """For one-colour garments: drop masked pixels far from the garment's own colour
    (a sofa edge or floor the models kept), then fill logos and folds back in."""
    import numpy as np
    from scipy import ndimage

    a = np.asarray(mask).astype(np.uint8)
    rgb = np.asarray(img).astype(np.float32)
    core = ndimage.binary_erosion(a > 128, iterations=15)
    if not core.any():
        return mask
    median = np.median(rgb[core], axis=0)
    keep = (a > 128) & (np.sqrt(((rgb - median) ** 2).sum(-1)) < tol)
    keep = ndimage.binary_closing(keep, iterations=3)
    # Fill small holes (logos, embroidery, folds) but not large enclosed gaps,
    # e.g. sofa showing between a sleeve and the body.
    holes, n = ndimage.label(ndimage.binary_fill_holes(keep) & ~keep)
    if n:
        sizes = ndimage.sum(np.ones_like(a), holes, index=range(1, n + 1))
        small = [i + 1 for i, size in enumerate(sizes) if size < 0.004 * a.size]
        keep |= np.isin(holes, small)
    keep = ndimage.binary_opening(keep, iterations=2)
    return Image.fromarray(np.where(keep, a, 0).astype(np.uint8), mode="L")


def cut_out(img: Image.Image, mask: Image.Image) -> Image.Image | None:
    """Garment on a white 4:5 canvas, or None if the mask looks wrong."""
    rgba = img.convert("RGBA")
    rgba.putalpha(main_parts(mask))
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


def compute_masks(photos: dict[str, Image.Image], model: str) -> dict[str, Image.Image]:
    """Masks for every photo with one model (loaded once, then freed)."""
    import gc

    from rembg import new_session, remove

    session = new_session(model)
    masks = {iid: remove(img, session=session, only_mask=True, post_process_mask=True) for iid, img in photos.items()}
    del session
    gc.collect()
    return masks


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
    ap.add_argument("--skip", nargs="*", default=[], help="item ids to leave as they are")
    ap.add_argument("--force", action="store_true", help="also process photos that look already clean")
    ap.add_argument("--sheet", type=Path, help="write a before/after contact sheet here")
    ap.add_argument(
        "--models",
        default="isnet-general-use,birefnet-general-lite",
        help="comma-separated rembg models; with several, only what ALL of them see as the garment is kept",
    )
    ap.add_argument(
        "--prefer",
        action="append",
        default=[],
        metavar="ID=MODEL",
        help="use a single model's cut-out for this item (repeatable)",
    )
    ap.add_argument(
        "--single-colour",
        action="append",
        default=[],
        metavar="ID[=TOL]",
        help="one-colour garment: also drop pixels far from its colour (default tolerance 70, lower = stricter)",
    )
    args = ap.parse_args()

    from PIL import ImageChops

    models = [m.strip() for m in args.models.split(",") if m.strip()]
    prefer = dict(p.split("=", 1) for p in args.prefer)
    mono = {p.split("=")[0]: float(p.split("=")[1]) if "=" in p else 70.0 for p in args.single_colour}
    wardrobe_path = args.repo / "wardrobe.json"
    data = json.loads(wardrobe_path.read_text(encoding="utf-8"))
    now = datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

    done, skipped, failed = [], [], []
    targets: dict[str, tuple[dict, Image.Image]] = {}
    for item in data.get("items", []):
        iid, name = item.get("id"), item.get("name") or item.get("id")
        if (args.only and iid not in args.only) or iid in args.skip:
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
        targets[iid] = (item, img)

    # One model at a time keeps memory low.
    all_models = list(dict.fromkeys(models + list(prefer.values())))
    masks_by_model = {m: compute_masks({i: t[1] for i, t in targets.items()}, m) for m in all_models}

    pairs = []
    for iid, (item, img) in targets.items():
        name = item.get("name") or iid
        if iid in prefer:
            mask = masks_by_model[prefer[iid]][iid]
        else:
            mask = masks_by_model[models[0]][iid]
            for m in models[1:]:
                mask = ImageChops.darker(mask, masks_by_model[m][iid])
        if iid in mono:
            mask = single_colour(img, mask, mono[iid])
        clean = cut_out(img, mask)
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
