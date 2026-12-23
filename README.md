<div align="center">

<img src="./Assets/android-chrome-512x512.png" alt="Floatam logo" width="128" height="128" />

# Floatam

> **Why the name?** **Float** — every tool is a floating, draggable window — plus the **-am** family suffix, after the author's earlier naming.

### The floating app suite — 122 everyday file, text and media tools, zero dependencies

<img src="https://img.shields.io/badge/No_Framework-plain_HTML/CSS/JS-0d9488" alt="No framework" />
<img src="https://img.shields.io/badge/Dependencies-0-blue" alt="Dependencies" />
<img src="https://img.shields.io/badge/Tools-122-0d9488" alt="Tools" />
<img src="https://img.shields.io/badge/Apps-15-14b8a6" alt="Apps" />
<img src="https://img.shields.io/badge/ZIP_Engine-in_house_deflate/inflate-0d9488" alt="ZIP engine" />
<img src="https://img.shields.io/badge/Archives-TAR_GZIP_AES--256-0f766e" alt="Archives" />
<img src="https://img.shields.io/badge/Electron-45-9feaf9" alt="Electron" />
<img src="https://img.shields.io/badge/Portable_+_Installer-every_OS-a78bfa" alt="Portable and installer" />
<img src="https://img.shields.io/badge/PWA-installable-7c3aed" alt="PWA" />
<img src="https://img.shields.io/badge/Themes-13-f59e0b" alt="Themes" />
<img src="https://img.shields.io/badge/Accessibility-8_switches-84cc16" alt="Accessibility" />
<img src="https://img.shields.io/badge/Telemetry-none_in_the_app-22c55e" alt="Telemetry" />
<img src="https://img.shields.io/badge/CSP-self_only-22c55e" alt="CSP" />
<img src="https://img.shields.io/badge/version-0.2.0-green" alt="version" />
<img src="https://img.shields.io/badge/License-CC_BY--NC_4.0-e83e8c" alt="License" />
<a href="https://www.buymeacoffee.com/hossammbalaha"><img src="https://img.shields.io/badge/Buy_Me_A_Coffee-say_thanks-FFDD00?logo=buy-me-a-coffee&logoColor=black" alt="Buy Me A Coffee" /></a>

</div>

<!-- DOCS-BADGE-START -->
<!-- DOCS-BADGE-END -->

## 🤔 What & why

Floatam rebuilds the classic Windows right-click suite (the one that lived in your registry context menu) as **floating, draggable apps that run entirely in your browser** — nothing installs, nothing uploads, nothing phones home. Every tool runs on your device, and the page's CSP blocks every third-party origin. The ZIP/TAR/GZIP engines and the AES-256 archive encryption are written from scratch in this repo, so the suite carries zero dependencies. When the browser sandbox blocks something, the tool says so and hands you the exact command.

## 🚀 Quick start

1. **Open the live app** — <https://hossambalaha.github.io/Floatam/> — or open `index.html` from this repository (the whole suite works from `file://`, offline included).
2. **Hover a dock orb** — the tools fan out; click one. **Drop files anywhere** to load them.
3. **Press `Ctrl+K`** — every tool is one fuzzy search away (type `in:` to search inside open windows).

## 🧰 The apps

| App | What it covers |
| --- | --- |
| File Operations | Real in-place moves, batch regex rename, secure shredding, duplicate finding, timestamps, folder scans |
| Archive & Extensions | ZIP/TAR/GZIP with AES-256 passwords, split archives, integrity verification, extension remapping |
| Text Workbench | Case conversions, sort and dedup, regex replace, CSV/TSV formatting, text statistics |
| Encoding & Data | Base64/URL/hex codecs, JSON/XML formatting, the hex editor, batch hashes, JWT inspection |
| Editors & Launch | One-click editor and terminal launches, custom editor profiles, default-app settings |
| File Inspector | File properties, EXIF, media codecs, magic bytes, PE/ELF headers |
| Image Studio | Format conversion, resize, crop, EXIF stripping, palette extraction, batch processing |
| Developer Toolbox | Regex tester, JSON/YAML/TOML, cron, UUIDs, subnets, Merkle trees |
| Developer Toolbox II | Types from JSON, certificates, cron calendars, the regex library, changelog drafts |
| File Integrity & Space Lab | SHA-256 baselines and audits, batch chmod, perceptual duplicates, disk-usage treemaps, split reassembly |
| Content & Data Studio | The encrypted notes vault, PDF tools, batch image compression, mock data, the in-house QR encoder |
| System & Accessibility Lab | Clipboard ring, theme builder, screen annotator, WCAG/CVD simulation, the local error dashboard |
| Markdown Studio | Split-pane markdown editing with the in-house renderer and HTML export |
| Side-by-Side Diff | Line and word alignment, ignore options, diff report export |
| Color Studio | Color conversion, harmony palettes, WCAG contrast, the desktop screen picker |

