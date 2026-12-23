# Markdown Studio

:::{admonition} TL;DR
:class: tip
One tool: a **split-pane Markdown editor** with a live rendered preview, the in-house renderer, HTML export and draft persistence.
:::

## The editor

| Surface | Behavior |
| --- | --- |
| The editor pane | A plain monospace textarea; the draft auto-saves (debounced) and restores on reopen |
| The preview pane | Live rendering (debounced 200 ms), announced to screen readers through an aria-live region |
| The toolbar | Editor only / Split / Preview only - the word/char/line count - Load File - Download .md - **Export HTML** (a standalone styled document) - Copy HTML |
| Clear draft | A two-step button (Confirm Clear for 3 seconds) so a slip never erases the draft |

## The renderer's coverage and guards

Headings (with slug ids), bold, italic, inline code, fenced code blocks with a language label,
lists (one nesting level), blockquotes, horizontal rules, tables, hard breaks and links. Every
raw `<`, `>` and `&` is escaped BEFORE any rule runs, and links accept only http/https/mailto
and relative targets - a `javascript:` URL renders as a noted stub, never as a link.
