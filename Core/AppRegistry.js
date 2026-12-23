// AppRegistry.js — the application registry and the suite bootstrap.
// Every app registers here; the registry drives the dock, the palette and the deep links, and boots the
// whole shell (desktop, dock, palette, footer, first-run welcome) once the DOM is ready.

// Wrap the module in an IIFE.
(function () {
  // Hold the registry map keyed by app id.
  const registry = new Map();

  // Hold the load order for stable listing.
  const loadOrder = [];

  // Register an application definition.
  function RegisterApp(appDef) {
    // Guard against duplicate registrations (idempotency rule).
    if (registry.has(appDef.Id)) {
      // Ignore the duplicate silently.
      return;
    }
    // Store the definition.
    registry.set(appDef.Id, appDef);
    // Record the load order.
    loadOrder.push(appDef.Id);
  }

  // List every registered app in registration order.
  function ListApps() {
    // Map the ids to their definitions.
    return loadOrder.map((id) => registry.get(id));
  }

  // Fetch one app definition.
  function GetApp(appId) {
    // Look it up.
    return registry.get(appId) || null;
  }

  // Open one app's window (creating it when needed).
  function OpenApp(appId) {
    // Fetch the definition.
    const appDef = registry.get(appId);
    // Refuse unknown apps.
    if (!appDef) {
      // Report honestly.
      console.error("Floatam: unknown app id", appId);
      // Done.
      return null;
    }
    // The window manager handles the singleton focus path.
    return window.Floatam.Windows.Open({
      // The app id keys the singleton.
      AppId: appDef.Id,
      // The window title.
      Title: appDef.Title,
      // The title bar icon.
      Icon: appDef.Icon,
      // The preferred geometry.
      Width: appDef.Width || 860,
      // The preferred height.
      Height: appDef.Height || 620,
      // The app's own build step.
      Build: appDef.Build,
      // Close vetoes come from the app.
      OnClose: appDef.OnClose
    });
  }

  // Record one tool use (the settings usage panel reads the same counts).
  function TrackToolUse(appId, toolId) {
    // Read the current counts.
    const usage = window.Floatam.Storage.Get("ToolUsage", {});
    // The composite key (app + tool).
    const key = appId + "/" + toolId;
    // Increment.
    usage[key] = (Number(usage[key]) || 0) + 1;
    // Persist (defensively: a blocked store never blocks opening the tool).
    try {
      // Write it.
      window.Floatam.Storage.Set("ToolUsage", usage);
    } catch (usageError) {
      // Best-effort only.
    }
  }

  // Open an app and flash one of its tools (the dock/palette deep link).
  function OpenTool(appId, toolId) {
    // Track the use first (every open counts, including deep links).
    TrackToolUse(appId, toolId);
    // Open or focus the app window.
    const record = OpenApp(appId);
    // Bail out when the app is unknown.
    if (!record) {
      // Nothing to flash.
      return;
    }
    // Find the tool card inside the window content.
    const card = record.Content.querySelector('[data-tool-id="' + toolId + '"]');
    // Flash and scroll it when present.
    if (card) {
      // Scroll the card into view.
      card.scrollIntoView({ block: "center", behavior: "smooth" });
      // Cancel a pending flash timer from an earlier deep link to this same card (its blind
      // timeout used to strip the class mid-way through the new flash).
      if (card.dataset.flashTimer) {
        // Cancel it.
        clearTimeout(Number(card.dataset.flashTimer));
      }
      // Restart the flash animation by re-adding the class on a fresh frame.
      card.classList.remove("ToolCardFlash");
      // Force a reflow so the animation restarts.
      void card.offsetWidth;
      // Add the flash class.
      card.classList.add("ToolCardFlash");
      // Arm the per-card timer.
      card.dataset.flashTimer = String(setTimeout(() => card.classList.remove("ToolCardFlash"), 1600));
    }
    // Flash the window itself too.
    record.Flash();
  }

  // Handle the RestoreWindow bus event (the dock chips).
  function WireRestore() {
    // Listen for restore requests.
    window.Floatam.Utils.Bus.On("RestoreWindow", (payload) => {
      // Restore through the window manager by id so EVERY window can come back from its chip —
      // routing through the registry used to strand unregistered windows (the welcome card)
      // minimized forever with a dead chip and an "unknown app id" console error.
      window.Floatam.Windows.RestoreById(payload.Id);
    });
  }

  // Build and register the internal About window.
  function RegisterAboutApp() {
    // The application facts shown on the About window (kept in one place, mirrored in the docs).
    const aboutFacts = {
      // The version (the same single value every surface reads).
      Version: "0.2.0",
      // The release date of this version.
      Released: "2026-12-23",
      // The one-line technical identity.
      TechLine: "Plain HTML/CSS/JS, zero dependencies \u00b7 the in-house ZIP/TAR/GZIP/AES-256 engines \u00b7 the Electron 45 desktop shell",
      // The license short form.
      License: "CC BY-NC 4.0",
      // The repository.
      Repository: "https://github.com/HossamBalaha/Floatam",
      // The documentation site.
      Docs: "https://floatam.readthedocs.io/",
      // The author website.
      Website: "https://hossambalaha.github.io/",
      // The author's academic profile links.
      Scholar: "https://scholar.google.com/citations?user=S_EDE0QAAAAJ&hl=en",
      // The ORCiD record.
      Orcid: "https://orcid.org/0000-0002-0686-4411",
      // The professional profile.
      Linkedin: "https://www.linkedin.com/in/hossam-magdy-balaha",
      // The contact address (the suite's own README lists this one).
      Email: "hmbala01@louisville.edu",
      // The optional support page.
      Support: "https://www.buymeacoffee.com/hossammbalaha"
    };

    // Register the about definition.
    RegisterApp({
      // The stable id.
      Id: "About",
      // The title.
      Title: "About Floatam",
      // The icon.
      Icon: "Info",
      // The blurb.
      Blurb: "Version, author, license and help.",
      // No tools, so no dock orb.
      Tools: [],
      // A comfortable reading width for the profile sections.
      Width: 760,
      // The height.
      Height: 620,
      // The build step.
      Build: (content) => {
        // The about card.
        const card = document.createElement("div");
        // Mark it.
        card.className = "AboutCard AboutCardWindow";
        // The identity row: the logo, the name and the tagline.
        const identityRow = document.createElement("div");
        // Mark it.
        identityRow.className = "AboutIdentity";
        // The logo.
        const logo = document.createElement("img");
        // Point at the logo.
        logo.src = "Assets/logo.svg";
        // Describe it.
        logo.alt = "Floatam logo";
        // Size it.
        logo.width = 72;
        // The height.
        logo.height = 72;
        // Attach it.
        identityRow.appendChild(logo);
        // The identity text column.
        const identityText = document.createElement("div");
        // Mark it.
        identityText.className = "AboutIdentityText";
        // The name.
        const nameLine = document.createElement("h2");
        // Set it.
        nameLine.textContent = "Floatam";
        // Attach it.
        identityText.appendChild(nameLine);
        // The tagline (the tool count is computed at build time, never hardcoded — it can never drift).
        const tagline = document.createElement("p");
        // Set it with the live count.
        tagline.textContent = "The floating app suite \u2014 " + window.Floatam.ListApps().reduce((sum, appDef) => sum + ((appDef.Tools || []).length), 0) + " everyday file, text and media tools as floating, draggable windows. Portable from a folder, installable as an app, zero dependencies.";
        // Attach it.
        identityText.appendChild(tagline);
        // The version line (the tech identity, exactly like the suite's About references).
        const versionLine = document.createElement("p");
        // Mark it.
        versionLine.className = "AboutVersionLine";
        // Set it.
        versionLine.textContent = "Version " + aboutFacts.Version + " \u00b7 released " + aboutFacts.Released + " \u00b7 " + aboutFacts.TechLine;
        // Attach it.
        identityText.appendChild(versionLine);
        // Attach the text column.
        identityRow.appendChild(identityText);
        // Attach the identity row.
        card.appendChild(identityRow);

        // The link row: every external destination as a real anchor (the OS browser opens them;
        // the desktop shell routes them out; the web build opens plain tabs).
        const linkRow = document.createElement("div");
        // Mark it.
        linkRow.className = "AboutLinkRow";
        // The link builders.
        const linkTargets = [
          { Label: "GitHub", Hint: "The source repository", Href: aboutFacts.Repository },
          { Label: "Docs", Hint: "The full documentation site", Href: aboutFacts.Docs },
          { Label: "Website", Hint: "The author's portfolio", Href: aboutFacts.Website },
          { Label: "Scholar", Hint: "Google Scholar profile", Href: aboutFacts.Scholar },
          { Label: "ORCiD", Hint: "The author's ORCiD record", Href: aboutFacts.Orcid },
          { Label: "LinkedIn", Hint: "The author's LinkedIn profile", Href: aboutFacts.Linkedin }
        ];
        // Build one anchor per target.
        linkTargets.forEach((target) => {
          // The anchor.
          const link = document.createElement("a");
          // Mark it.
          link.className = "AboutLinkButton";
          // The destination.
          link.href = target.Href;
          // Open beside the app, never replacing it.
          link.target = "_blank";
          // The standard rel.
          link.rel = "noopener noreferrer";
          // Label it.
          link.textContent = target.Label;
          // Attach the styled tooltip through the shared channel.
          window.Floatam.Utils.AttachTooltip(link, target.Hint + " \u2014 opens in your browser");
          // Attach the link.
          linkRow.appendChild(link);
        });
        // The email button copies the address (a mailto anchor would fight the CSP-neutral app).
        const emailButton = document.createElement("button");
        // Mark it like the links.
        emailButton.className = "AboutLinkButton";
        // Set the type.
        emailButton.type = "button";
        // Set the label.
        emailButton.textContent = "Email";
        // Explain the copy behavior.
        window.Floatam.Utils.AttachTooltip(emailButton, "Copy the author's email address to the clipboard");
        // Wire the copy.
        emailButton.addEventListener("click", () => {
          // Copy through the guarded channel.
          if (navigator.clipboard && navigator.clipboard.writeText) {
            // Copy it.
            navigator.clipboard.writeText(aboutFacts.Email).then(() => {
              // Confirm.
              window.Floatam.Toasts.Show("Email copied", "Success", aboutFacts.Email);
            }).catch(() => {
              // The clipboard refused: show the address instead.
              window.Floatam.Toasts.Show("Clipboard blocked", "Error", aboutFacts.Email);
            });
          } else {
            // No clipboard API: show the address.
            window.Floatam.Toasts.Show("Email", "Info", aboutFacts.Email);
          }
        });
        // Attach the email button.
        linkRow.appendChild(emailButton);
        // Attach the link row.
        card.appendChild(linkRow);

        // The author profile block.
        const profileBlock = document.createElement("div");
        // Mark it.
        profileBlock.className = "AboutProfile";
        // The profile heading.
        const profileHeading = document.createElement("h3");
        // Set it.
        profileHeading.textContent = "About the author";
        // Attach it.
        profileBlock.appendChild(profileHeading);
        // The name and roles.
        const authorLine = document.createElement("p");
        // Set it.
        authorLine.textContent = "Hossam Magdy Balaha (HMB) \u2014 AI Researcher & Senior Full-Stack / Cross-Platform Engineer.";
        // Attach it.
        profileBlock.appendChild(authorLine);
        // The positions line.
        const positionsLine = document.createElement("p");
        // Set it.
        positionsLine.textContent = "Ph.D. Candidate & Graduate Teaching Assistant, Bioengineering \u2014 University of Louisville. Assistant Lecturer, Computer Engineering & Control Systems \u2014 Mansoura University.";
        // Attach it.
        profileBlock.appendChild(positionsLine);
        // The education list.
        const educationList = document.createElement("ul");
        // The entries.
        ["Ph.D., Interdisciplinary Studies \u2014 Translational Bioengineering, University of Louisville (2022\u2013present)", "Graduate Certificate, AI in Medicine \u2014 University of Louisville (2024)", "M.Sc., Computer Engineering & Control Systems \u2014 Mansoura University (2020), GPA 4.00/4.00", "B.Sc., Computers & Systems Engineering \u2014 Mansoura University (2016), 94.23% with Honors"].forEach((entry) => {
          // The item.
          const item = document.createElement("li");
          // Set the text.
          item.textContent = entry;
          // Attach it.
          educationList.appendChild(item);
        });
        // Attach the education list.
        profileBlock.appendChild(educationList);
        // The highlights list.
        const highlightsList = document.createElement("ul");
        // The entries.
        ["H-index 30 \u00b7 i10-index 65 \u00b7 3,000+ citations (Google Scholar, Dec 2026)", "Top 2% Scientists Globally \u2014 Stanford/Elsevier (2025 & 2026)", "Top-1000 Scholar (2026 edition) \u2014 Top 0.47% in AI in Cancer Detection", "UofL Student Champion (2025\u20132026 academic year)", "Best Student Paper Award (Track 6) \u2014 ICPR 2024", "US patent: AI-based cervical vertebral maturation assessment", "Author of \u201cThe AI Starter Kit: From Data to Models with Python, Vol. 1\u201d (KDP, Dec 2025) and \u201cStatistical Inference for AI Experiments, Vol. 1\u201d (KDP, 2026)", "Associate Editor \u2014 Mansoura Engineering Journal"].forEach((entry) => {
          // The item.
          const item = document.createElement("li");
          // Set the text.
          item.textContent = entry;
          // Attach it.
          highlightsList.appendChild(item);
        });
        // Attach the highlights list.
        profileBlock.appendChild(highlightsList);
        // The research interests line.
        const interestsLine = document.createElement("p");
        // Set it.
        interestsLine.textContent = "Research interests: medical image analysis \u00b7 deep learning \u00b7 computer vision \u00b7 radiomics \u00b7 explainable AI \u00b7 meta-heuristic optimization \u00b7 full-stack development \u00b7 IoT \u00b7 embedded systems.";
        // Attach it.
        profileBlock.appendChild(interestsLine);
        // Attach the profile block.
        card.appendChild(profileBlock);

        // The license block.
        const licenseBlock = document.createElement("p");
        // Set it.
        licenseBlock.textContent = "License: " + aboutFacts.License + " \u2014 open source, not open invention (see IP_NOTICE.md). Forks rename; the Floatam name and logo stay with the author. Name note: \u201cFloat\u201d + the \u201c-am\u201d family suffix.";
        // Attach it.
        card.appendChild(licenseBlock);

        // The support row: the coffee QR and the honest wording.
        const supportRow = document.createElement("div");
        // Mark it.
        supportRow.className = "AboutSupportRow";
        // The QR anchor.
        const qrLink = document.createElement("a");
        // The destination.
        qrLink.href = aboutFacts.Support;
        // Open beside the app.
        qrLink.target = "_blank";
        // The standard rel.
        qrLink.rel = "noopener noreferrer";
        // The tooltip.
        window.Floatam.Utils.AttachTooltip(qrLink, "Support the project \u2014 an optional coffee on Buy Me A Coffee");
        // The QR image.
        const qrImage = document.createElement("img");
        // Point at the suite's QR.
        qrImage.src = "Assets/qr-code.png";
        // Describe it.
        qrImage.alt = "The Floatam support QR \u2014 scan it with a phone camera to open the Buy Me A Coffee page";
        // Size it.
        qrImage.width = 96;
        // The height.
        qrImage.height = 96;
        // Attach the image.
        qrLink.appendChild(qrImage);
        // Attach the link.
        supportRow.appendChild(qrLink);
        // The support text.
        const supportText = document.createElement("p");
        // Set the honest wording.
        supportText.textContent = "Floatam is free and stays free. If it saves you time and you want to say thanks: buy me a coffee \u2014 entirely optional, never required.";
        // Attach it.
        supportRow.appendChild(supportText);
        // Attach the support row.
        card.appendChild(supportRow);

        // The update-check row (the desktop shell; the web build gets the honest note).
        if (window.FloatamBridge && window.FloatamBridge.CheckForUpdates) {
          // The row.
          const updateRow = document.createElement("div");
          // Mark it.
          updateRow.className = "AboutLinkRow";
          // The check button.
          const checkButton = document.createElement("button");
          // Mark it.
          checkButton.className = "AboutLinkButton";
          // Set the type.
          checkButton.type = "button";
          // The label.
          checkButton.textContent = "Check for updates";
          // The tooltip.
          window.Floatam.Utils.AttachTooltip(checkButton, "One GitHub releases query; nothing else is sent");
          // Wire the check.
          checkButton.addEventListener("click", async () => {
            // The busy label.
            checkButton.textContent = "Checking…";
            // Ask.
            const result = await window.FloatamBridge.CheckForUpdates();
            // Restore.
            checkButton.textContent = "Check for updates";
            // Guard.
            if (!result || !result.Ok) {
              // The failure.
              window.Floatam.Toasts.Show("Update check failed", "Error", (result && result.Error) ? result.Error : "The GitHub API could not be reached");
              // Done.
              return;
            }
            // The verdict.
            if (result.UpdateAvailable) {
              // Announce.
              window.Floatam.Toasts.Show("Update available", "Success", result.Latest + " is out (running " + result.Current + ")");
            } else {
              // Current.
              window.Floatam.Toasts.Show("Up to date", "Success", "Running " + result.Current + " - the latest release");
            }
          });
          // Attach it.
          updateRow.appendChild(checkButton);
          // Attach the row.
          card.appendChild(updateRow);
        }
        // The shortcuts hint.
        const shortcutsBlock = document.createElement("p");
        // Set it.
        shortcutsBlock.textContent = "Press Ctrl+K for the command palette, hover the dock orbs to fan out each app's tools, drag any window by its title bar, and right-click anywhere \u2014 the desktop, the dock, a window or its title bar \u2014 for quick actions.";
        // Attach it.
        card.appendChild(shortcutsBlock);
        // Attach the card.
        content.appendChild(card);
      }
    });
  }

  // Build and show the first-run welcome window.
  function ShowWelcome() {
    // Read the first-run flag.
    const seen = window.Floatam.Storage.Get("WelcomeSeen", false);
    // Only show once.
    if (seen) {
      // Done.
      return;
    }
    // Mark it seen.
    window.Floatam.Storage.Set("WelcomeSeen", true);
    // Open the welcome window.
    window.Floatam.Windows.Open({
      // The id.
      AppId: "Welcome",
      // The title.
      Title: "Welcome to Floatam",
      // The icon.
      Icon: "Zap",
      // Compact geometry.
      Width: 640,
      // The height.
      Height: 500,
      // The build step.
      Build: (content) => {
        // Build the welcome card.
        const card = document.createElement("div");
        // Mark it.
        card.className = "WelcomeCard";
        // The headline.
        const headline = document.createElement("h2");
        // Set it.
        headline.textContent = "Your tools, floating";
        // Attach it.
        card.appendChild(headline);
        // The intro.
        const intro = document.createElement("p");
        // Set it.
        intro.textContent = "Floatam rebuilds the classic right-click suite as floating apps you can drag anywhere. Hover a dock orb to fan out its tools; drop files on any window to load them.";
        // Attach it.
        card.appendChild(intro);
        // The steps list.
        const steps = document.createElement("ul");
        // Mark it.
        steps.className = "WelcomeSteps";
        // The step entries.
        const stepTexts = [
          "Hover a dock orb — the tools cascade out; click one to jump straight to it.",
          "Drag windows by their title bars; double-click a title bar to maximize; right-click anything for its menu.",
          "Drop files anywhere on the desktop and Floatam routes them to the right app.",
          "Press Ctrl+K to search every tool, and Ctrl+, for settings."
        ];
        // Add every step.
        stepTexts.forEach((stepText) => {
          // Build the item.
          const item = document.createElement("li");
          // Set the text.
          item.textContent = stepText;
          // Attach it.
          steps.appendChild(item);
        });
        // Attach the steps.
        card.appendChild(steps);
        // The action row.
        const actionRow = document.createElement("div");
        // Mark it.
        actionRow.className = "WelcomeActions";
        // The primary action opens the palette.
        const tryButton = document.createElement("button");
        // Mark it.
        tryButton.className = "ActionButton ActionButtonPrimary";
        // Set the type.
        tryButton.type = "button";
        // Set the label.
        tryButton.textContent = "Explore tools (Ctrl+K)";
        // Wire it.
        tryButton.addEventListener("click", () => window.Floatam.Palette.Open());
        // Attach it.
        actionRow.appendChild(tryButton);
        // The secondary action opens settings.
        const settingsButton = document.createElement("button");
        // Mark it.
        settingsButton.className = "ActionButton";
        // Set the type.
        settingsButton.type = "button";
        // Set the label.
        settingsButton.textContent = "Personalize";
        // Wire it.
        settingsButton.addEventListener("click", () => window.Floatam.Settings.Open());
        // Attach it.
        actionRow.appendChild(settingsButton);
        // Attach the action row.
        card.appendChild(actionRow);
        // Attach the card.
        content.appendChild(card);
      }
    });
  }

  // Persist the set of open (open or minimized) tool-app windows so the next launch can restore the
  // session when the user keeps "Reopen windows on launch" switched on.
  function PersistOpenWindows() {
    // Collect id-and-minimized-state of every live window except the internal ones (about).
    const sessions = window.Floatam.ListApps()
      // Only registered tool apps.
      .filter((appDef) => appDef.Id !== "About")
      // Keep the ones with a live window.
      .filter((appDef) => window.Floatam.Windows.IsOpen(appDef.Id))
      // Record the id and whether it was minimized so the restore can put it back minimized.
      .map((appDef) => ({ Id: appDef.Id, Minimized: Boolean(window.Floatam.Windows.IsMinimized && window.Floatam.Windows.IsMinimized(appDef.Id)) }));
    // Write the list.
    window.Floatam.Storage.Set("OpenWindows", sessions);
  }

  // Reopen the previous session's windows when the setting allows it.
  function RestoreSessionWindows() {
    // Read the general family (merged over the default: on).
    const general = Object.assign({ RestoreWindowsOnLaunch: true }, window.Floatam.Storage.Get("General", {}));
    // Nothing to do when the user switched it off.
    if (general.RestoreWindowsOnLaunch === false) {
      // Skip the restore.
      return;
    }
    // Read the remembered sessions (id + minimized flag).
    const sessions = window.Floatam.Storage.Get("OpenWindows", []);
    // Support both the new session records and the plain-id lists older installs stored.
    (sessions || []).forEach((session) => {
      // Unwrap the record shape (an old entry is a bare id string).
      const appId = typeof session === "string" ? session : session.Id;
      // The minimized flag only exists on the record shape.
      const wasMinimized = (typeof session === "object" && session !== null) ? Boolean(session.Minimized) : false;
      // Only known apps reopen (stale entries from older installs are dropped quietly).
      if (GetApp(appId)) {
        // Open it.
        const record = OpenApp(appId);
        // Restore the minimized state: the window reopens onto the dock chip instead of raising.
        if (record && wasMinimized) {
          // Minimize it again.
          record.Minimize();
        }
      }
    });
  }

  // Track the compact (ratio-scaled) UI mode: below 760 px of viewport the whole interface scales
  // itself down through html[data-compact="1"] — smaller fonts, orbs, buttons and panels, the same
  // proportions (the compact desktop splash and a narrow browser window both land here).
  function UpdateCompactMode() {
    // Resolve the compact state.
    const compact = window.innerWidth < 760;
    // Only touch the attribute when the state actually changes (a resize handler that rewrites the
    // same value forces a style recalculation on every pixel of a resize drag).
    if (document.documentElement.dataset.compact !== (compact ? "1" : "0")) {
      // Apply it.
      document.documentElement.dataset.compact = compact ? "1" : "0";
    }
  }

  // Boot the whole suite once the DOM is ready.
  function Bootstrap() {
    // Register the internal About app before the dock builds.
    RegisterAboutApp();
    // Run the storage migrations once per boot (the ordered key-move table above).
    window.Floatam.Storage.ApplyMigrations();
    // Initialize the desktop surface.
    window.Floatam.Desktop.Init();
    // Initialize the dock.
    window.Floatam.Dock.Init();
    // Initialize the status footer.
    window.Floatam.Footer.Init();
    // Initialize the desktop shell's title bar (a no-op in the web build).
    window.Floatam.ShellBar.Init();
    // Initialize the integrated console panel (a no-op in the web build).
    if (window.Floatam.Console && window.Floatam.Console.Init) {
      // Build it.
      window.Floatam.Console.Init();
    }
    // Apply the compact UI ratio once at boot.
    UpdateCompactMode();
    // Re-evaluate the ratio on every viewport change (the shell's compact splash, a resized
    // browser window, a monitor change).
    window.addEventListener("resize", window.Floatam.Utils.Debounce(UpdateCompactMode, 120));
    // Wire the dock-chip restore path.
    WireRestore();
    // Apply the tooltips attribute from the saved general settings (the same default-off rule
    // Boot.js applies pre-paint; this pass catches a settings save that raced a boot).
    const general = window.Floatam.Storage.Get("General", {});
    // Reflect it.
    document.documentElement.dataset.tooltips = general.ShowTooltips === true ? "1" : "0";
    // Sweep any stale native titles so the switch is honored from the first frame.
    window.Floatam.Utils.RefreshTooltipTitles();
    // Track the open-window set for the session restore (every lifecycle event refreshes it).
    ["WindowOpened", "WindowClosed", "WindowMinimized", "WindowRestored"].forEach((topic) => {
      // Subscribe the persister.
      window.Floatam.Utils.Bus.On(topic, PersistOpenWindows);
    });
    // The opt-in update check (the desktop shell only): one GitHub releases query, nothing
    // else sent, only when the user switched it on in Settings (OFF by default).
    if (window.FloatamBridge && window.FloatamBridge.CheckForUpdates) {
      // Read the desktop family.
      const desktop = window.Floatam.Storage.Get("Desktop", {});
      // Only when opted in.
      if (desktop.CheckUpdatesOnLaunch === true) {
        // Check after a beat (the boot never waits on the network).
        setTimeout(async () => {
          // Ask.
          const result = await window.FloatamBridge.CheckForUpdates();
          // Guard.
          if (result && result.Ok && result.UpdateAvailable) {
            // Announce it politely.
            window.Floatam.Toasts.Show("Update available", "Info", result.Latest + " is out (running " + result.Current + ") - Check for updates in Settings, Desktop");
          }
        }, 8000);
      }
    }
    // Show the first-run welcome.
    ShowWelcome();
    // Restore the previous session's windows when enabled (after the welcome decision).
    RestoreSessionWindows();
    // Wire the global shortcuts.
    document.addEventListener("keydown", (event) => {
      // Never steal keys while a confirm dialog is on screen (the palette or settings would open
      // BEHIND its scrim and silently swallow the typing).
      const confirmPending = window.Floatam.AppKit && window.Floatam.AppKit.HasPendingConfirm && window.Floatam.AppKit.HasPendingConfirm();
      // Ctrl+K opens the palette.
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        // Stop the browser's default.
        event.preventDefault();
        // Toggle the palette (unless a confirm holds the screen).
        if (!confirmPending) {
          // Toggle it.
          if (window.Floatam.Palette.IsOpen()) {
            // Close it.
            window.Floatam.Palette.Close();
          } else {
            // Open it.
            window.Floatam.Palette.Open();
          }
        }
      }
      // Ctrl+, opens settings.
      if ((event.ctrlKey || event.metaKey) && event.key === ",") {
        // Stop the default.
        event.preventDefault();
        // Open the dialog (unless a confirm holds the screen).
        if (!confirmPending) {
          // Open it.
          window.Floatam.Settings.Open();
        }
      }
      // Alt+1..9 opens the nth app (matched on the physical key code so macOS layouts — where
      // Alt+1 produces "¡" in event.key — keep the shortcut too).
      if (event.altKey && !event.ctrlKey && /^Digit[1-9]$/.test(event.code)) {
        // Compute the index from the digit.
        const index = Number(event.code.slice(5)) - 1;
        // List the apps with tools (the dock order).
        const dockApps = ListApps().filter((appDef) => appDef.Tools && appDef.Tools.length > 0);
        // Open when the index exists.
        if (dockApps[index]) {
          // Stop the default.
          event.preventDefault();
          // Open the app.
          OpenApp(dockApps[index].Id);
        }
      }
      // Ctrl+` toggles the integrated console panel (the desktop shell only; a no-op on the web).
      if ((event.ctrlKey) && event.code === "Backquote") {
        // Stop the browser's default.
        event.preventDefault();
        // Toggle the drawer when it exists.
        if (window.Floatam.Console && window.Floatam.Console.Toggle) {
          // Toggle it.
          window.Floatam.Console.Toggle();
        }
      }
      // Ctrl+Alt+Arrows snap the focused window to a half-screen preset; Ctrl+Alt+Home frees it.
      // Matched on the physical key code so keyboard layouts that remap the arrows keep working.
      if (event.ctrlKey && event.altKey && !event.shiftKey && ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home"].includes(event.code)) {
        // Stop the browser's default (Home would scroll the desktop otherwise).
        event.preventDefault();
        // Resolve the zone from the key.
        const zoneMap = { ArrowLeft: "Left", ArrowRight: "Right", ArrowUp: "Top", ArrowDown: "Bottom", Home: "Free" };
        // Snap the focused window.
        window.Floatam.Windows.Snap(zoneMap[event.code]);
      }
    });
    // Register the service worker when served over http(s) (never on file://).
    if (window.location.protocol === "http:" || window.location.protocol === "https:") {
      // Register defensively.
      if ("serviceWorker" in navigator) {
        // Register the worker at the app scope.
        navigator.serviceWorker.register("sw.js").catch((swError) => {
          // A failed registration never blocks the app.
          console.warn("Floatam: service worker registration skipped:", swError);
        });
      }
    }
    // Announce the boot.
    console.info("Floatam 0.2.0 booted —", registry.size, "apps registered,", ListApps().reduce((sum, appDef) => sum + ((appDef.Tools || []).length), 0), "tools.");
  }

  // Wire the bootstrap to DOM readiness.
  if (document.readyState === "loading") {
    // Wait for the DOM.
    document.addEventListener("DOMContentLoaded", Bootstrap);
  } else {
    // The DOM is already ready.
    Bootstrap();
  }

  // Expose the public registry API on the namespace.
  window.Floatam.RegisterApp = RegisterApp;
  // List the apps.
  window.Floatam.ListApps = ListApps;
  // Fetch one app.
  window.Floatam.GetApp = GetApp;
  // Open an app.
  window.Floatam.OpenApp = OpenApp;
  // Deep-link to a tool.
  window.Floatam.OpenTool = OpenTool;
})();
