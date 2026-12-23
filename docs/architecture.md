# Architecture

:::{admonition} TL;DR
:class: tip
A dependency-free static suite (classic scripts, no bundler, runs from `file://`), an in-house archive/crypto engine layer, a floating-window shell, and an optional Electron wrapper that adds native capabilities through one whitelisted bridge.
:::

## The layers

```{mermaid}
flowchart TB
  subgraph Web["The web suite (zero dependencies)"]
    Boot[Core/Boot.js - pre-paint state] --> Modules
    subgraph Modules["The core modules (25 body scripts: 24 namespace modules + AppRegistry; Boot.js loads in head)"]
      WM[WindowManager] --- Dock[Dock]
      Menus[MenuSystem] --- Palette[CommandPalette]
      Settings[SettingsDialog] --- Theme[ThemeEngine]
      A11y[AccessibilitySuite] --- AppKit
      Files[FileBridge] --- Storage[StorageManager]
      Zip[ZipEngine] --- ArchiveEngine[ArchiveEngine]
    end
    Modules --> Apps[The 15 app files - 122 tools]
  end
  subgraph Desktop["The desktop shell (optional)"]
    Main[electron-main.js] --> Preload[preload.js - the 8-channel bridge]
  end
  Preload -.->|window.FloatamBridge| Web
```

## The module map

| Module | Responsibility |
| --- | --- |
| `Boot.js` | Pre-paint bootstrap: theme, typography, every accessibility switch, the tooltips default — before the stylesheet paints |
| `Utils.js` | The shared helpers (clamp, format, debounce, fuzzy score, the bus, tooltips, the quick-actions ranking) |
| `IconLibrary.js` | The one icon set — inline SVG paths, 76 icons |
| `StorageManager.js` | The namespaced `localStorage` layer with import/export/reset |
| `ThemeEngine.js` | The 13-theme + 5-typography registries |
| `AccessibilitySuite.js` | The accessibility switches and their appliers |
| `ToastSystem.js` / `ProgressState.js` | The non-blocking notifications and the tracked progress cards |
| `FileBridge.js` | Every file operation: FSA handles, drops, in-place writes, remembered folders, the desktop bridge probes |
| `CompanionBridge.js` | The third file tier: a token-guarded localhost companion server for in-place edits on non-Chromium browsers |
| `ZipEngine.js` | The from-scratch ZIP engine (deflate/inflate/CRC) |
| `ArchiveEngine.js` | TAR, GZIP, split archives, AES-256 ZIPs (WebCrypto) |
| `StreamExtractor.js` | The streaming extraction path (ZIP central directory / TAR headers through `File.slice()`, one entry in RAM at a time) |
| `TerminalEmulator.js` | The renderer-side VT100/ANSI screen model for the interactive TTY |
| `MenuSystem.js` | The menubar, the context menus, the popovers — one positioning/clamping engine |
| `WindowManager.js` | The floating windows: drag, resize, minimize-to-dock, maximize, **snap presets**, focus, persistence |
| `DesktopArea.js` | The wallpaper, the global drop router (never-stranded overlay), the desktop menu |
| `Dock.js` | The draggable dock: fans, chips, **auto-hide, custom orbs, per-orb menus** |
| `CommandPalette.js` | The Ctrl+K fuzzy palette |
| `SettingsDialog.js` | The settings surface (vertical rail, flat search, one row primitive, draft-until-save) |
| `StatusFooter.js` / `ShellBar.js` | The status chips; the desktop shell's title bar |
| `AppKit.js` | The shared builders (tray, tool grid, output panel, confirm) + the Read/Stop voice toggle |
| `AuditLog.js` | The local, exportable record of in-place edits (capped at the most recent 500 entries) |
| `ConsolePanel.js` | The desktop console drawer: the one-shot runner and the interactive TTY |
| `AppRegistry.js` | The registry and the bootstrap (shortcuts, compact mode, session restore) |

## The load order and the namespace

