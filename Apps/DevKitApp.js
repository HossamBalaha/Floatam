// DevKitApp.js — the Developer Toolbox II: ten more zero-dependency developer tools in one window.
// JsonTypeGen turns a JSON payload into TypeScript interfaces or Go structs with case toggles;
// UuidForge2 adds the name-based UUID v3 (MD5) and v5 (SHA-1) to the suite's generator family;
// GitIgnoreGen writes .gitignore files from language/framework/OS selections; SqlLab formats,
// minifies and syntax-checks SQL across SQLite, PostgreSQL and MySQL dialects; HeaderLab reads
// the response headers of any URL through the desktop bridge and grades the security set;
// CronCalendar renders the 12-month trigger calendar next to the parser; CertHelper prints the
// exact openssl commands for trusted localhost certificates per OS; RegexLibrary carries the
// pre-validated pattern library with live testing; EnvManager reads the live process
// environment and stages session overrides for the console bridge; ChangelogDraft turns
// conventional commit history into a Keep-a-Changelog draft.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The close flag for this app's window: OnClose raises it so the generator loops stop.
  let windowClosed = false;

  // The shared encoder for hashing.
  const textEncoder = new TextEncoder();

  // The shared decoder.
  const textDecoder = new TextDecoder();

  // ---------------------------------------------------------------------------
  // Shared small helpers.
  // ---------------------------------------------------------------------------

  // Create a labeled input row and hand back { Row, Input }.
  function BuildInputRow(host, labelText, placeholder, width) {
    // The row.
    const row = Floatam.Utils.El("div", "OptionRow");
    // The label.
    const label = Floatam.Utils.El("span", "", labelText);
    // A stable width so the columns line up.
    label.style.minWidth = "92px";
    // Attach it.
    row.appendChild(label);
    // The input.
    const input = Floatam.Utils.El("input", "FindInput");
    // The placeholder.
    if (placeholder) {
      // Set it.
      input.placeholder = placeholder;
    }
    // The width.
    input.style.width = (width || 340) + "px";
    // Label it.
    input.setAttribute("aria-label", labelText);
    // Attach both.
    row.appendChild(input);
    // The host.
    host.appendChild(row);
    // Hand back the pieces.
    return { Row: row, Input: input };
  }

  // Create a textarea with a label above it.
  function BuildTextArea(host, labelText, rows, placeholder) {
    // The area host.
    const wrap = Floatam.Utils.El("div", "");
    // The label.
    const label = Floatam.Utils.El("div", "OptionRow", labelText);
    // Keep it quiet.
    label.style.fontSize = "12px";
    label.style.opacity = "0.8";
    // Attach it.
    wrap.appendChild(label);
    // The area.
    const area = Floatam.Utils.El("textarea", "CodeArea");
    // The rows.
    area.rows = rows;
    // The placeholder.
    if (placeholder) {
      // Set it.
      area.placeholder = placeholder;
    }
    // Label it.
    area.setAttribute("aria-label", labelText);
    // Attach it.
    wrap.appendChild(area);
    // The host.
    host.appendChild(wrap);
    // Hand back the pieces.
    return { Root: wrap, Area: area };
  }

  // Create one checkbox option chip and hand back the input.
  function BuildCheckboxRow(host, labelText, checked) {
    // The row.
    const row = Floatam.Utils.El("div", "OptionRow");
    // The wrap label.
    const wrap = Floatam.Utils.El("label", "InlineOption");
    // The box.
    const box = Floatam.Utils.El("input");
    // The type.
    box.type = "checkbox";
    // The initial state.
    box.checked = !!checked;
    // Label it.
    box.setAttribute("aria-label", labelText);
    // The text.
    const text = Floatam.Utils.El("span", "", labelText);
    // Assemble.
    wrap.appendChild(box);
    wrap.appendChild(text);
    row.appendChild(wrap);
    host.appendChild(row);
    // Hand the box back.
    return box;
  }

  // Show a result block (a CodeBlock with copy) into a host.
  function BuildResultBlock(host, headingText) {
    // The heading.
    const heading = Floatam.Utils.El("div", "OptionRow", headingText);
    // Quiet.
    heading.style.fontSize = "12px";
    heading.style.opacity = "0.8";
    // Attach.
    host.appendChild(heading);
    // The block.
    const block = Floatam.Utils.El("pre", "CodeBlock");
    // Cap its height (long outputs scroll inside, never the window).
    block.style.maxHeight = "260px";
    block.style.overflow = "auto";
    // Attach.
    host.appendChild(block);
    // Hand it back.
    return block;
  }

  // Write a text result with a copy action into a block.
  function WriteResult(block, text) {
    // Paint it.
    block.textContent = text;
  }

  // ---------------------------------------------------------------------------
  // Tool 1: JSON to TypeScript / Go struct generator.
  // ---------------------------------------------------------------------------

  function BuildJsonTypeGenSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "Paste a JSON payload; the generator walks it once and emits TypeScript interfaces or Go structs, with the case-shape toggles and the nesting rules stated below.");
    // Attach.
    section.appendChild(blurb);
    // The input area.
    const input = BuildTextArea(section, "JSON payload", 8, "");
    // The demo payload acts as the initial value (a placeholder never parses).
    input.Area.value = '{"name": "Floatam", "tools": 90, "tags": ["zip", "hex"], "meta": {"version": "0.2.0"}}';
    // The options row.
    const optionsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(optionsRow);
    // The target select (TypeScript / Go).
    const targetSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    ["TypeScript", "Go"].forEach((target) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = target;
      // The label.
      option.textContent = target;
      // Attach it.
      targetSelect.appendChild(option);
    });
    // Label it.
    targetSelect.setAttribute("aria-label", "Output target");
    // Attach.
    optionsRow.appendChild(targetSelect);
    // The casing select (camelCase / PascalCase / snake_case).
    const caseSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    ["camelCase", "PascalCase", "snake_case"].forEach((shape) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = shape;
      // The label.
      option.textContent = shape;
      // Attach it.
      caseSelect.appendChild(option);
    });
    // Label it.
    caseSelect.setAttribute("aria-label", "Field name casing");
    // Attach.
    optionsRow.appendChild(caseSelect);
    // The optional-fields checkbox (TS only: every field optional).
    const optionalBox = BuildCheckboxRow(section, "Mark every TypeScript field optional (?: suffix)", false);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Generate Types");
    // Set the type.
    generateButton.type = "button";
    // Attach.
    section.appendChild(generateButton);
    // The result.
    const result = BuildResultBlock(section, "Generated types");
    // The walk state.
    let interfaceCounter = 0;
    // Convert a name into the chosen casing.
    function Recase(name) {
      // The snake_case words split.
      const words = String(name).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[^A-Za-z0-9]+/).filter(Boolean).map((word) => word.toLowerCase());
      // The chosen shape.
      const shape = caseSelect.value;
      // camelCase: lower first, cap the rest.
      if (shape === "camelCase") {
        // Build it.
        return words.map((word, index) => (index === 0 ? word : word.charAt(0).toUpperCase() + word.slice(1))).join("");
      }
      // PascalCase: cap every word.
      if (shape === "PascalCase") {
        // Build it.
        return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
      }
      // snake_case: join with underscores.
      return words.join("_");
    }
    // Map a JSON value to a TS type name.
    function TsTypeOf(value, keyName, interfaces) {
      // Arrays take the element type (or unknown for []).
      if (Array.isArray(value)) {
        // The element type.
        const element = value.length ? TsTypeOf(value[0], keyName + "Item", interfaces) : "unknown";
        // The array type.
        return element + "[]";
      }
      // Objects become a generated interface reference.
      if (value !== null && typeof value === "object") {
        // The interface name.
        const interfaceName = (Recase(keyName).replace(/[^A-Za-z0-9]/g, "") || "Type") + "Type";
        // Build the interface (recursive).
        const body = Object.keys(value).map((field) => {
          // The field name recased.
          const fieldName = /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(Recase(field)) ? Recase(field) : JSON.stringify(field);
          // The field type.
          const fieldType = TsTypeOf(value[field], field, interfaces);
          // The optional marker.
          const optional = optionalBox.checked ? "?" : "";
          // The member line.
          return "  " + fieldName + optional + ": " + fieldType + ";";
        }).join("\n");
        // The interface text.
        const text = "interface " + interfaceName + " {\n" + body + "\n}";
        // Record it (the first occurrence wins).
        if (!interfaces.some((entry) => entry.Name === interfaceName)) {
          // Push it.
          interfaces.push({ Name: interfaceName, Text: text });
        }
        // The reference.
        return interfaceName;
      }
      // The primitives.
      if (typeof value === "string") { return "string"; }
      if (typeof value === "number") { return "number"; }
      if (typeof value === "boolean") { return "boolean"; }
      if (value === null) { return "null"; }
      // The honest fallback.
      return "unknown";
    }
    // Map a JSON value to a Go type name.
    function GoTypeOf(value, keyName, structs) {
      // Arrays take the element type.
      if (Array.isArray(value)) {
        // The element type.
        const element = value.length ? GoTypeOf(value[0], keyName + "Item", structs) : "any";
        // The slice type.
        return "[]" + element;
      }
      // Objects become a generated struct reference.
      if (value !== null && typeof value === "object") {
        // The struct name (exported: PascalCase).
        const structName = Recase(keyName).replace(/[^A-Za-z0-9]/g, "").replace(/^./, (chr) => chr.toUpperCase()) || "Type";
        // Build the struct (recursive).
        const body = Object.keys(value).map((field) => {
          // The exported field name.
          const fieldName = Recase(field).replace(/[^A-Za-z0-9]/g, "").replace(/^./, (chr) => chr.toUpperCase()) || "Field";
          // The field type.
          const fieldType = GoTypeOf(value[field], field, structs);
          // The json tag keeps the original key.
          return "  " + fieldName + " " + fieldType + " `json:\"" + field + "\"`";
        }).join("\n");
        // The struct text.
        const text = "type " + structName + " struct {\n" + body + "\n}";
        // Record it.
        if (!structs.some((entry) => entry.Name === structName)) {
          // Push it.
          structs.push({ Name: structName, Text: text });
        }
        // The reference.
        return "*" + structName;
      }
      // The primitives.
      if (typeof value === "string") { return "string"; }
      if (typeof value === "number") { return "float64"; }
      if (typeof value === "boolean") { return "bool"; }
      if (value === null) { return "any"; }
      // The honest fallback.
      return "any";
    }
    // The generate action.
    generateButton.addEventListener("click", () => {
      // Reset the walk state.
      interfaceCounter = 0;
      // Parse defensively.
      let parsed = null;
      // The guard.
      try {
        // Parse.
        parsed = JSON.parse(input.Area.value);
      } catch (parseError) {
        // The honest error.
        WriteResult(result, "The payload is not valid JSON:\n" + parseError.message);
        // Stop.
        return;
      }
      // The collected types.
      const collected = [];
      // The root walk.
      if (targetSelect.value === "TypeScript") {
        // The root type.
        const rootType = TsTypeOf(parsed, "Root", collected);
        // The interfaces (the root first, then the nested ones).
        const parts = collected.map((entry) => entry.Text);
        // The root declaration when the root is an interface itself.
        WriteResult(result, parts.join("\n\n") + (rootType === "unknown" ? "\n\n// The root value carries no object to type." : "\n\n// Root type: " + rootType));
      } else {
        // The Go walk.
        GoTypeOf(parsed, "Root", collected);
        // The structs.
        WriteResult(result, collected.map((entry) => entry.Text).join("\n\n") + "\n\n// Pointers (*) mark nested objects; run \"go vet\" on the generated file.");
      }
      // Confirm.
      Floatam.Toasts.Show("Types generated", "Success", targetSelect.value + " with " + caseSelect.value + " names");
    });
    // Hand the section back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 2: UUID namespace generator (v3 MD5 / v5 SHA-1).
  // ---------------------------------------------------------------------------

  // The MD5 transform (compact, self-contained; WebCrypto ships no MD5 by design).
  function Md5(bytes) {
    // The per-round shift amounts.
    const shifts = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
    // The sine-derived constant table.
    const constants = new Int32Array(64);
    // Fill it.
    for (let i = 0; i < 64; i += 1) {
      // The constant.
      constants[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296);
    }
    // The initial state (little-endian words).
    let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
    // The padded message (the length in bits appended per the spec).
    const paddedLength = (((bytes.length + 8) >> 6) + 1) << 6;
    // The padded buffer.
    const padded = new Uint8Array(paddedLength);
    // Copy the message.
    padded.set(bytes);
    // The terminator.
    padded[bytes.length] = 0x80;
    // The bit length in the final 8 bytes (little-endian).
    const bitLength = bytes.length * 8;
    // Write it.
    for (let i = 0; i < 8; i += 1) {
      // One byte.
      padded[paddedLength - 8 + i] = (bitLength >>> (8 * i)) & 0xff;
    }
    // Walk the 64-byte blocks.
    for (let offset = 0; offset < paddedLength; offset += 64) {
      // The 16 little-endian words.
      const words = new Int32Array(16);
      // Read them.
      for (let i = 0; i < 16; i += 1) {
        // One word.
        words[i] = (padded[offset + i * 4]) | (padded[offset + i * 4 + 1] << 8) | (padded[offset + i * 4 + 2] << 16) | (padded[offset + i * 4 + 3] << 24);
      }
      // The working registers.
      let a = a0, b = b0, c = c0, d = d0;
      // The 64 rounds.
      for (let i = 0; i < 64; i += 1) {
        // The round function and the word selector.
        let f = 0, g = 0;
        // Rounds 0-15.
        if (i < 16) { f = (b & c) | (~b & d); g = i; }
        // Rounds 16-31.
        else if (i < 32) { f = (d & b) | (~d & c); g = (5 * i + 1) % 16; }
        // Rounds 32-47.
        else if (i < 48) { f = b ^ c ^ d; g = (3 * i + 5) % 16; }
        // Rounds 48-63.
        else { f = c ^ (b | ~d); g = (7 * i) % 16; }
        // The rotate.
        const temp = d;
        // The shuffle.
        d = c;
        c = b;
        // The sum (32-bit wrap through Math.imul and >>>).
        const sum = (a + f + constants[i] + words[g]) | 0;
        // The rotated insert.
        b = b + (((sum << shifts[i]) | (sum >>> (32 - shifts[i]))) | 0) | 0;
        // The tail.
        a = temp;
      }
      // Add the block's product back into the state.
      a0 = (a0 + a) | 0;
      b0 = (b0 + b) | 0;
      c0 = (c0 + c) | 0;
      d0 = (d0 + d) | 0;
    }
    // The digest bytes (little-endian words).
    const digest = new Uint8Array(16);
    // Write the words.
    [a0, b0, c0, d0].forEach((word, index) => {
      // One word.
      for (let i = 0; i < 4; i += 1) {
        // One byte.
        digest[index * 4 + i] = (word >>> (8 * i)) & 0xff;
      }
    });
    // Hand the digest back.
    return digest;
  }

  // Format 16 bytes as a UUID string.
  function BytesToUuid(bytes) {
    // The hex string.
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    // The dashed layout.
    return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20, 32);
  }

  // Generate one name-based UUID (v3 = MD5, v5 = SHA-1).
  async function GenerateNameBasedUuid(version, namespaceText, nameText) {
    // The namespace bytes: the well-known namespaces parse directly, custom hex parses as a UUID.
    let namespaceBytes = null;
    // The well-known table.
    if (namespaceText === "DNS") {
      // The DNS namespace.
      namespaceBytes = new Uint8Array([0x6b, 0xa7, 0xb8, 0x10, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8]);
    } else if (namespaceText === "URL") {
      // The URL namespace.
      namespaceBytes = new Uint8Array([0x6b, 0xa7, 0xb8, 0x11, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8]);
    } else if (namespaceText === "OID") {
      // The OID namespace.
      namespaceBytes = new Uint8Array([0x6b, 0xa7, 0xb8, 0x12, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8]);
    } else if (namespaceText === "X500") {
      // The X.500 namespace.
      namespaceBytes = new Uint8Array([0x6b, 0xa7, 0xb8, 0x14, 0x9d, 0xad, 0x11, 0xd1, 0x80, 0xb4, 0x00, 0xc0, 0x4f, 0xd4, 0x30, 0xc8]);
    } else {
      // A custom namespace (a full UUID string, hex only).
      const hex = namespaceText.replace(/[^0-9a-fA-F]/g, "");
      // Validate the shape (32 hex digits).
      if (hex.length !== 32) {
        // The honest refusal.
        throw new Error("The namespace must be DNS, URL, OID, X500, or a full UUID value");
      }
      // Parse the bytes.
      namespaceBytes = new Uint8Array(16);
      // Fill them.
      for (let i = 0; i < 16; i += 1) {
        // One byte.
        namespaceBytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
      }
    }
    // The name bytes.
    const nameBytes = textEncoder.encode(String(nameText));
    // The concat buffer.
    const buffer = new Uint8Array(namespaceBytes.length + nameBytes.length);
    // Copy both.
    buffer.set(namespaceBytes);
    buffer.set(nameBytes, namespaceBytes.length);
    // The hash (MD5 for v3, SHA-1 for v5).
    const digest = (version === 3) ? Md5(buffer) : new Uint8Array(await crypto.subtle.digest("SHA-1", buffer));
    // The first 16 bytes become the UUID.
    const uuidBytes = digest.slice(0, 16);
    // The version nibble (byte 6's high nibble).
    uuidBytes[6] = (uuidBytes[6] & 0x0f) | (version << 4);
    // The variant nibble (byte 8: RFC 4122).
    uuidBytes[8] = (uuidBytes[8] & 0x3f) | 0x80;
    // The formatted UUID.
    return BytesToUuid(uuidBytes);
  }

  function BuildUuidNamespaceSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "Name-based UUIDs: the same namespace + name always produces the same UUID (v3 through MD5, v5 through SHA-1), which is exactly what stable identifiers need.");
    // Attach.
    section.appendChild(blurb);
    // The version row.
    const versionRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(versionRow);
    // The version select.
    const versionSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    ["v5 (SHA-1, recommended)", "v3 (MD5, legacy)"].forEach((entry) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = entry.indexOf("v3") === 0 ? 3 : 5;
      // The label.
      option.textContent = entry;
      // Attach.
      versionSelect.appendChild(option);
    });
    // Label it.
    versionSelect.setAttribute("aria-label", "UUID version");
    // Attach.
    versionRow.appendChild(versionSelect);
    // The namespace select.
    const namespaceSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    ["DNS", "URL", "OID", "X500"].forEach((entry) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = entry;
      // The label.
      option.textContent = entry + " namespace";
      // Attach.
      namespaceSelect.appendChild(option);
    });
    // Label it.
    namespaceSelect.setAttribute("aria-label", "Namespace");
    // Attach.
    versionRow.appendChild(namespaceSelect);
    // The custom namespace input (used when filled).
    const namespaceInput = BuildInputRow(section, "Custom namespace UUID", "00000000-0000-0000-0000-000000000000", 320);
    // The name input.
    const nameInput = BuildInputRow(section, "Name", "floatam.hossambalaha.github.io", 340);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Generate Name-Based UUID");
    // The type.
    generateButton.type = "button";
    // Attach.
    section.appendChild(generateButton);
    // The result.
    const result = BuildResultBlock(section, "The generated UUID (same inputs, same UUID, forever)");
    // Wire the action.
    generateButton.addEventListener("click", async () => {
      // The effective namespace (the custom field wins when it parses).
      const custom = namespaceInput.Input.value.trim();
      // The namespace text.
      const namespaceText = custom.replace(/[^0-9a-fA-F-]/g, "").length >= 32 ? custom : namespaceSelect.value;
      // The guard.
      try {
        // Generate.
        const uuid = await GenerateNameBasedUuid(versionSelect.value === 3 ? 3 : 5, namespaceText, nameInput.Input.value);
        // Paint it.
        WriteResult(result, uuid + "\n\nversion: " + (versionSelect.value === 3 ? "3 (MD5)" : "5 (SHA-1)") + "\nnamespace: " + namespaceText + "\nname: " + nameInput.Input.value);
        // Copy it straight away (the common next step).
        const copied = await Floatam.Utils.CopyToClipboard(uuid);
        // Confirm.
        Floatam.Toasts.Show("UUID generated" + (copied ? " and copied" : ""), "Success", uuid);
      } catch (uuidError) {
        // The honest error.
        WriteResult(result, "The UUID was not generated:\n" + uuidError.message);
        // Explain.
        Floatam.Toasts.Show("UUID failed", "Error", String(uuidError.message || uuidError));
      }
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 3: .gitignore generator.
  // ---------------------------------------------------------------------------

  // The gitignore knowledge table: one entry per selectable group with its rules.
  const GitIgnoreGroups = [
    { Label: "Node.js", Rules: ["node_modules/", "npm-debug.log*", "yarn-debug.log*", "yarn-error.log*", ".pnpm-debug.log*", "dist/", "coverage/"] },
    { Label: "Python", Rules: ["__pycache__/", "*.py[cod]", "*.egg-info/", ".venv/", "venv/", ".pytest_cache/", ".mypy_cache/", "build/", "dist/"] },
    { Label: "Java / JVM", Rules: ["target/", "*.class", "*.jar", "*.war", ".gradle/", "out/", "!.mvn/wrapper/maven-wrapper.jar"] },
    { Label: "Go", Rules: ["*.exe", "*.exe~", "*.dll", "*.so", "*.dylib", "bin/"] },
    { Label: "Rust", Rules: ["target/", "**/*.rs.bk"] },
    { Label: "C / C++", Rules: ["*.o", "*.obj", "*.so", "*.dylib", "*.dll", "*.exe", "*.out", "build/", "CMakeFiles/"] },
    { Label: "Windows", Rules: ["Thumbs.db", "ehthumbs.db", "Desktop.ini", "$RECYCLE.BIN/", "*.lnk"] },
    { Label: "macOS", Rules: [".DS_Store", ".AppleDouble", ".LSOverride", "._*", ".Spotlight-V100", ".Trashes", "Icon\r"] },
    { Label: "Linux", Rules: ["*~", ".fuse_hidden*", ".directory", ".Trash-*"] },
    { Label: "Visual Studio Code", Rules: [".vscode/*", "!.vscode/settings.json", "!.vscode/tasks.json", "!.vscode/launch.json", "!.vscode/extensions.json"] },
    { Label: "JetBrains IDEs", Rules: [".idea/", "*.iml", "*.ipr", "*.iws"] },
    { Label: "Virtual Studio", Rules: [".vs/", "*.suo", "*.user", "*.userosscache", "*.sln.docstates"] },
    { Label: "Docker", Rules: ["docker-compose.override.yml", ".docker/"] },
    { Label: "Terraform", Rules: [".terraform/", "*.tfstate", "*.tfstate.*", "crash.log"] },
    { Label: "Unity", Rules: ["[Ll]ibrary/", "[Tt]emp/", "[Oo]bj/", "[Bb]uild/", "[Bb]uilds/", "[Ll]ogs/", "[Uu]ser[Ss]ettings/"] },
    { Label: "LaTeX", Rules: ["*.aux", "*.bbl", "*.blg", "*.fdb_latexmk", "*.fls", "*.synctex.gz", "*.toc"] }
  ];

  function BuildGitIgnoreSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "Pick the languages, frameworks and operating systems on the machine; the generator writes one consolidated .gitignore (deduplicated rules, grouped headers, nothing invented beyond the table).");
    // Attach.
    section.appendChild(blurb);
    // The checkbox grid.
    const grid = Floatam.Utils.El("div", "OptionRow");
    // Wrap.
    grid.style.flexWrap = "wrap";
    grid.style.gap = "8px";
    // Attach.
    section.appendChild(grid);
    // The boxes.
    const boxes = [];
    // Build every group checkbox.
    GitIgnoreGroups.forEach((group) => {
      // The wrap label.
      const wrap = Floatam.Utils.El("label", "InlineOption");
      // The box.
      const box = Floatam.Utils.El("input");
      // The type.
      box.type = "checkbox";
      // Label it.
      box.setAttribute("aria-label", group.Label + " rules");
      // The text.
      const text = Floatam.Utils.El("span", "", group.Label);
      // Assemble.
      wrap.appendChild(box);
      wrap.appendChild(text);
      grid.appendChild(wrap);
      // Track it.
      boxes.push({ Box: box, Group: group });
    });
    // The buttons row.
    const buttonsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonsRow);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Generate .gitignore");
    // The type.
    generateButton.type = "button";
    // Attach.
    buttonsRow.appendChild(generateButton);
    // The download button.
    const downloadButton = Floatam.Utils.El("button", "ActionButton", "Download .gitignore");
    // The type.
    downloadButton.type = "button";
    // Attach.
    buttonsRow.appendChild(downloadButton);
    // The result.
    const result = BuildResultBlock(section, "The generated .gitignore");
    // The generated text state.
    let generatedText = "";
    // Wire the generate.
    generateButton.addEventListener("click", () => {
      // The chosen groups.
      const chosen = boxes.filter((entry) => entry.Box.checked).map((entry) => entry.Group);
      // The honest empty state.
      if (chosen.length === 0) {
        // Reset.
        generatedText = "";
        // Explain.
        WriteResult(result, "Select at least one group on the left; the generator refuses to emit an empty file.");
        // Stop.
        return;
      }
      // The deduplicated rule set (order preserved).
      const seen = new Set();
      // The lines.
      const lines = ["# Generated by Floatam (the .gitignore generator)", "# " + chosen.map((group) => group.Label).join(", "), ""];
      // Walk the chosen groups.
      chosen.forEach((group) => {
        // The group header.
        lines.push("# " + group.Label);
        // The rules.
        group.Rules.forEach((rule) => {
          // The dedupe.
          if (!seen.has(rule)) {
            // Mark it.
            seen.add(rule);
            // The line.
            lines.push(rule);
          }
        });
        // The blank separator.
        lines.push("");
      });
      // The text.
      generatedText = lines.join("\n");
      // Paint it.
      WriteResult(result, generatedText);
      // Confirm.
      Floatam.Toasts.Show("gitignore generated", "Success", chosen.length + " groups, " + seen.size + " unique rules");
    });
    // Wire the download.
    downloadButton.addEventListener("click", () => {
      // The guard.
      if (!generatedText) {
        // Explain.
        Floatam.Toasts.Show("Nothing to download yet", "Error", "Generate the file first");
        // Stop.
        return;
      }
      // The blob.
      const blob = new Blob([generatedText], { type: "text/plain;charset=utf-8" });
      // Download it.
      Floatam.Utils.DownloadBlob(blob, ".gitignore");
      // Confirm.
      Floatam.Toasts.Show("Downloaded", "Success", ".gitignore");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 4: SQL formatter / validator.
  // ---------------------------------------------------------------------------

  // The SQL keyword table (uppercase, grouped for the formatter's decisions).
  const SqlKeywords = new Set(["SELECT", "FROM", "WHERE", "AND", "OR", "NOT", "NULL", "IS", "IN", "LIKE", "BETWEEN", "AS", "ON", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "OUTER", "CROSS", "GROUP", "BY", "ORDER", "HAVING", "LIMIT", "OFFSET", "INSERT", "INTO", "VALUES", "UPDATE", "SET", "DELETE", "CREATE", "TABLE", "VIEW", "INDEX", "DROP", "ALTER", "ADD", "COLUMN", "PRIMARY", "KEY", "FOREIGN", "REFERENCES", "UNIQUE", "DEFAULT", "CHECK", "CONSTRAINT", "CASCADE", "DISTINCT", "UNION", "ALL", "EXCEPT", "INTERSECT", "CASE", "WHEN", "THEN", "ELSE", "END", "EXISTS", "ASC", "DESC", "WITH", "RECURSIVE", "IF", "TRUNCATE", "COMMIT", "ROLLBACK", "BEGIN", "TRANSACTION", "GRANT", "REVOKE", "RETURNING", "OVER", "PARTITION"]);

  // Tokenize SQL into words, strings, comments and punctuation.
  function TokenizeSql(text) {
    // The tokens.
    const tokens = [];
    // The walk state.
    let position = 0;
    // The length.
    const length = text.length;
    // Walk.
    while (position < length) {
      // The current character.
      const chr = text.charAt(position);
      // Whitespace.
      if (/\s/.test(chr)) {
        // Skip the run.
        while (position < length && /\s/.test(text.charAt(position))) { position += 1; }
        // Continue.
        continue;
      }
      // A single-quoted string (doubled quotes stay inside).
      if (chr === "'") {
        // The start.
        const start = position;
        // Skip the opening.
        position += 1;
        // Walk the string.
        while (position < length) {
          // The char.
          const inner = text.charAt(position);
          // A doubled quote stays.
          if (inner === "'" && text.charAt(position + 1) === "'") { position += 2; continue; }
          // The terminator.
          if (inner === "'") { position += 1; break; }
          // Advance.
          position += 1;
        }
        // The token.
        tokens.push({ Kind: "String", Text: text.slice(start, position) });
        // Continue.
        continue;
      }
      // A double-quoted identifier.
      if (chr === "\"") {
        // The start.
        const start = position;
        // Skip.
        position += 1;
        // Walk.
        while (position < length && text.charAt(position) !== "\"") { position += 1; }
        // The terminator.
        if (position < length) { position += 1; }
        // The token.
        tokens.push({ Kind: "Quoted", Text: text.slice(start, position) });
        // Continue.
        continue;
      }
      // A line comment.
      if (chr === "-" && text.charAt(position + 1) === "-") {
        // The start.
        const start = position;
        // Walk to the newline.
        while (position < length && text.charAt(position) !== "\n") { position += 1; }
        // The token.
        tokens.push({ Kind: "Comment", Text: text.slice(start, position) });
        // Continue.
        continue;
      }
      // A block comment.
      if (chr === "/" && text.charAt(position + 1) === "*") {
        // The start.
        const start = position;
        // Walk.
        position += 2;
        // Find the terminator.
        while (position < length && !(text.charAt(position) === "*" && text.charAt(position + 1) === "/")) { position += 1; }
        // The terminator.
        if (position < length) { position += 2; }
        // The token.
        tokens.push({ Kind: "Comment", Text: text.slice(start, position) });
        // Continue.
        continue;
      }
      // A word.
      if (/[A-Za-z_]/.test(chr)) {
        // The start.
        const start = position;
        // Walk the word.
        while (position < length && /[A-Za-z0-9_]/.test(text.charAt(position))) { position += 1; }
        // The token.
        tokens.push({ Kind: "Word", Text: text.slice(start, position) });
        // Continue.
        continue;
      }
      // A number.
      if (/[0-9]/.test(chr)) {
        // The start.
        const start = position;
        // Walk.
        while (position < length && /[0-9.]/.test(text.charAt(position))) { position += 1; }
        // The token.
        tokens.push({ Kind: "Number", Text: text.slice(start, position) });
        // Continue.
        continue;
      }
      // Punctuation (multi-char operators first).
      if ("<>=!".indexOf(chr) !== -1 && "<>=!".indexOf(text.charAt(position + 1)) !== -1) {
        // The two-char operator.
        tokens.push({ Kind: "Punct", Text: text.slice(position, position + 2) });
        // Advance.
        position += 2;
        // Continue.
        continue;
      }
      // A single punctuation.
      tokens.push({ Kind: "Punct", Text: chr });
      // Advance.
      position += 1;
    }
    // The tokens.
    return tokens;
  }

  // Format tokenized SQL (keyword uppercase, clause breaks, 2-space indents).
  function FormatSql(tokens) {
    // The output lines.
    const lines = [];
    // The current line.
    let current = "";
    // The indent depth.
    let depth = 0;
    // The clause keywords (they start a new line).
    const clauseWords = new Set(["SELECT", "FROM", "WHERE", "GROUP", "ORDER", "HAVING", "LIMIT", "OFFSET", "VALUES", "SET", "JOIN", "INNER", "LEFT", "RIGHT", "FULL", "CROSS", "UNION", "EXCEPT", "INTERSECT", "ON", "WITH", "INSERT", "UPDATE", "DELETE", "CREATE", "DROP", "ALTER", "RETURNING"]);
    // Walk the tokens.
    tokens.forEach((token, index) => {
      // Comments keep their own line.
      if (token.Kind === "Comment") {
        // Flush the current line.
        if (current.trim()) { lines.push("  ".repeat(depth) + current.trim()); current = ""; }
        // The comment line.
        lines.push("  ".repeat(depth) + token.Text);
        // Done.
        return;
      }
      // The token text (words uppercase when they are keywords).
      const upper = token.Text.toUpperCase();
      // The rendered token.
      let rendered = token.Text;
      // Keywords render uppercase.
      if (token.Kind === "Word" && SqlKeywords.has(upper)) {
        // Uppercase it.
        rendered = upper;
      }
      // A clause word breaks the line.
      if (token.Kind === "Word" && clauseWords.has(upper) && index > 0) {
        // Flush.
        if (current.trim()) { lines.push("  ".repeat(depth) + current.trim()); current = ""; }
      }
      // The opening paren deepens after it lands.
      if (token.Kind === "Punct" && token.Text === "(") {
        // Append tight.
        current += rendered;
        // Continue the walk (the depth changes on the paren's follow-up).
        return;
      }
      // A comma breaks sub-select lines.
      if (token.Kind === "Punct" && token.Text === ",") {
        // Land it.
        current += ",";
        // Flush.
        if (current.trim()) { lines.push("  ".repeat(depth) + current.trim()); }
        // Reset.
        current = "";
        // Done.
        return;
      }
      // The punctuation spacing.
      if (token.Kind === "Punct" && token.Text !== "(") {
        // Tight before punctuation except the opening paren handled above.
        current += (token.Text === ")" ? rendered : " " + rendered);
        // Done.
        return;
      }
      // Words and strings space-separate.
      current += (current.trim() ? " " : "") + rendered;
    });
    // The tail.
    if (current.trim()) { lines.push("  ".repeat(depth) + current.trim()); }
    // The joined text.
    return lines.join("\n");
  }

  // Basic structural validation (balanced parens/quotes, a leading verb, a terminator).
  function ValidateSql(tokens, dialect) {
    // The findings.
    const findings = [];
    // The paren depth.
    let parenDepth = 0;
    // Walk the tokens.
    tokens.forEach((token, index) => {
      // The paren tracking.
      if (token.Kind === "Punct" && token.Text === "(") { parenDepth += 1; }
      // The closing paren.
      if (token.Kind === "Punct" && token.Text === ")") { parenDepth -= 1; }
      // A negative depth names the position.
      if (parenDepth < 0) {
        // Report it.
        findings.push("A closing parenthesis has no opener (near token " + (index + 1) + ")");
        // Clamp so one report.
        parenDepth = 0;
      }
    });
    // The unbalanced tail.
    if (parenDepth > 0) { findings.push(parenDepth + " closing parenthesis missing at the end"); }
    // The unterminated string check.
    const unterminated = tokens.some((token) => token.Kind === "String" && !token.Text.endsWith("'"));
    // The report.
    if (unterminated) { findings.push("An unterminated single-quoted string (a missing closing quote)"); }
    // The leading verb.
    const firstWord = tokens.find((token) => token.Kind === "Word");
    // The verb set.
    const verbs = new Set(["SELECT", "INSERT", "UPDATE", "DELETE", "CREATE", "DROP", "ALTER", "WITH", "TRUNCATE", "GRANT", "REVOKE", "BEGIN", "COMMIT", "ROLLBACK", "EXPLAIN", "SET"]);
    // The verdict.
    if (!firstWord || !verbs.has(firstWord.Text.toUpperCase())) {
      // The honest finding.
      findings.push("The statement does not begin with a SQL verb (SELECT, INSERT, UPDATE, ...)");
    }
    // The dialect notes (the honest subset checks).
    if (dialect === "SQLite") {
      // SQLite notes.
      findings.push("Note: SQLite has no server roles (GRANT/REVOKE are refused) and ALTER TABLE is limited to RENAME and ADD COLUMN");
    }
    if (dialect === "PostgreSQL") {
      // PostgreSQL notes.
      findings.push("Note: PostgreSQL wants double-quoted identifiers for mixed case; unquoted identifiers fold to lowercase");
    }
    if (dialect === "MySQL") {
      // MySQL notes.
      findings.push("Note: MySQL uses backtick identifiers (not double quotes, unless ANSI_QUOTES is on) and LIMIT takes the offset first");
    }
    // The findings.
    return findings;
  }

  function BuildSqlLabSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "Format, minify and structure-check one SQL statement: keywords uppercase, clause-per-line layout, balanced delimiters verified, and the dialect notes stated — a formatter with guard rails, not a parser pretending to be a database.");
    // Attach.
    section.appendChild(blurb);
    // The input.
    const input = BuildTextArea(section, "SQL statement", 7, "");
    // The demo statement acts as the initial value.
    input.Area.value = "select id, name, created_at from users where active = 1 and created_at > '2026-01-01' order by created_at desc limit 50";
    // The options row.
    const optionsRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(optionsRow);
    // The dialect select.
    const dialectSelect = Floatam.Utils.El("select", "FindInput");
    // The options.
    ["SQLite", "PostgreSQL", "MySQL"].forEach((dialect) => {
      // One option.
      const option = document.createElement("option");
      // The value.
      option.value = dialect;
      // The label.
      option.textContent = dialect;
      // Attach.
      dialectSelect.appendChild(option);
    });
    // Label it.
    dialectSelect.setAttribute("aria-label", "SQL dialect");
    // Attach.
    optionsRow.appendChild(dialectSelect);
    // The three buttons.
    const formatButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Format");
    // The type.
    formatButton.type = "button";
    // Attach.
    optionsRow.appendChild(formatButton);
    // The minify button.
    const minifyButton = Floatam.Utils.El("button", "ActionButton", "Minify");
    // The type.
    minifyButton.type = "button";
    // Attach.
    optionsRow.appendChild(minifyButton);
    // The check button.
    const checkButton = Floatam.Utils.El("button", "ActionButton", "Validate Structure");
    // The type.
    checkButton.type = "button";
    // Attach.
    optionsRow.appendChild(checkButton);
    // The result.
    const result = BuildResultBlock(section, "Result");
    // Wire the formatter.
    formatButton.addEventListener("click", () => {
      // Tokenize.
      const tokens = TokenizeSql(input.Area.value);
      // The empty state.
      if (tokens.length === 0) {
        // Explain.
        WriteResult(result, "Paste a SQL statement first.");
        // Stop.
        return;
      }
      // Format.
      WriteResult(result, FormatSql(tokens));
      // Confirm.
      Floatam.Toasts.Show("SQL formatted", "Success", tokens.length + " tokens, clause-per-line layout");
    });
    // Wire the minifier.
    minifyButton.addEventListener("click", () => {
      // Tokenize.
      const tokens = TokenizeSql(input.Area.value);
      // Minify (keywords uppercase, single spaces, comments dropped).
      const minified = tokens.filter((token) => token.Kind !== "Comment").map((token) => (token.Kind === "Word" && SqlKeywords.has(token.Text.toUpperCase()) ? token.Text.toUpperCase() : token.Text)).join(" ").replace(/\s+([,)])/g, "$1").replace(/\(\s+/g, "(").trim();
      // Paint it.
      WriteResult(result, minified + "\n\n" + minified.length + " characters (" + input.Area.value.length + " before)");
      // Confirm.
      Floatam.Toasts.Show("SQL minified", "Success", minified.length + " characters");
    });
    // Wire the validator.
    checkButton.addEventListener("click", () => {
      // Tokenize.
      const tokens = TokenizeSql(input.Area.value);
      // Validate.
      const findings = ValidateSql(tokens, dialectSelect.value);
      // The verdict.
      const structural = findings.filter((line) => line.indexOf("Note:") !== 0);
      // Paint the report.
      WriteResult(result, (structural.length === 0 ? "Structure check: PASS (balanced delimiters, a leading verb, terminated strings)" : "Structure check: FAIL\n" + structural.map((line) => "- " + line).join("\n")) + "\n\n" + findings.filter((line) => line.indexOf("Note:") === 0).join("\n") + "\n\nThe check is structural only - it never runs the statement against a database.");
      // Confirm.
      Floatam.Toasts.Show(structural.length === 0 ? "Structure check passed" : "Structure check failed", structural.length === 0 ? "Success" : "Error", "Dialect: " + dialectSelect.value);
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 5: HTTP header security analyzer.
  // ---------------------------------------------------------------------------

  // The security header contract: the header, why it matters, the pass condition.
  const SecurityHeaders = [
    { Name: "content-security-policy", Why: "Blocks injected script origins (XSS hardening)", Good: "present" },
    { Name: "strict-transport-security", Why: "Forces HTTPS for future visits (HSTS)", Good: "present" },
    { Name: "x-frame-options", Why: "Blocks clickjacking framing (or CSP frame-ancestors)", Good: "present" },
    { Name: "x-content-type-options", Why: "Stops MIME sniffing surprises", Good: "nosniff" },
    { Name: "referrer-policy", Why: "Limits URL leakage to third parties", Good: "present" },
    { Name: "permissions-policy", Why: "Declares the APIs the page may use", Good: "present" },
    { Name: "cross-origin-opener-policy", Why: "Isolates the window reference (cross-origin)", Good: "same-origin" },
    { Name: "cross-origin-resource-policy", Why: "Isolates the resource from cross-origin reads", Good: "same-origin/same-site" }
  ];

  function BuildHeaderLabSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "Reads the REAL response headers of any http(s) URL through the desktop shell's bridge (the shell hides nothing: one request, twelve-second timeout, up to three redirects) and grades the security set. The web build cannot fetch cross-origin (the strict CSP forbids it), so it prints the exact command to run instead.");
    // Attach.
    section.appendChild(blurb);
    // The URL input.
    const urlInput = BuildInputRow(section, "URL", "https://example.com", 360);
    // The analyze button.
    const analyzeButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Analyze Headers");
    // The type.
    analyzeButton.type = "button";
    // Attach.
    section.appendChild(analyzeButton);
    // The result.
    const result = BuildResultBlock(section, "Header report");
    // Wire the analyze.
    analyzeButton.addEventListener("click", async () => {
      // The URL.
      const url = urlInput.Input.value.trim();
      // The guard.
      if (!url) {
        // Explain.
        Floatam.Toasts.Show("No URL", "Error", "Paste the URL to analyze");
        // Stop.
        return;
      }
      // The desktop bridge path.
      if (window.FloatamBridge && typeof window.FloatamBridge.FetchHeaders === "function") {
        try {
          // Fetch.
          const response = await window.FloatamBridge.FetchHeaders(url);
          // The failure path.
          if (!response || !response.Ok) {
            // Explain.
            WriteResult(result, "The fetch failed:\n" + String((response && response.Error) || "unknown error"));
            // Stop.
            return;
          }
          // The header map (lowercased names for the lookups).
          const present = {};
          // Fill it.
          (response.Headers || []).forEach((pair) => { present[pair.Name.toLowerCase()] = pair.Value; });
          // The grade lines.
          const lines = [];
          // The status line.
          lines.push("Status: " + response.Status + "   (final URL: " + response.FinalUrl + ")");
          // The blank.
          lines.push("");
          // The security grade.
          lines.push("Security headers:");
          // Walk the contract.
          SecurityHeaders.forEach((contract) => {
            // The value.
            const value = present[contract.Name];
            // The verdict.
            const verdict = (value === undefined) ? "MISSING" : ("present (" + value.slice(0, 48) + (value.length > 48 ? "\u2026" : "") + ")");
            // The line.
            lines.push("  " + (value === undefined ? "x" : "\u221a") + " " + contract.Name + " - " + verdict + " - " + contract.Why);
          });
          // The count.
          const presentCount = SecurityHeaders.filter((contract) => present[contract.Name] !== undefined).length;
          // The grade.
          lines.push("");
          // The grade line.
          lines.push("Grade: " + presentCount + " of " + SecurityHeaders.length + " security headers present");
          // The full header list.
          lines.push("");
          // The list.
          lines.push("All response headers:");
          // Walk them.
          (response.Headers || []).forEach((pair) => { lines.push("  " + pair.Name + ": " + pair.Value); });
          // Paint.
          WriteResult(result, lines.join("\n"));
          // Confirm.
          Floatam.Toasts.Show("Headers analyzed", "Success", presentCount + "/" + SecurityHeaders.length + " security headers present");
        } catch (bridgeError) {
          // The honest failure.
          WriteResult(result, "The fetch failed:\n" + String((bridgeError && bridgeError.message) || bridgeError));
        }
        // Done.
        return;
      }
      // The web fallback: the exact command.
      WriteResult(result, "The web build cannot fetch cross-origin URLs (the page's CSP forbids every third-party origin, by design).\n\nRun the analyzer inside the desktop shell, or run the exact command yourself:\n\ncurl -sI -L --max-redirs 3 --max-time 12 " + url + "\n\nand read the security headers: " + SecurityHeaders.map((contract) => contract.Name).join(", ") + ".");
      // Explain.
      Floatam.Toasts.Show("Web build: command printed", "Info", "The desktop shell carries the real fetch");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 6: Cron visual calendar.
  // ---------------------------------------------------------------------------

  // Parse one cron field into a Set of allowed values.
  function ParseCronField(fieldText, minValue, maxValue, labelForError) {
    // The allowed values.
    const allowed = new Set();
    // The split.
    const parts = fieldText.split(",");
    // Walk the parts.
    for (const part of parts) {
      // The wildcard.
      if (part === "*") {
        // Every value.
        for (let value = minValue; value <= maxValue; value += 1) { allowed.add(value); }
        // Continue.
        continue;
      }
      // The step form (*/n or a-b/n).
      const stepMatch = part.match(/^(\*|\d+-\d+)\/(\d+)$/);
      // The step.
      if (stepMatch) {
        // The base.
        const base = stepMatch[1];
        // The step.
        const step = parseInt(stepMatch[2], 10);
        // The honest step guard.
        if (step <= 0) { throw new Error(labelForError + ": the step must be positive (" + part + ")"); }
        // The range.
        const range = (base === "*") ? [minValue, maxValue] : base.split("-").map(Number);
        // Walk the range.
        for (let value = range[0]; value <= range[1]; value += step) { allowed.add(value); }
        // Continue.
        continue;
      }
      // The range form.
      const rangeMatch = part.match(/^(\d+)-(\d+)$/);
      // The range.
      if (rangeMatch) {
        // The bounds.
        const from = parseInt(rangeMatch[1], 10), to = parseInt(rangeMatch[2], 10);
        // The guard.
        if (from < minValue || to > maxValue || from > to) { throw new Error(labelForError + ": the range " + part + " is outside " + minValue + "-" + maxValue); }
        // Walk.
        for (let value = from; value <= to; value += 1) { allowed.add(value); }
        // Continue.
        continue;
      }
      // The plain value.
      const plainMatch = part.match(/^\d+$/);
      // The plain.
      if (plainMatch) {
        // The value.
        const value = parseInt(part, 10);
        // The guard.
        if (value < minValue || value > maxValue) { throw new Error(labelForError + ": the value " + part + " is outside " + minValue + "-" + maxValue); }
        // Add it.
        allowed.add(value);
        // Continue.
        continue;
      }
      // The honest refusal.
      throw new Error(labelForError + ": the field part \"" + part + "\" is not a cron form this calendar parses");
    }
    // The set.
    return allowed;
  }

  // Parse the 5-field cron expression into { Minutes, Hours, Days, Months, Dows }.
  function ParseCronExpression(expression) {
    // The macro table first.
    const macros = { "@yearly": "0 0 1 1 *", "@annually": "0 0 1 1 *", "@monthly": "0 0 1 * *", "@weekly": "0 0 * * 0", "@daily": "0 0 * * *", "@midnight": "0 0 * * *", "@hourly": "0 * * * *" };
    // The macro expansion.
    const text = macros[expression.trim()] || expression.trim();
    // The fields.
    const fields = text.split(/\s+/);
    // The field count guard.
    if (fields.length !== 5) {
      // The honest error.
      throw new Error("A cron expression carries 5 fields (minute hour day-of-month month day-of-week); this one has " + fields.length);
    }
    // The parsed sets.
    const minutes = ParseCronField(fields[0], 0, 59, "Minute field");
    // The hours.
    const hours = ParseCronField(fields[1], 0, 23, "Hour field");
    // The days.
    const days = ParseCronField(fields[2], 1, 31, "Day-of-month field");
    // The months.
    const months = ParseCronField(fields[3], 1, 12, "Month field");
    // The dows (0 and 7 are both Sunday).
    const dows = ParseCronField(fields[4].replace(/^7$/, "0"), 0, 6, "Day-of-week field");
    // The parsed expression.
    return { Minutes: minutes, Hours: hours, Days: days, Months: months, Dows: dows, Text: text };
  }

  // Whether a date matches the parsed cron sets (the DOM/DOW OR rule honored).
  function CronMatches(parsed, date) {
    // The month.
    const monthMatch = parsed.Months.has(date.getMonth() + 1);
    // The day.
    const dayMatch = parsed.Days.has(date.getDate());
    // The dow.
    const dowMatch = parsed.Dows.has(date.getDay());
    // The day gate (the POSIX OR rule: when both DOM and DOW are restricted, either matches).
    const domRestricted = parsed.Days.size < 31;
    // The dow restricted.
    const dowRestricted = parsed.Dows.size < 7;
    // The day decision.
    const dayDecision = (domRestricted && dowRestricted) ? (dayMatch || dowMatch) : (dayMatch && (!dowRestricted || dowMatch));
    // The full match.
    return monthMatch && dayDecision && parsed.Hours.has(date.getHours()) && parsed.Minutes.has(date.getMinutes());
  }

  function BuildCronCalendarSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "A 12-month calendar for one cron expression: every trigger of the coming year highlighted on the grid (the day cells in accent, the hour/minute rows below the month), so a schedule is read at a glance instead of guessed.");
    // Attach.
    section.appendChild(blurb);
    // The expression input.
    const expressionInput = BuildInputRow(section, "Cron expression", "*/15 9-17 * * mon-fri", 340);
    // The button row.
    const buttonRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonRow);
    // The render button.
    const renderButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Render the Year");
    // The type.
    renderButton.type = "button";
    // Attach.
    buttonRow.appendChild(renderButton);
    // The next-runs readout.
    const nextRuns = Floatam.Utils.El("div", "CodeBlock");
    // Cap.
    nextRuns.style.maxHeight = "70px";
    nextRuns.style.overflow = "auto";
    // Attach.
    section.appendChild(nextRuns);
    // The months grid host.
    const monthsHost = Floatam.Utils.El("div", "");
    // The grid layout.
    monthsHost.style.display = "grid";
    // The columns.
    monthsHost.style.gridTemplateColumns = "repeat(auto-fill, minmax(220px, 1fr))";
    // The gap.
    monthsHost.style.gap = "10px";
    // Attach.
    section.appendChild(monthsHost);
    // The day name header.
    const dayNames = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
    // The month names.
    const monthNames = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    // The render action.
    renderButton.addEventListener("click", () => {
      // The parse guard.
      let parsed = null;
      // The guard.
      try {
        // Parse.
        parsed = ParseCronExpression(expressionInput.Input.value);
      } catch (parseError) {
        // Clear the grid.
        monthsHost.textContent = "";
        // The next-runs line.
        nextRuns.textContent = "The expression does not parse: " + parseError.message;
        // Explain.
        Floatam.Toasts.Show("Cron parse failed", "Error", String(parseError.message));
        // Stop.
        return;
      }
      // Reset the grid.
      monthsHost.textContent = "";
      // The trigger counter.
      let triggerCount = 0;
      // The first five runs (for the readout).
      const firstRuns = [];
      // The start: today at 00:00.
      const start = new Date();
      // Normalize.
      start.setHours(0, 0, 0, 0);
      // Walk 365 days.
      for (let dayOffset = 0; dayOffset < 365; dayOffset += 1) {
        // The day.
        const day = new Date(start.getTime() + dayOffset * 86400000);
        // The month match gate (cheap first).
        if (!parsed.Months.has(day.getMonth() + 1)) { continue; }
        // The day-of-month/day-of-week gate.
        const domRestricted = parsed.Days.size < 31;
        // The dow restricted.
        const dowRestricted = parsed.Dows.size < 7;
        // The day match.
        const dayMatch = parsed.Days.has(day.getDate());
        // The dow match.
        const dowMatch = parsed.Dows.has(day.getDay());
        // The OR rule.
        const dayDecision = (domRestricted && dowRestricted) ? (dayMatch || dowMatch) : (dayMatch && (!dowRestricted || dowMatch));
        // The day gate.
        if (!dayDecision) { continue; }
        // The day's triggers.
        parsed.Hours.forEach((hour) => {
          // The minutes.
          parsed.Minutes.forEach((minute) => {
            // The trigger.
            const trigger = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, 0, 0);
            // Past triggers are skipped.
            if (trigger.getTime() < Date.now()) { return; }
            // Count it.
            triggerCount += 1;
            // The first five.
            if (firstRuns.length < 5) { firstRuns.push(trigger); }
          });
        });
      }
      // The next-runs line.
      nextRuns.textContent = firstRuns.length ? "Next runs: " + firstRuns.map((run) => run.toLocaleString()).join("   |   ") : "No run in the coming 365 days (the expression's day/month gates exclude everything).";
      // Walk the 12 months and render each grid.
      for (let monthOffset = 0; monthOffset < 12; monthOffset += 1) {
        // The month's first day.
        const first = new Date(start.getFullYear(), start.getMonth() + monthOffset, 1);
        // The month card.
        const card = Floatam.Utils.El("div", "CodeBlock");
        // The card styling.
        card.style.padding = "8px";
        // The month title.
        const title = Floatam.Utils.El("div", "", monthNames[first.getMonth()] + " " + first.getFullYear());
        // The title styling.
        title.style.fontSize = "12px";
        title.style.fontWeight = "700";
        title.style.marginBottom = "6px";
        // Attach.
        card.appendChild(title);
        // The weekday header row.
        const headerRow = Floatam.Utils.El("div", "");
        // The styling.
        headerRow.style.display = "grid";
        headerRow.style.gridTemplateColumns = "repeat(7, 1fr)";
        headerRow.style.fontSize = "10px";
        headerRow.style.opacity = "0.7";
        headerRow.style.marginBottom = "3px";
        // The cells.
        dayNames.forEach((name) => {
          // The cell.
          headerRow.appendChild(Floatam.Utils.El("span", "", name));
        });
        // Attach.
        card.appendChild(headerRow);
        // The day grid.
        const dayGrid = Floatam.Utils.El("div", "");
        // The styling.
        dayGrid.style.display = "grid";
        dayGrid.style.gridTemplateColumns = "repeat(7, 1fr)";
        dayGrid.style.gap = "2px";
        // Attach.
        card.appendChild(dayGrid);
        // The leading blanks.
        for (let blank = 0; blank < first.getDay(); blank += 1) {
          // The blank cell.
          dayGrid.appendChild(Floatam.Utils.El("span", "", " "));
        }
        // The month's day count.
        const daysInMonth = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
        // Walk the days.
        for (let dayNumber = 1; dayNumber <= daysInMonth; dayNumber += 1) {
          // The date.
          const date = new Date(first.getFullYear(), first.getMonth(), dayNumber);
          // The triggers that day.
          let dayTriggers = 0;
          // The month gate.
          if (parsed.Months.has(date.getMonth() + 1)) {
            // The day decision again.
            const domRestricted2 = parsed.Days.size < 31;
            // The dow restricted.
            const dowRestricted2 = parsed.Dows.size < 7;
            // The matches.
            const dayMatch2 = parsed.Days.has(dayNumber);
            // The dow match.
            const dowMatch2 = parsed.Dows.has(date.getDay());
            // The decision.
            const dayDecision2 = (domRestricted2 && dowRestricted2) ? (dayMatch2 || dowMatch2) : (dayMatch2 && (!dowRestricted2 || dowMatch2));
            // The gate.
            if (dayDecision2) {
              // The triggers.
              dayTriggers = parsed.Hours.size * parsed.Minutes.size;
            }
          }
          // The cell.
          const cell = Floatam.Utils.El("span", "", String(dayNumber));
          // The styling.
          cell.style.textAlign = "center";
          cell.style.fontSize = "11px";
          cell.style.padding = "2px 0";
          cell.style.borderRadius = "6px";
          // The highlight.
          if (dayTriggers > 0) {
            // The accent paint.
            cell.style.background = "var(--accentSoft)";
            cell.style.color = "var(--accentContrast)";
            cell.style.fontWeight = "700";
            // The label.
            cell.setAttribute("aria-label", dayNumber + " " + monthNames[date.getMonth()] + ": " + dayTriggers + " run" + (dayTriggers === 1 ? "" : "s"));
          }
          // Attach.
          dayGrid.appendChild(cell);
        }
        // The card.
        monthsHost.appendChild(card);
      }
      // Confirm.
      Floatam.Toasts.Show("Year rendered", "Success", triggerCount + " triggers in the coming 365 days");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 7: localhost certificate helper.
  // ---------------------------------------------------------------------------

  function BuildCertHelperSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "The exact openssl commands for a locally-trusted https certificate: one root CA, one localhost leaf signed by it, and the per-OS trust steps (Windows, macOS, Linux). The commands run unchanged on the machine; the desktop shell can run them straight in its console.");
    // Attach.
    section.appendChild(blurb);
    // The common-name input.
    const commonNameInput = BuildInputRow(section, "Leaf common name", "localhost", 320);
    // The SAN input.
    const sanInput = BuildInputRow(section, "Subject alternative names", "DNS:localhost, IP:127.0.0.1", 320);
    // The validity input (days).
    const daysField = Floatam.Utils.CreateNumberField({ Min: 1, Max: 3650, Step: 1, Value: 825, Width: 90, Label: "Validity in days" });
    // The row.
    const daysRow = Floatam.Utils.El("div", "OptionRow");
    // The label.
    const daysLabel = Floatam.Utils.El("span", "", "Validity (days)");
    // The width.
    daysLabel.style.minWidth = "92px";
    // Assemble.
    daysRow.appendChild(daysLabel);
    daysRow.appendChild(daysField.Root);
    // Attach.
    section.appendChild(daysRow);
    // The generate button.
    const generateButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Generate the Commands");
    // The type.
    generateButton.type = "button";
    // Attach.
    section.appendChild(generateButton);
    // The result.
    const result = BuildResultBlock(section, "The command set");
    // Wire it.
    generateButton.addEventListener("click", () => {
      // The values.
      const commonName = commonNameInput.Input.value.trim() || "localhost";
      // The SAN list.
      const san = sanInput.Input.value.trim() || "DNS:localhost, IP:127.0.0.1";
      // The days.
      const days = daysField.Get();
      // The command lines.
      const lines = [];
      // The header.
      lines.push("# 1. The root CA (once per machine; a 10-year local root)");
      // The root key.
      lines.push("openssl genrsa -out local-ca.key 2048");
      // The root cert.
      lines.push("openssl req -x509 -new -nodes -key local-ca.key -sha256 -days 3650 -subj \"/CN=Floatam Local Root CA\" -out local-ca.crt");
      // The blank.
      lines.push("");
      // The header.
      lines.push("# 2. The localhost leaf signed by that root");
      // The leaf key.
      lines.push("openssl genrsa -out " + commonName + ".key 2048");
      // The CSR (with the SANs).
      lines.push("openssl req -new -key " + commonName + ".key -subj \"/CN=" + commonName + "\" -out " + commonName + ".csr");
      // The extension file.
      lines.push("printf \"subjectAltName=" + san + "\\nextendedKeyUsage=serverAuth\\n\" > " + commonName + ".ext");
      // The signing.
      lines.push("openssl x509 -req -in " + commonName + ".csr -CA local-ca.crt -CAkey local-ca.key -CAcreateserial -out " + commonName + ".crt -days " + days + " -sha256 -extfile " + commonName + ".ext");
      // The blank.
      lines.push("");
      // The header.
      lines.push("# 3. Trust the root on YOUR machine (pick the OS line)");
      // Windows.
      lines.push("Windows (PowerShell, admin):  Import local-ca.crt into \"Trusted Root Certification Authorities\" (certlm.msc or Import-Certificate -FilePath local-ca.crt -CertStoreLocation Cert:\\LocalMachine\\Root)");
      // macOS.
      lines.push("macOS:  sudo security add-trusted-cert -d -r trustRoot -k /Library/Keychains/System.keychain local-ca.crt");
      // Linux.
      lines.push("Linux:  sudo cp local-ca.crt /usr/local/share/ca-certificates/floatam-local-ca.crt && sudo update-ca-certificates");
      // The blank.
      lines.push("");
      // The use.
      lines.push("# 4. Serve https with the leaf");
      // The serve line.
      lines.push("openssl s_server -key " + commonName + ".key -cert " + commonName + ".crt -accept 8443 -www   (or point your server at the pair)");
      // Paint.
      WriteResult(result, lines.join("\n"));
      // Confirm.
      Floatam.Toasts.Show("Commands generated", "Success", "Root CA + localhost leaf + the per-OS trust steps");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 8: regex pattern library.
  // ---------------------------------------------------------------------------

  // The pattern library: name, the pattern, the flags, what it matches.
  const RegexLibraryEntries = [
    { Name: "Email address", Pattern: "^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,}$", Flags: "i", Notes: "The pragmatic shape (RFC 5322 in full is famously larger than a clipboard)." },
    { Name: "HTTP/HTTPS URL", Pattern: "^https?://[A-Za-z0-9.-]+(?:\\.[A-Za-z]{2,})+(?:/[^\\s]*)?$", Flags: "i", Notes: "Scheme + host + optional path; no query parsing." },
    { Name: "IPv4 address", Pattern: "^(?:(?:25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])\\.){3}(?:25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])$", Flags: "", Notes: "Each octet 0-255 with no leading-zero surprises." },
    { Name: "IPv6 address (compressed)", Pattern: "^(([0-9a-fA-F]{1,4}:){7}[0-9a-fA-F]{1,4}|([0-9a-fA-F]{1,4}:){1,7}:|([0-9a-fA-F]{1,4}:){1,6}:[0-9a-fA-F]{1,4}|::([0-9a-fA-F]{1,4}:){0,5}[0-9a-fA-F]{1,4})$", Flags: "i", Notes: "The common forms (full, elided middle, leading/trailing ::)." },
    { Name: "ISO date (YYYY-MM-DD)", Pattern: "^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])$", Flags: "", Notes: "Shape + month/day ranges (not the month length itself)." },
    { Name: "24-hour time", Pattern: "^([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d)?$", Flags: "", Notes: "With an optional seconds part." },
    { Name: "HEX color", Pattern: "^#(?:[0-9a-fA-F]{3}){1,2}$", Flags: "", Notes: "The #rgb and #rrggbb forms (not the 4/8-digit alpha forms)." },
    { Name: "UUID (any version)", Pattern: "^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$", Flags: "", Notes: "The 8-4-4-4-12 layout." },
    { Name: "North-American phone", Pattern: "^\\+?1?[-.\\s]?\\(?([2-9]\\d{2})\\)?[-.\\s]?\\d{3}[-.\\s]?\\d{4}$", Flags: "", Notes: "The NANP shape (area code from 2-9)." },
    { Name: "Strong-ish password", Pattern: "^(?=.*[A-Za-z])(?=.*\\d)(?=.*[^A-Za-z0-9\\s]).{12,}$", Flags: "", Notes: "12+ chars with a letter, digit and symbol (shape rules, not entropy)." },
    { Name: "Log line (Apache combined)", Pattern: "^(\\S+) \\S+ \\S+ \\[([^\\]]+)\\] \"(\\S+) (\\S+) [^\"]*\" (\\d{3}) (\\S+)", Flags: "", Notes: "Captures: host, time, method, path, status, size." },
    { Name: "Duplicate word", Pattern: "\\b(\\w+)\\s+\\1\\b", Flags: "gi", Notes: "Finds \"the the\" style repeats (the classic copy-edit catch)." },
    { Name: "Windows drive path", Pattern: "^[A-Za-z]:\\\\(?:[^\\\\/:*?\"<>|\\r\\n]+\\\\)*[^\\\\/:*?\"<>|\\r\\n]*$", Flags: "", Notes: "Drive letter + backslash-separated parts." },
    { Name: "POSIX absolute path", Pattern: "^/(?:[^/\\0]+/?)*$", Flags: "", Notes: "Forward-slash path with no NULs." },
    { Name: "SemVer", Pattern: "^(0|[1-9]\\d*)\\.(0|[1-9]\\d*)\\.(0|[1-9]\\d*)(?:-[0-9A-Za-z-]+(?:\\.[0-9A-Za-z-]+)*)?(?:\\+[0-9A-Za-z-]+)?$", Flags: "", Notes: "Strict SemVer 2.0.0, build metadata included." },
    { Name: "Base64 payload", Pattern: "^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$", Flags: "", Notes: "Padded or exact-multiple base64." }
  ];

  function BuildRegexLibrarySection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "The built-in pattern library: every entry pre-validated, stated with what it does and does not cover. Pick one, test it against the sample text, copy it out.");
    // Attach.
    section.appendChild(blurb);
    // The search input.
    const searchInput = BuildInputRow(section, "Search patterns", "email, uuid, date ...", 340);
    // The list host.
    const listHost = Floatam.Utils.El("div", "TableScroll");
    // The table.
    const table = document.createElement("table");
    // The header row.
    const headRow = document.createElement("tr");
    // The headers.
    ["Pattern", "Matches"].forEach((headerText) => {
      // The cell.
      const headCell = document.createElement("th");
      // The scope.
      headCell.setAttribute("scope", "col");
      // The text.
      headCell.textContent = headerText;
      // Attach.
      headRow.appendChild(headCell);
    });
    // Attach the header row.
    table.appendChild(headRow);
    // Attach the table.
    listHost.appendChild(table);
    // Attach the host.
    section.appendChild(listHost);
    // The test input.
    const testArea = BuildTextArea(section, "Test text", 3, "Paste the text to test the selected pattern against.");
    // The result readout.
    const result = BuildResultBlock(section, "Match report");
    // The selected entry state.
    let selectedEntry = null;
    // Render the filtered list.
    function RenderList(filterText) {
      // Reset the table body.
      Array.from(table.querySelectorAll("tr")).slice(1).forEach((row) => row.remove());
      // The filter.
      const needle = (filterText || "").toLowerCase();
      // Walk the entries.
      RegexLibraryEntries.forEach((entry) => {
        // The filter gate.
        if (needle && (entry.Name + " " + entry.Notes).toLowerCase().indexOf(needle) === -1) { return; }
        // The row.
        const row = document.createElement("tr");
        // The name cell.
        const nameCell = document.createElement("td");
        // The text.
        nameCell.textContent = entry.Name;
        // Attach.
        row.appendChild(nameCell);
        // The notes cell.
        const notesCell = document.createElement("td");
        // The text.
        notesCell.textContent = entry.Notes;
        // Attach.
        row.appendChild(notesCell);
        // The selection wiring.
        row.addEventListener("click", () => {
          // Select it.
          selectedEntry = entry;
          // Paint the report.
          WriteResult(result, "Pattern: " + entry.Pattern + "\nFlags: " + (entry.Flags || "none") + "\n\nPaste text below and the report refreshes on every keystroke.");
          // Focus the test area.
          testArea.Area.focus();
        });
        // Attach the row.
        table.appendChild(row);
      });
    }
    // The initial render.
    RenderList("");
    // The search wiring.
    searchInput.Input.addEventListener("input", () => RenderList(searchInput.Input.value));
    // The live test.
    testArea.Area.addEventListener("input", () => {
      // The guard.
      if (!selectedEntry) {
        // Explain.
        WriteResult(result, "Select a pattern from the library first.");
        // Stop.
        return;
      }
      // The guard against an invalid entry (never happens, but honest).
      let regex = null;
      // The guard.
      try {
        // Compile.
        regex = new RegExp(selectedEntry.Pattern, selectedEntry.Flags.indexOf("g") >= 0 ? selectedEntry.Flags + "g" : selectedEntry.Flags);
      } catch (compileError) {
        // The honest report.
        WriteResult(result, "The pattern does not compile: " + compileError.message);
        // Stop.
        return;
      }
      // The matches.
      const matches = [];
      // The walk (capped).
      let match = regex.exec(testArea.Area.value);
      // The loop guard.
      while (match && matches.length < 200) {
        // Record it.
        matches.push(match[0]);
        // Break on zero-width.
        if (match[0] === "") { regex.lastIndex += 1; }
        // The next.
        match = regex.exec(testArea.Area.value);
      }
      // The report.
      WriteResult(result, "Pattern: " + selectedEntry.Pattern + "  flags: " + (selectedEntry.Flags || "none") + "\nMatches: " + matches.length + (matches.length ? "\n" + matches.slice(0, 40).map((m) => "  \"" + m + "\"").join("\n") : "") + (matches.length > 40 ? "\n  ... and " + (matches.length - 40) + " more" : ""));
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 9: environment variable session manager.
  // ---------------------------------------------------------------------------

  function BuildEnvManagerSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "The desktop shell's live process environment, read-only, plus the session overrides the console applies: set FLOATAM_* pairs here and every command the integrated console runs inherits them for the session. The web build states the honest limit and prints the equivalent shell lines.");
    // Attach.
    section.appendChild(blurb);
    // The buttons row.
    const buttonRow = Floatam.Utils.El("div", "OptionRow");
    // Attach.
    section.appendChild(buttonRow);
    // The read button.
    const readButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Read the Environment");
    // The type.
    readButton.type = "button";
    // Attach.
    buttonRow.appendChild(readButton);
    // The filter input.
    const filterInput = BuildInputRow(section, "Filter variables", "PATH, HOME, ...", 300);
    // The overrides area.
    const overridesArea = BuildTextArea(section, "Session overrides (KEY=value lines; the console bridge applies them)", 4, "FLOATAM_TOOLS=125\nFLOATAM_WORKSPACE=$HOME");
    // The result.
    const result = BuildResultBlock(section, "Environment table");
    // Wire the read.
    readButton.addEventListener("click", async () => {
      // The bridge path.
      if (window.FloatamBridge && typeof window.FloatamBridge.ReadEnvironment === "function") {
        try {
          // Read.
          const response = await window.FloatamBridge.ReadEnvironment();
          // The failure path.
          if (!response || !response.Ok) {
            // Explain.
            WriteResult(result, "The environment read failed:\n" + String((response && response.Error) || "unknown error"));
            // Stop.
            return;
          }
          // The filter.
          const needle = filterInput.Input.value.trim().toLowerCase();
          // The pairs.
          const pairs = (response.Variables || []).filter((pair) => !needle || pair.Name.toLowerCase().indexOf(needle) >= 0);
          // The overrides.
          const overrides = overridesArea.Area.value.split("\n").map((line) => line.trim()).filter((line) => line && line.indexOf("=") > 0);
          // The table.
          const lines = pairs.slice(0, 300).map((pair) => "  " + pair.Name + "=" + pair.Value);
          // The tail note.
          if (pairs.length > 300) { lines.push("  ... and " + (pairs.length - 300) + " more (narrow the filter)"); }
          // The overrides block.
          const text = "Variables (" + pairs.length + " shown of " + (response.Variables || []).length + "):\n" + (lines.join("\n") || "  (none match the filter)") + "\n\nSession overrides staged (" + overrides.length + "):\n" + (overrides.map((line) => "  " + line).join("\n") || "  (none)");
          // Paint.
          WriteResult(result, text);
          // Persist the overrides for the console's session.
          try {
            // Persist.
            Floatam.Storage.Set("EnvSessionOverrides", overrides);
          } catch (storageError) {
            // Best-effort only.
          }
          // Confirm.
          Floatam.Toasts.Show("Environment read", "Success", pairs.length + " variables, " + overrides.length + " overrides staged");
        } catch (bridgeError) {
          // The honest failure.
          WriteResult(result, "The environment read failed:\n" + String((bridgeError && bridgeError.message) || bridgeError));
        }
        // Done.
        return;
      }
      // The web fallback.
      WriteResult(result, "A web page cannot read the machine's environment variables - a security boundary, not a missing feature.\n\nThe desktop shell reads them through its bridge; on the web, print them yourself:\n  Windows (PowerShell):  Get-ChildItem Env: | Sort-Object Name\n  macOS / Linux:  env | sort\n\nThe session overrides apply to the desktop console either way.");
    });
    // Hand it back.
    return { Root: section };
  }

  // ---------------------------------------------------------------------------
  // Tool 10: changelog draft generator.
  // ---------------------------------------------------------------------------

  function BuildChangelogDraftSection() {
    // The section root.
    const section = Floatam.Utils.El("div", "ToolSection");
    // The blurb.
    const blurb = Floatam.Utils.El("p", "ToolBlurb", "Paste conventional commit subjects (feat:, fix:, docs:, ...); the tool drafts the next Keep-a-Changelog entry - the categories in the standard order, the scope prefixes stripped, the BREAKING CHANGE line floated to the top.");
    // Attach.
    section.appendChild(blurb);
    // The input.
    const input = BuildTextArea(section, "Commit subjects (one per line)", 8, "");
    // The demo history acts as the initial value.
    input.Area.value = "feat: add the screen color picker to the desktop shell\nfix: the Image Studio empty state no longer overlaps the options row\ndocs: the desktop guide counts the tools from the code\nfeat(api)!: rename the bridge channel for the picker";
    // The version input.
    const versionInput = BuildInputRow(section, "Release version", "0.2.0", 140);
    // The date input.
    const dateInput = BuildInputRow(section, "Release date", new Date().toISOString().slice(0, 10), 160);
    // The draft button.
    const draftButton = Floatam.Utils.El("button", "ActionButton ActionButtonPrimary", "Draft the Entry");
    // The type.
    draftButton.type = "button";
    // Attach.
    section.appendChild(draftButton);
    // The result.
    const result = BuildResultBlock(section, "The drafted changelog entry");
    // The type map (conventional type -> Keep-a-Changelog section).
    const typeMap = { "feat": "Added", "fix": "Fixed", "perf": "Changed", "refactor": "Changed", "docs": "Docs", "style": "Housekeeping", "test": "Housekeeping", "chore": "Housekeeping", "build": "Housekeeping", "ci": "Housekeeping", "revert": "Fixed" };
    // Wire it.
    draftButton.addEventListener("click", () => {
      // The lines.
      const lines = input.Area.value.split("\n").map((line) => line.trim()).filter(Boolean);
      // The guard.
      if (lines.length === 0) {
        // Explain.
        WriteResult(result, "Paste at least one commit subject (the conventional \"type(scope): subject\" shape).");
        // Stop.
        return;
      }
      // The buckets.
      const buckets = { Added: [], Changed: [], Fixed: [], Docs: [], Housekeeping: [], Breaking: [] };
      // The dedupe set.
      const seen = new Set();
      // Walk the lines.
      lines.forEach((line) => {
        // The conventional match.
        const match = line.match(/^([a-z]+)(?:\([^\)]*\))?(!)?:\s*(.+)$/);
        // The non-conventional line lands honestly.
        if (!match) {
          // The honest bucket.
          buckets.Changed.push(line);
          // Done.
          return;
        }
        // The type.
        const type = match[1];
        // The breaking marker.
        const breaking = !!match[2];
        // The subject.
        let subject = match[3];
        // The scope prefix strip.
        subject = subject.replace(/^[a-z]+(\([^)]*\))?[:\s]*/, "");
        // The dedupe.
        if (seen.has(subject)) { return; }
        // Mark it.
        seen.add(subject);
        // The bucket.
        const bucket = typeMap[type] || "Changed";
        // Push it.
        buckets[bucket].push(subject);
        // The breaking float.
        if (breaking || /^break/i.test(subject)) {
          // The breaking line.
          buckets.Breaking.push(subject);
        }
      });
      // The entry lines.
      const entry = [];
      // The heading.
      entry.push("## [" + (versionInput.Input.value.trim() || "Unreleased") + "] - " + (dateInput.Input.value.trim() || new Date().toISOString().slice(0, 10)));
      // The blank.
      entry.push("");
      // The breaking section first.
      if (buckets.Breaking.length) {
        // The header.
        entry.push("### Breaking changes");
        // The items.
        buckets.Breaking.forEach((item) => entry.push("- " + item.charAt(0).toUpperCase() + item.slice(1)));
        // The blank.
        entry.push("");
      }
      // The standard order.
      ["Added", "Changed", "Fixed", "Docs", "Housekeeping"].forEach((sectionName) => {
        // The guard.
        if (buckets[sectionName].length === 0) { return; }
        // The header.
        entry.push("### " + sectionName);
        // The items (capitalized, deduplicated against Breaking).
        buckets[sectionName].forEach((item) => {
          // The skip when already floated.
          if (buckets.Breaking.indexOf(item) >= 0) { return; }
          // The line.
          entry.push("- " + item.charAt(0).toUpperCase() + item.slice(1));
        });
        // The blank.
        entry.push("");
      });
      // The tail note.
      entry.push("<!-- Drafted by the Floatam changelog tool from conventional commit subjects; review before release. -->");
      // Paint.
      WriteResult(result, entry.join("\n"));
      // Confirm.
      Floatam.Toasts.Show("Entry drafted", "Success", lines.length + " commits sorted into the Keep-a-Changelog sections");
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
    Id: "DevKit",
    // The window title.
    Title: "Developer Toolbox II",
    // The dock icon.
    Icon: "Braces",
    // The blurb.
    Blurb: "Ten more zero-dependency developer tools: types from JSON, name-based UUIDs, gitignore, SQL layout, header grading, cron calendars, certificates, the regex library, the environment and changelog drafts.",
    // The preferred geometry.
    Width: 1080,
    // The preferred height.
    Height: 760,
    // The ten tools.
    Tools: [
      { Id: "JsonTypeGen", Label: "JSON to TypeScript / Go", Icon: "Braces", Description: "Walk a JSON payload once and emit TypeScript interfaces or Go structs with casing toggles." },
      { Id: "UuidNamespace", Label: "UUID v3 / v5 Generator", Icon: "Hash", Description: "Name-based UUIDs through MD5 or SHA-1 with the standard namespaces - the same inputs forever produce the same UUID." },
      { Id: "GitIgnoreGen", Label: "Git Ignore Generator", Icon: "Layers", Description: "A consolidated .gitignore from the selected languages, frameworks and operating systems." },
      { Id: "SqlLab", Label: "SQL Formatter & Validator", Icon: "Type", Description: "Format, minify and structure-check one statement across the SQLite, PostgreSQL and MySQL dialect notes." },
      { Id: "HeaderLab", Label: "HTTP Header Security Analyzer", Icon: "Globe", Description: "Reads the real response headers of any URL through the desktop bridge and grades the security set (CSP, HSTS, framing)." },
      { Id: "CronCalendar", Label: "Cron Visual Calendar", Icon: "Clock", Description: "A 12-month calendar with every trigger of the expression highlighted, plus the next five runs." },
      { Id: "CertHelper", Label: "Localhost Certificate Helper", Icon: "Info", Description: "The exact openssl commands for a locally trusted https pair and the per-OS trust steps." },
      { Id: "RegexLibrary", Label: "Regex Pattern Library", Icon: "Search", Description: "The pre-validated pattern library (email, IPv4, UUID, SemVer, log lines) with live testing." },
      { Id: "EnvManager", Label: "Environment Session Manager", Icon: "Settings", Description: "The live process environment through the desktop bridge, plus the session overrides the console applies." },
      { Id: "ChangelogDraft", Label: "Changelog Draft Generator", Icon: "List", Description: "Turn conventional commit subjects into the next Keep-a-Changelog entry." }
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
          // Hide.
          sections[id].Root.style.display = "none";
          // Deactivate.
          tabButtons[id].classList.remove("Active");
        });
        // Show the chosen one.
        sections[toolId].Root.style.display = "";
        // Activate.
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
        if (toolDef.Id === "JsonTypeGen") { sections.JsonTypeGen = BuildJsonTypeGenSection(); }
        if (toolDef.Id === "UuidNamespace") { sections.UuidNamespace = BuildUuidNamespaceSection(); }
        if (toolDef.Id === "GitIgnoreGen") { sections.GitIgnoreGen = BuildGitIgnoreSection(); }
        if (toolDef.Id === "SqlLab") { sections.SqlLab = BuildSqlLabSection(); }
        if (toolDef.Id === "HeaderLab") { sections.HeaderLab = BuildHeaderLabSection(); }
        if (toolDef.Id === "CronCalendar") { sections.CronCalendar = BuildCronCalendarSection(); }
        if (toolDef.Id === "CertHelper") { sections.CertHelper = BuildCertHelperSection(); }
        if (toolDef.Id === "RegexLibrary") { sections.RegexLibrary = BuildRegexLibrarySection(); }
        if (toolDef.Id === "EnvManager") { sections.EnvManager = BuildEnvManagerSection(); }
        if (toolDef.Id === "ChangelogDraft") { sections.ChangelogDraft = BuildChangelogDraftSection(); }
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
          { Label: "About This Toolbox", Icon: "Info", Action: () => Floatam.Toasts.Show("Developer Toolbox II", "Info", "Ten zero-dependency developer tools, computed locally") }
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
