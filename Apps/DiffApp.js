// DiffApp.js — the Side-by-Side Diff Viewer: aligned line-by-line comparison of two texts or files.
// The diff is a classic longest-common-subsequence pass over the lines, capped at 10,000 combined
// lines (a 20000 x 20000 DP matrix would need hundreds of megabytes, so larger inputs are refused
// with an honest toast instead of freezing the window).

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The combined line limit across both sides (keeps the DP matrix and the walk time sane).
  const MaxCombinedLines = 10000;

  // Split a text into lines; a trailing newline never creates a phantom empty last line.
  function SplitLines(text) {
    // Split on every newline flavor.
    const lines = String(text || "").split(/\r\n|\n|\r/);
    // Drop the final empty element a trailing newline produces.
    if (lines.length > 1 && lines[lines.length - 1] === "") {
      // Remove it.
      lines.pop();
    }
    // Hand back the lines.
    return lines;
  }

  // Build the longest-common-subsequence DP table for two arrays of comparison keys.
  // A flat Uint16Array keeps the worst legal case (a 5000 x 5000 grid at the combined cap) small.
  function BuildLcsTable(leftKeys, rightKeys) {
    // The row stride (one extra column for the empty prefix).
    const width = rightKeys.length + 1;
    // The flat, zero-initialized table.
    const table = new Uint16Array((leftKeys.length + 1) * width);
    // Fill row by row.
    for (let i = 1; i <= leftKeys.length; i += 1) {
      // The current left key, hoisted out of the inner loop.
      const leftKey = leftKeys[i - 1];
      // The current row origin.
      const row = i * width;
      // The previous row origin.
      const previousRow = (i - 1) * width;
      // Fill column by column.
      for (let j = 1; j <= rightKeys.length; j += 1) {
        // A match extends the diagonal predecessor by one.
        if (leftKey === rightKeys[j - 1]) {
          // Take the diagonal plus one.
          table[row + j] = table[previousRow + (j - 1)] + 1;
        } else {
          // Otherwise take the better of skipping one line from either side.
          table[row + j] = table[previousRow + j] > table[row + (j - 1)] ? table[previousRow + j] : table[row + (j - 1)];
        }
      }
    }
    // Hand back the table.
    return table;
  }

  // Walk the DP table backwards to produce the forward-ordered op list (matches, deletions, insertions).
  function BacktrackOps(table, leftKeys, rightKeys) {
    // The ops accumulate in reverse while walking.
    const ops = [];
    // The row stride.
    const width = rightKeys.length + 1;
    // Start at the far corner.
    let i = leftKeys.length;
    // Start at the far corner.
    let j = rightKeys.length;
    // Walk until both cursors are spent.
    while (i > 0 || j > 0) {
      // Both sides alive and equal: a match.
      if (i > 0 && j > 0 && leftKeys[i - 1] === rightKeys[j - 1]) {
        // Record the matched pair.
        ops.push({ Kind: "Match", Left: i - 1, Right: j - 1 });
        // Step diagonally.
        i -= 1;
        // Step diagonally.
        j -= 1;
      } else if (i > 0 && (j === 0 || table[(i - 1) * width + j] >= table[i * width + (j - 1)])) {
        // Record the deletion.
        ops.push({ Kind: "Delete", Left: i - 1 });
        // Step up.
        i -= 1;
      } else if (j > 0) {
        // Record the insertion.
        ops.push({ Kind: "Insert", Right: j - 1 });
        // Step left.
        j -= 1;
      } else {
        // Unreachable, but the loop must always be able to end.
        break;
      }
    }
    // Reverse into document order.
    ops.reverse();
    // Hand back the ops.
    return ops;
  }

  // Fold the op list into aligned row records (unchanged, removed, added and changed rows).
  function OpsToRows(ops) {
    // The aligned rows.
    const rows = [];
    // The deletions buffered for the current mixed run.
    let pendingDeletes = [];
    // The insertions buffered for the current mixed run.
    let pendingInserts = [];
    // Flush the buffers: paired lines become changed rows, the leftovers become pure removals or additions.
    function FlushPending() {
      // The pair count is the shorter buffer's length.
      const pairCount = Math.min(pendingDeletes.length, pendingInserts.length);
      // Emit the paired lines as changed rows.
      for (let k = 0; k < pairCount; k += 1) {
        // The changed pair.
        rows.push({ Kind: "changed", LeftIndex: pendingDeletes[k], RightIndex: pendingInserts[k] });
      }
      // Leftover deletions are pure removals.
      for (let k = pairCount; k < pendingDeletes.length; k += 1) {
        // The removed row.
        rows.push({ Kind: "removed", LeftIndex: pendingDeletes[k], RightIndex: null });
      }
      // Leftover insertions are pure additions.
      for (let k = pairCount; k < pendingInserts.length; k += 1) {
        // The added row.
        rows.push({ Kind: "added", LeftIndex: null, RightIndex: pendingInserts[k] });
      }
      // Reset the deletion buffer.
      pendingDeletes = [];
      // Reset the insertion buffer.
      pendingInserts = [];
    }
    // Walk the ops.
    ops.forEach((op) => {
      // A match flushes the mixed run and emits an unchanged row.
      if (op.Kind === "Match") {
        // Flush.
        FlushPending();
        // The unchanged row.
        rows.push({ Kind: "unchanged", LeftIndex: op.Left, RightIndex: op.Right });
      } else if (op.Kind === "Delete") {
        // Buffer it.
        pendingDeletes.push(op.Left);
      } else {
        // Buffer it.
        pendingInserts.push(op.Right);
      }
    });
    // Flush the final run.
    FlushPending();
    // Hand back the rows.
    return rows;
  }

  // Tokenize one line into word and whitespace tokens (the whitespace is kept so the text reassembles exactly).
  function TokenizeWords(line) {
    // Split keeping the separators, then drop the empty strings the split can produce.
    return line.split(/(\s+)/).filter((token) => token !== "");
  }

  // Build the word-level diff segments for a changed pair; null when the token grid would be too large.
  function BuildWordSegments(leftText, rightText) {
    // Tokenize the left line.
    const leftTokens = TokenizeWords(leftText);
    // Tokenize the right line.
    const rightTokens = TokenizeWords(rightText);
    // Guard the token grid (very long lines fall back to whole-line highlighting).
    if (leftTokens.length * rightTokens.length > 250000) {
      // Refuse the word pass.
      return null;
    }
    // LCS the tokens.
    const tokenTable = BuildLcsTable(leftTokens, rightTokens);
    // Backtrack the token ops.
    const tokenOps = BacktrackOps(tokenTable, leftTokens, rightTokens);
    // The left side's segments.
    const leftSegments = [];
    // The right side's segments.
    const rightSegments = [];
    // Walk the ops building both sides' segment lists.
    tokenOps.forEach((op) => {
      // Matched tokens are unchanged on both sides.
      if (op.Kind === "Match") {
        // The left segment.
        leftSegments.push({ Text: leftTokens[op.Left], Changed: false });
        // The right segment.
        rightSegments.push({ Text: rightTokens[op.Right], Changed: false });
      } else if (op.Kind === "Delete") {
        // The deleted token is a change on the left side only.
        leftSegments.push({ Text: leftTokens[op.Left], Changed: true });
      } else {
        // The inserted token is a change on the right side only.
        rightSegments.push({ Text: rightTokens[op.Right], Changed: true });
      }
    });
    // Hand back both segment lists.
    return { Left: leftSegments, Right: rightSegments };
  }

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "DiffViewer",
    // The window title.
    Title: "Side-by-Side Diff",
    // The dock icon.
    Icon: "Swap",
    // The blurb.
    Blurb: "Compare two texts or files line by line, with additions, deletions and changes highlighted.",
    // The preferred geometry.
    Width: 1120,
    // The preferred height.
    Height: 740,
    // The single tool this window hosts.
    Tools: [
      { Id: "TextDiff", Label: "Side-by-Side Text Diff", Icon: "Swap", Description: "Compare two texts or files with aligned line-by-line highlighting of additions, deletions and modifications." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // The most recent comparison result (the aligned rows, the raw lines and the tallies).
      let lastResult = null;

      // Build the two-sided editor row.
      const editorRow = document.createElement("div");
      // Lay the two sides out side by side.
      editorRow.style.display = "flex";
      // Give the sides a little air.
      editorRow.style.gap = "12px";
      // Fill the window width.
      editorRow.style.width = "100%";
      // Attach it.
      content.appendChild(editorRow);

      // Build one side: the caption, the textarea and its file loader.
      function BuildSide(sideName, captionText, placeholderText, ariaLabelText) {
        // The side wrapper.
        const sideHost = document.createElement("div");
        // Mark it (the CSS stacks the caption, the editor and the loader).
        sideHost.className = "DiffSide";
        // Share the row evenly.
        sideHost.style.flex = "1";
        // Never let long lines force the side wider.
        sideHost.style.minWidth = "0";
        // Attach it.
        editorRow.appendChild(sideHost);
        // The visible caption above the editor (the aria-label alone left two unlabeled boxes;
        // the caption also carries the loaded file's name once a file is opened).
        const caption = document.createElement("div");
        // Mark it.
        caption.className = "DiffCaption";
        // The static part.
        caption.textContent = captionText;
        // Attach it.
        sideHost.appendChild(caption);
        // The text area.
        const textArea = document.createElement("textarea");
        // Mark it.
        textArea.className = "FindArea";
        // Label it.
        textArea.setAttribute("aria-label", ariaLabelText);
        // The working height: responsive (a tall window gets a tall editor; a short one keeps the
        // pair usable) instead of the old fixed 200px that wasted every tall window.
        textArea.style.height = "clamp(170px, 30vh, 430px)";
        // Use a monospace face so the columns read evenly.
        textArea.style.fontFamily = "ui-monospace, monospace";
        // Seed the placeholder.
        textArea.placeholder = placeholderText;
        // Attach it.
        sideHost.appendChild(textArea);
        // The file loader.
        const loadButton = document.createElement("button");
        // Mark it.
        loadButton.className = "MiniButton";
        // Set the type.
        loadButton.type = "button";
        // Set the label.
        loadButton.textContent = "Load " + sideName + "\u2026";
        // Give it a little headroom.
        loadButton.style.marginTop = "8px";
        // Attach it.
        sideHost.appendChild(loadButton);
        // Hand back the triple.
        return { TextArea: textArea, LoadButton: loadButton, Caption: caption };
      }

      // The left (original) side.
      const leftSide = BuildSide("Left", "Original", "Paste the original text here - or load a file below", "Left text (original)");
      // The right (revised) side.
      const rightSide = BuildSide("Right", "Revised", "Paste the revised text here - or load a file below", "Right text (revised)");

      // Wire one side's file loader.
      function WireLoad(side, sideName) {
        // Wire the click.
        side.LoadButton.addEventListener("click", async () => {
          // Pick one file of any type.
          const picked = await Floatam.FileBridge.PickFiles("", false);
          // Guard the cancel.
          if (picked.length === 0) {
            // Nothing to do.
            return;
          }
          // Read it defensively so a decode failure surfaces instead of throwing.
          try {
            // Read the text.
            const text = await Floatam.Utils.ReadAsText(picked[0]);
            // Load it into the textarea.
            side.TextArea.value = text;
            // Name the loaded file in the caption (the caption proves which side holds which file).
            side.Caption.textContent = (sideName === "Left" ? "Original" : "Revised") + " \u2014 " + picked[0].name;
            // Compare right away.
            Compare();
            // Confirm.
            Floatam.Toasts.Show(sideName + " file loaded", "Success", picked[0].name);
          } catch (readError) {
            // Explain the failure.
            Floatam.Toasts.Show("Could not read the file", "Error", String(readError.message || readError));
          }
        });
      }

      // Wire the left loader.
      WireLoad(leftSide, "Left");
      // Wire the right loader.
      WireLoad(rightSide, "Right");

      // Build the controls row.
      const controlsRow = document.createElement("div");
      // Mark it.
      controlsRow.className = "OptionRow";
      // Attach it.
      content.appendChild(controlsRow);

      // The compare button.
      const compareButton = document.createElement("button");
      // Mark it.
      compareButton.className = "MiniButton";
      // Set the type.
      compareButton.type = "button";
      // Insert the icon.
      compareButton.appendChild(Floatam.Icons.Get("Refresh", 13));
      // Append the label.
      compareButton.appendChild(document.createTextNode("Compare"));
      // Attach it.
      controlsRow.appendChild(compareButton);

      // Build one option checkbox and hand back its input.
      function BuildOption(labelText) {
        // The wrapper label (the design-system inline option row: themed, aligned, consistent
        // with every other checkbox pair in the suite).
        const wrapper = document.createElement("label");
        // Mark it.
        wrapper.className = "InlineOption";
        // The checkbox.
        const box = document.createElement("input");
        // Make it a checkbox.
        box.type = "checkbox";
        // Label it.
        box.setAttribute("aria-label", labelText);
        // Attach it.
        wrapper.appendChild(box);
        // Append the visible text.
        wrapper.appendChild(document.createTextNode(labelText));
        // Attach the wrapper.
        controlsRow.appendChild(wrapper);
        // Hand back the box.
        return box;
      }

      // The trailing-whitespace option.
      const ignoreTrailingBox = BuildOption("Ignore trailing whitespace");
      // The case option.
      const ignoreCaseBox = BuildOption("Ignore case");
      // The word-level option.
      const wordLevelBox = BuildOption("Word-level highlight");

      // The flexible spacer that pushes the export actions to the row's right edge.
      const spacer = document.createElement("span");
      // Let it grow.
      spacer.style.flex = "1";
      // Attach it.
      controlsRow.appendChild(spacer);

      // The report download button.
      const downloadReportButton = document.createElement("button");
      // Mark it.
      downloadReportButton.className = "MiniButton";
      // Set the type.
      downloadReportButton.type = "button";
      // Insert the icon.
      downloadReportButton.appendChild(Floatam.Icons.Get("Download", 13));
      // Append the label.
      downloadReportButton.appendChild(document.createTextNode("Download Diff Report"));
      // Attach it.
      controlsRow.appendChild(downloadReportButton);

      // The summary copy button.
      const copySummaryButton = document.createElement("button");
      // Mark it.
      copySummaryButton.className = "MiniButton";
      // Set the type.
      copySummaryButton.type = "button";
      // Insert the icon.
      copySummaryButton.appendChild(Floatam.Icons.Get("Copy", 13));
      // Append the label.
      copySummaryButton.appendChild(document.createTextNode("Copy Summary"));
      // Attach it.
      controlsRow.appendChild(copySummaryButton);

      // The visible stats line above the results.
      const statsLine = document.createElement("div");
      // Mark it.
      statsLine.className = "OptionRow";
      // Keep it visually quiet.
      statsLine.style.opacity = "0.85";
      // Attach it.
      content.appendChild(statsLine);

      // The screen-reader summary (visually minimized, announced politely).
      const liveSummary = document.createElement("div");
      // Announce updates.
      liveSummary.setAttribute("aria-live", "polite");
      // Take it out of the visual flow.
      liveSummary.style.position = "absolute";
      // Keep it one pixel small.
      liveSummary.style.width = "1px";
      // Keep it one pixel small.
      liveSummary.style.height = "1px";
      // Clip the overflow.
      liveSummary.style.overflow = "hidden";
      // Keep the text on one line.
      liveSummary.style.whiteSpace = "nowrap";
      // Attach it.
      content.appendChild(liveSummary);

      // The results host (the TableScroll below owns the scrolling now; this host just stacks
      // the stats line and the table container).
      const resultsHost = document.createElement("div");
      // Attach it.
      content.appendChild(resultsHost);

      // The diff table (a real table with real headers), inside the shared themed scroll
      // container: the suite's table design (the themed border, the sticky header row, the
      // zebra striping) instead of the ad-hoc gray borders the table carried before.
      const tableScroll = document.createElement("div");
      // Mark it.
      tableScroll.className = "TableScroll";
      // Let the comparison results grow tall before scrolling.
      tableScroll.style.maxHeight = "420px";
      // Attach it.
      resultsHost.appendChild(tableScroll);
      // The table.
      const diffTable = document.createElement("table");
      // Collapse the cell borders.
      diffTable.style.borderCollapse = "collapse";
      // Take the full width.
      diffTable.style.width = "100%";
      // Attach it.
      tableScroll.appendChild(diffTable);

      // The header row.
      const headerRow = document.createElement("tr");
      // The head section.
      const tableHead = document.createElement("thead");
      // Attach the row to the head.
      tableHead.appendChild(headerRow);
      // Attach the head to the table.
      diffTable.appendChild(tableHead);

      // Build one header cell.
      function BuildHeaderCell(cellText, ariaText) {
        // The cell.
        const cell = document.createElement("th");
        // Scope it to its column.
        cell.setAttribute("scope", "col");
        // Give assistive technology the full name.
        cell.setAttribute("aria-label", ariaText);
        // Set the visible text.
        cell.textContent = cellText;
        // Border it.
        cell.style.border = "1px solid rgba(128,128,128,0.35)";
        // Pad it.
        cell.style.padding = "6px 10px";
        // Align the line-number columns right.
        cell.style.textAlign = cellText === "#" ? "right" : "left";
        // Attach it.
        headerRow.appendChild(cell);
      }

      // The left line-number header.
      BuildHeaderCell("#", "Original line number");
      // The Original column header.
      BuildHeaderCell("Original", "Original text");
      // The right line-number header.
      BuildHeaderCell("#", "Revised line number");
      // The Revised column header.
      BuildHeaderCell("Revised", "Revised text");

      // The table body (rebuilt on every comparison).
      const tableBody = document.createElement("tbody");
      // Attach it.
      diffTable.appendChild(tableBody);

      // Append one line-number cell (empty for the missing side).
      function AppendLineNumberCell(rowElement, lineIndex) {
        // The cell.
        const cell = document.createElement("td");
        // Show the 1-based number, or nothing for the missing side.
        cell.textContent = lineIndex === null ? "" : String(lineIndex + 1);
        // Keep it quiet.
        cell.style.opacity = "0.6";
        // Align numbers right.
        cell.style.textAlign = "right";
        // Keep it narrow.
        cell.style.whiteSpace = "nowrap";
        // Pad it.
        cell.style.padding = "3px 8px";
        // Border it.
        cell.style.border = "1px solid rgba(128,128,128,0.25)";
        // Attach it.
        rowElement.appendChild(cell);
      }

      // Append one styled + or - prefix marker inside a content cell.
      function AppendMarker(cell, markerText, colorValue) {
        // The marker span.
        const marker = document.createElement("span");
        // Color it.
        marker.style.color = colorValue;
        // Make it stand out.
        marker.style.fontWeight = "700";
        // Give it a little separation from the text.
        marker.style.marginRight = "6px";
        // Set the glyph.
        marker.textContent = markerText;
        // Attach it.
        cell.appendChild(marker);
      }

      // Append one content cell with the kind's background, border marker, prefix and word marks.
      function AppendContentCell(rowElement, text, sideName, kind, segments) {
        // The cell.
        const cell = document.createElement("td");
        // Border it.
        cell.style.border = "1px solid rgba(128,128,128,0.25)";
        // Pad it.
        cell.style.padding = "3px 8px";
        // Keep the text monospaced.
        cell.style.fontFamily = "ui-monospace, monospace";
        // Preserve indentation and wrap long lines.
        cell.style.whiteSpace = "pre-wrap";
        // Break unbreakable runs.
        cell.style.wordBreak = "break-all";
        // Branch on the row kind and the side.
        if (kind === "added" && sideName === "right") {
          // The addition background.
          cell.style.background = "rgba(34,197,94,0.18)";
          // The left border marker.
          cell.style.borderLeft = "3px solid rgb(34,197,94)";
          // The styled + prefix.
          AppendMarker(cell, "+", "rgb(34,197,94)");
        } else if (kind === "removed" && sideName === "left") {
          // The removal background.
          cell.style.background = "rgba(239,68,68,0.18)";
          // The left border marker.
          cell.style.borderLeft = "3px solid rgb(239,68,68)";
          // The styled - prefix.
          AppendMarker(cell, "-", "rgb(239,68,68)");
        } else if (kind === "changed") {
          // The change background on both sides.
          cell.style.background = "rgba(59,130,246,0.16)";
        }
        // Word-level marks for changed rows when segments were computed.
        if (segments) {
          // One node per segment.
          segments.forEach((segment) => {
            // Changed segments are marked.
            if (segment.Changed) {
              // The mark element.
              const mark = document.createElement("mark");
              // Soften the default highlight.
              mark.style.background = "rgba(250,204,21,0.45)";
              // Set the text.
              mark.textContent = segment.Text;
              // Attach it.
              cell.appendChild(mark);
            } else {
              // Plain text node.
              cell.appendChild(document.createTextNode(segment.Text));
            }
          });
        } else {
          // Plain text (empty for the missing side).
          cell.appendChild(document.createTextNode(text === null ? "" : text));
        }
        // Attach it.
        rowElement.appendChild(cell);
      }

      // Normalize one raw line into its comparison key according to the active options.
      function NormalizeLine(rawLine) {
        // Start from the raw text.
        let key = rawLine;
        // Strip trailing whitespace when requested.
        if (ignoreTrailingBox.checked) {
          // Trim the right edge.
          key = key.replace(/\s+$/, "");
        }
        // Fold case when requested.
        if (ignoreCaseBox.checked) {
          // Lowercase it.
          key = key.toLowerCase();
        }
        // Hand back the key.
        return key;
      }

      // Rebuild the table body from the aligned rows.
      function RenderRows(rows, leftLines, rightLines) {
        // Clear the previous body.
        tableBody.textContent = "";
        // Nothing to show when both sides are empty.
        if (rows.length === 0) {
          // Done.
          return;
        }
        // One table row per aligned row.
        rows.forEach((row) => {
          // The row element.
          const tr = document.createElement("tr");
          // The raw left text (null on the missing side).
          const leftText = row.LeftIndex === null ? null : leftLines[row.LeftIndex];
          // The raw right text (null on the missing side).
          const rightText = row.RightIndex === null ? null : rightLines[row.RightIndex];
          // The word segments for changed rows when word-level highlighting is on.
          const wordSegments = (row.Kind === "changed" && wordLevelBox.checked) ? BuildWordSegments(leftText, rightText) : null;
          // The left line number.
          AppendLineNumberCell(tr, row.LeftIndex);
          // The left content.
          AppendContentCell(tr, leftText, "left", row.Kind, wordSegments ? wordSegments.Left : null);
          // The right line number.
          AppendLineNumberCell(tr, row.RightIndex);
          // The right content.
          AppendContentCell(tr, rightText, "right", row.Kind, wordSegments ? wordSegments.Right : null);
          // Attach the row.
          tableBody.appendChild(tr);
        });
      }

      // Run the comparison and rebuild the table.
      function Compare() {
        // Split the left side into raw display lines.
        const leftLines = SplitLines(leftSide.TextArea.value);
        // Split the right side into raw display lines.
        const rightLines = SplitLines(rightSide.TextArea.value);
        // Guard the combined cap (splitting the input is the fix, not freezing the window).
        if (leftLines.length + rightLines.length > MaxCombinedLines) {
          // Retire any stale result so the report buttons cannot serve it.
          lastResult = null;
          // The honest refusal.
          Floatam.Toasts.Show("Too large to compare", "Error", "The limit is " + MaxCombinedLines + " lines combined (" + leftLines.length + " + " + rightLines.length + ") - split the files and compare the parts");
          // Stop.
          return;
        }
        // Normalize each side into comparison keys.
        const leftKeys = leftLines.map(NormalizeLine);
        // Normalize each side into comparison keys.
        const rightKeys = rightLines.map(NormalizeLine);
        // Build the LCS table.
        const lcsTable = BuildLcsTable(leftKeys, rightKeys);
        // Backtrack the op list.
        const ops = BacktrackOps(lcsTable, leftKeys, rightKeys);
        // Fold the ops into aligned rows.
        const rows = OpsToRows(ops);
        // Tally the row kinds.
        const counts = { added: 0, removed: 0, changed: 0, unchanged: 0 };
        // One tally per row.
        rows.forEach((row) => {
          // Count it.
          counts[row.Kind] += 1;
        });
        // Remember the result for the report and summary builders.
        lastResult = { Rows: rows, LeftLines: leftLines, RightLines: rightLines, Counts: counts };
        // Compose the stats sentence.
        const statsText = counts.added + " lines added, " + counts.removed + " removed, " + counts.changed + " changed, " + counts.unchanged + " unchanged";
        // Show it above the table.
        statsLine.textContent = statsText;
        // Announce it to assistive technology.
        liveSummary.textContent = "Comparison complete: " + statsText + ".";
        // Rebuild the table body.
        RenderRows(rows, leftLines, rightLines);
      }

      // Compose the plain-text diff report (header plus unified-style -/+ lines).
      function BuildReportText() {
        // The header block.
        const header = [
          "Floatam Diff Report",
          "Original: " + lastResult.LeftLines.length + " lines",
          "Revised: " + lastResult.RightLines.length + " lines",
          lastResult.Counts.added + " lines added, " + lastResult.Counts.removed + " removed, " + lastResult.Counts.changed + " changed, " + lastResult.Counts.unchanged + " unchanged",
          "",
          "--- Original",
          "+++ Revised"
        ];
        // The unified-style body lines.
        const body = [];
        // Walk the aligned rows.
        lastResult.Rows.forEach((row) => {
          // Unchanged lines are context (two leading spaces).
          if (row.Kind === "unchanged") {
            // The context line.
            body.push("  " + lastResult.LeftLines[row.LeftIndex]);
          } else if (row.Kind === "removed") {
            // The removal.
            body.push("- " + lastResult.LeftLines[row.LeftIndex]);
          } else if (row.Kind === "added") {
            // The addition.
            body.push("+ " + lastResult.RightLines[row.RightIndex]);
          } else {
            // A change renders as its removal line first.
            body.push("- " + lastResult.LeftLines[row.LeftIndex]);
            // A change renders as its addition line second.
            body.push("+ " + lastResult.RightLines[row.RightIndex]);
          }
        });
        // Compose the full report.
        return header.concat(["@@ " + body.length + " body lines @@", ""], body).join("\n") + "\n";
      }

      // The debounced live comparison (400ms after the last keystroke).
      const scheduleCompare = Floatam.Utils.Debounce(Compare, 400);

      // Wire both editors for live comparison.
      [leftSide.TextArea, rightSide.TextArea].forEach((textArea) => {
        // Wire the input.
        textArea.addEventListener("input", () => scheduleCompare());
      });

      // Wire the explicit compare button.
      compareButton.addEventListener("click", () => Compare());

      // Re-compare when an option flips: the first two options change the alignment itself, and
      // the word-level option changes the changed-row rendering, so the uniform re-compare keeps
      // the table always honest at the same cap-guarded cost.
      [ignoreTrailingBox, ignoreCaseBox, wordLevelBox].forEach((box) => {
        // Wire the change.
        box.addEventListener("change", () => Compare());
      });

      // Wire the report download.
      downloadReportButton.addEventListener("click", () => {
        // Compare first when nothing has run yet.
        if (!lastResult) {
          // Run it.
          Compare();
        }
        // Guard a refused or empty comparison (Compare already explained any refusal).
        if (!lastResult) {
          // Stop.
          return;
        }
        // Compose the report.
        const report = BuildReportText();
        // Package it.
        const blob = new Blob([report], { type: "text/plain;charset=utf-8" });
        // Download it.
        Floatam.Utils.DownloadBlob(blob, "DiffReport.txt");
        // Confirm.
        Floatam.Toasts.Show("Report downloaded", "Success", "DiffReport.txt");
      });

      // Wire the summary copy.
      copySummaryButton.addEventListener("click", async () => {
        // Compare first when nothing has run yet.
        if (!lastResult) {
          // Run it.
          Compare();
        }
        // Guard a refused or empty comparison (Compare already explained any refusal).
        if (!lastResult) {
          // Stop.
          return;
        }
        // Compose the summary.
        const summary = "Original: " + lastResult.LeftLines.length + " lines\nRevised: " + lastResult.RightLines.length + " lines\n" + lastResult.Counts.added + " lines added, " + lastResult.Counts.removed + " removed, " + lastResult.Counts.changed + " changed, " + lastResult.Counts.unchanged + " unchanged";
        // Copy it.
        const copied = await Floatam.Utils.CopyToClipboard(summary);
        // Report the real outcome.
        Floatam.Toasts.Show(copied ? "Summary copied" : "Copy blocked by the browser", copied ? "Success" : "Error");
      });

      // Run the initial comparison so the window opens with a live table.
      Compare();

      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Load the left side.
          { Label: "Load Left…", Icon: "Upload", Action: () => leftSide.LoadButton.click() },
          // Load the right side.
          { Label: "Load Right…", Icon: "Upload", Action: () => rightSide.LoadButton.click() },
          // A separator.
          { Kind: "Separator" },
          // The report download.
          { Label: "Download Diff Report", Icon: "Download", Action: () => downloadReportButton.click() }
        ] },
        // The Help menu.
        { Label: "Help", Items: [
          // About.
          { Label: "About Side-by-Side Diff", Icon: "Info", Action: () => Floatam.Toasts.Show("Side-by-Side Diff", "Info", "Aligned line-by-line comparison with additions, deletions and changes highlighted") }
        ] }
      ]);
    },
    // Close needs no cleanup: no Bus subscriptions or intervals are held, and the debounced
    // comparison only ever touches this window's own nodes.
    OnClose: function () {
    }
  };

  // Register the app.
  Floatam.RegisterApp(appDef);
})();
