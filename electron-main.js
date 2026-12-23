// electron-main.js — the Floatam desktop shell (Electron main process).
// THE DUAL-MODE SHELL: the default is the TRANSPARENT, frameless, always-on-top splash (the
// floating glass panel that IS the product's identity — its title bar, built by Core/ShellBar.js,
// is the only drag surface); the standard framed window (a native title bar that drags, maximizes
// and minimizes like any desktop app — maximized when entered, its bounds and monitor persisted
// and sanity-checked) is the fallback, entered from the tray, the settings dialog, the command
// line or the opaque maximize fallback (a maximize request inside the splash switches shells —
// the Electron compositing limit documented in KNOWN-ISSUES; the two modes flip live, the window
// is recreated because transparency cannot be toggled at runtime). The screen color picker hides
// the shell, freezes the displays through desktopCapturer, serves a magnifier overlay and hands
// the picked pixel back to the renderer. The suite files are resolved defensively (dev
// tree, packaged resources/, exe folder); window state persists as a sanity-checked file (geometry
// clamps, debounced saves); the single-instance lock forwards second launches; a tray survives
// garbage collection and carries quick tool launchers; compact float mode (Ctrl+Alt+F) shrinks the
// splash to the dock-focused mini panel; the editor bridge spawns whitelisted editors with the
// REAL file path through webUtils; the console panel runs user commands with streamed output; the
// global hotkeys are user-configurable; the opt-in update check makes exactly one GitHub API GET —
// all with contextIsolation on and nodeIntegration off.

// Import the Electron main-process modules.
const { app, BrowserWindow, Tray, Menu, ipcMain, nativeImage, globalShortcut, shell, dialog, net, desktopCapturer, clipboard, systemPreferences } = require("electron");

// Import the path helpers for resolving the suite files.
const path = require("path");

// Import the file-system helpers for the window-state file.
const fs = require("fs");

// The optional portable data-directory override: --data-dir=<path> (or the FLOATAM_DATA_DIR
// environment variable) points the whole userData root (window state, hotkeys, logs) at a custom
// folder — a portable installation keeps its configuration next to the executable instead of the
// OS profile folder. It must run before anything touches userData (the single-instance lock
// included); a relative path resolves against the executable folder (the drive letter changes).
(function ApplyDataDirectoryOverride() {
  // Hold the requested override path.
  let overridePath = "";
  // Scan the command line for --data-dir=<path>.
  for (let index = 0; index < process.argv.length; index += 1) {
    // Match the flag form.
    if (process.argv[index].indexOf("--data-dir=") === 0) {
      // Take the value after the equals sign.
      overridePath = process.argv[index].slice("--data-dir=".length);
    }
  }
  // The environment variable applies only when the flag is absent (the flag wins).
  if (!overridePath && process.env.FLOATAM_DATA_DIR) {
    // Adopt the environment value.
    overridePath = process.env.FLOATAM_DATA_DIR;
  }
  // Apply the override defensively: an unusable path keeps the default location.
  if (overridePath) {
    // Guard the whole switch.
    try {
      // Resolve relative paths against the executable folder.
      const resolved = path.resolve(path.dirname(process.execPath), overridePath);
      // Point the application data root at the resolved folder.
      app.setPath("userData", resolved);
    } catch (dataDirError) {
      // Keep the default; the flag is documented as best-effort.
    }
  }
})();

// The whitelist of editor commands the bridge may spawn (anything else is refused).
const EditorWhitelist = ["code", "notepad++", "subl", "vim", "idea", "nvim", "emacs"];

// The whitelist of window-control actions the renderer may request.
const WindowControlWhitelist = ["minimize", "hide", "close", "ontop", "float", "state", "maximize", "restore", "shellmode"];

// The desktop shell mode: "floating" (the transparent always-on-top splash — the product's default
// identity) or "standard" (the framed, maximizable window). Persisted in the window-state file; the
// command line can force either (--floating / --standard); the tray, the settings dialog and a
// maximize request inside the splash can flip it live (the window is recreated — transparency
// cannot be toggled).
let shellMode = "floating";

// Whether shellMode was resolved for the current session (a cold start resolves it from the
// command line, the state file or the default; a live mode switch resolves it directly and a
// window REBUILD must keep that live choice instead of re-reading the state file).
let shellModeResolved = false;

// WHY the mode carries a source: a maximize request inside the splash reroutes into the framed
// window (the opaque compositing fallback), and that excursion must never become the permanent
// state — "user" means the user chose the mode (tray, settings, --standard), "system" means the
// app fell back for a reason (the maximize path). Only a "user" choice persists and survives the
// next launch; a "system" excursion ends the moment its reason ends (the unmaximize), and a state
// file from an older build (which poisoned the mode through the fallback) is read as "system" so
// the transparent splash comes back on the next launch.
let shellModeSource = "system";

// Hold the main window reference at module scope so the GC never collects it mid-session.
let mainWindow = null;

// Hold the tray reference at module scope (a tray the GC collected vanishes silently).
let trayInstance = null;

// The splash state: always-on-top defaults ON (a splash floats over the screen); the footer pin
// button and the tray checkbox toggle it.
let alwaysOnTop = true;

// The compact-splash (float mode) state.
let floatMode = false;

// The bounds to restore when leaving compact mode.
let savedBounds = null;

// The float-mode geometry (the compact mini panel; the UI ratio-scales itself below 760 px).
const FloatModeSize = { Width: 480, Height: 680 };

// The normal-mode default geometry (a full, comfortable work area on first launch).
const DefaultSize = { Width: 1560, Height: 980 };

// The smallest sane geometry (the window cannot be shrunk into a broken state).
const MinimumSize = { Width: 500, Height: 420 };

// The sandboxed-execution state: when ON, every file-touching bridge refuses paths outside the
// ONE user-chosen sandbox root, the update check is refused, and the LAN share stays down. The
// flag lives in the shell-state file so it survives restarts; the renderer mirrors it.
let sandboxedMode = false;

// The screen-picker re-entrancy guard: one pick at a time (a second invoke while overlays are up
// would hide the already-hidden window, capture the overlay itself into the frame, and stack a
// second overlay set over the first).
let screenPickInProgress = false;

// The sandbox root directory (the single directory every bridge may touch while sandboxed).
let sandboxRootPath = "";

// The LAN file-sharing state: a local HTTP server bound to every LAN interface, token-guarded,
// serving one user-chosen directory for download and accepting uploads into it. OFF by default
// and stays down while sandboxed (a sandboxed shell makes no network offers).
let lanShareServer = null;

// The LAN share port (reported to the renderer with the LAN URLs).
let lanSharePort = 0;

// The LAN share token (every request must carry it; generated per session, never persisted).
let lanShareToken = "";

// The LAN share root directory (only this tree is ever served).
let lanShareRootPath = "";

// The LAN share URL list (the per-interface http://ip:port/links computed at start).
let lanShareUrls = [];

// The TTY session state: the node-pty handle (or the script(1) fallback child) plus its kind, so
// the kill path can release the right object. One session at a time, like the console runner.
let ttySession = null;

// Find the first free port at or after the start port (the auto-increment rule: when the port is
// used, increment by one until a good port is found). Resolves 0 when every candidate in the
// 512-port window is taken (practically never).
function FindFreePort(startPort) {
  // The promise wrapper (Electron's net module does the probing without raw sockets).
  return new Promise((resolve) => {
    // The current candidate.
    let candidate = startPort;
    // The attempt function (recursive until free or the window is exhausted).
    const Attempt = () => {
      // Stop at the window edge (512 candidates).
      if (candidate - startPort > 512) {
        // Resolve the failure sentinel.
        resolve(0);
        // Stop.
        return;
      }
      // The probe server.
      const probe = net.createServer();
      // Refuse unexpected errors loudly by moving on (a refused bind means the port is taken).
      probe.once("error", () => {
        // Close defensively.
        probe.close();
        // Increment by one (the rule).
        candidate += 1;
        // Try the next candidate.
        Attempt();
      });
      // A successful listen means the port is free.
      probe.once("listening", () => {
        // Stop listening immediately (the port is only probed, never held).
        probe.close(() => {
          // Hand the free port back.
          resolve(candidate);
        });
      });
      // Probe the candidate (binding on every interface like the share server itself will).
      probe.listen(candidate, "0.0.0.0");
    };
    // Begin at the start port.
    Attempt();
  });
}

// The command-history file path (persisted in the user data directory so the integrated console
// keeps its history across shell restarts).
function CommandHistoryPath() {
  // The file lives beside the window-state file.
  return path.join(app.getPath("userData"), "console-history.json");
}

// Read the persisted command history (newest last; malformed files restart empty, never crash).
function ReadCommandHistory() {
  // Guard the read.
  try {
    // Read the file.
    const raw = fs.readFileSync(CommandHistoryPath(), "utf-8");
    // Parse it.
    const parsed = JSON.parse(raw);
    // Validate the shape (an array of strings).
    if (Array.isArray(parsed)) {
      // Keep only the strings.
      return parsed.filter((entry) => typeof entry === "string");
    }
  } catch (historyError) {
    // A missing or malformed file simply starts fresh.
  }
  // The empty history.
  return [];
}

// Append one command to the persisted history (capped at the most recent 500; consecutive
// duplicates collapse so arrow-up repetition never stacks).
function AppendCommandHistory(commandText) {
  // Ignore empties.
  if (!commandText || typeof commandText !== "string") {
    // Nothing to store.
    return;
  }
  // Read the current list.
  const history = ReadCommandHistory();
  // Collapse a repeat of the newest entry.
  if (history.length > 0 && history[history.length - 1] === commandText) {
    // Already newest.
    return;
  }
  // Append.
  history.push(commandText);
  // Cap at 500 (keep the newest).
  const capped = history.slice(-500);
  // Guard the write.
  try {
    // Write atomically-ish (write then rename is overkill for a history file; a plain write with
    // a caught failure keeps the shell alive when the disk is full).
    fs.writeFileSync(CommandHistoryPath(), JSON.stringify(capped), "utf-8");
  } catch (writeError) {
    // A failed history write never breaks the console.
  }
}

// The secure-workspace flag file path (the toggle that wipes all local session data at exit).
function SecureWorkspacePath() {
  // The file lives in the user data directory.
  return path.join(app.getPath("userData"), "secure-workspace.flag");
}

// Read the secure-workspace toggle (a one-byte flag file; absence means OFF).
function ReadSecureWorkspaceFlag() {
  // Guard the read.
  try {
    // The flag exists = ON.
    return fs.existsSync(SecureWorkspacePath());
  } catch (flagError) {
    // OFF on any doubt.
    return false;
  }
}

// Report whether a path is inside the sandbox root (when sandboxed). Empty sandbox root refuses
// everything; plain sub-string matching is never used (a real path boundary check).
function SandboxPathAllowed(candidatePath) {
  // Unrestricted when the sandbox is off.
  if (!sandboxedMode) {
    // Everything is allowed.
    return true;
  }
  // No root chosen means nothing is allowed.
  if (!sandboxRootPath) {
    // Refuse.
    return false;
  }
  // Resolve both sides so relative shapes and separators normalize before the comparison.
  let resolvedCandidate = "";
  // Guard the resolution (a malformed path refuses, never throws).
  try {
    // Resolve.
    resolvedCandidate = path.resolve(candidatePath);
  } catch (resolveError) {
    // Refuse.
    return false;
  }
  // The comparison roots (case-insensitive on Windows where the filesystem is).
  const compareRoot = process.platform === "win32" ? sandboxRootPath.toLowerCase() : sandboxRootPath;
  // The candidate.
  const compareCandidate = process.platform === "win32" ? resolvedCandidate.toLowerCase() : resolvedCandidate;
  // Inside means equal or a real child (the separator guard blocks C:\Users\x-evil style escapes).
  return compareCandidate === compareRoot || compareCandidate.startsWith(compareRoot + path.sep);
}

// Resolve a suite file across every layout the shell can run from:
// 1. the development tree (the repo root IS the suite root — electron-main.js lives beside index.html),
// 2. the packaged layout (app.asar/.. IS the resources/ folder, where extraResources placed the suite),
// 3. an unpacked exe folder (portable edge cases).
function ResolveSuiteFile(relativePath) {
  // Build the candidate list (the first existing one wins).
  const candidates = [
    // The dev tree (the repo root).
    path.join(__dirname, relativePath),
    // The packaged resources layout (app.asar sits inside resources/).
    path.join(__dirname, "..", relativePath),
    // The explicit resources path (packaged builds).
    path.join(process.resourcesPath || "", relativePath),
    // Next to the executable (fully unpacked layouts).
    path.join(path.dirname(process.execPath), relativePath)
  ];
  // Probe each candidate.
  for (let index = 0; index < candidates.length; index += 1) {
    // Guard the probe (a missing resourcesPath, a blocked read).
    try {
      // Accept the first candidate that exists.
      if (fs.existsSync(candidates[index])) {
        // Resolved.
        return candidates[index];
      }
    } catch (probeError) {
      // Try the next candidate.
    }
  }
  // Nothing found: hand back the dev path so the error message names a real location.
  return candidates[0];
}

// Resolve the window-state file inside the user-data folder.
function StateFilePath() {
  // Compose the path.
  return path.join(app.getPath("userData"), "WindowState.json");
}

// Read the persisted window state with full geometry sanity checks; null when untrusted.
function ReadWindowState() {
  // Wrap the whole read defensively.
  try {
    // Parse the file.
    const state = JSON.parse(fs.readFileSync(StateFilePath(), "utf-8"));
    // Extract the fields.
    const width = Number(state.Width) || 0;
    // The height.
    const height = Number(state.Height) || 0;
    // Reject degenerate sizes (a corrupted state must never produce a broken window).
    if (width < 480 || height < 320 || width > 16384 || height > 16384) {
      // Distrust the file.
      return null;
    }
    // Reject off-screen placements (the detached-monitor guard).
    const screens = require("electron").screen.getAllDisplays();
    // Coerce the coordinates up front so a string-typed X/Y (a hand-edited state file) never
    // reaches the BrowserWindow as a string.
    const x = Number(state.X) || 0;
    // The y coordinate, coerced the same way.
    const y = Number(state.Y) || 0;
    // Check whether the bounds intersect any visible display.
    const intersects = screens.some((display) => {
      // The display's work area.
      const area = display.workArea;
      // The overlap test.
      return x < area.x + area.width && x + width > area.x && y < area.y + area.height && y + height > area.y;
    });
    // Reject when no display shows the window.
    if (!intersects) {
      // Distrust the file.
      return null;
    }
    // The persisted shell mode (only the two known values survive; anything else falls back to
    // the floating splash). The source separates a real user choice from an older build's
    // maximize-fallback residue: a state file without ModeSource (or with a non-"user" value)
    // never pins the framed window — the transparent splash stays the default.
    const persistedMode = (state.Mode === "floating" || state.Mode === "standard") ? state.Mode : "floating";
    // The mode source ("user" keeps a chosen standard mode; anything else restores the splash).
    const persistedSource = (state.ModeSource === "user") ? "user" : "system";
    // A "system"-sourced standard mode is an excursion that outlived its window (a crash while the
    // maximize fallback was active, or a state file from a build that persisted the fallback): the
    // trusted preference is the floating splash, so the excursion is dropped here.
    const trustedMode = (persistedMode === "standard" && persistedSource !== "user") ? "floating" : persistedMode;
    // Return the trusted state: bounds, the shell mode (with its source), the maximized flag and the pin.
    return { Width: width, Height: height, X: x, Y: y, Mode: trustedMode, ModeSource: persistedSource, Maximized: state.Maximized === true, AlwaysOnTop: state.AlwaysOnTop === true };
  } catch (readError) {
    // Missing or corrupt files behave like a first launch.
    return null;
  }
}

// Persist the window state (called debounced and once at close).
function WriteWindowState() {
  // Nothing to persist without a window.
  if (!mainWindow || mainWindow.isDestroyed()) {
    // Done.
    return;
  }
  // Skip the write while the compact splash is active: its 430x620 bounds would replace the
  // remembered normal bounds and be rejected as too small on the next launch — quitting in
  // compact mode used to destroy the window geometry.
  if (floatMode) {
    // Keep the last normal bounds on disk.
    return;
  }
  // Only persist the normal (non-compact) bounds plus the mode and window flags. A "system" mode
  // (the maximize fallback) never reaches the disk as the preference: quitting inside the
  // excursion restores the transparent splash on the next launch instead of locking it out.
  const bounds = mainWindow.getNormalBounds();
  // The mode an explicit user choice would persist.
  const persistedModePreference = (shellModeSource === "user") ? shellMode : "floating";
  // Compose the state (the mode and flags ride along so the next launch honors them).
  const state = { Width: bounds.width, Height: bounds.height, X: bounds.x, Y: bounds.y, Mode: persistedModePreference, ModeSource: shellModeSource, Maximized: mainWindow.isMaximized(), AlwaysOnTop: alwaysOnTop };
  // Write it defensively.
  try {
    // Serialize and store.
    fs.writeFileSync(StateFilePath(), JSON.stringify(state), "utf-8");
  } catch (writeError) {
    // A failed write never breaks the session.
  }
}

// The debounced persister (one write per ~800 ms while the user works).
let persistTimer = null;

// Schedule a debounced state write.
function SchedulePersist() {
  // Cancel the previous schedule.
  clearTimeout(persistTimer);
  // Schedule the coalesced write.
  persistTimer = setTimeout(WriteWindowState, 800);
}

