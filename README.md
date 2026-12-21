# Catalog Photo Preflight

When you convert product photos one by one, you can miss the awkward ones: a shoe that looks tiny because its PNG has huge transparent margins, or a portrait image that leaves big gaps in a square collection grid. This tool lets you review an entire folder as a storefront grid before you upload anything.

- Reads WebP, PNG, and JPEG; fixes EXIF orientation.
- Generates a self-contained HTML contact sheet and CSV report, entirely on your computer.
- Flags large transparent margins, small source dimensions and very wide/tall photos.
- Optionally exports square PNGs with transparency or JPEGs with a chosen background. It fits without cropping or upscaling, never changes originals, and records the new filenames in the report.

## Try it

Install Python 3.10+ and run:

```sh
python -m pip install -r requirements.txt
python preflight.py ./product-photos ./review
python preflight.py ./product-photos ./converted --format jpg --side 1000 --background '#f8f5f1'
```

Open `review/report.html`. Both commands require a new output folder. On Windows try `py` if `python` is not on PATH. The report contains thumbnail copies of the images, so treat it like the source photos when sharing.

The subject-extent check is based on the longest side of the visible alpha bounds versus the longest side of the source canvas. It does not detect objects on opaque backgrounds. Animated files are skipped, not flattened. The scan is nonrecursive and does not follow symlinks. Limits: 500 inputs, 25 MiB and 30 MP per file. Exit status: 0 when no files were skipped (review warnings are allowed), 1 when any were skipped, 2 for argument errors. Not an uploader or a Shopify integration.

See [CONTRIBUTING.md](CONTRIBUTING.md) for starter tasks. MIT licensed.
