# Getting started

:::{admonition} TL;DR
:class: tip
Open <https://hossambalaha.github.io/Floatam/> and start dragging. To keep a local copy: download the repository and open `index.html` — it runs from `file://` too. For a real desktop app (taskbar icon, always-on-top splash, editor launches), take a [desktop build](guide/desktop.md).
:::

## The three ways to run Floatam

| Way | What you do | What you get |
| --- | --- | --- |
| **The live app** | Open the GitHub Pages URL | The full suite, installable as a PWA, updates with the site |
| **A local folder** | Download/clone the repo, open `index.html` | A fully offline copy that runs from `file://` (no server, no install) |
| **The desktop app** | Download a [release build](guide/download.md) | A transparent always-on-top splash, tray, editor/terminal launches |

Every way runs the same code — the same 122 tools, the same themes, the same settings — because the web app *is* the product and the desktop shell only wraps it.

### Which flavor should I pick

```{mermaid}
flowchart TB
  Start[How do you want to run Floatam?] --> Q1{"Install nothing,<br/>always the latest version?"}
  Q1 -- yes --> Web[The live app<br/>open the URL, install it as a PWA if you like]
  Q1 -- no --> Q2{"Work offline or behind<br/>a restricted network?"}
  Q2 -- yes --> Local[A local folder<br/>clone the repo, open index.html from file://]
  Q2 -- no --> Q3{"Need editor launches, a tray,<br/>the always-on-top splash,<br/>terminal-here or timestamps?"}
  Q3 -- yes --> Desktop[The desktop app<br/>take a release build]
  Q3 -- no --> Web
  Web -.->|same 122 tools, same settings| Same[One codebase]
  Local -.-> Same
  Desktop -.-> Same
```

The three ways differ only in what the host gives them, and the code is honest about each gap: the service worker registers on http/https only (so the local folder has no offline cache — it is already local), the PWA install button appears only when the browser offers an install prompt, and the desktop-only capabilities (editor and terminal launches, timestamps, the console drawer, the TTY) refuse with an explanation on the web build instead of pretending to work.

## The first two minutes

```{mermaid}
flowchart LR
  A[Open Floatam] --> B[Hover a dock orb]
  B --> C[The tools fan out]
  C --> D[Click one - the app opens]
  D --> E[Drop files anywhere]
  E --> F[Run the tool]
```

1. **Hover a dock orb** — the orb's tools cascade out above it; click one to jump straight to it.
2. **Drop files anywhere on the desktop** — Floatam routes them to the right app by extension. Dropping onto an open window loads them into that app's tray.
3. **Right-click anything** — the desktop, the dock, a window, its title bar, even a file chip in a tray: each surface serves its own themed menu.
4. **Press Ctrl+K** — the command palette searches every app, every tool and every shell action.

## Loading files

| How | Notes |
| --- | --- |
| **Drag and drop** | Keeps the file handle in Chromium-based browsers — in-place edits, real moves and deletes work |
| **The tray's picker** | Same handles when the File System Access API is available |
| **Paste text** | The Text Workbench and Encoding & Data apps take pasted text directly |

:::{note}
Firefox and Safari do not expose the File System Access API. Floatam still works there — every write falls back to a save picker or a download, and the app says so instead of pretending.
:::

## Keyboard shortcuts

| Shortcut | Action |
| --- | --- |
| `Ctrl+K` | Command palette |
| `Ctrl+,` | Settings |
| `Alt+1` … `Alt+9` | Open the nth dock app |
| `Ctrl+Alt+←` / `→` / `↑` / `↓` | Snap the focused window to a half screen |
| `Ctrl+Alt+Home` | Free the snapped window |
| `` Ctrl+` `` | Integrated console panel (desktop build) |
| `Ctrl+Alt+F` | Compact splash (desktop build) |

The complete list — including per-surface context menus and the resize handles — lives in [the shortcuts reference](reference/shortcuts.md).

## Settings

Open settings with **Ctrl+,** or the gear orb. The dialog is a vertical rail with a flat search box: type any word and the right tab opens, scrolls to the row and rings it. Every switch previews live and saves as a draft until you press **Save**.

The full catalog — every tab, every row, every default — is [the settings reference](reference/settings-reference.md).

## Installing as an app

The live app is a PWA: the install button in the status footer (or your browser's install action) adds Floatam to your desktop/taskbar with its own icon and window, offline included through the version-stamped service worker.
