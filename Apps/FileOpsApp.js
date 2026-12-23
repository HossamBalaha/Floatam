// FileOpsApp.js — the File Operations workbench (was: File Operations submenu).
// Remodels the 8 original right-click file tools. Copy names, move (real copy + delete when the browser
// exposes handles), duplicate, create empty files, quick rename and permanent delete — with the remembered
// favorite folders (Downloads, Desktop, Documents) stored in IndexedDB so one-click moves work after a
// single permission re-grant.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The favorite folder slots (the original "Move to" destinations).
  const FavoriteSlots = ["Downloads", "Desktop", "Documents"];

  // The FilesDelivered unsubscribe handle for this app's window (released on close so a
  // reopen never stacks a second, stale listener).
  let unsubscribeFiles = null;

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "FileOps",
    // The window title.
    Title: "File Operations",
    // The dock icon.
    Icon: "Folder",
    // The blurb.
    Blurb: "Copy names, move, duplicate, rename, create and delete files.",
    // The preferred geometry.
    Width: 1020,
    // The preferred height.
    Height: 760,
    // The remodeled tools.
    Tools: [
      { Id: "CopyPath", Label: "Copy Name(s) to Clipboard", Original: "Copy Path to Clipboard", Icon: "Copy", Description: "Copy every tray file's name (full paths in the desktop build)." },
      { Id: "MoveDownloads", Label: "Move to Downloads", Original: "Move to Downloads", Icon: "Move", Description: "Move every tray file into your Downloads folder." },
      { Id: "MoveDesktop", Label: "Move to Desktop", Original: "Move to Desktop", Icon: "Move", Description: "Move every tray file onto your Desktop." },
      { Id: "MoveDocuments", Label: "Move to Documents", Original: "Move to Documents", Icon: "Move", Description: "Move every tray file into your Documents folder." },
      { Id: "DeletePerm", Label: "Delete Permanently", Original: "Delete Permanently", Icon: "Trash", Description: "Permanently delete the tray files (with confirmation)." },
      { Id: "QuickRename", Label: "Quick Rename (Replace Space)", Original: "Quick Rename (Replace Space)", Icon: "Edit", Description: "Rename in place: spaces become underscores." },
      { Id: "DuplicateFile", Label: "Duplicate File", Original: "Duplicate File", Icon: "Copy", Description: "Save a “_Copy” duplicate of the first tray file." },
      { Id: "CreateEmptyFile", Label: "Create New Empty File", Original: "Create New Empty File", Icon: "FilePlus", Description: "Create NewFile.txt inside a chosen folder." },
      { Id: "BatchRegexRenamer", Label: "Batch Regex Renamer", Icon: "Edit", Description: "Rename every tray file through a regex pattern with capture-group substitution." },
      { Id: "SecureShredder", Label: "Secure File Shredder", Icon: "Alert", Description: "Overwrite files with random bytes before deleting them (anti-recovery)." },
      { Id: "DuplicateFinder", Label: "Duplicate File Finder", Icon: "Copy", Description: "Scan a folder tree and group identical files by SHA-256 content hash." },
      { Id: "FolderTreeExporter", Label: "Folder Tree Exporter", Icon: "List", Description: "Export any folder's directory structure as a readable, indented text tree." },
      { Id: "BatchMetadataModifier", Label: "Batch Metadata Modifier", Icon: "Clock", Description: "Set the modified and accessed timestamps (desktop build; the OS protects creation time)." },
      { Id: "FileHashComparator", Label: "File Hash Comparator", Icon: "Hash", Description: "Compare two files byte-for-byte through their SHA-256 hashes." },
      { Id: "DirectoryTextSearch", Label: "Search Text in Folder", Icon: "Search", Description: "Find a text string across every text file inside a chosen folder." }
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
      // Build the favorites row (the remembered destination slots).
      const favoritesRow = document.createElement("div");
      // Mark it.
      favoritesRow.className = "OptionRow";
      // The label.
      const favoritesLabel = document.createElement("span");
      // Set it.
      favoritesLabel.textContent = "Favorite folders:";
      // Attach it.
      favoritesRow.appendChild(favoritesLabel);
      // One button per slot.
      FavoriteSlots.forEach((slotName) => {
        // Build the slot button.
        const slotButton = document.createElement("button");
        // Mark it.
        slotButton.className = "MiniButton";
        // Set the type.
        slotButton.type = "button";
        // Set the label.
        slotButton.textContent = slotName;
        // Wire the remember flow.
        slotButton.addEventListener("click", async () => {
          // Pick the folder once.
          const picked = await Floatam.FileBridge.PickDirectoryHandle();
          // Guard the cancel.
          if (!picked) {
            // Done.
            return;
          }
          // Remember it under the slot.
          const remembered = await Floatam.FileBridge.RememberDirectory(slotName, picked);
          // Report.
          Floatam.Toasts.Show(remembered ? slotName + " folder linked" : "Could not store the folder", remembered ? "Success" : "Error", remembered ? "One-click moves to " + slotName + " are ready" : "The browser blocked the folder store");
          // Refresh the hints.
          RefreshFavoriteHints();
        });
        // Explain the link action on hover (the bare folder name used to explain nothing).
        Floatam.Utils.AttachTooltip(slotButton, "Link your " + slotName + " folder once; one-click moves target it afterwards.");
        // Attach it.
        favoritesRow.appendChild(slotButton);
      });
      // Attach the row.
      content.appendChild(favoritesRow);
      // The regex-renamer inputs row (pattern + replacement, shared by the Batch Regex Renamer).
      const regexRow = document.createElement("div");
      // Mark it.
      regexRow.className = "OptionRow";
      // The pattern input.
      const regexPatternInput = document.createElement("input");
      // Mark it.
      regexPatternInput.className = "FindInput";
      // Configure it.
      regexPatternInput.type = "text";
      // The placeholder.
      regexPatternInput.placeholder = "Regex pattern (e.g. (\\d{4})-(\\d{2})-(.+))";
      // Label it.
      regexPatternInput.setAttribute("aria-label", "Regex pattern for renaming");
      // Attach it.
      regexRow.appendChild(regexPatternInput);
      // The replacement input.
      const regexReplacementInput = document.createElement("input");
      // Mark it.
      regexReplacementInput.className = "FindInput";
      // Configure it.
      regexReplacementInput.type = "text";
      // The placeholder.
      regexReplacementInput.placeholder = "Replacement ($1, $2… capture groups)";
      // Label it.
      regexReplacementInput.setAttribute("aria-label", "Replacement pattern for renaming");
      // Attach it.
      regexRow.appendChild(regexReplacementInput);
      // Attach the row.
      content.appendChild(regexRow);
      // The folder-search inputs row (query + case switch).
      const searchRow = document.createElement("div");
      // Mark it.
      searchRow.className = "OptionRow";
      // The query input.
      const searchQueryInput = document.createElement("input");
      // Mark it.
      searchQueryInput.className = "FindInput";
      // Configure it.
      searchQueryInput.type = "text";
      // The placeholder.
      searchQueryInput.placeholder = "Text to find inside the folder…";
      // Label it.
      searchQueryInput.setAttribute("aria-label", "Text to search for");
      // Attach it.
      searchRow.appendChild(searchQueryInput);
      // The case-sensitive checkbox with its label.
      const searchCaseLabel = document.createElement("label");
      // Mark it as an inline option.
      searchCaseLabel.className = "InlineOption";
      // The checkbox.
      const searchCaseInput = document.createElement("input");
      // Configure it.
      searchCaseInput.type = "checkbox";
      // Attach it.
      searchCaseLabel.appendChild(searchCaseInput);
      // The label text.
      searchCaseLabel.appendChild(document.createTextNode(" Case-sensitive"));
      // Attach it.
      searchRow.appendChild(searchCaseLabel);
      // Attach the row.
      content.appendChild(searchRow);
      // The metadata-modifier row (the target timestamp).
      const metadataRow = document.createElement("div");
      // Mark it.
      metadataRow.className = "OptionRow";
      // The datetime input.
      const metadataInput = document.createElement("input");
      // Mark it.
      metadataInput.className = "FindInput";
      // Configure it (minutes precision keeps the control usable).
      metadataInput.type = "datetime-local";
      // Label it.
      metadataInput.setAttribute("aria-label", "Timestamp to apply");
      // Attach it.
      metadataRow.appendChild(metadataInput);
      // The hint text.
      const metadataHint = document.createElement("span");
      // Set the honest scope.
      metadataHint.textContent = "applied to modified + accessed (desktop build only; the OS protects creation time)";
      // Attach it.
      metadataRow.appendChild(metadataHint);
      // Attach the row.
      content.appendChild(metadataRow);

      // Refresh the favorite-slot hint styling.
      async function RefreshFavoriteHints() {
        // Check each slot asynchronously.
        for (const slotName of FavoriteSlots) {
          // Probe the slot.
          const handle = await Floatam.FileBridge.GetRememberedDirectory(slotName);
          // Find the matching button by text.
          const button = Array.from(favoritesRow.querySelectorAll("button")).find((candidate) => candidate.textContent === slotName);
          // Flag it when linked.
          if (button) {
            // Toggle the linked class.
            button.classList.toggle("MiniButtonActive", Boolean(handle));
          }
        }
      }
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
      // Guard: at least one file.
      function RequireFiles() {
        // Check.
        if (tray.Files().length === 0) {
          // Explain.
          Floatam.Toasts.Show("No files loaded", "Error", "Drop or pick files first");
          // Refuse.
          return false;
        }
        // Ready.
        return true;
      }
      // Resolve a destination handle for a slot: the remembered one, or a fresh pick that gets remembered.
      async function ResolveDestination(slotName) {
        // Try the remembered handle first.
        let handle = await Floatam.FileBridge.GetRememberedDirectory(slotName);
        // Verify (and possibly prompt) the permission.
        if (handle && (await Floatam.FileBridge.VerifyPermission(handle, true))) {
          // Ready to use.
          return handle;
        }
        // Fall through to a fresh pick.
        handle = await Floatam.FileBridge.PickDirectoryHandle();
        // Guard the cancel.
        if (!handle) {
          // No destination.
          return null;
        }
        // Remember it for next time.
        await Floatam.FileBridge.RememberDirectory(slotName, handle);
        // Refresh the hints.
        RefreshFavoriteHints();
        // Return it.
        return handle;
      }
      // Move every tray file into a destination handle: copy + delete-original when possible.
      async function MoveFiles(destinationHandle, destinationLabel) {
        // Confirm before touching disk when any file can be truly removed (the destructive guard).
        const deletableCount = tray.Files().filter((file) => tray.Handles().get(file)).length;
        // Only ask when the move would really remove originals.
        if (deletableCount > 0) {
          // Ask.
          const confirmed = await Floatam.AppKit.Confirm("Move " + deletableCount + " file(s) to " + destinationLabel + "?", "The originals on disk are removed after the copy (a real move). Files without handles are only copied.");
          // Bail out on cancel.
          if (!confirmed) {
            // Done.
            return;
          }
        }
        // Track the operation.
        const tracker = Floatam.Progress.Track(outputHost, "Moving to " + destinationLabel + "…");
        // Wrap the work.
        try {
          // The report lines.
          const lines = [];
          // Iterate the files.
          const files = tray.Files();
          // Count the real moves.
          let movedCount = 0;
          // Count the plain copies.
          let copiedCount = 0;
          // The files that truly left the tray (a partial-success pass used to clear the whole tray).
          const trulyMoved = [];
          // Process each file.
          for (let i = 0; i < files.length; i++) {
            // The file.
            const file = files[i];
            // Update the progress.
            tracker.Update(i / files.length);
            // Read the payload (guarded so one bad file never kills the whole move).
            try {
              // Read it.
              const buffer = await Floatam.FileBridge.ReadBuffer(file);
              // Write the copy into the destination.
              await Floatam.FileBridge.WriteToDirectory(destinationHandle, file.name, new Blob([buffer]));
              // Delete the original when a handle exists (making it a real move).
              const sourceHandle = tray.Handles().get(file);
              // Attempt the delete.
              if (sourceHandle) {
                // Delete it.
                const deleted = await Floatam.FileBridge.DeleteHandle(sourceHandle);
                // Count it.
                if (deleted) {
                  // A real move.
                  movedCount += 1;
                  // Remember the file that truly left the tray.
                  trulyMoved.push(file);
                  // Report the move.
                  lines.push("Moved: " + file.name + " → " + destinationLabel);
                } else {
                  // Copied only.
                  copiedCount += 1;
                  // Report.
                  lines.push("Copied: " + file.name + " → " + destinationLabel + " (the original could not be removed)");
                }
              } else {
                // Copied only.
                copiedCount += 1;
                // Report.
                lines.push("Copied: " + file.name + " → " + destinationLabel + " (drop files from the file manager to enable true moves)");
              }
            } catch (fileError) {
              // Report the failure for this file only.
              lines.push("Failed: " + file.name + " — " + fileError.message);
            }
          }
          // The honest summary line.
          const summary = (movedCount > 0 ? "Moved " + movedCount + " file(s)" : "") + (copiedCount > 0 ? (movedCount > 0 ? ", copied " : "Copied ") + copiedCount + " file(s) to " + destinationLabel : "");
          // Show the report.
          output.ShowText(lines.join("\n"), "MoveReport.txt");
          // The moved files no longer exist at the source: drop THEM from the tray (copied-only
          // and failed files keep their chips — a whole-tray clear used to hide them).
          if (trulyMoved.length > 0) {
            // The survivors.
            const remaining = files.filter((file) => trulyMoved.indexOf(file) === -1);
            // Their handles.
            const remainingHandles = remaining.map((file) => tray.Handles().get(file)).filter(Boolean);
            // Reload the tray with the honest remainder.
            tray.SetFiles(remaining, remainingHandles);
          }
          // Done with the real summary.
          await tracker.Done(summary || "Nothing to move");
        } catch (moveError) {
          // Surface.
          await tracker.Fail("The move failed: " + moveError.message);
        }
      }
      // Define the tool handlers.
      const handlers = {
        // Copy the file names (paths in the desktop build).
        CopyPath: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Build the names list.
          let lines = tray.Files().map((file) => file.name);
          // Use full paths when the desktop bridge exposes them.
          if (Floatam.FileBridge.HasDesktopBridge()) {
            // Resolve each path through the bridge.
            lines = tray.Files().map((file) => window.FloatamBridge.GetPathForFile(file) || file.name);
          }
          // The formatted lines (the sanitizer applies the saved path format).
          const formatted = lines.map((line) => Floatam.Utils.FormatPathForClipboard(line));
          // Copy them.
          const copied = await Floatam.Utils.CopyToClipboard(formatted.join("\n"));
          // Report.
          output.ShowText(formatted.join("\n"), "Paths.txt");
          // Toast.
          Floatam.Toasts.Show(copied ? "Copied " + lines.length + " name(s)" : "Copy blocked by the browser", copied ? "Success" : "Error");
        },
        // Move to Downloads.
        MoveDownloads: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Resolve the destination.
          const destination = await ResolveDestination("Downloads");
          // Guard the cancel.
          if (!destination) {
            // Done.
            return;
          }
          // Move.
          await MoveFiles(destination, "Downloads");
        },
        // Move to Desktop.
        MoveDesktop: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Resolve the destination.
          const destination = await ResolveDestination("Desktop");
          // Guard the cancel.
          if (!destination) {
            // Done.
            return;
          }
          // Move.
          await MoveFiles(destination, "Desktop");
        },
        // Move to Documents.
        MoveDocuments: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Resolve the destination.
          const destination = await ResolveDestination("Documents");
          // Guard the cancel.
          if (!destination) {
            // Done.
            return;
          }
          // Move.
          await MoveFiles(destination, "Documents");
        },
        // Delete permanently.
        DeletePerm: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Confirm the destructive action.
          const confirmed = await Floatam.AppKit.Confirm("Delete permanently?", "Every tray file with an available handle is deleted from disk immediately. Files without handles (picked through the basic input) cannot be deleted by the browser.");
          // Bail out on cancel.
          if (!confirmed) {
            // Done.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Deleting…");
          // The report lines.
          const lines = [];
          // Iterate the files.
          const files = tray.Files();
          // Count deletions.
          let deletedCount = 0;
          // The files that truly left the tray (a partial-success pass used to clear the whole tray).
          const trulyDeleted = [];
          // Process each file.
          for (let i = 0; i < files.length; i++) {
            // The file.
            const file = files[i];
            // Look for the handle.
            const handle = tray.Handles().get(file);
            // Offer the FSA picker when no handle exists.
            if (!handle && Floatam.FileBridge.HasFsa()) {
              // Explain the re-pick.
              lines.push("Re-pick needed: " + file.name + " (basic picks cannot be deleted by the browser)");
              // Skip silently; the re-pick needs the picker.
              continue;
            }
            // Delete when a handle exists.
            if (handle) {
              // Delete it (guarded so one refusal never strands the whole run).
              try {
                // Attempt it.
                const deleted = await Floatam.FileBridge.DeleteHandle(handle);
                // Count it.
                if (deleted) {
                  // Count.
                  deletedCount += 1;
                  // Remember the file that truly left the tray.
                  trulyDeleted.push(file);
                  // Report.
                  lines.push("Deleted: " + file.name);
                } else {
                  // Report the refusal.
                  lines.push("Refused: " + file.name + " (the browser declined the delete permission)");
                }
              } catch (deleteError) {
                // Report the per-file failure honestly.
                lines.push("Refused: " + file.name + " — " + deleteError.message);
              }
            }
          }
          // Show the report.
          output.ShowText(lines.length > 0 ? lines.join("\n") : "No deletable handles were available. Drop the files from your file manager instead — dropped files keep their handles.", "DeleteReport.txt");
          // The deleted files no longer exist: drop THEM from the tray (skipped and refused files
          // keep their chips — a whole-tray clear used to hide them).
          if (trulyDeleted.length > 0) {
            // The survivors.
            const remaining = files.filter((file) => trulyDeleted.indexOf(file) === -1);
            // Their handles.
            const remainingHandles = remaining.map((file) => tray.Handles().get(file)).filter(Boolean);
            // Reload the tray with the honest remainder.
            tray.SetFiles(remaining, remainingHandles);
          }
          // Done.
          await tracker.Done("Deleted " + deletedCount + " of " + files.length + " file(s)");
        },
        // Quick rename: spaces to underscores (every tray file, in place when handles exist).
        QuickRename: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // The rename targets that would really change on disk.
          const renamable = tray.Files().filter((file) => tray.Handles().get(file) && file.name.replace(/ /g, "_") !== file.name);
          // Confirm the irreversible in-place renames (the suite's own destructive guard — this
          // pass renames real files on disk without an undo).
          if (renamable.length > 0) {
            // Ask.
            const confirmed = await Floatam.AppKit.Confirm("Rename " + renamable.length + " file(s) in place?", "Spaces become underscores on the real files (an in-place rename with no undo). Files without handles are skipped.");
            // Bail out on cancel.
            if (!confirmed) {
              // Done.
              return;
            }
          }
          // The rename report lines.
          const renameLines = [];
          // Process every tray file.
          const files = tray.Files();
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Renaming…");
          // Iterate.
          for (let i = 0; i < files.length; i++) {
            // The file.
            const file = files[i];
            // Update the progress.
            tracker.Update(i / files.length);
            // Compute the new name.
            const newName = file.name.replace(/ /g, "_");
            // Guard no-op renames.
            if (newName === file.name) {
              // Report it.
              renameLines.push("Unchanged: " + file.name + " (no spaces)");
              // Next file.
              continue;
            }
            // Look for the handle.
            const handle = tray.Handles().get(file);
            // Guard a missing handle honestly.
            if (!handle) {
              // Report the limit (the message used to name the wrong file source).
              renameLines.push("Skipped: " + file.name + " (no handle — files picked through the basic input cannot be renamed in place; drop them from your file manager instead)");
              // Next file.
              continue;
            }
            // Try the in-place rename (guarded so one failure never strands the run).
            try {
              // Attempt it.
              const renamed = await Floatam.FileBridge.RenameHandle(handle, newName);
              // Report.
              renameLines.push(renamed ? ("Renamed: " + file.name + " → " + newName) : ("Refused: " + file.name + " (the browser declined the rename)"));
            } catch (renameError) {
              // Report the failure honestly.
              renameLines.push("Refused: " + file.name + " — " + renameError.message);
            }
          }
          // Show the report.
          output.ShowText(renameLines.join("\n"), "RenameReport.txt");
          // In-place renames changed the names on disk: reload the tray so the chips stay honest
          // (dropping only the renamed files — the old whole-tray clear used to hide skipped ones).
          if (renameLines.some((line) => line.indexOf("Renamed: ") === 0)) {
            // The renamed files (matched by report line).
            const renamedFiles = files.filter((file) => renameLines.some((line) => line.indexOf("Renamed: " + file.name + " →") === 0));
            // The survivors.
            const remaining = files.filter((file) => renamedFiles.indexOf(file) === -1);
            // Their handles.
            const remainingHandles = remaining.map((file) => tray.Handles().get(file)).filter(Boolean);
            // Reload the tray with the honest remainder (the renamed ones live on under new names).
            tray.SetFiles(remaining, remainingHandles);
          }
          // Done.
          await tracker.Done("Rename pass finished");
        },
        // Duplicate the first file.
        DuplicateFile: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // The first file.
          const file = tray.Files()[0];
          // Compute the duplicate name (the original _Copy pattern).
          const dotIndex = file.name.lastIndexOf(".");
          // The duplicate name.
          const duplicateName = dotIndex > 0 ? (file.name.slice(0, dotIndex) + "_Copy" + file.name.slice(dotIndex)) : (file.name + "_Copy");
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Duplicating " + file.name + "…");
          // Wrap the work.
          try {
            // Read the payload.
            const buffer = await Floatam.FileBridge.ReadBuffer(file);
            // Save through the picker/download path and honor what actually happened.
            const saved = await Floatam.FileBridge.SaveBlob(new Blob([buffer]), duplicateName);
            // Report the real outcome (a cancel is not an error and not a success).
            if (saved.Saved) {
              // Done with the landing spot.
              await tracker.Done("Saved " + saved.Name + " (" + (saved.Via === "Picker" ? "chosen folder" : "download") + ")");
            } else {
              // Cancelled or errored: settle the card neutrally.
              await tracker.Done("Duplication " + (saved.Via === "Cancelled" ? "cancelled" : "did not complete"));
            }
          } catch (duplicateError) {
            // Surface.
            await tracker.Fail("Duplication failed: " + duplicateError.message);
          }
        },
        // Create an empty file inside a chosen folder.
        CreateEmptyFile: async () => {
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Creating NewFile.txt…");
          // Wrap the work.
          try {
            // Check the FSA availability.
            if (Floatam.FileBridge.HasFsa()) {
              // Pick the target folder.
              const destination = await Floatam.FileBridge.PickDirectoryHandle();
              // Guard the cancel: a deliberate cancel is not a failure.
              if (!destination) {
                // Settle the card neutrally.
                await tracker.Done("Creation cancelled");
                // Done.
                return;
              }
              // Write the empty file inside it — but never silently overwrite an existing one.
              if (await Floatam.FileBridge.DirectoryHasEntry(destination, "NewFile.txt")) {
                // Ask first.
                const overwrite = await Floatam.AppKit.Confirm("NewFile.txt already exists there.", "Overwrite it with an empty file?");
                // Bail out on cancel.
                if (!overwrite) {
                  // Settle neutrally.
                  await tracker.Done("Creation skipped (NewFile.txt already exists)");
                  // Done.
                  return;
                }
              }
              // Write the empty file inside it (the original behavior).
              await Floatam.FileBridge.WriteToDirectory(destination, "NewFile.txt", new Blob([""], { type: "text/plain" }));
              // Done.
              tracker.Done("NewFile.txt created in the chosen folder");
            } else {
              // Download the empty file as the honest fallback.
              Floatam.Utils.DownloadBlob(new Blob([""], { type: "text/plain" }), "NewFile.txt");
              // Done with the note.
              tracker.Done("NewFile.txt downloaded (this browser cannot write folders)");
            }
          } catch (createError) {
            // Surface.
            tracker.Fail("Creation failed: " + createError.message);
          }
        },
        // Batch Regex Renamer: rename every tray file through the pattern -> replacement mapping,
        // with a preview confirmation before any in-place rename happens.
        BatchRegexRenamer: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Read the pattern.
          const pattern = regexPatternInput.value;
          // Read the replacement.
          const replacement = regexReplacementInput.value;
          // Guard the empty pattern.
          if (!pattern) {
            // Explain.
            Floatam.Toasts.Show("Enter a regex pattern first", "Error", "The pattern field sits above the tool grid");
            // Done.
            return;
          }
          // Compile the regex (invalid patterns surface as an honest error, never a crash).
          let renameRegex = null;
          // Try the compile.
          try {
            // Compile it.
            renameRegex = new RegExp(pattern, "g");
          } catch (compileError) {
            // Explain.
            Floatam.Toasts.Show("Invalid regex", "Error", compileError.message);
            // Done.
            return;
          }
          // Compute every rename mapping.
          const mappings = [];
          // Iterate the tray files.
          tray.Files().forEach((file) => {
            // Apply the pattern.
            const nextName = file.name.replace(renameRegex, replacement);
            // Keep the mappings that actually change something.
            if (nextName && nextName !== file.name) {
              // Record it.
              mappings.push({ File: file, Next: nextName });
            }
          });
          // Report an honest no-op.
          if (mappings.length === 0) {
            // Explain.
            output.ShowText("No tray file matches the pattern " + pattern + " -> " + replacement + ". Nothing was renamed.", "RenameReport.txt");
            // Done.
            return;
          }
          // Show the preview and confirm the destructive in-place renames.
          const confirmed = await Floatam.AppKit.Confirm("Rename " + mappings.length + " file(s)?", mappings.slice(0, 12).map((m) => m.File.name + "  ->  " + m.Next).join("\n") + (mappings.length > 12 ? "\n... and " + (mappings.length - 12) + " more" : "") + "\n\nFiles with handles are renamed on disk (no undo).");
          // Bail out on cancel.
          if (!confirmed) {
            // Done.
            return;
          }
          // The report lines.
          const lines = [];
          // Count successes.
          let renamedCount = 0;
          // Iterate the mappings.
          for (const mapping of mappings) {
            // Rename in place when a handle exists.
            const handle = tray.Handles().get(mapping.File);
            // Attempt it.
            try {
              // Rename through the bridge.
              const done = handle ? await Floatam.FileBridge.RenameHandle(handle, mapping.Next) : false;
              // Count and report.
              if (done) {
                // Count.
                renamedCount += 1;
                // Report.
                lines.push("Renamed: " + mapping.File.name + "  ->  " + mapping.Next);
              } else {
                // Report the honest refusal.
                lines.push("Skipped (no handle): " + mapping.File.name + " - dropped files keep their names");
              }
            } catch (renameError) {
              // Report the failure.
              lines.push("Failed: " + mapping.File.name + " - " + renameError.message);
            }
          }
          // Show the report.
          output.ShowText(lines.join("\n"), "RenameReport.txt");
          // Confirm.
          Floatam.Toasts.Show("Renamed " + renamedCount + " of " + mappings.length + " file(s)", renamedCount > 0 ? "Success" : "Error");
        },
        // Secure File Shredder: overwrite every handle-backed tray file with cryptographically
        // random bytes, then delete it. Honest limit: on flash storage (SSD, USB sticks, SD
        // cards) wear-leveling can keep remnants - the tool says so before starting.
        SecureShredder: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // Only handle-backed files can really be shredded.
          const shreddable = tray.Files().filter((file) => tray.Handles().get(file));
          // Explain the browser limit.
          if (shreddable.length === 0) {
            // Explain.
            output.ShowText("No shreddable files: the browser can only overwrite files dropped from your file manager (they keep their handles). Picked files live in a sandbox copy.", "ShredReport.txt");
            // Done.
            return;
          }
          // Confirm with the honest flash-storage caveat.
          const confirmed = await Floatam.AppKit.Confirm("Shred " + shreddable.length + " file(s) permanently?", "Each file is overwritten with random bytes and then deleted - there is no undo. Note: on SSDs and other flash storage, wear-leveling can still keep remnants; only physical destruction is absolute.");
          // Bail out on cancel.
          if (!confirmed) {
            // Done.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Shredding...");
          // The report lines.
          const lines = [];
          // Count shredded files.
          let shreddedCount = 0;
          // The shredded files (dropped from the tray at the end).
          const trulyShredded = [];
          // Iterate.
          for (let i = 0; i < shreddable.length; i++) {
            // The file.
            const file = shreddable[i];
            // Update the progress.
            tracker.Update(i / shreddable.length);
            // Wrap the per-file work.
            try {
              // The handle.
              const handle = tray.Handles().get(file);
              // Read the payload (the size drives the overwrite).
              const buffer = await Floatam.FileBridge.ReadBuffer(file);
              // The same length of fresh random bytes (crypto.getRandomValues is the CSPRNG).
              const randomBytes = new Uint8Array(buffer.byteLength);
              // Fill the whole array (the API caps single calls at 64 KiB, so chunk it).
              for (let offset = 0; offset < randomBytes.length; offset += 65536) {
                // Fill this chunk.
                crypto.getRandomValues(randomBytes.subarray(offset, Math.min(offset + 65536, randomBytes.length)));
              }
              // Overwrite the file content in place.
              await Floatam.FileBridge.WriteInPlace(handle, new Blob([randomBytes], { type: "application/octet-stream" }));
              // Delete the now-overwritten file.
              const deleted = await Floatam.FileBridge.DeleteHandle(handle);
              // Count and report.
              if (deleted) {
                // Count.
                shreddedCount += 1;
                // Remember it.
                trulyShredded.push(file);
                // Report.
                lines.push("Shredded: " + file.name + " (" + Floatam.Utils.FormatBytes(buffer.byteLength) + " overwritten with random bytes, then deleted)");
              } else {
                // Report the refusal (the random payload stays - no delete happened).
                lines.push("Overwritten but not deleted: " + file.name + " (the browser declined the delete permission)");
              }
            } catch (shredError) {
              // Report the failure.
              lines.push("Failed: " + file.name + " - " + shredError.message);
            }
          }
          // Show the report.
          output.ShowText(lines.join("\n"), "ShredReport.txt");
          // Drop the shredded files from the tray.
          if (trulyShredded.length > 0) {
            // The survivors.
            const remaining = tray.Files().filter((file) => trulyShredded.indexOf(file) === -1);
            // Their handles.
            const remainingHandles = remaining.map((file) => tray.Handles().get(file)).filter(Boolean);
            // Reload the tray.
            tray.SetFiles(remaining, remainingHandles);
          }
          // Done.
          await tracker.Done("Shredded " + shreddedCount + " of " + shreddable.length + " file(s)");
        },
        // Duplicate File Finder: walk a chosen folder tree, hash every file by content and group
        // the identical ones (SHA-256, not file names).
        DuplicateFinder: async () => {
          // The folder picker needs the File System Access API.
          if (!Floatam.FileBridge.HasFsa()) {
            // Explain the limit.
            Floatam.Toasts.Show("Folder scanning needs a Chromium browser", "Error", "The File System Access API is required to walk a folder");
            // Done.
            return;
          }
          // Pick the folder.
          const root = await Floatam.FileBridge.PickDirectoryHandle();
          // Guard the cancel.
          if (!root) {
            // Done.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Scanning " + root.name + "...");
          // The collected entries (path + size + handle).
          const entries = [];
          // The walk cap (a runaway walk never freezes the tab).
          const maxEntries = 20000;
          // Walk the tree recursively (depth-first, guarded).
          async function Walk(dirHandle, prefix, depth) {
            // Depth and count guards.
            if (depth > 12 || entries.length >= maxEntries) {
              // Stop descending.
              return;
            }
            // Iterate the directory (the async iterator is the FSA contract).
            for await (const [name, handle] of dirHandle.entries()) {
              // Stop when the cap is hit.
              if (entries.length >= maxEntries) {
                // Stop.
                return;
              }
              // The full path.
              const path = prefix ? prefix + "/" + name : name;
              // Branch on the kind.
              if (handle.kind === "file") {
                // Read the size cheaply first.
                const file = await handle.getFile();
                // Record it.
                entries.push({ Path: path, Size: file.size, Handle: handle });
              } else {
                // Recurse.
                await Walk(handle, path, depth + 1);
              }
            }
          }
          // Wrap the walk.
          try {
            // Walk it.
            await Walk(root, "", 0);
          } catch (walkError) {
            // Report and stop.
            await tracker.Fail("The scan failed: " + walkError.message);
            // Done.
            return;
          }
          // The hash map (hash -> paths).
          const byHash = new Map();
          // The report lines.
          const lines = [];
          // Count the hashed files.
          let hashedCount = 0;
          // Hash every file (progress by index).
          for (let i = 0; i < entries.length; i++) {
            // Update the progress.
            tracker.Update(i / Math.max(1, entries.length));
            // The entry.
            const entry = entries[i];
            // Skip files too large to hash honestly (the browser would buffer them whole).
            if (entry.Size > 512 * 1024 * 1024) {
              // Note the skip.
              lines.push("Skipped (too large to hash in the browser): " + entry.Path);
              // Next.
              continue;
            }
            // Wrap the per-file hash.
            try {
              // Read the file.
              const file = await entry.Handle.getFile();
              // The bytes.
              const buffer = await file.arrayBuffer();
              // The SHA-256 digest.
              const digest = await crypto.subtle.digest("SHA-256", buffer);
              // The hex string.
              const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
              // Group it.
              if (!byHash.has(hex)) {
                // Start the group.
                byHash.set(hex, []);
              }
              // Append.
              byHash.get(hex).push(entry.Path + " (" + Floatam.Utils.FormatBytes(entry.Size) + ")");
              // Count.
              hashedCount += 1;
            } catch (hashError) {
              // Note the failure.
              lines.push("Failed to hash: " + entry.Path + " - " + hashError.message);
            }
          }
          // The duplicate groups.
          const duplicateGroups = Array.from(byHash.entries()).filter((pair) => pair[1].length > 1);
          // Count the wasted copies.
          let wastedCount = 0;
          // Sum them.
          duplicateGroups.forEach((pair) => {
            // The wasted copies.
            wastedCount += (pair[1].length - 1);
          });
          // The header.
          lines.unshift("Scanned " + root.name + ": " + entries.length + " files, " + hashedCount + " hashed, " + duplicateGroups.length + " duplicate group(s), " + wastedCount + " redundant cop(ies).");
          // Report each group.
          duplicateGroups.forEach((pair, index) => {
            // The group header.
            lines.push("");
            // Announce the group.
            lines.push("Duplicate group " + (index + 1) + " (SHA-256 " + pair[0].slice(0, 16) + "...):");
            // Every member.
            pair[1].forEach((path) => lines.push("  " + path));
          });
          // The honest empty case.
          if (duplicateGroups.length === 0) {
            // Say so.
            lines.push("");
            // The result.
            lines.push("No duplicates found - every file's content is unique.");
          }
          // Show the report.
          output.ShowText(lines.join("\n"), "DuplicateReport.txt");
          // Done.
          await tracker.Done(duplicateGroups.length + " duplicate group(s) found");
        },
        // Folder Tree Exporter: render the chosen folder as an indented ASCII tree with sizes.
        FolderTreeExporter: async () => {
          // The folder picker needs the FSA API.
          if (!Floatam.FileBridge.HasFsa()) {
            // Explain.
            Floatam.Toasts.Show("Folder export needs a Chromium browser", "Error", "The File System Access API is required to read a folder");
            // Done.
            return;
          }
          // Pick the folder.
          const root = await Floatam.FileBridge.PickDirectoryHandle();
          // Guard the cancel.
          if (!root) {
            // Done.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Mapping " + root.name + "...");
          // The tree lines.
          const lines = [root.name + "/"];
          // The counters.
          let fileCount = 0;
          // The folder count.
          let folderCount = 0;
          // The entry cap.
          const maxEntries = 20000;
          // Walk and render.
          async function Walk(dirHandle, prefix, depth) {
            // Depth and count guards.
            if (depth > 10 || fileCount + folderCount >= maxEntries) {
              // Stop.
              return;
            }
            // Collect the children first (a sorted listing).
            const children = [];
            // Iterate.
            for await (const [name, handle] of dirHandle.entries()) {
              // Collect.
              children.push({ Name: name, Handle: handle });
              // Stop at the cap.
              if (children.length >= 500) {
                // Stop.
                break;
              }
            }
            // Sort folders first, then names.
            children.sort((a, b) => (a.Handle.kind === b.Handle.kind ? a.Name.localeCompare(b.Name) : (a.Handle.kind === "directory" ? -1 : 1)));
            // Render each child.
            for (let i = 0; i < children.length; i++) {
              // The child.
              const child = children[i];
              // The connector.
              const connector = i === children.length - 1 ? "\u2514\u2500\u2500 " : "\u251C\u2500\u2500 ";
              // Branch on the kind.
              if (child.Handle.kind === "directory") {
                // Count it.
                folderCount += 1;
                // Render the folder line.
                lines.push(prefix + connector + child.Name + "/");
                // Recurse.
                await Walk(child.Handle, prefix + (i === children.length - 1 ? "    " : "\u2502   "), depth + 1);
              } else {
                // Count it.
                fileCount += 1;
                // The size.
                let sizeLabel = "";
                // Read the size.
                try {
                  // The file.
                  const file = await child.Handle.getFile();
                  // The label.
                  sizeLabel = "  (" + Floatam.Utils.FormatBytes(file.size) + ")";
                } catch (sizeError) {
                  // Unreadable sizes render without a label.
                  sizeLabel = "";
                }
                // Render the file line.
                lines.push(prefix + connector + child.Name + sizeLabel);
              }
            }
          }
          // Wrap the walk.
          try {
            // Walk it.
            await Walk(root, "", 0);
            // The summary footer.
            lines.push("");
            // The counts.
            lines.push(fileCount + " file(s), " + folderCount + " subfolder(s)");
            // Show the tree.
            output.ShowText(lines.join("\n"), root.name + "-Tree.txt");
            // Done.
            await tracker.Done(fileCount + " file(s), " + folderCount + " subfolder(s)");
          } catch (treeError) {
            // Report.
            await tracker.Fail("The export failed: " + treeError.message);
          }
        },
        // Batch Metadata Modifier: set the creation, modification and access timestamps of every
        // handle-backed tray file. The browser sandbox cannot touch timestamps - the desktop
        // bridge can (fs.utimes), so the tool is desktop-only and says so on the web.
        BatchMetadataModifier: async () => {
          // Guard.
          if (!RequireFiles()) {
            // Stop.
            return;
          }
          // The desktop bridge with the timestamp channel is required.
          if (!window.FloatamBridge || typeof window.FloatamBridge.SetTimestamps !== "function") {
            // Explain the honest limit.
            output.ShowText("Timestamps need the desktop build: the browser sandbox exposes no API that changes a file's creation, modification or access times. Run Floatam as the desktop app, drop the files and run this tool there.", "TimestampReport.txt");
            // Toast it too.
            Floatam.Toasts.Show("Desktop build only", "Info", "The browser cannot change file timestamps");
            // Done.
            return;
          }
          // Parse the chosen timestamp.
          const parsed = metadataInput.value ? new Date(metadataInput.value) : null;
          // Guard an invalid date.
          if (!parsed || isNaN(parsed.getTime())) {
            // Explain.
            Floatam.Toasts.Show("Pick a timestamp first", "Error", "The date field sits above the tool grid");
            // Done.
            return;
          }
          // The epoch seconds.
          const epochSeconds = Math.floor(parsed.getTime() / 1000);
          // Confirm the destructive in-place change.
          const handleFiles = tray.Files().filter((file) => tray.Handles().get(file));
          // The confirmation.
          const confirmed = await Floatam.AppKit.Confirm("Set timestamps on " + handleFiles.length + " file(s)?", "Modified and accessed both become " + parsed.toLocaleString() + " on the real files (no undo; the creation time is OS-protected and untouched). Files without handles are skipped.");
          // Bail out.
          if (!confirmed) {
            // Done.
            return;
          }
          // The report lines.
          const lines = [];
          // Count successes.
          let appliedCount = 0;
          // Iterate the handle-backed files.
          for (const file of handleFiles) {
            // Resolve the on-disk path through the bridge.
            const path = window.FloatamBridge.GetPathForFile(file);
            // Skip when unresolvable.
            if (!path) {
              // Report.
              lines.push("Skipped (no on-disk path): " + file.name);
              // Next.
              continue;
            }
            // Apply through the bridge.
            try {
              // Call it.
              const result = await window.FloatamBridge.SetTimestamps(path, epochSeconds);
              // Report.
              if (result && result.Ok) {
                // Count.
                appliedCount += 1;
                // Report the exact scope the bridge set (creation is OS-protected).
                lines.push("Stamped: " + file.name + " -> " + parsed.toLocaleString() + " (" + (result.Fields || "modified + accessed") + ")");
              } else {
                // The refusal.
                lines.push("Refused: " + file.name + " - " + (result && result.Error ? result.Error : "the OS declined the change"));
              }
            } catch (stampError) {
              // The failure.
              lines.push("Failed: " + file.name + " - " + stampError.message);
            }
          }
          // Show the report.
          output.ShowText(lines.join("\n"), "TimestampReport.txt");
          // Confirm.
          Floatam.Toasts.Show("Stamped " + appliedCount + " of " + handleFiles.length + " file(s)", appliedCount > 0 ? "Success" : "Error");
        },
        // File Hash Comparator: pick two files, hash both, compare them honestly.
        FileHashComparator: async () => {
          // Pick the two files.
          const picked = await Floatam.FileBridge.PickFiles("", true);
          // Guard the count.
          if (picked.length < 2) {
            // Explain.
            Floatam.Toasts.Show("Pick exactly two files", "Error", "The comparator needs both files in one pick");
            // Done.
            return;
          }
          // Use only the first two.
          const pair = picked.slice(0, 2);
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Hashing the pair...");
          // The hashes.
          const hashes = [];
          // The sizes.
          const sizes = [];
          // Hash each file.
          for (let i = 0; i < pair.length; i++) {
            // Progress.
            tracker.Update(i / 2);
            // Read the bytes.
            const buffer = await Floatam.FileBridge.ReadBuffer(pair[i]);
            // Record the size.
            sizes.push(buffer.byteLength);
            // The digest.
            const digest = await crypto.subtle.digest("SHA-256", buffer);
            // The hex.
            hashes.push(Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join(""));
          }
          // The verdict.
          const identical = hashes[0] === hashes[1] && sizes[0] === sizes[1];
          // The report.
          const lines = [
            "File A: " + pair[0].name + " (" + Floatam.Utils.FormatBytes(sizes[0]) + ")",
            "  SHA-256: " + hashes[0],
            "File B: " + pair[1].name + " (" + Floatam.Utils.FormatBytes(sizes[1]) + ")",
            "  SHA-256: " + hashes[1],
            "",
            identical ? "VERDICT: IDENTICAL - same content, byte for byte." : "VERDICT: DIFFERENT - the contents do not match."
          ];
          // Show it.
          output.ShowText(lines.join("\n"), "HashComparison.txt");
          // Done.
          await tracker.Done(identical ? "The files are identical" : "The files differ");
        },
        // Search Text in Folder: walk a chosen folder tree and find every text file containing
        // the query string, with line numbers and a capped result set.
        DirectoryTextSearch: async () => {
          // The FSA API is required.
          if (!Floatam.FileBridge.HasFsa()) {
            // Explain.
            Floatam.Toasts.Show("Folder search needs a Chromium browser", "Error", "The File System Access API is required to walk a folder");
            // Done.
            return;
          }
          // The query.
          const query = searchQueryInput.value;
          // Guard the empty query.
          if (!query) {
            // Explain.
            Floatam.Toasts.Show("Enter the text to find first", "Error", "The search field sits above the tool grid");
            // Done.
            return;
          }
          // Pick the folder.
          const root = await Floatam.FileBridge.PickDirectoryHandle();
          // Guard the cancel.
          if (!root) {
            // Done.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Searching " + root.name + "...");
          // The text-like extensions worth scanning.
          const textExtensions = ["txt", "md", "json", "js", "ts", "css", "html", "htm", "xml", "yml", "yaml", "csv", "tsv", "ini", "cfg", "conf", "log", "py", "java", "c", "cpp", "h", "cs", "go", "rs", "rb", "php", "sh", "bat", "ps1", "sql", "toml"];
          // The match lines.
          const lines = [];
          // The match cap.
          const maxMatches = 500;
          // The scanned count.
          let scannedCount = 0;
          // The files with matches.
          let fileHitCount = 0;
          // The needle (case handling).
          const needle = searchCaseInput.checked ? query : query.toLowerCase();
          // Walk and scan.
          async function SearchWalk(dirHandle, prefix, depth) {
            // Guards.
            if (depth > 12 || lines.length >= maxMatches) {
              // Stop.
              return;
            }
            // Iterate.
            for await (const [name, handle] of dirHandle.entries()) {
              // The result cap.
              if (lines.length >= maxMatches) {
                // Stop.
                return;
              }
              // The path.
              const path = prefix ? prefix + "/" + name : name;
              // Branch.
              if (handle.kind === "directory") {
                // Recurse.
                await SearchWalk(handle, path, depth + 1);
              } else {
                // Only text-like extensions.
                const extension = name.includes(".") ? name.split(".").pop().toLowerCase() : "";
                // Skip the rest.
                if (textExtensions.indexOf(extension) === -1) {
                  // Skip.
                  continue;
                }
                // Skip huge files honestly.
                try {
                  // The file.
                  const file = await handle.getFile();
                  // The size cap.
                  if (file.size > 16 * 1024 * 1024) {
                    // Skip.
                    continue;
                  }
                  // Read it.
                  const text = await file.text();
                  // Count.
                  scannedCount += 1;
                  // Search line by line.
                  const foundHere = [];
                  // Iterate the lines.
                  text.split("\n").forEach((line, index) => {
                    // The haystack.
                    const haystack = searchCaseInput.checked ? line : line.toLowerCase();
                    // Match?
                    if (haystack.indexOf(needle) !== -1) {
                      // Record it (bounded per file).
                      if (foundHere.length < 20) {
                        // Record.
                        foundHere.push({ Line: index + 1, Text: line.trim().slice(0, 200) });
                      }
                    }
                  });
                  // Report the hits.
                  if (foundHere.length > 0) {
                    // Count the file.
                    fileHitCount += 1;
                    // The file header.
                    lines.push(path + ":");
                    // Every hit.
                    foundHere.forEach((hit) => lines.push("  line " + hit.Line + ": " + hit.Text));
                    // A blank separator.
                    lines.push("");
                  }
                } catch (readError) {
                  // Unreadable files are skipped silently (permissions, binary masquerades).
                }
              }
            }
          }
          // Wrap the walk.
          try {
            // Run it.
            await SearchWalk(root, "", 0);
            // The header.
            lines.unshift("Searched " + scannedCount + " text file(s) in " + root.name + " for \"" + query + "\" (" + (searchCaseInput.checked ? "case-sensitive" : "case-insensitive") + ") - " + fileHitCount + " file(s) matched.");
            // The honest empty case.
            if (fileHitCount === 0) {
              // Say so.
              lines.push("No matches found.");
            }
            // The cap note.
            if (lines.length >= maxMatches) {
              // Note it.
              lines.push("(result list capped at " + maxMatches + " lines - narrow the query or search a subfolder)");
            }
            // Show.
            output.ShowText(lines.join("\n"), "FolderSearchResults.txt");
            // Done.
            await tracker.Done(fileHitCount + " file(s) matched");
          } catch (searchError) {
            // Report.
            await tracker.Fail("The search failed: " + searchError.message);
          }
        }
      };
      // Build the tool grid.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => {
        // Dispatch.
        handlers[toolDef.Id]();
      });
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Pick files (handles preferred).
          { Label: "Pick Files…", Icon: "Upload", Action: async () => {
            // Prefer the File System Access picker for real file work when the browser has it: a
            // CANCEL there resolves empty and must never spawn a second, different file dialog
            // (the old fallback-on-empty used to open a second picker after every cancel).
            if (Floatam.FileBridge.HasFsa()) {
              // The handles.
              const handles = await Floatam.FileBridge.PickFileHandles("", true);
              // Load when chosen.
              if (handles.length > 0) {
                // Read the file objects.
                const picked = [];
                // Iterate.
                for (const handle of handles) {
                  // Get the file.
                  picked.push(await handle.getFile());
                }
                // Into the tray with the handles.
                tray.SetFiles(picked, handles);
              }
              // An empty result is a cancel: done, no second dialog.
              return;
            }
            // The basic input path everywhere else.
            const plainPicked = await Floatam.FileBridge.PickFiles("", true);
            // Load when chosen.
            if (plainPicked.length > 0) {
              // Into the tray.
              tray.SetFiles(plainPicked, []);
            }
          } },
          // A separator.
          { Kind: "Separator" },
          // Clear the tray.
          { Label: "Clear Tray", Icon: "Trash", Action: () => tray.SetFiles([], []) },
          // Forget the remembered folders.
          { Label: "Forget Favorite Folders", Icon: "Link", Action: async () => {
            // Forget every slot.
            for (const slotName of FavoriteSlots) {
              // Remove it.
              await Floatam.FileBridge.ForgetDirectory(slotName);
            }
            // Refresh the hints.
            RefreshFavoriteHints();
            // Confirm.
            Floatam.Toasts.Show("Favorite folders cleared", "Success");
          } }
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
        if (payload.AppId !== "FileOps") {
          // Skip.
          return;
        }
        // Into the tray.
        tray.SetFiles(payload.Files, payload.Handles || []);
      });
      // Refresh the favorite hints once built.
      RefreshFavoriteHints();
    },
    // Release the delivery listener when the window closes (a leaked listener kept mutating a
    // dead tray and could pop phantom confirm dialogs from later deliveries).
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
