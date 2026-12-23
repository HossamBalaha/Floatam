// MarkdownApp.js — the Markdown Studio: split-pane Markdown writing with a live rendered preview.
// The renderer is hand-written and escapes every raw < > & " ' before any rule runs, so nothing
// typed into the editor can ever reach the preview as live markup, and drafts persist between
// visits until they are explicitly cleared.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // Decide whether a link or image target is safe to emit: http, https, mailto, # fragments and
  // plain relative paths pass; every other scheme (javascript:, data:, vbscript:) is refused.
  function GuardUrl(rawUrl) {
    // Trim the raw target.
    const url = String(rawUrl || "").trim();
    // The explicitly allowed prefixes.
    if (/^https?:\/\//i.test(url) || /^mailto:/i.test(url) || url.charAt(0) === "#") {
      // Safe to emit.
      return url;
    }
    // A target with no scheme at all is a plain relative path, which cannot execute anything.
    if (url !== "" && !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(url)) {
      // Also safe.
      return url;
    }
    // Everything else is refused.
    return null;
  }

  // Build a unique, anchor-safe id for a heading text.
  function Slugify(headingText, usedIds) {
    // Lowercase, keep alphanumerics, collapse everything else into single hyphens.
    const base = headingText.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    // Fall back to a stable name when nothing survives the slug pass.
    const slug = base || "section";
    // The first use claims the plain slug.
    if (!Object.prototype.hasOwnProperty.call(usedIds, slug)) {
      // Claim it.
      usedIds[slug] = 1;
      // Hand it back.
      return slug;
    }
    // Advance the duplicate counter.
    usedIds[slug] += 1;
    // Suffix the duplicate.
    return slug + "-" + usedIds[slug];
  }

  // Apply the rich inline rules (images, links, bold, italic) to one already-escaped run.
  function RenderInlineRich(text) {
    // Start from the escaped text.
    let html = text;
    // Images run first so their brackets never feed the link rule.
    html = html.replace(/!\[([^\]]*)\]\(([^)]*)\)/g, (whole, altText, rawUrl) => {
      // Guard the target.
      const url = GuardUrl(rawUrl);
      // Refused targets render as a noted stub, never as an image.
      if (!url) {
        // The stub carries the refusal note.
        return "<span title=\"Image removed: only http, https, mailto and relative image targets are allowed\">" + (altText || "image") + "</span>";
      }
      // Emit the image.
      return "<img src=\"" + url + "\" alt=\"" + altText + "\">";
    });
    // Links run next.
    html = html.replace(/\[([^\]]+)\]\(([^)]*)\)/g, (whole, linkText, rawUrl) => {
      // Guard the target.
      const url = GuardUrl(rawUrl);
      // Refused targets render as plain text with the refusal note.
      if (!url) {
        // The noted stub.
        return "<span title=\"Link removed: only http, https, mailto and relative targets are allowed\">" + linkText + "</span>";
      }
      // External targets open in a new tab; fragment targets stay in-page.
      const externalAttrs = /^https?:\/\//i.test(url) ? " target=\"_blank\" rel=\"noopener noreferrer\"" : "";
      // Emit the anchor.
      return "<a href=\"" + url + "\"" + externalAttrs + ">" + linkText + "</a>";
    });
    // Bold runs before italic so ** is never read as two italics.
    html = html.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    // Italic catches the remaining single asterisks.
    html = html.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    // Hand back the html.
    return html;
  }

  // Apply every inline rule to one already-escaped run, keeping code spans verbatim.
  function RenderInline(text) {
    // The assembled html.
    let html = "";
    // The not-yet-consumed text.
    let rest = text;
    // Keep consuming until the run is exhausted.
    while (rest !== "") {
      // Find the next code span.
      const codeMatch = rest.match(/`([^`]+)`/);
      // No code span left: format the remainder and finish.
      if (!codeMatch) {
        // Format and append the tail.
        html += RenderInlineRich(rest);
        // Done.
        break;
      }
      // Format the plain text before the span.
      html += RenderInlineRich(rest.slice(0, codeMatch.index));
      // Emit the code span verbatim.
      html += "<code>" + codeMatch[1] + "</code>";
      // Continue after the span.
      rest = rest.slice(codeMatch.index + codeMatch[0].length);
    }
    // Hand back the html.
    return html;
  }

  // Split one already-escaped table line into cells (the border pipes are trimmed).
  function SplitTableRow(line) {
    // Trim the edges and drop the border pipes.
    const body = line.trim().replace(/^\|/, "").replace(/\|$/, "");
    // Split on the inner pipes.
    return body.split("|").map((cell) => cell.trim());
  }

  // Decide whether a line is a table's separator row (| --- | :---: | ...).
  function IsTableSeparator(line) {
    // Every cell must be a colon-dash alignment token.
    return SplitTableRow(line).every((cell) => /^:?-{3,}:?$/.test(cell));
  }

  // Decide whether a line starts a new block (everything a paragraph must stop for).
  function StartsBlock(line) {
    // Fences, headings, rules, quotes, list items and table rows all break paragraphs (the quote
    // marker is matched in its escaped entity form because escaping already happened).
    return /^\s*```/.test(line) || /^\s{0,3}#{1,6}\s/.test(line) || /^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line) || /^\s{0,3}&gt;/.test(line) || /^\s*([-*]|\d{1,9}[.)])\s/.test(line) || /^\s*\|/.test(line);
  }

  // Render one list item (with its single nesting level) as HTML.
  function RenderListItem(item, ordered) {
    // The item's own content.
    let itemHtml = "<li>" + RenderInline(item.Text);
    // Nested children render as one nested list.
    if (item.Children.length > 0) {
      // The nested tag matches the parent flavor.
      itemHtml += "<" + (ordered ? "ol" : "ul") + ">";
      // One nested item per child.
      item.Children.forEach((child) => {
        // Append it.
        itemHtml += "<li>" + RenderInline(child.Text) + "</li>";
      });
      // Close the nested list.
      itemHtml += "</" + (ordered ? "ol" : "ul") + ">";
    }
    // Close the item.
    itemHtml += "</li>";
    // Hand it back.
    return itemHtml;
  }

  // Render the block structure of already-escaped lines into an HTML fragment.
  function RenderBlocks(lines) {
    // The heading ids claimed so far (one namespace per document).
    const usedIds = {};
    // The emitted block parts.
    const parts = [];
    // The read cursor.
    let index = 0;
    // Walk the lines.
    while (index < lines.length) {
      // The current line.
      const line = lines[index];
      // Blank lines separate blocks and emit nothing.
      if (line.trim() === "") {
        // Skip it.
        index += 1;
        // Next block.
        continue;
      }
      // Fenced code blocks open with three backticks plus an optional language label.
      const fenceMatch = line.match(/^\s*```(.*)$/);
      // The fence branch.
      if (fenceMatch) {
        // The optional language label.
        const language = fenceMatch[1].trim();
        // The body lines.
        const bodyLines = [];
        // Advance past the opening fence.
        index += 1;
        // Collect until the closing fence (an unterminated fence still renders to the end).
        while (index < lines.length && !/^\s*```/.test(lines[index])) {
          // Take the body line.
          bodyLines.push(lines[index]);
          // Advance.
          index += 1;
        }
        // Consume the closing fence when present.
        if (index < lines.length) {
          // Step over it.
          index += 1;
        }
        // The language label renders as a small header line above the block.
        const labelHtml = language ? "<p><small>" + language + "</small></p>" : "";
        // Emit the fenced block (the body was escaped with the whole source).
        parts.push(labelHtml + "<pre><code>" + bodyLines.join("\n") + "</code></pre>");
        // Next block.
        continue;
      }
      // Headings are one to six hashes plus a space.
      const headingMatch = line.match(/^\s{0,3}(#{1,6})\s+(.*)$/);
      // The heading branch.
      if (headingMatch) {
        // The heading level.
        const level = headingMatch[1].length;
        // The heading text with any closing hashes trimmed.
        const headingText = headingMatch[2].replace(/\s+#+\s*$/, "").trim();
        // The anchor-safe id.
        const anchorId = Slugify(headingText, usedIds);
        // Emit the heading with its anchor.
        parts.push("<h" + level + " id=\"" + anchorId + "\">" + RenderInline(headingText) + "</h" + level + ">");
        // Advance.
        index += 1;
        // Next block.
        continue;
      }
      // Horizontal rules are three or more matching markers alone on the line.
      if (/^\s{0,3}(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) {
        // Emit the rule.
        parts.push("<hr>");
        // Advance.
        index += 1;
        // Next block.
        continue;
      }
      // Blockquotes collect a run of marked lines and re-render their inner blocks (the marker is
      // matched in its escaped entity form because escaping already happened).
      if (/^\s{0,3}&gt;/.test(line)) {
        // The quoted inner lines.
        const quoteLines = [];
        // Collect the run.
        while (index < lines.length && /^\s{0,3}&gt;/.test(lines[index])) {
          // Strip one quote marker and keep the rest.
          quoteLines.push(lines[index].replace(/^\s{0,3}&gt;\s?/, ""));
          // Advance.
          index += 1;
        }
        // Recurse over the inner blocks (the content is already escaped).
        parts.push("<blockquote>" + RenderBlocks(quoteLines) + "</blockquote>");
        // Next block.
        continue;
      }
      // Tables are a header row followed by a separator row.
      if (/^\s*\|/.test(line) && index + 1 < lines.length && IsTableSeparator(lines[index + 1])) {
        // The header cells.
        const headerCells = SplitTableRow(line);
        // The body rows.
        const bodyRows = [];
        // Advance past the header and the separator.
        index += 2;
        // Collect the run of table rows.
        while (index < lines.length && /^\s*\|/.test(lines[index])) {
          // Take the row cells.
          bodyRows.push(SplitTableRow(lines[index]));
          // Advance.
          index += 1;
        }
        // The header html.
        const headerHtml = "<tr>" + headerCells.map((cell) => "<th>" + RenderInline(cell) + "</th>").join("") + "</tr>";
        // The body html.
        const bodyHtml = bodyRows.map((row) => "<tr>" + row.map((cell) => "<td>" + RenderInline(cell) + "</td>").join("") + "</tr>").join("");
        // Emit the table.
        parts.push("<table><thead>" + headerHtml + "</thead><tbody>" + bodyHtml + "</tbody></table>");
        // Next block.
        continue;
      }
      // Lists are - or * bullets or numbered markers, with one nesting level by indentation.
      const listMatch = line.match(/^(\s*)([-*]|\d{1,9}[.)])\s+(.*)$/);
      // The list branch.
      if (listMatch) {
        // Ordered when the first marker character is a digit.
        const ordered = /\d/.test(listMatch[2].charAt(0));
        // The top-level items, each with optional nested children.
        const items = [];
        // Collect the run of list lines.
        while (index < lines.length) {
          // Test the line as a list item.
          const itemMatch = lines[index].match(/^(\s*)([-*]|\d{1,9}[.)])\s+(.*)$/);
          // The first non-list line ends the run.
          if (!itemMatch) {
            // Done collecting.
            break;
          }
          // Nested items are indented by two or more spaces (or a tab).
          const nested = /^[ ]{2,}/.test(itemMatch[1]) || /^\t/.test(itemMatch[1]);
          // The item record.
          const record = { Text: itemMatch[3], Children: [] };
          // Indented lines nest under the last top item; everything else starts a new top item.
          if (nested && items.length > 0) {
            // Nest it.
            items[items.length - 1].Children.push(record);
          } else {
            // Top level.
            items.push(record);
          }
          // Advance.
          index += 1;
        }
        // Render the items with their single nesting level.
        const listHtml = items.map((item) => RenderListItem(item, ordered)).join("");
        // Emit the list in the matching flavor.
        parts.push(ordered ? "<ol>" + listHtml + "</ol>" : "<ul>" + listHtml + "</ul>");
        // Next block.
        continue;
      }
      // Paragraphs collect the run of plain lines.
      const paragraphLines = [];
      // Collect until a blank line or a block start.
      while (index < lines.length && lines[index].trim() !== "" && !StartsBlock(lines[index])) {
        // Take the line.
        paragraphLines.push(lines[index]);
        // Advance.
        index += 1;
      }
      // Guard: a block-start line no earlier branch claimed (a lone table row, say) still renders
      // as a plain paragraph so the loop always advances.
      if (paragraphLines.length === 0) {
        // Take the line as-is.
        paragraphLines.push(line);
        // Advance past it.
        index += 1;
      }
      // Join the lines, turning each line's two-space ending into a hard break.
      let paragraphHtml = "";
      // Whether the previous line ended with the hard-break marker.
      let previousBreak = false;
      // One pass per collected line.
      paragraphLines.forEach((plainLine, lineIndex) => {
        // Detect this line's hard-break marker (two or more trailing spaces).
        const hardBreak = /\s{2,}$/.test(plainLine);
        // Render the line's inline content without its trailing spaces.
        const lineHtml = RenderInline(plainLine.replace(/\s+$/, ""));
        // The first line starts the paragraph.
        if (lineIndex === 0) {
          // Start it.
          paragraphHtml = lineHtml;
        } else if (previousBreak) {
          // The previous line's two spaces became a hard break.
          paragraphHtml += "<br>" + lineHtml;
        } else {
          // A soft newline (which HTML collapses to a space).
          paragraphHtml += "\n" + lineHtml;
        }
        // Remember this line's marker for the next pass.
        previousBreak = hardBreak;
      });
      // Emit the paragraph.
      parts.push("<p>" + paragraphHtml + "</p>");
    }
    // Hand back the joined blocks.
    return parts.join("");
  }

  // Render a Markdown source string into a safe HTML fragment.
  function RenderMarkdown(source) {
    // Escape every raw < > & " ' FIRST so no typed markup can ever reach the output live.
    const escaped = Floatam.Utils.EscapeHtml(source);
    // Split into lines for the block pass.
    const lines = escaped.split(/\r\n|\n|\r/);
    // Render and hand back the fragment.
    return RenderBlocks(lines);
  }

  // The per-tag inline styles stamped onto the live preview (the suite ships no Markdown stylesheet).
  const PreviewStyleTable = {
    // The top heading.
    H1: "margin:16px 0 10px;font-size:1.55em;line-height:1.25;font-weight:700;",
    // The second heading, underlined like a section title.
    H2: "margin:14px 0 8px;font-size:1.35em;line-height:1.3;font-weight:700;border-bottom:1px solid rgba(128,128,128,0.3);padding-bottom:4px;",
    // The third heading.
    H3: "margin:12px 0 6px;font-size:1.18em;line-height:1.3;font-weight:700;",
    // The fourth heading.
    H4: "margin:12px 0 6px;font-size:1.05em;font-weight:700;",
    // The fifth heading.
    H5: "margin:12px 0 6px;font-size:0.95em;font-weight:700;",
    // The sixth heading.
    H6: "margin:12px 0 6px;font-size:0.9em;font-weight:700;opacity:0.85;",
    // Paragraphs.
    P: "margin:8px 0;",
    // Unordered lists.
    UL: "margin:8px 0;padding-left:24px;",
    // Ordered lists.
    OL: "margin:8px 0;padding-left:24px;",
    // List items.
    LI: "margin:3px 0;",
    // Blockquotes.
    BLOCKQUOTE: "margin:10px 0;padding:6px 14px;border-left:4px solid rgba(128,128,128,0.45);opacity:0.9;",
    // Fenced code blocks.
    PRE: "margin:10px 0;padding:12px 14px;background:rgba(128,128,128,0.12);border:1px solid rgba(128,128,128,0.25);border-radius:8px;overflow-x:auto;font-family:ui-monospace,monospace;font-size:0.9em;line-height:1.5;",
    // Inline code chips.
    CODE: "padding:2px 5px;background:rgba(128,128,128,0.18);border-radius:4px;font-family:ui-monospace,monospace;font-size:0.9em;",
    // Tables.
    TABLE: "margin:10px 0;border-collapse:collapse;width:100%;",
    // Header cells.
    TH: "border:1px solid rgba(128,128,128,0.4);padding:6px 10px;text-align:left;",
    // Body cells.
    TD: "border:1px solid rgba(128,128,128,0.4);padding:6px 10px;vertical-align:top;",
    // Horizontal rules.
    HR: "border:none;border-top:1px solid rgba(128,128,128,0.4);margin:14px 0;",
    // Links.
    A: "color:inherit;text-decoration:underline;",
    // Images.
    IMG: "max-width:100%;border-radius:6px;",
    // The language labels above fenced blocks.
    SMALL: "opacity:0.65;font-family:ui-monospace,monospace;"
  };

  // Stamp the readable inline styles onto a freshly rendered preview tree.
  function StylePreviewNodes(root) {
    // One pass over every element the renderer emitted.
    Array.from(root.querySelectorAll("*")).forEach((node) => {
      // Look up this tag's style block.
      const styleText = PreviewStyleTable[node.tagName];
      // Apply it when one exists.
      if (styleText) {
        // Set the whole block at once.
        node.style.cssText = styleText;
      }
    });
    // Code spans inside pre blocks drop the chip look and inherit the block styling.
    Array.from(root.querySelectorAll("pre code")).forEach((node) => {
      // Clear the chip styles.
      node.style.cssText = "";
    });
  }

  // Wrap a rendered fragment in a full standalone HTML document with a minimal inline style.
  function BuildStandaloneHtml(fragment, titleText) {
    // Compose the document (the fragment itself was built from fully escaped text).
    return "<!DOCTYPE html>\n<html>\n<head>\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">\n<title>" + Floatam.Utils.EscapeHtml(titleText) + "</title>\n<style>\nbody { font-family: system-ui, sans-serif; max-width: 800px; margin: 0 auto; padding: 28px 20px; line-height: 1.6; color: #1f2937; background: #ffffff; }\nh1, h2 { border-bottom: 1px solid #e5e7eb; padding-bottom: 6px; }\ncode { font-family: ui-monospace, monospace; background: #f1f5f9; padding: 2px 5px; border-radius: 4px; font-size: 0.9em; }\npre { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; overflow-x: auto; }\npre code { background: none; padding: 0; }\nblockquote { border-left: 4px solid #cbd5e1; margin: 10px 0; padding: 4px 16px; color: #475569; }\ntable { border-collapse: collapse; margin: 12px 0; }\nth, td { border: 1px solid #d1d5db; padding: 6px 10px; text-align: left; }\nimg { max-width: 100%; }\nsmall { color: #6b7280; }\n</style>\n</head>\n<body>\n" + fragment + "\n</body>\n</html>";
  }

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "Markdown",
    // The window title.
    Title: "Markdown Studio",
    // The dock icon.
    Icon: "Book",
    // The blurb.
    Blurb: "Write Markdown with a live preview, split-pane editing and HTML export.",
    // The preferred geometry.
    Width: 1120,
    // The preferred height.
    Height: 760,
    // The single tool this window hosts.
    Tools: [
      { Id: "MarkdownStudio", Label: "Markdown Editor & Preview", Icon: "Book", Description: "Split-pane Markdown editing with a live rendered preview and export to HTML or Markdown." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // The clear-draft arm timer handle (the two-step confirm reverts after three seconds).
      let armTimer = null;

      // Build the toolbar row.
      const toolbarRow = document.createElement("div");
      // Mark it.
      toolbarRow.className = "OptionRow";
      // Attach it.
      content.appendChild(toolbarRow);

      // Build a small labeled toolbar button with a leading icon.
      function BuildToolbarButton(labelText, iconName) {
        // Create the button.
        const button = Floatam.Utils.El("button", "MiniButton");
        // Set the type.
        button.type = "button";
        // Insert the leading icon when one was requested.
        if (iconName) {
          // Insert it.
          button.appendChild(Floatam.Icons.Get(iconName, 13));
        }
        // Append the visible label.
        button.appendChild(document.createTextNode(labelText));
        // Hand it back.
        return button;
      }

      // The view-mode buttons.
      const viewButtons = [];
      // One button per view mode.
      [["Editor", "Editor Only"], ["Split", "Split"], ["Preview", "Preview Only"]].forEach((pair) => {
        // Build the button.
        const viewButton = document.createElement("button");
        // Mark it.
        viewButton.className = "MiniButton";
        // Set the type.
        viewButton.type = "button";
        // Remember the mode it switches to.
        viewButton.dataset.mode = pair[0];
        // Set the label.
        viewButton.textContent = pair[1];
        // Wire the switch.
        viewButton.addEventListener("click", () => ApplyViewMode(pair[0]));
        // Attach it.
        toolbarRow.appendChild(viewButton);
        // Track it for the pressed-state updates.
        viewButtons.push(viewButton);
      });

      // The live word/character/line counter.
      const countsLabel = document.createElement("span");
      // Keep it visually quiet.
      countsLabel.style.opacity = "0.75";
      // Attach it.
      toolbarRow.appendChild(countsLabel);

      // The file loader.
      const loadFileButton = BuildToolbarButton("Load File…", "Upload");
      // Attach it.
      toolbarRow.appendChild(loadFileButton);
      // The Markdown download.
      const downloadButton = BuildToolbarButton("Download .md", "Download");
      // Attach it.
      toolbarRow.appendChild(downloadButton);
      // The HTML export.
      const exportButton = BuildToolbarButton("Export HTML", "Code");
      // Attach it.
      toolbarRow.appendChild(exportButton);
      // The HTML fragment copy.
      const copyHtmlButton = BuildToolbarButton("Copy HTML", "Copy");
      // Attach it.
      toolbarRow.appendChild(copyHtmlButton);
      // The two-step draft clear (built by hand so its label node can be swapped without losing the icon).
      const clearDraftButton = document.createElement("button");
      // Mark it.
      clearDraftButton.className = "MiniButton";
      // Set the type.
      clearDraftButton.type = "button";
      // Insert the leading icon.
      clearDraftButton.appendChild(Floatam.Icons.Get("Trash", 13));
      // Build the swappable label node.
      const clearDraftLabel = document.createTextNode("Clear Draft");
      // Attach the label.
      clearDraftButton.appendChild(clearDraftLabel);
      // Attach the button.
      toolbarRow.appendChild(clearDraftButton);

      // Build the split-pane row.
      const splitRow = document.createElement("div");
      // Lay the two halves out side by side.
      splitRow.style.display = "flex";
      // Give the halves a little air.
      splitRow.style.gap = "12px";
      // Fill the window width.
      splitRow.style.width = "100%";
      // Attach it.
      content.appendChild(splitRow);

      // The editor half.
      const editorHalf = document.createElement("div");
      // Mark it.
      editorHalf.className = "AppSection";
      // Let it share the row evenly.
      editorHalf.style.flex = "1";
      // Never let its content force the pane wider.
      editorHalf.style.minWidth = "0";
      // Attach it.
      splitRow.appendChild(editorHalf);

      // The Markdown source editor.
      const sourceInput = document.createElement("textarea");
      // Mark it.
      sourceInput.className = "FindArea";
      // Make it monospace.
      sourceInput.style.fontFamily = "ui-monospace, monospace";
      // Fix the working height.
      sourceInput.style.height = "440px";
      // Fill the half.
      sourceInput.style.width = "100%";
      // Neutralize the padding math.
      sourceInput.style.boxSizing = "border-box";
      // Label it.
      sourceInput.setAttribute("aria-label", "Markdown source");
      // Seed the placeholder with a short sample.
      sourceInput.placeholder = "# Heading\n\nWrite **Markdown** here - *italic*, `code`, [links](https://example.com) and more.";
      // Attach it.
      editorHalf.appendChild(sourceInput);

      // The preview half.
      const previewHalf = document.createElement("div");
      // Mark it.
      previewHalf.className = "AppSection";
      // Share the row evenly.
      previewHalf.style.flex = "1";
      // Never let wide content force the pane wider.
      previewHalf.style.minWidth = "0";
      // Scroll long documents.
      previewHalf.style.overflowY = "auto";
      // Match the editor height.
      previewHalf.style.height = "440px";
      // Let assistive technology hear the refreshed preview.
      previewHalf.setAttribute("aria-live", "polite");
      // Attach it.
      splitRow.appendChild(previewHalf);

      // Refresh the live preview from the editor.
      function RefreshPreview() {
        // Render the current source.
        const fragment = RenderMarkdown(sourceInput.value);
        // Replace the preview content (the fragment is built from fully escaped text).
        previewHalf.innerHTML = fragment;
        // Stamp the readable inline styles onto the fresh nodes.
        StylePreviewNodes(previewHalf);
      }

      // Recompute the word/character/line counters.
      function RefreshCounts() {
        // The current text.
        const text = sourceInput.value;
        // Words are the non-empty whitespace-separated runs.
        const words = text.split(/\s+/).filter((word) => word !== "").length;
        // Characters are the raw code units.
        const characters = text.length;
        // Lines count the newline splits.
        const lineCount = text.split(/\r\n|\n|\r/).length;
        // Compose the label.
        countsLabel.textContent = words + " words - " + characters + " characters - " + lineCount + " lines";
      }

      // Persist the draft.
      function SaveDraft() {
        // Store the current text under the draft key.
        Floatam.Storage.Set("MarkdownDraft", sourceInput.value);
      }

      // Apply a view mode to the two halves and the button states.
      function ApplyViewMode(mode) {
        // Hide the editor half only in Preview mode.
        editorHalf.style.display = (mode === "Preview") ? "none" : "";
        // Hide the preview half only in Editor mode.
        previewHalf.style.display = (mode === "Editor") ? "none" : "";
        // Update every view button's pressed state and emphasis.
        viewButtons.forEach((button) => {
          // This button is pressed when its mode is active.
          const active = button.dataset.mode === mode;
          // Announce the state.
          button.setAttribute("aria-pressed", active ? "true" : "false");
          // Emphasize the active button.
          button.style.fontWeight = active ? "600" : "";
        });
      }

      // The debounced preview refresh (200ms after the last keystroke).
      const schedulePreview = Floatam.Utils.Debounce(RefreshPreview, 200);
      // The debounced counter refresh (150ms).
      const scheduleCounts = Floatam.Utils.Debounce(RefreshCounts, 150);
      // The debounced draft persistence (800ms).
      const scheduleSave = Floatam.Utils.Debounce(SaveDraft, 800);

      // Wire the editor input to all three debounced refreshes.
      sourceInput.addEventListener("input", () => {
        // Re-render the preview.
        schedulePreview();
        // Refresh the counters.
        scheduleCounts();
        // Persist the draft.
        scheduleSave();
      });

      // Wire the file loader.
      loadFileButton.addEventListener("click", async () => {
        // Pick one Markdown-ish file.
        const picked = await Floatam.FileBridge.PickFiles(".md,.markdown,.txt", false);
        // Guard the cancel.
        if (picked.length === 0) {
          // Nothing to do.
          return;
        }
        // Read it defensively so a decode failure surfaces instead of throwing.
        try {
          // Read the text.
          const text = await Floatam.Utils.ReadAsText(picked[0]);
          // Load it into the editor.
          sourceInput.value = text;
          // Refresh the preview and counters right away.
          RefreshPreview();
          // Refresh the counters.
          RefreshCounts();
          // Persist the loaded text as the new draft.
          Floatam.Storage.Set("MarkdownDraft", text);
          // Confirm.
          Floatam.Toasts.Show("File loaded", "Success", picked[0].name);
        } catch (readError) {
          // Explain the failure.
          Floatam.Toasts.Show("Could not read the file", "Error", String(readError.message || readError));
        }
      });

      // Wire the Markdown download.
      downloadButton.addEventListener("click", () => {
        // Guard the empty editor.
        if (sourceInput.value.trim() === "") {
          // Explain.
          Floatam.Toasts.Show("Nothing to download yet", "Error", "Write or load some Markdown first");
          // Stop.
          return;
        }
        // Package the source.
        const blob = new Blob([sourceInput.value], { type: "text/markdown;charset=utf-8" });
        // Download it.
        Floatam.Utils.DownloadBlob(blob, "MarkdownDocument.md");
        // Confirm.
        Floatam.Toasts.Show("Download started", "Success", "MarkdownDocument.md");
      });

      // Wire the HTML export.
      exportButton.addEventListener("click", () => {
        // Guard the empty editor.
        if (sourceInput.value.trim() === "") {
          // Explain.
          Floatam.Toasts.Show("Nothing to export yet", "Error", "Write or load some Markdown first");
          // Stop.
          return;
        }
        // Render the current source.
        const fragment = RenderMarkdown(sourceInput.value);
        // Wrap it in the standalone document.
        const html = BuildStandaloneHtml(fragment, "Markdown Export");
        // Package it.
        const blob = new Blob([html], { type: "text/html;charset=utf-8" });
        // Download it.
        Floatam.Utils.DownloadBlob(blob, "MarkdownDocument.html");
        // Confirm.
        Floatam.Toasts.Show("Export ready", "Success", "MarkdownDocument.html");
      });

      // Wire the HTML fragment copy.
      copyHtmlButton.addEventListener("click", async () => {
        // Guard the empty editor.
        if (sourceInput.value.trim() === "") {
          // Explain.
          Floatam.Toasts.Show("Nothing to copy yet", "Error", "Write or load some Markdown first");
          // Stop.
          return;
        }
        // Render the current fragment.
        const fragment = RenderMarkdown(sourceInput.value);
        // Copy it.
        const copied = await Floatam.Utils.CopyToClipboard(fragment);
        // Report the real outcome.
        Floatam.Toasts.Show(copied ? "HTML copied to clipboard" : "Copy blocked by the browser", copied ? "Success" : "Error");
      });

      // Wire the two-step draft clear (a confirm dialog is not part of this suite's style).
      clearDraftButton.addEventListener("click", () => {
        // The armed state clears on the second click.
        if (clearDraftButton.dataset.armed === "1") {
          // Stand down first so the timer cannot re-fire.
          clearDraftButton.dataset.armed = "0";
          // Cancel the pending revert timer.
          clearTimeout(armTimer);
          // Restore the label.
          clearDraftLabel.nodeValue = "Clear Draft";
          // Remove the stored draft.
          Floatam.Storage.Set("MarkdownDraft", "");
          // Empty the editor.
          sourceInput.value = "";
          // Refresh the preview and counters right away.
          RefreshPreview();
          // Refresh the counters.
          RefreshCounts();
          // Confirm.
          Floatam.Toasts.Show("Draft cleared", "Success");
          // Done.
          return;
        }
        // Arm the confirm state.
        clearDraftButton.dataset.armed = "1";
        // Show the confirm label.
        clearDraftLabel.nodeValue = "Confirm Clear";
        // Revert after three seconds when no second click lands.
        armTimer = setTimeout(() => {
          // Stand down.
          clearDraftButton.dataset.armed = "0";
          // Restore the label.
          clearDraftLabel.nodeValue = "Clear Draft";
        }, 3000);
      });

      // Restore a previous draft when one was persisted.
      const savedDraft = Floatam.Storage.Get("MarkdownDraft", "");
      // Only a non-empty string restores (and the toast fires exactly once, here at build time).
      if (typeof savedDraft === "string" && savedDraft !== "") {
        // Load it into the editor.
        sourceInput.value = savedDraft;
        // Tell the user once.
        Floatam.Toasts.Show("Draft restored", "Info", "The previous editing session was recovered");
      }

      // Render the initial preview.
      RefreshPreview();
      // Render the initial counters.
      RefreshCounts();
      // Start in the split view.
      ApplyViewMode("Split");

      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Load a file into the editor.
          { Label: "Load File…", Icon: "Upload", Action: () => loadFileButton.click() },
          // Download the Markdown source.
          { Label: "Download .md", Icon: "Download", Action: () => downloadButton.click() },
          // Export the rendered preview.
          { Label: "Export HTML", Icon: "Code", Action: () => exportButton.click() },
          // A separator.
          { Kind: "Separator" },
          // The two-step draft clear.
          { Label: "Clear Draft", Icon: "Trash", Action: () => clearDraftButton.click() }
        ] },
        // The Help menu.
        { Label: "Help", Items: [
          // About.
          { Label: "About Markdown Studio", Icon: "Info", Action: () => Floatam.Toasts.Show("Markdown Studio", "Info", "Split-pane Markdown editing with a live preview; drafts persist until cleared") }
        ] }
      ]);
    },
    // Close needs no cleanup: no Bus subscriptions or intervals are held, and the debounced
    // refreshers only ever touch this window's own nodes and the draft key.
    OnClose: function () {
    }
  };

  // Register the app.
  Floatam.RegisterApp(appDef);
})();
