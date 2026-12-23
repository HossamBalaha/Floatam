# Menu reference

:::{admonition} TL;DR
:class: tip
Every menu surface in the product, in tables: three menu-bar menus per app window, six context menus (the desktop, the dock, the window title bar, the window body, the status bar, the file chips), the dock fans and the command palette. Labels are verbatim from the code.
:::

Every app window carries the same three-menu bar (**File**, **Tools**, **Help**) — the File menu differs per app by its tray semantics; the Tools menu lists that app's tools as deep links; Help carries About.

```{mermaid}
flowchart LR
  Bar[The menu bar] --> F[File - tray actions]
  Bar --> T[Tools - the app's tools as deep links]
  Bar --> H[Help - About]
  Orb[A dock orb] --> Fan[The hover fan - every tool cascades]
  Right[Right-click] --> D[Desktop menu]
  Right --> K[Dock menu]
  Right --> W[Window menus]
  Right --> C[File chip quick actions]
```

## The File menu (per app)

| App | Items |
| --- | --- |
| File Operations | Pick Files… · Clear Tray · Forget Favorite Folders |
| Archive & Extensions | Pick Files… · Clear Tray |
| Text Workbench | Open Text File… · Save · Clear Tray |
| Encoding & Data | Open File… · Save Back · Clear Editor |
| Editors & Launch | Pick File… · Clear Tray |
| File Inspector | Pick Files… · Clear Tray |
| Image Studio | Pick Image… · Clear Tray |

## The Tools menu

Every app's Tools menu lists that app's tools verbatim (15, 11, 15, 14, 9, 8, 9, 6, 10, 5, 10, 7, 1, 1 and 1 respectively — the same inventories as the per-app pages). Each item deep-links: the app opens and the tool card flashes.

## The context menus

### The desktop (right-click the wallpaper)

| Item | Shortcut | Action |
| --- | --- | --- |
| Open Command Palette | `Ctrl+K` | The palette |
| Arrange Windows (Cascade) | — | Cascades every open window |
| Minimize All Windows | — | Parks them all on the dock |
| Close All Windows | — | Closes every window (guarded per window) |
| Toggle Light / Dark | — | The theme quick-flip |
| Settings | `Ctrl+,` | The settings dialog |
| About Floatam | — | The About window |

### The dock (right-click the toolbar)

| Item | Action |
| --- | --- |
| All Apps | The all-apps popover |
| Command Palette | `Ctrl+K` |
| **Customize Dock…** | The reorder/hide/custom-orb editor |
| ☑ Auto-Hide Dock | Tucks the dock away; a strip over its spot reveals it |
| Toggle Light / Dark | The theme flip |
| Settings | The dialog |
| Reset Dock Position | Back to bottom-center |
| About Floatam | The About window |

### A window title bar (right-click it)

| Item | Shortcut | Action |
| --- | --- | --- |
| Minimize / Restore Size / Maximize | `Dbl-click` | The window states |
| Snap Left / Right / Top / Bottom | `Ctrl+Alt+Arrows` | The half-screen presets |
| Free Position | `Ctrl+Alt+Home` | Unsnaps |
| Always on Top | — | Desktop build |
| Close | — | Closes the window |

### A window body (right-click the content)

The window's own tools as deep links plus its window-state actions — identical to the title-bar menu plus the tool list.

### A file chip (right-click it)

The header names the file, then **the five most probable tools for that file type** (the ranking table lives in [file-types](file-types.md)).

### The status bar (right-click it)

Palette, arrange and theme actions — the same set as the desktop menu, minus the window sweeps.

## The dock fans

Hover any orb and its tools cascade out (staggered animation, keyboard-reachable with `ArrowUp` on the orb). Custom orbs fan their own saved tool set. Clicking a fan item deep-links into that tool.

## The command palette

`Ctrl+K` opens the fuzzy palette over every app, every tool and the shell actions (arrange, themes, settings, about), with a recents section. Every row carries its icon, label and hint.
