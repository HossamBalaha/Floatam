# Color Studio

:::{admonition} TL;DR
:class: tip
One tool: a **color picker and converter** - HEX, RGB, HSL and CMYK both ways, a live swatch, harmony palettes, WCAG contrast checks, saved swatches and the EyeDropper where the browser has it.
:::

## The surfaces

| Surface | Behavior |
| --- | --- |
| The swatch | The current color at 120 px; the native picker rides beside it |
| The four rows | HEX, RGB, HSL, CMYK - editing any row updates all the others (debounced 60 ms, the edited row untouched so the caret never jumps) |
| The harmonies | Complementary, analogous, triadic, tetradic, monochromatic - 7 swatches each, click to copy, hover for the hex |
| The contrast checks | The WCAG ratio vs white and vs black, with the AA verdicts |
| The saved colors | Up to 24 persisted swatches: click to load, x to remove |
| The eyedropper | The browser's EyeDropper API where it exists; where it does not, the button explains honestly (never a silent no-op) |

## The honest note

8-bit rounding means a round trip can shift a channel by 1; the tool shows a rounding note
when it happens instead of hiding it.
