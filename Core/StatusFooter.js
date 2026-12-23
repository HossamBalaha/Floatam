// StatusFooter.js — the status bar: live chips that subscribe to the event bus, the PWA install entry,
// the quick-action buttons, and — inside the desktop shell — the splash window controls (pin,
// compact, minimize, close) plus the desktop menu on right-click. Chips re-render on their events,
// never the whole page.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Footer = {};

  // Hold the captured install prompt event.
  let installPromptEvent = null;

  // Initialize the footer.
  Footer.Init = function () {
    // Create the footer bar.
    const bar = document.createElement("footer");
    // Mark it.
    bar.className = "StatusFooter";
    // Announce it.
    bar.setAttribute("role", "contentinfo");
    // Build the left cluster: brand + version.
    const leftCluster = document.createElement("div");
    // Mark it.
    leftCluster.className = "FooterCluster";
    // Build the brand chip.
    const brandChip = document.createElement("span");
    // Mark it.
    brandChip.className = "FooterBrand";
    // Set the text.
    brandChip.textContent = "Floatam";
    // Attach it.
    leftCluster.appendChild(brandChip);
    // Build the version chip.
    const versionChip = document.createElement("span");
    // Mark it.
    versionChip.className = "StatusChip";
    // Set the version text.
    versionChip.textContent = "v0.2.0";
    // Attach it.
    leftCluster.appendChild(versionChip);
    // Attach the left cluster.
    bar.appendChild(leftCluster);
    // Build the middle cluster: live status chips.
    const middleCluster = document.createElement("div");
    // Mark it.
    middleCluster.className = "FooterCluster FooterClusterCenter";
    // The windows chip.
    const windowsChip = document.createElement("span");
    // Mark it.
    windowsChip.className = "StatusChip";
    // Give it the id for live updates.
    windowsChip.id = "FooterWindowsChip";
    // Initial text.
    windowsChip.textContent = "0 windows";
    // Attach it.
    middleCluster.appendChild(windowsChip);
    // The theme chip.
    const themeChip = document.createElement("span");
    // Mark it.
    themeChip.className = "StatusChip";
    // Give it the id.
    themeChip.id = "FooterThemeChip";
    // Read the current theme label.
    const themeEntry = window.Floatam.ThemeEngine.Registry.find((entry) => entry.Id === window.Floatam.ThemeEngine.CurrentTheme());
    // Set the initial text.
    themeChip.textContent = themeEntry ? themeEntry.Label : "Theme";
    // Attach it.
    middleCluster.appendChild(themeChip);
    // The storage chip (carries its own class so the compact mode can fold it away).
    const storageChip = document.createElement("span");
    // Mark it.
    storageChip.className = "StatusChip FooterStorageChip";
    // Set the honest storage text.
    storageChip.textContent = window.Floatam.Storage.IsAvailable() ? "Stored locally" : "Session only";
    // Attach it.
    middleCluster.appendChild(storageChip);
    // The connectivity chip.
    const onlineChip = document.createElement("span");
    // Mark it.
    onlineChip.className = "StatusChip";
    // Give it the id.
    onlineChip.id = "FooterOnlineChip";
    // Set the initial state.
    onlineChip.textContent = navigator.onLine ? "Online" : "Offline";
    // Attach it.
    middleCluster.appendChild(onlineChip);
    // Attach the middle cluster.
    bar.appendChild(middleCluster);
    // Build the right cluster: actions.
    const rightCluster = document.createElement("div");
    // Mark it.
    rightCluster.className = "FooterCluster";
    // The install button (shown only when the browser offers installation).
    const installButton = document.createElement("button");
    // Mark it.
    installButton.className = "FooterButton";
    // Set the type.
    installButton.type = "button";
    // Label it.
    installButton.setAttribute("aria-label", "Install Floatam as an app");
    // Insert the icon.
    installButton.appendChild(window.Floatam.Icons.Get("Package", 15));
    // Append the label.
    installButton.appendChild(document.createTextNode("Install"));
    // Hidden until the browser fires beforeinstallprompt.
    installButton.style.display = "none";
    // Wire the install flow.
    installButton.addEventListener("click", async () => {
      // Guard the captured event.
      if (!installPromptEvent) {
        // Nothing to do.
        return;
      }
      try {
        // Show the browser prompt (guarded: a consumed event rejects).
        installPromptEvent.prompt();
        // Await the user's choice.
        const choice = await installPromptEvent.userChoice;
        // Report it.
        if (choice && choice.outcome === "accepted") {
          // Installed.
          window.Floatam.Toasts.Show("Floatam installed", "Success", "Find it in your applications");
        }
      } catch (installError) {
        // A consumed prompt is a quiet no-op, never an unhandled rejection.
        window.Floatam.Toasts.Show("Install prompt unavailable", "Info", "Use the browser's own install command");
      }
      // Consume the event either way.
      installPromptEvent = null;
      // Hide the button.
      installButton.style.display = "none";
    });
    // Attach the install button.
    rightCluster.appendChild(installButton);
    // The palette button.
    const paletteButton = document.createElement("button");
    // Mark it.
    paletteButton.className = "FooterButton";
    // Set the type.
    paletteButton.type = "button";
    // Label it.
    paletteButton.setAttribute("aria-label", "Open command palette (Ctrl+K)");
    // Insert the icon.
    paletteButton.appendChild(window.Floatam.Icons.Get("Command", 15));
    // Wire the palette.
    paletteButton.addEventListener("click", () => window.Floatam.Palette.Open());
    // Attach it.
    rightCluster.appendChild(paletteButton);
    // The settings button.
    const settingsButton = document.createElement("button");
    // Mark it.
    settingsButton.className = "FooterButton";
    // Set the type.
    settingsButton.type = "button";
    // Label it.
    settingsButton.setAttribute("aria-label", "Open settings (Ctrl+,)");
    // Insert the icon.
    settingsButton.appendChild(window.Floatam.Icons.Get("Settings", 15));
    // Wire the dialog.
    settingsButton.addEventListener("click", () => window.Floatam.Settings.Open());
    // Attach it.
    rightCluster.appendChild(settingsButton);
    // The desktop shell's window controls (pin, compact, minimize, close) live on the shell title
    // bar (Core/ShellBar.js): a real caption cluster with the bar itself as the only drag surface,
    // so every control keeps its real mouse events. The footer stays a status strip in every mode.
    // Attach the right cluster.
    bar.appendChild(rightCluster);
    // Mount the footer.
    document.body.appendChild(bar);
    // Wire the live chip updates.
    window.Floatam.Utils.Bus.On("WindowsChanged", (payload) => {
      // Update the windows chip text.
      windowsChip.textContent = payload.Count + (payload.Count === 1 ? " window" : " windows");
    });
    // The theme chip refresh.
    window.Floatam.Utils.Bus.On("ThemeChanged", (themeId) => {
      // Look the theme up.
      const entry = window.Floatam.ThemeEngine.Registry.find((item) => item.Id === themeId);
      // Update the text.
      themeChip.textContent = entry ? entry.Label : themeId;
    });
    // The connectivity chips.
    window.addEventListener("online", () => {
      // Update the chip.
      onlineChip.textContent = "Online";
    });
    // Offline listener.
    window.addEventListener("offline", () => {
      // Update the chip.
      onlineChip.textContent = "Offline";
    });
    // Capture the PWA install offer.
    window.addEventListener("beforeinstallprompt", (event) => {
      // Stop the browser's default mini-infobar.
      event.preventDefault();
      // Capture the event.
      installPromptEvent = event;
      // Reveal the install button only when the app is not ALREADY installed or running
      // standalone (installed sessions never see the redundant button).
      const runningStandalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches;
      // Hide it again when the app already runs as an installed app.
      if (runningStandalone) {
        // Keep it hidden.
        installButton.style.display = "none";
        // Done.
        return;
      }
      // Reveal the install button (the desktop shell never fires this, so it stays hidden there).
      installButton.style.display = "";
    });
    // Hide the install entry the moment the app is actually installed (through this button or the
    // browser's own UI — both end here).
    window.addEventListener("appinstalled", () => {
      // Forget any captured prompt.
      installPromptEvent = null;
      // Hide the button for good.
      installButton.style.display = "none";
      // Confirm.
      window.Floatam.Toasts.Show("Floatam installed", "Success", "Find it in your applications");
    });
    // The status bar serves the Floatam desktop menu on right-click in every mode; the shell's
    // window controls live on the title bar (Core/ShellBar.js) and the bare desktop serves the
    // same menu too — the title bar is the only drag surface anywhere in the app.
    window.Floatam.Menus.AttachContextMenu(bar, () => {
      // Serve the desktop list fresh at every right-click.
      return (window.Floatam.Desktop && window.Floatam.Desktop.DesktopMenuItems) ? window.Floatam.Desktop.DesktopMenuItems() : [];
    });
  };

  // Attach the module to the global namespace.
  window.Floatam.Footer = Footer;
})();
