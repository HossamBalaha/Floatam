# Keyboard shortcuts

:::{admonition} TL;DR
:class: tip
`Ctrl+K` opens the palette, `Ctrl+,` the settings, `Alt+1…9` the dock apps, `Ctrl+Alt+Arrows` snap the focused window, `Ctrl+Alt+Home` frees it, `Ctrl+Alt+F` toggles the compact/floating splash (desktop), and `Ctrl+` + backquote toggles the integrated console panel (desktop). Every menu closes three ways and refocuses its trigger. Every shortcut below is wired in `Core/AppRegistry.js` (the document-level handler) or in the module that owns the surface, and this page is verified against that code.
:::

## Where each shortcut lives

The global chords are registered in one document-level `keydown` listener in `Core/AppRegistry.js` (the `Bootstrap` function wires it). The per-surface keys live in the module that builds the surface: window keys in `Core/WindowManager.js`, dock keys in `Core/Dock.js`, menu keys in `Core/MenuSystem.js`, palette keys in `Core/CommandPalette.js`, settings keys in `Core/SettingsDialog.js`, console keys in `Core/ConsolePanel.js`. The desktop-only chords (`Ctrl+Alt+F`, `Ctrl+Alt+Shift+F`) are registered by the Electron main process in `electron-main.js` through `globalShortcut`.

| Handler location | Scope | Shortcuts it owns |
| --- | --- | --- |
| `Core/AppRegistry.js` (`document` keydown) | Every page | `Ctrl+K`, `Ctrl+,`, `Alt+1…9`, `` Ctrl+` ``, `Ctrl+Alt+Arrows`, `Ctrl+Alt+Home` |
| `Core/WindowManager.js` | The focused window | Resize-handle arrows, title-bar double-click, the snap cycle button |
| `Core/Dock.js` | The dock | `ArrowUp` on an orb, grip arrows, grip double-click, fan grid arrows |
| `Core/MenuSystem.js` | Open menus | `Escape`, `Tab`, arrows, `Home`/`End`, trigger walking |
| `Core/CommandPalette.js` | The palette | `Escape`, arrows, `Enter`, `Tab`/`Shift+Tab` trap |
| `Core/SettingsDialog.js` | The dialog | `Escape`, `Enter` in the search box |
| `Core/AppKit.js` | Confirm dialogs | `Escape`, the `Tab` trap |
| `Core/ConsolePanel.js` | The console drawer | `Enter`, `ArrowUp`/`ArrowDown` history |
| `electron-main.js` (`globalShortcut`) | The whole OS (desktop) | `Ctrl+Alt+F`, `Ctrl+Alt+Shift+F`, up to four user-defined tool chords |

## Global

| Shortcut | Action | Where | Code anchor |
| --- | --- | --- | --- |
| `Ctrl+K` / `Cmd+K` | Command palette (a second press closes it; a pending confirm dialog blocks the open) | Everywhere | `AppRegistry.js`, keydown handler |
| `Ctrl+,` / `Cmd+,` | Settings dialog | Everywhere | `AppRegistry.js`, keydown handler |
| `Alt+1` … `Alt+9` | Open the nth app that carries tools, in dock order (matched on the physical key code `Digit1`…`Digit9`, so macOS layouts — where Alt+1 produces "¡" in `event.key` — keep the shortcut; the index is ignored when no app sits there) | Everywhere | `AppRegistry.js`, keydown handler |
| `Ctrl+Alt+←` | Snap the focused window to the left half | Web + desktop | `AppRegistry.js` → `Windows.Snap("Left")` |
| `Ctrl+Alt+→` | Snap to the right half | Web + desktop | `AppRegistry.js` → `Windows.Snap("Right")` |
| `Ctrl+Alt+↑` | Snap to the top half | Web + desktop | `AppRegistry.js` → `Windows.Snap("Top")` |
| `Ctrl+Alt+↓` | Snap to the bottom half | Web + desktop | `AppRegistry.js` → `Windows.Snap("Bottom")` |
| `Ctrl+Alt+Home` | Free the snapped window back to its position | Web + desktop | `AppRegistry.js` → `Windows.Snap("Free")` |
| `` Ctrl+` `` | Integrated console panel (the panel builds only when the desktop bridge exposes `RunConsoleCommand`; on the web the toggle is a guarded no-op) | Desktop | `AppRegistry.js` → `Console.Toggle()` |
| `Ctrl+Alt+F` | Compact / floating splash toggle — inside the floating splash it toggles the compact mini panel, inside the framed window it switches into the splash | Desktop | `electron-main.js`, `globalShortcut.register("CommandOrControl+Alt+F")` |
| `Ctrl+Alt+Shift+F` | Show Floatam (a global chord that works while another app is focused; configurable in Settings, Desktop — the default is used when no hotkey file exists) | Desktop | `electron-main.js`, `RegisterGlobalHotkeys` |