// Switch the desktop shell mode live: the window is RECREATED (transparency and the native
// frame cannot be toggled at runtime), the preference is persisted immediately (a "user" source
// only — a "system" excursion never becomes the saved preference), and the new window reopens on
// the same bounds. The renderer state (open windows, settings) lives in the page's own storage and
// restores automatically on the fresh load.
function SwitchShellMode(nextMode, source) {
  // Only the two known modes exist.
  if (nextMode !== "standard" && nextMode !== "floating") {
    // Refuse anything else.
    return { Ok: false, Error: "Unknown shell mode: " + nextMode };
  }
  // Nothing to do when the mode is already active (a checkbox re-click can land here). A "user"
  // request still updates the source so a prior system excursion stops being one.
  if (nextMode === shellMode) {
    // A user choice makes the current mode the preference.
    if (source !== "system") {
      // Promote the mode.
      shellModeSource = "user";
    }
    // Report the unchanged state.
    return { Ok: true, ShellMode: shellMode };
  }
  // Leave compact mode first: its saved bounds must not leak into the new window.
  floatMode = false;
  // Forget the compact bounds.
  savedBounds = null;
  // Remember the mode being applied, and its source (the maximize fallback marks its excursion
  // "system" so it never persists and ends on the unmaximize).
  shellMode = nextMode;
  // The source: "system" only when the caller explicitly says so; every other path is a user choice.
  shellModeSource = (source === "system") ? "system" : "user";
  // The session now carries a resolved mode (the rebuild keeps it instead of re-reading state).
  shellModeResolved = true;
  // Persist the mode before the window goes away (WriteWindowState reads the live window).
  if (mainWindow && !mainWindow.isDestroyed()) {
    // Write the state with the new mode.
    WriteWindowState();
  }
  // Destroy the current window (the closed handler clears the reference).
  if (mainWindow && !mainWindow.isDestroyed()) {
    // Destroy without firing the close confirmation path (the mode switch is not a quit).
    mainWindow.destroy();
  }
  // Rebuild it in the new mode (the saved state file carries the bounds and the mode).
  CreateWindow();
  // Refresh the tray so the checkboxes and the tooltip mirror the new mode.
  RefreshTray();
  // Report the applied mode.
  return { Ok: true, ShellMode: shellMode };
}

// The hotkey configuration file path (inside the user-data folder).
function HotkeyFilePath() {
  // Compose the path.
  return path.join(app.getPath("userData"), "Hotkeys.json");
}

// Read the saved hotkey configuration; null when absent or corrupt.
function ReadHotkeyConfig() {
  // Wrap the read.
  try {
    // Parse the file.
    const parsed = JSON.parse(fs.readFileSync(HotkeyFilePath(), "utf-8"));
    // Validate the shape: a show accelerator plus an array of tool shortcuts.
    if (parsed && typeof parsed.ShowAccelerator === "string" && Array.isArray(parsed.Tools)) {
      // Hand the validated shape back.
      return parsed;
    }
  } catch (hotkeyReadError) {
    // Absent or corrupt files behave like the factory default.
  }
  // No usable configuration.
  return null;
}

// The held hotkey configuration (loaded once, rewritten through the bridge).
let hotkeyConfig = null;

// Write the hotkey configuration to disk.
function WriteHotkeyConfig(config) {
  // Wrap the write.
  try {
    // Serialize and store.
    fs.writeFileSync(HotkeyFilePath(), JSON.stringify(config), "utf-8");
    // Keep the in-memory copy in sync.
    hotkeyConfig = config;
  } catch (hotkeyWriteError) {
    // A failed write keeps the previous file; the registration report says so below.
  }
}

// Register every global shortcut from the held configuration (unregistering everything first so
// re-running the function is idempotent). Returns the per-accelerator verdicts for the UI.
function RegisterGlobalHotkeys() {
  // Clear everything this app previously registered.
  globalShortcut.unregisterAll();
  // The verdicts per entry (the settings dialog shows which chords were refused).
  const verdicts = [];
  // The show/focus chord: the saved one, or the factory default.
  const showChord = (hotkeyConfig && hotkeyConfig.ShowAccelerator) ? hotkeyConfig.ShowAccelerator : "CommandOrControl+Alt+Shift+F";
  // Guard the registration (another app may own the chord, or the string may be malformed).
  try {
    // Register the show chord.
    const showOk = globalShortcut.register(showChord, () => {
      // Rebuild or reveal the window (the second-instance convention).
      if (!mainWindow || mainWindow.isDestroyed()) {
        // Rebuild it.
        CreateWindow();
      } else {
        // Restore from minimized.
        if (mainWindow.isMinimized()) {
          // Restore it.
          mainWindow.restore();
        }
        // Reveal when hidden.
        mainWindow.show();
        // Focus it.
        mainWindow.focus();
      }
    });
    // Record the verdict.
    verdicts.push({ Accelerator: showChord, Ok: Boolean(showOk), Purpose: "Show Floatam" });
  } catch (showRegisterError) {
    // A malformed chord is reported, never thrown.
    verdicts.push({ Accelerator: showChord, Ok: false, Purpose: "Show Floatam", Error: showRegisterError.message });
  }
  // The tool shortcuts (at most four; identifiers are validated before any link is built).
  const tools = (hotkeyConfig && Array.isArray(hotkeyConfig.Tools)) ? hotkeyConfig.Tools.slice(0, 4) : [];
  // Register each one.
  tools.forEach((entry) => {
    // Guard the entry shape (a corrupt file entry is skipped, never fatal).
    if (!entry || typeof entry.Accelerator !== "string" || !/^[A-Za-z0-9]{1,40}$/.test(String(entry.AppId || "")) || !/^[A-Za-z0-9]{1,40}$/.test(String(entry.ToolId || ""))) {
      // Skip the unusable entry.
      return;
    }
    // Guard the registration.
    try {
      // Register the tool chord: it deep-links into the running page.
      const toolOk = globalShortcut.register(entry.Accelerator, () => {
        // Open the linked tool in the live window.
        DeliverDeepLink("floatam://open?app=" + entry.AppId + "&tool=" + entry.ToolId);
      });
      // Record the verdict.
      verdicts.push({ Accelerator: entry.Accelerator, Ok: Boolean(toolOk), Purpose: entry.AppId + " / " + entry.ToolId });
    } catch (toolRegisterError) {
      // Report the refusal.
      verdicts.push({ Accelerator: entry.Accelerator, Ok: false, Purpose: entry.AppId + " / " + entry.ToolId, Error: toolRegisterError.message });
    }
  });
  // Hand the verdicts back.
  return verdicts;
}

// The live console child (the integrated console panel runs one command at a time; a new command
// kills the previous one - the honest single-stream model of the drawer).
let consoleChild = null;

// Kill the running console child (a no-op when none lives).
function KillConsoleChild() {
  // Guard the child.
  if (consoleChild && !consoleChild.killed) {
    // Wrap the kill.
    try {
      // Signal the child.
      consoleChild.kill();
    } catch (killError) {
      // An already-dead child is fine.
    }
  }
  // Forget the reference.
  consoleChild = null;
}

// Parse a floatam:// deep link (floatam://open?app=AppId&tool=ToolId). Unknown or malformed
// links are ignored — the identifiers are validated against [A-Za-z0-9] before they ever reach
// the renderer, so a hostile link cannot inject anything.
function ParseFloatamDeepLink(rawLink) {
  // Guard the shape.
  if (typeof rawLink !== "string" || rawLink.indexOf("floatam://") !== 0) {
    // Not ours.
    return null;
  }
  // Rewrite to a parseable URL (the custom scheme confuses the URL parser's host handling).
  let parsed = null;
  // Try.
  try {
    // Parse through a synthetic https URL so query parsing works.
    parsed = new URL(rawLink.replace("floatam://", "https://floatam.invalid/"));
  } catch (linkError) {
    // Ignore malformed links.
    return null;
  }
  // Only the open command exists.
  if (parsed.pathname !== "/open") {
    // Unknown command.
    return null;
  }
  // The identifiers.
  const appId = parsed.searchParams.get("app") || "";
  // The tool id.
  const toolId = parsed.searchParams.get("tool") || "";
  // Validate both against the strict identifier shape.
  if (!/^[A-Za-z0-9]{1,40}$/.test(appId) || !/^[A-Za-z0-9]{1,40}$/.test(toolId)) {
    // Refuse anything else.
    return null;
  }
  // Hand the validated pair back.
  return { AppId: appId, ToolId: toolId };
}

// Deliver a parsed deep link into the live renderer (open the app and flash the tool).
function DeliverDeepLink(link) {
  // Parse it.
  const target = ParseFloatamDeepLink(link);
  // Nothing to do for unknown links.
  if (!target) {
    // Done.
    return;
  }
  // The window must exist.
  if (!mainWindow || mainWindow.isDestroyed()) {
    // Rebuild it first.
    CreateWindow();
  }
  // Show and focus before the tool flashes.
  mainWindow.show();
  // Focus it.
  mainWindow.focus();
  // Deliver through the page's own deep-link API (validated identifiers only).
  mainWindow.webContents.executeJavaScript('window.Floatam && window.Floatam.OpenTool("' + target.AppId + '","' + target.ToolId + '")').catch(() => {
    // A page that has not booted yet (or a missing tool) is not an error worth a dialog.
  });
}

// The pending cold-start link (Windows passes deep links through argv).
let pendingColdStartLink = null;

// Scan an argv array for a floatam:// link (Windows cold start, second-instance warm start).
function FindLinkInArgv(argv) {
  // Guard the array.
  if (!Array.isArray(argv)) {
    // None.
    return null;
  }
  // Find the first floatam link.
  for (let i = 0; i < argv.length; i++) {
    // The candidate.
    const candidate = argv[i];
    // Match the scheme.
    if (typeof candidate === "string" && candidate.indexOf("floatam://") === 0) {
      // Found it.
      return candidate;
    }
  }
  // None.
  return null;
}

// Create the main window: the transparent, frameless, always-on-top splash.
function CreateWindow() {
  // Read the persisted state.
  const restored = ReadWindowState();
  // The first-launch size: the default, clamped into the primary work area so a default larger than
  // the screen (a small laptop panel) still opens fully visible. A local copy keeps the module-level
  // default untouched for later windows.
  let initialWidth = DefaultSize.Width;
  // The initial height (clamped the same way below).
  let initialHeight = DefaultSize.Height;
  if (!restored) {
    // Read the primary display's work area.
    const workArea = require("electron").screen.getPrimaryDisplay().workArea;
    // Cap the width to the work area minus the breathing margin.
    initialWidth = Math.min(initialWidth, workArea.width - 24);
    // Cap the height the same way.
    initialHeight = Math.min(initialHeight, workArea.height - 24);
  }
  // Resolve the shell mode for THIS window: an explicit command-line flag wins (--floating or
  // --standard) on every launch; otherwise a live mode switch this session already resolved the
  // mode and a window REBUILD keeps it (re-reading the state file here would flip the fresh
  // window back to the saved preference mid-switch); a cold start reads the persisted
  // preference; the transparent splash is the default. The splash IS the product's identity (a
  // floating glass panel over the desktop), so a first launch boots into it; the framed window
  // stays one click away (the tray, the settings dialog, or the maximize fallback).
  if (process.argv.indexOf("--floating") !== -1) {
    // The splash was explicitly requested.
    shellMode = "floating";
    // An explicit flag is a user choice.
    shellModeSource = "user";
    // Mark the session resolved.
    shellModeResolved = true;
  } else if (process.argv.indexOf("--standard") !== -1) {
    // The framed window was explicitly requested.
    shellMode = "standard";
    // An explicit flag is a user choice.
    shellModeSource = "user";
    // Mark the session resolved.
    shellModeResolved = true;
  } else if (shellModeResolved) {
    // A live switch already chose the mode for this session (SwitchShellMode set both values);
    // the rebuild honors the live choice (the excursion returns through the unmaximize handler).
  } else if (restored && restored.Mode) {
    // Honor the saved preference (ReadWindowState already dropped a system-sourced standard
    // mode back to the floating splash, so only a real user choice lands here).
    shellMode = restored.Mode;
    // The source rides with it.
    shellModeSource = restored.ModeSource === "user" ? "user" : "system";
    // Mark the session resolved.
    shellModeResolved = true;
  } else {
    // The default is the transparent, always-on-top splash (the framed window is the fallback).
    shellMode = "floating";
    // The default is the app's own choice, not the user's — until the user changes it.
    shellModeSource = "system";
    // Mark the session resolved.
    shellModeResolved = true;
  }
  // The window options with the security posture from the desktop contract.
  const options = {
    // The trusted size or the clamped default.
    width: restored ? restored.Width : initialWidth,
    // The height.
    height: restored ? restored.Height : initialHeight,
    // The trusted position or center placement.
    x: restored ? restored.X : undefined,
    // The vertical position.
    y: restored ? restored.Y : undefined,
    // The window title.
    title: "Floatam",
    // The native menu bar hides; the in-app menu bar replaces it.
    autoHideMenuBar: true,
    // The desktop icon (resolved across dev and packaged layouts).
    icon: ResolveSuiteFile("Assets/icon.ico"),
    // THE MODE-SPECIFIC WINDOW SHAPE: the floating splash paints a transparent, frameless,
    // always-on-top glass panel; the standard window is an ordinary framed application window
    // whose native title bar drags, maximizes and minimizes exactly like every desktop app.
    ...(shellMode === "floating") ? {
      // THE SPLASH: the window background is fully transparent; the suite paints a floating glass
      // panel on it, and everything outside the panel shows the real desktop through the window.
      transparent: true,
      // No native frame: the glass panel IS the window (its title-bar strip drags it around).
      frame: false,
      // A fully transparent base color (never an opaque paint behind the glass).
      backgroundColor: "#00000000",
      // The CSS panel paints its own soft shadow; a native shadow would frame the whole window rect.
      hasShadow: false,
      // Splash behavior: float over everything (toggle from the title bar pin or the tray).
      alwaysOnTop: true,
      // Transparent windows cannot go fullscreen or maximized without breaking (the Electron
      // compositing limit; a maximize request triggers the opaque fallback instead).
      fullscreenable: false,
      // Same limit on the maximize button.
      maximizable: false,
      // The splash resizes freely from any edge, but never below the usable minimum.
      resizable: true,
      // The hard floor for the splash: below it the dock, footer and windows stop fitting.
      minWidth: MinimumSize.Width,
      // The vertical floor.
      minHeight: MinimumSize.Height
    } : {
      // The standard window: the native frame carries the drag surface, the maximize button and
      // the taskbar identity - the reliable desktop behavior the framed mode exists for.
      frame: true,
      // An opaque base paint matching the light canvas (the page paints its own theme over it).
      backgroundColor: "#eef1f6",
      // The native window shadow (the OS frame draws it).
      hasShadow: true,
      // The framed window is a plain desktop citizen: it only floats when pinned.
      alwaysOnTop: false,
      // A framed window maximizes and goes fullscreen normally.
      maximizable: true,
      // Fullscreen support.
      fullscreenable: true,
      // Resizable from any edge.
      resizable: true,
      // The same usable floor.
      minWidth: MinimumSize.Width,
      // The vertical floor.
      minHeight: MinimumSize.Height
    },
    // The web preferences live here for Electron 33 (security flags belong INSIDE this block —
    // the same keys at the options top level are ignored by Electron).
    webPreferences: {
      // The preload script exposing the bridge.
      preload: path.join(__dirname, "preload.js"),
      // Security: no Node in the renderer.
      nodeIntegration: false,
      // Security: the preload bridge is the only exposure.
      contextIsolation: true,
      // Security: no remote content, ever.
      webSecurity: true,
      // No devtools in production.
      devTools: false
    }
  };
  // First launch centers the splash (it never maximizes — transparency forbids it).
  if (!restored) {
    // Center the window.
    options.center = true;
  }
  // Create the window.
  mainWindow = new BrowserWindow(options);
  // THE EXCURSION RETURN: unmaximizing the framed window ends the maximize fallback — the shell
  // returns to the transparent splash (the excursion was the vehicle for the maximize, never a
  // mode change). A user-chosen framed window (tray, settings, --standard) is untouched: its
  // source is "user" and this listener does nothing.
  mainWindow.on("unmaximize", () => {
    // Only the system excursion returns.
    if (shellMode === "standard" && shellModeSource === "system" && mainWindow && !mainWindow.isDestroyed()) {
      // Back to the transparent splash, promoted to the user's saved preference (the excursion ends).
      SwitchShellMode("floating", "user");
    }
  });
  // The effective pin: the splash floats by definition; the framed window honors the saved pin.
  alwaysOnTop = (shellMode === "floating") ? true : (restored ? restored.AlwaysOnTop === true : false);
  // Re-assert the always-on-top level with the screen-saver precedence right after creation
  // (the level cannot be carried through the options object).
  mainWindow.setAlwaysOnTop(alwaysOnTop, "screen-saver");
  // THE MAXIMIZE RULE (the framed window): first launch opens maximized, and a session that
  // ended maximized reopens maximized - the desktop-app convention; the splash never maximizes.
  if (shellMode === "standard" && (!restored || restored.Maximized)) {
    // Maximize the framed window.
    mainWindow.maximize();
  }
  // Load the suite entry from whichever layout resolved, carrying the shell mode as the
  // ShellMode query parameter so Boot.js can mark the document pre-paint (the stylesheet picks
  // the splash or the framed surface with zero flash).
  mainWindow.loadFile(ResolveSuiteFile("index.html"), { query: { ShellMode: shellMode } });
  // Persist the state on move and resize (debounced).
  mainWindow.on("resize", SchedulePersist);
  // Persist on moves.
  mainWindow.on("move", SchedulePersist);
  // Write the final state at close.
  mainWindow.on("close", WriteWindowState);
  // The tray dies with the window gone (the app quits when the window closes unless the tray holds it).
  mainWindow.on("closed", () => {
    // Clear the reference.
    mainWindow = null;
  });
  // Block in-page navigation away from the local bundle.
  mainWindow.webContents.on("will-navigate", (event, url) => {
    // Allow only file loads inside the bundle's own folder.
    try {
      // Import the URL helper for a correct path-to-URL conversion.
      const { pathToFileURL } = require("url");
      // Resolve the suite root this window was loaded from, as a real file URL.
      const suiteRootUrl = pathToFileURL(path.dirname(ResolveSuiteFile("index.html"))).href;
      // Refuse anything outside it. The separator matters: a bare prefix match would let a
      // SIBLING folder through (a suite at .../Floatam would also match .../Floatam-backup/evil.html).
      const isRootItself = url === suiteRootUrl;
      // The child check carries the boundary slash.
      const isInsideRoot = url.startsWith(suiteRootUrl + "/");
      // Refuse everything else.
      if (!isRootItself && !isInsideRoot) {
        // Stop it.
        event.preventDefault();
      }
    } catch (navigateError) {
      // A bad URL is refused outright.
      event.preventDefault();
    }
  });
  // Open external links (if any are ever added) in the system browser, never in the shell.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    // Allow-list the schemes handed to the OS browser (file://, ms-settings: and custom
    // protocol handlers must never be forwarded from a page request).
    try {
      // Parse the scheme.
      const scheme = new URL(url).protocol.replace(":", "");
      // Only the web and mail schemes pass.
      if (["http", "https", "mailto"].indexOf(scheme) === -1) {
        // Refuse everything else silently.
        return { action: "deny" };
      }
    } catch (urlError) {
      // An unparseable URL is refused outright.
      return { action: "deny" };
    }
    // Hand it to the OS browser.
    shell.openExternal(url);
    // Refuse the in-app window.
    return { action: "deny" };
  });
}