Every module is a classic script (no bundler, no imports), so the browser executes them in the exact order `index.html` lists them. Each file wraps itself in an IIFE and attaches exactly one member to the shared `window.Floatam` namespace — `Utils.js` creates the namespace first, and `AppRegistry.js` loads last among the core modules so every module it drives already exists. The trace below is the literal script order from `index.html` with the namespace member each file attaches.

```{mermaid}
flowchart TB
  Head["&lt;head&gt;: Assets/Floatam.css + analytics.js + Core/Boot.js (pre-paint)"]
  Head --> S1
  subgraph BodyScripts["&lt;body&gt; script order (24 core files, then the apps)"]
    S1["Utils.js → Floatam.Utils (creates window.Floatam)"] --> S2["IconLibrary.js → Floatam.Icons"]
    S2 --> S3["StorageManager.js → Floatam.Storage"]
    S3 --> S4["ThemeEngine.js → Floatam.ThemeEngine"]
    S4 --> S5["AccessibilitySuite.js → Floatam.Accessibility"]
    S5 --> S6["ToastSystem.js → Floatam.Toasts"]
    S6 --> S7["ProgressState.js → Floatam.Progress"]
    S7 --> S8["FileBridge.js → Floatam.FileBridge"]
    S8 --> S9["CompanionBridge.js → Floatam.Companion"]
    S9 --> S10["ZipEngine.js → Floatam.Zip"]
    S10 --> S11["ArchiveEngine.js → Floatam.ArchiveEngine"]
    S11 --> S12["StreamExtractor.js → Floatam.StreamExtractor"]
    S12 --> S13["TerminalEmulator.js → Floatam.Terminal"]
    S13 --> S14["MenuSystem.js → Floatam.Menus"]
    S14 --> S15["WindowManager.js → Floatam.Windows"]
    S15 --> S16["DesktopArea.js → Floatam.Desktop"]
    S16 --> S17["Dock.js → Floatam.Dock"]
    S17 --> S18["CommandPalette.js → Floatam.Palette"]
    S18 --> S19["SettingsDialog.js → Floatam.Settings"]
    S19 --> S20["StatusFooter.js → Floatam.Footer"]
    S20 --> S21["ShellBar.js → Floatam.ShellBar"]
    S21 --> S22["AppKit.js → Floatam.AppKit"]
    S22 --> S23["AuditLog.js → Floatam.Audit"]
    S23 --> S24["ConsolePanel.js → Floatam.Console"]
    S24 --> Reg["AppRegistry.js → RegisterApp / ListApps / GetApp / OpenApp / OpenTool"]
  end
  Reg --> Apps2["The 15 app files — each calls Floatam.RegisterApp(appDef) at parse time"]
  Apps2 --> Boot["AppRegistry's Bootstrap() on DOMContentLoaded"]
```

The order is load-bearing: the wiring gate in `scripts/verify-suite.py` fails the build when `Core/AppRegistry.js` is not loaded before the first `Apps/` script. `Bootstrap()` then initializes the interactive shell in a fixed sequence — register the internal About app, run the storage migrations, then `Desktop.Init()`, `Dock.Init()`, `Footer.Init()`, `ShellBar.Init()` (a no-op on the web), the console drawer (built only when the desktop bridge is present), the compact-mode pass, and finally the global keydown handler and the service-worker registration (http/https origins only, never `file://`).

## The event bus

The bus is a three-method pub/sub object on `Utils.Bus` (`On`, `Off`, `Emit`) with a plain topic-to-listeners map — no external library, no wildcard topics. It is how the modules decouple: `WindowManager` announces window lifecycle, `DesktopArea` announces delivered files, and the dock, the footer and the apps subscribe without holding references to the emitters. Every topic in the shipped tree:

