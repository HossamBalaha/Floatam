# Download and install

:::{admonition} TL;DR
:class: tip
Take the **Portable** build to run from anywhere (a single file, nothing installed) or the **Setup** build for an assisted install with shortcuts — both exist for **every OS**, both carry SHA-256 checksums, and both keep your settings through every upgrade. The web app itself is always at [the live URL](https://hossambalaha.github.io/Floatam/).
:::

## The release artifacts

Every release publishes six binaries plus per-platform checksums. With `{{ floatamVersion }}` as the version, the names are:

| Artifact | Flavor | OS | Arch |
| --- | --- | --- | --- |
| `Floatam-{{ floatamVersion }}-win-x64-Portable.exe` | Portable | Windows | x64 |
| `Floatam-{{ floatamVersion }}-win-x64-Setup.exe` | Installer (NSIS) | Windows | x64 |
| `Floatam-{{ floatamVersion }}-linux-x64-Portable.AppImage` | Portable | Linux | x64 |
| `Floatam-{{ floatamVersion }}-linux-x64-Setup.deb` | Installer (deb) | Linux | x64 |
| `Floatam-{{ floatamVersion }}-mac-arm64-Portable.zip` | Portable | macOS | Apple Silicon |
| `Floatam-{{ floatamVersion }}-mac-arm64-Setup.dmg` | Installer (DMG) | macOS | Apple Silicon |
| `Floatam-{{ floatamVersion }}-mac-x64-Portable.zip` | Portable | macOS | Intel |
| `Floatam-{{ floatamVersion }}-mac-x64-Setup.dmg` | Installer (DMG) | macOS | Intel |

## The download-and-verify flow

```{mermaid}
flowchart LR
  A[Download the artifact] --> B[Compute its SHA-256]
  B --> C{Matches checksums-platform.txt?}
  C -- yes --> D[Run the app]
  C -- no --> E[Discard and re-download<br/>the file was corrupted or altered]
```

## The icon you see while it downloads

| Phase | What you see | Why |
| --- | --- | --- |
| While downloading | A generic browser placeholder (`.part` / `.crdownload`) | The browser has not read the file yet — **browser behavior, not a packaging defect** |
| On completion | The real Floatam icon | The icon is embedded in the executable/bundle |
| Sometimes stays generic | The OS icon cache lagging | Rebuilds on first launch |

:::{tip}
The in-flight placeholder is expected. **The checksum, never the icon, is the proof of integrity** — verify against `checksums-<platform>.txt` and the phase table explains the rest.
:::

## Installing on Windows

1. Run the `Setup.exe` (SmartScreen warns on unsigned builds — "More info" → "Run anyway").
2. Choose your directory (the installer is assisted, not one-click).
3. Desktop + Start-menu shortcuts are offered; your settings live in your profile and survive every upgrade (`deleteAppDataOnUninstall` is off).

The **Portable** `.exe` runs from anywhere, including a USB stick.

## Installing on Linux

```{parsed-literal}
chmod +x Floatam-{{ floatamVersion }}-linux-x64-Portable.AppImage
./Floatam-{{ floatamVersion }}-linux-x64-Portable.AppImage
```

```{parsed-literal}
sudo apt install ./Floatam-{{ floatamVersion }}-linux-x64-Setup.deb
```

The deb registers the `floatam://` deep link at install time (the postinst writes the desktop entry).

## Installing on macOS

Drag the app from the DMG to Applications. Gatekeeper warns on unsigned builds: right-click → **Open** (once), or System Settings → Privacy & Security → **Open Anyway**.

## System requirements

| OS | Requirement |
| --- | --- |
| Windows | 10 or 11, x64 |
| Linux | glibc ≥ 2.31 (Ubuntu 20.04+), x64 |
| macOS | 11+, arm64 or x64 |
| Web (PWA) | Any modern browser; in-place file editing needs the File System Access API (Chromium/Edge) |

## Verify your download

| OS | Command |
| --- | --- |
| Windows | `certutil -hashfile <artifact> SHA256` |
| Linux | `sha256sum <artifact>` |
| macOS | `shasum -a 256 <artifact>` |

Compare the digest against the `checksums-<platform>.txt` asset in the same release.
