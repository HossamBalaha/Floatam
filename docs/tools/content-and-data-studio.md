# Content & Data Studio

:::{admonition} TL;DR
:class: tip
10 content tools in one window: the **Secure Notes Vault** (AES-256-GCM notes decrypted in memory only), the **PDF metadata & text extractor** (versions, page counts, metadata, text — Flate streams inflated in-house), the **batch image optimizer** (quality + scale with the real savings table), the **markdown to PDF exporter** (through the browser's own print engine), the **CSS minifier & autoprefixer**, the **Base64 image embedder**, the **markdown table formatter**, the **lorem & mock data generator**, the **password entropy analyzer** and the **QR code studio** — a fully in-house encoder (byte mode, ECC level M, Reed-Solomon over GF(256), mask selection).
:::

## The tools

| Tool | What it does | Notes |
| --- | --- | --- |
| **Secure Notes Vault** | AES-256-GCM encrypted local notes | The key is derived per-open with PBKDF2 (200,000 iterations); a fresh 96-bit IV every save; the stored rows are ciphertext only; forget the passphrase and the notes are gone — that is the design |
| **PDF Metadata & Text Extractor** | Reads the %PDF version, page objects, the Info dictionary keys and the plain text | FlateDecode streams inflated through the suite's own engine; the PDF/A XMP marker checked; a structural read, not a validator |
| **Batch Image Optimizer** | Re-encodes a batch (up to 100) at a quality and scale you choose | Keep/WebP/JPEG output; the before/after table states each file's real savings; the totals line sums the batch |
| **Markdown to PDF Exporter** | Renders markdown and opens the print dialog pointed at it | The browser's own print-to-PDF writes the file — no server, no upload; the common subset renders (headings, bold, italic, code, lists, quotes) |
| **CSS Minifier & Autoprefixer** | Comments stripped, whitespace collapsed, trailing semicolons dropped; optional vendor prefixes | 13-prefix table (user-select, transform, backdrop-filter, ...); the WebKit/Gecko engine matrix is your choice; the report states exactly which prefixes were emitted |
| **Base64 Image Embedder** | Local images into data URIs | Live preview; one-click full-URI copy; the honest 4 MiB cap (embedded URIs are for icons, not photos) |
| **Markdown Table Formatter** | Messy pipe text aligned into a correct Markdown table | Every column padded to its widest cell; the separator row rebuilt; ragged rows are named and padded, never guessed |
| **Lorem & Mock Data Generator** | Lorem paragraphs/sentences and realistic mock rows | Names, emails, phones, addresses, ISO dates, UUID v4 — all generated locally from seeded banks; up to 200 per run |
| **Password Entropy Analyzer** | Character-set entropy, the common-password list check and the crack-time estimate | The assumption is stated (10 billion guesses/second, an offline GPU rig); a common-list hit overrules the math honestly |
| **QR Code Studio** | Fully in-house QR encoder | Byte mode, ECC level M, the Reed-Solomon blocks over GF(256), BCH-protected format bits, 8-mask evaluation; versions 1-10 (~213 data bytes) |

## The QR encoding pipeline

```{mermaid}
flowchart LR
  T[Text payload] --> B[Mode + length + data bits]
  B --> P[Pad to data capacity]
  P --> RS[Reed-Solomon ECC blocks<br/>over GF 256]
  RS --> I[Interleave the blocks]
  I --> M[Place the zigzag modules]
  M --> X[Try all 8 masks]
  X --> K[Pick the lowest penalty]
  K --> F[Format bits + BCH guard]
  F --> C[Render with a 4-module quiet zone]
```

## The honest limits

The QR encoder covers versions 1-10 at ECC level M (up to ~213 data bytes) and encodes — it
does not decode (a decoder needs a full locator + binarizer pipeline, honestly on the
roadmap). The PDF reader extracts what the common structures hold: custom font encodings,
Type3 glyphs and encrypted documents are named as beyond it rather than half-guessed. The
notes vault's security is the passphrase: an 8-character floor is enforced, and the tool says
plainly that a forgotten passphrase loses the notes (the salt is fixed by design; the
passphrase is the secret). The print-to-PDF path needs the browser's print engine — the
button says so before it opens the dialog.
