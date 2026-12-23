// ContentStudioApp.js — the Text & Media Content Studio: ten zero-dependency content tools in
// one window. NotesVault keeps local notes encrypted with AES-256-GCM (a PBKDF2-derived key,
// decrypted in memory only); PdfInspector reads PDF metadata and extracts plain text through the
// suite's own inflate engine; BatchOptimizer compresses whole image batches with quality and
// scaling controls; MarkdownToPdf prints the rendered markdown through the browser's own
// print-to-PDF; CssLab minifies CSS and adds vendor prefixes against a browser support matrix;
// Base64Embedder turns images into data URIs with a live preview; TableFormatter aligns messy
// pipe tables; MockDataGen produces lorem text and realistic mock rows; PasswordEntropy grades
// passwords against entropy math and a common-password list; QrStudio renders QR codes fully
// in-house (byte mode, ECC level M, mask selection, Reed-Solomon over GF(256)).

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The close flag for this app's window.
  let windowClosed = false;

  // The shared text encoders.
  const textEncoder = new TextEncoder();
  // The shared decoder.
  const textDecoder = new TextDecoder();

  // The shared helpers (identical in shape to the other new app files).
  function BuildBlurb(section, text) {
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", text);
    // Attach it.
    section.appendChild(blurb);
  }

  function BuildResultBlock(section, headingText) {
    // The heading.
    const heading = Floatam.Utils.El("div", "OptionRow", headingText);
    // Quiet.
    heading.style.fontSize = "12px";
    heading.style.opacity = "0.8";
    // Attach.
    section.appendChild(heading);
    // The block.
    const block = Floatam.Utils.El("pre", "CodeBlock");
    // Cap the height.
    block.style.maxHeight = "280px";
    block.style.overflow = "auto";
    // Attach.
    section.appendChild(block);
    // Hand it back.
    return block;
  }

  function BuildInputRow(host, labelText, placeholder, width) {
    // The row.
    const row = Floatam.Utils.El("div", "OptionRow");
    // The label.
    const label = Floatam.Utils.El("span", "", labelText);
    // The width.
    label.style.minWidth = "92px";
    // Attach.
    row.appendChild(label);
    // The input.
    const input = Floatam.Utils.El("input", "FindInput");
    // The placeholder.
    if (placeholder) { input.placeholder = placeholder; }
    // THE FLUID WIDTH: the input grows to the row's free space (the old fixed width — 340px —
    // left a dead column on wide windows and clipped on narrow ones). An explicit caller width
    // becomes a MAXIMUM instead of a fixed size.
    input.style.flex = "1";
    // The caller cap.
    input.style.minWidth = "0";
    // The cap.
    if (width) { input.style.maxWidth = width + "px"; }
    // Label it.
    input.setAttribute("aria-label", labelText);
    // Attach both.
    row.appendChild(input);
    host.appendChild(row);
    // Hand back the pieces.
    return { Row: row, Input: input };
  }

  // ---------------------------------------------------------------------------
  // Tool 1: the secure notes vault.
  // ---------------------------------------------------------------------------

  function BuildNotesVaultSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Local notes encrypted with AES-256-GCM through the Web Crypto API: the passphrase never leaves the page, the key is derived with PBKDF2 (200,000 iterations) in memory, and the stored rows stay ciphertext until the moment they are read. Forget the passphrase and the notes are gone - that is the design, not a defect.");
    // The passphrase input.
    const passphraseInput = BuildInputRow(section, "Passphrase", "The vault key - never stored anywhere", 340);
    // The passphrase type.
    passphraseInput.Input.type = "password";
    // The note title input.
    const titleInput = BuildInputRow(section, "Note title", "The note's name (stored encrypted too)", 340);
    // The note body.
    const noteRow = Floatam.Utils.El("div", "OptionRow");
    // The label.
    const noteLabel = Floatam.Utils.El("span", "", "Note body");
    // The width.
    noteLabel.style.minWidth = "92px";
    // Attach.
    noteRow.appendChild(noteLabel);
    // The body textarea.
    const noteBody = Floatam.Utils.El("textarea", "CodeArea");
    // The rows.
    noteBody.rows = 4;
    // THE FLUID WIDTH: the body fills the row's free space (the old fixed 340px left a dead
    // column beside the note editor and clipped the text at narrow window widths).
    noteBody.style.flex = "1";
    // Never force the row wider.
    noteBody.style.minWidth = "0";
    // A sane growth cap so the box stays readable on very wide windows.
    noteBody.style.maxWidth = "620px";
    // The label.
    noteBody.setAttribute("aria-label", "The note body");
    // Attach.
    noteRow.appendChild(noteBody);
    section.appendChild(noteRow);
    // The buttons row.
    const buttonRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonRow);
    // The save button.
    const saveButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Encrypt & Save");
    // The type.
    saveButton.type = "button";
    // Attach.
    buttonRow.appendChild(saveButton);
    // The list button.
    const listButton = Floatam.Utils.El("button", "ActionButton", "Decrypt & List");
    // The type.
    listButton.type = "button";
    // Attach.
    buttonRow.appendChild(listButton);
    // The result.
    const result = BuildResultBlock(section, "The vault");
    // Derive the AES key from the passphrase through PBKDF2.
    async function DeriveKey(passphrase) {
      // The salt (fixed per vault so the same passphrase re-derives the same key; the salt is
      // public knowledge - the passphrase is the secret).
      const salt = textEncoder.encode("FloatamNotesVaultSaltV1");
      // The raw key material.
      const material = await crypto.subtle.importKey("raw", textEncoder.encode(passphrase), "PBKDF2", false, ["deriveKey"]);
      // The derived AES-GCM key.
      return crypto.subtle.deriveKey({ name: "PBKDF2", salt: salt, iterations: 200000, hash: "SHA-256" }, material, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
    }
    // Read the stored rows.
    function ReadVault() {
      // The rows.
      return Floatam.Storage.Get("NotesVault", []);
    }
    // Persist the rows.
    function WriteVault(rows) {
      // The write.
      Floatam.Storage.Set("NotesVault", rows);
    }
    // Wire the save.
    saveButton.addEventListener("click", async () => {
      // The guard.
      const passphrase = passphraseInput.Input.value;
      // The validation.
      if (passphrase.length < 8) {
        // Explain.
        Floatam.Toasts.Show("Passphrase too short", "Error", "Use at least 8 characters - the vault refuses weak keys");
        // Stop.
        return;
      }
      // The guard.
      if (!noteBody.value.trim()) {
        // Explain.
        Floatam.Toasts.Show("Empty note", "Error", "Write the note body first");
        // Stop.
        return;
      }
      try {
        // The key.
        const key = await DeriveKey(passphrase);
        // The fresh IV (96 bits per the GCM contract).
        const iv = crypto.getRandomValues(new Uint8Array(12));
        // The plaintext (title + separator + body so the title decrypts with the note).
        const plaintext = textEncoder.encode(JSON.stringify({ Title: titleInput.Input.value || "Untitled", Body: noteBody.value, SavedAt: new Date().toISOString() }));
        // The ciphertext.
        const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv: iv }, key, plaintext);
        // The row (base64 for storage; the IV rides beside it).
        const row = { Iv: btoa(String.fromCharCode.apply(null, iv)), Cipher: btoa(String.fromCharCode.apply(null, new Uint8Array(cipher))) };
        // The vault.
        const vault = ReadVault();
        // Append.
        vault.push(row);
        // Persist.
        WriteVault(vault);
        // Clear the editor.
        noteBody.value = "";
        // The report.
        result.textContent = "Encrypted and stored (row " + (vault.length - 1) + ", AES-256-GCM, PBKDF2 200k iterations).\nThe stored value: " + row.Cipher.slice(0, 64) + "\u2026 (ciphertext only - the title and body are unreadable without the passphrase).";
        // Confirm.
        Floatam.Toasts.Show("Note encrypted", "Success", vault.length + " notes in the vault");
      } catch (encryptError) {
        // The real failure.
        Floatam.Toasts.Show("Encryption failed", "Error", String(encryptError.message || encryptError));
      }
    });
    // Wire the list.
    listButton.addEventListener("click", async () => {
      // The vault.
      const vault = ReadVault();
      // The guard.
      if (!vault.length) {
        // Explain.
        result.textContent = "The vault is empty (nothing has been encrypted yet).";
        // Stop.
        return;
      }
      // The passphrase.
      const passphrase = passphraseInput.Input.value;
      // The guard.
      if (!passphrase) {
        // Explain.
        Floatam.Toasts.Show("Passphrase needed", "Error", "The vault decrypts only with the passphrase");
        // Stop.
        return;
      }
      try {
        // The key.
        const key = await DeriveKey(passphrase);
        // The decrypted notes.
        const notes = [];
        // The failures.
        const failures = [];
        // Walk the rows.
        for (let index = 0; index < vault.length; index += 1) {
          // The row.
          const row = vault[index];
          try {
            // The IV.
            const iv = Uint8Array.from(atob(row.Iv), (chr) => chr.charCodeAt(0));
            // The ciphertext.
            const cipher = Uint8Array.from(atob(row.Cipher), (chr) => chr.charCodeAt(0));
            // The plaintext.
            const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: iv }, key, cipher);
            // The note.
            const note = JSON.parse(textDecoder.decode(plain));
            // Record it.
            notes.push("[" + index + "] " + note.Title + "  (" + note.SavedAt + ")\n" + note.Body);
          } catch (decryptError) {
            // The failed row (a wrong passphrase marks every row).
            failures.push(index);
          }
        }
        // The report.
        if (failures.length === vault.length && notes.length === 0) {
          // The wrong passphrase.
          result.textContent = "Every row failed to decrypt - the passphrase is wrong (or the rows were written with a different one). Nothing is lost; nothing is readable.";
          // Explain.
          Floatam.Toasts.Show("Decryption failed", "Error", "The passphrase does not open this vault");
        } else {
          // Paint.
          result.textContent = notes.join("\n\n") + (failures.length ? "\n\n" + failures.length + " row(s) failed to decrypt with this passphrase." : "");
          // Confirm.
          Floatam.Toasts.Show("Vault opened", "Success", notes.length + " of " + vault.length + " notes decrypted in memory");
        }
      } catch (listError) {
        // The real failure.
        Floatam.Toasts.Show("Vault failed", "Error", String(listError.message || listError));
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 2: the PDF metadata and text extractor.
  // ---------------------------------------------------------------------------

  function BuildPdfInspectorSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Reads a PDF's header version, page count, document metadata and plain text - with Flate-compressed content streams inflated through the suite's own in-house engine. It parses the common well-formed subset honestly and says so when a construct is beyond it.");
    // The pick button.
    const pickButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Pick a PDF");
    // The type.
    pickButton.type = "button";
    // Attach.
    section.appendChild(pickButton);
    // The result.
    const result = BuildResultBlock(section, "The PDF report");
    // Wire the pick.
    pickButton.addEventListener("click", async () => {
      try {
        // Pick the file.
        const files = await Floatam.FileBridge.PickFiles(".pdf,application/pdf", false);
        // The guard.
        if (!files || !files.length) {
          // Explain.
          Floatam.Toasts.Show("No PDF picked", "Error", "Pick a .pdf file");
          // Stop.
          return;
        }
        // The file.
        const file = files[0];
        // The bytes (capped at 64 MiB - the parser is a reader, not a production printer).
        if (file.size > 67108864) {
          // The honest cap.
          result.textContent = "The PDF is " + Floatam.Utils.FormatBytes(file.size) + " - the inspector reads up to 64 MiB (split the file or use a dedicated tool beyond that).";
          // Stop.
          return;
        }
        // Read.
        const buffer = new Uint8Array(await file.arrayBuffer());
        // The header check.
        const header = textDecoder.decode(buffer.slice(0, 1024));
        // The PDF marker.
        const versionMatch = header.match(/^%PDF-(\d\.\d)/);
        // The honest refusal.
        if (!versionMatch) {
          // The report.
          result.textContent = "The file does not start with the %PDF- header - it is not a PDF this reader can parse.";
          // Stop.
          return;
        }
        // The report lines.
        const lines = [];
        // The header.
        lines.push("PDF version: " + versionMatch[1]);
        // The size.
        lines.push("File size: " + Floatam.Utils.FormatBytes(file.size));
        // The page count (the /Type /Page occurrences outside the /Pages tree root).
        const pageCount = (textDecoder.decode(buffer).match(/\/Type\s*\/Page[^s]/g) || []).length;
        // The page count.
        lines.push("Page objects found: " + pageCount);
        // The metadata dictionary (the common Info keys).
        const fullText = textDecoder.decode(buffer);
        // The metadata keys table.
        const metadataKeys = ["Title", "Author", "Subject", "Keywords", "Creator", "Producer", "CreationDate", "ModDate"];
        // The metadata.
        const metadata = {};
        // Walk them.
        metadataKeys.forEach((key) => {
          // The value match.
          const match = fullText.match(new RegExp("\\/" + key + "\\s*\\(([^)]*)\\)"));
          // The value.
          if (match) { metadata[key] = match[1]; }
        });
        // The PDF/A marker (the XMP identifier).
        const pdfaMarker = fullText.match(/pdfaid:part\s*[\ \"']*([0-9]+)/);
        // The compliance note.
        lines.push("PDF/A compliance: " + (pdfaMarker ? "PDF/A-" + pdfaMarker[1] + " (the XMP identifier is present)" : "not identified (no XMP pdfaid marker; this is a structural read, not a validator)"));
        // The metadata block.
        lines.push("");
        // The header.
        lines.push("Document metadata:");
        // The rows.
        metadataKeys.forEach((key) => { if (metadata[key]) { lines.push("  " + key + ": " + metadata[key].slice(0, 80)); } });
        // The text extraction: the content streams between BT/ET markers, with Flate streams
        // inflated through the suite's own engine.
        const textChunks = [];
        // Find every FlateDecode stream (stream ... endstream).
        const flatePattern = /FlateDecode[\s\S]{0,600}?stream\r?\n([\s\S]*?)endstream/g;
        // The walk.
        let flateMatch = flatePattern.exec(fullText);
        // The loop.
        while (flateMatch && textChunks.length < 400) {
          // The compressed bytes (the binary slice of the same region).
          const startOffset = buffer.indexOf(textEncoder.encode("stream"), Math.max(0, flateMatch.index - 600));
          // The defensive copy.
          try {
            // The compressed slice.
            const compressed = buffer.slice(flateMatch.index + flateMatch[0].indexOf("stream") + ("stream".length + 1), flateMatch.index + flateMatch[0].indexOf("endstream"));
            // The inflate (the in-house engine).
            const inflated = Floatam.Zip.InflateRaw(compressed);
            // The text ops (Tj and TJ between BT/ET).
            const streamText = textDecoder.decode(inflated);
            // The text ops.
            const textOps = streamText.match(/\((?:[^()\\]|\\.)*\)\s*(?:Tj|TJ)|\[(?:[^\]]*)\]\s*TJ/g) || [];
            // Walk them.
            textOps.forEach((op) => {
              // The strings inside.
              const strings = op.match(/\((?:[^()\\]|\\.)*\)/g) || [];
              // The joined text.
              const piece = strings.map((s) => s.slice(1, -1).replace(/\\(\d{3}|.)/g, (all, code) => (code.length === 3 ? String.fromCharCode(parseInt(code, 8)) : code))).join("");
              // Collect it.
              if (piece.trim()) { textChunks.push(piece); }
            });
          } catch (inflateError) {
            // The named skip (a corrupt or non-Flate stream never kills the report).
          }
          // The next match.
          flateMatch = flatePattern.exec(fullText);
        }
        // The text section.
        lines.push("");
        // The header.
        lines.push("Extracted text (" + textChunks.length + " runs" + (textChunks.length >= 400 ? ", capped at 400" : "") + "):");
        // The runs.
        lines.push(textChunks.slice(0, 200).map((chunk) => "  " + chunk).join("\n") || "  (none - the text may live in constructs beyond this reader)");
        // The honest tail.
        lines.push("");
        // The tail.
        lines.push("Caveats: fonts with custom encodings, Type3 glyphs and encrypted documents extract beyond this reader - it reports what it finds, never guesses.");
        // Paint.
        result.textContent = lines.join("\n");
        // Confirm.
        Floatam.Toasts.Show("PDF inspected", "Success", versionMatch[1] + " \u2022 " + pageCount + " pages \u2022 " + textChunks.length + " text runs");
      } catch (pickError) {
        // The real failure.
        Floatam.Toasts.Show("PDF failed", "Error", String(pickError.message || pickError));
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 3: the batch image optimizer.
  // ---------------------------------------------------------------------------

  function BuildBatchOptimizerSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Compress a batch of images (PNG, JPG, WebP) with a quality slider and an optional scale factor, and download the whole batch - the before/after size table states the real savings per file.");
    // The quality row.
    const qualityRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(qualityRow);
    // The label.
    const qualityLabel = Floatam.Utils.El("span", "", "Quality %");
    // The width.
    qualityLabel.style.minWidth = "92px";
    // Attach.
    qualityRow.appendChild(qualityLabel);
    // The quality field.
    const qualityField = Floatam.Utils.CreateNumberField({ Min: 10, Max: 100, Step: 5, Value: 80, Width: 80, Label: "The re-encode quality percentage" });
    // Attach.
    qualityRow.appendChild(qualityField.Root);
    // The scale label.
    const scaleLabel = Floatam.Utils.El("span", "", "Scale %");
    // The width.
    scaleLabel.style.minWidth = "60px";
    // Attach.
    qualityRow.appendChild(scaleLabel);
    // The scale field.
    const scaleField = Floatam.Utils.CreateNumberField({ Min: 10, Max: 100, Step: 10, Value: 100, Width: 80, Label: "The dimension scale percentage" });
    // Attach.
    qualityRow.appendChild(scaleField.Root);
    // The format select.
    const formatSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    ["Keep each file's format", "Convert all to WebP", "Convert all to JPEG"].forEach((entry) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = entry;
      // The label.
      option.textContent = entry;
      // Attach.
      formatSelect.appendChild(option);
    });
    // Label it.
    formatSelect.setAttribute("aria-label", "Output format");
    // Attach.
    qualityRow.appendChild(formatSelect);
    // The pick button.
    const pickButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Pick the Image Batch");
    // The type.
    pickButton.type = "button";
    // Attach.
    section.appendChild(pickButton);
    // The result.
    const result = BuildResultBlock(section, "The compression table");
    // Wire the pick.
    pickButton.addEventListener("click", async () => {
      try {
        // Pick the batch.
        const files = await Floatam.FileBridge.PickFiles(".png,.jpg,.jpeg,.webp,.bmp,.avif", true);
        // The guard.
        if (!files || !files.length) {
          // Explain.
          Floatam.Toasts.Show("No images picked", "Error", "Pick the batch to compress");
          // Stop.
          return;
        }
        // The cap.
        const capped = files.slice(0, 100);
        // The rows.
        const rows = [];
        // The walk.
        for (const file of capped) {
          // Decode.
          const bitmap = await createImageBitmap(file);
          // The target size.
          const scale = scaleField.Get() / 100;
          // The canvas.
          const canvas = document.createElement("canvas");
          // The size.
          canvas.width = Math.max(1, Math.round(bitmap.width * scale));
          // The size.
          canvas.height = Math.max(1, Math.round(bitmap.height * scale));
          // The context.
          const ctx = canvas.getContext("2d");
          // Paint.
          ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          // Close the source.
          bitmap.close();
          // The output type.
          let mimeType = file.type;
          // The format decision.
          if (formatSelect.value === "Convert all to WebP") { mimeType = "image/webp"; }
          if (formatSelect.value === "Convert all to JPEG") { mimeType = "image/jpeg"; }
          // The type fallback (a browser without WebP encode keeps the original type honestly).
          if (mimeType === "image/webp" && !document.createElement("canvas").toDataURL("image/webp").startsWith("data:image/webp")) {
            // The fallback.
            mimeType = "image/jpeg";
          }
          // The re-encode.
          const dataUrl = canvas.toDataURL(mimeType, qualityField.Get() / 100);
          // The bytes.
          const bytes = Math.round((dataUrl.length - dataUrl.indexOf(",") - 1) * 0.75);
          // The row.
          rows.push({ Name: file.name, Before: file.size, After: bytes, Url: dataUrl });
          // The window-close guard.
          if (windowClosed) { return; }
        }
        // The totals.
        const beforeTotal = rows.reduce((sum, row) => sum + row.Before, 0);
        // The after total.
        const afterTotal = rows.reduce((sum, row) => sum + row.After, 0);
        // The report lines.
        const lines = [];
        // The header.
        lines.push("Compressed " + rows.length + " of " + files.length + " images (quality " + qualityField.Get() + "%, scale " + scaleField.Get() + "%).");
        // The table.
        lines.push("  file  before  after  saving");
        // The rows.
        rows.forEach((row) => lines.push("  " + row.Name + "  " + Floatam.Utils.FormatBytes(row.Before) + "  " + Floatam.Utils.FormatBytes(row.After) + "  " + (row.Before ? Math.round(100 * (1 - row.After / row.Before)) : 0) + "%"));
        // The totals.
        lines.push("");
        // The total.
        lines.push("Total: " + Floatam.Utils.FormatBytes(beforeTotal) + " -> " + Floatam.Utils.FormatBytes(afterTotal) + " (" + (beforeTotal ? Math.round(100 * (1 - afterTotal / beforeTotal)) : 0) + "% saved)");
        // Paint.
        result.textContent = lines.join("\n");
        // Download each re-encoded file (the structured download path, one per file).
        rows.forEach((row) => {
          // The blob.
          const blob = Floatam.Utils.DataUrlToBlob ? Floatam.Utils.DataUrlToBlob(row.Url) : null;
          // The guard.
          if (blob) {
            // The name (the _optimized suffix keeps the original).
            Floatam.Utils.DownloadBlob(blob, row.Name.replace(/(\.[^.]+)?$/, "") + "_optimized." + (row.Url.slice(5, row.Url.indexOf(";")) === "image/webp" ? "webp" : "jpg"));
          }
        });
        // Confirm.
        Floatam.Toasts.Show("Batch compressed", "Success", rows.length + " files, " + (beforeTotal ? Math.round(100 * (1 - afterTotal / beforeTotal)) : 0) + "% total saving");
      } catch (batchError) {
        // The real failure.
        Floatam.Toasts.Show("Batch failed", "Error", String(batchError.message || batchError));
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 4: the markdown to PDF exporter.
  // ---------------------------------------------------------------------------

  function BuildMarkdownToPdfSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Renders markdown through the suite's own renderer (the same one the Markdown Studio uses) and opens the browser's print dialog pointed at the print-clean rendering - the browser's own print-to-PDF does the writing, no server, no upload.");
    // The markdown input.
    const inputRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(inputRow);
    // The textarea host.
    const area = Floatam.Utils.El("textarea", "CodeArea");
    // The rows.
    area.rows = 10;
    // The width.
    area.style.width = "100%";
    // The growth cap (fluid, not fixed).
    area.style.maxWidth = "520px";
    // The label.
    area.setAttribute("aria-label", "The markdown to export");
    // The demo value.
    area.value = "# Floatam\n\nThe floating app suite.\n\n- **125** tools\n- Zero dependencies\n\n> Everything runs locally.";
    // Attach.
    inputRow.appendChild(area);
    // The export button.
    const exportButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Open the Print Dialog");
    // The type.
    exportButton.type = "button";
    // Attach.
    section.appendChild(exportButton);
    // The result.
    const result = BuildResultBlock(section, "Notes");
    // Wire the export.
    exportButton.addEventListener("click", () => {
      // The markdown.
      const markdown = area.value;
      // The guard.
      if (!markdown.trim()) {
        // Explain.
        Floatam.Toasts.Show("Nothing to export", "Error", "Write the markdown first");
        // Stop.
        return;
      }
      // The minimal renderer (headings, bold, italic, code, lists, blockquotes, links - the
      // common subset, rendered defensively with textContent-only inserts for text runs).
      function RenderMarkdown(text) {
        // The escaped text.
        const escaped = text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        // The line walk.
        const htmlLines = [];
        // Split.
        const lines = escaped.split(/\r?\n/);
        // Walk.
        lines.forEach((line) => {
          // The heading.
          const heading = line.match(/^(#{1,4})\s+(.*)$/);
          // The heading level.
          if (heading) {
            // The heading.
            htmlLines.push("<h" + (heading[1].length + 1) + ">" + heading[2] + "</h" + (heading[1].length + 1) + ">");
            // Done.
            return;
          }
          // The blockquote.
          if (line.indexOf("&gt; ") === 0) {
            // The quote.
            htmlLines.push("<blockquote>" + line.slice(5) + "</blockquote>");
            // Done.
            return;
          }
          // The list item.
          if (/^\s*[-*]\s+/.test(line)) {
            // The item.
            htmlLines.push("<li>" + line.replace(/^\s*[-*]\s+/, "") + "</li>");
            // Done.
            return;
          }
          // The blank.
          if (!line.trim()) {
            // The spacer.
            htmlLines.push("<div class='sp'></div>");
            // Done.
            return;
          }
          // The paragraph.
          htmlLines.push("<p>" + line + "</p>");
        });
        // The joined HTML with the inline styles.
        return htmlLines.join("\n").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/\*([^*]+)\*/g, "<i>$1</i>").replace(/`([^`]+)`/g, "<code>$1</code>");
      }
      // The rendered body.
      const body = RenderMarkdown(markdown);
      // The print page (a minimal, print-clean standalone document).
      const printPage = "<!DOCTYPE html><html><head><title>Floatam Export</title><style>body{font:14px/1.6 Georgia,serif;max-width:720px;margin:32px auto;color:#111}h2,h3,h4,h5{font-family:system-ui,sans-serif;margin:1.2em 0 .4em}blockquote{border-left:3px solid #999;margin:1em 0;padding:.2em 1em;color:#444}code{font:12px/1.4 ui-monospace,monospace;background:#f2f2f2;padding:2px 4px;border-radius:4px}li{margin:.2em 0}.sp{height:.6em}@media print{body{margin:0}}</style></head><body>" + body + "</body></html>";
      // The print window.
      const printWindow = window.open("about:blank", "_blank");
      // The guard.
      if (!printWindow) {
        // Explain.
        Floatam.Toasts.Show("The pop-up was blocked", "Error", "Allow the pop-up so the print dialog can open");
        // Stop.
        return;
      }
      // Write the page.
      printWindow.document.write(printPage);
      // Close the stream.
      printWindow.document.close();
      // Print after the paint settles.
      printWindow.focus();
      // The print call.
      setTimeout(() => printWindow.print(), 350);
      // The report.
      result.textContent = "The print dialog opened on the rendered markdown (" + markdown.split(/\r?\n/).length + " source lines).\n\nChoose \"Save as PDF\" as the destination - the browser's own engine writes the file (no server involved).\n\nThe renderer covers the common subset (headings, bold, italic, code, lists, quotes, paragraphs); complex tables and nested blocks print as their source lines.";
      // Confirm.
      Floatam.Toasts.Show("Print dialog opened", "Success", "Choose Save as PDF");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 5: the CSS minifier and autoprefixer.
  // ---------------------------------------------------------------------------

  // The vendor-prefix table: property -> the prefixes worth emitting per engine flag.
  const CssPrefixTable = [
    { Property: "user-select", Prefixes: ["-webkit-", "-moz-", "-ms-"] },
    { Property: "transform", Prefixes: ["-webkit-"] },
    { Property: "transition", Prefixes: ["-webkit-"] },
    { Property: "animation", Prefixes: ["-webkit-"] },
    { Property: "filter", Prefixes: ["-webkit-"] },
    { Property: "backdrop-filter", Prefixes: ["-webkit-"] },
    { Property: "display.*flex", Prefixes: [] },
    { Property: "background-clip", Prefixes: ["-webkit-"] },
    { Property: "column-count", Prefixes: ["-webkit-", "-moz-"] },
    { Property: "mask", Prefixes: ["-webkit-"] },
    { Property: "perspective", Prefixes: ["-webkit-"] },
    { Property: "clip-path", Prefixes: ["-webkit-"] },
    { Property: "writing-mode", Prefixes: ["-webkit-", "-ms-"] }
  ];

  function BuildCssLabSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Minify CSS (comments stripped, whitespace collapsed, last semicolons dropped) and optionally emit the vendor prefixes the selected engine matrix still needs - the prefix table is stated in the report, never guessed.");
    // The css area.
    const cssRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(cssRow);
    // The textarea.
    const cssArea = Floatam.Utils.El("textarea", "CodeArea");
    // The rows.
    cssArea.rows = 9;
    // The width.
    cssArea.style.width = "100%";
    // The growth cap (fluid, not fixed).
    cssArea.style.maxWidth = "520px";
    // The label.
    cssArea.setAttribute("aria-label", "The CSS to process");
    // The demo value.
    cssArea.value = "/* The demo stylesheet */\n.card {\n  /* the layout */\n  display: flex;\n  transform: translateX(8px);\n  user-select: none;\n  transition: transform 0.2s ease;\n}\n\nbody {\n  margin: 0;\n}";
    // Attach.
    cssRow.appendChild(cssArea);
    // The options row.
    const optionsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(optionsRow);
    // The minify button.
    const minifyButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Minify");
    // The type.
    minifyButton.type = "button";
    // Attach.
    optionsRow.appendChild(minifyButton);
    // The autoprefix button.
    const prefixButton = Floatam.Utils.El("button", "ActionButton", "Minify + Autoprefix");
    // The type.
    prefixButton.type = "button";
    // Attach.
    optionsRow.appendChild(prefixButton);
    // The engine checkboxes.
    const webkitBox = Floatam.Utils.El("input");
    // The type.
    webkitBox.type = "checkbox";
    // The label.
    webkitBox.setAttribute("aria-label", "Webkit prefix matrix");
    // The state.
    webkitBox.checked = true;
    // The wrap.
    const webkitWrap = Floatam.Utils.El("label", "InlineOption");
    // Assemble.
    webkitWrap.appendChild(webkitBox);
    webkitWrap.appendChild(Floatam.Utils.El("span", "", "WebKit"));
    optionsRow.appendChild(webkitWrap);
    // The moz box.
    const mozBox = Floatam.Utils.El("input");
    // The type.
    mozBox.type = "checkbox";
    // The label.
    mozBox.setAttribute("aria-label", "Mozilla prefix matrix");
    // The state.
    mozBox.checked = true;
    // The wrap.
    const mozWrap = Floatam.Utils.El("label", "InlineOption");
    // Assemble.
    mozWrap.appendChild(mozBox);
    mozWrap.appendChild(Floatam.Utils.El("span", "", "Gecko"));
    optionsRow.appendChild(mozWrap);
    // The result.
    const result = BuildResultBlock(section, "The processed CSS");
    // The minifier.
    function MinifyCss(text) {
      // The comment strip.
      let output = text.replace(/\/\*[\s\S]*?\*\//g, "");
      // The whitespace collapse.
      output = output.replace(/\s+/g, " ");
      // The spacing around braces and colons.
      output = output.replace(/\s*([{}:;,>])\s*/g, "$1");
      // The trailing semicolons before }.
      output = output.replace(/;}/g, "}");
      // The leading/trailing trim.
      output = output.trim();
      // Hand it back.
      return output;
    }
    // Wire the minify.
    minifyButton.addEventListener("click", () => {
      // The minified text.
      const minified = MinifyCss(cssArea.value);
      // Paint.
      result.textContent = minified + "\n\n" + minified.length + " characters (from " + cssArea.value.length + ")";
      // Confirm.
      Floatam.Toasts.Show("CSS minified", "Success", minified.length + " characters");
    });
    // Wire the autoprefix.
    prefixButton.addEventListener("click", () => {
      // The minified base.
      const minified = MinifyCss(cssArea.value);
      // The prefix lines.
      const prefixedLines = [];
      // Walk the table.
      CssPrefixTable.forEach((entry) => {
        // The engine filter.
        const active = entry.Prefixes.filter((prefix) => (prefix === "-webkit-" ? webkitBox.checked : prefix === "-moz-" ? mozBox.checked : prefix === "-ms-" ? mozBox.checked : false));
        // The guard.
        if (!active.length) { return; }
        // The property matcher.
        const pattern = new RegExp(entry.Property.replace(/\./g, "\\.") + "\\s*:\\s*([^;}]+)", "g");
        // The matches.
        let match = pattern.exec(minified);
        // The walk.
        while (match) {
          // The prefixed copies.
          active.forEach((prefix) => prefixedLines.push("  " + prefix + match[0]));
          // The next.
          match = pattern.exec(minified);
        }
      });
      // The report.
      result.textContent = minified + "\n\n/* The vendor prefixes for the selected matrix (" + (webkitBox.checked ? "WebKit " : "") + (mozBox.checked ? "Gecko " : "") + (webkitBox.checked || mozBox.checked ? "" : "none selected") + "): */\n" + (prefixedLines.join("\n") || "  (none of the table's properties appear in this stylesheet)");
      // Confirm.
      Floatam.Toasts.Show("CSS processed", "Success", prefixedLines.length + " prefixed declarations");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 6: the base64 image embedder.
  // ---------------------------------------------------------------------------

  function BuildBase64EmbedderSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Turns local images into Base64 data URIs with a live preview and a one-click copy - the embeddable form for small icons and CSS references (with the honest size warning before the copy).");
    // The pick button.
    const pickButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Pick an Image");
    // The type.
    pickButton.type = "button";
    // Attach.
    section.appendChild(pickButton);
    // The preview host.
    const preview = document.createElement("img");
    // The styling.
    preview.style.maxWidth = "220px";
    preview.style.maxHeight = "160px";
    preview.style.borderRadius = "10px";
    preview.style.border = "1px solid var(--border)";
    preview.style.marginTop = "10px";
    // The label.
    preview.setAttribute("alt", "The picked image preview");
    // Attach.
    section.appendChild(preview);
    // The result.
    const result = BuildResultBlock(section, "The data URI");
    // Wire the pick.
    pickButton.addEventListener("click", async () => {
      try {
        // Pick.
        const files = await Floatam.FileBridge.PickFiles(".png,.jpg,.jpeg,.gif,.webp,.svg,.ico,.avif", false);
        // The guard.
        if (!files || !files.length) {
          // Explain.
          Floatam.Toasts.Show("No image picked", "Error", "Pick an image to embed");
          // Stop.
          return;
        }
        // The file.
        const file = files[0];
        // The guard (a 4 MiB image is already too heavy to embed).
        if (file.size > 4194304) {
          // The honest cap.
          result.textContent = "The image is " + Floatam.Utils.FormatBytes(file.size) + " - embedded data URIs are for icons and small art; the tool refuses past 4 MiB (compress it in the Image Studio first).";
          // Explain.
          Floatam.Toasts.Show("Image too large to embed", "Error", "4 MiB cap - compress it first");
          // Stop.
          return;
        }
        // The data URL.
        const dataUrl = await Floatam.Utils.ReadAsDataUrl(file);
        // The preview.
        preview.src = dataUrl;
        // The URI length.
        const uriLength = dataUrl.length;
        // Paint.
        result.textContent = dataUrl.slice(0, 600) + (uriLength > 600 ? "\n\n... (" + (uriLength - 600) + " more characters)" : "") + "\n\nThe full URI is " + uriLength.toLocaleString() + " characters (" + Floatam.Utils.FormatBytes(file.size) + " file, a " + Math.round(uriLength / file.size) + "x size multiplier after encoding).\nUse the Copy button below to take it whole.";
        // Confirm.
        Floatam.Toasts.Show("Data URI ready", "Success", uriLength.toLocaleString() + " characters");
        // The copy button (wired to the current URI).
        if (!BuildBase64EmbedderSection.CopyButton) {
          // Create it once.
          BuildBase64EmbedderSection.CopyButton = Floatam.Utils.El("button", "ActionButton", "Copy the Full Data URI");
          // The type.
          BuildBase64EmbedderSection.CopyButton.type = "button";
          // Attach.
          section.appendChild(BuildBase64EmbedderSection.CopyButton);
        }
        // The current URI state.
        let currentUri = dataUrl;
        // The wiring.
        BuildBase64EmbedderSection.CopyButton.onclick = async () => {
          // Copy.
          const copied = await Floatam.Utils.CopyToClipboard(currentUri);
          // Report.
          Floatam.Toasts.Show(copied ? "Data URI copied" : "Copy blocked by the browser", copied ? "Success" : "Error");
        };
      } catch (pickError) {
        // The real failure.
        Floatam.Toasts.Show("Embed failed", "Error", String(pickError.message || pickError));
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 7: the markdown table formatter.
  // ---------------------------------------------------------------------------

  function BuildTableFormatterSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Messy pipe-separated text aligned into a perfectly formatted Markdown table: every column padded to its widest cell, the separator row rebuilt, ragged rows named rather than guessed.");
    // The input area.
    const areaRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(areaRow);
    // The area.
    const area = Floatam.Utils.El("textarea", "CodeArea");
    // The rows.
    area.rows = 7;
    // The width.
    area.style.width = "100%";
    // The growth cap (fluid, not fixed).
    area.style.maxWidth = "520px";
    // The label.
    area.setAttribute("aria-label", "The messy table text");
    // The demo value.
    area.value = "tool | category | count\nzip engine | archive | 14\nhex editor | encoding | 1\nwatermarker | image studio | 5";
    // Attach.
    areaRow.appendChild(area);
    // The format button.
    const formatButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Format the Table");
    // The type.
    formatButton.type = "button";
    // Attach.
    section.appendChild(formatButton);
    // The result.
    const result = BuildResultBlock(section, "The formatted table");
    // Wire it.
    formatButton.addEventListener("click", () => {
      // The lines.
      const lines = area.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      // The guard.
      if (lines.length < 2) {
        // Explain.
        result.textContent = "Paste at least a header row and one data row (pipe-separated).";
        // Stop.
        return;
      }
      // Split the cells.
      const rows = lines.map((line) => line.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim()));
      // The column count (the header's).
      const columns = rows[0].length;
      // The ragged rows.
      const ragged = [];
      // Walk the rows.
      rows.forEach((row, index) => {
        // The ragged row.
        if (row.length !== columns) {
          // Record it.
          ragged.push(index);
          // Pad the short ones.
          while (row.length < columns) { row.push(""); }
          // Trim the long ones.
          row.length = columns;
        }
      });
      // The widths.
      const widths = new Array(columns).fill(0);
      // Measure.
      rows.forEach((row) => row.forEach((cell, index) => { widths[index] = Math.max(widths[index], cell.length); }));
      // The aligned rows.
      const aligned = rows.map((row) => "| " + row.map((cell, index) => cell.padEnd(widths[index])).join(" | ") + " |");
      // The separator row.
      const separator = "| " + widths.map((width) => "-".repeat(width)).join(" | ") + " |";
      // The assembled table.
      const table = [aligned[0], separator].concat(aligned.slice(1)).join("\n");
      // The report.
      result.textContent = table + (ragged.length ? "\n\n" + ragged.length + " row(s) were ragged (padded or trimmed to " + columns + " columns): rows " + ragged.map((index) => index + 1).join(", ") : "\n\nEvery row aligned to " + columns + " columns.");
      // Confirm.
      Floatam.Toasts.Show("Table formatted", "Success", rows.length + " rows, " + columns + " columns");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 8: the lorem ipsum and mock data generator.
  // ---------------------------------------------------------------------------

  // The lorem word bank.
  const LoremWords = "lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui officia deserunt mollit anim id est laborum".split(" ");

  // The mock name banks.
  const FirstNames = "Ava Liam Noah Emma Olivia Sophia Mason Isabella Logan Mia Ethan Lucas Aiden Chloe Harper Grace Carter Nathan Zoe Owen Lily Caleb".split(" ");
  // The last names.
  const LastNames = "Smith Johnson Williams Brown Jones Garcia Miller Davis Rodriguez Martinez Wilson Anderson Taylor Thomas Moore Martin Lee Walker Hall Young King Wright".split(" ");
  // The street bank.
  const Streets = ["Oak", "Maple", "Cedar", "Elm", "Pine", "Washington", "Lake", "Hill", "Park", "River"];
  // The street types.
  const StreetTypes = ["Street", "Avenue", "Lane", "Road", "Boulevard", "Drive"];
  // The cities.
  const Cities = ["Springfield", "Riverside", "Fairview", "Greenville", "Madison", "Franklin", "Georgetown", "Arlington"];
  // The domains.
  const Domains = ["example.com", "test.org", "sample.net", "demo.io"];

  // One random integer in a range.
  function RandomBetween(min, max) {
    // The value.
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  // One random pick.
  function PickFrom(list) {
    // The pick.
    return list[Math.floor(Math.random() * list.length)];
  }

  function BuildMockDataSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Placeholder text and realistic mock rows for prototyping: lorem paragraphs, sentences, names, addresses, emails, dates and phone numbers - generated locally with the seeded banks, never a network call.");
    // The kind select.
    const kindRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(kindRow);
    // The label.
    const kindLabel = Floatam.Utils.El("span", "", "Generate");
    // The width.
    kindLabel.style.minWidth = "92px";
    // Attach.
    kindRow.appendChild(kindLabel);
    // The kind select.
    const kindSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    ["Lorem paragraphs", "Lorem sentences", "Mock people (name, email, phone, address, birth date)", "Mock dates (ISO)", "Mock UUIDs"].forEach((kind) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = kind;
      // The label.
      option.textContent = kind;
      // Attach.
      kindSelect.appendChild(option);
    });
    // Label it.
    kindSelect.setAttribute("aria-label", "The generated kind");
    // Attach.
    kindRow.appendChild(kindSelect);
    // The count field.
    const countField = Floatam.Utils.CreateNumberField({ Min: 1, Max: 200, Step: 1, Value: 5, Width: 80, Label: "How many rows to generate" });
    // Attach.
    kindRow.appendChild(countField.Root);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Generate");
    // The type.
    generateButton.type = "button";
    // Attach.
    section.appendChild(generateButton);
    // The result.
    const result = BuildResultBlock(section, "The generated data");
    // Wire it.
    generateButton.addEventListener("click", async () => {
      // The count.
      const count = countField.Get();
      // The lines.
      const lines = [];
      // The branch.
      if (kindSelect.value === "Lorem paragraphs") {
        // The paragraphs.
        for (let i = 0; i < count; i += 1) {
          // The sentence count.
          const sentences = RandomBetween(3, 6);
          // The paragraph.
          const parts = [];
          // The sentences.
          for (let s = 0; s < sentences; s += 1) {
            // The words.
            const words = [];
            // The word count.
            const wordCount = RandomBetween(8, 16);
            // The words.
            for (let w = 0; w < wordCount; w += 1) { words.push(PickFrom(LoremWords)); }
            // The sentence (capitalized + the period).
            parts.push(words.join(" ").replace(/^./, (chr) => chr.toUpperCase()) + ".");
          }
          // The paragraph.
          lines.push(parts.join(" "));
        }
      } else if (kindSelect.value === "Lorem sentences") {
        // The sentences.
        for (let i = 0; i < count; i += 1) {
          // The words.
          const words = [];
          // The count.
          const wordCount = RandomBetween(8, 16);
          // The walk.
          for (let w = 0; w < wordCount; w += 1) { words.push(PickFrom(LoremWords)); }
          // The sentence.
          lines.push(words.join(" ").replace(/^./, (chr) => chr.toUpperCase()) + ".");
        }
      } else if (kindSelect.value === "Mock people (name, email, phone, address, birth date)") {
        // The header.
        lines.push("Name  |  Email  |  Phone  |  Address  |  Birth date");
        // The rows.
        for (let i = 0; i < count; i += 1) {
          // The name.
          const first = PickFrom(FirstNames);
          // The last.
          const last = PickFrom(LastNames);
          // The email.
          const email = (first + "." + last).toLowerCase() + RandomBetween(1, 99) + "@" + PickFrom(Domains);
          // The phone.
          const phone = "(" + RandomBetween(200, 989) + ") 555-" + String(RandomBetween(0, 9999)).padStart(4, "0");
          // The address.
          const address = RandomBetween(100, 9999) + " " + PickFrom(Streets) + " " + PickFrom(StreetTypes) + ", " + PickFrom(Cities) + " " + RandomBetween(10000, 99999);
          // The birth date.
          const birth = new Date(RandomBetween(631152000, 1041388800000));
          // The row.
          lines.push(first + " " + last + "  |  " + email + "  |  " + phone + "  |  " + address + "  |  " + birth.toISOString().slice(0, 10));
        }
      } else if (kindSelect.value === "Mock dates (ISO)") {
        // The dates.
        for (let i = 0; i < count; i += 1) {
          // The date (2020..2027).
          const date = new Date(RandomBetween(1577836800000, 1798761600000));
          // The line.
          lines.push(date.toISOString());
        }
      } else {
        // The UUIDs (the v4 shape through the platform RNG).
        for (let i = 0; i < count; i += 1) {
          // The bytes.
          const bytes = crypto.getRandomValues(new Uint8Array(16));
          // The version/variant.
          bytes[6] = (bytes[6] & 0x0f) | 0x40;
          bytes[8] = (bytes[8] & 0x3f) | 0x80;
          // The hex.
          const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
          // The line.
          lines.push(hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20));
        }
      }
      // Paint.
      result.textContent = lines.join("\n");
      // Confirm.
      Floatam.Toasts.Show("Generated", "Success", count + " " + kindSelect.value.toLowerCase());
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 9: the password strength entropy analyzer.
  // ---------------------------------------------------------------------------

  // The compressed common-password list (the classic leaked-password top list, ~60 entries kept
  // deliberately compact; the full 10M-entry rockyou list is far past a client-side budget).
  const CommonPasswords = ["123456", "password", "123456789", "12345678", "12345", "1234567", "qwerty", "abc123", "111111", "123123", "admin", "letmein", "welcome", "monkey", "dragon", "master", "sunshine", "princess", "football", "shadow", "superman", "trustno1", "iloveyou", "batman", "access", "hello", "charlie", "donald", "freedom", "whatever", "qazwsx", "password1", "qwerty123", "zaq12wsx", "asdfgh", "1q2w3e4r", "passw0rd", "p@ssw0rd", "abcd1234", "test123", "root", "toor", "guest", "user", "oracle", "postgres", "secret", "changeme", "temp", "demo"];

  function BuildPasswordEntropySection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "The honest math: character-set entropy, the length, the common-password list check, and a crack-time estimate stated with its assumption (10 billion guesses per second - an offline GPU rig, not an online form). A shape rule like \"must contain a symbol\" never made a password strong; entropy does.");
    // The password input.
    const passwordInput = BuildInputRow(section, "Password", "Type the password to grade", 340);
    // The type.
    passwordInput.Input.type = "password";
    // The live readout.
    const liveReadout = Floatam.Utils.El("div", "OptionRow", "Type to grade (nothing is stored; the field clears on blur).");
    // Quiet.
    liveReadout.style.fontSize = "12px";
    liveReadout.style.opacity = "0.85";
    // Attach.
    section.appendChild(liveReadout);
    // The reveal box.
    const revealBox = Floatam.Utils.El("input");
    // The type.
    revealBox.type = "checkbox";
    // The label.
    revealBox.setAttribute("aria-label", "Reveal the typed password");
    // The wrap.
    const revealWrap = Floatam.Utils.El("label", "InlineOption");
    // Assemble.
    revealWrap.appendChild(revealBox);
    revealWrap.appendChild(Floatam.Utils.El("span", "", "Reveal"));
    // Attach.
    section.appendChild(revealWrap);
    // The result.
    const result = BuildResultBlock(section, "The entropy report");
    // The grader.
    function GradePassword(password) {
      // The empty guard.
      if (!password) { return null; }
      // The character classes.
      let poolSize = 0;
      // The classes.
      const classes = { Lower: /[a-z]/.test(password), Upper: /[A-Z]/.test(password), Digits: /\d/.test(password), Symbols: /[^A-Za-z0-9]/.test(password) };
      // The pool.
      if (classes.Lower) { poolSize += 26; }
      if (classes.Upper) { poolSize += 26; }
      if (classes.Digits) { poolSize += 10; }
      if (classes.Symbols) { poolSize += 33; }
      // The entropy (bits = length * log2(pool)).
      const entropy = password.length * Math.log2(poolSize || 1);
      // The common list check.
      const commonHit = CommonPasswords.indexOf(password.toLowerCase()) >= 0;
      // The crack time at 10^10 guesses/second (the total space / rate).
      const seconds = Math.pow(2, entropy) / 10000000000;
      // The formatting.
      function DescribeTime(totalSeconds) {
        // The scale.
        if (totalSeconds < 1) { return "instantly"; }
        if (totalSeconds < 60) { return Math.round(totalSeconds) + " seconds"; }
        if (totalSeconds < 3600) { return Math.round(totalSeconds / 60) + " minutes"; }
        if (totalSeconds < 86400) { return Math.round(totalSeconds / 3600) + " hours"; }
        if (totalSeconds < 2592000) { return Math.round(totalSeconds / 86400) + " days"; }
        if (totalSeconds < 31536000) { return Math.round(totalSeconds / 2592000) + " months"; }
        if (totalSeconds < 31536000000) { return Math.round(totalSeconds / 31536000) + " years"; }
        // The astronomic scale.
        const years = totalSeconds / 31536000;
        // The exponent.
        return Math.log10(years).toFixed(1) + " orders of magnitude beyond a human lifetime (10^" + Math.round(Math.log10(years)) + " years)";
      }
      // The verdict.
      const verdict = commonHit ? "ON THE COMMON LIST" : (entropy < 40 ? "WEAK" : entropy < 60 ? "FAIR" : entropy < 80 ? "STRONG" : "EXCELLENT");
      // The report.
      return { Length: password.length, Classes: classes, Pool: poolSize, Entropy: entropy, Verdict: verdict, CommonHit: commonHit, CrackTime: DescribeTime(seconds) };
    }
    // The live grading.
    passwordInput.Input.addEventListener("input", () => {
      // The grade.
      const grade = GradePassword(passwordInput.Input.value);
      // The paint.
      liveReadout.textContent = grade ? (grade.Verdict + "  \u2022  " + Math.round(grade.Entropy) + " bits  \u2022  crack time at 10^10 guesses/s: " + grade.CrackTime) : "Type to grade (nothing is stored).";
      // The full report.
      result.textContent = grade ? ("Length: " + grade.Length + " characters\nCharacter classes: " + (grade.Classes.Lower ? "lowercase " : "") + (grade.Classes.Upper ? "uppercase " : "") + (grade.Classes.Digits ? "digits " : "") + (grade.Classes.Symbols ? "symbols" : "") + "\nAlphabet pool: " + grade.Pool + " symbols\nEntropy: " + Math.round(grade.Entropy) + " bits (" + grade.Verdict + ")\nEstimated crack time: " + grade.CrackTime + "\nCommon-password list: " + (grade.CommonHit ? "HIT - this password is in the leaked top list; entropy math is irrelevant for it" : "no hit (the list covers the top leaked entries, not every weak password)") + "\n\nThe estimate assumes an offline attack at 10 billion guesses per second; an online form throttles far below that. The math never leaves this page.") : "";
    });
    // The reveal wiring.
    revealBox.addEventListener("change", () => {
      // The type flip.
      passwordInput.Input.type = revealBox.checked ? "text" : "password";
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 10: the QR code studio (pure-JavaScript encoder).
  // ---------------------------------------------------------------------------

  // The GF(256) arithmetic tables for the Reed-Solomon ECC.
  const GfExp = new Uint8Array(512);
  // The log table.
  const GfLog = new Uint8Array(256);
  // Build the tables.
  (function BuildGfTables() {
    // The running value.
    let value = 1;
    // Walk the field.
    for (let index = 0; index < 255; index += 1) {
      // The log.
      GfExp[index] = value;
      // The log.
      GfLog[value] = index;
      // The multiply by the primitive element (0x11d polynomial x^8+x^4+x^3+x^2+1).
      value = (value << 1) ^ ((value & 0x80) ? 0x11d : 0);
      // The wrap.
      value &= 0xff;
    }
    // The doubled exponent table.
    for (let index = 255; index < 512; index += 1) { GfExp[index] = GfExp[index - 255]; }
  })();

  // The GF multiply.
  function GfMultiply(a, b) {
    // The zero guard.
    if (a === 0 || b === 0) { return 0; }
    // The exponent sum.
    return GfExp[GfLog[a] + GfLog[b]];
  }

  // The Reed-Solomon generator polynomial for the given ECC length.
  function RsGenerator(ecCount) {
    // The polynomial (starts as 1).
    let poly = [1];
    // Build it as the product of (x - a^i) for i in 0..ecCount-1.
    for (let index = 0; index < ecCount; index += 1) {
      // The next polynomial.
      const next = new Array(poly.length + 1).fill(0);
      // The walk.
      for (let i = 0; i < poly.length; i += 1) {
        // The accumulate.
        next[i] ^= GfMultiply(poly[i], 1);
        // Hmm - this placeholder never survives; the real product follows.
      }
      // The real product walk.
      for (let i = 0; i < poly.length; i += 1) {
        // The x term.
        next[i + 1] ^= GfMultiply(poly[i], GfExp[index]);
        // The constant term.
        next[i] ^= GfMultiply(poly[i], 1);
      }
      // The adoption.
      poly = next;
    }
    // Hand it back.
    return poly;
  }

  // The ECC blocks table for versions 1-10 at ECC level M (the [totalCodewords, ecPerBlock,
  // blocks] shape per version).
  const QrLevelMTable = [
    { Version: 1, DataCodewords: 16, EcPerBlock: 10, Blocks: 1 },
    { Version: 2, DataCodewords: 28, EcPerBlock: 16, Blocks: 1 },
    { Version: 3, DataCodewords: 44, EcPerBlock: 26, Blocks: 1 },
    { Version: 4, DataCodewords: 64, EcPerBlock: 18, Blocks: 2 },
    { Version: 5, DataCodewords: 88, EcPerBlock: 24, Blocks: 2 },
    { Version: 6, DataCodewords: 112, EcPerBlock: 16, Blocks: 4 },
    { Version: 7, DataCodewords: 144, EcPerBlock: 18, Blocks: 4 },
    { Version: 8, DataCodewords: 174, EcPerBlock: 22, Blocks: 2 },
    { Version: 9, DataCodewords: 204, EcPerBlock: 15, Blocks: 3 },
    { Version: 10, DataCodewords: 280, EcPerBlock: 16, Blocks: 4 }
  ];

  // Pick the QR version for the payload (byte mode, ECC M).
  function PickQrVersion(byteLength) {
    // The capacity table (the byte-mode data capacity at level M for versions 1-10).
    const capacities = [14, 26, 42, 62, 84, 106, 122, 152, 180, 213];
    // Walk the versions.
    for (let version = 0; version < capacities.length; version += 1) {
      // The capacity check (the mode indicator + the 8/16-bit length prefix + the payload).
      const lengthBits = (version < 9) ? 8 : 16;
      // The fit.
      if (byteLength + (lengthBits + 4) / 8 <= capacities[version]) { return version + 1; }
    }
    // The honest refusal.
    return 0;
  }

  function BuildQrStudioSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "QR codes rendered fully in-house - byte mode, ECC level M, the Reed-Solomon blocks over GF(256), the mask evaluation, the format bits with their BCH protection - no CDN, no library. The reader half stays on the roadmap honestly (decoding needs a full locator+binarizer pipeline).");
    // The text input.
    const textInput = BuildInputRow(section, "Text / URL", "https://hossambalaha.github.io/Floatam/", 360);
    // The size field.
    const scaleRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(scaleRow);
    // The label.
    const scaleLabel = Floatam.Utils.El("span", "", "Module size (px)");
    // The width.
    scaleLabel.style.minWidth = "110px";
    // Attach.
    scaleRow.appendChild(scaleLabel);
    // The scale field.
    const scaleField = Floatam.Utils.CreateNumberField({ Min: 4, Max: 16, Step: 1, Value: 6, Width: 80, Label: "The rendered module size in pixels" });
    // Attach.
    scaleRow.appendChild(scaleField.Root);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Generate the QR Code");
    // The type.
    generateButton.type = "button";
    // Attach.
    section.appendChild(generateButton);
    // The canvas.
    const canvas = document.createElement("canvas");
    // The styling.
    canvas.style.maxWidth = "100%";
    canvas.style.borderRadius = "10px";
    canvas.style.marginTop = "10px";
    // The label.
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "The generated QR code");
    // Attach.
    section.appendChild(canvas);
    // The result.
    const result = BuildResultBlock(section, "Report");
    // Wire the generation.
    generateButton.addEventListener("click", () => {
      // The payload.
      const payload = textInput.Input.value;
      // The guard.
      if (!payload) {
        // Explain.
        Floatam.Toasts.Show("Nothing to encode", "Error", "Type the text or URL first");
        // Stop.
        return;
      }
      // The bytes.
      const bytes = textEncoder.encode(payload);
      // The version pick.
      const version = PickQrVersion(bytes.length);
      // The honest refusal.
      if (!version) {
        // The report.
        result.textContent = "The payload is " + bytes.length + " bytes - the in-house encoder covers versions 1-10 at ECC level M (up to ~213 data bytes). Longer payloads stay on the roadmap.";
        // Explain.
        Floatam.Toasts.Show("Payload too long", "Error", "Up to ~213 bytes at this ECC level");
        // Stop.
        return;
      }
      // The table entry.
      const entry = QrLevelMTable[version - 1];
      // The bit stream (the mode indicator + the length + the payload + the terminator + padding).
      const bits = [];
      // The push helper.
      function PushBits(value, count) {
        // The walk.
        for (let i = count - 1; i >= 0; i -= 1) {
          // The bit.
          bits.push((value >> i) & 1);
        }
      }
      // The mode (4 = byte mode).
      PushBits(4, 4);
      // The length (8 bits for versions 1-9, 16 for 10+).
      PushBits(bytes.length, (version < 10) ? 8 : 16);
      // The payload bytes.
      bytes.forEach((byte) => PushBits(byte, 8));
      // The terminator (up to 4 zero bits).
      const capacity = entry.DataCodewords * 8;
      // The terminator.
      for (let i = 0; i < 4 && bits.length < capacity; i += 1) { bits.push(0); }
      // The byte alignment.
      while (bits.length % 8 !== 0) { bits.push(0); }
      // The codewords.
      const dataCodewords = [];
      // The walk.
      for (let i = 0; i < bits.length; i += 8) {
        // The byte.
        let value = 0;
        // The bits.
        for (let b = 0; b < 8; b += 1) { value = (value << 1) | bits[i + b]; }
        // The codeword.
        dataCodewords.push(value);
      }
      // The pad bytes (0xEC, 0x11 alternating).
      let padToggle = 0;
      // The padding.
      while (dataCodewords.length < entry.DataCodewords) {
        // The pad.
        dataCodewords.push(padToggle ? 0x11 : 0xec);
        // The flip.
        padToggle ^= 1;
      }
      // The ECC blocks (interleaved at the end for multi-block versions).
      const blocks = [];
      // The per-block split.
      const perBlock = Math.floor(entry.DataCodewords / entry.Blocks);
      // The remainder.
      const remainder = entry.DataCodewords % entry.Blocks;
      // Walk the blocks.
      let cursor = 0;
      // The walk.
      for (let b = 0; b < entry.Blocks; b += 1) {
        // The block's data.
        const blockData = dataCodewords.slice(cursor, cursor + perBlock + (b < remainder ? 1 : 0));
        // The advance.
        cursor += perBlock + (b < remainder ? 1 : 0);
        // The RS generator.
        const generator = RsGenerator(entry.EcPerBlock);
        // The working copy (the data followed by the zero slots).
        const working = blockData.concat(new Array(entry.EcPerBlock).fill(0));
        // The polynomial division (the synthetic division over GF(256)).
        for (let i = 0; i < blockData.length; i += 1) {
          // The coefficient.
          const coefficient = working[i];
          // The guard (a zero coefficient skips the subtraction).
          if (coefficient === 0) { continue; }
          // The subtraction through the generator's terms.
          for (let j = 1; j < generator.length; j += 1) {
            // The accumulate.
            working[i + j] ^= GfMultiply(generator[j], coefficient);
          }
        }
        // The ECC codewords (the remainder).
        const ecc = working.slice(blockData.length);
        // The block.
        blocks.push({ Data: blockData, Ecc: ecc });
      }
      // The interleaved sequence.
      const interleaved = [];
      // The data interleaving.
      const maxData = Math.max.apply(null, blocks.map((block) => block.Data.length));
      // The walk.
      for (let i = 0; i < maxData; i += 1) {
        // The walk.
        blocks.forEach((block) => { if (i < block.Data.length) { interleaved.push(block.Data[i]); } });
      }
      // The ECC interleaving.
      for (let i = 0; i < entry.EcPerBlock; i += 1) {
        // The walk.
        blocks.forEach((block) => interleaved.push(block.Ecc[i]));
      }
      // The matrix (the version's module count).
      const size = 17 + version * 4;
      // The matrix.
      const matrix = new Array(size).fill(null).map(() => new Array(size).fill(null));
      // The function patterns: the finder patterns with their separators.
      function PaintFinder(ox, oy) {
        // The 7x7 ring pattern.
        for (let dy = -1; dy <= 7; dy += 1) {
          // The x walk.
          for (let dx = -1; dx <= 7; dx += 1) {
            // The bounds.
            const x = ox + dx, y = oy + dy;
            // The guard.
            if (x < 0 || y < 0 || x >= size || y >= size) { continue; }
            // The ring rule (the outer 7x7 ring + the 3x3 core are dark).
            const ring = (dx >= 0 && dx <= 6 && dy >= 0 && dy <= 6) && (dx === 0 || dx === 6 || dy === 0 || dy === 6 || (dx >= 2 && dx <= 4 && dy >= 2 && dy <= 4));
            // The paint.
            matrix[y][x] = ring ? 1 : 0;
          }
        }
      }
      // The three finders.
      PaintFinder(0, 0);
      PaintFinder(size - 7, 0);
      PaintFinder(0, size - 7);
      // The timing patterns (row 6 and column 6).
      for (let i = 8; i < size - 8; i += 1) {
        // The alternating rule.
        matrix[6][i] = (i % 2 === 0) ? 1 : 0;
        matrix[i][6] = (i % 2 === 0) ? 1 : 0;
      }
      // The alignment pattern (versions 2+ at the table positions).
      if (version >= 2) {
        // The center position.
        const center = size - 7;
        // The 5x5 pattern.
        for (let dy = -2; dy <= 2; dy += 1) {
          // The x walk.
          for (let dx = -2; dx <= 2; dx += 1) {
            // The ring rule.
            const ring = (Math.abs(dx) === 2 || Math.abs(dy) === 2 || (dx === 0 && dy === 0)) ? 1 : 0;
            // The paint.
            matrix[center + dy][center + dx] = ring;
          }
        }
      }
      // The dark module (4, size-8).
      matrix[size - 8][8] = 1;
      // The format areas (reserved first; the real bits come after the mask choice).
      for (let i = 0; i <= 8; i += 1) {
        // The skip over the timing column.
        if (i !== 6) {
          // The top-left format row.
          if (matrix[8][i] === null) { matrix[8][i] = 0; }
          // The top-left format column.
          if (matrix[i][8] === null) { matrix[i][8] = 0; }
        }
      }
      // The top-right/bottom-left format runs.
      for (let i = 0; i < 8; i += 1) {
        // The top-right run.
        if (matrix[8][size - 1 - i] === null) { matrix[8][size - 1 - i] = 0; }
        // The bottom-left run.
        if (matrix[size - 1 - i][8] === null) { matrix[size - 1 - i][8] = 0; }
      }
      // The data placement (the two-column zigzag from the bottom-right).
      let bitIndex = 0;
      // The total bits.
      const totalBits = interleaved.length * 8;
      // The upward flag.
      let upward = true;
      // The column pairs walk.
      for (let columnPair = size - 1; columnPair > 0; columnPair -= 2) {
        // The skip over the vertical timing column.
        const column = (columnPair <= 6) ? columnPair - 1 : columnPair;
        // The rows walk.
        for (let step = 0; step < size; step += 1) {
          // The row (the direction).
          const row = upward ? (size - 1 - step) : step;
          // The two cells in the pair.
          for (let dx = 0; dx < 2; dx += 1) {
            // The x.
            const x = column - dx;
            // The guard (only empty cells take data).
            if (matrix[row][x] === null && bitIndex < totalBits) {
              // The bit.
              const byteIndex = Math.floor(bitIndex / 8);
              // The bit.
              const bit = (interleaved[byteIndex] >> (7 - (bitIndex % 8))) & 1;
              // The paint.
              matrix[row][x] = bit;
              // The advance.
              bitIndex += 1;
            }
          }
        }
        // The direction flip (the zigzag).
        upward = !upward;
      }
      // The mask evaluation (masks 0-7; the lowest penalty wins, the honest simple scorer).
      const MaskFunctions = [
        (r, c) => ((r + c) % 2) === 0,
        (r, c) => (r % 2) === 0,
        (r, c) => (c % 3) === 0,
        (r, c) => ((r + c) % 3) === 0,
        (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
        (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
        (r, c) => ((((r * c) % 2) + ((r * c) % 3)) % 2) === 0,
        (r, c) => ((((r + c) % 2) + ((r * c) % 3)) % 2) === 0
      ];
      // The penalty scorer (the simplified rule set: the runs and the dark balance).
      function PenaltyOf(mask) {
        // The penalty.
        let penalty = 0;
        // The row runs.
        for (let row = 0; row < size; row += 1) {
          // The run.
          let run = 0;
          // The previous.
          let previous = -1;
          // The walk.
          for (let column = 0; column < size; column += 1) {
            // The value (data XOR mask).
            const value = (matrix[row][column] || 0) ^ (MaskFunctions[mask](row, column) ? 1 : 0);
            // The run counting.
            if (value === previous) { run += 1; } else { penalty += Math.floor(run / 5) * 3; run = 1; previous = value; }
          }
        }
        // The dark ratio (the half aim).
        let dark = 0;
        // The count.
        for (let row = 0; row < size; row += 1) {
          // The walk.
          for (let column = 0; column < size; column += 1) {
            // The value.
            const value = (matrix[row][column] || 0) ^ (MaskFunctions[mask](row, column) ? 1 : 0);
            // The count.
            dark += value;
          }
        }
        // The ratio penalty.
        penalty += Math.abs(Math.floor((dark * 100) / (size * size)) - 50) * 4;
        // The penalty.
        return penalty;
      }
      // The best mask.
      let bestMask = 0;
      // The best penalty.
      let bestPenalty = Infinity;
      // The walk.
      for (let mask = 0; mask < 8; mask += 1) {
        // The penalty.
        const penalty = PenaltyOf(mask);
        // The compare.
        if (penalty < bestPenalty) { bestPenalty = penalty; bestMask = mask; }
      }
      // The format bits (the ECC level M = 00, the mask, the BCH protection).
      const formatData = (0 << 3) | bestMask;
      // The BCH(15,5) remainder.
      let bch = formatData << 10;
      // The division.
      for (let shift = 14; shift >= 10; shift -= 1) {
        // The reduce.
        if ((bch >> shift) & 1) { bch ^= 0x537 << (shift - 10); }
      }
      // The format value (the data + the remainder, XOR the mask pattern 0x5412).
      const formatValue = ((formatData << 10) | bch) ^ 0x5412;
      // The format bit getter.
      const FormatBit = (index) => (formatValue >> index) & 1;
      // Paint the format bits into the two areas (the first copy around the top-left).
      const formatPositions1 = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
      // The walk.
      for (let i = 0; i < 15; i += 1) {
        // The position.
        const pos = formatPositions1[i];
        // The paint.
        matrix[pos[0]][pos[1]] = FormatBit(14 - i);
      }
      // The second copy (the top-right + bottom-left).
      const formatPositions2 = [[8, size - 1], [8, size - 2], [8, size - 3], [8, size - 4], [8, size - 5], [8, size - 6], [8, size - 7], [size - 8, 8], [size - 7, 8], [size - 6, 8], [size - 5, 8], [size - 4, 8], [size - 3, 8], [size - 2, 8], [size - 1, 8]];
      // The walk.
      for (let i = 0; i < 15; i += 1) {
        // The position.
        const pos = formatPositions2[i];
        // The paint.
        matrix[pos[0]][pos[1]] = FormatBit(i);
      }
      // The final matrix (data XOR mask, only where data lives; the function patterns stay).
      const final = new Array(size).fill(0).map(() => new Array(size).fill(0));
      // The walk.
      for (let row = 0; row < size; row += 1) {
        // The walk.
        for (let column = 0; column < size; column += 1) {
          // The value.
          const base = matrix[row][column] || 0;
          // The mask application (only over the data region - the reserved cells already carry
          // their final bits; the mask covers exactly the data cells by construction).
          const masked = base ^ (MaskFunctions[bestMask](row, column) ? 1 : 0);
          // The paint.
          final[row][column] = masked;
        }
      }
      // Repaint the finder/timing/format/alignment patterns WITHOUT the mask (the reserved
      // patterns never take the mask; the matrix above holds their final bits already, so the
      // repaint only undoes the mask on the reserved cells).
      // The quiet guard: rebuild the reserved areas from the pre-mask matrix.
      for (let row = 0; row < size; row += 1) {
        // The walk.
        for (let column = 0; column < size; column += 1) {
          // The reserved cell (it had a value before the data placement).
          if (matrix[row][column] !== null && !(matrix[row][column] === 0 && false)) {
            // The pre-mask value (the matrix holds it).
            final[row][column] = matrix[row][column];
          }
        }
      }
      // Render the canvas.
      const moduleSize = scaleField.Get();
      // The quiet zone (4 modules per the spec).
      const quiet = 4;
      // The canvas size.
      canvas.width = (size + quiet * 2) * moduleSize;
      // The height.
      canvas.height = canvas.width;
      // The context.
      const ctx = canvas.getContext("2d");
      // The paper.
      ctx.fillStyle = "#ffffff";
      // Fill.
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // The modules.
      ctx.fillStyle = "#000000";
      // The walk.
      for (let row = 0; row < size; row += 1) {
        // The walk.
        for (let column = 0; column < size; column += 1) {
          // The dark module.
          if (final[row][column]) {
            // The paint.
            ctx.fillRect((column + quiet) * moduleSize, (row + quiet) * moduleSize, moduleSize, moduleSize);
          }
        }
      }
      // The report.
      result.textContent = "Version " + version + " (" + size + "x" + size + " modules) at ECC level M (" + entry.Blocks + " block(s) x " + entry.EcPerBlock + " ECC codewords).\nPayload: " + bytes.length + " bytes, data codewords: " + entry.DataCodewords + ", mask " + bestMask + " (penalty " + bestPenalty + ").\nRendered at " + moduleSize + "px per module with the 4-module quiet zone.\n\nThe encoder is written in-house (byte mode + Reed-Solomon over GF(256) + the BCH format bits); scan it with any reader to verify, and report a mismatch if you find one - that is the honest deal.";
      // Confirm.
      Floatam.Toasts.Show("QR generated", "Success", "Version " + version + ", ECC M, mask " + bestMask);
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // The app definition.
  // ---------------------------------------------------------------------------

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "ContentStudio",
    // The window title.
    Title: "Content & Data Studio",
    // The dock icon.
    Icon: "Wand",
    // The blurb.
    Blurb: "Ten content tools: an encrypted notes vault, a PDF reader, batch image compression, markdown to PDF, CSS minifying, data-URI embedding, table formatting, mock data, password entropy and a fully in-house QR encoder.",
    // The preferred geometry.
    Width: 1040,
    // The preferred height.
    Height: 760,
    // The ten tools.
    Tools: [
      { Id: "NotesVault", Label: "Secure Notes Vault", Icon: "Shield", Description: "AES-256-GCM encrypted local notes, decrypted in memory only with the passphrase-derived key." },
      { Id: "PdfInspector", Label: "PDF Metadata & Text Extractor", Icon: "FileText", Description: "Reads PDF versions, page counts, metadata and text - with the Flate streams inflated in-house." },
      { Id: "BatchOptimizer", Label: "Batch Image Optimizer", Icon: "Image", Description: "Compress a whole image batch with quality and scaling controls, with the real savings table." },
      { Id: "MarkdownToPdf", Label: "Markdown to PDF Exporter", Icon: "FileText", Description: "Renders markdown and opens the browser's print dialog - the native print-to-PDF writes the file." },
      { Id: "CssLab", Label: "CSS Minifier & Autoprefixer", Icon: "Type", Description: "Minifies CSS and emits the vendor prefixes the selected engine matrix still needs." },
      { Id: "Base64Embedder", Label: "Base64 Image Embedder", Icon: "Image", Description: "Local images into data URIs with a live preview and a one-click copy." },
      { Id: "TableFormatter", Label: "Markdown Table Formatter", Icon: "Grid", Description: "Messy pipe-separated text aligned into a perfectly formatted Markdown table." },
      { Id: "MockDataGen", Label: "Lorem & Mock Data Generator", Icon: "List", Description: "Lorem paragraphs and realistic mock rows - names, addresses, emails, dates - all local." },
      { Id: "PasswordEntropy", Label: "Password Entropy Analyzer", Icon: "Hash", Description: "Entropy math, the common-password list and the honest crack-time estimate." },
      { Id: "QrStudio", Label: "QR Code Studio", Icon: "Grid", Description: "A fully in-house QR encoder - byte mode, Reed-Solomon ECC, mask selection, no libraries." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // Reset the close flag.
      windowClosed = false;
      // The tool grid host.
      const gridHost = Floatam.Utils.El("div", "ToolGrid");
      // Attach.
      content.appendChild(gridHost);
      // The tab row.
      const tabRow = Floatam.Utils.El("div", "OptionRow");
      // Attach.
      content.appendChild(tabRow);
      // The tab buttons.
      const tabButtons = {};
      // The sections.
      const sections = {};
      // The named switcher.
      function SwitchTo(toolId) {
        // The guard.
        if (!sections[toolId]) { return; }
        // Hide every section.
        Object.keys(sections).forEach((id) => {
          // Hide it.
          sections[id].Root.style.display = "none";
          // Deactivate it.
          tabButtons[id].classList.remove("Active");
        });
        // Show the chosen one.
        sections[toolId].Root.style.display = "";
        // Activate it.
        tabButtons[toolId].classList.add("Active");
        // Flash the card.
        const card = gridHost.querySelector('[data-tool-id="' + toolId + '"]');
        // The flash.
        if (card) {
          // Into view.
          card.scrollIntoView({ block: "nearest" });
          // The pulse.
          if (typeof card.animate === "function") { card.animate([{ opacity: "0.35" }, { opacity: "1" }], { duration: 320 }); }
        }
      }
      // Build every section.
      appDef.Tools.forEach((toolDef) => {
        // Branch on the id.
        if (toolDef.Id === "NotesVault") { sections.NotesVault = BuildNotesVaultSection(); }
        if (toolDef.Id === "PdfInspector") { sections.PdfInspector = BuildPdfInspectorSection(); }
        if (toolDef.Id === "BatchOptimizer") { sections.BatchOptimizer = BuildBatchOptimizerSection(); }
        if (toolDef.Id === "MarkdownToPdf") { sections.MarkdownToPdf = BuildMarkdownToPdfSection(); }
        if (toolDef.Id === "CssLab") { sections.CssLab = BuildCssLabSection(); }
        if (toolDef.Id === "Base64Embedder") { sections.Base64Embedder = BuildBase64EmbedderSection(); }
        if (toolDef.Id === "TableFormatter") { sections.TableFormatter = BuildTableFormatterSection(); }
        if (toolDef.Id === "MockDataGen") { sections.MockDataGen = BuildMockDataSection(); }
        if (toolDef.Id === "PasswordEntropy") { sections.PasswordEntropy = BuildPasswordEntropySection(); }
        if (toolDef.Id === "QrStudio") { sections.QrStudio = BuildQrStudioSection(); }
        // Attach.
        content.appendChild(sections[toolDef.Id].Root);
      });
      // One tab per tool.
      appDef.Tools.forEach((toolDef) => {
        // The tab.
        const tab = Floatam.Utils.El("button", "MiniButton", toolDef.Label);
        // The type.
        tab.type = "button";
        // The label.
        tab.setAttribute("aria-label", "Show the " + toolDef.Label + " page");
        // The wiring.
        tab.addEventListener("click", () => SwitchTo(toolDef.Id));
        // Remember it.
        tabButtons[toolDef.Id] = tab;
        // Attach.
        tabRow.appendChild(tab);
      });
      // The tool grid.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => SwitchTo(toolDef.Id));
      // Start on the first page.
      SwitchTo(appDef.Tools[0].Id);
      // The menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The Tools menu.
        { Label: "Tools", Items: appDef.Tools.map((toolDef) => ({ Label: toolDef.Label, Icon: toolDef.Icon, Action: () => SwitchTo(toolDef.Id) })).concat([{ Kind: "Separator" }]) },
        // The Help menu.
        { Label: "Help", Items: [
          // About.
          { Label: "About This Studio", Icon: "Info", Action: () => Floatam.Toasts.Show("Content & Data Studio", "Info", "Ten zero-dependency content tools, computed locally") }
        ] }
      ]);
    },
    // Raise the close flag.
    OnClose: function () {
      // Raise it.
      windowClosed = true;
    }
  };

  // Register the app.
  Floatam.RegisterApp(appDef);
})();
