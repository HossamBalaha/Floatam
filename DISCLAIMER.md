# DISCLAIMER

**Floatam** — the floating app suite. Version 0.2.0, released 2026-12-20 by Hossam Magdy Balaha
("the author"). This disclaimer covers the portable web suite, the progressive web app, and the
optional desktop shell, collectively "the software".

## 1. No warranty

The software is provided "as is" and "as available", without warranty of any kind, express or implied,
including but not limited to the warranties of merchantability, fitness for a particular purpose, and
non-infringement. The author does not warrant that the software will be uninterrupted, error-free, or
compatible with every browser, operating system, or file format. The entire risk as to the quality and
performance of the software is with you.

## 2. Limitation of liability

To the maximum extent permitted by applicable law, the author shall not be liable for any claim,
damages, or other liability — including direct, indirect, incidental, special, exemplary, or
consequential damages, loss of data, loss of profits, or business interruption — arising from, out of,
or in connection with the software or its use, even if advised of the possibility of such damages.

## 3. Destructive operations

The software includes tools that modify and delete files (in-place editing, renaming, moving, permanent
deletion, archive extraction). These operations act on **your** files on **your** device. Confirmation
dialogs guard destructive actions by default (Settings → General → Confirm destructive operations), but
the software cannot recover data you delete or overwrite. Back up important data before using file
tools; you alone are responsible for the files you select.

## 4. Data privacy

The software runs entirely on your device. It makes **no network requests** (the content security
policy forbids them), sets **no cookies**, includes **no analytics or tracking**, and sends nothing
anywhere. Settings, window positions and remembered folder handles stay in your browser's local
storage and IndexedDB on your machine, and the export/import feature lets you inspect or remove them.
Hosting the software on a third-party static host subjects that delivery to the host's own policies.

## 5. AI-generated code

Significant portions of this software were produced with AI assistance and verified by an automated
suite (`AgentScripts/VerifyFloatam.py`, runnable locally). AI-assisted code can contain defects
despite verification. Use the same review diligence you would apply to any third-party code before
relying on it for critical work.

## 6. Desktop shell specifics

The optional Electron desktop shell spawns **whitelisted** third-party editors (`code`, `notepad++`,
`subl`, `vim`, `idea`, `nvim`, `emacs`) with the file path you provide. Those programs are third-party
software under their own licenses and policies; the author is not responsible for them. The desktop
binaries are **not code-signed**; operating systems will warn about them, and you should verify the
published SHA-256 checksums before running any build.

## 7. Usage terms

Use of the software implies acceptance of the [MIT License](LICENSE) and this disclaimer. You may use,
copy, modify, and redistribute the software under the license terms, provided the copyright notice and
this disclaimer accompany it. If you do not accept these terms, do not use the software.

## 8. Third-party marks

"VS Code", "Notepad++", "Sublime Text", "Vim", "IntelliJ IDEA", "Windows", "Chrome", "Edge", "Firefox"
and "Safari" are trademarks of their respective owners, used here solely to describe interoperability.
No affiliation or endorsement is implied.
