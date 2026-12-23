# Developer Toolbox

:::{admonition} TL;DR
:class: tip
6 zero-dependency developer tools in one window: the **Advanced Regex Tester** (live highlighting, capture groups, a plain-English pattern explainer), the **JSON / YAML / TOML converter** (hand-written parsers, round-trip checked), the **cron expression parser** (@macros, human-readable description, the next 8 run times), the **UUID / GUID generator** (v1, v4, v7), the **network subnet calculator** (IPv4 math, classes, RFC 1918 scopes) and the **Merkle tree generator** (hash trees with a verify mode).
:::

## The tools

| Tool | What it does | Notes |
| --- | --- | --- |
| **Advanced Regex Tester** | Live match highlighting, the match/capture table, the auto-generated plain-English pattern explanation | Flags g/i/m/s/u; 200,000-char text cap, 5,000-match cap; saved patterns |
| **JSON / YAML / TOML Converter** | Parse, validate and convert between the three formats | Hand-written subset parsers name the line on every refusal; the round-trip guard warns on lossy conversions |
| **Cron Expression Parser** | 5-field cron plus @yearly/@monthly/@weekly/@daily/@hourly, ranges, lists, steps, JAN-DEC/SUN-SAT | The human-readable description, the field breakdown, the next 8 run times (4-year forward search) |
| **UUID / GUID Generator** | Bulk v1 (no MAC leak — random multicast node), v4, v7 (RFC 9562) | 1-10,000 per batch, uppercase/hyphenless/braces/urn formatting, a paste-in validator |
| **Network Subnet Calculator** | IPv4 ranges, CIDR, masks, wildcard, class, RFC 1918 scope, binary views | The prefix and the dotted mask stay in sync; the splitter lists up to 50 child subnets |
| **Merkle Tree Generator** | SHA-256/SHA-1/SHA-512 leaf hashes, the bottom-up tree, the root | Odd nodes duplicate (stated); JSON report export; the verify mode names changed/added/removed files |

## The honest limits

The YAML parser covers the common subset (nested maps, lists, quoted strings, numbers, booleans)
**plus anchors (&), aliases (*) and merge keys (<<)** — the anchor table resolves within the
document, an unknown alias is refused with its line number. Flow style, block scalars, tags
and multi-document YAML and inline TOML tables are still refused with a line number instead of
half-working. The cron forward search bails at 4 years (a cron that never
fires says so).
