# FEATURE-MATRIX — the 122-tool map

Every tool in **Floatam 0.2.0**, the app it lives in, and how it works. The counts are verified
against the code by `scripts/verify-suite.py` (gate 3) — this table and the code cannot drift.

"Mode" states how the tool works:

- **Native** — computed entirely in the browser, every current browser.
- **In-place** — edits, renames, moves and deletes on the real file through the File System Access API (Chromium/Edge; the file must arrive with a handle).
- **Bridge** — a real native action through the desktop shell (the Electron build); in a plain browser the tool produces the exact copy-paste command instead.
- **Folder** — walks a chosen directory through the File System Access API (Chromium/Edge).

## File Operations — 15 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Copy Name(s) to Clipboard | Native | Full paths in the desktop build |
| Move to Downloads / Desktop / Documents | In-place | The remembered-folder slots (IndexedDB) |
| Delete Permanently | In-place | Confirmation-guarded |
| Quick Rename (Replace Space) | In-place | Spaces → underscores |
| Duplicate File | Native | Saves a `_Copy` |
| Create New Empty File | In-place | `NewFile.txt` in a chosen folder |
| Batch Regex Renamer | In-place | Capture groups, preview confirmation |
| Secure File Shredder | In-place | Random-byte overwrite + delete; the honest SSD caveat |
| Duplicate File Finder | Folder | SHA-256 by content, bounded walk |
| Folder Tree Exporter | Folder | Indented ASCII tree with sizes |
| Batch Metadata Modifier | Bridge | modified + accessed (fs.utimes) and creation time through the OS-specific path (the .NET setter on Windows, setfile on macOS, the honest Linux refusal); desktop only |
| File Hash Comparator | Native | Two files, byte-for-byte verdict |
| Search Text in Folder | Folder | Line numbers, capped results |

## Archive & Extensions — 11 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Extract All Archives | Native | ZIP (CRC-verified), AES-128/192/256 and legacy ZipCrypto (with the security warning) with the password field; archives over 256 MiB stream entry-by-entry on File System Access browsers (ZIP and TAR) |
| Compress to .zip | Native | The in-house deflate engine |
| Create TAR / TAR.GZ | Native | USTAR + RFC 1952 GZIP |
| Extract TAR / GZIP | Native | `.tar`, `.tar.gz`, `.tgz`, `.gz` |
| Archive Integrity Verifier | Native | Per-entry CRC-32, in memory |
| Split Archive Creator | Native | Parts + SHA-256 manifest; rejoin verifies |
| AES-256 Password ZIP | Native | AE-2 (the encrypted-ZIP industry standard) through WebCrypto (reading also covers AES-128/192 and ZipCrypto) |
| Batch Extension Mapper | In-place | A mapping list (`jpeg:jpg, …`) |
| Change Extension to .txt / .md / .html | In-place | The classic single renames (3 tools) |

## Text Workbench — 15 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Convert to Uppercase / Lowercase | Native | The classics (2 tools) |
| Case Converter | Native | Title / Sentence / InVERSE |
| Remove Whitespace / Remove Newlines | Native | (2 tools) |
| Find and Replace Text | Native | Literal, case-optional |
| Advanced Regex Replace | Native | `$1`…`$9`, global + multiline |
| Sort & Deduplicate Lines | Native | A-Z / Z-A / numeric / by length |
| Whitespace Visualizer | Native | `·` `→` `¶` marks |
| CSV / TSV Formatter | Native | Aligned columns + JSON |
| Text Statistics Dashboard | Native | Flesch, frequency, distribution chart |
| PII Redaction | Native | Mask emails, phones, IPs, cards, SSNs |
| Count Lines & Words | Native | The quick count |
| Copy Content / Clear Contents | Native | (2 tools) |

