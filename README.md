<div align="center">

<img src="./Assets/android-chrome-512x512.png" alt="Floatam logo" width="128" height="128" />

# Floatam

> **Why the name?** **Float** — every tool is a floating, draggable window — plus the **-am** family suffix, after Hossam's earlier naming.

### The floating app suite — 122 everyday file, text and media tools, zero dependencies

<!-- DOCS-BADGE-START -->
<a href="#%EF%B8%8F-what--why"><img src="https://img.shields.io/badge/No_Framework-plain_HTML/CSS/JS-0d9488" alt="No framework" /></a> <a href="#%EF%B8%8F-what--why"><img src="https://img.shields.io/badge/Dependencies-0-blue" alt="Dependencies" /></a> <a href="#%EF%B8%8F-the-apps"><img src="https://img.shields.io/badge/Tools-122-0d9488" alt="Tools" /></a> <a href="#%EF%B8%8F-the-apps"><img src="https://img.shields.io/badge/Apps-15-14b8a6" alt="Apps" /></a> <a href="#%EF%B8%8F-what--why"><img src="https://img.shields.io/badge/ZIP_Engine-in_house_deflate/inflate-0d9488" alt="ZIP engine" /></a> <a href="#%EF%B8%8F-the-apps"><img src="https://img.shields.io/badge/Archives-TAR_GZIP_AES--256-0f766e" alt="Archives" /></a> <a href="#%EF%B8%8F-desktop--installable-app"><img src="https://img.shields.io/badge/Electron-45-9feaf9?logo=electron" alt="Electron" /></a> <a href="#%EF%B8%8F-desktop--installable-app"><img src="https://img.shields.io/badge/Portable_+_Installer-every_OS-a78bfa" alt="Portable + Installer" /></a> <a href="#%EF%B8%8F-desktop--installable-app"><img src="https://img.shields.io/badge/PWA-installable-7c3aed?logo=pwa" alt="PWA" /></a> <a href="#%EF%B8%8F-settings-at-a-glance"><img src="https://img.shields.io/badge/Themes-13-f59e0b" alt="Themes" /></a> <a href="#%EF%B8%8F-settings-at-a-glance"><img src="https://img.shields.io/badge/Accessibility-8_switches-84cc16" alt="Accessibility" /></a> <a href="#%EF%B8%8F-security--privacy"><img src="https://img.shields.io/badge/Telemetry-none_in_the_app-22c55e" alt="Telemetry" /></a> <a href="#%EF%B8%8F-security--privacy"><img src="https://img.shields.io/badge/CSP-self_only-22c55e" alt="CSP" /></a> <a href="https://floatam.readthedocs.io/"><img src="https://img.shields.io/badge/docs-ReadTheDocs-8ca1af?logo=readthedocs" alt="Docs" /></a> <a href="./CHANGELOG.md"><img src="https://img.shields.io/badge/version-0.2.0-green" alt="Version" /></a> <a href="#%EF%B8%8F-license--citation"><img src="https://img.shields.io/badge/License-CC_BY--NC_4.0-e83e8c?logo=creative-commons" alt="License: CC BY-NC 4.0" /></a> <a href="./CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen?logo=github" alt="PRs Welcome" /></a> <a href="https://www.buymeacoffee.com/hossammbalaha"><img src="https://img.shields.io/badge/Buy_Me_A_Coffee-say_thanks-FFDD00?logo=buy-me-a-coffee&logoColor=black" alt="Buy Me A Coffee" /></a>
<!-- DOCS-BADGE-END -->

</div>

---

## Table of contents