## 🖥️ Desktop & installable app

The optional Electron shell boots into the **transparent, always-on-top floating splash** (the framed standard window is one click away — tray, settings, or a maximize). It carries an interactive TTY console, configurable global hotkeys, LAN file sharing, a sandboxed mode, portable data folders, editor launches and `floatam://` deep links.

| OS | Portable | Installer |
| --- | --- | --- |
| Windows | `Floatam-0.2.0-win-x64-Portable.exe` | `Floatam-0.2.0-win-x64-Setup.exe` |
| Linux | `Floatam-0.2.0-linux-x64-Portable.AppImage` | `Floatam-0.2.0-linux-x64-Setup.deb` |
| macOS | `Floatam-0.2.0-mac-<arch>-Portable.zip` | `Floatam-0.2.0-mac-<arch>-Setup.dmg` |

Grab them from [**Releases**](https://github.com/HossamBalaha/Floatam/releases) — every artifact ships with a SHA-256 checksum. The binaries are not code-signed; the expected warnings and the verify commands live in the [download guide](https://floatam.readthedocs.io/en/latest/guide/download.html).

```bash
# build the desktop app yourself (the release chain, locally)
python scripts/gen-favicons.py && npm run build && node scripts/dereference-standalone.js && npx electron-builder --win --publish never
```

## 📖 Documentation

The complete documentation lives on **[ReadTheDocs](https://floatam.readthedocs.io/)**:

| Documentation | What it covers |
| --- | --- |
| [Getting started](https://floatam.readthedocs.io/en/latest/getting-started.html) | The three ways to run, the first two minutes, loading files |
| [Features overview](https://floatam.readthedocs.io/en/latest/features-overview.html) | The 122 tools and the shell at a glance |
| [The tools](https://floatam.readthedocs.io/en/latest/tools/file-operations.html) | One reference page per app — every tool, every option |
| [Reference set](https://floatam.readthedocs.io/en/latest/reference/menus-reference.html) | Menus, settings, shortcuts, themes, file types |
| [Desktop guide](https://floatam.readthedocs.io/en/latest/guide/desktop.html) · [Download & install](https://floatam.readthedocs.io/en/latest/guide/download.html) | The desktop shell and the release artifacts |
| [Architecture](https://floatam.readthedocs.io/en/latest/architecture.html) · [Project layout](https://floatam.readthedocs.io/en/latest/project-layout.html) | The module map and the tree |
| [Privacy](https://floatam.readthedocs.io/en/latest/project/privacy.html) · [Accessibility](https://floatam.readthedocs.io/en/latest/project/accessibility.html) · [IP notice](https://floatam.readthedocs.io/en/latest/project/ip-notice.html) | The guarantees and the limits |
| [Known issues](KNOWN-ISSUES.md) · [Feature matrix](FEATURE-MATRIX.md) | The honest limits and the complete tool map |

## 🤝 Contributing

Issues and pull requests are welcome — read [CONTRIBUTING.md](CONTRIBUTING.md) first. Security reports follow [SECURITY.md](SECURITY.md) (no issue template, deliberately).

## 🔒 License & citation

The code and assets are licensed under **CC BY-NC 4.0** ([LICENSE](LICENSE)) — free for personal and academic use, commercial use by permission, attribution required. If Floatam helps your research, cite it through [CITATION.cff](CITATION.cff).

## 👤 Author

**Hossam Magdy Balaha** — [Website](https://hossambalaha.github.io/) · [LinkedIn](https://www.linkedin.com/in/hossam-magdy-balaha) · [Scholar](https://scholar.google.com/citations?user=S_EDE0QAAAAJ&hl=en) · [ORCiD](https://orcid.org/0000-0002-0686-4411)

<h3 align="left">☕ Support the project</h3>

Entirely optional, never required:

<a href="https://www.buymeacoffee.com/hossammbalaha" title="Support the project — an optional coffee on Buy Me A Coffee">
  <img src="./Assets/qr-code.png" alt="The Floatam support QR — scan it with a phone camera to open the Buy Me A Coffee page" width="140" height="140"/>
</a>
