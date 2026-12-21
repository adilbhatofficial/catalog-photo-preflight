"""Review storefront images locally and optionally export normalized copies."""
import argparse
import csv
import html
import io
import warnings
from pathlib import Path

from PIL import Image, ImageOps, UnidentifiedImageError

EXTENSIONS = {".webp", ".png", ".jpg", ".jpeg"}
FORMATS = {"WEBP", "PNG", "JPEG"}
MAX_PIXELS = 30_000_000
MAX_BYTES = 25 * 1024 * 1024
MAX_FILES = 500


def process(path, output, target, side, background, min_fill):
    row = dict(file=path.name, width="", height="", fill_percent="",
               status="", notes="", converted_file="")
    try:
        if path.stat().st_size > MAX_BYTES:
            raise ValueError("File exceeds the 25 MiB input limit")
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(path) as source:
                if source.format not in FORMATS:
                    raise ValueError("Decoded format is not WebP, PNG or JPEG")
                if source.width * source.height > MAX_PIXELS:
                    raise ValueError("Image exceeds the 30 megapixel limit")
                if getattr(source, "is_animated", False):
                    raise ValueError("Animated image skipped; no frames discarded")
                image = ImageOps.exif_transpose(source).convert("RGBA")
        row.update(width=image.width, height=image.height)
        alpha = image.getchannel("A")
        transparent = alpha.getextrema()[0] < 255
        bounds = alpha.point(lambda x: 255 if x >= 16 else 0).getbbox()
        if bounds is None:
            raise ValueError("Image has no sufficiently visible pixels")
        # Object extent on a square tile after proportional fitting; never guess opaque backgrounds.
        fill = 100 * max(bounds[2] - bounds[0], bounds[3] - bounds[1]) / max(image.size)
        row["fill_percent"] = round(fill, 1) if transparent else ""
        notes = []
        if transparent and fill < min_fill:
            notes.append("Small subject or large transparent margins")
        if min(image.size) < side:
            notes.append("At least one input dimension is below the tile size")
        if max(image.size) / min(image.size) >= 1.5:
            notes.append("Not close to square; expect padding in the square view")
        if transparent and target == "jpg":
            notes.append("JPEG flattens transparency")
        fitted = image.copy()
        fitted.thumbnail((side, side), Image.Resampling.LANCZOS)
        tile = Image.new("RGBA", (side, side), (0, 0, 0, 0))
        tile.alpha_composite(fitted, ((side - fitted.width) // 2, (side - fitted.height) // 2))
        if target:
            # Ordinals are assigned by the caller, so output names don't collide across formats.
            tile.info.clear()
            if target == "jpg":
                matte = Image.new("RGBA", tile.size, background)
                matte.alpha_composite(tile)
                matte.convert("RGB").save(output, format="JPEG", quality=92, optimize=True)
            else:
                tile.save(output, format="PNG", optimize=True)
            row["converted_file"] = output.name
        tile.thumbnail((192, 192), Image.Resampling.LANCZOS)
        preview = Image.new("RGBA", tile.size, background)
        preview.alpha_composite(tile)
        buf = io.BytesIO()
        preview.convert("RGB").save(buf, format="JPEG", quality=82)
        row.update(status="review" if notes else "ok", notes="; ".join(notes))
        return row, buf.getvalue()
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombWarning,
            Image.DecompressionBombError, SyntaxError) as exc:
        if output is not None and output.exists():
            output.unlink()
        row.update(status="skipped", notes=str(exc), converted_file="")
        return row, None


def csv_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    if isinstance(value, str) and value.startswith(("\t", "\r", "\n")):
        return "'" + value
    return value


def report(rows):
    import base64

    cards = []
    for row, preview in rows:
        name = html.escape(row["file"])
        details = html.escape(row["notes"] or "No checks flagged")
        status = html.escape(row["status"])
        dims = f'{row["width"]} × {row["height"]}' if row["width"] else ""
        fill = (f' · {row["fill_percent"]}% subject extent'
                if row["fill_percent"] != "" else "")
        visual = (f'<img alt="Tile preview of {name}" src="data:image/jpeg;base64,'
                  f'{base64.b64encode(preview).decode()}">' if preview else "")
        cards.append(f"<article>{visual}<h2>{name}</h2><p>{status} · {dims}{fill}</p>"
                     f"<p>{details}</p></article>")
    return """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">
<title>Catalog Photo Preflight</title><style>
*{box-sizing:border-box}body{font:16px system-ui;background:#eff3f5;color:#13232a;margin:0;padding:24px;}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:14px;}
article{background:white;padding:14px;border-radius:12px;overflow-wrap:anywhere;}
img{width:100%;height:auto;display:block}h2{font-size:1rem}p{margin:.5rem 0}
</style><h1>Catalog Photo Preflight</h1><p>Compare how the photos sit in equal-sized product tiles.
Subject extent is measured only for images with transparency.</p><main>""" + "".join(cards) + "</main></html>"


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="Folder with source images (not recursive)")
    parser.add_argument("output", type=Path, help="New directory for the HTML/CSV and optional images")
    parser.add_argument("--format", choices=("png", "jpg"), help="Omit to audit without exporting")
    parser.add_argument("--side", type=int, default=1000, help="Square tile size in pixels (default: 1000)")
    parser.add_argument("--background", default="#ffffff", help="Hex matte for previews and JPEG output")
    parser.add_argument("--min-fill", type=int, default=70, help="Flag transparent subject extent below this percentage")
    args = parser.parse_args(argv)
    import re
    if not args.input.is_dir():
        parser.error("Input must be an existing folder")
    if not 128 <= args.side <= 2400 or not 1 <= args.min_fill <= 100:
        parser.error("Side must be 128–2400 and minimum fill must be 1–100")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", args.background):
        parser.error("Background must be a six-digit hex colour")
    paths = sorted((p for p in args.input.iterdir() if not p.is_symlink()
                    and p.is_file() and p.suffix.lower() in EXTENSIONS),
                   key=lambda p: (p.name.casefold(), p.name))
    if not paths or len(paths) > MAX_FILES:
        parser.error(f"Input must contain 1–{MAX_FILES} WebP, PNG or JPEG files")
    try:
        args.output.mkdir()
    except OSError as exc:
        parser.error(f"Could not create a new output directory: {exc}")
    rows = []
    for i, path in enumerate(paths, 1):
        output = args.output / f"photo-{i:04d}.{args.format}" if args.format else None
        rows.append(process(path, output, args.format, args.side, args.background, args.min_fill))
    with (args.output / "report.csv").open("w", encoding="utf-8", newline="") as fp:
        writer = csv.DictWriter(fp, fieldnames=list(rows[0][0]))
        writer.writeheader()
        writer.writerows({k: csv_cell(v) for k, v in row.items()} for row, _ in rows)
    (args.output / "report.html").write_text(report(rows), encoding="utf-8")
    skipped = sum(row["status"] == "skipped" for row, _ in rows)
    flagged = sum(row["status"] == "review" for row, _ in rows)
    print(f"{len(rows)} files · {flagged} to review · {skipped} skipped · {args.output / 'report.html'}")
    return 1 if skipped else 0


if __name__ == "__main__":
    raise SystemExit(main())
