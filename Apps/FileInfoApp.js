// FileInfoApp.js — the File Inspector (was: File Info & Properties submenu).
// Remodels the 3 original inspection tools: real SHA-1/SHA-256/SHA-512 hashing through the Web Crypto API,
// real image dimensions through the decoder, and real video duration through the media element.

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
    Id: "FileInfo",
    // The window title.
    Title: "File Inspector",
    // The dock icon.
    Icon: "Search",
    // The blurb.
    Blurb: "Hashes, image dimensions and video durations — computed locally in your browser.",
    // The preferred geometry.
    Width: 1000,
    // The preferred height.
    Height: 720,
    // The remodeled tools.
    Tools: [
      { Id: "GetHash", Label: "Get File Hash", Original: "Get File Hash", Icon: "Hash", Description: "SHA-1, SHA-256 or SHA-512 checksum of every tray file." },
      { Id: "GetImgDims", Label: "Get Image Dimensions", Original: "Get Image Dimensions", Icon: "Ruler", Description: "Width and height of every image in the tray." },
      { Id: "GetVidDur", Label: "Get Video Duration", Original: "Get Video Duration", Icon: "Clock", Description: "Playback duration of every video in the tray." },
      { Id: "ExifExtractor", Label: "EXIF Data Extractor", Icon: "Camera", Description: "Read EXIF metadata from JPEG photos: camera, dates, GPS, exposure." },
      { Id: "MediaCodecInspector", Label: "Media Codec Inspector", Icon: "Video", Description: "Probe audio and video files: codecs, dimensions, bitrate, duration." },
      { Id: "MagicBytes", Label: "Magic Bytes Identifier", Icon: "Scan", Description: "Identify the TRUE file type from its signature bytes, ignoring the extension." },
      { Id: "ExeHeaderAnalyzer", Label: "Executable Header Analyzer", Icon: "Binary", Description: "Parse PE and ELF headers: architecture, entry point, subsystem." },
      { Id: "FontInspector", Label: "Font Metadata Inspector", Icon: "Type", Description: "Read name tables, metrics and character sets from TTF, OTF and WOFF font files." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // Build the tray host.
      const trayHost = document.createElement("div");
      // Mark it.
      trayHost.className = "AppSection";
      // Attach it.
      content.appendChild(trayHost);
      // Build the file tray (everything is inspectable).
      const tray = Floatam.AppKit.BuildFileTray(trayHost, "", true);
      // Build the algorithm selector row for the hash tool.
      const optionRow = document.createElement("div");
      // Mark it.
      optionRow.className = "OptionRow";
      // Build the label.
      const algoLabel = document.createElement("span");
      // Set it.
      algoLabel.textContent = "Hash algorithm:";
      // Attach it.
      optionRow.appendChild(algoLabel);
      // Build the selector.
      const algoSelect = document.createElement("select");
      // Mark it.
      algoSelect.className = "SettingSelect";
      // Label it.
      algoSelect.setAttribute("aria-label", "Hash algorithm");
      // The choices.
      ["SHA-1", "SHA-256", "SHA-512"].forEach((algorithm) => {
        // Build the option.
        const option = document.createElement("option");
        // Set the value.
        option.value = algorithm;
        // Set the label.
        option.textContent = algorithm;
        // Mark the default.
        option.selected = algorithm === "SHA-256";
        // Attach it.
        algoSelect.appendChild(option);
      });
      // Attach the selector.
      optionRow.appendChild(algoSelect);
      // Attach the row.
      content.appendChild(optionRow);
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
      // Guard: at least one file in the tray.
      function RequireFiles() {
        // Check the tray.
        if (tray.Files().length === 0) {
          // Explain.
          Floatam.Toasts.Show("No files loaded", "Error", "Drop or pick files first");
          // Signal refusal.
          return false;
        }
        // Signal ready.
        return true;
      }
      // Race a measurement promise against a timeout so a stalled decode never leaves the
      // progress card stuck forever (the module's own never-sticks contract).
      function WithTimeout(promise, timeoutMs) {
        // The timeout rejection.
        const timedOut = new Promise((resolve, reject) => {
          // Reject after the window.
          setTimeout(() => reject(new Error("measurement timed out")), timeoutMs);
        });
        // First to settle wins.
        return Promise.race([promise, timedOut]);
      }
      // Define the tool handlers.
      const handlers = {
        // Hash every tray file with the selected algorithm.
        GetHash: async () => {
          // Guard the tray.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Hashing with " + algoSelect.value + "…");
          // Probe the Web Crypto capability honestly (it is missing on insecure origins and some file:// contexts).
          if (!(window.crypto && window.crypto.subtle && typeof window.crypto.subtle.digest === "function")) {
            // Explain instead of crashing on a cryptic TypeError.
            await tracker.Fail("Web Crypto is unavailable in this context — open Floatam over https or in the desktop build to hash files.");
            // Done.
            return;
          }
          // Wrap the work.
          try {
            // Accumulate the report lines.
            const lines = [];
            // Process every file.
            for (let i = 0; i < tray.Files().length; i++) {
              // The file.
              const file = tray.Files()[i];
              // Update the progress bar.
              tracker.Update(i / tray.Files().length);
              // Read the bytes.
              const buffer = await Floatam.FileBridge.ReadBuffer(file);
              // Digest them.
              const digest = await crypto.subtle.digest(algoSelect.value, buffer);
              // Convert to hex.
              const hex = Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, "0")).join("");
              // Append the report line.
              lines.push(file.name + "  [" + algoSelect.value + "]\n" + hex);
            }
            // Complete the bar.
            tracker.Update(1);
            // Show the report.
            output.ShowText(lines.join("\n\n"), "Hashes.txt");
            // Done.
            tracker.Done("Hashed " + tray.Files().length + " file(s)");
          } catch (hashError) {
            // Surface failures.
            tracker.Fail("Hashing failed: " + hashError.message);
          }
        },
        // Measure every image in the tray.
        GetImgDims: async () => {
          // Guard the tray.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Decoding images…");
          // Measure one file at a time.
          const measureImage = (file) => new Promise((resolve, reject) => {
            // Create the object URL.
            const url = URL.createObjectURL(file);
            // Create the image element.
            const image = new Image();
            // Resolve on load.
            image.onload = () => {
              // Read the natural size.
              const result = file.name + ": " + image.naturalWidth + " x " + image.naturalHeight;
              // Release the URL.
              URL.revokeObjectURL(url);
              // Resolve.
              resolve(result);
            };
            // Reject on failure.
            image.onerror = () => {
              // Release the URL.
              URL.revokeObjectURL(url);
              // Reject with context.
              reject(new Error(file.name + " is not a decodable image"));
            };
            // Start the decode.
            image.src = url;
          });
          // Run every measurement (racing a timeout so a stalled decode can never leave the
          // progress card stuck forever).
          const results = await Promise.allSettled(tray.Files().map((file) => WithTimeout(measureImage(file), 15000)));
          // Collect the lines.
          const lines = [];
          // Iterate the results.
          results.forEach((result) => {
            // Handle fulfillment.
            if (result.status === "fulfilled") {
              // Append the line.
              lines.push(result.value);
            } else {
              // Append the failure line.
              lines.push("Failed: " + result.reason.message);
            }
          });
          // Show the report.
          output.ShowText(lines.join("\n"), "ImageDimensions.txt");
          // Count only the fulfilled measurements for the honest summary.
          const succeeded = results.filter((result) => result.status === "fulfilled").length;
          // Done with the real count.
          await tracker.Done("Measured " + succeeded + " of " + results.length + " file(s)");
        },
        // Measure every video in the tray.
        GetVidDur: async () => {
          // Guard the tray.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Reading video metadata…");
          // Measure one video at a time.
          const measureVideo = (file) => new Promise((resolve, reject) => {
            // Create the object URL.
            const url = URL.createObjectURL(file);
            // Create the video element.
            const video = document.createElement("video");
            // Only metadata is needed.
            video.preload = "metadata";
            // Resolve on loaded metadata.
            video.onloadedmetadata = () => {
              // Read the duration.
              const seconds = video.duration;
              // Guard NaN/Infinity durations (live streams report neither) before formatting.
              if (!Number.isFinite(seconds) || seconds < 0) {
                // Release the URL.
                URL.revokeObjectURL(url);
                // Reject with the honest reason.
                reject(new Error(file.name + " reports no finite duration (a live or still-recording stream)"));
                // Done.
                return;
              }
              // Format it readably with hours rolled when they exist (90 minutes reads 1h 30m, not 90m).
              const hours = Math.floor(seconds / 3600);
              // The minutes within the hour.
              const minutes = Math.floor((seconds % 3600) / 60);
              // The seconds remainder.
              const rest = (seconds % 60).toFixed(1);
              // Compose the readable duration.
              const formatted = (hours > 0 ? hours + "h " : "") + minutes + "m " + rest + "s";
              // Release the URL.
              URL.revokeObjectURL(url);
              // Resolve.
              resolve(file.name + ": " + formatted + " (" + seconds.toFixed(2) + " seconds)");
            };
            // Reject on failure.
            video.onerror = () => {
              // Release the URL.
              URL.revokeObjectURL(url);
              // Reject with context.
              reject(new Error(file.name + " is not a playable video"));
            };
            // Start loading.
            video.src = url;
          });
          // Run every measurement (racing the same stall timeout).
          const results = await Promise.allSettled(tray.Files().map((file) => WithTimeout(measureVideo(file), 15000)));
          // Collect the lines.
          const lines = [];
          // Iterate the results.
          results.forEach((result) => {
            // Handle fulfillment.
            if (result.status === "fulfilled") {
              // Append the line.
              lines.push(result.value);
            } else {
              // Append the failure line.
              lines.push("Failed: " + result.reason.message);
            }
          });
          // Show the report.
          output.ShowText(lines.join("\n"), "VideoDurations.txt");
          // Count only the fulfilled measurements for the honest summary.
          const succeeded = results.filter((result) => result.status === "fulfilled").length;
          // Done with the real count.
          await tracker.Done("Measured " + succeeded + " of " + results.length + " file(s)");
        },
        // EXIF Data Extractor: a pure-JavaScript EXIF walker for JPEG APP1/TIFF blocks.
        ExifExtractor: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No file loaded", "Error", "Drop a JPEG photo first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Reading EXIF…");
          // Wrap.
          try {
            // The first file.
            const file = files[0];
            // Read the bytes.
            const bytes = new Uint8Array(await Floatam.FileBridge.ReadBuffer(file));
            // The JPEG magic guard.
            if (bytes[0] !== 0xff || bytes[1] !== 0xd8) {
              // The honest error (PNG EXIF exists but is rare; say what is supported).
              throw new Error("EXIF extraction supports JPEG files - this file is not a JPEG (PNG and WebP EXIF are not parsed)");
            }
            // Walk the JPEG segments looking for APP1/Exif.
            let offset = 2;
            // The TIFF block.
            let tiff = null;
            // Walk.
            while (offset + 4 < bytes.length) {
              // The marker must be 0xFF.
              if (bytes[offset] !== 0xff) {
                // Skip a byte and retry (a corrupt stream still terminates at the length cap).
                offset += 1;
                // Continue.
                continue;
              }
              // The marker id.
              const marker = bytes[offset + 1];
              // The end-of-image or SOS ends the header walk.
              if (marker === 0xd9 || marker === 0xda) {
                // Stop.
                break;
              }
              // The segment length (big-endian).
              const length = (bytes[offset + 2] << 8) | bytes[offset + 3];
              // The APP1 Exif segment.
              if (marker === 0xe1 && length > 8) {
                // The Exif identifier ("Exif\0\0").
                const identifier = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
                // The check.
                if (identifier === "Exif") {
                  // The TIFF block starts after the identifier (2 bytes of padding).
                  tiff = bytes.subarray(offset + 10, offset + 2 + length);
                  // Stop the walk.
                  break;
                }
              }
              // Advance past the segment.
              offset += 2 + length;
            }
            // Guard a missing EXIF block.
            if (!tiff) {
              // The honest report.
              output.ShowText("No EXIF block found in " + file.name + " - the photo carries no metadata (many editors and messengers strip it).", "ExifReport.txt");
              // Done.
              await tracker.Done("No EXIF present");
              // Done.
              return;
            }
            // The TIFF endianness.
            const littleEndian = tiff[0] === 0x49 && tiff[1] === 0x49;
            // The 16/32-bit readers bound to the endianness.
            function ReadU16(p) { return littleEndian ? (tiff[p] | (tiff[p + 1] << 8)) : ((tiff[p] << 8) | tiff[p + 1]); }
            // 32-bit.
            function ReadU32(p) { return littleEndian ? (tiff[p] | (tiff[p + 1] << 8) | (tiff[p + 2] << 16) | (tiff[p + 3] << 24)) >>> 0 : (((tiff[p] << 24) | (tiff[p + 1] << 16) | (tiff[p + 2] << 8) | tiff[p + 3]) >>> 0); }
            // The IFD0 offset.
            const ifd0Offset = ReadU32(4);
            // The tag name table (the common photographic set).
            const tagNames = { 0x010f: "Make", 0x0110: "Model", 0x0112: "Orientation", 0x011a: "XResolution", 0x011b: "YResolution", 0x0132: "DateTime", 0x013e: "WhitePoint", 0x829a: "ExposureTime", 0x829d: "FNumber", 0x8827: "ISO", 0x9003: "DateTimeOriginal", 0x9004: "DateTimeDigitized", 0x920a: "FocalLength", 0xa002: "PixelXDimension", 0xa003: "PixelYDimension", 0xa405: "FocalLengthIn35mm", 0xa406: "SceneCaptureType" };
            // The GPS tag names.
            const gpsNames = { 0x0001: "GPSLatitudeRef", 0x0002: "GPSLatitude", 0x0003: "GPSLongitudeRef", 0x0004: "GPSLongitude", 0x0006: "GPSAltitude" };
            // The collected fields.
            const fields = [];
            // The GPS rational values (for the coordinate decode).
            const gpsValues = {};
            // Walk one IFD.
            function WalkIfd(ifdOffset, tagTable, isGps) {
              // The entry count.
              const count = ReadU16(ifdOffset);
              // Walk the entries.
              for (let entry = 0; entry < count; entry++) {
                // The entry offset.
                const entryOffset = ifdOffset + 2 + entry * 12;
                // Guard the block bounds.
                if (entryOffset + 12 > tiff.length) {
                  // Stop.
                  return 0;
                }
                // The tag.
                const tag = ReadU16(entryOffset);
                // The type.
                const type = ReadU16(entryOffset + 2);
                // The value count.
                const valueCount = ReadU32(entryOffset + 4);
                // The type sizes.
                const typeSizes = { 1: 1, 2: 1, 3: 2, 4: 4, 5: 8, 7: 1, 9: 4, 10: 8 };
                // The value size.
                const valueSize = (typeSizes[type] || 1) * valueCount;
                // The value offset (inline when <= 4 bytes, else a pointer).
                const valueOffset = valueSize <= 4 ? entryOffset + 8 : ReadU32(entryOffset + 8);
                // Decode per type.
                let value = "";
                // ASCII.
                if (type === 2) {
                  // Read the NUL-terminated string.
                  let text = "";
                  // Walk.
                  for (let i = 0; i < valueCount - 1 && valueOffset + i < tiff.length; i++) {
                    // One char.
                    text += String.fromCharCode(tiff[valueOffset + i]);
                  }
                  // The value.
                  value = text.trim();
                } else if (type === 3) {
                  // SHORT.
                  value = ReadU16(valueOffset);
                } else if (type === 4) {
                  // LONG.
                  value = ReadU32(valueOffset);
                } else if (type === 5 || type === 10) {
                  // RATIONAL: numerator/denominator.
                  const numerator = ReadU32(valueOffset);
                  // The denominator.
                  const denominator = ReadU32(valueOffset + 4) || 1;
                  // The value (rounded to 3 decimals).
                  value = Math.round((numerator / denominator) * 1000) / 1000;
                  // The GPS capture.
                  if (isGps && (tag === 0x0002 || tag === 0x0004)) {
                    // The three rationals (degrees, minutes, seconds).
                    const degrees = ReadU32(valueOffset) / (ReadU32(valueOffset + 4) || 1);
                    // Minutes.
                    const minutes = ReadU32(valueOffset + 8) / (ReadU32(valueOffset + 12) || 1);
                    // Seconds.
                    const seconds = ReadU32(valueOffset + 16) / (ReadU32(valueOffset + 20) || 1);
                    // Store.
                    gpsValues[tag] = degrees + minutes / 60 + seconds / 3600;
                  }
                  // The exposure fraction.
                  if (tag === 0x829a && value > 0 && value < 1) {
                    // 1/x seconds.
                    value = "1/" + Math.round(1 / value) + " s";
                  }
                  // The f-number.
                  if (tag === 0x829d) {
                    // f/x.
                    value = "f/" + value;
                  }
                }
                // Record the named fields.
                const name = tagTable[tag];
                // Keep the named ones.
                if (name && value !== "") {
                  // Record.
                  fields.push({ Name: name, Value: value });
                }
              }
              // The next-IFD pointer.
              return ReadU32(ifdOffset + 2 + count * 12);
            }
            // Walk IFD0.
            const nextIfd = WalkIfd(ifd0Offset, tagNames, false);
            // The Exif sub-IFD pointer (tag 0x8769) needs a second pass: read it from IFD0.
            // (The walker above skips unnamed tags; re-read the pointer here.)
            const entryCount0 = ReadU16(ifd0Offset);
            // The pointer.
            let exifIfdOffset = 0;
            // The GPS pointer.
            let gpsIfdOffset = 0;
            // Walk the entries again for the pointers.
            for (let entry = 0; entry < entryCount0; entry++) {
              // The entry offset.
              const entryOffset = ifd0Offset + 2 + entry * 12;
              // The tag.
              const tag = ReadU16(entryOffset);
              // The Exif sub-IFD.
              if (tag === 0x8769) {
                // The pointer.
                exifIfdOffset = ReadU32(entryOffset + 8);
              }
              // The GPS IFD.
              if (tag === 0x8825) {
                // The pointer.
                gpsIfdOffset = ReadU32(entryOffset + 8);
              }
            }
            // Walk the Exif sub-IFD.
            if (exifIfdOffset) {
              // Walk it.
              WalkIfd(exifIfdOffset, tagNames, false);
            }
            // Walk the GPS IFD.
            if (gpsIfdOffset) {
              // Walk it.
              WalkIfd(gpsIfdOffset, gpsNames, true);
            }
            // The GPS coordinate line.
            if (gpsValues[0x0002] !== undefined && gpsValues[0x0004] !== undefined) {
              // The reference letters.
              const latRef = fields.find((f) => f.Name === "GPSLatitudeRef");
              // The long ref.
              const lonRef = fields.find((f) => f.Name === "GPSLongitudeRef");
              // The formatted coordinate.
              const coordinate = gpsValues[0x0002].toFixed(6) + "\u00b0 " + (latRef ? latRef.Value : "") + ", " + gpsValues[0x0004].toFixed(6) + "\u00b0 " + (lonRef ? lonRef.Value : "");
              // Record it.
              fields.push({ Name: "GPS coordinate", Value: coordinate });
              // The map line.
              fields.push({ Name: "GPS map link", Value: "https://www.openstreetmap.org/?mlat=" + gpsValues[0x0002].toFixed(6) + "&mlon=" + gpsValues[0x0004].toFixed(6) + "#map=15/" + gpsValues[0x0002].toFixed(6) + "/" + gpsValues[0x0004].toFixed(6) });
            }
            // The report.
            const lines = ["EXIF report for " + file.name + " (" + Floatam.Utils.FormatBytes(bytes.length) + "):", ""];
            // Every field.
            fields.forEach((field) => lines.push("  " + field.Name + ": " + field.Value));
            // The honest empty case.
            if (fields.length === 0) {
              // Say so.
              lines.push("  (the EXIF block exists but carries no recognized tags)");
            }
            // The privacy note.
            lines.push("");
            // The note.
            lines.push("Privacy: the GPS lines above pin where the photo was taken - strip them with the Image Studio's EXIF Stripper before sharing.");
            // Show it.
            output.ShowText(lines.join("\n"), "ExifReport.txt");
            // Done.
            await tracker.Done(fields.length + " EXIF field(s)");
          } catch (exifError) {
            // Report.
            await tracker.Fail("EXIF extraction failed: " + exifError.message);
          }
        },
        // Media Codec Inspector: probe through the browser's own media decoders (the honest limit:
        // the browser exposes the decoded shape, not the raw codec fourCC).
        MediaCodecInspector: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No media loaded", "Error", "Drop a video or audio file first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Probing media…");
          // The report lines.
          const lines = [];
          // Probe each file.
          for (const file of files) {
            // The object URL.
            const url = URL.createObjectURL(file);
            // Branch on the media kind by extension.
            const isVideo = /\.(mp4|webm|mkv|mov|avi|m4v|ogv)$/i.test(file.name);
            // The element.
            const element = document.createElement(isVideo ? "video" : "audio");
            // The probe promise.
            const probe = new Promise((resolve) => {
              // The metadata handler.
              element.onloadedmetadata = () => {
                // Resolve with the shape.
                resolve({ Ok: true });
              };
              // The error handler.
              element.onerror = () => {
                // Resolve with the failure.
                resolve({ Ok: false });
              };
              // A 12-second cap (huge files on slow disks).
              setTimeout(() => resolve({ Ok: false, Timeout: true }), 12000);
            });
            // Start the load.
            element.preload = "metadata";
            // The source.
            element.src = url;
            // Await it.
            const outcome = await probe;
            // The per-file report.
            lines.push("== " + file.name + " (" + Floatam.Utils.FormatBytes(file.size) + ") ==");
            // Branch on the outcome.
            if (outcome.Ok) {
              // The duration.
              lines.push("  Duration: " + (isFinite(element.duration) ? element.duration.toFixed(2) + " s" : "live/unknown"));
              // The bitrate estimate (total size over duration).
              if (isFinite(element.duration) && element.duration > 0) {
                // The estimate.
                lines.push("  Overall bitrate: " + Math.round((file.size * 8) / element.duration / 1000) + " kbps (estimated from size/duration)");
              }
              // The video shape.
              if (isVideo) {
                // The dimensions.
                lines.push("  Video: " + element.videoWidth + "\u00d7" + element.videoHeight + (element.videoTracks && element.videoTracks.length ? " (" + element.videoTracks.length + " track)" : ""));
                // The aspect.
                if (element.videoWidth > 0) {
                  // The ratio.
                  lines.push("  Aspect ratio: " + (element.videoWidth / element.videoHeight).toFixed(3));
                }
              }
              // The audio shape.
              lines.push("  Audio: " + (element.mozHasAudio || element.webkitAudioDecodedByteCount > 0 || element.audioTracks && element.audioTracks.length > 0 ? "present" : "not detected (the browser hides it when muted-track detection is unsupported)"));
              // The container/codec hint from canPlayType is honest about being a HINT.
              lines.push("  Container: " + (file.name.split(".").pop() || "unknown") + " (the browser decodes it: " + (element.canPlayType ? "supported" : "n/a") + ")");
              // The raw container FourCC walk (the pure-JavaScript box parser, awaited).
              try {
                // The lines.
                const fourccLines = await ParseContainerFourCC(file);
                // The lines land.
                fourccLines.forEach((fourccLine) => lines.push("  " + fourccLine));
              } catch (fourccError) {
                // The named skip (a locked file never kills the media report).
                lines.push("  FourCC walk failed: " + String(fourccError.message || fourccError));
              }
            } else {
              // The failure.
              lines.push("  " + (outcome.Timeout ? "Metadata never arrived within 12 s" : "This browser cannot decode the file (unsupported or corrupt)"));
            }
            // Release the URL.
            URL.revokeObjectURL(url);
            // A blank line.
            lines.push("");
          }
          // Show it.
          output.ShowText(lines.join("\n"), "MediaReport.txt");
          // Done.
          await tracker.Done("Probed " + files.length + " file(s)");
        },
        // Magic Bytes Identifier: the signature table (never trusting the extension).
        MagicBytes: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No file loaded", "Error", "Drop any file first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Reading signatures…");
          // The signature table: [name, offset, hex bytes, description].
          const signatures = [
            ["JPEG image", 0, "ffd8ff", "the standard JPEG/JFIF/EXIF family"],
            ["PNG image", 0, "89504e470d0a1a0a", "Portable Network Graphics"],
            ["GIF image", 0, "47494638", "GIF87a/GIF89a"],
            ["WebP image", 0, "52494646", "RIFF container (bytes 8-11 must be WEBP)"],
            ["BMP image", 0, "424d", "Windows bitmap"],
            ["ICO icon", 0, "00000100", "Windows icon"],
            ["ZIP archive", 0, "504b0304", "ZIP, Office Open XML, JAR, APK..."],
            ["RAR archive", 0, "526172211a0700", "RAR v5"],
            ["7z archive", 0, "377abcaf271c", "the 7z container format"],
            ["GZIP stream", 0, "1f8b08", "GZIP"],
            ["TAR archive", 257, "7573746172", "USTAR at offset 257"],
            ["PDF document", 0, "25504446", "Adobe PDF"],
            ["ELF executable", 0, "7f454c46", "Linux/BSD executable"],
            ["PE executable", 0, "4d5a", "Windows EXE/DLL (MZ header)"],
            ["Mach-O executable", 0, "feedface", "macOS 32-bit"],
            ["Mach-O 64 executable", 0, "feedfacf", "macOS 64-bit"],
            ["Windows registry", 0, "d0cf11e0", "OLE compound (also legacy Office)"],
            ["SQLite database", 0, "53514c697465", "SQLite 3"],
            ["Matroska/WebM", 0, "1a45dfa3", "EBML container (MKV/WebM)"],
            ["MP3 audio", 0, "494433", "MP3 with ID3 tag"],
            ["MP4/M4A video", 4, "66747970", "ISO base media (ftyp at offset 4)"],
            ["FLAC audio", 0, "664c6143", "Free Lossless Audio Codec"],
            ["OGG media", 0, "4f676753", "Ogg container"],
            ["WASM binary", 0, "0061736d", "WebAssembly module"],
            ["ISO disk image", 32769, "4344303031", "ISO 9660 (CD001 at sector 17)"]
          ];
          // The report lines.
          const lines = [];
          // Iterate the files.
          for (const file of files) {
            // Read only the needed slices (the header + the TAR/ISO offsets).
            const buffer = new Uint8Array(await Floatam.FileBridge.ReadBuffer(file));
            // The header slice (first 64 KiB cover every table offset except ISO's 32769+).
            const header = buffer.subarray(0, 33000);
            // The hex of a slice.
            function HexAt(offset, length) {
              // The hex string.
              let hex = "";
              // Walk.
              for (let i = 0; i < length && offset + i < header.length; i++) {
                // One byte.
                hex += header[offset + i].toString(16).padStart(2, "0");
              }
              // Hand it back.
              return hex;
            }
            // The candidates.
            const candidates = [];
            // Test every signature.
            signatures.forEach((signature) => {
              // The hex at the offset.
              const observed = HexAt(signature[1], Math.ceil(signature[2].length / 2));
              // Match?
              if (observed === signature[2]) {
                // Record (the WebP RIFF needs the bytes 8-11 check).
                if (signature[0] === "WebP image" && HexAt(8, 4) !== "57454250") {
                  // Not a WebP.
                  return;
                }
                // Record it.
                candidates.push(signature);
              }
            });
            // The extension.
            const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "(none)";
            // The verdict.
            const verdict = candidates.length > 0 ? candidates[0][0] : "Unknown (no signature in the table)";
            // The extension honesty.
            const matchesExtension = candidates.length > 0 && verdict.toLowerCase().indexOf(extension) !== -1;
            // Report.
            lines.push(file.name + " (" + Floatam.Utils.FormatBytes(buffer.length) + ", extension: " + extension + ")");
            // The identified type.
            lines.push("  Identified: " + verdict + (candidates.length > 0 ? " - " + candidates[0][3] : ""));
            // The first 16 bytes.
            lines.push("  First bytes: " + HexAt(0, 16).replace(/(..)/g, "$1 ").trim());
            // The mismatch warning.
            if (candidates.length > 0 && !matchesExtension && extension !== "(none)") {
              // The warning.
              lines.push("  NOTE: the extension ." + extension + " does not match the content - the name may be misleading (or the format is a container the extension loosely covers)");
            }
            // A blank line.
            lines.push("");
          }
          // Show it.
          output.ShowText(lines.join("\n"), "MagicBytesReport.txt");
          // Done.
          await tracker.Done("Identified " + files.length + " file(s)");
        },
        // Executable Header Analyzer: PE (Windows) and ELF (Linux) headers.
        ExeHeaderAnalyzer: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No file loaded", "Error", "Drop an .exe, .dll or ELF binary first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Parsing headers…");
          // Wrap.
          try {
            // The first file.
            const file = files[0];
            // Read the bytes.
            const bytes = new Uint8Array(await Floatam.FileBridge.ReadBuffer(file));
            // The report lines.
            const lines = ["Header report for " + file.name + " (" + Floatam.Utils.FormatBytes(bytes.length) + "):", ""];
            // The PE machines table.
            const peMachines = { 0x014c: "Intel 386 (x86, 32-bit)", 0x8664: "AMD64 (x64, 64-bit)", 0x01c0: "ARM (32-bit)", 0xaa64: "ARM64 (64-bit)", 0x0200: "Intel Itanium" };
            // The PE subsystems table.
            const peSubsystems = { 2: "GUI (windowed) application", 3: "Console application", 9: "Windows CE", 10: "EFI application", 14: "EFI boot driver" };
            // Branch on the format.
            if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
              // ---- PE ----
              // The header type.
              lines.push("Format: PE (Windows executable)");
              // The e_lfanew pointer (little-endian at 0x3c).
              const peOffset = bytes[0x3c] | (bytes[0x3c + 1] << 8) | (bytes[0x3c + 2] << 16) | (bytes[0x3c + 3] << 24);
              // The PE signature guard.
              if (!(bytes[peOffset] === 0x50 && bytes[peOffset + 1] === 0x45)) {
                // The honest error.
                throw new Error("The MZ header exists but the PE\0\0 signature is missing (corrupt or a DOS-only stub)");
              }
              // The COFF header (PE\0\0 + 4).
              const coffOffset = peOffset + 4;
              // The machine.
              const machine = bytes[coffOffset] | (bytes[coffOffset + 1] << 8);
              // Report.
              lines.push("Architecture: " + (peMachines[machine] || "unknown (0x" + machine.toString(16) + ")"));
              // The section count.
              const sectionCount = bytes[coffOffset + 2] | (bytes[coffOffset + 3] << 8);
              // Report.
              lines.push("Sections: " + sectionCount);
              // The timestamp.
              const timestamp = (bytes[coffOffset + 4] | (bytes[coffOffset + 5] << 8) | (bytes[coffOffset + 6] << 16) | (bytes[coffOffset + 7] << 24)) >>> 0;
              // Report (the timestamp is seconds since 1970; 0 means reproducible builds).
              lines.push("Compile timestamp: " + (timestamp === 0 ? "0 (stripped - reproducible build)" : new Date(timestamp * 1000).toISOString()));
              // The optional header.
              const optionalOffset = coffOffset + 20;
              // The optional magic.
              const magic = bytes[optionalOffset] | (bytes[optionalOffset + 1] << 8);
              // PE32 vs PE32+.
              const isPe32Plus = magic === 0x20b;
              // Report.
              lines.push("Optional header: " + (magic === 0x10b ? "PE32 (32-bit)" : isPe32Plus ? "PE32+ (64-bit)" : "unknown magic 0x" + magic.toString(16)));
              // The entry point RVA.
              const entryRva = (bytes[optionalOffset + 16] | (bytes[optionalOffset + 17] << 8) | (bytes[optionalOffset + 18] << 16) | (bytes[optionalOffset + 19] << 24)) >>> 0;
              // Report.
              lines.push("Entry point RVA: 0x" + entryRva.toString(16));
              // The subsystem.
              const subsystemOffset = isPe32Plus ? optionalOffset + 68 : optionalOffset + 68;
              // The subsystem value.
              const subsystem = bytes[subsystemOffset] | (bytes[subsystemOffset + 1] << 8);
              // Report.
              lines.push("Subsystem: " + (peSubsystems[subsystem] || "unknown (" + subsystem + ")"));
              // The DLL characteristic flag.
              const characteristics = bytes[coffOffset + 18] | (bytes[coffOffset + 19] << 8);
              // Report.
              lines.push("Type: " + ((characteristics & 0x2000) ? "DLL" : "Executable") + ((characteristics & 0x0002) ? ", built for a 32-bit-word machine" : ""));
            } else if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
              // ---- ELF ----
              // The header type.
              lines.push("Format: ELF (Linux/BSD executable)");
              // The class.
              const elfClass = bytes[4];
              // Report.
              lines.push("Class: " + (elfClass === 1 ? "ELF32" : elfClass === 2 ? "ELF64" : "invalid (" + elfClass + ")"));
              // The endianness.
              lines.push("Endianness: " + (bytes[5] === 1 ? "little" : bytes[5] === 2 ? "big" : "invalid"));
              // The machines table.
              const elfMachines = { 3: "Intel 386 (x86, 32-bit)", 62: "AMD64 (x64, 64-bit)", 40: "ARM (32-bit)", 183: "ARM AArch64 (64-bit)", 8: "MIPS", 243: "RISC-V" };
              // The machine.
              const machine = bytes[18] | (bytes[19] << 8);
              // Report.
              lines.push("Architecture: " + (elfMachines[machine] || "unknown (0x" + machine.toString(16) + ")"));
              // The type.
              const elfTypes = { 1: "relocatable object", 2: "executable", 3: "shared object (or PIE executable)", 4: "core dump" };
              // The type value.
              const type = bytes[16] | (bytes[17] << 8);
              // Report.
              lines.push("Type: " + (elfTypes[type] || "unknown (" + type + ")"));
              // The entry point (64-bit little-endian at 0x18).
              let entry = 0;
              // Branch on the class.
              if (elfClass === 2) {
                // Read 8 bytes.
                for (let i = 7; i >= 0; i--) {
                  // Accumulate.
                  entry = entry * 256 + bytes[0x18 + i];
                }
              } else {
                // Read 4 bytes.
                for (let i = 3; i >= 0; i--) {
                  // Accumulate.
                  entry = entry * 256 + bytes[0x18 + i];
                }
              }
              // Report.
              lines.push("Entry point: 0x" + entry.toString(16));
              // The section headers.
              lines.push("Section headers: " + (elfClass === 2 ? ((bytes[0x3c] | (bytes[0x3d] << 8)) || 0) : ((bytes[0x30] | (bytes[0x31] << 8)) || 0)));
            } else {
              // The honest refusal.
              lines.push("Format: neither PE nor ELF - this analyzer covers Windows (MZ/PE) and Linux (ELF) executables; Mach-O (macOS) is not parsed.");
            }
            // Show it.
            output.ShowText(lines.join("\n"), "ExecutableReport.txt");
            // Done.
            await tracker.Done("Header parsed");
          } catch (headerError) {
            // Report.
            await tracker.Fail("Header parsing failed: " + headerError.message);
          }
        },
        // Font Metadata Inspector: parse the sfnt structure of TTF/OTF/WOFF files and report
        // the name table, the metrics, the licensing bits and the covered character blocks.
        FontInspector: async () => {
          // Guard the tray.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Parsing font tables…");
          // Wrap the work.
          try {
            // The per-file reports.
            const reports = [];
            // Process every tray file.
            for (let i = 0; i < tray.Files().length; i++) {
              // The file.
              const file = tray.Files()[i];
              // Update the progress.
              tracker.Update(i / tray.Files().length);
              // Read the bytes.
              const buffer = await Floatam.FileBridge.ReadBuffer(file);
              // The bytes.
              const data = new Uint8Array(buffer);
              // Guard the size.
              if (data.length < 12) {
                // The honest refusal.
                reports.push({ Name: file.name, Error: "The file is too short to be a font" });
                // Next.
                continue;
              }
              // The little-endian view over the bytes.
              const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
              // The 4-byte tag reader.
              const ReadTag = (offset) => String.fromCharCode(data[offset], data[offset + 1], data[offset + 2], data[offset + 3]);
              // The table map (tag -> bytes).
              const tables = new Map();
              // The signature tag.
              const signature = ReadTag(0);
              // The report object.
              const report = { Name: file.name, Sections: [] };
              // The WOFF branch (a zlib-wrapped sfnt).
              if (signature === "wOFF") {
                // The honest capability check.
                if (typeof DecompressionStream !== "function") {
                  // The refusal.
                  reports.push({ Name: file.name, Error: "WOFF needs the browser DecompressionStream API, unavailable here" });
                  // Next.
                  continue;
                }
                // The table count.
                const woffCount = view.getUint16(12, true);
                // Walk the WOFF directory (20-byte records from offset 44).
                for (let t = 0; t < woffCount; t++) {
                  // The record base.
                  const recordAt = 44 + t * 20;
                  // Bounds check.
                  if (recordAt + 20 > data.length) {
                    // Stop the walk.
                    break;
                  }
                  // The tag.
                  const tag = ReadTag(recordAt);
                  // The offset.
                  const tableOffset = view.getUint32(recordAt + 4, true);
                  // The compressed length.
                  const compressedLength = view.getUint32(recordAt + 8, true);
                  // The original length.
                  const originalLength = view.getUint32(recordAt + 12, true);
                  // The slice.
                  const slice = data.subarray(tableOffset, tableOffset + compressedLength);
                  // Stored uncompressed when the lengths match.
                  if (compressedLength === originalLength) {
                    // Keep it directly.
                    tables.set(tag, slice);
                  } else {
                    // Decompress (zlib deflate).
                    const stream = new Blob([slice]).stream().pipeThrough(new DecompressionStream("deflate"));
                    // Await the bytes.
                    const inflated = new Uint8Array(await new Response(stream).arrayBuffer());
                    // Keep it.
                    tables.set(tag, inflated);
                  }
                }
                // Note the wrapper.
                report.Sections.push({ Title: "Container", Rows: [["Format", "WOFF (the decompressed sfnt tables were parsed)"]] });
              } else if (signature === "ttcf") {
                // The collection: parse the FIRST font and say so.
                const firstOffset = view.getUint32(8, true);
                // The table count of the first font.
                const ttCount = view.getUint16(firstOffset + 4, true);
                // Walk the directory.
                for (let t = 0; t < ttCount; t++) {
                  // The record base.
                  const recordAt = firstOffset + 12 + t * 16;
                  // The tag.
                  const tag = ReadTag(recordAt);
                  // The offset.
                  const tableOffset = view.getUint32(recordAt + 8, true);
                  // The length.
                  const tableLength = view.getUint32(recordAt + 12, true);
                  // Keep the slice.
                  tables.set(tag, data.subarray(tableOffset, tableOffset + tableLength));
                }
                // Note the collection.
                report.Sections.push({ Title: "Container", Rows: [["Format", "TTC collection (the first font was parsed)"]] });
              } else {
                // The plain sfnt flavors: 0x00010000 (TrueType), "true", "OTTO" (OpenType with CFF).
                const versionNumber = view.getUint32(0, true);
                // The known flavors.
                const known = versionNumber === 0x00010000 || signature === "true" || signature === "OTTO";
                // Refuse anything else honestly.
                if (!known) {
                  // The refusal.
                  reports.push({ Name: file.name, Error: "Not a TTF/OTF/WOFF font (the signature is " + signature.replace(/[^\x20-\x7e]/g, "?") + ")" });
                  // Next.
                  continue;
                }
                // The flavor text.
                const flavor = signature === "OTTO" ? "OpenType with CFF outlines (OTTO)" : versionNumber === 0x00010000 ? "TrueType (1.0)" : "TrueType (true)";
                // Note it.
                report.Sections.push({ Title: "Container", Rows: [["Format", flavor]] });
                // The table count.
                const count = view.getUint16(4, true);
                // Walk the directory (16-byte records from offset 12).
                for (let t = 0; t < count; t++) {
                  // The record base.
                  const recordAt = 12 + t * 16;
                  // The tag.
                  const tag = ReadTag(recordAt);
                  // The offset.
                  const tableOffset = view.getUint32(recordAt + 8, true);
                  // The length.
                  const tableLength = view.getUint32(recordAt + 12, true);
                  // Keep the slice.
                  tables.set(tag, data.subarray(tableOffset, tableOffset + tableLength));
                }
              }
              // The identity rows.
              const identityRows = [];
              // The name bytes.
              const nameTable = tables.get("name");
              // The meaningful name ids.
              const nameIdMeaning = { 1: "Family", 2: "Subfamily", 4: "Full name", 5: "Version", 6: "PostScript name", 7: "Trademark", 8: "Manufacturer", 9: "Designer", 11: "Vendor URL", 13: "License", 14: "License URL" };
              // Parse when present.
              if (nameTable && nameTable.length >= 6) {
                // The name view.
                const nameView = new DataView(nameTable.buffer, nameTable.byteOffset, nameTable.byteLength);
                // The record count.
                const recordCount = nameView.getUint16(2, true);
                // The string pool offset.
                const stringOffset = nameView.getUint16(4, true);
                // The platform-3 entries found (to prefer Windows over Mac).
                const windowsEntries = new Map();
                // The platform-1 entries found (the fallback).
                const macEntries = new Map();
                // Walk the records (12 bytes each).
                for (let r = 0; r < recordCount; r++) {
                  // The record base.
                  const recordAt = 6 + r * 12;
                  // The bounds guard.
                  if (recordAt + 12 > nameTable.length) {
                    // Stop the walk.
                    break;
                  }
                  // The platform.
                  const platformId = nameView.getUint16(recordAt, true);
                  // The name id.
                  const nameId = nameView.getUint16(recordAt + 6, true);
                  // The length.
                  const stringLength = nameView.getUint16(recordAt + 8, true);
                  // The offset.
                  const offset = nameView.getUint16(recordAt + 10, true);
                  // Only the meaningful ids.
                  if (!nameIdMeaning[nameId]) {
                    // Skip.
                    continue;
                  }
                  // The string bounds guard.
                  if (stringOffset + offset + stringLength > nameTable.length) {
                    // Skip the corrupt entry.
                    continue;
                  }
                  // The string bytes.
                  const stringBytes = nameTable.subarray(stringOffset + offset, stringOffset + offset + stringLength);
                  // The decoded text.
                  let decoded = "";
                  // Decode.
                  if (platformId === 3) {
                    // UTF-16BE.
                    for (let c = 0; c + 1 < stringBytes.length; c += 2) {
                      // The code unit.
                      decoded += String.fromCharCode((stringBytes[c] << 8) | stringBytes[c + 1]);
                    }
                    // Store.
                    windowsEntries.set(nameId, decoded);
                  } else if (platformId === 1) {
                    // Latin-1.
                    decoded = String.fromCharCode.apply(null, stringBytes);
                    // Store.
                    macEntries.set(nameId, decoded);
                  }
                }
                // Merge: the Windows entries win, the Mac entries fill the gaps.
                Object.keys(nameIdMeaning).forEach((idText) => {
                  // The numeric id.
                  const idNumber = Number(idText);
                  // The chosen text.
                  const text = windowsEntries.has(idNumber) ? windowsEntries.get(idNumber) : macEntries.get(idNumber);
                  // Keep it.
                  if (text) {
                    // The row.
                    identityRows.push([nameIdMeaning[idNumber], text]);
                  }
                });
              }
              // Note the identity.
              report.Sections.push({ Title: "Identity (name table)", Rows: identityRows.length > 0 ? identityRows : [["Name table", "present but no standard name ids were found"]] });
              // The metric rows.
              const metricRows = [];
              // The head table.
              const headTable = tables.get("head");
              // Parse it.
              if (headTable && headTable.length >= 44) {
                // The head view.
                const headView = new DataView(headTable.buffer, headTable.byteOffset, headTable.byteLength);
                // The units per em.
                metricRows.push(["Units per em", String(headView.getUint16(18, true))]);
                // The Mac-epoch datetimes (seconds since 1904-01-01).
                const macEpochOffsetMs = Date.UTC(1904, 0, 1);
                // The created timestamp (the i64 splits into two u32 halves).
                const createdHigh = headView.getUint32(20, true);
                // The low half.
                const createdLow = headView.getUint32(24, true);
                // The combined seconds.
                const createdSeconds = createdHigh * 4294967296 + createdLow;
                // The date row.
                if (createdSeconds > 0 && createdSeconds < 4000000000) {
                  // The row.
                  metricRows.push(["Created", new Date(macEpochOffsetMs + createdSeconds * 1000).toISOString().slice(0, 10)]);
                }
                // The modified timestamp.
                const modifiedHigh = headView.getUint32(28, true);
                // The low half.
                const modifiedLow = headView.getUint32(32, true);
                // The combined seconds.
                const modifiedSeconds = modifiedHigh * 4294967296 + modifiedLow;
                // The date row.
                if (modifiedSeconds > 0 && modifiedSeconds < 4000000000) {
                  // The row.
                  metricRows.push(["Modified", new Date(macEpochOffsetMs + modifiedSeconds * 1000).toISOString().slice(0, 10)]);
                }
                // The bounding box.
                metricRows.push(["Bounding box", headView.getInt16(36, true) + ", " + headView.getInt16(38, true) + " to " + headView.getInt16(40, true) + ", " + headView.getInt16(42, true) + " (font units)"]);
              }
              // The hhea table.
              const hheaTable = tables.get("hhea");
              // Parse it.
              if (hheaTable && hheaTable.length >= 10) {
                // The hhea view.
                const hheaView = new DataView(hheaTable.buffer, hheaTable.byteOffset, hheaTable.byteLength);
                // The vertical metrics row.
                metricRows.push(["Ascender / Descender / Line gap", hheaView.getInt16(4, true) + " / " + hheaView.getInt16(6, true) + " / " + hheaView.getInt16(8, true) + " (font units)"]);
              }
              // The maxp table.
              const maxpTable = tables.get("maxp");
              // Parse it.
              if (maxpTable && maxpTable.length >= 6) {
                // The glyph count.
                metricRows.push(["Glyph count", String(new DataView(maxpTable.buffer, maxpTable.byteOffset, maxpTable.byteLength).getUint16(4, true))]);
              }
              // Note the metrics.
              report.Sections.push({ Title: "Metrics (head / hhea / maxp)", Rows: metricRows.length > 0 ? metricRows : [["Metrics tables", "not present"]] });
              // The rights rows.
              const rightsRows = [];
              // The OS/2 table.
              const os2Table = tables.get("OS/2");
              // Parse it.
              if (os2Table && os2Table.length >= 10) {
                // The OS/2 view.
                const os2View = new DataView(os2Table.buffer, os2Table.byteOffset, os2Table.byteLength);
                // The weight class.
                const weightClass = os2View.getUint16(4, true);
                // The width class.
                const widthClass = os2View.getUint16(6, true);
                // The weight names.
                const weightNames = { 100: "Thin", 200: "Extra-light", 300: "Light", 400: "Normal", 500: "Medium", 600: "Semi-bold", 700: "Bold", 800: "Extra-bold", 900: "Black" };
                // The width names.
                const widthNames = { 1: "Ultra-condensed", 2: "Extra-condensed", 3: "Condensed", 4: "Semi-condensed", 5: "Normal", 6: "Semi-expanded", 7: "Expanded", 8: "Extra-expanded", 9: "Ultra-expanded" };
                // The rows.
                rightsRows.push(["Weight class", weightClass + " (" + (weightNames[weightClass] || "custom") + ")"]);
                // The width row.
                rightsRows.push(["Width class", widthClass + " (" + (widthNames[widthClass] || "custom") + ")"]);
                // The embedding bits.
                const fsType = os2View.getUint16(8, true);
                // The meanings.
                const meanings = [];
                // The mask decode.
                if (fsType === 0) {
                  // Installable.
                  meanings.push("installable embedding (no restrictions)");
                } else if (fsType & 0x0002) {
                  // Restricted.
                  meanings.push("restricted license embedding (read-only documents)");
                } else if (fsType & 0x0004) {
                  // Preview.
                  meanings.push("preview-and-print embedding only");
                } else if (fsType & 0x0008) {
                  // Editable.
                  meanings.push("editable embedding (documents may embed and edit)");
                }
                // The no-subsetting bit.
                if (fsType & 0x0100) {
                  // Note it.
                  meanings.push("no subsetting");
                }
                // The bitmap-only bit.
                if (fsType & 0x0200) {
                  // Note it.
                  meanings.push("bitmap embedding only");
                }
                // The row.
                rightsRows.push(["Embedding (fsType 0x" + fsType.toString(16).padStart(4, "0") + ")", meanings.length > 0 ? meanings.join(", ") : "unknown bits"]);
                // The typo metrics (version 1 and later carry them at offset 68).
                if (os2Table.length >= 74) {
                  // The typo ascender.
                  const typoAscender = os2View.getInt16(68, true);
                  // The typo descender.
                  const typoDescender = os2View.getInt16(70, true);
                  // The typo line gap.
                  const typoLineGap = os2View.getInt16(72, true);
                  // The row.
                  rightsRows.push(["Typo metrics", typoAscender + " / " + typoDescender + " / " + typoLineGap + " (font units)"]);
                }
              }
              // Note the rights.
              report.Sections.push({ Title: "Rights and classification (OS/2)", Rows: rightsRows.length > 0 ? rightsRows : [["OS/2 table", "not present (very old fonts only)"]] });
              // The coverage rows.
              const coverageRows = [];
              // The cmap table.
              const cmapTable = tables.get("cmap");
              // Parse it.
              if (cmapTable && cmapTable.length >= 4) {
                // The cmap view.
                const cmapView = new DataView(cmapTable.buffer, cmapTable.byteOffset, cmapTable.byteLength);
                // The subtable count.
                const subtableCount = cmapView.getUint16(2, true);
                // The chosen subtable offset.
                let chosenOffset = 0;
                // The preference score.
                let bestScore = -1;
                // Walk the encoding records.
                for (let e = 0; e < subtableCount; e++) {
                  // The record base.
                  const recordAt = 4 + e * 8;
                  // The platform.
                  const platformId = cmapView.getUint16(recordAt, true);
                  // The encoding.
                  const encodingId = cmapView.getUint16(recordAt + 2, true);
                  // The offset.
                  const subtableOffset = cmapView.getUint32(recordAt + 4, true);
                  // The score.
                  let score = 0;
                  // Rank the subtables.
                  if (platformId === 3 && encodingId === 10) { score = 5; }
                  if (platformId === 3 && encodingId === 1) { score = 4; }
                  if (platformId === 0) { score = 3; }
                  // Keep the best.
                  if (score > bestScore) {
                    // Remember.
                    bestScore = score;
                    // Remember.
                    chosenOffset = subtableOffset;
                  }
                }
                // Parse the chosen subtable when one was found.
                if (chosenOffset > 0 && chosenOffset + 2 <= cmapTable.length) {
                  // The subtable view.
                  const subView = new DataView(cmapTable.buffer, cmapTable.byteOffset + chosenOffset, cmapTable.byteLength - chosenOffset);
                  // The format.
                  const format = subView.getUint16(0, true);
                  // The mapped code points.
                  const mapped = new Set();
                  // The iteration guard.
                  let guardCounter = 0;
                  // Format 4 (the BMP segmented format).
                  if (format === 4 && subView.byteLength >= 14) {
                    // The segment count.
                    const segCount = subView.getUint16(6, true) / 2;
                    // Walk the segments.
                    for (let segment = 0; segment < segCount && mapped.size < 30000 && guardCounter < 200000; segment++) {
                      // The segment bounds.
                      const startCode = subView.getUint16(14 + segment * 2, true);
                      // The end code.
                      const endCode = subView.getUint16(2 + segment * 2, true);
                      // The idDelta.
                      const idDelta = subView.getInt16(8 + segCount * 2 + segment * 2, true);
                      // The idRangeOffset.
                      const idRangeOffset = subView.getUint16(10 + segCount * 2 + segment * 2, true);
                      // Walk the range.
                      for (let code = startCode; code <= endCode && code !== 0xFFFF && mapped.size < 30000 && guardCounter < 200000; code++) {
                        // Count the guard.
                        guardCounter += 1;
                        // The glyph.
                        let glyph = 0;
                        // The branch.
                        if (idRangeOffset === 0) {
                          // Direct.
                          glyph = (code + idDelta) & 0xFFFF;
                        } else {
                          // The indirect lookup address (relative to the idRangeOffset field).
                          const glyphAddress = 10 + segCount * 2 + segment * 2 + idRangeOffset + (code - startCode) * 2;
                          // The bounds check.
                          if (glyphAddress >= 0 && glyphAddress + 1 < subView.byteLength) {
                            // The glyph id.
                            const glyphId = subView.getUint16(glyphAddress, true);
                            // Apply the delta when non-zero.
                            glyph = glyphId === 0 ? 0 : (glyphId + idDelta) & 0xFFFF;
                          }
                        }
                        // Map when a glyph exists.
                        if (glyph !== 0) {
                          // Record.
                          mapped.add(code);
                        }
                      }
                    }
                  }
                  // Format 12 (the UCS-4 grouped format).
                  if (format === 12 && subView.byteLength >= 16) {
                    // The group count.
                    const groupCount = subView.getUint32(12, true);
                    // Walk the groups.
                    for (let group = 0; group < groupCount && mapped.size < 30000 && guardCounter < 200000; group++) {
                      // The group bounds.
                      const startCode = subView.getUint32(16 + group * 12, true);
                      // The end code.
                      const endCode = subView.getUint32(16 + group * 12 + 4, true);
                      // The capped walk.
                      for (let code = startCode; code <= endCode && mapped.size < 30000 && guardCounter < 200000; code++) {
                        // Count.
                        guardCounter += 1;
                        // Record.
                        mapped.add(code);
                      }
                    }
                  }
                  // The block ranges.
                  const blockRanges = [[0x0000, 0x007F, "Basic Latin"], [0x0080, 0x00FF, "Latin-1 Supplement"], [0x0100, 0x024F, "Latin Extended"], [0x0370, 0x03FF, "Greek"], [0x0400, 0x04FF, "Cyrillic"], [0x0590, 0x05FF, "Hebrew"], [0x0600, 0x06FF, "Arabic"], [0x0900, 0x097F, "Devanagari"], [0x3040, 0x30FF, "Japanese Kana"], [0x4E00, 0x9FFF, "CJK Unified"], [0xAC00, 0xD7AF, "Korean Hangul"], [0x1F300, 0x1FAFF, "Emoji"]];
                  // The covered blocks.
                  const coveredBlocks = [];
                  // Walk the blocks.
                  blockRanges.forEach((blockRange) => {
                    // Any code point inside?
                    let covered = false;
                    // Walk the mapped set.
                    mapped.forEach((code) => {
                      // The check.
                      if (!covered && code >= blockRange[0] && code <= blockRange[1]) {
                        // Covered.
                        covered = true;
                      }
                    });
                    // Record.
                    if (covered) {
                      // Add.
                      coveredBlocks.push(blockRange[2]);
                    }
                  });
                  // The mapped count row.
                  coverageRows.push(["Mapped characters (cmap format " + format + ")", String(mapped.size) + (mapped.size >= 30000 ? " (capped at 30,000)" : "")]);
                  // The blocks row.
                  coverageRows.push(["Covered blocks", coveredBlocks.length > 0 ? coveredBlocks.join(", ") : "none of the standard blocks"]);
                } else {
                  // The honest note.
                  coverageRows.push(["cmap", "present but no usable unicode subtable was found"]);
                }
              }
              // Note the coverage.
              report.Sections.push({ Title: "Characters (cmap)", Rows: coverageRows.length > 0 ? coverageRows : [["cmap table", "not present"]] });
              // Keep the report.
              reports.push(report);
            }
            // Update the bar.
            tracker.Update(1);
            // Render the reports as real tables (a section before the output panel).
            const fontSection = document.createElement("div");
            // Mark it.
            fontSection.className = "AppSection";
            // Label it.
            fontSection.setAttribute("aria-label", "Font metadata report");
            // A text copy for the output panel.
            const textCopy = [];
            // Walk the reports.
            reports.forEach((report) => {
              // The header.
              const heading = document.createElement("h3");
              // The text.
              heading.textContent = report.Name + (report.Error ? " - " + report.Error : "");
              // Style it.
              heading.style.fontSize = "14px";
              // Attach it.
              fontSection.appendChild(heading);
              // The text line.
              textCopy.push("== " + report.Name + (report.Error ? " - " + report.Error : "") + " ==");
              // The sections.
              (report.Sections || []).forEach((section) => {
                // The shared themed table container (the suite's table design: themed border,
                // sticky headers, zebra rows — the table carried ad-hoc inline borders before).
                const sectionScroll = document.createElement("div");
                // Mark it.
                sectionScroll.className = "TableScroll";
                // The section spacing the old inline margin provided.
                sectionScroll.style.marginBottom = "12px";
                // Attach it to the font section (the table's real parent).
                fontSection.appendChild(sectionScroll);
                // The table.
                const table = document.createElement("table");
                // Style it.
                table.style.width = "100%";
                table.style.borderCollapse = "collapse";
                // The caption.
                const caption = document.createElement("caption");
                // The text.
                caption.textContent = section.Title;
                // Style it.
                caption.style.textAlign = "left";
                caption.style.fontWeight = "600";
                caption.style.padding = "4px 0";
                // Attach it.
                table.appendChild(caption);
                // The body.
                const tbody = document.createElement("tbody");
                // The rows.
                section.Rows.forEach((row) => {
                  // The tr.
                  const tr = document.createElement("tr");
                  // The key cell.
                  const keyCell = document.createElement("th");
                  // The scope.
                  keyCell.setAttribute("scope", "row");
                  // The text.
                  keyCell.textContent = row[0];
                  // Style it.
                  keyCell.style.textAlign = "left";
                  keyCell.style.padding = "3px 10px 3px 0";
                  keyCell.style.fontWeight = "500";
                  // Attach it.
                  tr.appendChild(keyCell);
                  // The value cell.
                  const valueCell = document.createElement("td");
                  // The text.
                  valueCell.textContent = row[1];
                  // Style it.
                  valueCell.style.padding = "3px 0";
                  valueCell.style.wordBreak = "break-word";
                  // Attach it.
                  tr.appendChild(valueCell);
                  // Attach the row.
                  tbody.appendChild(tr);
                  // The text copy.
                  textCopy.push("  " + row[0] + ": " + row[1]);
                });
                // Attach the body.
                table.appendChild(tbody);
                // Attach the table (inside the themed scroll container).
                sectionScroll.appendChild(table);
              });
              // The spacer.
              textCopy.push("");
            });
            // Insert the section before the output panel.
            outputHost.parentNode.insertBefore(fontSection, outputHost);
            // Also show the text copy (copyable and savable).
            output.ShowText(textCopy.join("\n"), "FontReport.txt");
            // Done.
            await tracker.Done("Font metadata parsed");
          } catch (fontError) {
            // Report.
            await tracker.Fail("Font parsing failed: " + fontError.message);
          }
        }
      };
      // Build the tool grid with the dispatcher.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => {
        // Dispatch.
        handlers[toolDef.Id]();
      });
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Pick files.
          { Label: "Pick Files…", Icon: "Upload", Action: async () => {
            // Through the input path.
            const picked = await Floatam.FileBridge.PickFiles("", true);
            // Load when chosen.
            if (picked.length > 0) {
              // Into the tray.
              tray.SetFiles(picked, []);
            }
          } },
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
      // Accept files delivered by the desktop router (the unsubscribe handle lives at module scope).
      unsubscribeFiles = Floatam.Utils.Bus.On("FilesDelivered", (payload) => {
        // Only ours.
        if (payload.AppId !== "FileInfo") {
          // Skip.
          return;
        }
        // Into the tray.
        tray.SetFiles(payload.Files, payload.Handles || []);
      });
    },
    // Release the delivery listener when the window closes (a leaked listener kept mutating
    // a dead tray from later deliveries).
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
