# File Operations

:::{admonition} TL;DR
:class: tip
15 tools for the daily file grind: copy names, real moves into linked folders, duplicate, create, delete, plus the advanced batch — regex rename, secure shred, duplicate finding by content, folder trees, timestamps, hash comparison and whole-folder text search.
:::

The app opens with the **file tray** (drop or pick files), the **favorite folders** row and the per-tool input rows (the regex pattern, the folder-search query, the target timestamp).

## The tools

| Tool | What it does | Needs handles? |
| --- | --- | --- |
| Copy Name(s) to Clipboard | Copies every tray file's name (full paths in the desktop build) | No |
| Move to Downloads / Desktop / Documents | A real move: copy into the linked folder, then delete the original | For the delete half |
| Delete Permanently | Deletes the tray files from disk (with confirmation) | Yes |
| Quick Rename (Replace Space) | Spaces become underscores, in place | Yes |
| Duplicate File | Saves a `_Copy` duplicate of the first tray file | No |
| Create New Empty File | Creates `NewFile.txt` inside a chosen folder | No |
| **Batch Regex Renamer** | Renames every tray file through a regex with `$1`/`$2` capture substitution, with a preview confirmation | Yes |
| **Secure File Shredder** | Overwrites each file with cryptographically random bytes, then deletes it | Yes |
| **Duplicate File Finder** | Walks a folder tree and groups identical files by SHA-256 content hash | Folder pick (FSA) |
| **Folder Tree Exporter** | Renders a folder as an indented ASCII tree with sizes | Folder pick (FSA) |
| **Batch Metadata Modifier** | Sets the modified + accessed timestamps (desktop build; the OS protects creation time) | Yes + desktop |
| **File Hash Comparator** | Hashes two files and reports identical / different byte-for-byte | No |
| **Search Text in Folder** | Finds a string across every text file in a folder, with line numbers | Folder pick (FSA) |

:::{note}
**"Needs handles"** means the file was dropped from your file manager or picked through the File System Access picker in a Chromium browser. Files from a basic `<input>` pick live in a sandbox copy — the app tells you when that limits a tool instead of failing silently.
:::

## The secure shredder, honestly

The shredder overwrites the file's bytes with `crypto.getRandomValues` output and then deletes it. On a spinning disk that defeats undelete tools. On **SSDs, USB sticks and SD cards**, wear-leveling can keep remnants the OS never overwrites — the confirmation dialog says exactly that, because a security tool that overstates its guarantee is worse than none.

## The folder walkers

The duplicate finder, tree exporter and folder search all walk a chosen folder recursively with bounded depth (12), bounded entries (20 000) and progress reporting, so a runaway scan never freezes the tab.
