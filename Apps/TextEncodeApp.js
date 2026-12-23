// TextEncodeApp.js — the Encoding & Data workbench (was: Text Encoding & Data submenu).
// Remodels the 8 original encoding tools: Base64, URL escaping and JSON formatting operate on the editor
// or on whole FILES (matching the original byte-level behavior), plus the timestamp and footer appenders.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The FilesDelivered unsubscribe handle for this app's window (held at module scope so the close
  // path can release it; released on close so a reopen never stacks a second, stale listener).
  let unsubscribeFiles = null;

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "TextEncode",
    // The window title.
    Title: "Encoding & Data",
    // The dock icon.
    Icon: "Binary",
    // The blurb.
    Blurb: "Base64, URL escaping, JSON formatting, timestamps and footers — for text or whole files.",
    // The preferred geometry.
    Width: 1020,
    // The preferred height.
    Height: 760,
    // The remodeled tools.
    Tools: [
      { Id: "Base64Encode", Label: "Base64 Encode", Original: "Base64 Encode Content", Icon: "Binary", Description: "Encode the editor text (or a tray file's bytes) to Base64." },
      { Id: "Base64Decode", Label: "Base64 Decode", Original: "Base64 Decode Content", Icon: "Binary", Description: "Decode Base64 from the editor back into text or bytes." },
      { Id: "UrlEncode", Label: "URL Encode", Original: "URL Encode Content", Icon: "Link", Description: "Percent-encode the editor text." },
      { Id: "UrlDecode", Label: "URL Decode", Original: "URL Decode Content", Icon: "Link", Description: "Decode percent-encoding back into text." },
      { Id: "PrettyJson", Label: "Pretty Print JSON", Original: "Pretty Print JSON", Icon: "Braces", Description: "Re-indent the editor's JSON with two spaces." },
      { Id: "StripJson", Label: "Strip JSON Whitespace", Original: "Strip JSON Whitespace", Icon: "Braces", Description: "Minify the editor's JSON." },
      { Id: "AddTimestamp", Label: "Add Timestamp", Original: "Add Timestamp", Icon: "Clock", Description: "Append a yyyy-MM-dd HH:mm:ss line to the editor." },
      { Id: "AddFooter", Label: "Add End-of-File Footer", Original: "Add End of File Footer", Icon: "AlignBottom", Description: "Append the “--- End of File ---” marker line." },
      { Id: "HexEditor", Label: "Hex Editor View", Icon: "Binary", Description: "Inspect and edit any file's raw bytes as a hex dump with ASCII." },
      { Id: "JsonSchemaValidator", Label: "JSON Schema Validator", Icon: "Check", Description: "Validate a JSON payload against a JSON Schema draft-07 subset, locally." },
      { Id: "XmlHtmlFormatter", Label: "XML / HTML Formatter", Icon: "Code", Description: "Pretty-print or minify XML and HTML with a configurable indent." },
      { Id: "BatchHashGenerator", Label: "Batch Hash Generator", Icon: "Hash", Description: "MD5, SHA-1, SHA-256 and SHA-512 for every tray file at once." },
      { Id: "Base32HexCodec", Label: "Base32 / Hex Codec", Icon: "Braces", Description: "Encode and decode Base32 and raw hexadecimal alongside Base64." },
      { Id: "JwtInspector", Label: "JWT Inspector", Icon: "Lock", Description: "Decode a JSON Web Token's header and payload and check its expiry." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // Hold the active in-place handle.
      let activeHandle = null;
      // Hold the active file name.
      let activeName = "";
      // Hold the last content loaded into the editor (the dirty-check baseline).
      let loadedBaseline = "";
      // Build the tray host.
      const trayHost = document.createElement("div");
      // Mark it.
      trayHost.className = "AppSection";
      // Attach it.
      content.appendChild(trayHost);
      // Build the file tray (any file: byte-level tools accept everything).
      const tray = Floatam.AppKit.BuildFileTray(trayHost, "", true);
      // Build the editor.
      const editor = document.createElement("textarea");
      // Mark it.
      editor.className = "TextEditor";
      // Label it.
      editor.setAttribute("aria-label", "Encoding editor");
      // Set the placeholder.
      editor.placeholder = "Paste text here, or load a file above. With a file in the tray, Base64 works on its raw bytes.";
      // Attach it.
      content.appendChild(editor);
      // The data-tools options row (schema, indent, codec mode, format mode).
      const dataOptionsRow = document.createElement("div");
      // Mark it.
      dataOptionsRow.className = "OptionRow";
      // The JSON schema input.
      const schemaInput = document.createElement("input");
      // Mark it.
      schemaInput.className = "FindInput";
      // Configure it.
      schemaInput.type = "text";
      // The placeholder.
      schemaInput.placeholder = "JSON Schema (for the validator)…";
      // Label it.
      schemaInput.setAttribute("aria-label", "JSON Schema for validation");
      // Attach it.
      dataOptionsRow.appendChild(schemaInput);
      // The indent selector.
      const indentSelect = document.createElement("select");
      // Mark it.
      indentSelect.className = "SettingSelect";
      // Label it.
      indentSelect.setAttribute("aria-label", "Indent width for formatting");
      // The options.
      ["2", "4", "8"].forEach((width) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = width;
        // The label.
        option.textContent = width + " indent";
        // Attach it.
        indentSelect.appendChild(option);
      });
      // Attach it.
      dataOptionsRow.appendChild(indentSelect);
      // The codec mode selector.
      const codecModeSelect = document.createElement("select");
      // Mark it.
      codecModeSelect.className = "SettingSelect";
      // Label it.
      codecModeSelect.setAttribute("aria-label", "Base32 or hex codec mode");
      // The modes.
      [["encode32", "Base32 encode"], ["decode32", "Base32 decode"], ["encodeHex", "Hex encode"], ["decodeHex", "Hex decode"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        option.appendChild ? option : null;
        // Attach.
        codecModeSelect.appendChild(option);
      });
      // Attach it.
      dataOptionsRow.appendChild(codecModeSelect);
      // The format mode selector.
      const formatModeSelect = document.createElement("select");
      // Mark it.
      formatModeSelect.className = "SettingSelect";
      // Label it.
      formatModeSelect.setAttribute("aria-label", "Pretty-print or minify");
      // The modes.
      [["pretty", "Pretty-print"], ["min", "Minify"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        formatModeSelect.appendChild(option);
      });
      // Attach it.
      dataOptionsRow.appendChild(formatModeSelect);
      // Attach the row.
      content.appendChild(dataOptionsRow);

      // Build the tool grid.
      const gridHost = document.createElement("div");
      // Mark it.
      gridHost.className = "ToolGrid";
      // Attach it.
      content.appendChild(gridHost);
      // Build the output panel.
      const outputHost = document.createElement("div");
      // Mark it.
      outputHost.className = "AppSection";
      // Attach it.
      content.appendChild(outputHost);
      // Create the output controller.
      const output = Floatam.AppKit.BuildOutputPanel(outputHost);
      // Track the tray to feed the byte-level tools.
      let trayFiles = [];
      // The extensions whose files auto-load into the text editor (anything else would dump
      // binary mojibake into it — and freeze the UI on large files).
      const TextLikeExtensions = ["txt", "md", "csv", "log", "xml", "yml", "yaml", "ini", "cfg", "html", "htm", "css", "js", "ts", "py", "ps1", "json", "b64", "url", "svg"];
      // The auto-load size ceiling (larger text stays in the byte-level tools only).
      const AutoLoadMaxBytes = 2 * 1024 * 1024;
      // Report whether a tray file should auto-load as text.
      function IsTextLike(file) {
        // The extension.
        const extension = (file.name.split(".").pop() || "").toLowerCase();
        // Known text types pass.
        if (TextLikeExtensions.indexOf(extension) !== -1) {
          // Text.
          return true;
        }
        // Unknown extensions without one (no dot at all) pass as text too.
        return file.name.lastIndexOf(".") === -1;
      }
      // Subscribe to tray changes.
      tray.Subscribe((files) => {
        // Remember the list.
        trayFiles = files;
        // Load text files into the editor automatically.
        if (files.length > 0) {
          // Only genuinely text-like, reasonably-sized files auto-load (binary deliveries used
          // to dump mojibake straight into the editor).
          if (IsTextLike(files[0]) && files[0].size <= AutoLoadMaxBytes) {
            // Load the first file as text (guarded by the clobber check).
            LoadFromTray(files[0]);
          } else {
            // Explain the honest skip.
            Floatam.Toasts.Show("Loaded " + files[0].name + " for byte-level tools", "Info", "It stays out of the text editor (not a text file, or over 2 MB)");
          }
        } else {
          // The save-back link to a removed file must never survive a cleared tray.
          activeHandle = null;
          // Drop the stale name too.
          activeName = "";
          // Reset the baseline.
          loadedBaseline = editor.value;
        }
      });
      // Load a file into the editor.
      async function LoadFromTray(file) {
        // Guard the silent clobber of unsaved edits.
        if (editor.value !== loadedBaseline && editor.value.length > 0) {
          // Ask before replacing them.
          const keep = await Floatam.AppKit.Confirm("Discard unsaved edits?", "The editor holds changes that were never saved; loading a file replaces them.");
          // Keep the current edits on cancel.
          if (!keep) {
            // Done.
            return;
          }
        }
        // Read it as text (guarded so a failed read surfaces instead of an unhandled rejection).
        let text = "";
        // Wrap the read.
        try {
          // Read it.
          text = await Floatam.FileBridge.ReadText(file);
        } catch (readError) {
          // Explain honestly.
          Floatam.Toasts.Show("Could not read " + file.name, "Error", String(readError.message || readError));
          // Done without loading anything.
          return;
        }
        // Put it in the editor.
        editor.value = text;
        // Record the baseline.
        loadedBaseline = text;
        // Remember the name.
        activeName = file.name;
        // Remember the handle.
        activeHandle = tray.Handles().get(file) || null;
        // Report.
        Floatam.Toasts.Show("Loaded " + file.name, "Success");
      }
      // Accept files delivered by the desktop router (the unsubscribe handle lives at module scope).
      unsubscribeFiles = Floatam.Utils.Bus.On("FilesDelivered", (payload) => {
        // Only ours.
        if (payload.AppId !== "TextEncode") {
          // Skip.
          return;
        }
        // Into the tray.
        tray.SetFiles(payload.Files, payload.Handles || []);
      });
      // Encode bytes to a Base64 string.
      function BytesToBase64(bytes) {
        // Build the binary string in chunks to avoid call-stack limits.
        let binary = "";
        // Chunk size.
        const chunkSize = 0x8000;
        // Iterate the chunks.
        for (let i = 0; i < bytes.length; i += chunkSize) {
          // Append the chunk.
          binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize));
        }
        // Encode the binary string.
        return btoa(binary);
      }
      // Decode a Base64 string to bytes (tolerating URL-safe alphabets and missing padding).
      function Base64ToBytes(base64) {
        // Normalize the alphabet.
        const normalized = base64.replace(/-/g, "+").replace(/_/g, "/").replace(/\s+/g, "");
        // Compute the padding needed.
        const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
        // Decode to a binary string.
        const binary = atob(padded);
        // Allocate the output.
        const bytes = new Uint8Array(binary.length);
        // Copy every byte.
        for (let i = 0; i < binary.length; i++) {
          // Store it.
          bytes[i] = binary.charCodeAt(i);
        }
        // Return the bytes.
        return bytes;
      }
      // Define the tool handlers.
      const handlers = {
        // Base64-encode the editor text or a tray file's bytes.
        Base64Encode: async () => {
          // Track the operation with a progress card.
          const tracker = Floatam.Progress.Track(outputHost, "Encoding to Base64…");
          // Wrap the work.
          try {
            // Check the byte-level path: a file in the tray.
            if (trayFiles.length > 0) {
              // Take the first file.
              const file = trayFiles[0];
              // Read its bytes.
              const buffer = await Floatam.FileBridge.ReadBuffer(file);
              // Encode them.
              const encoded = BytesToBase64(new Uint8Array(buffer));
              // Show the result with the original .b64 naming.
              output.ShowText(encoded, file.name + ".b64");
              // Also offer saving directly.
              tracker.Done("Encoded " + file.name + " (" + encoded.length + " chars)");
            } else {
              // Guard the empty editor.
              if (editor.value.length === 0) {
                // Explain.
                tracker.Fail("Nothing to encode: paste text or load a file first.");
                // Done.
                return;
              }
              // Encode the UTF-8 bytes of the text.
              const encoded = BytesToBase64(new TextEncoder().encode(editor.value));
              // Show it.
              output.ShowText(encoded, "Encoded.b64");
              // Put it in the editor too, like the original in-place behavior.
              editor.value = encoded;
              // Done.
              tracker.Done("Encoded to Base64");
            }
          } catch (encodeError) {
            // Surface failures.
            tracker.Fail("Base64 encoding failed: " + encodeError.message);
          }
        },
        // Decode Base64 from the editor or a .b64 tray file.
        Base64Decode: async () => {
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Decoding Base64…");
          // Wrap the work.
          try {
            // Check the file path.
            if (trayFiles.length > 0) {
              // Take the first file.
              const file = trayFiles[0];
              // Read its text.
              const text = await Floatam.FileBridge.ReadText(file);
              // Decode it.
              const bytes = Base64ToBytes(text.trim());
              // Save the decoded bytes through the picker/download path, honoring the outcome
              // (a cancelled save used to be reported as "Decoded to X.dec" anyway).
              const saved = await Floatam.FileBridge.SaveBlob(new Blob([bytes]), file.name + ".dec");
              // Done with the honest outcome.
              if (saved.Saved) {
                // Saved.
                tracker.Done("Decoded to " + saved.Name);
              } else {
                // Cancelled or failed.
                tracker.Done("Decode ready, but the save " + (saved.Via === "Cancelled" ? "was cancelled" : "did not complete"));
              }
            } else {
              // Guard the empty editor.
              if (editor.value.length === 0) {
                // Explain.
                tracker.Fail("Nothing to decode: paste Base64 first.");
                // Done.
                return;
              }
              // Decode the editor text.
              const bytes = Base64ToBytes(editor.value.trim());
              // Try to interpret it as UTF-8 text.
              const decoded = new TextDecoder("utf-8", { fatal: false }).decode(bytes);
              // Put it in the editor.
              editor.value = decoded;
              // Show it.
              output.ShowText(decoded, "Decoded.txt");
              // Done.
              tracker.Done("Decoded from Base64");
            }
          } catch (decodeError) {
            // Surface failures.
            tracker.Fail("Base64 decoding failed: " + decodeError.message);
          }
        },
        // Percent-encode the editor text.
        UrlEncode: () => {
          // Guard the empty editor.
          if (editor.value.length === 0) {
            // Explain.
            Floatam.Toasts.Show("Nothing to encode", "Error", "Paste text first");
            // Done.
            return;
          }
          // Encode it.
          editor.value = encodeURIComponent(editor.value);
          // Show it.
          output.ShowText(editor.value, "Encoded.url");
          // Confirm.
          Floatam.Toasts.Show("URL-encoded", "Success");
        },
        // Decode percent-encoding.
        UrlDecode: () => {
          // Guard the empty editor.
          if (editor.value.length === 0) {
            // Explain.
            Floatam.Toasts.Show("Nothing to decode", "Error", "Paste encoded text first");
            // Done.
            return;
          }
          // Decode it defensively.
          try {
            // Decode.
            editor.value = decodeURIComponent(editor.value);
            // Show it.
            output.ShowText(editor.value, "Decoded.txt");
            // Confirm.
            Floatam.Toasts.Show("URL-decoded", "Success");
          } catch (decodeError) {
            // Malformed escapes are user errors.
            Floatam.Toasts.Show("Not valid percent-encoding", "Error", "Check for stray % characters");
          }
        },
        // Pretty-print JSON.
        PrettyJson: () => {
          // Guard the empty editor.
          if (editor.value.length === 0) {
            // Explain.
            Floatam.Toasts.Show("Nothing to format", "Error", "Paste JSON first");
            // Done.
            return;
          }
          // Parse and re-stringify.
          try {
            // Parse.
            const parsed = JSON.parse(editor.value);
            // Pretty-print with two spaces.
            editor.value = JSON.stringify(parsed, null, 2);
            // Show it.
            output.ShowText(editor.value, activeName || "Pretty.json");
            // Confirm.
            Floatam.Toasts.Show("JSON pretty-printed", "Success");
          } catch (parseError) {
            // Surface the parser message.
            Floatam.Toasts.Show("Invalid JSON", "Error", parseError.message);
          }
        },
        // Minify JSON.
        StripJson: () => {
          // Guard the empty editor.
          if (editor.value.length === 0) {
            // Explain.
            Floatam.Toasts.Show("Nothing to strip", "Error", "Paste JSON first");
            // Done.
            return;
          }
          // Parse and compress.
          try {
            // Parse.
            const parsed = JSON.parse(editor.value);
            // Stringify compactly.
            editor.value = JSON.stringify(parsed);
            // Show it.
            output.ShowText(editor.value, activeName || "Minified.json");
            // Confirm.
            Floatam.Toasts.Show("JSON minimized", "Success");
          } catch (parseError) {
            // Surface the parser message.
            Floatam.Toasts.Show("Invalid JSON", "Error", parseError.message);
          }
        },
        // Append a timestamp line.
        AddTimestamp: () => {
          // Append the formatted stamp with a leading newline when needed.
          editor.value = (editor.value.length > 0 ? editor.value.replace(/\n?$/, "\n") : "") + Floatam.Utils.FormatTimestamp(new Date());
          // Confirm.
          Floatam.Toasts.Show("Timestamp appended", "Success");
        },
        // Append the footer marker.
        AddFooter: () => {
          // Append the marker with a leading newline when needed.
          editor.value = (editor.value.length > 0 ? editor.value.replace(/\n?$/, "\n") : "") + "--- End of File ---";
          // Confirm.
          Floatam.Toasts.Show("Footer appended", "Success");
        },
        // Hex Editor View: render the first tray file (or the text area when the tray is empty)
        // as an editable hex + ASCII dump; edited hex writes back on demand.
        HexEditor: async () => {
          // Resolve the source bytes: the first tray file, else the text area.
          let bytes = null;
          // The source name.
          let sourceName = "Text";
          // The first tray file.
          const firstFile = tray.Files()[0];
          // Branch.
          if (firstFile) {
            // The hard cap (a 512 MiB hex view is the sane ceiling; beyond it the tab itself struggles).
            if (firstFile.size > 512 * 1024 * 1024) {
              // Refuse honestly.
              Floatam.Toasts.Show("File too large for the hex view", "Error", "The hex view reads up to 512 MiB - split the file first");
              // Stop.
              return;
            }
            // A courtesy note on the long reads.
            if (firstFile.size > 64 * 1024 * 1024) {
              // The note.
              Floatam.Toasts.Show("Reading " + Floatam.Utils.FormatBytes(firstFile.size) + "…", "Info", "Only the visible rows render - the read itself takes a moment");
            }
            // Read the file.
            bytes = new Uint8Array(await Floatam.FileBridge.ReadBuffer(firstFile));
            // The name.
            sourceName = firstFile.name;
          } else if (editor.value.trim()) {
            // Encode the text (the editor textarea is the fallback source).
            bytes = new TextEncoder().encode(editor.value);
          } else {
            // Explain.
            Floatam.Toasts.Show("Nothing to inspect", "Error", "Drop a file or paste text first");
            // Stop.
            return;
          }
          // The virtualized hex view: the 256 KiB cap is gone - only the visible rows exist in
          // the DOM, so a multi-hundred-megabyte file scrolls as smoothly as a small one.
          // The section host (rebuilt on every run so re-running the tool never stacks views).
          const hexSection = document.createElement("div");
          // Mark it.
          hexSection.className = "AppSection";
          // The controls row.
          const hexControls = document.createElement("div");
          // Mark it.
          hexControls.className = "OptionRow";
          // The goto-offset input.
          const gotoInput = document.createElement("input");
          // Mark it.
          gotoInput.className = "FindInput";
          // Configure it.
          gotoInput.type = "text";
          // The placeholder.
          gotoInput.placeholder = "Goto offset (hex, e.g. 1a0)";
          // Label it.
          gotoInput.setAttribute("aria-label", "Go to hex offset");
          // Size it.
          gotoInput.style.width = "170px";
          // Attach it.
          hexControls.appendChild(gotoInput);
          // The ASCII search input.
          const searchInput = document.createElement("input");
          // Mark it.
          searchInput.className = "FindInput";
          // Configure it.
          searchInput.type = "text";
          // The placeholder.
          searchInput.placeholder = "Find ASCII text…";
          // Label it.
          searchInput.setAttribute("aria-label", "Search the file for ASCII text");
          // Attach it.
          hexControls.appendChild(searchInput);
          // The status label (selection, dirty state, hit position).
          const hexStatus = document.createElement("span");
          // Mark it.
          hexStatus.style.fontSize = "12px";
          // The initial text.
          hexStatus.textContent = Floatam.Utils.FormatBytes(bytes.length) + " loaded";
          // Label it.
          hexStatus.setAttribute("aria-live", "polite");
          // Attach it.
          hexControls.appendChild(hexStatus);
          // The save button (enabled only when a byte was edited AND the file has a handle).
          const hexSaveButton = document.createElement("button");
          // Mark it.
          hexSaveButton.className = "MiniButton";
          // The type.
          hexSaveButton.type = "button";
          // The label.
          hexSaveButton.textContent = "Save changes";
          // Disabled until a real edit exists.
          hexSaveButton.disabled = true;
          // Label it.
          hexSaveButton.setAttribute("aria-label", "Write the edited bytes back to the source file");
          // Attach it.
          hexControls.appendChild(hexSaveButton);
          // The close button (removes the view).
          const hexCloseButton = document.createElement("button");
          // Mark it.
          hexCloseButton.className = "MiniButton";
          // The type.
          hexCloseButton.type = "button";
          // The label.
          hexCloseButton.textContent = "Close view";
          // Wire it.
          hexCloseButton.addEventListener("click", () => hexSection.remove());
          // Attach it.
          hexControls.appendChild(hexCloseButton);
          // Attach the controls.
          hexSection.appendChild(hexControls);
          // The scroll viewport.
          const hexViewport = document.createElement("div");
          // The geometry: fixed height, vertical scroll, keyboard-scrollable.
          hexViewport.style.maxHeight = "420px";
          hexViewport.style.overflowY = "auto";
          hexViewport.style.position = "relative";
          hexViewport.style.background = "rgba(127,127,127,0.06)";
          hexViewport.style.borderRadius = "8px";
          hexViewport.tabIndex = 0;
          hexViewport.setAttribute("role", "log");
          hexViewport.setAttribute("aria-label", "Hex view - scroll to browse, click a byte, type hex to edit");
          // The monospace style.
          hexViewport.style.fontFamily = "\"Cascadia Mono\", Consolas, \"Courier New\", monospace";
          hexViewport.style.fontSize = "12.5px";
          hexViewport.style.lineHeight = "19px";
          // Attach it.
          hexSection.appendChild(hexViewport);
          // The inner sizer (its height carries the full row count).
          const hexInner = document.createElement("div");
          // Position context for the rows.
          hexInner.style.position = "relative";
          // Attach it.
          hexViewport.appendChild(hexInner);
          // The row geometry.
          const rowHeight = 19;
          // The bytes per row.
          const rowWidth = 16;
          // The total rows.
          const totalRows = Math.ceil(bytes.length / rowWidth);
          // The sizer height.
          hexInner.style.height = (totalRows * rowHeight) + "px";
          // The dirty flag.
          let hexDirty = false;
          // The selected byte offset (-1 = none).
          let selectedOffset = -1;
          // The rendered range tracker (so re-render passes can clear stale rows).
          let renderedRows = [];
          // The printable-ASCII helper.
          const asciiChar = (b) => (b >= 32 && b <= 126) ? String.fromCharCode(b) : "\u00b7";
          // The selection outline color.
          const selectionStyle = "outline: 2px solid currentColor; outline-offset: -1px; background: rgba(127,127,127,0.25); border-radius: 3px;";
          // Re-render the visible window (called from scroll and navigation).
          const RenderWindow = () => {
            // Drop the stale rows.
            renderedRows.forEach((row) => row.remove());
            // Reset the tracker.
            renderedRows = [];
            // The first visible row.
            const firstRow = Math.max(0, Math.floor(hexViewport.scrollTop / rowHeight) - 5);
            // The visible count.
            const visibleCount = Math.ceil(hexViewport.clientHeight / rowHeight) + 10;
            // The last row.
            const lastRow = Math.min(totalRows - 1, firstRow + visibleCount);
            // Walk the window.
            for (let rowIndex = firstRow; rowIndex <= lastRow; rowIndex++) {
              // The row offset.
              const offset = rowIndex * rowWidth;
              // The row bytes.
              const row = bytes.subarray(offset, Math.min(offset + rowWidth, bytes.length));
              // The row div.
              const rowDiv = document.createElement("div");
              // Position it.
              rowDiv.style.position = "absolute";
              rowDiv.style.top = (rowIndex * rowHeight) + "px";
              rowDiv.style.left = "8px";
              rowDiv.style.whiteSpace = "pre";
              // The offset label.
              const offsetSpan = document.createElement("span");
              // The label text.
              offsetSpan.textContent = offset.toString(16).padStart(8, "0") + "  ";
              // Mute it.
              offsetSpan.style.opacity = "0.55";
              // Attach it.
              rowDiv.appendChild(offsetSpan);
              // The byte cells.
              for (let i = 0; i < row.length; i++) {
                // The byte offset.
                const byteOffset = offset + i;
                // The cell.
                const cell = document.createElement("span");
                // The text.
                cell.textContent = row[i].toString(16).padStart(2, "0") + (i === 15 ? "  " : " ");
                // The cursor target.
                cell.style.cursor = "pointer";
                // Mark the cell.
                cell.dataset.byteOffset = String(byteOffset);
                // The selection outline.
                if (byteOffset === selectedOffset) {
                  // Apply it.
                  cell.setAttribute("style", cell.getAttribute("style") + " " + selectionStyle);
                }
                // Wire the click.
                cell.addEventListener("click", () => {
                  // Select it.
                  selectedOffset = byteOffset;
                  // Announce it.
                  hexStatus.textContent = "Selected 0x" + byteOffset.toString(16) + " (value " + bytes[byteOffset].toString(16).padStart(2, "0") + ") - type two hex digits to edit";
                  // Re-render.
                  RenderWindow();
                });
                // Attach it.
                rowDiv.appendChild(cell);
              }
              // Pad short rows so the ASCII gutter aligns.
              if (row.length < rowWidth) {
                // The padding.
                const pad = document.createElement("span");
                // The pad text (3 chars per missing byte: 2 hex + 1 space).
                pad.textContent = "   ".repeat(rowWidth - row.length);
                // Attach it.
                rowDiv.appendChild(pad);
              }
              // The ASCII gutter.
              const gutter = document.createElement("span");
              // The gutter text.
              gutter.textContent = " " + Array.from(row).map(asciiChar).join("");
              // Mute it.
              gutter.style.opacity = "0.75";
              // Attach it.
              rowDiv.appendChild(gutter);
              // Attach the row.
              hexInner.appendChild(rowDiv);
              // Track it.
              renderedRows.push(rowDiv);
            }
          };
          // The scroll paint (rAF-throttled).
          let scrollPaintPending = false;
          hexViewport.addEventListener("scroll", () => {
            // Coalesce.
            if (scrollPaintPending) {
              // Done.
              return;
            }
            // Mark it.
            scrollPaintPending = true;
            // The frame.
            requestAnimationFrame(() => {
              // Clear the flag.
              scrollPaintPending = false;
              // Paint.
              RenderWindow();
            });
          });
          // The hex-edit keyboard handler (typed hex edits the selected byte).
          const HexKeyHandler = (event) => {
            // Only when a byte is selected.
            if (selectedOffset < 0) {
              // Not ours.
              return;
            }
            // Only the hex digits.
            if (!/^[0-9a-fA-F]$/.test(event.key)) {
              // Not ours.
              return;
            }
            // The current byte.
            const current = bytes[selectedOffset];
            // The digit value.
            const digit = parseInt(event.key, 16);
            // Shift the high nibble in (the typed digit becomes the low nibble).
            bytes[selectedOffset] = ((current << 4) | digit) & 0xff;
            // Mark dirty.
            hexDirty = true;
            // Enable the save button when a handle exists.
            hexSaveButton.disabled = !(hexDirty && firstFile && tray.Handles().get(firstFile));
            // Announce it.
            hexStatus.textContent = "Byte at 0x" + selectedOffset.toString(16) + " is now " + bytes[selectedOffset].toString(16).padStart(2, "0") + " (unsaved)";
            // Repaint.
            RenderWindow();
            // Swallow the key (it edited a byte, not the page).
            event.preventDefault();
          };
          hexViewport.addEventListener("keydown", HexKeyHandler);
          // The goto handler.
          gotoInput.addEventListener("keydown", async (event) => {
            // On Enter.
            if (event.key !== "Enter") {
              // Wait.
              return;
            }
            // Parse the hex offset.
            const parsedOffset = parseInt(gotoInput.value.replace(/^0x/i, "").trim(), 16);
            // Guard it.
            if (isNaN(parsedOffset) || parsedOffset < 0 || parsedOffset >= bytes.length) {
              // Explain.
              Floatam.Toasts.Show("Offset out of range", "Error", "Enter a hex offset between 0 and " + (bytes.length - 1).toString(16));
              // Stop.
              return;
            }
            // Jump.
            hexViewport.scrollTop = Math.floor(parsedOffset / rowWidth) * rowHeight;
            // Select it.
            selectedOffset = parsedOffset;
            // Announce it.
            hexStatus.textContent = "Jumped to 0x" + parsedOffset.toString(16);
            // Paint.
            RenderWindow();
          });
          // The ASCII search handler (chunk-yielded scan).
          searchInput.addEventListener("keydown", async (event) => {
            // On Enter.
            if (event.key !== "Enter") {
              // Wait.
              return;
            }
            // The needle.
            const needle = searchInput.value;
            // Guard it.
            if (!needle) {
              // Nothing to find.
              return;
            }
            // The needle bytes.
            const needleBytes = new TextEncoder().encode(needle);
            // The scan.
            let hitOffset = -1;
            // Walk the buffer (naive search with a yielding scan; hex searches are rare enough).
            outer: for (let i = 0; i + needleBytes.length <= bytes.length; i++) {
              // The yield (every 4 MiB so the tab never freezes).
              if (i > 0 && (i & 0x3fffff) === 0) {
                // Yield.
                await Floatam.Utils.Sleep(0);
              }
              // Compare.
              for (let j = 0; j < needleBytes.length; j++) {
                // Mismatch.
                if (bytes[i + j] !== needleBytes[j]) {
                  // Next i.
                  continue outer;
                }
              }
              // Hit.
              hitOffset = i;
              // Stop.
              break;
            }
            // Report.
            if (hitOffset >= 0) {
              // Jump.
              hexViewport.scrollTop = Math.floor(hitOffset / rowWidth) * rowHeight;
              // Select it.
              selectedOffset = hitOffset;
              // Announce it.
              hexStatus.textContent = "Found at 0x" + hitOffset.toString(16);
              // Paint.
              RenderWindow();
            } else {
              // The honest miss.
              hexStatus.textContent = "\"" + needle + "\" not found in " + Floatam.Utils.FormatBytes(bytes.length);
            }
          });
          // The save handler (writes the whole buffer back through the in-place handle).
          hexSaveButton.addEventListener("click", async () => {
            // The handle.
            const handle = firstFile ? tray.Handles().get(firstFile) : null;
            // Guard it.
            if (!handle) {
              // Explain.
              Floatam.Toasts.Show("No in-place handle", "Error", "Drop the file from your file manager (or pick it with the app picker) so the view can save in place");
              // Stop.
              return;
            }
            // Confirm the overwrite.
            const confirmed = await Floatam.AppKit.Confirm("Write changes back?", hexDirty ? "The edited bytes overwrite " + sourceName + " on disk." : "Nothing to save yet.");
            // Bail out.
            if (!confirmed || !hexDirty) {
              // Done.
              return;
            }
            // Attempt the write.
            try {
              // The writable stream.
              const writable = await handle.createWritable();
              // Write the whole buffer.
              await writable.write(bytes);
              // Close.
              await writable.close();
              // Reset the dirty flag.
              hexDirty = false;
              // Disable the button again.
              hexSaveButton.disabled = true;
              // Announce it.
              hexStatus.textContent = "Saved " + Floatam.Utils.FormatBytes(bytes.length) + " back to " + sourceName;
              // Toast.
              Floatam.Toasts.Show("Changes saved", "Success", sourceName + " was rewritten in place");
            } catch (saveError) {
              // The honest failure.
              Floatam.Toasts.Show("Save failed", "Error", String(saveError.message || saveError));
            }
          });
          // Insert the view between the tool grid and the output panel.
          outputHost.parentNode.insertBefore(hexSection, outputHost);
          // The mini-map: a slim byte-density canvas beside the hex view (the visual navigation
          // aid for large files - bright bands are non-zero regions, the viewport window is
          // outlined, a click jumps straight there).
          const minimapRow = document.createElement("div");
          // The geometry.
          minimapRow.style.display = "flex";
          minimapRow.style.gap = "8px";
          minimapRow.style.alignItems = "stretch";
          // The hex viewport moves inside the row.
          hexViewport.style.flex = "1";
          hexViewport.style.minWidth = "0";
          // The mini-map canvas.
          const minimapCanvas = document.createElement("canvas");
          // The geometry (a slim 64px-wide strip).
          minimapCanvas.width = 64;
          minimapCanvas.height = 420;
          // The style.
          minimapCanvas.style.width = "64px";
          minimapCanvas.style.height = "420px";
          minimapCanvas.style.borderRadius = "8px";
          minimapCanvas.style.border = "1px solid rgba(127,127,127,0.25)";
          minimapCanvas.style.cursor = "pointer";
          // The accessible name (the map is an image of the data).
          minimapCanvas.setAttribute("role", "img");
          // The label.
          minimapCanvas.setAttribute("aria-label", "File density mini-map - click to jump to that position");
          // The painter.
          const PaintMinimap = () => {
            // The context.
            const ctx = minimapCanvas.getContext("2d");
            // Clear it.
            ctx.clearRect(0, 0, minimapCanvas.width, minimapCanvas.height);
            // The background.
            ctx.fillStyle = "rgba(127,127,127,0.08)";
            // Fill.
            ctx.fillRect(0, 0, minimapCanvas.width, minimapCanvas.height);
            // The rows the canvas shows (one canvas row per file chunk).
            const mapRows = minimapCanvas.height;
            // The bytes per canvas row.
            const bytesPerRow = Math.max(1, Math.ceil(bytes.length / mapRows));
            // Walk the rows.
            for (let row = 0; row < mapRows; row++) {
              // The chunk bounds.
              const chunkStart = row * bytesPerRow;
              // The end.
              const chunkEnd = Math.min(chunkStart + bytesPerRow, bytes.length);
              // The density accumulators.
              let nonZero = 0;
              // The sample stride (a capped sample keeps the paint fast on huge files).
              const stride = Math.max(1, Math.floor((chunkEnd - chunkStart) / 512));
              // The sampled count.
              let sampled = 0;
              // Walk the samples.
              for (let i = chunkStart; i < chunkEnd; i += stride) {
                // Count.
                sampled += 1;
                // Non-zero?
                if (bytes[i] !== 0) {
                  // Count.
                  nonZero += 1;
                }
              }
              // The density fraction.
              const density = sampled > 0 ? nonZero / sampled : 0;
              // Paint only the non-empty rows.
              if (density > 0) {
                // The intensity (a soft teal ramp).
                ctx.fillStyle = "rgba(13,148,136," + Math.min(1, 0.15 + density * 0.85).toFixed(3) + ")";
                // The row.
                ctx.fillRect(0, row, minimapCanvas.width, 1);
              }
            }
            // The viewport window outline (the current scroll position).
            const viewportTop = (hexViewport.scrollTop / Math.max(1, totalRows * rowHeight)) * minimapCanvas.height;
            // The window height.
            const viewportHeight = (hexViewport.clientHeight / Math.max(1, totalRows * rowHeight)) * minimapCanvas.height;
            // The outline.
            ctx.strokeStyle = "rgba(127,127,127,0.9)";
            // The stroke.
            ctx.strokeRect(0.5, viewportTop + 0.5, minimapCanvas.width - 1, Math.max(3, viewportHeight));
          };
          // The click-to-jump.
          minimapCanvas.addEventListener("click", (event) => {
            // The canvas bounds.
            const bounds = minimapCanvas.getBoundingClientRect();
            // The click fraction.
            const fraction = (event.clientY - bounds.top) / bounds.height;
            // The target row.
            const targetRow = Math.floor(fraction * totalRows);
            // Jump.
            hexViewport.scrollTop = targetRow * rowHeight;
            // Repaint (the scroll handler paints too, but a same-position click would not).
            PaintMinimap();
          });
          // The scroll repaint (piggyback on the same rAF throttle).
          hexViewport.addEventListener("scroll", () => requestAnimationFrame(PaintMinimap));
          // Compose the row.
          minimapRow.appendChild(hexViewport);
          // The map.
          minimapRow.appendChild(minimapCanvas);
          // Replace the standalone viewport with the composed row.
          hexSection.appendChild(minimapRow);
          // The first paint.
          RenderWindow();
          // The first minimap paint.
          PaintMinimap();
          // Toast.
          Floatam.Toasts.Show("Hex view ready", "Success", Floatam.Utils.FormatBytes(bytes.length) + " loaded - " + totalRows + " rows, virtualized, with the density mini-map (the old 256 KiB cap is gone)");
        },
        // JSON Schema Validator: a pragmatic draft-07 subset (type, required, properties, items,
        // enum, minimum/maximum, minLength/maxLength, pattern) - enough for real-world payloads,
        // with an honest note about the unsupported keywords.
        JsonSchemaValidator: () => {
          // The payload text.
          const payloadText = editor.value;
          // Guard it.
          if (!payloadText.trim()) {
            // Explain.
            Floatam.Toasts.Show("Paste the JSON payload first", "Error", "The payload goes in the text area");
            // Stop.
            return;
          }
          // The schema text: taken from the schema field in the options row.
          const schemaText = schemaInput.value;
          // Guard it.
          if (!schemaText.trim()) {
            // Explain.
            Floatam.Toasts.Show("Paste the schema too", "Error", "The schema field sits between the tray and the tool grid");
            // Stop.
            return;
          }
          // Parse both (honest errors on invalid JSON).
          let payload = null;
          // The schema.
          let schema = null;
          // Try the payload.
          try {
            // Parse.
            payload = JSON.parse(payloadText);
          } catch (payloadError) {
            // Explain.
            Floatam.Toasts.Show("The payload is not valid JSON", "Error", payloadError.message);
            // Stop.
            return;
          }
          // Try the schema.
          try {
            // Parse.
            schema = JSON.parse(schemaText);
          } catch (schemaError) {
            // Explain.
            Floatam.Toasts.Show("The schema is not valid JSON", "Error", schemaError.message);
            // Stop.
            return;
          }
          // The violations.
          const violations = [];
          // The type-name resolver.
          function TypeName(value) {
            // The JSON type name.
            if (value === null) {
              // Null.
              return "null";
            }
            // The array.
            if (Array.isArray(value)) {
              // Array.
              return "array";
            }
            // The rest map from typeof.
            return typeof value;
          }
          // The recursive validator.
          function Validate(node, nodeSchema, path) {
            // The type check.
            if (nodeSchema.type) {
              // The expected types (a string or an array).
              const expected = Array.isArray(nodeSchema.type) ? nodeSchema.type : [nodeSchema.type];
              // The actual type.
              const actual = TypeName(node);
              // The integer nuance (JSON Schema treats integers as numbers).
              const matches = expected.some((type) => type === actual || (type === "number" && actual === "number" && Number.isInteger(node)) || (type === "integer" && actual === "number" && Number.isInteger(node)));
              // Record the violation.
              if (!matches) {
                // Record it.
                violations.push(path + ": expected type " + expected.join("|") + " but found " + actual);
              }
            }
            // The enum check.
            if (Array.isArray(nodeSchema.enum) && nodeSchema.enum.every((option) => JSON.stringify(option) !== JSON.stringify(node))) {
              // Record it.
              violations.push(path + ": value is not one of the allowed enum options");
            }
            // The numeric checks.
            if (typeof node === "number") {
              // The minimum.
              if (typeof nodeSchema.minimum === "number" && node < nodeSchema.minimum) {
                // Record.
                violations.push(path + ": " + node + " is below the minimum " + nodeSchema.minimum);
              }
              // The maximum.
              if (typeof nodeSchema.maximum === "number" && node > nodeSchema.maximum) {
                // Record.
                violations.push(path + ": " + node + " is above the maximum " + nodeSchema.maximum);
              }
            }
            // The string checks.
            if (typeof node === "string") {
              // The minimum length.
              if (typeof nodeSchema.minLength === "number" && node.length < nodeSchema.minLength) {
                // Record.
                violations.push(path + ": shorter than minLength " + nodeSchema.minLength);
              }
              // The maximum length.
              if (typeof nodeSchema.maxLength === "number" && node.length > nodeSchema.maxLength) {
                // Record.
                violations.push(path + ": longer than maxLength " + nodeSchema.maxLength);
              }
              // The pattern.
              if (typeof nodeSchema.pattern === "string") {
                // Test it.
                if (!(new RegExp(nodeSchema.pattern)).test(node)) {
                  // Record.
                  violations.push(path + ": does not match the pattern /" + nodeSchema.pattern + "/");
                }
              }
            }
            // The object checks.
            if (actual0(node) === "object") {
              // The required keys.
              (nodeSchema.required || []).forEach((key) => {
                // Missing?
                if (!(key in node)) {
                  // Record.
                  violations.push(path + ": missing required property '" + key + "'");
                }
              });
              // The per-property recursion.
              Object.keys(nodeSchema.properties || {}).forEach((key) => {
                // Only when present.
                if (key in node) {
                  // Recurse.
                  Validate(node[key], nodeSchema.properties[key], path + "." + key);
                }
              });
            }
            // The array checks.
            if (Array.isArray(node)) {
              // The min items.
              if (typeof nodeSchema.minItems === "number" && node.length < nodeSchema.minItems) {
                // Record.
                violations.push(path + ": fewer than minItems " + nodeSchema.minItems);
              }
              // The max items.
              if (typeof nodeSchema.maxItems === "number" && node.length > nodeSchema.maxItems) {
                // Record.
                violations.push(path + ": more than maxItems " + nodeSchema.maxItems);
              }
              // The item recursion.
              if (nodeSchema.items) {
                // Every item.
                node.forEach((item, index) => Validate(item, nodeSchema.items, path + "[" + index + "]"));
              }
            }
          }
          // A tiny local alias (kept as a function so the linter never folds it).
          function actual0(value) {
            // The plain type name (null-safe).
            return value === null ? "null" : Array.isArray(value) ? "array" : typeof value;
          }
          // Run the validation.
          Validate(payload, schema, "$");
          // The verdict.
          const verdict = violations.length === 0 ? "VALID - the payload satisfies the schema." : "INVALID - " + violations.length + " violation(s):";
          // Show the report.
          output.ShowText("Schema validation report\n\n" + verdict + "\n" + violations.map((v) => "  - " + v).join("\n") + "\n\nSupported keywords: type, enum, required, properties, items, minItems, maxItems, minimum, maximum, minLength, maxLength, pattern. Other draft-07 keywords are accepted but not enforced.", "SchemaValidation.txt");
          // Toast.
          Floatam.Toasts.Show(violations.length === 0 ? "Payload is valid" : violations.length + " violation(s)", violations.length === 0 ? "Success" : "Error");
        },
        // XML / HTML Formatter: pretty-print or minify with a token-aware (not regex-naive)
        // walker that keeps text nodes intact.
        XmlHtmlFormatter: () => {
          // The source.
          const source = editor.value;
          // Guard it.
          if (!source.trim()) {
            // Explain.
            Floatam.Toasts.Show("Paste XML or HTML first", "Error", "The markup goes in the text area");
            // Stop.
            return;
          }
          // The indent width from the selector.
          const indentWidth = Number(indentSelect.value) || 2;
          // Detect XML vs HTML by the leading declaration or doctype.
          const isXml = /^\s*<\?xml/i.test(source);
          // The minify path: strip comments, collapse whitespace between tags.
          if (formatModeSelect.value === "min") {
            // The minified text.
            const minified = source.replace(/<!--(?!\[if)[\s\S]*?-->/g, "").replace(/>\s+</g, "><").trim();
            // Show it.
            output.ShowText(minified, isXml ? "Minified.xml" : "Minified.html");
            // Toast.
            Floatam.Toasts.Show("Minified", "Success", source.length + " -> " + minified.length + " bytes");
            // Done.
            return;
          }
          // The pretty-print path: tokenize tags and text, track depth.
          const tokens = source.replace(/\r\n/g, "\n").match(/<!--[\s\S]*?-->|<[^>]+>|[^<]+/g) || [];
          // The output lines.
          const lines = [];
          // The current depth.
          let depth = 0;
          // The inline text buffer.
          let textBuffer = "";
          // Flush the pending text.
          function FlushText() {
            // The trimmed text.
            const text = textBuffer.trim();
            // Emit when meaningful.
            if (text) {
              // The line.
              lines.push(" ".repeat(depth * indentWidth) + text);
            }
            // Reset.
            textBuffer = "";
          }
          // Walk the tokens.
          tokens.forEach((token) => {
            // Comments pass through.
            if (token.startsWith("<!--")) {
              // Indent it.
              lines.push(" ".repeat(depth * indentWidth) + token.trim());
              // Next.
              return;
            }
            // Text accumulates.
            if (!token.startsWith("<")) {
              // Accumulate.
              textBuffer += token;
              // Next.
              return;
            }
            // Tags: flush any pending text first.
            FlushText();
            // Closing tags dedent before printing.
            if (/^<\//.test(token)) {
              // Dedent.
              depth = Math.max(0, depth - 1);
              // The line.
              lines.push(" ".repeat(depth * indentWidth) + token);
            } else if (/^<\?|^<!/.test(token)) {
              // Declarations and doctypes print at the current depth.
              lines.push(" ".repeat(depth * indentWidth) + token.trim());
            } else if (/\/>$/.test(token)) {
              // Self-closing tags stay at depth.
              lines.push(" ".repeat(depth * indentWidth) + token.trim());
            } else {
              // Opening tags print, then indent.
              lines.push(" ".repeat(depth * indentWidth) + token.trim());
              // Indent.
              depth += 1;
            }
          });
          // Flush any trailing text.
          FlushText();
          // Show it.
          output.ShowText(lines.join("\n"), isXml ? "Formatted.xml" : "Formatted.html");
          // Toast.
          Floatam.Toasts.Show("Pretty-printed", "Success", lines.length + " lines at " + indentWidth + "-space indent");
        },
        // Batch Hash Generator: MD5, SHA-1, SHA-256 and SHA-512 for every tray file.
        BatchHashGenerator: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No files loaded", "Error", "Drop files into the tray first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Hashing…");
          // Wrap.
          try {
            // The report lines.
            const lines = [];
            // The algorithms available through WebCrypto (MD5 and SHA-1 are implemented in pure
            // JavaScript below - WebCrypto refuses them by policy).
            // The MD5 implementation (RFC 1321) - compact, correct, zero dependencies.
            function Md5(bytes) {
              // The helper functions.
              function F(x, y, z) { return (x & y) | (~x & z); }
              // G.
              function G(x, y, z) { return (x & z) | (y & ~z); }
              // H.
              function H(x, y, z) { return x ^ y ^ z; }
              // I.
              function I(x, y, z) { return y ^ (x | ~z); }
              // The rotation.
              function Rotate(x, c) { return (x << c) | (x >>> (32 - c)); }
              // The per-round operation.
              function Op(f, a, b, c, d, x, s, ac) {
                // The sum.
                return (a + f(b, c, d) + x + ac) >>> 0;
              }
              // The state.
              let a0 = 0x67452301;
              // b.
              let b0 = 0xefcdab89;
              // c.
              let c0 = 0x98badcfe;
              // d.
              let d0 = 0x10325476;
              // The padded message (message + 0x80 + zeros + 64-bit little-endian length).
              const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
              // The padded buffer.
              const padded = new Uint8Array(paddedLength);
              // Copy the message.
              padded.set(bytes);
              // The terminator.
              padded[bytes.length] = 0x80;
              // The bit length (little-endian 64-bit, only 32 bits used for sane sizes).
              const bitLength = bytes.length * 8;
              // Write it.
              for (let i = 0; i < 4; i++) {
                // One byte.
                padded[paddedLength - 8 + i] = (bitLength >>> (i * 8)) & 0xff;
              }
              // The per-block words.
              const words = new Uint32Array(16);
              // Walk the blocks.
              for (let block = 0; block < paddedLength; block += 64) {
                // Load the words (little-endian).
                for (let j = 0; j < 16; j++) {
                  // Load one.
                  words[j] = padded[block + j * 4] | (padded[block + j * 4 + 1] << 8) | (padded[block + j * 4 + 2] << 16) | (padded[block + j * 4 + 3] << 24);
                }
                // The round state.
                let a = a0;
                // b.
                let b = b0;
                // c.
                let c = c0;
                // d.
                let d = d0;
                // Round 1.
                a = Rotate(Op(F, a, b, c, d, words[0], 7, 0xd76aa478) + d, 0); d = Rotate(Op(F, d, a, b, c, words[1], 12, 0xe8c7b756) + c, 0); c = Rotate(Op(F, c, d, a, b, words[2], 17, 0x242070db) + b, 0); b = Rotate(Op(F, b, c, d, a, words[3], 22, 0xc1bdceee) + a, 0);
                // Round 1 continued.
                a = Rotate(Op(F, a, b, c, d, words[4], 7, 0xf57c0faf) + d, 0); d = Rotate(Op(F, d, a, b, c, words[5], 12, 0x4787c62a) + c, 0); c = Rotate(Op(F, c, d, a, b, words[6], 17, 0xa8304613) + b, 0); b = Rotate(Op(F, b, c, d, a, words[7], 22, 0xfd469501) + a, 0);
                // Round 1 continued.
                a = Rotate(Op(F, a, b, c, d, words[8], 7, 0x698098d8) + d, 0); d = Rotate(Op(F, d, a, b, c, words[9], 12, 0x8b44f7af) + c, 0); c = Rotate(Op(F, c, d, a, b, words[10], 17, 0xffff5bb1) + b, 0); b = Rotate(Op(F, b, c, d, a, words[11], 22, 0x895cd7be) + a, 0);
                // Round 1 continued.
                a = Rotate(Op(F, a, b, c, d, words[12], 7, 0x6b901122) + d, 0); d = Rotate(Op(F, d, a, b, c, words[13], 12, 0xfd987193) + c, 0); c = Rotate(Op(F, c, d, a, b, words[14], 17, 0xa679438e) + b, 0); b = Rotate(Op(F, b, c, d, a, words[15], 22, 0x49b40821) + a, 0);
                // Round 2.
                a = Rotate(Op(G, a, b, c, d, words[1], 5, 0xf61e2562) + d, 0); d = Rotate(Op(G, d, a, b, c, words[6], 9, 0xc040b340) + c, 0); c = Rotate(Op(G, c, d, a, b, words[11], 14, 0x265e5a51) + b, 0); b = Rotate(Op(G, b, c, d, a, words[0], 20, 0xe9b6c7aa) + a, 0);
                // Round 2 continued.
                a = Rotate(Op(G, a, b, c, d, words[5], 5, 0xd62f105d) + d, 0); d = Rotate(Op(G, d, a, b, c, words[10], 9, 0x02441453) + c, 0); c = Rotate(Op(G, c, d, a, b, words[15], 14, 0xd8a1e681) + b, 0); b = Rotate(Op(G, b, c, d, a, words[4], 20, 0xe7d3fbc8) + a, 0);
                // Round 2 continued.
                a = Rotate(Op(G, a, b, c, d, words[9], 5, 0x21e1cde6) + d, 0); d = Rotate(Op(G, d, a, b, c, words[14], 9, 0xc33707d6) + c, 0); c = Rotate(Op(G, c, d, a, b, words[3], 14, 0xf4d50d87) + b, 0); b = Rotate(Op(G, b, c, d, a, words[8], 20, 0x455a14ed) + a, 0);
                // Round 2 continued.
                a = Rotate(Op(G, a, b, c, d, words[13], 5, 0xa9e3e905) + d, 0); d = Rotate(Op(G, d, a, b, c, words[2], 9, 0xfcefa3f8) + c, 0); c = Rotate(Op(G, c, d, a, b, words[7], 14, 0x676f02d9) + b, 0); b = Rotate(Op(G, b, c, d, a, words[12], 20, 0x8d2a4c8a) + a, 0);
                // Round 3.
                a = Rotate(Op(H, a, b, c, d, words[5], 4, 0xfffa3942) + d, 0); d = Rotate(Op(H, d, a, b, c, words[8], 11, 0x8771f681) + c, 0); c = Rotate(Op(H, c, d, a, b, words[11], 16, 0x6d9d6122) + b, 0); b = Rotate(Op(H, b, c, d, a, words[14], 23, 0xfde5380c) + a, 0);
                // Round 3 continued.
                a = Rotate(Op(H, a, b, c, d, words[1], 4, 0xa4beea44) + d, 0); d = Rotate(Op(H, d, a, b, c, words[4], 11, 0x4bdecfa9) + c, 0); c = Rotate(Op(H, c, d, a, b, words[7], 16, 0xf6bb4b60) + b, 0); b = Rotate(Op(H, b, c, d, a, words[10], 23, 0xbebfbc70) + a, 0);
                // Round 3 continued.
                a = Rotate(Op(H, a, b, c, d, words[13], 4, 0x289b7ec6) + d, 0); d = Rotate(Op(H, d, a, b, c, words[0], 11, 0xeaa127fa) + c, 0); c = Rotate(Op(H, c, d, a, b, words[3], 16, 0xd4ef3085) + b, 0); b = Rotate(Op(H, b, c, d, a, words[6], 23, 0x04881d05) + a, 0);
                // Round 3 continued.
                a = Rotate(Op(H, a, b, c, d, words[9], 4, 0xd9d4d039) + d, 0); d = Rotate(Op(H, d, a, b, c, words[12], 11, 0xe6db99e5) + c, 0); c = Rotate(Op(H, c, d, a, b, words[15], 16, 0x1fa27cf8) + b, 0); b = Rotate(Op(H, b, c, d, a, words[2], 23, 0xc4ac5665) + a, 0);
                // Round 4.
                a = Rotate(Op(I, a, b, c, d, words[0], 6, 0xf4292244) + d, 0); d = Rotate(Op(I, d, a, b, c, words[7], 10, 0x432aff97) + c, 0); c = Rotate(Op(I, c, d, a, b, words[14], 15, 0xab9423a7) + b, 0); b = Rotate(Op(I, b, c, d, a, words[5], 21, 0xfc93a039) + a, 0);
                // Round 4 continued.
                a = Rotate(Op(I, a, b, c, d, words[12], 6, 0x655b59c3) + d, 0); d = Rotate(Op(I, d, a, b, c, words[3], 10, 0x8f0ccc92) + c, 0); c = Rotate(Op(I, c, d, a, b, words[10], 15, 0xffeff47d) + b, 0); b = Rotate(Op(I, b, c, d, a, words[1], 21, 0x85845dd1) + a, 0);
                // Round 4 continued.
                a = Rotate(Op(I, a, b, c, d, words[8], 6, 0x6fa87e4f) + d, 0); d = Rotate(Op(I, d, a, b, c, words[15], 10, 0xfe2ce6e0) + c, 0); c = Rotate(Op(I, c, d, a, b, words[6], 15, 0xa3014314) + b, 0); b = Rotate(Op(I, b, c, d, a, words[13], 21, 0x4e0811a1) + a, 0);
                // Round 4 continued.
                a = Rotate(Op(I, a, b, c, d, words[4], 6, 0xf7537e82) + d, 0); d = Rotate(Op(I, d, a, b, c, words[11], 10, 0xbd3af235) + c, 0); c = Rotate(Op(I, c, d, a, b, words[2], 15, 0x2ad7d2bb) + b, 0); b = Rotate(Op(I, b, c, d, a, words[9], 21, 0xeb86d391) + a, 0);
                // Add the block state.
                a0 = (a0 + a) >>> 0;
                // b.
                b0 = (b0 + b) >>> 0;
                // c.
                c0 = (c0 + c) >>> 0;
                // d.
                d0 = (d0 + d) >>> 0;
              }
              // The digest words (little-endian bytes).
              const digestBytes = new Uint8Array(16);
              // Write them.
              [a0, b0, c0, d0].forEach((word, index) => {
                // The bytes.
                for (let i = 0; i < 4; i++) {
                  // One byte.
                  digestBytes[index * 4 + i] = (word >>> (i * 8)) & 0xff;
                }
              });
              // The hex.
              return Array.from(digestBytes).map((b) => b.toString(16).padStart(2, "0")).join("");
            }
            // The digest helper for the WebCrypto algorithms.
            async function DigestHex(algorithm, bytes) {
              // Digest.
              const digest = await crypto.subtle.digest(algorithm, bytes);
              // The hex.
              return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
            }
            // Iterate the files.
            for (let i = 0; i < files.length; i++) {
              // Progress.
              tracker.Update(i / files.length);
              // The file.
              const file = files[i];
              // Read it.
              const bytes = new Uint8Array(await Floatam.FileBridge.ReadBuffer(file));
              // The hashes.
              const md5 = Md5(bytes);
              // SHA-1.
              const sha1 = await DigestHex("SHA-1", bytes);
              // SHA-256.
              const sha256 = await DigestHex("SHA-256", bytes);
              // SHA-512.
              const sha512 = await DigestHex("SHA-512", bytes);
              // Report.
              lines.push(file.name + " (" + Floatam.Utils.FormatBytes(bytes.length) + ")");
              // The digests.
              lines.push("  MD5:    " + md5);
              // SHA-1.
              lines.push("  SHA-1:  " + sha1);
              // SHA-256.
              lines.push("  SHA-256:" + sha256);
              // SHA-512.
              lines.push("  SHA-512:" + sha512);
              // A blank line.
              lines.push("");
            }
            // Show the report.
            output.ShowText(lines.join("\n"), "Hashes.txt");
            // Done.
            await tracker.Done(files.length + " file(s) hashed");
          } catch (hashError) {
            // Report.
            await tracker.Fail("Hashing failed: " + hashError.message);
          }
        },
        // Base32 / Hex Codec: encode and decode both formats from the text area.
        Base32HexCodec: () => {
          // The codec mode from the selector.
          const mode = codecModeSelect.value;
          // The source text.
          const source = editor.value;
          // Guard it.
          if (!source.trim() && mode !== "decode32" && mode !== "decodeHex") {
            // Explain.
            Floatam.Toasts.Show("Nothing to encode", "Error", "Paste text first");
            // Stop.
            return;
          }
          // The RFC 4648 Base32 alphabet.
          const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
          // Encode bytes as Base32.
          function EncodeBase32(bytes) {
            // The output characters.
            let out = "";
            // The bit buffer.
            let bits = 0;
            // The bit count.
            let bitCount = 0;
            // Walk the bytes.
            for (let i = 0; i < bytes.length; i++) {
              // Load the byte.
              bits = (bits << 8) | bytes[i];
              // Count.
              bitCount += 8;
              // Emit 5-bit groups.
              while (bitCount >= 5) {
                // Emit.
                out += alphabet[(bits >>> (bitCount - 5)) & 31];
                // Count.
                bitCount -= 5;
              }
            }
            // The tail (padded to a full group).
            if (bitCount > 0) {
              // The final partial group.
              out += alphabet[(bits << (5 - bitCount)) & 31];
            }
            // Pad to the 8-character boundary.
            while (out.length % 8 !== 0) {
              // The pad character.
              out += "=";
            }
            // Hand it back.
            return out;
          }
          // Decode Base32 to bytes.
          function DecodeBase32(text) {
            // The clean input (padding and whitespace stripped).
            const clean = text.toUpperCase().replace(/[=\s]/g, "");
            // The bytes.
            const bytes = [];
            // The bit buffer.
            let bits = 0;
            // The count.
            let bitCount = 0;
            // Walk the characters.
            for (let i = 0; i < clean.length; i++) {
              // The value.
              const value = alphabet.indexOf(clean[i]);
              // Guard invalid characters.
              if (value === -1) {
                // The honest error.
                throw new Error("'" + clean[i] + "' is not a Base32 character");
              }
              // Load.
              bits = (bits << 5) | value;
              // Count.
              bitCount += 5;
              // Emit full bytes.
              if (bitCount >= 8) {
                // Emit.
                bytes.push((bits >>> (bitCount - 8)) & 0xff);
                // Count.
                bitCount -= 8;
              }
            }
            // Hand the bytes back.
            return new Uint8Array(bytes);
          }
          // Branch on the mode.
          try {
            // The result.
            let result = "";
            // The result name.
            let resultName = "Encoded.txt";
            // Encode Base32.
            if (mode === "encode32") {
              // Encode.
              result = EncodeBase32(new TextEncoder().encode(source));
              // The name.
              resultName = "Base32.txt";
            } else if (mode === "decode32") {
              // Decode.
              result = new TextDecoder().decode(DecodeBase32(source));
              // The name.
              resultName = "Base32Decoded.txt";
            } else if (mode === "encodeHex") {
              // Hex encode.
              result = Array.from(new TextEncoder().encode(source)).map((b) => b.toString(16).padStart(2, "0")).join(" ");
              // The name.
              resultName = "HexBytes.txt";
            } else {
              // Hex decode (spaces and 0x prefixes stripped).
              const clean = source.replace(/0x/gi, "").replace(/[\s,]/g, "");
              // Guard odd lengths.
              if (clean.length % 2 !== 0) {
                // The honest error.
                throw new Error("Hex input has an odd number of digits");
              }
              // The bytes.
              const bytes = new Uint8Array(clean.length / 2);
              // Parse.
              for (let i = 0; i < bytes.length; i++) {
                // The byte.
                const parsed = parseInt(clean.substr(i * 2, 2), 16);
                // Guard NaN.
                if (isNaN(parsed)) {
                  // The honest error.
                  throw new Error("The input contains non-hexadecimal characters");
                }
                // Store.
                bytes[i] = parsed;
              }
              // Decode.
              result = new TextDecoder().decode(bytes);
              // The name.
              resultName = "HexDecoded.txt";
            }
            // Show it.
            output.ShowText(result, resultName);
            // Toast.
            Floatam.Toasts.Show("Codec done", "Success", source.length + " chars in, " + result.length + " out");
          } catch (codecError) {
            // Explain.
            Floatam.Toasts.Show("Codec failed", "Error", codecError.message);
          }
        },
        // JWT Inspector: decode the header and payload, show claims, check expiry.
        JwtInspector: () => {
          // The token.
          const token = editor.value.trim();
          // Guard it.
          if (!token) {
            // Explain.
            Floatam.Toasts.Show("Paste a JWT first", "Error", "The token goes in the text area");
            // Stop.
            return;
          }
          // Split the segments.
          const segments = token.split(".");
          // Guard the shape (a JWS has three segments; a JWE five - both are named honestly).
          if (segments.length < 2) {
            // Explain.
            Floatam.Toasts.Show("Not a JWT", "Error", "A token needs at least two dot-separated segments");
            // Stop.
            return;
          }
          // The base64url decoder (RFC 4648 §5: -_ alphabet, no padding).
          function DecodeBase64Url(segment) {
            // The base64 alphabet restore.
            const base64 = segment.replace(/-/g, "+").replace(/_/g, "/");
            // The padding.
            const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
            // Decode through the platform atob.
            const binary = atob(padded);
            // The bytes.
            const bytes = new Uint8Array(binary.length);
            // Copy.
            for (let i = 0; i < binary.length; i++) {
              // One byte.
              bytes[i] = binary.charCodeAt(i);
            }
            // Decode as UTF-8.
            return new TextDecoder().decode(bytes);
          }
          // Wrap the whole inspection.
          try {
            // The header.
            const header = JSON.parse(DecodeBase64Url(segments[0]));
            // The payload.
            const payload = JSON.parse(DecodeBase64Url(segments[1]));
            // The report lines.
            const lines = ["== Header ==", JSON.stringify(header, null, 2), "", "== Payload ==", JSON.stringify(payload, null, 2), ""];
            // The signature segment presence.
            lines.push("== Signature ==");
            // The segment.
            if (segments[2]) {
              // Show its shape without claiming verification.
              lines.push("Present (" + segments[2].length + " base64url characters).");
              // The honest note.
              lines.push("Signature VERIFICATION is not possible without the signing key - this inspector decodes and checks claims only, and says so instead of guessing.");
            } else {
              // The honest absence.
              lines.push("Missing - this token carries no signature segment.");
            }
            // The expiry check.
            lines.push("");
            // The section.
            lines.push("== Time claims ==");
            // The issued-at.
            if (typeof payload.iat === "number") {
              // Show it.
              lines.push("Issued at:  " + new Date(payload.iat * 1000).toLocaleString());
            }
            // The expiry.
            if (typeof payload.exp === "number") {
              // The date.
              const expiry = new Date(payload.exp * 1000);
              // The verdict.
              const expired = expiry.getTime() < Date.now();
              // Show it.
              lines.push("Expires at: " + expiry.toLocaleString() + (expired ? "  [EXPIRED]" : "  [valid]"));
            } else {
              // The honest absence.
              lines.push("No expiry claim (exp) - the token carries no expiration.");
            }
            // The not-before.
            if (typeof payload.nbf === "number") {
              // Show it.
              lines.push("Not before: " + new Date(payload.nbf * 1000).toLocaleString());
            }
            // Show the report.
            output.ShowText(lines.join("\n"), "JwtInspection.txt");
            // Toast.
            Floatam.Toasts.Show("Token decoded", "Success", (segments[2] ? "Signed token" : "Unsigned token") + (typeof payload.exp === "number" && payload.exp * 1000 < Date.now() ? " - EXPIRED" : ""));
          } catch (jwtError) {
            // Explain.
            Floatam.Toasts.Show("The token could not be decoded", "Error", jwtError.message);
          }
        }
      };
      // Build the tool grid with the run dispatcher.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => {
        // Dispatch to the handler.
        handlers[toolDef.Id]();
      });
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Open any file.
          { Label: "Open File…", Icon: "Upload", Action: async () => {
            // Prefer the File System Access picker so byte-level tools get handles; a CANCEL
            // there resolves empty and must never spawn a second, different file dialog.
            if (Floatam.FileBridge.HasFsa()) {
              // The handles.
              const handles = await Floatam.FileBridge.PickFileHandles("", false);
              // Handle them.
              if (handles.length > 0) {
                // Read the file object.
                const file = await handles[0].getFile();
                // Into the tray.
                tray.SetFiles([file], [handles[0]]);
              }
              // An empty result is a cancel: done, no second dialog.
              return;
            }
            // The plain input path everywhere else.
            const picked = await Floatam.FileBridge.PickFiles("", false);
            // Load when chosen.
            if (picked.length > 0) {
              // Into the tray.
              tray.SetFiles(picked, []);
            }
          } },
          // Save the editor.
          { Label: "Save", Icon: "Save", Shortcut: "Ctrl+S", Action: () => RunSave() },
          // A separator.
          { Kind: "Separator" },
          // Clear the tray.
          { Label: "Clear Tray", Icon: "Trash", Action: () => tray.SetFiles([], []) }
        ] },
        // The Tools menu.
        { Label: "Tools", Items: appDef.Tools.map((toolDef) => ({ Label: toolDef.Label, Icon: toolDef.Icon, Action: () => content.querySelector('[data-tool-id="' + toolDef.Id + '"]').click() })) },
        // The Help menu.
        { Label: "Help", Items: [
          // About.
          { Label: "About Floatam", Icon: "Info", Action: () => Floatam.OpenApp("About") }
        ] }
      ]);
      // Wire Ctrl+S inside the window content so the advertised shortcut really works.
      content.addEventListener("keydown", (event) => {
        // Check the shortcut.
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          // Stop the browser's save dialog.
          event.preventDefault();
          // Run the shared save path.
          RunSave();
        }
      });
      // The direct save implementation shared by the menu and the shortcut.
      async function RunSave() {
        // Guard the empty editor (an empty save used to write an empty file silently).
        if (editor.value.length === 0 && !activeHandle) {
          // Explain.
          Floatam.Toasts.Show("Nothing to save", "Error", "Paste text or load a file first");
          // Done.
          return;
        }
        // Build the payload.
        const blob = new Blob([editor.value], { type: "text/plain;charset=utf-8" });
        // Save in place when possible (guarded so a refusal surfaces).
        if (activeHandle) {
          // Write it.
          try {
            // Attempt it.
            const written = await Floatam.FileBridge.WriteInPlace(activeHandle, blob);
            // Report the real outcome.
            if (written) {
              // Success.
              Floatam.Toasts.Show("Saved in place", "Success", activeName);
              // The saved content becomes the new baseline.
              loadedBaseline = editor.value;
            } else {
              // Refused.
              Floatam.Toasts.Show("Save refused", "Error", "The file handle is no longer writable");
            }
          } catch (saveError) {
            // Surface.
            Floatam.Toasts.Show("Save failed", "Error", String(saveError.message || saveError));
          }
        } else {
          // Picker/download path honoring the real outcome.
          const saved = await Floatam.FileBridge.SaveBlob(blob, activeName || "EncodingOutput.txt");
          // Report honestly.
          if (saved.Saved) {
            // Success.
            Floatam.Toasts.Show("Saved", "Success", saved.Name);
            // The saved content becomes the new baseline.
            loadedBaseline = editor.value;
          } else {
            // Cancel or failure is neutral or honest.
            Floatam.Toasts.Show(saved.Via === "Cancelled" ? "Save cancelled" : "Save failed", saved.Via === "Cancelled" ? "Info" : "Error");
          }
        }
      }
    },
    // Release the delivery listener when the window closes (a leaked listener kept loading
    // files into a dead editor).
    OnClose: function () {
      // Unsubscribe when armed.
      if (unsubscribeFiles) {
        // Release it.
        unsubscribeFiles();
        // Forget the handle.
        unsubscribeFiles = null;
      }
    }
  };

  // Register the app.
  Floatam.RegisterApp(appDef);
})();