The arrow/Home snapping group matches on the physical `event.code`, so keyboard layouts that remap the arrow keys keep the shortcut. The modifier guard is `ctrlKey && altKey && !shiftKey` — a riding `Shift` cancels the snap rather than mirroring it.

### The dock order behind Alt+1…9

`Alt+N` indexes the apps that carry tools, in registration order — the same sequence the dock shows before any customization. The registration order is the script order in `index.html`:

| Index | App id | Window title |
| --- | --- | --- |
| `Alt+1` | `FileOps` | File Operations |
| `Alt+2` | `Archive` | Archive & Extensions |
| `Alt+3` | `TextFormat` | Text Workbench |
| `Alt+4` | `TextEncode` | Encoding & Data |
| `Alt+5` | `VSCode` | Editors & Launch |
| `Alt+6` | `FileInfo` | File Inspector |
| `Alt+7` | `ImageMedia` | Image Studio |
| `Alt+8` | `DevTools` | Developer Toolbox |
| `Alt+9` | `DevKit` | Developer Toolbox II |

The index list comes from `ListApps()` filtered to apps with tools, which is why the numbering runs to nine: the suite registers fifteen apps, all fifteen carry tools, and the digit guard `/^Digit[1-9]$/` caps the chord at the ninth. Dock customization (reordering, hiding) changes the visual dock, not this index — the handler reads the registry, not the dock layout.

## Windows

| Input | Action | Code anchor |
| --- | --- | --- |
| Drag the title bar | Move (a maximized window restores under the cursor: the grab point carries over proportionally, so the title bar stays under the pointer instead of teleporting) | `WindowManager.js`, title-bar `pointerdown` |
| Double-click the title bar | Maximize / restore (clicks on buttons and the menu bar are excluded) | `WindowManager.js`, title-bar `dblclick` |
| Focus the resize handle + `←` `→` `↑` `↓` | Resize: 16 px steps, `Shift` = 64 px steps; a maximized window ignores the nudges and growth clamps at the viewport edge | `WindowManager.js`, resize-handle `keydown` |
| The snap button in the title bar | Cycle: left half → right half → top half → bottom half → free (wraps back to left; a manual drag resets the cycle to its start) | `WindowManager.js`, `SnapCycle` |

## The dock

