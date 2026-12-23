// preload.js — the origin-scoped desktop bridge.
// The renderer gets exactly these capabilities, and nothing else of Node: resolving the REAL
// file-system path of a dropped File (through webUtils, the sanctioned API), launching whitelisted
// editors through the main process, driving the window itself (pin / compact / maximize / close /
// shell-mode switches) through a whitelisted action channel, reading and writing the global-hotkey
// configuration, issuing the opt-in update check, running one console command with streamed output,
// and subscribing to the console stream. contextIsolation keeps the renderer in its own world.

// Import the context bridge and the IPC renderer.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

// Expose the Floatam bridge on the window object.
contextBridge.exposeInMainWorld("FloatamBridge", {
  // Resolve the on-disk path of a File the user dropped or picked in the renderer.
  GetPathForFile: (file) => {
    // Delegate to the sanctioned webUtils API.
    try {
      // Return the real path.
      return webUtils.getPathForFile(file);
    } catch (pathError) {
      // Fail closed.
      return "";
    }
  },
  // Launch a whitelisted editor with the given path; resolves { Ok, Error }.
  LaunchEditor: (command, filePath) => {
    // Delegate to the main process through the guarded IPC channel.
    return ipcRenderer.invoke("Floatam:LaunchEditor", { Command: command, Path: filePath });
  },
  // Drive the splash window: "state" | "ontop" | "float" | "minimize" | "hide" | "close".
  // Resolves { Ok, FloatMode?, AlwaysOnTop?, Error? } — the toggles report their new state.
  WindowControls: (action) => {
    // Delegate to the whitelisted handler in the main process.
    return ipcRenderer.invoke("Floatam:WindowControl", action);
  },
  // Subscribe to shell-state pushes (the tray and the global shortcut change the window without
  // the title bar asking; this callback lets the shell bar refresh its mirrored pressed states).
  OnShellStateChanged: (callback) => {
    // Forward the main-process push to the renderer callback.
    ipcRenderer.on("Floatam:ShellStateChanged", () => callback());
  },
  // Set a file's modification and access timestamps (the desktop-only metadata tool).
  // Resolves { Ok, Fields?, Error? } — the Fields string names exactly what was set.
  SetTimestamps: (filePath, epochSeconds) => {
    // Delegate to the guarded IPC channel.
    return ipcRenderer.invoke("Floatam:SetTimestamps", { Path: filePath, EpochSeconds: epochSeconds });
  },
  // Open the default system terminal in the file's parent directory.
  // Kind: "cmd" | "powershell" | "bash". Resolves { Ok, Directory?, Error? }.
  OpenTerminal: (kind, filePath) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:OpenTerminal", { Kind: kind, Path: filePath });
  },
  // Open the OS default-apps settings surface for an extension. Resolves { Ok, Note?, Error? }.
  OpenDefaultAppsSettings: (extension) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:OpenDefaultAppsSettings", { Extension: extension });
  },
  // Run a saved custom editor profile on the file (the user's own command, shell:false).
  // Resolves { Ok, Command?, Error? }.
  LaunchCustomCommand: (command, filePath) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:LaunchCustomCommand", { Command: command, Path: filePath });
  },
  // Switch the desktop shell mode ("standard" framed window or "floating" splash); the window
  // is recreated by the main process. Resolves { Ok, ShellMode?, Error? }.
  SwitchShellMode: (mode) => {
    // Delegate to the guarded channel.
    return ipcRenderer.invoke("Floatam:SwitchShellMode", mode);
  },
  // Read the saved global-hotkey configuration. Resolves { Ok, ShowAccelerator, Tools }.
  ReadHotkeys: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ReadHotkeys");
  },
  // Write and re-register the global hotkeys (the show chord plus up to four tool chords).
  // Resolves { Ok, Verdicts?, Error? } - the verdicts name every refused chord honestly.
  ConfigureHotkeys: (payload) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ConfigureHotkeys", payload);
  },
  // The opt-in update check: ONE GitHub API GET from the main process, nothing tracked.
  // Resolves { Ok, Current?, Latest?, UpdateAvailable?, ReleaseUrl?, Error? }.
  CheckForUpdates: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:CheckForUpdates");
  },
  // Run one console command in the integrated console panel (shell:false, streamed output).
  // Resolves { Ok, Pid?, Error? }.
  RunConsoleCommand: (command, args, workingDirectory) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:RunConsoleCommand", { Command: command, Args: args, WorkingDirectory: workingDirectory });
  },
  // Kill the running console command. Resolves { Ok }.
  KillConsoleCommand: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:KillConsoleCommand");
  },
  // Subscribe to the console panel's streamed output ({ Stream: "Out"|"Err", Chunk }).
  OnConsoleOutput: (callback) => {
    // Forward the main-process push.
    ipcRenderer.on("Floatam:ConsoleOutput", (event, payload) => callback(payload));
  },
  // Subscribe to the console command's end ({ Code } - the exit code).
  OnConsoleClosed: (callback) => {
    // Forward the close push.
    ipcRenderer.on("Floatam:ConsoleClosed", (event, payload) => callback(payload));
  },
  // Start an interactive TTY session (full-screen programs: vim, top). Resolves { Ok, Tier?, Error? }.
  StartTtySession: (command, args, cols, rows, workingDirectory) => {
    // Delegate to the guarded channel.
    return ipcRenderer.invoke("Floatam:StartTtySession", { Command: command, Args: args, Cols: cols, Rows: rows, WorkingDirectory: workingDirectory });
  },
  // Feed the running TTY session (keyboard input). Resolves { Ok }.
  TtyInput: (text) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:TtyInput", { Text: text });
  },
  // Resize the running TTY session (the node-pty tier). Resolves { Ok }.
  TtyResize: (cols, rows) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:TtyResize", { Cols: cols, Rows: rows });
  },
  // Kill the running TTY session. Resolves { Ok }.
  KillTtySession: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:KillTtySession");
  },
  // Subscribe to the TTY output stream ({ Chunk }).
  OnTtyOutput: (callback) => {
    // Forward the output push.
    ipcRenderer.on("Floatam:TtyOutput", (event, payload) => callback(payload));
  },
  // Subscribe to the TTY session end ({ Code }).
  OnTtyClosed: (callback) => {
    // Forward the close push.
    ipcRenderer.on("Floatam:TtyClosed", (event, payload) => callback(payload));
  },
  // Set a file's CREATION timestamp (the OS-specific desktop path). Resolves { Ok, Fields?, Error? }.
  SetCreationTime: (filePath, epochSeconds) => {
    // Delegate to the guarded channel.
    return ipcRenderer.invoke("Floatam:SetCreationTime", { Path: filePath, EpochSeconds: epochSeconds });
  },
  // Read the persisted console command history. Resolves { Ok, History }.
  ReadCommandHistory: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ReadCommandHistory");
  },
  // Append one command to the persisted history. Resolves { Ok }.
  AppendCommandHistory: (commandText) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:AppendCommandHistory", { Command: commandText });
  },
  // Arm or disarm the secure-workspace wipe-at-exit. Resolves { Ok, Enabled }.
  SetSecureWorkspace: (enabledFlag) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:SetSecureWorkspace", enabledFlag);
  },
  // Read the secure-workspace toggle. Resolves { Ok, Enabled }.
  ReadSecureWorkspace: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ReadSecureWorkspace");
  },
  // Enable the sandboxed execution mode (one chosen folder, no network). Resolves { Ok, Root?, Cancelled?, Error? }.
  EnableSandbox: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:EnableSandbox");
  },
  // Disable the sandboxed execution mode. Resolves { Ok }.
  DisableSandbox: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:DisableSandbox");
  },
  // Read the sandbox state. Resolves { Ok, Enabled, Root }.
  ReadSandboxState: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ReadSandboxState");
  },
  // Start the LAN file share (a chosen folder served to the local network). Resolves { Ok, Port?, Token?, Urls?, Cancelled?, Error? }.
  StartLanShare: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:StartLanShare");
  },
  // Stop the LAN file share. Resolves { Ok }.
  StopLanShare: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:StopLanShare");
  },
  // Subscribe to LAN-share state pushes ({ Running, Port?, Urls?, Error? }).
  OnLanShareChanged: (callback) => {
    // Forward the state push.
    ipcRenderer.on("Floatam:LanShareChanged", (event, payload) => callback(payload));
  },
  // Pick one color from the REAL screen: the main window hides, every display freezes into a
  // magnifier overlay (click to pick, Escape to cancel) and the shell restores after the gesture.
  // Resolves { Ok, Hex?, R?, G?, B?, X?, Y?, Cancelled?, Error? } — the web EyeDropper path
  // never reaches this bridge.
  PickScreenColor: () => {
    // Delegate to the guarded handler in the main process.
    return ipcRenderer.invoke("Floatam:PickScreenColor");
  },
  // Fetch the response headers of one http/https URL through the main process (the web build's
  // CSP blocks every origin; this is the only real path). Resolves { Ok, Status?, FinalUrl?, Headers?, Error? }.
  FetchHeaders: (url) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:FetchHeaders", { Url: url });
  },
  // Read the process environment (the Env Session Manager's table). Resolves { Ok, Variables }.
  ReadEnvironment: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ReadEnvironment");
  },
  // Apply chmod-style permission bits to a list of real paths. Resolves { Ok, Verdicts?, Error? }.
  SetPermissions: (paths, mode) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:SetPermissions", { Paths: paths, Mode: mode });
  },
  // Read the current clipboard text (also captures it into the session history ring).
  // Resolves { Ok, Text }.
  ReadClipboard: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ReadClipboard");
  },
  // Write text to the clipboard. Resolves { Ok }.
  WriteClipboard: (text) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:WriteClipboard", text);
  },
  // Read the session clipboard history (the last 50 captured entries, memory-only).
  // Resolves { Ok, Entries }.
  ReadClipboardHistory: () => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:ReadClipboardHistory");
  },
  // Capture every display (optionally after a countdown, with the shell hidden). The frames
  // come back as data URLs for the in-app screenshot editor. Resolves { Ok, Frames?, Error? }.
  CaptureScreen: (countdownSeconds, hideShell) => {
    // Delegate.
    return ipcRenderer.invoke("Floatam:CaptureScreen", { Countdown: countdownSeconds, HideShell: hideShell });
  }
});
