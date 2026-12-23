# File Integrity & Space Lab

:::{admonition} TL;DR
:class: tip
5 guard tools in one window: the **File Integrity Monitor** (a folder's SHA-256 baseline manifest and the audit that names every changed/added/removed file), the **Batch Permission Modifier** (chmod bits across every tray file with a per-path verdict table), the **Similar Image Finder** (a pure-JavaScript perceptual hash beside the exact SHA-256 matches), the **File Size Treemap** (a squarified, color-coded, hoverable map of a folder's disk usage) and the **Split Archive Reassembly Verifier** (rejoins the parts, verifies every manifest hash, and refuses the save on any mismatch).
:::

## The tools

| Tool | What it does | Notes |
| --- | --- | --- |
| **File Integrity Monitor** | Writes a SHA-256 baseline manifest of a folder, then audits it later | The manifest is stored in the browser profile and offered as a JSON download; the audit reports changed / added / removed files by name; the walk is bounded (20,000 entries, depth 12) |
| **Batch Permission Modifier** | Applies chmod-style octal bits to every file in the tray at once | The desktop shell's bridge does the real `chmod`; a per-path verdict table reports each outcome; Windows gets the honest refusal plus the `icacls` equivalent |
| **Similar Image Finder** | Finds near-duplicate images through an 8×8 average perceptual hash | Exact duplicates (SHA-256) reported separately from perceptually similar pairs; the distance threshold is configurable (≤ 0-32 of 64 bits); capped at 500 images per scan |
| **File Size Treemap** | Renders a folder's disk usage as an interactive treemap | The squarified layout: area = file size; a 10-color palette tracks depth; hovering a tile names the file and its bytes; the top 400 files by size are mapped |
| **Split Archive Reassembly Verifier** | Rejoins multi-part archives and verifies before saving | Every part's SHA-256 is checked against the manifest; a single mismatch disables the Save button; the whole-file hash is reported alongside |

## The baseline → audit flow

```{mermaid}
flowchart LR
  P[Pick a folder] --> W[Bounded walk<br/>20k entries, depth 12]
  W --> H[SHA-256 every file]
  H --> M[Baseline manifest<br/>stored + downloaded]
  M --> A[Audit later:<br/>re-walk the same folder]
  A --> D{Compare}
  D --> C[Changed: hash mismatch]
  D --> N[Added: not in baseline]
  D --> R[Removed: baseline entry gone]
```

## The honest limits

The integrity monitor hashes on the walk's schedule, not on a filesystem watcher (browsers
don't ship one) — an audit is one click when you want it. The permission modifier needs the
desktop shell on macOS/Linux; Windows refuses the POSIX bit model honestly and prints the
`icacls` equivalent. The perceptual hash catches rescales, minor crops and re-encodes — not
heavy crops or flips (a pHash upgrade is on the roadmap). The treemap reads the top level plus
subfolders to depth 12 and maps the top 400 files; a deeper tree is honestly labeled a
multi-part walk.