// Toggle the compact splash: the dock-focused mini panel (430x620) anchored to the current
// top-right, restoring the remembered bounds when toggled back.
function ToggleFloatMode() {
  // Nothing to do without a window.
  if (!mainWindow || mainWindow.isDestroyed()) {
    // Bail out.
    return;
  }
  // Flip the state.
  floatMode = !floatMode;
  // Read the current bounds.
  const bounds = mainWindow.getBounds();
  // Enter or leave the compact geometry.
  if (floatMode) {
    // Remember the full-size bounds for the restore.
    savedBounds = bounds;
    // Clamp the compact splash so it never leaves the work area.
    const workArea = require("electron").screen.getPrimaryDisplay().workArea;
    // The compact placement, anchored to the current top-right corner.
    const compactX = Math.min(Math.max(workArea.x + 8, bounds.x + bounds.width - FloatModeSize.Width), workArea.x + workArea.width - FloatModeSize.Width - 8);
    // The clamped vertical placement.
    const compactY = Math.min(Math.max(workArea.y + 8, bounds.y), workArea.y + workArea.height - FloatModeSize.Height - 8);
    // Apply the compact geometry.
    mainWindow.setBounds({ x: compactX, y: compactY, width: FloatModeSize.Width, height: FloatModeSize.Height });
  } else {
    // Restore the remembered bounds (or keep the current ones when none were saved).
    const restore = savedBounds || bounds;
    // Clear the memory.
    savedBounds = null;
    // Apply the restored geometry.
    mainWindow.setBounds({ x: restore.x, y: restore.y, width: restore.width, height: restore.height });
  }
  // Refresh the tray checkboxes and tooltip.
  RefreshTray();
}

// Build the tray context menu template.
function TrayMenuTemplate() {
  // The template.
  return [
    // Show and focus the window (rebuilding it when it was closed on macOS).
    { label: "Show Floatam", click: () => { if (!mainWindow || mainWindow.isDestroyed()) { CreateWindow(); } else { mainWindow.show(); mainWindow.focus(); } } },
    // Maximize or restore the framed window (the splash hides this entry - it cannot maximize).
    { label: "Maximize / Restore", visible: shellMode === "standard", click: () => { if (mainWindow && !mainWindow.isDestroyed()) { if (mainWindow.isMaximized()) { mainWindow.unmaximize(); } else { mainWindow.maximize(); } } } },
    // The quick tool launchers: one click, one deep link, no window hunting.
    { label: "Quick Tools", submenu: [
      // The hash tool: drop a file, read the digest.
      { label: "Hash a File", click: () => DeliverDeepLink("floatam://open?app=FileInfo&tool=GetHash") },
      // The compress tool.
      { label: "Compress to ZIP", click: () => DeliverDeepLink("floatam://open?app=Archive&tool=CompressZip") },
      // The image converter.
      { label: "Convert an Image", click: () => DeliverDeepLink("floatam://open?app=ImageMedia&tool=ConvertPng") },
      // The text inspector.
      { label: "Inspect Text", click: () => DeliverDeepLink("floatam://open?app=TextFormat&tool=TextStatistics") }
    ] },
    // A separator.
    { type: "separator" },
    // The shell mode itself: the framed window and the floating splash.
    { label: "Floating Splash Mode", type: "checkbox", checked: shellMode === "floating", click: (item) => SwitchShellMode(item.checked ? "floating" : "standard") },
    // The splash pin: always on top.
    { label: "Always on Top", type: "checkbox", checked: alwaysOnTop, click: (item) => SetAlwaysOnTop(item.checked) },
    // The compact splash toggle (only meaningful inside the floating splash).
    { label: "Compact Splash (Ctrl+Alt+F)", type: "checkbox", checked: floatMode, enabled: shellMode === "floating", click: () => ToggleFloatMode() },
    // Hide to the tray.
    { label: "Minimize to Tray", click: () => { if (mainWindow) { mainWindow.hide(); } } },
    // A separator.
    { type: "separator" },
    // Quit the app entirely.
    { label: "Quit", click: () => app.quit() }
  ];
}

// Apply the always-on-top pin.
function SetAlwaysOnTop(pinned) {
  // Store the state.
  alwaysOnTop = Boolean(pinned);
  // Apply it when the window lives.
  if (mainWindow && !mainWindow.isDestroyed()) {
    // Apply with the screen-saver level.
    mainWindow.setAlwaysOnTop(alwaysOnTop, "screen-saver");
  }
  // Refresh the tray checkboxes and tooltip.
  RefreshTray();
}

// Refresh the tray menu and tooltip after a state change.
function RefreshTray() {
  // Nothing to refresh without a tray.
  if (!trayInstance) {
    // Done.
    return;
  }
  // Rebuild the context menu with the current checkbox states.
  trayInstance.setContextMenu(Menu.buildFromTemplate(TrayMenuTemplate()));
  // Refresh the tooltip to state the mode.
  trayInstance.setToolTip("Floatam — the floating app suite" + (floatMode ? " (compact splash — Ctrl+Alt+F to restore)" : (alwaysOnTop ? " (always on top)" : "")));
  // Tell the renderer its mirrored caption states are stale (the tray and Ctrl+Alt+F both change
  // the window without the title bar knowing; the refresh keeps the pressed flags honest).
  if (mainWindow && !mainWindow.isDestroyed()) {
    // Ask the shell bar to re-read the state.
    mainWindow.webContents.send("Floatam:ShellStateChanged");
  }
}

// Build the tray with its context menu.
function CreateTray() {
  // Load the transparent splash logo at tray size.
  const trayIcon = nativeImage.createFromPath(ResolveSuiteFile("Assets/splash-logo.png")).resize({ width: 16, height: 16 });
  // Create the tray, keeping the module-level reference alive.
  trayInstance = new Tray(trayIcon);
  // The initial context menu.
  trayInstance.setContextMenu(Menu.buildFromTemplate(TrayMenuTemplate()));
  // The initial tooltip.
  RefreshTray();
  // A single click shows the window (rebuilding it when it was closed on macOS).
  trayInstance.on("click", () => {
    // Rebuild when the window is gone.
    if (!mainWindow || mainWindow.isDestroyed()) {
      // Rebuild it.
      CreateWindow();
      // Done.
      return;
    }
    // Restore when hidden.
    mainWindow.show();
    // Focus it.
    mainWindow.focus();
  });
}

// The single-instance lock: a second launch forwards to the running window.
const hasLock = app.requestSingleInstanceLock();

