# Changelog

![Version](https://img.shields.io/badge/Latest%20Version-v2.0-0078D6)
![Updated](https://img.shields.io/badge/Updated-2026--10-orange)
![Status](https://img.shields.io/badge/Status-Stable-blue)

All notable changes to **HMB WinMenu Suite** are documented in this file.

The format is loosely based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) for its registry-key releases.

---

## [v2.0] — 2026-10

This maintenance release focuses on **reliability and correctness**. Several tools in previous builds silently failed
because of malformed PowerShell inside the `.reg` file; those have all been rewritten and verified. A summary of the
changes is below so you know exactly what changed before re-installing.

### Bug Fixes

- **Quick Rename (Replace Space)** — Fixed a PowerShell syntax error caused by `\(i` / `\)` being used instead of `$i`.
  The command now correctly reads the selected item, detects spaces in its name, and renames it in place using
  underscores. The cmdlet also uses `-LiteralPath` so paths containing brackets (`[`, `]`) or other wildcard characters
  no longer break the rename operation.
- **Show File Properties in Notepad** — Fixed a similar `$p` / `$t` variable escaping bug that prevented the temporary
  file from being created. The metadata dump now opens reliably in Notepad every time.
- **Create New Empty File** — When invoked on a folder, the empty `NewFile.txt` is now created *inside* the selected
  folder instead of in its parent directory. When invoked on a file, it is created in the same directory as before.
- **Extract All Archives** — The extractor now creates a subfolder named after the archive (e.g. `archive.zip` extracts
  into `archive\`) instead of dumping the contents directly into the parent directory, matching the behavior described
  in the README.
- **Compress to .zip** — The output file is now named `<basename>.zip` (e.g. `report.zip`) instead of `<full-name>.zip`
  (e.g. `report.txt.zip`) for cleaner results.
- **Get Video Duration** — Corrected `New-Object -COMObject` to the proper `-ComObject` casing. (PowerShell is
  case-insensitive, so the previous form happened to work, but the canonical form is now used for clarity.)
- **Convert Image to PNG / JPG** — Output filenames are now `<basename>.png` / `<basename>.jpg` instead of the doubled
  `<full-name>.png` / `<full-name>.jpg` pattern previously produced.
- **Resize Image (Quick)** — Output is now named `<basename>_800.jpg` so it no longer collides with the source file
  and clearly communicates the resize target.
- **Add Timestamp** — Switched from `Out-File` (which writes UTF-16 LE by default and overwrote the file) to
  `Add-Content` (which appends a plain-text line in the system's default encoding). The menu label was also renamed
  from "Add Timestamp Header" to "Add Timestamp" to match what the command actually does.

### New Tools

- **Find and Replace Text** — A new entry in the **Text Formatting** submenu. It pops up two small dialog boxes
  (powered by `Microsoft.VisualBasic.Interaction.InputBox`) asking for the search string and the replacement string,
  then performs a **literal, case-sensitive** find-and-replace across the entire file content using .NET's
  `String.Replace` method. No regex or wildcards are involved, so `$`, `^`, `.`, etc. are matched as ordinary
  characters and the replacement string is also inserted verbatim (no `$1` backreference expansion). Total tool count
  went from 40 to 41.

### Hardening

- **`-ExecutionPolicy Bypass`** has been added to *every* PowerShell invocation. Previously only one command carried
  this flag, which meant the other tools could silently fail on systems with restrictive execution policies
  (e.g. `AllSigned` or `Restricted`). This flag is scoped to the spawned `powershell.exe` process only and does not
  change the user's permanent execution policy.
- **`-LiteralPath`** is now used wherever a file path is passed to a cmdlet. This prevents PowerShell's wildcard
  interpreter from misinterpreting file names that contain `[`, `]`, `?`, or `*`.
- All `MessageBox::Show` calls are now piped to `Out-Null` so the popup blocks until the user dismisses it, preventing
  PowerShell from exiting early and silently dropping the dialog.
- Added `| Out-Null` to `New-Item` calls where the return object was not needed, removing stray console output.

### Documentation

- File-name references throughout the README have been corrected to match the actual deliverables
  (`HmbToolsInstaller.reg` and `RemoveHmbTools.reg`).
- The "Find and Replace Text" entry now points to an actual implementation rather than an advertised-but-missing tool.
- Split version history into this `CHANGELOG.md` file; the README now focuses on usage and keeps a brief link to this
  file at the top.

### Removal / Cleanup

- The uninstaller (`RemoveHmbTools.reg`) was rewritten to remove every top-level submenu created by the v2.0 installer
  (`FileOps`, `ArchiveExt`, `TextFormat`, `TextEncode`, `OpenWith`, `FileInfo`, `ImageMedia`) plus legacy keys from
  pre-release builds (`HMB_WinMenu_Suite`, `HMB_WinMenu_Suite_NetworkWeb`, `*` / `Directory` shell entries) so users
  upgrading from any prior revision get a clean slate before re-applying.

---

## [v1.0] — Initial Release

The first public release of HMB WinMenu Suite.

- Seven submenus: File Operations, Archive & Extensions, Text Formatting, Text Encoding & Data, Open With / Editors,
  File Info & Properties, Image & Media Tools.
- 40 tools total, all driven by hidden PowerShell one-liners.
- Single installer (`HmbToolsInstaller.reg`) and a single uninstaller (`RemoveHmbTools.reg`).
- No third-party dependencies — only stock Windows 10 / 11 and Windows PowerShell 5.1.

---

## Upgrade Path

| From → To       | Recommended Steps                                                                                                   |
|:-----------------|:---------------------------------------------------------------------------------------------------------------------|
| v1.0 → v2.0      | 1. Run `RemoveHmbTools.reg` to clear all v1.0 entries. 2. Run the new `HmbToolsInstaller.reg`. 3. Restart `explorer.exe`. |
| v2.0 → v2.0      | No action needed. Re-running the installer overwrites the same keys in place.                                       |
| Any → None       | Run `RemoveHmbTools.reg` at any time. The uninstaller is forward- and backward-compatible with both v1.0 and v2.0.   |

---

## Reporting Issues

If you encounter a tool that still misbehaves after v2.0, please open an issue on the project's issue tracker with:

1. The tool's exact menu label (e.g. "Quick Rename (Replace Space)").
2. The Windows version (e.g. Windows 11 23H2).
3. The PowerShell version (`$PSVersionTable` output, specifically `$PSVersionTable.PSVersion`).
4. The exact file path you right-clicked on (or a representative example), including any special characters.
5. What you expected vs. what actually happened.

Pull requests that fix or add tools are welcome and will be credited in the next release's changelog entry.
