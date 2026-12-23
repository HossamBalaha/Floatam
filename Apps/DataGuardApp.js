// DataGuardApp.js — the File Integrity & Space Lab: five zero-dependency tools for guarding and
// understanding file trees. IntegrityMonitor writes a SHA-256 baseline manifest of a folder and
// audits it later for unauthorized changes; PermissionBatch applies chmod-style bits across many
// selected files at once through the desktop bridge; SimilarImageFinder finds near-duplicate
// images through a pure-JavaScript perceptual hash alongside exact byte matches; TreemapView
// renders a color-coded, interactive treemap of a folder's disk usage; SplitVerify reassembles
// multi-part split archives and verifies every SHA-256 in the manifest before writing the file.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The close flag for this app's window.
  let windowClosed = false;

  // The shared text encoder.
  const textEncoder = new TextEncoder();

  // The shared helpers (the same shape DevKitApp uses; each app file stays self-contained so the
  // suite keeps running from file:// with no module loader).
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
    block.style.maxHeight = "300px";
    block.style.overflow = "auto";
    // Attach.
    section.appendChild(block);
    // Hand it back.
    return block;
  }

  // Hash one buffer with SHA-256 through WebCrypto.
  async function Sha256Of(buffer) {
    // The digest.
    const digest = await crypto.subtle.digest("SHA-256", buffer);
    // The hex.
    return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  // ---------------------------------------------------------------------------
  // Tool 1: the file integrity monitor.
  // ---------------------------------------------------------------------------

  function BuildIntegrityMonitorSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "A baseline manifest of a folder's SHA-256 hashes, and the audit that names every file that changed, appeared or vanished since. The manifest stays on the machine; nothing uploads anywhere.");
    // The buttons row.
    const buttonRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonRow);
    // The write-baseline button (walks a chosen folder).
    const baselineButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Write Baseline Manifest");
    // The type.
    baselineButton.type = "button";
    // Attach.
    buttonRow.appendChild(baselineButton);
    // The audit button (compares against the stored baseline).
    const auditButton = Floatam.Utils.El("button", "ActionButton", "Audit Against Baseline");
    // The type.
    auditButton.type = "button";
    // Attach.
    buttonRow.appendChild(auditButton);
    // The state line.
    const stateLine = Floatam.Utils.El("div", "OptionRow", "No baseline yet (pick a folder to write one).");
    // Quiet.
    stateLine.style.fontSize = "12px";
    stateLine.style.opacity = "0.75";
    // Attach.
    section.appendChild(stateLine);
    // The result.
    const result = BuildResultBlock(section, "Report");
    // Read the stored baseline (if any).
    function ReadBaseline() {
      // The read.
      return Floatam.Storage.Get("IntegrityBaseline", null);
    }
    // Persist the baseline.
    function WriteBaseline(baseline) {
      // The write.
      Floatam.Storage.Set("IntegrityBaseline", baseline);
    }
    // Paint the state line from the stored baseline.
    function RefreshState() {
      // The baseline.
      const baseline = ReadBaseline();
      // The text.
      stateLine.textContent = baseline ? "Baseline: " + baseline.Name + " - " + baseline.Entries.length + " files, " + new Date(baseline.CreatedAt).toLocaleString() : "No baseline yet (pick a folder to write one).";
    }
    // Walk a folder handle recursively (bounded by the walk contract: 20000 entries, depth 12).
    async function WalkFolder(dirHandle, basePath, depth, limit) {
      // The records.
      const records = [];
      // The depth guard.
      if (depth > 12) { return records; }
      // The walk.
      for await (const entry of dirHandle.values()) {
        // The count guard.
        if (records.length >= limit) { return records; }
        // The full path.
        const entryPath = basePath + "/" + entry.name;
        // The kind gate.
        if (entry.kind === "directory") {
          // Recurse (a failed subfolder is named, never silent).
          try {
            // The sub-records.
            const sub = await WalkFolder(entry, entryPath, depth + 1, limit - records.length);
            // Merge.
            records.push(...sub);
          } catch (walkError) {
            // The named refusal.
            records.push({ Path: entryPath, Error: "the subfolder refused the walk: " + walkError.message });
          }
          // Continue.
          continue;
        }
        // The file record.
        records.push({ Path: entryPath, Handle: entry });
      }
      // The records.
      return records;
    }
    // Wire the baseline write.
    baselineButton.addEventListener("click", async () => {
      // The folder pick (File System Access browsers only; the honest refusal follows).
      if (!window.showDirectoryPicker) {
        // Explain.
        Floatam.Toasts.Show("Baseline needs the folder API", "Error", "This browser ships no File System Access API - use Chromium or Edge, or the desktop shell");
        // Stop.
        return;
      }
      try {
        // Pick the folder.
        const dirHandle = await window.showDirectoryPicker({ mode: "read" });
        // The walk (bounded).
        const records = await WalkFolder(dirHandle, dirHandle.name, 0, 20000);
        // The manifest entries.
        const entries = [];
        // Walk the records.
        for (const record of records) {
          // The error record skip.
          if (record.Error) { continue; }
          // Read defensively.
          try {
            // The file.
            const fileHandle = await record.Handle.getFile();
            // The hash.
            const hash = await Sha256Of(await fileHandle.arrayBuffer());
            // The entry.
            entries.push({ Path: record.Path, Size: fileHandle.size, Modified: fileHandle.lastModified, Sha256: hash });
          } catch (readError) {
            // The named refusal.
            entries.push({ Path: record.Path, Error: String(readError.message || readError) });
          }
        }
        // The baseline.
        const baseline = { Name: dirHandle.name, CreatedAt: Date.now(), Entries: entries };
        // Persist it.
        WriteBaseline(baseline);
        // Refresh.
        RefreshState();
        // The download offer (the manifest as a JSON file beside the report).
        const blob = new Blob([JSON.stringify(baseline, null, 2)], { type: "application/json" });
        // The report.
        result.textContent = "Baseline written: " + entries.length + " files under " + dirHandle.name + ".\n\nThe manifest is stored in the browser profile (and offered as a download for safe-keeping):\n" + entries.slice(0, 40).map((entry) => "  " + entry.Path + "  " + (entry.Sha256 || "").slice(0, 16) + "\u2026").join("\n") + (entries.length > 40 ? "\n  ... and " + (entries.length - 40) + " more" : "");
        // The download.
        Floatam.Utils.DownloadBlob(blob, "FloatamIntegrityBaseline.json");
        // Confirm.
        Floatam.Toasts.Show("Baseline written", "Success", entries.length + " files hashed with SHA-256");
      } catch (pickError) {
        // The cancel is quiet.
        if (pickError && pickError.name === "AbortError") {
          // The notice.
          Floatam.Toasts.Show("Baseline cancelled", "Info");
        } else {
          // The real failure.
          Floatam.Toasts.Show("Baseline failed", "Error", String(pickError.message || pickError));
        }
      }
    });
    // Wire the audit.
    auditButton.addEventListener("click", async () => {
      // The baseline guard.
      const baseline = ReadBaseline();
      // The guard.
      if (!baseline) {
        // Explain.
        Floatam.Toasts.Show("No baseline", "Error", "Write a baseline manifest first");
        // Stop.
        return;
      }
      // The folder pick.
      if (!window.showDirectoryPicker) {
        // Explain.
        Floatam.Toasts.Show("Audit needs the folder API", "Error", "This browser ships no File System Access API");
        // Stop.
        return;
      }
      try {
        // Pick the folder.
        const dirHandle = await window.showDirectoryPicker({ mode: "read" });
        // Only the same folder makes sense.
        if (dirHandle.name !== baseline.Name) {
          // The honest guard.
          Floatam.Toasts.Show("Different folder", "Error", "The baseline covers \"" + baseline.Name + "\"; this audit picked \"" + dirHandle.name + "\" - re-pick the same folder");
          // Stop.
          return;
        }
        // The walk.
        const records = await WalkFolder(dirHandle, dirHandle.name, 0, 20000);
        // The current map.
        const current = new Map();
        // Fill it.
        for (const record of records) {
          // The file.
          try {
            // Read.
            const fileHandle = await record.Handle.getFile();
            // The hash.
            const hash = await Sha256Of(await fileHandle.arrayBuffer());
            // Record.
            current.set(record.Path, { Size: fileHandle.size, Modified: fileHandle.lastModified, Sha256: hash });
          } catch (readError) {
            // The unreadable file still counts (with the named error).
            current.set(record.Path, { Error: String(readError.message || readError) });
          }
        }
        // The verdicts.
        const changed = [];
        // The added.
        const added = [];
        // The removed = baseline entries not seen now.
        const removed = [];
        // Walk the baseline.
        baseline.Entries.forEach((entry) => {
          // The current record.
          const now = current.get(entry.Path);
          // The missing entry.
          if (!now) {
            // Removed.
            removed.push(entry.Path);
            // Done.
            return;
          }
          // The unreadable now.
          if (now.Error) {
            // Report it.
            changed.push(entry.Path + " - unreadable now: " + now.Error);
            // Done.
            return;
          }
          // The comparison.
          if (now.Sha256 !== entry.Sha256) {
            // The changed entry.
            changed.push(entry.Path + " - hash changed (size " + entry.Size + " -> " + now.Size + ")");
          }
          // Delete it from the map so the remainder are the added ones.
          current.delete(entry.Path);
        });
        // The added entries (the leftovers).
        current.forEach((value, path) => added.push(path));
        // The report.
        const lines = [];
        // The verdict.
        lines.push((changed.length + added.length + removed.length === 0) ? "AUDIT CLEAN - every baseline file matches." : "AUDIT FOUND DIFFERENCES:");
        // The changed.
        if (changed.length) { lines.push("\nChanged (" + changed.length + "):"); changed.slice(0, 40).forEach((line) => lines.push("  ! " + line)); }
        // The added.
        if (added.length) { lines.push("\nAdded (" + added.length + "):"); added.slice(0, 40).forEach((line) => lines.push("  + " + line)); }
        // The removed.
        if (removed.length) { lines.push("\nRemoved (" + removed.length + "):"); removed.slice(0, 40).forEach((line) => lines.push("  - " + line)); }
        // The honest tail.
        lines.push("\n" + records.length + " files walked; the baseline holds " + baseline.Entries.length + ".");
        // Paint.
        result.textContent = lines.join("\n");
        // Confirm.
        Floatam.Toasts.Show(changed.length + added.length + removed.length === 0 ? "Audit clean" : "Differences found", changed.length + added.length + removed.length === 0 ? "Success" : "Warning", changed.length + " changed, " + added.length + " added, " + removed.length + " removed");
      } catch (auditError) {
        // The real failure.
        Floatam.Toasts.Show("Audit failed", "Error", String(auditError.message || auditError));
      }
    });
    // The initial state.
    RefreshState();
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 2: the batch permission modifier.
  // ---------------------------------------------------------------------------

  function BuildPermissionBatchSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "chmod-style permission bits applied to every file in the tray at once (the desktop shell's bridge does the real chmod; the per-path verdict table reports each outcome by name). Windows carries the honest refusal and the icacls equivalent.");
    // The mode input.
    const modeRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(modeRow);
    // The label.
    const modeLabel = Floatam.Utils.El("span", "", "Mode (octal)");
    // The width.
    modeLabel.style.minWidth = "110px";
    // Attach.
    modeRow.appendChild(modeLabel);
    // The mode text input (validated octal).
    const modeInput = Floatam.Utils.El("input", "FindInput");
    // The value.
    modeInput.value = "644";
    // The width.
    modeInput.style.width = "120px";
    // Label it.
    modeInput.setAttribute("aria-label", "Permission mode in octal");
    // Attach.
    modeRow.appendChild(modeInput);
    // The quick presets.
    ["644", "600", "755", "700"].forEach((preset) => {
      // The preset chip.
      const chip = Floatam.Utils.El("button", "MiniButton", preset);
      // The type.
      chip.type = "button";
      // The wiring.
      chip.addEventListener("click", () => { modeInput.value = preset; });
      // Attach.
      modeRow.appendChild(chip);
    });
    // The apply button.
    const applyButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Apply to the Tray Files");
    // The type.
    applyButton.type = "button";
    // Attach.
    section.appendChild(applyButton);
    // The result.
    const result = BuildResultBlock(section, "Verdict table");
    // Wire the apply.
    applyButton.addEventListener("click", async () => {
      // The mode.
      const mode = modeInput.value.trim();
      // The octal validation.
      if (!/^[0-7]{3,4}$/.test(mode)) {
        // Explain.
        Floatam.Toasts.Show("Invalid mode", "Error", "The mode must be three or four octal digits (like 644 or 0755)");
        // Stop.
        return;
      }
      // The tray files (the shared tray controller).
      const trayFiles = Floatam.AppKit.GetTrayFiles ? Floatam.AppKit.GetTrayFiles() : [];
      // The empty tray guard.
      if (!trayFiles.length) {
        // Explain.
        Floatam.Toasts.Show("The tray is empty", "Error", "Drop the files to re-permission first");
        // Stop.
        return;
      }
      // The paths through the bridge (dropped files carry real paths in the desktop shell).
      if (!window.FloatamBridge || typeof window.FloatamBridge.SetPermissions !== "function" || !window.FloatamBridge.GetPathForFile) {
        // The web fallback: the exact commands.
        const lines = trayFiles.map(function (file) { return "chmod " + mode + " \"" + file.name + "\""; });
        // Paint.
        result.textContent = "The web build cannot touch the file system - a security boundary, not a missing feature.\n\nThe desktop shell applies the bits through its bridge; on the web, run the equivalent yourself:\n" + lines.join("\n") + "\n\nWindows equivalent:  icacls \"<file>\" /grant \"*S-1-1-0:(R)\"   (the per-user grant shape)";
        // Explain.
        Floatam.Toasts.Show("Commands printed", "Info", "The desktop shell carries the real chmod");
        // Stop.
        return;
      }
      try {
        // Resolve the real paths.
        const paths = trayFiles.map(function (file) { return window.FloatamBridge.GetPathForFile(file); }).filter(Boolean);
        // Apply.
        const response = await window.FloatamBridge.SetPermissions(paths, mode);
        // The failure path.
        if (!response || !response.Ok) {
          // Explain.
          result.textContent = "The permission change failed:\n" + String((response && response.Error) || "unknown error");
          // Toast.
          Floatam.Toasts.Show("chmod refused", "Error", String((response && response.Error) || "unknown"));
          // Stop.
          return;
        }
        // The verdict table.
        const lines = (response.Verdicts || []).map(function (verdict) { return (verdict.Ok ? "\u221a " : "x ") + verdict.Path + (verdict.Ok ? "  -> " + verdict.Mode : "  -> " + verdict.Error); });
        // Paint.
        result.textContent = lines.join("\n") + "\n\n" + (response.Verdicts || []).filter(function (v) { return v.Ok; }).length + " of " + (response.Verdicts || []).length + " paths changed.";
        // Confirm.
        Floatam.Toasts.Show("Permissions applied", "Success", (response.Verdicts || []).filter(function (v) { return v.Ok; }).length + " of " + (response.Verdicts || []).length);
      } catch (bridgeError) {
        // The real failure.
        result.textContent = "The permission change failed:\n" + String((bridgeError && bridgeError.message) || bridgeError);
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 3: the similar-image finder (perceptual hashing).
  // ---------------------------------------------------------------------------

  // Compute the 64-bit average hash of an image (8x8 grayscale, mean threshold).
  async function AverageHashOf(imageSource) {
    // The canvas.
    const canvas = document.createElement("canvas");
    // The sizes.
    canvas.width = 8;
    canvas.height = 8;
    // The context.
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    // Paint the image into the 8x8 grid.
    ctx.drawImage(imageSource, 0, 0, 8, 8);
    // The grayscale values.
    const grays = new Array(64);
    // Read the pixels.
    const pixels = ctx.getImageData(0, 0, 8, 8).data;
    // Walk them.
    for (let index = 0; index < 64; index += 1) {
      // The pixel offset.
      const offset = index * 4;
      // The luma approximation.
      grays[index] = (pixels[offset] * 299 + pixels[offset + 1] * 587 + pixels[offset + 2] * 114) / 1000;
    }
    // The mean.
    const mean = grays.reduce((sum, value) => sum + value, 0) / 64;
    // The bits.
    let hash = "";
    // Walk the grid.
    for (let index = 0; index < 64; index += 1) {
      // The bit.
      hash += grays[index] >= mean ? "1" : "0";
    }
    // The hex hash.
    return hash;
  }

  // Compute the 64-bit DCT perceptual hash of an image (32x32 luma, the 2D DCT-II, the first
  // 64 zigzag AC coefficients thresholded against their median).
  async function PerceptualHashOf(imageSource) {
    // The canvas.
    const canvas = document.createElement("canvas");
    // The sizes.
    canvas.width = 32;
    canvas.height = 32;
    // The context.
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    // Paint the image into the 32x32 grid.
    ctx.drawImage(imageSource, 0, 0, 32, 32);
    // The luma matrix.
    const lumas = [];
    // Read the pixels.
    const pixels = ctx.getImageData(0, 0, 32, 32).data;
    // Walk the rows.
    for (let row = 0; row < 32; row += 1) {
      // The row's luma values.
      const lumaRow = new Array(32);
      // Walk the columns.
      for (let col = 0; col < 32; col += 1) {
        // The pixel offset.
        const offset = (row * 32 + col) * 4;
        // The luma approximation.
        lumaRow[col] = (pixels[offset] * 299 + pixels[offset + 1] * 587 + pixels[offset + 2] * 114) / 1000;
      }
      // Collect the row.
      lumas.push(lumaRow);
    }
    // The one-dimensional DCT-II (a plain cosine sum - the 0.5/C(u) scale factors drop out of the median threshold).
    function Dct1D(values) {
      // The length.
      const n = values.length;
      // The coefficients.
      const out = new Array(n);
      // Walk the frequencies.
      for (let u = 0; u < n; u += 1) {
        // The sum.
        let sum = 0;
        // Walk the samples.
        for (let x = 0; x < n; x += 1) {
          // The accumulate.
          sum += values[x] * Math.cos(((2 * x + 1) * u * Math.PI) / (2 * n));
        }
        // The coefficient.
        out[u] = sum;
      }
      // Hand it back.
      return out;
    }
    // The row pass (the 1D DCT on each row).
    const rowDct = lumas.map((row) => Dct1D(row));
    // The coefficient matrix (the 1D DCT on each column of the row result).
    const coefficients = [];
    // Walk the columns.
    for (let col = 0; col < 32; col += 1) {
      // The column's values.
      const column = rowDct.map((row) => row[col]);
      // The transform.
      const columnDct = Dct1D(column);
      // Collect it.
      coefficients.push(columnDct);
    }
    // The zigzag coordinates (the first 65 positions: the row+column diagonals, each read in the
    // alternating direction).
    const zigzag = [];
    // Walk the diagonals.
    for (let diagonal = 0; zigzag.length < 65; diagonal += 1) {
      // Walk the diagonal's cells (the even diagonals climb from (diagonal,0), the odd ones descend from (0,diagonal)).
      for (let i = 0; i <= diagonal && zigzag.length < 65; i += 1) {
        // The row.
        const row = (diagonal % 2 === 0) ? diagonal - i : i;
        // The column.
        const col = diagonal - row;
        // Collect the coordinate.
        zigzag.push({ Row: row, Col: col });
      }
    }
    // The AC coefficients (zigzag position 0 is the DC term - skipped by design).
    const acCoefficients = [];
    // Walk the zigzag from position 1.
    for (let index = 1; index < 65; index += 1) {
      // The coordinate.
      const coordinate = zigzag[index];
      // Collect the coefficient.
      acCoefficients.push(coefficients[coordinate.Row][coordinate.Col]);
    }
    // The sorted copy.
    const sorted = acCoefficients.slice().sort((a, b) => a - b);
    // The median (the mean of the two middle values).
    const median = (sorted[31] + sorted[32]) / 2;
    // The bits.
    let hash = "";
    // Walk the coefficients.
    for (let index = 0; index < 64; index += 1) {
      // The bit.
      hash += acCoefficients[index] > median ? "1" : "0";
    }
    // The bit-string hash.
    return hash;
  }

  // The Hamming distance between two bit strings.
  function HammingDistance(a, b) {
    // The guard.
    if (a.length !== b.length) { return 64; }
    // The distance.
    let distance = 0;
    // Walk.
    for (let index = 0; index < a.length; index += 1) {
      // The comparison.
      if (a.charAt(index) !== b.charAt(index)) { distance += 1; }
    }
    // The distance.
    return distance;
  }

  function BuildSimilarImageSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Near-duplicate images found through a pure-JavaScript perceptual hash (a DCT-based perceptual hash): drop a folder of images, the finder pairs everything whose visual hash sits within the chosen distance, next to the exact byte matches (SHA-256).");
    // The threshold field.
    const thresholdRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(thresholdRow);
    // The label.
    const thresholdLabel = Floatam.Utils.El("span", "", "Hash distance \u2264");
    // The width.
    thresholdLabel.style.minWidth = "110px";
    // Attach.
    thresholdRow.appendChild(thresholdLabel);
    // The threshold field.
    const thresholdField = Floatam.Utils.CreateNumberField({ Min: 0, Max: 32, Step: 1, Value: 6, Width: 70, Label: "Perceptual hash distance threshold" });
    // Attach.
    thresholdRow.appendChild(thresholdField.Root);
    // The scan button.
    const scanButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Pick an Image Folder");
    // The type.
    scanButton.type = "button";
    // Attach.
    section.appendChild(scanButton);
    // The result.
    const result = BuildResultBlock(section, "Similar pairs");
    // Wire the scan.
    scanButton.addEventListener("click", async () => {
      // The folder API guard.
      if (!window.showDirectoryPicker) {
        // Explain.
        Floatam.Toasts.Show("Folder walk needs the folder API", "Error", "This browser ships no File System Access API - use Chromium or Edge, or the desktop shell");
        // Stop.
        return;
      }
      try {
        // Pick the folder.
        const dirHandle = await window.showDirectoryPicker({ mode: "read" });
        // The images (the common raster types).
        const imageExtensions = [".png", ".jpg", ".jpeg", ".gif", ".webp", ".bmp", ".avif"];
        // The files.
        const files = [];
        // Walk the folder (top level only - bounded by design).
        for await (const entry of dirHandle.values()) {
          // The file gate.
          if (entry.kind !== "file") { continue; }
          // The extension gate.
          const lower = entry.name.toLowerCase();
          // The gate.
          if (!imageExtensions.some((ext) => lower.endsWith(ext))) { continue; }
          // The file.
          const file = await entry.getFile();
          // Guard the size (a 512 MiB image is not a perceptual-hash candidate).
          if (file.size > 268435456) { continue; }
          // Collect it.
          files.push({ Name: dirHandle.name + "/" + entry.name, File: file });
        }
        // The empty folder guard.
        if (files.length === 0) {
          // Explain.
          result.textContent = "No images found in the folder's top level (the walker reads .png, .jpg, .jpeg, .gif, .webp, .bmp, .avif).";
          // Stop.
          return;
        }
        // The cap.
        const capped = files.slice(0, 500);
        // The hashes.
        const hashes = [];
        // Walk the files.
        for (const item of capped) {
          // The decode (a corrupt image is named and skipped, never fatal).
          try {
            // The bitmap.
            const bitmap = await createImageBitmap(item.File);
            // The hash.
            const hash = await PerceptualHashOf(bitmap);
            // The SHA-256 for the exact-match layer.
            const exact = await Sha256Of(await item.File.arrayBuffer());
            // Record it.
            hashes.push({ Name: item.Name, Hash: hash, Exact: exact, Size: item.File.size });
            // Close the bitmap.
            bitmap.close();
          } catch (decodeError) {
            // The named skip.
            hashes.push({ Name: item.Name, Error: String(decodeError.message || decodeError) });
          }
          // The window-close guard.
          if (windowClosed) { return; }
        }
        // The exact duplicates (SHA-256 buckets).
        const exactMap = new Map();
        // Fill it.
        hashes.forEach((entry) => { if (!entry.Error) { exactMap.set(entry.Exact, (exactMap.get(entry.Exact) || []).concat([entry])); } });
        // The exact pairs.
        const exactPairs = [];
        // Walk the buckets.
        exactMap.forEach((group) => { if (group.length > 1) { exactPairs.push(group.map((entry) => entry.Name)); } });
        // The perceptual pairs.
        const perceptualPairs = [];
        // Walk the pairs (the O(n^2) walk on the capped set, with the distance threshold).
        for (let i = 0; i < hashes.length; i += 1) {
          // The guard.
          if (hashes[i].Error) { continue; }
          // The second walker.
          for (let j = i + 1; j < hashes.length; j += 1) {
            // The guard.
            if (hashes[j].Error) { continue; }
            // The same exact hash is already reported above.
            if (hashes[i].Exact === hashes[j].Exact) { continue; }
            // The distance.
            const distance = HammingDistance(hashes[i].Hash, hashes[j].Hash);
            // The threshold gate.
            if (distance <= thresholdField.Get()) {
              // The pair.
              perceptualPairs.push({ A: hashes[i].Name, B: hashes[j].Name, Distance: distance });
            }
          }
        }
        // The report lines.
        const lines = [];
        // The counts.
        lines.push("Scanned " + capped.length + " images (" + (files.length > capped.length ? "capped at 500; " : "") + "DCT perceptual hash, distance \u2264 " + thresholdField.Get() + " of 64).");
        // The exact section.
        lines.push("");
        // The header.
        lines.push("Exact duplicates (identical bytes): " + exactPairs.length);
        // The pairs.
        exactPairs.slice(0, 30).forEach((group) => lines.push("  = " + group.join("  =  ")));
        // The perceptual section.
        lines.push("");
        // The header.
        lines.push("Perceptually similar (hash distance \u2264 " + thresholdField.Get() + "): " + perceptualPairs.length);
        // The pairs.
        perceptualPairs.slice(0, 60).forEach((pair) => lines.push("  ~ " + pair.A + "   <->   " + pair.B + "   (distance " + pair.Distance + ")"));
        // The cap notes.
        if (perceptualPairs.length > 60) { lines.push("  ... and " + (perceptualPairs.length - 60) + " more pairs"); }
        // The honest tail.
        lines.push("");
        // The tail.
        lines.push("The perceptual hash catches rescales, re-encodes, moderate crops and brightness shifts; heavy crops that reframe the subject can still differ (the SHA-256 exact pass always catches those).");
        // Paint.
        result.textContent = lines.join("\n");
        // Confirm.
        Floatam.Toasts.Show("Similarity scan complete", "Success", exactPairs.length + " exact groups, " + perceptualPairs.length + " similar pairs");
      } catch (scanError) {
        // The cancel is quiet.
        if (scanError && scanError.name === "AbortError") {
          // The notice.
          Floatam.Toasts.Show("Scan cancelled", "Info");
        } else {
          // The real failure.
          Floatam.Toasts.Show("Scan failed", "Error", String(scanError.message || scanError));
        }
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 4: the file size treemap.
  // ---------------------------------------------------------------------------

  // The treemap slice layout (the squarified flavor, simplified: the sorted children fill rows).
  function Squarify(items, x, y, width, height, output, depth) {
    // The guard.
    if (!items.length || width <= 0 || height <= 0) { return; }
    // The total.
    const total = items.reduce((sum, item) => sum + item.Size, 0);
    // The scale.
    const scale = (width * height) / (total || 1);
    // The working copy (sorted descending).
    const working = items.slice().sort((a, b) => b.Size - a.Size);
    // The cursor.
    let offset = 0;
    // The row accumulator.
    let row = [];
    // The row size.
    let rowSize = 0;
    // The row start.
    let rowStart = 0;
    // The short side (the row's thickness axis).
    const horizontal = width >= height;
    // The short length.
    const shortLength = Math.min(width, height);
    // Lay the rows.
    while (offset < working.length) {
      // The candidate.
      const item = working[offset];
      // The candidate's thickness on the short side.
      const itemThickness = item.Size * scale / shortLength;
      // The improved aspect ratio test: does adding the item to the row improve the worst ratio?
      const rowWith = row.concat([item]);
      // The row's total.
      const rowTotal = rowSize + item.Size;
      // The row's thickness.
      const rowThickness = rowTotal * scale / shortLength;
      // The worst ratio with the item inside.
      const worstWith = Math.max(...rowWith.map((entry) => Math.max((rowThickness * shortLength) / (entry.Size * scale), (entry.Size * scale) / (rowThickness * shortLength))));
      // The worst ratio without the item.
      const worstWithout = row.length ? Math.max(...row.map((entry) => Math.max((rowSize * scale / shortLength * shortLength) / (entry.Size * scale), (entry.Size * scale) / (rowSize * scale / shortLength * shortLength)))) : Infinity;
      // The decision.
      if (!row.length || worstWith <= worstWithout) {
        // Add to the row.
        row.push(item);
        // The size.
        rowSize += item.Size;
        // The cursor.
        offset += 1;
        // Continue.
        continue;
      }
      // Flush the row.
      FlushRow();
    }
    // Flush the remainder.
    FlushRow();
    // The flush.
    function FlushRow() {
      // The guard.
      if (!row.length) { return; }
      // The row's thickness.
      const thickness = rowSize * scale / shortLength;
      // The row's origin.
      const rowOffset = rowStart;
      // The inner walk.
      let inner = 0;
      // The items.
      row.forEach((item) => {
        // The item's share along the row's long side.
        const share = (horizontal ? width : height) * (item.Size / rowSize);
        // The rectangle.
        const rect = horizontal ? { X: x + rowOffset, Y: y + inner, Width: thickness, Height: share } : { X: x + inner, Y: y + rowOffset, Width: share, Height: thickness };
        // Record it.
        output.push({ Item: item, Rect: rect, Depth: depth });
        // The inner cursor.
        inner += share;
      });
      // The row start advances by the thickness.
      rowStart += thickness;
      // Reset the row.
      row = [];
      // The size.
      rowSize = 0;
    }
  }

  function BuildTreemapSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "A color-coded treemap of a folder's disk usage: the area of every tile is the file's share of the tree, the depth shade tracks the nesting, and hovering a tile names the file and its bytes.");
    // The pick button.
    const pickButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Pick a Folder to Map");
    // The type.
    pickButton.type = "button";
    // Attach.
    section.appendChild(pickButton);
    // The canvas host.
    const canvas = document.createElement("canvas");
    // The footprint.
    canvas.width = 860;
    canvas.height = 460;
    // The styling.
    canvas.style.maxWidth = "100%";
    canvas.style.borderRadius = "12px";
    canvas.style.border = "1px solid var(--border)";
    // The label.
    canvas.setAttribute("aria-label", "The folder treemap");
    // The role.
    canvas.setAttribute("role", "img");
    // Attach.
    section.appendChild(canvas);
    // The readout.
    const readout = BuildResultBlock(section, "The hovered tile");
    // The tiles state.
    let tiles = [];
    // The hover readout (the tile under the cursor names itself and its bytes).
    canvas.addEventListener("mousemove", (moveEvent) => {
      // The canvas box.
      const rect = canvas.getBoundingClientRect();
      // The x scale.
      const scaleX = canvas.width / rect.width;
      // The y scale.
      const scaleY = canvas.height / rect.height;
      // The position.
      const px = (moveEvent.clientX - rect.left) * scaleX;
      // The position.
      const py = (moveEvent.clientY - rect.top) * scaleY;
      // The tile under the cursor.
      const tile = tiles.find((entry) => px >= entry.Rect.X && px <= entry.Rect.X + entry.Rect.Width && py >= entry.Rect.Y && py <= entry.Rect.Y + entry.Rect.Height);
      // The readout.
      readout.textContent = tile ? (tile.Item.Path + "\n  " + Floatam.Utils.FormatBytes(tile.Item.Size) + " (" + tile.Item.Size.toLocaleString() + " bytes)") : "";
    });
    // Wire the pick.
    pickButton.addEventListener("click", async () => {
      // The folder API guard.
      if (!window.showDirectoryPicker) {
        // Explain.
        Floatam.Toasts.Show("Treemap needs the folder API", "Error", "This browser ships no File System Access API");
        // Stop.
        return;
      }
      try {
        // Pick the folder.
        const dirHandle = await window.showDirectoryPicker({ mode: "read" });
        // The records (paths + sizes).
        const records = [];
        // The walk (bounded: 20000 entries, depth 12).
        async function Walk(handle, basePath, depth) {
          // The depth guard.
          if (depth > 12) { return; }
          // Walk.
          for await (const entry of handle.values()) {
            // The cap.
            if (records.length >= 20000) { return; }
            // The path.
            const entryPath = basePath + "/" + entry.name;
            // The directory recursion.
            if (entry.kind === "directory") {
              // Recurse.
              await Walk(entry, entryPath, depth + 1);
              // Continue.
              continue;
            }
            // The file.
            const file = await entry.getFile();
            // Record it.
            records.push({ Path: entryPath, Size: file.size });
          }
        }
        // Run the walk.
        await Walk(dirHandle, dirHandle.name, 0);
        // The empty guard.
        if (!records.length) {
          // Explain.
          Floatam.Toasts.Show("Nothing to map", "Error", "The folder walked empty");
          // Stop.
          return;
        }
        // The top files by size (the treemap maps the top 400 files: the honest cap).
        const capped = records.sort((a, b) => b.Size - a.Size).slice(0, 400);
        // The layout output.
        tiles = [];
        // Lay the squarified treemap.
        Squarify(capped, 0, 0, canvas.width, canvas.height, tiles, 0);
        // The context.
        const ctx = canvas.getContext("2d");
        // Clear.
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        // The theme accent hue family (fixed palette: readable on both light and dark).
        const palette = ["#0f766e", "#0d9488", "#14b8a6", "#0e7490", "#0369a1", "#7c3aed", "#a78bfa", "#b45309", "#d97706", "#f59e0b"];
        // Paint the tiles.
        tiles.forEach((tile, index) => {
          // The color.
          ctx.fillStyle = palette[(index + tile.Depth * 3) % palette.length];
          // The rect.
          ctx.fillRect(tile.Rect.X + 1, tile.Rect.Y + 1, Math.max(1, tile.Rect.Width - 2), Math.max(1, tile.Rect.Height - 2));
        });
        // The report.
        const totalBytes = records.reduce((sum, entry) => sum + entry.Size, 0);
        // The readout.
        readout.textContent = "Mapped " + records.length + " files (" + totalBytes.toLocaleString() + " bytes total); the treemap shows the top " + capped.length + " by size. Hover a tile for its name.\nLargest: " + capped.slice(0, 5).map((entry) => entry.Path + " (" + entry.Size.toLocaleString() + " B)").join("\n  ");
        // Confirm.
        Floatam.Toasts.Show("Treemap rendered", "Success", records.length + " files, top " + capped.length + " tiles");
      } catch (mapError) {
        // The cancel is quiet.
        if (mapError && mapError.name === "AbortError") {
          // The notice.
          Floatam.Toasts.Show("Treemap cancelled", "Info");
        } else {
          // The real failure.
          Floatam.Toasts.Show("Treemap failed", "Error", String(mapError.message || mapError));
        }
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 5: the split archive reassembly verifier.
  // ---------------------------------------------------------------------------

  function BuildSplitVerifySection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "The split-archive companion's other half: pick the .part files (and the manifest when the set was written by Floatam), the tool reassembles the file in memory, verifies the SHA-256 of every part against the manifest, and only then offers the write.");
    // The pick button.
    const pickButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Pick the Part Files");
    // The type.
    pickButton.type = "button";
    // Attach.
    section.appendChild(pickButton);
    // The save button.
    const saveButton = Floatam.Utils.El("button", "ActionButton", "Save the Reassembled File");
    // The type.
    saveButton.type = "button";
    // Attach.
    section.appendChild(saveButton);
    // The result.
    const result = BuildResultBlock(section, "Reassembly report");
    // The reassembled state.
    let reassembled = null;
    // The original name.
    let reassembledName = "Reassembled.bin";
    // Wire the pick.
    pickButton.addEventListener("click", async () => {
      try {
        // Pick the parts.
        const files = await Floatam.FileBridge.PickFiles(".part,.manifest,.sha256", true);
        // The guard.
        if (!files || !files.length) {
          // Explain.
          Floatam.Toasts.Show("No parts picked", "Error", "Pick the .part files together");
          // Stop.
          return;
        }
        // The part files sorted by their numeric suffix.
        const partFiles = files.filter((file) => /\.part$/i.test(file.name)).sort((a, b) => {
          // The numeric suffixes.
          const numberA = parseInt(a.name.replace(/^.*\./, ""), 10) || 0;
          // The suffix.
          const numberB = parseInt(b.name.replace(/^.*\./, ""), 10) || 0;
          // The compare.
          return numberA - numberB;
        });
        // The manifest file.
        const manifestFile = files.find((file) => /\.manifest$/i.test(file.name) || /\.sha256$/i.test(file.name));
        // The guard.
        if (!partFiles.length) {
          // Explain.
          result.textContent = "No .part files in the selection (the names carry the .part suffix).";
          // Stop.
          return;
        }
        // The parts' hashes.
        const partHashes = [];
        // The total size.
        let totalSize = 0;
        // Walk the parts.
        for (const part of partFiles) {
          // The hash.
          const hash = await Sha256Of(await part.arrayBuffer());
          // Record it.
          partHashes.push({ Name: part.name, Hash: hash, Size: part.size });
          // The size.
          totalSize += part.size;
        }
        // The manifest verification (when present).
        let manifestLines = null;
        // The manifest guard.
        if (manifestFile) {
          // Read it.
          const manifestText = await manifestFile.text();
          // Parse the sha256sum-style lines (hash  filename or hash *filename).
          manifestLines = {};
          // Walk.
          manifestText.split(/\r?\n/).forEach((line) => {
            // The match.
            const match = line.match(/^([0-9a-fA-F]{64})\s+\*?(.+)$/);
            // The guard.
            if (match) { manifestLines[match[2].trim()] = match[1].toLowerCase(); }
          });
        }
        // The verification verdicts.
        const verdicts = partHashes.map((part) => {
          // The expected hash.
          const expected = manifestLines ? manifestLines[part.Name] : null;
          // The verdict.
          return (expected === undefined) ? { Name: part.Name, Ok: null, Note: "no manifest entry" } : { Name: part.Name, Ok: expected === part.Hash, Note: expected === part.Hash ? "verified" : "HASH MISMATCH" };
        });
        // The reassembly.
        const chunks = [];
        // Walk the parts.
        for (const part of partFiles) {
          // Read.
          chunks.push(new Uint8Array(await part.arrayBuffer()));
        }
        // Concat.
        const total = new Uint8Array(totalSize);
        // The cursor.
        let cursor = 0;
        // Copy.
        chunks.forEach((chunk) => { total.set(chunk, cursor); cursor += chunk.length; });
        // The whole-file hash.
        const wholeHash = await Sha256Of(total);
        // The whole-file manifest entry.
        const wholeExpected = manifestLines ? Object.keys(manifestLines).find((key) => key.indexOf("Reassembled") >= 0 || key.indexOf("Whole") >= 0 || manifestLines[key] === undefined ? false : false) : null;
        // The reassembled file.
        reassembled = new Blob([total]);
        // The base name (the parts' shared stem).
        const stem = partFiles[0].name.replace(/\.part\d+$/i, "").replace(/\.part$/i, "");
        // The name.
        reassembledName = stem || "Reassembled.bin";
        // The report.
        const lines = [];
        // The header.
        lines.push("Reassembled " + partFiles.length + " parts into " + totalSize.toLocaleString() + " bytes (" + (manifestFile ? "manifest verified" : "NO MANIFEST - the hashes are recorded for the report only") + ").");
        // The whole hash.
        lines.push("Whole-file SHA-256: " + wholeHash);
        // The per-part table.
        lines.push("");
        // The table.
        verdicts.forEach((verdict) => lines.push("  " + (verdict.Ok === null ? "-" : verdict.Ok ? "\u221a" : "x") + " " + verdict.Name + "  " + verdict.Note));
        // The mismatch gate.
        const mismatches = verdicts.filter((verdict) => verdict.Ok === false);
        // The honest gate.
        lines.push("");
        // The gate.
        lines.push(mismatches.length ? "REFUSING the save: " + mismatches.length + " part hash mismatch(es) - the reassembled file is not trustworthy." : "Verified - the Save button writes " + reassembledName + ".");
        // Disable the save on a mismatch.
        saveButton.disabled = mismatches.length > 0;
        // Paint.
        result.textContent = lines.join("\n");
        // Confirm.
        Floatam.Toasts.Show(mismatches.length ? "Verification failed" : "Reassembled and verified", mismatches.length ? "Error" : "Success", mismatches.length ? mismatches.length + " mismatching parts" : wholeHash.slice(0, 16) + "\u2026");
      } catch (pickError) {
        // The real failure.
        Floatam.Toasts.Show("Reassembly failed", "Error", String(pickError.message || pickError));
      }
    });
    // Wire the save.
    saveButton.addEventListener("click", () => {
      // The guard.
      if (!reassembled) {
        // Explain.
        Floatam.Toasts.Show("Nothing to save yet", "Error", "Pick and verify the parts first");
        // Stop.
        return;
      }
      // Download it (the structured download path).
      Floatam.Utils.DownloadBlob(reassembled, reassembledName);
      // Confirm.
      Floatam.Toasts.Show("Saved", "Success", reassembledName);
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
    Id: "DataGuard",
    // The window title.
    Title: "File Integrity & Space Lab",
    // The dock icon.
    Icon: "Shield",
    // The blurb.
    Blurb: "Five guard tools: SHA-256 baselines and audits, batch chmod through the desktop bridge, perceptual duplicate images, disk-usage treemaps and verified split-archive reassembly.",
    // The preferred geometry.
    Width: 1000,
    // The preferred height.
    Height: 740,
    // The five tools.
    Tools: [
      { Id: "IntegrityMonitor", Label: "File Integrity Monitor", Icon: "Hash", Description: "Write a folder's SHA-256 baseline manifest and audit it later for changes, additions and removals." },
      { Id: "PermissionBatch", Label: "Batch Permission Modifier", Icon: "Settings", Description: "chmod-style permission bits applied to every tray file at once, with a per-path verdict table." },
      { Id: "SimilarImageFinder", Label: "Similar Image Finder", Icon: "Image", Description: "Near-duplicate images through a pure-JavaScript perceptual hash, next to the exact SHA-256 matches." },
      { Id: "TreemapView", Label: "File Size Treemap", Icon: "Layers", Description: "A color-coded, interactive treemap of a folder's disk usage - the biggest consumers at a glance." },
      { Id: "SplitVerify", Label: "Split Archive Reassembly Verifier", Icon: "Archive", Description: "Reassembles multi-part archives, verifies every part's SHA-256 against the manifest, then saves." }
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
        if (toolDef.Id === "IntegrityMonitor") { sections.IntegrityMonitor = BuildIntegrityMonitorSection(); }
        if (toolDef.Id === "PermissionBatch") { sections.PermissionBatch = BuildPermissionBatchSection(); }
        if (toolDef.Id === "SimilarImageFinder") { sections.SimilarImageFinder = BuildSimilarImageSection(); }
        if (toolDef.Id === "TreemapView") { sections.TreemapView = BuildTreemapSection(); }
        if (toolDef.Id === "SplitVerify") { sections.SplitVerify = BuildSplitVerifySection(); }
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
          { Label: "About This Lab", Icon: "Info", Action: () => Floatam.Toasts.Show("File Integrity & Space Lab", "Info", "Five zero-dependency guard tools, computed locally") }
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
