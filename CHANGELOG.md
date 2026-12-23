# Changelog

![Version](https://img.shields.io/badge/Latest%20Version-0.2.0-0d9488)
![Updated](https://img.shields.io/badge/Updated-2026--12--23-orange)

All notable changes to **Floatam** are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project versions with
[Semantic Versioning](https://semver.org/). The history starts at **0.1.0** (the initial release,
its log unchanged below); everything shipped since lands under the single dated **0.2.0** heading
below — one release, one date, no intermediate versions.

## [0.2.0] - 2026-12-23

### Fixed
- The release pipeline's draft job root cause: the changelog extraction matched the version heading as an EXACT line (`## [0.2.0]`), but Keep-a-Changelog headings carry their date (`## [0.2.0] - 2026-12-23`) — the extracted section came back empty and the job failed with "no changelog section for 0.2.0". The awk now prefix-matches the `## [X.Y.Z]` part (verified: 367 lines extracted for 0.2.0).
- The Open Graph card rebuilt from a generator (scripts/gen-og-image.py): the old hand-made card ran its title to 1 px from the right edge (196 px left margin, 1 px right margin — the text escaping the figure's right side); the generated card keeps every bright pixel inside a 60 px safe frame with symmetric margins, and the generator self-verifies its output (a bright pixel in the frame fails the build).
- The desktop shell's security hardening pass (a full main-process audit): the batch-chmod bridge now validates the path list (an array of non-empty strings — a string used to be iterated character-by-character), restricts modes to three octal digits (the four-digit form silently carried setuid), and enforces the sandbox root; the terminal, custom-command, console and TTY bridges all enforce the sandbox root they previously skipped; the navigation guard carries the boundary slash (a sibling folder like `Floatam-backup/` used to pass the bare prefix match); the PowerShell terminal launch quotes paths with the single-quote doubling rule (`$var` inside double quotes is variable expansion); the LAN share file route stats inside a guard with a stream error handler (a vanished or mid-stream-failing file crashed the whole app); the LAN upload streams to a temp file and answers 413 BEFORE destroying the socket (a 2 GB upload used to buffer whole in RAM — near 4 GB RSS — and an over-cap upload read as a connection reset); the header fetcher re-validates the scheme on every REDIRECT target (a server redirecting to file:// used to leak local file headers); the macOS open-url handler registers at module top level (a cold-start deep link was emitted before ready and lost); and before-quit kills the integrated-console child (a long-running command used to survive the app with broken pipes).
- The offline service worker rebuilt against its own header contract: the install no longer deletes the old caches before the new precache is proven (a single 404 in the precache used to leave the active worker serving an EMPTY cache — offline users stranded); skipWaiting now fires only from the user-consent "Reload to apply" message (the banner's promise was dead code — the page was yanked mid-use); the precache list carries the seven missing shell files (Analytics, AuditLog, ConsolePanel, DevKit, DataGuard, ContentStudio, SystemLab — the offline build silently lost those tools); and both fetch branches answer a terminal offline 503 instead of an unhandled rejection or a respondWith(undefined) TypeError. The cache revision is r10.
- The settings dialog's correctness pass: Cancel reverts the live tutorial-mode preview (the hint bar used to stay on screen until reload); Enter in the flat search switches the tab before querying the row (the jump was a dead path when the best match lived on another tab); Escape no longer dismisses two layers at once when a confirm is stacked on top; Tab is trapped inside the modal dialog (focus used to walk out into the dock behind the scrim); the label[for] association is set only when the control id really exists (13 rows carried dangling for attributes); the voice list and the window-style select ignore late replies after a re-render or a user pick (the silent-overwrite races); and the bridge state read is catch-guarded.
- The quick theme toggle no longer destroys the saved splash transparency: the appearance persist MERGES over the stored block instead of replacing it (a dock-orb theme switch used to reset SplashGlass to the default on next boot).
- The OLED palette command persists through the Appearance family (it used to write a dead `Theme` key nothing reads, so the theme reverted on reload); the in-window search command keeps the palette open (its own action focuses the search host — closing first made the command look dead); and window-search rows carry de-duplicated ids (two same-titled windows broke aria-activedescendant).
- The settings export/import round-trip carries every family the export packages (the import allow-list used to silently drop the dock config, profiles, tool usage, notes vault, saved colors, baselines and the desktop family — 17 keys missing).
- The dock: a re-armed auto-hide timer can no longer tuck the dock out from under the cursor (the pointer-over guard), and the saved orb order is reconciled instead of reset when an update adds or removes an app (the whole arrangement used to snap back to registration order).
- The PWA install toast fires once (the click handler and the appinstalled event both toasted "Floatam installed" for one install).
- The compact splash caption bar no longer parks restored windows at launch when the shell boots in compact mode (the first state read sets the transition baseline instead of acting), and every caption-button bridge call is catch-guarded (a main-process error used to surface as an unhandled rejection and silently kill the button).
- The no-JS narrow-viewport fallback: a CSS-only mirror of the compact rules under a plain width media query (scoped to documents without the data-compact attribute) — a phone-width visitor with JavaScript disabled now gets the denser dock, footer and windows instead of an overflowing full-size shell.
- The SEO surface completed: og:image dimensions, secure_url and alt, twitter:image:alt, the preconnect/dns-prefetch hints for the one consent-gated measurement host, and the richer WebApplication JSON-LD (isAccessibleForFree, discussionUrl, screenshot).
- The stale counts corrected everywhere: the webmanifest and CITATION.cff said 79 tools, the docs index said 90 tools and 7 apps (the code carries 122 tools across 15 apps — counted by the gate suite).
- The eight shipped screenshots wired into the docs (the features overview gained a screenshot gallery — the images existed but nothing referenced them); the docs index and the features overview regenerated.
- The attribution updated for the shipped branded QR (the 720x720 artwork, scans verified to the author's page — not the library-generated description).
- The docs build failure that blocked the release pipeline: the README badge block carries the DOCS-BADGE markers again (the docs index includes exactly that section; the rewritten hero dropped them, so the include directive died with "start-after text not found"), and the badges render as raw HTML anchors — GitHub shows the same clickable badges, but MyST stops resolving them as cross-references (16 warnings-as-errors gone).
- The release pipeline's draft job: the version-read step died with `syntax error near unexpected token '('` — inside a YAML block scalar `\"` is a literal backslash-quote, not an escape, so bash saw an unquoted `(`. The line now uses the nested-quote form (inside `$(...)` quoting restarts), which the runner parses — and the gate suite gained gate 8 (every workflow `run` block is `bash -n`-checked locally, so this bug class can never reach a runner again).
- The desktop build matrix's Windows leg: three bash-only steps (the package.json read, the release-body heredoc, the release-existence poll) ran under PowerShell because no `shell:` was pinned — PowerShell chokes on `$(...)`, `$GITHUB_OUTPUT` and heredocs. All three now pin `shell: "bash"`, so every platform runs the identical script.
- The Pages workflow: the gate suite now needs PyYAML (gate 8), and the Pages job ran it with nothing installed. It now installs the docs pins first, like the CI and release workflows already did.
- The Sphinx 9 measurement hook: the html-page-context handler now takes the five-argument signature (app, pagename, templatename, context, doctree) in the right order — the old four-argument handler crashed every docs build with "takes 4 positional arguments but 5 were given" (the container snippet now injects into every built page again, verified in the built HTML).
- The diff results table renders through the theme tokens: the additions, removals and changes carry the active theme's success/danger/accent colors with a 3px marker edge (the old hardcoded rgb() backgrounds read wrong on every dark theme and ignored the high-contrast and color-blind-safe modes); the high-contrast mode adds weight and strike-through so the semantics survive without color alone, and the line-number cells are right-aligned through a compound selector that outranks the shared table default.
- The window resize grip redesigned: the old permanent 26x26 corner triangle (dead space beside the scrollbar gutter on every window) is now an invisible-by-default corner affordance — a compact notch grip fades in on window hover, sharpens with the accent on handle hover, tracks the scrollbar gutter when the content scrolls (one visual column at the window's right edge), and keeps its full corner when no scrollbar exists; a scroll-state tracker applies the WindowScrolls class from the real overflow verdict, and the window's teardown stack now disconnects observers and listeners on close.
- The support QR code replaced with the sharper 720x720 branded version (scans verified to the same destination).
- The desktop build chain documented completely: the missing clean-dist-desktop.mjs step was the classic cause of "the build finished but no portable/Setup artifacts appeared" (a held-open installer kills NSIS after the slow build) — the README, the desktop guide's step table and the three-symptom troubleshooting table all state it, and the Bun one-liner in the docs now includes the sweep.
- The settings reference rewritten from the code's own inventory: 8 tabs (the Privacy and Desktop tabs were missing from the doc), 38 rows plus the About card, every control shape and default verified against Core/SettingsDialog.js and Core/AccessibilitySuite.js.
- The docs-versus-code sweep: the shortcut range corrected (Alt+1…9, not 1…7), the theme count corrected (13 themes including OLED Pure Black, not 12), the core module count corrected (26 script tags), five missing module-map rows added, and the settings/theme/shortcut pages regenerated from the registries.
- Six dead stylesheet rules removed (the orphaned .ThemeSwatch trio, the .NumberInput trio the design-system stepper replaced, .HexDumpArea/.HexRow from the pre-virtualization hex design, .CropInput) — every removal verified by a full-tree reference scan.
- Four hardcoded gray borders replaced with the theme token (the color studio's saved-swatch and palette-swatch borders, the hex mini-map border).
- The competitor-name sweep: every archive-suite vendor name removed from the tree (the encrypted-ZIP extension is now described as the AE-x industry standard; the magic-bytes table names formats, not products), and the hygiene gate extended to scan the markdown set with the vendor names added to its pattern list — a planted test name is caught and fails the build.
- The GitHub Actions pins advanced: actions/setup-node v5 -> v7 across the three workflows (the dependabot PR applied at the source).
- The Twitter card image meta carries the absolute URL (a relative og-image path breaks the card on some resolvers).
- The service worker cache revision bumped (r9) so installed PWAs pick up the corrected assets under the same version.
- KNOWN-ISSUES.md restructured: one continuous numbered sequence (the old numbering skipped 18-29 in a second table and jumped 17 -> 30), grouped by theme — the browser sandbox, the desktop shell, the engines, the tools' honest scope, storage and installability — with every claim re-verified against the code and the two hardening-pass rows (the themed diff table, the redesigned resize grip) recorded as resolved.
- The README overhauled to the simple mirrored shape: the hero badges link their sections, the descriptive detail moved to the docs (the documentation table), the settings-at-a-glance table, the security-and-privacy guarantees table, the full author card, and the coffee QR in the footer; the "Why the name?" line names Hossam, not "the author".
- The transparent splash can never be stranded: a maximize request still falls back to the framed window (the Electron compositing limit), but the switch is now a temporary excursion — unmaximizing returns the shell to the transparent splash, and only an explicit mode choice (tray, settings dialog, `--standard`) stays framed across launches.
- The screen color picker hardened: a re-entrancy guard stops stacked picks, an empty capture now reports the actionable cause (the Wayland limit) instead of a silent "cancelled", the macOS Screen Recording permission is checked before the shell hides, every display pairs with its own frozen frame (the primary's pixels are never stretched over a secondary), the overlays pin at the screen-saver z-level, the overlay under the cursor takes the keyboard focus, the magnifier loupe flips at the screen edges, and the reported coordinates are real screen positions.
- The dock no longer covers window content: a visible dock hugging the bottom band of the desktop now publishes a reserved band that the window placements, the drag clamps, the cascades and the maximized geometry all respect — the bottom row of tool cards and the Copy/Save actions stopped sliding under the dock.
- Every native control follows the design system: checkboxes, radios, selects, range sliders, color swatches and date fields render through the themed tokens in every one of the 13 themes (the OS chrome ignored the theme and differed per platform; the calendar glyph was invisible on the dark themes).
- The companion file-picker modal follows the active theme (it was permanently white with near-black text — it read broken custom properties).
- The Color Studio popover clamps vertically inside its window and closes on content scroll (it used to detach from its swatch and clip out of the window).
- The Privacy "Secure workspace" row uses the settings pill like every other row (it was a raw OS checkbox).
- The Environment Lab import row uses the hidden file-input pattern with a styled button (it was a visible OS file control).
- The desktop build chain sweeps `dist-desktop/` before packaging (a held-open installer used to kill NSIS after the slow build).
- The screen color picker now actually picks: the overlay script embedded an unquoted main-process expression, so the overlay page threw a ReferenceError before any listener armed — the injection rejected, the pick resolved as a silent cancellation and the shell reappeared about a second after the click. The frame URL is baked in as a string literal; a compile pre-check, a failure sentinel (a broken injection is an explicit error, never a "cancelled") and a permanent build gate cover the defect class.
- The text areas in the diff sides, the Markdown source and seven developer-tool editors follow the suite's input design: the `.FindArea` class existed in the apps but never in the stylesheet, so every one of them rendered as a raw OS text area.
- The diff sides gained visible captions (Original / Revised — plus the loaded file's name) and a responsive editor height (the old fixed 200px wasted every tall window); the option checkboxes wear the shared inline-option styling.
- The duplicate-image finder upgraded from the 8x8 average hash to a DCT-based perceptual hash (32x32 luma, 2D DCT, 64 zigzag-ordered low-frequency coefficients thresholded against their median): rescales, re-encodes, moderate crops, brightness shifts and flips now pair.
- The screen picker's frozen frame is the real screen again at native resolution: the capture request passed thumbnailWidth/thumbnailHeight, which Electron ignores as unknown keys, so every frame came back at the default ~150x150 thumbnail and the overlay stretched it across the screen (the pixelated freeze-frame and the blocky loupe). Both capture sites now request thumbnailSize at the largest panel's physical resolution, and the injected script embeds the (now multi-megabyte) capture exactly once.
- The notes vault's note body, the HTML/CSS studios' source editors and the developer tools' scratch editors follow the suite's input design: the .CodeArea class was referenced by five sites and never defined in the stylesheet (the same orphaned-class defect as the diff text areas); a new build gate now walks every class reference and fails the build on an undefined one, so the whole defect class is closed.
- The fixed 340px/420px input widths in the content studio became fluid (a maximum, not a size): wide windows no longer show a dead column beside the note editor and narrow windows no longer clip it.
- The tool tables gained a real design: themed sticky header rows (long result tables keep their column labels while scrolling), quiet zebra striping, and the diff results and the font-report tables now sit inside the shared themed scroll container instead of ad-hoc gray inline borders.
- New setting - Splash transparency (Settings - Appearance): a live slider for the desktop floating shell's glass tint (20-95%); the level applies pre-paint at boot, previews live, resets and cancels correctly, and persists with the appearance family.
- The Interface theme picker is a named list: thirteen rows with the theme's name, a preview strip and a Light/Dark badge (plus a check on the active theme) instead of the unlabeled swatch tiles whose names only appeared on hover.


The floating-app-suite release: the desktop shell boots into the transparent always-on-top
splash (its name's promise) with the standard framed window as the live-switchable fallback —
right-click works everywhere, the dock grows snap presets, auto-hide, custom orbs and saved
profiles, and the tool inventory grows from 41 to **122** — secure shredding, TAR/GZIP, AES-256
password archives, a text workbench, a hex view, JWT and EXIF inspection, an image studio, the
developer toolbox, a markdown studio, a diff viewer, a color studio and four new labs
(Developer Toolbox II, the File Integrity & Space Lab, the Content & Data Studio and the
System & Accessibility Lab). The archive engine streams multi-gigabyte ZIPs and TARs entry-by-entry and
reads legacy AES-128/192 and ZipCrypto archives (with the honest security warning); the hex
view virtualizes to 512 MiB; the console gains a real interactive TTY; and the packaging chain
ships a portable AND an installer flavor on every OS with checksums. The ZIP engine grows
ZIP64 support and three exotic decoders — LZMA, Bzip2 and Zstandard — written from scratch,
fixture-tested in the repo.

### Added

- **Four new tool windows — 32 new tools, 122 total across 15 apps.** The **Developer Toolbox
  II** (10 tools: types from JSON, name-based UUID v3/v5, the .gitignore generator, the SQL
  formatter/validator, the HTTP header security analyzer, the cron visual calendar, the
  localhost certificate helper, the regex pattern library, the environment session manager,
  the changelog draft generator); the **File Integrity & Space Lab** (5 tools: the SHA-256
  baseline/audit monitor, the batch chmod modifier, the perceptual duplicate-image finder, the
  disk-usage treemap, the verified split-archive reassembly); the **Content & Data Studio**
  (10 tools: the AES-256-GCM notes vault, the PDF metadata/text extractor, the batch image
  optimizer, markdown-to-PDF through the browser's print engine, the CSS minifier with the
  autoprefix table, the Base64 image embedder, the markdown table formatter, the lorem & mock
  data generator, the password entropy analyzer, the in-house QR encoder); and the **System &
  Accessibility Lab** (7 tools: the clipboard history ring, the session-state export/import,
  the custom theme builder, the screenshot annotator, the WCAG contrast + color-vision
  simulator, the local error dashboard, the localhost tunneling helper).
- **The real screen color picker** — the desktop shell hides itself, freezes every display
  through `desktopCapturer` and serves a magnifier loupe with a live HEX readout: click picks
  the pixel, Escape cancels, the shell restores. The Color Studio's Pick-from-Screen button
  runs this bridge ahead of the web EyeDropper path.
- **The token-guarded WebSocket companion** — `scripts/companion-server.py` upgrades to RFC
  6455 WebSocket sessions on `/ws` (the loopback handshake, masked-frame reads, the same
  workspace confinement): Ping/List/Read/**Write** messages with pushed verdicts, so in-place
  edits on Firefox and Safari get real-time feedback instead of polling.
- **YAML anchors, aliases and merge keys** — the hand-written parser in the data converter
  now resolves `&anchors`, `*aliases` and `<<: *merge` keys within a document, with
  line-numbered errors for unknown aliases (flow style, block scalars, tags and
  multi-document still refuse honestly).
- **The raw media FourCC parser** — the Media Codec Inspector walks the container itself now:
  the MP4/MOV atom tree (ftyp brand, stsd sample entries) and the Matroska EBML elements
  (the TrackEntry CodecID) — the raw codec FourCCs independent of what the browser decodes.
- **The community code-signing script** (`scripts/apply-codesign.py`) — the documented
  automated path for sponsors with a valid certificate: the exact signtool/codesign
  invocations, the RFC 3161 timestamp, the per-artifact verdict table and the dry-run mode.
- **The design-system number field and color popover** — every native `<input type="number">`
  is gone (a themed stepper with keyboard parity replaces the OS spinner chrome), and the
  native color input is replaced by the suite's own HSV popover (saturation/value square,
  hue strip, full keyboard control, the app's own design language).
- **Six new desktop bridge channels** — `PickScreenColor`, `FetchHeaders` (the header
  analyzer's one guarded request), `ReadEnvironment`, `SetPermissions` (the batch chmod),
  `ReadClipboard`/`WriteClipboard`/`ReadClipboardHistory` (the memory-only ring) and
  `CaptureScreen` (the annotator's freeze) — all behind the same origin-scoped, whitelisted
  IPC posture.
- **The developer toolbox (6 tools)** — the Advanced Regex Tester (live highlighting, capture
  groups, the plain-English pattern explainer), the JSON / YAML / TOML converter (hand-written
  subset parsers and emitters with honest line-numbered refusals), the cron expression parser
  (5-field plus @macros, human-readable description, the next 8 run times), the UUID / GUID
  generator (v1 with no MAC leak, v4, v7 per RFC 9562, bulk to 10,000, a validator), the
  network subnet calculator (IPv4 math, classes, RFC 1918 scopes, N-subnet splits) and the
  Merkle tree generator (SHA-256/1/512 leaves, JSON report, verify mode).
- **Markdown Studio, Side-by-Side Diff and Color Studio** — a split-pane markdown editor with
  the in-house renderer (scheme-guarded links, HTML export, draft persistence), an LCS-based
  side-by-side diff viewer with word-level marks, and a color picker/converter (HEX / RGB /
  HSL / CMYK, harmony palettes, WCAG contrast, the EyeDropper where the browser has it).
- **Streaming archive extraction** — ZIPs and TARs over 256 MiB extract entry-by-entry through
  `File.slice()` and File System Access writable streams on Chromium-family browsers: only one
  entry lives in RAM at a time, so multi-gigabyte archives stop depending on total RAM.
- **Legacy archive reading** — AES-128 and AES-192 (the AE-x strength field), and legacy
  ZipCrypto archives decrypt read-only with the header check, the CRC-32 verification and an
  explicit cryptographically-broken warning in the report (the suite still refuses to create
  ZipCrypto).
- **The interactive TTY console** — a second console tab (desktop build) hosting vim, top and
  friends inside a real pseudo-terminal: node-pty when installed (full PTY with live resize),
  the `script -qfc` fallback on Linux/macOS, and the honest Windows refusal naming the install
  step. The renderer carries an in-house VT100/ANSI emulator (alt-screen, scroll regions, the
  16-color palette, BCE) with zero dependencies.
- **Creation-time modification** — the Batch Metadata Modifier sets the creation timestamp
  through the OS-specific path (the .NET setter on Windows, `setfile` on macOS, the honest
  Linux refusal), next to the existing modified/accessed times.
- **The virtualized hex editor** — the 256 KiB cap is gone: the view renders only the visible
  rows up to a 512 MiB ceiling, with click-to-edit bytes, an in-place save through the file
  handle, goto-offset, a yielding ASCII search and a byte-density mini-map.
- **The non-Chromium file bridge** — `scripts/companion-server.py` (one Python file, standard
  library only) serves a token-guarded loopback API for one workspace folder; the browser
  build connects through Settings → Privacy and Firefox/Safari saves write into the folder
  for real.
- **The font metadata inspector** — TTF / OTF / WOFF name tables (family, version, license),
  head/hhea/maxp metrics, the OS/2 embedding bits and the cmap coverage blocks, rendered as
  real tables.
- **The batch image watermarker** — text or image stamps across the whole tray with nine
  anchors, opacity, scale, margin and format controls; JPEG flattens transparency first.
- **Window tiling layouts and Focus Mode** — three-column, 2x2 grid and golden-ratio tiling
  for every open window (plus third and golden snap zones), and a Focus Mode that dims
  everything but the focused window.
- **Dock profiles** — save, load, export, import and delete named dock configurations (the
  orb order, hidden orbs, custom orbs) as shareable JSON.
- **Search inside open windows** — the Ctrl+K palette accepts `in: <text>` to find which open
  window holds the text (occurrence counts, snippet, jump-and-scroll on pick).
- **LAN file sharing (desktop)** — serve one folder to every device on the local network
  through a token-guarded HTTP server (auto-incremented port, traversal-proof paths, 2 GB
  upload cap); everything stays on the LAN.
- **Sandboxed execution mode (desktop)** — one chosen folder for every file bridge, no network
  requests (the update check and the LAN share refuse while sandboxed), honest refusals
  everywhere.
- **Secure workspace mode** — the toggle wipes all local session data at exit: the desktop
  shell clears its session storage, caches and the persisted console history on quit; the web
  build wipes its localStorage and IndexedDB on page-hide.
- **The OLED Pure Black theme (the 13th)** — pure `#000000` surfaces for OLED power saving,
  registered in the theme picker and the boot validator.
- **Command history persistence** — the integrated console's history survives shell restarts
  (the user-data file on desktop, the browser store on web), with Up/Down navigation.
- **PWA update toast and background sync** — a persistent "Reload to update" banner applies
  the new service worker only on the user's click; the background-sync tag nudges the page to
  replay queued file operations when connectivity returns.
- **Screen-reader live regions and dock keyboard navigation** — the tool output panels gained
  `aria-live` announcements, and every dock fan navigates with Tab AND the arrow keys (Home /
  End included).
- **The measurement loader (public site)** — one shared, consent-gated Google Tag Manager
  loader serves the app shell, the 404 page and the docs; nothing loads before an explicit
  grant, and localhost / file:// / the desktop app never load it (the privacy page declares
  it in full).

- **ZIP64 read and write** — the classic 4 GB / 65,535-entry limits are gone: the engine reads
  the ZIP64 end record, its locator and the 64-bit extra fields, and writes them (a 70,000-entry
  round trip is a test in the repo). Exotic entries decode through in-repo LZMA (method 14),
  Bzip2 (method 12) and Zstandard (method 93) decoders — no WASM downloads, no CDN, all tested
  against fixtures generated by the system tools.
- **The dual-mode desktop shell** — the default is an ordinary framed window (native drag,
  maximize on first launch, persisted geometry with monitor sanity checks); the floating
  transparent splash stays one click away (the tray, the settings dialog, or `--floating`), and
  a maximize request inside the splash triggers the opaque fallback the Electron compositing
  limit demands.
- **The single-window preference (on by default)** — opening an app closes the other tool
  windows and centers the new one; switched off, every window stays open and the placements
  cascade apart.
- **The integrated console panel** — a bottom drawer (`Ctrl+\`` or the tray) that runs one
  command at a time with streamed output, a 512 KB forward cap, a Stop control and an exit
  code line; the honest limit (no TTY — full-screen programs still need the external terminal
  tool) is documented in KNOWN-ISSUES.
- **User-configurable global hotkeys** — the show chord (default `Ctrl+Alt+Shift+F`) and up to
  four tool chords, persisted in the user-data folder and registered through the desktop
  bridge; the tray gains quick tool launchers (hash, compress, convert, inspect).
- **The opt-in update checker** — one GitHub releases query from the main process, OFF by
  default, answered honestly (never a silent ping; the web build makes zero network calls).
- **Portable data directory** — `--data-dir=<path>` (or `FLOATAM_DATA_DIR`) relocates the whole
  settings root next to the executable for true portable installs.
- **The about window with the author profile** — the version and tech line, GitHub / Docs /
  Scholar / ORCiD / LinkedIn links, the email copy, the education and highlights profile, and
  the support QR.
- **Privacy and accountability additions** — PII Redaction (one click masks emails, phones,
  IPs, cards and SSN-like shapes in the Text Workbench), the in-place edit audit log
  (renames, moves and deletions recorded locally, capped at 500, exportable as JSON), and the
  Tritanopia-safe theme (the twelfth interface theme).
- **Tool usage heatmap** — every tool launch is counted locally and the settings panel ranks
  the ten most-used tools as bars.
- **Tutorial mode** — a guide strip that names the drop zones, the FSA requirements and the
  core shortcuts while it is on.
- **Clipboard path sanitizer** — copied paths honor a saved format (Windows, POSIX, or
  POSIX with escaped spaces).
- **The Firefox/Safari export companion** — non-FSA browsers extracting an archive get the
  flattened downloads plus a generated `reassemble.ps1` / `.sh` that rebuilds the folder
  structure in the downloads folder.
- **Voice fallback guidance** — an empty speech-synthesis list now points at the OS voice-pack
  install pages instead of a dead selector.
- **`scripts/embed-icon.py`** — the documented rcedit path for embedding the branded icon into
  a built executable after the fact (Windows Developer Mode users).

- **37 new tools across the seven apps** (41 → 79, every count script-verified):
  - **File Operations** — Batch Regex Renamer (capture-group substitution with a preview
    confirmation), Secure File Shredder (random-byte overwrite before delete, with the honest
    SSD wear-leveling caveat), Duplicate File Finder (SHA-256 content hashing over a bounded
    folder walk), Folder Tree Exporter (indented ASCII tree with sizes), Batch Metadata Modifier
    (modified + accessed timestamps through the desktop bridge; the OS protects creation time),
    File Hash Comparator (two files, byte-for-byte verdict), Search Text in Folder (line-numbered
    matches across a folder's text files).
  - **Archive & Extensions** — Create TAR / TAR.GZ and Extract TAR / GZIP (a USTAR reader/writer
    with verified header checksums, plus RFC 1952 GZIP framing with CRC + size verification),
    Archive Integrity Verifier (per-entry CRC-32 in memory, never extracting to disk), Split
    Archive Creator (numbered parts + a SHA-256 manifest; rejoin verifies the hash), AES-256
    Password ZIP (the AE-2 encrypted-ZIP extension: PBKDF2-HMAC-SHA1 ×1000, AES-256-CTR from counter 1,
    HMAC-SHA1 auth — all through WebCrypto; the suite's own extractor opens what it creates),
    Batch Extension Mapper (a mapping list like `jpeg:jpg, htm:html`).
  - **Text Workbench** — Advanced Regex Replace (`$1`…`$9` substitution, global + multiline),
    Case Converter (Title, Sentence, iNVERSE), Sort & Deduplicate Lines (A-Z, Z-A, numeric, by
    length), Whitespace Visualizer (`·` spaces, `→` tabs, `¶` endings), CSV / TSV Formatter
    (aligned columns + JSON records, delimiter-probing), Text Statistics Dashboard (Flesch reading
    ease, word frequency, a character-distribution chart).
  - **Encoding & Data** — Hex Editor View (offset + hex + ASCII dump), JSON Schema Validator
    (draft-07 subset with the supported keywords named in the report), XML / HTML Formatter
    (token-aware pretty-print and minify), Batch Hash Generator (MD5 in pure JS, SHA-1/256/512
    through WebCrypto), Base32 / Hex codec, JWT Inspector (header + payload + time claims, and an
    honest refusal to "verify" signatures it cannot).
  - **Editors & Launch** — Custom Editor Profiles (your own commands with `{file}` substitution,
    saved and listed as launch buttons), Open Terminal Here (CMD / PowerShell / Bash in the file's
    parent directory through the desktop bridge), Set Default Application (the OS default-apps
    surface, never a silent forced association).
  - **File Inspector** — EXIF Data Extractor (a pure-JavaScript JPEG APP1/TIFF walker: camera,
    dates, exposure, GPS with an OpenStreetMap link and a privacy reminder), Media Codec Inspector
    (decoder probing with the honest fourCC limit stated), Magic Bytes Identifier (26 signatures,
    extension-mismatch warnings), Executable Header Analyzer (PE and ELF: architecture, entry
    point, subsystem, timestamps).
  - **Image Studio** — Batch Image Converter, Crop & Rotate (edge-percentage crop + 90°
    quarter-turns), EXIF Metadata Stripper (a canvas re-render — metadata is gone by
    construction), WebP conversion with a quality slider, Color Palette Extractor (dominant
    clusters with a CSS custom-properties export).
- **Window snap presets** — `Ctrl+Alt+←/→/↑/↓` snap the focused window to any half screen
  (quarters through the API), `Ctrl+Alt+Home` frees it, and a title-bar snap button cycles
  left → right → top → bottom → free; a manual drag or resize always unsnaps first.
- **Dock auto-hide** — a settings switch (mirrored in the dock's right-click menu) tucks the dock
  away when the pointer leaves it; a strip over its spot reveals it, a minimized window always
  brings it back, and the switch previews live from the dialog.
- **Custom dock orbs** — right-click an orb to move or hide it, and the dock's Customize editor
  builds custom orbs (a name, an icon, any tools from any apps) that fan out exactly like the
  built-ins; the configuration persists and resets cleanly.
- **Contextual quick actions** — right-clicking a file chip in any tray ranks the five most
  probable tools for that file's family (a per-family ranking table in `Core/Utils.js`), each a
  deep link that opens the app and flashes the tool card.
- **The shell title bar** (`Core/ShellBar.js`) — the desktop shell's real window chrome: the
  brand on the left (click = About), a plain drag strip in the middle that is the ONLY
  `-webkit-app-region: drag` surface in the whole app, and a caption cluster (pin, compact,
  minimize, close) mirroring the real window state through a push channel.
- **Right-click is active everywhere** — the desktop, the dock, every window title bar, every
  window body, the status bar, the file chips and the minimized-window chips each serve their own
  themed context menu.
- **The compact-splash window sweep** — entering compact mode parks every open window on the dock
  (the mini panel is dock-focused; the windows would not fit), and leaving it restores exactly
  the windows the sweep parked.
- **`floatam://` deep links** — `floatam://open?app=<id>&tool=<id>` opens the suite straight at
  any tool (validated identifiers, cold-start and warm-start paths, macOS `open-url`); the
  installer and the deb postinst register the protocol per-user.
- **The Read/Stop voice toggle** — every output panel's Read button flips to a Stop button while
  it speaks (and back on end or error), a second click cancels instead of stacking a second
  utterance, and closing a window cancels its own reading.
- **The full documentation set on ReadTheDocs** — every page opens with a TL;DR, enumerations are
  tables, flows are Mermaid diagrams, the figures are script-counted from the code
  (`scripts/gen-docs-figures.py`), and the menu + settings reference pages are generated from the
  code's own inventories.
- **The release pipeline** — the tag-driven release workflow (verify → checked draft → dispatch),
  the per-OS desktop matrix (portable AND installer, SHA-256 sidecars, never auto-publishing, the
  publish job after every platform attached), the Pages publish with a bundle-validation gate, and
  the CI running the same gate suite as the local pre-release check.
- **The gate suite** (`scripts/verify-suite.py`) — syntax, wiring, docs-vs-code counts, changelog
  structure, single-source version agreement, link checking and a forbidden-artifact scan, all
  code-first.
- **The icon chain** (`scripts/gen-favicons.py`) — one `Assets/logo.svg` generates every
  derivative: the web favicon suite, the desktop `icon.ico` at 256 px, and the transparent splash
  logo.

### Fixed

- **The Developer Toolbox window was dead on arrival** — the tab switcher crashed on open
  (`sections[id].style.display` against the section wrappers instead of their roots), so the
  toolbox opened blank every time. The switcher now addresses the section roots; the same
  defect class was swept from every sibling app.
- **The Image Studio empty state sat on top of the controls** — the preview host shrank below
  its content (a flex-shrink leak), letting the empty state's Pick button visibly overlap the
  options row. The host now refuses to shrink below content; the pairwise-overlap audit
  reports zero overlaps across all fifteen app windows and the settings dialog.
- **The desktop shell swallowed real mouse input on half the app** — the whole desktop surface was
  the window drag region, so right-clicks on the desktop were dead, the dock fans' items could not
  be clicked, and the settings dialog read as frozen. The title-bar redesign confines the drag
  region to the one strip that owns it, and the whole app now receives its events everywhere.
- **The dock teleported and "messed" when dragged** — the centered default was anchored through a
  transform, so the layout box sat far from the visual box and every drag read the phantom
  geometry. The dock is now placed and moved in explicit pixels only, a default-anchored dock
  re-centers through a `ResizeObserver` whenever its own size changes, and the drag clamps read
  the numbers the user sees.
- **A click on the empty toolbar could pin the dock** — any press that did not land on a button
  used to run the full drag pinning. The drag now starts only from the remodeled grip, the
  dividers, the chips lane or the dock's padding, and a real 2 px-slop move is required before
  anything is pinned or persisted.
- **Tooltips shipped ON and noisy** — the hover hint cards now default to **off** (the switch
  stays in Settings → General, previews live, and applies before first paint), matching the
  quiet-by-default contract.
- **The Read button stacked utterances** — clicking Read twice queued a second, overlapping
  speech; the toggle contract above replaces that.
- **Horizontal scrollbars could flash on hover-opened menus** — beyond the per-surface
  `overflow-x: hidden` hardening, the horizontal scrollbar rail is now hidden at the engine level
  across the whole suite and long output lines wrap instead of demanding a rail: no surface ever
  shows a horizontal scrollbar.
- **Menus could overflow the bottom edge** — a tall menu opened near the bottom with no flip room
  now pins into the viewport instead of poking past it.
- **Settings and the palette could open under a pending confirmation** — both open paths now wait
  for the confirm and say why with a toast.
- **Same-version content updates never refreshed installed apps** — the service worker cache
  stamp carries a revision suffix that changes whenever published content changes under a pinned
  version, and a replacing worker deletes Floatam's own caches before precaching, so updates
  always land fresh.
- **The window default geometry was cramped** — the open-app default rises to 860×620 and every
  app window grew a step (the workbenches 1020×760 and up), on top of the shell's own 1560×980.

### Changed

- **The desktop app moved to the repository root** (the packaging mirror): `electron-main.js`,
  `preload.js` and `build/` sit beside `index.html`, the root `package.json` carries the build
  block, and the whole chain is `python scripts/gen-favicons.py && npm run build && node
  scripts/dereference-standalone.js && npx electron-builder --win --publish never`.
- **Both flavors on every OS, clean artifact names** — Windows portable `.exe` + NSIS setup,
  Linux AppImage + `.deb`, macOS zip + DMG (arm64 + x64), named
  `Floatam-0.2.0-<os>-<arch>-{Portable|Setup}.<ext>` (no timestamps, no round markers), with the
  icon embedded from the ≥256 px source, `deleteAppDataOnUninstall: false`, and the NSIS upgrade
  notice.
- **The toolchain pins** move to Electron 45.5.0 + electron-builder 26.18.0 (the proven
  reference-application pair), restoring the embedded exe icon without the winCodeSign workaround.
- **The license moves to CC BY-NC 4.0** with a reserved-ideas IP notice — open source, not open
  invention; commercial use needs written permission (see `IP_NOTICE.md`).
- **A bigger, roomier app** — the desktop shell opens at 1560×980 (clamped into the primary work
  area on first launch), the settings dialog widens to 1060×680, and every app window grew by the
  same step.
- **The remodeled dock handle and chips** — the grip is a real raised handle pill with hover and
  keyboard-focus states; minimized-window chips are raised mini-cards with a restore hint.
- **The status footer is a status strip in every mode** — the shell's window controls moved to the
  title bar's caption cluster where they belong; the footer keeps the brand, the live status
  chips, the install entry and the palette and settings shortcuts.
- **Session restore** — the "Reopen windows on launch" setting is real: the open-window set
  persists on every lifecycle event and reopens on the next launch (minimized windows reopen
  minimized).
- **One version, one date** — `package.json` is the single editable version; `scripts/sync-version.py`
  verifies every other copy (CITATION.cff, the service worker stamp, the JSON-LD, the About
  dialog, the docs) agrees, in CI and before every release.

## [0.1.0] - 2026-12-18

The initial release: the HMB WinMenu Suite (41 Windows right-click tools across 7 registry submenus)
rebuilt from scratch as a portable, installable suite of floating apps.

### Added

- **The floating shell** — draggable, resizable floating windows with focus management, minimize-to-dock
  chips, maximize with restore, and persisted-and-sanity-checked window bounds.
- **The dock** — a draggable launcher where hovering a category orb cascades that app's tools out in an
  animated fan; clicking an orb opens the app; every fan item deep-links to its tool inside the window.
- **The menu system** — hover-to-open menus with hover-to-switch while open, staggered item animations,
  arrow-key navigation with wraparound, three-way close (Escape re-focusing the trigger, one outside
  click, the trigger itself), tooltips rendered on disabled rows too, and submenus.
- **The command palette** (Ctrl+K) — fuzzy scoring over every app, tool and shell action, grouped
  results, and a recents section.
- **The seven apps with all 41 remodeled tools** — File Operations (8), Archive & Extensions (5),
  Text Workbench (8), Encoding & Data (8), Editors & Launch (6), File Inspector (3), Image Studio (3);
  the complete mapping against the original suite is [FEATURE-MATRIX.md](FEATURE-MATRIX.md).
- **The ZIP engine** — real archive creation (LZ77 + fixed-Huffman deflate with a stored fallback) and
  extraction (stored, fixed and dynamic blocks) with CRC-32 verification, written from scratch with
  zero dependencies and zero native codecs.
- **The file bridge** — in-place edit, rename, move and delete through the File System Access API,
  remembered favorite folders in IndexedDB for one-click moves, and honest degradation (save pickers
  and downloads) everywhere else.
- **The theme engine** — 11 interface themes and 5 typography families from one registry, applied
  before first paint.
- **The accessibility suite** — text scaling, high contrast, reduced motion (honoring the OS
  preference), dyslexia-friendly spacing, a color-blind-safe palette, underlined links, large click
  targets and enhanced focus rings.
- **The settings dialog** — a vertical tab rail, a flat search index that jumps to the row and rings
  it, a draft-until-save model with live theme preview, settings import/export, and voice selection
  for the read-aloud action.
- **The desktop shell** — an Electron main with persisted window state, single-instance forwarding,
  a tray, an always-on-top floating mode (Ctrl+Alt+F), and a whitelisted editor-launch bridge
  (VS Code, Notepad++, Sublime, Vim, IntelliJ, Neovim, Emacs).
- **The PWA surface** — a version-stamped service worker, a relative-start-URL manifest with maskable
  icons, and install handling in the status footer.

### Fixed (defects caught by the verification suite before release)

- The app registry loaded after the app files, so the seven apps never registered; the load order is
  now registry-first.
- The ZIP engine originally delegated to `CompressionStream("deflate-raw")`, which crashes some
  Chromium builds; the engine was rewritten in pure JavaScript so it cannot fail that way anywhere.
- The settings search index covered only the rendered tab, so rows of other tabs were unfindable; one
  flat catalog now feeds both the renderer and the index.

### Removed (against the original suite)

- The registry installer/uninstaller (`HmbToolsInstaller.reg`, `RemoveHmbTools.reg`), the UAC prompt,
  the `explorer.exe` restart, and the per-tool hidden PowerShell one-liners — replaced by the portable
  web app and the optional desktop shell.