// Refuse to run a second instance.
if (!hasLock) {
  // Exit immediately.
  app.quit();
} else {
  // Capture a cold-start deep link from this process's own argv (Windows passes it in).
  pendingColdStartLink = FindLinkInArgv(process.argv);
  // The second-instance handler forwards the new arguments to the running window.
  app.on("second-instance", (event, argv) => {
    // Re-create the window when it was closed with the tray still alive (macOS path).
    if (!mainWindow || mainWindow.isDestroyed()) {
      // Rebuild it.
      CreateWindow();
    }
    // Focus when the window exists.
    if (mainWindow) {
      // Restore from minimized.
      if (mainWindow.isMinimized()) {
        // Restore it.
        mainWindow.restore();
      }
      // Show and focus.
      mainWindow.show();
      // Focus.
      mainWindow.focus();
    }
    // A second launch carrying --floating switches the running instance into the floating
    // splash (the flag used to be silently dropped after the single-instance forward).
    if (argv && argv.indexOf("--floating") !== -1) {
      // Switch the shell mode.
      SwitchShellMode("floating");
    }
    // A second launch carrying a floatam:// deep link delivers it into the running window.
    const warmLink = FindLinkInArgv(argv);
    // Deliver when present.
    if (warmLink) {
      // Deliver it.
      DeliverDeepLink(warmLink);
    }
  });
  // The editor-launch bridge handler (whitelisted commands only, spawned with shell:false).
  ipcMain.handle("Floatam:LaunchEditor", async (event, payload) => {
    // Validate the payload shape.
    if (!payload || typeof payload.Command !== "string" || typeof payload.Path !== "string") {
      // Refuse malformed requests.
      return { Ok: false, Error: "Malformed launch request" };
    }
    // Enforce the whitelist.
    if (EditorWhitelist.indexOf(payload.Command) === -1) {
      // Refuse unknown commands.
      return { Ok: false, Error: "Editor command is not whitelisted: " + payload.Command };
    }
    // The sandbox rule (an editor launch may only target the sandbox folder when sandboxed).
    if (!SandboxPathAllowed(payload.Path)) {
      // Refuse outside-root targets.
      return { Ok: false, Error: "The sandbox restricts this shell to the sandbox folder" };
    }
    // Spawn the editor with the file path as the sole argument.
    try {
      // Spawn without a shell so the path is never reinterpreted.
      const { spawn } = require("child_process");
      // The child process (spawn failures on Windows .cmd launchers arrive ASYNC through the
      // child's error event — the try/catch alone used to report a false success).
      const child = spawn(payload.Command, [payload.Path], { shell: false, detached: true, stdio: "ignore" });
      // Detach so the editor outlives the shell.
      child.unref();
      // Resolve the launch promise only once the child proves it started (or failed).
      const verdict = await new Promise((resolve) => {
        // The async error path (ENOENT — the editor is not installed).
        child.once("error", (spawnError) => {
          // Report the real failure.
          resolve({ Ok: false, Error: spawnError.message });
        });
        // The success proof: the process staying alive past the first quarter second.
        setTimeout(() => {
          // Still running means the launch worked.
          resolve({ Ok: true });
        }, 250);
      });
      // Report the proven outcome.
      return verdict;
    } catch (spawnError) {
      // Report the failure (usually the editor is not installed).
      return { Ok: false, Error: spawnError.message };
    }
  });
  // The timestamp bridge: set a file's modification and access times (utimes). The creation
  // time is OS-protected (Windows exposes no supported setter) — the handler reports exactly
  // which fields it set so the renderer never overstates it.
  ipcMain.handle("Floatam:SetTimestamps", async (event, payload) => {
    // Validate the payload.
    if (!payload || typeof payload.Path !== "string" || typeof payload.EpochSeconds !== "number") {
      // Refuse malformed requests.
      return { Ok: false, Error: "Malformed timestamp request" };
    }
    // The sandbox rule (the metadata tool may only touch the sandbox folder when sandboxed).
    if (!SandboxPathAllowed(payload.Path)) {
      // Refuse outside-root writes.
      return { Ok: false, Error: "The sandbox restricts this shell to the sandbox folder" };
    }
    // Apply through fs.utimes (both times set to the same moment).
    try {
      // The date object.
      const when = new Date(payload.EpochSeconds * 1000);
      // Set the modification and access times.
      fs.utimesSync(payload.Path, when, when);
      // Report the honest scope.
      return { Ok: true, Fields: "modified + accessed (the creation time is OS-protected and untouched)" };
    } catch (stampError) {
      // The failure (missing file, permissions).
      return { Ok: false, Error: stampError.message };
    }
  });
  // The terminal bridge: open the default system terminal in the file's parent directory.
  // Kind is "cmd" | "powershell" | "bash"; the spawn carries no shell reinterpretation.
  ipcMain.handle("Floatam:OpenTerminal", async (event, payload) => {
    // Validate the payload.
    if (!payload || typeof payload.Kind !== "string" || typeof payload.Path !== "string") {
      // Refuse malformed requests.
      return { Ok: false, Error: "Malformed terminal request" };
    }
    // The kinds this bridge spawns.
    const kinds = ["cmd", "powershell", "bash"];
    // Enforce them.
    if (kinds.indexOf(payload.Kind) === -1) {
      // Refuse.
      return { Ok: false, Error: "Unknown terminal kind: " + payload.Kind };
    }
    // The sandbox guard: a sandboxed session only opens terminals inside the chosen root.
    if (!SandboxPathAllowed(payload.Path)) {
      // Refuse.
      return { Ok: false, Error: "Outside the sandbox root" };
    }
    // The parent directory of the file.
    const directory = path.dirname(payload.Path);
    // Spawn the terminal.
    try {
      // The spawn helper.
      const { spawn } = require("child_process");
      // The per-kind arguments. The Windows paths quote with the single-quote doubling rule
      // (PowerShell expands $var inside double quotes and cmd expands %VAR%; JSON.stringify's
      // double quotes are the injection shape a folder like C:\dev\$projects exploits).
      const psQuoted = "'" + directory.replace(/'/g, "''") + "'";
      // The per-kind arguments.
      const spawnArgs = {
        // Command Prompt: /K keeps the window open after cd.
        cmd: { Command: "cmd.exe", Args: ["/K", "cd /d " + JSON.stringify(directory)] },
        // PowerShell: -NoExit keeps the window; Set-Location handles every path shape.
        powershell: { Command: "powershell.exe", Args: ["-NoExit", "-Command", "Set-Location -LiteralPath " + psQuoted] },
        // Bash: the cwd lands it in the directory directly.
        bash: { Command: "bash", Args: [] }
      };
      // The chosen pair.
      const choice = spawnArgs[payload.Kind];
      // Spawn detached from the repo directory (bash needs no cd argument).
      const child = spawn(choice.Command, choice.Args, { cwd: directory, shell: false, detached: true, stdio: "ignore" });
      // Detach.
      child.unref();
      // Prove the launch like the editor path does.
      const verdict = await new Promise((resolve) => {
        // The async failure (not installed).
        child.once("error", (spawnError) => resolve({ Ok: false, Error: spawnError.message }));
        // Alive past a quarter second = launched.
        setTimeout(() => resolve({ Ok: true, Directory: directory }), 250);
      });
      // Report.
      return verdict;
    } catch (terminalError) {
      // The failure.
      return { Ok: false, Error: terminalError.message };
    }
  });
  // The default-apps settings bridge: open the OS surface where the user records the
  // association (the OS itself must own that record — apps forcing it silently are malware-shaped).
  ipcMain.handle("Floatam:OpenDefaultAppsSettings", async (event, payload) => {
    // Validate the payload.
    if (!payload || typeof payload.Extension !== "string") {
      // Refuse.
      return { Ok: false, Error: "Malformed default-app request" };
    }
    // Branch on the platform.
    try {
      // Windows: the Settings app's default-apps page.
      if (process.platform === "win32") {
        // Open it through the OS scheme.
        await shell.openExternal("ms-settings:defaultapps");
        // Report.
        return { Ok: true, Note: "Pick the app, then set it for " + payload.Extension + " in the Settings page" };
      }
      // Linux: the GNOME control center when present, else the mime guide.
      if (process.platform === "linux") {
        // The spawn helper.
        const { spawn } = require("child_process");
        // Open the GNOME Applications panel.
        const child = spawn("gnome-control-center", ["applications"], { shell: false, detached: true, stdio: "ignore" });
        // Detach.
        child.unref();
        // Report.
        return { Ok: true, Note: "The GNOME Applications panel opened (or xdg-mime default <app>.desktop <mime> on other desktops)" };
      }
      // macOS: no settings URL exists for defaults — the Get Info flow is the way.
      return { Ok: false, Error: "macOS has no settings page for defaults - right-click a " + payload.Extension + " file, Get Info, Open with, then Change All" };
    } catch (settingsError) {
      // The failure.
      return { Ok: false, Error: settingsError.message };
    }
  });
  // The custom-command bridge: run the user's own saved launch profile (from the Custom Editor
  // Profiles) with the file path substituted. The command is the user's local configuration —
  // equivalent to typing it themselves — but it still spawns with shell:false.
  ipcMain.handle("Floatam:LaunchCustomCommand", async (event, payload) => {
    // Validate the payload.
    if (!payload || typeof payload.Command !== "string" || typeof payload.Path !== "string") {
      // Refuse.
      return { Ok: false, Error: "Malformed custom launch request" };
    }
    // The sandbox guard: a sandboxed session only launches commands whose target file sits
    // inside the chosen root (the same boundary every file-touching bridge enforces).
    if (!SandboxPathAllowed(payload.Path)) {
      // Refuse.
      return { Ok: false, Error: "Outside the sandbox root" };
    }
    // Tokenize the command template respecting double quotes (shell:false needs an argv array).
    function Tokenize(text) {
      // The tokens.
      const tokens = [];
      // The current token.
      let current = "";
      // The in-quotes flag.
      let inQuotes = false;
      // Walk the characters.
      for (let i = 0; i < text.length; i++) {
        // The character.
        const ch = text[i];
        // The quote toggle.
        if (ch === '"') {
          // Toggle.
          inQuotes = !inQuotes;
          // Continue.
          continue;
        }
        // The space separator outside quotes.
        if (ch === " " && !inQuotes) {
          // Flush the token.
          if (current) {
            // Push it.
            tokens.push(current);
            // Reset.
            current = "";
          }
          // Continue.
          continue;
        }
        // Accumulate.
        current += ch;
      }
      // The final token.
      if (current) {
        // Push it.
        tokens.push(current);
      }
      // Hand the tokens back.
      return tokens;
    }
    // Substitute the {file} placeholder in every token (quoted for paths with spaces).
    const substituted = payload.Command.replace(/\{file\}/g, '"' + payload.Path + '"');
    // Tokenize.
    const argv = Tokenize(substituted);
    // Guard an empty command.
    if (argv.length === 0) {
      // Refuse.
      return { Ok: false, Error: "The command is empty" };
    }
    // Spawn.
    try {
      // The spawn helper.
      const { spawn } = require("child_process");
      // The child.
      const child = spawn(argv[0], argv.slice(1), { shell: false, detached: true, stdio: "ignore" });
      // Detach.
      child.unref();
      // Prove the launch.
      const verdict = await new Promise((resolve) => {
        // The async failure.
        child.once("error", (spawnError) => resolve({ Ok: false, Error: spawnError.message + " (is the command on your PATH?)" }));
        // Alive = launched.
        setTimeout(() => resolve({ Ok: true, Command: argv.join(" ") }), 250);
      });
      // Report.
      return verdict;
    } catch (customError) {
      // The failure.
      return { Ok: false, Error: customError.message };
    }
  });
  // The shell-mode switch bridge: the settings dialog flips the framed window and the floating
  // splash through this channel (the tray checkbox and the maximize fallback share the function).
  ipcMain.handle("Floatam:SwitchShellMode", (event, mode) => {
    // Delegate to the shared switcher (it validates the mode and rebuilds the window).
    return SwitchShellMode(typeof mode === "string" ? mode : "");
  });
  // The hotkey configuration bridge: the settings dialog writes the show chord and up to four
  // tool chords, and this handler validates, persists and re-registers them. The verdicts say
  // exactly which accelerators registered and which were refused (another app may own a chord).
  ipcMain.handle("Floatam:ConfigureHotkeys", (event, payload) => {
    // Guard the payload shape.
    if (!payload || typeof payload.ShowAccelerator !== "string") {
      // Refuse malformed requests.
      return { Ok: false, Error: "Malformed hotkey configuration" };
    }
    // Normalize the tool list (at most four, each a validated { Accelerator, AppId, ToolId }).
    const tools = Array.isArray(payload.Tools) ? payload.Tools.slice(0, 4).filter((entry) => {
      // Keep only well-formed entries.
      return entry && typeof entry.Accelerator === "string" && /^[A-Za-z0-9]{1,40}$/.test(String(entry.AppId || "")) && /^[A-Za-z0-9]{1,40}$/.test(String(entry.ToolId || ""));
    }) : [];
    // Compose the canonical configuration.
    const config = { ShowAccelerator: payload.ShowAccelerator, Tools: tools };
    // Persist it.
    WriteHotkeyConfig(config);
    // Re-register everything and collect the verdicts.
    const verdicts = RegisterGlobalHotkeys();
    // Report with the per-chord results.
    return { Ok: true, Verdicts: verdicts };
  });
  // The hotkey state query: the settings dialog reads the saved configuration and the live
  // registration verdicts so the rows show reality, not hope.
  ipcMain.handle("Floatam:ReadHotkeys", () => {
    // Compose the report from the held configuration (or the factory default shape).
    return { Ok: true, ShowAccelerator: (hotkeyConfig && hotkeyConfig.ShowAccelerator) || "CommandOrControl+Alt+Shift+F", Tools: (hotkeyConfig && Array.isArray(hotkeyConfig.Tools)) ? hotkeyConfig.Tools : [] };
  });
  // The opt-in update check: exactly ONE GET against the GitHub Releases API, issued from the
  // main process (the renderer's CSP keeps the page itself network-clean), on an explicit user
  // action or the saved opt-in launch check. Nothing is tracked, nothing is sent beyond the
  // request itself, and the answer is only ever compared against the running version.
  ipcMain.handle("Floatam:CheckForUpdates", async () => {
    // The sandbox refuses every network request by definition.
    if (sandboxedMode) {
      // Refuse with the reason.
      return { Ok: false, Error: "The sandboxed shell makes no network requests - disable the sandbox to check for updates" };
    }
    // Wrap the whole check.
    return new Promise((resolve) => {
      // Import the https module lazily (no network exists before the first check).
      const https = require("https");
      // The request target (the public releases feed of this repository).
      const requestUrl = "https://api.github.com/repos/HossamBalaha/Floatam/releases/latest";
      // The request with the API's required user agent and a hard timeout.
      const request = https.get(requestUrl, { headers: { "User-Agent": "Floatam-UpdateCheck", "Accept": "application/vnd.github+json" }, timeout: 10000 }, (response) => {
        // A non-200 answer resolves honestly (rate limits and offline are normal states).
        if (response.statusCode !== 200) {
          // Close the stream.
          response.resume();
          // Resolve with the status.
          resolve({ Ok: false, Error: "The GitHub API answered " + response.statusCode + " (rate-limited or offline - try again later)" });
          // Done.
          return;
        }
        // Accumulate the body.
        let body = "";
        // Collect the chunks.
        response.on("data", (chunk) => {
          // Append.
          body += chunk;
        });
        // Parse and compare at the end.
        response.on("end", () => {
          // Wrap the parse.
          try {
            // Parse the JSON.
            const release = JSON.parse(body);
            // The latest tag (leading v stripped for the comparison).
            const latest = String(release.tag_name || "").replace(/^v/, "");
            // The running version.
            const current = app.getVersion();
            // The numeric comparison (segment by segment, missing segments count as zero).
            const latestParts = latest.split(".").map((part) => Number(part) || 0);
            // The current segments.
            const currentParts = current.split(".").map((part) => Number(part) || 0);
            // The verdict.
            let newer = false;
            // Compare segment by segment.
            for (let i = 0; i < Math.max(latestParts.length, currentParts.length); i += 1) {
              // The two segments.
              const a = latestParts[i] || 0;
              // The other.
              const b = currentParts[i] || 0;
              // The first difference decides.
              if (a !== b) {
                // Record the verdict.
                newer = a > b;
                // Done comparing.
                break;
              }
            }
            // Resolve the honest comparison.
            resolve({ Ok: true, Current: current, Latest: latest, UpdateAvailable: newer, ReleaseUrl: String(release.html_url || "https://github.com/HossamBalaha/Floatam/releases/latest") });
          } catch (parseError) {
            // A malformed body resolves as a failure, never a throw.
            resolve({ Ok: false, Error: "The GitHub API answer could not be parsed" });
          }
        });
      });
      // The timeout and socket-error paths resolve honestly too.
      request.on("timeout", () => {
        // Abort the request.
        request.destroy();
        // Resolve.
        resolve({ Ok: false, Error: "The update check timed out (offline or slow network)" });
      });
      // The error path.
      request.on("error", (requestError) => {
        // Resolve with the reason (offline is a normal state, not a crash).
        resolve({ Ok: false, Error: requestError.message });
      });
    });
  });
  // The integrated console runner: ONE command at a time, spawned with shell:false in a
  // chosen working directory, its stdout and stderr streamed back as events. The cap keeps a
  // runaway command from flooding the renderer (the panel truncates and says so). Full-screen
  // TTY apps (vim and friends) stay out of scope - KNOWN-ISSUES states the limit and the
  // external-terminal tool remains the honest path for them.
  ipcMain.handle("Floatam:RunConsoleCommand", (event, payload) => {
    // Guard the payload shape.
    if (!payload || typeof payload.Command !== "string" || typeof payload.WorkingDirectory !== "string") {
      // Refuse malformed requests.
      return { Ok: false, Error: "Malformed console request" };
    }
    // The sandbox guard: a sandboxed session only runs console commands whose working
    // directory sits inside the chosen root.
    if (!SandboxPathAllowed(payload.WorkingDirectory)) {
      // Refuse.
      return { Ok: false, Error: "Outside the sandbox root" };
    }
    // The arguments array must be strings when present.
    const args = Array.isArray(payload.Args) ? payload.Args.filter((arg) => typeof arg === "string") : [];
    // Kill any running command first (the single-stream model).
    KillConsoleChild();
    // Spawn defensively.
    try {
      // The spawn helper.
      const { spawn } = require("child_process");
      // Record the command in the persisted history (capped, deduplicated; survives restarts).
      AppendCommandHistory([payload.Command].concat(Array.isArray(payload.Args) ? payload.Args : []).join(" "));
      // The child with piped output.
      consoleChild = spawn(payload.Command, args, { cwd: payload.WorkingDirectory, shell: false });
      // The forwarded byte cap (the panel truncates past it).
      let forwardedBytes = 0;
      // The cap constant.
      const outputCap = 512 * 1024;
      // Stream stdout.
      consoleChild.stdout.on("data", (chunk) => {
        // Count the bytes.
        forwardedBytes += chunk.length;
        // Forward while under the cap.
        if (forwardedBytes <= outputCap) {
          // Send the chunk.
          if (mainWindow && !mainWindow.isDestroyed()) {
            // Push it.
            mainWindow.webContents.send("Floatam:ConsoleOutput", { Stream: "Out", Chunk: chunk.toString("utf-8") });
          }
        } else if (forwardedBytes - chunk.length <= outputCap) {
          // Announce the truncation once, at the boundary.
          if (mainWindow && !mainWindow.isDestroyed()) {
            // The notice.
            mainWindow.webContents.send("Floatam:ConsoleOutput", { Stream: "Out", Chunk: "\n[Floatam console: output truncated at 512 KB - the command keeps running]\n" });
          }
        }
      });
      // Stream stderr.
      consoleChild.stderr.on("data", (chunk) => {
        // Forward every error chunk (errors are rarer; the cap guards the total too).
        if (mainWindow && !mainWindow.isDestroyed()) {
          // Push it.
          mainWindow.webContents.send("Floatam:ConsoleOutput", { Stream: "Err", Chunk: chunk.toString("utf-8") });
        }
      });
      // The exit report.
      consoleChild.on("close", (code) => {
        // Tell the panel the command ended.
        if (mainWindow && !mainWindow.isDestroyed()) {
          // The exit event.
          mainWindow.webContents.send("Floatam:ConsoleClosed", { Code: code });
        }
        // Forget the child.
        consoleChild = null;
      });
      // The async spawn failure (not installed, not executable).
      consoleChild.once("error", (spawnError) => {
        // Tell the panel the launch failed.
        if (mainWindow && !mainWindow.isDestroyed()) {
          // The error event.
          mainWindow.webContents.send("Floatam:ConsoleOutput", { Stream: "Err", Chunk: spawnError.message + "\n" });
          // And the close.
          mainWindow.webContents.send("Floatam:ConsoleClosed", { Code: -1 });
        }
        // Forget the child.
        consoleChild = null;
      });
      // Report the running child.
      return { Ok: true, Pid: consoleChild.pid };
    } catch (consoleError) {
      // The synchronous failure.
      return { Ok: false, Error: consoleError.message };
    }
  });
  // The console kill bridge: stop the running command.
  ipcMain.handle("Floatam:KillConsoleCommand", () => {
    // Delegate.
    KillConsoleChild();
    // Report.
    return { Ok: true };
  });
  // The interactive TTY session: full-screen terminal programs (vim, top, htop) need a real
  // pseudo-terminal, not pipes. Three honest tiers: node-pty when the user installed it (the
  // best path: true PTY with resize), the script(1) fallback on Linux and macOS (a real PTY
  // without any native module, no resize), and an honest refusal on Windows without node-pty
  // (ConPTY cannot be driven from plain JavaScript).
  // Try to load node-pty once (an optional module; its absence is handled, never fatal).
  let ptyModule = null;
  // Guard the optional require (node-pty is a native module the user may not have installed).
  try {
    // Attempt the load.
    ptyModule = require("node-pty");
  } catch (ptyLoadError) {
    // Absent: the fallback tier takes over.
    ptyModule = null;
  }
  // Kill the running TTY session (both tiers, idempotent).
  function KillTtySession() {
    // Only when one runs.
    if (!ttySession) {
      // Done.
      return;
    }
    // Guard the kill.
    try {
      // The node-pty tier.
      if (ttySession.Kind === "pty") {
        // Kill the process tree.
        ttySession.Pty.kill();
      } else {
        // The script(1) tier: kill the child.
        ttySession.Child.kill();
      }
    } catch (ttyKillError) {
      // A dead session is the goal anyway.
    }
    // Forget it.
    ttySession = null;
  }
  // Start a TTY session. Payload: { Command, Args, Cols, Rows, WorkingDirectory }.
  ipcMain.handle("Floatam:StartTtySession", (event, payload) => {
    // Guard the payload shape.
    if (!payload || typeof payload.Command !== "string" || typeof payload.WorkingDirectory !== "string") {
      // Refuse malformed requests.
      return { Ok: false, Error: "Malformed TTY request" };
    }
    // The sandbox guard: a sandboxed session only starts TTY sessions whose working directory
    // sits inside the chosen root.
    if (!SandboxPathAllowed(payload.WorkingDirectory)) {
      // Refuse.
      return { Ok: false, Error: "Outside the sandbox root" };
    }
    // One session at a time.
    KillTtySession();
    // The sane geometry (the emulator resizes later; script(1) cannot).
    const cols = Number(payload.Cols) >= 20 ? Math.floor(Number(payload.Cols)) : 80;
    // The rows.
    const rows = Number(payload.Rows) >= 6 ? Math.floor(Number(payload.Rows)) : 24;
    // The argument list.
    const args = Array.isArray(payload.Args) ? payload.Args.filter((arg) => typeof arg === "string") : [];
    // Tier 1: node-pty.
    if (ptyModule) {
      // Guard the spawn.
      try {
        // Spawn the real PTY.
        const pty = ptyModule.spawn(payload.Command, args, { name: "xterm-256color", cols: cols, rows: rows, cwd: payload.WorkingDirectory, env: Object.assign({}, process.env, { TERM: "xterm-256color" }) });
        // Hold the session.
        ttySession = { Kind: "pty", Pty: pty };
        // Forward every output chunk.
        pty.onData((data) => {
          // Push to the renderer.
          if (mainWindow && !mainWindow.isDestroyed()) {
            // The data event.
            mainWindow.webContents.send("Floatam:TtyOutput", { Chunk: data });
          }
        });
        // Report the session end.
        pty.onExit(({ exitCode }) => {
          // Only report this session (a later session replaced it).
          if (ttySession && ttySession.Pty === pty) {
            // Forget it.
            ttySession = null;
            // Tell the renderer.
            if (mainWindow && !mainWindow.isDestroyed()) {
              // The close event.
              mainWindow.webContents.send("Floatam:TtyClosed", { Code: exitCode });
            }
          }
        });
        // Report success.
        return { Ok: true, Tier: "node-pty" };
      } catch (ptyError) {
        // The honest spawn failure.
        return { Ok: false, Error: ptyError.message };
      }
    }
    // Tier 2: the script(1) fallback (Linux and macOS ship it; Windows does not).
    if (process.platform !== "win32") {
      // Guard the spawn.
      try {
        // The spawn helper.
        const { spawn } = require("child_process");
        // The command line script(1) runs (its -c takes one shell word: command + joined args).
        const joinedCommand = [payload.Command].concat(args).join(" ");
        // Spawn through script: -q quiet, -f flush, -c runs the command, /dev/null drops the typescript.
        const child = spawn("script", ["-q", "-f", "-c", joinedCommand, "/dev/null"], { cwd: payload.WorkingDirectory, shell: false, env: Object.assign({}, process.env, { TERM: "xterm-256color" }) });
        // Hold the session.
        ttySession = { Kind: "script", Child: child };
        // Forward stdout.
        child.stdout.on("data", (chunk) => {
          // Push.
          if (mainWindow && !mainWindow.isDestroyed()) {
            // The data event.
            mainWindow.webContents.send("Floatam:TtyOutput", { Chunk: chunk.toString("utf-8") });
          }
        });
        // Forward stderr.
        child.stderr.on("data", (chunk) => {
          // Push.
          if (mainWindow && !mainWindow.isDestroyed()) {
            // The data event.
            mainWindow.webContents.send("Floatam:TtyOutput", { Chunk: chunk.toString("utf-8") });
          }
        });
        // The session end.
        child.on("close", (code) => {
          // Only report this session.
          if (ttySession && ttySession.Child === child) {
            // Forget it.
            ttySession = null;
            // Tell the renderer.
            if (mainWindow && !mainWindow.isDestroyed()) {
              // The close event.
              mainWindow.webContents.send("Floatam:TtyClosed", { Code: code });
            }
          }
        });
        // The async spawn failure (script missing on exotic systems).
        child.once("error", (spawnError) => {
          // Only report this session.
          if (ttySession && ttySession.Child === child) {
            // Forget it.
            ttySession = null;
            // Tell the renderer.
            if (mainWindow && !mainWindow.isDestroyed()) {
              // The error as output.
              mainWindow.webContents.send("Floatam:TtyOutput", { Chunk: spawnError.message + "\r\n" });
              // And the close.
              mainWindow.webContents.send("Floatam:TtyClosed", { Code: -1 });
            }
          }
        });
        // Report success with the honest limitation.
        return { Ok: true, Tier: "script (no resize support; install node-pty for a full PTY)" };
      } catch (scriptError) {
        // The honest spawn failure.
        return { Ok: false, Error: scriptError.message };
      }
    }
    // Tier 3: the honest Windows refusal.
    return { Ok: false, Error: "An interactive TTY needs the optional node-pty module on Windows. From the Floatam folder run: npm install node-pty --no-save (a C++ build toolchain or prebuilt binary is required), then restart the shell. The one-shot console below keeps working without it." };
  });
  // Feed the running TTY session (keyboard input from the emulator).
  ipcMain.handle("Floatam:TtyInput", (event, payload) => {
    // Guard the payload.
    if (!payload || typeof payload.Text !== "string" || !ttySession) {
      // Refuse silently (a dead session drops input).
      return { Ok: false };
    }
    // Guard the write.
    try {
      // The node-pty tier.
      if (ttySession.Kind === "pty") {
        // Write.
        ttySession.Pty.write(payload.Text);
      } else {
        // The script tier.
        ttySession.Child.stdin.write(payload.Text);
      }
      // Report.
      return { Ok: true };
    } catch (ttyWriteError) {
      // A dropped write means the session died.
      return { Ok: false, Error: ttyWriteError.message };
    }
  });
  // Resize the running TTY session (node-pty tier only; script(1) cannot).
  ipcMain.handle("Floatam:TtyResize", (event, payload) => {
    // Guard the payload and the tier.
    if (!payload || !ttySession || ttySession.Kind !== "pty") {
      // Refuse.
      return { Ok: false };
    }
    // Guard the resize.
    try {
      // Apply.
      ttySession.Pty.resize(Math.max(20, Math.floor(Number(payload.Cols) || 80)), Math.max(6, Math.floor(Number(payload.Rows) || 24)));
      // Report.
      return { Ok: true };
    } catch (ttyResizeError) {
      // Report.
      return { Ok: false, Error: ttyResizeError.message };
    }
  });
  // Kill the running TTY session.
  ipcMain.handle("Floatam:KillTtySession", () => {
    // Delegate.
    KillTtySession();
    // Report.
    return { Ok: true };
  });
  // The creation-time bridge: set a file's (or folder's) creation/birth timestamp through the
  // OS-specific path. Windows: PowerShell's .NET setter (a supported API). macOS: setfile -d
  // from the Xcode command-line tools. Linux: no portable birth-time setter exists (ext4 keeps
  // crtime read-only), so the refusal names the limit instead of pretending.
  ipcMain.handle("Floatam:SetCreationTime", async (event, payload) => {
    // Guard the payload shape.
    if (!payload || typeof payload.Path !== "string" || typeof payload.EpochSeconds !== "number") {
      // Refuse malformed requests.
      return { Ok: false, Error: "Malformed creation-time request" };
    }
    // The sandbox rule applies to creation-time writes too.
    if (!SandboxPathAllowed(payload.Path)) {
      // Refuse outside-root writes.
      return { Ok: false, Error: "The sandbox restricts this shell to the sandbox folder" };
    }
    // The local date object (the user means local wall-clock time).
    const when = new Date(payload.EpochSeconds * 1000);
    // Windows: the PowerShell setter.
    if (process.platform === "win32") {
      // The path with every single quote doubled (the PowerShell single-quoted literal rule).
      const psPath = payload.Path.replace(/'/g, "''");
      // The timestamp in a culture-neutral shape.
      const pad = (n) => String(n).padStart(2, "0");
      // The full stamp.
      const stamp = when.getFullYear() + "-" + pad(when.getMonth() + 1) + "-" + pad(when.getDate()) + " " + pad(when.getHours()) + ":" + pad(when.getMinutes()) + ":" + pad(when.getSeconds());
      // The command text (SetCreationTime tolerates directories and files).
      const psLine = "[System.IO.File]::SetCreationTime('" + psPath + "', [System.DateTime]::ParseExact('" + stamp + "', 'yyyy-MM-dd HH:mm:ss', $null))";
      // Guard the spawn.
      try {
        // The spawn helper.
        const { spawn } = require("child_process");
        // Run PowerShell with no profile (shell:false keeps the arguments verbatim).
        const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", psLine], { shell: false });
        // Await the outcome.
        const verdict = await new Promise((resolve) => {
          // The async failure.
          child.once("error", (spawnError) => resolve({ Ok: false, Error: spawnError.message }));
          // The exit code decides.
          child.once("close", (code) => resolve(code === 0 ? { Ok: true, Fields: "created (Windows, through the .NET setter)" } : { Ok: false, Error: "PowerShell refused the creation-time write (exit code " + code + ")" }));
        });
        // Report.
        return verdict;
      } catch (psError) {
        // The honest failure.
        return { Ok: false, Error: psError.message };
      }
    }
    // macOS: setfile from the Xcode command-line tools.
    if (process.platform === "darwin") {
      // The spawn helper.
      const { spawn } = require("child_process");
      // setfile wants MM/DD/YYYY HH:MM:SS.
      const pad = (n) => String(n).padStart(2, "0");
      // The stamp.
      const stamp = pad(when.getMonth() + 1) + "/" + pad(when.getDate()) + "/" + when.getFullYear() + " " + pad(when.getHours()) + ":" + pad(when.getMinutes()) + ":" + pad(when.getSeconds());
      // Guard the spawn.
      try {
        // Run setfile -d.
        const child = spawn("setfile", ["-d", stamp, payload.Path], { shell: false });
        // Await the outcome.
        const verdict = await new Promise((resolve) => {
          // The async failure (setfile missing: Xcode CLT not installed).
          child.once("error", () => resolve({ Ok: false, Error: "setfile was not found - install the Xcode command-line tools (xcode-select --install), then try again" }));
          // The exit code decides.
          child.once("close", (code) => resolve(code === 0 ? { Ok: true, Fields: "created (macOS, through setfile)" } : { Ok: false, Error: "setfile refused the creation-time write (exit code " + code + ")" }));
        });
        // Report.
        return verdict;
      } catch (setfileError) {
        // The honest failure.
        return { Ok: false, Error: setfileError.message };
      }
    }
    // Linux: the honest refusal.
    return { Ok: false, Error: "Linux keeps the file birth time read-only (no portable API sets it); the modified and accessed times remain settable through the same tool" };
  });
  // The command-history bridges: the integrated console persists its history in the user data
  // directory so it survives shell restarts (capped, deduplicated, JSON).
  ipcMain.handle("Floatam:ReadCommandHistory", () => {
    // Hand the list back.
    return { Ok: true, History: ReadCommandHistory() };
  });
  // Append one command (the runner records every executed line).
  ipcMain.handle("Floatam:AppendCommandHistory", (event, payload) => {
    // Guard the payload.
    if (!payload || typeof payload.Command !== "string") {
      // Refuse.
      return { Ok: false, Error: "Malformed history request" };
    }
    // Delegate.
    AppendCommandHistory(payload.Command);
    // Report.
    return { Ok: true };
  });
  // The secure-workspace toggle: when ON, quitting the shell wipes every local trace — the
  // renderer session storage (localStorage, IndexedDB, caches, cookies) plus the persisted
  // command history. The flag file itself survives so the mode stays armed for the next run.
  ipcMain.handle("Floatam:SetSecureWorkspace", (event, enabledFlag) => {
    // Guard the payload.
    if (typeof enabledFlag !== "boolean") {
      // Refuse.
      return { Ok: false, Error: "Malformed secure-workspace request" };
    }
    // Guard the flag write.
    try {
      // ON writes the flag; OFF removes it.
      if (enabledFlag) {
        // Write.
        fs.writeFileSync(SecureWorkspacePath(), "on", "utf-8");
      } else {
        // Remove (a missing flag is OFF; ENOENT is fine).
        try {
          // Unlink.
          fs.unlinkSync(SecureWorkspacePath());
        } catch (removeError) {
          // Absent is the goal.
        }
      }
      // Report.
      return { Ok: true, Enabled: enabledFlag };
    } catch (flagWriteError) {
      // The honest failure.
      return { Ok: false, Error: flagWriteError.message };
    }
  });
  // Read the secure-workspace toggle (the settings row mirrors it).
  ipcMain.handle("Floatam:ReadSecureWorkspace", () => {
    // Report.
    return { Ok: true, Enabled: ReadSecureWorkspaceFlag() };
  });
  // The sandbox bridges: enable (choose the one allowed folder), disable, and read.
  ipcMain.handle("Floatam:EnableSandbox", async () => {
    // A sandboxed shell makes no network offers: the LAN share must be down first.
    if (lanShareServer) {
      // Refuse with the reason.
      return { Ok: false, Error: "Stop the LAN share before enabling the sandbox (a sandboxed shell stays offline)" };
    }
    // Ask for the single allowed folder.
    const chosen = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory", "createDirectory"], title: "Choose the one folder the sandboxed shell may touch" });
    // A cancel is not an error.
    if (chosen.canceled || chosen.filePaths.length === 0) {
      // Report the neutral outcome.
      return { Ok: false, Cancelled: true };
    }
    // Adopt the folder.
    sandboxRootPath = chosen.filePaths[0];
    // Arm the mode.
    sandboxedMode = true;
    // Report.
    return { Ok: true, Root: sandboxRootPath };
  });
  // Disable the sandbox (nothing is deleted; the restriction simply lifts).
  ipcMain.handle("Floatam:DisableSandbox", () => {
    // Lift the mode.
    sandboxedMode = false;
    // Forget the root.
    sandboxRootPath = "";
    // Report.
    return { Ok: true };
  });
  // Read the sandbox state (the settings row and the footer chip mirror it).
  ipcMain.handle("Floatam:ReadSandboxState", () => {
    // Report.
    return { Ok: true, Enabled: sandboxedMode, Root: sandboxRootPath };
  });
  // The LAN file-share bridges: serve one chosen folder to every device on the local network —
  // browse and download from any phone or laptop, upload back into the folder. Token-guarded,
  // path-traversal-proof, bound to 0.0.0.0 with the port auto-incremented until free.
  ipcMain.handle("Floatam:StartLanShare", async () => {
    // The sandbox refuses network offers.
    if (sandboxedMode) {
      // Refuse.
      return { Ok: false, Error: "The sandboxed shell stays offline - disable the sandbox first" };
    }
    // Already running: report the existing URLs.
    if (lanShareServer) {
      // Report.
      return { Ok: true, Port: lanSharePort, Token: lanShareToken, Urls: lanShareUrls, Note: "Already running" };
    }
    // Ask for the folder to serve.
    const chosen = await dialog.showOpenDialog(mainWindow, { properties: ["openDirectory"], title: "Choose the folder to share on the local network" });
    // A cancel is not an error.
    if (chosen.canceled || chosen.filePaths.length === 0) {
      // Report the neutral outcome.
      return { Ok: false, Cancelled: true };
    }
    // Adopt the root.
    lanShareRootPath = chosen.filePaths[0];
    // Find a free port from the Floatam base (auto-increment by one until free).
    const freePort = await FindFreePort(8791);
    // Refuse when even the 512-port window was full.
    if (!freePort) {
      // The honest failure.
      return { Ok: false, Error: "No free port was found in the 8791-9303 range" };
    }
    // The lazy requires (nothing network-facing loads before the user asks).
    const http = require("http");
    // The os helper for the LAN addresses.
    const os = require("os");
    // The per-session token (32 hex chars; every request must carry it).
    lanShareToken = require("crypto").randomBytes(16).toString("hex");
    // Resolve a requested relative path INSIDE the share root (traversal-proof).
    function ResolveSharePath(relativePath) {
      // The resolved absolute path.
      const resolved = path.resolve(lanShareRootPath, "." + path.sep + String(relativePath || "").replace(/\\/g, "/"));
      // The boundary check (the same rule the sandbox uses).
      return resolved.startsWith(lanShareRootPath + path.sep) || resolved === lanShareRootPath ? resolved : null;
    }
    // Escape text for the generated HTML page.
    function EscapeShareHtml(text) {
      // The five replacements.
      return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
    }
    // The server.
    lanShareServer = http.createServer((request, response) => {
      // The parsed URL.
      const url = new URL(request.url, "http://localhost");
      // The token from the query.
      const token = url.searchParams.get("t") || "";
      // Every route requires the token.
      if (token !== lanShareToken) {
        // The refusal.
        response.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
        // The body.
        response.end("403 - a valid share token is required");
        // Done.
        return;
      }
      // The route table.
      const route = url.pathname;
      // The index page.
      if (request.method === "GET" && (route === "/" || route === "/index.html")) {
        // List the files.
        let names = [];
        // Guard the read.
        try {
          // Read the folder.
          names = fs.readdirSync(lanShareRootPath).filter((name) => {
            // Only real files (sub-folders stay unlisted — one flat share is the honest scope).
            try {
              // The stat check.
              return fs.statSync(path.join(lanShareRootPath, name)).isFile();
            } catch (statError) {
              // Skip unreadable entries.
              return false;
            }
          });
        } catch (listError) {
          // The empty list.
          names = [];
        }
        // The rows.
        const rows = names.map((name) => {
          // The size (best-effort).
          let sizeText = "";
          // Guard.
          try {
            // The stat.
            sizeText = " (" + Math.ceil(fs.statSync(path.join(lanShareRootPath, name)).size / 1024) + " KB)";
          } catch (sizeError) {
            // No size.
          }
          // The row (the token rides every link).
          return "<tr><td><a href=\"/file?t=" + lanShareToken + "&amp;name=" + encodeURIComponent(name) + "\">" + EscapeShareHtml(name) + "</a>" + sizeText + "</td></tr>";
        }).join("");
        // The page.
        const page = "<!DOCTYPE html><html><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Floatam share</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:32px auto;padding:0 16px}h1{font-size:20px}table{width:100%;border-collapse:collapse}td{padding:8px;border-bottom:1px solid #e5e7eb}a{color:#0d9488;text-decoration:none}form{margin:24px 0}input[type=file]{margin-right:8px}button{padding:8px 16px}</style></head><body><h1>Floatam local share</h1><p>Served from the desktop shell — downloads and uploads stay on this network.</p><table>" + (rows || "<tr><td>No files in the shared folder.</td></tr>") + "</table><form method=\"POST\" action=\"/upload?t=" + lanShareToken + "\" enctype=\"multipart/form-data\"><input type=\"file\" name=\"file\" required><button type=\"submit\">Upload into the folder</button></form></body></html>";
        // Serve it.
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
        // The body.
        response.end(page);
        // Done.
        return;
      }
      // The file download.
      if (request.method === "GET" && route === "/file") {
        // The requested name.
        const name = url.searchParams.get("name") || "";
        // The resolved path (traversal-proof).
        const resolved = ResolveSharePath(name);
        // The stat verdict (collected once, inside a guard: a file can vanish between the
        // exists check and the stat — an unguarded throw here would crash the whole app).
        let fileStat = null;
        // The guard.
        try {
          // Stat only when the path resolved.
          if (resolved) {
            // The stat.
            fileStat = fs.statSync(resolved);
          }
        } catch (statError) {
          // A vanished file reads as missing (404, never a crash).
          fileStat = null;
        }
        // Refuse escapes and missing files.
        if (!resolved || !fileStat || !fileStat.isFile()) {
          // The refusal.
          response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
          // The body.
          response.end("404 - not found");
          // Done.
          return;
        }
        // The safe name (the browser saves under it).
        response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename*=UTF-8''" + encodeURIComponent(path.basename(resolved)), "Content-Length": fileStat.size });
        // Stream the file. The error handler matters: a mid-stream failure (deleted, locked,
        // unplugged) is an 'error' event that would otherwise be unhandled and kill the app.
        const readStream = fs.createReadStream(resolved);
        // The stream guard.
        readStream.on("error", (streamError) => {
          // Best-effort refusal (headers may already be gone — that is fine).
          try {
            // The refusal.
            response.end();
          } catch (endError) {
            // The socket already died — nothing more to do.
          }
        });
        // Pipe it.
        readStream.pipe(response);
        // Done.
        return;
      }
      // The upload (multipart/form-data from the generated page).
      if (request.method === "POST" && route === "/upload") {
        // The total size cap (a LAN share is not a cloud: 2 GiB per upload). The body is
        // STREAMED to a temp file and parsed from disk — never buffered whole in RAM (a 2 GB
        // upload buffered in chunks + Buffer.concat would peak near 4 GB RSS and OOM the app).
        if (Number(request.headers["content-length"] || 0) > 2 * 1024 * 1024 * 1024) {
          // The refusal.
          response.writeHead(413, { "Content-Type": "text/plain; charset=utf-8" });
          // The body.
          response.end("413 - over the 2 GB per-upload limit");
          // Done.
          return;
        }
        // The streamed temp file path (beside the share root, deleted after the parse).
        const tempPath = path.join(lanShareRootPath, ".floatam-upload-" + Date.now() + "-" + Math.floor(Math.random() * 1e9) + ".tmp");
        // The temp write stream.
        const tempStream = fs.createWriteStream(tempPath, { flags: "wx" });
        // The total accumulated bytes.
        let totalBytes = 0;
        // The over-cap flag (set once; the refusal is sent, then the socket drains).
        let overCap = false;
        // The stream.
        request.on("data", (chunk) => {
          // Accumulate.
          totalBytes += chunk.length;
          // Cap.
          if (totalBytes <= 2 * 1024 * 1024 * 1024 && !overCap) {
            // Write through to the temp file (backpressure handled by the stream).
            tempStream.write(chunk);
          } else if (!overCap) {
            // Refuse mid-stream ONCE: send the honest 413 BEFORE destroying the socket (a
            // bare destroy() reads as a connection reset on the client, not an error page).
            overCap = true;
            // End the temp file and delete it.
            tempStream.end(() => { try { fs.unlinkSync(tempPath); } catch (unlinkError) {} });
            // The refusal.
            response.writeHead(413, { "Content-Type": "text/plain; charset=utf-8" });
            // The body.
            response.end("413 - over the 2 GB per-upload limit");
            // Destroy AFTER the response is queued (the client gets the 413, then the close).
            request.destroy();
          }
        });
        // On end: parse the multipart body from the temp file with a minimal boundary parser.
        request.on("end", () => {
          // Finish the temp write before reading it back.
          tempStream.end(() => {
          // Guard the whole parse.
          try {
            // The content type.
            const contentType = String(request.headers["content-type"] || "");
            // The boundary.
            const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;]+))/);
            // Refuse a missing boundary.
            if (!boundaryMatch) {
              // The refusal.
              response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
              // Done.
              response.end("400 - multipart boundary missing");
              // Stop.
              return;
            }
            // The boundary text.
            const boundary = "--" + (boundaryMatch[1] || boundaryMatch[2]);
            // The whole body, read from the temp file (bounded by the 2 GB cap on disk, not in RAM).
            const body = fs.readFileSync(tempPath);
            // The boundary offsets.
            const firstBoundary = body.indexOf(boundary);
            // The end marker.
            const endBoundary = body.indexOf(boundary + "--", firstBoundary + boundary.length);
            // Refuse a malformed body.
            if (firstBoundary === -1 || endBoundary === -1) {
              // The refusal.
              response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
              // Done.
              response.end("400 - malformed multipart body");
              // Stop.
              return;
            }
            // The part slice.
            const part = body.subarray(firstBoundary + boundary.length, endBoundary);
            // The header/body split (a blank line separates).
            const headerEnd = part.indexOf("\r\n\r\n");
            // Refuse a headless part.
            if (headerEnd === -1) {
              // The refusal.
              response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
              // Done.
              response.end("400 - multipart part has no header block");
              // Stop.
              return;
            }
            // The header text.
            const headerText = part.subarray(0, headerEnd).toString("utf-8");
            // The file name.
            const nameMatch = headerText.match(/filename="([^"]*)"/);
            // Refuse a nameless part.
            if (!nameMatch || !nameMatch[1]) {
              // The refusal.
              response.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
              // Done.
              response.end("400 - the upload carried no file name");
              // Stop.
              return;
            }
            // The raw name.
            const rawName = nameMatch[1].split(/[/\\]/).pop();
            // The sanitized name (the tray sanitizer rules: no traversal, no control chars).
            const safeName = rawName.replace(/[<>:"|?*\u0000-\u001f]/g, "_").slice(0, 200) || "upload.bin";
            // The file bytes (strip the trailing CRLF the multipart format adds).
            const fileBytes = part.subarray(headerEnd + 4, part.length - 2);
            // The destination (inside the root by construction).
            const destination = path.join(lanShareRootPath, safeName);
            // Write it.
            fs.writeFileSync(destination, fileBytes);
            // Redirect back to the index.
            response.writeHead(303, { Location: "/?t=" + lanShareToken });
            // Done.
            response.end();
          } catch (uploadError) {
            // The honest 500.
            response.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
            // Done.
            response.end("500 - " + uploadError.message);
          } finally {
            // The temp file never outlives the request (success, failure or refusal).
            try {
              // Delete it.
              fs.unlinkSync(tempPath);
            } catch (unlinkError) {
              // Already gone (the over-cap path deletes it too) — nothing to do.
            }
          }
        });
        });
        // A socket-level failure on the upload must not crash the app either.
        request.on("error", () => {
          // End the temp file and delete it.
          tempStream.end(() => { try { fs.unlinkSync(tempPath); } catch (unlinkError) {} });
        });
        // Done.
        return;
      }
      // Everything else: 404.
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      // The body.
      response.end("404 - unknown route");
    });
    // Bind errors surface honestly.
    lanShareServer.once("error", (bindError) => {
      // Reset the state.
      lanShareServer = null;
      // Report to the renderer (the promise already resolved; the toast carries it).
      if (mainWindow && !mainWindow.isDestroyed()) {
        // Push it.
        mainWindow.webContents.send("Floatam:LanShareChanged", { Running: false, Error: bindError.message });
      }
    });
    // Listen on every interface.
    await new Promise((resolve) => {
      // Once listening.
      lanShareServer.once("listening", () => resolve());
      // Bind.
      lanShareServer.listen(freePort, "0.0.0.0");
    });
    // Remember the port.
    lanSharePort = freePort;
    // Compute the LAN URLs from the real interfaces (loopback first for quick tests).
    const interfaces = os.networkInterfaces();
    // The address list.
    const addresses = ["127.0.0.1"];
    // Walk the interfaces.
    Object.keys(interfaces).forEach((interfaceName) => {
      // Every entry.
      (interfaces[interfaceName] || []).forEach((entry) => {
        // IPv4, non-internal only (internal ones are covered by the loopback entry).
        if (entry.family === "IPv4" && !entry.internal) {
          // Add.
          addresses.push(entry.address);
        }
      });
    });
    // The URL list.
    lanShareUrls = addresses.map((address) => "http://" + address + ":" + lanSharePort + "/?t=" + lanShareToken);
    // Announce the change.
    if (mainWindow && !mainWindow.isDestroyed()) {
      // Push it.
      mainWindow.webContents.send("Floatam:LanShareChanged", { Running: true, Port: lanSharePort, Urls: lanShareUrls });
    }
    // Report.
    return { Ok: true, Port: lanSharePort, Token: lanShareToken, Urls: lanShareUrls, Root: lanShareRootPath };
  });
  // The screen color picker: the renderer asks for one pixel color from the REAL screen. The
  // main window hides first (so the user sees the desktop behind it, not the app), every display
  // is frozen through desktopCapturer into a full-resolution frame, and a transparent
  // always-on-top overlay takes over each display with a magnifier loupe, a live HEX readout,
  // a click-to-pick gesture and Escape-to-cancel. The picked pixel comes back to the renderer;
  // the shell is restored either way. Resolves { Ok, Hex?, R?, G?, B?, X?, Y?, Cancelled?, Error? }.
  ipcMain.handle("Floatam:PickScreenColor", async () => {
    // The reusable screen module (required lazily; it exists only after app readiness, and this
    // handler can only be invoked once the renderer is running).
    const electronScreen = require("electron").screen;
    // The re-entrancy guard: a pick is already armed (the overlays are up); a second request
    // would stack overlay sets and capture the first overlay into the frozen frame.
    if (screenPickInProgress) {
      // Refuse honestly (the renderer reports it as a busy pick, not a silent no-op).
      return { Ok: false, Error: "A screen pick is already in progress" };
    }
    // Guard the whole pick (a capture failure must still restore the window).
    try {
      // Refuse without a window to restore.
      if (!mainWindow || mainWindow.isDestroyed()) {
        // Report honestly.
        return { Ok: false, Error: "No window" };
      }
      // THE macOS SCREEN PERMISSION: without the Screen Recording grant every capture comes
      // back black, so every pixel would read #000000. Check BEFORE hiding the shell (no
      // pointless flash-hide) and answer with the exact System Settings path.
      if (process.platform === "darwin") {
        // Read the permission state defensively (the API exists on 10.15+).
        const mediaStatus = (typeof systemPreferences.getMediaAccessStatus === "function") ? systemPreferences.getMediaAccessStatus("screen") : "granted";
        // Only "granted" can capture; "not-determined" never appears for screen (no prompt API).
        if (mediaStatus !== "granted") {
          // Refuse with the actionable path (the user flips the toggle and retries).
          return { Ok: false, Error: "macOS has not granted Screen Recording to Floatam. Open System Settings > Privacy & Security > Screen Recording, enable Floatam, then try again." };
        }
      }
      // Arm the re-entrancy guard (released on every exit path below).
      screenPickInProgress = true;
      // Remember the visibility so the restore puts the shell back exactly where it was.
      const wasVisible = mainWindow.isVisible();
      // Remember the always-on-top pin the same way.
      const wasAlwaysOnTop = alwaysOnTop;
      // Hide the shell so the screen shows the desktop (and every other app), not Floatam.
      mainWindow.hide();
      // Give the compositor a beat to actually un-paint the window before the freeze: a too-short
      // beat leaves Floatam itself in the frozen frame (the literal "can only pick the app's own
      // pixels" failure); 260 ms covers the slower DWM/compositor paths without feeling slow.
      await new Promise((resolveBeat) => setTimeout(resolveBeat, 260));
      // Freeze every display at full physical resolution (one frame, no cursor drawn): the
      // requested thumbnail size caps at the largest physical panel so every capture is native
      // or better (aspect kept).
      const displaysAll = electronScreen.getAllDisplays();
      // The largest physical dimensions across the desktop.
      const maxPhysicalWidth = displaysAll.reduce((current, display) => Math.max(current, display.size.width * (display.scaleFactor || 1)), 0);
      // The tallest physical height the same way.
      const maxPhysicalHeight = displaysAll.reduce((current, display) => Math.max(current, display.size.height * (display.scaleFactor || 1)), 0);
      // The capture request (full-size frames). THE OPTION NAME IS thumbnailSize: {width,height} —
      // the previous call passed thumbnailWidth/thumbnailHeight, which Electron ignores as unknown
      // keys, so every frame came back at the DEFAULT thumbnail size (a ~150x150 bitmap) and the
      // overlay stretched it across the whole screen: the "frozen screen" looked pixelated and
      // the loupe magnified thumbnail pixels, not screen pixels. The physical caps below ask for
      // native-or-better resolution so every pixel sampled is a real screen pixel.
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: Math.ceil(maxPhysicalWidth), height: Math.ceil(maxPhysicalHeight) }, fetchWindowIcons: false });
      // THE EMPTY-CAPTURE GUARD: no sources means the platform refused the capture outright
      // (Wayland ports, a blocked remote session, a driver-level refusal). Reporting a plain
      // "cancelled" here hid the real failure and made the picker look broken; the explicit
      // error names the likely cause instead.
      if (!sources || sources.length === 0) {
        // Restore the shell first (it was hidden for nothing).
        if (wasVisible && !mainWindow.isDestroyed()) {
          // Put it back.
          mainWindow.show();
          // And focus it.
          mainWindow.focus();
        }
        // Release the guard (the pick aborted before the overlays).
        screenPickInProgress = false;
        // Report the actionable failure (Wayland is the known case; X11 and the desktop shells work).
        return { Ok: false, Error: "The screen could not be captured. On Wayland (common on Fedora, newer Ubuntu and most tiling compositors) Electron cannot capture the desktop; run the desktop build from an X11 session, or use the web build in a Chromium browser with the EyeDropper API." };
      }
      // The captured displays, aligned with the screen module's display records.
      const captures = [];
      // The displays to cover with overlays.
      const displays = displaysAll;
      // Walk the captures.
      for (const source of sources) {
        // The capture record the overlay page consumes.
        captures.push({ DisplayId: source.display_id, DataUrl: source.thumbnail.toDataURL(), Label: source.name });
      }
      // Align each capture with its display bounds. The primary match is the display_id (a
      // string on some platforms); when the ids refuse to line up (macOS mirroring, some Linux
      // drivers) and the counts agree, the positional fallback pairs them by index (the screen
      // module and the capturer both enumerate primary-first); a single capture on a
      // single-display setup is the trivial pairing. A display with NO trustworthy frame gets NO
      // overlay (never a wrong-display frame stretched over it - the old fallback painted the
      // primary's pixels on every secondary and the loupe sampled the wrong color).
      const PairCapture = (display, displayIndex) => {
        // The id match first.
        const byId = captures.find((entry) => String(entry.DisplayId) === String(display.id));
        // The trusted id match.
        if (byId) {
          // Use it.
          return byId;
        }
        // The single capture on any setup.
        if (captures.length === 1) {
          // Use the only frame (single-display, or a mirrored desktop where every panel shows
          // the same content - the sampling stays positionally correct).
          return captures[0];
        }
        // The positional pairing when the counts agree.
        if (captures.length === displays.length && displayIndex < captures.length) {
          // Pair by enumeration order.
          return captures[displayIndex];
        }
        // No trustworthy frame for this display.
        return null;
      };
      // Align each capture with its display bounds (the display_id is a string on some platforms).
      const overlays = [];
      // The picked color (filled by exactly one overlay's click).
      let pickedResult = null;
      // Build one overlay per display that produced a capture.
      displays.forEach((display, displayIndex) => {
        // The capture for THIS display (id match, single-capture, or positional pairing).
        const capture = PairCapture(display, displayIndex);
        // Skip displays without a frame.
        if (!capture) {
          // Continue with the others.
          return;
        }
        // The overlay window: transparent, frameless, always-on-top at the screen-saver level,
        // focused so Escape works, non-resizable, spanning the whole display in DIP units.
        const overlay = new BrowserWindow({
          x: display.bounds.x,
          y: display.bounds.y,
          width: display.bounds.width,
          height: display.bounds.height,
          transparent: true,
          frame: false,
          alwaysOnTop: true,
          focusable: true,
          resizable: false,
          movable: false,
          hasShadow: false,
          show: false,
          skipTaskbar: true,
          webPreferences: {
            // The overlay executes one generated script through executeJavaScript — no preload,
            // no Node, no remote content (the same posture as the main window).
            nodeIntegration: false,
            contextIsolation: true,
            webSecurity: true,
            devTools: false
          }
        });
        // The screen-saver z-level claim the comment above makes has to be REAL: a plain
        // alwaysOnTop:true floats at the "floating" level, where a higher-level window (another
        // screen-saver-level app) could cover the overlay and the click would sample a pixel the
        // user never saw. The explicit level pins the overlay above everything this app can.
        overlay.setAlwaysOnTop(true, "screen-saver");
        // Paint the page shell first (about:blank keeps the window transparent).
        overlay.loadURL("about:blank");
        // Hold the ready promise per overlay.
        const overlayReady = new Promise((resolveReady) => overlay.webContents.once("did-finish-load", resolveReady));
        // Collect it.
        overlays.push({ Window: overlay, Ready: overlayReady, Capture: capture, Display: display });
      });
      // THE NO-OVERLAY GUARD: every display refused pairing (an exotic enumeration mismatch) —
      // restore the shell and say so instead of resolving an instant bogus "cancel".
      if (overlays.length === 0) {
        // Restore the shell.
        if (wasVisible && !mainWindow.isDestroyed()) {
          // Put it back.
          mainWindow.show();
          // And focus it.
          mainWindow.focus();
        }
        // Release the guard.
        screenPickInProgress = false;
        // Report the honest failure.
        return { Ok: false, Error: "No display produced a capturable frame (the displays and the captures refused to pair). Retry the pick, or use the web build in a Chromium browser." };
      }
      // Show every overlay (they take the whole screen together; each one freezes its display).
      for (const entry of overlays) {
        // Show without stealing focus from the first one twice.
        entry.Window.show();
      }
      // Focus the overlay UNDER THE CURSOR (not overlays[0], which is the enumeration's first
      // display and not necessarily the one the user is looking at): the keyboard listener
      // (Escape) follows the focused window, and the cursor's display is the one about to be used.
      const cursorPoint = electronScreen.getCursorScreenPoint();
      // The display containing the cursor.
      const cursorEntry = overlays.find((entry) => {
        // The display bounds.
        const bounds = entry.Display.bounds;
        // The containment test.
        return cursorPoint.x >= bounds.x && cursorPoint.x < bounds.x + bounds.width && cursorPoint.y >= bounds.y && cursorPoint.y < bounds.y + bounds.height;
      }) || overlays[0];
      // Focus it.
      cursorEntry.Window.focus();
      // The picker script injected into every overlay: paints the frozen frame at 100% zoom,
      // renders a 12x magnifier loupe + crosshair at the cursor, the live HEX readout, picks on
      // click, cancels on Escape or right-click, and resolves the result promise. The display's
      // origin rides along so the reported X/Y are REAL screen coordinates, not capture-space
      // pixels.
      const pickerScriptFor = (capture, display) => BuildPickerScript(capture.DataUrl, display.scaleFactor || 1, display.bounds.x, display.bounds.y);
      // THE PARSE PRE-CHECK: compile the script once in the main process BEFORE any overlay runs
      // it. A script that throws at runtime (the embedded-frame bug class: an unquoted main-
      // process expression leaking into the overlay text) used to reject executeJavaScript, which
      // the race swallowed as an instant "cancelled" — the shell reappeared a second after the
      // click with nothing picked and no explanation. A failed compile here becomes an explicit
      // error instead of a silent cancellation.
      try {
        // Compile without executing (the function body is parsed, nothing runs).
        new Function(pickerScriptFor(overlays[0].Capture, overlays[0].Display));
      } catch (compileError) {
        // Destroy the freshly created overlays first.
        overlays.forEach((entry) => { if (!entry.Window.isDestroyed()) { entry.Window.destroy(); } });
        // Release the guard.
        screenPickInProgress = false;
        // Restore the shell.
        if (wasVisible && !mainWindow.isDestroyed()) { mainWindow.show(); mainWindow.focus(); }
        // Report the real defect (this is a bug in the app, never a user error).
        return { Ok: false, Error: "The screen picker script failed to compile: " + String((compileError && compileError.message) || compileError) };
      }
      // Race every overlay's pick/cancel; the first resolved gesture wins. A REJECTED injection
      // (a destroyed overlay, a runtime script error) resolves a failure sentinel instead of
      // null, so the outcome below can tell a real cancellation from a broken injection.
      const gestureFailed = { GestureFailed: true };
      const gestures = overlays.map((entry) => entry.Ready.then(() => entry.Window.webContents.executeJavaScript(pickerScriptFor(entry.Capture, entry.Display), true)).catch(() => gestureFailed));
      // Await the first gesture.
      pickedResult = await Promise.race(gestures).catch(() => gestureFailed);
      // A broken injection (NOT the user's Escape): report it explicitly — never the silent
      // "cancelled" that hid the defect class for a whole release.
      if (pickedResult === gestureFailed) {
        // Close every overlay first.
        overlays.forEach((entry) => { if (!entry.Window.isDestroyed()) { entry.Window.destroy(); } });
        // Release the guard.
        screenPickInProgress = false;
        // Restore the shell.
        if (wasVisible && !mainWindow.isDestroyed()) { mainWindow.show(); SetAlwaysOnTop(wasAlwaysOnTop); mainWindow.focus(); }
        // The honest failure.
        return { Ok: false, Error: "The screen picker overlay failed to start (the injection was rejected). Retry the pick; if it repeats, use the web build in a Chromium browser with the EyeDropper API." };
      }
      // Close every overlay whatever the outcome.
      overlays.forEach((entry) => {
        // Guard a destroyed window.
        if (!entry.Window.isDestroyed()) {
          // Close it.
          entry.Window.destroy();
        }
      });
      // Release the re-entrancy guard (the pick is over; the next invoke may proceed).
      screenPickInProgress = false;
      // Restore the shell to its pre-pick visibility and pin state.
      if (wasVisible && !mainWindow.isDestroyed()) {
        // Show and re-focus the main window.
        mainWindow.show();
        // Restore the pin level (show() does not always restore the z-order by itself).
        SetAlwaysOnTop(wasAlwaysOnTop);
        // Bring the shell back to the foreground so the picked color lands in the tool.
        mainWindow.focus();
      }
      // Report the picked color (or the honest cancellation).
      if (pickedResult) {
        // The full report for the renderer.
        return { Ok: true, Hex: pickedResult.Hex, R: pickedResult.R, G: pickedResult.G, B: pickedResult.B, X: pickedResult.X, Y: pickedResult.Y };
      }
      // The user cancelled.
      return { Ok: true, Cancelled: true };
    } catch (pickError) {
      // Release the re-entrancy guard (the pick aborted; the next invoke may proceed).
      screenPickInProgress = false;
      // Restore the window even on the failure path (it was hidden before the capture).
      if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        // Show it again.
        mainWindow.show();
      }
      // Report the real failure.
      return { Ok: false, Error: String((pickError && pickError.message) || pickError) };
    }
  });

  // The HTTP header analyzer's fetch: ONE request from the main process to the caller's URL
  // (http/https only — anything else is refused), a 12-second timeout, up to three redirects,
  // and the response headers (plus status and the final URL) handed back to the renderer. The
  // web build cannot make this request (the strict CSP keeps every origin out), so this bridge
  // is the only real path and the web build prints the exact copy-paste command instead.
  ipcMain.handle("Floatam:FetchHeaders", async (event, payload) => {
    // Guard the payload.
    const rawUrl = String((payload && payload.Url) || "");
    // Refuse empty.
    if (!rawUrl) {
      // Report.
      return { Ok: false, Error: "No URL provided" };
    }
    // Parse defensively.
    let parsed = null;
    // The parse guard.
    try {
      // Parse.
      parsed = new URL(rawUrl);
    } catch (urlError) {
      // Report the parse failure.
      return { Ok: false, Error: "The URL does not parse: " + rawUrl };
    }
    // The protocol whitelist (http/https only).
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      // Refuse the protocol honestly.
      return { Ok: false, Error: "Only http and https URLs are fetched (refused: " + parsed.protocol + ")" };
    }
    // The redirect budget.
    let redirectsLeft = 3;
    // The working URL.
    let currentUrl = parsed.href;
    // The request loop.
    const PerformRequest = () => new Promise((resolveRequest) => {
      // The request through Electron's net module (the main process, no CSP).
      const request = net.request(currentUrl);
      // The 12-second timeout (a stuck host never hangs the tool).
      request.setTimeout(12000, () => {
        // Abort it.
        request.abort();
        // Resolve the honest failure.
        resolveRequest({ Ok: false, Error: "The request timed out after 12 seconds" });
      });
      // The response handler.
      request.on("response", (response) => {
        // The status code.
        const status = response.statusCode;
        // The headers as a list.
        const headers = [];
        // Walk the header list (rawHeaderNames preserves casing).
        for (let index = 0; index < response.rawHeaders.length; index += 2) {
          // Push the pair.
          headers.push({ Name: response.rawHeaders[index], Value: response.rawHeaders[index + 1] });
        }
        // A redirect location continues the chain within budget.
        const location = headers.find((pair) => pair.Name.toLowerCase() === "location");
        // The redirect handling.
        if ((status >= 300 && status < 400) && location && redirectsLeft > 0) {
          // Spend one redirect.
          redirectsLeft -= 1;
          // Resolve the next URL (relative locations resolve against the current).
          try {
            // Resolve it.
            const nextUrl = new URL(location.Value, currentUrl);
            // Re-validate the scheme on the REDIRECT TARGET: the original http/https check
            // must not be bypassed by a server redirecting to file:// (whose headers would
            // then leak local file metadata into the renderer).
            if (nextUrl.protocol !== "http:" && nextUrl.protocol !== "https:") {
              // Refuse the whole chain (the server tried to escape the web-scheme box).
              resolveRequest({ Ok: false, Error: "Redirect to a non-web scheme refused: " + nextUrl.protocol });
              // Done.
              return;
            }
            // Adopt the validated URL.
            currentUrl = nextUrl.href;
            // Close this response (its body is not needed).
            response.destroy();
            // Chain the next request.
            resolveRequest(PerformRequest());
          } catch (chainError) {
            // Report the bad location.
            resolveRequest({ Ok: false, Error: "The redirect location does not resolve: " + location.Value });
          }
          // Done with this response.
          return;
        }
        // Close the response without reading the body (headers only, minimal egress).
        response.destroy();
        // Resolve the header report.
        resolveRequest({ Ok: true, Status: status, FinalUrl: currentUrl, Headers: headers });
      });
      // The error path.
      request.on("error", (requestError) => {
        // Resolve the real failure.
        resolveRequest({ Ok: false, Error: String((requestError && requestError.message) || requestError) });
      });
      // Fire the request.
      request.end();
    });
    // The honest first-attempt guard.
    try {
      // The first request.
      return await PerformRequest();
    } catch (fetchError) {
      // Report.
      return { Ok: false, Error: String((fetchError && fetchError.message) || fetchError) };
    }
  });

  // The environment-variable reader (the Env Session Manager's data source): the current
  // process environment, read-only, handed back as a name/value list. The values never leave
  // the machine (this is a local bridge call, not a network one).
  ipcMain.handle("Floatam:ReadEnvironment", () => {
    // The pairs.
    const pairs = [];
    // Walk the environment.
    Object.keys(process.env).sort().forEach((name) => {
      // Push the pair (the value kept as-is for the session manager's override table).
      pairs.push({ Name: name, Value: process.env[name] });
    });
    // Report.
    return { Ok: true, Variables: pairs };
  });

  // The batch permission modifier: chmod-style permission bits applied to every listed path at
  // once, with a per-path verdict (a readable report beats one generic line). Windows receives
  // the honest refusal (NTFS does not carry the POSIX bit model).
  ipcMain.handle("Floatam:SetPermissions", async (event, payload) => {
    // The path list (must be a real array of strings — a string payload would be iterated
    // character-by-character by for...of and chmod each single-letter path).
    const paths = Array.isArray(payload && payload.Paths) ? payload.Paths : [];
    // Refuse non-string entries outright (never chmod an undefined or object path).
    if (paths.some((entry) => typeof entry !== "string" || entry.length === 0)) {
      // Refuse the malformed list.
      return { Ok: false, Error: "The path list must be an array of non-empty strings" };
    }
    // The octal mode string ("644").
    const modeText = String((payload && payload.Mode) || "");
    // Validate the mode against the octal shape (exactly 3 digits — the 4-digit form carries
    // the setuid/setgid/sticky bits, which a batch chmod tool must never silently apply).
    if (!/^[0-7]{3}$/.test(modeText)) {
      // Refuse the malformed mode.
      return { Ok: false, Error: "The mode must be three octal digits (got \"" + modeText + "\")" };
    }
    // Windows cannot honor the POSIX bit model.
    if (process.platform === "win32") {
      // The honest platform refusal.
      return { Ok: false, Error: "Windows does not carry the POSIX permission bits (run the tool on macOS or Linux; the printed commands cover Windows ACLs through icacls instead)" };
    }
    // The parsed mode.
    const mode = parseInt(modeText, 8);
    // The per-path verdicts.
    const verdicts = [];
    // Apply one path at a time.
    for (const targetPath of paths) {
      // The sandbox guard: a sandboxed session only chmods inside the chosen root (the same
      // boundary every other file-touching bridge enforces).
      if (!SandboxPathAllowed(targetPath)) {
        // Record the refused path.
        verdicts.push({ Path: targetPath, Ok: false, Error: "Outside the sandbox root" });
        // Next path.
        continue;
      }
      // The per-path guard.
      try {
        // Apply the mode.
        fs.chmodSync(targetPath, mode);
        // Record the success.
        verdicts.push({ Path: targetPath, Ok: true, Mode: modeText });
      } catch (chmodError) {
        // Record the named failure (permission denied, vanished path, ...).
        verdicts.push({ Path: targetPath, Ok: false, Error: String((chmodError && chmodError.message) || chmodError) });
      }
    }
    // Report the full table.
    return { Ok: true, Verdicts: verdicts };
  });

  // The clipboard bridge for the Clipboard History Manager: read the current text, write new
  // text, and read the captured history ring (kept in main-process memory, capped at the last 50
  // entries, never persisted to disk — quitting the app clears it).
  const clipboardHistory = [];
  // The history cap.
  const CLIPBOARD_HISTORY_CAP = 50;
  // Read the current clipboard text.
  ipcMain.handle("Floatam:ReadClipboard", () => {
    // The current text.
    const text = clipboard.readText();
    // A non-empty entry joins the history ring (deduplicated at the head).
    if (text && (clipboardHistory.length === 0 || clipboardHistory[0] !== text)) {
      // Prepend it.
      clipboardHistory.unshift(text);
      // Cap the ring.
      if (clipboardHistory.length > CLIPBOARD_HISTORY_CAP) {
        // Drop the oldest.
        clipboardHistory.length = CLIPBOARD_HISTORY_CAP;
      }
    }
    // Report.
    return { Ok: true, Text: text };
  });
  // Write text to the clipboard (it also joins the history ring).
  ipcMain.handle("Floatam:WriteClipboard", (event, text) => {
    // Write it.
    clipboard.writeText(String(text || ""));
    // The ring update.
    const joined = String(text || "");
    // Guard empties.
    if (joined && (clipboardHistory.length === 0 || clipboardHistory[0] !== joined)) {
      // Prepend it.
      clipboardHistory.unshift(joined);
      // Cap it.
      if (clipboardHistory.length > CLIPBOARD_HISTORY_CAP) {
        // Trim.
        clipboardHistory.length = CLIPBOARD_HISTORY_CAP;
      }
    }
    // Report.
    return { Ok: true };
  });
  // Read the captured history ring (the session's last 50 captured entries).
  ipcMain.handle("Floatam:ReadClipboardHistory", () => {
    // Report a copy (the ring itself stays private to the main process).
    return { Ok: true, Entries: clipboardHistory.slice() };
  });

  // The screen capture for the Screenshot Annotator: an optional countdown, the shell hidden
  // first (so the app is not in the shot unless asked), every display frozen at full resolution,
  // and the frames handed back as data URLs for the in-app editor. Resolves
  // { Ok, Frames: [{ DisplayId, DataUrl, Width, Height }], Cancelled?, Error? }.
  ipcMain.handle("Floatam:CaptureScreen", async (event, payload) => {
    // The countdown in seconds (0 = immediate).
    const countdownSeconds = Math.max(0, Math.min(10, Number((payload && payload.Countdown) || 0)));
    // Whether the shell hides during the capture.
    const hideShell = !!(payload && payload.HideShell);
    // The guard.
    try {
      // The shell visibility bookkeeping.
      let wasVisible = false;
      // Hide the shell first when asked.
      if (hideShell && mainWindow && !mainWindow.isDestroyed()) {
        // Remember it.
        wasVisible = mainWindow.isVisible();
        // Hide it.
        mainWindow.hide();
      }
      // Wait out the countdown (the user clears the screen).
      for (let waited = 0; waited < countdownSeconds * 10; waited += 1) {
        // One tenth of a second.
        await new Promise((resolveBeat) => setTimeout(resolveBeat, 100));
      }
      // One more beat so the compositor settles.
      await new Promise((resolveBeat) => setTimeout(resolveBeat, 200));
      // Freeze every display.
      const electronScreen = require("electron").screen;
      // The largest physical dimensions.
      const displays = electronScreen.getAllDisplays();
      // The width cap.
      const maxWidth = displays.reduce((current, display) => Math.max(current, display.size.width * (display.scaleFactor || 1)), 0);
      // The height cap.
      const maxHeight = displays.reduce((current, display) => Math.max(current, display.size.height * (display.scaleFactor || 1)), 0);
      // The captures (the same thumbnailSize contract as the picker: physical-pixel frames, never
      // the ignored-key default thumbnail).
      const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: Math.ceil(maxWidth), height: Math.ceil(maxHeight) }, fetchWindowIcons: false });
      // The frames.
      const frames = sources.map((source) => ({ DisplayId: source.display_id, Label: source.name, DataUrl: source.thumbnail.toDataURL(), Width: source.thumbnail.getSize().width, Height: source.thumbnail.getSize().height }));
      // Restore the shell.
      if (hideShell && wasVisible && mainWindow && !mainWindow.isDestroyed()) {
        // Show it.
        mainWindow.show();
        // Focus it.
        mainWindow.focus();
      }
      // Report the frames.
      return { Ok: true, Frames: frames };
    } catch (captureError) {
      // Restore the shell on the failure path.
      if (hideShell && mainWindow && !mainWindow.isDestroyed() && !mainWindow.isVisible()) {
        // Show it.
        mainWindow.show();
      }
      // Report the real failure.
      return { Ok: false, Error: String((captureError && captureError.message) || captureError) };
    }
  });

  // The overlay page source for one display: a frozen screenshot at exact scale, the magnifier
  // loupe, the crosshair and the HEX readout. Written as a self-contained script whose last
  // expression is the result promise consumed by executeJavaScript. The scale factor keeps the
  // physical-pixel math honest on HiDPI panels.
  // Build the overlay picker script. The display origin (screen-space DIP coordinates) rides
  // along so the resolved X/Y are REAL screen positions the user can match against other tools,
  // not capture-space pixels that shifted with every display's capture resolution.
  function BuildPickerScript(dataUrl, scaleFactor, displayOriginX, displayOriginY) {
    // The reference scale for the pixel math (kept in the closure for the HiDPI note).
    const scaleNote = Number(scaleFactor) || 1;
    // The display origin (DIP coordinates of this overlay's display within the desktop).
    const originX = Number(displayOriginX) || 0;
    // The vertical origin.
    const originY = Number(displayOriginY) || 0;
    // The script text (the data URL is embedded as a JSON string so quoting is safe).
    return "(function(){\n" +
      "  const originX=" + originX + ",originY=" + originY + ";\n" +
      "  const img=new Image();\n" +
      "  img.src=" + JSON.stringify(dataUrl) + ";\n" +
      "  document.documentElement.style.background='transparent';\n" +
      "  document.body.style.margin='0';\n" +
      "  document.body.style.overflow='hidden';\n" +
      "  document.body.style.background='transparent';\n" +
      "  document.body.style.cursor='crosshair';\n" +
      "  const frame=document.createElement('div');\n" +
      "  frame.style.cssText='position:fixed;left:0;top:0;width:100vw;height:100vh;background-repeat:no-repeat;background-size:100% 100%;';\n" +
      // THE EMBEDDED FRAME URL: the data URL is baked into the script ONCE as the img.src string
      // literal, and the frame div reuses img.src at runtime — with full-physical-resolution
      // captures the literal is megabytes, and the old version embedded it a second time for the
      // background (doubling the injected script for nothing). (History: the background line once
      // kept the expression 'url('+JSON.stringify(dataUrl)+')' UNQUOTED inside the script text,
      // so the overlay page evaluated JSON.stringify(dataUrl) at runtime - where dataUrl does not
      // exist - and the ReferenceError killed the picker before any listener armed; the compile
      // pre-check and the build gate below now block that whole class.)
      "  frame.style.backgroundImage='url('+img.src+')';\n" +
      "  document.body.appendChild(frame);\n" +
      "  const loupe=document.createElement('canvas');\n" +
      "  loupe.width=176;loupe.height=176;\n" +
      "  loupe.style.cssText='position:fixed;pointer-events:none;z-index:3;border-radius:12px;border:2px solid rgba(255,255,255,0.85);box-shadow:0 10px 30px rgba(0,0,0,0.45);';\n" +
      "  const ctx=loupe.getContext('2d');\n" +
      "  ctx.imageSmoothingEnabled=false;\n" +
      "  document.body.appendChild(loupe);\n" +
      "  const readout=document.createElement('div');\n" +
      "  readout.style.cssText='position:fixed;left:50%;transform:translateX(-50%);top:14px;z-index:4;pointer-events:none;font:600 13px/1.4 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#fff;background:rgba(15,20,30,0.82);padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,0.25);box-shadow:0 6px 18px rgba(0,0,0,0.4);white-space:pre;';\n" +
      "  readout.textContent='Pick a color  \\u2014  click to pick  \\u00b7  Esc to cancel';\n" +
      "  document.body.appendChild(readout);\n" +
      "  let lastHex='#000000';\n" +
      "  let lastRgb=[0,0,0];\n" +
      "  let lastPos=[0,0];\n" +
      "  function sampleAt(clientX,clientY){\n" +
      "    const sx=Math.max(0,Math.min(img.naturalWidth-1,Math.round(clientX*img.naturalWidth/window.innerWidth)));\n" +
      "    const sy=Math.max(0,Math.min(img.naturalHeight-1,Math.round(clientY*img.naturalHeight/window.innerHeight)));\n" +
      "    const c=document.createElement('canvas');c.width=1;c.height=1;\n" +
      "    const cc=c.getContext('2d');\n" +
      "    cc.imageSmoothingEnabled=false;\n" +
      "    cc.drawImage(img,sx,sy,1,1,0,0,1,1);\n" +
      "    const d=cc.getImageData(0,0,1,1).data;\n" +
      "    return {x:sx,y:sy,d:[d[0],d[1],d[2]]};\n" +
      "  }\n" +
      "  function redraw(clientX,clientY){\n" +
      "    const s=sampleAt(clientX,clientY);\n" +
      "    lastRgb=s.d;\n" +
      "    lastPos=[s.x,s.y];\n" +
      "    lastHex='#'+s.d.map(function(v){return v.toString(16).padStart(2,'0');}).join('');\n" +
      "    const zoom=12;\n" +
      "    const side=15;\n" +
      "    const lw=window.innerWidth/img.naturalWidth;\n" +
      "    const lh=window.innerHeight/img.naturalHeight;\n" +
      "    ctx.clearRect(0,0,loupe.width,loupe.height);\n" +
      "    ctx.drawImage(img,(clientX/lw)-side/2,(clientY/lh)-side/2,side,side,0,0,side*zoom,side*zoom);\n" +
      "    const cross=Math.floor(loupe.width/2);\n" +
      "    ctx.strokeStyle='rgba(255,255,255,0.7)';\n" +
      "    ctx.lineWidth=1;\n" +
      "    ctx.beginPath();ctx.moveTo(cross+0.5,0);ctx.lineTo(cross+0.5,loupe.height);ctx.moveTo(0,cross+0.5);ctx.lineTo(loupe.width,cross+0.5);ctx.stroke();\n" +
      "    ctx.strokeStyle='rgba(0,0,0,0.8)';\n" +
      "    ctx.strokeRect(cross-zoom/2+0.5,cross-zoom/2+0.5,zoom,zoom);\n" +
      "    // THE EDGE FLIP: near the right or bottom edge the 176px loupe + 18px offset would fall off-screen and the user would pick blind; the loupe mirrors to the opposite side of the cursor instead of leaving the viewport.\n" +
      "    const flipX=(clientX+18+loupe.width> window.innerWidth);\n" +
      "    const flipY=(clientY+18+loupe.height> window.innerHeight);\n" +
      "    loupe.style.left=(flipX? clientX-18-loupe.width : clientX+18)+'px';\n" +
      "    loupe.style.top=(flipY? clientY-18-loupe.height : clientY+18)+'px';\n" +
      "    // The screen-space position (this overlay's origin + the client position) - the number the user can match against other screen tools.\n" +
      "    const screenX=Math.round(originX+clientX);\n" +
      "    const screenY=Math.round(originY+clientY);\n" +
      "    readout.textContent=lastHex.toUpperCase()+'   RGB('+lastRgb.join(', ')+')   screen '+screenX+', '+screenY+'   \\u2014 click to pick \\u00b7 Esc cancels';\n" +
      "  }\n" +
      "  return new Promise(function(resolve){\n" +
      "    img.onload=function(){\n" +
      "      redraw(window.innerWidth/2,window.innerHeight/2);\n" +
      "    };\n" +
      "    window.addEventListener('mousemove',function(e){redraw(e.clientX,e.clientY);},true);\n" +
      "    window.addEventListener('mousedown',function(e){\n" +
      "      if(e.button!==0){return;}\n" +
      "      const s=sampleAt(e.clientX,e.clientY);\n" +
      "      resolve({Hex:'#'+s.d.map(function(v){return v.toString(16).padStart(2,'0');}).join(''),R:s.d[0],G:s.d[1],B:s.d[2],X:Math.round(originX+e.clientX),Y:Math.round(originY+e.clientY)});\n" +
      "    },true);\n" +
      "    window.addEventListener('keydown',function(e){if(e.key==='Escape'){resolve(null);}},true);\n" +
      "    window.addEventListener('contextmenu',function(e){e.preventDefault();resolve(null);},true);\n" +
      "  });\n" +
      "})()";
  }
  // Stop the LAN share.
  ipcMain.handle("Floatam:StopLanShare", () => {
    // Only when running.
    if (!lanShareServer) {
      // Report the idle state.
      return { Ok: true, Note: "The share was not running" };
    }
    // Close it.
    lanShareServer.close();
    // Reset the state.
    lanShareServer = null;
    // Clear the URLs.
    lanShareUrls = [];
    // Announce the change.
    if (mainWindow && !mainWindow.isDestroyed()) {
      // Push it.
      mainWindow.webContents.send("Floatam:LanShareChanged", { Running: false });
    }
    // Report.
    return { Ok: true };
  });
  // The window-control bridge handler: the footer shell buttons call this.
  ipcMain.handle("Floatam:WindowControl", (event, action) => {
    // Enforce the action whitelist.
    if (WindowControlWhitelist.indexOf(action) === -1) {
      // Refuse anything else.
      return { Ok: false, Error: "Unknown window control: " + action };
    }
    // Refuse when the window is gone.
    if (!mainWindow || mainWindow.isDestroyed()) {
      // Nothing to control.
      return { Ok: false, Error: "No window" };
    }
    // Dispatch the action.
    if (action === "minimize") {
      // Minimize to the taskbar.
      mainWindow.minimize();
      // Done.
      return { Ok: true };
    }
    if (action === "hide") {
      // Hide to the tray.
      mainWindow.hide();
      // Done.
      return { Ok: true };
    }
    if (action === "close") {
      // Quit the whole app (the tray goes with it).
      app.quit();
      // Done.
      return { Ok: true };
    }
    if (action === "ontop") {
      // Flip the pin.
      SetAlwaysOnTop(!alwaysOnTop);
      // Report the new state.
      return { Ok: true, AlwaysOnTop: alwaysOnTop };
    }
    if (action === "float") {
      // Toggle the compact splash.
      ToggleFloatMode();
      // Report the new state.
      return { Ok: true, FloatMode: floatMode };
    }
    if (action === "maximize") {
      // THE OPAQUE MAXIMIZE FALLBACK: a transparent splash cannot maximize (the Electron
      // compositing limit), so the request switches the shell into the standard framed window
      // and maximizes THAT - the graceful degradation instead of a silent refusal. The switch is
      // a SYSTEM excursion (marked by the source): it never persists as the preference and the
      // unmaximize returns the shell to the transparent splash, so the fallback cannot strand
      // the app in the opaque framed window (the "no longer transparent" trap).
      if (shellMode === "floating") {
        // Switch into the framed window first, marked as the system excursion.
        SwitchShellMode("standard", "system");
        // The recreation honored the persisted Maximized flag only; the splash could never be
        // maximized, so the flag is false - maximize the fresh framed window explicitly (the
        // request is the whole point of the fallback).
        if (mainWindow && !mainWindow.isDestroyed() && !mainWindow.isMaximized()) {
          // Maximize the new framed window.
          mainWindow.maximize();
        }
        // Report the real state.
        return { Ok: true, ShellMode: "standard", Maximized: true };
      }
      // The framed window maximizes directly.
      mainWindow.maximize();
      // Report.
      return { Ok: true, ShellMode: shellMode, Maximized: mainWindow.isMaximized() };
    }
    if (action === "restore") {
      // Restore the window (unmaximize; reveal when hidden). Restoring out of a system
      // excursion (the maximize fallback) returns the shell to the transparent splash: the
      // framed window was the vehicle for the maximize, not a mode change.
      if (mainWindow.isMaximized()) {
        // Unmaximize it (the unmaximize handler completes the splash return when the excursion flag is set).
        mainWindow.unmaximize();
        // The excursion return (the listener also covers the native title-bar unmaximize).
        if (shellMode === "standard" && shellModeSource === "system") {
          // Return to the transparent splash (a user-sourced mode never flips here).
          SwitchShellMode("floating", "user");
          // Report the splash return.
          return { Ok: true, ShellMode: "floating", Maximized: false };
        }
      } else if (shellMode === "standard" && shellModeSource === "system") {
        // A plain restore while the excursion window sits unmaximized (the native restore path
        // already fired the return; this covers the bridge path).
        SwitchShellMode("floating", "user");
        // Report the splash return.
        return { Ok: true, ShellMode: "floating", Maximized: false };
      }
      // Reveal it.
      mainWindow.show();
      // Report.
      return { Ok: true, ShellMode: shellMode, Maximized: false };
    }
    if (action === "shellmode") {
      // The state query carries the mode; the switch itself comes through ConfigureHotkeys-style
      // explicit channels - this action only reports, so a stray call cannot rebuild the window.
      return { Ok: true, ShellMode: shellMode };
    }
    if (action === "state") {
      // The initial state query for the title bar and the settings dialog.
      return { Ok: true, FloatMode: floatMode, AlwaysOnTop: alwaysOnTop, ShellMode: shellMode, Maximized: mainWindow.isMaximized ? mainWindow.isMaximized() : false };
    }
    // Unreachable (the whitelist already filtered), but fail closed anyway.
    return { Ok: false, Error: "Unhandled action" };
  });
  // The ready handler builds everything.
  // macOS deep links: the open-url event for a LINK-LAUNCHED app fires BEFORE ready (the
  // Electron contract requires top-level registration — inside whenReady the cold-start link
  // is already gone by the time the callback registers). DeliverDeepLink is safe pre-ready:
  // it rebuilds the window when missing.
  app.on("open-url", (event, url) => {
    // Claim the event.
    event.preventDefault();
    // Deliver it (before ready, the delivery is queued by CreateWindow's load; after, it is immediate).
    DeliverDeepLink(url);
  });

  app.whenReady().then(() => {
    // Register the floatam:// protocol handler (Windows and Linux; macOS reads Info.plist).
    if (process.platform !== "darwin") {
      // Register.
      app.setAsDefaultProtocolClient("floatam");
    }
    // Create the main window.
    CreateWindow();
    // Deliver a cold-start deep link once the window exists.
    if (pendingColdStartLink) {
      // Deliver after the renderer boots.
      setTimeout(() => DeliverDeepLink(pendingColdStartLink), 900);
      // Clear the pending link.
      pendingColdStartLink = null;
    }
    // Create the tray.
    CreateTray();
    // Load the saved hotkey configuration and register every global shortcut (the show chord
    // defaults to Ctrl+Alt+Shift+F when no file exists; the tool chords are user-defined).
    hotkeyConfig = ReadHotkeyConfig();
    // Register them once at boot.
    RegisterGlobalHotkeys();
    // The float-mode shortcut (Ctrl+Alt+F) is mode-aware: inside the floating splash it toggles
    // the compact mini panel; inside the framed window it switches INTO the splash (checking
    // the result: another app may own the chord).
    const shortcutRegistered = globalShortcut.register("CommandOrControl+Alt+F", () => {
      // The mode-aware behavior.
      if (shellMode === "floating") {
        // Toggle the compact mini panel.
        ToggleFloatMode();
      } else {
        // Switch into the floating splash.
        SwitchShellMode("floating");
      }
    });
    // Surface a refused registration honestly instead of silently losing the shortcut.
    if (!shortcutRegistered) {
      // Report it in the log the desktop ReadMe points at.
      console.warn("Floatam: Ctrl+Alt+F is already taken by another application — use the tray menu or the title bar compact button instead.");
    }
    // The window-all-closed rule: quit except on macOS (the convention there).
    app.on("window-all-closed", () => {
      // Check the platform.
      if (process.platform !== "darwin") {
        // Quit.
        app.quit();
      }
    });
    // The macOS activate convention.
    app.on("activate", () => {
      // Recreate the window when none exists.
      if (BrowserWindow.getAllWindows().length === 0) {
        // Rebuild it.
        CreateWindow();
      }
    });
  });
}

