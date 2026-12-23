# Archive & Extensions

:::{admonition} TL;DR
:class: tip
11 tools around a from-scratch archive engine: ZIP extract/create with CRC verification, TAR and GZIP, AES-256 password ZIPs, per-entry integrity verification, multi-part split archives with a SHA-256 manifest, and extension renaming (single or a whole mapping list).
:::

## The engines (all in-house, zero dependencies)

| Engine | File | What it implements |
| --- | --- | --- |
| ZIP | `Core/ZipEngine.js` | Deflate (LZ77 + fixed/dynamic Huffman) and inflate from scratch, CRC-32, the ZIP container — no external codecs |
| TAR / GZIP | `Core/ArchiveEngine.js` | USTAR read/write (checksums verified), RFC 1952 GZIP framing with CRC + size verification |
| AES-256 ZIP | `Core/ArchiveEngine.js` | The AE-2 encrypted-ZIP extension (the industry AES standard): PBKDF2-HMAC-SHA1 ×1000, AES-256-CTR from counter 1, HMAC-SHA1 truncated to 10 bytes — through WebCrypto |
| Split archives | `Core/ArchiveEngine.js` | Size-based parts + a JSON manifest carrying the whole-payload SHA-256 |

## The tools

| Tool | What it does |
| --- | --- |
| Extract All Archives | Extracts ZIPs (nested paths intact) into a folder named after the archive; AES ZIPs ask for the password field above the grid |
| Compress to .zip | Packs the tray files into one archive through the in-house engine |
| Create TAR / TAR.GZ | Packs the tray into a USTAR archive, optionally GZIP-compressed |
| Extract TAR / GZIP | Handles `.tar`, `.tar.gz`, `.tgz` and single-file `.gz` |
| **Archive Integrity Verifier** | Verifies every ZIP entry's CRC-32 **in memory** — no disk extraction; TAR/GZIP checksums verified too |
| **Split Archive Creator** | Splits a file into numbered parts + a manifest; drop all parts **and** the manifest back in to rejoin and SHA-256-verify |
| **AES-256 Password ZIP** | Creates an encrypted ZIP that opens in every mainstream archive manager and this suite itself |
| Batch Extension Mapper | Renames extensions through a mapping list (`jpeg:jpg, htm:html, tif:tiff`) |
| Change Extension to .txt / .md / .html | The classic single-extension renames |

## The AES-256 flow

```{mermaid}
flowchart LR
  P[Password + salt 16B] --> K[PBKDF2-HMAC-SHA1 x1000<br/>66 bytes]
  K --> E[32B encryption key]
  K --> M[32B MAC key]
  K --> V[2B verifier]
  D[Deflated file] --> C[AES-256-CTR encrypt]
  E --> C
  C --> A[HMAC-SHA1 - 10B auth code]
  M --> A
  S[Salt + verifier + ciphertext + auth] --> Z[ZIP entry - method 99]
```

Extraction verifies the 2-byte password verifier **before** decrypting (a wrong password fails there), then the 10-byte authentication code over the ciphertext, then the declared size — three independent checks, each with its own honest error message.
