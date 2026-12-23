# Text Workbench

:::{admonition} TL;DR
:class: tip
14 tools over one shared editor: case conversions (upper, lower, Title, Sentence, InVeRsE), whitespace control, sort & dedup lines, regex replace with capture groups, whitespace visualization, CSV/TSV table formatting, and a text statistics dashboard with a Flesch score and a character-distribution chart.
:::

Load a text file into the tray (it opens in the editor) or paste text directly. The per-tool inputs sit between the tray and the tool grid.

## The tools

| Tool | What it does | Options |
| --- | --- | --- |
| Convert to Uppercase / Lowercase | The classics | — |
| **Case Converter** | Title Case, Sentence case and iNVERSE cASE | The mode selector |
| Remove Whitespace | Trims every line and collapses inner runs | — |
| Remove Newlines | Flattens the text to one line | — |
| Find and Replace Text | Literal, case-optional replace | — |
| **Advanced Regex Replace** | Regex replace with `$1`…`$9` substitution, global + multiline flags | The pattern + replacement fields |
| **Sort & Deduplicate Lines** | Sorts A-Z, Z-A, numerically or by length; drops exact duplicates | The mode selector + dedup switch |
| **Whitespace Visualizer** | Toggles the marks: `·` spaces, `→` tabs, `¶` line endings | — |
| **CSV / TSV Formatter** | Aligns the table into padded columns and renders JSON records; probes the delimiter (tab, comma, semicolon) | — |
| **Text Statistics Dashboard** | Counts, unique words, Flesch reading ease, top-15 word frequency, character distribution with an ASCII bar chart | — |
| **PII Redaction** | Masks emails, phones, IPs, cards and SSN-like shapes with `[email]` / `[phone]` / `[ip]` / `[card]` / `[ssn]` labels before sharing | One click; the toast reports the masked positions |
| Count Lines & Words | The quick count | — |
| Copy Content to Clipboard | Copies the whole editor | — |
| Clear Contents | Empties the editor (and the file when in-place editing is active) | — |

## The statistics dashboard

The readability score is the Flesch reading-ease formula (206.835 − 1.015 × words/sentence − 84.6 × syllables/word) with syllables estimated from vowel groups. Every computed number lands in the output panel with its formula inputs, and the panel's Read button reads the report aloud.

