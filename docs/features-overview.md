# Features overview

:::{admonition} TL;DR
:class: tip
**122 tools in 15 apps** — file operations with real moves and secure shredding, a from-scratch ZIP engine plus TAR/GZIP and AES-256 archives (with streaming multi-gigabyte extraction and legacy AES-128/192/ZipCrypto reading), a full text workbench, encoding and data inspection (a virtualized hex editor, JWT, hashes), editor and terminal launches, deep file inspection (EXIF, codecs, PE/ELF, fonts), a canvas-based image studio with batch watermarking, a developer toolbox (regex, data formats, cron, UUIDs, subnets, Merkle trees), a markdown studio, a side-by-side diff viewer, a color studio, plus four new labs: Developer Toolbox II, the File Integrity & Space Lab, the Content & Data Studio and the System & Accessibility Lab. The shell itself floats: draggable dock, snap and tiling presets, focus mode, dock profiles, the command palette (with in-window search), 13 themes.
:::

## The tools at a glance

![The tool inventory per app, counted from the code](_static/tools-per-app.png)

| App | Tools | What lives there |
| --- | --- | --- |
| [File Operations](tools/file-operations.md) | 15 | Copy names, real moves to linked folders, duplicate, create, delete, batch regex rename, secure shred, duplicate finder, folder tree, timestamps, hash compare, folder text search |
| [Archive & Extensions](tools/archive-and-extensions.md) | 11 | Extract/create ZIP (in-house engine), TAR/TAR.GZ, AES-256 password ZIPs, integrity verification, split archives, extension remapping |
| [Text Workbench](tools/text-workbench.md) | 15 | Case conversions, sort/dedup, whitespace visualization, regex replace with capture groups, CSV/TSV formatting, text statistics |
| [Encoding & Data](tools/encoding-and-data.md) | 14 | Base64/URL/Base32/hex codecs, JSON pretty/strip/schema validation, XML/HTML formatting, hex view, batch hashes, JWT inspection |
| [Editors & Launch](tools/editors-and-launch.md) | 9 | One-click launches (VS Code, Notepad++, Sublime, Vim, IntelliJ), custom editor profiles, terminal here, default-app settings |
| [File Inspector](tools/file-inspector.md) | 8 | File properties, image dimensions, video duration, EXIF extraction, media codec probing, magic bytes, PE/ELF headers |
| [Image Studio](tools/image-studio.md) | 9 | PNG/JPG/WebP conversion, batch conversion, resize, crop/rotate, EXIF stripping, color palette extraction |
| [Developer Toolbox](tools/developer-toolbox.md) | 6 | Regex tester, JSON/YAML/TOML converter with anchors and aliases, cron parser, UUID generator, subnet calculator, Merkle tree generator |
| [Developer Toolbox II](tools/developer-toolbox-2.md) | 10 | Types from JSON, name-based UUID v3/v5, .gitignore generation, SQL layout, header grading, cron calendars, certificates, the regex library, the environment, changelog drafts |
| [File Integrity & Space Lab](tools/file-integrity-and-space.md) | 5 | SHA-256 baselines and audits, batch chmod, perceptual duplicate images, disk-usage treemaps, verified split reassembly |
| [Content & Data Studio](tools/content-and-data-studio.md) | 10 | The encrypted notes vault, the PDF reader, batch image compression, markdown to PDF, CSS minifying, data-URI embedding, table formatting, mock data, password entropy, the in-house QR encoder |
| [System & Accessibility Lab](tools/system-and-accessibility.md) | 7 | The clipboard ring, the session-state export/restore, the theme builder, the screen annotator, the WCAG/CVD simulator, the local error dashboard, the tunnel helper |
| [Markdown Studio](tools/markdown-studio.md) | 1 | Split-pane markdown editing with the in-house renderer, HTML export, draft persistence |
| [Side-by-Side Diff](tools/side-by-side-diff.md) | 1 | LCS line alignment, word-level marks, ignore options, diff report export |
| [Color Studio](tools/color-studio.md) | 1 | HEX/RGB/HSL/CMYK conversion, harmony palettes, WCAG contrast, the design-system picker popover, the desktop screen picker |

## The shell

```{mermaid}
flowchart TB
  subgraph Shell["The floating shell"]
    Dock[The draggable dock] --> Fan[Hover orbs - the fans cascade]
    Dock --> Chips[Minimized windows return as chips]
    Windows[Draggable tool windows] --> Snap[Ctrl+Alt+Arrows snap]
    Windows --> Ctx[Right-click menus everywhere]
    Palette[Ctrl+K command palette] --> DeepLink[Deep links into any tool]
    Footer[Status footer - theme, install, counts]
  end
  Shell --> Apps[The fifteen apps - 122 tools]
```

## The suite in pictures

| Screenshot | What it shows |
| --- | --- |
| ![The desktop booted, dock and shell bar ready](_static/screenshots/01DesktopBooted.png) | A fresh boot: the shell bar, the dock and an empty desktop |
| ![A dock orb hovered, the tool fan cascading](_static/screenshots/02DockHoverFan.png) | Hovering a dock orb fans out its tools |
| ![A menu opened by hover, switching between menus](_static/screenshots/03MenuHoverSwitch.png) | The menu bar: hover switches between open menus |
| ![A dark theme applied across the shell](_static/screenshots/04DarkTheme.png) | One of the 13 themes, applied before first paint |
| ![The command palette open with fuzzy results](_static/screenshots/05CommandPalette.png) | The `Ctrl+K` command palette with fuzzy results |
| ![The settings dialog on its vertical rail](_static/screenshots/06SettingsDialog.png) | The settings dialog: the vertical rail, the flat search, the draft-until-save rows |
| ![The suite booted from file:// with no server](_static/screenshots/07FileProtocolBoot.png) | The whole suite running from `file://` — no server, no install |
| ![The desktop shell's transparent splash](_static/screenshots/08SplashShell.png) | The desktop shell's floating splash window |

| Shell capability | Detail |
| --- | --- |
| **The dock** | Drag it anywhere (grip handle; double-click resets; arrow keys nudge), reorder/hide orbs, build custom orbs, auto-hide to a reveal strip |
| **Windows** | Drag, resize (mouse + keyboard), minimize to dock chips, maximize, snap to halves and quadrants, cascade/arrange |
| **Context menus** | The desktop, the dock, every window, every title bar, the status bar and every file chip carry their own themed right-click menu — file chips rank the five most probable tools for that file type |
| **The command palette** | Fuzzy search over every app, tool and shell action, with recents |
| **Themes** | 13 interface themes and 5 typography families, applied before first paint |
| **Accessibility** | Text scaling (90–130%), high contrast, reduced motion, dyslexia-friendly spacing, color-blind-safe palette, large targets, enhanced focus — see [accessibility](project/accessibility.md) |
| **Voice** | Read-aloud on every text result (voice + rate configurable), one-button toggle between Read and Stop |

## Where the tools live

![The tool composition](_static/tools-composition.png)

## The data story

| Question | Answer |
| --- | --- |
| Where do my files go? | Nowhere — every tool runs in your browser (or the desktop shell) on your device |
| What does the browser block? | In-place writes need the File System Access API (Chromium); elsewhere every write falls back to a save picker or download — and the app says which |
| What about the desktop build? | The Electron shell adds real file paths, editor/terminal launches and timestamps through a whitelisted bridge — nothing else of Node is exposed |
| Telemetry? | None. No analytics, no pings, no accounts — the CSP blocks every third-party origin (see [privacy](project/privacy.md)) |