| Input | Action | Code anchor |
| --- | --- | --- |
| `ArrowUp` on an orb | Open the orb's fan immediately (the keyboard path; the hover path opens the same fan after the hover delay) | `Dock.js`, orb `keydown` |
| Arrows inside an open fan | Walk the fan items: `→`/`↓` step forward, `←`/`↑` step backward, both with wraparound; `Home`/`End` jump to the first/last item; `Enter` and `Space` activate (the buttons' native behavior) | `Dock.js`, `WireFanGridKeyboard` |
| Focus the grip + arrows | Nudge the dock 10 px; `Shift` = 40 px steps; the nudge clamps at the work-area edges and persists immediately | `Dock.js`, grip `keydown` |
| Double-click the grip | Reset the dock to bottom-center | `Dock.js`, grip `dblclick` |

## Menus and dialogs

| Input | Action | Code anchor |
| --- | --- | --- |
| `Escape` | Close any open menu and refocus its trigger — the key stops propagating so a dialog underneath never closes on the same press | `MenuSystem.js`, document `keydown` |
| `Tab` while a menu is open | Close the menu without moving focus (menus are not tab stops; the browser keeps the tab) | `MenuSystem.js`, document `keydown` |
| `←` `→` on a menu trigger | Walk the menu triggers while a menu is open, opening the sibling's menu (hover-switch semantics for the keyboard, with wraparound) | `MenuSystem.js`, trigger `keydown` |
| `↓` / `Enter` / `Space` on a menu trigger | Open the menu with its first item focused | `MenuSystem.js`, trigger `keydown` |
| `↑` `↓` | Walk the items of an open menu (or its open submenu), with wraparound | `MenuSystem.js`, document `keydown` |
| `Home` / `End` | Jump to the first / last item of an open menu | `MenuSystem.js`, document `keydown` |
| `→` on an item with a submenu | Open the submenu and focus its first enabled row; `←` inside the submenu drops it and returns focus to the parent row | `MenuSystem.js`, row `keydown` + document `keydown` |
| `Escape` | Close the palette and refocus its invoker; close the settings dialog like Cancel; settle a confirm dialog negatively — each layer stops the key so only that layer closes | `CommandPalette.js`, `SettingsDialog.js`, `AppKit.js` |
| `Enter` in the settings search | Score every indexed row (label + description, fuzzy) and focus the best match's first control | `SettingsDialog.js`, search `keydown` |

The three-way close on every menu: the `Escape` key with focus restoration, one outside click, and a visible affordance. A window losing focus (switching apps, `Alt+Tab`) also closes any open menu — a menu left open under another window is a stale pointer trap.

## The command palette keys

| Input | Action |
| --- | --- |
| Type | Fuzzy-search every app, every tool and the shell actions; the first row highlights on every keystroke |
| `↓` from the input | Move into the list (first row highlighted and focused) |
| `↑` from the input | Highlight and focus the last row |
| `Enter` | Activate the highlighted row, or the first row when none is highlighted |
| `↑` `↓` between rows | Walk the rows; the last row hands focus back to the input and the first row receives it from there |
| `Home` / `End` | Jump to the first / last row, highlight following focus |
| `Tab` / `Shift+Tab` | Stay inside the modal: forward cycles input → first row, backward cycles to the last row (the focus never escapes to the dock or footer behind the overlay) |
| `Space` / `Enter` on a row | Activate that row |

## The console drawer keys (desktop)

| Input | Action |
| --- | --- |
| `` Ctrl+` `` | Toggle the drawer (the tray item and its close button share the same path) |
| `Enter` | Run the typed command |
| `ArrowUp` / `ArrowDown` | Walk the persisted command history backward / forward (the history survives shell restarts, capped at the most recent 500 entries) |
| Terminal keys in the TTY tab | Enter, Backspace, Tab, Escape, the four arrows, Home, End, Delete, PageUp and PageDown translate to their terminal control sequences; `Ctrl+A`…`Ctrl+Z` send the matching control codes; every handled key is consumed so the page never reacts (no scrolling, no shortcuts) |

## The global hotkey config (desktop)

The show chord and up to four tool chords live in a hotkey file in the user-data folder; `ReadHotkeyConfig()` reads it and `RegisterGlobalHotkeys()` registers each entry through Electron's `globalShortcut`, recording a per-chord verdict.

| Chord | Default | What it does |
| --- | --- | --- |
| The show chord | `Ctrl+Alt+Shift+F` | Show the Floatam window from anywhere (the value in the hotkey file wins when present) |
| Tool chords 1–4 | none (user-defined) | Deep-link into a chosen tool through `floatam://open?app=…&tool=…` — a valid entry needs an `Accelerator`, an `AppId` and a `ToolId`; unusable entries are skipped, never fatal |
| The float chord | `Ctrl+Alt+F` (not configurable) | Mode-aware: compact toggle inside the floating splash, switch into the splash inside the framed window |
