# Encoding & Data

:::{admonition} TL;DR
:class: tip
14 tools for bytes and structured data: Base64/URL/Base32/hex codecs, JSON pretty-print / strip / schema validation, XML & HTML pretty-print and minify, a hex editor view, batch hashing (MD5, SHA-1, SHA-256, SHA-512) and a JWT inspector that decodes headers and payloads and checks expiry — and honestly refuses to "verify" signatures it cannot.
:::

## The tools

| Tool | What it does | Notes |
| --- | --- | --- |
| Base64 Encode / Decode | Text or the tray file's raw bytes | Byte-level when a file is loaded |
| URL Encode / Decode | Percent-encoding for URLs | — |
| **Base32 / Hex Codec** | RFC 4648 Base32 and raw hexadecimal, encode and decode | The mode selector |
| Pretty Print JSON | Indented JSON with honest parse errors | — |
| Strip JSON Whitespace | Minified JSON | — |
| **JSON Schema Validator** | Validates a payload against a schema (draft-07 subset) | Supported keywords are listed in the report |
| **XML / HTML Formatter** | Pretty-print (token-aware, text nodes intact) or minify | The indent selector |
| **Hex Editor View** | Offset + hex + ASCII dump of any file (caps at 256 KiB) | — |
| **Batch Hash Generator** | MD5, SHA-1, SHA-256 and SHA-512 for every tray file | MD5 in pure JS (WebCrypto refuses it by policy); the SHA family through WebCrypto |
| **JWT Inspector** | Decodes header + payload, checks `exp`/`iat`/`nbf`, reports signature presence | Says plainly that signature verification needs the signing key |

## The schema validator's honest subset

The validator enforces `type`, `enum`, `required`, `properties`, `items`, `minItems`, `maxItems`, `minimum`, `maximum`, `minLength`, `maxLength` and `pattern`. The report names exactly which keywords ran — anything else in the schema is accepted but not enforced, and the report says that instead of implying a full draft-07 engine.

## The JWT inspector's honest limit

A JWT's signature can only be verified with the signing key. The inspector decodes both segments, renders every claim, checks the time claims against the clock, and states — in the report itself — that signature verification is not attempted. A tool that pretends to verify is worse than one that says it cannot.