| Topic | Emitted by | Payload | Consumed by |
| --- | --- | --- | --- |
| `WindowOpened` | `WindowManager.js` | `{ Id, Title, Icon }` | `AppRegistry` (session-restore persistence) |
| `WindowClosed` | `WindowManager.js` | `{ Id }` | `Dock` (drops the chip), `AppKit` (tray cleanup), `AppRegistry` |
| `WindowMinimized` | `WindowManager.js` | `{ Id, Title, Icon }` | `Dock` (adds the chip, reveals the dock) |
| `WindowRestored` | `WindowManager.js` | `{ Id }` | `Dock` (drops the chip) |
| `WindowsChanged` | `WindowManager.js` | `{ Count }` | `StatusFooter` (the window-count chip) |
| `FocusModeChanged` | `WindowManager.js` | the active flag | The focus-mode dimming pass |
| `FilesDelivered` | `DesktopArea.js` | `{ AppId, Files, Handles }` | The apps that accept drops (File Operations, Archive & Extensions, Text Workbench, Encoding & Data, Editors & Launch, File Inspector, Image Studio) |
| `RestoreWindow` | `Dock.js` | `{ Id }` | `AppRegistry` (reopens the window behind the chip) |
| `ThemeChanged` | `ThemeEngine.js` | the applied theme id | `StatusFooter` (the theme chip) |
| `DockAutoHideChanged` | `SettingsDialog.js` | `{ Enabled }` | `Dock` (tucks or reveals) |
| `SettingsClosed` | `SettingsDialog.js` | `{}` | `Dock` (refreshes after a dock customization save) |
| `TutorialModeChanged` | `SettingsDialog.js` | `{ Enabled }` | `DesktopArea` (builds/tears down the hint bar) |
| `ReplayOutbox` | `Boot.js` | `{}` | The pre-paint settings replay pass |

```{mermaid}
flowchart LR
  WM[WindowManager] -->|WindowOpened / Closed / Minimized / Restored / WindowsChanged| Bus
  DA[DesktopArea] -->|FilesDelivered| Bus
  Dock -->|RestoreWindow| Bus
  TE[ThemeEngine] -->|ThemeChanged| Bus
  SD[SettingsDialog] -->|DockAutoHideChanged / SettingsClosed / TutorialModeChanged| Bus
  Boot[Boot.js] -->|ReplayOutbox| Bus
  Bus{{"Utils.Bus — On / Off / Emit"}}
  Bus --> DockSub[Dock: chips, auto-hide, customization refresh]
  Bus --> Footer[StatusFooter: window-count and theme chips]
  Bus --> Apps[The drop-receiving apps: FilesDelivered]
  Bus --> Registry[AppRegistry: session persistence, chip restore]
  Bus --> DesktopSub[DesktopArea: the tutorial bar]
```

One rule keeps the bus honest: a module never reaches into another module's DOM. The dock learns about a minimized window because `WindowManager` emitted `WindowMinimized`, not because it queried the window layer.

## The desktop bridge

The renderer gets exactly eight capabilities through `preload.js` — nothing else of Node is exposed:

| Channel | What it does |
| --- | --- |
| `GetPathForFile` | The real on-disk path through `webUtils` |
| `LaunchEditor` | A whitelisted editor spawn (`shell: false`) |
| `LaunchCustomCommand` | The user's saved custom profile (quote-aware tokenizer, `shell: false`) |
| `OpenTerminal` | CMD / PowerShell / Bash in the file's directory |
| `OpenDefaultAppsSettings` | The OS default-apps surface |
| `SetTimestamps` | fs.utimes for the metadata tool |
| `WindowControls` | The whitelisted window actions (state/ontop/float/minimize/hide/close) |
| `OnShellStateChanged` | The state push for the title bar's mirrors |

## The release pipeline

```{mermaid}
flowchart LR
  Tag[v* tag push] --> Verify[The full gate suite]
  Verify --> Draft[The checked draft release]
  Draft -->|dispatch on the tag| Matrix[The per-OS desktop matrix]
  Matrix --> Checksums[SHA-256 sidecars]
  Checksums --> Attach[Attach to the draft - never auto-publish]
  Attach --> Publish[The publish job - the ONLY publish]
```

The gate suite (`scripts/verify-suite.py`) runs the same checks locally and in CI: syntax, wiring, docs-vs-code counts, changelog structure, version agreement, links and hygiene.
