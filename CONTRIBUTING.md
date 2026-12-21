# Contributing

Use synthetic, openly licensed or self-created fixtures only. Do not upload product catalogs, customer images, or debug reports containing private filenames.

1. Fork and clone, then install `requirements.txt`.
2. Run `python -m unittest -v`.
3. Include a test for any change in how an image is measured, laid out, or exported. Keep the workflow offline and preserve originals.

Starter tasks:
- Add a configurable 4:5 tile preset while keeping the no-crop, no-upscale guarantees. Test both portrait and landscape inputs.
- Add a dark/light matte toggle to the HTML report without fetching scripts or fonts. Test that report filenames stay escaped.
- Document a visual QA workflow using synthetic before/after images and screenshots. Include one transparent outlier and one portrait outlier.
