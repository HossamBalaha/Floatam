// CommandPalette.js — the single discoverability escape hatch (Ctrl+K).
// Contract: one palette for every action, real fuzzy scoring (not a substring filter), grouped sections,
// icon + label + shortcut on every row, a recents section that adapts to usage, and conditional commands
// rendered with their reason instead of being hidden.

// Wrap the module in an IIFE.
(function () {
  // The window-search de-duplication counter (two windows may share a title).
  let windowSearchIndex = 0;
  // Hold the module object for this file.
  const Palette = {};

  // Hold the overlay once built.
  let overlay = null;

  // Hold the input element.
  let inputElement = null;

  // Hold the results container.
  let resultsElement = null;

  // Hold the live command list.
  let commandList = [];

  // The maximum number of remembered recent commands.
  const MaxRecents = 8;

  // Read the recents list from storage.
  function ReadRecents() {
    // Return the stored list or an empty array.
    return window.Floatam.Storage.Get("PaletteRecents", []);
  }

  // Resolve the index of the highlighted row (the row carrying aria-selected, or -1).
  function HighlightedIndex() {
    // Collect the live rows.
    const rows = Array.from(resultsElement.querySelectorAll(".PaletteRow"));
    // Find the selected one.
    return rows.findIndex((row) => row.getAttribute("aria-selected") === "true");
  }

  // Highlight one row (aria-selected + the visual class) and clear the previous one.
  function HighlightRow(rowIndex) {
    // Collect the live rows.
    const rows = Array.from(resultsElement.querySelectorAll(".PaletteRow"));
    // A negative index is an explicit CLEAR (ArrowUp to the input used to leave a stale
    // highlighted row behind, so Enter from the input fired the wrong command).
    if (rowIndex < 0 || rowIndex >= rows.length) {
      // Clear every selection.
      rows.forEach((row) => {
        // Drop the selected state.
        row.setAttribute("aria-selected", "false");
        // Drop the visual state.
        row.classList.remove("PaletteRowActive");
      });
      // Drop the stale descendant pointer.
      if (inputElement) {
        // Point at nothing.
        inputElement.removeAttribute("aria-activedescendant");
      }
      // Nothing more to highlight.
      return;
    }
    // Clear every previous selection.
    rows.forEach((row) => {
      // Drop the selected state.
      row.setAttribute("aria-selected", "false");
      // Drop the visual state.
      row.classList.remove("PaletteRowActive");
    });
    // Mark the target row.
    rows[rowIndex].setAttribute("aria-selected", "true");
    // Add the visual state.
    rows[rowIndex].classList.add("PaletteRowActive");
    // Point the combobox's active descendant at it.
    inputElement.setAttribute("aria-activedescendant", rows[rowIndex].id || "");
    // Ensure the highlighted row is visible inside the results pane.
    rows[rowIndex].scrollIntoView({ block: "nearest" });
  }

  // Prepend a command id to the recents list.
  function PushRecent(commandId) {
    // Read the current recents.
    const recents = ReadRecents().filter((id) => id !== commandId);
    // Prepend the new id.
    recents.unshift(commandId);
    // Persist the trimmed list.
    window.Floatam.Storage.Set("PaletteRecents", recents.slice(0, MaxRecents));
  }

  // Build the command list from the app registry and the fixed shell commands.
  function BuildCommands() {
    // Start from an empty list.
    const commands = [];
    // Add every registered app.
    window.Floatam.ListApps().forEach((appDef) => {
      // The app-opening command.
      commands.push({ Id: "App:" + appDef.Id, Label: "Open " + appDef.Title, Group: "Apps", Icon: appDef.Icon, Shortcut: "", Keywords: appDef.Title + " " + appDef.Blurb, Action: () => window.Floatam.OpenApp(appDef.Id) });
      // Add every tool as its own deep-linked command.
      (appDef.Tools || []).forEach((toolDef) => {
        // The tool command.
        commands.push({ Id: "Tool:" + appDef.Id + ":" + toolDef.Id, Label: toolDef.Label, Group: appDef.Title, Icon: toolDef.Icon, Shortcut: "", Keywords: toolDef.Label + " " + (toolDef.Description || "") + " " + (toolDef.Original || ""), Action: () => window.Floatam.OpenTool(appDef.Id, toolDef.Id) });
      });
    });
    // Add the shell commands.
    commands.push({ Id: "Shell:Settings", Label: "Open Settings", Group: "Shell", Icon: "Settings", Shortcut: "Ctrl+,", Keywords: "settings preferences configuration", Action: () => window.Floatam.Settings.Open() });
    // The arrangement command.
    commands.push({ Id: "Shell:Cascade", Label: "Arrange Windows (Cascade)", Group: "Shell", Icon: "Layers", Shortcut: "", Keywords: "arrange cascade layout windows tidy", Action: () => window.Floatam.Windows.ArrangeCascade() });
    // The minimize command.
    commands.push({ Id: "Shell:MinimizeAll", Label: "Minimize All Windows", Group: "Shell", Icon: "Minimize", Shortcut: "", Keywords: "minimize hide windows desktop", Action: () => window.Floatam.Windows.MinimizeAll() });
    // The theme toggle.
    commands.push({ Id: "Shell:Theme", Label: "Toggle Light / Dark Theme", Group: "Shell", Icon: "Sun", Shortcut: "", Keywords: "theme light dark toggle appearance", Action: () => window.Floatam.ThemeEngine.ToggleLightDark() });
    // The export command.
    commands.push({ Id: "Shell:Export", Label: "Export Settings Backup", Group: "Shell", Icon: "Download", Shortcut: "", Keywords: "export settings backup data", Action: () => window.Floatam.Settings.ExportData() });
    // The tiling layouts (three columns, the 2x2 grid and the golden-ratio split).
    commands.push({ Id: "Shell:TileColumns", Label: "Tile Windows (3 Columns)", Group: "Shell", Icon: "Layers", Shortcut: "", Keywords: "tile columns layout arrange windows three 3", Action: () => window.Floatam.Windows.TileLayout("ThreeColumns") });
    // The grid tiling.
    commands.push({ Id: "Shell:TileGrid", Label: "Tile Windows (2 x 2 Grid)", Group: "Shell", Icon: "AppGrid", Shortcut: "", Keywords: "tile grid layout arrange windows quadrant four", Action: () => window.Floatam.Windows.TileLayout("Grid2x2") });
    // The golden tiling.
    commands.push({ Id: "Shell:TileGolden", Label: "Tile Windows (Golden Ratio)", Group: "Shell", Icon: "Ruler", Shortcut: "", Keywords: "tile golden ratio layout arrange windows 61.8", Action: () => window.Floatam.Windows.TileLayout("GoldenRatio") });
    // The Focus Mode toggle (dims every window but the focused one).
    commands.push({ Id: "Shell:FocusMode", Label: "Toggle Focus Mode", Group: "Shell", Icon: "Eye", Shortcut: "", Keywords: "focus mode dim distraction concentrate spotlight", Action: () => window.Floatam.Windows.SetFocusMode(!window.Floatam.Windows.IsFocusMode()) });
    // The OLED theme (the 13th theme, pure black for OLED screens).
    commands.push({ Id: "Shell:ThemeOled", Label: "Use OLED Pure Black Theme", Group: "Shell", Icon: "Moon", Shortcut: "", Keywords: "oled black theme pure dark power saving amoled", Action: () => { window.Floatam.ThemeEngine.ApplyTheme("OledBlack"); window.Floatam.Storage.Set("Appearance", Object.assign({}, window.Floatam.Storage.Get("Appearance", {}) || {}, { Theme: "OledBlack" })); } });
    // The global search across open windows (the Ctrl+K extension).
    commands.push({ Id: "Shell:SearchWindows", Label: "Search Text Inside Open Windows…", Group: "Shell", Icon: "Search", Shortcut: "", KeepOpen: true, Keywords: "search find text inside windows content global", Action: () => { const searchHost = document.querySelector(".PaletteSearchRow input"); if (searchHost) { searchHost.value = "in:"; searchHost.focus(); searchHost.dispatchEvent(new Event("input", { bubbles: true })); } } });
    // The desktop-only companion connection (the Firefox / Safari in-place bridge).
    if (window.Floatam.Companion) {
      // The connect hint command.
      commands.push({ Id: "Shell:Companion", Label: "Connect the Local Companion (Non-Chromium In-Place Saves)", Group: "Shell", Icon: "Link", Shortcut: "", Keywords: "companion bridge firefox safari in-place local server loopback", Action: () => window.Floatam.Settings.Open("Privacy") });
    }
    // Return the assembled list.
    return commands;
  }

  // Hold the element that had focus before the palette opened (restored on close).
  let invokerElement = null;

  // Ensure the overlay exists in the DOM.
  function EnsureOverlay() {
    // Build it on first use.
    if (overlay) {
      // Already built.
      return;
    }
    // Create the overlay.
    overlay = document.createElement("div");
    // Mark it.
    overlay.className = "PaletteOverlay";
    // Announce the dialog role.
    overlay.setAttribute("role", "dialog");
    // Label it.
    overlay.setAttribute("aria-modal", "true");
    // Label it for assistive technology.
    overlay.setAttribute("aria-label", "Command palette");
    // Build the palette box.
    const box = document.createElement("div");
    // Mark it.
    box.className = "PaletteBox";
    // Build the search row.
    const searchRow = document.createElement("div");
    // Mark it.
    searchRow.className = "PaletteSearchRow";
    // Insert the search icon.
    searchRow.appendChild(window.Floatam.Icons.Get("Search", 16));
    // Build the input.
    inputElement = document.createElement("input");
    // Mark it.
    inputElement.className = "PaletteInput";
    // Describe it with the combobox semantics the listbox below completes.
    inputElement.setAttribute("role", "combobox");
    // The combobox owns the listbox of results.
    inputElement.setAttribute("aria-expanded", "false");
    // Point the combobox at its listbox.
    inputElement.setAttribute("aria-controls", "PaletteResultsListbox");
    // Its active option is the highlighted row.
    inputElement.setAttribute("aria-autocomplete", "list");
    // Describe it.
    inputElement.setAttribute("aria-label", "Search commands");
    // Placeholder text.
    inputElement.placeholder = "Type to search every Floatam action…";
    // Set the input type.
    inputElement.type = "text";
    // Wire live re-rendering.
    inputElement.addEventListener("input", () => {
      // Re-render.
      RenderResults(inputElement.value);
      // Highlight the first row of the fresh results so Enter is always meaningful.
      HighlightRow(0);
    });
    // Wire the palette keyboard model.
    inputElement.addEventListener("keydown", (event) => {
      // Escape closes and refocuses the invoker — and stops here so an open menu or dialog
      // underneath never closes at the same time (one Escape, one layer).
      if (event.key === "Escape") {
        // Stop the default.
        event.preventDefault();
        // Stop the propagation to the document-level closers.
        event.stopPropagation();
        // Close the palette.
        Palette.Close();
      }
      // ArrowDown moves into the list (highlighting the first row).
      if (event.key === "ArrowDown") {
        // Stop the default.
        event.preventDefault();
        // Highlight the first row.
        HighlightRow(0);
        // Focus it for the between-row navigation.
        const first = resultsElement.querySelector(".PaletteRow");
        // Focus it when present.
        if (first) {
          // Move the focus.
          first.focus();
        }
      }
      // ArrowUp from the input highlights the last row.
      if (event.key === "ArrowUp") {
        // Stop the default.
        event.preventDefault();
        // Collect the rows.
        const rows = Array.from(resultsElement.querySelectorAll(".PaletteRow"));
        // Highlight the last row when one exists.
        if (rows.length > 0) {
          // Highlight it.
          HighlightRow(rows.length - 1);
          // Focus it.
          rows[rows.length - 1].focus();
        }
      }
      // Enter activates the highlighted row (or the first one) straight from the input.
      if (event.key === "Enter") {
        // Stop the default.
        event.preventDefault();
        // Resolve the highlighted row.
        const rows = Array.from(resultsElement.querySelectorAll(".PaletteRow"));
        // The target: the highlighted row, else the first.
        const targetRow = rows[HighlightedIndex() >= 0 ? HighlightedIndex() : 0];
        // Activate its command when present.
        if (targetRow) {
          // Run its wired action.
          targetRow.click();
        }
      }
      // Tab is kept inside the modal: the focus trap cycles input -> first row instead of
      // walking out to the dock and footer behind the overlay; Shift+Tab cycles to the LAST row
      // (it used to escape the modal backwards).
      if (event.key === "Tab" && !event.shiftKey) {
        // Stop the default tab.
        event.preventDefault();
        // Focus the first row when present, staying inside the dialog.
        const first = resultsElement.querySelector(".PaletteRow");
        // Focus it or stay on the input (the only tabbable element then).
        if (first) {
          // Move in.
          first.focus();
          // Follow with the highlight.
          HighlightRow(0);
        }
      }
      if (event.key === "Tab" && event.shiftKey) {
        // Stop the default tab.
        event.preventDefault();
        // The last row (or stay on the input when there are none).
        const rows = Array.from(resultsElement.querySelectorAll(".PaletteRow"));
        // Focus the last row.
        if (rows.length > 0) {
          // Move in.
          rows[rows.length - 1].focus();
          // Follow with the highlight.
          HighlightRow(rows.length - 1);
        }
      }
    });
    // Attach the input.
    searchRow.appendChild(inputElement);
    // Attach the search row.
    box.appendChild(searchRow);
    // Build the results container.
    resultsElement = document.createElement("div");
    // Mark it.
    resultsElement.className = "PaletteResults";
    // Announce the list semantics for the option rows inside.
    resultsElement.setAttribute("role", "listbox");
    // Give it the id the combobox points at.
    resultsElement.id = "PaletteResultsListbox";
    // Label it.
    resultsElement.setAttribute("aria-label", "Command results");
    // Attach it.
    box.appendChild(resultsElement);
    // Attach the box to the overlay.
    overlay.appendChild(box);
    // Close on outside click (the second close path).
    overlay.addEventListener("pointerdown", (event) => {
      // Only when the press landed on the overlay itself.
      if (event.target === overlay) {
        // Close.
        Palette.Close();
      }
    });
    // Attach the overlay to the body.
    document.body.appendChild(overlay);
  }

  // Render the results for a query.
  function RenderResults(query) {
    // Clear the previous results.
    resultsElement.textContent = "";
    // THE WINDOW-CONTENT SEARCH: a query starting with "in:" searches the text INSIDE every
    // open tool window (the Ctrl+K palette extension — find the window that holds the text).
    if (query.trim().toLowerCase().indexOf("in:") === 0) {
      // The search needle (everything after the prefix).
      const needle = query.trim().slice(3).trim();
      // An honest empty-needle prompt.
      if (!needle) {
        // The card.
        const tipCard = document.createElement("div");
        // Mark it.
        tipCard.className = "PaletteEmpty";
        // The icon.
        tipCard.appendChild(window.Floatam.Icons.Get("Search", 20));
        // The tip.
        tipCard.appendChild(document.createElement("div")).textContent = "Type after in: to search inside every open window";
        // Attach it.
        resultsElement.appendChild(tipCard);
        // Done.
        return;
      }
      // The live window records.
      const windowsApi = window.Floatam.Windows;
      // The match rows.
      const windowMatches = [];
      // Walk the live windows through the public listing.
      if (windowsApi && typeof windowsApi.Focused === "function") {
        // The record ids come from the DOM (the live records stay private to the manager).
        const windowRoots = Array.from(document.querySelectorAll(".FloatWindow"));
        // Walk them.
        windowRoots.forEach((rootElement) => {
          // The window text.
          const text = rootElement.textContent || "";
          // The lowercase search.
          const lowerText = text.toLowerCase();
          // The lowercase needle.
          const lowerNeedle = needle.toLowerCase();
          // Count the occurrences (a capped count keeps a pathological window honest).
          let occurrences = 0;
          // The scan cursor.
          let scanIndex = lowerText.indexOf(lowerNeedle);
          // Walk.
          while (scanIndex !== -1 && occurrences < 1000) {
            // Count.
            occurrences += 1;
            // Advance.
            scanIndex = lowerText.indexOf(lowerNeedle, scanIndex + lowerNeedle.length);
          }
          // A hit?
          if (occurrences > 0) {
            // The title (the window's own accessible label).
            const titleText = rootElement.getAttribute("aria-label") || "A tool window";
            // The snippet (the text around the first hit).
            const firstIndex = Math.max(0, lowerText.indexOf(lowerNeedle) - 40);
            // The snippet text.
            const snippet = text.slice(firstIndex, firstIndex + needle.length + 80).replace(/\s+/g, " ").trim();
            // Record the match.
            windowMatches.push({ Root: rootElement, Title: titleText, Occurrences: occurrences, Snippet: snippet });
          }
        });
      }
      // No hits: the honest empty state.
      if (windowMatches.length === 0) {
        // The card.
        const emptyCard = document.createElement("div");
        // Mark it.
        emptyCard.className = "PaletteEmpty";
        // The icon.
        emptyCard.appendChild(window.Floatam.Icons.Get("Search", 20));
        // The message.
        emptyCard.appendChild(document.createElement("div")).textContent = "No open window contains " + needle + "";
        // The hint.
        const hintElement = document.createElement("small");
        // The text.
        hintElement.textContent = "The search covers every open tool window's visible text.";
        // Attach it.
        emptyCard.appendChild(hintElement);
        // Attach the card.
        resultsElement.appendChild(emptyCard);
        // Done.
        return;
      }
      // Render the match section.
      RenderSection("Inside open windows", windowMatches.map((match) => {
        // The pseudo-command row.
        return { Id: "WindowSearch:" + match.Title + ":" + (windowSearchIndex++) + ":" + match.Occurrences, Label: match.Title + " - " + match.Occurrences + " hit(s)", Group: "Inside open windows", Icon: "Search", Shortcut: "", Keywords: match.Snippet, Action: () => {
          // Focus and flash the window.
          const focusEvent = new MouseEvent("pointerdown", { bubbles: true });
          // Raise it through the standard focus path.
          match.Root.dispatchEvent(focusEvent);
          // Also scroll the hit into view when it sits below the fold.
          const textNodes = Array.from(match.Root.querySelectorAll("*")).filter((element) => element.children.length === 0 && element.textContent && element.textContent.toLowerCase().indexOf(needle.toLowerCase()) !== -1);
          // The first leaf hit.
          if (textNodes.length > 0) {
            // Scroll it.
            textNodes[0].scrollIntoView({ block: "center", behavior: "smooth" });
          }
        } };
      }));
      // Done with the in: branch.
      return;
    }
    // Handle the empty query with recents + apps.
    if (!query.trim()) {
      // Read the recents.
      const recents = ReadRecents();
      // Render the recents section when present.
      if (recents.length > 0) {
        // Resolve the recent commands by id.
        const recentCommands = recents.map((id) => commandList.find((command) => command.Id === id)).filter(Boolean);
        // Render the section.
        RenderSection("Recent", recentCommands);
      }
      // Render the apps section.
      RenderSection("Apps", commandList.filter((command) => command.Group === "Apps"));
      // Bail out of the fuzzy path.
      return;
    }
    // Score every command against the query.
    const scored = commandList.map((command) => {
      // Score the label.
      const labelScore = window.Floatam.Utils.FuzzyScore(query, command.Label);
      // Score the keywords.
      const keywordScore = window.Floatam.Utils.FuzzyScore(query, command.Keywords || "");
      // Take the best score.
      const best = Math.max(labelScore, keywordScore);
      // Return the pair (a -1 still means no match at all).
      return { Command: command, Score: best };
    }).filter((entry) => entry.Score !== -1);
    // Sort by score descending.
    scored.sort((a, b) => b.Score - a.Score);
    // Handle no matches with an honest empty state.
    if (scored.length === 0) {
      // Build the empty card.
      const emptyCard = document.createElement("div");
      // Mark it.
      emptyCard.className = "PaletteEmpty";
      // Insert the icon.
      emptyCard.appendChild(window.Floatam.Icons.Get("Search", 20));
      // Add the title.
      emptyCard.appendChild(document.createElement("div")).textContent = "No command matches “" + query + "”";
      // Add the hint.
      const hint = document.createElement("small");
      // Set the hint text.
      hint.textContent = "Try a tool name like “hash”, “base64” or “resize”.";
      // Attach the hint.
      emptyCard.appendChild(hint);
      // Attach the card.
      resultsElement.appendChild(emptyCard);
      // Done.
      return;
    }
    // Group the top results by their group name.
    const groups = new Map();
    // Iterate the scored list (cap at 24 rows).
    scored.slice(0, 24).forEach((entry) => {
      // Get or create the group array.
      const bucket = groups.get(entry.Command.Group) || [];
      // Push the command.
      bucket.push(entry.Command);
      // Store the bucket back.
      groups.set(entry.Command.Group, bucket);
    });
    // Render each group in encounter order.
    groups.forEach((bucketCommands, groupName) => RenderSection(groupName, bucketCommands));
  }

  // Render one result section.
  function RenderSection(groupName, sectionCommands) {
    // Skip empty sections.
    if (!sectionCommands || sectionCommands.length === 0) {
      // Nothing to render.
      return;
    }
    // Build the group header.
    const header = document.createElement("div");
    // Mark it.
    header.className = "PaletteGroupHeader";
    // Set the text.
    header.textContent = groupName;
    // Attach it.
    resultsElement.appendChild(header);
    // Render every command row.
    sectionCommands.forEach((command, commandIndex) => {
      // Build the row button.
      const row = document.createElement("button");
      // Mark it.
      row.className = "PaletteRow";
      // Give it an id the combobox's aria-activedescendant can point at.
      row.id = "PaletteOption-" + command.Id.replace(/[^a-zA-Z0-9-]/g, "-");
      // Set the type.
      row.type = "button";
      // Announce it as an option.
      row.setAttribute("role", "option");
      // Start unselected.
      row.setAttribute("aria-selected", "false");
      // Insert the icon.
      row.appendChild(window.Floatam.Icons.Get(command.Icon, 15));
      // Build the label.
      const label = document.createElement("span");
      // Mark it.
      label.className = "PaletteRowLabel";
      // Set the text.
      label.textContent = command.Label;
      // Attach the label.
      row.appendChild(label);
      // Build the shortcut slot.
      const shortcut = document.createElement("span");
      // Mark it.
      shortcut.className = "PaletteRowShortcut";
      // Set the shortcut text.
      shortcut.textContent = command.Shortcut || "—";
      // Attach it.
      row.appendChild(shortcut);
      // Wire activation.
      row.addEventListener("click", () => Activate(command));
      // Wire the row keyboard model.
      row.addEventListener("keydown", (event) => {
        // Enter activates.
        if (event.key === "Enter" || event.key === " ") {
          // Stop the default.
          event.preventDefault();
          // Activate.
          Activate(command);
        }
        // Escape closes and returns to the input — stopping here so only this layer closes.
        if (event.key === "Escape") {
          // Stop the default.
          event.preventDefault();
          // Stop the propagation.
          event.stopPropagation();
          // Close.
          Palette.Close();
        }
        // Collect the live rows for the between-row navigation.
        const liveRows = Array.from(resultsElement.querySelectorAll(".PaletteRow"));
        // The current index.
        const currentIndex = liveRows.indexOf(row);
        // ArrowDown moves to the next row (or back to the input from the last).
        if (event.key === "ArrowDown") {
          // Stop the default scroll.
          event.preventDefault();
          // The next stop: the next row or the input when the end is reached.
          const next = liveRows[currentIndex + 1] || inputElement;
          // Move focus.
          next.focus();
          // Keep the highlight on the focused row (or clear it on the input).
          HighlightRow(liveRows.indexOf(next));
        }
        // ArrowUp moves to the previous row (the first row hands back to the input).
        if (event.key === "ArrowUp") {
          // Stop the default scroll.
          event.preventDefault();
          // The previous stop: the previous row or the input.
          const previous = liveRows[currentIndex - 1] || inputElement;
          // Move focus.
          previous.focus();
          // Keep the highlight on the focused row (or clear it on the input).
          HighlightRow(liveRows.indexOf(previous));
        }
        // Home/End jump through the rows with the same highlight-follows-focus rule.
        if (event.key === "Home" || event.key === "End") {
          // Stop the default scroll.
          event.preventDefault();
          // The target row: first for Home, last for End.
          const targetRow = (event.key === "Home") ? liveRows[0] : liveRows[liveRows.length - 1];
          // Focus and highlight it when present.
          if (targetRow) {
            // Focus it.
            targetRow.focus();
            // Highlight it.
            HighlightRow(liveRows.indexOf(targetRow));
          }
        }
        // Tab from a row stays inside the modal (the focus trap): next row, or the input from the
        // last; Shift+Tab walks backwards to the previous row, or the input from the first.
        if (event.key === "Tab" && !event.shiftKey) {
          // Stop the default tab.
          event.preventDefault();
          // Cycle to the next row or back to the input.
          const next = liveRows[currentIndex + 1] || inputElement;
          // Move focus.
          next.focus();
          // Follow with the highlight (cleared on the input).
          HighlightRow(liveRows.indexOf(next));
        }
        if (event.key === "Tab" && event.shiftKey) {
          // Stop the default tab.
          event.preventDefault();
          // Walk backwards to the previous row or the input.
          const previous = liveRows[currentIndex - 1] || inputElement;
          // Move focus.
          previous.focus();
          // Follow with the highlight.
          HighlightRow(liveRows.indexOf(previous));
        }
      });
      // Attach the row.
      resultsElement.appendChild(row);
    });
  }

  // Activate a command: record it, close the palette, run it.
  function Activate(command) {
    // Record the recent use.
    PushRecent(command.Id);
    // Close the palette first so focus returns cleanly - EXCEPT for commands that own their
    // own surface (the in-window search focuses a host inside this overlay; closing first
    // would make it inert and the command would look dead).
    if (!command.KeepOpen) {
      // Close.
      Palette.Close();
    }
    // Run the command defensively.
    try {
      // Invoke the action.
      command.Action();
    } catch (actionError) {
      // Surface failures honestly.
      window.Floatam.Toasts.Show("Command failed", "Error", String(actionError.message || actionError));
    }
  }

  // Open the palette.
  Palette.Open = function () {
    // Never open the palette on top of a pending confirmation: the confirm scrim outranks it, so
    // the palette would render covered and its input would read as frozen.
    if (window.Floatam.AppKit && window.Floatam.AppKit.HasPendingConfirm && window.Floatam.AppKit.HasPendingConfirm()) {
      // Explain why nothing opened.
      window.Floatam.Toasts.Show("A confirmation is waiting", "Info", "Answer the confirmation dialog first");
      // Done.
      return;
    }
    // Remember the focused element so closing can hand focus back.
    invokerElement = document.activeElement;
    // Rebuild the command list so newly registered apps appear.
    commandList = BuildCommands();
    // Ensure the overlay exists.
    EnsureOverlay();
    // Show it.
    overlay.classList.add("PaletteVisible");
    // Re-activate it for interaction (the closed overlay is inert and hidden from AT).
    overlay.inert = false;
    // Un-hide it from the accessibility tree.
    overlay.removeAttribute("aria-hidden");
    // Announce the expanded combobox.
    inputElement.setAttribute("aria-expanded", "true");
    // Clear any previous query.
    inputElement.value = "";
    // Render the default view.
    RenderResults("");
    // Highlight the first row of the default view.
    HighlightRow(0);
    // Focus the input.
    inputElement.focus();
  };

  // Close the palette.
  Palette.Close = function () {
    // Hide it when open.
    if (overlay) {
      // Remove the visibility class.
      overlay.classList.remove("PaletteVisible");
      // Make the whole overlay inert: the hidden input and every result row used to stay in
      // the tab order after closing (keyboard users tabbed into invisible, working UI).
      overlay.inert = true;
      // Hide it from the accessibility tree too.
      overlay.setAttribute("aria-hidden", "true");
    }
    // Collapse the combobox announcement.
    if (inputElement) {
      // Mark it collapsed.
      inputElement.setAttribute("aria-expanded", "false");
      // Drop the stale active descendant.
      inputElement.removeAttribute("aria-activedescendant");
    }
    // Hand focus back to the invoker when it is still in the document.
    if (invokerElement && document.contains(invokerElement)) {
      // Restore the focus.
      invokerElement.focus();
    } else {
      // The invoker is gone (a closed window): land somewhere sensible instead of the body —
      // the dock's first orb keeps keyboard users inside the application.
      const fallbackTarget = document.querySelector(".Dock .DockOrb, .Dock button");
      // Focus it when present.
      if (fallbackTarget) {
        // Move the focus.
        fallbackTarget.focus();
      }
    }
    // Forget the invoker.
    invokerElement = null;
  };

  // Report whether the palette is open.
  Palette.IsOpen = function () {
    // Expose the state.
    return Boolean(overlay && overlay.classList.contains("PaletteVisible"));
  };

  // Attach the module to the global namespace.
  window.Floatam.Palette = Palette;
})();
