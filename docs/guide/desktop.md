# The desktop app

:::{admonition} TL;DR
:class: tip
The optional Electron shell turns the suite into a **transparent, frameless, always-on-top splash** floating over your desktop — with a real title bar, tray, compact mini-panel mode (Ctrl+Alt+F), editor/terminal launches, timestamps and `floatam://` deep links. Both flavors exist for every OS: portable and installer.
:::

## What the shell adds

| Capability | Detail |
| --- | --- |
| **The transparent splash** | `transparent: true`, frameless, always-on-top at the screen-saver level — the glass panel *is* the window |
| **The shell title bar** | Built by the suite (`Core/ShellBar.js`): the brand (click = About), a plain drag strip (the ONLY `-webkit-app-region: drag` surface in the app, so every other pixel keeps its real mouse events), and a caption cluster: pin, compact, minimize, close |
| **Compact splash** | Ctrl+Alt+F, the caption button or the tray shrink to the dock-focused 480×680 mini panel; open windows park themselves on the dock and come back when you leave compact; the whole UI ratio-scales itself below 760 px |
| **Window state** | Bounds persist to `UserData/WindowState.json` with sanity clamps (480×320 … 16384, off-screen placements dropped, first launch centered at a comfortable 1560×980, debounced 800 ms saves) |
| **Single instance** | A second launch forwards to the running window; `--floating` toggles compact in the running instance; a `floatam://open?app=…&tool=…` link deep-links into any tool |
| **Tray** | 16-px icon, mode-aware tooltip; click = show; menu = Show / Always on Top / Compact / Minimize to Tray / Quit |
| **Editor launches** | VS Code, Notepad++, Sublime, Vim, IntelliJ — plus your custom profiles — spawned with `shell: false` on the real on-disk path |
| **Terminal here** | CMD / PowerShell / Bash opened in the tray file's parent directory |
| **Timestamps** | The Batch Metadata Modifier sets modified + accessed times through the bridge (the OS protects creation time) |
| **Deep links** | `floatam://open?app=FileOps&tool=SecureShredder` opens the suite straight at that tool — registered per-user by the installer and at install time by the deb postinst |
| **Security posture** | `contextIsolation: true`, `nodeIntegration: false`, `devTools: false`, in-page navigation locked to the local bundle, only http/https/mailto handed to the OS browser, an eight-channel whitelisted IPC bridge |

## Run it from source

```{code-block} bash
npm install      # the two devDependencies: Electron + electron-builder
npm start        # the transparent splash
npm run start:floating   # boots straight into the compact mini panel
```

## Build the binaries

The chain mirrors the reference application exactly (the one-liner the docs ship is the **full** chain — every step is load-bearing; skipping one produces exactly the "no icon / no artifacts" symptoms below):

```{code-block} bash
npm install            # once per checkout: the two devDependencies (Electron + electron-builder)
python scripts/gen-favicons.py && npm run build && node scripts/clean-dist-desktop.mjs && node scripts/dereference-standalone.js && npx electron-builder --win --publish never
```

Or the same chain through the npm scripts: `npm run desktop:build && npm run dist:win` (Bun users: `npm run desktop:build:bun && bunx electron-builder --win --publish never`).

| Step | What it does | What breaks without it |
| --- | --- | --- |
| `gen-favicons.py` | One `Assets/logo.svg` → the whole icon suite (web favicon.ico, desktop icon.ico at 256 px, transparent splash logo) | The packager finds no `Assets/icon.ico` and falls back to Electron's generic icon |
| `npm install` | The once-per-checkout step: fetches the two devDependencies the packager reads | `electron-builder: command not found`; nothing builds at all |
| `npm run build` | Validates the tree (every JS parses, the wiring is complete, the tool count matches the docs) | A broken tree ships silently |
| `clean-dist-desktop.mjs` | Sweeps the output folder **before** packaging | The classic failure: a held-open `Setup.exe` from a manual run makes NSIS fail **after** the slow build — the run "finishes" with no portable/Setup artifacts |
| `dereference-standalone.js` | Replaces any symlink with a real copy (the packager does not follow links) | On a checkout with symlinks the bundle ships broken files |
| `electron-builder --<os>` | Builds the portable + installer flavors with the embedded icon | — |

### The three "it built nothing" symptoms

| Symptom | The cause | The fix |
| --- | --- | --- |
| **No portable `.exe` / no `Setup.exe` in `dist-desktop/`** | A stale or held-open `dist-desktop/` (a manual run's installer still open, an Explorer window inside the folder) — NSIS fails at the very end, after the long build, and the folder keeps only the half-written leftovers | Close anything holding the folder, then run the full chain **with** `clean-dist-desktop.mjs` — or just `npm run desktop:build && npm run dist:win`, which sweeps automatically |
| **The executable carries the generic Electron icon** | The build ran before `gen-favicons.py` ever produced `Assets/icon.ico`, or the packager could not find it | Run `python scripts/gen-favicons.py` first (the chain's first step); a hand-built executable that still misses it can be patched after the fact: `python scripts/embed-icon.py` (the documented rcedit path) |
| **The download shows a generic icon while it downloads (the browser's own placeholder)** | Browser behavior, not a packaging defect: the browser has not read the file's bytes yet | Nothing to fix — the real embedded icon appears on completion; verify integrity with the SHA-256 checksum instead ([the icon-phase table](download.md)) |

CI runs the same chain per OS through [the release pipeline](https://github.com/HossamBalaha/Floatam/blob/main/.github/workflows/release-desktop.yml) — never from this machine only.

## Honest limits

- **The binaries are not code-signed** — OS warnings are expected; releases carry SHA-256 checksums.
- **Transparent windows cannot maximize** (an Electron platform limit); the splash resizes freely instead, and the compact mini panel covers the "small always-visible" need.
- **Console editors** (`vim`, `nvim`) on Windows open in their own console window — a consequence of `shell: false`, which is deliberate.
- **The browser build cannot** launch editors/terminals or set timestamps — those tools print the exact command to run instead of pretending.


## The window styles and the shell features

| Feature | Where | Detail |
| --- | --- | --- |
| Standard framed window | default | Native drag, maximize on first launch, remembered bounds and monitor |
| Floating splash | tray, settings, `--floating` | Transparent, frameless, always-on-top glass with the shell title bar |
| Opaque maximize fallback | automatic | A maximize request inside the splash switches to the framed window |
| Integrated console | `Ctrl+` + backquote, tray | One command at a time, streamed output, a Stop control, an exit line — plus Up/Down history that survives restarts |
| Interactive TTY | the console's second tab | vim, top and friends inside a real pseudo-terminal: node-pty when installed (live resize), the `script -qfc` fallback on Linux/macOS, an honest Windows refusal without node-pty |
| LAN file sharing | Settings, Desktop | One folder served to the local network: token-guarded, auto-incremented port, uploads accepted, no internet round trip |
| Sandboxed execution | Settings, Desktop | ONE chosen folder for every file bridge; the update check and the LAN share refuse while sandboxed |
| Secure workspace | Settings, Privacy | Wipes the session storage, caches and the console history at exit |
| Global hotkeys | the user-data folder | The show chord (default `Ctrl+Alt+Shift+F`) plus up to four tool chords |
| Update check | Settings, Desktop | OFF by default; one GitHub releases query when used |
| Portable data | `--data-dir=<path>` | The settings root moves beside the executable |