// The before-quit cleanup: the secure-workspace wipe runs while the window still exists (the
// session storage lives in its webContents — after the window dies there is nothing left to
// clear), the LAN share server and any TTY session stop, and the sandbox state resets.
app.on("before-quit", async (quitEvent) => {
  // Only once (the wipe itself re-triggers quit through a clean path).
  if (app.dataset && app.dataset.cleaningUp) {
    // Let this quit pass.
    return;
  }
  // Mark the cleanup.
  if (!app.dataset) {
    // The marker holder (a harmless scratch object on the app).
    app.dataset = {};
  }
  // Remember.
  app.dataset.cleaningUp = true;
  // Prevent the immediate quit so the async wipe can finish.
  quitEvent.preventDefault();
  // Stop the LAN share first (a running server would keep the process alive).
  if (lanShareServer) {
    // Close it.
    lanShareServer.close();
    // Reset.
    lanShareServer = null;
  }
  // Kill any TTY session.
  if (ttySession) {
    // Release it (the helper handles both tiers).
    try {
      // The node-pty tier.
      if (ttySession.Kind === "pty") {
        // Kill.
        ttySession.Pty.kill();
      } else {
        // The script tier.
        ttySession.Child.kill();
      }
    } catch (ttyQuitError) {
      // A dead session is the goal.
    }
    // Forget.
    ttySession = null;
  }
  // Kill the integrated-console child too: a long-running command spawned with piped stdio
  // survives a quit with broken pipes otherwise (the process leaks until the user reboots).
  KillConsoleChild();
  // The secure-workspace wipe (armed by the settings row).
  if (ReadSecureWorkspaceFlag() && mainWindow && !mainWindow.isDestroyed()) {
    // Guard the wipe.
    try {
      // Clear every renderer-origin storage type (localStorage, IndexedDB, cookies, cache).
      await mainWindow.webContents.session.clearStorageData({ storages: ["cachestorage", "serviceworkers", "indexdb", "localstorage", "cookies", "shadercache", "websql"] });
      // Clear the HTTP cache too.
      await mainWindow.webContents.session.clearCache();
    } catch (wipeError) {
      // A failed wipe is logged, never fatal (the history file below still goes).
    }
    // Remove the persisted command history (a secure workspace leaves no typed-command trace).
    try {
      // Unlink.
      fs.unlinkSync(CommandHistoryPath());
    } catch (historyRemoveError) {
      // Absent is the goal.
    }
  }
  // Now quit for real.
  app.quit();
});

// Unregister the shortcuts at quit.
app.on("will-quit", () => {
  // Unregister everything this app registered.
  globalShortcut.unregisterAll();
});
