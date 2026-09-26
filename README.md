# HMB WinMenu Suite

![Language](https://img.shields.io/badge/Language-PowerShell-012456?logo=powershell)
![Compatibility](https://img.shields.io/badge/Compatibility-Windows%2010%20%26%2011-0078D6?logo=windows)
![Dependencies](https://img.shields.io/badge/Dependencies-None-brightgreen)
![Size](https://img.shields.io/badge/Size-%3C50KB-lightgrey)
![License](https://img.shields.io/badge/License-MIT-green.svg)
![Status](https://img.shields.io/badge/Status-Stable-blue)

Welcome to **HMB WinMenu Suite**, a curated collection of lightweight, high-efficiency utilities designed to enhance
your daily workflow. By integrating smart automation directly into the Windows right-click (context) menu, HMB WinMenu
Suite enables you to execute common file management, text processing, and development tasks instantly, without the need
for third-party background applications.

---

## 🚀 What is HMB WinMenu Suite?

HMB WinMenu Suite is a suite of PowerShell-driven automation commands registered within the Windows Registry. All
utilities are logically grouped under distinct **HMB WinMenu** submenus, ensuring your Windows interface remains
organized, clean, and highly efficient. Every command executes in a hidden window, guaranteeing a seamless experience
without disruptive command-line flashes.

---

## 🛠️ Included Tool Categories and Options

### 📁 1. File Operations

*Benefit: Streamlines routine file system management tasks, reducing manual navigation and mouse clicks.*

| Menu Option                      | Description & Benefit                                                                                | Typical Usage                                                                             | Restrictions / Notes                 |
|:---------------------------------|:-----------------------------------------------------------------------------------------------------|:------------------------------------------------------------------------------------------|:-------------------------------------|
| **Copy Path to Clipboard**       | Copies the absolute file system path of the selected item to the Windows clipboard.                  | Ideal for sharing file locations, pasting into scripts, or configuring application paths. | None                                 |
| **Move to Downloads**            | Instantly relocates the selected file or folder to the user's Downloads directory.                   | Rapidly organizes cluttered directories.                                                  | None                                 |
| **Move to Desktop**              | Instantly relocates the selected file or folder to the user's Desktop directory.                     | Quickly surfaces files for immediate access or presentation.                              | None                                 |
| **Move to Documents**            | Instantly relocates the selected file or folder to the user's Documents directory.                   | Archives important files into standard storage locations.                                 | None                                 |
| **Delete Permanently**           | Bypasses the Recycle Bin and immediately removes the selected item from the file system.             | Securely discards sensitive or unnecessary files without occupying recycle bin space.     | ⚠️ **Irreversible**                  |
| **Quick Rename (Replace Space)** | Automatically replaces all space characters in the file or folder name with underscores (`_`).       | Prepares files for web hosting, command-line usage, or version control systems.           | Files and folders                    |
| **Duplicate File**               | Creates an exact copy of the selected file in the same directory, appending `_Copy` to the filename. | Safely backs up a file before making destructive edits or testing modifications.          | 📄 **Files only**                    |
| **Create New Empty File**        | Generates a new, blank text file named `NewFile.txt` in the current directory.                       | Quickly scaffolds new documents or configuration files without opening an editor first.   | Creates in selected item's directory |

### 🗜️ 2. Archive & Extensions

*Benefit: Simplifies file compression, extraction, and format identification without requiring external archiving
software.*

| Menu Option                   | Description & Benefit                                                                 | Typical Usage                                                             | Restrictions / Notes     |
|:------------------------------|:--------------------------------------------------------------------------------------|:--------------------------------------------------------------------------|:-------------------------|
| **Extract All Archives**      | Unpacks the contents of a `.zip` archive into a new folder within the same directory. | Quickly accesses the contents of downloaded compressed files.             | 📦 **`.zip` files only** |
| **Compress to .zip**          | Packages the selected file or folder into a standard `.zip` archive.                  | Prepares files for email attachments or secure network transfers.         | None                     |
| **Change Extension to .txt**  | Renames the file extension to `.txt` while preserving the base filename.              | Corrects misidentified file types or prepares raw text for basic viewing. | 📄 **Files only**        |
| **Change Extension to .md**   | Renames the file extension to `.md` while preserving the base filename.               | Prepares raw text for Markdown rendering environments.                    | 📄 **Files only**        |
| **Change Extension to .html** | Renames the file extension to `.html` while preserving the base filename.             | Prepares text for immediate rendering in web browsers.                    | 📄 **Files only**        |

### 📝 3. Text Formatting

*Benefit: Provides immediate, in-place text manipulation for developers, writers, and data analysts.*

| Menu Option                        | Description & Benefit                                                                        | Typical Usage                                                                     | Restrictions / Notes   |
|:-----------------------------------|:---------------------------------------------------------------------------------------------|:----------------------------------------------------------------------------------|:-----------------------|
| **Clear File Contents**            | Empties the target file while preserving the file itself and its permissions.                | Resets log files or temporary data files without deleting and recreating them.    | 📄 **Text files only** |
| **Copy File Content to Clipboard** | Reads the entire text content of the file and places it into the Windows clipboard.          | Quickly shares code snippets or configuration data without opening the file.      | 📄 **Text files only** |
| **Convert to Uppercase**           | Transforms all alphabetical characters in the file to UPPERCASE.                             | Standardizes text formatting for data processing or coding conventions.           | 📄 **Text files only** |
| **Convert to Lowercase**           | Transforms all alphabetical characters in the file to lowercase.                             | Standardizes text formatting for data processing or coding conventions.           | 📄 **Text files only** |
| **Count Lines & Words**            | Analyzes the file and displays a popup window detailing the total line count and word count. | Verifies document length or assesses the size of log files.                       | 📄 **Text files only** |
| **Remove Whitespace**              | Strips leading and trailing spaces from every line in the file.                              | Cleans up messy data exports or code files to prevent formatting-related errors.  | 📄 **Text files only** |
| **Find and Replace Text**          | Prompts for a search and replacement term, then updates the file accordingly.                | Performs bulk text substitutions without launching a heavy text editor.           | 📄 **Text files only** |
| **Remove Newlines**                | Joins all lines in the file into a single, continuous line separated by spaces.              | Prepares multi-line text for single-line JSON values or specific database inputs. | 📄 **Text files only** |

### 🔐 4. Text Encoding & Data

*Benefit: Offers developer-grade data transformation tools directly from the file explorer.*

| Menu Option                | Description & Benefit                                                                | Typical Usage                                                                              | Restrictions / Notes          |
|:---------------------------|:-------------------------------------------------------------------------------------|:-------------------------------------------------------------------------------------------|:------------------------------|
| **Add Timestamp Header**   | Appends the current date and time (`yyyy-MM-dd HH:mm:ss`) to the end of the file.    | Marks the last modification time or creates a simple audit trail in log files.             | 📄 **Text files only**        |
| **Add End of File Footer** | Appends a standardized `--- End of File ---` marker to the document.                 | Clearly delineates the end of a file for parsing scripts or human readers.                 | 📄 **Text files only**        |
| **Base64 Encode Content**  | Converts the file's raw content to a Base64 string, saving it as a `.b64` file.      | Safely transmits binary data or encoded payloads through text-only channels.               | None (Reads raw bytes)        |
| **Base64 Decode Content**  | Decodes an existing Base64 file back to its original binary or text form (`.dec`).   | Restores encoded payloads to their usable state.                                           | 📄 **Base64 text files only** |
| **URL Encode Content**     | Transforms text into a URL-safe format (`%XX`), saving it as a `.url` file.          | Prepares query parameters for web development.                                             | 📄 **Text files only**        |
| **URL Decode Content**     | Reverts URL-encoded text back to readable format, saving it as a `.dec` file.        | Decodes captured network traffic or complex query strings.                                 | 📄 **Text files only**        |
| **Pretty Print JSON**      | Parses a minified JSON file and rewrites it with proper indentation and line breaks. | Enhances the readability of API responses or configuration files for manual inspection.    | 📄 **Valid JSON files only**  |
| **Strip JSON Whitespace**  | Removes all unnecessary spaces and line breaks from a JSON file, compressing it.     | Optimizes JSON files for production environments to reduce file size and parsing overhead. | 📄 **Valid JSON files only**  |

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

| Menu Option              | Description & Benefit                                                                                              | Typical Usage                                                            | Restrictions / Notes     |
|:-------------------------|:-------------------------------------------------------------------------------------------------------------------|:-------------------------------------------------------------------------|:-------------------------|
| **Convert Image to PNG** | Transcodes the selected image file into PNG format, saving it as a new file.                                       | Standardizes image formats for transparency support or lossless quality. | 🖼️ **Image files only** |
| **Convert Image to JPG** | Transcodes the selected image file into JPG format, saving it as a new file.                                       | Standardizes image formats for web compatibility and reduced file size.  | 🖼️ **Image files only** |
| **Resize Image (Quick)** | Generates a resized version of the selected image, scaling the width to 800 pixels while maintaining aspect ratio. | Rapidly optimizes large images for email attachments or web uploads.     | 🖼️ **Image files only** |

---

## 📥 Installation Instructions

1. **Prerequisites**: Ensure you are using a modern version of Windows (10 or 11) with PowerShell enabled.
2. **Unblock the File (Crucial for Windows)**: Right-click `Install_HmbWinMenu.reg`, select **Properties**, check the *
   *Unblock** box at the bottom, and click **Apply**. *(This prevents Windows SmartScreen from blocking the registry
   merge).*
3. **Apply the Registry**: Double-click the `Install_HmbWinMenu.reg` file to initiate the installation.
4. **Confirm Installation**: Approve the Windows User Account Control (UAC) prompt to safely merge the keys into your
   system registry.
5. **Verification**: Right-click any file or folder in File Explorer.
    - *Windows 10:* The **HMB WinMenu** submenu will appear immediately.
    - *Windows 11:* Click **"Show more options"** at the bottom of the context menu (or hold `Shift` + Right-Click) to
      reveal the classic menu containing **HMB WinMenu**.

---

## 🗑️ Uninstallation Instructions

To completely remove HMB WinMenu Suite from your system, use the provided uninstaller registry file. This ensures a
clean removal of all registry entries without affecting your personal files.

1. Locate the `Uninstall_HmbWinMenu.reg` file in the project directory.
2. Right-click the file, select **Properties**, check **Unblock**, and click **Apply**.
3. Double-click the file to initiate the removal process.
4. Approve the Windows User Account Control (UAC) prompt to confirm the deletion of the registry keys.

---

## ⚙️ Technical Details

- **Execution Engine**: All commands are executed via `powershell.exe` utilizing the `-WindowStyle Hidden` and
  `-NoProfile` flags. This guarantees a seamless, silent execution without loading unnecessary user profiles or
  displaying transient console windows.
- **Safety Protocols**: Tools are designed to be non-destructive where possible. Operations like "Duplicate File" and
  image conversions generate new files rather than overwriting existing data.
- **Scope**: Tools are registered under `AllFileSystemObjects`, ensuring they are available for both individual files
  and directories.

---

## ⚠️ Troubleshooting

- **Menu Not Visible**: On Windows 11, remember to click **"Show more options"** or hold `Shift` + Right-Click. If it
  still does not appear, restart `explorer.exe` via Task Manager or log out and back in.
- **Editor Not Found**: If an "Open With" command fails, verify that the executable (e.g., `code`, `subl`, `idea`) is
  correctly added to your system's Environment Variables `PATH`.
- **Permission Denied**: Ensure you possess the necessary write permissions for the target directory. Attempting to
  modify or move files within protected system directories (e.g., `C:\Windows`) will result in an access violation.
- **PowerShell Execution Policy**: If a command fails to execute, your system may restrict script execution. Resolve
  this by opening PowerShell as Administrator and running:
  ```powershell
  Set-ExecutionPolicy RemoteSigned -Scope CurrentUser
  ```
- **Antivirus False Positives**: Because HMB WinMenu Suite utilizes PowerShell to automate system tasks, heuristic
  antivirus engines may occasionally flag the behavior. This is a known false positive for legitimate automation
  scripts. You may safely whitelist the project directory.

---

## ❓ Frequently Asked Questions

**Q: Do I need to run any Python scripts to install this?**  
**A:** No. The project is distributed entirely as pre-compiled Windows Registry files (`.reg`). You only need to
double-click the installer file.

**Q: Can I customize the tools?**  
**A:** Yes. You may manually edit the `.reg` files using a text editor like Notepad to add, remove, or modify commands.
After saving your changes, double-click the file again to apply your custom configuration to the registry.

---

## ⚖️ Legal Disclaimer and Limitation of Liability

**Use at Your Own Risk**: HMB WinMenu Suite operates by modifying the Windows Registry to add custom context menu
entries. While the provided scripts and registry files have been designed with safety and stability in mind, modifying
the Windows Registry inherently carries risks.

**No Warranty**: This software is provided "as is", without warranty of any kind, express or implied, including but not
limited to the warranties of merchantability, fitness for a particular purpose, and noninfringement.

**Limitation of Liability**: In no event shall the author or copyright holders be liable for any claim, damages, or
other liability, whether in an action of contract, tort, or otherwise, arising from, out of, or in connection with the
software or the use or other dealings in the software. This includes, but is not limited to, accidental data loss, file
corruption, or system instability.

**Recommended Precautions**:

1. Always create a System Restore point before merging any `.reg` files into your system.
2. Back up your registry or important files before using destructive commands (e.g., "Delete Permanently").
3. Review the contents of the `.reg` files in a text editor prior to execution to ensure you understand the
   modifications being made to your system.

By installing and using HMB WinMenu Suite, you acknowledge that you have read this disclaimer and agree to assume all
risks associated with its use.
