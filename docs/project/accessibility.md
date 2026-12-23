# Accessibility

:::{admonition} TL;DR
:class: tip
Eight accessibility switches applied **before first paint** and stacking freely: text scaling, high contrast, reduced motion (honoring the OS preference), a dyslexia-friendly stack, a color-blind-safe palette, underlined links, large click targets and enhanced focus. Every popup closes three ways and refocuses its trigger.
:::

## The switches

| Switch | Effect | Default |
| --- | --- | --- |
| Text size | 90–130% scaling of the whole interface | 100% |
| High contrast | Stronger borders and text contrast | Off |
| Reduce motion | Animations and transitions frozen | Off (follows the OS) |
| Dyslexia-friendly | The hyperlegible stack, relaxed spacing | Off |
| Color-blind-safe | Red/green status colors become blue/orange | Off |
| Underline links | Links stay underlined | Off |
| Large click targets | Interactive elements toward the 44 px minimum | Off |
| Enhanced focus | Stronger keyboard focus rings | Off |

All eight apply before the first paint (`Core/Boot.js` reads them from storage synchronously) — a reduced-motion user never sees an animated flash.

## Keyboard and screen readers

| Surface | Guarantee |
| --- | --- |
| Menus | `←`/`→` walk triggers, `↑`/`↓` walk items, Escape closes and refocuses, outside click closes, the trigger closes |
| Dialogs | Escape cancels, the closed dialog goes `inert` (invisible to AT and the tab order) |
| The dock | Every orb is a real button with a label; the grip is focusable with arrow-key nudging; fans open with `ArrowUp` |
| Windows | The resize handle is keyboard-focusable (arrows resize, `Shift` for 64 px steps) |
| Icon-only controls | Every one carries an `aria-label` |
| Live regions | Toasts announce once (`role="status"` on the progress cards) |

## Honest limits

- The floating-window metaphor has no exact ARIA equivalent; windows are labeled regions, not OS windows.
- The accessibility switches change presentation, not structure — the suite does not ship a full screen-reader mode.
- WCAG contrast is verified per theme for body text; the decorative accents in Cyberpunk/Matrix are intentionally saturated (the High Contrast themes exist for that reason).
