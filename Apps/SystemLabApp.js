// SystemLabApp.js — the System & Accessibility Lab: seven zero-dependency tools in one window.
// ClipboardHistory keeps the session's last 50 clipboard entries through the desktop bridge (a
// memory-only ring that dies with the app); SessionExporter writes the whole shell state (open
// windows, geometry, the settings, the dock profile) into one JSON file and restores it;
// ThemeBuilder tweaks a copy of any of the registry's themes and exports it as a versioned JSON
// theme file; ScreenshotAnnotator freezes the screen through the bridge and edits it in-app
// (boxes, arrows, redactions) before the save; ContrastSimulator grades any color pair for WCAG
// AA/AAA and simulates the four color-vision-deficiency matrices; ErrorDashboard aggregates the
// session's anonymized error codes (local counts, never a network byte); TunnelHelper prints the
// exact cloudflared commands for a temporary localhost tunnel.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The close flag for this app's window.
  let windowClosed = false;

  // The shared helpers.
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
    // Cap.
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
    label.style.minWidth = "96px";
    // Attach.
    row.appendChild(label);
    // The input.
    const input = Floatam.Utils.El("input", "FindInput");
    // The placeholder.
    if (placeholder) { input.placeholder = placeholder; }
    // The width.
    input.style.width = (width || 320) + "px";
    // Label it.
    input.setAttribute("aria-label", labelText);
    // Attach both.
    row.appendChild(input);
    host.appendChild(row);
    // Hand it back.
    return { Row: row, Input: input };
  }

  // ---------------------------------------------------------------------------
  // Tool 1: the clipboard history manager.
  // ---------------------------------------------------------------------------

  function BuildClipboardHistorySection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "The session's clipboard ring through the desktop bridge: capture the current clipboard on demand, keep the last 50 entries in main-process memory (never a disk write), and restore any entry with a click. The ring dies with the app - that is the privacy contract.");
    // The buttons row.
    const buttonRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonRow);
    // The capture button.
    const captureButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Capture Now");
    // The type.
    captureButton.type = "button";
    // Attach.
    buttonRow.appendChild(captureButton);
    // The list button.
    const listButton = Floatam.Utils.El("button", "ActionButton", "Show the Ring");
    // The type.
    listButton.type = "button";
    // Attach.
    buttonRow.appendChild(listButton);
    // The result.
    const result = BuildResultBlock(section, "The clipboard ring");
    // Wire the capture.
    captureButton.addEventListener("click", async () => {
      // The bridge guard.
      if (!window.FloatamBridge || typeof window.FloatamBridge.ReadClipboard !== "function") {
        // The honest web refusal.
        result.textContent = "A web page cannot read the clipboard without a user gesture and cannot poll it in the background - a security boundary, not a missing feature.\n\nThe desktop shell keeps the ring through its bridge (a memory-only 50-entry ring that dies with the app). On the web, the browser's own clipboard history (Win+V on Windows) is the equivalent.";
        // Explain.
        Floatam.Toasts.Show("Desktop-shell tool", "Info", "The clipboard ring lives in the desktop shell");
        // Stop.
        return;
      }
      try {
        // Capture.
        const response = await window.FloatamBridge.ReadClipboard();
        // The failure path.
        if (!response || !response.Ok) {
          // Explain.
          result.textContent = "The clipboard read failed:\n" + String((response && response.Error) || "unknown error");
          // Stop.
          return;
        }
        // Paint.
        result.textContent = "Captured (" + (response.Text || "(empty)").length + " characters):\n" + String(response.Text || "").slice(0, 2000);
        // Confirm.
        Floatam.Toasts.Show("Clipboard captured", "Success", (response.Text || "").length + " characters joined the ring");
      } catch (bridgeError) {
        // The real failure.
        Floatam.Toasts.Show("Clipboard failed", "Error", String(bridgeError.message || bridgeError));
      }
    });
    // Wire the list.
    listButton.addEventListener("click", async () => {
      // The bridge guard.
      if (!window.FloatamBridge || typeof window.FloatamBridge.ReadClipboardHistory !== "function") {
        // Explain.
        Floatam.Toasts.Show("Desktop-shell tool", "Info", "The clipboard ring lives in the desktop shell");
        // Stop.
        return;
      }
      try {
        // Read the ring.
        const response = await window.FloatamBridge.ReadClipboardHistory();
        // The entries.
        const entries = (response && response.Entries) || [];
        // The guard.
        if (!entries.length) {
          // Explain.
          result.textContent = "The ring is empty (capture a few clipboards with Capture Now first).";
          // Stop.
          return;
        }
        // The lines.
        const lines = entries.map((entry, index) => "[" + index + "] " + String(entry).replace(/\n/g, "\\n").slice(0, 120));
        // Paint.
        result.textContent = "The last " + entries.length + " captured entries (newest first):\n" + lines.join("\n") + "\n\nThe ring lives in the main process's memory only; quitting the app clears it.";
        // Confirm.
        Floatam.Toasts.Show("Ring listed", "Success", entries.length + " entries");
      } catch (bridgeError) {
        // The real failure.
        Floatam.Toasts.Show("Ring failed", "Error", String(bridgeError.message || bridgeError));
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 2: the session state exporter / importer.
  // ---------------------------------------------------------------------------

  function BuildSessionExporterSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "The whole shell state in one JSON file: the open windows and their geometry, the settings, the theme, the dock profile and the tool-usage counts. Export it, share it, restore it - the import states exactly what it will overwrite.");
    // The buttons row.
    const buttonRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonRow);
    // The export button.
    const exportButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Export Session State");
    // The type.
    exportButton.type = "button";
    // Attach.
    buttonRow.appendChild(exportButton);
    // The import file input (hidden from the layout; the button below triggers it).
    const importInput = Floatam.Utils.El("input");
    // Mark it (the suite's hidden file input pattern).
    importInput.className = "HiddenFileInput";
    // The type.
    importInput.type = "file";
    // The accept.
    importInput.accept = ".json,application/json";
    // The label.
    importInput.setAttribute("aria-label", "Pick the session state JSON to import");
    // Attach.
    buttonRow.appendChild(importInput);
    // The import trigger button.
    const importButton = Floatam.Utils.El("button", "MiniButton");
    // The type.
    importButton.type = "button";
    // Insert the icon.
    importButton.appendChild(Floatam.Icons.Get("Upload", 13));
    // Append the label.
    importButton.appendChild(document.createTextNode("Choose File…"));
    // Wire the trigger (the input stays hidden from the layout and the pointer).
    importButton.addEventListener("click", () => importInput.click());
    // Attach.
    buttonRow.appendChild(importButton);
    // The result.
    const result = BuildResultBlock(section, "The session report");
    // Wire the export.
    exportButton.addEventListener("click", () => {
      try {
        // The windows state (the live windows through the DOM's own app-id records).
        const windows = Array.from(document.querySelectorAll(".FloatWindow")).map((root) => ({ AppId: root.dataset.appId, X: root.offsetLeft, Y: root.offsetTop, Width: root.offsetWidth, Height: root.offsetHeight }));
        // The persisted storage keys (the settings and counters).
        const storage = {};
        // The keys.
        ["Theme", "Typography", "ToolUsage", "DockProfile", "SavedColors"].forEach((key) => {
          // Read each.
          storage[key] = Floatam.Storage.Get(key, null);
        });
        // The snapshot.
        const snapshot = { Product: "Floatam", Version: "0.2.0", ExportedAt: new Date().toISOString(), Windows: windows, Storage: storage, Language: document.documentElement.lang || "en" };
        // The JSON text.
        const jsonText = JSON.stringify(snapshot, null, 2);
        // The download.
        Floatam.Utils.DownloadBlob(new Blob([jsonText], { type: "application/json" }), "FloatamSession.json");
        // Paint.
        result.textContent = "Exported " + windows.length + " open windows + the persisted storage keys.\n\n" + jsonText.slice(0, 1200) + (jsonText.length > 1200 ? "\n... (" + (jsonText.length - 1200) + " more characters in the file)" : "");
        // Confirm.
        Floatam.Toasts.Show("Session exported", "Success", "FloatamSession.json (" + jsonText.length.toLocaleString() + " characters)");
      } catch (exportError) {
        // The real failure.
        Floatam.Toasts.Show("Export failed", "Error", String(exportError.message || exportError));
      }
    });
    // Wire the import.
    importInput.addEventListener("change", async () => {
      // The file.
      const file = importInput.files && importInput.files[0];
      // The guard.
      if (!file) {
        // Stop.
        return;
      }
      try {
        // Read.
        const text = await file.text();
        // Parse.
        const snapshot = JSON.parse(text);
        // The product guard (a foreign JSON is refused, not half-applied).
        if (snapshot.Product !== "Floatam") {
          // Refuse.
          result.textContent = "The file is not a Floatam session export (the Product field says \"" + snapshot.Product + "\") - nothing was changed.";
          // Explain.
          Floatam.Toasts.Show("Not a session file", "Error", "The Product field does not match");
          // Stop.
          return;
        }
        // Apply the storage keys (each key lands only when the value exists).
        const applied = [];
        // The walk.
        Object.keys(snapshot.Storage || {}).forEach((key) => {
          // The guard.
          if (snapshot.Storage[key] !== null && snapshot.Storage[key] !== undefined) {
            // Write.
            Floatam.Storage.Set(key, snapshot.Storage[key]);
            // Record.
            applied.push(key);
          }
        });
        // The report.
        result.textContent = "Imported the session from " + snapshot.ExportedAt + ".\nStorage keys applied: " + (applied.join(", ") || "(none present)") + "\nWindows in the file: " + ((snapshot.Windows || []).length) + " (the windows do not auto-open - the storage, theme and counters restored; reopen the apps you want).\n\nReload the page (or the shell) to see the theme and settings land.";
        // Confirm.
        Floatam.Toasts.Show("Session imported", "Success", applied.length + " storage keys restored");
      } catch (importError) {
        // The real failure.
        result.textContent = "The import failed:\n" + String(importError.message || importError);
        // Explain.
        Floatam.Toasts.Show("Import failed", "Error", String(importError.message || importError));
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 3: the custom theme builder.
  // ---------------------------------------------------------------------------

  function BuildThemeBuilderSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "A working copy of any registry theme with the four knobs that matter (accent, canvas, text, border), a live preview card, and the export as a versioned JSON theme file the community can share. The builder never touches the live theme until the Apply button says so.");
    // The base theme select.
    const baseRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(baseRow);
    // The label.
    const baseLabel = Floatam.Utils.El("span", "", "Base theme");
    // The width.
    baseLabel.style.minWidth = "96px";
    // Attach.
    baseRow.appendChild(baseLabel);
    // The theme select (the theme registry's names - the source the shell itself reads).
    const themeSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    (Floatam.ThemeEngine && Floatam.ThemeEngine.Registry ? Floatam.ThemeEngine.Registry.map((theme) => theme.Id) : ["ModernLight", "ModernDark"]).forEach((name) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = name;
      // The label.
      option.textContent = name;
      // Attach.
      themeSelect.appendChild(option);
    });
    // Label it.
    themeSelect.setAttribute("aria-label", "The base theme to tweak");
    // Attach.
    baseRow.appendChild(themeSelect);
    // The four color rows.
    const colorInputs = {};
    // The knobs.
    [["accent", "#0f766e"], ["canvasTop", "#eef1f6"], ["text", "#1b2534"], ["border", "#d8e0ec"]].forEach((pair) => {
      // The row.
      const row = Floatam.Utils.El("div", "OptionRow");
      // The label.
      const label = Floatam.Utils.El("span", "", pair[0]);
      // The width.
      label.style.minWidth = "96px";
      // Attach.
      row.appendChild(label);
      // The hex input.
      const input = Floatam.Utils.El("input", "FindInput");
      // The value.
      input.value = pair[1];
      // The width.
      input.style.width = "120px";
      // The label.
      input.setAttribute("aria-label", "The " + pair[0] + " color hex");
      // Attach.
      row.appendChild(input);
      // The live swatch.
      const swatch = document.createElement("span");
      // The styling.
      swatch.style.cssText = "display:inline-block;width:22px;height:22px;border-radius:6px;border:1px solid var(--borderStrong);vertical-align:middle;margin-left:8px;";
      // Attach.
      row.appendChild(swatch);
      // Attach the row.
      section.appendChild(row);
      // Track it.
      colorInputs[pair[0]] = { Input: input, Swatch: swatch };
      // The live paint.
      input.addEventListener("input", () => { swatch.style.background = input.value; });
    });
    // The preview card.
    const preview = document.createElement("div");
    // The styling (a miniature app surface).
    preview.style.cssText = "padding:14px 16px;border-radius:12px;margin-top:10px;max-width:340px;";
    // Paint the initial.
    function RepaintPreview() {
      // The colors.
      preview.style.background = colorInputs.canvasTop.Input.value;
      // The border.
      preview.style.border = "1px solid " + colorInputs.border.Input.value;
      // The text.
      preview.style.color = colorInputs.text.Input.value;
      // The content.
      preview.innerHTML = "";
      // The title.
      const title = document.createElement("b");
      // The text.
      title.textContent = "Floatam theme preview";
      // Attach.
      preview.appendChild(title);
      // The line.
      const line = document.createElement("div");
      // The text.
      line.textContent = "The quick brown fox jumps over the lazy dog - 0123456789";
      // The size.
      line.style.fontSize = "12px";
      // The margin.
      line.style.marginTop = "6px";
      // Attach.
      preview.appendChild(line);
      // The button chip.
      const chip = document.createElement("span");
      // The styling.
      chip.style.cssText = "display:inline-block;margin-top:8px;padding:5px 10px;border-radius:8px;color:#fff;font-size:11px;";
      // The paint.
      chip.style.background = colorInputs.accent.Input.value;
      // The text.
      chip.textContent = "An accent button";
      // Attach.
      preview.appendChild(chip);
    }
    // Attach the preview.
    section.appendChild(preview);
    // The buttons row.
    const buttonRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonRow);
    // The export button.
    const exportButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Export the Theme JSON");
    // The type.
    exportButton.type = "button";
    // Attach.
    buttonRow.appendChild(exportButton);
    // The apply-live button.
    const applyButton = Floatam.Utils.El("button", "ActionButton", "Preview Live on the App");
    // The type.
    applyButton.type = "button";
    // Attach.
    buttonRow.appendChild(applyButton);
    // Wire the live preview button (the app's own theme tokens take the values until reload).
    applyButton.addEventListener("click", () => {
      // The root element.
      const root = document.documentElement;
      // Apply the four tokens live.
      root.style.setProperty("--accent", colorInputs.accent.Input.value);
      root.style.setProperty("--canvasTop", colorInputs.canvasTop.Input.value);
      root.style.setProperty("--text", colorInputs.text.Input.value);
      root.style.setProperty("--border", colorInputs.border.Input.value);
      // Confirm.
      Floatam.Toasts.Show("Previewed live", "Success", "The tokens revert on reload - export the JSON for a permanent theme");
    });
    // Wire the export.
    exportButton.addEventListener("click", () => {
      // The theme file.
      const themeFile = { Product: "Floatam", ThemeFormat: 1, Base: themeSelect.value, Name: themeSelect.value + " (custom)", Tokens: { accent: colorInputs.accent.Input.value, canvasTop: colorInputs.canvasTop.Input.value, text: colorInputs.text.Input.value, border: colorInputs.border.Input.value } };
      // The JSON.
      const jsonText = JSON.stringify(themeFile, null, 2);
      // Download.
      Floatam.Utils.DownloadBlob(new Blob([jsonText], { type: "application/json" }), "FloatamTheme.json");
      // The report.
      result.textContent = jsonText;
      // Confirm.
      Floatam.Toasts.Show("Theme exported", "Success", "FloatamTheme.json (ThemeFormat 1)");
    });
    // The result.
    const result = BuildResultBlock(section, "The exported theme file");
    // Repaint on every change.
    Object.keys(colorInputs).forEach((key) => colorInputs[key].Input.addEventListener("input", RepaintPreview));
    // The initial paint.
    RepaintPreview();
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 4: the screenshot annotator.
  // ---------------------------------------------------------------------------

  function BuildScreenshotAnnotatorSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Freeze the screen through the desktop bridge (with an optional countdown that hides the shell first), then edit the frame in-app - drag rectangles, arrows and redaction blocks over it, and save the annotated PNG. The web build states the honest limit.");
    // The options row.
    const optionsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(optionsRow);
    // The label.
    const countdownLabel = Floatam.Utils.El("span", "", "Countdown");
    // The width.
    countdownLabel.style.minWidth = "96px";
    // Attach.
    optionsRow.appendChild(countdownLabel);
    // The countdown field.
    const countdownField = Floatam.Utils.CreateNumberField({ Min: 0, Max: 10, Step: 1, Value: 3, Width: 70, Label: "The countdown in seconds before the capture" });
    // Attach.
    optionsRow.appendChild(countdownField.Root);
    // The hide-shell checkbox.
    const hideBox = Floatam.Utils.El("input");
    // The type.
    hideBox.type = "checkbox";
    // The state.
    hideBox.checked = true;
    // The label.
    hideBox.setAttribute("aria-label", "Hide the shell during the capture");
    // The wrap.
    const hideWrap = Floatam.Utils.El("label", "InlineOption");
    // Assemble.
    hideWrap.appendChild(hideBox);
    hideWrap.appendChild(Floatam.Utils.El("span", "", "Hide the shell"));
    // Attach.
    optionsRow.appendChild(hideWrap);
    // The capture button.
    const captureButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Capture the Screen");
    // The type.
    captureButton.type = "button";
    // Attach.
    section.appendChild(captureButton);
    // The tool row (the annotation modes).
    const toolRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(toolRow);
    // The mode buttons.
    const modeButtons = {};
    // The modes.
    [["Box", "Rectangle"], ["Arrow", "Arrow"], ["Redact", "Redaction"]].forEach((pair) => {
      // The button.
      const button = Floatam.Utils.El("button", "MiniButton", pair[1]);
      // The type.
      button.type = "button";
      // Label it.
      button.setAttribute("aria-label", "Draw with the " + pair[1] + " tool");
      // Attach.
      toolRow.appendChild(button);
      // Track it.
      modeButtons[pair[0]] = button;
    });
    // The active mode state.
    let activeMode = "Box";
    // The initial mark.
    modeButtons.Box.classList.add("Active");
    // The mode wiring.
    Object.keys(modeButtons).forEach((mode) => modeButtons[mode].addEventListener("click", () => {
      // Set it.
      activeMode = mode;
      // The classes.
      Object.keys(modeButtons).forEach((other) => modeButtons[other].classList.toggle("Active", other === mode));
    }));
    // The canvas.
    const canvas = document.createElement("canvas");
    // The styling.
    canvas.style.maxWidth = "100%";
    canvas.style.borderRadius = "10px";
    canvas.style.border = "1px solid var(--border)";
    canvas.style.cursor = "crosshair";
    // The label.
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "The screenshot editing canvas");
    // Attach.
    section.appendChild(canvas);
    // The save button.
    const saveButton = Floatam.Utils.El("button", "ActionButton", "Save the Annotated PNG");
    // The type.
    saveButton.type = "button";
    // Attach.
    section.appendChild(saveButton);
    // The result.
    const result = BuildResultBlock(section, "Notes");
    // The drawing state.
    const shapes = [];
    // The in-progress drag.
    let dragStart = null;
    // The image state.
    let frameImage = null;
    // The repaint.
    function Repaint() {
      // The guard.
      if (!frameImage) { return; }
      // The context.
      const ctx = canvas.getContext("2d");
      // The image.
      ctx.drawImage(frameImage, 0, 0, canvas.width, canvas.height);
      // The shapes.
      shapes.forEach((shape) => {
        // The color.
        ctx.strokeStyle = "#e11d48";
        // The fill.
        ctx.fillStyle = "rgba(225,29,72,0.12)";
        // The width.
        ctx.lineWidth = 3;
        // The branch.
        if (shape.Kind === "Box") {
          // The rect.
          ctx.fillRect(shape.X, shape.Y, shape.Width, shape.Height);
          ctx.strokeRect(shape.X, shape.Y, shape.Width, shape.Height);
        } else if (shape.Kind === "Arrow") {
          // The shaft.
          ctx.beginPath();
          ctx.moveTo(shape.X, shape.Y);
          ctx.lineTo(shape.X + shape.Width, shape.Y + shape.Height);
          ctx.stroke();
          // The head (the simple two-line arrow).
          const angle = Math.atan2(shape.Height, shape.Width);
          // The head length.
          const head = 14;
          // The two lines.
          ctx.beginPath();
          ctx.moveTo(shape.X + shape.Width, shape.Y + shape.Height);
          ctx.lineTo(shape.X + shape.Width - head * Math.cos(angle - 0.4), shape.Y + shape.Height - head * Math.sin(angle - 0.4));
          ctx.moveTo(shape.X + shape.Width, shape.Y + shape.Height);
          ctx.lineTo(shape.X + shape.Width - head * Math.cos(angle + 0.4), shape.Y + shape.Height - head * Math.sin(angle + 0.4));
          ctx.stroke();
        } else if (shape.Kind === "Redact") {
          // The solid black block.
          ctx.fillStyle = "#000000";
          ctx.fillRect(shape.X, shape.Y, shape.Width, shape.Height);
        }
      });
    }
    // The canvas pointer wiring.
    canvas.addEventListener("pointerdown", (downEvent) => {
      // The guard.
      if (!frameImage) { return; }
      // The position.
      const rect = canvas.getBoundingClientRect();
      // The start.
      dragStart = { X: (downEvent.clientX - rect.left) * (canvas.width / rect.width), Y: (downEvent.clientY - rect.top) * (canvas.height / rect.height) };
    });
    canvas.addEventListener("pointermove", (moveEvent) => {
      // The guard.
      if (!dragStart) { return; }
      // The position.
      const rect = canvas.getBoundingClientRect();
      // The current.
      const current = { X: (moveEvent.clientX - rect.left) * (canvas.width / rect.width), Y: (moveEvent.clientY - rect.top) * (canvas.height / rect.height) };
      // The preview shape.
      const preview = { Kind: activeMode, X: Math.min(dragStart.X, current.X), Y: Math.min(dragStart.Y, current.Y), Width: Math.abs(current.X - dragStart.X), Height: Math.abs(current.Y - dragStart.Y) };
      // Repaint with the preview on top.
      Repaint();
      // The context.
      const ctx = canvas.getContext("2d");
      // The preview paint.
      ctx.strokeStyle = "#e11d48";
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeRect(preview.X, preview.Y, preview.Width, preview.Height);
      ctx.setLineDash([]);
    });
    canvas.addEventListener("pointerup", (upEvent) => {
      // The guard.
      if (!dragStart) { return; }
      // The position.
      const rect = canvas.getBoundingClientRect();
      // The end.
      const current = { X: (upEvent.clientX - rect.left) * (canvas.width / rect.width), Y: (upEvent.clientY - rect.top) * (canvas.height / rect.height) };
      // The shape.
      const shape = { Kind: activeMode, X: Math.min(dragStart.X, current.X), Y: Math.min(dragStart.Y, current.Y), Width: Math.abs(current.X - dragStart.X), Height: Math.abs(current.Y - dragStart.Y) };
      // The degenerate guard.
      if (shape.Width > 4 && shape.Height > 4) {
        // Record it.
        shapes.push(shape);
      }
      // Clear the drag.
      dragStart = null;
      // Repaint.
      Repaint();
    });
    // The undo (Ctrl+Z inside the canvas).
    canvas.tabIndex = 0;
    canvas.addEventListener("keydown", (keyEvent) => {
      // The undo.
      if ((keyEvent.ctrlKey || keyEvent.metaKey) && keyEvent.key.toLowerCase() === "z") {
        // Pop.
        shapes.pop();
        // Repaint.
        Repaint();
      }
    });
    // Wire the capture.
    captureButton.addEventListener("click", async () => {
      // The bridge guard.
      if (!window.FloatamBridge || typeof window.FloatamBridge.CaptureScreen !== "function") {
        // The honest web refusal.
        result.textContent = "A web page cannot capture the screen - a security boundary (the navigator API needs a user prompt and streams video, not stills).\n\nThe desktop shell freezes the whole screen through its bridge (with the countdown and the shell-hide), then the in-app editor takes over.";
        // Explain.
        Floatam.Toasts.Show("Desktop-shell tool", "Info", "The screen capture lives in the desktop shell");
        // Stop.
        return;
      }
      try {
        // Confirm the capture contract.
        result.textContent = "Capturing in " + countdownField.Get() + "s" + (hideBox.checked ? " (the shell hides first)..." : "...");
        // Capture.
        const response = await window.FloatamBridge.CaptureScreen(countdownField.Get(), hideBox.checked);
        // The failure path.
        if (!response || !response.Ok || !(response.Frames || []).length) {
          // Explain.
          result.textContent = "The capture failed:\n" + String((response && response.Error) || "no frames came back");
          // Stop.
          return;
        }
        // The first frame (the primary display for the single-display majority; the report names the count).
        const frame = response.Frames[0];
        // The image.
        const image = new Image();
        // The load.
        await new Promise((resolveLoad) => { image.onload = resolveLoad; image.src = frame.DataUrl; });
        // The canvas size.
        canvas.width = Math.min(960, image.naturalWidth);
        canvas.height = Math.round(canvas.width * (image.naturalHeight / image.naturalWidth));
        // The image.
        frameImage = image;
        // Reset the shapes.
        shapes.length = 0;
        // Repaint.
        Repaint();
        // The report.
        result.textContent = "Captured " + response.Frames.length + " display(s); editing the first (" + image.naturalWidth + "x" + image.naturalHeight + " source, shown scaled).\nDrag on the frame with the Rectangle / Arrow / Redaction tools; Ctrl+Z undoes; Save writes the PNG.";
        // Confirm.
        Floatam.Toasts.Show("Screen captured", "Success", image.naturalWidth + "x" + image.naturalHeight);
      } catch (captureError) {
        // The real failure.
        Floatam.Toasts.Show("Capture failed", "Error", String(captureError.message || captureError));
      }
    });
    // Wire the save.
    saveButton.addEventListener("click", () => {
      // The guard.
      if (!frameImage) {
        // Explain.
        Floatam.Toasts.Show("Nothing to save yet", "Error", "Capture a screen first");
        // Stop.
        return;
      }
      // The PNG.
      const dataUrl = canvas.toDataURL("image/png");
      // The blob.
      const blob = Floatam.Utils.DataUrlToBlob(dataUrl);
      // The download.
      Floatam.Utils.DownloadBlob(blob, "FloatamAnnotation.png");
      // Confirm.
      Floatam.Toasts.Show("Saved", "Success", "FloatamAnnotation.png");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 5: the accessibility contrast simulator.
  // ---------------------------------------------------------------------------

  // The CVD simulation matrices (the Machado et al. style approximations, the standard 3x3s).
  const CvdMatrices = {
    Protanopia: [[0.567, 0.433, 0], [0.558, 0.442, 0], [0, 0.242, 0.758]],
    Deuteranopia: [[0.625, 0.375, 0], [0.7, 0.3, 0], [0, 0.3, 0.7]],
    Tritanopia: [[0.95, 0.05, 0], [0, 0.433, 0.567], [0, 0.475, 0.525]],
    Achromatopsia: [[0.299, 0.587, 0.114], [0.299, 0.587, 0.114], [0.299, 0.587, 0.114]]
  };

  function BuildContrastSimulatorSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "Any color pair graded for WCAG 2.1 AA (4.5:1) and AAA (7:1), large-text AA (3:1), with the pair rendered through the four color-vision-deficiency matrices so a palette that fails protanopia is caught before it ships.");
    // The foreground input.
    const foregroundInput = BuildInputRow(section, "Foreground hex", "#1b2534", 130);
    // The background input.
    const backgroundInput = BuildInputRow(section, "Background hex", "#eef1f6", 130);
    // The sample text.
    const sample = document.createElement("div");
    // The styling.
    sample.style.cssText = "margin-top:10px;padding:14px 16px;border-radius:10px;border:1px solid var(--border);max-width:420px;";
    // The text.
    sample.innerHTML = "<b>Sample heading 18pt</b><div style='font-size:12px;margin-top:4px'>Regular body text at the chosen pair.</div>";
    // Attach.
    section.appendChild(sample);
    // The result.
    const result = BuildResultBlock(section, "The contrast report");
    // The hex parser.
    function ParseHex(hexText) {
      // The cleaned hex.
      const hex = hexText.replace(/[^0-9a-fA-F]/g, "");
      // The 3-digit form.
      if (hex.length === 3) {
        // Expand.
        return [parseInt(hex[0] + hex[0], 16), parseInt(hex[1] + hex[1], 16), parseInt(hex[2] + hex[2], 16)];
      }
      // The 6-digit form.
      if (hex.length >= 6) {
        // Parse.
        return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
      }
      // The refusal.
      return null;
    }
    // The relative luminance.
    function Luminance(rgb) {
      // The linearized channels.
      const linear = rgb.map((channel) => {
        // The normalized channel.
        const normalized = channel / 255;
        // The sRGB linearization.
        return (normalized <= 0.04045) ? (normalized / 12.92) : Math.pow((normalized + 0.055) / 1.055, 2.4);
      });
      // The luminance.
      return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2];
    }
    // The contrast ratio.
    function ContrastRatio(a, b) {
      // The luminances.
      const la = Luminance(a);
      const lb = Luminance(b);
      // The ratio.
      return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    }
    // The simulation.
    function Simulate(rgb, matrix) {
      // The product.
      return [0, 1, 2].map((index) => Math.round(Math.min(255, matrix[index][0] * rgb[0] + matrix[index][1] * rgb[1] + matrix[index][2] * rgb[2])));
    }
    // The grader.
    function Grade() {
      // Parse both.
      const fg = ParseHex(foregroundInput.Input.value);
      const bg = ParseHex(backgroundInput.Input.value);
      // The guard.
      if (!fg || !bg) {
        // The honest report.
        result.textContent = "Both colors must be 3- or 6-digit hex values (the pair is not graded on a partial parse).";
        // Stop.
        return;
      }
      // The paint.
      sample.style.color = foregroundInput.Input.value;
      sample.style.background = backgroundInput.Input.value;
      // The ratio.
      const ratio = ContrastRatio(fg, bg);
      // The verdicts.
      const aa = ratio >= 4.5;
      const aaa = ratio >= 7;
      const aaLarge = ratio >= 3;
      // The report lines.
      const lines = [];
      // The ratio.
      lines.push("Contrast ratio: " + ratio.toFixed(2) + ":1");
      // The verdicts.
      lines.push("  WCAG 2.1 AA (normal text, 4.5:1):  " + (aa ? "PASS" : "FAIL"));
      lines.push("  WCAG 2.1 AA (large text, 3:1):     " + (aaLarge ? "PASS" : "FAIL"));
      lines.push("  WCAG 2.1 AAA (normal text, 7:1):   " + (aaa ? "PASS" : "FAIL"));
      // The simulation section.
      lines.push("");
      // The header.
      lines.push("Through the color-vision-deficiency matrices (the simulated pair's ratio follows):");
      // The walk.
      Object.keys(CvdMatrices).forEach((kind) => {
        // The simulation.
        const simulatedFg = Simulate(fg, CvdMatrices[kind]);
        // The simulation.
        const simulatedBg = Simulate(bg, CvdMatrices[kind]);
        // The ratio.
        const simulatedRatio = ContrastRatio(simulatedFg, simulatedBg);
        // The line.
        lines.push("  " + kind + ": " + simulatedRatio.toFixed(2) + ":1  " + (simulatedRatio >= 4.5 ? "AA holds" : (simulatedRatio >= 3 ? "large text only" : "the pair collapses - distinguish by shape, not color")));
      });
      // The honest tail.
      lines.push("");
      lines.push("The simulation matrices are the standard linear approximations - they state the trend, not an exact per-observer prediction.");
      // Paint.
      result.textContent = lines.join("\n");
    }
    // Wire both inputs.
    foregroundInput.Input.addEventListener("input", Grade);
    backgroundInput.Input.addEventListener("input", Grade);
    // The initial grade.
    Grade();
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 6: the local error dashboard.
  // ---------------------------------------------------------------------------

  // The session error counts (a module-level map; the dashboard reads it).
  const SessionErrorCounts = {};
  // The global hook (installed once; a window error lands as an anonymized code).
  if (typeof window !== "undefined" && !window.__floatamErrorHookInstalled) {
    // Mark it.
    window.__floatamErrorHookInstalled = true;
    // The hook.
    window.addEventListener("error", (errorEvent) => {
      // The anonymized code (the error name + the first stack frame's file, never the message).
      const frame = (errorEvent.error && errorEvent.error.stack) ? String(errorEvent.error.stack).split("\n")[1] : "";
      // The file part.
      const fileMatch = frame.match(/([A-Za-z0-9_.-]+\.js)/);
      // The code.
      const code = String(errorEvent.message || "Error").split(" ")[0].slice(0, 40) + " @ " + (fileMatch ? fileMatch[1] : "unknown");
      // Count it.
      SessionErrorCounts[code] = (SessionErrorCounts[code] || 0) + 1;
    });
    // The promise rejection hook.
    window.addEventListener("unhandledrejection", () => {
      // Count it as the rejection code.
      SessionErrorCounts["unhandledrejection @ promise"] = (SessionErrorCounts["unhandledrejection @ promise"] || 0) + 1;
    });
  }

  function BuildErrorDashboardSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "The session's error codes, aggregated locally: every window error and unhandled rejection counts as an anonymized code (the message's first word + the file, never the values, never the user). Nothing leaves the page - the no-telemetry guarantee holds.");
    // The refresh button.
    const refreshButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Refresh the Counts");
    // The type.
    refreshButton.type = "button";
    // Attach.
    section.appendChild(refreshButton);
    // The result.
    const result = BuildResultBlock(section, "The session's error codes");
    // Wire the refresh.
    refreshButton.addEventListener("click", () => {
      // The keys.
      const keys = Object.keys(SessionErrorCounts);
      // The guard.
      if (!keys.length) {
        // The clean report.
        result.textContent = "No errors recorded this session (the hook counts window errors and unhandled rejections as anonymized codes).\n\nThe counts live in this page's memory only - reload the page and they reset.";
        // Stop.
        return;
      }
      // The lines.
      const lines = keys.map((code) => "  " + String(SessionErrorCounts[code]).padStart(4) + "  " + code);
      // Sort by count.
      lines.sort((a, b) => parseInt(b.trim(), 10) - parseInt(a.trim(), 10));
      // Paint.
      result.textContent = "The session's aggregated codes (count  code):\n" + lines.join("\n") + "\n\nThe aggregation is local by construction: the hook never reads values, never stores messages, never touches the network.";
      // Confirm.
      Floatam.Toasts.Show("Counts refreshed", "Success", keys.length + " distinct codes");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 7: the localhost tunneling helper.
  // ---------------------------------------------------------------------------

  function BuildTunnelHelperSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    BuildBlurb(section, "The exact cloudflared commands for a temporary public URL over a local server: install-free (the single binary), named tunnels with credentials, and the honest limits (the tunnel is yours; the tool never downloads or runs anything by itself).");
    // The port row.
    const portField = Floatam.Utils.CreateNumberField({ Min: 1, Max: 65535, Step: 1, Value: 8093, Width: 100, Label: "The local port to expose" });
    // The row.
    const portRow = Floatam.Utils.El("div", "OptionRow");
    // The label.
    const portLabel = Floatam.Utils.El("span", "", "Local port");
    // The width.
    portLabel.style.minWidth = "96px";
    // Assemble.
    portRow.appendChild(portLabel);
    portRow.appendChild(portField.Root);
    // Attach.
    section.appendChild(portRow);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Generate the Tunnel Commands");
    // The type.
    generateButton.type = "button";
    // Attach.
    section.appendChild(generateButton);
    // The result.
    const result = BuildResultBlock(section, "The command set");
    // Wire it.
    generateButton.addEventListener("click", () => {
      // The port.
      const port = portField.Get();
      // The lines.
      const lines = [];
      // The quick tunnel (no account, no credentials, a trycloudflare.com URL).
      lines.push("# The quick tunnel (no account, temporary URL - the honest default)");
      // The command.
      lines.push("cloudflared tunnel --url http://localhost:" + port);
      // The blank.
      lines.push("");
      // The named tunnel.
      lines.push("# The named tunnel (your account, a stable subdomain)");
      // The login.
      lines.push("cloudflared tunnel login");
      // The create.
      lines.push("cloudflared tunnel create floatam-dev");
      // The route.
      lines.push("cloudflared tunnel route dns floatam-dev.example.com");
      // The config file.
      lines.push("printf 'tunnel: floatam-dev\\ncredentials-file: ~/.cloudflared/floatam-dev.json\\ningress:\\n  - hostname: floatam-dev.example.com\\n    service: http://localhost:" + port + "\\n' > ~/.cloudflared/config.yml");
      // The run.
      lines.push("cloudflared tunnel run floatam-dev");
      // The blank.
      lines.push("");
      // The honesty block.
      lines.push("# The limits (stated, not hidden):");
      // The limits.
      lines.push("# - cloudflared is an open-source binary you download and run yourself - this tool only prints the commands, it never installs or executes anything.");
      lines.push("# - The quick tunnel's URL is temporary and public: anyone who guesses it reaches your local port while it runs.");
      lines.push("# - The desktop shell's sandboxed mode refuses network egress by design; run tunnels from your own terminal.");
      // Paint.
      result.textContent = lines.join("\n");
      // Confirm.
      Floatam.Toasts.Show("Commands generated", "Success", "Quick tunnel + the named-tunnel setup");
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
    Id: "SystemLab",
    // The window title.
    Title: "System & Accessibility Lab",
    // The dock icon.
    Icon: "Terminal",
    // The blurb.
    Blurb: "Seven system tools: the session clipboard ring, the session-state export/restore, the theme builder, the screen annotator, the WCAG contrast + color-blindness simulator, the local error dashboard and the tunnel command helper.",
    // The preferred geometry.
    Width: 1020,
    // The preferred height.
    Height: 760,
    // The seven tools.
    Tools: [
      { Id: "ClipboardHistory", Label: "Clipboard History Manager", Icon: "Copy", Description: "The session's last 50 clipboard entries through the desktop bridge - memory-only, dies with the app." },
      { Id: "SessionExporter", Label: "Session State Exporter / Importer", Icon: "Save", Description: "The whole shell state in one JSON file - windows, geometry, settings, counters - and the restore." },
      { Id: "ThemeBuilder", Label: "Custom Theme Builder", Icon: "Palette", Description: "Tweak a copy of any registry theme live and export it as a versioned JSON theme file." },
      { Id: "ScreenshotAnnotator", Label: "Screenshot Annotator", Icon: "Camera", Description: "Freeze the screen through the bridge, then boxes, arrows and redactions in-app before the PNG save." },
      { Id: "ContrastSimulator", Label: "Accessibility Contrast Simulator", Icon: "Check", Description: "WCAG AA/AAA grading for any pair, rendered through the four color-vision-deficiency matrices." },
      { Id: "ErrorDashboard", Label: "Local Error Dashboard", Icon: "Alert", Description: "The session's anonymized error codes aggregated locally - the no-telemetry guarantee, by construction." },
      { Id: "TunnelHelper", Label: "Localhost Tunneling Helper", Icon: "Globe", Description: "The exact cloudflared commands for a temporary public URL over a local port." }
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
        if (toolDef.Id === "ClipboardHistory") { sections.ClipboardHistory = BuildClipboardHistorySection(); }
        if (toolDef.Id === "SessionExporter") { sections.SessionExporter = BuildSessionExporterSection(); }
        if (toolDef.Id === "ThemeBuilder") { sections.ThemeBuilder = BuildThemeBuilderSection(); }
        if (toolDef.Id === "ScreenshotAnnotator") { sections.ScreenshotAnnotator = BuildScreenshotAnnotatorSection(); }
        if (toolDef.Id === "ContrastSimulator") { sections.ContrastSimulator = BuildContrastSimulatorSection(); }
        if (toolDef.Id === "ErrorDashboard") { sections.ErrorDashboard = BuildErrorDashboardSection(); }
        if (toolDef.Id === "TunnelHelper") { sections.TunnelHelper = BuildTunnelHelperSection(); }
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
          { Label: "About This Lab", Icon: "Info", Action: () => Floatam.Toasts.Show("System & Accessibility Lab", "Info", "Seven zero-dependency system tools, computed locally") }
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
