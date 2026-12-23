# Settings reference

:::{admonition} TL;DR
:class: tip
**Eight tabs, 38 rows plus the About card** — every row through one shared row primitive, a flat search that jumps and ring-highlights, live preview with a draft-until-save model, and the footer order **Reset To Defaults · Cancel · Save**. This page catalogs every row with its control shape and default.
:::

Open with `Ctrl+,`, the gear orb, or the palette. The rail is a vertical sidebar; on narrow screens it collapses to icons. The search box matches names **and** descriptions across every tab — the best match's tab opens, scrolls to the row and rings it for two seconds.

## General (7 rows)

| Setting | Control | Default | What it does |
| --- | --- | --- | --- |
| Show tooltips | Switch | **Off** | The hover hint cards on menus, orbs and tools stay muted until you opt in |
| Confirm destructive operations | Switch | **On** | Ask before deleting files permanently or clearing content |
| Reopen windows on launch | Switch | **On** | Restore the windows that were open when Floatam last closed |
| Auto-hide the dock | Switch | **Off** | Tuck the dock away when the pointer leaves it; a strip over its spot reveals it again |
| Focus one window at a time | Switch | **On** | On: opening an app closes the other tool windows and centers the new one. Off: every window stays open and new windows cascade apart |
| Tutorial mode | Switch | **Off** | A guide strip names the drop zones, the FSA requirements and the keyboard shortcuts |
| Copied path format | Select | **Windows** | Windows backslashes, POSIX forward slashes, or POSIX with escaped spaces |

## Appearance (3 rows)

| Setting | Control | Default | What it does |
| --- | --- | --- | --- |
| Interface theme | Named list (13 themes) | **Modern Minimal (Light)** | One row per theme with its name, a preview strip and a Light/Dark badge; applied live while you pick |
| Splash transparency | Slider 20–95% | **78%** | The desktop floating shell's glass tint — lower is more see-through, higher is more opaque |
| Typography family | Select (5 families) | **Modern** | The interface font family |

## Accessibility (8 rows)

| Setting | Control | Default | What it does |
| --- | --- | --- | --- |
| Text size | Slider 90–130% | 100% | Scales the whole interface text |
| High contrast mode | Switch | Off | Stronger borders and text contrast |
| Reduce motion | Switch | Off (follows the OS) | Freezes animations and transitions |
| Dyslexia-friendly font | Switch | Off | The hyperlegible stack with relaxed spacing |
| Color-blind-safe palette | Switch | Off | Swaps red/green status colors for blue/orange |
| Underline links | Switch | Off | Links stay underlined outside hover |
| Large click targets | Switch | Off | Raises every interactive element toward the 44 px minimum |
| Enhanced focus indicators | Switch | Off | Stronger focus rings for keyboard navigation |

## Voice (3 rows)

| Setting | Control | Default | What it does |
| --- | --- | --- | --- |
| Reading voice | Select (browser voices) | Browser default | The Read Aloud voice |
| Reading speed | Slider 0.5–2× | 1× | How fast Read Aloud speaks |
| Test the voice | Button | — | Speaks a sample; the button flips to **Stop sample** while it plays |

## Data (6 rows)

| Setting | Control | Default | What it does |
| --- | --- | --- | --- |
| Where settings live | Status chip | — | "Stored locally" (or "Session only" when storage is blocked) |
| Export settings backup | Button | — | Downloads every Floatam setting as JSON |
| Import settings backup | Button | — | Restores from a Floatam export file |
| In-place edit audit log | Readout | — | Every rename, move and deletion performed in place, kept locally (500 most recent) |
| Export the audit log | Button | — | Downloads the local edit trail as JSON |
| Reset to defaults | Danger button | — | Erases every setting on this device (asks first) |

## Privacy (3 rows)

| Setting | Control | Default | What it does |
| --- | --- | --- | --- |
| Secure workspace (wipe data on exit) | Switch | **Off** | When on, closing the app clears every local trace: settings storage, caches, cookies and the console history |
| Local companion (in-place saves on Firefox / Safari) | Text + connect | — | Run scripts/companion-server.py (Python, no dependencies), paste the connection line it prints, and the browser build gains real in-place file writes inside that folder |
| Measurement and analytics | Switch | **Off** | The public website build loads a consent-gated Google Tag Manager container (after an explicit grant, and never on localhost, file:// or inside the desktop app); the app build never loads it |

## Desktop (8 rows)

| Setting | Control | Default | What it does |
| --- | --- | --- | --- |
| Window style | Select | **Standard (framed)** | Standard: a framed, maximizable window. Floating splash: the transparent always-on-top shell |
| Check for updates on launch | Switch | **Off** | One GitHub releases query at startup when on (the sandboxed mode refuses it) |
| Check for updates now | Button | — | One request to the GitHub releases API; the answer names the newest version |
| Global show hotkey | Hotkey capture | **Ctrl+Alt+Shift+F** | The OS-level chord that reveals Floatam from anywhere |
| Portable data directory | Readout | — | Launch with `--data-dir=<path>` (or `FLOATAM_DATA_DIR`) to keep settings beside the executable |
| Tool usage heatmap | Readout | — | Every tool launch counted locally (nothing leaves the device); the bars rank the most-used tools |
| LAN file sharing | Text + toggle | Off | Serve one folder to every device on the local network (token-guarded, auto-incremented port) |
| Sandboxed execution mode | Switch | **Off** | Restrict the shell to ONE chosen folder — every file-touching bridge refuses anything outside it |

## About (the card)

The logo, the version (read from the code's own inventory — the tool count is computed, never hardcoded), the author and the license.

## Where the settings live

| Family | Store | Persisted |
| --- | --- | --- |
| Every dialog row | `localStorage` under the `FloatamV1:` prefix | On Save |
| Favorite folders | IndexedDB (handles cannot fit localStorage) | Immediately |
| Dock position / orb config / window bounds | `localStorage` | Immediately |
| The theme | `localStorage`, applied pre-paint by `Core/Boot.js` | On Save (previews live) |

## The tooltips default

The suite ships with hover hints **muted** — the menus, orbs and tools stay quiet until you turn them on. The switch previews live; the same state applies before first paint on the next launch. Turning them on never double-renders: the styled layer replaces the native `title` attribute entirely.
