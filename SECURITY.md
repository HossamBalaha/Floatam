# Security Policy

## Scope

Floatam runs entirely client-side. The attack surface is: the static files themselves, the browser
storage they use, and (in the desktop flavor) the Electron shell's IPC bridge.

## Built-in posture

| Control | Implementation |
| --- | --- |
| Content Security Policy | `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'` — no inline scripts, no inline styles, no remote origins, no eval |
| Clickjacking | The CSP refuses framing implicitly through `default-src`; a frame-buster in `Core/Boot.js` runs before first paint as the second layer |
| Permissions-Policy | Camera, microphone, geolocation, payment, USB and interest-cohort are all refused |
| Referrer | `strict-origin-when-cross-origin` |
| Desktop bridge | `contextIsolation: true`, `nodeIntegration: false`, `devTools: false`; the preload exposes exactly two functions; the spawn handler enforces a command whitelist (`code`, `notepad++`, `subl`, `vim`, `idea`, `nvim`, `emacs`) and spawns with `shell: false` so paths are never reinterpreted by a shell |
| Network | The suite makes no network requests at all; hosting it adds only the host's own surface |
| Secrets | The project has no API keys, tokens or `.env` files; nothing to leak |

## Reporting a vulnerability

Please report privately to **h3ossam@gmail.com** (or the security contact on the author's portfolio,
<https://hossambalaha.github.io/>). Do not open a public issue for security problems. Include the
file, the browser and OS, and a minimal reproduction. Reports are acknowledged within 7 days where
possible. Please avoid automated scanners that hammer hosted copies.

## Verification of downloads

Release archives ship a `.sha256` sidecar. Verify before running:

```bash
sha256sum Floatam_*.zip
sha256sum -c Floatam_*.zip.sha256
```

Desktop binaries are not code-signed (see [KNOWN-ISSUES.md](KNOWN-ISSUES.md) #5); treat unsigned
warnings seriously and verify the checksum.

## The deep-link surface

`floatam://open?app=<id>&tool=<id>` links accept only identifier-shaped values (`[A-Za-z0-9]{1,40}`, validated in the main process before delivery); unknown commands are ignored, and no link can carry a path or arbitrary data.
