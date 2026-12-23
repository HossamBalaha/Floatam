# File Inspector

:::{admonition} TL;DR
:class: tip
7 tools that look inside files: full properties, image dimensions, video duration, **EXIF extraction** (camera, dates, GPS with a map link), **media codec probing** through the browser's own decoders, **magic bytes identification** (26 signatures — the true type, not the extension) and **PE/ELF executable header analysis**.
:::

## The tools

| Tool | What it reads | Format support |
| --- | --- | --- |
| Show File Properties | Name, size, type, modified date | Everything |
| Get Image Dimensions | Width × height + aspect ratio | Every decodable image |
| Get Video Duration | Duration through the decoder | Every decodable video |
| **EXIF Data Extractor** | Make/model, dates, exposure, ISO, focal length, GPS coordinates **with an OpenStreetMap link** | JPEG (APP1/TIFF walker, pure JS) |
| **Media Codec Inspector** | Duration, dimensions, aspect ratio, estimated bitrate, audio presence | Video/audio through `<video>`/`<audio>` metadata |
| **Magic Bytes Identifier** | The true type from the signature bytes, with an extension-mismatch warning | 26 signatures (JPEG, PNG, ZIP, RAR, 7z, PDF, ELF, PE, Mach-O, MP4, Matroska, SQLite, WASM, ISO…) |
| **Executable Header Analyzer** | PE: architecture, sections, compile timestamp, entry point, subsystem, EXE/DLL. ELF: class, endianness, machine, type, entry point | PE (MZ) and ELF |

## The EXIF privacy note

The EXIF report ends with a reminder: the GPS lines pin where the photo was taken. The [Image Studio's EXIF Stripper](image-studio.md) removes them before you share.

## The codec inspector's honest limit

The browser exposes the decoded shape (dimensions, duration, tracks) — not the raw codec fourCC. The report says exactly that and points at the desktop build or `ffprobe` for the full dump, instead of dressing an estimate as a codec string.
