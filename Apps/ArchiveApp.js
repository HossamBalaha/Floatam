// ArchiveApp.js — the Archive & Extensions workbench (was: Archive & Extensions submenu).
// Remodels the 5 original tools with a REAL zero-dependency ZIP engine: extract into a folder with nested
// paths, compress a set of files, and rename extensions — with in-place renames when handles exist.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The FilesDelivered unsubscribe handle for this app's window (released on close so a
  // reopen never stacks a second, stale listener).
  let unsubscribeFiles = null;

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "Archive",
    // The window title.
    Title: "Archive & Extensions",
    // The dock icon.
    Icon: "Archive",
    // The blurb.
    Blurb: "Extract and create real ZIP archives, and rename file extensions.",
    // The preferred geometry.
    Width: 1020,
    // The preferred height.
    Height: 760,
    // The remodeled tools.
    Tools: [
      { Id: "ExtractArchives", Label: "Extract All Archives", Original: "Extract All Archives", Icon: "FolderDown", Description: "Extract the ZIP in the tray into a folder named after it." },
      { Id: "CompressZip", Label: "Compress to .zip", Original: "Compress to .zip", Icon: "Archive", Description: "Zip every file in the tray into one archive." },
      { Id: "ExtTxt", Label: "Change Extension to .txt", Original: "Change Extension to .txt", Icon: "Tag", Description: "Rename the first tray file to the .txt extension." },
      { Id: "ExtMd", Label: "Change Extension to .md", Original: "Change Extension to .md", Icon: "Tag", Description: "Rename the first tray file to the .md extension." },
      { Id: "ExtHtml", Label: "Change Extension to .html", Original: "Change Extension to .html", Icon: "Tag", Description: "Rename the first tray file to the .html extension." },
      { Id: "CreateTarGz", Label: "Create TAR / TAR.GZ", Icon: "Package", Description: "Pack every tray file into a .tar (or .tar.gz with GZIP compression)." },
      { Id: "ExtractTarGz", Label: "Extract TAR / GZIP", Icon: "FolderDown", Description: "Extract .tar, .tar.gz, .tgz and single .gz files into a folder." },
      { Id: "VerifyArchive", Label: "Archive Integrity Verifier", Icon: "Check", Description: "Check every entry's CRC-32 inside a ZIP in memory — no extraction to disk." },
      { Id: "SplitArchive", Label: "Split Archive Creator", Icon: "Scissors", Description: "Split a tray file into numbered parts with a SHA-256 manifest (and join them back)." },
      { Id: "PasswordZip", Label: "AES-256 Password ZIP", Icon: "Lock", Description: "Create an AES-256 encrypted ZIP from the tray files with your password." },
      { Id: "BatchExtensionMapper", Label: "Batch Extension Mapper", Icon: "Tag", Description: "Remap extensions across the tray through a mapping list (e.g. jpeg:jpg, htm:html)." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // Build the tray host.
      const trayHost = document.createElement("div");
      // Mark it.
      trayHost.className = "AppSection";
      // Attach it.
      content.appendChild(trayHost);
      // Build the file tray.
      const tray = Floatam.AppKit.BuildFileTray(trayHost, "", true);
      // The archive options row (part size, gzip switch, password, extension map).
      const archiveOptionsRow = document.createElement("div");
      // Mark it.
      archiveOptionsRow.className = "OptionRow";
      // The part-size field (split archives) with the design-system stepper (no native spinner).
      const partSizeField = Floatam.Utils.CreateNumberField({ Min: 1, Max: 1073741824, Step: 1, Value: 1048576, Width: 150, Label: "Part size in bytes for the split archive" });
      // The real input element the tool reads (.value as before, clamped by the field).
      const partSizeInput = partSizeField.Input;
      // Attach the styled wrapper.
      archiveOptionsRow.appendChild(partSizeField.Root);
      // The gzip switch with its label.
      const gzipLabel = document.createElement("label");
      // Mark it.
      gzipLabel.className = "InlineOption";
      // The checkbox (checked: .tar.gz, unchecked: plain .tar).
      const gzipInput = document.createElement("input");
      // Configure it.
      gzipInput.type = "checkbox";
      // Default on (the .tar.gz flow is the common one).
      gzipInput.checked = true;
      // Attach it.
      gzipLabel.appendChild(gzipInput);
      // The label text.
      gzipLabel.appendChild(document.createTextNode(" .gz compress"));
      // Attach it.
      archiveOptionsRow.appendChild(gzipLabel);
      // The password input (AES zips).
      const zipPasswordInput = document.createElement("input");
      // Mark it.
      zipPasswordInput.className = "FindInput";
      // Configure it.
      zipPasswordInput.type = "password";
      // The placeholder.
      zipPasswordInput.placeholder = "ZIP password…";
      // Label it.
      zipPasswordInput.setAttribute("aria-label", "Password for the AES-256 ZIP");
      // Attach it.
      archiveOptionsRow.appendChild(zipPasswordInput);
      // The extension map input.
      const extMapInput = document.createElement("input");
      // Mark it.
      extMapInput.className = "FindInput";
      // Configure it.
      extMapInput.type = "text";
      // The placeholder.
      extMapInput.placeholder = "Extension map: jpeg:jpg, htm:html, tif:tiff";
      // Label it.
      extMapInput.setAttribute("aria-label", "Extension mapping list");
      // Attach it.
      archiveOptionsRow.appendChild(extMapInput);
      // Attach the row.
      content.appendChild(archiveOptionsRow);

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
      // Compute the base name without extension.
      function BaseName(name) {
        // Split on the last dot.
        const dotIndex = name.lastIndexOf(".");
        // Strip when found.
        return dotIndex > 0 ? name.slice(0, dotIndex) : name;
      }
      // Ensure a nested directory handle path exists inside a root handle.
      async function EnsureDirectory(rootHandle, pathSegments) {
        // Start at the root.
        let current = rootHandle;
        // Walk every segment.
        for (const segment of pathSegments) {
          // Skip empty segments.
          if (!segment) {
            // Continue.
            continue;
          }
          // Descend, creating when missing.
          current = await current.getDirectoryHandle(segment, { create: true });
        }
        // Return the deepest handle.
        return current;
      }
      // Define the tool handlers.
      const handlers = {
        // Extract every archive in the tray (the label says all — the loop now matches it).
        ExtractArchives: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No archive loaded", "Error", "Drop a .zip file first");
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Reading archives…");
          // Wrap the work.
          try {
            // The combined report.
            const reportLines = [];
            // Phase 1 — read and PARSE every archive in memory first (a corrupt archive used to
            // waste the user's destination-folder interaction before its failure was known).
            const parsed = [];
            // The shared streaming destination (chosen lazily by the first large archive).
            let streamDestination = null;
            // Parse each tray archive (guarded per archive).
            for (let a = 0; a < files.length; a++) {
              // The archive file.
              const archiveFile = files[a];
              // Update the label.
              tracker.Update(a / files.length);
              // Read and extract (guarded per archive).
              try {
                // THE STREAMING SHORT-CIRCUIT: an archive past 256 MiB on an FSA browser goes
                // through the streaming extractor (one entry in RAM at a time instead of the
                // whole archive) — the multi-gigabyte path the classic engine cannot take.
                const streamingThreshold = 256 * 1024 * 1024;
                // The streaming capability.
                const canStream = Floatam.StreamExtractor && Floatam.StreamExtractor.CanStream();
                // The destination is chosen ONCE below for the classic path; the streaming path
                // needs it per archive, so a large-archive session shares one chosen folder.
                if (canStream && archiveFile.size > streamingThreshold) {
                  // Choose the shared destination once (lazily).
                  if (!streamDestination) {
                    // Pick it.
                    streamDestination = await Floatam.FileBridge.PickDirectoryHandle();
                    // A cancel settles neutrally.
                    if (!streamDestination) {
                      // Settle.
                      await tracker.Done("Extraction cancelled");
                      // Done.
                      return;
                    }
                  }
                  // The password provider (asked only when an encrypted entry appears).
                  let cachedPassword = zipPasswordInput.value;
                  // The provider.
                  const passwordProvider = () => cachedPassword;
                  // Branch by the archive kind.
                  if (/\.tar$/i.test(archiveFile.name)) {
                    // The TAR streaming walk.
                    const streamReport = await Floatam.StreamExtractor.ExtractTarStreaming(archiveFile, streamDestination, (fraction) => tracker.Update(fraction));
                    // Report it.
                    reportLines.push("Extracted " + streamReport.Entries.length + " file(s) from " + archiveFile.name + " through the STREAMING TAR path (the archive never loaded into RAM):\n" + streamReport.Entries.slice(0, 200).map((entry) => "  " + entry.Name + " (" + Floatam.Utils.FormatBytes(entry.Bytes) + ")").join("\n") + (streamReport.Entries.length > 200 ? "\n  … and " + (streamReport.Entries.length - 200) + " more" : "") + (streamReport.Notes.length > 0 ? "\n" + streamReport.Notes.join("\n") : ""));
                    // Next archive.
                    continue;
                  }
                  // The ZIP streaming walk.
                  const streamReport = await Floatam.StreamExtractor.ExtractZipStreaming(archiveFile, streamDestination, passwordProvider, (fraction) => tracker.Update(fraction));
                  // The legacy warning.
                  if (streamReport.Entries.some((entry) => entry.InsecureLegacy)) {
                    // The warning line.
                    reportLines.push("WARNING: " + archiveFile.name + " uses the legacy ZipCrypto encryption, which is cryptographically broken - extract what you need, then re-save it with AES encryption before storing it anywhere");
                  }
                  // Report it.
                  reportLines.push("Extracted " + streamReport.Entries.length + " file(s) from " + archiveFile.name + " through the STREAMING ZIP path (only one entry lived in RAM at a time):\n" + streamReport.Entries.slice(0, 200).map((entry) => "  " + entry.Name + " (" + Floatam.Utils.FormatBytes(entry.Bytes) + ", " + entry.Method + ")").join("\n") + (streamReport.Entries.length > 200 ? "\n  … and " + (streamReport.Entries.length - 200) + " more" : "") + (streamReport.Notes.length > 0 ? "\n" + streamReport.Notes.join("\n") : ""));
                  // Next archive.
                  continue;
                }
                // Read them.
                const buffer = await Floatam.FileBridge.ReadBuffer(archiveFile);
                // The bytes.
                const archiveBytes = new Uint8Array(buffer);
                // Extract every entry with CRC verification.
                let entries = null;
                // The plain ZIP path first.
                try {
                  // Extract.
                  entries = await Floatam.Zip.ExtractZip(archiveBytes);
                } catch (plainError) {
                  // An AES-encrypted archive falls through to the engine with the password
                  // from the field above the tool grid.
                  const password = zipPasswordInput.value;
                  // Guard the missing password honestly.
                  if (!password) {
                    // The honest re-ask.
                    throw new Error("AES-encrypted - type its password into the password field above the tool grid, then run again");
                  }
                  // Extract through the AES engine (wrong passwords fail per entry, honestly).
                  entries = await Floatam.ArchiveEngine.ExtractAesZip(archiveBytes, password);
                }
                // Keep the parsed archive with its file entries.
                parsed.push({ File: archiveFile, FileEntries: entries.filter((entry) => !entry.IsDirectory) });
              } catch (archiveError) {
                // Report the failed archive and continue with the rest.
                reportLines.push("Failed: " + archiveFile.name + " — " + archiveError.message);
              }
            }
            // Nothing parsed: settle as an honest failure without touching the folder picker.
            if (parsed.length === 0) {
              // Show the report.
              output.ShowText(reportLines.join("\n\n"), "ExtractionReport.txt");
              // Settle with the error styling (every archive failed).
              await tracker.Fail("No archive could be read (see the report)");
              // Done.
              return;
            }
            // Phase 2 — choose the destination once for every valid archive (only the FSA path
            // can write folders directly).
            let destination = null;
            // Only when the browser has the capability.
            if (Floatam.FileBridge.HasFsa()) {
              // Pick the destination folder.
              destination = await Floatam.FileBridge.PickDirectoryHandle();
              // User cancelled: a deliberate cancel is not a failure.
              if (!destination) {
                // Settle the card neutrally.
                await tracker.Done("Extraction cancelled");
                // Done.
                return;
              }
            }
            // The total extracted count.
            let totalExtracted = 0;
            // Phase 3 — write every parsed archive's entries.
            for (let a = 0; a < parsed.length; a++) {
              // The parsed archive.
              const parsedArchive = parsed[a];
              // The archive file.
              const archiveFile = parsedArchive.File;
              // Its file entries.
              const fileEntries = parsedArchive.FileEntries;
              // Count them.
              totalExtracted += fileEntries.length;
              // The FSA path writes the real nested structure.
              if (destination) {
                // The subfolder named after the archive (the original behavior).
                const extractionRoot = await destination.getDirectoryHandle(BaseName(archiveFile.name), { create: true });
                // Write every entry.
                for (let i = 0; i < fileEntries.length; i++) {
                  // The entry.
                  const entry = fileEntries[i];
                  // Update the progress.
                  tracker.Update((a + (i / Math.max(1, fileEntries.length))) / parsed.length);
                  // Split the entry path.
                  const segments = entry.Name.split("/").filter((segment) => segment.length > 0);
                  // The file name is the last segment.
                  const fileName = segments.pop();
                  // Ensure the parent directories.
                  const parentDir = await EnsureDirectory(extractionRoot, segments);
                  // Write the file.
                  await Floatam.FileBridge.WriteToDirectory(parentDir, fileName, new Blob([entry.Data]));
                }
                // Report the archive.
                reportLines.push("Extracted " + fileEntries.length + " file(s) from " + archiveFile.name + " into “" + BaseName(archiveFile.name) + "/”:\n" + fileEntries.map((entry) => "  " + entry.Name + " (" + Floatam.Utils.FormatBytes(entry.Data.length) + ")").join("\n"));
                // The legacy-crypto warning: a ZipCrypto archive opened with its password must
                // carry the security warning in the report itself, not only in the entry metadata.
                if (fileEntries.some((entry) => entry.InsecureLegacy)) {
                  // The explicit warning line.
                  reportLines.push("WARNING: " + archiveFile.name + " uses the legacy ZipCrypto encryption, which is cryptographically broken — extract what you need, then re-save it with AES encryption before storing it anywhere");
                }
              } else {
                // Without the FSA path, download each file under a path-flattened unique name so same-named entries never overwrite each other.
                for (let i = 0; i < fileEntries.length; i++) {
                  // The entry.
                  const entry = fileEntries[i];
                  // Update the progress.
                  tracker.Update((a + (i / Math.max(1, fileEntries.length))) / parsed.length);
                  // The flattened name preserves the folder structure in the file name.
                  const flatName = entry.Name.split("/").filter((segment) => segment.length > 0).join("_");
                  // Download it.
                  Floatam.Utils.DownloadBlob(new Blob([entry.Data]), flatName);
                }
                // Report the archive.
                reportLines.push("Extracted " + fileEntries.length + " file(s) from " + archiveFile.name + " as downloads (names flattened with _ so same-named files never collide; the browser may ask to allow multiple downloads)");
                // The same legacy-crypto warning on the download path.
                if (fileEntries.some((entry) => entry.InsecureLegacy)) {
                  // The explicit warning line.
                  reportLines.push("WARNING: " + archiveFile.name + " uses the legacy ZipCrypto encryption, which is cryptographically broken — extract what you need, then re-save it with AES encryption before storing it anywhere");
                }
                // The companion re-assembly script: downloads alone lose the folder structure, so
                // the suite also writes a small shell script that moves every flattened name back
                // into its real folder — run it in the downloads folder after the downloads land.
                if (fileEntries.length > 0) {
                  // The script lines.
                  const scriptLines = ["# Re-assemble the extracted " + archiveFile.name + " entries (run inside your downloads folder).", "# Generated by Floatam - moves each flattened name back to its folder path."];
                  // The PowerShell and bash variants share one file each.
                  const psLines = scriptLines.concat(["# Run with: powershell -ExecutionPolicy Bypass -File " + BaseName(archiveFile.name) + "-reassemble.ps1"]);
                  const shLines = scriptLines.concat(["# Run with: sh " + BaseName(archiveFile.name) + "-reassemble.sh"]);
                  // One move per entry in both dialects.
                  fileEntries.forEach((entry) => {
                    // The flattened name (the exact download name above).
                    const flatName = entry.Name.split("/").filter((segment) => segment.length > 0).join("_");
                    // The real relative path.
                    const realPath = entry.Name.split("/").filter((segment) => segment.length > 0).join("/");
                    // The folder part.
                    const folderPart = realPath.includes("/") ? realPath.slice(0, realPath.lastIndexOf("/")) : "";
                    // PowerShell: create the folder and move.
                    psLines.push("New-Item -ItemType Directory -Force -Path \"" + (folderPart ? folderPart.split("/").join("\\") : ".") + "\" | Out-Null; Move-Item \"" + flatName + "\" -Destination \"" + (folderPart ? folderPart.split("/").join("\\") : ".") + "\"");
                    // Bash: create the folder and move.
                    shLines.push("mkdir -p \"" + (folderPart ? folderPart : ".") + "\"; mv \"" + flatName + "\" \"" + (folderPart ? folderPart : ".") + "/" + realPath.split("/").pop() + "\"");
                  });
                  // Download the PowerShell variant.
                  Floatam.Utils.DownloadBlob(new Blob([psLines.join("\r\n")], { type: "text/plain" }), BaseName(archiveFile.name) + "-reassemble.ps1");
                  // Download the bash variant.
                  Floatam.Utils.DownloadBlob(new Blob([shLines.join("\n")], { type: "text/plain" }), BaseName(archiveFile.name) + "-reassemble.sh");
                  // Note the companion scripts.
                  reportLines.push("Companion scripts downloaded: " + BaseName(archiveFile.name) + "-reassemble.ps1 (Windows) and .sh (Linux and macOS) - run one in the downloads folder to rebuild the folder structure");
                }
              }
            }
            // Show the summary.
            output.ShowText(reportLines.join("\n\n"), "ExtractionReport.txt");
            // Done.
            await tracker.Done("Extracted " + totalExtracted + " file(s) from " + parsed.length + " archive(s)" + (parsed.length < files.length ? " (" + (files.length - parsed.length) + " failed)" : ""));
          } catch (extractError) {
            // Surface failures (including CRC errors).
            await tracker.Fail("Extraction failed: " + extractError.message);
          }
        },
        // Zip the tray files.
        CompressZip: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("Nothing to compress", "Error", "Drop files on the tray first");
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Compressing " + files.length + " file(s)…");
          // Wrap the work.
          try {
            // Build the entries.
            const entries = [];
            // Read every file.
            for (let i = 0; i < files.length; i++) {
              // Update the progress.
              tracker.Update(i / (files.length + 1));
              // Read the bytes.
              const buffer = await Floatam.FileBridge.ReadBuffer(files[i]);
              // Add the entry.
              entries.push({ Name: files[i].name, Data: new Uint8Array(buffer) });
            }
            // Create the archive.
            const zipBlob = await Floatam.Zip.CreateZip(entries);
            // Complete the progress.
            tracker.Update(1);
            // Save it with the original naming (the first file's base name) and honor what actually happened.
            const saved = await Floatam.FileBridge.SaveBlob(zipBlob, BaseName(files[0].name) + ".zip");
            // Show the summary.
            output.ShowBlob(zipBlob, "Archive created — " + files.length + " file(s), " + Floatam.Utils.FormatBytes(zipBlob.size) + " (deflate, computed in JavaScript)", BaseName(files[0].name) + ".zip");
            // Done with the real outcome.
            if (saved.Saved) {
              // Done.
              await tracker.Done("Archive ready (" + Floatam.Utils.FormatBytes(zipBlob.size) + ")");
            } else {
              // Cancelled or errored: settle neutrally.
              await tracker.Done("Archive built, but " + (saved.Via === "Cancelled" ? "the save was cancelled (use the Save button when ready)" : "the save did not complete"));
            }
          } catch (compressError) {
            // Surface.
            tracker.Fail("Compression failed: " + compressError.message);
          }
        },
        // Shared implementation for the extension renames.
        ChangeExtension: async (newExtension) => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No file loaded", "Error", "Drop a file first");
            // Stop.
            return;
          }
          // The first file.
          const file = files[0];
          // Compute the new name.
          const newName = BaseName(file.name) + "." + newExtension;
          // Guard a no-op rename.
          if (newName === file.name) {
            // Explain.
            Floatam.Toasts.Show("Nothing to rename", "Info", "The file is already ." + newExtension);
            // Done.
            return;
          }
          // Look for an in-place handle.
          const handle = tray.Handles().get(file);
          // Try the in-place rename (an irreversible disk operation: gate it through the destructive guard).
          if (handle) {
            // Ask first.
            const confirmed = await Floatam.AppKit.Confirm("Rename in place?", file.name + " → " + newName);
            // Bail out on cancel.
            if (!confirmed) {
              // Done.
              return;
            }
            // Attempt it (guarded so a refusal never becomes an unhandled rejection).
            try {
              // Rename it.
              const renamed = await Floatam.FileBridge.RenameHandle(handle, newName);
              // Report success.
              if (renamed) {
                // Confirm.
                Floatam.Toasts.Show("Renamed in place", "Success", file.name + " → " + newName);
                // The tray chips still show the old name: keep every OTHER tray file and its
                // handle (the old whole-tray clear used to hide them).
                const remaining = files.filter((candidate) => candidate !== file);
                // Their handles.
                const remainingHandles = remaining.map((candidate) => tray.Handles().get(candidate)).filter(Boolean);
                // Reload the tray with the honest remainder.
                tray.SetFiles(remaining, remainingHandles);
                // Done.
                return;
              }
              // Explain the refusal.
              Floatam.Toasts.Show("Rename refused", "Error", "The browser declined the in-place rename");
              // Done.
              return;
            } catch (renameError) {
              // Explain the failure honestly.
              Floatam.Toasts.Show("Rename failed", "Error", String(renameError.message || renameError));
              // Done.
              return;
            }
          }
          // Fall back to saving a renamed copy.
          try {
            // Read the payload.
            const buffer = await Floatam.FileBridge.ReadBuffer(file);
            // Save it and honor the real outcome.
            const saved = await Floatam.FileBridge.SaveBlob(new Blob([buffer]), newName);
            // Confirm the copy semantics.
            Floatam.Toasts.Show(saved.Saved ? "Saved as " + saved.Name : "Save " + (saved.Via === "Cancelled" ? "cancelled" : "failed"), saved.Saved ? "Success" : "Info", saved.Saved ? "In-place rename needs a picked or dropped file handle; a renamed copy was saved" : "");
          } catch (copyError) {
            // Surface.
            Floatam.Toasts.Show("Rename failed", "Error", String(copyError.message || copyError));
          }
        },
        // Create TAR / TAR.GZ: pack every tray file into a USTAR archive (optionally GZIP'd).
        CreateTarGz: async () => {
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
          const tracker = Floatam.Progress.Track(outputHost, "Packing TAR…");
          // Wrap.
          try {
            // The entries.
            const entries = [];
            // Read every file.
            for (let i = 0; i < files.length; i++) {
              // Progress.
              tracker.Update((i / files.length) * 0.6);
              // Read the bytes.
              const buffer = await Floatam.FileBridge.ReadBuffer(files[i]);
              // Record the entry.
              entries.push({ Name: files[i].name, Data: new Uint8Array(buffer) });
            }
            // Build the tar.
            const tarBytes = Floatam.ArchiveEngine.CreateTar(entries);
            // The final payload and name.
            let payload = tarBytes;
            // The archive name.
            const baseName = BaseName(files[0].name) || "Archive";
            // The output name.
            let outName = baseName + "-pack.tar";
            // GZIP when the switch is on.
            if (gzipInput.checked) {
              // Progress.
              tracker.Update(0.8);
              // Compress.
              payload = Floatam.ArchiveEngine.GzipCompress(tarBytes);
              // The name.
              outName = baseName + "-pack.tar.gz";
            }
            // Save it.
            const saved = await Floatam.FileBridge.SaveBlob(new Blob([payload]), outName);
            // Report the outcome.
            if (saved.Saved) {
              // Done.
              await tracker.Done(outName + " - " + files.length + " file(s), " + Floatam.Utils.FormatBytes(payload.length) + (gzipInput.checked ? " (TAR + GZIP)" : " (plain TAR)"));
            } else if (saved.Via === "Cancelled") {
              // Cancelled.
              await tracker.Done("Save cancelled");
            } else {
              // Failure.
              await tracker.Fail("The archive could not be saved");
            }
          } catch (tarError) {
            // Report.
            await tracker.Fail("TAR creation failed: " + tarError.message);
          }
        },
        // Extract TAR / GZIP: .tar, .tar.gz, .tgz and single-file .gz, into a chosen folder.
        ExtractTarGz: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No archive loaded", "Error", "Drop a .tar, .tar.gz, .tgz or .gz file first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Reading TAR/GZIP…");
          // Wrap.
          try {
            // The parsed payloads: [{ ArchiveName, Entries: [{Name, Data}] }].
            const parsed = [];
            // Parse every tray archive.
            for (let i = 0; i < files.length; i++) {
              // Progress.
              tracker.Update((i / files.length) * 0.5);
              // The file.
              const archiveFile = files[i];
              // Read the bytes.
              const buffer = new Uint8Array(await Floatam.FileBridge.ReadBuffer(archiveFile));
              // Branch on the extension.
              const lowerName = archiveFile.name.toLowerCase();
              // tar.gz / tgz.
              if (lowerName.endsWith(".tar.gz") || lowerName.endsWith(".tgz")) {
                // Decompress the GZIP layer.
                const tarBytes = Floatam.ArchiveEngine.GzipDecompress(buffer);
                // Parse the TAR layer.
                parsed.push({ ArchiveName: archiveFile.name, Entries: Floatam.ArchiveEngine.ExtractTar(tarBytes) });
              } else if (lowerName.endsWith(".tar")) {
                // Parse the plain TAR.
                parsed.push({ ArchiveName: archiveFile.name, Entries: Floatam.ArchiveEngine.ExtractTar(buffer) });
              } else if (lowerName.endsWith(".gz")) {
                // A single GZIP stream: the output name drops the .gz suffix.
                const plain = Floatam.ArchiveEngine.GzipDecompress(buffer);
                // The output name.
                const innerName = archiveFile.name.slice(0, -3) || archiveFile.name + ".out";
                // Record it.
                parsed.push({ ArchiveName: archiveFile.name, Entries: [{ Name: innerName, Data: plain, IsDirectory: false }] });
              } else {
                // The honest refusal.
                throw new Error(archiveFile.name + " is not a .tar, .tar.gz, .tgz or .gz file");
              }
            }
            // The destination folder.
            const destination = await Floatam.FileBridge.PickDirectoryHandle();
            // Guard the cancel.
            if (!destination) {
              // Done.
              await tracker.Done("Cancelled - no destination folder chosen");
              // Done.
              return;
            }
            // The report lines.
            const reportLines = [];
            // Write every entry.
            for (let p = 0; p < parsed.length; p++) {
              // The payload set.
              const set = parsed[p];
              // The root folder named after the archive.
              const rootName = BaseName(set.ArchiveName);
              // The per-archive folder (keep the tree tidy).
              const rootHandle = await destination.getDirectoryHandle(rootName, { create: true });
              // Write every entry.
              for (let e = 0; e < set.Entries.length; e++) {
                // Progress.
                tracker.Update(0.5 + (p + e / set.Entries.length) / parsed.length * 0.5);
                // The entry.
                const entry = set.Entries[e];
                // Directories are created implicitly by the path walk.
                if (entry.IsDirectory) {
                  // Ensure it.
                  await EnsureDirectory(rootHandle, entry.Name.split("/"));
                  // Next.
                  continue;
                }
                // Split the path into the directory part and the file name.
                const segments = entry.Name.split("/");
                // The file name.
                const fileName = segments.pop();
                // The parent directory.
                const parentHandle = await EnsureDirectory(rootHandle, segments);
                // Write the file.
                await Floatam.FileBridge.WriteToDirectory(parentHandle, fileName, new Blob([entry.Data]));
                // Report.
                reportLines.push("Extracted: " + rootName + "/" + entry.Name + " (" + Floatam.Utils.FormatBytes(entry.Data.length) + ")");
              }
            }
            // Show the report.
            output.ShowText(reportLines.join("\n") || "Nothing to extract", "TarExtractionReport.txt");
            // Done.
            await tracker.Done(reportLines.length + " entr(y/ies) extracted");
          } catch (tarError) {
            // Report.
            await tracker.Fail("TAR/GZIP extraction failed: " + tarError.message);
          }
        },
        // Archive Integrity Verifier: check every ZIP entry's CRC-32 in memory.
        VerifyArchive: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No archive loaded", "Error", "Drop a .zip file first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Verifying entries…");
          // Wrap.
          try {
            // The report lines.
            const reportLines = [];
            // Verify each tray archive.
            for (let i = 0; i < files.length; i++) {
              // Progress.
              tracker.Update(i / files.length);
              // The file.
              const archiveFile = files[i];
              // Read the bytes.
              const buffer = new Uint8Array(await Floatam.FileBridge.ReadBuffer(archiveFile));
              // The lower name.
              const lowerName = archiveFile.name.toLowerCase();
              // The per-archive results.
              let results = null;
              // Branch on the format.
              if (lowerName.endsWith(".zip")) {
                // ZIP: per-entry CRC verification.
                results = Floatam.ArchiveEngine.VerifyZip(buffer);
              } else if (lowerName.endsWith(".tar.gz") || lowerName.endsWith(".tgz") || lowerName.endsWith(".gz")) {
                // GZIP: the CRC-32 + size trailer IS the integrity check.
                try {
                  // Decompress (throws on any corruption).
                  const plain = Floatam.ArchiveEngine.GzipDecompress(buffer);
                  // The one-line result.
                  results = [{ Name: "(whole stream)", Ok: true, Reason: "GZIP CRC-32 and size verified (" + Floatam.Utils.FormatBytes(plain.length) + ")" }];
                } catch (gzError) {
                  // The failure result.
                  results = [{ Name: "(whole stream)", Ok: false, Reason: gzError.message }];
                }
              } else if (lowerName.endsWith(".tar")) {
                // TAR: the header checksums are verified during the parse.
                try {
                  // Parse (throws on checksum mismatch).
                  const entries = Floatam.ArchiveEngine.ExtractTar(buffer);
                  // The result lines.
                  results = entries.map((entry) => ({ Name: entry.Name + (entry.IsDirectory ? "/" : ""), Ok: true, Reason: entry.IsDirectory ? "directory entry" : "header checksum verified (" + Floatam.Utils.FormatBytes(entry.Data.length) + ")" }));
                } catch (tarError) {
                  // The failure.
                  results = [{ Name: "(archive)", Ok: false, Reason: tarError.message }];
                }
              } else {
                // Unsupported format.
                results = [{ Name: archiveFile.name, Ok: false, Reason: "not a .zip, .tar, .tar.gz, .tgz or .gz archive" }];
              }
              // The archive header line.
              reportLines.push("== " + archiveFile.name + " ==");
              // Every entry result.
              results.forEach((result) => {
                // Record it.
                reportLines.push((result.Ok ? "  OK      " : "  FAILED  ") + result.Name + " - " + result.Reason);
              });
              // A blank line between archives.
              reportLines.push("");
            }
            // Show the report.
            output.ShowText(reportLines.join("\n"), "IntegrityReport.txt");
            // The failure count.
            const failedCount = reportLines.filter((line) => line.startsWith("  FAILED")).length;
            // Done with the honest verdict.
            await tracker.Done(failedCount === 0 ? "Every entry verified" : failedCount + " entr(y/ies) failed - see the report");
          } catch (verifyError) {
            // Report.
            await tracker.Fail("Verification failed: " + verifyError.message);
          }
        },
        // Split Archive Creator: split the first tray file into parts + a SHA-256 manifest, or
        // JOIN a complete part set back together when the tray holds the manifest.
        SplitArchive: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No file loaded", "Error", "Drop a file to split, or a .manifest.json plus its parts to join");
            // Stop.
            return;
          }
          // The manifest file when present (the join path).
          const manifestFile = files.find((file) => file.name.toLowerCase().endsWith(".manifest.json"));
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, manifestFile ? "Joining parts…" : "Splitting…");
          // Wrap.
          try {
            // The join path.
            if (manifestFile) {
              // Read and parse the manifest.
              const manifest = JSON.parse(await Floatam.Utils.ReadAsText(manifestFile));
              // The parts in order (.part001, .part002, ...).
              const parts = [];
              // Collect them.
              for (let i = 1; i <= manifest.Parts; i++) {
                // The part name.
                const partName = manifest.Name + ".part" + String(i).padStart(3, "0");
                // Find it in the tray.
                const partFile = files.find((file) => file.name === partName);
                // Guard a missing part honestly.
                if (!partFile) {
                  // The honest error.
                  throw new Error("Part " + i + " of " + manifest.Parts + " (" + partName + ") is missing from the tray");
                }
                // Read it.
                parts.push({ Name: partName, Data: new Uint8Array(await Floatam.FileBridge.ReadBuffer(partFile)) });
                // Progress.
                tracker.Update(i / manifest.Parts * 0.7);
              }
              // Join and verify.
              const joined = await Floatam.ArchiveEngine.JoinParts(parts, manifest);
              // Save the restored file.
              const saved = await Floatam.FileBridge.SaveBlob(new Blob([joined.Data]), joined.Name);
              // Report.
              await tracker.Done(saved.Saved ? joined.Name + " rebuilt and SHA-256 verified (" + Floatam.Utils.FormatBytes(joined.Data.length) + ")" : "Save cancelled");
              // Done.
              return;
            }
            // The split path: the first tray file.
            const target = files[0];
            // Read it.
            const payload = new Uint8Array(await Floatam.FileBridge.ReadBuffer(target));
            // The part size.
            const partSize = Math.max(1, Math.floor(Number(partSizeInput.value) || 1048576));
            // Split with the manifest.
            const split = await Floatam.ArchiveEngine.SplitPayload(target.name, payload, partSize);
            // Save every part.
            const savedNames = [];
            // The manifest first.
            const manifestSaved = await Floatam.FileBridge.SaveBlob(new Blob([split.Manifest.Data]), split.Manifest.Name);
            // Record it.
            savedNames.push(split.Manifest.Name);
            // Every part.
            for (let i = 0; i < split.Parts.length; i++) {
              // Progress.
              tracker.Update(0.4 + (i / split.Parts.length) * 0.6);
              // Save the part.
              const partSaved = await Floatam.FileBridge.SaveBlob(new Blob([split.Parts[i].Data]), split.Parts[i].Name);
              // Record it.
              savedNames.push(split.Parts[i].Name);
            }
            // The honest note when the browser used the download folder (no picker flow).
            output.ShowText("Split " + target.name + " (" + Floatam.Utils.FormatBytes(payload.length) + ") into " + split.Parts.length + " part(s) of " + Floatam.Utils.FormatBytes(partSize) + " each, plus the manifest.\n\nFiles written:\n" + savedNames.join("\n") + "\n\nKeep the parts and the manifest together; drop ALL of them back into this tray to rejoin and verify.", "SplitReport.txt");
            // Done.
            await tracker.Done(split.Parts.length + " part(s) + manifest written");
          } catch (splitError) {
            // Report.
            await tracker.Fail("The split/join failed: " + splitError.message);
          }
        },
        // AES-256 Password ZIP: create an AE-2 encrypted archive from the tray files.
        PasswordZip: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No files loaded", "Error", "Drop files into the tray first");
            // Stop.
            return;
          }
          // Read the password.
          const password = zipPasswordInput.value;
          // Guard the empty password.
          if (!password) {
            // Explain.
            Floatam.Toasts.Show("Enter a password first", "Error", "The password field sits above the tool grid");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Encrypting (AES-256)…");
          // Wrap.
          try {
            // The entries.
            const entries = [];
            // Read every file.
            for (let i = 0; i < files.length; i++) {
              // Progress.
              tracker.Update((i / files.length) * 0.5);
              // Read.
              const buffer = await Floatam.FileBridge.ReadBuffer(files[i]);
              // Record.
              entries.push({ Name: files[i].name, Data: new Uint8Array(buffer) });
            }
            // Build the AES archive.
            const archiveBytes = await Floatam.ArchiveEngine.CreateAesZip(entries, password, (fraction) => {
              // Progress (the encryption phase).
              tracker.Update(0.5 + fraction * 0.4);
            });
            // The output name.
            const outName = (BaseName(files[0].name) || "Archive") + "-encrypted.zip";
            // Save it.
            const saved = await Floatam.FileBridge.SaveBlob(new Blob([archiveBytes]), outName);
            // Report.
            if (saved.Saved) {
              // Show the honest round-trip note.
              output.ShowText("Created " + outName + " - " + files.length + " file(s), " + Floatam.Utils.FormatBytes(archiveBytes.length) + ", AES-256 encrypted (AE-2: PBKDF2-HMAC-SHA1 x1000 + AES-CTR + HMAC-SHA1 auth).\n\nThe archive opens in every mainstream archive manager and this suite's own extractor. Without the password the content is cryptographically inaccessible.", "EncryptionReport.txt");
              // Done.
              await tracker.Done(outName + " written (AES-256)");
            } else {
              // The cancel path.
              await tracker.Done("Save cancelled");
            }
          } catch (encryptError) {
            // Report.
            await tracker.Fail("Encryption failed: " + encryptError.message);
          }
        },
        // Batch Extension Mapper: rename extensions across the tray through a mapping list.
        BatchExtensionMapper: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain when empty.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No files loaded", "Error", "Drop files into the tray first");
            // Stop.
            return;
          }
          // Parse the mapping list ("jpeg:jpg, htm:html" -> a lookup).
          const mapText = extMapInput.value.trim();
          // Guard the empty map.
          if (!mapText) {
            // Explain.
            Floatam.Toasts.Show("Enter the extension map first", "Error", "Example: jpeg:jpg, htm:html");
            // Stop.
            return;
          }
          // The lookup table.
          const extMap = {};
          // Parse every pair.
          mapText.split(",").forEach((pair) => {
            // Split on the colon.
            const parts = pair.split(":");
            // Validate the pair.
            if (parts.length === 2 && parts[0].trim() && parts[1].trim()) {
              // Record it (lowercased keys).
              extMap[parts[0].trim().toLowerCase().replace(/^\./, "")] = parts[1].trim().toLowerCase().replace(/^\./, "");
            }
          });
          // Guard a fully invalid map.
          if (Object.keys(extMap).length === 0) {
            // Explain.
            Floatam.Toasts.Show("The map is unreadable", "Error", "Use pairs like jpeg:jpg separated by commas");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Remapping extensions…");
          // The report lines.
          const lines = [];
          // Count renames.
          let renamedCount = 0;
          // Iterate the tray files.
          for (let i = 0; i < files.length; i++) {
            // Progress.
            tracker.Update(i / files.length);
            // The file.
            const file = files[i];
            // The extension.
            const dotIndex = file.name.lastIndexOf(".");
            // Skip extensionless files.
            if (dotIndex === -1) {
              // Report the skip.
              lines.push("Skipped (no extension): " + file.name);
              // Next.
              continue;
            }
            // The current extension.
            const currentExt = file.name.slice(dotIndex + 1).toLowerCase();
            // The target extension.
            const targetExt = extMap[currentExt];
            // Skip unmapped files.
            if (!targetExt) {
              // Report the pass.
              lines.push("Unchanged (no mapping for ." + currentExt + "): " + file.name);
              // Next.
              continue;
            }
            // The new name.
            const newName = file.name.slice(0, dotIndex + 1) + targetExt;
            // Rename in place when a handle exists.
            const handle = tray.Handles().get(file);
            // Try it.
            try {
              // The rename.
              const done = handle ? await Floatam.FileBridge.RenameHandle(handle, newName) : false;
              // Report.
              if (done) {
                // Count.
                renamedCount += 1;
                // Report.
                lines.push("Renamed: " + file.name + "  ->  " + newName);
              } else {
                // Save a renamed copy as the fallback.
                const buffer = await Floatam.FileBridge.ReadBuffer(file);
                // Save it.
                const saved = await Floatam.FileBridge.SaveBlob(new Blob([buffer]), newName);
                // Report the copy.
                if (saved.Saved) {
                  // Count it as handled.
                  renamedCount += 1;
                  // Report.
                  lines.push("Saved a copy: " + saved.Name + " (in-place rename needs a file handle)");
                } else {
                  // Report the skip.
                  lines.push("Skipped: " + file.name + " (the save was declined)");
                }
              }
            } catch (mapError) {
              // Report the failure.
              lines.push("Failed: " + file.name + " - " + mapError.message);
            }
          }
          // Show the report.
          output.ShowText(lines.join("\n"), "ExtensionMapReport.txt");
          // Done.
          await tracker.Done(renamedCount + " file(s) remapped");
        }
      };
      // Build the tool grid.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => {
        // Route the extension tools to the shared implementation.
        if (toolDef.Id === "ExtTxt") {
          // To .txt.
          handlers.ChangeExtension("txt");
        } else if (toolDef.Id === "ExtMd") {
          // To .md.
          handlers.ChangeExtension("md");
        } else if (toolDef.Id === "ExtHtml") {
          // To .html.
          handlers.ChangeExtension("html");
        } else {
          // Dispatch the rest directly.
          handlers[toolDef.Id]();
        }
      });
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Pick files.
          { Label: "Pick Files…", Icon: "Upload", Action: async () => {
            // Through the input.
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
      // Accept files delivered by the desktop router (the unsubscribe handle keeps a close/reopen
      // from stacking a second, stale listener).
      unsubscribeFiles = Floatam.Utils.Bus.On("FilesDelivered", (payload) => {
        // Only ours.
        if (payload.AppId !== "Archive") {
          // Skip.
          return;
        }
        // Into the tray.
        tray.SetFiles(payload.Files, payload.Handles || []);
      });
    },
    // Release the delivery listener when the window closes (a leaked listener kept mutating a
    // dead tray from later deliveries).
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
