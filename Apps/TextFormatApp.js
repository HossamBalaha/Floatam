// TextFormatApp.js — the Text Workbench (was: Text Formatting submenu).
// Remodels the 8 original right-click text tools around a live editor: load a file (or paste), run a tool,
// copy or save the result back — with real in-place saving when the browser exposes file handles.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The FilesDelivered unsubscribe handle for this app's window (held at module scope so the close
  // path can release it; released on close so a reopen never stacks a second, stale listener).
  let unsubscribeFiles = null;

  // The accept list for text-like files shared by the picker paths.
  const textAccept = ".txt,.md,.csv,.log,.xml,.yml,.yaml,.ini,.cfg,.html,.css,.js,.ts,.py,.ps1,.json";

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "TextFormat",
    // The window title.
    Title: "Text Workbench",
    // The dock icon.
    Icon: "Type",
    // The blurb for tooltips.
    Blurb: "Case, whitespace, find-and-replace and word counts — the text formatting tools.",
    // The preferred geometry.
    Width: 1040,
    // The preferred height.
    Height: 760,
    // The remodeled tools (one per original menu entry).
    Tools: [
      { Id: "Uppercase", Label: "Convert to Uppercase", Original: "Convert to Uppercase", Icon: "Upper", Description: "Upper-case every line of the editor." },
      { Id: "Lowercase", Label: "Convert to Lowercase", Original: "Convert to Lowercase", Icon: "Lower", Description: "Lower-case every line of the editor." },
      { Id: "RemoveWhitespace", Label: "Remove Whitespace", Original: "Remove Whitespace", Icon: "Wind", Description: "Trim each line and collapse inner runs of spaces." },
      { Id: "RemoveNewlines", Label: "Remove Newlines", Original: "Remove Newlines", Icon: "Collapse", Description: "Flatten the text: line breaks become single spaces." },
      { Id: "FindReplace", Label: "Find and Replace Text", Original: "Find and Replace Text", Icon: "Swap", Description: "Literal, case-optional find-and-replace across the whole text." },
      { Id: "CountLines", Label: "Count Lines & Words", Original: "Count Lines & Words", Icon: "List", Description: "Count lines, words and characters." },
      { Id: "CopyContent", Label: "Copy Content to Clipboard", Original: "Copy File Content to Clipboard", Icon: "Copy", Description: "Copy the whole editor text to the clipboard." },
      { Id: "ClearContent", Label: "Clear Contents", Original: "Clear File Contents", Icon: "FileX", Description: "Empty the editor (and the file when in-place editing is active)." },
      { Id: "AdvancedRegexReplace", Label: "Advanced Regex Replace", Icon: "Code", Description: "Regex find-and-replace with $1/$2 capture substitution, case flags and multiline." },
      { Id: "CaseConverter", Label: "Case Converter (Title/Sentence/Inverse)", Icon: "Type", Description: "Title Case, Sentence case and InVeRsE case on top of upper/lower." },
      { Id: "SortDedupLines", Label: "Sort & Deduplicate Lines", Icon: "List", Description: "Sort lines alphabetically, numerically or by length; drop exact duplicates." },
      { Id: "WhitespaceVisualizer", Label: "Whitespace Visualizer", Icon: "Eye", Description: "Toggle the marks: spaces, tabs and line endings become visible glyphs." },
      { Id: "CsvTsvFormatter", Label: "CSV / TSV Formatter", Icon: "Braces", Description: "Align CSV or TSV into padded columns, or convert the table to JSON." },
      { Id: "TextStatistics", Label: "Text Statistics Dashboard", Icon: "Chart", Description: "Readability metrics, word frequency and character distribution with a chart." },
      { Id: "PiiRedactor", Label: "PII Redaction", Icon: "Shield", Description: "Mask emails, phone numbers, IPs and credit-card shapes in one click before sharing." }
    ],
    // The window build step.
    Build: function (content, menuSlot, record) {
      // Hold the active in-place handle for save-back.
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
      // Build the file tray (text-like files).
      const tray = Floatam.AppKit.BuildFileTray(trayHost, textAccept, true);
      // Build the editor.
      const editor = document.createElement("textarea");
      // Mark it.
      editor.className = "TextEditor";
      // Label it.
      editor.setAttribute("aria-label", "Text editor");
      // Set the placeholder.
      editor.placeholder = "Paste text here, or load a file above…";
      // Attach it.
      content.appendChild(editor);
      // The advanced text tools row (regex fields, case mode, sort mode).
      const advancedRow = document.createElement("div");
      // Mark it.
      advancedRow.className = "OptionRow";
      // The regex find field.
      const regexFindInput = document.createElement("input");
      // Mark it.
      regexFindInput.className = "FindInput";
      // Configure it.
      regexFindInput.type = "text";
      // The placeholder.
      regexFindInput.placeholder = "Regex find (e.g. (\w+)@(\w+))";
      // Label it.
      regexFindInput.setAttribute("aria-label", "Regex to find");
      // Attach it.
      advancedRow.appendChild(regexFindInput);
      // The regex replace field.
      const regexReplaceInput = document.createElement("input");
      // Mark it.
      regexReplaceInput.className = "FindInput";
      // Configure it.
      regexReplaceInput.type = "text";
      // The placeholder.
      regexReplaceInput.placeholder = "Replace with ($1 at $2)";
      // Label it.
      regexReplaceInput.setAttribute("aria-label", "Replacement text");
      // Attach it.
      advancedRow.appendChild(regexReplaceInput);
      // The case-mode selector.
      const caseModeSelect = document.createElement("select");
      // Mark it.
      caseModeSelect.className = "SettingSelect";
      // Label it.
      caseModeSelect.setAttribute("aria-label", "Case conversion mode");
      // The modes.
      [["Title", "Title Case"], ["Sentence", "Sentence case"], ["Inverse", "iNVERSE cASE"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        caseModeSelect.appendChild(option);
      });
      // Attach it.
      advancedRow.appendChild(caseModeSelect);
      // The sort-mode selector.
      const sortModeSelect = document.createElement("select");
      // Mark it.
      sortModeSelect.className = "SettingSelect";
      // Label it.
      sortModeSelect.setAttribute("aria-label", "Line sort mode");
      // The modes.
      [["Az", "A-Z"], ["Za", "Z-A"], ["Num", "Numeric"], ["Len", "By length"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        sortModeSelect.appendChild(option);
      });
      // Attach it.
      advancedRow.appendChild(sortModeSelect);
      // The dedup switch.
      const dedupLabel = document.createElement("label");
      // Mark it.
      dedupLabel.className = "InlineOption";
      // The checkbox.
      const dedupInput = document.createElement("input");
      // Configure it.
      dedupInput.type = "checkbox";
      // Default on (dedup is the common ask).
      dedupInput.checked = true;
      // Attach it.
      dedupLabel.appendChild(dedupInput);
      // The label text.
      dedupLabel.appendChild(document.createTextNode(" Dedup"));
      // Attach it.
      advancedRow.appendChild(dedupLabel);
      // Attach the row.
      content.appendChild(advancedRow);
      // The whitespace-visualizer state (the editor's raw text is stashed while marks show).
      let visualizeOn = false;
      // The stashed raw text.
      let visualizerStash = "";

      // Build the inline find-and-replace bar (hidden until needed).
      const findBar = document.createElement("div");
      // Mark it.
      findBar.className = "FindBar";
      // Hide it initially.
      findBar.style.display = "none";
      // Build the find input.
      const findInput = document.createElement("input");
      // Mark it.
      findInput.className = "FindInput";
      // Configure it.
      findInput.type = "text";
      // Placeholder.
      findInput.placeholder = "Find what";
      // Label it.
      findInput.setAttribute("aria-label", "Find what");
      // Attach it.
      findBar.appendChild(findInput);
      // Build the replace input.
      const replaceInput = document.createElement("input");
      // Mark it.
      replaceInput.className = "FindInput";
      // Configure it.
      replaceInput.type = "text";
      // Placeholder.
      replaceInput.placeholder = "Replace with (empty deletes matches)";
      // Label it.
      replaceInput.setAttribute("aria-label", "Replace with");
      // Attach it.
      findBar.appendChild(replaceInput);
      // Build the case checkbox.
      const caseToggle = document.createElement("label");
      // Mark it.
      caseToggle.className = "FindCase";
      // Build the checkbox.
      const caseBox = document.createElement("input");
      // Configure it.
      caseBox.type = "checkbox";
      // Attach the box.
      caseToggle.appendChild(caseBox);
      // Append the label text.
      caseToggle.appendChild(document.createTextNode("Ignore case"));
      // Attach the toggle.
      findBar.appendChild(caseToggle);
      // Escape the regex metacharacters of a literal needle so it can drive a safe RegExp.
      function EscapeRegExp(literal) {
        // Replace every metacharacter with its escaped form.
        return literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      }
      // Apply the literal replace honoring the case option; returns the replacement count.
      function ApplyReplace(needle, replacement, ignoreCase) {
        // Build the pattern from the escaped needle.
        const pattern = new RegExp(EscapeRegExp(needle), ignoreCase ? "gi" : "g");
        // Count the matches before replacing (the replace consumes them).
        const matches = editor.value.match(new RegExp(EscapeRegExp(needle), ignoreCase ? "gi" : "g"));
        // Apply the replace over the ORIGINAL string with a FUNCTION replacer: the function's
        // return value is inserted verbatim, so $&, $1… in the user's replacement string stay
        // literal (a plain string argument used to expand them as regex replacement patterns).
        editor.value = editor.value.replace(pattern, () => replacement);
        // Report the count.
        return matches ? matches.length : 0;
      }
      // Apply the find-and-replace and report the real count.
      function RunFindReplace() {
        // Read the inputs.
        const needle = findInput.value;
        // The replacement.
        const replacement = replaceInput.value;
        // Guard the empty needle.
        if (needle === "") {
          // Explain.
          Floatam.Toasts.Show("Nothing to find", "Error", "Type the text to find first");
          // Done.
          return;
        }
        // Perform the literal replace honoring the case option.
        const count = ApplyReplace(needle, replacement, caseBox.checked);
        // Report the real count (zero matches is not a success).
        if (count > 0) {
          // Success with the count.
          Floatam.Toasts.Show("Replaced " + count + " match" + (count === 1 ? "" : "es"), "Success");
        } else {
          // Honest zero.
          Floatam.Toasts.Show("No matches", "Info", "Nothing in the editor matches “" + needle + "”");
        }
      }
      // Build the apply button.
      const applyButton = document.createElement("button");
      // Mark it.
      applyButton.className = "MiniButton";
      // Set the type.
      applyButton.type = "button";
      // Set the label.
      applyButton.textContent = "Replace all";
      // Wire the apply.
      applyButton.addEventListener("click", () => RunFindReplace());
      // Wire Enter in both inputs so keyboard users can apply without tabbing around.
      [findInput, replaceInput].forEach((field) => {
        // Wire the key.
        field.addEventListener("keydown", (event) => {
          // Enter applies.
          if (event.key === "Enter") {
            // Stop the submit default.
            event.preventDefault();
            // Run it.
            RunFindReplace();
          }
          // Escape closes the bar and returns focus to the editor.
          if (event.key === "Escape") {
            // Stop the default.
            event.preventDefault();
            // Stop it from closing anything else.
            event.stopPropagation();
            // Hide the bar.
            findBar.style.display = "none";
            // Return focus to the editor.
            editor.focus();
          }
        });
      });
      // Attach the apply button.
      findBar.appendChild(applyButton);
      // Build the close button.
      const closeFindButton = document.createElement("button");
      // Mark it.
      closeFindButton.className = "MiniButton";
      // Set the type.
      closeFindButton.type = "button";
      // Label it.
      closeFindButton.setAttribute("aria-label", "Close find and replace");
      // Insert the icon.
      closeFindButton.appendChild(Floatam.Icons.Get("Close", 13));
      // Wire the close.
      closeFindButton.addEventListener("click", () => {
        // Hide the bar.
        findBar.style.display = "none";
        // Return focus to the editor so it never drops to the body.
        editor.focus();
      });
      // Attach the close button.
      findBar.appendChild(closeFindButton);
      // Attach the find bar.
      content.appendChild(findBar);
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
      // Ask before an auto-load would clobber unsaved edits (the silent-data-loss guard).
      async function ConfirmClobber() {
        // Only when the editor actually differs from what was loaded.
        if (editor.value === loadedBaseline) {
          // Safe to replace.
          return true;
        }
        // Ask.
        return await Floatam.AppKit.Confirm("Discard unsaved edits?", "The editor holds changes that were never saved; loading a file replaces them.");
      }
      // The File object whose content the editor currently holds (the tray-revert target).
      let loadedTrayFile = null;
      // The tray-revert re-entry guard (a revert triggers the tray listener synchronously).
      let revertingTray = false;
      // Load a tray file into the editor (first text file wins).
      async function LoadFromTray() {
        // A revert pass: the chips now match the editor; nothing to reload.
        if (revertingTray) {
          // Consume the flag.
          revertingTray = false;
          // Done.
          return;
        }
        // Read the tray.
        const files = tray.Files();
        // Guard the empty tray: the editor keeps its content, but the save-back link to a
        // removed file must never survive (a stale handle wrote silently into a file the user
        // had already removed from the session).
        if (files.length === 0) {
          // Drop the stale save-back link.
          activeHandle = null;
          // Drop the stale name.
          activeName = "";
          // Drop the loaded file reference.
          loadedTrayFile = null;
          // Reset the baseline.
          loadedBaseline = editor.value;
          // Nothing to load.
          return;
        }
        // Guard the silent clobber.
        if (!(await ConfirmClobber())) {
          // Keep the current edits AND keep the tray honest: the chips used to advertise the
          // new file while the editor and save-back still targeted the old one (a state desync).
          // Revert the chips to what the editor really holds (nothing for pasted text).
          revertingTray = true;
          // The revert payload: the loaded file with its handle, or nothing.
          tray.SetFiles(loadedTrayFile ? [loadedTrayFile] : [], activeHandle ? [activeHandle] : []);
          // Done (the guard consumed the synchronous re-entry).
          return;
        }
        // Take the first file.
        const file = files[0];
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
        // Record the baseline for the next dirty-check.
        loadedBaseline = text;
        // Remember the loaded file object.
        loadedTrayFile = file;
        // Remember the file name.
        activeName = file.name;
        // Remember its handle when present.
        activeHandle = tray.Handles().get(file) || null;
        // Report.
        Floatam.Toasts.Show("Loaded " + file.name, "Success", activeHandle ? "In-place editing enabled" : "Saving will offer a download or picker");
      }
      // Subscribe to tray changes to auto-load.
      tray.Subscribe(() => LoadFromTray());
      // Accept files delivered by the desktop router (the unsubscribe handle lives at module scope).
      unsubscribeFiles = Floatam.Utils.Bus.On("FilesDelivered", (payload) => {
        // Only handle deliveries for this app.
        if (payload.AppId !== "TextFormat") {
          // Not ours.
          return;
        }
        // Load them into the tray.
        tray.SetFiles(payload.Files, payload.Handles || []);
      });
      // Save the editor content (in place when possible).
      async function SaveEditor() {
        // Guard the empty editor.
        if (editor.value.length === 0) {
          // Explain.
          Floatam.Toasts.Show("Nothing to save", "Error");
          // Done.
          return;
        }
        // Build the payload.
        const blob = new Blob([editor.value], { type: "text/plain;charset=utf-8" });
        // Save in place when possible (guarded so a refusal surfaces instead of vanishing).
        if (activeHandle) {
          // Write it.
          try {
            // Attempt the write.
            const written = await Floatam.FileBridge.WriteInPlace(activeHandle, blob);
            // Report the real outcome.
            if (written) {
              // Success.
              Floatam.Toasts.Show("Saved in place", "Success", activeName);
              // The saved content becomes the new baseline.
              loadedBaseline = editor.value;
            } else {
              // The browser refused.
              Floatam.Toasts.Show("Save refused", "Error", "The file handle is no longer writable");
            }
          } catch (saveError) {
            // Surface the failure.
            Floatam.Toasts.Show("Save failed", "Error", String(saveError.message || saveError));
          }
        } else {
          // Save through the picker/download path.
          const saved = await Floatam.FileBridge.SaveBlob(blob, activeName || "TextWorkbench.txt");
          // Honor the real outcome.
          if (saved.Saved) {
            // Success.
            Floatam.Toasts.Show("Saved", "Success", saved.Name);
            // The saved content becomes the new baseline.
            loadedBaseline = editor.value;
          } else if (saved.Via === "Cancelled") {
            // A deliberate cancel is neutral.
            Floatam.Toasts.Show("Save cancelled", "Info");
          } else {
            // An honest failure.
            Floatam.Toasts.Show("Save failed", "Error");
          }
        }
      }
      // Define the tool handlers.
      const handlers = {
        // Upper-case the editor.
        Uppercase: () => {
          // Apply the transform.
          editor.value = editor.value.toUpperCase();
          // Confirm.
          Floatam.Toasts.Show("Converted to uppercase", "Success");
        },
        // Lower-case the editor.
        Lowercase: () => {
          // Apply the transform.
          editor.value = editor.value.toLowerCase();
          // Confirm.
          Floatam.Toasts.Show("Converted to lowercase", "Success");
        },
        // Trim lines and collapse inner whitespace runs (original line endings survive untouched).
        RemoveWhitespace: () => {
          // Split with the separator kept so CRLF and LF files keep their own endings.
          editor.value = editor.value.split(/(\r?\n)/).reduce((assembled, piece, pieceIndex) => {
            // Separators pass through untouched (odd-indexed pieces from the capture group).
            if (pieceIndex % 2 === 1) {
              // Keep the original ending.
              return assembled + piece;
            }
            // Text pieces get the trim and collapse treatment.
            return assembled + piece.trim().replace(/\s+/g, " ");
          }, "");
          // Confirm.
          Floatam.Toasts.Show("Whitespace removed", "Success", "Each line trimmed; inner runs collapsed; line endings untouched");
        },
        // Flatten line breaks into spaces.
        RemoveNewlines: () => {
          // Replace every line-break run with a single space.
          editor.value = editor.value.replace(/[\r\n]+/g, " ");
          // Confirm.
          Floatam.Toasts.Show("Newlines removed", "Success");
        },
        // Show the find-and-replace bar.
        FindReplace: () => {
          // Show the bar.
          findBar.style.display = "";
          // Focus the find input.
          findInput.focus();
        },
        // Count lines, words and characters.
        CountLines: () => {
          // Split into lines.
          const lines = editor.value.split(/\r?\n/);
          // Count non-empty words.
          const words = editor.value.split(/\s+/).filter((token) => token.length > 0);
          // Count characters as code points (an emoji is one character, not two).
          const characters = Array.from(editor.value).length;
          // Show the report.
          output.ShowText("Lines: " + lines.length + "\nWords: " + words.length + "\nCharacters: " + characters, "Counts.txt");
        },
        // Copy the editor content.
        CopyContent: async () => {
          // Copy through the shared helper.
          const copied = await Floatam.Utils.CopyToClipboard(editor.value);
          // Report.
          Floatam.Toasts.Show(copied ? "Content copied" : "Copy blocked by the browser", copied ? "Success" : "Error");
        },
        // Clear the editor (and the file when in-place editing is active).
        ClearContent: async () => {
          // Confirm the destructive action.
          const confirmed = await Floatam.AppKit.Confirm("Clear the text?", "The editor (and the loaded file, when in-place editing is active) becomes empty.");
          // Bail out on cancel.
          if (!confirmed) {
            // Nothing to do.
            return;
          }
          // Empty the editor.
          editor.value = "";
          // Reset the dirty baseline with it.
          loadedBaseline = "";
          // Clear in place when a handle exists.
          if (activeHandle) {
            // Write the empty payload (guarded so a refusal surfaces).
            try {
              // Attempt it.
              const cleared = await Floatam.FileBridge.WriteInPlace(activeHandle, new Blob([""], { type: "text/plain" }));
              // Report the real outcome.
              Floatam.Toasts.Show(cleared ? "File cleared in place" : "Clear refused", cleared ? "Success" : "Error", cleared ? activeName : "The file handle is no longer writable");
            } catch (clearError) {
              // Surface.
              Floatam.Toasts.Show("Clear failed", "Error", String(clearError.message || clearError));
            }
          } else {
            // Report the editor-only clear.
            Floatam.Toasts.Show("Editor cleared", "Success");
          }
        },
        // Advanced Regex Replace: $1/$2 substitution with flags, over the whole editor.
        AdvancedRegexReplace: () => {
          // The pattern.
          const pattern = regexFindInput.value;
          // The replacement.
          const replacement = regexReplaceInput.value;
          // Guard the empty pattern.
          if (!pattern) {
            // Explain.
            Floatam.Toasts.Show("Enter a regex first", "Error", "The regex fields sit between the tray and the tool grid");
            // Stop.
            return;
          }
          // Compile (global + multiline; invalid patterns surface honestly).
          let regex = null;
          // Try.
          try {
            // Compile.
            regex = new RegExp(pattern, "gm");
          } catch (compileError) {
            // Explain.
            Floatam.Toasts.Show("Invalid regex", "Error", compileError.message);
            // Stop.
            return;
          }
          // Count the matches first (the report).
          const matches = editor.value.match(new RegExp(pattern, "gm"));
          // Apply the replacement ($1..$9 work natively in String.replace).
          editor.value = editor.value.replace(regex, replacement);
          // Report.
          output.ShowText("Replaced " + (matches ? matches.length : 0) + " match(es) of /" + pattern + "/g with \"" + replacement + "\".", "RegexReplaceReport.txt");
          // Toast.
          Floatam.Toasts.Show((matches ? matches.length : 0) + " match(es) replaced", "Success");
        },
        // Case Converter: Title, Sentence or Inverse case.
        CaseConverter: () => {
          // The mode.
          const mode = caseModeSelect.value;
          // The transformed text.
          let next = editor.value;
          // Branch on the mode.
          if (mode === "Title") {
            // Title Case: capitalize the first letter of every word run.
            next = next.toLowerCase().replace(/(^|[^A-Za-z'])([a-z])/g, (whole, lead, letter) => lead + letter.toUpperCase());
          } else if (mode === "Sentence") {
            // Sentence case: capitalize after sentence-ending punctuation, plus the very start.
            next = next.toLowerCase().replace(/(^\s*[a-z])|([.!?]\s+[a-z])/g, (whole) => whole.toUpperCase());
          } else {
            // Inverse case: swap every letter's case.
            next = next.replace(/[A-Za-z]/g, (letter) => letter === letter.toUpperCase() ? letter.toLowerCase() : letter.toUpperCase());
          }
          // Apply.
          editor.value = next;
          // Report.
          Floatam.Toasts.Show("Converted with " + (mode === "Title" ? "Title Case" : mode === "Sentence" ? "Sentence case" : "Inverse case"), "Success");
        },
        // Sort & Deduplicate Lines.
        SortDedupLines: () => {
          // The mode.
          const mode = sortModeSelect.value;
          // Split (drop a trailing empty line so it never sorts to the top).
          let lines = editor.value.split(/\r?\n/);
          // Drop the trailing empties for the sort.
          const trailingBreak = /\n$/.test(editor.value);
          // The working set.
          let working = lines.slice();
          // Remove the final empty piece when it is just the trailing newline.
          if (trailingBreak && working[working.length - 1] === "") {
            // Drop it.
            working.pop();
          }
          // Dedup first (exact lines).
          if (dedupInput.checked) {
            // The seen set.
            const seen = new Set();
            // Filter.
            working = working.filter((line) => {
              // Already seen?
              if (seen.has(line)) {
                // Drop it.
                return false;
              }
              // Mark it.
              seen.add(line);
              // Keep it.
              return true;
            });
          }
          // Sort per mode.
          if (mode === "Az") {
            // Locale-aware ascending.
            working.sort((a, b) => a.localeCompare(b));
          } else if (mode === "Za") {
            // Descending.
            working.sort((a, b) => b.localeCompare(a));
          } else if (mode === "Num") {
            // Numeric: lines starting with numbers sort by them; text sorts after.
            working.sort((a, b) => (parseFloat(a) || Infinity) - (parseFloat(b) || Infinity) || a.localeCompare(b));
          } else {
            // By length, then alphabetically for ties.
            working.sort((a, b) => a.length - b.length || a.localeCompare(b));
          }
          // Reassemble (restore the trailing newline when it was there).
          editor.value = working.join("\n") + (trailingBreak ? "\n" : "");
          // Report.
          output.ShowText("Sorted " + working.length + " line(s) (" + ({ Az: "A-Z", Za: "Z-A", Num: "numeric", Len: "by length" })[mode] + ")" + (dedupInput.checked ? " with exact duplicates removed" : "") + ".", "SortReport.txt");
          // Toast.
          Floatam.Toasts.Show("Lines sorted", "Success");
        },
        // Whitespace Visualizer: toggle the marks view (spaces, tabs, line endings).
        WhitespaceVisualizer: () => {
          // Toggle the state.
          visualizeOn = !visualizeOn;
          // Branch on the new state.
          if (visualizeOn) {
            // Stash the raw text.
            visualizerStash = editor.value;
            // Render the marks: middle dot for spaces, right arrow for tabs, a pilcrow for line endings.
            editor.value = editor.value.replace(/\t/g, "\u2192").replace(/ /g, "\u00b7").replace(/(\r?\n)/g, "\u00b6$1");
            // Mark the editor for the tinted style.
            editor.classList.add("TextEditorVisualizing");
            // Explain.
            Floatam.Toasts.Show("Whitespace visible", "Info", "Click again to restore the raw text");
          } else {
            // Restore the stashed raw text (the marks view is never edited back).
            editor.value = visualizerStash;
            // Drop the tinted style.
            editor.classList.remove("TextEditorVisualizing");
            // Explain.
            Floatam.Toasts.Show("Whitespace hidden", "Info", "The original text is back");
          }
        },
        // CSV / TSV Formatter: aligned columns or JSON, with a delimiter probe.
        CsvTsvFormatter: () => {
          // The source text.
          const source = editor.value;
          // Guard the empty editor.
          if (!source.trim()) {
            // Explain.
            Floatam.Toasts.Show("Nothing to format", "Error", "Paste CSV or TSV text into the editor first");
            // Stop.
            return;
          }
          // Probe the delimiter: tabs win when any line carries one, else commas, else semicolons.
          const hasTab = /^.*\t/m.test(source);
          // The delimiter.
          const delimiter = hasTab ? "\t" : (source.split(";").length > source.split(",").length ? ";" : ",");
          // The rows.
          const rows = source.split(/\r?\n/).filter((line) => line.trim() !== "").map((line) => line.split(delimiter).map((cell) => cell.trim()));
          // Guard a single-column result honestly.
          if (rows.length === 0 || rows[0].length < 2) {
            // Explain.
            Floatam.Toasts.Show("No table detected", "Error", "The text has no comma, semicolon or tab columns");
            // Stop.
            return;
          }
          // The aligned rendering: pad every column to its widest cell.
          const columnCount = Math.max(...rows.map((row) => row.length));
          // The widths.
          const widths = [];
          // Compute each column width.
          for (let c = 0; c < columnCount; c++) {
            // The widest cell.
            widths[c] = Math.min(40, Math.max(...rows.map((row) => (row[c] || "").length)));
          }
          // The aligned lines.
          const aligned = rows.map((row) => row.map((cell, c) => cell.padEnd(widths[c])).join("  "));
          // The JSON rendering (headers from the first row).
          const headers = rows[0];
          // The records.
          const records = rows.slice(1).map((row) => {
            // One record.
            const record = {};
            // Every column.
            headers.forEach((header, index) => {
              // Set it.
              record[header || ("column" + (index + 1))] = row[index] || "";
            });
            // Hand it back.
            return record;
          });
          // Show both renderings.
          output.ShowText("== Aligned columns (delimiter: " + (hasTab ? "tab" : delimiter === ";" ? "semicolon" : "comma") + ") ==\n\n" + aligned.join("\n") + "\n\n== As JSON (" + records.length + " records) ==\n\n" + JSON.stringify(records, null, 2), "TableFormatted.txt");
          // Toast.
          Floatam.Toasts.Show("Table formatted", "Success", rows.length + " rows, " + columnCount + " columns");
        },
        // Text Statistics Dashboard: counts, readability, frequency, distribution, a chart.
        TextStatistics: () => {
          // The source text.
          const source = editor.value;
          // Guard the empty editor.
          if (!source.trim()) {
            // Explain.
            Floatam.Toasts.Show("Nothing to analyze", "Error", "Paste or load some text first");
            // Stop.
            return;
          }
          // The words (split on whitespace).
          const words = source.match(/[A-Za-z0-9'\u00C0-\u024F]+/g) || [];
          // The sentences (runs ending in . ! ?).
          const sentences = (source.match(/[^.!?]+[.!?]+/g) || []).filter((s) => s.trim().length > 0);
          // The characters.
          const characters = source.length;
          // The letters only.
          const letters = (source.match(/[A-Za-z]/g) || []).length;
          // The syllable estimate (vowel groups per word, clamped to >=1).
          const syllables = words.reduce((sum, word) => sum + Math.max(1, (word.toLowerCase().match(/[aeiouy]+/g) || []).length), 0);
          // The Flesch reading-ease score.
          const wordsPerSentence = sentences.length > 0 ? words.length / sentences.length : words.length;
          // The syllables per word.
          const syllablesPerWord = words.length > 0 ? syllables / words.length : 0;
          // The score.
          const flesch = Math.round((206.835 - 1.015 * wordsPerSentence - 84.6 * syllablesPerWord) * 10) / 10;
          // The readability band.
          const band = flesch >= 90 ? "very easy" : flesch >= 80 ? "easy" : flesch >= 70 ? "fairly easy" : flesch >= 60 ? "plain English" : flesch >= 50 ? "fairly difficult" : flesch >= 30 ? "difficult" : "very difficult";
          // The word frequency table (top 15).
          const frequency = new Map();
          // Count them.
          words.forEach((word) => {
            // The normalized key.
            const key = word.toLowerCase();
            // Count it.
            frequency.set(key, (frequency.get(key) || 0) + 1);
          });
          // The sorted top list.
          const topWords = Array.from(frequency.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15);
          // The character distribution (letters, digits, spaces, punctuation).
          const distribution = { Letters: 0, Digits: 0, Spaces: 0, Punctuation: 0, Other: 0 };
          // Walk the text.
          for (let i = 0; i < source.length; i++) {
            // The code point.
            const code = source.charCodeAt(i);
            // Classify.
            if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
              // A letter.
              distribution.Letters += 1;
            } else if (code >= 48 && code <= 57) {
              // A digit.
              distribution.Digits += 1;
            } else if (code === 32 || code === 9) {
              // A space or tab.
              distribution.Spaces += 1;
            } else if ((code >= 33 && code <= 47) || (code >= 58 && code <= 64) || (code >= 91 && code <= 96) || (code >= 123 && code <= 126)) {
              // ASCII punctuation.
              distribution.Punctuation += 1;
            } else {
              // Everything else.
              distribution.Other += 1;
            }
          }
          // Build the ASCII bar chart of the character distribution.
          const chartLines = Object.entries(distribution).map((pair) => {
            // The bar length (max 40 blocks).
            const barLength = Math.round((pair[1] / Math.max(1, characters)) * 40);
            // The bar.
            return pair[0].padEnd(12) + "\u2588".repeat(barLength) + " " + pair[1];
          });
          // The report.
          const lines = [
            "== Overview ==",
            "Characters: " + characters,
            "Words: " + words.length,
            "Sentences: " + sentences.length,
            "Lines: " + source.split(/\r?\n/).length,
            "Unique words: " + frequency.size,
            "",
            "== Readability ==",
            "Flesch reading ease: " + flesch + " (" + band + ")",
            "Words per sentence: " + Math.round(wordsPerSentence * 10) / 10,
            "Syllables per word: " + Math.round(syllablesPerWord * 100) / 100 + " (estimated)",
            "",
            "== Character distribution ==",
            ...chartLines,
            "",
            "== Top words ==",
            ...topWords.map((pair, index) => String(index + 1).padStart(2) + ". " + pair[0] + " \u00d7" + pair[1])
          ];
          // Show it.
          output.ShowText(lines.join("\n"), "TextStatistics.txt");
          // Toast.
          Floatam.Toasts.Show("Statistics ready", "Success", flesch + " reading ease - " + band);
        },
        // Redact personally identifying shapes (emails, phones, IPs, card-like numbers) while
        // keeping the text readable: the matched shapes collapse to honest placeholder labels.
        PiiRedactor: () => {
          // The masks, applied in a fixed order (most specific first).
          const masked = editor.value
            // Email addresses become [email].
            .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[email]")
            // IPv4 addresses become [ip].
            .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, "[ip]")
            // SSN-like shapes become [ssn].
            .replace(/\b\d{3}-\d{2}-\d{4}\b/g, "[ssn]")
            // Phone-like shapes (7+ digits with separators) become [phone].
            .replace(/\+?[\d\s().-]{7,}/g, (match) => (match.replace(/\D/g, "").length >= 7 ? "[phone]" : match))
            // Card-like digit groups (13-19 digits, flat or grouped) become [card].
            .replace(/(?:\d[ -]?){12,18}\d/g, (match) => {
              // The digits only.
              const digits = match.replace(/\D/g, "");
              // The card shapes only (13-19 digits).
              return (digits.length >= 13 && digits.length <= 19) ? "[card]" : match;
            });
          // The original for the honest change count.
          const before = editor.value;
          // Apply.
          editor.value = masked;
          // Count the changed character positions.
          let changed = 0;
          // Walk the shorter length.
          for (let i = 0; i < Math.min(before.length, masked.length); i += 1) {
            // Compare.
            if (before[i] !== masked[i]) {
              // Tally.
              changed += 1;
            }
          }
          // The honest verdict.
          if (changed === 0) {
            // Nothing matched.
            Floatam.Toasts.Show("No PII shapes found", "Info", "No emails, phones, IPs, cards or SSN-like patterns matched");
          } else {
            // Confirm.
            Floatam.Toasts.Show("PII redacted", "Success", changed + " character positions masked (email / phone / ip / card / ssn)");
          }
        }
      };
      // Build the tool grid with the run dispatcher.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => {
        // Guard the empty editor for content tools.
        if (editor.value.length === 0 && toolDef.Id !== "ClearContent" && toolDef.Id !== "FindReplace") {
          // Explain instead of failing silently.
          Floatam.Toasts.Show("Nothing to work on yet", "Error", "Paste text or load a file first");
          // Done.
          return;
        }
        // Dispatch to the handler.
        handlers[toolDef.Id]();
      });
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Open a text file.
          { Label: "Open Text File…", Icon: "Upload", Action: async () => {
            // Prefer the File System Access picker so save-back works; a CANCEL there resolves
            // empty and must never spawn a second, different file dialog.
            if (Floatam.FileBridge.HasFsa()) {
              // The handles.
              const handles = await Floatam.FileBridge.PickFileHandles(textAccept, false);
              // Handle the picked handles.
              if (handles.length > 0) {
                // Read the file object.
                const file = await handles[0].getFile();
                // Load into the tray with its handle.
                tray.SetFiles([file], [handles[0]]);
              }
              // An empty result is a cancel: done, no second dialog.
              return;
            }
            // The plain input path everywhere else.
            const picked = await Floatam.FileBridge.PickFiles(textAccept, false);
            // Load when chosen.
            if (picked.length > 0) {
              // Into the tray.
              tray.SetFiles(picked, []);
            }
          } },
          // Save back to the file.
          { Label: "Save", Icon: "Save", Shortcut: "Ctrl+S", Action: () => SaveEditor() },
          // A separator.
          { Kind: "Separator" },
          // Clear the tray.
          { Label: "Clear Tray", Icon: "Trash", Action: () => tray.SetFiles([], []) }
        ] },
        // The Tools menu mirrors the grid (every action lives in a menu).
        { Label: "Tools", Items: appDef.Tools.map((toolDef) => ({ Label: toolDef.Label, Icon: toolDef.Icon, Action: () => content.querySelector('[data-tool-id="' + toolDef.Id + '"]').click() })) },
        // The Help menu.
        { Label: "Help", Items: [
          // The about window.
          { Label: "About Floatam", Icon: "Info", Action: () => Floatam.OpenApp("About") }
        ] }
      ]);
      // Wire Ctrl+S across the WHOLE window (focus on the title-bar menu used to reach the
      // browser's own save dialog instead).
      record.Root.addEventListener("keydown", (event) => {
        // Check the shortcut.
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          // Stop the browser's save dialog.
          event.preventDefault();
          // Save through the shared path.
          SaveEditor();
        }
      });
    },
    // Release the delivery listener when the window closes (a leaked listener kept
    // auto-loading files into a dead editor and popping phantom clobber dialogs).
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
