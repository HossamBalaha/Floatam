# Privacy

:::{admonition} TL;DR
:class: tip
Floatam collects nothing by default: no telemetry, no accounts, no cookies, no third-party requests — your files are processed on your device and never leave it. The one exception is DECLARED and consent-gated: an optional, off-by-default measurement container (Google Tag Manager) that loads ONLY on the public web site, ONLY after the visitor grants it, and NEVER on localhost, file://, or the desktop shell. The tool app itself stays measurement-free everywhere.
:::

## The data map

| Data | Where it lives | Ever leaves the device? |
| --- | --- | --- |
| Your files | The browser's memory while a tool runs; written only where you choose | No |
| Settings (theme, dock, switches) | `localStorage` under the `FloatamV1:` prefix | No |
| Favorite folder handles | IndexedDB (handles cannot serialize into localStorage) | No |
| Custom editor profiles | `localStorage` | No |
| Window/dock positions | `localStorage` | No |
| The desktop window state | `UserData/WindowState.json` | No |

## The technical guarantees

- **The CSP**: `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'` — no third-party origin can load anything.
- **No network code**: the suite makes zero `fetch`/XHR calls. The only network activity is the page load itself and the service worker it registers.
- **The service worker caches locally** (for offline use) — it never reports anything.
- **The desktop bridge is origin-scoped** with `contextIsolation` on and eight whitelisted channels.

## Analytics

The tool app ships NO analytics and makes zero network calls. The public web site (the hosted page you can install as a PWA) carries one DECLARED measurement surface:

| Question | The answer |
| --- | --- |
| What loads? | A Google Tag Manager container (`GTM-TFR52DLC`) through one shared loader (`Assets/analytics.js`) |
| When? | ONLY after the visitor grants consent (the banner or the settings row); the default state is a full Google Consent Mode v2 denial pushed BEFORE any container load |
| Where? | ONLY on the public web origin — localhost, 127.0.0.1, `*.local`, `file://` and the desktop shell return before anything is fetched, so portable and local copies stay measurement-free |
| What is measured? | Aggregate, anonymized usage of the public site (page views and basic interactions); no file names, no tool inputs, no personal data |
| The CSP's role | The page's CSP allows exactly the GTM/analytics hosts the loader needs — every other third-party origin stays blocked; the allowance exists only for this declared, consent-gated surface |
| The guarantee | A tracking tag the policy did not declare would be a defect: this page, the CSP and the loader change together, and the consent gate is enforced in code before any fetch |

If you run the suite from the repository or the desktop shell, none of this ever executes — the origin guard refuses first.

## The deep link

The desktop build registers `floatam://` per-user. A deep link carries only an app id and a tool id (`floatam://open?app=FileOps&tool=SecureShredder`) — both validated against `[A-Za-z0-9]{1,40}` before anything opens. No file paths, no data.
