// AuditLog.js — the local, exportable record of in-place edits.
// Contract: every destructive or structural change made through the File System Access bridge
// (a rename, a move, a delete) is recorded here BEFORE the change lands, so the user always has
// an accountable trail of what the suite touched on disk. The log lives in the same local storage
// as every other setting (nothing leaves the device), caps itself at the most recent 500 entries,
// and exports as a JSON file through the download channel.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Audit = {};

  // The storage key holding the log array.
  const StorageKey = "AuditLog";

  // The maximum retained entries (a bounded log never grows unbounded in the quota).
  const MaxEntries = 500;

  // Read the current log (an array of entry records).
  Audit.Read = function () {
    // Read with a defensive fallback.
    const entries = window.Floatam.Storage.Get(StorageKey, []);
    // Only arrays survive a corrupt store.
    return Array.isArray(entries) ? entries : [];
  };

  // Append one entry; the record is small and honest: when, what kind, and the detail string.
  Audit.Record = function (action, detail) {
    // Read the current entries.
    const entries = Audit.Read();
    // Compose the entry.
    const entry = { Time: new Date().toISOString(), Action: String(action || ""), Detail: String(detail || "") };
    // Push it.
    entries.push(entry);
    // Trim the oldest entries past the cap.
    while (entries.length > MaxEntries) {
      // Drop the oldest.
      entries.shift();
    }
    // Persist defensively (a blocked store never breaks the caller's flow).
    try {
      // Write it.
      window.Floatam.Storage.Set(StorageKey, entries);
    } catch (persistError) {
      // The audit trail is best-effort storage, never a hard failure.
    }
    // Hand the entry back for the caller's optional announcement.
    return entry;
  };

  // Wrap an in-place rename with an audit record.
  Audit.RecordRename = function (oldName, newName) {
    // Record it.
    return Audit.Record("rename", oldName + " -> " + newName);
  };

  // Wrap an in-place delete with an audit record.
  Audit.RecordDelete = function (name) {
    // Record it.
    return Audit.Record("delete", name);
  };

  // Wrap an in-place move with an audit record.
  Audit.RecordMove = function (name, destination) {
    // Record it.
    return Audit.Record("move", name + " -> " + destination);
  };

  // Export the log as a JSON download.
  Audit.Export = function () {
    // Read the entries.
    const entries = Audit.Read();
    // Compose the export document (the honest header names its scope).
    const document = { App: "Floatam", Kind: "In-place edit audit log", Entries: entries };
    // Serialize.
    const text = JSON.stringify(document, null, 2);
    // Download through the shared channel.
    const blob = new Blob([text], { type: "application/json" });
    // The anchor flow.
    const link = document.createElement("a");
    // The object URL.
    const url = URL.createObjectURL(blob);
    // Point it.
    link.href = url;
    // The descriptive file name.
    link.download = "floatam-audit-log.json";
    // Trigger the download.
    link.click();
    // Release the URL after the click settles.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    // Report the count honestly.
    window.Floatam.Toasts.Show("Audit log exported", "Success", entries.length + " entr" + (entries.length === 1 ? "y" : "ies") + " (stored locally, exported on demand)");
  };

  // Clear the whole log (a settings action with its own confirmation).
  Audit.Clear = function () {
    // Reset the key.
    window.Floatam.Storage.Set(StorageKey, []);
  };

  // Attach the module to the global namespace.
  window.Floatam.Audit = Audit;
})();
