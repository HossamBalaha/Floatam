# KNOWN-ISSUES

Every deliberate platform limit, stated honestly: Issue → Reason → Workaround. One numbered
sequence (1-31); the rows group by theme but the numbers never skip.

## The browser sandbox

| # | Issue | Reason | Workaround |
| --- | --- | --- | --- |
| 1 | In-place editing on Firefox and Safari needs the local companion | The browser still grants real writes only through the File System Access API (Chromium/Edge); the companion (scripts/companion-server.py, one Python file, no dependencies) adds a token-guarded loopback bridge for one workspace folder — now with a token-guarded WebSocket channel (/ws) whose Write messages push their verdicts in real time | Run `python scripts/companion-server.py <folder>`, paste the connection line it prints into Settings → Privacy → Local companion, and saves write into that folder for real on every browser |
| 2 | Files picked through the basic `<input>` (the "Pick Files…" fallback) cannot be deleted or renamed in place | A plain File object carries no handle, so the browser has no authority to modify the source | Drop the files from your file manager instead — dropped files keep their handles — or pick them through the app's own picker when on Chromium |
| 3 | "Move to Downloads/Desktop/Documents" asks for the folder once per browser profile, then again after a browser restart | Directory handles persist in IndexedDB, but browsers require a permission re-grant per session by design | One click on "Allow" when prompted; the folder itself is remembered forever |
| 4 | In a plain browser, "Open in VS Code" (and the other editors) shows command lines instead of launching the editor | A web page cannot spawn local processes; that is a security boundary, not a missing feature | Run the desktop shell (the Electron app), where the whitelisted bridge launches editors for real — or paste the provided PowerShell line into a terminal |
| 5 | The header analyzer, clipboard ring, screen annotator, environment reader and batch chmod need the desktop shell | A web page cannot fetch cross-origin, poll the clipboard, capture the screen, read the environment or chmod files — each is a browser security boundary | The tools state the boundary and print the exact command to run yourself; the desktop shell carries the real action |
| 6 | The web build's editor/terminal/default-app tools print commands instead of acting | The browser sandbox cannot spawn processes — a security boundary, not a missing feature | Run the desktop build, where the bridge launches for real |

## The desktop shell

| # | Issue | Reason | Workaround |
| --- | --- | --- | --- |
| 7 | The desktop shell's installers and executables are not code-signed | Signing certificates cost money and require an organizational identity the project does not have | Every release ships SHA-256 checksums; verify the archive before running it — and sponsors with their own valid certificate can sign the built artifacts through the documented `scripts/apply-codesign.py` |
| 8 | In a plain browser download, the file shows a generic placeholder icon until the download completes | The browser paints its own placeholder for bytes it has not read yet — browser behavior, not a packaging defect; the real embedded icon appears on completion | Verify the SHA-256 checksum instead; the icon-phase table in the download guide documents every phase |
| 9 | The floating splash cannot be maximized as a transparent window | An Electron platform limit: transparent windows break compositing when maximized, so the request is rerouted instead of refused | A maximize request switches the shell into the standard framed window and maximizes that; unmaximizing returns to the transparent splash (the tray, the title bar and the settings dialog also switch modes on demand); only an explicit mode choice stays framed |
| 10 | The splash transparency needs a composited desktop (DWM on Windows) | Transparent Electron windows rely on OS-level compositing | DWM is always on for Windows 10/11 desktop sessions; over some remote-desktop connections the splash renders opaque instead |
| 11 | The interactive TTY tier depends on what the machine offers | node-pty (the full PTY with resize) is an optional native module; without it the shell falls back to `script -qfc` (Linux/macOS, no resize) or answers honestly (Windows needs node-pty) | Install node-pty for the full experience: `npm install node-pty --no-save` from the Floatam folder; the one-shot runner keeps working either way |
| 12 | The TTY's `script(1)` fallback tier cannot resize | The fallback (Linux/macOS without node-pty) runs through `script -qfc`, which offers no resize handshake; the node-pty tier resizes live | `npm install node-pty --no-save` for a full PTY with resize; the fallback still runs vim/top with the initial geometry |
| 13 | Drag inside the floating splash uses the title bar only | The whole-window drag region would eat every pointer event the desktop needs | Drag the shell title bar (the framed standard window drags anywhere on its native title bar) |
| 14 | On Wayland sessions the screen color picker cannot capture the screen: the tool reports the actionable error instead of failing silently | The Electron limit: screen capture has no Wayland path | Use the X11 session, or the web build's EyeDropper in Chromium |
| 15 | The update check makes one network call when used | The web build stays network-clean; the desktop shell's main process queries the GitHub releases API only on the explicit button or the opt-in launch check (the sandboxed mode refuses it outright) | Leave the setting off (it is off by default) and never press the button — no other network call exists |

## The engines

