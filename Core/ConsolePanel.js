// ConsolePanel.js — the integrated console drawer (the desktop shell's embedded runner and TTY).
// Contract: a bottom drawer inside the desktop shell with two modes — the one-shot runner (ONE command
// at a time through the whitelisted bridge: shell:false, streamed stdout/stderr, a 512 KB forward cap,
// a kill button) and the interactive TTY (the desktop-only full-screen terminal built on the
// TerminalEmulator). Both exist so console-style helpers run WITHOUT spawning detached OS windows; the
// command history persists across shell restarts (the desktop's user-data file or the browser store,
// newest last, capped at 500).

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Console = {};

  // Hold the panel root once built.
  let panelRoot = null;

  // Hold the output host.
  let outputHost = null;

  // Hold the input field.
  let commandInput = null;

  // Hold the working directory field.
  let directoryInput = null;

  // Hold the run/kill button (one control, two states).
  let runButton = null;

  // Whether a command is currently running.
  let running = false;

  // The active mode ("Command" for the one-shot runner, "Tty" for the interactive terminal).
  let activeMode = "Command";

  // The runner's input row (the mode switcher toggles it with the output host).
  let runnerRow = null;

  // The runner mode toggle button.
  let commandModeButton = null;

  // The interactive TTY toggle button.
  let ttyModeButton = null;

  // The interactive TTY pane (built lazily on the first switch).
  let ttyPane = null;

  // Whether the TTY pane was built.
  let ttyPaneBuilt = false;

  // The TTY command bar fields.
  let ttyCommandInput = null;
  let ttyArgsInput = null;
  let ttyDirectoryInput = null;

  // The TTY buttons.
  let ttyStartButton = null;
  let ttyKillButton = null;

  // The TTY status line (the aria-live announcement surface).
  let ttyStatusLine = null;

  // The TTY controller from the terminal emulator.
  let ttyController = null;

  // The persisted command history (newest last).
  let historyList = [];

  // The history cursor (the empty slot sits at the end).
  let historyIndex = 0;

  // The draft saved while walking the history.
  let historyDraft = "";

  // The sandboxed console styles carry their own class names.

  // Append one chunk to the output (stderr renders in the error color).
  function AppendChunk(text, isError) {
    // Guard the host.
    if (!outputHost) {
      // Nothing to do.
      return;
    }
    // The line element (pre-wrap keeps the layout honest for progress bars).
    const pre = document.createElement("div");
    // Mark it (the error stream carries its own class).
    pre.className = "ConsoleLine" + (isError ? " ConsoleLineErr" : "");
    // Keep the exact text.
    pre.textContent = text;
    // Append it.
    outputHost.appendChild(pre);
    // Keep the view scrolled to the newest output.
    outputHost.scrollTop = outputHost.scrollHeight;
  }

  // Set the running state (the button and the input reflect it).
  function SetRunning(isRunning) {
    // Store it.
    running = Boolean(isRunning);
    // The button label and role.
    runButton.textContent = running ? "Stop" : "Run";
    // The state class.
    runButton.classList.toggle("ConsoleButtonStop", running);
    // The directory stays editable only when idle.
    directoryInput.disabled = running;
    // The command stays editable only when idle.
    commandInput.disabled = running;
  }

  // Run the command currently entered.
  async function RunCommand() {
    // A running command means the button is the stop control.
    if (running) {
      // Kill it through the bridge (the main process ends the child).
      if (window.FloatamBridge && window.FloatamBridge.KillConsoleCommand) {
        // Kill it.
        await window.FloatamBridge.KillConsoleCommand();
      }
      // Reflect idle (the close event confirms the end).
      SetRunning(false);
      // Done.
      return;
    }
    // Read the command line.
    const line = commandInput.value.trim();
    // An empty line is a no-op.
    if (!line) {
      // Nothing to run.
      return;
    }
    // The working directory (the field's value, defaults to the suite folder).
    const workingDirectory = directoryInput.value.trim() || ".";
    // Split the command into the program and the arguments (double quotes group arguments).
    const tokens = [];
    // The current token.
    let current = "";
    // The in-quotes flag.
    let inQuotes = false;
    // Walk the line.
    for (let i = 0; i < line.length; i += 1) {
      // The character.
      const ch = line[i];
      // The quote toggle.
      if (ch === '"') {
        // Flip.
        inQuotes = !inQuotes;
        // Continue.
        continue;
      }
      // The separator outside quotes.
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
    // A command needs at least the program.
    if (tokens.length === 0) {
      // Explain.
      window.Floatam.Toasts.Show("Console", "Info", "Type a command, for example: dir");
      // Done.
      return;
    }
    // Record the line in the persisted history (the desktop file or the browser store).
    AppendHistory(line);
    // The header line in the output.
    AppendChunk("$ " + line + "   (in " + workingDirectory + ")\n", false);
    // Reflect the running state.
    SetRunning(true);
    // Run through the bridge.
    const result = await window.FloatamBridge.RunConsoleCommand(tokens[0], tokens.slice(1), workingDirectory);
    // Guard the reply.
    if (!result || !result.Ok) {
      // Report the failure honestly.
      AppendChunk((result && result.Error) ? result.Error + "\n" : "The command could not be started.\n", true);
      // Back to idle.
      SetRunning(false);
    }
    // The stream events land through OnConsoleOutput (wired once at init).
  }

  // Append one line to the persisted history (the desktop file or the browser store; newest
  // last, capped at 500, consecutive duplicates collapse).
  async function AppendHistory(line) {
    // Guard the input.
    if (!line) {
      // Nothing to store.
      return;
    }
    // The desktop path: the main process owns the persistent file.
    if (window.FloatamBridge && typeof window.FloatamBridge.AppendCommandHistory === "function") {
      // Delegate.
      await window.FloatamBridge.AppendCommandHistory(line);
      // Reload the local copy (the file is the single source).
      await LoadHistory();
      // Done.
      return;
    }
    // The browser path: the local store.
    const stored = window.Floatam.Storage.Get("ConsoleHistory", []);
    // Collapse a repeat of the newest entry.
    if (stored.length > 0 && stored[stored.length - 1] === line) {
      // Already newest.
      return;
    }
    // Append.
    stored.push(line);
    // Cap at 500.
    const capped = stored.slice(-500);
    // Persist.
    window.Floatam.Storage.Set("ConsoleHistory", capped);
    // Adopt it.
    historyList = capped;
    // Reset the cursor to the empty slot.
    historyIndex = historyList.length;
  }

  // Load the persisted history into the module state (called once at init and after every
  // desktop-side append).
  async function LoadHistory() {
    // The desktop path.
    if (window.FloatamBridge && typeof window.FloatamBridge.ReadCommandHistory === "function") {
      // Ask the main process.
      const verdict = await window.FloatamBridge.ReadCommandHistory();
      // Adopt it.
      historyList = (verdict && Array.isArray(verdict.History)) ? verdict.History : [];
      // The cursor.
      historyIndex = historyList.length;
      // Done.
      return;
    }
    // The browser path.
    historyList = window.Floatam.Storage.Get("ConsoleHistory", []);
    // The cursor.
    historyIndex = historyList.length;
  }

  // Walk the history with the arrow keys (Up = older, Down = newer; the draft at the end).
  function WalkHistory(direction) {
    // Nothing to walk.
    if (historyList.length === 0) {
      // Done.
      return;
    }
    // Save the draft when leaving the empty slot.
    if (historyIndex >= historyList.length) {
      // Save it.
      historyDraft = commandInput.value;
    }
    // The move (clamped).
    historyIndex = Math.max(0, Math.min(historyList.length, historyIndex + direction));
    // The empty slot restores the draft.
    if (historyIndex >= historyList.length) {
      // Restore.
      commandInput.value = historyDraft;
      // Done.
      return;
    }
    // Show the entry.
    commandInput.value = historyList[historyIndex];
  }

  // Switch the visible mode ("Command" or "Tty").
  function SwitchMode(nextMode) {
    // The TTY needs the desktop bridge (the honest web-build refusal).
    if (nextMode === "Tty" && !(window.FloatamBridge && typeof window.FloatamBridge.StartTtySession === "function")) {
      // Explain.
      window.Floatam.Toasts.Show("The interactive terminal exists in the desktop app only", "Info", "The web build runs no local processes - a security boundary, not a missing feature");
      // Stay.
      return;
    }
    // Adopt it.
    activeMode = nextMode;
    // The pressed states.
    commandModeButton.classList.toggle("Active", activeMode === "Command");
    // The TTY button.
    ttyModeButton.classList.toggle("Active", activeMode === "Tty");
    // The runner rows.
    runnerRow.style.display = activeMode === "Command" ? "" : "none";
    // The output host.
    outputHost.style.display = activeMode === "Command" ? "" : "none";
    // The input row (the run controls belong to the runner).
    inputRowHost.style.display = activeMode === "Command" ? "" : "none";
    // Build the TTY pane lazily.
    if (activeMode === "Tty" && !ttyPaneBuilt) {
      // Build it.
      BuildTtyPane();
      // Remember.
      ttyPaneBuilt = true;
    }
    // The pane visibility.
    if (ttyPane) {
      // Toggle.
      ttyPane.style.display = activeMode === "Tty" ? "" : "none";
    }
    // Focus the right surface.
    if (activeMode === "Command") {
      // The command field.
      commandInput.focus();
    } else if (ttyController) {
      // The terminal.
      ttyController.Focus();
    }
  }

  // Build the interactive TTY pane (the command bar + the terminal host).
  function BuildTtyPane() {
    // The pane.
    ttyPane = document.createElement("div");
    // Mark it.
    ttyPane.className = "ConsoleTtyPane";
    // The command bar.
    const ttyBar = document.createElement("div");
    // Mark it.
    ttyBar.className = "ConsoleHeader";
    // The shell command field.
    ttyCommandInput = document.createElement("input");
    // Mark it.
    ttyCommandInput.className = "ConsoleDirectory";
    // Configure it.
    ttyCommandInput.type = "text";
    // The default shell per platform (the renderer reads the user agent).
    const isWindows = navigator.userAgent.indexOf("Windows") !== -1;
    // The default.
    ttyCommandInput.value = isWindows ? "powershell.exe" : "bash";
    // Label it.
    ttyCommandInput.setAttribute("aria-label", "Interactive shell program");
    // The tooltip.
    window.Floatam.Utils.AttachTooltip(ttyCommandInput, "The program to run inside the pseudo-terminal (vim, top, htop and friends work here)");
    // Attach it.
    ttyBar.appendChild(ttyCommandInput);
    // The arguments field.
    ttyArgsInput = document.createElement("input");
    // Mark it.
    ttyArgsInput.className = "ConsoleDirectory";
    // Configure it.
    ttyArgsInput.type = "text";
    // The placeholder.
    ttyArgsInput.placeholder = "Arguments (space-separated)";
    // Label it.
    ttyArgsInput.setAttribute("aria-label", "Interactive shell arguments");
    // Attach it.
    ttyBar.appendChild(ttyArgsInput);
    // The working directory field.
    ttyDirectoryInput = document.createElement("input");
    // Mark it.
    ttyDirectoryInput.className = "ConsoleDirectory";
    // Configure it.
    ttyDirectoryInput.type = "text";
    // The placeholder.
    ttyDirectoryInput.placeholder = "Working directory (defaults to the suite folder)";
    // Label it.
    ttyDirectoryInput.setAttribute("aria-label", "Interactive terminal working directory");
    // Attach it.
    ttyBar.appendChild(ttyDirectoryInput);
    // The start button.
    ttyStartButton = document.createElement("button");
    // Mark it.
    ttyStartButton.className = "ConsoleButton";
    // The type.
    ttyStartButton.type = "button";
    // The label.
    ttyStartButton.textContent = "Start";
    // Label it.
    ttyStartButton.setAttribute("aria-label", "Start the interactive terminal session");
    // Wire it.
    ttyStartButton.addEventListener("click", () => StartTty());
    // Attach it.
    ttyBar.appendChild(ttyStartButton);
    // The kill button.
    ttyKillButton = document.createElement("button");
    // Mark it.
    ttyKillButton.className = "ConsoleButton ConsoleButtonStop";
    // The type.
    ttyKillButton.type = "button";
    // The label.
    ttyKillButton.textContent = "Kill";
    // Label it.
    ttyKillButton.setAttribute("aria-label", "Kill the interactive terminal session");
    // Wire it.
    ttyKillButton.addEventListener("click", () => {
      // Delegate.
      if (ttyController) {
        // Kill it.
        ttyController.Kill();
      }
    });
    // Attach it.
    ttyBar.appendChild(ttyKillButton);
    // Attach the bar.
    ttyPane.appendChild(ttyBar);
    // The status line (the aria-live announcement surface).
    ttyStatusLine = document.createElement("div");
    // Mark it.
    ttyStatusLine.className = "ConsoleTtyStatus";
    // The opening text.
    ttyStatusLine.textContent = "The interactive terminal runs vim, top and friends inside a real pseudo-terminal.";
    // The live region.
    ttyStatusLine.setAttribute("aria-live", "polite");
    // Attach it.
    ttyPane.appendChild(ttyStatusLine);
    // The terminal host.
    const terminalHost = document.createElement("div");
    // Mark it.
    terminalHost.className = "ConsoleTtyHost";
    // Attach it.
    ttyPane.appendChild(terminalHost);
    // Build the emulator through the module.
    if (window.Floatam.Terminal && typeof window.Floatam.Terminal.BuildTerminalHost === "function") {
      // Build it.
      ttyController = window.Floatam.Terminal.BuildTerminalHost(terminalHost, { Cols: 100, Rows: 26, FontSize: 13 });
      // Announce the session end honestly.
      ttyController.OnClosed((payload) => {
        // The status text.
        ttyStatusLine.textContent = "The terminal session ended (exit code " + ((payload && payload.Code) !== undefined ? payload.Code : "unknown") + ").";
      });
    } else {
      // The honest fallback note.
      ttyStatusLine.textContent = "The terminal emulator module did not load - the one-shot runner still works.";
    }
    // Attach the pane (before the runner input row; the mode switch toggles both).
    panelRoot.insertBefore(ttyPane, inputRowHost);
  }

  // Start the interactive session from the command bar.
  async function StartTty() {
    // Guard the controller.
    if (!ttyController) {
      // Explain.
      window.Floatam.Toasts.Show("The terminal emulator is unavailable", "Error");
      // Done.
      return;
    }
    // A running session restarts (the controller kills the old one).
    if (ttyController.IsRunning()) {
      // Kill it.
      ttyController.Kill();
    }
    // The program.
    const program = ttyCommandInput.value.trim() || (navigator.userAgent.indexOf("Windows") !== -1 ? "powershell.exe" : "bash");
    // The arguments.
    const args = ttyArgsInput.value.trim() ? ttyArgsInput.value.trim().split(/\s+/) : [];
    // The directory.
    const workingDirectory = ttyDirectoryInput.value.trim() || ".";
    // Announce the start.
    ttyStatusLine.textContent = "Starting " + program + " …";
    // Start it.
    await ttyController.Start(program, args, workingDirectory);
    // Announce the outcome.
    ttyStatusLine.textContent = ttyController.IsRunning() ? "The terminal session is running - click it and type (Esc via the keyboard maps straight through)." : "The terminal session did not start (see the message inside the terminal).";
    // Focus it.
    ttyController.Focus();
  }

  // Toggle the drawer's visibility (the tray item, the Ctrl+` shortcut and the toggle share this).
  Console.Toggle = function () {
    // Guard the panel.
    if (!panelRoot) {
      // Nothing to toggle.
      return;
    }
    // Flip the hidden class.
    panelRoot.classList.toggle("ConsolePanelHidden");
    // Focus the command field when it became visible.
    if (!panelRoot.classList.contains("ConsolePanelHidden")) {
      // Focus it.
      commandInput.focus();
    }
  };

  // Build the panel (only inside the desktop shell with the bridge).
  Console.Init = async function () {
    // The panel exists only with the console bridge.
    const shellActive = (window.FloatamBridge && typeof window.FloatamBridge.RunConsoleCommand === "function");
    // Nothing to build in the web build.
    if (!shellActive) {
      // Done.
      return;
    }
    // Subscribe to the stream first (one subscription serves the whole session).
    window.FloatamBridge.OnConsoleOutput((payload) => {
      // Guard the payload.
      if (payload && typeof payload.Chunk === "string") {
        // Append it (the Err stream renders in the error color).
        AppendChunk(payload.Chunk, payload.Stream === "Err");
      }
    });
    // Subscribe to the command's end.
    window.FloatamBridge.OnConsoleClosed((payload) => {
      // The exit line (a null code reads as "killed").
      const code = payload && typeof payload.Code === "number" ? payload.Code : "killed";
      // The footer line.
      AppendChunk("\n[exit " + code + "]\n", false);
      // Back to idle.
      SetRunning(false);
    });

    // Load the persisted history once (the arrow keys walk it).
    await LoadHistory();

    // Create the root.
    panelRoot = document.createElement("section");
    // Mark it (starts hidden; the tray or the shortcut opens it).
    panelRoot.className = "ConsolePanel ConsolePanelHidden";
    // Label the region.
    panelRoot.setAttribute("role", "region");
    // Label it for assistive technology.
    panelRoot.setAttribute("aria-label", "Integrated console");
    // The header row.
    const headerRow = document.createElement("div");
    // Mark it.
    headerRow.className = "ConsoleHeader";
    // The title.
    const title = document.createElement("span");
    // Mark it.
    title.className = "ConsoleTitle";
    // Set it.
    title.textContent = "Console";
    // Attach it.
    headerRow.appendChild(title);
    // The mode switcher (the one-shot runner vs the interactive TTY).
    const modeGroup = document.createElement("div");
    // Mark it.
    modeGroup.className = "ConsoleModeGroup";
    // The group label.
    modeGroup.setAttribute("role", "group");
    // The accessible name.
    modeGroup.setAttribute("aria-label", "Console mode");
    // The runner toggle.
    commandModeButton = document.createElement("button");
    // Mark it.
    commandModeButton.className = "ConsoleModeButton Active";
    // The type.
    commandModeButton.type = "button";
    // The pressed state.
    commandModeButton.setAttribute("aria-pressed", "true");
    // The label.
    commandModeButton.textContent = "Command";
    // Label it.
    commandModeButton.setAttribute("aria-label", "One-shot command mode");
    // Wire it.
    commandModeButton.addEventListener("click", () => SwitchMode("Command"));
    // Attach it.
    modeGroup.appendChild(commandModeButton);
    // The TTY toggle.
    ttyModeButton = document.createElement("button");
    // Mark it.
    ttyModeButton.className = "ConsoleModeButton";
    // The type.
    ttyModeButton.type = "button";
    // The pressed state.
    ttyModeButton.setAttribute("aria-pressed", "false");
    // The label.
    ttyModeButton.textContent = "Interactive TTY";
    // Label it.
    ttyModeButton.setAttribute("aria-label", "Interactive terminal mode (the desktop app)");
    // Wire it.
    ttyModeButton.addEventListener("click", () => SwitchMode("Tty"));
    // Attach it.
    modeGroup.appendChild(ttyModeButton);
    // Attach the group.
    headerRow.appendChild(modeGroup);
    // The close affordance.
    const closeButton = document.createElement("button");
    // Mark it.
    closeButton.className = "ConsoleClose";
    // Set the type.
    closeButton.type = "button";
    // Label it.
    closeButton.setAttribute("aria-label", "Close the console panel");
    // The tooltip.
    window.Floatam.Utils.AttachTooltip(closeButton, "Close the console panel (Ctrl+` reopens it)");
    // The icon.
    closeButton.appendChild(window.Floatam.Icons.Get("Close", 14));
    // Wire the close.
    closeButton.addEventListener("click", () => Console.Toggle());
    // Attach it.
    headerRow.appendChild(closeButton);
    // Attach the header.
    panelRoot.appendChild(headerRow);

    // The runner's directory row (the mode switcher toggles it with the output host).
    runnerRow = document.createElement("div");
    // Mark it.
    runnerRow.className = "ConsoleHeader";
    // The working directory field.
    directoryInput = document.createElement("input");
    // Mark it.
    directoryInput.className = "ConsoleDirectory";
    // Configure it.
    directoryInput.type = "text";
    // The label.
    directoryInput.setAttribute("aria-label", "Working directory");
    // The placeholder.
    directoryInput.placeholder = "Working directory (defaults to the suite folder)";
    // The hint.
    window.Floatam.Utils.AttachTooltip(directoryInput, "The directory the command runs in (shell-free, arguments quoted with double quotes)");
    // Attach it.
    runnerRow.appendChild(directoryInput);
    // Attach the row.
    panelRoot.appendChild(runnerRow);

    // The output host (scrolls independently; the panel height bounds it).
    outputHost = document.createElement("div");
    // Mark it.
    outputHost.className = "ConsoleOutput";
    // The screen-reader role for streamed output.
    outputHost.setAttribute("role", "log");
    // Keep it live politely (new output announces itself).
    outputHost.setAttribute("aria-live", "polite");
    // The opening hint.
    AppendChunk("The command runner executes one command at a time (shell-free); Up/Down walks the persisted history; the Interactive TTY tab runs full-screen programs.\n", false);
    // Attach it.
    panelRoot.appendChild(outputHost);

    // The input row.
    const inputRowHost = document.createElement("div");
    // Mark it.
    inputRowHost.className = "ConsoleInputRow";
    // The prompt glyph.
    const prompt = document.createElement("span");
    // Mark it.
    prompt.className = "ConsolePrompt";
    // Set it.
    prompt.textContent = ">";
    // The prompt is decorative (the field is labeled).
    prompt.setAttribute("aria-hidden", "true");
    // Attach it.
    inputRow.appendChild(prompt);
    // The command field.
    commandInput = document.createElement("input");
    // Mark it.
    commandInput.className = "ConsoleInput";
    // Configure it.
    commandInput.type = "text";
    // Label it.
    commandInput.setAttribute("aria-label", "Command to run");
    // The placeholder.
    commandInput.placeholder = "Command (for example: python --version)";
    // The tooltip.
    window.Floatam.Utils.AttachTooltip(commandInput, "Run with Enter; Stop ends a running command");
    // Run on Enter; Up/Down walk the history.
    commandInput.addEventListener("keydown", (event) => {
      // Enter runs.
      if (event.key === "Enter") {
        // Stop the default.
        event.preventDefault();
        // Run it.
        RunCommand();
      }
      // Up walks the history backwards.
      if (event.key === "ArrowUp") {
        // Stop the default (the caret must not jump).
        event.preventDefault();
        // Walk.
        WalkHistory(-1);
      }
      // Down walks the history forwards.
      if (event.key === "ArrowDown") {
        // Stop the default.
        event.preventDefault();
        // Walk.
        WalkHistory(1);
      }
    });
    // Attach it.
    inputRowHost.appendChild(commandInput);
    // The run/stop button.
    runButton = document.createElement("button");
    // Mark it.
    runButton.className = "ConsoleButton";
    // Set the type.
    runButton.type = "button";
    // Set the label.
    runButton.textContent = "Run";
    // Label it.
    runButton.setAttribute("aria-label", "Run or stop the command");
    // Wire the run/stop.
    runButton.addEventListener("click", () => RunCommand());
    // Attach it.
    inputRowHost.appendChild(runButton);
    // Attach the input row.
    panelRoot.appendChild(inputRowHost);

    // Mount the panel above everything except the shell bar and the toasts.
    document.body.appendChild(panelRoot);
  };

  // Attach the module to the global namespace.
  window.Floatam.Console = Console;
})();
