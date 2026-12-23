// StorageManager.js — the versioned local-storage layer with the migration table.
// Contract from the theme-system pattern: ONE versioned, ordered table of key moves, applied once per boot,
// forward-only, never destructive; every read and write is guarded so private-mode browsers keep working.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Storage = {};

  // The namespace prefix every Floatam key carries.
  const KeyPrefix = "FloatamV1:";

  // The storage-version stamp key, separate from user data.
  const VersionKey = KeyPrefix + "StorageVersion";

  // The current storage schema version.
  const CurrentVersion = 1;

  // The ordered, append-only migration table: each row moves keys from an older scheme into the current one.
  const MigrationTable = [
    { Version: 1, Moves: [] }
  ];

  // Detect whether localStorage is usable at all (it throws in some privacy modes).
  let storageUsable = true;
  // Probe storage availability exactly once at load time.
  try {
    // Write and remove a probe key to force a real permission check.
    localStorage.setItem(KeyPrefix + "Probe", "1");
    // Remove the probe immediately.
    localStorage.removeItem(KeyPrefix + "Probe");
  } catch (probeError) {
    // Remember that storage is unavailable for the rest of the session.
    storageUsable = false;
  }

  // Report whether settings can persist in this browser.
  Storage.IsAvailable = function () {
    // Return the probe result.
    return storageUsable;
  };

  // Build the namespaced key every caller uses.
  function FullKey(key) {
    // Prefix the caller's key so Floatam never collides with other apps on the same origin.
    return KeyPrefix + key;
  }

  // Read a JSON value, returning the fallback when the key is absent or unreadable.
  Storage.Get = function (key, fallbackValue) {
    // Never touch localStorage when the probe failed.
    if (!storageUsable) {
      // Hand back the fallback in degraded mode.
      return fallbackValue;
    }
    // Wrap the read so a corrupt value can never crash the app.
    try {
      // Fetch the raw string.
      const raw = localStorage.getItem(FullKey(key));
      // Distinguish "absent" (fallback) from "stored null" (a real null).
      if (raw === null) {
        // Absent keys resolve to the fallback.
        return fallbackValue;
      }
      // Parse the stored JSON.
      return JSON.parse(raw);
    } catch (readError) {
      // Any corruption resolves to the fallback.
      return fallbackValue;
    }
  };

  // Write a JSON value; returns true when the write landed.
  Storage.Set = function (key, value) {
    // Never touch localStorage when the probe failed.
    if (!storageUsable) {
      // Report the degraded write.
      return false;
    }
    // Wrap the write so quota errors surface instead of crashing.
    try {
      // Serialize and store the value.
      localStorage.setItem(FullKey(key), JSON.stringify(value));
      // Report success.
      return true;
    } catch (writeError) {
      // Report failure so callers can warn the user — and warn once here too, because none
      // of the call sites checked the boolean (quota exhaustion silently lost persistence).
      console.warn("Floatam: settings could not be persisted (storage quota or blocked).", writeError);
      // Surface it to the user once per session when the toast system is present.
      if (window.Floatam && window.Floatam.Toasts && !quotaToastShown) {
        // Mark it.
        quotaToastShown = true;
        // The honest notice.
        window.Floatam.Toasts.Show("Settings not saved", "Error", "This browser blocked or exhausted local storage; changes apply for this session only.");
      }
      // Report failure.
      return false;
    }
  };

  // The once-per-session quota toast marker.
  let quotaToastShown = false;

  // Remove a single key.
  Storage.Remove = function (key) {
    // Never touch localStorage when the probe failed.
    if (!storageUsable) {
      // Nothing to remove in degraded mode.
      return;
    }
    // Remove the namespaced key.
    localStorage.removeItem(FullKey(key));
  };

  // Apply the migration table once per boot, guarded by the version stamp.
  Storage.ApplyMigrations = function () {
    // Skip the whole pass when storage is unavailable.
    if (!storageUsable) {
      // Nothing to migrate in degraded mode.
      return;
    }
    // Read the stored schema version, defaulting to zero for a fresh install.
    let storedVersion = 0;
    // Parse the stamp defensively.
    try {
      // Parse the raw stamp.
      storedVersion = JSON.parse(localStorage.getItem(VersionKey) || "0");
    } catch (stampError) {
      // A corrupt stamp behaves like a fresh install.
      storedVersion = 0;
    }
    // Iterate the ordered table, applying every row newer than the stored stamp.
    for (const row of MigrationTable) {
      // Only rows above the stored version need to run.
      if (row.Version > storedVersion) {
        // Apply each move of this row in order.
        for (const move of row.Moves) {
          // A move runs only when the source holds a value and the target does not (forward-only, never destructive).
          const sourceRaw = localStorage.getItem(FullKey(move.From));
          // Check the source exists.
          if (sourceRaw !== null) {
            // Check the target is free.
            if (localStorage.getItem(FullKey(move.To)) === null) {
              // Copy the value through the optional transform when one is defined.
              const carriedValue = move.Transform ? move.Transform(sourceRaw) : sourceRaw;
              // Only write when the transform kept the value.
              if (carriedValue !== null) {
                // Land the carried value at the target key.
                localStorage.setItem(FullKey(move.To), carriedValue);
              }
            }
          }
        }
      }
    }
    // Stamp the current version so later boots are a no-op.
    try {
      // Persist the schema stamp.
      localStorage.setItem(VersionKey, String(CurrentVersion));
    } catch (stampWriteError) {
      // A failed stamp simply means the pass runs again next boot; harmless by design.
    }
  };

  // Export every Floatam key/value pair as a plain JSON object (used by Settings -> Data -> Export).
  Storage.ExportAll = function () {
    // Start from an empty export.
    const exportPayload = { Schema: CurrentVersion, Values: {} };
    // Skip the walk when storage is unavailable.
    if (!storageUsable) {
      // Return the empty skeleton.
      return exportPayload;
    }
    // Walk every localStorage key.
    for (let i = 0; i < localStorage.length; i++) {
      // Read the key at this index.
      const rawKey = localStorage.key(i);
      // Keep only Floatam-owned keys.
      if (rawKey && rawKey.indexOf(KeyPrefix) === 0 && rawKey !== VersionKey) {
        // Copy the raw JSON value through untouched.
        exportPayload.Values[rawKey.slice(KeyPrefix.length)] = localStorage.getItem(rawKey);
      }
    }
    // Return the assembled payload.
    return exportPayload;
  };

  // Import a payload produced by ExportAll; only known-schema keys are written.
  Storage.ImportAll = function (payload) {
    // Reject anything that is not a Floatam export.
    if (!payload || payload.Schema !== CurrentVersion || !payload.Values) {
      // Tell the caller the import was rejected.
      return false;
    }
    // Skip the walk when storage is unavailable (private mode would throw SecurityError).
    if (!storageUsable) {
      // Report the degraded import.
      return false;
    }
    // The known families Floatam owns; only these keys are written so an import can never plant
    // junk into the namespaced store.
    const knownKeys = ["General", "Appearance", "Accessibility", "Voice", "Data", "Privacy", "Desktop", "DockPosition", "DockConfig", "DockProfiles", "WindowBounds", "OpenWindows", "PaletteRecents", "WelcomeSeen", "ToolUsage", "ConsoleHistory", "SecureWorkspace", "MeasurementConsent", "NotesVault", "SavedColors", "IntegrityBaseline", "ExifRedaction", "EnvSessionOverrides", "CustomEditors", "MarkdownDraft", "ThemeBuilder"];
    // Count the keys that actually landed.
    let writtenCount = 0;
    // Write every carried key back into storage (each write guarded so quota never half-imports silently).
    for (const key of Object.keys(payload.Values)) {
      // Skip unknown keys entirely.
      if (knownKeys.indexOf(key) === -1) {
        // Drop it.
        continue;
      }
      // Skip non-string junk too (a hand-edited backup used to inject it verbatim).
      if (typeof payload.Values[key] !== "string") {
        // Drop it.
        continue;
      }
      // Guard the single write.
      try {
        // Write the raw JSON string exactly as exported.
        localStorage.setItem(FullKey(key), payload.Values[key]);
        // Count it.
        writtenCount += 1;
      } catch (writeError) {
        // A quota failure surfaces as a failed import.
        return false;
      }
    }
    // Report success only when every known key landed.
    return true;
  };

  // Erase every Floatam key (used by Settings -> Data -> Reset).
  Storage.ResetAll = function () {
    // Skip the walk when storage is unavailable.
    if (!storageUsable) {
      // Nothing to reset in degraded mode.
      return;
    }
    // Collect the keys first so the live index is not mutated mid-walk.
    const doomedKeys = [];
    // Gather every Floatam key except the schema stamp.
    for (let i = 0; i < localStorage.length; i++) {
      // Read the key at this index.
      const rawKey = localStorage.key(i);
      // Keep Floatam-owned keys.
      if (rawKey && rawKey.indexOf(KeyPrefix) === 0 && rawKey !== VersionKey) {
        // Queue it for deletion.
        doomedKeys.push(rawKey);
      }
    }
    // Remove every queued key.
    doomedKeys.forEach((key) => localStorage.removeItem(key));
  };

  // The secure-workspace wipe for the WEB build (the desktop shell wipes its own session in the
  // main process): when the SecureWorkspace mirror is ON at unload, every Floatam storage key
  // AND the whole Floatam IndexedDB (the remembered directory handles, the outbox) are erased,
  // so nothing survives closing the tab. The page-hide event fires reliably where unload does
  // not (the bfcache path); the guard runs once.
  let secureWipeDone = false;
  window.addEventListener("pagehide", () => {
    // Only once.
    if (secureWipeDone) {
      // Done.
      return;
    }
    // Mark it.
    secureWipeDone = true;
    // Check the mirror flag defensively (a blocked store never throws on the way out).
    let armed = false;
    // Guard the read.
    try {
      // Read it.
      armed = localStorage.getItem(KeyPrefix + "SecureWorkspace") === "true";
    } catch (readError) {
      // Not armed on any doubt.
      armed = false;
    }
    // Only when armed.
    if (!armed) {
      // Done.
      return;
    }
    // Wipe every Floatam localStorage key (including the flag itself? No - the flag stays armed
    // for the next session, mirroring the desktop behavior where the flag file survives).
    // Guard the walk.
    try {
      // The doomed keys.
      const doomedKeys = [];
      // Gather every Floatam key except the schema stamp and the secure-workspace flag.
      for (let i = 0; i < localStorage.length; i++) {
        // The key.
        const rawKey = localStorage.key(i);
        // Keep the Floatam keys that are not the flag or the stamp.
        if (rawKey && rawKey.indexOf(KeyPrefix) === 0 && rawKey !== VersionKey && rawKey !== KeyPrefix + "SecureWorkspace") {
          // Queue it.
          doomedKeys.push(rawKey);
        }
      }
      // Remove them.
      doomedKeys.forEach((key) => localStorage.removeItem(key));
    } catch (wipeError) {
      // A blocked store is out of reach.
    }
    // Wipe the Floatam IndexedDB (the remembered directory handles) by deleting the database
    // (the name matches the store FileBridge opens).
    try {
      // The delete request (fires asynchronously; the browser completes it on teardown).
      window.indexedDB.deleteDatabase("FloatamDirectoryStore");
    } catch (dbError) {
      // Absent databases are the goal.
    }
  });

  // Attach the module to the global namespace.
  window.Floatam.Storage = Storage;
})();
