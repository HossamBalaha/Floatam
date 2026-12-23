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
    subgraph Modules["The core modules (17)"]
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
| `ThemeEngine.js` | The 11-theme + 5-typography registries |
| `AccessibilitySuite.js` | The accessibility switches and their appliers |
| `ToastSystem.js` / `ProgressState.js` | The non-blocking notifications and the tracked progress cards |
| `FileBridge.js` | Every file operation: FSA handles, drops, in-place writes, remembered folders, the desktop bridge probes |
| `ZipEngine.js` | The from-scratch ZIP engine (deflate/inflate/CRC) |
| `ArchiveEngine.js` | TAR, GZIP, split archives, AES-256 ZIPs (WebCrypto) |
| `MenuSystem.js` | The menubar, the context menus, the popovers — one positioning/clamping engine |
| `WindowManager.js` | The floating windows: drag, resize, minimize-to-dock, maximize, **snap presets**, focus, persistence |
| `DesktopArea.js` | The wallpaper, the global drop router (never-stranded overlay), the desktop menu |
| `Dock.js` | The draggable dock: fans, chips, **auto-hide, custom orbs, per-orb menus** |
| `CommandPalette.js` | The Ctrl+K fuzzy palette |
| `SettingsDialog.js` | The settings surface (vertical rail, flat search, one row primitive, draft-until-save) |
| `StatusFooter.js` / `ShellBar.js` | The status chips; the desktop shell's title bar |
| `AppKit.js` | The shared builders (tray, tool grid, output panel, confirm) + the Read/Stop voice toggle |
| `AppRegistry.js` | The registry and the bootstrap (shortcuts, compact mode, session restore) |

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
