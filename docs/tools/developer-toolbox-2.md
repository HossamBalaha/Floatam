# Developer Toolbox II

:::{admonition} TL;DR
:class: tip
10 more zero-dependency developer tools in one window: the **JSON to TypeScript / Go generator** (one walk, casing toggles), the **name-based UUID v3/v5 generator** (the same inputs forever produce the same UUID), the **.gitignore generator** (16 selectable rule groups), the **SQL formatter & validator** (keyword-aware layout + structural checks + dialect notes), the **HTTP header security analyzer** (the real response headers graded against the security set), the **cron visual calendar** (12 months of highlighted triggers), the **localhost certificate helper** (the exact openssl commands), the **regex pattern library** (16 pre-validated patterns with live testing), the **environment session manager** (the live process environment) and the **changelog draft generator** (conventional commits into a Keep-a-Changelog entry).
:::

## The tools

| Tool | What it does | Notes |
| --- | --- | --- |
| **JSON to TypeScript / Go** | Walks a JSON payload once and emits TypeScript interfaces or Go structs | camelCase / PascalCase / snake_case toggles; nested objects become named types; the optional-field toggle (`?:`); Go fields carry `json:` tags |
| **UUID v3 / v5 Generator** | Name-based UUIDs through MD5 (v3) or SHA-1 (v5) | The DNS / URL / OID / X.500 namespaces plus custom UUID namespaces; the result is copied on generation |
| **Git Ignore Generator** | One consolidated .gitignore from 16 selectable rule groups | Node, Python, JVM, Go, Rust, C/C++, Windows, macOS, Linux, VS Code, JetBrains, Docker, Terraform, Unity, LaTeX; rules deduplicated with grouped headers |
| **SQL Formatter & Validator** | Format, minify and structure-check one statement | Keywords uppercased, clause-per-line layout, balanced delimiters verified; the SQLite / PostgreSQL / MySQL dialect notes state what each database refuses |
| **HTTP Header Security Analyzer** | Fetches the real response headers of any URL and grades the security set | CSP, HSTS, X-Frame-Options, X-Content-Type-Options, Referrer-Policy, Permissions-Policy, COOP, CORP — 8 headers graded; the web build prints the exact `curl -sI` command instead (the strict CSP forbids cross-origin fetches by design) |
| **Cron Visual Calendar** | Renders every trigger of the expression over the next 12 months | The POSIX DOM/DOW OR rule honored; the next five runs listed; the day cells accent-highlighted with trigger counts |
| **Localhost Certificate Helper** | The exact openssl commands for a locally trusted https pair | One root CA (10 years) + one leaf (your validity), the SAN extension file, and the per-OS trust step (Windows / macOS / Linux) |
| **Regex Pattern Library** | 16 pre-validated common patterns with live testing | Email, URL, IPv4, IPv6, ISO date, 24-hour time, HEX color, UUID, phone, password shape, Apache log lines, duplicate words, Windows/POSIX paths, SemVer, Base64 — each entry states what it does NOT cover |
| **Environment Session Manager** | Reads the live process environment through the desktop shell | Read-only table with a filter; the session overrides area stages `KEY=value` lines the integrated console applies; the web build prints the equivalent shell commands |
| **Changelog Draft Generator** | Conventional commit subjects into the next Keep-a-Changelog entry | `feat:`/`fix:`/`docs:`/`perf:`/`chore:` map to the standard sections; `!` and `BREAKING CHANGE` float to the top; duplicated subjects collapse |

## The header grading flow

```{mermaid}
flowchart LR
  U[URL input] --> B{Desktop shell?}
  B -- yes --> F[Main-process fetch<br/>12s timeout, 3 redirects]
  B -- no --> C[Print the exact<br/>curl -sI command]
  F --> H[Header table]
  H --> G[8-point security grade<br/>present / missing]
  G --> R[The report:<br/>grade + every header]
```

## The honest limits

The header analyzer reads **only** the response headers — it never downloads the body, and the
web build honestly refuses the cross-origin fetch (the page's CSP blocks every third-party
origin; the command to run yourself is printed instead). The SQL validator is structural —
balanced delimiters, a leading verb, the dialect notes — and never pretends to be a database.
The environment manager reads the process environment read-only; overriding happens through
the console bridge's session only. The certificate helper prints commands; it never runs them
(the machine's own openssl does).

The changelog generator covers the conventional-commit shape; a non-conventional subject lands
in the Changed bucket honestly instead of being guessed.
