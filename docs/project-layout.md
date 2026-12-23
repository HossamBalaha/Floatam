# Project layout

:::{admonition} TL;DR
:class: tip
The whole product is the static tree — `index.html` plus `Core/`, `Apps/`, `Assets/`. The desktop shell (`electron-main.js`, `preload.js`, `build/`) wraps it; `scripts/` holds the gates and generators; `docs/` is the ReadTheDocs source; `.github/` carries the four workflows and the repository configuration.
:::

```
Floatam/
├── index.html              The suite entry (also the PWA page and the GitHub Pages site)
├── sw.js                   The version-stamped service worker
├── site.webmanifest        The PWA manifest
├── robots.txt / sitemap.xml / browserconfig.xml / 404.html
├── electron-main.js        The desktop shell (Electron main)
├── preload.js              The 8-channel origin-scoped bridge
├── package.json            The version source + the desktop build block
├── build/
│   ├── installer.nsh       The NSIS upgrade notice + per-user deep-link registration
│   └── postinst-deb.sh     The deb install-time protocol registration
├── Core/                   The 18 shell modules (see the architecture page)
├── Apps/                   The 15 tool apps (122 tools)
├── Assets/                 The CSS, the logo, the generated icon suite, the QR
├── scripts/
│   ├── gen-favicons.py     One logo -> every icon
│   ├── build-suite.mjs     The tree validation ("npm run build")
│   ├── dereference-standalone.js   Symlink elimination before packaging
│   ├── verify-suite.py     The gate suite (CI + pre-release)
│   ├── sync-version.py     The single-source version gate
│   └── gen-docs-figures.py  The script-counted docs charts
├── docs/                   The ReadTheDocs source (this documentation)
├── .github/                ci / gh-pages / release / release-desktop + the repository config
└── The governance set      README, CHANGELOG, KNOWN-ISSUES, CONTRIBUTING, CODE_OF_CONDUCT,
                            SECURITY, DISCLAIMER, IP_NOTICE, ATTRIBUTION, FEATURE-MATRIX,
                            CITATION.cff, LICENSE
```

## The load order (the boot contract)

1. `Core/Boot.js` loads synchronously from `<head>` — the pre-paint state (no flash of wrong theme).
2. The core modules load in dependency order (`Utils` first, `AppRegistry` after the shell modules).
3. `AppRegistry.js` registers the shared API, **then** the seven app files register their apps.
4. The registry boots the shell on `DOMContentLoaded` (desktop area, dock, palette, footer, welcome).

`scripts/build-suite.mjs` verifies this order on every build — a wiring break fails the build, not the user.