| # | Issue | Reason | Workaround |
| --- | --- | --- | --- |
| 16 | Streaming extraction holds ONE entry at a time, not zero | The extractor reads the central directory (ZIP) or walks the 512-byte headers (TAR) through `File.slice()` and materializes a single entry per step — a 10 GB archive of 500 MB entries peaks at one entry's size, not the archive's — but a single entry larger than RAM still needs a tool with a streaming inflate; `.tar.gz`/`.gz` decompression also stays whole-buffer | Keep individual entries under a few hundred MB, or split very large single files before archiving |
| 17 | ZIP entries compressed with exotic methods (PPMd, and similar rar-style methods) are refused at extraction | The engine decodes stored, deflate, bzip2, LZMA and Zstandard natively in-house; anything beyond that set is refused loudly, never silently | Re-pack the archive with deflate, or extract with a dedicated tool |
| 18 | Legacy ZipCrypto archives decrypt but never re-encrypt | ZipCrypto is cryptographically broken; the suite reads old archives (with an explicit security warning) and refuses to create new ones | Extract what you need, then re-save as AES-256 (the report's warning line says exactly this) |
| 19 | The YAML parser covers the common subset plus anchors — not the whole spec | Anchors (&), aliases (*) and merge keys (<<) now resolve within a document; flow style, block scalars, tags, multi-document YAML and inline TOML tables are still refused with a line number instead of half-working | Keep to the common shapes (nested maps, lists, quoted strings, numbers, booleans, anchors) — the honest error names the line |
| 20 | The hex view caps at 512 MiB per file | The virtualized renderer keeps the DOM flat, but the byte buffer itself must fit RAM once | Split larger files first; the goto, search and mini-map cover navigation inside the cap |
| 21 | The media codec inspector reads raw FourCCs for MP4/MOV and MKV/WebM only | The in-house atom/EBML walk covers the two container families; other containers still report the decoder-level shape | The report states which path it took; a full container dump needs a dedicated media tool |
| 22 | The QR encoder covers versions 1-10 at ECC level M, and encodes only | Versions 11+ at level M need Reed-Solomon blocks of MIXED sizes (for example 1x50 + 4x51), which the uniform-block engine does not express; a decoder needs a full locator + binarizer pipeline; the encoder cap (~213 data bytes) covers URLs and short text | Longer payloads are refused with the reason; the roadmap carries the decoder and the mixed-block generalization |

## The tools' honest scope

| # | Issue | Reason | Workaround |
| --- | --- | --- | --- |
| 23 | Creation-time setting is OS-dependent | Windows writes it through the .NET setter; macOS needs `setfile` from the Xcode command-line tools; Linux keeps birth time read-only (no portable API) | The report states exactly what was set per platform; the modified and accessed times work everywhere |
| 24 | Folder-walking tools (duplicate finder, tree exporter, folder search) cap at 20 000 entries and depth 12 | A bounded walk never freezes the tab on runaway trees | Split very large trees into subfolders and scan them in parts |
| 25 | The perceptual image hash can still miss heavy crops that reframe the subject | The finder uses a DCT-based perceptual hash (32x32 luma -> 2D DCT -> 64 low-frequency zigzag coefficients, median-thresholded), which catches rescales, re-encodes, moderate crops, brightness shifts and flips far better; a crop that keeps only a different part of the scene still hashes differently | Exact duplicates are always found (SHA-256); compare the flagged pairs by eye when the distance sits at the threshold |
| 26 | The notes vault loses its notes with a forgotten passphrase | The passphrase IS the key (PBKDF2-derived in memory); no recovery exists by design — that is the security contract | Keep the passphrase somewhere safe; the tool refuses to fake a recovery |
| 27 | The session error dashboard dies with the page | The counts live in the page's memory by construction (the no-telemetry guarantee) | The counts describe the current session — that is the honest scope |
| 28 | `speechSynthesis` voice lists differ per browser and may be empty until the engine loads | The browser owns the voice inventory | The Voice tab states "No voices available" honestly when the list is empty; the read-aloud action is disabled with a message, never a silent failure |

## Storage and installability

| # | Issue | Reason | Workaround |
| --- | --- | --- | --- |
| 29 | The service worker and PWA install are inactive when opened from `file://` | Service workers require a secure http(s) origin by specification | Host the folder on any static host for the installable flavor, or use the desktop shell |
| 30 | Window positions are per-browser-profile (and per-folder under `file://`) | `localStorage` partitions by origin, and file origins partition by directory | By design: portable folders stay self-contained; use the PWA or desktop flavors for a single shared profile |

## Resolved in 0.2.0 (the hardening pass)

Issues found in review and fixed; recorded so the table above stays the honest limit set.

| Was | Resolution |
| --- | --- |
| The dock covered the bottom of every window placed under it (the Copy/Save row and the last tool cards were unreachable) | The dock publishes a reserved band the window placements, drag clamps, cascades and maximized geometry all respect |
| A maximize request left the shell permanently in the opaque framed window (the "no longer transparent" trap) | The switch is a temporary excursion: unmaximizing returns the transparent splash; only an explicit mode choice persists |
| The screen picker died ~1s after the click with nothing picked | The overlay script embedded an unquoted main-process expression and threw a ReferenceError before any listener armed; the frame URL is now baked in as a string literal, a compile pre-check and a failure sentinel guard the path, and a build gate (build-suite.mjs) blocks the defect class |
| The text areas in the diff sides, the Markdown source and the developer tools rendered as raw OS text areas | The `.FindArea` class existed in the apps but never in the stylesheet; it now carries the suite's input design, and the diff sides gained visible captions (with the loaded file's name) and a responsive editor height |
| Checkboxes, radios, selects, range sliders, color swatches and date fields rendered with the OS chrome | Every control type now renders through the theme tokens in all 13 themes; the calendar glyph is inverted on the dark themes (it was invisible) |
| The duplicate finder's perceptual hash missed flips and moderate crops (row 25's old state) | Upgraded to a DCT-based perceptual hash (row 25 above now states the narrower, honest limit) |
| The diff results table used ad-hoc hardcoded colors that ignored the active theme | The additions, removals and changes now render through the theme tokens (success/danger/accent) with a 3px marker edge, and the high-contrast mode adds weight and strike-through so the semantics survive without color alone |
| The window resize grip was a permanent 26x26 triangle beside the scrollbar gutter (dead space on scrollbar-less windows) | Redesigned as an invisible-by-default corner affordance: a compact notch grip fades in on window hover, sharpens on handle hover, and tracks the scrollbar gutter when the content scrolls |
