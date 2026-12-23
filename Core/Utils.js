// Utils.js — the shared helpers every Floatam module uses.
// Formatting rule: camelCase variables, CamelCase functions, 2-space indent, double quotes, comments above each block ending with a period.

// Create the single global namespace every module attaches to.
window.Floatam = window.Floatam || {};

// Wrap the whole module in an IIFE to keep its private helpers out of the global scope.
(function () {
  // Hold the module object this file contributes to the namespace.
  const Utils = {};

  // Create a DOM element with an optional class list and text content in one call.
  Utils.El = function (tagName, className, textContent) {
    // Create the element from the tag name.
    const node = document.createElement(tagName);
    // Apply the optional class string when one was provided.
    if (className) {
      // Set the className attribute directly for speed.
      node.className = className;
    }
    // Apply the optional text content when one was provided.
    if (textContent !== undefined && textContent !== null) {
      // Set the text through textContent so nothing is ever parsed as markup.
      node.textContent = textContent;
    }
    // Return the constructed element to the caller.
    return node;
  };

  // Remove every potentially dangerous character from a user-supplied file name.
  Utils.SanitizeFileName = function (name) {
    // Strip path separators and control characters, then trim trailing dots and spaces.
    return String(name || "").replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/[. ]+$/, "") || "Untitled";
  };

  // Clamp a number into the inclusive min/max range.
  Utils.Clamp = function (value, minValue, maxValue) {
    // Apply the lower bound first, then the upper bound.
    return Math.min(Math.max(value, minValue), maxValue);
  };

  // Format a byte count into a human readable size string with binary units.
  Utils.FormatBytes = function (byteCount) {
    // Guard against missing or negative values by falling back to zero.
    const safeCount = Math.max(0, Number(byteCount) || 0);
    // Pick the unit scale that keeps the number readable.
    if (safeCount < 1024) {
      // Bytes need no scaling.
      return safeCount + " B";
    }
    // Define the unit ladder for larger sizes.
    const units = ["KB", "MB", "GB", "TB"];
    // Start dividing from the KB scale.
    let scaled = safeCount / 1024;
    // Track the current unit index.
    let unitIndex = 0;
    // Keep dividing while the value is still large and units remain.
    while (scaled >= 1024 && unitIndex < units.length - 1) {
      // Divide once more.
      scaled = scaled / 1024;
      // Advance the unit index.
      unitIndex += 1;
    }
    // Return the scaled value with one decimal place and its unit.
    return scaled.toFixed(1) + " " + units[unitIndex];
  };

  // Format a date object into a stable yyyy-MM-dd HH:mm:ss local string.
  Utils.FormatTimestamp = function (date) {
    // Pad a two-digit number with a leading zero when needed.
    const pad = (part) => String(part).padStart(2, "0");
    // Compose the date and time parts into the fixed format.
    return date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()) + " " + pad(date.getHours()) + ":" + pad(date.getMinutes()) + ":" + pad(date.getSeconds());
  };

  // Escape a string so it can be embedded safely inside HTML markup.
  Utils.EscapeHtml = function (text) {
    // Replace the five characters that carry meaning in HTML.
    return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
  };

  // Return a debounced wrapper that fires only after the given quiet period.
  Utils.Debounce = function (fn, waitMs) {
    // Hold the pending timer identifier between calls.
    let timerId = null;
    // Return the wrapped function.
    return function (...args) {
      // Cancel any previously scheduled call.
      clearTimeout(timerId);
      // Schedule the call after the quiet period.
      timerId = setTimeout(() => fn.apply(this, args), waitMs);
    };
  };

  // Pause execution for the requested number of milliseconds.
  Utils.Sleep = function (ms) {
    // Resolve the promise when the timeout elapses.
    return new Promise((resolve) => setTimeout(resolve, ms));
  };

  // Enforce the skeleton minimum-hold rule: the tracked promise never resolves before minMs.
  Utils.WithMinHold = async function (promise, minMs) {
    // Start the wall clock for the hold.
    const startedAt = performance.now();
    // Await the wrapped promise first.
    const result = await promise;
    // Compute how much of the minimum hold remains.
    const remaining = minMs - (performance.now() - startedAt);
    // Sleep off the remainder when the promise finished too quickly.
    if (remaining > 0) {
      // Wait the remaining time so the skeleton never flashes.
      await Utils.Sleep(remaining);
    }
    // Hand the original result back to the caller.
    return result;
  };

  // Score how well a needle fuzzy-matches a haystack using fzy-style scoring.
  // Returns a positive score for a match, or -1 when the needle cannot be found in order.
  Utils.FuzzyScore = function (needle, haystack) {
    // Normalize both sides to lower case once.
    const needleLower = String(needle || "").toLowerCase();
    // Normalize the haystack the same way.
    const haystackLower = String(haystack || "").toLowerCase();
    // An empty needle matches everything with a neutral score.
    if (needleLower.length === 0) {
      // Neutral score for the empty query.
      return 0;
    }
    // A needle longer than the haystack can never match.
    if (needleLower.length > haystackLower.length) {
      // Reject the impossible match.
      return -1;
    }
    // Walk the haystack collecting match positions and a running score.
    let score = 0;
    // Track the index of the previous matched character.
    let previousIndex = -1;
    // Track the haystack cursor.
    let cursor = 0;
    // Consecutive-character and start-of-word bonuses reward tight, word-start matches.
    const gapPenalty = -0.15;
    // Reward for adjacent matches.
    const consecutiveBonus = 4;
    // Reward for matching right after a separator or at the start.
    const boundaryBonus = 6;
    // Iterate over every needle character.
    for (let i = 0; i < needleLower.length; i++) {
      // The character we must find next.
      const ch = needleLower[i];
      // Find it from the current cursor onwards.
      const foundIndex = haystackLower.indexOf(ch, cursor);
      // A character that is absent kills the whole match.
      if (foundIndex === -1) {
        // Reject the match immediately.
        return -1;
      }
      // Reward characters found at the very start of the haystack.
      if (foundIndex === 0) {
        // Strong bonus for a leading match.
        score += boundaryBonus;
      } else {
        // Reward matches that begin a word after a separator or a letter-case change.
        const prevChar = haystackLower[foundIndex - 1];
        // Separators and case transitions mark word starts.
        if (prevChar === " " || prevChar === "/" || prevChar === "-" || prevChar === "_" || prevChar === "." || prevChar === ">" || prevChar === ":") {
          // Award the boundary bonus.
          score += boundaryBonus;
        }
      }
      // Reward runs of consecutive characters.
      if (previousIndex !== -1 && foundIndex === previousIndex + 1) {
        // Consecutive characters are the strongest signal.
        score += consecutiveBonus;
      } else {
        // Penalize gaps proportionally to the distance jumped.
        score += Math.max(gapPenalty * (foundIndex - cursor), -8);
      }
      // Prefer matches that sit early in the haystack.
      score += Math.max(0, 4 - foundIndex * 0.05);
      // Remember where this match landed.
      previousIndex = foundIndex;
      // Advance the cursor past this match.
      cursor = foundIndex + 1;
    }
    // Return the final score for ranking, clamped at zero so -1 stays the unambiguous no-match
    // sentinel (a genuine match scoring slightly negative still shows, ordered last).
    return Math.max(0, score);
  };

  // Format one path for the clipboard according to the saved preference (the sanitizer): Windows
  // keeps backslashes as the OS produced them, POSIX converts to forward slashes, and the escaped
  // form additionally guards spaces with a backslash (the shell-safe shape).
  Utils.FormatPathForClipboard = function (pathText) {
    // Read the preference (Windows is the default: paths arrive in the OS's own shape).
    const general = window.Floatam.Storage.Get("General", {});
    // The format.
    const format = general.PathFormat || "Windows";
    // The formats.
    if (format === "Posix") {
      // Forward slashes.
      return String(pathText).replace(/\\/g, "/");
    }
    if (format === "PosixEscaped") {
      // Forward slashes with spaces escaped.
      return String(pathText).replace(/\\/g, "/").replace(/ /g, "\\ ");
    }
    // Windows: the path as produced.
    return String(pathText);
  };

  // Copy text to the clipboard with a legacy fallback for restricted contexts.
  Utils.CopyToClipboard = async function (text) {
    // Try the asynchronous clipboard API first.
    try {
      // Write the text through the modern API.
      await navigator.clipboard.writeText(text);
      // Report success to the caller.
      return true;
    } catch (clipboardError) {
      // Fall back to a temporary textarea selected and copied synchronously.
      const helper = document.createElement("textarea");
      // Place the helper off-screen so it never flashes.
      helper.style.position = "fixed";
      // Keep it invisible.
      helper.style.opacity = "0";
      // Put the payload in the helper.
      helper.value = text;
      // Attach it to the document so it can be selected.
      document.body.appendChild(helper);
      // Select the whole payload.
      helper.select();
      // Attempt the legacy copy command.
      const copied = document.execCommand("copy");
      // Remove the helper immediately.
      helper.remove();
      // Report whatever the legacy path achieved.
      return copied;
    }
  };

  // Trigger a browser download for a blob under the suggested file name.
  Utils.DownloadBlob = function (blob, suggestedName) {
    // Create an object URL for the blob payload.
    const url = URL.createObjectURL(blob);
    // Create a throwaway anchor element.
    const anchor = document.createElement("a");
    // Point the anchor at the object URL.
    anchor.href = url;
    // Set the suggested download name.
    anchor.download = Utils.SanitizeFileName(suggestedName);
    // Append the anchor so Firefox accepts the click.
    document.body.appendChild(anchor);
    // Fire the download.
    anchor.click();
    // Clean the anchor up.
    anchor.remove();
    // Revoke the object URL on the next tick.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  // Generate a short random identifier for one-off DOM instances.
  Utils.Uid = function () {
    // Return a random base-36 token with a prefix.
    return "F" + Math.random().toString(36).slice(2, 9);
  };

  // Read whether tooltips are enabled (the General settings switch; on by default).
  Utils.TooltipsEnabled = function () {
    // Read the general block defensively so a blocked storage never breaks the call.
    let general = {};
    // Only touch storage when the manager is present.
    try {
      // Read the saved general family.
      general = (window.Floatam.Storage && window.Floatam.Storage.Get("General", {})) || {};
    } catch (tooltipReadError) {
      // Blocked storage keeps the default.
      general = {};
    }
    // On only when explicitly enabled (the suite ships with hover hints muted by default).
    return general.ShowTooltips === true;
  };

  // The contextual quick-actions ranking: the five statistically most probable tools for a file
  // extension family (right-click any tray file chip). The families are ordered best-match-first
  // so a .tar.gz hits the archive family before the generic fallback.
  Utils.QuickActionsFor = function (extension) {
    // The per-family tables: [appId, toolId] pairs, most probable first.
    const families = {
      // Images.
      Image: [["ImageMedia", "ConvertWebp"], ["ImageMedia", "BatchImageConverter"], ["ImageMedia", "ColorPalette"], ["ImageMedia", "ExifStripper"], ["FileInfo", "ExifExtractor"]],
      // Photos (EXIF carriers).
      Photo: [["FileInfo", "ExifExtractor"], ["ImageMedia", "ExifStripper"], ["ImageMedia", "ConvertWebp"], ["ImageMedia", "ResizeImg"], ["FileInfo", "GetImgDims"]],
      // Videos.
      Video: [["FileInfo", "MediaCodecInspector"], ["FileInfo", "GetVidDur"], ["FileOps", "DuplicateFinder"], ["FileOps", "MoveDownloads"], ["FileOps", "CopyPath"]],
      // Audio.
      Audio: [["FileInfo", "MediaCodecInspector"], ["FileOps", "CopyPath"], ["FileOps", "MoveDownloads"], ["FileInfo", "GetHash"], ["Archive", "CompressZip"]],
      // ZIP archives.
      Zip: [["Archive", "ExtractArchives"], ["Archive", "VerifyArchive"], ["Archive", "PasswordZip"], ["FileOps", "CopyPath"], ["FileOps", "MoveDocuments"]],
      // TAR/GZIP archives.
      Tar: [["Archive", "ExtractTarGz"], ["Archive", "VerifyArchive"], ["Archive", "CreateTarGz"], ["FileOps", "CopyPath"], ["FileOps", "MoveDownloads"]],
      // Text and code.
      Text: [["TextFormat", "CountLines"], ["TextFormat", "SortDedupLines"], ["TextFormat", "CaseConverter"], ["OpenWith", "VSCode"], ["TextFormat", "FindReplace"]],
      // JSON.
      Json: [["TextEncode", "PrettyJson"], ["TextEncode", "JsonSchemaValidator"], ["TextEncode", "StripJson"], ["TextFormat", "CsvTsvFormatter"], ["OpenWith", "VSCode"]],
      // XML/HTML.
      Markup: [["TextEncode", "XmlHtmlFormatter"], ["TextFormat", "AdvancedRegexReplace"], ["TextFormat", "CountLines"], ["OpenWith", "VSCode"], ["FileOps", "CopyPath"]],
      // Tables.
      Table: [["TextFormat", "CsvTsvFormatter"], ["TextFormat", "SortDedupLines"], ["TextFormat", "TextStatistics"], ["TextEncode", "Base64Encode"], ["FileOps", "CopyPath"]],
      // Binaries.
      Binary: [["FileInfo", "MagicBytes"], ["TextEncode", "HexEditor"], ["FileInfo", "GetHash"], ["OpenWith", "ShowProps"], ["TextEncode", "BatchHashGenerator"]],
      // Executables.
      Executable: [["FileInfo", "ExeHeaderAnalyzer"], ["FileInfo", "MagicBytes"], ["FileInfo", "GetHash"], ["FileOps", "DuplicateFinder"], ["OpenWith", "ShowProps"]],
      // JWT-bearing text (a rare but precise family).
      Jwt: [["TextEncode", "JwtInspector"], ["TextEncode", "Base64Decode"], ["TextFormat", "CountLines"], ["FileOps", "CopyPath"], ["OpenWith", "NotepadPP"]]
    };
    // The extension -> family map (walked in order; the first hit wins).
    const extensionMap = [
      // The photo family (JPEG carries EXIF).
      { Family: "Photo", Extensions: ["jpg", "jpeg", "heic", "tif", "tiff"] },
      // The image family.
      { Family: "Image", Extensions: ["png", "gif", "bmp", "webp", "svg", "ico", "avif"] },
      // Videos.
      { Family: "Video", Extensions: ["mp4", "webm", "mkv", "mov", "avi", "m4v", "wmv", "flv"] },
      // Audio.
      { Family: "Audio", Extensions: ["mp3", "wav", "flac", "ogg", "m4a", "aac", "wma", "opus"] },
      // ZIP-family archives (and the office formats that are zips inside).
      { Family: "Zip", Extensions: ["zip", "jar", "apk", "docx", "xlsx", "pptx", "ods", "odt", "epub"] },
      // TAR/GZIP archives.
      { Family: "Tar", Extensions: ["tar", "gz", "tgz", "bz2", "xz", "7z", "rar"] },
      // JSON.
      { Family: "Json", Extensions: ["json", "jsonc", "geojson", "jsonl"] },
      // Markup.
      { Family: "Markup", Extensions: ["xml", "html", "htm", "xhtml", "svgz", "rss", "atom"] },
      // Tables.
      { Family: "Table", Extensions: ["csv", "tsv", "parquet"] },
      // Executables.
      { Family: "Executable", Extensions: ["exe", "dll", "so", "dylib", "elf", "bin", "msi", "app"] },
      // Text and code (the broadest family, near the end).
      { Family: "Text", Extensions: ["txt", "md", "markdown", "log", "ini", "cfg", "conf", "yml", "yaml", "toml", "js", "ts", "jsx", "tsx", "css", "scss", "py", "java", "c", "cpp", "h", "cs", "go", "rs", "rb", "php", "sh", "bat", "ps1", "sql", "r", "swift", "kt"] }
    ];
    // Resolve the family.
    let family = "Binary";
    // Walk the map.
    for (let i = 0; i < extensionMap.length; i++) {
      // Match?
      if (extensionMap[i].Extensions.indexOf(extension) !== -1) {
        // Take it.
        family = extensionMap[i].Family;
        // Stop.
        break;
      }
    }
    // The .jwt family (a text file whose content starts with eyJ).
    // (A content probe would need async IO; the extension alone decides here - honest and cheap.)
    if (extension === "jwt") {
      // The JWT family.
      family = "Jwt";
    }
    // Hand the ranked pairs back as { App, Tool } objects (the consumer shape).
    return (families[family] || families.Binary).map((pair) => ({ App: pair[0], Tool: pair[1] }));
  };

  // Attach the tooltip text to an element through the single shared channel: the styled layer renders
  // from data-tooltip while the setting is on; the native title attribute stays unused so tooltips
  // never double-render and turning the switch off really silences every hint in the suite.
  Utils.AttachTooltip = function (element, tooltipText) {
    // Only meaningful tooltips are attached.
    if (!element || !tooltipText) {
      // Nothing to do.
      return element;
    }
    // Store the text for the styled layer.
    element.dataset.tooltip = tooltipText;
    // The native title is never set by the suite (the styled card replaces it everywhere).
    element.removeAttribute("title");
    // Return the element for chaining.
    return element;
  };

  // Install the edge-flip pass once: tooltips near a clipping edge render INSIDE it. The flip considers
  // both the viewport and the clipping host the carrier sits inside (a floating window, a menu panel,
  // the settings box, the palette box, a confirm box) — those surfaces hide their overflow, so a bubble
  // pointing past their top or right edge would be cut in half without the host-aware flip.
  let tooltipFlipInstalled = false;

  // Install the single delegated listener the whole suite shares.
  function InstallTooltipFlip() {
    // Skip when already installed.
    if (tooltipFlipInstalled) {
      // Done.
      return;
    }
    // Mark it.
    tooltipFlipInstalled = true;
    // Flip the placement on hover/focus.
    document.addEventListener("pointerover", (event) => {
      // Only tooltip carriers matter.
      const carrier = event.target.closest && event.target.closest("[data-tooltip]");
      // Guard the miss.
      if (!carrier) {
        // Done.
        return;
      }
      // Read its box once the browser has it laid out.
      requestAnimationFrame(() => {
        // The carrier's box (the tooltip renders just above it by default).
        const box = carrier.getBoundingClientRect();
        // The clipping host the carrier sits inside, when one exists (those surfaces hide overflow).
        const clipHost = carrier.closest(".FloatWindow, .MenuPanel, .SettingsBox, .PaletteBox, .ConfirmBox");
        // The host's box (null when the carrier hangs on the bare desktop, dock or footer).
        const hostBox = clipHost ? clipHost.getBoundingClientRect() : null;
        // Flip below when there is no room above the visible area (the host's top when clipped —
        // a title-bar button sits ~10px under its window's top edge and would clip without this).
        const topLine = hostBox ? hostBox.top : 0;
        // The bubble is ~30px tall plus the 8px gap.
        if (box.top < topLine + 44) {
          // Flip below.
          carrier.dataset.tooltipBelow = "1";
        } else {
          // Clear the flip without leaving an empty attribute behind (DOM litter).
          delete carrier.dataset.tooltipBelow;
        }
        // Side-flip: carriers whose centered bubble would pass the visible right edge anchor it to
        // their own right edge instead (the host's right edge when clipped, the viewport otherwise).
        const rightLine = (hostBox ? Math.min(hostBox.right, window.innerWidth) : window.innerWidth) - 170;
        if (box.left + box.width / 2 > rightLine) {
          // Anchor the bubble to the carrier's right edge instead of its center.
          carrier.dataset.tooltipRight = "1";
        } else {
          // Clear the side-flip the same clean way.
          delete carrier.dataset.tooltipRight;
        }
      });
    }, true);
  }

  // Sweep the document and strip any native titles that older DOM state or browsers may have left on
  // tooltip carriers (called at boot and whenever the tooltips switch changes).
  Utils.RefreshTooltipTitles = function () {
    // Install the edge-flip pass alongside the sweep (idempotent, one listener per document).
    InstallTooltipFlip();
    // Walk every tooltip carrier.
    document.querySelectorAll("[data-tooltip]").forEach((element) => {
      // The native attribute must never survive on suite surfaces.
      element.removeAttribute("title");
    });
  };

  // A tiny publish/subscribe bus shared by every shell module.
  Utils.Bus = {
    // Hold the listener tables keyed by topic.
    topics: {},
    // Subscribe a listener to a topic; returns an unsubscribe function.
    On: function (topic, listener) {
      // Create the topic table when it does not exist yet.
      (Utils.Bus.topics[topic] = Utils.Bus.topics[topic] || []).push(listener);
      // Return the unsubscribe handle.
      return () => {
        // Remove this listener from the topic table.
        Utils.Bus.topics[topic] = (Utils.Bus.topics[topic] || []).filter((item) => item !== listener);
      };
    },
    // Publish an event to every listener of a topic.
    Emit: function (topic, payload) {
      // Iterate over a copy so listeners can unsubscribe safely mid-emit.
      (Utils.Bus.topics[topic] || []).slice().forEach((listener) => {
        // Deliver the payload defensively.
        try {
          // Call the listener with the payload.
          listener(payload);
        } catch (listenerError) {
          // Never let one listener break the chain.
          console.error("Floatam bus listener failed:", listenerError);
        }
      });
    }
  };

  // Read a File or Blob as UTF-8 text (with the BOM stripped: text tools used to see an
  // invisible U+FEFF as the first character of otherwise clean files).
  Utils.ReadAsText = function (blob) {
    // Resolve through the FileReader API.
    return new Promise((resolve, reject) => {
      // Create a fresh reader per call.
      const reader = new FileReader();
      // Resolve on success.
      reader.onload = () => {
        // The decoded text.
        const text = String(reader.result || "");
        // Strip a leading UTF-8 BOM when present.
        resolve(text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text);
      };
      // Reject on failure.
      reader.onerror = () => reject(reader.error || new Error("Read failed"));
      // Start reading as text.
      reader.readAsText(blob);
    });
  };

  // Read a File or Blob as an ArrayBuffer.
  Utils.ReadAsArrayBuffer = function (blob) {
    // Resolve through the FileReader API.
    return new Promise((resolve, reject) => {
      // Create a fresh reader per call.
      const reader = new FileReader();
      // Resolve on success.
      reader.onload = () => resolve(reader.result);
      // Reject on failure.
      reader.onerror = () => reject(reader.error || new Error("Read failed"));
      // Start reading as an ArrayBuffer.
      reader.readAsArrayBuffer(blob);
    });
  };

  // Read a File or Blob as a data URL string.
  Utils.ReadAsDataUrl = function (blob) {
    // Resolve through the FileReader API.
    return new Promise((resolve, reject) => {
      // Create a fresh reader per call.
      const reader = new FileReader();
      // Resolve on success.
      reader.onload = () => resolve(String(reader.result || ""));
      // Reject on failure.
      reader.onerror = () => reject(reader.error || new Error("Read failed"));
      // Start reading as a data URL.
      reader.readAsDataURL(blob);
    });
  };

  // Convert a data URL into its Blob (the batch optimizer's download path).
  Utils.DataUrlToBlob = function (dataUrl) {
    // The guard.
    if (typeof dataUrl !== "string" || dataUrl.indexOf("data:") !== 0) {
      // Nothing to convert.
      return null;
    }
    // The split.
    const commaIndex = dataUrl.indexOf(",");
    // The guard.
    if (commaIndex < 0) {
      // Refuse.
      return null;
    }
    // The header (the mime type and the encoding).
    const header = dataUrl.slice(5, commaIndex);
    // The payload.
    const payload = dataUrl.slice(commaIndex + 1);
    // The mime type.
    const mimeType = header.split(";")[0] || "application/octet-stream";
    // The base64 flag.
    const isBase64 = header.indexOf("base64") >= 0;
    // The bytes.
    let bytes = null;
    // The decode.
    if (isBase64) {
      // The binary string.
      const binary = atob(payload);
      // The bytes.
      bytes = new Uint8Array(binary.length);
      // The copy.
      for (let index = 0; index < binary.length; index += 1) {
        // One byte.
        bytes[index] = binary.charCodeAt(index);
      }
    } else {
      // The URL-encoded text.
      bytes = new TextEncoder().encode(decodeURIComponent(payload));
    }
    // The blob.
    return new Blob([bytes], { type: mimeType });
  };

  // Build the design-system number field: a text input plus minus/plus stepper buttons, replacing
  // every native <input type="number"> (the OS spinner chrome ignores the themes, the buttons
  // differ per platform, and the spinners are invisible in several themes). The controller hands
  // back { Root, Input } where Input IS the real <input> element — existing .value reads, input
  // listeners and labels keep working unchanged — plus Get()/Set() conveniences and the clamps.
  Utils.CreateNumberField = function (options) {
    // Merge the caller's options over the defaults.
    const config = Object.assign({ Min: 0, Max: Number.MAX_SAFE_INTEGER, Step: 1, Value: 0, Width: 86, Decimals: 0, Label: "" }, options || {});
    // The wrapper that carries the design-system look.
    const root = Utils.El("span", "NumberField");
    // The text input (type "text" on purpose: the stepper buttons own the spin affordance).
    const input = Utils.El("input", "NumberFieldInput FindInput");
    // Keep it a text field so no native spinner ever paints.
    input.type = "text";
    // The numeric input mode keeps the mobile keyboard numeric without the native chrome.
    input.setAttribute("inputmode", "numeric");
    // The caller's width wins when provided.
    input.style.width = config.Width + "px";
    input.style.minWidth = config.Width + "px";
    input.style.flex = "0 0 auto";
    // The accessible label, when the caller passed one.
    if (config.Label) {
      // Label it.
      input.setAttribute("aria-label", config.Label);
    }
    // Clamp any candidate value into the range and normalize the decimals.
    function Normalize(candidate) {
      // Parse defensively (an empty or partial entry falls back to the last committed value).
      let value = Number(candidate);
      // A non-number keeps the field's current value.
      if (!isFinite(value)) {
        // Read the current one.
        value = Number(input.dataset.committed || String(config.Value)) || 0;
      }
      // Clamp into the range.
      value = Math.min(Math.max(value, config.Min), config.Max);
      // Round to the decimal budget.
      const scale = Math.pow(10, config.Decimals);
      // The rounded value.
      value = Math.round(value * scale) / scale;
      // Hand it back.
      return value;
    }
    // Commit a value: clamp it, store it, paint it and notify the input listeners.
    function Commit(candidate, quiet) {
      // The normalized value.
      const value = Normalize(candidate);
      // Store it as the committed value.
      input.dataset.committed = String(value);
      // Paint it.
      input.value = (config.Decimals > 0) ? value.toFixed(config.Decimals) : String(value);
      // Notify the app's own listeners unless this is the initial paint.
      if (!quiet) {
        // Fire the standard event.
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
    }
    // The decrement button.
    const minusButton = Utils.El("button", "NumberFieldStep", "−");
    // Mark it.
    minusButton.type = "button";
    // Label it for assistive technology.
    minusButton.setAttribute("aria-label", "Decrease by " + config.Step);
    // Wire the decrement.
    minusButton.addEventListener("click", () => Commit(Number(input.dataset.committed || config.Value) - config.Step));
    // The increment button.
    const plusButton = Utils.El("button", "NumberFieldStep", "+");
    // Mark it.
    plusButton.type = "button";
    // Label it for assistive technology.
    plusButton.setAttribute("aria-label", "Increase by " + config.Step);
    // Wire the increment.
    plusButton.addEventListener("click", () => Commit(Number(input.dataset.committed || config.Value) + config.Step));
    // Commit on Enter or blur (a partial edit is clamped then, not while typing).
    input.addEventListener("blur", () => Commit(input.value));
    // Commit on the Enter key.
    input.addEventListener("keydown", (keyEvent) => {
      // The Enter key commits.
      if (keyEvent.key === "Enter") {
        // Commit.
        Commit(input.value);
      }
      // The up/down arrows step by one (the keyboard parity the native field had).
      if (keyEvent.key === "ArrowUp" || keyEvent.key === "ArrowDown") {
        // Stop the page from scrolling.
        keyEvent.preventDefault();
        // Step in the key's direction.
        Commit(Number(input.dataset.committed || config.Value) + ((keyEvent.key === "ArrowUp") ? config.Step : -config.Step));
      }
    });
    // Assemble the field.
    root.appendChild(minusButton);
    root.appendChild(input);
    root.appendChild(plusButton);
    // The initial paint (quiet: the app wires its own listeners after the build).
    Commit(config.Value, true);
    // The controller.
    return {
      // The styled wrapper to append into a row.
      Root: root,
      // The real input element (the same node the app already knows how to read).
      Input: input,
      // Read the current numeric value.
      Get: () => Number(input.dataset.committed || "0"),
      // Write and notify.
      Set: (value) => Commit(value)
    };
  };

  // Attach the module to the global namespace.
  window.Floatam.Utils = Utils;
})();
