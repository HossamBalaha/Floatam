# File-type routing and quick actions

:::{admonition} TL;DR
:class: tip
Drop a file on the desktop and Floatam routes it to the best app by extension; **right-click a file chip** and the five most probable tools for that exact file family are one click deep.
:::

## The drop router

Files dropped on the desktop go to the app whose family matches; the most frequent match wins and File Operations is the fallback.

| Family | Extensions (selected) | Routed to |
| --- | --- | --- |
| Photos | jpg, jpeg, heic, tif, tiff | Image Studio |
| Images | png, gif, webp, svg, bmp, ico | Image Studio |
| Video | mp4, webm, mkv, mov, avi | Image Studio |
| Audio | mp3, wav, flac, ogg, m4a | File Operations |
| ZIP archives | zip, jar, docx, xlsx, epub | Archive & Extensions |
| TAR/GZIP | tar, gz, tgz, 7z, rar | Archive & Extensions |
| JSON | json, jsonl, geojson | Encoding & Data |
| Markup | xml, html, htm | Text Workbench |
| Tables | csv, tsv | Text Workbench |
| Text and code | txt, md, log, js, py, … | Text Workbench |

## The contextual quick actions

Right-clicking a file chip in any tray ranks the five statistically most probable tools for that file's family:

| Family | The five quick actions |
| --- | --- |
| Photo | EXIF Data Extractor, EXIF Stripper, Convert to WebP, Resize, Get Dimensions |
| Image | Convert to WebP, Batch Converter, Color Palette, EXIF Stripper, EXIF Extractor |
| ZIP | Extract All, Integrity Verifier, AES-256 ZIP, Copy Names, Move to Documents |
| Text | Count Lines, Sort & Dedup, Case Converter, Open in VS Code, Find & Replace |
| Executable | PE/ELF Analyzer, Magic Bytes, Get Hash, Duplicate Finder, Properties |

The full ranking table lives in `Utils.QuickActionsFor` (`Core/Utils.js`) — the same table the menus read, so the docs and the code cannot drift apart.
