# HMB WinMenu Suite

![Language](https://img.shields.io/badge/Language-PowerShell-012456?logo=powershell)
![Compatibility](https://img.shields.io/badge/Compatibility-Windows%2010%20%26%2011-0078D6?logo=windows)
![Dependencies](https://img.shields.io/badge/Dependencies-None-brightgreen)
![Size](https://img.shields.io/badge/Size-%3C50KB-lightgrey)
![License](https://img.shields.io/badge/License-MIT-green.svg)
![Status](https://img.shields.io/badge/Status-Stable-blue)
![Version](https://img.shields.io/badge/Latest%20Version-v2.0-0078D6)

Welcome to **HMB WinMenu Suite**, a curated collection of lightweight, high-efficiency utilities designed to enhance
your daily workflow. By integrating smart automation directly into the Windows right-click (context) menu, HMB WinMenu
Suite enables you to execute common file management, text processing, and development tasks instantly, without the need
for third-party background applications.

> **📖 Looking for what changed between releases?** All version history, bug fixes, hardening notes, and the upgrade
> path live in **[CHANGELOG.md](CHANGELOG.md)**. This README focuses on usage, installation, and the full tool
> reference.

---

## ⚡ Quick Start

Short on time? Three steps to get going:

1. **Unblock** `HmbToolsInstaller.reg` (right-click → Properties → Unblock → Apply).
2. **Double-click** `HmbToolsInstaller.reg` and approve the UAC prompt.
3. **Right-click** any file or folder → choose the **HMB WinMenu Suite** submenu you need.

That's it. To remove everything later, double-click `RemoveHmbTools.reg` and restart `explorer.exe`.

Full installation steps, verification, and troubleshooting are in the
[Installation Instructions](#-installation-instructions) section below.

---

## 📦 Files in This Repository

| File                    | Purpose                                                                                            | Required? |
|:------------------------|:---------------------------------------------------------------------------------------------------|:----------|
| `HmbToolsInstaller.reg` | The installer — merges 41 context-menu tools into `HKEY_CLASSES_ROOT\AllFileSystemObjects\shell\…` | Yes       |
| `RemoveHmbTools.reg`    | The uninstaller — removes every key created by the installer (plus legacy keys from v1.0)          | Yes       |
| `README.md`             | This document — usage, installation, troubleshooting, FAQ, and full tool reference                 | Yes       |
| `CHANGELOG.md`          | Version history, bug-fix lists, hardening notes, and the upgrade path between versions             | Yes       |
| `LICENCE`               | MIT licence text — © 2026 Hossam Magdy Balaha                                                      | Yes       |

> All four non-code files (`*.reg`, `*.md`, `LICENCE`) should be kept together in the same directory so the
> cross-links in the documentation resolve correctly when viewed on GitHub or in a local Markdown previewer.

---

## 🚀 What is HMB WinMenu Suite?

HMB WinMenu Suite is a suite of PowerShell-driven automation commands registered within the Windows Registry. All
utilities are logically grouped under distinct **HMB WinMenu Suite** submenus, ensuring your Windows interface remains
organized, clean, and highly efficient. Every command executes in a hidden window with the execution policy bypassed
for the duration of the command, guaranteeing a seamless experience without disruptive command-line flashes or
security prompts.

### At a Glance

|                    |                                                               |
|:-------------------|:--------------------------------------------------------------|
| **Platforms**      | Windows 10, Windows 11 (x64)                                  |
| **PowerShell**     | Windows PowerShell 5.1 (built in) or PowerShell 7+            |
| **Footprint**      | Only registry keys — no background services, no DLLs          |
| **Submenus**       | 7 (File Ops, Archive, Text, Encoding, Open With, Info, Image) |
| **Tools**          | 41 individual commands                                        |
| **Dependencies**   | None — stock Windows only                                     |
| **Installer size** | Under 25 KB                                                   |
| **License**        | MIT                                                           |

---

## 🛠️ Included Tool Categories and Options

### 📁 1. File Operations

*Benefit: Streamlines routine file system management tasks, reducing manual navigation and mouse clicks.*

| Menu Option                      | Description & Benefit                                                                                                                                                       | Typical Usage                                                                             | Restrictions / Notes |
|:---------------------------------|:----------------------------------------------------------------------------------------------------------------------------------------------------------------------------|:------------------------------------------------------------------------------------------|:---------------------|
| **Copy Path to Clipboard**       | Copies the absolute file system path of the selected item to the Windows clipboard.                                                                                         | Ideal for sharing file locations, pasting into scripts, or configuring application paths. | None                 |
| **Move to Downloads**            | Instantly relocates the selected file or folder to the user's Downloads directory.                                                                                          | Rapidly organizes cluttered directories.                                                  | None                 |
| **Move to Desktop**              | Instantly relocates the selected file or folder to the user's Desktop directory.                                                                                            | Quickly surfaces files for immediate access or presentation.                              | None                 |
| **Move to Documents**            | Instantly relocates the selected file or folder to the user's Documents directory.                                                                                          | Archives important files into standard storage locations.                                 | None                 |
| **Delete Permanently**           | Bypasses the Recycle Bin and immediately removes the selected item from the file system.                                                                                    | Securely discards sensitive or unnecessary files without occupying recycle bin space.     | ⚠️ **Irreversible**  |
| **Quick Rename (Replace Space)** | Automatically replaces all space characters in the file or folder name with underscores (`_`).                                                                              | Prepares files for web hosting, command-line usage, or version control systems.           | Files and folders    |
| **Duplicate File**               | Creates an exact copy of the selected file in the same directory, appending `_Copy` to the filename.                                                                        | Safely backs up a file before making destructive edits or testing modifications.          | 📄 **Files only**    |
| **Create New Empty File**        | Generates a new, blank text file named `NewFile.txt`. When invoked on a folder, the file is created inside that folder; when invoked on a file, it is created alongside it. | Quickly scaffolds new documents or configuration files without opening an editor first.   | None                 |

### 🗜️ 2. Archive & Extensions

*Benefit: Simplifies file compression, extraction, and format identification without requiring external archiving
software.*

| Menu Option                   | Description & Benefit                                                                                         | Typical Usage                                                                                      | Restrictions / Notes     |
|:------------------------------|:--------------------------------------------------------------------------------------------------------------|:---------------------------------------------------------------------------------------------------|:-------------------------|
| **Extract All Archives**      | Unpacks the contents of a `.zip` archive into a new subfolder named after the archive, in the same directory. | Quickly accesses the contents of downloaded compressed files without cluttering the parent folder. | 📦 **`.zip` files only** |
| **Compress to .zip**          | Packages the selected file or folder into a standard `.zip` archive named `<basename>.zip`.                   | Prepares files for email attachments or secure network transfers.                                  | None                     |
| **Change Extension to .txt**  | Renames the file extension to `.txt` while preserving the base filename.                                      | Corrects misidentified file types or prepares raw text for basic viewing.                          | 📄 **Files only**        |
| **Change Extension to .md**   | Renames the file extension to `.md` while preserving the base filename.                                       | Prepares raw text for Markdown rendering environments.                                             | 📄 **Files only**        |
| **Change Extension to .html** | Renames the file extension to `.html` while preserving the base filename.                                     | Prepares text for immediate rendering in web browsers.                                             | 📄 **Files only**        |

### 📝 3. Text Formatting

*Benefit: Provides immediate, in-place text manipulation for developers, writers, and data analysts.*

| Menu Option                        | Description & Benefit                                                                                                                                                                            | Typical Usage                                                                     | Restrictions / Notes   |
|:-----------------------------------|:-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------|:----------------------------------------------------------------------------------|:-----------------------|
| **Clear File Contents**            | Empties the target file while preserving the file itself and its permissions.                                                                                                                    | Resets log files or temporary data files without deleting and recreating them.    | 📄 **Text files only** |
| **Copy File Content to Clipboard** | Reads the entire text content of the file and places it into the Windows clipboard.                                                                                                              | Quickly shares code snippets or configuration data without opening the file.      | 📄 **Text files only** |
| **Convert to Uppercase**           | Transforms all alphabetical characters in the file to UPPERCASE.                                                                                                                                 | Standardizes text formatting for data processing or coding conventions.           | 📄 **Text files only** |
| **Convert to Lowercase**           | Transforms all alphabetical characters in the file to lowercase.                                                                                                                                 | Standardizes text formatting for data processing or coding conventions.           | 📄 **Text files only** |
| **Count Lines & Words**            | Analyzes the file and displays a popup window detailing the total line count and word count.                                                                                                     | Verifies document length or assesses the size of log files.                       | 📄 **Text files only** |
| **Remove Whitespace**              | Trims leading and trailing spaces from every line and collapses internal runs of whitespace into a single space.                                                                                 | Cleans up messy data exports or code files to prevent formatting-related errors.  | 📄 **Text files only** |
| **Find and Replace Text**          | Prompts for a search and replacement term, then updates the file in place. The match is **literal and case-sensitive** (no regex, no wildcards), so what you type is exactly what gets replaced. | Performs bulk text substitutions without launching a heavy text editor.           | 📄 **Text files only** |
| **Remove Newlines**                | Joins all lines in the file into a single, continuous line separated by spaces.                                                                                                                  | Prepares multi-line text for single-line JSON values or specific database inputs. | 📄 **Text files only** |

### 🔐 4. Text Encoding & Data

*Benefit: Offers developer-grade data transformation tools directly from the file explorer.*

| Menu Option                | Description & Benefit                                                                           | Typical Usage                                                                              | Restrictions / Notes          |
|:---------------------------|:------------------------------------------------------------------------------------------------|:-------------------------------------------------------------------------------------------|:------------------------------|
| **Add Timestamp**          | Appends the current date and time (`yyyy-MM-dd HH:mm:ss`) as a new line at the end of the file. | Marks the last modification time or creates a simple audit trail in log files.             | 📄 **Text files only**        |
| **Add End of File Footer** | Appends a standardized `--- End of File ---` marker to the document.                            | Clearly delineates the end of a file for parsing scripts or human readers.                 | 📄 **Text files only**        |
| **Base64 Encode Content**  | Converts the file's raw bytes to a Base64 string, saving it as a new `.b64` file.               | Safely transmits binary data or encoded payloads through text-only channels.               | None (Reads raw bytes)        |
| **Base64 Decode Content**  | Decodes an existing Base64 file back to its original binary form, saving it as a `.dec` file.   | Restores encoded payloads to their usable state.                                           | 📄 **Base64 text files only** |
| **URL Encode Content**     | Transforms text into a URL-safe format (`%XX`), saving it as a new `.url` file.                 | Prepares query parameters for web development.                                             | 📄 **Text files only**        |
| **URL Decode Content**     | Reverts URL-encoded text back to readable format, saving it as a new `.dec` file.               | Decodes captured network traffic or complex query strings.                                 | 📄 **Text files only**        |
| **Pretty Print JSON**      | Parses a minified JSON file and rewrites it with proper indentation and line breaks.            | Enhances the readability of API responses or configuration files for manual inspection.    | 📄 **Valid JSON files only**  |
| **Strip JSON Whitespace**  | Removes all unnecessary spaces and line breaks from a JSON file, compressing it.                | Optimizes JSON files for production environments to reduce file size and parsing overhead. | 📄 **Valid JSON files only**  |

### 💻 5. Open With / Editors

*Benefit: Provides one-click access to your preferred development environments, bypassing the default "Open With"
dialog.*

| Menu Option                         | Description & Benefit                                                          | Typical Usage                                                                            | Restrictions / Notes                       |
|:------------------------------------|:-------------------------------------------------------------------------------|:-----------------------------------------------------------------------------------------|:-------------------------------------------|
| **Show File Properties in Notepad** | Extracts detailed file metadata and displays it in a temporary Notepad window. | Quickly audits file properties without navigating through multiple Windows dialog boxes. | None                                       |
| **Open in VS Code**                 | Launches the selected file in Visual Studio Code.                              | Accelerates the development workflow.                                                    | 🛠️ **Requires `code` in `PATH`**          |
| **Open in Notepad++**               | Launches the selected file in Notepad++.                                       | Accelerates the development workflow.                                                    | 🛠️ **Requires `notepad++.exe` in `PATH`** |
| **Open in Sublime Text**            | Launches the selected file in Sublime Text.                                    | Accelerates the development workflow.                                                    | 🛠️ **Requires `subl` in `PATH`**          |
| **Open in Vim**                     | Launches the selected file in Vim.                                             | Accelerates the development workflow.                                                    | 🛠️ **Requires `vim` in `PATH`**           |
| **Open in IntelliJ IDEA**           | Launches the selected file in IntelliJ IDEA.                                   | Accelerates the development workflow.                                                    | 🛠️ **Requires `idea` in `PATH`**          |

### 📊 6. File Info & Properties

*Benefit: Retrieves specific metadata about files without requiring third-party inspection tools.*

| Menu Option              | Description & Benefit                                                                    | Typical Usage                                                                           | Restrictions / Notes     |
|:-------------------------|:-----------------------------------------------------------------------------------------|:----------------------------------------------------------------------------------------|:-------------------------|
| **Get File Hash**        | Computes and displays the SHA256 hash of the selected file in a popup window.            | Verifies file integrity and ensures downloads have not been tampered with or corrupted. | None                     |
| **Get Image Dimensions** | Reads the selected image file and displays its exact width and height in pixels.         | Quickly checks asset specifications for web design or document formatting.              | 🖼️ **Image files only** |
| **Get Video Duration**   | Queries the Windows Shell to retrieve and display the playback duration of a video file. | Assesses media length for editing, archiving, or sharing purposes.                      | 🎬 **Video files only**  |

### 🖼️ 7. Image & Media Tools

*Benefit: Performs basic, lossy or lossless image transformations without launching heavy graphic design software.*

| Menu Option              | Description & Benefit                                                                                                                          | Typical Usage                                                            | Restrictions / Notes     |
|:-------------------------|:-----------------------------------------------------------------------------------------------------------------------------------------------|:-------------------------------------------------------------------------|:-------------------------|
| **Convert Image to PNG** | Transcodes the selected image file into PNG format, saving it as `<basename>.png`.                                                             | Standardizes image formats for transparency support or lossless quality. | 🖼️ **Image files only** |
| **Convert Image to JPG** | Transcodes the selected image file into JPG format, saving it as `<basename>.jpg`.                                                             | Standardizes image formats for web compatibility and reduced file size.  | 🖼️ **Image files only** |
| **Resize Image (Quick)** | Generates a resized copy of the selected image, scaling the width to 800 pixels while maintaining aspect ratio. Saved as `<basename>_800.jpg`. | Rapidly optimizes large images for email attachments or web uploads.     | 🖼️ **Image files only** |

---

## 💡 Use Cases & Example Workflows

The suite shines in everyday scenarios. Here are a few concrete workflows the tools were designed to support.

### Scenario 1 — Reorganizing a cluttered Downloads folder

You just downloaded 30 files of mixed types and want to file them properly.

1. Right-click each archive → **HMB WinMenu Suite (Archive & Extensions) → Extract All Archives**.
   Each archive is unpacked into its own subfolder, leaving the original `.zip` in place.
2. For files you want to keep handy → **HMB WinMenu Suite (File Operations) → Move to Desktop**.
3. For documents you want to archive → **HMB WinMenu Suite (File Operations) → Move to Documents**.
4. For files you no longer need → **HMB WinMenu Suite (File Operations) → Delete Permanently** (skips the Recycle Bin).
5. For files with spaces in the name → **HMB WinMenu Suite (File Operations) → Quick Rename (Replace Space)** so the
   names are shell-friendly.

### Scenario 2 — Cleaning up code or data files for a pull request

You're preparing a source file for review and want it tidy.

1. Right-click the file → **HMB WinMenu Suite (Text Formatting) → Remove Whitespace** to collapse stray indentation.
2. If the file has hardcoded Windows newlines that need to be normalized → **Remove Newlines** joins everything into
   one line; pair it with a manual re-indent or your editor's auto-format.
3. To share the snippet in a code review without attaching the whole file → **Copy File Content to Clipboard**, then
   paste into the PR comment.
4. To back up the file before further edits → **HMB WinMenu Suite (File Operations) → Duplicate File** (creates
   `<name>_Copy.<ext>` alongside the original).

### Scenario 3 — Working with JSON configuration files

1. Right-click the minified JSON → **HMB WinMenu Suite (Text Encoding & Data) → Pretty Print JSON** to add
   indentation and line breaks.
2. Make your edits in VS Code: right-click → **HMB WinMenu Suite (Open With / Editors) → Open in VS Code**.
3. Before deploying to production → **Strip JSON Whitespace** to compress the file back down.
4. To verify integrity → **HMB WinMenu Suite (File Info & Properties) → Get File Hash** and compare against the
   published checksum.

### Scenario 4 — Quick image optimization for the web

1. Right-click a high-resolution PNG → **HMB WinMenu Suite (Image & Media Tools) → Convert Image to JPG** to
   generate `<basename>.jpg` for smaller web-friendly file size.
2. Right-click the original PNG → **Resize Image (Quick)** to produce `<basename>_800.jpg` — perfect for thumbnails
   or email attachments.
3. To check the final dimensions before upload → **HMB WinMenu Suite (File Info & Properties) → Get Image Dimensions**.

### Scenario 5 — Encoding payloads for transit

1. Right-click a binary or text payload → **Base64 Encode Content** to produce `<basename>.b64`.
2. Email or paste the `.b64` file through a text-only channel.
3. The recipient saves the file, right-clicks → **Base64 Decode Content** to recover the original bytes as
   `<basename>.dec`.
4. URL-encoded strings work the same way with **URL Encode Content** / **URL Decode Content**.

---

## 📥 Installation Instructions

1. **Prerequisites**: Ensure you are using a modern version of Windows (10 or 11) with PowerShell enabled. Both
   Windows PowerShell 5.1 (built into Windows) and PowerShell 7+ are supported.
2. **Unblock the File (Crucial for Windows)**: Right-click `HmbToolsInstaller.reg`, select **Properties**, check the
   **Unblock** box at the bottom, and click **Apply**. *(This prevents Windows SmartScreen from blocking the registry
   merge.)*
3. **Apply the Registry**: Double-click the `HmbToolsInstaller.reg` file to initiate the installation.
4. **Confirm Installation**: Approve the Windows User Account Control (UAC) prompt to safely merge the keys into your
   system registry.
5. **Verification**: Right-click any file or folder in File Explorer.
    - *Windows 10:* The **HMB WinMenu Suite** submenus will appear immediately.
    - *Windows 11:* Click **"Show more options"** at the bottom of the context menu (or hold `Shift` + Right-Click) to
      reveal the classic menu containing the **HMB WinMenu Suite** submenus.

> **Upgrading from a previous version?** It is recommended — but not required — to run `RemoveHmbTools.reg` first
> to wipe the old (possibly broken) entries, then run the new `HmbToolsInstaller.reg`. The installer overwrites
> matching keys in place, so a clean removal is only needed if you want to be certain no orphaned entries remain.
> See **[CHANGELOG.md](CHANGELOG.md)** for the full upgrade path between versions.

---

## 🗑️ Uninstallation Instructions

To completely remove HMB WinMenu Suite from your system, use the provided uninstaller registry file. This ensures a
clean removal of all registry entries without affecting your personal files.

1. Locate the `RemoveHmbTools.reg` file in the project directory.
2. Right-click the file, select **Properties**, check **Unblock**, and click **Apply**.
3. Double-click the file to initiate the removal process.
4. Approve the Windows User Account Control (UAC) prompt to confirm the deletion of the registry keys.
5. Restart `explorer.exe` via Task Manager (or log out and back in) to refresh the context menu.

The uninstaller removes every top-level submenu created by the installer (FileOps, ArchiveExt, TextFormat,
TextEncode, OpenWith, FileInfo, ImageMedia) as well as a few legacy keys (`HMB_WinMenu_Suite`,
`HMB_WinMenu_Suite_NetworkWeb`, and the `*` / `Directory` shell entries) that may still exist if you ever installed
an older pre-release build.

---

## ⚙️ Technical Details

- **Execution Engine**: All commands are executed via `powershell.exe` with three flags:
    - `-WindowStyle Hidden` — prevents a console window from flashing on screen.
    - `-NoProfile` — skips loading the user's PowerShell profile for faster startup and predictable behavior.
    - `-ExecutionPolicy Bypass` — allows the inline command to run even on systems with restrictive policies
      (`Restricted`, `AllSigned`, etc.). This flag affects only the spawned process and does **not** change the
      user's permanent execution policy.
- **Path Handling**: All cmdlet calls that take a file path use `-LiteralPath` instead of the default `-Path`. This
  prevents PowerShell's wildcard interpreter from misinterpreting file names that contain `[`, `]`, `?`, or `*`.
- **Safety Protocols**: Tools are designed to be non-destructive where possible. Operations like "Duplicate File",
  "Compress to .zip", "Convert Image to PNG / JPG", and "Resize Image" generate new files rather than overwriting
  the source. Operations that *do* modify the source in place (e.g. "Quick Rename", "Convert to Uppercase",
  "Find and Replace Text") are clearly indicated in their menu text.
- **Scope**: Tools are registered under `HKEY_CLASSES_ROOT\AllFileSystemObjects\shell\...`, ensuring they are
  available for both individual files and directories in File Explorer.
- **Compatibility**: Tested on Windows 10 22H2 and Windows 11 23H2 with both Windows PowerShell 5.1 and
  PowerShell 7.4. No additional downloads or runtimes are required.

---

## ⚠️ Troubleshooting

- **Menu Not Visible**: On Windows 11, remember to click **"Show more options"** or hold `Shift` + Right-Click. If it
  still does not appear after install, restart `explorer.exe` via Task Manager (or log out and back in) so the shell
  re-reads the registry.
- **Editor Not Found**: If an "Open With" command fails silently, the editor executable is not on your `PATH`. Either
  add it via **System Properties → Environment Variables → Path**, or edit the corresponding line in
  `HmbToolsInstaller.reg` to use the full absolute path to the executable (e.g.
  `Start-Process 'C:\Program Files\Microsoft VS Code\Code.exe' -ArgumentList \"%1\"`).
- **Permission Denied**: Ensure you have the necessary write permissions for the target directory. Attempting to
  modify or move files within protected system directories (e.g. `C:\Windows`, `C:\Program Files`) will result in an
  access violation unless File Explorer was launched as Administrator.
- **PowerShell Execution Policy**: All commands in this release pass `-ExecutionPolicy Bypass` for the spawned
  process only. If you still see policy-related errors in the System event log, you can loosen your user-scoped
  policy by opening PowerShell as Administrator and running:
  ```powershell
  Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
  ```
  This is rarely needed with the current installer but is documented for completeness.
- **Antivirus False Positives**: Because HMB WinMenu Suite utilizes PowerShell to automate system tasks, heuristic
  antivirus engines may occasionally flag the behavior. This is a known false positive for legitimate automation
  scripts. You may safely whitelist the project directory.
- **"Find and Replace Text" Doesn't Appear**: Run `RemoveHmbTools.reg` first to clear any old registrations, then
  re-run `HmbToolsInstaller.reg`. Windows caches context-menu registrations per explorer.exe session — restart
  `explorer.exe` if the new entry does not show up immediately.
- **Image / Video / Hash Dialog Does Not Appear**: The popup uses `System.Windows.Forms.MessageBox`. If you have
  PowerShell 7+ installed side-by-side with Windows PowerShell and the `.reg` file's `powershell.exe` resolves to
  PowerShell 7, the `System.Windows.Forms` assembly is still available — but if you've stripped it from your
  PowerShell 7 install you'll need to add the `Microsoft.PowerShell.ConsoleGuiTools` module or revert `powershell.exe`
  to Windows PowerShell via the Windows "App execution aliases" settings.

---

## ❓ Frequently Asked Questions

**Q: Do I need to run any Python scripts or installers to use this?**
**A:** No. The project is distributed entirely as pre-compiled Windows Registry files (`.reg`). You only need to
double-click the installer file. PowerShell itself ships with Windows 10 and 11.

**Q: Can I customize the tools?**
**A:** Yes. You may manually edit the `.reg` files using a text editor like Notepad to add, remove, or modify
commands. After saving your changes, double-click the file again to apply your custom configuration to the
registry. If a key already exists, the new value will overwrite it; you do not need to uninstall first.

**Q: Will this work on PowerShell 7 (Core)?**
**A:** Yes. All cmdlets and .NET types referenced in the installer are available in both Windows PowerShell 5.1
and PowerShell 7+. The `Microsoft.VisualBasic` assembly used by "Find and Replace Text" is also present in both.

**Q: How do I report a bug or request a new tool?**
**A:** Open an issue on the project's issue tracker with a clear description of the expected vs. actual behavior,
the Windows version, and the PowerShell version (`$PSVersionTable`). Pull requests that fix or add tools are
welcome. Bug fixes that ship in a release are credited in **[CHANGELOG.md](CHANGELOG.md)**.

---

## 📜 Version History

Full release notes, bug-fix lists, and upgrade paths live in **[CHANGELOG.md](CHANGELOG.md)**.

- **v2.0** (2026-10) — Reliability release: fixed broken Quick Rename / Show Properties commands, added the new
  "Find and Replace Text" tool, hardened all commands with `-ExecutionPolicy Bypass` and `-LiteralPath`. Total of
  41 tools across 7 submenus.
- **v1.0** — Initial release with 40 tools across 7 submenus.

See the changelog for the complete list of changes per version.

---

## ⚖️ Legal Disclaimer and Limitation of Liability

**Use at Your Own Risk**: HMB WinMenu Suite operates by modifying the Windows Registry to add custom context menu
entries. While the provided scripts and registry files have been designed with safety and stability in mind, modifying
the Windows Registry inherently carries risks.

**No Warranty**: This software is provided "as is", without warranty of any kind, express or implied, including but not
limited to the warranties of merchantability, fitness for a particular purpose, and noninfringement.

**Limitation of Liability**: In no event shall the author or copyright holders be liable for any claim, damages, or
other liability, whether in an action of contract, tort, or otherwise, arising from, out of, or in connection with
the software or the use or other dealings in the software. This includes, but is not limited to, accidental data loss,
file corruption, or system instability.

**Recommended Precautions**:

1. Always create a System Restore point before merging any `.reg` files into your system.
2. Back up your registry or important files before using destructive commands (e.g., "Delete Permanently",
   "Clear File Contents", "Find and Replace Text").
3. Review the contents of the `.reg` files in a text editor prior to execution to ensure you understand the
   modifications being made to your system.

By installing and using HMB WinMenu Suite, you acknowledge that you have read this disclaimer and agree to assume all
risks associated with its use.

---

## 📄 Licence

HMB WinMenu Suite is released under the **MIT License** — see [`LICENCE`](LICENCE) for the full text.

```
MIT License
Copyright (c) 2026 Hossam Magdy Balaha
```

In short: you are free to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of this
software, provided the copyright notice and permission notice are included in all copies or substantial portions of
the software. The software is provided "as is", without warranty of any kind.

---

## 🤝 Contributing & Support

- **Bug reports and feature requests** — please open an issue on the project's issue tracker. Include the Windows
  version, PowerShell version (`$PSVersionTable`), the exact menu label that misbehaved, and a clear description of
  the expected vs. actual behavior.
- **Pull requests** are welcome. Please add or update the corresponding entry in
  **[CHANGELOG.md](CHANGELOG.md)** under a "Unreleased" or new version heading so your contribution is recorded.
- **Citing this project** — link back to the repository and include the `MIT License` copyright notice from
  [`LICENCE`](LICENCE).

Thank you for using HMB WinMenu Suite.
