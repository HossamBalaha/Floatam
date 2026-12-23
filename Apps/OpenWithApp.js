// OpenWithApp.js — the Editors & Launch workbench (was: Open With / Editors submenu).
// Remodels the 6 original tools: the file-properties report replaces "Show File Properties in Notepad",
// and the five editor launchers (VS Code, Notepad++, Sublime, Vim, IntelliJ) launch for real through the
// desktop bridge when present, or produce the exact copy-paste command lines otherwise — never a silent no-op.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The FilesDelivered unsubscribe handle for this app's window (held at module scope so the close
  // path can release it; released on close so a reopen never stacks a second, stale listener).
  let unsubscribeFiles = null;

  // The editor registry: the launch command and the display name per original menu entry.
  const EditorRegistry = [
    { Id: "VSCode", Label: "Open in VS Code", Original: "Open in VS Code", Icon: "Code", Command: "code" },
    { Id: "NotepadPP", Label: "Open in Notepad++", Original: "Open in Notepad++", Icon: "Edit", Command: "notepad++" },
    { Id: "Sublime", Label: "Open in Sublime Text", Original: "Open in Sublime Text", Icon: "Book", Command: "subl" },
    { Id: "Vim", Label: "Open in Vim", Original: "Open in Vim", Icon: "Terminal", Command: "vim" },
    { Id: "IntelliJ", Label: "Open in IntelliJ IDEA", Original: "Open in IntelliJ IDEA", Icon: "Cube", Command: "idea" }
  ];

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "OpenWith",
    // The window title.
    Title: "Editors & Launch",
    // The dock icon.
    Icon: "ExternalLink",
    // The blurb.
    Blurb: "File properties plus one-click launches into VS Code, Notepad++, Sublime, Vim or IntelliJ.",
    // The preferred geometry.
    Width: 1000,
    // The preferred height.
    Height: 720,
    // The remodeled tools.
    Tools: [
      { Id: "ShowProps", Label: "Show File Properties", Original: "Show File Properties in Notepad", Icon: "Info", Description: "A full properties report for the tray file: name, size, type, modified date." }
    ].concat(EditorRegistry.map((editor) => ({ Id: editor.Id, Label: editor.Label, Original: editor.Original, Icon: editor.Icon, Description: "Launch the file in " + editor.Label.replace("Open in ", "") + " (real launch in the desktop build; the exact command otherwise)." })))
      .concat([{ Id: "TerminalHere", Label: "Open Terminal Here", Icon: "Terminal", Description: "Open CMD, PowerShell or Bash in the tray file's parent directory (desktop build; the exact command otherwise)." },
               { Id: "DefaultAppSetter", Label: "Set Default Application", Icon: "Settings", Description: "Open the OS default-apps settings for an extension (desktop build; the manual steps otherwise)." },
               { Id: "CustomProfiles", Label: "Custom Editor Profiles", Icon: "Star", Description: "Save your own launch commands (with {file}) and run them on the tray file." }]),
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
      // The custom editor profiles row (name + command inputs, the saved profile buttons).
      const profileRow = document.createElement("div");
      // Mark it.
      profileRow.className = "OptionRow";
      // The profile name input.
      const profileNameInput = document.createElement("input");
      // Mark it.
      profileNameInput.className = "FindInput";
      // Configure it.
      profileNameInput.type = "text";
      // The placeholder.
      profileNameInput.placeholder = "Profile name (e.g. Neovim)";
      // Label it.
      profileNameInput.setAttribute("aria-label", "Custom editor profile name");
      // Attach it.
      profileRow.appendChild(profileNameInput);
      // The command input.
      const profileCommandInput = document.createElement("input");
      // Mark it.
      profileCommandInput.className = "FindInput";
      // Configure it.
      profileCommandInput.type = "text";
      // The placeholder.
      profileCommandInput.placeholder = "Command (e.g. nvim \"{file}\")";
      // Label it.
      profileCommandInput.setAttribute("aria-label", "Custom editor launch command");
      // Attach it.
      profileRow.appendChild(profileCommandInput);
      // The add button.
      const profileAddButton = document.createElement("button");
      // Mark it.
      profileAddButton.className = "MiniButton";
      // Set the type.
      profileAddButton.type = "button";
      // Set the label.
      profileAddButton.textContent = "Save Profile";
      // Wire the save.
      profileAddButton.addEventListener("click", () => {
        // The name.
        const profileName = profileNameInput.value.trim();
        // The command.
        const profileCommand = profileCommandInput.value.trim();
        // Guard both fields.
        if (!profileName || !profileCommand) {
          // Explain.
          Floatam.Toasts.Show("Name and command are both needed", "Error", "Example: Neovim + nvim \"{file}\"");
          // Stop.
          return;
        }
        // Read the stored profiles.
        const profiles = Floatam.Storage.Get("CustomEditors", []);
        // Append the new one (the id stays unique).
        profiles.push({ Id: String(Date.now()), Label: profileName, Command: profileCommand });
        // Persist.
        Floatam.Storage.Set("CustomEditors", profiles);
        // Rebuild the row.
        RefreshProfileButtons();
        // Confirm.
        Floatam.Toasts.Show("Profile saved", "Success", "Reopen this window to see its launch card, or use the buttons here");
      });
      // Attach it.
      profileRow.appendChild(profileAddButton);
      // Attach the row.
      content.appendChild(profileRow);
      // The saved-profile launch buttons host.
      const profileButtonsHost = document.createElement("div");
      // Mark it.
      profileButtonsHost.className = "OptionRow";
      // Attach it.
      content.appendChild(profileButtonsHost);
      // Rebuild the saved-profile buttons.
      function RefreshProfileButtons() {
        // Clear the host.
        profileButtonsHost.textContent = "";
        // The saved profiles.
        const profiles = Floatam.Storage.Get("CustomEditors", []);
        // The honest empty note.
        if (profiles.length === 0) {
          // The note.
          const note = document.createElement("span");
          // Set it.
          note.textContent = "No custom profiles yet - name + command above builds one.";
          // Attach it.
          profileButtonsHost.appendChild(note);
          // Done.
          return;
        }
        // One launch + remove pair per profile.
        profiles.forEach((profile) => {
          // The launch button.
          const launchButton = document.createElement("button");
          // Mark it.
          launchButton.className = "MiniButton";
          // Set the type.
          launchButton.type = "button";
          // Set the label.
          launchButton.textContent = profile.Label;
          // Explain it.
          Floatam.Utils.AttachTooltip(launchButton, "Launch the tray file with: " + profile.Command);
          // Wire the launch.
          launchButton.addEventListener("click", async () => {
            // Guard the tray.
            const files = tray.Files();
            // Explain.
            if (files.length === 0) {
              // Explain.
              Floatam.Toasts.Show("No file loaded", "Error", "Drop a file into the tray first");
              // Stop.
              return;
            }
            // Resolve the on-disk path (the desktop bridge) or the plain name (the web build).
            const path = (window.FloatamBridge && window.FloatamBridge.GetPathForFile) ? (window.FloatamBridge.GetPathForFile(files[0]) || files[0].name) : files[0].name;
            // The concrete command.
            const concrete = profile.Command.replace(/\{file\}/g, '"' + path + '"');
            // Branch on the bridge.
            if (window.FloatamBridge && typeof window.FloatamBridge.LaunchCustomCommand === "function") {
              // Launch through the bridge (shell:false, the file path substituted).
              const result = await window.FloatamBridge.LaunchCustomCommand(profile.Command, path);
              // Report.
              output.ShowText(result && result.Ok ? "Launched: " + concrete : "Launch refused: " + (result && result.Error ? result.Error : "the desktop bridge declined"), "LaunchReport.txt");
            } else {
              // The web build shows the exact command to copy.
              output.ShowText("The web build cannot spawn processes (the browser sandbox). Run this in a terminal yourself:\n\n  " + concrete + "\n\nThe DESKTOP build launches it directly.", "LaunchReport.txt");
              // Toast.
              Floatam.Toasts.Show("Command ready to copy", "Info", "The desktop build runs it directly");
            }
          });
          // Attach it.
          profileButtonsHost.appendChild(launchButton);
          // The remove button.
          const removeButton = document.createElement("button");
          // Mark it.
          removeButton.className = "MiniButton";
          // Set the type.
          removeButton.type = "button";
          // Label it.
          removeButton.setAttribute("aria-label", "Remove the " + profile.Label + " profile");
          // Set the label.
          removeButton.textContent = "\u00d7";
          // Wire the removal.
          removeButton.addEventListener("click", () => {
            // Remove it.
            Floatam.Storage.Set("CustomEditors", Floatam.Storage.Get("CustomEditors", []).filter((candidate) => candidate.Id !== profile.Id));
            // Refresh.
            RefreshProfileButtons();
            // Confirm.
            Floatam.Toasts.Show("Profile removed", "Success");
          });
          // Attach it.
          profileButtonsHost.appendChild(removeButton);
        });
      }
      // Render the initial set.
      RefreshProfileButtons();
      // The terminal selector + default-app row.
      const shellRow = document.createElement("div");
      // Mark it.
      shellRow.className = "OptionRow";
      // The terminal selector.
      const terminalSelect = document.createElement("select");
      // Mark it.
      terminalSelect.className = "SettingSelect";
      // Label it.
      terminalSelect.setAttribute("aria-label", "Which terminal to open");
      // The shells.
      [["cmd", "Command Prompt"], ["powershell", "PowerShell"], ["bash", "Bash"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        terminalSelect.appendChild(option);
      });
      // Attach it.
      shellRow.appendChild(terminalSelect);
      // The extension input (the default-app setter).
      const defaultExtInput = document.createElement("input");
      // Mark it.
      defaultExtInput.className = "FindInput";
      // Configure it.
      defaultExtInput.type = "text";
      // The placeholder.
      defaultExtInput.placeholder = "Extension (e.g. .txt)";
      // Label it.
      defaultExtInput.setAttribute("aria-label", "File extension for the default-app setter");
      // Attach it.
      shellRow.appendChild(defaultExtInput);
      // Attach the row.
      content.appendChild(shellRow);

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
      // Guard: a file must be loaded.
      function RequireFile() {
        // Check.
        if (tray.Files().length === 0) {
          // Explain.
          Floatam.Toasts.Show("No file loaded", "Error", "Drop or pick a file first");
          // Refuse.
          return false;
        }
        // Ready.
        return true;
      }
      // Build the launch report for the browser path.
      function ShowCommandReport(editor, fileName) {
        // Build the three flavors.
        const commands = Floatam.FileBridge.BuildEditorCommands(editor.Command, fileName);
        // Compose the report.
        const report = "Floatam cannot launch desktop editors from a browser page — run the matching line yourself:\n\nPowerShell:\n  " + commands.PowerShell + "\n\nCommand Prompt:\n  " + commands.Cmd + "\n\nBash:\n  " + commands.Bash + "\n\nThe Floatam desktop build launches " + editor.Label.replace("Open in ", "") + " directly through its bridge.";
        // Show it (the report panel carries its own Copy button — the clipboard is never overwritten behind the user's back).
        output.ShowText(report, "LaunchCommand.txt");
        // Point at the copy affordance instead of hijacking the clipboard.
        Floatam.Toasts.Show("Command lines ready", "Info", "Use Copy in the result panel to take a line");
      }
      // Launch one editor for the first tray file.
      async function LaunchEditor(editor) {
        // Guard.
        if (!RequireFile()) {
          // Stop.
          return;
        }
        // The first file.
        const file = tray.Files()[0];
        // Try the desktop bridge path.
        if (Floatam.FileBridge.HasDesktopBridge()) {
          // Resolve the real path.
          const path = window.FloatamBridge.GetPathForFile(file);
          // Guard a missing path.
          if (!path) {
            // Fall back to the command report.
            ShowCommandReport(editor, file.name);
            // Done.
            return;
          }
          // Launch through the bridge (guarded so an IPC rejection surfaces instead of
          // becoming an unhandled promise rejection).
          try {
            // The launch result.
            const result = await window.FloatamBridge.LaunchEditor(editor.Command, path);
            // Report the outcome.
            if (result && result.Ok) {
              // Confirm.
              Floatam.Toasts.Show("Launched " + editor.Label.replace("Open in ", ""), "Success", path);
            } else {
              // The launch failed (usually the editor is not installed).
              Floatam.Toasts.Show("Launch failed", "Error", (result && result.Error) || "The editor may not be installed");
              // Show the command as the fallback.
              ShowCommandReport(editor, file.name);
            }
          } catch (bridgeError) {
            // The bridge itself rejected.
            Floatam.Toasts.Show("Launch failed", "Error", String(bridgeError.message || bridgeError));
            // Show the command as the fallback.
            ShowCommandReport(editor, file.name);
          }
          // Done.
          return;
        }
        // Browser path: the exact command lines.
        ShowCommandReport(editor, file.name);
      }
      // The handlers table.
      const handlers = {
        // The properties report.
        ShowProps: async () => {
          // Guard.
          if (!RequireFile()) {
            // Stop.
            return;
          }
          // The first file.
          const file = tray.Files()[0];
          // Read the common metadata.
          const modified = file.lastModified ? new Date(file.lastModified) : null;
          // Compose the report lines.
          const lines = [
            "Name:         " + file.name,
            "Size:         " + Floatam.Utils.FormatBytes(file.size) + " (" + file.size.toLocaleString("en-US") + " bytes)",
            "Type:         " + (file.type || "Unknown"),
            "Modified:     " + (modified ? Floatam.Utils.FormatTimestamp(modified) : "Unknown"),
            "In-place:     " + (tray.Handles().get(file) ? "Yes (handle available)" : "No (picked through the basic input)")
          ];
          // Show the report.
          output.ShowText(lines.join("\n"), file.name + ".Properties.txt");
          // Confirm.
          Floatam.Toasts.Show("Properties ready", "Success");
        },
        // Open the default system terminal in the tray file's parent directory.
        TerminalHere: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No file loaded", "Error", "Drop a file first - its folder is where the terminal opens");
            // Stop.
            return;
          }
          // Resolve the on-disk path.
          const path = (window.FloatamBridge && window.FloatamBridge.GetPathForFile) ? window.FloatamBridge.GetPathForFile(files[0]) : null;
          // The chosen shell.
          const shell = terminalSelect.value;
          // The desktop bridge path.
          if (window.FloatamBridge && typeof window.FloatamBridge.OpenTerminal === "function" && path) {
            // Open it.
            const result = await window.FloatamBridge.OpenTerminal(shell, path);
            // Report.
            if (result && result.Ok) {
              // Confirm.
              Floatam.Toasts.Show("Terminal opened", "Success", shell + " in " + (result.Directory || "the file's folder"));
            } else {
              // The refusal.
              Floatam.Toasts.Show("Terminal refused", "Error", result && result.Error ? result.Error : "The OS declined");
            }
            // Done.
            return;
          }
          // The web build: the honest instructions with the concrete command.
          const directory = path ? path.replace(/[\\/][^\\/]+$/, "") : "(the file's folder)";
          // The commands per shell.
          const commands = {
            // CMD.
            cmd: 'start "" cmd /K "cd /d ' + directory + '"',
            // PowerShell.
            powershell: 'Start-Process powershell -WorkingDirectory "' + directory + '"',
            // Bash.
            bash: 'cd "' + directory + '" && $SHELL'
          };
          // Show them.
          output.ShowText("The browser cannot spawn terminals. The desktop build opens " + shell + " directly; in the web build run this yourself:\n\n  " + commands[shell] + "\n\n(the directory is derived from the tray file's path - drop files from your file manager so the path is real)", "TerminalHere.txt");
          // Toast.
          Floatam.Toasts.Show("Command ready to copy", "Info", "The desktop build opens the terminal directly");
        },
        // Default Application Setter: open the OS's default-apps settings focused on the right
        // surface (Windows: ms-settings:defaultapps; Linux: the GNOME control center; macOS: the
        // instructions), with the extension's current association probed where possible.
        DefaultAppSetter: async () => {
          // The extension (normalize to a leading dot).
          const rawExtension = defaultExtInput.value.trim();
          // The normalized form.
          const extension = rawExtension.startsWith(".") ? rawExtension : ("." + rawExtension);
          // Guard it.
          if (!/^\.[A-Za-z0-9]{1,10}$/.test(extension)) {
            // Explain.
            Floatam.Toasts.Show("Enter a file extension", "Error", "Example: .txt (the field sits above the tool grid)");
            // Stop.
            return;
          }
          // The bridge path.
          if (window.FloatamBridge && typeof window.FloatamBridge.OpenDefaultAppsSettings === "function") {
            // Open the settings.
            const result = await window.FloatamBridge.OpenDefaultAppsSettings(extension);
            // Report.
            if (result && result.Ok) {
              // Confirm with the honest explanation.
              Floatam.Toasts.Show("Default-apps settings opened", "Success", "Pick the app for " + extension + " there - the OS itself must record the choice");
            } else {
              // The refusal.
              Floatam.Toasts.Show("Could not open the settings", "Error", result && result.Error ? result.Error : "The OS declined");
            }
            // Done.
            return;
          }
          // The web build: the honest per-OS instructions.
          output.ShowText("Setting a default application is an OS-level operation the browser sandbox cannot perform. The desktop build opens your OS's default-apps settings directly; manually:\n\nWindows 10/11:\n  Settings > Apps > Default apps > choose an app > " + extension + "\n  (or: start ms-settings:defaultapps from Run)\n\nmacOS:\n  Right-click a " + extension + " file > Get Info > Open with > (the app) > Change All...\n\nLinux (GNOME):\n  Settings > Default Applications, or:\n  xdg-mime default <app>.desktop application/<mime>\n\nThe OS records the association itself - applications that try to force it silently are the ones you do not want.", "DefaultAppGuide.txt");
          // Toast.
          Floatam.Toasts.Show("Guide ready", "Info", "The desktop build opens the OS settings directly");
        },
        // The Custom Editor Profiles card: focus the manager row and explain it.
        CustomProfiles: () => {
          // Focus the name input so the flow starts right there.
          profileNameInput.focus();
          // Guide.
          Floatam.Toasts.Show("Custom profiles", "Info", "Name + command above; use {file} for the file path. Saved profiles appear as buttons beside it");
        }
      };
      // Add every editor handler.
      EditorRegistry.forEach((editor) => {
        // Register the launch handler.
        handlers[editor.Id] = () => LaunchEditor(editor);
      });
      // Build the tool grid.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => {
        // Dispatch.
        handlers[toolDef.Id]();
      });
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Pick a file.
          { Label: "Pick File…", Icon: "Upload", Action: async () => {
            // Through the input.
            const picked = await Floatam.FileBridge.PickFiles("", false);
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
        if (payload.AppId !== "OpenWith") {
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
