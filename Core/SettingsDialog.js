// SettingsDialog.js — the unified settings surface.
// Contract from the settings-dialog pattern: a vertical tab rail with a flat search index that jumps to the
// row and rings it (the index covers EVERY tab, not just the rendered one), ONE shared row primitive for
// every setting, a draft-until-save model (the theme previews live and is restored on cancel), and the
// footer order Reset To Defaults · Cancel · Save.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Settings = {};

  // The tab inventory (the rail, the search index and the docs page all read this list).
  const Tabs = [
    { Id: "General", Label: "General", Icon: "Settings" },
    { Id: "Appearance", Label: "Appearance", Icon: "Sun" },
    { Id: "Accessibility", Label: "Accessibility", Icon: "Eye" },
    { Id: "Voice", Label: "Voice", Icon: "Volume" },
    { Id: "Data", Label: "Data", Icon: "Archive" },
    { Id: "Privacy", Label: "Privacy", Icon: "Lock" },
    { Id: "Desktop", Label: "Desktop", Icon: "Monitor" },
    { Id: "About", Label: "About", Icon: "Info" }
  ];

  // Hold the overlay once built.
  let overlay = null;

  // Hold the draft state while the dialog is open.
  let draft = null;

  // Hold the state to restore when the user cancels.
  let restoreSnapshot = null;

  // Hold the active tab id.
  let activeTab = "General";

  // Hold the full search index across every tab (built from the catalog).
  let searchIndex = [];

  // The application version shown on the About tab.
  const AppVersion = "0.2.0";

  // Build the full settings snapshot (the draft source). Stored families merge over the defaults
  // key-by-key so an older install (or a partially-written block) never turns a missing key into a
  // false-looking toggle — every switch always shows its real, intended value.
  function Merged(base, overrides) {
    // Start from a copy of the defaults.
    const merged = Object.assign({}, base);
    // Overlay the stored keys.
    if (overrides && typeof overrides === "object") {
      // Copy every stored key over the defaults.
      Object.keys(overrides).forEach((key) => {
        // Take the stored value.
        merged[key] = overrides[key];
      });
    }
    // Hand back the merged family.
    return merged;
  }

  // The factory defaults of every family (the reset button and the snapshot read the same table).
  function Defaults() {
    // Compose the full default state.
    return {
      // The general family.
      General: { ShowTooltips: false, ConfirmDestructive: true, RestoreWindowsOnLaunch: true, DockAutoHide: false, SingleWindowMode: true, TutorialMode: false, PathFormat: "Windows" },
      // The appearance family.
      Appearance: { Theme: "ModernLight", Typography: "Modern", SplashGlass: 0.78 },
      // The accessibility family.
      Accessibility: window.Floatam.Accessibility.Defaults(),
      // The voice family.
      Voice: { VoiceName: "", Rate: 1 },
      // The desktop family (the desktop shell only; harmless defaults on the web).
      Desktop: { CheckUpdatesOnLaunch: false }
    };
  }

  // Read the live snapshot.
  function ReadSnapshot() {
    // The factory defaults.
    const defaults = Defaults();
    // Compose every settings family in one object.
    return {
      // The general family merged over its defaults.
      General: Merged(defaults.General, window.Floatam.Storage.Get("General", {})),
      // The appearance family (the stored keys first — the splash glass level lives there —
      // then the live theme/typography ids, which reflect an in-session switch exactly like
      // every other family).
      Appearance: Merged(Merged(defaults.Appearance, window.Floatam.Storage.Get("Appearance", {})), {
        Theme: window.Floatam.ThemeEngine.CurrentTheme(),
        Typography: window.Floatam.ThemeEngine.CurrentTypography()
      }),
      // The accessibility family.
      Accessibility: Merged(defaults.Accessibility, window.Floatam.Accessibility.Read()),
      // The voice family.
      Voice: Merged(defaults.Voice, window.Floatam.Storage.Get("Voice", {})),
      // The desktop family.
      Desktop: Merged(defaults.Desktop, window.Floatam.Storage.Get("Desktop", {}))
    };
  }

  // Apply the splash glass level live: the clamp keeps a hand-edited or imported store from
  // rendering the shell invisible (or fully opaque), and the property drives the floating
  // desktop layer's color-mix percentages (Assets/Floatam.css).
  function ApplySplashGlass(level) {
    // The clamped fraction.
    const clamped = Math.min(0.95, Math.max(0.2, Number(level) || 0.78));
    // Set the CSS custom property the stylesheet reads.
    document.documentElement.style.setProperty("--splashGlass", String(clamped));
  }

  // Persist the draft to storage and apply it.
  function ApplyDraft() {
    // Persist the general family.
    window.Floatam.Storage.Set("General", draft.General);
    // Persist the appearance family.
    window.Floatam.Storage.Set("Appearance", draft.Appearance);
    // Apply the splash glass live.
    ApplySplashGlass(draft.Appearance.SplashGlass);
    // Apply the theme live.
    // Apply the typography.
    window.Floatam.ThemeEngine.ApplyTypography(draft.Appearance.Typography);
    // Apply the accessibility family.
    window.Floatam.Accessibility.Apply(draft.Accessibility);
    // Persist it.
    window.Floatam.Accessibility.Persist(draft.Accessibility);
    // Persist the voice family.
    window.Floatam.Storage.Set("Voice", draft.Voice);
    // Persist the desktop family.
    window.Floatam.Storage.Set("Desktop", draft.Desktop);
    // Reflect the tooltips switch on the document.
    document.documentElement.dataset.tooltips = draft.General.ShowTooltips === true ? "1" : "0";
    // Sweep any native titles so the switch really silences every hint.
    window.Floatam.Utils.RefreshTooltipTitles();
  }

  // Build a toggle switch control bound to a draft family and key. The optional controlId pins the
  // exact id the row's <label for> points at (defaults to the family+key form for ad-hoc uses).
  function BuildToggle(family, key, onChange, controlId) {
    // Return the control builder.
    return (host) => {
      // Create the checkbox input.
      const toggle = document.createElement("input");
      // Mark it.
      toggle.className = "SettingToggle";
      // Set the input type.
      toggle.type = "checkbox";
      // Give it the reachable id.
      toggle.id = controlId || ("Setting-" + family + key);
      // Apply the current draft value.
      toggle.checked = Boolean(draft[family][key]);
      // Wire the change.
      toggle.addEventListener("change", () => {
        // Update the draft.
        draft[family][key] = toggle.checked;
        // Notify the optional listener (live preview).
        if (onChange) {
          // React.
          onChange(toggle.checked);
        }
      });
      // Attach the toggle.
      host.appendChild(toggle);
    };
  }

  // Build the FULL row catalog: every setting of every tab, in one flat list.
  // The catalog is the single source both the tab renderer and the search index read.
  function BuildCatalog() {
    // Start from an empty catalog.
    const catalog = [];
    // The General family rows (control ids match the row ids so the labels point at their controls).
    catalog.push({ Key: "GeneralShowTooltips", Tab: "General", Label: "Show tooltips", Description: "Display the hover hint cards on menus, orbs and tools.", MakeControl: BuildToggle("General", "ShowTooltips", (enabled) => {
      // Preview the switch live so the user sees the effect before saving.
      document.documentElement.dataset.tooltips = enabled ? "1" : "0";
      // Sweep native titles in the same pass.
      window.Floatam.Utils.RefreshTooltipTitles();
    }, "Setting-GeneralShowTooltips") });
    // The destructive guard.
    catalog.push({ Key: "GeneralConfirmDestructive", Tab: "General", Label: "Confirm destructive operations", Description: "Ask before deleting files permanently or clearing content.", MakeControl: BuildToggle("General", "ConfirmDestructive", null, "Setting-GeneralConfirmDestructive") });
    // The session restore switch.
    catalog.push({ Key: "GeneralRestoreWindows", Tab: "General", Label: "Reopen windows on launch", Description: "Restore the windows that were open when Floatam last closed.", MakeControl: BuildToggle("General", "RestoreWindowsOnLaunch", null, "Setting-GeneralRestoreWindows") });
    // The dock auto-hide switch (the dock context menu mirrors it).
    catalog.push({ Key: "GeneralDockAutoHide", Tab: "General", Label: "Auto-hide the dock", Description: "Tuck the dock away when the pointer leaves it; a strip over its spot reveals it again.", MakeControl: BuildToggle("General", "DockAutoHide", (enabled) => {
      // Reflect the switch live so the effect shows before saving.
      if (enabled) {
        // Arm the dock's own hide path through a bus nudge (the dock listens for WindowMinimized
        // reveals; arming happens on its own pointerleave, so a fresh enable simply persists).
        window.Floatam.Utils.Bus.Emit("DockAutoHideChanged", { Enabled: true });
      } else {
        // A fresh disable reveals the dock at once.
        window.Floatam.Utils.Bus.Emit("DockAutoHideChanged", { Enabled: false });
      }
    }, "Setting-GeneralDockAutoHide") });
    // The single-window mode switch (the window-manager placement behavior).
    catalog.push({ Key: "GeneralSingleWindowMode", Tab: "General", Label: "Focus one window at a time", Description: "On: opening an app closes the other tool windows and centers the new one. Off: every window stays open, and new windows cascade apart.", MakeControl: BuildToggle("General", "SingleWindowMode", null, "Setting-GeneralSingleWindowMode") });
    // The tutorial mode switch (the guided highlights).
    catalog.push({ Key: "GeneralTutorialMode", Tab: "General", Label: "Tutorial mode", Description: "Show a guided hint bar that names the drop zones, the FSA requirements and the keyboard shortcuts while it is on.", MakeControl: BuildToggle("General", "TutorialMode", (enabled) => {
      // Reflect the switch live.
      document.documentElement.dataset.tutorial = enabled ? "1" : "0";
      // Announce or dismiss the bar through the bus (the desktop layer owns it).
      window.Floatam.Utils.Bus.Emit("TutorialModeChanged", { Enabled: enabled === true });
    }, "Setting-GeneralTutorialMode") });
    // The clipboard path format selector.
    catalog.push({ Key: "GeneralPathFormat", Tab: "General", Label: "Copied path format", Description: "How Copy Path writes paths: Windows backslashes, POSIX forward slashes, or POSIX with escaped spaces.", MakeControl: (host) => {
      // Build the selector.
      const selector = document.createElement("select");
      // Mark it.
      selector.className = "SettingSelect";
      // The reachable id.
      selector.id = "Setting-GeneralPathFormat";
      // The format options.
      const options = [
        { Id: "Windows", Label: "Windows - C:\\folder\\file.txt" },
        { Id: "Posix", Label: "POSIX - /folder/file.txt" },
        { Id: "PosixEscaped", Label: "POSIX escaped - /folder/my\ file.txt" }
      ];
      // Add them.
      options.forEach((optionEntry) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = optionEntry.Id;
        // The label.
        option.textContent = optionEntry.Label;
        // The selected state.
        option.selected = draft.General.PathFormat === optionEntry.Id;
        // Attach it.
        selector.appendChild(option);
      });
      // Wire the change.
      selector.addEventListener("change", () => {
        // Update the draft.
        draft.General.PathFormat = selector.value;
      });
      // Attach it.
      host.appendChild(selector);
    } });
    // The Appearance theme list row.
    catalog.push({ Key: "AppearanceTheme", Tab: "Appearance", Label: "Interface theme", Description: "Every registered theme, applied live as picked.", MakeControl: (host) => {
      // THE NAMED THEME LIST: the old swatch-grid tiles carried no visible names (the label
      // lived in a tooltip), so picking a theme meant hovering thirteen unlabeled boxes. The
      // rows below show the theme's name, a preview strip and a Light/Dark badge.
      const list = document.createElement("div");
      // Mark it.
      list.className = "ThemeList";
      // Add one row per registered theme.
      window.Floatam.ThemeEngine.Registry.forEach((themeEntry) => {
        // Build the row button.
        const row = document.createElement("button");
        // Mark it, with the active state.
        row.className = "ThemeRow" + (draft.Appearance.Theme === themeEntry.Id ? " ThemeRowActive" : "");
        // Set the type.
        row.type = "button";
        // Announce the pressed state.
        row.setAttribute("aria-pressed", draft.Appearance.Theme === themeEntry.Id ? "true" : "false");
        // Label it.
        row.setAttribute("aria-label", themeEntry.Label + (themeEntry.Mode === "Dark" ? " (dark)" : " (light)"));
        // The preview strip: the theme's background, then its accent - a miniature of the
        // theme's actual balance.
        const strip = document.createElement("span");
        // Mark it.
        strip.className = "ThemeRowStrip";
        // The strip stops (background, accent, accent).
        [themeEntry.Swatch[0], themeEntry.Swatch[1], themeEntry.Swatch[1]].forEach((color) => {
          // One stop.
          const stop = document.createElement("span");
          // Color it.
          stop.style.background = color;
          // Attach it.
          strip.appendChild(stop);
        });
        // Attach the strip.
        row.appendChild(strip);
        // The visible name.
        const name = document.createElement("span");
        // Mark it.
        name.className = "ThemeRowName";
        // Set the text.
        name.textContent = themeEntry.Label;
        // Attach it.
        row.appendChild(name);
        // The mode badge (Light/Dark) pushed to the row's right edge.
        const badge = document.createElement("span");
        // Mark it.
        badge.className = "ThemeRowBadge";
        // Set the text.
        badge.textContent = themeEntry.Mode === "Dark" ? "Dark" : "Light";
        // Attach it.
        row.appendChild(badge);
        // The active check (a visible confirmation beyond the border).
        if (draft.Appearance.Theme === themeEntry.Id) {
          // Insert the check icon before the badge.
          row.insertBefore(Floatam.Icons.Get("Check", 13), badge);
        }
        // Set the tooltip through the shared channel.
        window.Floatam.Utils.AttachTooltip(row, themeEntry.Label);
        // Wire the live preview.
        row.addEventListener("click", () => {
          // Update the draft.
          draft.Appearance.Theme = themeEntry.Id;
          // Preview live.
          window.Floatam.ThemeEngine.ApplyTheme(themeEntry.Id);
          // Re-render the content to refresh the active row.
          RenderContent(contentHost);
        });
        // Attach the row.
        list.appendChild(row);
      });
      // Attach the list.
      host.appendChild(list);
    } });
    // THE SPLASH TRANSPARENCY: the floating desktop shell's glass tint, adjustable live. The old
    // build hardcoded 78% — the user asked for the control, and the honest scope is stated right
    // in the description: it governs the desktop floating splash (the web build's canvas is
    // always solid by construction).
    catalog.push({ Key: "AppearanceSplashGlass", Tab: "Appearance", Label: "Splash transparency", Description: "The desktop floating shell's glass tint - lower is more see-through, higher is more solid. The web build's canvas is always solid.", MakeControl: (host) => {
      // The row.
      const row = Floatam.Utils.El("div", "OptionRow");
      // The slider (the element-level range styling covers it; the input event previews live).
      const slider = document.createElement("input");
      // Make it a range.
      slider.type = "range";
      // The honest range: below 20% the desktop behind overwhelms the text contrast; above 95%
      // the glass is effectively opaque.
      slider.min = "20";
      // The cap.
      slider.max = "95";
      // The step (one percent).
      slider.step = "1";
      // The current value (the draft carries the saved/live level).
      slider.value = String(Math.round((draft.Appearance.SplashGlass || 0.78) * 100));
      // Label it.
      slider.setAttribute("aria-label", "Splash transparency");
      // The live percentage readout.
      const readout = Floatam.Utils.El("span", "", slider.value + "%");
      // Size the readout.
      readout.style.minWidth = "44px";
      // Keep it aligned.
      readout.style.textAlign = "right";
      // Quiet it.
      readout.style.color = "var(--textMuted)";
      // Wire the live preview.
      slider.addEventListener("input", () => {
        // The value as a fraction.
        const level = Number(slider.value) / 100;
        // Update the draft.
        draft.Appearance.SplashGlass = level;
        // Reflect the readout.
        readout.textContent = slider.value + "%";
        // Preview live (the glass re-tints under the dialog immediately).
        ApplySplashGlass(level);
      });
      // Attach the slider.
      row.appendChild(slider);
      // Attach the readout.
      row.appendChild(readout);
      // Attach the row.
      host.appendChild(row);
    } });
    // The typography row.
    catalog.push({ Key: "AppearanceTypography", Tab: "Appearance", Label: "Typography family", Description: "The font family used across the interface.", MakeControl: (host) => {
      // Build the selector.
      const selector = document.createElement("select");
      // Mark it.
      selector.className = "SettingSelect";
      // Give it the reachable id.
      selector.id = "Setting-AppearanceTypography";
      // Add one option per family.
      window.Floatam.ThemeEngine.TypographyRegistry.forEach((typeEntry) => {
        // Build the option.
        const option = document.createElement("option");
        // Set the value.
        option.value = typeEntry.Id;
        // Set the label with the hint.
        option.textContent = typeEntry.Label + " — " + typeEntry.Hint;
        // Mark the selected state.
        option.selected = draft.Appearance.Typography === typeEntry.Id;
        // Attach it.
        selector.appendChild(option);
      });
      // Wire the live preview.
      selector.addEventListener("change", () => {
        // Update the draft.
        draft.Appearance.Typography = selector.value;
        // Preview live.
        window.Floatam.ThemeEngine.ApplyTypography(selector.value);
      });
      // Attach the selector.
      host.appendChild(selector);
    } });
    // The text-scale slider.
    catalog.push({ Key: "A11yTextScale", Tab: "Accessibility", Label: "Text size", Description: "Scale the whole interface text between 90% and 130%.", MakeControl: (host) => {
      // Build the slider.
      const slider = document.createElement("input");
      // Mark it.
      slider.className = "SettingRange";
      // Configure the range input.
      slider.type = "range";
      // The minimum scale.
      slider.min = "90";
      // The maximum scale.
      slider.max = "130";
      // Steps of five.
      slider.step = "5";
      // The current value.
      slider.value = String(draft.Accessibility.TextScale || 100);
      // Give it the reachable id.
      slider.id = "Setting-A11yTextScale";
      // Wire the live preview.
      slider.addEventListener("input", () => {
        // Update the draft.
        draft.Accessibility.TextScale = Number(slider.value);
        // Preview live through the applier.
        window.Floatam.Accessibility.Apply(draft.Accessibility);
      });
      // Attach the slider.
      host.appendChild(slider);
    } });
    // One row per accessibility toggle from the suite registry.
    window.Floatam.Accessibility.Switches.forEach((switchEntry) => {
      // Skip non-toggle entries (the scale has its own row).
      if (switchEntry.Kind !== "Toggle") {
        // Skip it.
        return;
      }
      // Push the switch row with live preview.
      catalog.push({ Key: "A11y" + switchEntry.Key, Tab: "Accessibility", Label: switchEntry.Label, Description: switchEntry.Description, MakeControl: BuildToggle("Accessibility", switchEntry.Key, () => window.Floatam.Accessibility.Apply(draft.Accessibility), "Setting-A11y" + switchEntry.Key) });
    });
    // The voice selector row.
    catalog.push({ Key: "VoiceVoice", Tab: "Voice", Label: "Reading voice", Description: "The voice used by the Read Aloud action (provided by the browser's speech engine).", MakeControl: (host) => {
      // Build the selector.
      const selector = document.createElement("select");
      // Mark it.
      selector.className = "SettingSelect";
      // Give it the reachable id.
      selector.id = "Setting-VoiceVoice";
      // Probe the speech API (voices often load asynchronously; re-populate on voiceschanged).
      const voices = (window.speechSynthesis && window.speechSynthesis.getVoices) ? window.speechSynthesis.getVoices() : [];
      // Guard the unsupported case honestly.
      if (voices.length === 0 && !(window.speechSynthesis && window.speechSynthesis.getVoices)) {
        // Add the honest placeholder.
        const option = document.createElement("option");
        // The value.
        option.value = "";
        // The label.
        option.textContent = "No voices available in this browser";
        // Attach it.
        selector.appendChild(option);
        // Disable the control.
        selector.disabled = true;
      } else if (voices.length === 0) {
        // Voices are still loading: fill in once they arrive.
        const loadingOption = document.createElement("option");
        // The value.
        loadingOption.value = "";
        // The label.
        loadingOption.textContent = "Loading voices…";
        // Attach it.
        selector.appendChild(loadingOption);
        // Re-populate when the engine finishes loading.
        window.speechSynthesis.addEventListener("voiceschanged", () => {
          // A detached selector (the tab re-rendered or the dialog closed) must never receive
          // the repopulate; the write would land on a dead node.
          if (!document.contains(selector)) {
            return;
          }
          // Read the loaded voices.
          const loaded = window.speechSynthesis.getVoices();
          // Keep the entry only when voices really arrived.
          if (loaded.length === 0) {
            // Say so honestly instead.
            loadingOption.textContent = "No voices available in this browser";
            // Done.
            return;
          }
          // Clear the placeholder.
          selector.textContent = "";
          // Add the default + every voice through the shared filler.
          PopulateVoices(selector, loaded);
        }, { once: true });
      } else {
        // Add the default + every discovered voice.
        PopulateVoices(selector, voices);
      }
      // Wire the change.
      selector.addEventListener("change", () => {
        // Update the draft.
        draft.Voice.VoiceName = selector.value;
      });
      // Attach the selector.
      host.appendChild(selector);
      // The OS voice-pack note row follows as a sibling paragraph.
      const note = document.createElement("p");
      // Mark it.
      note.className = "AboutVersionLine";
      // The honest note (the OS voice packs, not the browser's).
      note.textContent = "No voices here? Install the OS voice packs: Windows - Settings, Time and Language, Speech; macOS - System Settings, Accessibility, Spoken Content, System Voice. The browser picks them up after a restart.";
      // Attach it.
      host.appendChild(note);
    } });
    // The rate slider.
    catalog.push({ Key: "VoiceRate", Tab: "Voice", Label: "Reading speed", Description: "How fast the Read Aloud action speaks (0.5x to 2x).", MakeControl: (host) => {
      // Build the slider.
      const slider = document.createElement("input");
      // Mark it.
      slider.className = "SettingRange";
      // Configure the range.
      slider.type = "range";
      // The minimum rate.
      slider.min = "0.5";
      // The maximum rate.
      slider.max = "2";
      // Fine steps.
      slider.step = "0.1";
      // The current value.
      slider.value = String(draft.Voice.Rate || 1);
      // Give it the reachable id.
      slider.id = "Setting-VoiceRate";
      // Wire the change.
      slider.addEventListener("input", () => {
        // Update the draft.
        draft.Voice.Rate = Number(slider.value);
      });
      // Attach the slider.
      host.appendChild(slider);
    } });
    // The voice test row.
    catalog.push({ Key: "VoiceTest", Tab: "Voice", Label: "Test the voice", Description: "Speak a short sample with the chosen voice and speed (the button flips to Stop while it plays).", MakeControl: (host) => {
      // Build the button.
      const button = document.createElement("button");
      // Mark it.
      button.className = "ActionButton";
      // Set the type.
      button.type = "button";
      // Set the label.
      button.textContent = "Speak sample";
      // Track the playing state so the button toggles (a second click stops the sample instead of speaking over it).
      let samplePlaying = false;
      // Wire the test.
      button.addEventListener("click", () => {
        // Guard the API.
        if (!window.speechSynthesis) {
          // Explain honestly.
          window.Floatam.Toasts.Show("Speech unavailable", "Error", "This browser does not expose the speech synthesis API.");
          // Done.
          return;
        }
        // A live sample stops instead of stacking a second one.
        if (samplePlaying) {
          // Cancel it.
          window.speechSynthesis.cancel();
          // Back to idle.
          samplePlaying = false;
          // Restore the label.
          button.textContent = "Speak sample";
          // Done.
          return;
        }
        // Create the utterance.
        const utterance = new SpeechSynthesisUtterance("Floatam, the floating app suite.");
        // Apply the chosen voice when set.
        const chosenVoice = window.speechSynthesis.getVoices().find((voice) => voice.name === draft.Voice.VoiceName);
        // Apply it.
        if (chosenVoice) {
          // Use it.
          utterance.voice = chosenVoice;
        }
        // Apply the rate.
        utterance.rate = draft.Voice.Rate || 1;
        // Return to idle when the sample ends on its own.
        utterance.onend = () => {
          // Back to idle.
          samplePlaying = false;
          // Restore the label.
          button.textContent = "Speak sample";
        };
        // An engine error also returns to idle.
        utterance.onerror = utterance.onend;
        // Arm the stop label.
        samplePlaying = true;
        // Show the stop label.
        button.textContent = "Stop sample";
        // Speak.
        window.speechSynthesis.speak(utterance);
      });
      // Attach the button.
      host.appendChild(button);
    } });
    // The storage status row.
    catalog.push({ Key: "DataStorage", Tab: "Data", Label: "Where settings live", Description: "Everything Floatam stores stays on this device; nothing is sent anywhere.", MakeControl: (host) => {
      // Build the status chip.
      const chip = document.createElement("span");
      // Mark it.
      chip.className = "StatusChip";
      // Set the honest text.
      chip.textContent = window.Floatam.Storage.IsAvailable() ? "Stored locally" : "Session only (storage blocked)";
      // Attach it.
      host.appendChild(chip);
    } });
    // The export row.
    catalog.push({ Key: "DataExport", Tab: "Data", Label: "Export settings backup", Description: "Download every Floatam setting as a JSON file.", MakeControl: (host) => {
      // Build the button.
      const button = document.createElement("button");
      // Mark it.
      button.className = "ActionButton";
      // Set the type.
      button.type = "button";
      // Set the label.
      button.textContent = "Export";
      // Wire the export.
      button.addEventListener("click", () => window.Floatam.Settings.ExportData());
      // Attach it.
      host.appendChild(button);
    } });
    // The import row.
    catalog.push({ Key: "DataImport", Tab: "Data", Label: "Import settings backup", Description: "Restore settings from a Floatam export file.", MakeControl: (host) => {
      // Build the button.
      const button = document.createElement("button");
      // Mark it.
      button.className = "ActionButton";
      // Set the type.
      button.type = "button";
      // Set the label.
      button.textContent = "Import";
      // Wire the import.
      button.addEventListener("click", () => window.Floatam.Settings.ImportData());
      // Attach it.
      host.appendChild(button);
    } });
    // The audit log view (the local record of in-place edits).
    catalog.push({ Key: "DataAuditView", Tab: "Data", Label: "In-place edit audit log", Description: "Every rename, move and deletion performed in place, kept locally (500 most recent).", MakeControl: (host) => {
      // Read the log.
      const entries = (window.Floatam.Audit && window.Floatam.Audit.Read) ? window.Floatam.Audit.Read() : [];
      // The chip with the honest count.
      const chip = document.createElement("span");
      // Mark it.
      chip.className = "StatusChip";
      // The count.
      chip.textContent = entries.length + " entr" + (entries.length === 1 ? "y" : "ies");
      // Attach it.
      host.appendChild(chip);
    } });
    // The audit log export.
    catalog.push({ Key: "DataAuditExport", Tab: "Data", Label: "Export the audit log", Description: "Download the local edit trail as a JSON file.", MakeControl: (host) => {
      // The button.
      const button = document.createElement("button");
      // Mark it.
      button.className = "ActionButton";
      // Set the type.
      button.type = "button";
      // The label.
      button.textContent = "Export";
      // Wire the export.
      button.addEventListener("click", () => {
        // Delegate to the module (it announces the count).
        if (window.Floatam.Audit && window.Floatam.Audit.Export) {
          // Export it.
          window.Floatam.Audit.Export();
        }
      });
      // Attach it.
      host.appendChild(button);
    } });
    // ---- Desktop tab ----
    // The shell mode switch (the standard framed window versus the floating splash).
    catalog.push({ Key: "DesktopShellMode", Tab: "Desktop", Label: "Window style", Description: "Standard: a framed, maximizable window (default). Floating splash: the transparent always-on-top glass (the title bar drags it).", MakeControl: (host) => {
      // Build the selector.
      const selector = document.createElement("select");
      // Mark it.
      selector.className = "SettingSelect";
      // The reachable id.
      selector.id = "Setting-DesktopShellMode";
      // The current mode (the bridge state or the web default).
      let currentMode = "standard";
      // Ask the bridge when present.
      if (window.FloatamBridge && window.FloatamBridge.WindowControls) {
        // Ask (synchronously reading is impossible; the state is cached below after the first query).
        window.FloatamBridge.WindowControls("state").then((state) => {
          // A detached select or one the user already picked must not be reverted by the late
          // reply (the silent-overwrite race).
          if (!document.contains(selector) || selector.dataset.userPicked === "1") {
            return;
          }
          // Reflect it.
          selector.value = (state && state.ShellMode === "floating") ? "floating" : "standard";
        }).catch(() => {});
      }
      // The options.
      const options = [
        { Id: "standard", Label: "Standard framed window (default)" },
        { Id: "floating", Label: "Floating transparent splash" }
      ];
      // Add them.
      options.forEach((optionEntry) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = optionEntry.Id;
        // The label.
        option.textContent = optionEntry.Label;
        // Attach it.
        selector.appendChild(option);
      });
      // The initial value.
      selector.value = currentMode;
      // Wire the change: the window is recreated through the bridge.
      selector.addEventListener("change", () => {
        // The user owns the value from here on (a late state reply must not revert it).
        selector.dataset.userPicked = "1";
        // Only the desktop shell can switch.
        if (window.FloatamBridge && window.FloatamBridge.SwitchShellMode) {
          // Switch it (the page reloads with the new mode).
          window.FloatamBridge.SwitchShellMode(selector.value);
        } else {
          // The web build has no window style.
          window.Floatam.Toasts.Show("Desktop shell only", "Info", "The window style applies to the installed desktop app");
        }
      });
      // Attach it.
      host.appendChild(selector);
    } });
    // The update check opt-in (launch check).
    catalog.push({ Key: "DesktopUpdateOptIn", Tab: "Desktop", Label: "Check for updates on launch", Description: "OFF by default. When on, the desktop shell makes one GitHub releases query at startup; nothing else is ever sent.", MakeControl: BuildToggle("Desktop", "CheckUpdatesOnLaunch", null, "Setting-DesktopUpdateOptIn") });
    // The update check now button.
    catalog.push({ Key: "DesktopUpdateNow", Tab: "Desktop", Label: "Check for updates now", Description: "One request to the GitHub releases API from the desktop shell; the answer names the latest version honestly.", MakeControl: (host) => {
      // The button.
      const button = document.createElement("button");
      // Mark it.
      button.className = "ActionButton";
      // Set the type.
      button.type = "button";
      // The label.
      button.textContent = "Check now";
      // Wire the check.
      button.addEventListener("click", async () => {
        // Only the desktop shell can check.
        if (!(window.FloatamBridge && window.FloatamBridge.CheckForUpdates)) {
          // The honest refusal.
          window.Floatam.Toasts.Show("Desktop shell only", "Info", "The update check runs through the installed desktop app (the web build makes zero network calls)");
          // Done.
          return;
        }
        // The busy label.
        button.textContent = "Checking…";
        // Ask.
        const result = await window.FloatamBridge.CheckForUpdates();
        // Restore.
        button.textContent = "Check now";
        // Guard the reply.
        if (!result || !result.Ok) {
          // The failure.
          window.Floatam.Toasts.Show("Update check failed", "Error", (result && result.Error) ? result.Error : "The GitHub API could not be reached");
          // Done.
          return;
        }
        // The verdict.
        if (result.UpdateAvailable) {
          // The newer release exists.
          window.Floatam.Toasts.Show("Update available", "Success", result.Latest + " is out (running " + result.Current + ") - see the release notes in your browser");
          // Open the release page in the OS browser.
          if (result.ReleaseUrl) {
            // The anchor flow (the desktop routes it out; the CSP keeps the page clean).
            const link = document.createElement("a");
            // The destination.
            link.href = result.ReleaseUrl;
            // Beside the app.
            link.target = "_blank";
            // The rel.
            link.rel = "noopener noreferrer";
            // Go.
            link.click();
          }
        } else {
          // Already current.
          window.Floatam.Toasts.Show("Up to date", "Success", "Running " + result.Current + " - the latest release");
        }
      });
      // Attach it.
      host.appendChild(button);
    } });
    // The global hotkey note + the show-hotkey field.
    catalog.push({ Key: "DesktopHotkeys", Tab: "Desktop", Label: "Global show hotkey", Description: "The OS-level chord that reveals Floatam from anywhere (Ctrl+Alt+Shift+F by default; Ctrl+Alt+F toggles the compact splash; Ctrl+` the console panel).", MakeControl: (host) => {
      // Read the saved configuration.
      const chip = document.createElement("span");
      // Mark it.
      chip.className = "StatusChip";
      // Read through the bridge.
      if (window.FloatamBridge && window.FloatamBridge.ReadHotkeys) {
        // Ask.
        window.FloatamBridge.ReadHotkeys().then((config) => {
          // Reflect it.
          chip.textContent = (config && config.ShowAccelerator) ? config.ShowAccelerator : "CommandOrControl+Alt+Shift+F";
        }).catch(() => {
          // The default.
          chip.textContent = "CommandOrControl+Alt+Shift+F";
        });
      } else {
        // The web build has no global hotkeys.
        chip.textContent = "Desktop shell only";
      }
      // Attach it.
      host.appendChild(chip);
    } });
    // The portable data directory note.
    catalog.push({ Key: "DesktopDataDir", Tab: "Desktop", Label: "Portable data directory", Description: "Launch with --data-dir=<path> (or FLOATAM_DATA_DIR) to keep settings beside the executable instead of the OS profile folder.", MakeControl: (host) => {
      // The note chip.
      const chip = document.createElement("span");
      // Mark it.
      chip.className = "StatusChip";
      // The hint.
      chip.textContent = "--data-dir=<path>";
      // Attach it.
      host.appendChild(chip);
    } });
    // The tool usage heatmap (the most-used tools as bars).
    catalog.push({ Key: "DesktopUsageHeatmap", Tab: "Desktop", Label: "Tool usage heatmap", Description: "Every tool launch is counted locally (nothing leaves the device); the bars rank the ten most-used tools.", MakeControl: (host) => {
      // The list host.
      const list = document.createElement("div");
      // Mark it.
      list.className = "ThemeGrid UsageGrid";
      // Read the counts.
      const usage = window.Floatam.Storage.Get("ToolUsage", {});
      // Sort by count descending.
      const ranked = Object.keys(usage).map((key) => ({ Key: key, Count: usage[key] })).sort((a, b) => b.Count - a.Count).slice(0, 10);
      // The honest empty state.
      if (ranked.length === 0) {
        // The note.
        const empty = document.createElement("p");
        // Mark it.
        empty.className = "AboutVersionLine";
        // The text.
        empty.textContent = "No tool launches recorded yet - the bars fill as you use the suite.";
        // Attach it.
        list.appendChild(empty);
      }
      // The max for the bar scale.
      const max = ranked.length > 0 ? ranked[0].Count : 1;
      // Build a bar per entry.
      ranked.forEach((entry, index) => {
        // The row.
        const row = document.createElement("div");
        // Mark it.
        row.className = "UsageRow";
        // The rank label (the tool name).
        const label = document.createElement("span");
        // Mark it.
        label.className = "UsageLabel";
        // The name after the slash.
        label.textContent = (index + 1) + ". " + entry.Key.split("/")[1];
        // Attach it.
        row.appendChild(label);
        // The bar track.
        const track = document.createElement("div");
        // Mark it.
        track.className = "UsageBarTrack";
        // The fill.
        const fill = document.createElement("div");
        // Mark it.
        fill.className = "UsageBarFill";
        // The width.
        fill.style.width = Math.max(6, Math.round(entry.Count / max * 100)) + "%";
        // Attach the fill.
        track.appendChild(fill);
        // Attach the track.
        row.appendChild(track);
        // The count.
        const count = document.createElement("span");
        // Mark it.
        count.className = "UsageCount";
        // The number.
        count.textContent = String(entry.Count);
        // Attach it.
        row.appendChild(count);
        // Attach the row.
        list.appendChild(row);
      });
      // Attach it.
      host.appendChild(list);
    } });
    // The secure-workspace row (the wipe-at-exit toggle: the desktop shell wipes its session
    // storage, caches and the persisted console history when it quits while this is ON).
    catalog.push({ Key: "PrivacySecureWorkspace", Tab: "Privacy", Label: "Secure workspace (wipe data on exit)", Description: "When on, closing the app clears every local trace: settings storage, caches, cookies and the console history. Nothing survives the exit.", MakeControl: (host) => {
      // The toggle (the state lives in the main process's flag file, mirrored here).
      const checkbox = document.createElement("input");
      // Mark it.
      checkbox.className = "SettingToggle";
      // The type.
      checkbox.type = "checkbox";
      // The id.
      checkbox.id = "Setting-PrivacySecureWorkspace";
      // The desktop bridge owns the real flag; the web build keeps a local mirror.
      const readInitial = async () => {
        // The desktop path.
        if (window.FloatamBridge && typeof window.FloatamBridge.ReadSecureWorkspace === "function") {
          // Read it.
          const verdict = await window.FloatamBridge.ReadSecureWorkspace();
          // Apply it.
          checkbox.checked = Boolean(verdict && verdict.Enabled);
        } else {
          // The web mirror.
          checkbox.checked = Boolean(window.Floatam.Storage.Get("SecureWorkspace", false));
        }
      };
      // The initial read.
      readInitial();
      // Wire the change.
      checkbox.addEventListener("change", async () => {
        // The desktop path.
        if (window.FloatamBridge && typeof window.FloatamBridge.SetSecureWorkspace === "function") {
          // Delegate.
          await window.FloatamBridge.SetSecureWorkspace(checkbox.checked);
        }
        // The web mirror (the web build wipes on unload through its own listener).
        window.Floatam.Storage.Set("SecureWorkspace", checkbox.checked);
        // Confirm.
        window.Floatam.Toasts.Show(checkbox.checked ? "Secure workspace armed" : "Secure workspace off", "Info", checkbox.checked ? "Everything local is wiped when the app closes" : "Settings persist across sessions again");
      });
      // Attach it.
      host.appendChild(checkbox);
    } });
    // The companion bridge row (the non-Chromium in-place save path).
    catalog.push({ Key: "PrivacyCompanion", Tab: "Privacy", Label: "Local companion (in-place saves on Firefox / Safari)", Description: "Run scripts/companion-server.py (Python, no dependencies), paste the connection line it prints, and the browser build gains real in-place file writes inside that folder.", MakeControl: (host) => {
      // The row layout.
      const row = document.createElement("div");
      // The geometry.
      row.style.display = "flex";
      row.style.gap = "8px";
      row.style.flexWrap = "wrap";
      // The connection-line input.
      const input = document.createElement("input");
      // Mark it.
      input.className = "FindInput";
      // Configure it.
      input.type = "text";
      // The placeholder.
      input.placeholder = "http://127.0.0.1:8790/?t=<paste the token from the server banner>";
      // Label it.
      input.setAttribute("aria-label", "The companion connection line");
      // The geometry.
      input.style.flex = "1";
      input.style.minWidth = "240px";
      // Attach it.
      row.appendChild(input);
      // The connect button.
      const connectButton = document.createElement("button");
      // Mark it.
      connectButton.className = "MiniButton";
      // The type.
      connectButton.type = "button";
      // The label.
      connectButton.textContent = "Connect";
      // Wire it.
      connectButton.addEventListener("click", async () => {
        // Guard the module.
        if (!window.Floatam.Companion) {
          // Explain.
          window.Floatam.Toasts.Show("The companion module is unavailable", "Error");
          // Done.
          return;
        }
        // Guard the connect.
        try {
          // Connect.
          const status = await window.Floatam.Companion.Connect(input.value);
          // Confirm.
          window.Floatam.Toasts.Show("Companion connected", "Success", "In-place saves now write into " + status.Root + " (Firefox and Safari included)");
          // Refresh the status line.
          PaintStatus();
        } catch (connectError) {
          // The honest failure.
          window.Floatam.Toasts.Show("Companion connection failed", "Error", String(connectError.message || connectError));
        }
      });
      // Attach it.
      row.appendChild(connectButton);
      // The disconnect button.
      const disconnectButton = document.createElement("button");
      // Mark it.
      disconnectButton.className = "MiniButton";
      // The type.
      disconnectButton.type = "button";
      // The label.
      disconnectButton.textContent = "Disconnect";
      // Wire it.
      disconnectButton.addEventListener("click", () => {
        // Guard the module.
        if (window.Floatam.Companion) {
          // Drop it.
          window.Floatam.Companion.Disconnect();
          // Confirm.
          window.Floatam.Toasts.Show("Companion disconnected", "Info");
          // Refresh.
          PaintStatus();
        }
      });
      // Attach it.
      row.appendChild(disconnectButton);
      // Attach the row.
      host.appendChild(row);
      // The status line.
      const statusLine = document.createElement("p");
      // Mark it.
      statusLine.className = "AboutVersionLine";
      // The live region.
      statusLine.setAttribute("aria-live", "polite");
      // Attach it.
      host.appendChild(statusLine);
      // The status painter.
      const PaintStatus = () => {
        // The status.
        const status = window.Floatam.Companion ? window.Floatam.Companion.Status() : { Connected: false };
        // The text.
        statusLine.textContent = status.Connected ? "Connected to the workspace folder: " + status.Root : "Not connected (saves fall back to downloads on non-Chromium browsers).";
      };
      // The initial paint.
      PaintStatus();
    } });
    // The measurement disclosure row (the honest analytics declaration).
    catalog.push({ Key: "PrivacyAnalytics", Tab: "Privacy", Label: "Measurement and analytics", Description: "The public website build loads a consent-gated Google Tag Manager container (after an explicit grant, and never on localhost, file:// or inside the desktop app). Nothing loads before consent; the full policy lives in the privacy documentation.", MakeControl: (host) => {
      // The status line (read-only disclosure).
      const line = document.createElement("p");
      // Mark it.
      line.className = "AboutVersionLine";
      // The text.
      line.textContent = "Status: " + (window.Floatam.Storage.Get("MeasurementConsent", false) ? "consent granted - the container loads on the public site only" : "no consent recorded - nothing loads");
      // Attach it.
      host.appendChild(line);
    } });
    // The LAN file-share row (the desktop shell's local network sharing).
    catalog.push({ Key: "DesktopLanShare", Tab: "Desktop", Label: "LAN file sharing", Description: "Serve one folder to every device on the local network (token-guarded, auto-incremented port, uploads accepted). Everything stays on the LAN - no internet round trip.", MakeControl: (host) => {
      // The row layout.
      const row = document.createElement("div");
      // The geometry.
      row.style.display = "flex";
      row.style.gap = "8px";
      row.style.flexWrap = "wrap";
      // The start button.
      const startButton = document.createElement("button");
      // Mark it.
      startButton.className = "MiniButton";
      // The type.
      startButton.type = "button";
      // The label.
      startButton.textContent = "Share a folder…";
      // Wire it.
      startButton.addEventListener("click", async () => {
        // Guard the bridge.
        if (!(window.FloatamBridge && window.FloatamBridge.StartLanShare)) {
          // The honest web-build refusal.
          window.Floatam.Toasts.Show("LAN sharing exists in the desktop app only", "Info", "The web build cannot serve folders from your machine");
          // Done.
          return;
        }
        // Start it.
        const verdict = await window.FloatamBridge.StartLanShare();
        // A cancel settles quietly.
        if (verdict && verdict.Cancelled) {
          // Done.
          return;
        }
        // Report.
        if (verdict && verdict.Ok) {
          // The URLs.
          const urlList = (verdict.Urls || []).slice(0, 4);
          // The toast.
          window.Floatam.Toasts.Show("LAN share running on port " + verdict.Port, "Success", urlList.join("  |  "));
          // The report line.
          statusLine.textContent = "Running on port " + verdict.Port + " - open " + urlList[urlList.length - 1] + " on any device on this network";
        } else {
          // The honest failure.
          window.Floatam.Toasts.Show("The share did not start", "Error", verdict ? verdict.Error : "Unknown failure");
        }
      });
      // Attach it.
      row.appendChild(startButton);
      // The stop button.
      const stopButton = document.createElement("button");
      // Mark it.
      stopButton.className = "MiniButton";
      // The type.
      stopButton.type = "button";
      // The label.
      stopButton.textContent = "Stop sharing";
      // Wire it.
      stopButton.addEventListener("click", async () => {
        // Guard the bridge.
        if (window.FloatamBridge && window.FloatamBridge.StopLanShare) {
          // Stop it.
          await window.FloatamBridge.StopLanShare();
          // Refresh.
          statusLine.textContent = "The share is off.";
        }
      });
      // Attach it.
      row.appendChild(stopButton);
      // Attach the row.
      host.appendChild(row);
      // The status line.
      const statusLine = document.createElement("p");
      // Mark it.
      statusLine.className = "AboutVersionLine";
      // The live region.
      statusLine.setAttribute("aria-live", "polite");
      // The initial text.
      statusLine.textContent = "The share is off.";
      // Attach it.
      host.appendChild(statusLine);
    } });
    // The sandboxed-execution row (one folder, no network, no exceptions).
    catalog.push({ Key: "DesktopSandbox", Tab: "Desktop", Label: "Sandboxed execution mode", Description: "Restrict the shell to ONE chosen folder (every file-touching bridge refuses anything outside it) and cut every network request (updates and the LAN share).", MakeControl: (host) => {
      // The row layout.
      const row = document.createElement("div");
      // The geometry.
      row.style.display = "flex";
      row.style.gap = "8px";
      row.style.flexWrap = "wrap";
      // The enable button.
      const enableButton = document.createElement("button");
      // Mark it.
      enableButton.className = "MiniButton";
      // The type.
      enableButton.type = "button";
      // The label.
      enableButton.textContent = "Enable sandbox…";
      // Wire it.
      enableButton.addEventListener("click", async () => {
        // Guard the bridge.
        if (!(window.FloatamBridge && window.FloatamBridge.EnableSandbox)) {
          // The honest web-build refusal.
          window.Floatam.Toasts.Show("The sandbox exists in the desktop app only", "Info");
          // Done.
          return;
        }
        // Enable it (the folder picker runs in the main process).
        const verdict = await window.FloatamBridge.EnableSandbox();
        // A cancel settles quietly.
        if (verdict && verdict.Cancelled) {
          // Done.
          return;
        }
        // Report.
        if (verdict && verdict.Ok) {
          // The toast.
          window.Floatam.Toasts.Show("Sandbox enabled", "Success", "Everything is restricted to " + verdict.Root);
          // The status line.
          statusLine.textContent = "Sandboxed to " + verdict.Root + " - every file bridge refuses other paths and no network request leaves the shell.";
        } else {
          // The honest failure.
          window.Floatam.Toasts.Show("The sandbox was not enabled", "Error", verdict ? verdict.Error : "Unknown failure");
        }
      });
      // Attach it.
      row.appendChild(enableButton);
      // The disable button.
      const disableButton = document.createElement("button");
      // Mark it.
      disableButton.className = "MiniButton";
      // The type.
      disableButton.type = "button";
      // The label.
      disableButton.textContent = "Disable sandbox";
      // Wire it.
      disableButton.addEventListener("click", async () => {
        // Guard the bridge.
        if (window.FloatamBridge && window.FloatamBridge.DisableSandbox) {
          // Disable it.
          await window.FloatamBridge.DisableSandbox();
          // Refresh.
          statusLine.textContent = "The sandbox is off.";
        }
      });
      // Attach it.
      row.appendChild(disableButton);
      // Attach the row.
      host.appendChild(row);
      // The status line.
      const statusLine = document.createElement("p");
      // Mark it.
      statusLine.className = "AboutVersionLine";
      // The live region.
      statusLine.setAttribute("aria-live", "polite");
      // The initial text (read once at build).
      statusLine.textContent = "The sandbox is off.";
      // Attach it.
      host.appendChild(statusLine);
      // The initial state read (the row may render inside an already-sandboxed shell).
      if (window.FloatamBridge && window.FloatamBridge.ReadSandboxState) {
        // Read it.
        (window.FloatamBridge.ReadSandboxState() || Promise.resolve({})).catch(() => ({})).then((verdict) => {
          // Apply it.
          if (verdict && verdict.Enabled) {
            // The text.
            statusLine.textContent = "Sandboxed to " + verdict.Root + " - every file bridge refuses other paths and no network request leaves the shell.";
          }
        });
      }
    } });
    // The reset row.
    catalog.push({ Key: "DataReset", Tab: "Data", Label: "Reset to defaults", Description: "Erase every Floatam setting on this device and start fresh.", MakeControl: (host) => {
      // Build the danger button.
      const button = document.createElement("button");
      // Mark it with the danger style.
      button.className = "ActionButton ActionButtonDanger";
      // Set the type.
      button.type = "button";
      // Set the label.
      button.textContent = "Reset everything";
      // Wire the reset.
      button.addEventListener("click", async () => {
        // Confirm the destructive action.
        const confirmed = await window.Floatam.AppKit.Confirm("Reset all settings?", "Every theme choice, accessibility switch and stored position returns to its default. This cannot be undone.");
        // Bail out when cancelled.
        if (!confirmed) {
          // Nothing to do.
          return;
        }
        // Erase the stored keys.
        window.Floatam.Storage.ResetAll();
        // Reload so the defaults apply from a clean boot.
        window.location.reload();
      });
      // Attach it.
      host.appendChild(button);
    } });
    // Return the completed catalog.
    return catalog;
  }

  // Fill a voice selector with the default entry plus every discovered voice.
  function PopulateVoices(selector, voices) {
    // The default entry first.
    const defaultOption = document.createElement("option");
    // The empty value means browser default.
    defaultOption.value = "";
    // The label.
    defaultOption.textContent = "Browser default";
    // Mark the selected state.
    defaultOption.selected = !draft.Voice.VoiceName;
    // Attach it.
    selector.appendChild(defaultOption);
    // Add every discovered voice.
    voices.forEach((voice) => {
      // Build the option.
      const option = document.createElement("option");
      // The value.
      option.value = voice.name;
      // Label it with name and language.
      option.textContent = voice.name + " (" + voice.lang + ")";
      // Mark the selected state.
      option.selected = draft.Voice.VoiceName === voice.name;
      // Attach it.
      selector.appendChild(option);
    });
  }

  // Build one shared setting row from a catalog entry (the single row primitive).
  function BuildRow(rowSpec) {
    // Create the row element.
    const row = document.createElement("div");
    // Mark it.
    row.className = "SettingRow";
    // Give it the anchor id the search index jumps to.
    row.dataset.rowId = rowSpec.Key;
    // Build the text column.
    const textColumn = document.createElement("div");
    // Mark it.
    textColumn.className = "SettingRowText";
    // Build the label.
    const label = document.createElement("label");
    // Mark it.
    label.className = "SettingRowLabel";
    // Set the label text.
    label.textContent = rowSpec.Label;
    // Point the label at the control id when the control carries one.
    // The row label carries the key as a data attribute; the for attribute is set later, ONLY
    // when a control with the matching id exists (a dangling for breaks the a11y association).
    label.dataset.rowKey = rowSpec.Key;
    // Attach the label.
    textColumn.appendChild(label);
    // Build the description.
    const description = document.createElement("small");
    // Mark it.
    description.className = "SettingRowDescription";
    // Set the description text.
    description.textContent = rowSpec.Description;
    // Attach the description.
    textColumn.appendChild(description);
    // Attach the text column.
    row.appendChild(textColumn);
    // Build the control column.
    const controlColumn = document.createElement("div");
    // Mark it.
    controlColumn.className = "SettingRowControl";
    // Let the spec build its control.
    rowSpec.MakeControl(controlColumn);
    // Point the label at the control ONLY when a control with the matching id actually mounted
    // (a dangling for attribute breaks the a11y association and deadens the label click).
    const expectedId = "Setting-" + rowSpec.Key;
    if (controlColumn.querySelector("#" + expectedId)) {
      // The association is real.
      label.setAttribute("for", expectedId);
    }
    // Attach the control column.
    row.appendChild(controlColumn);
    // Return the row.
    return row;
  }

  // Render the tab rail buttons.
  function RenderRail(railHost) {
    // Clear the rail.
    railHost.textContent = "";
    // Add one button per tab.
    Tabs.forEach((tab) => {
      // Create the button.
      const button = document.createElement("button");
      // Mark it, with the active state.
      button.className = "SettingsRailButton" + (tab.Id === activeTab ? " SettingsRailActive" : "");
      // Set the type.
      button.type = "button";
      // Insert the tab icon.
      button.appendChild(window.Floatam.Icons.Get(tab.Icon, 15));
      // Append the label as its own span so narrow screens can hide just the text.
      const labelSpan = document.createElement("span");
      // Set the text.
      labelSpan.textContent = tab.Label;
      // Attach it.
      button.appendChild(labelSpan);
      // Announce the current selection state for assistive technology.
      button.setAttribute("aria-current", tab.Id === activeTab ? "true" : "false");
      // The compact rail shows icons only, so the tooltip carries the tab name there.
      window.Floatam.Utils.AttachTooltip(button, "Open the " + tab.Label + " settings");
      // Wire the switch.
      button.addEventListener("click", () => {
        // Nothing to do when the tab is already active (a re-render here used to reset focus
        // and scroll position for no visible change).
        if (activeTab === tab.Id) {
          // Stay.
          return;
        }
        // Switch the active tab.
        activeTab = tab.Id;
        // Re-render the rail.
        RenderRail(railHost);
        // Re-render the content.
        RenderContent(contentHost);
        // Move the focus onto the first control of the fresh pane so keyboard users land inside
        // the tab they chose, not back on the rail button (the tabs read as one continuous flow).
        const firstControl = contentHost.querySelector("input, select, button");
        // Focus when present.
        if (firstControl) {
          // Focus it without scrolling the pane.
          firstControl.focus({ preventScroll: true });
        }
      });
      // Attach the button.
      railHost.appendChild(button);
    });
  }

  // Render the active tab's content from the catalog.
  function RenderContent(contentHost) {
    // Clear the content.
    contentHost.textContent = "";
    // The About tab renders its card instead of rows.
    if (activeTab === "About") {
      // Build the about card.
      const aboutCard = document.createElement("div");
      // Mark it.
      aboutCard.className = "AboutCard";
      // Add the logo.
      const logo = document.createElement("img");
      // Point at the suite logo.
      logo.src = "Assets/logo.svg";
      // Describe it.
      logo.alt = "Floatam logo";
      // Size it.
      logo.width = 72;
      // The height too.
      logo.height = 72;
      // Attach it.
      aboutCard.appendChild(logo);
      // The name line.
      const nameLine = document.createElement("h2");
      // Set the text.
      nameLine.textContent = "Floatam";
      // Attach it.
      aboutCard.appendChild(nameLine);
      // The version line (the tool count is computed, never hardcoded).
      const toolCount = window.Floatam.ListApps().reduce((sum, appDef) => sum + ((appDef.Tools || []).length), 0);
      // Build the line element.
      const versionLine = document.createElement("p");
      // Set the text.
      versionLine.textContent = "Version " + AppVersion + " — the floating app suite. " + toolCount + " tools, zero dependencies, portable and installable.";
      // Attach it.
      aboutCard.appendChild(versionLine);
      // The author line.
      const authorLine = document.createElement("p");
      // Set the text.
      authorLine.textContent = "By Hossam Magdy Balaha. Licensed under CC BY-NC 4.0 - open source, not open invention.";
      // Attach it.
      aboutCard.appendChild(authorLine);
      // Attach the card.
      contentHost.appendChild(aboutCard);
      // Done with this tab.
      return;
    }
    // Render every catalog row of the active tab.
    catalog.forEach((rowSpec) => {
      // Filter by the tab.
      if (rowSpec.Tab === activeTab) {
        // Append the built row.
        contentHost.appendChild(BuildRow(rowSpec));
      }
    });
  }

  // Hold the row catalog for this dialog session.
  let catalog = [];

  // Hold the rail host (allocated when the overlay is built).
  let railHost = null;

  // Hold the content host.
  let contentHost = null;

  // Open the settings dialog.
  Settings.Open = function (initialTab) {
    // Never open the dialog on top of a pending confirmation: the confirm scrim outranks it, so the
    // dialog would render covered and its controls would read as frozen until the confirm is answered.
    if (window.Floatam.AppKit && window.Floatam.AppKit.HasPendingConfirm && window.Floatam.AppKit.HasPendingConfirm()) {
      // Explain why nothing opened.
      window.Floatam.Toasts.Show("A confirmation is waiting", "Info", "Answer the confirmation dialog first");
      // Done.
      return;
    }
    // Take the snapshot for the draft.
    draft = ReadSnapshot();
    // Snapshot the live state for cancel restoration.
    restoreSnapshot = { Theme: window.Floatam.ThemeEngine.CurrentTheme(), Typography: window.Floatam.ThemeEngine.CurrentTypography(), Accessibility: window.Floatam.Accessibility.Read(), SplashGlass: window.Floatam.Storage.Get("Appearance", {}).SplashGlass };
    // Rebuild the catalog and the full search index for this session.
    catalog = BuildCatalog();
    // The flat index covers EVERY row of EVERY tab.
    searchIndex = catalog.map((rowSpec) => ({ Key: rowSpec.Key, Label: rowSpec.Label, Description: rowSpec.Description, Tab: rowSpec.Tab }));
    // Honor the requested initial tab.
    activeTab = initialTab || "General";
    // Build the overlay on first use.
    if (!overlay) {
      // Create the overlay.
      overlay = document.createElement("div");
      // Mark it.
      overlay.className = "SettingsOverlay";
      // Announce the dialog.
      overlay.setAttribute("role", "dialog");
      // Mark it modal.
      overlay.setAttribute("aria-modal", "true");
      // Label it.
      overlay.setAttribute("aria-label", "Settings");
      // Build the dialog box.
      const box = document.createElement("div");
      // Mark it.
      box.className = "SettingsBox";
      // Build the header row.
      const header = document.createElement("div");
      // Mark it.
      header.className = "SettingsHeader";
      // The title.
      const title = document.createElement("h2");
      // Set the text.
      title.textContent = "Settings";
      // Attach the title.
      header.appendChild(title);
      // The flat search input.
      const searchInput = document.createElement("input");
      // Mark it.
      searchInput.className = "SettingsSearch";
      // Configure it.
      searchInput.type = "search";
      // The placeholder.
      searchInput.placeholder = "Search settings…";
      // Label it.
      searchInput.setAttribute("aria-label", "Search settings");
      // Wire the jump-and-ring behavior.
      searchInput.addEventListener("input", () => {
        // Read the query.
        const query = searchInput.value.trim().toLowerCase();
        // Clear every previous ring.
        overlay.querySelectorAll(".SettingRowRing").forEach((row) => row.classList.remove("SettingRowRing"));
        // Do nothing else on an empty query.
        if (!query) {
          // Done.
          return;
        }
        // Score every index entry (the index spans every tab).
        let bestRow = null;
        // Track the best score.
        let bestScore = -1;
        // Iterate the index.
        searchIndex.forEach((entry) => {
          // Score the label and description together.
          const score = window.Floatam.Utils.FuzzyScore(query, entry.Label + " " + entry.Description);
          // Keep the best.
          if (score > bestScore) {
            // Take the lead.
            bestScore = score;
            // Remember the row.
            bestRow = entry;
          }
        });
        // Jump when a match was found.
        if (bestRow) {
          // Switch to the row's tab when needed.
          if (activeTab !== bestRow.Tab) {
            // Switch.
            activeTab = bestRow.Tab;
            // Re-render the rail.
            RenderRail(railHost);
            // Re-render the content.
            RenderContent(contentHost);
          }
          // Find the row element.
          const rowElement = contentHost.querySelector('[data-row-id="' + bestRow.Key + '"]');
          // Ring it when present.
          if (rowElement) {
            // Scroll it into view.
            rowElement.scrollIntoView({ block: "center", behavior: "smooth" });
            // Ring it.
            rowElement.classList.add("SettingRowRing");
            // Remove the ring after two seconds.
            setTimeout(() => rowElement.classList.remove("SettingRowRing"), 2000);
          }
        }
      });
      // Attach the search.
      header.appendChild(searchInput);
      // Attach the header.
      box.appendChild(header);
      // Build the body: rail + content.
      const body = document.createElement("div");
      // Mark it.
      body.className = "SettingsBody";
      // Build the rail host.
      railHost = document.createElement("nav");
      // Mark it.
      railHost.className = "SettingsRail";
      // Announce it.
      railHost.setAttribute("aria-label", "Settings sections");
      // Attach the rail.
      body.appendChild(railHost);
      // Build the content host (the single scrollable child).
      contentHost = document.createElement("div");
      // Mark it.
      contentHost.className = "SettingsContent";
      // Attach it.
      body.appendChild(contentHost);
      // Attach the body.
      box.appendChild(body);
      // Build the footer.
      const footer = document.createElement("footer");
      // Mark it.
      footer.className = "SettingsFooter";
      // The reset-to-defaults button (always first).
      const resetButton = document.createElement("button");
      // Mark it.
      resetButton.className = "ActionButton";
      // Set the type.
      resetButton.type = "button";
      // Set the label.
      resetButton.textContent = "Reset To Defaults";
      // Wire the reset: defaults become the DRAFT (still savable/cancellable).
      resetButton.addEventListener("click", () => {
        // Replace the draft with the shared factory defaults.
        draft = Defaults();
        // Rebuild the catalog against the new draft.
        catalog = BuildCatalog();
        // Rebuild the index.
        searchIndex = catalog.map((rowSpec) => ({ Key: rowSpec.Key, Label: rowSpec.Label, Description: rowSpec.Description, Tab: rowSpec.Tab }));
        // Preview the defaults live.
        window.Floatam.ThemeEngine.ApplyTheme(draft.Appearance.Theme);
        // Preview the default glass level.
        ApplySplashGlass(draft.Appearance.SplashGlass);
        // Preview the typography.
        window.Floatam.ThemeEngine.ApplyTypography(draft.Appearance.Typography);
        // Preview the accessibility defaults.
        window.Floatam.Accessibility.Apply(draft.Accessibility);
        // Preview the tooltips switch too (the reset must be visible on every surface it governs).
        document.documentElement.dataset.tooltips = draft.General.ShowTooltips === true ? "1" : "0";
        // Sweep native titles in the same pass.
        window.Floatam.Utils.RefreshTooltipTitles();
        // Re-render.
        RenderRail(railHost);
        // Re-render the content.
        RenderContent(contentHost);
      });
      // Attach the reset button.
      footer.appendChild(resetButton);
      // The cancel button.
      const cancelButton = document.createElement("button");
      // Mark it.
      cancelButton.className = "ActionButton";
      // Set the type.
      cancelButton.type = "button";
      // Set the label.
      cancelButton.textContent = "Cancel";
      // Wire the cancel: restore the snapshot.
      cancelButton.addEventListener("click", () => {
      // Revert the live tutorial preview too (the toggle applies instantly; a cancel that
      // leaves the hint bar on screen breaks the draft-until-save contract).
      const storedGeneral = window.Floatam.Storage.Get("General", {}) || {};
      document.documentElement.dataset.tutorial = storedGeneral.TutorialMode ? "1" : "0";
      window.Floatam.Utils.Bus.Emit("TutorialModeChanged", { Enabled: storedGeneral.TutorialMode === true });
        // Restore the live state.
        window.Floatam.ThemeEngine.ApplyTheme(restoreSnapshot.Theme);
        // Restore the typography.
        window.Floatam.ThemeEngine.ApplyTypography(restoreSnapshot.Typography);
        // Restore the accessibility state.
        window.Floatam.Accessibility.Apply(restoreSnapshot.Accessibility);
        // Restore the live glass level too (a cancelled preview must not linger).
        ApplySplashGlass(restoreSnapshot.SplashGlass);
        // Restore the live tooltips state too (a cancelled preview must not linger).
        const liveGeneral = window.Floatam.Storage.Get("General", {});
        // Reflect the stored switch.
        document.documentElement.dataset.tooltips = liveGeneral.ShowTooltips === true ? "1" : "0";
        // Sweep the native titles back to the stored state.
        window.Floatam.Utils.RefreshTooltipTitles();
        // Close the dialog.
        Settings.Close();
      });
      // Attach the cancel button.
      footer.appendChild(cancelButton);
      // The save button.
      const saveButton = document.createElement("button");
      // Mark it with the primary style.
      saveButton.className = "ActionButton ActionButtonPrimary";
      // Set the type.
      saveButton.type = "button";
      // Set the label.
      saveButton.textContent = "Save";
      // Wire the save.
      saveButton.addEventListener("click", () => {
        // Apply and persist the draft.
        ApplyDraft();
        // Close the dialog.
        Settings.Close();
        // Confirm.
        window.Floatam.Toasts.Show("Settings saved", "Success", "Preferences stored locally on this device");
      });
      // Attach the save button.
      footer.appendChild(saveButton);
      // Attach the footer.
      box.appendChild(footer);
      // Attach the box.
      overlay.appendChild(box);
      // Close on the Escape key from anywhere in the document (focus may sit on the body).
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && overlay && overlay.classList.contains("SettingsVisible") && !(window.Floatam.AppKit && window.Floatam.AppKit.HasPendingConfirm && window.Floatam.AppKit.HasPendingConfirm())) {
          // Stop the default.
          event.preventDefault();
          // Stop the key from cascading into any lower layer (the find bar closes on its own surface).
          event.stopPropagation();
          // Close like cancel.
          cancelButton.click();
        }
      });
      // Enter in the search box jumps to the best row and focuses its control.
      searchInput.addEventListener("keydown", (event) => {
        // (The Enter jump needs the tab switched first; the input handler's switch happens on
        // typing, but a straight Enter on a cold dialog can outpace it - the guard below re-runs
        // the same switch before the row query so the jump always finds its row.)
        // Only the Enter key.
        if (event.key !== "Enter") {
          // Skip.
          return;
        }
        // Read the query.
        const query = searchInput.value.trim().toLowerCase();
        // Nothing to jump to on an empty query.
        if (!query) {
          // Done.
          return;
        }
        // Score every index entry.
        let bestRow = null;
        // Track the best score.
        let bestScore = -1;
        // Iterate the index.
        searchIndex.forEach((entry) => {
          // Score the label and description together.
          const score = window.Floatam.Utils.FuzzyScore(query, entry.Label + " " + entry.Description);
          // Keep the best.
          if (score > bestScore) {
            // Take the lead.
            bestScore = score;
            // Remember the row.
            bestRow = entry;
          }
        });
        // Jump when a match was found.
        if (bestRow) {
          // Find the row element.
          const rowElement = contentHost.querySelector('[data-row-id="' + bestRow.Key + '"]');
          // Focus its first control when present.
          const control = rowElement && rowElement.querySelector("input, select, button");
          // Move focus in.
          if (control) {
            // Focus it.
            control.focus();
          }
        }
      });
      // Close on the overlay backdrop press.
      overlay.addEventListener("pointerdown", (event) => {
        // Only when the press landed on the backdrop itself.
        if (event.target === overlay) {
          // Behave like cancel.
          cancelButton.click();
        }
      });
      // Attach the overlay.
      document.body.appendChild(overlay);
    }
    // Render the rail.
    RenderRail(railHost);
    // Render the content.
    RenderContent(contentHost);
    // Show the dialog.
    overlay.classList.add("SettingsVisible");
    // Re-activate it for interaction (the closed overlay is inert and hidden from AT).
    overlay.inert = false;
    // Un-hide it from the accessibility tree.
    overlay.removeAttribute("aria-hidden");
    // Focus the search input so typing jumps straight in.
    overlay.querySelector(".SettingsSearch").focus();
  };

  // Close the dialog.
  Settings.Close = function () {
    // Announce the close so live previews (the dock auto-hide switch) fall back to stored state.
    window.Floatam.Utils.Bus.Emit("SettingsClosed", {});
    // Hide it.
    if (overlay) {
      // Remove the visibility class.
      overlay.classList.remove("SettingsVisible");
      // Make the whole overlay inert: the closed dialog's inputs and buttons used to stay in
      // the tab order (keyboard users tabbed into invisible controls behind the app).
      overlay.inert = true;
      // Hide it from the accessibility tree too.
      overlay.setAttribute("aria-hidden", "true");
    }
  };

  // Export the settings backup (also callable from the palette).
  Settings.ExportData = function () {
    // Read the export payload.
    const payload = window.Floatam.Storage.ExportAll();
    // Serialize it pretty.
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    // Download it.
    window.Floatam.Utils.DownloadBlob(blob, "FloatamSettingsBackup.json");
    // Confirm.
    window.Floatam.Toasts.Show("Backup exported", "Success", "FloatamSettingsBackup.json");
  };

  // Import a settings backup (also callable from the palette).
  Settings.ImportData = async function () {
    // Pick the backup file.
    const picked = await window.Floatam.FileBridge.PickFiles(".json", false);
    // Bail out on cancel.
    if (picked.length === 0) {
      // Nothing to import.
      return;
    }
    // Wrap the import defensively.
    try {
      // Read the file text.
      const text = await window.Floatam.Utils.ReadAsText(picked[0]);
      // Parse it.
      const payload = JSON.parse(text);
      // Hand it to the storage layer.
      const accepted = window.Floatam.Storage.ImportAll(payload);
      // Report the outcome.
      if (accepted) {
        // Success.
        window.Floatam.Toasts.Show("Backup imported", "Success", "Reload to apply every restored setting");
      } else {
        // Rejected payload.
        window.Floatam.Toasts.Show("Import rejected", "Error", "This file is not a Floatam settings backup");
      }
    } catch (importError) {
      // Parse failures are user errors.
      window.Floatam.Toasts.Show("Import failed", "Error", "The file could not be read as JSON");
    }
  };

  // Attach the module to the global namespace.
  window.Floatam.Settings = Settings;
})();
