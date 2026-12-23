# Side-by-Side Diff

:::{admonition} TL;DR
:class: tip
One tool: a **side-by-side text comparison** with LCS line alignment, word-level marks inside changed lines, ignore-whitespace and ignore-case options, and a unified-style diff report export.
:::

## The comparison

| Surface | Behavior |
| --- | --- |
| The two panes | Left (original) and right (revised) text areas, each with a Load File button; live compare (debounced 400 ms) or the Compare button |
| The options | Ignore trailing whitespace - Ignore case - Word-level highlight |
| The result table | Aligned rows with line numbers; added lines green, removed red, changed blue with the changed **words** wrapped in marks |
| The stats line | X added, Y removed, Z changed, N unchanged - mirrored to screen readers through an aria-live region |
| The exports | Download Diff Report (.txt, unified-style) and Copy Summary |

## The honest limit

The LCS matrix is memory-honest: inputs over 10,000 combined lines are refused with a toast
asking to split the files (a naive 20,000 x 20,000 matrix would need hundreds of MB).
