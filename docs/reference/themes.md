# Themes and typography

:::{admonition} TL;DR
:class: tip
13 interface themes (5 light, 8 dark) and 5 typography families, all applied **before first paint** (no flash of wrong theme), all live-previewed in the settings dialog. The theme quick-toggle in the dock flips light↔dark instantly. Every id and mode below is read verbatim from the registries in `Core/ThemeEngine.js`.
:::

## The interface themes

The one registry lives in `Core/ThemeEngine.js` (`ThemeEngine.Registry`); the settings picker, the dock toggle and this page all read the same list. The CSS token layer in `Assets/Floatam.css` implements each entry as a matching `[data-theme]` block — thirteen blocks, one per registry entry. The ids are the values stored in settings and validated at boot.

| Theme | Id | Light/Dark | Swatch (background, accent) |
| --- | --- | --- | --- |
| Modern Minimal (Light) | `ModernLight` | Light | `#f4f6fa`, `#0d9488` |
| Modern Minimal (Dark) | `ModernDark` | Dark | `#0b1220`, `#2dd4bf` |
| Cyberpunk | `Cyberpunk` | Dark | `#0a0a14`, `#ff2fb3` |
| Matrix | `Matrix` | Dark | `#000800`, `#22ff55` |
| Retro Arcade | `RetroArcade` | Light | `#f5ecd7`, `#e2571e` |
| Solarized Light | `SolarizedLight` | Light | `#fdf6e3`, `#268bd2` |
| Solarized Dark | `SolarizedDark` | Dark | `#002b36`, `#2aa198` |
| Monokai | `Monokai` | Dark | `#272822`, `#f92672` |
| GitHub Dark | `GitHubDark` | Dark | `#0d1117`, `#58a6ff` |
| Tritanopia-safe (Light) | `TritanopiaSafe` | Light | `#f6f3ed`, `#b45309` |
| High Contrast (Light) | `HighContrastLight` | Light | `#ffffff`, `#000000` |
| High Contrast (Dark) | `HighContrastDark` | Dark | `#000000`, `#ffffff` |
| OLED Pure Black | `OledBlack` | Dark | `#000000`, `#00e5a0` |

The count: 13 themes — 5 light and 8 dark. `ModernLight` is the default; an unknown or corrupted stored id falls back to it rather than rendering an unthemed interface. The OLED entry exists to save power on OLED panels (pure `#000000` surfaces); its registry hint reads "Pure #000000 surfaces save OLED power".

### What each entry carries

| Registry field | Meaning |
| --- | --- |
| `Id` | The stored/applied value — written to `document.documentElement.dataset.theme` and validated against the registry on every apply |
| `Label` | The visible name — shown in the settings rows, the palette and the tooltips |
| `Mode` | `Light` or `Dark` — drives the Light/Dark badge in the settings rows, `IsDark()` and the quick-toggle's direction |
| `Swatch` | The two colors (background, accent) the settings preview strip renders as background-accent-accent stops |

### The light↔dark quick-toggle

The dock's moon/sun orb, the desktop menu's "Toggle Light / Dark" item and the palette's "Toggle Light / Dark Theme" command all call `ThemeEngine.ToggleLightDark()`. The pairing rule, read from the code:

| Current theme | Where the toggle lands |
| --- | --- |
| A theme with a real registry pair — Modern, Solarized, High Contrast (their ids differ only by `Light`/`Dark`) | The paired theme (the id is flipped with `replaceAll`, so an id carrying the word twice still pairs correctly) |
| An unpaired theme — Cyberpunk, Matrix, Retro Arcade, Monokai, GitHub Dark, Tritanopia-safe, OLED Pure Black | The Modern default of the opposite mode (a dark unpaired theme flips to `ModernLight`, a light one to `ModernDark`) — never a silent re-apply of itself |

The toggle applies the target and persists it immediately (the theme family is instant-apply, not draft-until-save).

## The typography families

Five families, applied through `document.documentElement.dataset.typography` with one CSS font-stack block each in `Assets/Floatam.css`. `Modern` is the default; unknown ids fall back to it.

| Family | Id | Hint (verbatim from the registry) |
| --- | --- | --- |
| Modern | `Modern` | System sans stack |
| Retro | `Retro` | Terminal mono stack |
| Playful | `Playful` | Rounded stack |
| Elegant | `Elegant` | Serif stack |
| Mono | `Mono` | Code mono stack |

## How a theme applies

```{mermaid}
flowchart LR
  Boot[Boot.js - before first paint] -->|validates the stored id| Attr[data-theme on the html element]
  Attr --> CSS[The matching data-theme token block]
  Pick[Pick a theme in settings] -->|live preview on click| Apply[ThemeEngine.ApplyTheme]
  Apply -->|emits ThemeChanged| Attr
  Save[Save in settings] --> Persist[ThemeEngine.Persist - the whole Appearance block in one storage key]
  Toggle[The dock quick-toggle] --> Apply
```

The saved theme, typography and every accessibility switch are applied by `Core/Boot.js` before the stylesheet paints — the stored id is validated against an inline list (a stale id from an old import falls back to `ModernLight`), so there is no flash of wrong theme and no unthemed first frame. A theme picked in the settings dialog previews live on the click and saves as a draft with the rest of the appearance block until **Save**.

The dyslexia-friendly switch (in the accessibility tab) swaps to a hyperlegible stack with relaxed spacing on top of any theme.
