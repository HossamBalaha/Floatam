// FileBridge.js — the browser file-system layer every tool runs on.
// Strategy: the modern File System Access API gives REAL in-place work (open, edit, rename, move, delete,
// write into folders) on Chromium and Edge; the universal <input type="file"> + drag-and-drop path works
// everywhere else (including file:// double-click use) with download-based output; the Electron desktop
// shell additionally exposes window.FloatamBridge for native editor launches. Every capability is probed,
// never assumed, so tools gate themselves honestly.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Bridge = {};

  // Report whether the File System Access API is available in this browser.
  Bridge.HasFsa = function () {
    // The picker entry points are the reliable signal.
    return typeof window.showOpenFilePicker === "function";
  };

  // Report whether the desktop bridge (Electron) is available.
  Bridge.HasDesktopBridge = function () {
    // The preload script exposes exactly this object.
    return Boolean(window.FloatamBridge && window.FloatamBridge.LaunchEditor);
  };

  // Report whether the companion bridge (the non-Chromium in-place path) is connected.
  Bridge.HasCompanion = function () {
    // The companion module reports its own session state.
    return Boolean(window.Floatam.Companion && window.Floatam.Companion.IsConnected());
  };

  // Pick files through a temporary input element (universal: works from file://, in every browser).
  Bridge.PickFiles = function (acceptList, multiple) {
    // Return a promise so callers can await the choice.
    return new Promise((resolve) => {
      // Create the hidden input.
      const input = document.createElement("input");
      // Make it a file input.
      input.type = "file";
      // Apply the accept filter when one was provided.
      if (acceptList) {
        // Set the accept attribute.
        input.setAttribute("accept", acceptList);
      }
      // Allow multiple files when requested.
      if (multiple) {
        // Enable the multiple attribute.
        input.setAttribute("multiple", "multiple");
      }
      // Mark the input for test tooling and styling.
      input.className = "HiddenFileInput";
      // Track whether the promise has already settled.
      let settled = false;
      // The blur-marker listener (dropped on settle).
      let onBlurMarker = null;
      // Resolve exactly once.
      const settle = (files) => {
        // Only the first settlement counts.
        if (settled) {
          // Ignore the rest.
          return;
        }
        // Mark it.
        settled = true;
        // Drop the focus backstop listener.
        window.removeEventListener("focus", onFocusBackstop);
        // Drop the blur marker listener too.
        if (onBlurMarker) {
          // Remove it.
          window.removeEventListener("blur", onBlurMarker);
        }
        // Detach the input.
        input.remove();
        // Resolve with the files.
        resolve(files);
      };
      // Resolve on a real choice.
      input.addEventListener("change", () => {
        // Collect the chosen files.
        const picked = Array.from(input.files || []);
        // Settle with them.
        settle(picked);
      });
      // Also resolve empty when the user cancels through the cancel event (Chromium and Safari).
      input.addEventListener("cancel", () => {
        // Settle empty.
        settle([]);
      });
      // The Firefox fallback: browsers that never fire cancel resolve empty on the next window
      // focus with nothing picked (a dismissed file dialog always returns focus to the page).
      // The backstop is BLUR-GATED: a plain focus event (never having left the page) used to
      // settle the promise on any window focus — detaching the input mid-pick.
      let blurredWhileOpen = false;
      // The blur marker (assigned after declaration so settle can drop it).
      onBlurMarker = () => {
        // Remember the page lost focus while the picker is open.
        blurredWhileOpen = true;
      };
      // The focus backstop.
      const onFocusBackstop = () => {
        // Only a real return from outside the page can end the picker.
        if (!blurredWhileOpen) {
          // The page never lost focus: not a dismissed dialog.
          return;
        }
        // Wait one tick so a pending change event lands first.
        setTimeout(() => {
          // Resolve empty only when nothing was chosen.
          if (!settled && (input.files || []).length === 0) {
            // Settle empty.
            settle([]);
          }
        }, 300);
      };
      // Arm the markers.
      window.addEventListener("focus", onFocusBackstop);
      window.addEventListener("blur", onBlurMarker);
      // Attach the input so Firefox accepts the click.
      document.body.appendChild(input);
      // Open the picker.
      input.click();
    });
  };

  // Pick files as writable handles through the File System Access API; resolves [] when unsupported or cancelled.
  Bridge.PickFileHandles = async function (acceptList, multiple) {
    // Bail out to nothing when the API is unavailable.
    if (!Bridge.HasFsa()) {
      // Signal the unsupported path with an empty list.
      return [];
    }
    // Build the picker options.
    const pickerOptions = { multiple: Boolean(multiple), excludeAcceptAllOption: false };
    // Attach the accept descriptions when provided AND purely extension-shaped (a MIME token
    // funneled through the extension bucket used to make Chromium throw a silent TypeError,
    // which the catch swallowed into a fake "no files" — a MIME filter now just drops the
    // filter so every file stays pickable).
    if (acceptList) {
      // Split the raw list.
      const tokens = acceptList.split(",").map((item) => item.trim()).filter(Boolean);
      // Keep only extension-shaped tokens (with or without the leading dot).
      const extensions = tokens.filter((token) => token.indexOf("/") === -1).map((token) => (token[0] === "." ? token : "." + token));
      // Attach the types block only when every token was an extension.
      if (extensions.length > 0 && extensions.length === tokens.length) {
        // The inert bucket key keeps the matching purely extension-based.
        pickerOptions.types = [{ description: "Accepted files", accept: { "application/x-floatam-extension-filter": extensions } }];
      }
    }
    // Wrap the picker call; a user cancel throws AbortError and must resolve empty.
    try {
      // Open the picker.
      const handles = await window.showOpenFilePicker(pickerOptions);
      // Return the handle list.
      return handles;
    } catch (pickerError) {
      // Cancellation and permission refusal both resolve empty.
      return [];
    }
  };

  // Pick a directory handle through the File System Access API; resolves null when unsupported or cancelled.
  Bridge.PickDirectoryHandle = async function () {
    // Bail out when the API is unavailable.
    if (!Bridge.HasFsa()) {
      // Signal the unsupported path.
      return null;
    }
    // Wrap the picker call.
    try {
      // Open the directory picker in read-write mode so writes work immediately after.
      return await window.showDirectoryPicker({ mode: "readwrite" });
    } catch (pickerError) {
      // Cancellation resolves null.
      return null;
    }
  };

  // Verify a handle still grants the requested permission, requesting it when needed.
  Bridge.VerifyPermission = async function (handle, readWrite) {
    // Guard against missing handles.
    if (!handle) {
      // No handle means no permission.
      return false;
    }
    // Query the current state without prompting.
    const options = { mode: readWrite ? "readwrite" : "read" };
    // Ask for the state first.
    if ((await handle.queryPermission(options)) === "granted") {
      // Already granted.
      return true;
    }
    // Prompt the user for the missing permission.
    if ((await handle.requestPermission(options)) === "granted") {
      // The user granted it.
      return true;
    }
    // Denied.
    return false;
  };

  // Extract a file handle from a drag-and-drop DataTransfer item when the browser supports it.
  Bridge.HandleFromDrop = async function (dataTransferItem) {
    // Guard the entry point.
    if (!dataTransferItem || typeof dataTransferItem.getAsFileSystemHandle !== "function") {
      // Unsupported drops carry no handle.
      return null;
    }
    // Wrap the extraction; failures resolve null.
    try {
      // Ask the item for its handle.
      const handle = await dataTransferItem.getAsFileSystemHandle();
      // Return it only when it is a file handle.
      return (handle && handle.kind === "file") ? handle : null;
    } catch (dropError) {
      // Malformed drops resolve null.
      return null;
    }
  };

  // Read a file handle or File to text.
  Bridge.ReadText = async function (source) {
    // Files read directly.
    if (source instanceof Blob) {
      // Delegate to the shared reader.
      return window.Floatam.Utils.ReadAsText(source);
    }
    // Handles read through getFile().
    const file = await source.getFile();
    // Read the underlying file.
    return window.Floatam.Utils.ReadAsText(file);
  };

  // Read a file handle or File to an ArrayBuffer.
  Bridge.ReadBuffer = async function (source) {
    // Files read directly.
    if (source instanceof Blob) {
      // Delegate to the shared reader.
      return window.Floatam.Utils.ReadAsArrayBuffer(source);
    }
    // Handles read through getFile().
    const file = await source.getFile();
    // Read the underlying file.
    return window.Floatam.Utils.ReadAsArrayBuffer(file);
  };

  // Write a blob back into an existing file handle in place (the real in-place edit).
  Bridge.WriteInPlace = async function (fileHandle, blob) {
    // Refuse to write without a handle.
    if (!fileHandle || !fileHandle.createWritable) {
      // Signal the unsupported path.
      return false;
    }
    // Wrap the stream lifecycle so a mid-write failure closes the stream instead of leaking it.
    let writable = null;
    try {
      // Create the writable stream (a full overwrite: the payload is the whole file).
      writable = await fileHandle.createWritable({ keepExistingData: false });
      // Write the payload.
      await writable.write(blob);
      // Close the stream to commit.
      await writable.close();
      // Report success.
      return true;
    } catch (writeError) {
      // Close the stream defensively so it never stays half-open.
      try {
        // Abort it.
        if (writable && writable.abort) {
          // Abort the stream.
          await writable.abort();
        }
      } catch (abortError) {
        // The abort failure is irrelevant here.
      }
      // Surface the failure to the caller.
      throw writeError;
    }
  };

  // Write a blob under a name into a directory handle.
  Bridge.WriteToDirectory = async function (directoryHandle, name, blob) {
    // Refuse without the directory.
    if (!directoryHandle) {
      // Signal the unsupported path.
      return false;
    }
    // Create (or open) the target file handle inside the directory.
    const targetHandle = await directoryHandle.getFileHandle(window.Floatam.Utils.SanitizeFileName(name), { create: true });
    // Delegate to the in-place writer.
    return Bridge.WriteInPlace(targetHandle, blob);
  };

  // Rename a file handle in place through handle.move when the browser supports it.
  Bridge.RenameHandle = async function (fileHandle, newName) {
    // Refuse without a handle or the move capability.
    if (!fileHandle || typeof fileHandle.move !== "function") {
      // Signal the unsupported path.
      return false;
    }
    // Perform the rename (guarded so a refusal becomes a false, never an unhandled rejection).
    try {
      // Rename it.
      await fileHandle.move(window.Floatam.Utils.SanitizeFileName(newName));
      // Record the change in the local audit log (best-effort, never blocking the result).
      if (window.Floatam.Audit && fileHandle.name) {
        // Record it.
        window.Floatam.Audit.RecordRename(fileHandle.name, window.Floatam.Utils.SanitizeFileName(newName));
      }
      // Report success.
      return true;
    } catch (renameError) {
      // Report the failure through the boolean contract.
      return false;
    }
  };

  // Delete a file handle in place through handle.remove when the browser supports it.
  Bridge.DeleteHandle = async function (fileHandle) {
    // Refuse without a handle or the remove capability.
    if (!fileHandle || typeof fileHandle.remove !== "function") {
      // Signal the unsupported path.
      return false;
    }
    // Perform the deletion (guarded so a refusal becomes a false, never an unhandled rejection).
    try {
      // Delete it.
      await fileHandle.remove();
      // Record the deletion in the local audit log (best-effort, never blocking the result).
      if (window.Floatam.Audit && fileHandle.name) {
        // Record it.
        window.Floatam.Audit.RecordDelete(fileHandle.name);
      }
      // Report success.
      return true;
    } catch (deleteError) {
      // Report the failure through the boolean contract.
      return false;
    }
  };

  // Report whether a directory handle already holds an entry with the given name (the
  // create-empty-file flow probes it so it never silently overwrites an existing file).
  Bridge.DirectoryHasEntry = async function (directoryHandle, name) {
    // Guard the handle.
    if (!directoryHandle || !directoryHandle.getFileHandle) {
      // Nothing to probe.
      return false;
    }
    // Probe without creating (a missing entry throws).
    try {
      // The probe (no create).
      await directoryHandle.getFileHandle(name);
      // It exists.
      return true;
    } catch (probeError) {
      // A missing entry (or a same-named directory) resolves false.
      return false;
    }
  };

  // Save a blob: prefer the native save picker, fall back to a plain download.
  Bridge.SaveBlob = async function (blob, suggestedName) {
    // THE COMPANION TIER (Firefox / Safari in-place saves): when the FSA picker is absent but
    // the local companion is connected, the save writes into the companion workspace for real.
    if (!Bridge.HasFsa() && Bridge.HasCompanion()) {
      // Guard the companion write.
      try {
        // The bytes.
        const bytes = new Uint8Array(await blob.arrayBuffer());
        // The safe name (the workspace rules sanitize it again server-side).
        const safeName = window.Floatam.Utils.SanitizeFileName(suggestedName);
        // Write through the loopback bridge.
        const verdict = await window.Floatam.Companion.Write(safeName, bytes);
        // Report the in-place landing.
        return { Saved: verdict.Saved, Via: "Companion", Name: verdict.Name };
      } catch (companionError) {
        // A failed companion write falls back to the download (the output is never lost).
        window.Floatam.Utils.DownloadBlob(blob, suggestedName);
        // Report the fallback.
        return { Saved: true, Via: "Download (the companion write failed: " + companionError.message + ")", Name: suggestedName };
      }
    }
    // Try the native save picker when the API exists.
    if (Bridge.HasFsa()) {
      // Open the picker FIRST, so a picker that never opened (a real failure before any
      // destination was chosen) can honestly fall back to a download instead of losing the
      // user's output outright.
      let handle = null;
      // The picker phase.
      try {
        // Open the save picker with the suggested name.
        handle = await window.showSaveFilePicker({ suggestedName: window.Floatam.Utils.SanitizeFileName(suggestedName) });
      } catch (pickerError) {
        // A user cancel aborts the save entirely (no surprise downloads).
        if (pickerError && pickerError.name === "AbortError") {
          // Report the cancel.
          return { Saved: false, Via: "Cancelled", Name: suggestedName };
        }
        // The picker itself failed before any destination was chosen: fall back to the
        // download so the output is not silently lost.
        window.Floatam.Utils.DownloadBlob(blob, suggestedName);
        // Report the fallback landing.
        return { Saved: true, Via: "Download", Name: suggestedName };
      }
      // The write phase: a failure AFTER the user already chose a destination is a failure —
      // never a surprise duplicate download (the picked file stays unwritten and reported).
      try {
        // Write through the in-place writer.
        await Bridge.WriteInPlace(handle, blob);
        // Report where the file landed.
        return { Saved: true, Via: "Picker", Name: handle.name };
      } catch (writeError) {
        // Surface the write failure honestly.
        return { Saved: false, Via: "Error", Name: suggestedName, Error: writeError.message };
      }
    }
    // Fall back to a plain download (the only path when the picker API is absent).
    window.Floatam.Utils.DownloadBlob(blob, suggestedName);
    // Report the download.
    return { Saved: true, Via: "Download", Name: suggestedName };
  };

  // ---- The remembered-directory store (IndexedDB) -----------------------------------------------
  // Directory handles can be persisted in IndexedDB, which is what makes one-click "Move to Downloads"
  // real in the browser: the user picks each favorite folder once, and the stored handle is reused after
  // a quick permission re-grant on later sessions.

  // Hold the opened database connection.
  let dbConnection = null;

  // Open (or create) the directory-store database.
  function OpenDirectoryStore() {
    // Reuse the existing connection when present.
    if (dbConnection) {
      // Return the live connection.
      return Promise.resolve(dbConnection);
    }
    // Open the database through a promise wrapper.
    return new Promise((resolve, reject) => {
      // Request the database with a stable name and version.
      const request = indexedDB.open("FloatamDirectoryStore", 1);
      // Create the object store on first run.
      request.onupgradeneeded = () => {
        // Create the store keyed by the directory slot name.
        request.result.createObjectStore("Directories", { keyPath: "SlotName" });
      };
      // Resolve with the connection on success.
      request.onsuccess = () => {
        // Cache the connection.
        dbConnection = request.result;
        // Resolve.
        resolve(dbConnection);
      };
      // Reject on failure.
      request.onerror = () => reject(request.error || new Error("IndexedDB open failed"));
    });
  }

  // Remember a directory handle under a slot name ("Downloads", "Desktop", "Documents" or a custom label).
  Bridge.RememberDirectory = async function (slotName, directoryHandle) {
    // Guard the inputs.
    if (!slotName || !directoryHandle) {
      // Refuse empty slots.
      return false;
    }
    // Wrap the whole flow so a blocked IndexedDB never crashes the caller.
    try {
      // Open the store.
      const db = await OpenDirectoryStore();
      // Start a read-write transaction.
      const tx = db.transaction("Directories", "readwrite");
      // Put the record (structured-cloneable handles store fine).
      tx.objectStore("Directories").put({ SlotName: slotName, Handle: directoryHandle });
      // Await the transaction completion through a promise.
      await new Promise((resolve, reject) => {
        // Resolve on commit.
        tx.oncomplete = resolve;
        // Reject on abort.
        tx.onerror = () => reject(tx.error || new Error("Transaction failed"));
      });
      // Report success.
      return true;
    } catch (storeError) {
      // Report failure; the caller falls back to per-use picking.
      return false;
    }
  };

  // Fetch a remembered directory handle; null when the slot is empty or storage is blocked.
  Bridge.GetRememberedDirectory = async function (slotName) {
    // Wrap the whole flow.
    try {
      // Open the store.
      const db = await OpenDirectoryStore();
      // Start a read-only transaction.
      const tx = db.transaction("Directories", "readonly");
      // Request the record.
      const request = tx.objectStore("Directories").get(slotName);
      // Await the record through a promise.
      const record = await new Promise((resolve, reject) => {
        // Resolve with the record value.
        request.onsuccess = () => resolve(request.result || null);
        // Reject on error.
        request.onerror = () => reject(request.error || new Error("Get failed"));
      });
      // Return the handle inside the record.
      return record ? record.Handle : null;
    } catch (storeError) {
      // Blocked storage resolves empty.
      return null;
    }
  };

  // Forget a remembered directory slot.
  Bridge.ForgetDirectory = async function (slotName) {
    // Wrap the whole flow.
    try {
      // Open the store.
      const db = await OpenDirectoryStore();
      // Start a read-write transaction.
      const tx = db.transaction("Directories", "readwrite");
      // Delete the record.
      tx.objectStore("Directories").delete(slotName);
      // Await the REAL outcome (a failed transaction used to report success anyway).
      const removed = await new Promise((resolve) => {
        // Resolve true on commit.
        tx.oncomplete = () => resolve(true);
        // Resolve false on abort.
        tx.onerror = () => resolve(false);
      });
      // Report the honest outcome.
      return removed;
    } catch (storeError) {
      // Report failure.
      return false;
    }
  };

  // Build the copy-pasteable editor launch command lines for a file (used when the desktop bridge is absent).
  Bridge.BuildEditorCommands = function (editorCommand, fileName) {
    // Quote BOTH the command and the target so paths with spaces survive every shell.
    const quotedCommand = '"' + editorCommand + '"';
    // The quoted target.
    const target = '"' + fileName + '"';
    // Compose the three shell flavors.
    return {
      // PowerShell needs the call operator once the command itself is quoted.
      PowerShell: "& " + quotedCommand + " " + target,
      // Cmd's start takes the title in the empty quotes, then the quoted command.
      Cmd: "start \"\" " + quotedCommand + " " + target,
      // Bash runs the quoted pair directly.
      Bash: quotedCommand + " " + target
    };
  };

  // Attach the module to the global namespace.
  window.Floatam.FileBridge = Bridge;
})();