## Encoding & Data — 14 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Base64 Encode / Decode | Native | Byte-level with a loaded file |
| URL Encode / Decode | Native | (2 tools) |
| Base32 / Hex Codec | Native | RFC 4648 Base32 + raw hex, both ways |
| Pretty Print JSON / Strip JSON Whitespace | Native | (2 tools) |
| JSON Schema Validator | Native | Draft-07 subset, keywords named in the report |
| XML / HTML Formatter | Native | Token-aware pretty-print + minify |
| Hex Editor View | Native | Virtualized hex + ASCII (512 MiB ceiling), byte editing, in-place save, goto/search, density mini-map |
| Batch Hash Generator | Native | MD5 (pure JS) + SHA-1/256/512 (WebCrypto) |
| JWT Inspector | Native | Decodes + checks expiry; no signature pretending |
| Add Timestamp / Add Footer | Native | The editor utilities (2 tools) |

## Editors & Launch — 9 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Show File Properties | Native | The full report |
| Open in VS Code / Notepad++ / Sublime / Vim / IntelliJ | Bridge | Whitelisted, `shell: false` (5 tools) |
| Custom Editor Profiles | Bridge | Your commands with `{file}` |
| Open Terminal Here | Bridge | CMD / PowerShell / Bash in the file's folder |
| Set Default Application | Bridge | The OS default-apps surface, never a silent forced association |

## File Inspector — 8 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Show File Properties | Native | Shared with Editors & Launch |
| Get Image Dimensions | Native | Width × height + ratio |
| Get Video Duration | Native | Through the decoder |
| EXIF Data Extractor | Native | JPEG APP1/TIFF walker, GPS + map link |
| Media Codec Inspector | Native | Decoder probing, honest fourCC limit |
| Magic Bytes Identifier | Native | 26 signatures, mismatch warnings |
| Executable Header Analyzer | Native | PE + ELF |
| Font Metadata Inspector | Native | TTF / OTF / WOFF name tables, metrics, OS/2 embedding bits, cmap coverage |

## Image Studio — 9 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Convert to PNG / JPG | Native | Canvas re-encode (2 tools) |
| Convert to WebP | Native | Quality slider |
| Batch Image Converter | Native | Whole tray, one format |
| Resize Image (Quick) | Native | Width-driven, ratio kept |
| Crop & Rotate | Native | Edge percentages + 90° turns |
| EXIF Metadata Stripper | Native | Re-render; metadata gone by construction |
| Color Palette Extractor | Native | Dominant clusters + CSS export |
| Batch Image Watermarker | Native | Text or image stamp, nine anchors, opacity/scale/margin, whole tray |

## Developer Toolbox — 6 tools

| Tool | Mode | Notes |
| --- | --- | --- |
| Advanced Regex Tester | Native | Live match highlighting, capture groups, the plain-English pattern explainer, saved patterns |
| JSON / YAML / TOML Converter | Native | Hand-written subset parsers and emitters for all three formats, round-trip checked |
| Cron Expression Parser | Native | 5-field cron plus @macros, human-readable description, the next 8 run times |
| UUID / GUID Generator | Native | v1 (no MAC leak), v4, v7 (RFC 9562); bulk up to 10,000, validator, formatting options |
| Network Subnet Calculator | Native | IPv4 math: ranges, masks, classes, scope, binary views, N-subnet splits |
| Merkle Tree Generator | Native | SHA-256/1/512 leaf hashing, bottom-up tree, JSON report, verify mode |

## Markdown Studio — 1 tool

| Tool | Mode | Notes |
| --- | --- | --- |
| Markdown Editor & Preview | Native | Split-pane live preview, the in-house renderer (scheme-guarded links), HTML export, draft persistence |

## Side-by-Side Diff — 1 tool

| Tool | Mode | Notes |
| --- | --- | --- |
| Side-by-Side Text Diff | Native | LCS line alignment, word-level marks, ignore-whitespace/case options, diff report export |

## Color Studio — 1 tool

| Tool | Mode | Notes |
| --- | --- | --- |
| Color Picker & Converter | Native | HEX / RGB / HSL / CMYK both ways, harmony palettes, WCAG contrast, saved swatches, EyeDropper where the browser has it |

## The original suite (0.1.0 lineage)

The 41 tools of the original registry-driven HMB WinMenu Suite all survive — remodeled per the
tables above (the classic right-click entries map to the first tools in each app). The registry
installer, the UAC prompt and the hidden PowerShell one-liners are deliberately gone (see
`CHANGELOG.md`, 0.1.0 "Removed").
