# Image Studio

:::{admonition} TL;DR
:class: tip
8 canvas-based tools: PNG/JPG conversion, **WebP with a quality slider**, **batch conversion** of a whole tray, quick resize, **crop & 90° rotate**, **EXIF stripping** (privacy before sharing) and **color palette extraction** with a CSS export. Everything renders locally on a canvas — no upload, ever.
:::

## The tools

| Tool | What it does | Options |
| --- | --- | --- |
| Convert to PNG / JPG | Canvas re-encode at the original size | The quality slider (JPG) |
| **Convert to WebP** | WebP with the quality slider (the web-optimization format) | The quality slider |
| **Batch Image Converter** | Converts every tray image to the target format in one pass, with size deltas | The format selector + quality |
| Resize Image (Quick) | Scales to a target width keeping the ratio | The width field |
| **Crop & Rotate** | Percentage-edge cropping + queued 90° quarter-turns | The four edge fields + the rotate button |
| **EXIF Metadata Stripper** | Re-renders from pure pixels — EXIF, GPS, XMP and thumbnails are gone by construction | — |
| Get Image Dimensions | Width × height + aspect ratio | — |
| **Color Palette Extractor** | The dominant colors with per-color share, exported as CSS custom properties | — |

## The palette extractor

The image is sampled onto a 64-px canvas, colors are quantized into 4-bit-per-channel buckets, and the top ten clusters land in a ranked table with HEX, RGB and the sampled share — plus `--palette-1 … --palette-10` CSS variables ready to paste.
