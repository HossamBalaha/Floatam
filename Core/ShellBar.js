// ShellBar.js — the desktop shell's window chrome: a real title bar for the splash.
// Contract: the bar is the ONLY window drag surface in the whole app (-webkit-app-region lives on
// the bar and nothing else), so every other pixel of the suite — the desktop, the dock, the menus,
// the dialogs, the fans, the settings — receives its real mouse events. The bar carries the brand on
// the left (clicking it opens About), a spacious drag strip in the middle (double-click toggles the
// compact splash), and a proper caption cluster on the right: pin (always on top), compact, minimize
// and close. The web build never builds the bar; the footer keeps its status role in both modes.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const ShellBar = {};

  // Hold the bar element once built.
  let barRoot = null;

  // Build one caption button for the shell cluster.
  function BuildCaptionButton(iconName, ariaLabelText, tooltipText, clickHandler) {
    // Create the button.
    const button = document.createElement("button");
    // Mark it as a shell caption button.
    button.className = "ShellCaptionButton";
    // Set the type.
    button.type = "button";
    // Label it for assistive technology.
    button.setAttribute("aria-label", ariaLabelText);
    // Attach the styled tooltip through the shared channel.
    window.Floatam.Utils.AttachTooltip(button, tooltipText);
    // Insert the icon.
    button.appendChild(window.Floatam.Icons.Get(iconName, 15));
    // Wire the action.
    button.addEventListener("click", clickHandler);
    // Hand the button back.
    return button;
  }

  // Ask the main process to toggle the compact splash, then mirror the reported state.
  async function ToggleCompact(sourceButton) {
    // Call the whitelisted bridge channel.
    const result = await window.FloatamBridge.WindowControls("float").catch(() => null);
    // Mirror the state when the call succeeded.
    if (result && result.Ok) {
      // Refresh every compact mirror (the pressed states and the strip hint).
      ReflectCompactState(result.FloatMode);
    }
  }

  // Reflect the compact state on every mirrored surface (caption button pressed flag) and manage
  // the window sweep: entering the compact splash parks every open tool window on the dock (the
  // mini panel is dock-focused — the windows would not fit anyway), and leaving it restores
  // exactly the windows the sweep parked (a window the user minimized on purpose stays minimized).
  let lastCompactActive = false;
  // The first state read initializes the transition baseline; it must never run the parking
  // sweep over windows being restored at launch (a boot in compact mode used to park them).
  let firstStateSync = true;
  // The windows parked by the compact sweep (restored on the way back out).
  const parkedWindowIds = [];

  function ReflectCompactState(compactActive) {
    // Update the compact caption button's pressed state.
    const compactButton = barRoot.querySelector('[data-shell-control="compact"]');
    // Reflect when present.
    if (compactButton) {
      // The aria-pressed state drives the CSS active style.
      compactButton.setAttribute("aria-pressed", compactActive ? "true" : "false");
      // Swap the tooltip to match the state (the button explains what it will do NOW).
      window.Floatam.Utils.AttachTooltip(compactButton, compactActive ? "Leave the compact splash — restore the full suite and your windows (Ctrl+Alt+F)" : "Compact splash — shrink to the dock-focused mini panel (Ctrl+Alt+F)");
    }
    // Only react to real transitions (the initial sync must not sweep anything).
    if (compactActive === lastCompactActive) {
      // No transition.
      return;
    }
    // The very FIRST read sets the baseline instead of acting: a boot into compact mode
    // would otherwise park the windows the launch is restoring (the "N windows parked" toast
    // on every launch-in-compact bug).
    if (firstStateSync) {
      // Baseline only.
      firstStateSync = false;
      lastCompactActive = compactActive;
      // Done.
      return;
    }
    // Remember the new state.
    lastCompactActive = compactActive;
    // Entering the compact splash parks the open windows.
    if (compactActive) {
      // Park every live, non-minimized window (the sweep remembers which ones it took).
      window.Floatam.ListApps().forEach((appDef) => {
        // Ask the manager for the live record.
        const record = window.Floatam.Windows.FromElement(document.querySelector('.FloatWindow[data-app-id="' + appDef.Id + '"]'));
        // Park it when live and visible.
        if (record && !record.Minimized) {
          // Park it on the dock.
          record.Minimize();
          // Remember the id for the restore sweep.
          parkedWindowIds.push(appDef.Id);
        }
      });
      // Explain the sweep once (a silent parking looks like lost windows).
      if (parkedWindowIds.length > 0) {
        // The honest note.
        window.Floatam.Toasts.Show("Compact splash", "Info", parkedWindowIds.length + " window(s) parked on the dock — restored when you leave compact");
      }
    } else {
      // Leaving the compact splash restores exactly the parked windows.
      parkedWindowIds.forEach((appId) => {
        // Restore through the manager (it ignores already-gone ids).
        window.Floatam.Windows.RestoreById(appId);
      });
      // Forget the sweep.
      parkedWindowIds.length = 0;
    }
  }

  // Build the bar (only inside the desktop shell).
  ShellBar.Init = function () {
    // The bar exists only inside the floating splash: the bridge must be present AND the shell
    // mode must be the transparent frameless splash (the standard framed window carries the NATIVE
    // title bar - its drag surface, maximize button and taskbar identity come from the OS frame,
    // and a second custom bar would duplicate every control).
    const shellActive = (window.FloatamBridge && typeof window.FloatamBridge.WindowControls === "function");
    // The mode the main process marked pre-paint (Core/Boot.js sets it from the ShellMode query).
    const inFloatingSplash = (document.documentElement.dataset.shellmode === "floating");
    // Nothing to build in the web build or the framed window.
    if (!shellActive || !inFloatingSplash) {
      // Done.
      return;
    }
    // Create the bar root.
    barRoot = document.createElement("header");
    // Mark it.
    barRoot.className = "ShellTitleBar";
    // Announce the banner landmark.
    barRoot.setAttribute("role", "banner");
    // Label it for assistive technology.
    barRoot.setAttribute("aria-label", "Floatam window controls");
    // Build the brand button (left): opens About, never part of the drag strip.
    const brandButton = document.createElement("button");
    // Mark it.
    brandButton.className = "ShellBrand";
    // Set the type.
    brandButton.type = "button";
    // Label it.
    brandButton.setAttribute("aria-label", "About Floatam");
    // Attach the styled tooltip.
    window.Floatam.Utils.AttachTooltip(brandButton, "About Floatam — version, author and license");
    // Build the small logo mark.
    const brandLogo = document.createElement("img");
    // Point at the suite logo.
    brandLogo.src = "Assets/logo.svg";
    // Describe the mark for screen readers (the button label already carries the name).
    brandLogo.alt = "";
    // Hide the decorative mark from assistive technology.
    brandLogo.setAttribute("aria-hidden", "true");
    // Size it.
    brandLogo.width = 18;
    // The height too.
    brandLogo.height = 18;
    // Attach the logo.
    brandButton.appendChild(brandLogo);
    // Build the brand text.
    const brandText = document.createElement("span");
    // Mark it.
    brandText.className = "ShellBrandText";
    // Set the text.
    brandText.textContent = "Floatam";
    // Attach it.
    brandButton.appendChild(brandText);
    // Clicking the brand opens the About window.
    brandButton.addEventListener("click", () => window.Floatam.OpenApp("About"));
    // Attach the brand.
    barRoot.appendChild(brandButton);

    // Build the drag strip (middle): the only window-drag surface in the suite. It is a PLAIN
    // element — no children, no handlers — because Electron routes every pointer event that lands
    // on an app-region drag surface to the native window-drag path (no DOM click, hover or tooltip
    // ever fires there). The caption cluster carries the window controls; the strip only moves.
    const dragStrip = document.createElement("div");
    // Mark it.
    dragStrip.className = "ShellDragStrip";
    // The CSS layer carries the drag region and the soft hover tint.
    dragStrip.setAttribute("aria-hidden", "true");
    // Attach the strip.
    barRoot.appendChild(dragStrip);

    // Build the caption cluster (right).
    const captionCluster = document.createElement("div");
    // Mark it.
    captionCluster.className = "ShellCaptionCluster";
    // The pin toggle: always on top.
    const pinButton = BuildCaptionButton("Pin", "Always on top", "Always on top — float above every other window", async () => {
      // Flip the pin through the bridge.
      const result = await window.FloatamBridge.WindowControls("ontop").catch(() => null);
      // Mirror the reported state.
      if (result && result.Ok) {
        // Reflect it.
        pinButton.setAttribute("aria-pressed", result.AlwaysOnTop ? "true" : "false");
        // Announce the change politely.
        window.Floatam.Toasts.Show(result.AlwaysOnTop ? "Pinned on top" : "Unpinned", "Info");
      }
    });
    // Start unpressed; the state query below syncs the real value.
    pinButton.setAttribute("aria-pressed", "false");
    // Attach the pin toggle.
    captionCluster.appendChild(pinButton);
    // The compact toggle.
    const compactButton = BuildCaptionButton("Collapse", "Compact splash (Ctrl+Alt+F)", "Compact splash — shrink to the dock-focused mini panel (Ctrl+Alt+F)", () => ToggleCompact());
    // Mark it so ReflectCompactState can find it.
    compactButton.dataset.shellControl = "compact";
    // Start unpressed; synced below.
    compactButton.setAttribute("aria-pressed", "false");
    // Attach the compact toggle.
    captionCluster.appendChild(compactButton);
    // The minimize button.
    const minimizeButton = BuildCaptionButton("Minimize", "Minimize Floatam", "Minimize the splash to the taskbar", () => window.FloatamBridge.WindowControls("minimize"));
    // Attach it.
    captionCluster.appendChild(minimizeButton);
    // The close button (danger hover, the window-close convention).
    const closeButton = BuildCaptionButton("Close", "Quit Floatam", "Quit Floatam entirely (the tray closes with it)", () => window.FloatamBridge.WindowControls("close"));
    // Mark it with the danger style.
    closeButton.classList.add("ShellCaptionClose");
    // Attach it.
    captionCluster.appendChild(closeButton);
    // Attach the caption cluster.
    barRoot.appendChild(captionCluster);

    // Double-clicking anywhere on the brand-to-caption bar edges is native drag; the compact
    // toggle lives in the caption cluster (a single clear control, reachable by mouse, keyboard
    // and the Ctrl+Alt+F shortcut) — a dblclick gesture on the drag strip could never fire,
    // because drag regions swallow every DOM pointer event by design.

    // Mount the bar above everything else.
    document.body.appendChild(barRoot);
    // Follow shell-state pushes so the mirrored pressed flags stay honest when the tray menu or
    // the Ctrl+Alt+F shortcut changes the window without the title bar asking.
    if (typeof window.FloatamBridge.OnShellStateChanged === "function") {
      // Subscribe the refresh.
      window.FloatamBridge.OnShellStateChanged(() => ShellBar.Refresh());
    }
    // Query the initial states once so the mirrors match the real window.
    window.FloatamBridge.WindowControls("state").then((state) => {
      // Guard the reply.
      if (!state || !state.Ok) {
        // Nothing to sync.
        return;
      }
      // Sync the pin.
      pinButton.setAttribute("aria-pressed", state.AlwaysOnTop ? "true" : "false");
      // Sync the compact mirror and its tooltip.
      ReflectCompactState(state.FloatMode);
    });
  };

  // Expose the compact mirror so external state changes (the tray, Ctrl+Alt+F) can refresh the bar.
  ShellBar.Refresh = function () {
    // Only meaningful inside the shell with a built bar.
    if (!barRoot || !window.FloatamBridge) {
      // Nothing to refresh.
      return;
    }
    // Ask the real state.
    window.FloatamBridge.WindowControls("state").then((state) => {
      // Guard the reply.
      if (!state || !state.Ok) {
        // Nothing to sync.
        return;
      }
      // Mirror the pin.
      const pinButton = barRoot.querySelector(".ShellCaptionButton");
      // Reflect when present.
      if (pinButton) {
        // The first caption button is the pin.
        pinButton.setAttribute("aria-pressed", state.AlwaysOnTop ? "true" : "false");
      }
      // Mirror the compact state.
      ReflectCompactState(state.FloatMode);
    });
  };

  // Attach the module to the global namespace.
  window.Floatam.ShellBar = ShellBar;
})();