- [What & why](#-what--why) · [Quick start](#-quick-start) · [The apps](#-the-apps) · [Desktop & installable app](#%EF%B8%8F-desktop--installable-app) · [Settings at a glance](#%EF%B8%8F-settings-at-a-glance)
- [Security & privacy](#-security--privacy) · [Documentation](#-documentation) · [Contributing](#-contributing) · [License & citation](#-license--citation) · [Author](#-author)

## 🤔 What & why

Floatam rebuilds the classic Windows right-click suite (the one that lived in your registry context menu) as **floating, draggable apps that run entirely in your browser** — nothing installs, nothing uploads, nothing phones home. Every tool runs on your device, and the page's CSP blocks every third-party origin. The ZIP/TAR/GZIP engines and the AES-256 archive encryption are written from scratch in this repo, so the suite carries zero dependencies. When the browser sandbox blocks something, the tool says so and hands you the exact command.

| Trait | The detail |
| --- | --- |
| **Runs anywhere** | The live app, `file://` from the cloned folder, the installable PWA, or the desktop shell |
| **Zero dependencies** | No framework, no npm runtime, no CDN — the whole suite is plain HTML/CSS/JS plus hand-written engines |
| **Your files stay yours** | Every byte is processed locally; the CSP blocks every third-party origin; the app build carries no telemetry |
| **Honest limits** | A tool that cannot run in a sandbox says so and prints the exact command to run yourself |

## 🚀 Quick start

1. **Open the live app** — <https://hossambalaha.github.io/Floatam/> — or open `index.html` from this repository (the whole suite works from `file://`, offline included).
2. **Hover a dock orb** — the tools fan out; click one. **Drop files anywhere** to load them.
3. **Press `Ctrl+K`** — every tool is one fuzzy search away (type `in:` to search inside open windows).

<details> <summary><b>💡 First steps for a new session</b></summary>

- **Every tool floats** — drag a window by its title bar, resize from the corner grip, snap it to a screen edge, or send it to the tray; the dock (bottom) fans your tools out on hover and hides when you don't need it.
- **Load files three ways** — drop them anywhere on the desktop, use a tool's Open button, or enable the local companion (Settings → Privacy) for real folder access with the exact command printed for anything the browser sandbox cannot do.
- **Find anything with `Ctrl+K`** — tools, windows, settings rows and commands; `in:` searches inside open windows.
- **Everything is a setting** — `Ctrl+,` opens 8 tabs of settings with a flat search that jumps straight to any row.
- **Nothing leaves your machine** — all 122 tools run locally; the page's CSP blocks every third-party origin.

</details>

```bash
# or run it from a clone (no install step, no server needed)
git clone https://github.com/HossamBalaha/Floatam.git
cd Floatam
# open index.html — or serve it:
python -m http.server 8901
```

## 🧰 The apps

**122 tools across 15 apps.** The full per-tool reference — every tool, every option, every limit — lives in the [tools documentation](https://floatam.readthedocs.io/en/latest/features-overview.html); the [feature matrix](./FEATURE-MATRIX.md) maps every tool to its implementation file.

| App | Tools | What it covers |
| --- | --- | --- |
| File Operations | 15 | Real in-place moves, batch regex rename, secure shredding, duplicate finding, timestamps, folder scans |
| Archive & Extensions | 11 | ZIP/TAR/GZIP with AES-256 passwords, split archives, integrity verification, extension remapping |
| Text Workbench | 15 | Case conversions, sort and dedup, regex replace, CSV/TSV formatting, text statistics |
| Encoding & Data | 14 | Base64/URL/hex codecs, JSON/XML formatting, the hex editor, batch hashes, JWT inspection |
| Editors & Launch | 9 | One-click editor and terminal launches, custom editor profiles, default-app settings |
| File Inspector | 8 | File properties, EXIF, media codecs, magic bytes, PE/ELF headers |
| Image Studio | 9 | Format conversion, resize, crop, EXIF stripping, palette extraction, batch processing |
| Developer Toolbox | 6 | Regex tester, JSON/YAML/TOML, cron, UUIDs, subnets, Merkle trees |
| Developer Toolbox II | 10 | Types from JSON, certificates, cron calendars, the regex library, changelog drafts |
| File Integrity & Space Lab | 5 | SHA-256 baselines and audits, batch chmod, perceptual duplicates, disk-usage treemaps, split reassembly |
| Content & Data Studio | 10 | The encrypted notes vault, PDF tools, batch image compression, mock data, the in-house QR encoder |
| System & Accessibility Lab | 7 | Clipboard ring, theme builder, screen annotator, WCAG/CVD simulation, the local error dashboard |
| Markdown Studio | 1 | Split-pane markdown editing with the in-house renderer and HTML export |
| Side-by-Side Diff | 1 | Line and word alignment, ignore options, diff report export |
| Color Studio | 1 | Color conversion, harmony palettes, WCAG contrast, the desktop screen picker |

## 🖥️ Desktop & installable app

The optional Electron shell boots into the **transparent, always-on-top floating splash** (the framed standard window is one click away — tray, settings, or a maximize). It carries an interactive TTY console, configurable global hotkeys, LAN file sharing, a sandboxed mode, portable data folders, editor launches and `floatam://` deep links. Every OS gets **both flavors** — a portable single file and an assisted installer — each with a SHA-256 checksum sidecar.

| OS | Portable | Installer |
| --- | --- | --- |
| Windows | `Floatam-0.2.0-win-x64-Portable.exe` | `Floatam-0.2.0-win-x64-Setup.exe` |
| Linux | `Floatam-0.2.0-linux-x64-Portable.AppImage` | `Floatam-0.2.0-linux-x64-Setup.deb` |
| macOS | `Floatam-0.2.0-mac-<arch>-Portable.zip` | `Floatam-0.2.0-mac-<arch>-Setup.dmg` |

Grab them from [**Releases**](https://github.com/HossamBalaha/Floatam/releases). The binaries are not code-signed; the expected warnings, the verify commands and the icon-phase table (the generic icon **while** a download is still in flight is the browser's own placeholder — browser behavior, not a packaging defect) live in the [download guide](https://floatam.readthedocs.io/en/latest/guide/download.html).

<details> <summary><b>📦 Build the desktop app yourself</b></summary>

```bash
# the release chain, locally (Windows shown; --linux and --mac work the same way)
python scripts/gen-favicons.py && npm run build && node scripts/clean-dist-desktop.mjs && node scripts/dereference-standalone.js && npx electron-builder --win --publish never
```

| Step | What it does |
| --- | --- |
| `gen-favicons.py` | Regenerates the whole icon chain from the one `Assets/logo.svg` (the web suite, the `favicon.ico`, and the ≥256 px `icon.ico` the packager embeds) |
| `npm run build` | Validates the suite tree (syntax, wiring, counts, the orphaned-class gate) |
| `clean-dist-desktop.mjs` | Sweeps `dist-desktop/` before packaging — a held-open installer there is the classic "the build finished but no portable/Setup artifacts appeared" failure |
| `dereference-standalone.js` | Replaces every symlink with a real copy (the packager does not follow links) |
| `electron-builder --win` | Emits **both** flavors into `dist-desktop/` — the portable `.exe` and the NSIS setup — with `deleteAppDataOnUninstall` off |
| `scripts/embed-icon.py` | The documented rcedit path for hand-built executables that land without the embedded icon |

</details>

## ⚙️ Settings at a glance

Open with `Ctrl+,` (the gear orb, or the palette): **8 tabs, 38 rows plus the About card**, one shared row primitive, a flat search that jumps to the matching tab and ring-highlights the row, live preview with a draft-until-save model.

| Tab | Rows | The ones people touch first |
| --- | --- | --- |
| General | 7 | Tooltips, confirm-destructive, reopen windows, auto-hide dock, tutorial mode |
| Appearance | 3 | The interface theme (13 themes), splash transparency, typography family |
| Accessibility | 8 | Text scale 90–130%, high contrast, reduce motion, dyslexia-friendly, color-blind-safe, large targets |
| Voice | 3 | Reading voice, speed, the test button |
| Data | 6 | Stored-local indicator, export/import, the audit log, reset |
| Privacy | 3 | Secure workspace, the local companion, the measurement consent row |
| Desktop | 8 | Window style, update checks, the global hotkey, portable data dir, the usage heatmap, LAN sharing, sandboxed mode |
| About | 1 | The version card (tool count computed from the code) |

Every row, control shape, option and default: [the settings reference](https://floatam.readthedocs.io/en/latest/reference/settings-reference.html).

## 🔒 Security & privacy

| Guarantee | How it holds |
| --- | --- |
| **No telemetry in the app** | The app build makes no measurement calls; the optional, consent-gated website analytics are disclosed in the [privacy page](https://floatam.readthedocs.io/en/latest/project/privacy.html) and default to off |
| **CSP: self only** | The content security policy allows same-origin scripts and styles only; `object-src` and `frame-src` are `none` |
| **Sandboxed desktop bridge** | `contextIsolation` on, `nodeIntegration` off, a whitelisted spawn list with `shell: false` |
| **Local-first storage** | Everything lives in `localStorage`/IndexedDB on your device; the secure-workspace switch wipes it on exit |

The complete posture: [SECURITY.md](./SECURITY.md) · [the privacy page](https://floatam.readthedocs.io/en/latest/project/privacy.html) · the liability and disclaimer terms: [DISCLAIMER.md](./DISCLAIMER.md).

## 📖 Documentation

The complete documentation lives on **[ReadTheDocs](https://floatam.readthedocs.io/)** (Sphinx + Furo, built with warnings as errors):

| Documentation | What it covers |
| --- | --- |
| [Getting started](https://floatam.readthedocs.io/en/latest/getting-started.html) | The three ways to run, the first two minutes, loading files |
| [Features overview](https://floatam.readthedocs.io/en/latest/features-overview.html) | The 122 tools and the shell at a glance, with the counted figures |
| [The tools](https://floatam.readthedocs.io/en/latest/tools/file-operations.html) | One reference page per app — every tool, every option, every limit |
| [Reference set](https://floatam.readthedocs.io/en/latest/reference/menus-reference.html) | Menus, settings, shortcuts, themes, file types |
| [Desktop guide](https://floatam.readthedocs.io/en/latest/guide/desktop.html) · [Download & install](https://floatam.readthedocs.io/en/latest/guide/download.html) | The desktop shell and the release artifacts |
| [Architecture](https://floatam.readthedocs.io/en/latest/architecture.html) · [Project layout](https://floatam.readthedocs.io/en/latest/project-layout.html) | The module map and the tree |
| [Privacy](https://floatam.readthedocs.io/en/latest/project/privacy.html) · [Accessibility](https://floatam.readthedocs.io/en/latest/project/accessibility.html) · [IP notice](https://floatam.readthedocs.io/en/latest/project/ip-notice.html) | The guarantees and the limits |
| [Known issues](./KNOWN-ISSUES.md) · [Feature matrix](./FEATURE-MATRIX.md) | The honest limits and the complete tool map |

## 🤝 Contributing

Issues and pull requests are welcome — read [CONTRIBUTING.md](./CONTRIBUTING.md) first. Security reports follow [SECURITY.md](./SECURITY.md) (no issue template, deliberately). Community standards: [CODE_OF_CONDUCT.md](./CODE_OF_CONDUCT.md).

## 🔒 License & citation

The code and assets are licensed under **CC BY-NC 4.0** ([LICENSE](LICENSE)) — free for personal and academic use, commercial use by permission, attribution required. The name, logo, favicon set and release identity are the author's marks ([IP_NOTICE.md](./IP_NOTICE.md)); no patent license is granted. If Floatam helps your research, cite it through [CITATION.cff](./CITATION.cff):

```bibtex
@software{Balaha_Floatam,
  author = {Balaha, Hossam Magdy},
  title = {Floatam — The floating app suite: 122 everyday file, text and media tools},
  year = {2026},
  url = {https://github.com/HossamBalaha/Floatam}
}
```

## 👤 Author

**Hossam Magdy Balaha** — AI researcher & senior full-stack / cross-platform engineer · Ph.D. candidate & Graduate Teaching Assistant (Bioengineering, University of Louisville) · Assistant Lecturer (Mansoura University) — the up-to-date CV is always at [hossambalaha.github.io](https://hossambalaha.github.io/).

|  |  |
| --- | --- |
| 🌐 **Website / CV** | [hossambalaha.github.io](https://hossambalaha.github.io/) |
| 📧 **Email** | [h3ossam@gmail.com](mailto:h3ossam@gmail.com) |
| 🐙 **GitHub** | [github.com/HossamBalaha](https://github.com/HossamBalaha) |
| 🎓 **Google Scholar** | [scholar.google.com/…/S_EDE0QAAAAJ](https://scholar.google.com/citations?user=S_EDE0QAAAAJ&hl=en) |
| 🆔 **ORCiD** | [orcid.org/0000-0002-0686-4411](https://orcid.org/0000-0002-0686-4411) |
| 💼 **LinkedIn** | [linkedin.com/in/hossam-magdy-balaha](https://www.linkedin.com/in/hossam-magdy-balaha) |

---

<div align="center">

**⭐ If Floatam helps you, please star the repo — it helps others find it.**

Floatam is free and stays free (CC BY-NC 4.0). If it saves you time and you want to say
thanks: [☕ buy me a coffee](https://www.buymeacoffee.com/hossammbalaha) — entirely optional, never required.

<a href="https://www.buymeacoffee.com/hossammbalaha" title="Support the project — an optional coffee on Buy Me A Coffee">
  <img src="./Assets/qr-code.png" alt="The Floatam support QR — scan it with a phone camera to open the Buy Me A Coffee page" width="140" height="140"/>
</a>

Made with ❤️ by [Hossam Magdy Balaha](https://hossambalaha.github.io/)

</div>
