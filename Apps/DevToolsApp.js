// DevToolsApp.js — the Developer Toolbox: six zero-dependency developer tools in one window.
// RegexLab explains and tests patterns live, DataConverter moves documents between JSON, YAML and
// TOML through honest subset parsers with a round-trip guard, CronLab parses cron into English and
// run times, UuidForge bulk-generates and validates UUIDs locally, SubnetCalc does IPv4 subnet math,
// and MerkleForge hashes the tray files into a Merkle tree it can later verify.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The close flag for this app's window: OnClose raises it so the chunked generator and hashing
  // loops stop instead of mutating a DOM tree that is already gone.
  let windowClosed = false;

  // The shared text encoder for Merkle parent hashes (the two child hex strings joined).
  const merkleEncoder = new TextEncoder();

  // The @-macro table for cron expressions.
  const cronMacros = { "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *" };

  // The short month names for cron.
  const cronMonthNames = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

  // The short weekday names for cron.
  const cronDowNames = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

  // The full month names for descriptions.
  const cronMonthFull = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  // The full weekday names for descriptions.
  const cronDowFull = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

  // The plain-English meanings of the common regex escapes.
  const regexEscapeMeanings = { d: "any digit 0-9", D: "any character that is not a digit", w: "any word character (letter, digit or underscore)", W: "any character that is not a word character", s: "any whitespace character", S: "any character that is not whitespace", b: "a word boundary (the position between a word character and anything else)", B: "a position that is not a word boundary", n: "a newline character", t: "a tab character", r: "a carriage return character" };

  // Truncate a string for an error message so it never runs away.
  function SnipForError(text) {
    // Cut at 60 characters and mark the cut.
    return text.length > 60 ? text.slice(0, 60) + "\u2026" : text;
  }

  // Convert a byte array into lowercase hexadecimal.
  function BytesToHex(bytes) {
    // Map every byte to two hex digits.
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  // Fill a byte array with cryptographically random values.
  function RandomBytes(count) {
    // Create the target buffer.
    const bytes = new Uint8Array(count);
    // Fill it through the platform RNG.
    crypto.getRandomValues(bytes);
    // Hand it back.
    return bytes;
  }

  // Pad a number to two digits.
  function Pad2(value) {
    // Left-pad with a zero.
    return String(value).padStart(2, "0");
  }

  // Create a table with real column headers inside a TableScroll wrapper.
  function BuildTable(headers) {
    // The scrolling wrapper.
    const scroll = Floatam.Utils.El("div", "TableScroll");
    // The table itself.
    const table = document.createElement("table");
    // The header row.
    const headRow = document.createElement("tr");
    // Add one scoped column header per label.
    headers.forEach((label) => {
      // The header cell.
      const headCell = document.createElement("th");
      // Announce it as a column header.
      headCell.setAttribute("scope", "col");
      // Set the label.
      headCell.textContent = label;
      // Attach it.
      headRow.appendChild(headCell);
    });
    // Attach the header row.
    table.appendChild(headRow);
    // Wrap the table.
    scroll.appendChild(table);
    // Return both pieces.
    return { Scroll: scroll, Table: table };
  }

  // Append a data row of plain-text cells to a table.
  function AddRow(table, cells) {
    // The row.
    const row = document.createElement("tr");
    // One cell per value.
    cells.forEach((cellValue) => {
      // The cell.
      const cell = document.createElement("td");
      // Set the text through textContent so nothing is ever parsed as markup.
      cell.textContent = String(cellValue);
      // Attach it.
      row.appendChild(cell);
    });
    // Attach the row.
    table.appendChild(row);
    // Return it for callers that want to adjust it.
    return row;
  }

  // Show an inline red error line inside a host.
  function ShowErrorLine(host, message) {
    // The error line.
    const line = Floatam.Utils.El("div", "", message);
    // Color it red inline.
    line.style.color = "red";
    // Attach it.
    host.appendChild(line);
    // Return it.
    return line;
  }

  // Add a small heading line to a host.
  function AddHeading(host, text) {
    // The heading.
    const heading = Floatam.Utils.El("h4", "", text);
    // Attach it.
    host.appendChild(heading);
    // Return it.
    return heading;
  }

  // ---------------------------------------------------------------------------
  // RegexLab helpers.
  // ---------------------------------------------------------------------------

  // Walk a regex source and explain each token in plain English; never throws.
  function ExplainRegex(source) {
    // Collect one line per recognized token.
    const lines = [];
    // The walking cursor.
    let i = 0;
    // The pending run of literal characters.
    let literal = "";

    // Push one token line.
    function PushLine(token, description) {
      // Token, em dash, meaning.
      lines.push(token + " \u2014 " + description);
    }

    // Flush the pending literal run.
    function FlushLiteral() {
      // Only describe non-empty runs.
      if (literal.length > 0) {
        // The run as literal text.
        PushLine(literal, "the literal text \"" + literal + "\"");
      }
      // Reset the run.
      literal = "";
    }

    // Push the head of a pending run and keep only its last character, so a quantifier binds to
    // that character exactly the way the engine binds it.
    function FlushBeforeQuantifier() {
      // Only split runs longer than one character.
      if (literal.length > 1) {
        // The run minus its last character.
        const head = literal.slice(0, literal.length - 1);
        // Describe the head.
        PushLine(head, "the literal text \"" + head + "\"");
        // Keep the last character pending.
        literal = literal.slice(-1);
      }
    }

    // Walk until the end of the source.
    while (i < source.length) {
      // The current character.
      const ch = source[i];
      // The next character when present.
      const next = i + 1 < source.length ? source[i + 1] : "";
      // Branch on the character.
      if (ch === "\\") {
        // Flush literals first so the order stays natural.
        FlushLiteral();
        // The escaped character.
        const escaped = next;
        // A known character class or control escape.
        if (regexEscapeMeanings[escaped] !== undefined && escaped !== "") {
          // Describe it.
          PushLine("\\" + escaped, regexEscapeMeanings[escaped]);
          // Consume both characters.
          i = i + 2;
          continue;
        }
        // A backreference.
        if (/^[1-9]$/.test(escaped)) {
          // Describe it.
          PushLine("\\" + escaped, "a backreference: the same text that capture group " + escaped + " matched");
          // Consume both characters.
          i = i + 2;
          continue;
        }
        // An escaped non-letter is a literal character.
        if (escaped !== "" && !/[A-Za-z]/.test(escaped)) {
          // Describe it.
          PushLine("\\" + escaped, "the literal character \"" + escaped + "\"");
          // Consume both characters.
          i = i + 2;
          continue;
        }
        // Anything else is stated honestly as unrecognized.
        PushLine("\\" + escaped, "unrecognized token (this explainer covers the common tokens; the engine may still give it meaning)");
        // Consume both characters.
        i = i + 2;
        continue;
      }
      // The any-character dot.
      if (ch === ".") {
        // Flush literals first.
        FlushLiteral();
        // Describe it.
        PushLine(".", "any single character (line breaks excluded unless the s flag is set)");
        // Move on.
        i = i + 1;
        continue;
      }
      // A character class.
      if (ch === "[") {
        // Flush literals first.
        FlushLiteral();
        // The scan cursor after the opening bracket.
        let j = i + 1;
        // A negated class.
        let negated = false;
        // Consume the caret.
        if (source[j] === "^") {
          // Mark it.
          negated = true;
          // Move past it.
          j = j + 1;
        }
        // The class body.
        let body = "";
        // Whether the class closed.
        let closed = false;
        // Scan to the closing bracket.
        while (j < source.length) {
          // The current class character.
          const classChar = source[j];
          // An escaped member consumes two characters.
          if (classChar === "\\" && j + 1 < source.length) {
            // Keep both.
            body = body + source.slice(j, j + 2);
            // Move past both.
            j = j + 2;
            continue;
          }
          // The closing bracket ends the class.
          if (classChar === "]") {
            // Mark it.
            closed = true;
            // Stop.
            break;
          }
          // Keep the member.
          body = body + classChar;
          // Move on.
          j = j + 1;
        }
        // An unclosed class is stated honestly.
        if (!closed) {
          // The honest line.
          PushLine(source.slice(i), "an unterminated character class (the closing ] is missing)");
          // Stop walking.
          break;
        }
        // Describe the whole class.
        PushLine(source.slice(i, j + 1), (negated ? "any character NOT in the set " : "any one character in the set ") + (body === "" ? "(empty)" : body));
        // Move past the class.
        i = j + 1;
        continue;
      }
      // A group opening.
      if (ch === "(") {
        // Flush literals first.
        FlushLiteral();
        // The special (? forms.
        if (next === "?") {
          // A non-capturing group.
          if (source[i + 2] === ":") {
            // Describe it.
            PushLine("(?:", "a non-capturing group (grouping without remembering)");
            // Consume the intro.
            i = i + 3;
            continue;
          }
          // A named group: (?<name>.
          if (source[i + 2] === "<" && source[i + 3] !== "=" && source[i + 3] !== "!") {
            // The name cursor.
            let k = i + 3;
            // The name.
            let name = "";
            // Read to the closing angle.
            while (k < source.length && source[k] !== ">") {
              // Keep the character.
              name = name + source[k];
              // Move on.
              k = k + 1;
            }
            // Describe it.
            PushLine("(?<" + name + ">", "a capturing group named \"" + name + "\"");
            // Move past the intro.
            i = k + 1;
            continue;
          }
          // Lookarounds and other (? forms are stated honestly as unrecognized.
          PushLine(source.slice(i, i + 3), "unrecognized group construct (lookarounds and other (? forms are beyond this explainer)");
          // Move past the intro.
          i = i + 3;
          continue;
        }
        // A plain capturing group.
        PushLine("(", "an opening capturing group (the enclosed pattern is remembered for reuse)");
        // Move on.
        i = i + 1;
        continue;
      }
      // A group closing.
      if (ch === ")") {
        // Flush literals first.
        FlushLiteral();
        // Describe it.
        PushLine(")", "closes the most recently opened group");
        // Move on.
        i = i + 1;
        continue;
      }
      // The one-or-more and zero-or-more quantifiers.
      if (ch === "+" || ch === "*") {
        // Bind the quantifier to the last pending literal character.
        FlushBeforeQuantifier();
        // Flush the run.
        FlushLiteral();
        // The base meaning.
        const base = ch === "+" ? "one or more" : "zero or more";
        // A lazy marker follows.
        if (next === "?") {
          // The lazy line.
          PushLine(ch + "?", base + " of the previous token, as few as possible (lazy)");
          // Consume both characters.
          i = i + 2;
        } else {
          // The greedy line.
          PushLine(ch, base + " of the previous token (greedy)");
          // Move on.
          i = i + 1;
        }
        continue;
      }
      // The optional quantifier.
      if (ch === "?") {
        // Bind the quantifier to the last pending literal character.
        FlushBeforeQuantifier();
        // Flush the run.
        FlushLiteral();
        // A lazy marker follows.
        if (next === "?") {
          // The lazy line.
          PushLine("??", "the previous token is optional, as few as possible (lazy)");
          // Consume both characters.
          i = i + 2;
        } else {
          // The greedy line.
          PushLine("?", "the previous token is optional (0 or 1 time, greedy)");
          // Move on.
          i = i + 1;
        }
        continue;
      }
      // A brace opens a counted quantifier or is a literal brace.
      if (ch === "{") {
        // Try the quantifier forms first.
        const quant = /^\{([0-9]+)(,?)([0-9]*)\}/.exec(source.slice(i));
        // A quantifier only when the form closes on this run.
        if (quant) {
          // Bind the quantifier to the last pending literal character.
          FlushBeforeQuantifier();
          // Flush the run.
          FlushLiteral();
          // The bounds.
          const atLeast = quant[1];
          // The upper bound when present.
          const atMost = quant[3];
          // The shape text.
          let shape;
          // Pick the honest shape.
          if (quant[2] === "," && atMost === "") {
            // An open range.
            shape = "at least " + atLeast + " times";
          } else if (quant[2] === ",") {
            // A bounded range.
            shape = "between " + atLeast + " and " + atMost + " times";
          } else {
            // An exact count.
            shape = "exactly " + atLeast + " times";
          }
          // The greedy line.
          PushLine(quant[0], shape + " (greedy)");
          // Advance past the brace form.
          i = i + quant[0].length;
          // A lazy marker follows.
          if (source[i] === "?") {
            // Rewrite the line as lazy.
            lines[lines.length - 1] = quant[0] + " \u2014 " + shape + ", as few as possible (lazy)";
            // Consume it.
            i = i + 1;
          }
          continue;
        }
        // A literal brace joins the run.
        literal = literal + "{";
        // Move on.
        i = i + 1;
        continue;
      }
      // The start anchor.
      if (ch === "^") {
        // Flush literals first.
        FlushLiteral();
        // Describe it.
        PushLine("^", "the start of the text (or of any line with the m flag)");
        // Move on.
        i = i + 1;
        continue;
      }
      // The end anchor.
      if (ch === "$") {
        // Flush literals first.
        FlushLiteral();
        // Describe it.
        PushLine("$", "the end of the text (or of any line with the m flag)");
        // Move on.
        i = i + 1;
        continue;
      }
      // Alternation.
      if (ch === "|") {
        // Flush literals first.
        FlushLiteral();
        // Describe it.
        PushLine("|", "alternation: the pattern can also match what follows");
        // Move on.
        i = i + 1;
        continue;
      }
      // Anything else joins the literal run.
      literal = literal + ch;
      // Move on.
      i = i + 1;
    }
    // Flush the trailing run.
    FlushLiteral();
    // An empty pattern is stated honestly.
    if (lines.length === 0) {
      // The honest line.
      lines.push("(empty pattern) \u2014 the pattern matches at every position");
    }
    // Hand the lines back.
    return lines;
  }

  // Build the highlighted preview HTML from the text and the collected matches; every piece of
  // user text is escaped before it enters the markup.
  function BuildHighlightHtml(text, matches) {
    // The output parts.
    const parts = [];
    // The cursor through the text.
    let cursor = 0;
    // Walk the matches in order.
    matches.forEach((match) => {
      // Defensive: skip overlaps the engine never produces.
      if (match.Index < cursor) {
        // Skip it.
        return;
      }
      // The gap before the match.
      parts.push(Floatam.Utils.EscapeHtml(text.slice(cursor, match.Index)));
      // The highlighted match.
      parts.push("<mark>" + Floatam.Utils.EscapeHtml(match.Text) + "</mark>");
      // Advance past the match (zero-length matches advance by one).
      cursor = match.Index + Math.max(1, match.Text.length);
    });
    // The tail after the last match.
    parts.push(Floatam.Utils.EscapeHtml(text.slice(cursor)));
    // Join the parts.
    return parts.join("");
  }

  // Describe the capture groups of one match for the table.
  function DescribeGroups(match) {
    // The parts.
    const parts = [];
    // Numbered groups run from 1 to length - 1.
    const total = match.Groups.length;
    // Walk them.
    for (let gi = 1; gi < total; gi = gi + 1) {
      // The group value.
      const value = match.Groups[gi];
      // Describe it.
      parts.push("G" + gi + ": " + (value === undefined ? "(no text)" : "\"" + value + "\""));
    }
    // Named groups when the engine produced them.
    if (match.Groups.groups) {
      // Walk the names in a stable order.
      Object.keys(match.Groups.groups).forEach((name) => {
        // The named value.
        const value = match.Groups.groups[name];
        // Describe it.
        parts.push("\"" + name + "\": " + (value === undefined ? "(no text)" : "\"" + value + "\""));
      });
    }
    // The honest empty note.
    return parts.length > 0 ? parts.join("; ") : "(no capture groups)";
  }

  // ---------------------------------------------------------------------------
  // DataConverter helpers: the YAML subset parser and emitter.
  // ---------------------------------------------------------------------------

  // Parse a document in the supported YAML subset; throws honest errors that name the line.
  // The YAML anchor table (reset per parse; the anchor/alias support the 0.2.0 update added).
  let yamlAnchorTable = {};

  // Reset the anchor table at the start of every parse (anchors never leak between documents).
  function ResetYamlAnchors() {
    // Reset it.
    yamlAnchorTable = {};
  }

  // Match an anchor declaration at the head of a value text: &name rest.
  function MatchYamlAnchor(valueText) {
    // The match.
    const match = valueText.match(/^&([A-Za-z0-9_-]+)(?:\s+(.*))?$/);
    // The verdict.
    return match ? { Name: match[1], Rest: match[2] || "" } : null;
  }

  // Match an alias reference: *name.
  function MatchYamlAlias(valueText) {
    // The match.
    const match = valueText.match(/^\*([A-Za-z0-9_-]+)\s*$/);
    // The verdict.
    return match ? { Name: match[1] } : null;
  }

  // Resolve an alias with the honest unknown-alias error naming the line.
  function ResolveYamlAlias(name, number) {
    // The lookup.
    if (!Object.prototype.hasOwnProperty.call(yamlAnchorTable, name)) {
      // The honest error.
      throw new Error("YAML line " + number + ": unknown alias *" + name + " (define it with &" + name + " earlier in the document)");
    }
    // The value.
    return yamlAnchorTable[name];
  }

  function ParseYamlSubset(text) {
    // Reset the anchor table (anchors never leak between parses).
    ResetYamlAnchors();
    // Split into physical lines.
    const rawLines = String(text).split(/\r?\n/);
    // The kept lines with their numbers, indents and contents.
    const lines = [];
    // Walk the physical lines.
    rawLines.forEach((raw, index) => {
      // The human line number.
      const number = index + 1;
      // Refuse tab indentation honestly.
      if (/^ *\t/.test(raw)) {
        // Name the line.
        throw new Error("YAML line " + number + ": tab indentation is not supported (use spaces)");
      }
      // The trimmed text.
      const trimmed = raw.trim();
      // Refuse multi-document markers honestly.
      if (trimmed === "---" || trimmed === "..." || trimmed.startsWith("--- ") || trimmed.startsWith("... ")) {
        // Name the line.
        throw new Error("YAML line " + number + ": multi-document markers (---) are not supported; convert one document at a time");
      }
      // Skip blank lines and whole-line comments.
      if (trimmed === "" || trimmed.startsWith("#")) {
        // Drop the line.
        return;
      }
      // The indent width in spaces.
      const indent = raw.length - raw.replace(/^ */, "").length;
      // Keep the line.
      lines.push({ Number: number, Indent: indent, Content: trimmed });
    });
    // An empty document is a null document.
    if (lines.length === 0) {
      // Null it honestly.
      return null;
    }
    // A single line that is not a mapping entry is a bare scalar document.
    if (lines.length === 1 && !LooksLikeYamlEntry(lines[0].Content)) {
      // Parse it as one scalar.
      return ParseYamlScalar(lines[0].Content, lines[0].Number);
    }
    // Parse the top block.
    const parsed = ParseYamlBlock(lines, 0, lines[0].Indent);
    // Refuse leftover lines honestly (indentation that fits nowhere).
    if (parsed.Next < lines.length) {
      // Name the line.
      throw new Error("YAML line " + lines[parsed.Next].Number + ": this line's indentation does not fit the document structure");
    }
    // Hand the value back.
    return parsed.Value;
  }

  // Parse one node that starts at lines[start] with the given indent.
  function ParseYamlBlock(lines, start, indent) {
    // The first line decides the shape.
    const first = lines[start].Content;
    // A list item starts with a dash.
    if (first === "-" || first.startsWith("- ")) {
      // Parse as a list.
      return ParseYamlList(lines, start, indent);
    }
    // Otherwise a mapping.
    return ParseYamlMap(lines, start, indent);
  }

  // Parse a list whose items sit at the given indent.
  function ParseYamlList(lines, start, indent) {
    // The collected items.
    const items = [];
    // The walking index.
    let i = start;
    // Consume consecutive items at exactly this indent.
    while (i < lines.length && lines[i].Indent === indent && (lines[i].Content === "-" || lines[i].Content.startsWith("- "))) {
      // The current line.
      const line = lines[i];
      // The text after the dash.
      const rest = line.Content === "-" ? "" : line.Content.slice(2).trim();
      // An empty dash: the item is the deeper block below, or null (an anchored dash too).
      const dashAnchor = rest === "" ? null : MatchYamlAnchor(rest);
      // The anchored empty dash ("-" after the token) or the plain one.
      if (rest === "" || (dashAnchor && dashAnchor.Rest === "")) {
        // A deeper block follows.
        if (i + 1 < lines.length && lines[i + 1].Indent > indent) {
          // Parse it as the item.
          const parsed = ParseYamlBlock(lines, i + 1, lines[i + 1].Indent);
          // Keep the value.
          items.push(parsed.Value);
          // The anchor records the nested item.
          if (dashAnchor) { yamlAnchorTable[dashAnchor.Name] = parsed.Value; }
          // Continue after it.
          i = parsed.Next;
        } else {
          // Nothing deeper: a null item.
          items.push(null);
          // The anchor records the null.
          if (dashAnchor) { yamlAnchorTable[dashAnchor.Name] = null; }
          // Move on.
          i = i + 1;
        }
        continue;
      }
      // THE ALIAS PATH: "- *name" resolves against the table.
      const listAlias = MatchYamlAlias(StripYamlComment(rest).trim());
      // The branch.
      if (listAlias) {
        // The anchored value.
        items.push(ResolveYamlAlias(listAlias.Name, line.Number));
        // Move on.
        i = i + 1;
        continue;
      }
      // THE ANCHOR PATH: "- &name value" strips the token and records the scalar.
      const listAnchor = MatchYamlAnchor(StripYamlComment(rest).trim());
      // Refuse unsupported value forms honestly (the anchored remainder).
      RejectUnsupportedYamlValue(listAnchor ? listAnchor.Rest : rest, line.Number);
      // Strip trailing comments.
      const clean = StripYamlComment(listAnchor ? listAnchor.Rest : rest);
      // A mapping entry starts a map item.
      if (LooksLikeYamlEntry(clean)) {
        // Rewrite the line in place as a map line at the deeper item indent.
        lines[i] = { Number: line.Number, Indent: indent + 2, Content: clean };
        // Parse the map that starts with this line.
        const parsed = ParseYamlMap(lines, i, indent + 2);
        // Keep the value.
        items.push(parsed.Value);
        // Continue after it.
        i = parsed.Next;
        continue;
      }
      // A plain scalar item.
      const scalarItem = ParseYamlScalar(clean, line.Number);
      // The item lands.
      items.push(scalarItem);
      // The anchor records the scalar item.
      if (listAnchor) { yamlAnchorTable[listAnchor.Name] = scalarItem; }
      // Move on.
      i = i + 1;
      // Refuse unexpected deeper lines after a scalar item honestly.
      if (i < lines.length && lines[i].Indent > indent) {
        // Name the line.
        throw new Error("YAML line " + lines[i].Number + ": unexpected indentation after a scalar list item");
      }
    }
    // Hand the list and the next index back.
    return { Value: items, Next: i };
  }

  // Parse a mapping whose entries sit at the given indent.
  function ParseYamlMap(lines, start, indent) {
    // The collected pairs.
    const map = {};
    // The walking index.
    let i = start;
    // Consume consecutive entries at exactly this indent.
    while (i < lines.length && lines[i].Indent === indent) {
      // The current line.
      const line = lines[i];
      // Refuse unsupported forms at the line level honestly.
      RejectUnsupportedYamlValue(line.Content, line.Number);
      // Split into key text and value text.
      const split = SplitYamlEntry(line.Content);
      // A line without a colon is not a mapping entry.
      if (!split) {
        // Name the line.
        throw new Error("YAML line " + line.Number + ": expected a \"key: value\" mapping entry, got: " + SnipForError(line.Content));
      }
      // The unquoted key.
      const key = UnquoteYamlKey(split.KeyText);
      // The value text without its comment.
      const valueText = StripYamlComment(split.ValueText).trim();
      // THE ALIAS PATH: *name resolves against the anchor table (the merge key merges).
      const aliasMatch = MatchYamlAlias(valueText);
      // The branch.
      if (aliasMatch) {
        // The anchored value.
        const aliased = ResolveYamlAlias(aliasMatch.Name, line.Number);
        // The merge key folds an anchored map into this map (existing keys win).
        if (key === "<<") {
          // The type guard.
          if (aliased === null || typeof aliased !== "object" || Array.isArray(aliased)) {
            // The honest error.
            throw new Error("YAML line " + line.Number + ": the merge key << requires an anchored mapping, *" + aliasMatch.Name + " is not one");
          }
          // Merge (the existing keys win - the YAML contract).
          Object.keys(aliased).forEach((mergeKey) => {
            // The guard.
            if (!Object.prototype.hasOwnProperty.call(map, mergeKey)) {
              // Copy.
              map[mergeKey] = aliased[mergeKey];
            }
          });
        } else {
          // The plain alias assignment.
          map[key] = aliased;
        }
        // Move on.
        i = i + 1;
        continue;
      }
      // THE ANCHOR PATH: &name value (or &name alone over a deeper block).
      const anchorMatch = MatchYamlAnchor(valueText);
      // The effective value text (the anchor token stripped).
      const effectiveText = anchorMatch ? anchorMatch.Rest : valueText;
      // The anchor's landing name (null when no anchor rides this value).
      const pendingAnchorName = anchorMatch ? anchorMatch.Name : null;
      // An empty value: the deeper block below, or null.
      if (effectiveText === "") {
        // A deeper block follows.
        if (i + 1 < lines.length && lines[i + 1].Indent > indent) {
          // Parse the deeper block as the value.
          const parsed = ParseYamlBlock(lines, i + 1, lines[i + 1].Indent);
          // Store it.
          map[key] = parsed.Value;
          // The anchor records the nested value.
          if (pendingAnchorName) { yamlAnchorTable[pendingAnchorName] = parsed.Value; }
          // Continue after it.
          i = parsed.Next;
        } else {
          // Nothing deeper: an explicit null.
          map[key] = null;
          // The anchor records the null.
          if (pendingAnchorName) { yamlAnchorTable[pendingAnchorName] = null; }
          // Move on.
          i = i + 1;
        }
        continue;
      }
      // Refuse unsupported value forms honestly.
      RejectUnsupportedYamlValue(effectiveText, line.Number);
      // A plain inline scalar.
      map[key] = ParseYamlScalar(effectiveText, line.Number);
      // The anchor records the scalar.
      if (pendingAnchorName) { yamlAnchorTable[pendingAnchorName] = map[key]; }
      // Move on.
      i = i + 1;
    }
    // Hand the map and the next index back.
    return { Value: map, Next: i };
  }

  // Reject the YAML forms this subset parser does not support, naming the line.
  function RejectUnsupportedYamlValue(text, number) {
    // The empty flow list and map are the only supported flow forms.
    if (text === "[]" || text === "{}") {
      // Allow them.
      return;
    }
    // A flow mapping.
    if (text.startsWith("{")) {
      // Refuse it honestly.
      throw new Error("YAML line " + number + ": flow mappings { ... } are not supported; use block style");
    }
    // A flow sequence.
    if (text.startsWith("[")) {
      // Refuse it honestly.
      throw new Error("YAML line " + number + ": flow sequences [ ... ] are not supported; use one \"- item\" per line");
    }
    // A malformed anchor (a bare & with no name).
    if (text === "&" || text.startsWith("& ")) {
      // Refuse it honestly.
      throw new Error("YAML line " + number + ": the anchor carries no name (write &name)");
    }
    // A malformed alias (a bare * with no name).
    if (text === "*" || text.startsWith("* ")) {
      // Refuse it honestly.
      throw new Error("YAML line " + number + ": the alias carries no name (write *name)");
    }
    // A block scalar.
    if (text.startsWith("|") || text.startsWith(">")) {
      // Refuse it honestly.
      throw new Error("YAML line " + number + ": block scalars (| and >) are not supported; keep the string on one line or quote it");
    }
    // A tag.
    if (text.startsWith("!")) {
      // Refuse it honestly.
      throw new Error("YAML line " + number + ": tags (!) are not supported by this subset parser");
    }
  }

  // Report whether a text looks like a mapping entry.
  function LooksLikeYamlEntry(text) {
    // Delegate to the splitter.
    return SplitYamlEntry(text) !== null;
  }

  // Split a mapping line into key text and value text at the first unquoted colon.
  function SplitYamlEntry(content) {
    // The single-quote state.
    let inSingle = false;
    // The double-quote state.
    let inDouble = false;
    // The cursor.
    let i = 0;
    // Walk the text.
    while (i < content.length) {
      // The current character.
      const ch = content[i];
      // Handle single quotes (a doubled quote inside is an escaped quote).
      if (ch === "'" && !inDouble) {
        // An escaped quote inside single quotes.
        if (inSingle && content[i + 1] === "'") {
          // Skip both characters.
          i = i + 2;
          continue;
        }
        // Toggle the state.
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle) {
        // An escaped quote stays inside the double-quoted run.
        if (inDouble && content[i - 1] === "\\") {
          // Stay inside.
        } else {
          // Toggle the state.
          inDouble = !inDouble;
        }
      } else if (ch === ":" && !inSingle && !inDouble) {
        // A colon ends the key when followed by a space or the end.
        if (i + 1 >= content.length || content[i + 1] === " ") {
          // Return both halves.
          return { KeyText: content.slice(0, i).trim(), ValueText: content.slice(i + 1).trim() };
        }
      }
      // Move on.
      i = i + 1;
    }
    // No mapping colon found.
    return null;
  }

  // Unquote a YAML key (or leave it bare).
  function UnquoteYamlKey(keyText) {
    // A double-quoted key.
    if (keyText.length >= 2 && keyText.startsWith('"') && keyText.endsWith('"')) {
      // Unescape the doubles.
      return UnescapeYamlDouble(keyText.slice(1, -1));
    }
    // A single-quoted key (a doubled quote becomes one).
    if (keyText.length >= 2 && keyText.startsWith("'") && keyText.endsWith("'")) {
      // Collapse the doubles.
      return keyText.slice(1, -1).replace(/''/g, "'");
    }
    // Bare.
    return keyText;
  }

  // Strip a trailing comment that starts outside quotes.
  function StripYamlComment(text) {
    // The single-quote state.
    let inSingle = false;
    // The double-quote state.
    let inDouble = false;
    // The cursor.
    let i = 0;
    // Walk the text.
    while (i < text.length) {
      // The current character.
      const ch = text[i];
      // Handle single quotes (a doubled quote inside is an escaped quote).
      if (ch === "'" && !inDouble) {
        // An escaped quote inside single quotes.
        if (inSingle && text[i + 1] === "'") {
          // Skip both characters.
          i = i + 2;
          continue;
        }
        // Toggle the state.
        inSingle = !inSingle;
      } else if (ch === '"' && !inSingle) {
        // An escaped quote stays inside the double-quoted run.
        if (inDouble && text[i - 1] === "\\") {
          // Stay inside.
        } else {
          // Toggle the state.
          inDouble = !inDouble;
        }
      } else if (ch === "#" && !inSingle && !inDouble) {
        // A hash outside quotes starts a comment at the start or after whitespace.
        if (i === 0 || text[i - 1] === " " || text[i - 1] === "\t") {
          // Cut here.
          return text.slice(0, i).trim();
        }
      }
      // Move on.
      i = i + 1;
    }
    // No comment found.
    return text.trim();
  }

  // Parse one inline scalar value.
  function ParseYamlScalar(text, number) {
    // The supported empty flow forms.
    if (text === "[]") {
      // An empty list.
      return [];
    }
    // The empty flow map form.
    if (text === "{}") {
      // An empty map.
      return {};
    }
    // A double-quoted string.
    if (text.startsWith('"')) {
      // It must terminate on this line.
      if (text.length < 2 || !text.endsWith('"')) {
        // Refuse it honestly.
        throw new Error("YAML line " + number + ": an unterminated double-quoted string");
      }
      // The inner text.
      const inner = text.slice(1, -1);
      // Walk it: an unescaped quote would close early.
      let scan = 0;
      // Scan for an early close.
      while (scan < inner.length) {
        // An escape consumes the next character.
        if (inner[scan] === "\\") {
          // Skip both characters.
          scan = scan + 2;
          continue;
        }
        // An unescaped quote closes early.
        if (inner[scan] === '"') {
          // Refuse it honestly.
          throw new Error("YAML line " + number + ": unexpected text after the double-quoted string");
        }
        // Move on.
        scan = scan + 1;
      }
      // Unescape and return.
      return UnescapeYamlDouble(inner);
    }
    // A single-quoted string.
    if (text.startsWith("'")) {
      // It must terminate on this line.
      if (text.length < 2 || !text.endsWith("'")) {
        // Refuse it honestly.
        throw new Error("YAML line " + number + ": an unterminated single-quoted string");
      }
      // The inner text.
      const inner = text.slice(1, -1);
      // Walk it: an unescaped quote would close early.
      let scan = 0;
      // Scan for an early close.
      while (scan < inner.length) {
        // The current character.
        const scanChar = inner[scan];
        // A quote inside.
        if (scanChar === "'") {
          // Doubled means escaped.
          if (inner[scan + 1] === "'") {
            // Skip both characters.
            scan = scan + 2;
            continue;
          }
          // Refuse it honestly.
          throw new Error("YAML line " + number + ": unexpected text after the single-quoted string");
        }
        // Move on.
        scan = scan + 1;
      }
      // Collapse the doubles.
      return inner.replace(/''/g, "'");
    }
    // The null spellings.
    if (text === "null" || text === "~" || text === "Null" || text === "NULL") {
      // Null.
      return null;
    }
    // The boolean spellings.
    if (text === "true" || text === "True" || text === "TRUE") {
      // True.
      return true;
    }
    // The false spellings.
    if (text === "false" || text === "False" || text === "FALSE") {
      // False.
      return false;
    }
    // An integer.
    if (/^[+-]?[0-9]+$/.test(text)) {
      // Parse it.
      return parseInt(text, 10);
    }
    // A float (a dot or an exponent must be present).
    if (/^[+-]?([0-9]+\.[0-9]*|\.[0-9]+|[0-9]+)([eE][+-]?[0-9]+)?$/.test(text) && /[.eE]/.test(text)) {
      // Parse it.
      return parseFloat(text);
    }
    // The core-schema special numbers.
    if (text === ".inf") {
      // Infinity.
      return Infinity;
    }
    // Negative infinity.
    if (text === "-.inf") {
      // Negative infinity.
      return -Infinity;
    }
    // Not a number.
    if (text === ".nan") {
      // Not a number.
      return NaN;
    }
    // Everything else is a plain string.
    return text;
  }

  // Unescape the escape sequences of a double-quoted YAML string.
  function UnescapeYamlDouble(inner) {
    // The output.
    let out = "";
    // The cursor.
    let i = 0;
    // Walk the inner text.
    while (i < inner.length) {
      // The current character.
      const ch = inner[i];
      // An escape starts with a backslash.
      if (ch === "\\" && i + 1 < inner.length) {
        // The escaped character.
        const esc = inner[i + 1];
        // The simple escapes.
        if (esc === "n" || esc === "t" || esc === "r" || esc === "\\" || esc === '"' || esc === "0") {
          // Map them.
          const mapped = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', "0": "\u0000" }[esc];
          // Append it.
          out = out + mapped;
          // Consume both characters.
          i = i + 2;
          continue;
        }
        // A unicode escape takes four hex digits.
        if (esc === "u") {
          // The hex digits.
          const hex = inner.slice(i + 2, i + 6);
          // Parse them when well formed.
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            // Append the character.
            out = out + String.fromCharCode(parseInt(hex, 16));
            // Consume the whole escape.
            i = i + 6;
            continue;
          }
        }
        // An unknown escape keeps both characters honestly.
        out = out + ch + esc;
        // Consume both characters.
        i = i + 2;
        continue;
      }
      // A plain character.
      out = out + ch;
      // Move on.
      i = i + 1;
    }
    // Hand it back.
    return out;
  }

  // Emit a value as a YAML document in the supported subset.
  function EmitYaml(value) {
    // The root must be a block.
    if (value === null || typeof value !== "object") {
      // Refuse honestly.
      throw new Error("YAML output: the root value must be a mapping or a list (a bare scalar root is not supported)");
    }
    // Emit the node.
    const lines = Array.isArray(value) ? EmitYamlList(value, 0) : EmitYamlMap(value, 0);
    // Join with a trailing newline.
    return lines.join("\n") + "\n";
  }

  // Emit a mapping at the given indent.
  function EmitYamlMap(map, indent) {
    // The output lines.
    const lines = [];
    // The prefix for this depth.
    const pad = " ".repeat(indent);
    // Sort the keys for a deterministic document.
    Object.keys(map).sort().forEach((key) => {
      // The value.
      const value = map[key];
      // The key text, quoted when a bare key would misparse.
      const keyText = NeedsYamlQuotes(key) ? '"' + EscapeYamlDouble(key) + '"' : key;
      // A scalar value stays inline.
      if (value === null || typeof value !== "object") {
        // Push the pair.
        lines.push(pad + keyText + ": " + EmitYamlScalar(value));
      } else if (Array.isArray(value)) {
        // An empty list stays inline.
        if (value.length === 0) {
          // Push it.
          lines.push(pad + keyText + ": []");
        } else {
          // The header line then the items.
          lines.push(pad + keyText + ":");
          // Append the items.
          EmitYamlList(value, indent + 2).forEach((itemLine) => lines.push(itemLine));
        }
      } else {
        // An empty table stays inline.
        if (Object.keys(value).length === 0) {
          // Push it.
          lines.push(pad + keyText + ": {}");
        } else {
          // The header line then the body.
          lines.push(pad + keyText + ":");
          // Append the body.
          EmitYamlMap(value, indent + 2).forEach((bodyLine) => lines.push(bodyLine));
        }
      }
    });
    // Hand the lines back.
    return lines;
  }

  // Emit a list at the given indent.
  function EmitYamlList(list, indent) {
    // The output lines.
    const lines = [];
    // The prefix for this depth.
    const pad = " ".repeat(indent);
    // One block per item.
    list.forEach((item) => {
      // A scalar item.
      if (item === null || typeof item !== "object") {
        // Push it.
        lines.push(pad + "- " + EmitYamlScalar(item));
      } else if (Array.isArray(item)) {
        // An empty inner list stays inline.
        if (item.length === 0) {
          // Push it.
          lines.push(pad + "- []");
        } else {
          // The dash line then the deeper list.
          lines.push(pad + "-");
          // Append the items.
          EmitYamlList(item, indent + 2).forEach((itemLine) => lines.push(itemLine));
        }
      } else {
        // An empty table stays inline.
        if (Object.keys(item).length === 0) {
          // Push it.
          lines.push(pad + "- {}");
        } else {
          // The item's own lines at indent + 2.
          const inner = EmitYamlMap(item, indent + 2);
          // Splice the first line onto the dash.
          lines.push(pad + "- " + inner[0].slice(indent + 2));
          // The rest follow unchanged.
          inner.slice(1).forEach((innerLine) => lines.push(innerLine));
        }
      }
    });
    // Hand the lines back.
    return lines;
  }

  // Emit one scalar, quoting only when a bare form would misparse.
  function EmitYamlScalar(value) {
    // Null has a bare form.
    if (value === null) {
      // Emit it.
      return "null";
    }
    // Booleans have bare forms.
    if (value === true) {
      // Emit it.
      return "true";
    }
    // False has a bare form.
    if (value === false) {
      // Emit it.
      return "false";
    }
    // Numbers print plainly.
    if (typeof value === "number") {
      // The special floats use the core-schema spellings.
      if (value === Infinity) {
        // Infinity.
        return ".inf";
      }
      // Negative infinity.
      if (value === -Infinity) {
        // Negative infinity.
        return "-.inf";
      }
      // Not a number.
      if (Number.isNaN(value)) {
        // Not a number.
        return ".nan";
      }
      // Plain.
      return String(value);
    }
    // Strings quote only when needed.
    if (NeedsYamlQuotes(value)) {
      // Quote it.
      return '"' + EscapeYamlDouble(value) + '"';
    }
    // Plain.
    return value;
  }

  // Report whether a bare string scalar would misparse and must be quoted.
  function NeedsYamlQuotes(text) {
    // Empty strings need quotes.
    if (text === "") {
      // Quote it.
      return true;
    }
    // Leading or trailing spaces need quotes.
    if (text !== text.trim()) {
      // Quote it.
      return true;
    }
    // A number lookalike must be quoted.
    if (/^[+-]?([0-9]+(\.[0-9]*)?|\.[0-9]+)([eE][+-]?[0-9]+)?$/.test(text)) {
      // Quote it.
      return true;
    }
    // A scalar-lookalike keyword must be quoted.
    if (["null", "~", "true", "false", ".inf", "-.inf", ".nan"].indexOf(text) !== -1) {
      // Quote it.
      return true;
    }
    // A special leading character forces quotes.
    if (/^[-?:,\[\]{}#&*!|>'"%@`]/.test(text)) {
      // Quote it.
      return true;
    }
    // A colon-space, a trailing colon or a comment start forces quotes.
    if (text.indexOf(": ") !== -1 || text.endsWith(":") || text.indexOf(" #") !== -1) {
      // Quote it.
      return true;
    }
    // Newlines and control characters force quotes.
    if (/[\n\r\t\u0000-\u001f]/.test(text)) {
      // Quote it.
      return true;
    }
    // Plain is safe.
    return false;
  }

  // Escape a string for a double-quoted YAML scalar.
  function EscapeYamlDouble(text) {
    // Escape the backslash, the quote, and the simple control characters.
    const first = String(text).replace(/[\\"]/g, (ch) => ({ "\\": "\\\\", '"': '\\"' })[ch]).replace(/[\n\r\t]/g, (ch) => ({ "\n": "\\n", "\r": "\\r", "\t": "\\t" })[ch]);
    // Escape any remaining control characters as unicode.
    return first.replace(/[\u0000-\u001f]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  }

  // ---------------------------------------------------------------------------
  // DataConverter helpers: the TOML subset parser and emitter.
  // ---------------------------------------------------------------------------

  // Parse a document in the supported TOML subset; throws honest errors that name the line.
  function ParseTomlSubset(text) {
    // Split into physical lines.
    const rawLines = String(text).split(/\r?\n/);
    // The root table.
    const root = {};
    // The table currently receiving keys.
    let current = root;
    // The single-header tables already defined (duplicates are refused).
    const definedTables = {};
    // The walking index.
    let i = 0;
    // Walk the lines.
    while (i < rawLines.length) {
      // The human line number.
      const number = i + 1;
      // The line without its comment.
      const line = StripTomlComment(rawLines[i]).trim();
      // Skip blank lines.
      if (line === "") {
        // Move on.
        i = i + 1;
        continue;
      }
      // An array-of-tables header.
      if (line.startsWith("[[")) {
        // It must close on the same line.
        if (!line.endsWith("]]")) {
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": the [[table]] header is not closed");
        }
        // The dotted path inside.
        const inner = line.slice(2, -2).trim();
        // Refuse an empty path.
        if (inner === "") {
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": an empty [[table]] header");
        }
        // Split into parts and walk them, appending a fresh entry.
        const parts = SplitTomlPath(inner, number);
        // Step into the new entry.
        current = WalkTomlPath(root, parts, number, true);
        // Move on.
        i = i + 1;
        continue;
      }
      // A table header.
      if (line.startsWith("[")) {
        // It must close on the same line.
        if (!line.endsWith("]")) {
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": the [table] header is not closed");
        }
        // The dotted path inside.
        const inner = line.slice(1, -1).trim();
        // Refuse an empty path.
        if (inner === "") {
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": an empty [table] header");
        }
        // Refuse a duplicate single-header table honestly.
        if (definedTables[inner]) {
          // Name the table.
          throw new Error("TOML line " + number + ": the table [" + inner + "] is defined twice");
        }
        // Mark it defined.
        definedTables[inner] = true;
        // Split into parts and walk them.
        const parts = SplitTomlPath(inner, number);
        // Step into the table.
        current = WalkTomlPath(root, parts, number, false);
        // Move on.
        i = i + 1;
        continue;
      }
      // A key = value line: find the assignment outside quotes.
      const eq = FindTomlAssignment(line, number);
      // The key text.
      const keyText = line.slice(0, eq).trim();
      // The value text.
      const valueText = line.slice(eq + 1).trim();
      // Parse the key (it also refuses dotted bare keys).
      const key = ParseTomlKey(keyText, number);
      // Parse the value (arrays may span lines).
      const parsed = ParseTomlValue(valueText, rawLines, i, number);
      // Store it.
      current[key] = parsed.Value;
      // Continue after the value.
      i = parsed.Next;
    }
    // Hand the root back.
    return root;
  }

  // Strip a TOML comment that starts outside strings.
  function StripTomlComment(line) {
    // The basic-string state.
    let inBasic = false;
    // The literal-string state.
    let inLiteral = false;
    // The cursor.
    let i = 0;
    // Walk the line.
    while (i < line.length) {
      // The current character.
      const ch = line[i];
      // An escaped character inside a basic string consumes the next one.
      if (inBasic && ch === "\\") {
        // Skip both characters.
        i = i + 2;
        continue;
      }
      // Toggle the basic-string state.
      if (ch === '"' && !inLiteral) {
        // Toggle it.
        inBasic = !inBasic;
      }
      // Toggle the literal-string state.
      if (ch === "'" && !inBasic) {
        // Toggle it.
        inLiteral = !inLiteral;
      }
      // A comment marker outside strings cuts here.
      if (ch === "#" && !inBasic && !inLiteral) {
        // Cut.
        return line.slice(0, i);
      }
      // Move on.
      i = i + 1;
    }
    // No comment found.
    return line;
  }

  // Find the = that separates a key from its value.
  function FindTomlAssignment(line, number) {
    // The basic-string state.
    let inBasic = false;
    // The literal-string state.
    let inLiteral = false;
    // The cursor.
    let i = 0;
    // Walk the line.
    while (i < line.length) {
      // The current character.
      const ch = line[i];
      // An escaped character inside a basic string consumes the next one.
      if (inBasic && ch === "\\") {
        // Skip both characters.
        i = i + 2;
        continue;
      }
      // Toggle the basic-string state.
      if (ch === '"' && !inLiteral) {
        // Toggle it.
        inBasic = !inBasic;
      }
      // Toggle the literal-string state.
      if (ch === "'" && !inBasic) {
        // Toggle it.
        inLiteral = !inLiteral;
      }
      // The assignment outside strings.
      if (ch === "=" && !inBasic && !inLiteral) {
        // Found it.
        return i;
      }
      // Move on.
      i = i + 1;
    }
    // No assignment on this line.
    throw new Error("TOML line " + number + ": expected \"key = value\" or a table header, got: " + SnipForError(line));
  }

  // Split a dotted header path into unquoted parts.
  function SplitTomlPath(inner, number) {
    // The parts.
    const parts = [];
    // The cursor.
    let i = 0;
    // Walk the inner text.
    while (i < inner.length) {
      // Skip dots.
      if (inner[i] === ".") {
        // Move on.
        i = i + 1;
        continue;
      }
      // A quoted part.
      if (inner[i] === '"' || inner[i] === "'") {
        // The closing quote of the same kind.
        const closing = inner[i];
        // Find it.
        let j = i + 1;
        // Scan to the closing quote.
        while (j < inner.length && inner[j] !== closing) {
          // Move on.
          j = j + 1;
        }
        // Refuse an unterminated part honestly.
        if (j >= inner.length) {
          // Name the line.
          throw new Error("TOML line " + number + ": an unterminated quoted part in the table header");
        }
        // Read the part.
        const part = ParseTomlKey(inner.slice(i, j + 1), number);
        // Keep it.
        parts.push(part);
        // Move past it.
        i = j + 1;
        continue;
      }
      // A bare part runs to the next dot.
      let j = i;
      // Run to the next dot.
      while (j < inner.length && inner[j] !== ".") {
        // Move on.
        j = j + 1;
      }
      // Read and validate it.
      const part = ParseTomlKey(inner.slice(i, j), number);
      // Keep it.
      parts.push(part);
      // Move to the dot.
      i = j;
    }
    // Refuse an empty path.
    if (parts.length === 0) {
      // Name the line.
      throw new Error("TOML line " + number + ": an empty table header path");
    }
    // Hand the parts back.
    return parts;
  }

  // Parse one key: bare, basic-quoted or literal-quoted.
  function ParseTomlKey(keyText, number) {
    // Trim once.
    const text = keyText.trim();
    // A basic string key.
    if (text.startsWith('"')) {
      // It must terminate.
      if (text.length < 2 || !text.endsWith('"')) {
        // Refuse it honestly.
        throw new Error("TOML line " + number + ": an unterminated basic string key");
      }
      // Unescape it.
      return UnescapeTomlBasic(text.slice(1, -1), number);
    }
    // A literal string key.
    if (text.startsWith("'")) {
      // It must terminate.
      if (text.length < 2 || !text.endsWith("'")) {
        // Refuse it honestly.
        throw new Error("TOML line " + number + ": an unterminated literal string key");
      }
      // Return it raw.
      return text.slice(1, -1);
    }
    // An empty key.
    if (text === "") {
      // Refuse it honestly.
      throw new Error("TOML line " + number + ": an empty key");
    }
    // A bare key: letters, digits, underscores and hyphens only.
    if (!/^[A-Za-z0-9_-]+$/.test(text)) {
      // A dot means a dotted key.
      if (text.indexOf(".") !== -1) {
        // Refuse it honestly.
        throw new Error("TOML line " + number + ": dotted keys (" + SnipForError(text) + ") are not supported; use a [table] header instead");
      }
      // Anything else is invalid.
      throw new Error("TOML line " + number + ": invalid bare key \"" + SnipForError(text) + "\" (quote keys that contain other characters)");
    }
    // Bare.
    return text;
  }

  // Walk (creating as needed) the tables along a header path.
  function WalkTomlPath(root, parts, number, forArray) {
    // The walking node.
    let node = root;
    // One part at a time.
    parts.forEach((part, index) => {
      // The final part behaves differently.
      const isLast = index === parts.length - 1;
      // An array-of-tables final part appends a fresh entry.
      if (isLast && forArray) {
        // Create the array on first use.
        if (!Object.prototype.hasOwnProperty.call(node, part)) {
          // Create it.
          node[part] = [];
        }
        // Refuse a name clash honestly.
        if (!Array.isArray(node[part])) {
          // Name the key.
          throw new Error("TOML line " + number + ": the key \"" + part + "\" already exists as a non-array value");
        }
        // Append the fresh entry and step into it.
        node[part].push({});
        // Step in.
        node = node[part][node[part].length - 1];
        // Done with this part.
        return;
      }
      // Create the table on first use.
      if (!Object.prototype.hasOwnProperty.call(node, part)) {
        // Create it.
        node[part] = {};
      }
      // An existing array of tables continues at its last entry.
      if (Array.isArray(node[part])) {
        // Refuse an empty array as a path element honestly.
        if (node[part].length === 0) {
          // Start one.
          node[part].push({});
        }
        // Step into the last entry.
        node = node[part][node[part].length - 1];
        // Done with this part.
        return;
      }
      // Refuse a non-table honestly.
      if (node[part] === null || typeof node[part] !== "object") {
        // Name the key.
        throw new Error("TOML line " + number + ": the key \"" + part + "\" already exists as a non-table value");
      }
      // Step into the table.
      node = node[part];
    });
    // Hand the node back.
    return node;
  }

  // Parse one value; arrays may continue over the following lines.
  function ParseTomlValue(valueText, rawLines, lineIndex, number) {
    // A missing value.
    if (valueText === "") {
      // Refuse it honestly.
      throw new Error("TOML line " + number + ": missing value after =");
    }
    // An array value.
    if (valueText.startsWith("[")) {
      // Read the whole array across lines.
      return ReadTomlArray(valueText.slice(1), rawLines, lineIndex, number);
    }
    // A single-line value.
    const value = ParseTomlSimpleValue(valueText, number);
    // Hand it back with the next line.
    return { Value: value, Next: lineIndex + 1 };
  }

  // Read an array body across lines until the closing bracket.
  function ReadTomlArray(openText, rawLines, lineIndex, number) {
    // The accumulated body text.
    let body = openText;
    // The physical line the body tail came from.
    let i = lineIndex;
    // The cursor inside the body.
    let j = 0;
    // The bracket depth.
    let depth = 1;
    // Walk until the close.
    while (true) {
      // Past the current body: pull the next line.
      if (j >= body.length) {
        // Advance the physical line.
        i = i + 1;
        // Refuse an unterminated array honestly.
        if (i >= rawLines.length) {
          // Name the opening line.
          throw new Error("TOML line " + number + ": the array opened here is never closed");
        }
        // Append the next line (comments stripped, whitespace trimmed).
        body = body + "\n" + StripTomlComment(rawLines[i]).trim();
        // Continue scanning.
        continue;
      }
      // The current character.
      const ch = body[j];
      // A basic string: skip to its close.
      if (ch === '"') {
        // The scan cursor.
        let k = j + 1;
        // Find the closing quote.
        while (k < body.length) {
          // An escaped character inside.
          if (body[k] === "\\") {
            // Skip both characters.
            k = k + 2;
            continue;
          }
          // The close.
          if (body[k] === '"') {
            // Stop.
            break;
          }
          // Move on.
          k = k + 1;
        }
        // Refuse an unterminated string honestly.
        if (k >= body.length) {
          // Name the line.
          throw new Error("TOML line " + (i + 1) + ": an unterminated basic string inside the array");
        }
        // Move past the string.
        j = k + 1;
        continue;
      }
      // A literal string: skip to its close.
      if (ch === "'") {
        // The scan cursor.
        let k = j + 1;
        // Find the closing quote.
        while (k < body.length && body[k] !== "'") {
          // Move on.
          k = k + 1;
        }
        // Refuse an unterminated string honestly.
        if (k >= body.length) {
          // Name the line.
          throw new Error("TOML line " + (i + 1) + ": an unterminated literal string inside the array");
        }
        // Move past the string.
        j = k + 1;
        continue;
      }
      // Track the bracket depth.
      if (ch === "[") {
        // Deeper.
        depth = depth + 1;
      }
      // A closing bracket.
      if (ch === "]") {
        // Shallower.
        depth = depth - 1;
        // The closing bracket of the whole array.
        if (depth === 0) {
          // Refuse trailing junk after the close.
          const rest = body.slice(j + 1).trim();
          // Junk is refused honestly.
          if (rest !== "") {
            // Name it.
            throw new Error("TOML line " + (i + 1) + ": unexpected text after the array: " + SnipForError(rest));
          }
          // Parse the body.
          const value = ParseTomlArrayBody(body.slice(0, j), i + 1);
          // Hand it back with the next line.
          return { Value: value, Next: i + 1 };
        }
      }
      // Move on.
      j = j + 1;
    }
  }

  // Parse the body of an array (without its outer brackets).
  function ParseTomlArrayBody(body, number) {
    // Split at top-level commas.
    const items = SplitTomlArrayItems(body, number);
    // The parsed values.
    const values = [];
    // One value per item.
    items.forEach((item) => {
      // Parse it (nested arrays recurse).
      values.push(ParseTomlItem(item, number));
    });
    // Hand the values back.
    return values;
  }

  // Split an array body at top-level commas, respecting strings and nesting.
  function SplitTomlArrayItems(body, number) {
    // The items.
    const items = [];
    // The start of the current item.
    let start = 0;
    // The bracket depth.
    let depth = 0;
    // The cursor.
    let i = 0;
    // Walk the body.
    while (i < body.length) {
      // The current character.
      const ch = body[i];
      // A basic string: skip to its close.
      if (ch === '"') {
        // The scan cursor.
        let k = i + 1;
        // Find the closing quote.
        while (k < body.length) {
          // An escaped character inside.
          if (body[k] === "\\") {
            // Skip both characters.
            k = k + 2;
            continue;
          }
          // The close.
          if (body[k] === '"') {
            // Stop.
            break;
          }
          // Move on.
          k = k + 1;
        }
        // Refuse an unterminated string honestly.
        if (k >= body.length) {
          // Name the line.
          throw new Error("TOML line " + number + ": an unterminated basic string in the array");
        }
        // Move past the string.
        i = k + 1;
        continue;
      }
      // A literal string: skip to its close.
      if (ch === "'") {
        // The scan cursor.
        let k = i + 1;
        // Find the closing quote.
        while (k < body.length && body[k] !== "'") {
          // Move on.
          k = k + 1;
        }
        // Refuse an unterminated string honestly.
        if (k >= body.length) {
          // Name the line.
          throw new Error("TOML line " + number + ": an unterminated literal string in the array");
        }
        // Move past the string.
        i = k + 1;
        continue;
      }
      // Track nesting.
      if (ch === "[") {
        // Deeper.
        depth = depth + 1;
      }
      // A closing bracket.
      if (ch === "]") {
        // Shallower.
        depth = depth - 1;
      }
      // A top-level comma ends the item.
      if (ch === "," && depth === 0) {
        // Push the item text.
        items.push(body.slice(start, i).trim());
        // Start the next item.
        start = i + 1;
      }
      // Move on.
      i = i + 1;
    }
    // The final item after the last comma.
    items.push(body.slice(start).trim());
    // Drop one trailing empty item (a trailing comma is legal TOML).
    if (items.length > 0 && items[items.length - 1] === "") {
      // Drop it.
      items.pop();
    }
    // Refuse any other empty item honestly.
    if (items.indexOf("") !== -1) {
      // Name the line.
      throw new Error("TOML line " + number + ": an empty item in the array (a double comma?)");
    }
    // Hand the items back.
    return items;
  }

  // Parse one array item.
  function ParseTomlItem(item, number) {
    // A nested array.
    if (item.startsWith("[")) {
      // It must close.
      if (!item.endsWith("]")) {
        // Refuse it honestly.
        throw new Error("TOML line " + number + ": an unterminated nested array");
      }
      // Recurse into it.
      return ParseTomlArrayBody(item.slice(1, -1), number);
    }
    // A scalar item.
    return ParseTomlSimpleValue(item, number);
  }

  // Parse one scalar value.
  function ParseTomlSimpleValue(item, number) {
    // The trimmed text.
    const text = item.trim();
    // A missing value.
    if (text === "") {
      // Refuse it honestly.
      throw new Error("TOML line " + number + ": an empty value");
    }
    // Refuse inline tables.
    if (text.startsWith("{")) {
      // Refuse it honestly.
      throw new Error("TOML line " + number + ": inline tables { ... } are not supported; use [table] headers");
    }
    // Refuse multi-line basic strings.
    if (text.startsWith('"""')) {
      // Refuse it honestly.
      throw new Error("TOML line " + number + ": multi-line basic strings are not supported; keep strings on one line");
    }
    // Refuse multi-line literal strings.
    if (text.startsWith("'''")) {
      // Refuse it honestly.
      throw new Error("TOML line " + number + ": multi-line literal strings are not supported; keep strings on one line");
    }
    // A basic string.
    if (text.startsWith('"')) {
      // It must terminate.
      if (text.length < 2 || !text.endsWith('"')) {
        // Refuse it honestly.
        throw new Error("TOML line " + number + ": an unterminated basic string");
      }
      // The inner text.
      const inner = text.slice(1, -1);
      // Walk it: an unescaped quote would close early.
      let scan = 0;
      // Scan for an early close.
      while (scan < inner.length) {
        // An escape consumes the next character.
        if (inner[scan] === "\\") {
          // Skip both characters.
          scan = scan + 2;
          continue;
        }
        // An unescaped quote closes early.
        if (inner[scan] === '"') {
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": unexpected text after the basic string");
        }
        // Move on.
        scan = scan + 1;
      }
      // Unescape it.
      return UnescapeTomlBasic(inner, number);
    }
    // A literal string.
    if (text.startsWith("'")) {
      // It must terminate.
      if (text.length < 2 || !text.endsWith("'")) {
        // Refuse it honestly.
        throw new Error("TOML line " + number + ": an unterminated literal string");
      }
      // The inner text.
      const inner = text.slice(1, -1);
      // An unescaped quote would close early.
      if (inner.indexOf("'") !== -1) {
        // Refuse it honestly.
        throw new Error("TOML line " + number + ": unexpected text after the literal string");
      }
      // Return it raw.
      return inner;
    }
    // Booleans.
    if (text === "true") {
      // True.
      return true;
    }
    // False.
    if (text === "false") {
      // False.
      return false;
    }
    // The special floats.
    if (text === "inf" || text === "+inf") {
      // Infinity.
      return Infinity;
    }
    // Negative infinity.
    if (text === "-inf") {
      // Negative infinity.
      return -Infinity;
    }
    // Not a number.
    if (text === "nan" || text === "+nan" || text === "-nan") {
      // Not a number.
      return NaN;
    }
    // A datetime stays a string by design.
    if (/^[0-9]{4}-[0-9]{2}-[0-9]{2}([Tt ][0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?([Zz]|[+-][0-9]{2}:[0-9]{2})?)?$/.test(text)) {
      // Return it raw.
      return text;
    }
    // A hex integer.
    if (/^[+-]?0x[0-9A-Fa-f_]+$/.test(text)) {
      // The sign.
      const negative = text.startsWith("-");
      // The digits.
      const digits = text.replace(/_/g, "").replace(/^[+-]?0x/, "");
      // Parse them.
      const value = parseInt(digits, 16);
      // Apply the sign.
      return negative ? -value : value;
    }
    // An octal integer.
    if (/^[+-]?0o[0-7_]+$/.test(text)) {
      // The sign.
      const negative = text.startsWith("-");
      // The digits.
      const digits = text.replace(/_/g, "").replace(/^[+-]?0o/, "");
      // Parse them.
      const value = parseInt(digits, 8);
      // Apply the sign.
      return negative ? -value : value;
    }
    // A binary integer.
    if (/^[+-]?0b[01_]+$/.test(text)) {
      // The sign.
      const negative = text.startsWith("-");
      // The digits.
      const digits = text.replace(/_/g, "").replace(/^[+-]?0b/, "");
      // Parse them.
      const value = parseInt(digits, 2);
      // Apply the sign.
      return negative ? -value : value;
    }
    // A decimal integer with underscores.
    if (/^[+-]?[0-9][0-9_]*$/.test(text)) {
      // Parse it.
      return parseInt(text.replace(/_/g, ""), 10);
    }
    // A float with underscores, a dot or an exponent.
    if (/^[+-]?[0-9][0-9_]*(\.[0-9_]*)?([eE][+-]?[0-9_]+)?$/.test(text) && /[.eE_]/.test(text)) {
      // Parse it.
      return parseFloat(text.replace(/_/g, ""));
    }
    // Anything else is refused honestly.
    throw new Error("TOML line " + number + ": invalid value: " + SnipForError(text));
  }

  // Unescape a basic string per the supported escapes.
  function UnescapeTomlBasic(inner, number) {
    // The output.
    let out = "";
    // The cursor.
    let i = 0;
    // Walk the inner text.
    while (i < inner.length) {
      // The current character.
      const ch = inner[i];
      // An escape sequence.
      if (ch === "\\") {
        // The escaped character.
        const esc = inner[i + 1];
        // The simple escapes.
        if (esc === "n" || esc === "t" || esc === "r" || esc === "\\" || esc === '"' || esc === "b" || esc === "f") {
          // Map them.
          const mapped = { n: "\n", t: "\t", r: "\r", "\\": "\\", '"': '"', b: "\b", f: "\f" }[esc];
          // Append it.
          out = out + mapped;
          // Consume both characters.
          i = i + 2;
          continue;
        }
        // A four-digit unicode escape.
        if (esc === "u") {
          // The hex digits.
          const hex = inner.slice(i + 2, i + 6);
          // Parse them when well formed.
          if (/^[0-9a-fA-F]{4}$/.test(hex)) {
            // Append the character.
            out = out + String.fromCharCode(parseInt(hex, 16));
            // Consume the whole escape.
            i = i + 6;
            continue;
          }
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": an invalid \\u escape in a basic string");
        }
        // An eight-digit unicode escape.
        if (esc === "U") {
          // The hex digits.
          const hex = inner.slice(i + 2, i + 10);
          // Parse them when well formed.
          if (/^[0-9a-fA-F]{8}$/.test(hex)) {
            // Append the character.
            out = out + String.fromCodePoint(parseInt(hex, 16));
            // Consume the whole escape.
            i = i + 10;
            continue;
          }
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": an invalid \\U escape in a basic string");
        }
        // A backslash at the very end.
        if (esc === undefined) {
          // Refuse it honestly.
          throw new Error("TOML line " + number + ": a trailing backslash in a basic string");
        }
        // Refuse unknown escapes honestly.
        throw new Error("TOML line " + number + ": an unsupported escape \\" + esc + " in a basic string");
      }
      // A plain character.
      out = out + ch;
      // Move on.
      i = i + 1;
    }
    // Hand it back.
    return out;
  }

  // Emit a value as a TOML document in the supported subset.
  function EmitToml(value) {
    // The root must be a table.
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      // Refuse honestly.
      throw new Error("TOML output: the root value must be a table");
    }
    // Emit the root table.
    const lines = [];
    // Fill the lines.
    EmitTomlTable(value, [], lines);
    // Join (an empty table emits an empty document).
    return lines.length === 0 ? "" : lines.join("\n") + "\n";
  }

  // Emit one table's keys, then its child tables and arrays of tables.
  function EmitTomlTable(table, path, lines) {
    // The value keys on this level.
    const valueKeys = [];
    // The child table keys.
    const tableKeys = [];
    // The array-of-tables keys.
    const arrayKeys = [];
    // Classify every key (sorted for a deterministic document).
    Object.keys(table).sort().forEach((key) => {
      // The value.
      const value = table[key];
      // An array: its contents decide the bucket.
      if (Array.isArray(value)) {
        // Every item a plain table makes it an array of tables.
        const allTables = value.length > 0 && value.every((entry) => entry !== null && typeof entry === "object" && !Array.isArray(entry));
        // Some table inside a mixed array cannot be expressed honestly.
        const anyTable = value.some((entry) => entry !== null && typeof entry === "object" && !Array.isArray(entry));
        // An array of tables.
        if (allTables) {
          // Bucket it.
          arrayKeys.push(key);
          // Done.
          return;
        }
        // A mixed array is refused honestly.
        if (anyTable) {
          // Name the path.
          throw new Error("TOML output: the array \"" + path.concat(key).join(".") + "\" mixes tables and scalars, which TOML cannot express");
        }
        // A plain array value.
        valueKeys.push(key);
        // Done.
        return;
      }
      // A child table.
      if (value !== null && typeof value === "object") {
        // Bucket it.
        tableKeys.push(key);
        // Done.
        return;
      }
      // A plain value (null is refused at emit time).
      valueKeys.push(key);
    });
    // Emit the value keys first (TOML requires them before any table header).
    valueKeys.forEach((key) => {
      // Compute the value text.
      const emitted = EmitTomlValue(table[key], path.concat(key));
      // Push the pair.
      lines.push(EmitTomlKeyText(key) + " = " + emitted);
    });
    // Emit the child tables.
    tableKeys.forEach((key) => {
      // A blank line, the header, then the body.
      lines.push("");
      // The header.
      lines.push("[" + path.concat(key).map(EmitTomlKeyText).join(".") + "]");
      // The body.
      EmitTomlTable(table[key], path.concat(key), lines);
    });
    // Emit the arrays of tables.
    arrayKeys.forEach((key) => {
      // One [[header]] block per entry.
      table[key].forEach((entry) => {
        // A blank line, the header, then the body.
        lines.push("");
        // The header.
        lines.push("[[" + path.concat(key).map(EmitTomlKeyText).join(".") + "]]");
        // The body.
        EmitTomlTable(entry, path.concat(key), lines);
      });
    });
  }

  // Render one key, quoting when it is not a bare key.
  function EmitTomlKeyText(key) {
    // Bare keys print plainly.
    if (/^[A-Za-z0-9_-]+$/.test(key)) {
      // Plain.
      return key;
    }
    // Everything else is a quoted basic string.
    return '"' + EscapeTomlString(key) + '"';
  }

  // Emit one value; refuses what TOML cannot express.
  function EmitTomlValue(value, path) {
    // A string.
    if (typeof value === "string") {
      // Quote it.
      return '"' + EscapeTomlString(value) + '"';
    }
    // A boolean.
    if (typeof value === "boolean") {
      // Print it.
      return value ? "true" : "false";
    }
    // A number.
    if (typeof value === "number") {
      // The special floats have TOML spellings.
      if (value === Infinity) {
        // Infinity.
        return "inf";
      }
      // Negative infinity.
      if (value === -Infinity) {
        // Negative infinity.
        return "-inf";
      }
      // Not a number.
      if (Number.isNaN(value)) {
        // Not a number.
        return "nan";
      }
      // Plain.
      return String(value);
    }
    // Null is not a TOML value.
    if (value === null) {
      // Refuse it honestly.
      throw new Error("TOML output has no null (the value at \"" + path.join(".") + "\"); remove it or target JSON or YAML instead");
    }
    // An array of plain values.
    if (Array.isArray(value)) {
      // Render every item.
      const items = value.map((entry) => EmitTomlValue(entry, path));
      // Short arrays stay inline.
      if (items.length <= 3) {
        // Inline.
        return "[" + items.join(", ") + "]";
      }
      // Longer arrays go multiline.
      return "[\n  " + items.join(",\n  ") + ",\n]";
    }
    // An object inside a value position would need an inline table.
    throw new Error("TOML output cannot express a table inside an array at \"" + path.join(".") + "\" (inline tables are not supported)");
  }

  // Escape a string for a basic TOML string.
  function EscapeTomlString(text) {
    // Escape the backslash and the quote first.
    const first = String(text).replace(/[\\"]/g, (ch) => ({ "\\": "\\\\", '"': '\\"' })[ch]);
    // Escape the control characters as unicode.
    return first.replace(/[\u0000-\u001f]/g, (ch) => "\\u" + ch.charCodeAt(0).toString(16).padStart(4, "0"));
  }

  // Canonicalize a value for order-insensitive comparison.
  function CanonicalJson(value) {
    // A non-finite number gets a distinct marker so the guard can catch it becoming null.
    if (typeof value === "number") {
      // Not a number.
      if (Number.isNaN(value)) {
        // The marker.
        return "\"<nan>\"";
      }
      // Infinity.
      if (value === Infinity) {
        // The marker.
        return "\"<inf>\"";
      }
      // Negative infinity.
      if (value === -Infinity) {
        // The marker.
        return "\"<-inf>\"";
      }
      // Plain.
      return JSON.stringify(value);
    }
    // Primitives serialize directly.
    if (value === null || typeof value !== "object") {
      // Serialize.
      return JSON.stringify(value);
    }
    // An array.
    if (Array.isArray(value)) {
      // Canonicalize every item.
      return "[" + value.map(CanonicalJson).join(",") + "]";
    }
    // An object with sorted keys.
    return "{" + Object.keys(value).sort().map((key) => JSON.stringify(key) + ":" + CanonicalJson(value[key])).join(",") + "}";
  }

  // Parse a document in the named format.
  function ParseByFormat(format, text) {
    // Branch on the format.
    if (format === "JSON") {
      // Let JSON.parse report its own position honestly.
      try {
        // Parse it.
        return JSON.parse(text);
      } catch (jsonError) {
        // Refuse it honestly.
        throw new Error("JSON: " + (jsonError && jsonError.message ? jsonError.message : "invalid JSON"));
      }
    }
    // YAML.
    if (format === "YAML") {
      // Parse the subset.
      return ParseYamlSubset(text);
    }
    // TOML.
    return ParseTomlSubset(text);
  }

  // Serialize a value into the named format.
  function SerializeByFormat(format, value) {
    // JSON.
    if (format === "JSON") {
      // Stringify it.
      return JSON.stringify(value, null, 2);
    }
    // YAML.
    if (format === "YAML") {
      // Emit the block form.
      return EmitYaml(value);
    }
    // TOML.
    return EmitToml(value);
  }

  // Run the round-trip guard: re-parse the output and compare canonically.
  function RunRoundTripGuard(original, outputText, targetFormat) {
    // Re-parse defensively.
    try {
      // The re-parsed value.
      const reparsed = ParseByFormat(targetFormat, outputText);
      // Compare canonically.
      const left = CanonicalJson(original);
      // The other side.
      const right = CanonicalJson(reparsed);
      // The verdict.
      if (left === right) {
        // Verified.
        return "Round-trip verified: re-parsing the " + targetFormat + " output reproduces the same data.";
      }
      // Lossy.
      return "Round-trip warning: the " + targetFormat + " output does NOT re-parse to the same data - the conversion is lossy (for example a number became null, or a value changed type).";
    } catch (reparseError) {
      // Unreparsable.
      return "Round-trip warning: the " + targetFormat + " output could not be re-parsed at all - " + (reparseError.message || String(reparseError));
    }
  }

  // ---------------------------------------------------------------------------
  // CronLab helpers.
  // ---------------------------------------------------------------------------

  // Parse one cron field into a boolean set; throws errors that name the field.
  function ParseCronField(raw, fieldName, minValue, maxValue, nameKind) {
    // The trimmed text.
    const text = String(raw).trim();
    // A star means the whole range and marks the field unrestricted.
    if (text === "*") {
      // The full set.
      const full = [];
      // Fill it.
      for (let v = minValue; v <= maxValue; v = v + 1) {
        // Mark it.
        full[v] = true;
      }
      // Hand it back.
      return { Raw: text, Restricted: false, Set: full };
    }
    // The set under construction.
    const set = [];
    // Split into list items.
    const pieces = text.split(",");
    // Refuse an empty field honestly.
    if (text === "") {
      // Name the field.
      throw new Error("Invalid " + fieldName + " field: it is empty");
    }
    // Parse every piece.
    pieces.forEach((piece) => {
      // The trimmed piece.
      const item = piece.trim();
      // Refuse an empty piece honestly.
      if (item === "") {
        // Name the field.
        throw new Error("Invalid " + fieldName + " field: an empty list item (a double comma?)");
      }
      // A step form with a star base.
      let match = /^\*\/([0-9]+)$/.exec(item);
      // Matched.
      if (match) {
        // The step.
        const step = parseInt(match[1], 10);
        // Refuse a zero step honestly.
        if (step < 1) {
          // Name the field.
          throw new Error("Invalid " + fieldName + " field: the step " + match[1] + " must be at least 1");
        }
        // Fill the stepped values.
        for (let v = minValue; v <= maxValue; v = v + step) {
          // Mark it.
          set[v] = true;
        }
        // Done.
        return;
      }
      // A range form with an optional step.
      match = /^([A-Za-z0-9]+)-([A-Za-z0-9]+)(?:\/([0-9]+))?$/.exec(item);
      // Matched.
      if (match) {
        // The bounds.
        const from = ResolveCronValue(match[1], fieldName, nameKind, minValue, maxValue);
        // The upper bound.
        const to = ResolveCronValue(match[2], fieldName, nameKind, minValue, maxValue);
        // The optional step.
        const step = match[3] ? parseInt(match[3], 10) : 1;
        // Refuse a zero step honestly.
        if (step < 1) {
          // Name the field.
          throw new Error("Invalid " + fieldName + " field: the step " + match[3] + " must be at least 1");
        }
        // Refuse a reversed range honestly.
        if (from > to) {
          // Name the field.
          throw new Error("Invalid " + fieldName + " field: the range " + item + " runs backwards");
        }
        // Fill the range.
        for (let v = from; v <= to; v = v + step) {
          // Mark it.
          set[v] = true;
        }
        // Done.
        return;
      }
      // A single value with an optional step.
      match = /^([A-Za-z0-9]+)(?:\/([0-9]+))?$/.exec(item);
      // Matched.
      if (match) {
        // The base value.
        const base = ResolveCronValue(match[1], fieldName, nameKind, minValue, maxValue);
        // A plain single value.
        if (match[2] === undefined) {
          // Mark it.
          set[base] = true;
          // Done.
          return;
        }
        // A stepped form runs from the value to the top of the range.
        const step = parseInt(match[2], 10);
        // Refuse a zero step honestly.
        if (step < 1) {
          // Name the field.
          throw new Error("Invalid " + fieldName + " field: the step " + match[2] + " must be at least 1");
        }
        // Fill the stepped values.
        for (let v = base; v <= maxValue; v = v + step) {
          // Mark it.
          set[v] = true;
        }
        // Done.
        return;
      }
      // Nothing matched.
      throw new Error("Invalid " + fieldName + " field: \"" + SnipForError(item) + "\" is not a value, range, list or step");
    });
    // Count the selected values.
    let count = 0;
    // Walk the range.
    for (let v = minValue; v <= maxValue; v = v + 1) {
      // Count it.
      if (set[v]) {
        // One more.
        count = count + 1;
      }
    }
    // Refuse an empty set honestly.
    if (count === 0) {
      // Name the field.
      throw new Error("Invalid " + fieldName + " field: it selects no values at all");
    }
    // Hand it back.
    return { Raw: text, Restricted: true, Set: set };
  }

  // Resolve one cron value (number or name) with bounds checks.
  function ResolveCronValue(token, fieldName, nameKind, minValue, maxValue) {
    // Pure digits parse directly.
    if (/^[0-9]+$/.test(token)) {
      // The number.
      const value = parseInt(token, 10);
      // Bounds check.
      if (value < minValue || value > maxValue) {
        // Name the field.
        throw new Error("Invalid " + fieldName + " field: the value " + value + " is outside " + minValue + "-" + maxValue);
      }
      // Hand it back.
      return value;
    }
    // Month names.
    if (nameKind === "months") {
      // The month index.
      const index = cronMonthNames.indexOf(token.toUpperCase());
      // Resolved.
      if (index !== -1) {
        // One-based.
        return index + 1;
      }
      // Refuse it honestly.
      throw new Error("Invalid " + fieldName + " field: unknown name \"" + token + "\" (use JAN-DEC or 1-12)");
    }
    // Weekday names.
    if (nameKind === "dows") {
      // The weekday index.
      const index = cronDowNames.indexOf(token.toUpperCase());
      // Resolved.
      if (index !== -1) {
        // Zero-based (7 also means Sunday).
        return index;
      }
      // Refuse it honestly.
      throw new Error("Invalid " + fieldName + " field: unknown name \"" + token + "\" (use SUN-SAT or 0-7, where 7 is Sunday)");
    }
    // Other fields take numbers only.
    throw new Error("Invalid " + fieldName + " field: \"" + token + "\" is not a number between " + minValue + " and " + maxValue);
  }

  // Parse a full 5-field expression (or macro) into field results.
  function ParseCronExpression(expression) {
    // The trimmed text.
    const text = String(expression).trim();
    // The raw field text.
    let fieldsText = text;
    // Macros expand first.
    if (text.startsWith("@")) {
      // The expanded form.
      const expanded = cronMacros[text.toLowerCase()];
      // Refuse unknown macros honestly.
      if (!expanded) {
        // Name it.
        throw new Error("Unknown cron macro \"" + SnipForError(text) + "\" (supported: @yearly @annually @monthly @weekly @daily @midnight @hourly)");
      }
      // Use it.
      fieldsText = expanded;
    }
    // Split into the five fields.
    const parts = fieldsText.split(/\s+/);
    // Refuse a wrong count honestly.
    if (parts.length !== 5) {
      // Explain the shape.
      throw new Error("A cron expression needs exactly 5 fields (minute hour day-of-month month day-of-week); this one has " + parts.length);
    }
    // Parse each field.
    const minute = ParseCronField(parts[0], "minute", 0, 59, null);
    // The hour field.
    const hour = ParseCronField(parts[1], "hour", 0, 23, null);
    // The day of month.
    const dom = ParseCronField(parts[2], "day of month", 1, 31, null);
    // The month field.
    const month = ParseCronField(parts[3], "month", 1, 12, "months");
    // The day of week.
    const dow = ParseCronField(parts[4], "day of week", 0, 7, "dows");
    // Fold weekday 7 into Sunday.
    if (dow.Set[7]) {
      // Sunday already or newly marked.
      dow.Set[0] = true;
      // Clear the alias.
      dow.Set[7] = false;
    }
    // Hand the fields back.
    return { Minute: minute, Hour: hour, Dom: dom, Month: month, Dow: dow };
  }

  // List the selected values of a field compactly.
  function ListCronValues(set, minValue, maxValue, formatter) {
    // The chosen values.
    const values = [];
    // Walk the range.
    for (let v = minValue; v <= maxValue; v = v + 1) {
      // Selected.
      if (set[v]) {
        // Format it.
        values.push(formatter ? formatter(v) : String(v));
      }
    }
    // Cap the listing honestly.
    if (values.length > 10) {
      // The capped text.
      return values.slice(0, 10).join(", ") + " \u2026 and " + (values.length - 10) + " more";
    }
    // A single value.
    if (values.length <= 1) {
      // The value or the empty note.
      return values.length === 1 ? values[0] : "(none)";
    }
    // Join with "and" before the last.
    return values.slice(0, -1).join(", ") + " and " + values[values.length - 1];
  }

  // The single selected value of a field, or null.
  function SingleCronValue(set, minValue, maxValue) {
    // The found value.
    let found = null;
    // The count.
    let count = 0;
    // Walk the range.
    for (let v = minValue; v <= maxValue; v = v + 1) {
      // Selected.
      if (set[v]) {
        // Remember it.
        found = v;
        // One more.
        count = count + 1;
      }
    }
    // Only a true singleton returns a value.
    return count === 1 ? found : null;
  }

  // Describe a parsed expression in plain English.
  function DescribeCron(parsed) {
    // The singleton probes.
    const minuteOne = SingleCronValue(parsed.Minute.Set, 0, 59);
    // The hour singleton.
    const hourOne = SingleCronValue(parsed.Hour.Set, 0, 23);
    // The day-of-month singleton.
    const domOne = SingleCronValue(parsed.Dom.Set, 1, 31);
    // The weekday singleton.
    const dowOne = SingleCronValue(parsed.Dow.Set, 0, 6);
    // The time part.
    let timePart = "";
    // Pick the honest phrasing.
    if (minuteOne !== null && hourOne !== null) {
      // A fixed time.
      timePart = "at " + Pad2(hourOne) + ":" + Pad2(minuteOne);
    } else if (minuteOne !== null && !parsed.Hour.Restricted) {
      // A fixed minute of every hour.
      timePart = "at " + Pad2(minuteOne) + " minutes past every hour";
    } else if (minuteOne !== null) {
      // A fixed minute of chosen hours.
      timePart = "at " + Pad2(minuteOne) + " minutes past hour " + ListCronValues(parsed.Hour.Set, 0, 23, Pad2);
    } else if (!parsed.Minute.Restricted && hourOne !== null) {
      // Every minute of one hour.
      timePart = "every minute during hour " + Pad2(hourOne);
    } else if (!parsed.Minute.Restricted && !parsed.Hour.Restricted) {
      // Every minute.
      timePart = "every minute of every hour";
    } else {
      // The generic minute listing.
      timePart = "at minutes " + ListCronValues(parsed.Minute.Set, 0, 59, Pad2) + (!parsed.Hour.Restricted ? "" : " during hour " + ListCronValues(parsed.Hour.Set, 0, 23, Pad2));
    }
    // The day part with the classic either-or rule.
    let dayPart = "";
    // Both restricted: classic cron triggers on either match.
    if (parsed.Dom.Restricted && parsed.Dow.Restricted) {
      // The day-of-month phrase.
      const domPhrase = domOne !== null ? "on day " + domOne + " of the month" : "on days " + ListCronValues(parsed.Dom.Set, 1, 31);
      // The weekday phrase.
      const dowPhrase = dowOne !== null ? "on " + cronDowFull[dowOne] : "on " + ListCronValues(parsed.Dow.Set, 0, 6, (v) => cronDowFull[v]);
      // Either match triggers the run.
      dayPart = domPhrase + " or " + dowPhrase + " (classic cron: either match triggers the run)";
    } else if (parsed.Dom.Restricted) {
      // Day of month only.
      dayPart = domOne !== null ? "on day " + domOne + " of the month" : "on days " + ListCronValues(parsed.Dom.Set, 1, 31);
    } else if (parsed.Dow.Restricted) {
      // Weekday only.
      dayPart = dowOne !== null ? "on " + cronDowFull[dowOne] : "on " + ListCronValues(parsed.Dow.Set, 0, 6, (v) => cronDowFull[v]);
    } else {
      // Every day.
      dayPart = "on every day";
    }
    // The month part.
    let monthPart = "";
    // Restricted months get a phrase.
    if (parsed.Month.Restricted) {
      // The month singleton.
      const monthOne = SingleCronValue(parsed.Month.Set, 1, 12);
      // The phrase.
      monthPart = monthOne !== null ? "in " + cronMonthFull[monthOne - 1] : "in " + ListCronValues(parsed.Month.Set, 1, 12, (v) => cronMonthFull[v - 1]);
    }
    // Compose, capitalize and terminate.
    const sentence = [timePart, dayPart, monthPart].filter((part) => part !== "").join(" ");
    // Hand it back.
    return sentence.charAt(0).toUpperCase() + sentence.slice(1) + ".";
  }

  // Compute the next run times by a minute-stepped forward search.
  function ComputeNextRuns(parsed, wanted) {
    // The found runs.
    const runs = [];
    // The cursor, starting at the next full minute.
    const cursor = new Date();
    // Zero the seconds.
    cursor.setSeconds(0, 0);
    // Advance one minute so the current minute is never double-counted.
    cursor.setMinutes(cursor.getMinutes() + 1);
    // The 4-year horizon.
    const horizon = new Date(cursor.getTime() + 4 * 365.25 * 24 * 60 * 60 * 1000);
    // The iteration counter.
    let iterations = 0;
    // The hard bail.
    const bailAt = 2112000;
    // Whether both day fields carry restrictions (the either-or rule).
    const bothDays = parsed.Dom.Restricted && parsed.Dow.Restricted;
    // Walk minute by minute.
    while (runs.length < wanted && cursor.getTime() <= horizon.getTime()) {
      // Count the iteration.
      iterations = iterations + 1;
      // Bail honestly.
      if (iterations > bailAt) {
        // Stop.
        return { Runs: runs, Bailed: true };
      }
      // The month gate first (the rarest gate).
      if (parsed.Month.Set[cursor.getMonth() + 1]) {
        // The day gate under the classic rule.
        const domOk = parsed.Dom.Set[cursor.getDate()] === true;
        // The weekday gate.
        const dowOk = parsed.Dow.Set[cursor.getDay()] === true;
        // Either or both.
        const dayOk = bothDays ? (domOk || dowOk) : (domOk && dowOk);
        // The hour and minute gates.
        if (dayOk && parsed.Hour.Set[cursor.getHours()] && parsed.Minute.Set[cursor.getMinutes()]) {
          // Record a copy of the matched minute.
          runs.push(new Date(cursor.getTime()));
        }
      }
      // Step one minute.
      cursor.setMinutes(cursor.getMinutes() + 1);
    }
    // Hand the runs back.
    return { Runs: runs, Bailed: false };
  }

  // ---------------------------------------------------------------------------
  // UuidForge helpers.
  // ---------------------------------------------------------------------------

  // Generate a v1 (time-based) UUID's bytes: a 60-bit timestamp, a random clock sequence and a
  // fully random node whose multicast bit is set, so no MAC address is ever leaked.
  function GenerateV1Bytes() {
    // The random pool for the clock sequence and the sub-millisecond fill.
    const rnd = RandomBytes(8);
    // The 14-bit clock sequence.
    const clockSeq = (rnd[0] << 8) | rnd[1];
    // The random sub-millisecond fill (0-9999 ticks of 100 ns).
    const subTicks = ((rnd[2] << 8) | rnd[3]) % 10000;
    // The random node with the multicast bit set.
    const node = RandomBytes(6);
    // The multicast bit on the first node octet (bit 0 of the first octet).
    node[0] = node[0] | 0x01;
    // The 100-ns intervals between 1582-10-15 and 1970-01-01.
    const gregorianOffset = 122192928000000000;
    // The offset split into safe components.
    const offsetLow = gregorianOffset % 4294967296;
    // The middle 16 bits.
    const offsetMid = Math.floor(gregorianOffset / 4294967296) % 65536;
    // The top 12 bits.
    const offsetHi = Math.floor(gregorianOffset / 281474976710656) % 4096;
    // The wall clock.
    const nowMs = Date.now();
    // The 100-ns ticks since the epoch (millisecond precision plus the random fill).
    const ticks = nowMs * 10000 + subTicks;
    // The ticks split into safe components.
    const ticksLow = ticks % 4294967296;
    // The middle 16 bits.
    const ticksMid = Math.floor(ticks / 4294967296) % 65536;
    // The top 12 bits.
    const ticksHi = Math.floor(ticks / 281474976710656) % 4096;
    // Add the offset with carries.
    let timeLow = offsetLow + ticksLow;
    // The carry out of the low word.
    let carry = Math.floor(timeLow / 4294967296);
    // Reduce it.
    timeLow = timeLow % 4294967296;
    // The middle word.
    let timeMid = offsetMid + ticksMid + carry;
    // The carry out of the middle word.
    carry = Math.floor(timeMid / 65536);
    // Reduce it.
    timeMid = timeMid % 65536;
    // The top word.
    const timeHi = (offsetHi + ticksHi + carry) % 4096;
    // The output buffer.
    const bytes = new Uint8Array(16);
    // The time-low word, most significant byte first (the value is reduced below 2^32).
    bytes[0] = (timeLow >>> 24) & 255;
    // The rest of time-low.
    bytes[1] = (timeLow >>> 16) & 255;
    // The third byte.
    bytes[2] = (timeLow >>> 8) & 255;
    // The fourth byte.
    bytes[3] = timeLow & 255;
    // The time-mid word.
    bytes[4] = (timeMid >>> 8) & 255;
    // The second byte.
    bytes[5] = timeMid & 255;
    // The time-hi word with version 1.
    bytes[6] = ((timeHi >>> 8) & 0x0f) | 0x10;
    // The low byte of time-hi.
    bytes[7] = timeHi & 255;
    // The clock sequence with the RFC 4122 variant.
    bytes[8] = 0x80 | ((clockSeq >>> 8) & 0x3f);
    // The low clock byte.
    bytes[9] = clockSeq & 255;
    // The node bytes.
    for (let nodeIndex = 0; nodeIndex < 6; nodeIndex = nodeIndex + 1) {
      // Copy it.
      bytes[10 + nodeIndex] = node[nodeIndex];
    }
    // Hand the bytes back.
    return bytes;
  }

  // Generate a v4 (random) UUID's bytes.
  function GenerateV4Bytes() {
    // A fully random buffer.
    const bytes = RandomBytes(16);
    // Version 4.
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    // The RFC 4122 variant.
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    // Hand it back.
    return bytes;
  }

  // Generate a v7 (unix-ms ordered) UUID's bytes per RFC 9562.
  function GenerateV7Bytes() {
    // A fully random buffer first.
    const bytes = RandomBytes(16);
    // The unix milliseconds.
    const ms = Date.now();
    // Spread the 48-bit timestamp over the first six bytes.
    bytes[0] = Math.floor(ms / 1099511627776) & 255;
    // The second byte.
    bytes[1] = Math.floor(ms / 4294967296) & 255;
    // The third byte.
    bytes[2] = Math.floor(ms / 16777216) & 255;
    // The fourth byte.
    bytes[3] = (ms >>> 16) & 255;
    // The fifth byte.
    bytes[4] = (ms >>> 8) & 255;
    // The sixth byte.
    bytes[5] = ms & 255;
    // Version 7 in the high nibble (rand_a's low bits stay random).
    bytes[6] = (bytes[6] & 0x0f) | 0x70;
    // The RFC 4122 variant in byte 8 (rand_b's low bits stay random).
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    // Hand it back.
    return bytes;
  }

  // Render a 16-byte UUID with the requested formatting.
  function FormatUuidBytes(bytes, options) {
    // The plain hexadecimal form.
    const hex = BytesToHex(bytes);
    // The canonical dashed form.
    let text = hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
    // Uppercase on request.
    if (options.Uppercase) {
      // Apply it.
      text = text.toUpperCase();
    }
    // Hyphen removal on request.
    if (options.NoHyphens) {
      // Apply it.
      text = text.replace(/-/g, "");
    }
    // Braces on request.
    if (options.Braces) {
      // Apply them.
      text = "{" + text + "}";
    }
    // The urn prefix on request.
    if (options.Urn) {
      // Apply it.
      text = "urn:uuid:" + text;
    }
    // Hand it back.
    return text;
  }

  // Label a UUID version nibble.
  function VersionLabel(digit) {
    // The known meanings.
    if (digit === 0) {
      // NCS.
      return "NCS (obsolete)";
    }
    // Version 1 is time-based.
    if (digit === 1) {
      // Time-based.
      return "time-based";
    }
    // Version 2 is DCE security.
    if (digit === 2) {
      // DCE.
      return "DCE security";
    }
    // Version 3 is an MD5 name.
    if (digit === 3) {
      // MD5 name.
      return "name-based MD5";
    }
    // Version 4 is random.
    if (digit === 4) {
      // Random.
      return "random";
    }
    // Version 5 is a SHA-1 name.
    if (digit === 5) {
      // SHA-1 name.
      return "name-based SHA-1";
    }
    // Version 7 is unix-ms ordered.
    if (digit === 7) {
      // Unix-ms ordered.
      return "unix-ms ordered";
    }
    // Unassigned.
    return "unassigned";
  }

  // ---------------------------------------------------------------------------
  // SubnetCalc helpers.
  // ---------------------------------------------------------------------------

  // Parse a dotted IPv4 address into an unsigned 32-bit value.
  function ParseIPv4(text) {
    // The parts.
    const parts = String(text).trim().split(".");
    // Refuse a wrong octet count honestly.
    if (parts.length !== 4) {
      // Explain the shape.
      throw new Error("An IPv4 address needs exactly 4 octets separated by dots (got " + parts.length + ")");
    }
    // The octets.
    const octets = parts.map((part) => {
      // Refuse non-decimal octets honestly.
      if (!/^[0-9]{1,3}$/.test(part)) {
        // Name the octet.
        throw new Error("\"" + part + "\" is not a decimal octet 0-255");
      }
      // The number.
      const value = parseInt(part, 10);
      // Refuse an out-of-range octet honestly.
      if (value > 255) {
        // Name the octet.
        throw new Error("Octet " + part + " is above 255");
      }
      // Hand it back.
      return value;
    });
    // Combine the octets.
    return ((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0;
  }

  // Derive the prefix length of a mask value, or null when it is not contiguous.
  function PrefixFromMaskValue(value) {
    // Count the leading one bits.
    let bits = 0;
    // Walk the top bits.
    while (bits < 32 && ((value >>> (31 - bits)) & 1) === 1) {
      // One more.
      bits = bits + 1;
    }
    // The mask those bits produce.
    const rebuilt = MaskFromPrefix(bits);
    // Contiguous only when the rebuild matches.
    return rebuilt === value ? bits : null;
  }

  // Parse a dotted netmask into its prefix length.
  function ParseDottedMask(text) {
    // The numeric value.
    const value = ParseIPv4(text);
    // The prefix it represents.
    const prefix = PrefixFromMaskValue(value);
    // Refuse non-contiguous masks honestly.
    if (prefix === null) {
      // Name the mask.
      throw new Error("'" + String(text).trim() + "' is not a contiguous netmask (every 1 bit must sit left of every 0 bit)");
    }
    // Hand it back.
    return prefix;
  }

  // Compute the mask value of a prefix length.
  function MaskFromPrefix(prefix) {
    // All ones shifted, kept unsigned.
    return prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0;
  }

  // Format an unsigned 32-bit value as a dotted address.
  function FormatIPv4(value) {
    // The octets.
    return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join(".");
  }

  // Render an address as dotted binary.
  function ToBinaryIPv4(value) {
    // One 8-bit group per octet.
    return [((value >>> 24) & 255).toString(2).padStart(8, "0"), ((value >>> 16) & 255).toString(2).padStart(8, "0"), ((value >>> 8) & 255).toString(2).padStart(8, "0"), (value & 255).toString(2).padStart(8, "0")].join(".");
  }

  // Compute the class label of an address from its first octet.
  function Ipv4ClassLabel(first) {
    // Reserved this-network.
    if (first === 0) {
      // The label.
      return "Reserved (0/8, this network)";
    }
    // Loopback.
    if (first === 127) {
      // The label.
      return "Loopback (Class A range, 127/8)";
    }
    // Class A.
    if (first < 128) {
      // The label.
      return "Class A";
    }
    // Class B.
    if (first < 192) {
      // The label.
      return "Class B";
    }
    // Class C.
    if (first < 224) {
      // The label.
      return "Class C";
    }
    // Class D.
    if (first < 240) {
      // The label.
      return "Class D (multicast)";
    }
    // Class E.
    return "Class E (experimental)";
  }

  // Classify the address scope (private, loopback, reserved or public).
  function Ipv4ScopeLabel(value) {
    // The octets.
    const a = (value >>> 24) & 255;
    // The second octet.
    const b = (value >>> 16) & 255;
    // The third octet.
    const c = (value >>> 8) & 255;
    // Branch through the special ranges in order.
    if (a === 0) {
      // This network.
      return "Reserved (0/8, this network)";
    }
    // RFC 1918 10/8.
    if (a === 10) {
      // RFC 1918.
      return "Private (RFC 1918, 10/8)";
    }
    // Loopback.
    if (a === 127) {
      // Loopback.
      return "Loopback (127/8)";
    }
    // Link-local.
    if (a === 169 && b === 254) {
      // Link-local.
      return "Link-local (169.254/16)";
    }
    // RFC 1918 172.16/12.
    if (a === 172 && b >= 16 && b <= 31) {
      // RFC 1918.
      return "Private (RFC 1918, 172.16/12)";
    }
    // RFC 1918 192.168/16.
    if (a === 192 && b === 168) {
      // RFC 1918.
      return "Private (RFC 1918, 192.168/16)";
    }
    // Documentation TEST-NET-1.
    if (a === 192 && b === 0 && c === 2) {
      // Documentation.
      return "Reserved (documentation, TEST-NET-1 192.0.2/24)";
    }
    // Benchmarking.
    if (a === 198 && (b === 18 || b === 19)) {
      // Benchmarking.
      return "Reserved (benchmarking, 198.18/15)";
    }
    // Documentation TEST-NET-2.
    if (a === 198 && b === 51 && c === 100) {
      // Documentation.
      return "Reserved (documentation, TEST-NET-2 198.51.100/24)";
    }
    // Documentation TEST-NET-3.
    if (a === 203 && b === 0 && c === 113) {
      // Documentation.
      return "Reserved (documentation, TEST-NET-3 203.0.113/24)";
    }
    // Shared 100.64/10.
    if (a === 100 && b >= 64 && b <= 127) {
      // Shared.
      return "Shared (RFC 6598, 100.64/10)";
    }
    // Multicast.
    if (a >= 224 && a <= 239) {
      // Multicast.
      return "Multicast (224/4)";
    }
    // Future use.
    if (a >= 240) {
      // Future use.
      return "Reserved (240/4, future use)";
    }
    // Public.
    return "Public (globally routable)";
  }

  // ---------------------------------------------------------------------------
  // MerkleForge helpers.
  // ---------------------------------------------------------------------------

  // Hash a buffer with the named algorithm through the WebCrypto digest.
  async function HashBuffer(algorithm, buffer) {
    // The digest promise.
    const digest = await crypto.subtle.digest(algorithm, buffer);
    // Hex.
    return BytesToHex(new Uint8Array(digest));
  }

  // ---------------------------------------------------------------------------
  // The RegexLab section.
  // ---------------------------------------------------------------------------

  // Build the RegexLab tool page.
  function BuildRegexLabSection() {
    // The section container.
    const section = Floatam.Utils.El("div", "AppSection");
    // The pattern row.
    const patternRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(patternRow);
    // The pattern input.
    const patternInput = Floatam.Utils.El("input", "FindInput");
    // Configure it.
    patternInput.type = "text";
    // The placeholder.
    patternInput.placeholder = "Pattern, e.g. \\b(\\w+)@(\\w+\\.[a-z]{2,})\\b";
    // Label it.
    patternInput.setAttribute("aria-label", "Regular expression pattern");
    // Attach it.
    patternRow.appendChild(patternInput);
    // The flag checkboxes by letter.
    const flagBoxes = {};
    // The flags with their tooltips.
    [["g", "Global: find every match, not just the first"], ["i", "Ignore case"], ["m", "Multiline: ^ and $ match at line breaks"], ["s", "DotAll: . also matches line breaks"], ["u", "Unicode mode"]].forEach((pair) => {
      // The label wrapping the box.
      const wrap = document.createElement("label");
      // The checkbox.
      const box = Floatam.Utils.El("input");
      // Configure it.
      box.type = "checkbox";
      // Remember it.
      flagBoxes[pair[0]] = box;
      // Attach it.
      wrap.appendChild(box);
      // The text beside it.
      wrap.appendChild(document.createTextNode(" " + pair[0]));
      // Explain it.
      Floatam.Utils.AttachTooltip(wrap, pair[1]);
      // Attach it.
      patternRow.appendChild(wrap);
    });
    // The test text area.
    const testArea = Floatam.Utils.El("textarea", "FindArea");
    // Configure it.
    testArea.rows = 6;
    // The placeholder.
    testArea.placeholder = "Test text goes here (capped at 200,000 characters)";
    // Label it.
    testArea.setAttribute("aria-label", "Test text for the regex");
    // Attach it.
    section.appendChild(testArea);
    // The action row.
    const actionRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(actionRow);
    // The last composed explanation (for the copy button).
    let lastExplanation = "";
    // The copy explanation button.
    const copyButton = Floatam.Utils.El("button", "MiniButton", "Copy Explanation");
    // Set the type.
    copyButton.type = "button";
    // Wire it.
    copyButton.addEventListener("click", async () => {
      // Guard an empty explanation.
      if (!lastExplanation) {
        // Explain.
        Floatam.Toasts.Show("Nothing to copy yet", "Error", "Enter a pattern first");
        // Stop.
        return;
      }
      // Copy it.
      const copied = await Floatam.Utils.CopyToClipboard(lastExplanation);
      // Report.
      Floatam.Toasts.Show(copied ? "Explanation copied" : "Copy blocked", copied ? "Success" : "Error");
    });
    // Attach it.
    actionRow.appendChild(copyButton);
    // The save button.
    const saveButton = Floatam.Utils.El("button", "MiniButton", "Save Pattern");
    // Set the type.
    saveButton.type = "button";
    // Wire it.
    saveButton.addEventListener("click", () => {
      // The pattern text.
      const patternText = patternInput.value;
      // Guard it.
      if (!patternText.trim()) {
        // Explain.
        Floatam.Toasts.Show("Enter a pattern first", "Error");
        // Stop.
        return;
      }
      // Read the stored list.
      const saved = Floatam.Storage.Get("RegexLabSaved", []);
      // Append the snapshot.
      saved.push({ Id: String(Date.now()), Pattern: patternText, Flags: ReadFlags(), Sample: testArea.value });
      // Persist it.
      Floatam.Storage.Set("RegexLabSaved", saved);
      // Refresh the chips.
      RefreshSavedChips();
      // Confirm.
      Floatam.Toasts.Show("Pattern saved", "Success");
    });
    // Attach it.
    actionRow.appendChild(saveButton);
    // The result host, announced politely.
    const resultHost = Floatam.Utils.El("div");
    // Announce results.
    resultHost.setAttribute("aria-live", "polite");
    // Attach it.
    section.appendChild(resultHost);
    // The saved chips row.
    const chipsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(chipsRow);

    // Read the checked flags as a string.
    function ReadFlags() {
      // The parts.
      const parts = [];
      // The fixed order.
      ["g", "i", "m", "s", "u"].forEach((letter) => {
        // Collect the checked letters.
        if (flagBoxes[letter].checked) {
          // Keep it.
          parts.push(letter);
        }
      });
      // Join them.
      return parts.join("");
    }

    // Apply a saved flag string to the checkboxes.
    function SetFlags(flagText) {
      // The fixed order.
      ["g", "i", "m", "s", "u"].forEach((letter) => {
        // Check exactly the letters in the string.
        flagBoxes[letter].checked = flagText.indexOf(letter) !== -1;
      });
    }

    // Append the plain-English explanation of the current pattern.
    function AppendExplanation() {
      // The token lines.
      const tokenLines = ExplainRegex(patternInput.value);
      // The flags text.
      const flagsText = ReadFlags();
      // The flag notes.
      const flagNotes = [];
      // The flag legend.
      [["g", "global - find every match, not just the first"], ["i", "ignore case"], ["m", "multiline - ^ and $ match at line breaks"], ["s", "dotAll - . also matches line breaks"], ["u", "unicode mode"]].forEach((pair) => {
        // Note only the set flags.
        if (flagsText.indexOf(pair[0]) !== -1) {
          // Keep it.
          flagNotes.push(pair[0] + ": " + pair[1]);
        }
      });
      // Compose the block.
      lastExplanation = (["Pattern: /" + patternInput.value + "/" + flagsText, "", "Tokens:"].concat(tokenLines).concat(["", "Flags:"]).concat(flagNotes.length > 0 ? flagNotes : ["(none set)"])).join("\n");
      // The heading.
      AddHeading(resultHost, "Pattern explanation");
      // The block.
      resultHost.appendChild(Floatam.Utils.El("div", "CodeBlock", lastExplanation));
    }

    // Rebuild the saved-pattern chips.
    function RefreshSavedChips() {
      // Clear the row.
      chipsRow.textContent = "";
      // The saved list.
      const saved = Floatam.Storage.Get("RegexLabSaved", []);
      // The honest empty note.
      if (saved.length === 0) {
        // The note.
        const note = Floatam.Utils.El("span", "", "No saved patterns yet - Save Pattern keeps one here.");
        // Attach it.
        chipsRow.appendChild(note);
        // Done.
        return;
      }
      // One chip pair per entry.
      saved.forEach((entry) => {
        // The chip label.
        const label = entry.Pattern + "  /" + (entry.Flags || "");
        // The trimmed label.
        const shown = label.length > 28 ? label.slice(0, 28) + "\u2026" : label;
        // The reload chip.
        const chip = Floatam.Utils.El("button", "MiniButton", shown);
        // Set the type.
        chip.type = "button";
        // Explain it.
        Floatam.Utils.AttachTooltip(chip, "Load this pattern, its flags and its sample text");
        // Wire the reload.
        chip.addEventListener("click", () => {
          // Load the pattern.
          patternInput.value = entry.Pattern;
          // Apply the flags.
          SetFlags(entry.Flags || "");
          // Load the sample.
          testArea.value = entry.Sample || "";
          // Re-run.
          runAnalysis();
        });
        // Attach it.
        chipsRow.appendChild(chip);
        // The remove chip.
        const removeChip = Floatam.Utils.El("button", "MiniButton", "\u00d7");
        // Set the type.
        removeChip.type = "button";
        // Label it.
        removeChip.setAttribute("aria-label", "Remove the saved pattern " + shown);
        // Wire the removal.
        removeChip.addEventListener("click", () => {
          // Drop the entry.
          Floatam.Storage.Set("RegexLabSaved", Floatam.Storage.Get("RegexLabSaved", []).filter((candidate) => candidate.Id !== entry.Id));
          // Refresh.
          RefreshSavedChips();
          // Confirm.
          Floatam.Toasts.Show("Pattern removed", "Success");
        });
        // Attach it.
        chipsRow.appendChild(removeChip);
      });
    }

    // The debounced analysis run.
    const runAnalysis = Floatam.Utils.Debounce(function () {
      // The pattern text.
      const patternText = patternInput.value;
      // The flags string.
      const flagsText = ReadFlags();
      // The raw test text.
      const rawText = testArea.value;
      // Reset the result host.
      resultHost.textContent = "";
      // Guard the fully empty state.
      if (patternText === "" && rawText.trim() === "") {
        // The hint.
        resultHost.appendChild(Floatam.Utils.El("div", "", "Enter a pattern and some test text to see match highlighting, a group table and a plain-English explanation."));
        // Done.
        return;
      }
      // The working text.
      let workText = rawText;
      // The truncation notice text.
      let noticeText = "";
      // Cap the test text honestly.
      if (rawText.length > 200000) {
        // Truncate it.
        workText = rawText.slice(0, 200000);
        // The notice.
        noticeText = "The test text was truncated to 200,000 characters (it had " + rawText.length.toLocaleString("en-US") + ").";
      }
      // Compile the pattern.
      let regex = null;
      try {
        // Build it.
        regex = new RegExp(patternText, flagsText);
      } catch (compileError) {
        // The red inline error with the browser's own message.
        ShowErrorLine(resultHost, "Invalid regex: " + (compileError.message || String(compileError)));
        // Still explain what can be explained (the walker never throws).
        AppendExplanation();
        // Done.
        return;
      }
      // The collected matches.
      const matches = [];
      // The count cap.
      const cap = 5000;
      // Whether the cap cut the count.
      let capped = false;
      // Collect with the global flag, or a single exec without it.
      if (flagsText.indexOf("g") !== -1) {
        // Iterate every match.
        for (const match of workText.matchAll(regex)) {
          // Stop at the cap.
          if (matches.length >= cap) {
            // Note it.
            capped = true;
            // Stop.
            break;
          }
          // Keep the match.
          matches.push({ Index: match.index, Text: match[0], Groups: match });
        }
      } else {
        // A single exec.
        const single = regex.exec(workText);
        // Keep it when present.
        if (single) {
          // Keep it.
          matches.push({ Index: single.index, Text: single[0], Groups: single });
        }
      }
      // The notice lines.
      const notices = [];
      // The truncation notice.
      if (noticeText !== "") {
        // Keep it.
        notices.push(noticeText);
      }
      // The global-flag hint.
      if (flagsText.indexOf("g") === -1) {
        // Keep it.
        notices.push("The g flag is off: only the first match is reported.");
      }
      // The cap notice.
      if (capped) {
        // Keep it.
        notices.push("Match counting stopped at the 5,000 cap (more matches may exist).");
      }
      // Show the notices.
      notices.forEach((notice) => {
        // The line.
        resultHost.appendChild(Floatam.Utils.El("div", "", notice));
      });
      // The highlighted preview.
      AddHeading(resultHost, "Match preview");
      // The preview block.
      const preview = Floatam.Utils.El("div", "CodeBlock");
      // Fill it: user text is escaped before entering the markup.
      preview.innerHTML = BuildHighlightHtml(workText, matches);
      // Attach it.
      resultHost.appendChild(preview);
      // The matches summary.
      AddHeading(resultHost, "Matches");
      // The summary line.
      resultHost.appendChild(Floatam.Utils.El("div", "", matches.length === 0 ? "No matches." : matches.length + " match" + (matches.length === 1 ? "" : "es") + " found."));
      // The table when matches exist.
      if (matches.length > 0) {
        // The table.
        const table = BuildTable(["#", "Match", "Position", "Capture groups"]);
        // The row display cap.
        const rowCap = 200;
        // Add the rows.
        matches.slice(0, rowCap).forEach((match, matchIndex) => {
          // The row.
          AddRow(table.Table, [String(matchIndex + 1), match.Text === "" ? "(empty match)" : match.Text, String(match.Index) + " (0-based)", DescribeGroups(match)]);
        });
        // Attach the scroll wrapper.
        resultHost.appendChild(table.Scroll);
        // The honest row cap note.
        if (matches.length > rowCap) {
          // The note.
          resultHost.appendChild(Floatam.Utils.El("div", "", "Showing the first " + rowCap + " of " + matches.length + " matches."));
        }
      }
      // The explanation block.
      AppendExplanation();
    }, 200);

    // Run the analysis on every pattern, flag or text change.
    patternInput.addEventListener("input", () => runAnalysis());
    // The text area.
    testArea.addEventListener("input", () => runAnalysis());
    // The flag boxes.
    ["g", "i", "m", "s", "u"].forEach((letter) => {
      // Re-run on flag changes.
      flagBoxes[letter].addEventListener("change", () => runAnalysis());
    });
    // The initial chips render.
    RefreshSavedChips();
    // The initial run.
    runAnalysis();
    // Hand the section back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // The DataConverter section.
  // ---------------------------------------------------------------------------

  // Build the DataConverter tool page.
  function BuildDataConverterSection() {
    // The section container.
    const section = Floatam.Utils.El("div", "AppSection");
    // The format row.
    const formatRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(formatRow);
    // The lead label.
    formatRow.appendChild(Floatam.Utils.El("span", "", "Input format:"));
    // The input format buttons.
    const formatButtons = {};
    // The current input format.
    let inputFormat = "JSON";
    // The status host, announced politely (this page's result host).
    const statusHost = Floatam.Utils.El("div");
    // Announce conversion results.
    statusHost.setAttribute("aria-live", "polite");
    // The input document area.
    const inputArea = Floatam.Utils.El("textarea", "FindArea");
    // Configure it.
    inputArea.rows = 8;
    // The placeholder.
    inputArea.placeholder = "Paste a JSON, YAML or TOML document (pick its format with the toggles above)";
    // Label it.
    inputArea.setAttribute("aria-label", "The document to convert");
    // Attach it.
    section.appendChild(inputArea);
    // The conversion row.
    const convertRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(convertRow);
    // One target button per format.
    ["JSON", "YAML", "TOML"].forEach((format) => {
      // The button.
      const convertButton = Floatam.Utils.El("button", "MiniButton", "To " + format);
      // Set the type.
      convertButton.type = "button";
      // Wire it.
      convertButton.addEventListener("click", () => ConvertTo(format));
      // Attach it.
      convertRow.appendChild(convertButton);
    });
    // Attach the status host after the buttons.
    section.appendChild(statusHost);
    // The output panel host.
    const outputHost = Floatam.Utils.El("div");
    // Attach it.
    section.appendChild(outputHost);
    // The output controller.
    const output = Floatam.AppKit.BuildOutputPanel(outputHost);

    // The honest per-format subset note.
    function FormatSubsetNote(format) {
      // JSON.
      if (format === "JSON") {
        // The note.
        return "Parsed with JSON.parse.";
      }
      // YAML.
      if (format === "YAML") {
        // The note.
        return "Subset parser: 2-space block maps and lists, quoted strings, numbers, booleans, null/~ and # comments, plus anchors (&), aliases (*) and merge keys (<<); flow style, block scalars, tags and multi-document are refused with the line number."
      }
      // TOML.
      return "Subset parser: [table] and [a.b] headers, [[array]] tables, key = value with basic and literal strings, numbers, booleans, datetimes as strings, multiline arrays and # comments; inline tables and dotted keys are refused with the line number.";
    }

    // Apply a format selection.
    function SetInputFormat(format) {
      // Store it.
      inputFormat = format;
      // Move the active class.
      ["JSON", "YAML", "TOML"].forEach((name) => {
        // Toggle.
        formatButtons[name].classList.toggle("Active", name === format);
      });
      // Note the grammar honestly.
      statusHost.textContent = "";
      // The note line.
      statusHost.appendChild(Floatam.Utils.El("div", "", "Input format: " + format + ". " + FormatSubsetNote(format)));
    }

    // Convert from the current input format into the target.
    function ConvertTo(targetFormat) {
      // The input text.
      const inputText = inputArea.value;
      // Guard empty input.
      if (inputText.trim() === "") {
        // Explain.
        Floatam.Toasts.Show("Enter a document first", "Error", "Paste one above, then pick a target");
        // Stop.
        return;
      }
      // Reset the status host.
      statusHost.textContent = "";
      // Parse the input.
      let parsed = null;
      try {
        // Parse it.
        parsed = ParseByFormat(inputFormat, inputText);
      } catch (parseError) {
        // The red inline error.
        ShowErrorLine(statusHost, parseError.message || String(parseError));
        // Toast it.
        Floatam.Toasts.Show("Could not parse the " + inputFormat + " input", "Error", parseError.message || String(parseError));
        // Stop.
        return;
      }
      // Serialize to the target.
      let outText = "";
      try {
        // Emit it.
        outText = SerializeByFormat(targetFormat, parsed);
      } catch (emitError) {
        // The red inline error.
        ShowErrorLine(statusHost, emitError.message || String(emitError));
        // Toast it.
        Floatam.Toasts.Show("Cannot convert to " + targetFormat, "Error", emitError.message || String(emitError));
        // Stop.
        return;
      }
      // The file extension per target.
      const extensionByFormat = { JSON: "json", YAML: "yaml", TOML: "toml" };
      // Show the converted document.
      output.ShowText(outText, "Converted." + extensionByFormat[targetFormat]);
      // Run the round-trip guard.
      const guardText = RunRoundTripGuard(parsed, outText, targetFormat);
      // The status line.
      statusHost.appendChild(Floatam.Utils.El("div", "", "Converted " + inputFormat + " \u2192 " + targetFormat + " (" + outText.length + " characters)."));
      // The guard line.
      statusHost.appendChild(Floatam.Utils.El("div", "", guardText));
      // A warning toasts as Info (the conversion itself succeeded).
      if (guardText.indexOf("warning") !== -1) {
        // Warn honestly.
        Floatam.Toasts.Show("Round-trip warning", "Info", guardText);
      } else {
        // Confirm.
        Floatam.Toasts.Show("Converted to " + targetFormat, "Success", guardText);
      }
    }

    // Build the three toggles.
    ["JSON", "YAML", "TOML"].forEach((format) => {
      // The toggle button.
      const toggle = Floatam.Utils.El("button", "MiniButton", format);
      // Set the type.
      toggle.type = "button";
      // Wire the selection.
      toggle.addEventListener("click", () => SetInputFormat(format));
      // Remember it.
      formatButtons[format] = toggle;
      // Attach it.
      formatRow.appendChild(toggle);
    });
    // Apply the initial selection.
    SetInputFormat("JSON");
    // Hand the section back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // The CronLab section.
  // ---------------------------------------------------------------------------

  // Build the CronLab tool page.
  function BuildCronLabSection() {
    // The section container.
    const section = Floatam.Utils.El("div", "AppSection");
    // The expression row.
    const expressionRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(expressionRow);
    // The expression input.
    const expressionInput = Floatam.Utils.El("input", "FindInput");
    // Configure it.
    expressionInput.type = "text";
    // The placeholder.
    expressionInput.placeholder = "15 3 * 3 * (or @daily, */10 8-17 * * MON-FRI)";
    // Label it.
    expressionInput.setAttribute("aria-label", "Cron expression");
    // The initial demo value.
    expressionInput.value = "15 3 * 3 *";
    // Attach it.
    expressionRow.appendChild(expressionInput);
    // The last description (for the copy button).
    let lastDescription = "";
    // The copy description button.
    const copyButton = Floatam.Utils.El("button", "MiniButton", "Copy Description");
    // Set the type.
    copyButton.type = "button";
    // Wire it.
    copyButton.addEventListener("click", async () => {
      // Guard an empty description.
      if (!lastDescription) {
        // Explain.
        Floatam.Toasts.Show("Nothing to copy yet", "Error", "Enter an expression first");
        // Stop.
        return;
      }
      // Copy it.
      const copied = await Floatam.Utils.CopyToClipboard(lastDescription);
      // Report.
      Floatam.Toasts.Show(copied ? "Description copied" : "Copy blocked", copied ? "Success" : "Error");
    });
    // Attach it.
    expressionRow.appendChild(copyButton);
    // The save button.
    const saveButton = Floatam.Utils.El("button", "MiniButton", "Save Expression");
    // Set the type.
    saveButton.type = "button";
    // Wire it.
    saveButton.addEventListener("click", () => {
      // The expression text.
      const expressionText = expressionInput.value.trim();
      // Guard it.
      if (!expressionText) {
        // Explain.
        Floatam.Toasts.Show("Enter an expression first", "Error");
        // Stop.
        return;
      }
      // Read the stored list.
      const saved = Floatam.Storage.Get("CronLabSaved", []);
      // Append the snapshot.
      saved.push({ Id: String(Date.now()), Expression: expressionText });
      // Persist it.
      Floatam.Storage.Set("CronLabSaved", saved);
      // Refresh the chips.
      RefreshSavedChips();
      // Confirm.
      Floatam.Toasts.Show("Expression saved", "Success");
    });
    // Attach it.
    expressionRow.appendChild(saveButton);
    // The result host, announced politely.
    const resultHost = Floatam.Utils.El("div");
    // Announce results.
    resultHost.setAttribute("aria-live", "polite");
    // Attach it.
    section.appendChild(resultHost);
    // The saved chips row.
    const chipsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(chipsRow);

    // Rebuild the saved-expression chips.
    function RefreshSavedChips() {
      // Clear the row.
      chipsRow.textContent = "";
      // The saved list.
      const saved = Floatam.Storage.Get("CronLabSaved", []);
      // The honest empty note.
      if (saved.length === 0) {
        // The note.
        const note = Floatam.Utils.El("span", "", "No saved expressions yet - Save Expression keeps one here.");
        // Attach it.
        chipsRow.appendChild(note);
        // Done.
        return;
      }
      // One chip pair per entry.
      saved.forEach((entry) => {
        // The trimmed label.
        const shown = entry.Expression.length > 24 ? entry.Expression.slice(0, 24) + "\u2026" : entry.Expression;
        // The reload chip.
        const chip = Floatam.Utils.El("button", "MiniButton", shown);
        // Set the type.
        chip.type = "button";
        // Explain it.
        Floatam.Utils.AttachTooltip(chip, "Load this expression");
        // Wire the reload.
        chip.addEventListener("click", () => {
          // Load it.
          expressionInput.value = entry.Expression;
          // Re-run.
          runCron();
        });
        // Attach it.
        chipsRow.appendChild(chip);
        // The remove chip.
        const removeChip = Floatam.Utils.El("button", "MiniButton", "\u00d7");
        // Set the type.
        removeChip.type = "button";
        // Label it.
        removeChip.setAttribute("aria-label", "Remove the saved expression " + shown);
        // Wire the removal.
        removeChip.addEventListener("click", () => {
          // Drop the entry.
          Floatam.Storage.Set("CronLabSaved", Floatam.Storage.Get("CronLabSaved", []).filter((candidate) => candidate.Id !== entry.Id));
          // Refresh.
          RefreshSavedChips();
          // Confirm.
          Floatam.Toasts.Show("Expression removed", "Success");
        });
        // Attach it.
        chipsRow.appendChild(removeChip);
      });
    }

    // The debounced cron run.
    const runCron = Floatam.Utils.Debounce(function () {
      // Reset the result host.
      resultHost.textContent = "";
      // The raw expression.
      const raw = expressionInput.value.trim();
      // Guard the empty state.
      if (raw === "") {
        // The hint.
        resultHost.appendChild(Floatam.Utils.El("div", "", "Enter a cron expression (5 fields or an @macro)."));
        // Done.
        return;
      }
      // Parse it.
      let parsed = null;
      try {
        // Parse it.
        parsed = ParseCronExpression(raw);
      } catch (cronError) {
        // The red inline error naming the bad field.
        ShowErrorLine(resultHost, cronError.message || String(cronError));
        // Done.
        return;
      }
      // The description.
      const description = DescribeCron(parsed);
      // Keep it for the copy button.
      lastDescription = description;
      // The description block.
      AddHeading(resultHost, "Human-readable description");
      // Show it.
      resultHost.appendChild(Floatam.Utils.El("div", "CodeBlock", description));
      // The next runs.
      const nextRuns = ComputeNextRuns(parsed, 8);
      // The heading.
      AddHeading(resultHost, "Next run times (up to 8)");
      // No runs found.
      if (nextRuns.Runs.length === 0) {
        // The honest note.
        resultHost.appendChild(Floatam.Utils.El("div", "", "No run times found within the 4-year search window - this expression may never fire (for example a day-of-month that no month has)."));
      } else {
        // The table.
        const table = BuildTable(["#", "Date", "Time", "Weekday"]);
        // One row per run.
        nextRuns.Runs.forEach((run, index) => {
          // The formatted stamp.
          const stamp = Floatam.Utils.FormatTimestamp(run);
          // The row.
          AddRow(table.Table, [String(index + 1), stamp.slice(0, 10), stamp.slice(11, 16), cronDowFull[run.getDay()]]);
        });
        // Attach the scroll wrapper.
        resultHost.appendChild(table.Scroll);
      }
      // The bail note.
      if (nextRuns.Bailed) {
        // The honest note.
        resultHost.appendChild(Floatam.Utils.El("div", "", "The forward search bailed after 2,112,000 iterations without finding enough runs."));
      }
      // The field breakdown.
      AddHeading(resultHost, "Field breakdown");
      // The table.
      const fields = BuildTable(["Field", "Raw", "Interpreted"]);
      // One row per field.
      AddRow(fields.Table, ["minute", parsed.Minute.Raw, parsed.Minute.Restricted ? "at minutes " + ListCronValues(parsed.Minute.Set, 0, 59, Pad2) : "every minute"]);
      // The hour row.
      AddRow(fields.Table, ["hour", parsed.Hour.Raw, parsed.Hour.Restricted ? "at hours " + ListCronValues(parsed.Hour.Set, 0, 23, Pad2) : "every hour"]);
      // The day-of-month row.
      AddRow(fields.Table, ["day of month", parsed.Dom.Raw, parsed.Dom.Restricted ? "on days " + ListCronValues(parsed.Dom.Set, 1, 31) : "every day of the month"]);
      // The month row.
      AddRow(fields.Table, ["month", parsed.Month.Raw, parsed.Month.Restricted ? "in " + ListCronValues(parsed.Month.Set, 1, 12, (v) => cronMonthFull[v - 1]) : "every month"]);
      // The weekday row.
      AddRow(fields.Table, ["day of week", parsed.Dow.Raw, parsed.Dow.Restricted ? "on " + ListCronValues(parsed.Dow.Set, 0, 6, (v) => cronDowFull[v]) : "every weekday"]);
      // Attach the scroll wrapper.
      resultHost.appendChild(fields.Scroll);
    }, 200);

    // Run on every expression change.
    expressionInput.addEventListener("input", () => runCron());
    // The initial chips render.
    RefreshSavedChips();
    // The initial run.
    runCron();
    // Hand the section back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // The UuidForge section.
  // ---------------------------------------------------------------------------

  // Build the UuidForge tool page.
  function BuildUuidForgeSection() {
    // The section container.
    const section = Floatam.Utils.El("div", "AppSection");
    // The version radios.
    const versionRadios = [];
    // The version row.
    const versionRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(versionRow);
    // The lead label.
    versionRow.appendChild(Floatam.Utils.El("span", "", "Version:"));
    // The three versions with their notes.
    [["1", "v1 time-based"], ["4", "v4 random"], ["7", "v7 unix-ms ordered"]].forEach((pair) => {
      // The label wrapping the radio.
      const wrap = document.createElement("label");
      // The radio.
      const radio = Floatam.Utils.El("input");
      // Configure it.
      radio.type = "radio";
      // The group name.
      radio.name = "UuidVersion";
      // The value.
      radio.value = pair[0];
      // Check v4 by default.
      radio.checked = pair[0] === "4";
      // Remember it.
      versionRadios.push(radio);
      // Attach it.
      wrap.appendChild(radio);
      // The text beside it.
      wrap.appendChild(document.createTextNode(" " + pair[1]));
      // Attach it.
      versionRow.appendChild(wrap);
    });
    // The options row.
    const optionsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(optionsRow);
    // The count field with the design-system stepper (no native spinner chrome).
    const countField = Floatam.Utils.CreateNumberField({ Min: 1, Max: 10000, Step: 1, Value: 10, Width: 120, Label: "How many UUIDs to generate (1-10,000)" });
    // The real input element the generator reads.
    const countInput = countField.Input;
    // Attach the styled wrapper.
    optionsRow.appendChild(countField.Root);
    // The formatting checkboxes.
    const upperBox = Floatam.Utils.El("input");
    // Configure it.
    upperBox.type = "checkbox";
    // The label.
    const upperWrap = document.createElement("label");
    // Attach the box.
    upperWrap.appendChild(upperBox);
    // The text.
    upperWrap.appendChild(document.createTextNode(" uppercase"));
    // Explain it.
    Floatam.Utils.AttachTooltip(upperWrap, "Render the hex in upper case");
    // Attach it.
    optionsRow.appendChild(upperWrap);
    // The hyphen box.
    const hyphenBox = Floatam.Utils.El("input");
    // Configure it.
    hyphenBox.type = "checkbox";
    // The label.
    const hyphenWrap = document.createElement("label");
    // Attach the box.
    hyphenWrap.appendChild(hyphenBox);
    // The text.
    hyphenWrap.appendChild(document.createTextNode(" remove hyphens"));
    // Explain it.
    Floatam.Utils.AttachTooltip(hyphenWrap, "Drop the four dashes");
    // Attach it.
    optionsRow.appendChild(hyphenWrap);
    // The brace box.
    const braceBox = Floatam.Utils.El("input");
    // Configure it.
    braceBox.type = "checkbox";
    // The label.
    const braceWrap = document.createElement("label");
    // Attach the box.
    braceWrap.appendChild(braceBox);
    // The text.
    braceWrap.appendChild(document.createTextNode(" wrap in braces"));
    // Explain it.
    Floatam.Utils.AttachTooltip(braceWrap, "Surround each value with { }");
    // Attach it.
    optionsRow.appendChild(braceWrap);
    // The urn box.
    const urnBox = Floatam.Utils.El("input");
    // Configure it.
    urnBox.type = "checkbox";
    // The label.
    const urnWrap = document.createElement("label");
    // Attach the box.
    urnWrap.appendChild(urnBox);
    // The text.
    urnWrap.appendChild(document.createTextNode(" urn: prefix"));
    // Explain it.
    Floatam.Utils.AttachTooltip(urnWrap, "Prefix each value with urn:uuid:");
    // Attach it.
    optionsRow.appendChild(urnWrap);
    // The action row.
    const actionRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(actionRow);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "MiniButton", "Generate");
    // Set the type.
    generateButton.type = "button";
    // Wire it.
    generateButton.addEventListener("click", () => GenerateBatch());
    // Attach it.
    actionRow.appendChild(generateButton);
    // The copy button.
    const copyButton = Floatam.Utils.El("button", "MiniButton", "Copy");
    // Set the type.
    copyButton.type = "button";
    // Wire it.
    copyButton.addEventListener("click", async () => {
      // Guard an empty output.
      if (!outputArea.value) {
        // Explain.
        Floatam.Toasts.Show("Nothing to copy yet", "Error", "Generate a batch first");
        // Stop.
        return;
      }
      // Copy it.
      const copied = await Floatam.Utils.CopyToClipboard(outputArea.value);
      // Report.
      Floatam.Toasts.Show(copied ? "Copied to clipboard" : "Copy blocked", copied ? "Success" : "Error");
    });
    // Attach it.
    actionRow.appendChild(copyButton);
    // The download button.
    const downloadButton = Floatam.Utils.El("button", "MiniButton", "Download");
    // Set the type.
    downloadButton.type = "button";
    // Wire it.
    downloadButton.addEventListener("click", () => {
      // Guard an empty output.
      if (!outputArea.value) {
        // Explain.
        Floatam.Toasts.Show("Nothing to download yet", "Error", "Generate a batch first");
        // Stop.
        return;
      }
      // Download it.
      Floatam.Utils.DownloadBlob(new Blob([outputArea.value], { type: "text/plain;charset=utf-8" }), "uuids.txt");
    });
    // Attach it.
    actionRow.appendChild(downloadButton);
    // The honesty note about v1 and v7.
    section.appendChild(Floatam.Utils.El("div", "", "v1 nodes are fully random with the multicast bit set, so no MAC address is ever leaked; the timestamp is millisecond-precision with a random sub-millisecond fill. v7 follows RFC 9562: a 48-bit unix-millisecond timestamp, rand_a, the variant bits and rand_b."));
    // The output area.
    const outputArea = Floatam.Utils.El("textarea", "FindArea");
    // Configure it.
    outputArea.rows = 8;
    // Keep it read-only.
    outputArea.readOnly = true;
    // The placeholder.
    outputArea.placeholder = "Generated UUIDs appear here, one per line";
    // Label it.
    outputArea.setAttribute("aria-label", "Generated UUIDs");
    // Attach it.
    section.appendChild(outputArea);
    // The result host, announced politely (status plus validation).
    const statusHost = Floatam.Utils.El("div");
    // Announce results.
    statusHost.setAttribute("aria-live", "polite");
    // Attach it.
    section.appendChild(statusHost);
    // The status line.
    const statusLine = Floatam.Utils.El("div", "", "No UUIDs generated yet.");
    // The validation host.
    const validationHost = Floatam.Utils.El("div");
    // Attach both children.
    statusHost.appendChild(statusLine);
    // The validation host.
    statusHost.appendChild(validationHost);
    // The validate heading.
    AddHeading(section, "Validate pasted UUIDs");
    // The validate area.
    const validateArea = Floatam.Utils.El("textarea", "FindArea");
    // Configure it.
    validateArea.rows = 4;
    // The placeholder.
    validateArea.placeholder = "Paste UUIDs to check, one per line (braces and urn:uuid: prefixes are accepted)";
    // Label it.
    validateArea.setAttribute("aria-label", "UUIDs to validate, one per line");
    // Attach it.
    section.appendChild(validateArea);
    // The validate row.
    const validateRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(validateRow);
    // The validate button.
    const validateButton = Floatam.Utils.El("button", "MiniButton", "Validate");
    // Set the type.
    validateButton.type = "button";
    // Wire it.
    validateButton.addEventListener("click", () => ValidateList());
    // Attach it.
    validateRow.appendChild(validateButton);

    // Read the chosen version from the radios.
    function VersionValue() {
      // The chosen value.
      let chosen = "4";
      // Walk the radios.
      versionRadios.forEach((radio) => {
        // Collect the checked one.
        if (radio.checked) {
          // Remember it.
          chosen = radio.value;
        }
      });
      // Hand it back.
      return chosen;
    }

    // Read the formatting checkboxes.
    function ReadFormatOptions() {
      // The options object.
      return { Uppercase: upperBox.checked, NoHyphens: hyphenBox.checked, Braces: braceBox.checked, Urn: urnBox.checked };
    }

    // The generate handler, chunked so 10,000 items never freeze the page.
    async function GenerateBatch() {
      // Guard the RNG honestly.
      if (!window.crypto || !window.crypto.getRandomValues) {
        // Explain.
        Floatam.Toasts.Show("No crypto RNG", "Error", "This browser does not expose crypto.getRandomValues");
        // Stop.
        return;
      }
      // The requested count.
      const requested = parseInt(countInput.value, 10);
      // Guard a missing number.
      if (isNaN(requested)) {
        // Explain.
        Floatam.Toasts.Show("Enter a count between 1 and 10,000", "Error");
        // Stop.
        return;
      }
      // The honest clamp.
      const count = Floatam.Utils.Clamp(requested, 1, 10000);
      // Note a clamp.
      if (count !== requested) {
        // The note.
        statusLine.textContent = "The count was clamped from " + requested + " to the 1-10,000 range.";
      }
      // The chosen version.
      const version = VersionValue();
      // The formatting options.
      const options = ReadFormatOptions();
      // The start time.
      const startedAt = Date.now();
      // The output parts.
      const parts = [];
      // Fill in chunks of 2,000 with a yield in between.
      for (let index = 0; index < count; index = index + 1) {
        // Stop when the window closed under the loop.
        if (windowClosed) {
          // Stop silently; the DOM is gone.
          return;
        }
        // The bytes for this version.
        const bytes = version === "1" ? GenerateV1Bytes() : version === "7" ? GenerateV7Bytes() : GenerateV4Bytes();
        // Format it.
        parts.push(FormatUuidBytes(bytes, options));
        // Yield every 2,000 items.
        if ((index + 1) % 2000 === 0 && index + 1 < count) {
          // Announce progress politely.
          statusLine.textContent = "Generated " + (index + 1) + " of " + count + "\u2026";
          // Let the page breathe.
          await Floatam.Utils.Sleep(0);
        }
      }
      // The full text.
      const text = parts.join("\n");
      // Show it.
      outputArea.value = text;
      // The elapsed milliseconds.
      const elapsed = Date.now() - startedAt;
      // Announce the result.
      statusLine.textContent = "Generated " + count + " version-" + version + " UUIDs in " + elapsed + " ms; the output box holds " + text.length.toLocaleString("en-US") + " characters.";
      // Confirm.
      Floatam.Toasts.Show("Generated " + count + " UUIDs", "Success");
    }

    // Validate the pasted list.
    function ValidateList() {
      // Reset the validation host.
      validationHost.textContent = "";
      // The pasted lines.
      const rawLines = validateArea.value.split(/\r?\n/);
      // The table.
      const table = BuildTable(["#", "Input", "Version", "Variant", "Verdict"]);
      // The counts.
      let validCount = 0;
      // The invalid count.
      let invalidCount = 0;
      // Walk the lines.
      rawLines.forEach((rawLine, index) => {
        // The trimmed line.
        const line = rawLine.trim();
        // Skip blank lines honestly.
        if (line === "") {
          // Skip it.
          return;
        }
        // The working copy.
        let work = line;
        // Strip braces.
        if (work.startsWith("{") && work.endsWith("}")) {
          // Strip them.
          work = work.slice(1, -1);
        }
        // Strip the urn prefix.
        if (work.toLowerCase().startsWith("urn:uuid:")) {
          // Strip it.
          work = work.slice(9);
        }
        // The strict shape.
        if (!/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(work)) {
          // Count it.
          invalidCount = invalidCount + 1;
          // The row.
          AddRow(table.Table, [String(index + 1), SnipForError(line), "-", "-", "Invalid (not a UUID shape)"]);
          // Done with this line.
          return;
        }
        // The version nibble (the first character of the third group).
        const versionDigit = parseInt(work[14], 16);
        // The variant character (the first character of the fourth group).
        const variantDigit = parseInt(work[19], 16);
        // The variant label.
        const variantLabel = variantDigit >= 8 && variantDigit < 12 ? "RFC 4122" : variantDigit < 8 ? "NCS (backward compatibility)" : variantDigit < 14 ? "Microsoft" : "Reserved";
        // Count it.
        validCount = validCount + 1;
        // The row.
        AddRow(table.Table, [String(index + 1), line, "v" + versionDigit + " (" + VersionLabel(versionDigit) + ")", variantLabel, "Valid"]);
      });
      // Nothing pasted.
      if (validCount + invalidCount === 0) {
        // The hint.
        validationHost.appendChild(Floatam.Utils.El("div", "", "Paste one UUID per line above and press Validate."));
        // Done.
        return;
      }
      // The summary.
      validationHost.appendChild(Floatam.Utils.El("div", "", validCount + " valid, " + invalidCount + " invalid."));
      // Attach the table.
      validationHost.appendChild(table.Scroll);
    }

    // Hand the section back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // The SubnetCalc section.
  // ---------------------------------------------------------------------------

  // Build the SubnetCalc tool page.
  function BuildSubnetCalcSection() {
    // The section container.
    const section = Floatam.Utils.El("div", "AppSection");
    // The address row.
    const addressRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(addressRow);
    // The address input.
    const addressInput = Floatam.Utils.El("input", "FindInput");
    // Configure it.
    addressInput.type = "text";
    // The placeholder.
    addressInput.placeholder = "Address, e.g. 192.168.1.10";
    // The demo value.
    addressInput.value = "192.168.1.10";
    // Label it.
    addressInput.setAttribute("aria-label", "IPv4 address");
    // Attach it.
    addressRow.appendChild(addressInput);
    // The prefix field with the design-system stepper (no native spinner chrome).
    const prefixField = Floatam.Utils.CreateNumberField({ Min: 0, Max: 32, Step: 1, Value: 24, Width: 90, Label: "Prefix length 0-32" });
    // The real input element the calculator reads.
    const prefixInput = prefixField.Input;
    // Attach the styled wrapper.
    addressRow.appendChild(prefixField.Root);
    // The mask input.
    const maskInput = Floatam.Utils.El("input", "FindInput");
    // Configure it.
    maskInput.type = "text";
    // The placeholder.
    maskInput.placeholder = "Dotted netmask, e.g. 255.255.255.0";
    // The demo value.
    maskInput.value = "255.255.255.0";
    // Label it.
    maskInput.setAttribute("aria-label", "Dotted netmask");
    // Attach it.
    addressRow.appendChild(maskInput);
    // The split row.
    const splitRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(splitRow);
    // The subnet count input.
    // The subnet-count field with the design-system stepper.
    const subnetCountField = Floatam.Utils.CreateNumberField({ Min: 1, Max: 1024, Step: 1, Value: 4, Width: 90, Label: "Number of subnets to create" });
    // The real input element the splitter reads.
    const subnetCountInput = subnetCountField.Input;
    // Attach the styled wrapper.
    splitRow.appendChild(subnetCountField.Root);
    // The hosts-per-subnet input.
    // The hosts field (read-only derived readout) with the design-system stepper.
    const hostsField = Floatam.Utils.CreateNumberField({ Min: 0, Max: 16777216, Step: 1, Value: 0, Width: 110, Label: "Usable hosts per subnet (derived)" });
    // The real input element the splitter paints.
    const hostsInput = hostsField.Input;
    // Attach the styled wrapper.
    splitRow.appendChild(hostsField.Root);
    // The list button.
    const listButton = Floatam.Utils.El("button", "MiniButton", "List Subnets");
    // Set the type.
    listButton.type = "button";
    // Wire it.
    listButton.addEventListener("click", () => ListSubnets());
    // Attach it.
    splitRow.appendChild(listButton);
    // The copy button.
    const copyButton = Floatam.Utils.El("button", "MiniButton", "Copy Results");
    // Set the type.
    copyButton.type = "button";
    // Wire it.
    copyButton.addEventListener("click", async () => {
      // Guard an empty summary.
      if (!lastSummary) {
        // Explain.
        Floatam.Toasts.Show("Nothing to copy yet", "Error", "Enter a valid address first");
        // Stop.
        return;
      }
      // Copy it.
      const copied = await Floatam.Utils.CopyToClipboard(lastSummary);
      // Report.
      Floatam.Toasts.Show(copied ? "Results copied" : "Copy blocked", copied ? "Success" : "Error");
    });
    // Attach it.
    splitRow.appendChild(copyButton);
    // The result host, announced politely.
    const resultHost = Floatam.Utils.El("div");
    // Announce results.
    resultHost.setAttribute("aria-live", "polite");
    // Attach it.
    section.appendChild(resultHost);
    // The base results host.
    const baseHost = Floatam.Utils.El("div");
    // The split host.
    const splitHost = Floatam.Utils.El("div");
    // Attach both children.
    resultHost.appendChild(baseHost);
    // The split host.
    resultHost.appendChild(splitHost);
    // The last plain-text summary (for the copy button).
    let lastSummary = "";

    // Read the prefix input as a number 0-32.
    function CurrentPrefix() {
      // The raw value.
      const raw = parseInt(prefixInput.value, 10);
      // Guard junk.
      if (isNaN(raw)) {
        // Unusable.
        return null;
      }
      // Clamp it.
      return Floatam.Utils.Clamp(raw, 0, 32);
    }

    // Apply a prefix length to the mask input.
    function ApplyPrefixToMask(prefix) {
      // The dotted mask.
      maskInput.value = FormatIPv4(MaskFromPrefix(prefix));
    }

    // Apply a dotted mask to the prefix input.
    function ApplyMaskToPrefix() {
      // The parsed prefix.
      let parsedPrefix = null;
      // Parse defensively.
      try {
        // Parse it.
        parsedPrefix = ParseDottedMask(maskInput.value);
      } catch (maskError) {
        // Leave the prefix as-is; the base render reports the error.
        parsedPrefix = null;
      }
      // Only apply parseable contiguous masks.
      if (parsedPrefix !== null) {
        // Apply it.
        prefixInput.value = String(parsedPrefix);
      }
    }

    // Derive the hosts-per-subnet field from the count field.
    function DeriveFromCount() {
      // The current prefix.
      const prefix = CurrentPrefix();
      // Guard an unusable prefix.
      if (prefix === null || prefix >= 32) {
        // Clear it.
        hostsInput.value = "";
        // Done.
        return;
      }
      // The requested count.
      const requested = parseInt(subnetCountInput.value, 10);
      // Ignore junk.
      if (isNaN(requested) || requested < 1) {
        // Clear it.
        hostsInput.value = "";
        // Done.
        return;
      }
      // The borrowed bits.
      const bits = Math.ceil(Math.log2(requested));
      // The child prefix, capped at 32.
      const childPrefix = Math.min(32, prefix + bits);
      // The usable hosts per child.
      const usable = childPrefix >= 31 ? 0 : Math.pow(2, 32 - childPrefix) - 2;
      // Show it.
      hostsInput.value = String(usable);
    }

    // Derive the count field from the hosts-per-subnet field.
    function DeriveFromHosts() {
      // The current prefix.
      const prefix = CurrentPrefix();
      // Guard an unusable prefix.
      if (prefix === null) {
        // Clear it.
        subnetCountInput.value = "";
        // Done.
        return;
      }
      // The requested hosts.
      const requested = parseInt(hostsInput.value, 10);
      // Ignore junk.
      if (isNaN(requested) || requested < 1) {
        // Clear it.
        subnetCountInput.value = "";
        // Done.
        return;
      }
      // The host bits needed (hosts plus the network and broadcast addresses).
      const hostBits = Math.ceil(Math.log2(requested + 2));
      // The child prefix.
      const childPrefix = 32 - hostBits;
      // It must fit inside the parent.
      if (childPrefix < prefix) {
        // Clear it.
        subnetCountInput.value = "";
        // Done.
        return;
      }
      // The child count.
      const children = Math.pow(2, childPrefix - prefix);
      // Show it.
      subnetCountInput.value = String(Math.floor(children));
    }

    // Render the base results table.
    function RenderResults() {
      // Clear the base host.
      baseHost.textContent = "";
      // Reset the summary.
      lastSummary = "";
      // Parse the address.
      let address = null;
      try {
        // Parse it.
        address = ParseIPv4(addressInput.value);
      } catch (addressError) {
        // The red inline error.
        ShowErrorLine(baseHost, addressError.message || String(addressError));
        // Done.
        return;
      }
      // The prefix.
      const prefix = CurrentPrefix();
      // Guard junk.
      if (prefix === null) {
        // The red inline error.
        ShowErrorLine(baseHost, "The prefix length must be a number 0-32.");
        // Done.
        return;
      }
      // The derived values.
      const mask = MaskFromPrefix(prefix);
      // The network address.
      const network = (address & mask) >>> 0;
      // The broadcast address.
      const broadcast = (network | (~mask >>> 0)) >>> 0;
      // The total address count.
      const total = Math.pow(2, 32 - prefix);
      // The usable host count.
      const usable = prefix >= 31 ? 0 : total - 2;
      // The first usable host.
      const first = usable > 0 ? network + 1 : null;
      // The last usable host.
      const last = usable > 0 ? broadcast - 1 : null;
      // The wildcard mask.
      const wildcard = (~mask) >>> 0;
      // The first octet.
      const firstOctet = (address >>> 24) & 255;
      // The property pairs.
      const pairs = [];
      // Fill the pairs.
      pairs.push(["Network address", FormatIPv4(network)]);
      // The broadcast.
      pairs.push(["Broadcast address", FormatIPv4(broadcast)]);
      // The first host.
      pairs.push(["First usable host", first === null ? "None (a /" + prefix + " network has no usable host range)" : FormatIPv4(first)]);
      // The last host.
      pairs.push(["Last usable host", last === null ? "None" : FormatIPv4(last)]);
      // The totals.
      pairs.push(["Total addresses", String(total)]);
      // The usable count.
      pairs.push(["Usable hosts", String(usable) + (prefix === 31 ? " (a point-to-point link)" : prefix === 32 ? " (a single-host network)" : "")]);
      // The netmask.
      pairs.push(["Netmask", FormatIPv4(mask)]);
      // The wildcard.
      pairs.push(["Wildcard mask", FormatIPv4(wildcard)]);
      // The CIDR form.
      pairs.push(["CIDR notation", FormatIPv4(address) + "/" + prefix]);
      // The class.
      pairs.push(["IP class", Ipv4ClassLabel(firstOctet)]);
      // The scope.
      pairs.push(["Scope", Ipv4ScopeLabel(address)]);
      // The binary address.
      pairs.push(["Binary address", ToBinaryIPv4(address)]);
      // The binary mask.
      pairs.push(["Binary mask", ToBinaryIPv4(mask)]);
      // The table.
      const table = BuildTable(["Property", "Value"]);
      // One row per pair.
      pairs.forEach((pair) => {
        // The row.
        AddRow(table.Table, [pair[0], pair[1]]);
      });
      // Attach the scroll wrapper.
      baseHost.appendChild(table.Scroll);
      // Compose the summary for the copy button.
      lastSummary = pairs.map((pair) => pair[0] + ": " + pair[1]).join("\n");
    }

    // List the child subnets on demand.
    function ListSubnets() {
      // Clear the split host.
      splitHost.textContent = "";
      // Parse the address.
      let address = null;
      try {
        // Parse it.
        address = ParseIPv4(addressInput.value);
      } catch (addressError) {
        // The red inline error.
        ShowErrorLine(splitHost, addressError.message || String(addressError));
        // Done.
        return;
      }
      // The prefix.
      const prefix = CurrentPrefix();
      // Guard junk.
      if (prefix === null) {
        // The red inline error.
        ShowErrorLine(splitHost, "The prefix length must be a number 0-32.");
        // Done.
        return;
      }
      // Guard a /32 honestly.
      if (prefix === 32) {
        // The red inline error.
        ShowErrorLine(splitHost, "A /32 network cannot be split further.");
        // Done.
        return;
      }
      // The requested count.
      const requested = parseInt(subnetCountInput.value, 10);
      // The requested hosts.
      const requestedHosts = parseInt(hostsInput.value, 10);
      // Both junk.
      if (isNaN(requested) && isNaN(requestedHosts)) {
        // The red inline error.
        ShowErrorLine(splitHost, "Enter a subnet count or a hosts-per-subnet figure first.");
        // Done.
        return;
      }
      // The child prefix under construction.
      let childPrefix = null;
      // Prefer the hosts field when it holds a number.
      if (!isNaN(requestedHosts) && requestedHosts >= 1) {
        // Derive from the host count.
        const hostBits = Math.ceil(Math.log2(requestedHosts + 2));
        // The child prefix.
        childPrefix = 32 - hostBits;
      } else {
        // Derive from the count.
        const bits = Math.ceil(Math.log2(Math.max(1, requested)));
        // The child prefix.
        childPrefix = Math.min(32, prefix + bits);
      }
      // It must fit inside the parent honestly.
      if (childPrefix < prefix) {
        // The red inline error.
        ShowErrorLine(splitHost, "That size does not fit: a /" + prefix + " network cannot hold subnets that each need " + (isNaN(requestedHosts) ? requested : requestedHosts) + " hosts.");
        // Done.
        return;
      }
      // The child size.
      const childSize = Math.pow(2, 32 - childPrefix);
      // The child count.
      const childCount = Math.pow(2, childPrefix - prefix);
      // The parent network.
      const mask = MaskFromPrefix(prefix);
      // The network base.
      const network = (address & mask) >>> 0;
      // The display cap.
      const cap = 50;
      // The heading.
      AddHeading(splitHost, "Child subnets (/" + childPrefix + " each)");
      // The honest count note.
      splitHost.appendChild(Floatam.Utils.El("div", "", childCount + " child subnet" + (childCount === 1 ? "" : "s") + " of /" + childPrefix + " fit inside /" + prefix + (childCount > cap ? "; showing the first " + cap + "." : ".")));
      // The table.
      const table = BuildTable(["#", "Network", "First host", "Last host", "Broadcast", "Usable hosts"]);
      // The child rows.
      for (let childIndex = 0; childIndex < Math.min(childCount, cap); childIndex = childIndex + 1) {
        // The child base.
        const base = network + childIndex * childSize;
        // The child broadcast.
        const childBroadcast = base + childSize - 1;
        // The usable count.
        const usable = childPrefix >= 31 ? 0 : childSize - 2;
        // The first host.
        const firstHost = usable > 0 ? base + 1 : null;
        // The last host.
        const lastHost = usable > 0 ? childBroadcast - 1 : null;
        // The row.
        AddRow(table.Table, [String(childIndex + 1), FormatIPv4(base), firstHost === null ? "-" : FormatIPv4(firstHost), lastHost === null ? "-" : FormatIPv4(lastHost), FormatIPv4(childBroadcast), String(usable)]);
      }
      // Attach the scroll wrapper.
      splitHost.appendChild(table.Scroll);
      // The per-child note.
      splitHost.appendChild(Floatam.Utils.El("div", "", "Each child network /" + childPrefix + " holds " + (childPrefix >= 31 ? 0 : childSize - 2) + " usable hosts."));
    }

    // The debounced recompute.
    const recompute = Floatam.Utils.Debounce(function () {
      // Render the base table.
      RenderResults();
    }, 200);

    // Wire the inputs.
    addressInput.addEventListener("input", () => recompute());
    // The prefix input.
    prefixInput.addEventListener("input", () => {
      // The prefix.
      const prefix = CurrentPrefix();
      // Apply it to the mask when usable.
      if (prefix !== null) {
        // Sync the mask.
        ApplyPrefixToMask(prefix);
      }
      // Recompute.
      recompute();
    });
    // The mask input.
    maskInput.addEventListener("input", () => {
      // Sync the prefix.
      ApplyMaskToPrefix();
      // Recompute.
      recompute();
    });
    // The count input.
    subnetCountInput.addEventListener("input", () => DeriveFromCount());
    // The hosts input.
    hostsInput.addEventListener("input", () => DeriveFromHosts());
    // The initial derivation.
    DeriveFromCount();
    // The initial render.
    RenderResults();
    // Hand the section back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // The MerkleForge section.
  // ---------------------------------------------------------------------------

  // Build the MerkleForge tool page.
  function BuildMerkleForgeSection() {
    // The section container.
    const section = Floatam.Utils.El("div", "AppSection");
    // The tray host.
    const trayHost = Floatam.Utils.El("div");
    // Attach it.
    section.appendChild(trayHost);
    // The file tray (any file, multiple at once).
    const tray = Floatam.AppKit.BuildFileTray(trayHost, "", true);
    // The options row.
    const optionsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(optionsRow);
    // The algorithm select.
    const algorithmSelect = Floatam.Utils.El("select");
    // Label it.
    algorithmSelect.setAttribute("aria-label", "Hash algorithm");
    // The options.
    ["SHA-256", "SHA-1", "SHA-512"].forEach((algorithm) => {
      // The option.
      const option = Floatam.Utils.El("option", "", algorithm);
      // Set the value.
      option.value = algorithm;
      // Attach it.
      algorithmSelect.appendChild(option);
    });
    // Attach it.
    optionsRow.appendChild(algorithmSelect);
    // The leaf order select.
    const orderSelect = Floatam.Utils.El("select");
    // Label it.
    orderSelect.setAttribute("aria-label", "Leaf order");
    // The options.
    ["File list order", "Alphabetical (by name)"].forEach((order) => {
      // The option.
      const option = Floatam.Utils.El("option", "", order);
      // Set the value.
      option.value = order;
      // Attach it.
      orderSelect.appendChild(option);
    });
    // Attach it.
    optionsRow.appendChild(orderSelect);
    // The build button.
    const buildButton = Floatam.Utils.El("button", "MiniButton", "Build Merkle Tree");
    // Set the type.
    buildButton.type = "button";
    // Wire it.
    buildButton.addEventListener("click", () => BuildTree());
    // Attach it.
    optionsRow.appendChild(buildButton);
    // The result host, announced politely.
    const resultHost = Floatam.Utils.El("div");
    // Announce results.
    resultHost.setAttribute("aria-live", "polite");
    // Attach it.
    section.appendChild(resultHost);
    // The output panel host for the exported report.
    const outputHost = Floatam.Utils.El("div");
    // Attach it.
    section.appendChild(outputHost);
    // The output controller.
    const output = Floatam.AppKit.BuildOutputPanel(outputHost);
    // The verify heading.
    AddHeading(section, "Verify a report against the tray files");
    // The verify area.
    const verifyArea = Floatam.Utils.El("textarea", "FindArea");
    // Configure it.
    verifyArea.rows = 4;
    // The placeholder.
    verifyArea.placeholder = "Paste a Merkle JSON report here, load the same files into the tray, then press Verify";
    // Label it.
    verifyArea.setAttribute("aria-label", "A Merkle report to verify");
    // Attach it.
    section.appendChild(verifyArea);
    // The verify row.
    const verifyRow = Floatam.Utils.El("div", "OptionRow");
    // Attach it.
    section.appendChild(verifyRow);
    // The verify button.
    const verifyButton = Floatam.Utils.El("button", "MiniButton", "Verify");
    // Set the type.
    verifyButton.type = "button";
    // Wire it.
    verifyButton.addEventListener("click", () => VerifyReport());
    // Attach it.
    verifyRow.appendChild(verifyButton);
    // The verify host, announced politely.
    const verifyHost = Floatam.Utils.El("div");
    // Announce results.
    verifyHost.setAttribute("aria-live", "polite");
    // Attach it.
    section.appendChild(verifyHost);
    // The last report (kept for the export path).
    let lastReport = null;

    // Hash the current tray files into a full tree and render it.
    async function BuildTree() {
      // Reset the result host.
      resultHost.textContent = "";
      // Guard subtle honestly.
      if (!window.crypto || !window.crypto.subtle) {
        // The red inline error.
        ShowErrorLine(resultHost, "crypto.subtle is unavailable here - hashing needs a secure context (https, localhost or the desktop build).");
        // Toast it.
        Floatam.Toasts.Show("No crypto.subtle", "Error");
        // Stop.
        return;
      }
      // The algorithm.
      const algorithm = algorithmSelect.value;
      // The current files in the chosen order.
      let files = tray.Files().slice();
      // Sort alphabetically on request.
      if (orderSelect.value === "Alphabetical (by name)") {
        // Sort by name.
        files.sort((a, b) => a.name.localeCompare(b.name));
      }
      // The empty tray: the root is the hash of the empty input, stated honestly.
      if (files.length === 0) {
        // The empty-input hash.
        const emptyHash = await HashBuffer(algorithm, new ArrayBuffer(0));
        // The honest note.
        resultHost.appendChild(Floatam.Utils.El("div", "", "0 files loaded: the root is the hash of the empty input for " + algorithm + " (load files into the tray to build a real tree)."));
        // The root block.
        resultHost.appendChild(Floatam.Utils.El("div", "CodeBlock", "Root: " + emptyHash));
        // The consistent report shape.
        lastReport = { Algorithm: algorithm, Root: emptyHash, Levels: [[emptyHash]], Files: [] };
        // Export it.
        output.ShowText(JSON.stringify(lastReport, null, 2), "MerkleReport.json");
        // Confirm.
        Floatam.Toasts.Show("Empty-input root computed", "Info", "Load files into the tray to build a real tree");
        // Stop.
        return;
      }
      // The leaf records.
      const leaves = [];
      // Hash every file through the shared reader.
      for (let fileIndex = 0; fileIndex < files.length; fileIndex = fileIndex + 1) {
        // Stop when the window closed under the loop.
        if (windowClosed) {
          // Stop silently; the DOM is gone.
          return;
        }
        // The file.
        const file = files[fileIndex];
        // The bytes.
        let buffer = null;
        // Read defensively.
        try {
          // Read it.
          buffer = await Floatam.Utils.ReadAsArrayBuffer(file);
        } catch (readError) {
          // The red inline error.
          ShowErrorLine(resultHost, "Could not read " + file.name + ": " + (readError.message || String(readError)));
          // Stop.
          return;
        }
        // The leaf hash.
        const leafHash = await HashBuffer(algorithm, buffer);
        // Keep the record.
        leaves.push({ Name: file.name, Hash: leafHash, Size: file.size });
      }
      // The levels, level 0 being the leaves.
      const levels = [leaves.map((leaf) => leaf.Hash)];
      // The duplication notes.
      const dupNotes = [];
      // Walk up until a single root remains.
      while (levels[levels.length - 1].length > 1) {
        // The current level.
        const current = levels[levels.length - 1];
        // The next level.
        const next = [];
        // Pair two at a time.
        for (let pairIndex = 0; pairIndex < current.length; pairIndex = pairIndex + 2) {
          // The left child.
          const left = current[pairIndex];
          // The right child, duplicated when the level has an odd tail.
          let right = current[pairIndex + 1];
          // The duplication case.
          if (right === undefined) {
            // Duplicate the last node honestly.
            right = left;
            // Note it once per level.
            dupNotes.push("level " + (levels.length - 1) + " had an odd count, so its last node was hashed with itself");
          }
          // The parent hash over the joined child hex strings.
          const parent = await HashBuffer(algorithm, merkleEncoder.encode(left + right));
          // Keep it.
          next.push(parent);
        }
        // Stack the level.
        levels.push(next);
      }
      // The root.
      const root = levels[levels.length - 1][0];
      // The total size.
      const totalSize = leaves.reduce((sum, leaf) => sum + leaf.Size, 0);
      // The report.
      lastReport = { Algorithm: algorithm, Root: root, Levels: levels, Files: leaves };
      // Show the root.
      resultHost.appendChild(Floatam.Utils.El("div", "CodeBlock", "Root (" + algorithm + "): " + root));
      // The duplication notes.
      dupNotes.forEach((note) => {
        // The line.
        resultHost.appendChild(Floatam.Utils.El("div", "", "Note: " + note + "."));
      });
      // The levels table.
      AddHeading(resultHost, "Levels (level 0 = leaves)");
      // The table.
      const levelTable = BuildTable(["Level", "Nodes", "Hashes"]);
      // One row per level.
      levels.forEach((levelHashes, levelIndex) => {
        // The display cap per level.
        const shown = levelHashes.length > 100 ? levelHashes.slice(0, 100).join(", ") + " \u2026 and " + (levelHashes.length - 100) + " more" : levelHashes.join(", ");
        // The row.
        AddRow(levelTable.Table, [String(levelIndex), String(levelHashes.length), shown]);
      });
      // Attach the scroll wrapper.
      resultHost.appendChild(levelTable.Scroll);
      // The files table.
      AddHeading(resultHost, "Files");
      // The table.
      const fileTable = BuildTable(["File", "Leaf hash", "Size"]);
      // One row per file, capped.
      leaves.slice(0, 100).forEach((leaf) => {
        // The row.
        AddRow(fileTable.Table, [leaf.Name, leaf.Hash, String(leaf.Size) + " bytes"]);
      });
      // Attach the scroll wrapper.
      resultHost.appendChild(fileTable.Scroll);
      // The honest cap note.
      if (leaves.length > 100) {
        // The note.
        resultHost.appendChild(Floatam.Utils.El("div", "", "Showing the first 100 of " + leaves.length + " files (the exported report holds every one)."));
      }
      // The total line.
      resultHost.appendChild(Floatam.Utils.El("div", "", "Total size: " + Floatam.Utils.FormatBytes(totalSize) + " (" + totalSize.toLocaleString("en-US") + " bytes) across " + leaves.length + " file" + (leaves.length === 1 ? "" : "s") + "."));
      // The pairing note.
      resultHost.appendChild(Floatam.Utils.El("div", "", "Parent nodes hash the two child hex strings joined in order; an odd tail hashes with itself."));
      // Export through the output panel.
      output.ShowText(JSON.stringify(lastReport, null, 2), "MerkleReport.json");
      // Confirm.
      Floatam.Toasts.Show("Merkle tree built", "Success", "Root " + root.slice(0, 16) + "\u2026");
    }

    // Verify a pasted report against the current tray files.
    async function VerifyReport() {
      // Reset the verify host.
      verifyHost.textContent = "";
      // Guard subtle honestly.
      if (!window.crypto || !window.crypto.subtle) {
        // The red inline error.
        ShowErrorLine(verifyHost, "crypto.subtle is unavailable here.");
        // Stop.
        return;
      }
      // The tray files.
      const files = tray.Files();
      // Guard an empty tray.
      if (files.length === 0) {
        // The red inline error.
        ShowErrorLine(verifyHost, "Load the files to verify into the tray first.");
        // Stop.
        return;
      }
      // Parse the pasted report.
      let report = null;
      try {
        // Parse it.
        report = JSON.parse(verifyArea.value);
      } catch (parseError) {
        // The red inline error.
        ShowErrorLine(verifyHost, "The pasted text is not valid JSON: " + (parseError.message || String(parseError)));
        // Stop.
        return;
      }
      // Guard the shape.
      if (!report || typeof report !== "object" || !Array.isArray(report.Files) || typeof report.Root !== "string") {
        // The red inline error.
        ShowErrorLine(verifyHost, "That JSON does not look like a Merkle report (it needs a Files array and a Root string).");
        // Stop.
        return;
      }
      // The algorithm from the report.
      const algorithm = report.Algorithm;
      // Guard the algorithm.
      if (algorithm !== "SHA-256" && algorithm !== "SHA-1" && algorithm !== "SHA-512") {
        // The red inline error.
        ShowErrorLine(verifyHost, "The report's algorithm \"" + algorithm + "\" is not supported here (use SHA-256, SHA-1 or SHA-512).");
        // Stop.
        return;
      }
      // The current files in the chosen order.
      const ordered = orderSelect.value === "Alphabetical (by name)" ? files.slice().sort((a, b) => a.name.localeCompare(b.name)) : files.slice();
      // The current leaf records.
      const currentLeaves = [];
      // Re-hash every file.
      for (let fileIndex = 0; fileIndex < ordered.length; fileIndex = fileIndex + 1) {
        // Stop when the window closed under the loop.
        if (windowClosed) {
          // Stop silently; the DOM is gone.
          return;
        }
        // The file.
        const file = ordered[fileIndex];
        // The bytes.
        const buffer = await Floatam.Utils.ReadAsArrayBuffer(file);
        // The hash.
        const leafHash = await HashBuffer(algorithm, buffer);
        // Keep the record.
        currentLeaves.push({ Name: file.name, Hash: leafHash, Size: file.size });
      }
      // The report map by name (last wins).
      const reportMap = {};
      // The duplicate count.
      let reportDuplicates = 0;
      // Walk the report entries.
      report.Files.forEach((entry) => {
        // Guard the entry shape.
        if (!entry || typeof entry.Name !== "string" || typeof entry.Hash !== "string") {
          // Skip it.
          return;
        }
        // Count duplicates.
        if (Object.prototype.hasOwnProperty.call(reportMap, entry.Name)) {
          // One more.
          reportDuplicates = reportDuplicates + 1;
        }
        // Last wins.
        reportMap[entry.Name] = entry.Hash;
      });
      // The current map by name (last wins).
      const currentMap = {};
      // The duplicate count.
      let currentDuplicates = 0;
      // Walk the current leaves.
      currentLeaves.forEach((leaf) => {
        // Count duplicates.
        if (Object.prototype.hasOwnProperty.call(currentMap, leaf.Name)) {
          // One more.
          currentDuplicates = currentDuplicates + 1;
        }
        // Last wins.
        currentMap[leaf.Name] = leaf.Hash;
      });
      // The differences.
      const changed = [];
      // The added names.
      const added = [];
      // The removed names.
      const removed = [];
      // Names in both maps.
      Object.keys(reportMap).forEach((name) => {
        // Present now too.
        if (Object.prototype.hasOwnProperty.call(currentMap, name)) {
          // A different leaf hash means the file changed.
          if (currentMap[name] !== reportMap[name]) {
            // Keep it.
            changed.push(name);
          }
        } else {
          // Missing now.
          removed.push(name);
        }
      });
      // Names only present now.
      Object.keys(currentMap).forEach((name) => {
        // Added when the report lacks it.
        if (!Object.prototype.hasOwnProperty.call(reportMap, name)) {
          // Keep it.
          added.push(name);
        }
      });
      // Rebuild the root for the current files with the report's algorithm.
      const levels = [currentLeaves.map((leaf) => leaf.Hash)];
      // Walk up.
      while (levels[levels.length - 1].length > 1) {
        // The current level.
        const current = levels[levels.length - 1];
        // The next level.
        const next = [];
        // Pair two at a time.
        for (let pairIndex = 0; pairIndex < current.length; pairIndex = pairIndex + 2) {
          // The left child.
          const left = current[pairIndex];
          // The right child, duplicated when the level has an odd tail.
          let right = current[pairIndex + 1];
          // The duplication case.
          if (right === undefined) {
            // Duplicate it.
            right = left;
          }
          // The parent hash.
          const parent = await HashBuffer(algorithm, merkleEncoder.encode(left + right));
          // Keep it.
          next.push(parent);
        }
        // Stack the level.
        levels.push(next);
      }
      // The recomputed root.
      const recomputedRoot = levels[levels.length - 1][0];
      // The verdict lines.
      const lines = [];
      // The report root.
      lines.push("Report root:     " + report.Root);
      // The recomputed root.
      lines.push("Recomputed root: " + recomputedRoot);
      // The verdict.
      lines.push("Root " + (recomputedRoot === report.Root ? "matches" : "differs") + ".");
      // The changed list.
      lines.push("Changed (" + changed.length + "): " + (changed.length === 0 ? "none" : changed.join(", ")));
      // The added list.
      lines.push("Added (" + added.length + "): " + (added.length === 0 ? "none" : added.join(", ")));
      // The removed list.
      lines.push("Removed (" + removed.length + "): " + (removed.length === 0 ? "none" : removed.join(", ")));
      // The honest closing note.
      if (changed.length + added.length + removed.length === 0) {
        // All good.
        lines.push("Every file still hashes to its recorded leaf hash.");
      } else {
        // Expected.
        lines.push("A differing root is expected while files differ.");
      }
      // The duplicate note.
      if (reportDuplicates + currentDuplicates > 0) {
        // Note it.
        lines.push("Note: duplicate file names were compared last-wins (" + reportDuplicates + " in the report, " + currentDuplicates + " now).");
      }
      // The order note.
      lines.push("Re-hashed with " + algorithm + " in the current leaf order (" + orderSelect.value + ").");
      // Show the report.
      verifyHost.appendChild(Floatam.Utils.El("div", "CodeBlock", lines.join("\n")));
      // Toast the verdict.
      Floatam.Toasts.Show(changed.length + added.length + removed.length === 0 ? "Report verified" : "Differences found", recomputedRoot === report.Root ? "Success" : "Info");
    }

    // Hand the section back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // The app definition.
  // ---------------------------------------------------------------------------

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "DevTools",
    // The window title.
    Title: "Developer Toolbox",
    // The dock icon.
    Icon: "Code",
    // The blurb.
    Blurb: "Regex, data formats, cron, UUIDs, subnets and Merkle trees \u2014 six zero-dependency developer tools in one floating window.",
    // The preferred geometry.
    Width: 1060,
    // The preferred height.
    Height: 740,
    // The six tools.
    Tools: [
      { Id: "RegexLab", Label: "Advanced Regex Tester", Icon: "Search", Description: "A live regex playground: match highlighting, a capture-group table and a plain-English explanation of the pattern." },
      { Id: "DataConverter", Label: "JSON / YAML / TOML Converter", Icon: "Braces", Description: "Convert documents between JSON, YAML and TOML with honest subset parsers and a round-trip check." },
      { Id: "CronLab", Label: "Cron Expression Parser", Icon: "Clock", Description: "Turn a 5-field cron expression into plain English, its next 8 run times and a field-by-field breakdown." },
      { Id: "UuidForge", Label: "UUID / GUID Generator", Icon: "Hash", Description: "Generate v1, v4 or v7 UUIDs in bulk and validate pasted ones, all locally through the crypto API." },
      { Id: "SubnetCalc", Label: "Network Subnet Calculator", Icon: "Globe", Description: "IPv4 subnet math: network, broadcast, usable ranges, class and scope, plus child-subnet splitting." },
      { Id: "MerkleForge", Label: "Merkle Tree Generator", Icon: "Layers", Description: "Build a Merkle tree from the tray files, export the JSON report and verify it against the files later." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // Reset the close flag for this window's lifetime.
      windowClosed = false;
      // The tool grid host (the deep-link surface) at the top.
      const gridHost = Floatam.Utils.El("div", "ToolGrid");
      // Attach it.
      content.appendChild(gridHost);
      // The tab row.
      const tabRow = Floatam.Utils.El("div", "OptionRow");
      // Attach it.
      content.appendChild(tabRow);
      // The tab buttons by tool id.
      const tabButtons = {};
      // The sections by tool id.
      const sections = {};
      // The named switcher.
      function SwitchTo(toolId) {
        // Ignore unknown ids.
        if (!sections[toolId]) {
          // Stop.
          return;
        }
        // Hide every section and drop every active tab.
        Object.keys(sections).forEach((id) => {
          // Hide it.
          sections[id].Root.style.display = "none";
          // Deactivate it.
          tabButtons[id].classList.remove("Active");
        });
        // Show the chosen section and activate its tab.
        sections[toolId].Root.style.display = "";
        // The active class.
        tabButtons[toolId].classList.add("Active");
        // Flash the matching tool card so the eye lands on it.
        const card = gridHost.querySelector('[data-tool-id="' + toolId + '"]');
        // Only when the grid exists.
        if (card) {
          // Bring it into view without scrolling far.
          card.scrollIntoView({ block: "nearest" });
          // Pulse it briefly when the browser supports the animations API.
          if (typeof card.animate === "function") {
            // The pulse.
            card.animate([{ opacity: "0.35" }, { opacity: "1" }], { duration: 320 });
          }
        }
      }
      // Build the six sections once, in tool order.
      appDef.Tools.forEach((toolDef) => {
        // Branch on the id.
        if (toolDef.Id === "RegexLab") {
          // Build it.
          sections.RegexLab = BuildRegexLabSection();
        } else if (toolDef.Id === "DataConverter") {
          // Build it.
          sections.DataConverter = BuildDataConverterSection();
        } else if (toolDef.Id === "CronLab") {
          // Build it.
          sections.CronLab = BuildCronLabSection();
        } else if (toolDef.Id === "UuidForge") {
          // Build it.
          sections.UuidForge = BuildUuidForgeSection();
        } else if (toolDef.Id === "SubnetCalc") {
          // Build it.
          sections.SubnetCalc = BuildSubnetCalcSection();
        } else if (toolDef.Id === "MerkleForge") {
          // Build it.
          sections.MerkleForge = BuildMerkleForgeSection();
        }
        // Attach the section.
        content.appendChild(sections[toolDef.Id].Root);
      });
      // Build one tab per tool.
      appDef.Tools.forEach((toolDef) => {
        // The tab button.
        const tab = Floatam.Utils.El("button", "MiniButton", toolDef.Label);
        // Set the type.
        tab.type = "button";
        // Label it for assistive technology.
        tab.setAttribute("aria-label", "Show the " + toolDef.Label + " page");
        // Wire the switch.
        tab.addEventListener("click", () => SwitchTo(toolDef.Id));
        // Remember it.
        tabButtons[toolDef.Id] = tab;
        // Attach it.
        tabRow.appendChild(tab);
      });
      // Fill the tool grid so deep links and the palette flash the cards; cards map to tabs.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => SwitchTo(toolDef.Id));
      // Start on the first page.
      SwitchTo(appDef.Tools[0].Id);
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The Tools menu: one item per tool, then a separator before the Help menu that follows.
        { Label: "Tools", Items: appDef.Tools.map((toolDef) => ({ Label: toolDef.Label, Icon: toolDef.Icon, Action: () => SwitchTo(toolDef.Id) })).concat([{ Kind: "Separator" }]) },
        // The Help menu.
        { Label: "Help", Items: [
          // About this toolbox.
          { Label: "About This Toolbox", Icon: "Info", Action: () => Floatam.Toasts.Show("Six zero-dependency developer tools", "Info", "Regex, data formats, cron, UUIDs, subnets and Merkle trees — all computed locally") }
        ] }
      ]);
    },
    // Raise the close flag so the chunked loops stop instead of touching a dead DOM tree.
    OnClose: function () {
      // Raise it.
      windowClosed = true;
    }
  };

  // Register the app.
  Floatam.RegisterApp(appDef);
})();
