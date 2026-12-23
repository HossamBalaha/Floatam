// Dock.js — the floating, draggable launcher dock with the signature hover fan-out.
// Contract: hover a category orb and its tools cascade out above it in an animated fan; click an orb to open
// the app directly; the dock is moved ONLY by its remodeled grip handle (the raised pill with the dot grid —
// drag it, double-click it to reset, or focus it and use the arrow keys) and remembers its position;
// minimized windows return as chips on the dock; right-click opens the dock menu; every orb is keyboard
// reachable with full labels.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Dock = {};

  // The hover delay before a fan opens.
  const HoverDelayMs = 130;

  // Hold the dock root once built.
  let dockRoot = null;

  // The desktop layer that hosts the dock (the clamp bounds come from it, not the raw window, so the
  // dock can never leave the glass panel inside the desktop shell).
  function LayerBounds() {
    // Read the layer element.
    const layer = document.getElementById("DesktopLayer");
    // Fall back to the window when the layer is somehow absent.
    if (!layer) {
      // The viewport is the boundary.
      return { Width: window.innerWidth, Height: window.innerHeight };
    }
    // The layer's client box.
    return { Width: layer.clientWidth, Height: layer.clientHeight };
  }

  // Publish the dock's reserved band as a root CSS variable. The window manager's work bounds and
  // the maximized-window geometry read it, so a visible dock that hugs the bottom band of the
  // desktop keeps its strip RESERVED: window content (the bottom row of tool cards, the Copy/Save
  // actions) used to slide under the dock and become unreachable — the literal "overlapping
  // buttons" defect. A dock that is hidden (auto-hide) or parked away from the bottom band
  // reserves nothing (the placement rules then use the full layer).
  function PublishDockBand() {
    // Nothing to measure before the dock exists.
    if (!dockRoot) {
      // Done.
      return;
    }
    // Start with no reservation.
    let band = 0;
    // A hidden (tucked) dock reserves nothing.
    const hidden = dockRoot.classList.contains("DockHidden");
    // Measure only a visible dock.
    if (!hidden) {
      // The hosting layer.
      const layer = document.getElementById("DesktopLayer");
      // The layer's inner height.
      const layerHeight = layer ? layer.clientHeight : window.innerHeight;
      // The dock's bottom edge inside the layer.
      const dockBottom = dockRoot.offsetTop + dockRoot.offsetHeight;
      // The gap between the dock's bottom and the layer's bottom.
      const gap = layerHeight - dockBottom;
      // Reserve the strip (dock height + its gap + a 10px breathing margin) only when the dock
      // hugs the bottom band (the default bottom-center spot sits 64px above the bottom edge).
      if (gap <= 96) {
        // The reserved height from the dock's top down to the layer's bottom, plus the margin.
        band = Math.max(0, layerHeight - dockRoot.offsetTop) + 10;
      }
    }
    // Write the variable the window manager and the maximized-window CSS read.
    document.documentElement.style.setProperty("--floatam-dock-band", Math.round(band) + "px");
  }

  // Persist the dock position.
  function PersistDockPosition(left, top) {
    // Write the position block.
    window.Floatam.Storage.Set("DockPosition", { Left: left, Top: top });
    // The reserved band may have changed (a dragged dock left the bottom band, or returned to it).
    PublishDockBand();
  }

  // Report whether the dock sits on its responsive bottom-center default (the resize path
  // re-centers a default dock instead of clamping its old pixels).
  function IsDefaultAnchored() {
    // The anchored dataset carries the answer.
    return dockRoot.dataset.anchored === "default";
  }

  // Restore the saved position or place the dock at the bottom center — always as EXPLICIT PIXEL
  // coordinates. The old centered anchor (left:50% + translateX(-50%) + bottom) kept the layout
  // box far from the visual box: the phantom layout box inflated the dock's scroll extent, broke
  // the drag clamping (offsetLeft described the un-transformed half-off box) and made grabbing
  // the dock "jump" — the classic "the toolbar messes when I move it" report. Pure pixels keep
  // the layout box, the visual box and every clamp math identical.
  function ApplySavedPosition() {
    // Read the saved block.
    const saved = window.Floatam.Storage.Get("DockPosition", null);
    // Read the live clamp bounds once.
    const bounds = LayerBounds();
    // Trust the saved position only when it keeps the dock reachable.
    if (saved && typeof saved.Left === "number" && typeof saved.Top === "number") {
      // Clamp horizontally into the layer.
      const left = window.Floatam.Utils.Clamp(saved.Left, 8, Math.max(8, bounds.Width - dockRoot.offsetWidth - 8));
      // Clamp vertically.
      const top = window.Floatam.Utils.Clamp(saved.Top, 8, Math.max(8, bounds.Height - dockRoot.offsetHeight - 8));
      // Apply the clamped position.
      dockRoot.style.left = left + "px";
      // Apply the top.
      dockRoot.style.top = top + "px";
      // No transform, no bottom anchor — pixels only.
      dockRoot.style.transform = "";
      // Clear the bottom offset.
      dockRoot.style.bottom = "";
      // Mark the anchoring mode.
      dockRoot.dataset.anchored = "explicit";
    } else {
      // The default bottom-center spot, as measured pixels: horizontally centered inside the
      // layer, sitting 64px above the layer's bottom edge (the status footer strip).
      const left = Math.max(8, Math.round((bounds.Width - dockRoot.offsetWidth) / 2));
      // The bottom-center top coordinate.
      const top = Math.max(8, bounds.Height - dockRoot.offsetHeight - 64);
      // Apply both.
      dockRoot.style.left = left + "px";
      // Apply the top.
      dockRoot.style.top = top + "px";
      // No transform and no bottom anchor on the default spot either.
      dockRoot.style.transform = "";
      // Clear the bottom offset.
      dockRoot.style.bottom = "";
      // Mark the anchoring mode so the resize path re-centers this dock.
      dockRoot.dataset.anchored = "default";
    }
    // Every (re)placement re-publishes the reserved band (the resize path and the initial
    // placement both land here, so the band tracks the dock's live position).
    PublishDockBand();
  }

  // Build one dock orb button.
  function BuildOrb(iconName, labelText, clickAction, ariaLabel) {
    // Create the button.
    const orb = document.createElement("button");
    // Mark it.
    orb.className = "DockOrb";
    // Set the type.
    orb.type = "button";
    // Label it for assistive technology.
    orb.setAttribute("aria-label", ariaLabel || labelText);
    // Attach the tooltip through the shared channel.
    window.Floatam.Utils.AttachTooltip(orb, labelText);
    // Insert the icon.
    orb.appendChild(window.Floatam.Icons.Get(iconName, 19));
    // Wire the click.
    orb.addEventListener("click", () => {
      // Close any open fan first.
      window.Floatam.Menus.Close();
      // Run the action.
      clickAction();
    });
    // Return the orb.
    return orb;
  }

  // Open the hover fan for one app above its orb.
  function OpenFan(orb, appDef) {
    // Open the anchored popover with custom content.
    window.Floatam.Menus.OpenPopover(orb, (panel) => {
      // Mark the panel as a fan.
      panel.classList.add("DockFan");
      // Build the fan header.
      const header = document.createElement("div");
      // Mark it.
      header.className = "DockFanHeader";
      // Insert the app icon.
      header.appendChild(window.Floatam.Icons.Get(appDef.Icon, 15));
      // Set the header text.
      header.appendChild(document.createTextNode(appDef.Title));
      // Attach the header.
      panel.appendChild(header);
      // Build the tool grid.
      const grid = document.createElement("div");
      // Mark it.
      grid.className = "DockFanGrid";
      // The keyboard navigation hint (Tab and the arrow keys both work — the requirement).
      const keyboardHint = document.createElement("small");
      // Mark it.
      keyboardHint.className = "DockFanHint";
      // The text.
      keyboardHint.textContent = "Tab or the arrow keys move through the fan";
      // Hide it from the visual layout (the aria-label below carries it).
      keyboardHint.style.position = "absolute";
      // Off-screen.
      keyboardHint.style.left = "-9999px";
      // Attach it.
      panel.appendChild(keyboardHint);
      // Add every tool as a fan item.
      appDef.Tools.forEach((toolDef, index) => {
        // Build the fan item button.
        const item = document.createElement("button");
        // Mark it.
        item.className = "DockFanItem";
        // Set the type.
        item.type = "button";
        // Stagger the cascade animation.
        item.style.animationDelay = Math.min(index * 24, 260) + "ms";
        // Attach the tooltip through the shared channel.
        window.Floatam.Utils.AttachTooltip(item, toolDef.Description || toolDef.Label);
        // Build the icon slot.
        const iconSlot = document.createElement("span");
        // Mark it.
        iconSlot.className = "DockFanIcon";
        // Insert the tool icon.
        iconSlot.appendChild(window.Floatam.Icons.Get(toolDef.Icon, 17));
        // Attach the icon.
        item.appendChild(iconSlot);
        // Build the label.
        const label = document.createElement("span");
        // Mark it.
        label.className = "DockFanLabel";
        // Set the text.
        label.textContent = toolDef.Label;
        // Attach the label.
        item.appendChild(label);
        // Wire the click to the deep link.
        item.addEventListener("click", () => {
          // Close the fan.
          window.Floatam.Menus.Close();
          // Deep-link into the app at this tool.
          window.Floatam.OpenTool(appDef.Id, toolDef.Id);
        });
        // Attach the item to the grid.
        grid.appendChild(item);
      });
      // Attach the grid to the panel.
      panel.appendChild(grid);
      // Wire the arrow-key navigation across the fan items (Tab already works; the arrows
      // move through the fan without leaving it — the keyboard-navigation requirement).
      WireFanGridKeyboard(panel);
    }, "Above");
  }

  // Wire arrow-key navigation across every fan item inside a popover panel: the arrows, Home
  // and End move the focus; Enter and Space activate (the buttons' native behavior).
  function WireFanGridKeyboard(panel) {
    // The key handler.
    panel.addEventListener("keydown", (event) => {
      // The keys this navigation owns.
      const handledKeys = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"];
      // Ignore everything else.
      if (handledKeys.indexOf(event.key) === -1) {
        // Not ours.
        return;
      }
      // The fan items.
      const items = Array.from(panel.querySelectorAll(".DockFanItem"));
      // Nothing to navigate.
      if (items.length === 0) {
        // Done.
        return;
      }
      // The current index.
      const currentIndex = items.indexOf(document.activeElement);
      // The next index (computed per key; an unfocused panel starts at the first item).
      let nextIndex = 0;
      // The per-key math.
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        // Step forward (wrapping).
        nextIndex = currentIndex === -1 ? 0 : (currentIndex + 1) % items.length;
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        // Step backward (wrapping).
        nextIndex = currentIndex === -1 ? items.length - 1 : (currentIndex - 1 + items.length) % items.length;
      } else if (event.key === "Home") {
        // The first item.
        nextIndex = 0;
      } else if (event.key === "End") {
        // The last item.
        nextIndex = items.length - 1;
      }
      // Move the focus.
      items[nextIndex].focus();
      // Swallow the key (the page must not scroll).
      event.preventDefault();
    });
  }

  // Wire the hover fan behavior to one orb.
  function WireFan(orb, appDef) {
    // Hold the pending open timer.
    let openTimer = null;
    // Open after the hover delay.
    orb.addEventListener("pointerenter", () => {
      // Arm the timer.
      openTimer = setTimeout(() => OpenFan(orb, appDef), HoverDelayMs);
    });
    // Cancel the pending open when the pointer leaves early.
    orb.addEventListener("pointerleave", () => {
      // Disarm the timer.
      clearTimeout(openTimer);
    });
    // Keyboard users open the fan with the arrow up key.
    orb.addEventListener("keydown", (event) => {
      // Check for the up arrow.
      if (event.key === "ArrowUp") {
        // Stop the default.
        event.preventDefault();
        // Open the fan immediately.
        OpenFan(orb, appDef);
      }
    });
  }

  // Build the minimized-window chips lane.
  function BuildChipsLane() {
    // Create the lane.
    const lane = document.createElement("div");
    // Mark it.
    lane.className = "DockChipsLane";
    // Hide the lane while empty (CSS handles visibility through :empty).
    return lane;
  }

  // Initialize the dock.
  Dock.Init = function () {
    // Create the dock root.
    dockRoot = document.createElement("nav");
    // Mark it.
    dockRoot.className = "Dock";
    // Announce the navigation role.
    dockRoot.setAttribute("role", "navigation");
    // Label it.
    dockRoot.setAttribute("aria-label", "Floatam launcher dock");
    // Build the drag grip.
    const grip = document.createElement("div");
    // Mark it.
    grip.className = "DockGrip";
    // Announce the separator semantics for assistive technology.
    grip.setAttribute("role", "separator");
    // State the orientation.
    grip.setAttribute("aria-orientation", "vertical");
    // Label it.
    grip.setAttribute("aria-label", "Drag to move the dock, double-click to reset it, or focus it and use the arrow keys");
    // Make it keyboard-focusable.
    grip.setAttribute("tabindex", "0");
    // Explain the full affordance on hover through the shared styled channel.
    window.Floatam.Utils.AttachTooltip(grip, "Drag the dock anywhere — double-click to reset it, or focus this grip and use the arrow keys (Shift for 40 px steps).");
    // Insert the grip icon.
    grip.appendChild(window.Floatam.Icons.Get("Grip", 18));
    // Attach the grip.
    dockRoot.appendChild(grip);

    // Build the Floatam orb (the primary menu).
    const logoOrb = BuildOrb("AppGrid", "All apps", () => {
      // Open the all-apps popover.
      window.Floatam.Menus.OpenPopover(logoOrb, (panel) => {
        // Mark the panel.
        panel.classList.add("DockFan");
        // Build the grid.
        const grid = document.createElement("div");
        // Mark it.
        grid.className = "DockFanGrid";
        // Add every registered app.
        window.Floatam.ListApps().forEach((appDef, index) => {
          // Build the app item.
          const item = document.createElement("button");
          // Mark it.
          item.className = "DockFanItem";
          // Set the type.
          item.type = "button";
          // Stagger the cascade.
          item.style.animationDelay = Math.min(index * 24, 260) + "ms";
          // Attach the tooltip through the shared channel.
          window.Floatam.Utils.AttachTooltip(item, appDef.Blurb);
          // Build the icon slot.
          const iconSlot = document.createElement("span");
          // Mark it.
          iconSlot.className = "DockFanIcon";
          // Insert the icon.
          iconSlot.appendChild(window.Floatam.Icons.Get(appDef.Icon, 17));
          // Attach it.
          item.appendChild(iconSlot);
          // Build the label.
          const label = document.createElement("span");
          // Mark it.
          label.className = "DockFanLabel";
          // Set the text.
          label.textContent = appDef.Title;
          // Attach it.
          item.appendChild(label);
          // Wire the click.
          item.addEventListener("click", () => {
            // Close the popover.
            window.Floatam.Menus.Close();
            // Open the app.
            window.Floatam.OpenApp(appDef.Id);
          });
          // Attach the item.
          grid.appendChild(item);
        });
        // Attach the grid.
        panel.appendChild(grid);
        // Wire the same arrow-key navigation as the per-app fans.
        WireFanGridKeyboard(panel);
      }, "Above");
    }, "Open the all-apps menu");
    // Attach the logo orb.
    dockRoot.appendChild(logoOrb);

    // Build a subtle divider.
    const divider = document.createElement("div");
    // Mark it.
    divider.className = "DockDivider";
    // Attach it.
    dockRoot.appendChild(divider);

    // The orb row container: the app orbs render inside it (and re-render whenever the dock
    // customization changes — reorder, hide, custom orbs).
    const orbRow = document.createElement("div");
    // Mark it.
    orbRow.className = "DockOrbRow";
    // Attach it.
    dockRoot.appendChild(orbRow);

    // Read the dock customization block (order, hidden orbs, custom orbs), merged over defaults.
    function ReadDockConfig() {
      // The stored block.
      const stored = window.Floatam.Storage.Get("DockConfig", null) || {};
      // Compose the normalized config.
      return {
        // The explicit orb order (unknown ids fall back to registration order).
        Order: Array.isArray(stored.Order) ? stored.Order : [],
        // The hidden app ids.
        Hidden: Array.isArray(stored.Hidden) ? stored.Hidden : [],
        // The custom orbs.
        Custom: Array.isArray(stored.Custom) ? stored.Custom : []
      };
    }

    // Persist the dock customization block.
    function PersistDockConfig(config) {
      // Write it.
      window.Floatam.Storage.Set("DockConfig", config);
    }

    // ---- The dock profiles (save, load, share) -----------------------------------------------
    // A profile captures the whole dock customization (the orb order, the hidden orbs, the
    // custom orbs) under a name; profiles export as shareable JSON and import back.

    // Read the saved profiles list.
    function ReadProfiles() {
      // The stored list.
      const stored = window.Floatam.Storage.Get("DockProfiles", []);
      // Validate the shape (a list of {Name, Config}).
      return Array.isArray(stored) ? stored.filter((entry) => entry && entry.Name && entry.Config) : [];
    }

    // Persist the profiles list.
    function PersistProfiles(profiles) {
      // Write it.
      window.Floatam.Storage.Set("DockProfiles", profiles);
    }

    // Save the CURRENT dock customization as a named profile (an existing name overwrites).
    Dock.SaveCurrentProfile = function (profileName) {
      // Guard the name.
      const safeName = (profileName || "").trim();
      // Refuse empties.
      if (!safeName) {
        // Explain.
        window.Floatam.Toasts.Show("Profile name is empty", "Error", "Give the profile a name like Work or Minimal");
        // Refuse.
        return false;
      }
      // The current config.
      const currentConfig = ReadDockConfig();
      // The existing profiles.
      const profiles = ReadProfiles();
      // The overwrite index.
      const existingIndex = profiles.findIndex((entry) => entry.Name === safeName);
      // The profile entry.
      const entry = { Name: safeName, Config: currentConfig };
      // Insert or replace.
      if (existingIndex === -1) {
        // Append.
        profiles.push(entry);
      } else {
        // Replace.
        profiles[existingIndex] = entry;
      }
      // Persist.
      PersistProfiles(profiles);
      // Confirm.
      window.Floatam.Toasts.Show("Dock profile saved", "Success", safeName + " (" + (currentConfig.Order.length + currentConfig.Custom.length) + " orbs arranged)");
      // Report.
      return true;
    };

    // Load a named profile into the dock (rebuilds the orb row).
    Dock.LoadProfile = function (profileName) {
      // The profiles.
      const profiles = ReadProfiles();
      // Find it.
      const entry = profiles.find((profile) => profile.Name === profileName);
      // Refuse an unknown name honestly.
      if (!entry) {
        // Explain.
        window.Floatam.Toasts.Show("Profile not found", "Error", profileName + " is not one of the saved dock profiles");
        // Refuse.
        return false;
      }
      // Apply the config.
      PersistDockConfig(entry.Config);
      // Rebuild the orb row from the new config.
      RebuildAppOrbs();
      // Confirm.
      window.Floatam.Toasts.Show("Dock profile loaded", "Success", profileName);
      // Report.
      return true;
    };

    // Delete a named profile.
    Dock.DeleteProfile = function (profileName) {
      // The profiles.
      const profiles = ReadProfiles();
      // The index.
      const index = profiles.findIndex((profile) => profile.Name === profileName);
      // Refuse an unknown name.
      if (index === -1) {
        // Done.
        return false;
      }
      // Remove it.
      profiles.splice(index, 1);
      // Persist.
      PersistProfiles(profiles);
      // Confirm.
      window.Floatam.Toasts.Show("Dock profile deleted", "Info", profileName);
      // Report.
      return true;
    };

    // List the saved profile names.
    Dock.ListProfiles = function () {
      // The names.
      return ReadProfiles().map((entry) => entry.Name);
    };

    // Export one profile as a shareable JSON download (the file carries a type marker so an
    // import can validate it).
    Dock.ExportProfile = function (profileName) {
      // The profiles.
      const profiles = ReadProfiles();
      // Find it.
      const entry = profiles.find((profile) => profile.Name === profileName);
      // Refuse an unknown name.
      if (!entry) {
        // Explain.
        window.Floatam.Toasts.Show("Profile not found", "Error", profileName);
        // Refuse.
        return;
      }
      // The shareable payload.
      const payload = { Type: "FloatamDockProfile", Name: entry.Name, Config: entry.Config };
      // Download it.
      window.Floatam.Utils.DownloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }), "FloatamDockProfile-" + entry.Name.replace(/[^A-Za-z0-9_-]+/g, "_") + ".json");
      // Confirm.
      window.Floatam.Toasts.Show("Profile exported", "Success", "Share the JSON file - the receiver imports it through the dock menu");
    };

    // Import a profile from a picked JSON file (validates the type marker honestly).
    Dock.ImportProfile = async function () {
      // Pick the file.
      const picked = await window.Floatam.FileBridge.PickFiles("application/json,.json", false);
      // A cancel settles quietly.
      if (picked.length === 0) {
        // Done.
        return;
      }
      // Guard the parse.
      try {
        // Read it.
        const text = await window.Floatam.Utils.ReadAsText(picked[0]);
        // Parse it.
        const payload = JSON.parse(text);
        // Validate the marker and the shape.
        if (!payload || payload.Type !== "FloatamDockProfile" || !payload.Name || !payload.Config) {
          // Refuse.
          window.Floatam.Toasts.Show("Not a dock profile", "Error", "The file is missing the Floatam dock profile marker");
          // Done.
          return;
        }
        // Adopt it as a saved profile.
        const profiles = ReadProfiles();
        // The overwrite index.
        const existingIndex = profiles.findIndex((entry) => entry.Name === payload.Name);
        // Insert or replace.
        if (existingIndex === -1) {
          // Append.
          profiles.push({ Name: payload.Name, Config: payload.Config });
        } else {
          // Replace.
          profiles[existingIndex] = { Name: payload.Name, Config: payload.Config };
        }
        // Persist.
        PersistProfiles(profiles);
        // Confirm.
        window.Floatam.Toasts.Show("Profile imported", "Success", payload.Name + " - load it from the dock menu");
      } catch (importError) {
        // The honest failure.
        window.Floatam.Toasts.Show("Import failed", "Error", String(importError.message || importError));
      }
    };

    // The profiles popover (opened from the dock context menu).
    function OpenProfilesPopover(anchorElement) {
      // Open the anchored popover.
      window.Floatam.Menus.OpenPopover(anchorElement, (panel) => {
        // Mark the panel.
        panel.classList.add("DockFan");
        // The header.
        const header = document.createElement("div");
        // Mark it.
        header.className = "DockFanHeader";
        // The icon.
        header.appendChild(window.Floatam.Icons.Get("Layers", 15));
        // The text.
        header.appendChild(document.createTextNode("Dock profiles"));
        // Attach it.
        panel.appendChild(header);
        // The save row.
        const saveRow = document.createElement("div");
        // Mark it.
        saveRow.className = "DockFanSaveRow";
        // The name input.
        const nameInput = document.createElement("input");
        // Mark it.
        nameInput.className = "FindInput";
        // Configure it.
        nameInput.type = "text";
        // The placeholder.
        nameInput.placeholder = "Profile name…";
        // Label it.
        nameInput.setAttribute("aria-label", "Dock profile name");
        // Attach it.
        saveRow.appendChild(nameInput);
        // The save button.
        const saveButton = document.createElement("button");
        // Mark it.
        saveButton.className = "MiniButton";
        // The type.
        saveButton.type = "button";
        // The label.
        saveButton.textContent = "Save current";
        // Wire it.
        saveButton.addEventListener("click", () => {
          // Save.
          if (Dock.SaveCurrentProfile(nameInput.value)) {
            // Close and reopen to refresh the list.
            window.Floatam.Menus.Close();
          }
        });
        // Attach it.
        saveRow.appendChild(saveButton);
        // The import button.
        const importButton = document.createElement("button");
        // Mark it.
        importButton.className = "MiniButton";
        // The type.
        importButton.type = "button";
        // The label.
        importButton.textContent = "Import…";
        // Wire it.
        importButton.addEventListener("click", () => {
          // Import.
          Dock.ImportProfile();
          // Close.
          window.Floatam.Menus.Close();
        });
        // Attach it.
        saveRow.appendChild(importButton);
        // Attach the row.
        panel.appendChild(saveRow);
        // The saved-profiles grid.
        const grid = document.createElement("div");
        // Mark it.
        grid.className = "DockFanGrid";
        // The profiles list.
        const profiles = ReadProfiles();
        // The empty state.
        if (profiles.length === 0) {
          // The note.
          const emptyNote = document.createElement("div");
          // The text.
          emptyNote.textContent = "No saved profiles yet.";
          // Attach it.
          panel.appendChild(emptyNote);
        }
        // One entry per profile.
        profiles.forEach((entry) => {
          // The item button.
          const item = document.createElement("button");
          // Mark it.
          item.className = "DockFanItem";
          // The type.
          item.type = "button";
          // The label.
          item.textContent = entry.Name;
          // Label it fully.
          item.setAttribute("aria-label", "Load dock profile " + entry.Name);
          // Wire the load.
          item.addEventListener("click", () => {
            // Load it.
            Dock.LoadProfile(entry.Name);
            // Close.
            window.Floatam.Menus.Close();
          });
          // Attach it.
          grid.appendChild(item);
          // The per-profile actions row (export + delete).
          const actionsRow = document.createElement("div");
          // Mark it.
          actionsRow.className = "DockFanItemActions";
          // The export button.
          const exportButton = document.createElement("button");
          // Mark it.
          exportButton.className = "MiniButton";
          // The type.
          exportButton.type = "button";
          // The label.
          exportButton.textContent = "Export";
          // Wire it.
          exportButton.addEventListener("click", (event) => {
            // Stop the fan-item click.
            event.stopPropagation();
            // Export.
            Dock.ExportProfile(entry.Name);
          });
          // Attach it.
          actionsRow.appendChild(exportButton);
          // The delete button.
          const deleteButton = document.createElement("button");
          // Mark it.
          deleteButton.className = "MiniButton";
          // The type.
          deleteButton.type = "button";
          // The label.
          deleteButton.textContent = "Delete";
          // Wire it.
          deleteButton.addEventListener("click", (event) => {
            // Stop the fan-item click.
            event.stopPropagation();
            // Delete.
            Dock.DeleteProfile(entry.Name);
            // Refresh the popover.
            window.Floatam.Menus.Close();
          });
          // Attach it.
          actionsRow.appendChild(deleteButton);
          // Attach the row.
          grid.appendChild(actionsRow);
        });
        // Attach the grid.
        panel.appendChild(grid);
      }, "Above");
    }

    // The resolved orb sequence: registered apps (in the configured order, minus hidden) plus the
    // custom orbs, in their stored positions after the app orbs.
    function ResolvedOrbSequence() {
      // Read the config.
      const config = ReadDockConfig();
      // The registered apps that carry tools.
      const registered = window.Floatam.ListApps().filter((appDef) => appDef.Tools && appDef.Tools.length > 0);
      // Sort by the configured order (unknown/absent ids keep registration order at the front).
      const ordered = registered.slice().sort((a, b) => {
        // The configured positions (missing = -1 keeps registration order first).
        const posA = config.Order.indexOf(a.Id);
        // The other position.
        const posB = config.Order.indexOf(b.Id);
        // Compare (both -1 stays stable).
        return (posA === -1 ? 999 : posA) - (posB === -1 ? 999 : posB);
      });
      // Drop the hidden ones.
      const visible = ordered.filter((appDef) => config.Hidden.indexOf(appDef.Id) === -1);
      // Compose the orb definitions: the visible apps, then the custom orbs.
      return visible.map((appDef) => ({ Kind: "App", App: appDef })).concat(config.Custom.map((customDef) => ({ Kind: "Custom", Custom: customDef })));
    }

    // Resolve the tool definitions behind a custom orb entry (stale references drop out honestly).
    function ResolveCustomTools(customDef) {
      // Map every reference to its live tool definition.
      return (customDef.Tools || []).map((ref) => {
        // Look the app up.
        const appDef = window.Floatam.GetApp(ref.App);
        // Resolve the tool.
        const toolDef = appDef && (appDef.Tools || []).find((tool) => tool.Id === ref.Tool);
        // Hand back the pair only when both ends are live.
        return (appDef && toolDef) ? { App: appDef, Tool: toolDef } : null;
      }).filter(Boolean);
    }

    // Rebuild the app orb row from the customization config.
    function RebuildAppOrbs() {
      // Clear the row.
      orbRow.textContent = "";
      // Render every resolved orb.
      ResolvedOrbSequence().forEach((entry) => {
        // The custom orb path.
        if (entry.Kind === "Custom") {
          // Resolve its tools.
          const tools = ResolveCustomTools(entry.Custom);
          // Build the custom orb (a fan of its tools; a click opens the first tool's app).
          const customOrb = BuildOrb(entry.Custom.Icon || "Zap", entry.Custom.Label + " (custom orb)", () => {
            // Open the first tool's app when present.
            if (tools.length > 0) {
              // Open it.
              window.Floatam.OpenApp(tools[0].App.Id);
            } else {
              // Explain the empty orb honestly.
              window.Floatam.Toasts.Show("This custom orb is empty", "Info", "Right-click the dock and choose Customize Dock to add tools to it");
            }
          });
          // Wire the hover fan when it has tools.
          if (tools.length > 0) {
            // Open the fan of its tools on hover.
            let customTimer = null;
            // Arm the delayed open.
            customOrb.addEventListener("pointerenter", () => {
              // Schedule it.
              customTimer = setTimeout(() => {
                // Open the popover fan.
                window.Floatam.Menus.OpenPopover(customOrb, (panel) => {
                  // Mark the panel as a fan.
                  panel.classList.add("DockFan");
                  // Build the grid.
                  const fanGrid = document.createElement("div");
                  // Mark it.
                  fanGrid.className = "DockFanGrid";
                  // One item per tool.
                  tools.forEach((pair, index) => {
                    // Build the item.
                    const item = document.createElement("button");
                    // Mark it.
                    item.className = "DockFanItem";
                    // Set the type.
                    item.type = "button";
                    // Stagger the cascade.
                    item.style.animationDelay = Math.min(index * 24, 260) + "ms";
                    // Attach the tooltip.
                    window.Floatam.Utils.AttachTooltip(item, pair.Tool.Description || pair.Tool.Label);
                    // The icon slot.
                    const iconSlot = document.createElement("span");
                    // Mark it.
                    iconSlot.className = "DockFanIcon";
                    // Insert the icon.
                    iconSlot.appendChild(window.Floatam.Icons.Get(pair.Tool.Icon, 17));
                    // Attach it.
                    item.appendChild(iconSlot);
                    // The label.
                    const itemLabel = document.createElement("span");
                    // Mark it.
                    itemLabel.className = "DockFanLabel";
                    // Set the text (the tool plus its app).
                    itemLabel.textContent = pair.Tool.Label;
                    // Attach it.
                    item.appendChild(itemLabel);
                    // Wire the deep link.
                    item.addEventListener("click", () => {
                      // Close the fan.
                      window.Floatam.Menus.Close();
                      // Deep-link.
                      window.Floatam.OpenTool(pair.App.Id, pair.Tool.Id);
                    });
                    // Attach the item.
                    fanGrid.appendChild(item);
                  });
                  // Attach the grid.
                  panel.appendChild(fanGrid);
                  // Wire the same arrow-key navigation as the per-app fans.
                  WireFanGridKeyboard(panel);
                }, "Above");
              }, HoverDelayMs);
            });
            // Disarm on early leave.
            customOrb.addEventListener("pointerleave", () => {
              // Clear the timer.
              clearTimeout(customTimer);
            });
          }
          // The custom orb context menu: remove it.
          window.Floatam.Menus.AttachContextMenu(customOrb, () => [
            // Remove the custom orb.
            { Label: "Remove Custom Orb", Icon: "Trash", Danger: true, Action: () => {
              // Read the config.
              const config = ReadDockConfig();
              // Drop the orb by id.
              config.Custom = config.Custom.filter((customDef) => customDef.Id !== entry.Custom.Id);
              // Persist.
              PersistDockConfig(config);
              // Rebuild.
              RebuildAppOrbs();
              // Confirm.
              window.Floatam.Toasts.Show("Custom orb removed", "Success");
            } }
          ]);
          // Attach the custom orb.
          orbRow.appendChild(customOrb);
          // Done with this entry.
          return;
        }
        // The registered-app path: a click opens the app, a hover fans its tools.
        const orb = BuildOrb(entry.App.Icon, entry.App.Title, () => window.Floatam.OpenApp(entry.App.Id));
        // Wire the hover fan.
        WireFan(orb, entry.App);
        // The per-orb context menu: move left/right, hide, and its tools.
        window.Floatam.Menus.AttachContextMenu(orb, () => {
          // The menu items.
          const items = [
            // Move the orb one slot left.
            { Label: "Move Orb Left", Icon: "ChevronRight", Action: () => MoveOrb(entry.App.Id, -1) },
            // Move it right.
            { Label: "Move Orb Right", Icon: "ChevronRight", Action: () => MoveOrb(entry.App.Id, 1) },
            // Hide the orb from the dock.
            { Label: "Hide This Orb", Icon: "Close", Action: () => HideOrb(entry.App.Id) },
            // A separator.
            { Kind: "Separator" }
          ];
          // Append the app's tools as deep links.
          entry.App.Tools.forEach((toolDef) => {
            // Add the tool entry.
            items.push({ Label: toolDef.Label, Icon: toolDef.Icon, Action: () => window.Floatam.OpenTool(entry.App.Id, toolDef.Id) });
          });
          // Hand the items back.
          return items;
        });
        // Attach the orb.
        orbRow.appendChild(orb);
      });
    }

    // Move one app orb a step in the configured order.
    function MoveOrb(appId, step) {
      // Read the config.
      const config = ReadDockConfig();
      // The registered ids in dock order.
      const registeredIds = window.Floatam.ListApps().filter((appDef) => appDef.Tools && appDef.Tools.length > 0).map((appDef) => appDef.Id);
      // Start from the current effective order.
      const order = (function ReconcileOrder() { const known = new Set(registeredIds); const kept = (config.Order || []).filter((id) => known.has(id)); const keptSet = new Set(kept); registeredIds.forEach((id) => { if (!keptSet.has(id)) { kept.push(id); } }); return kept; })();
      // The current position.
      const from = order.indexOf(appId);
      // Nothing to do when absent.
      if (from === -1) {
        // Bail.
        return;
      }
      // The target position (clamped into the list).
      const to = window.Floatam.Utils.Clamp(from + step, 0, order.length - 1);
      // Remove the id.
      order.splice(from, 1);
      // Reinsert at the target.
      order.splice(to, 0, appId);
      // Store the new order.
      config.Order = order;
      // Persist.
      PersistDockConfig(config);
      // Rebuild.
      RebuildAppOrbs();
    }

    // Hide one app orb.
    function HideOrb(appId) {
      // Read the config.
      const config = ReadDockConfig();
      // Add the id when not already hidden.
      if (config.Hidden.indexOf(appId) === -1) {
        // Hide it.
        config.Hidden.push(appId);
      }
      // Persist.
      PersistDockConfig(config);
      // Rebuild.
      RebuildAppOrbs();
      // Confirm.
      window.Floatam.Toasts.Show("Orb hidden", "Success", "Right-click the dock → Customize Dock to bring it back");
    }

    // Open the dock customization popover (reorder, hide/restore, new custom orb, reset).
    function OpenCustomizePopover() {
      // Open the anchored popover.
      window.Floatam.Menus.OpenPopover(dockRoot, (panel) => {
        // Mark the panel.
        panel.classList.add("DockFan DockCustomize");
        // The title.
        const title = document.createElement("div");
        // Mark it.
        title.className = "DockFanHeader";
        // Set the text.
        title.appendChild(document.createTextNode("Customize the dock"));
        // Attach it.
        panel.appendChild(title);
        // Read the live config.
        const config = ReadDockConfig();
        // The registered ids.
        const registeredIds = window.Floatam.ListApps().filter((appDef) => appDef.Tools && appDef.Tools.length > 0).map((appDef) => appDef.Id);
        // The effective order.
        const order = config.Order.length === registeredIds.length ? config.Order : registeredIds;
        // One row per app orb.
        order.forEach((appId) => {
          // Look the app up.
          const appDef = window.Floatam.GetApp(appId);
          // Skip unknown ids.
          if (!appDef) {
            // Skip.
            return;
          }
          // The hidden state.
          const hidden = config.Hidden.indexOf(appId) !== -1;
          // Build the row.
          const row = document.createElement("div");
          // Mark it.
          row.className = "DockCustomizeRow";
          // The label.
          const rowLabel = document.createElement("span");
          // Set it.
          rowLabel.textContent = appDef.Title;
          // Attach it.
          row.appendChild(rowLabel);
          // The move-left button.
          const leftButton = document.createElement("button");
          // Mark it.
          leftButton.className = "MiniButton";
          // Set the type.
          leftButton.type = "button";
          // Label it.
          leftButton.setAttribute("aria-label", "Move " + appDef.Title + " left");
          // Set the text.
          leftButton.textContent = "←";
          // Wire it.
          leftButton.addEventListener("click", () => { MoveOrb(appId, -1); OpenCustomizePopover(); });
          // Attach it.
          row.appendChild(leftButton);
          // The move-right button.
          const rightButton = document.createElement("button");
          // Mark it.
          rightButton.className = "MiniButton";
          // Set the type.
          rightButton.type = "button";
          // Label it.
          rightButton.setAttribute("aria-label", "Move " + appDef.Title + " right");
          // Set the text.
          rightButton.textContent = "→";
          // Wire it.
          rightButton.addEventListener("click", () => { MoveOrb(appId, 1); OpenCustomizePopover(); });
          // Attach it.
          row.appendChild(rightButton);
          // The show/hide toggle.
          const visibilityButton = document.createElement("button");
          // Mark it.
          visibilityButton.className = "MiniButton" + (hidden ? "" : " MiniButtonActive");
          // Set the type.
          visibilityButton.type = "button";
          // Label it.
          visibilityButton.setAttribute("aria-label", (hidden ? "Show " : "Hide ") + appDef.Title + " on the dock");
          // Set the text.
          visibilityButton.textContent = hidden ? "Show" : "Hide";
          // Wire the toggle.
          visibilityButton.addEventListener("click", () => {
            // Read the fresh config.
            const fresh = ReadDockConfig();
            // Branch on the current state.
            if (hidden) {
              // Unhide it.
              fresh.Hidden = fresh.Hidden.filter((id) => id !== appId);
            } else {
              // Hide it.
              fresh.Hidden.push(appId);
            }
            // Persist.
            PersistDockConfig(fresh);
            // Rebuild the dock.
            RebuildAppOrbs();
            // Reopen the editor with fresh state.
            OpenCustomizePopover();
          });
          // Attach it.
          row.appendChild(visibilityButton);
          // Attach the row.
          panel.appendChild(row);
        });
        // A separator before the custom-orb builder.
        const separator = document.createElement("div");
        // Mark it.
        separator.className = "DockDivider";
        // Attach it.
        panel.appendChild(separator);
        // The custom-orb builder title.
        const builderTitle = document.createElement("div");
        // Mark it.
        builderTitle.className = "DockFanHeader";
        // Set the text.
        builderTitle.appendChild(document.createTextNode("New custom orb"));
        // Attach it.
        panel.appendChild(builderTitle);
        // The name input.
        const nameInput = document.createElement("input");
        // Mark it.
        nameInput.className = "SettingsSearch";
        // Configure it.
        nameInput.type = "text";
        // The placeholder.
        nameInput.placeholder = "Orb name (e.g. Daily drivers)";
        // Label it.
        nameInput.setAttribute("aria-label", "Custom orb name");
        // Attach it.
        panel.appendChild(nameInput);
        // The icon selector.
        const iconSelect = document.createElement("select");
        // Mark it.
        iconSelect.className = "SettingSelect";
        // Label it.
        iconSelect.setAttribute("aria-label", "Custom orb icon");
        // The icon choices.
        ["Zap", "Star", "Folder", "Archive", "Type", "Code", "Image", "Terminal", "Package", "Layers"].forEach((iconName) => {
          // Build the option.
          const option = document.createElement("option");
          // The value.
          option.value = iconName;
          // The label.
          option.textContent = iconName;
          // Attach it.
          iconSelect.appendChild(option);
        });
        // Attach the selector.
        panel.appendChild(iconSelect);
        // The tool checklist (scrollable).
        const toolList = document.createElement("div");
        // Mark it.
        toolList.className = "DockCustomizeTools";
        // Every app's tools as checkboxes.
        window.Floatam.ListApps().forEach((appDef) => {
          // Only apps with tools.
          if (!appDef.Tools || appDef.Tools.length === 0) {
            // Skip.
            return;
          }
          // One checkbox per tool.
          appDef.Tools.forEach((toolDef) => {
            // The label wrapper.
            const toolLabel = document.createElement("label");
            // Mark it.
            toolLabel.className = "DockCustomizeTool";
            // The checkbox.
            const checkbox = document.createElement("input");
            // Set the type.
            checkbox.type = "checkbox";
            // Identify the reference.
            checkbox.dataset.appId = appDef.Id;
            // The tool id.
            checkbox.dataset.toolId = toolDef.Id;
            // Attach the checkbox.
            toolLabel.appendChild(checkbox);
            // The text.
            toolLabel.appendChild(document.createTextNode(appDef.Title + " — " + toolDef.Label));
            // Attach the label.
            toolList.appendChild(toolLabel);
          });
        });
        // Attach the tool list.
        panel.appendChild(toolList);
        // The create button.
        const createButton = document.createElement("button");
        // Mark it.
        createButton.className = "ActionButton ActionButtonPrimary";
        // Set the type.
        createButton.type = "button";
        // Set the label.
        createButton.textContent = "Create Orb";
        // Wire the creation.
        createButton.addEventListener("click", () => {
          // The chosen name (fallback to a generic one).
          const orbName = nameInput.value.trim() || "My tools";
          // Collect the checked tools.
          const refs = Array.from(toolList.querySelectorAll("input:checked")).map((checkbox) => ({ App: checkbox.dataset.appId, Tool: checkbox.dataset.toolId }));
          // Guard an empty selection honestly.
          if (refs.length === 0) {
            // Explain.
            window.Floatam.Toasts.Show("Pick at least one tool", "Error", "A custom orb needs tools to fan out");
            // Done.
            return;
          }
          // Read the config.
          const fresh = ReadDockConfig();
          // Append the custom orb.
          fresh.Custom.push({ Id: "Custom" + window.Floatam.Utils.Uid(), Label: orbName, Icon: iconSelect.value, Tools: refs });
          // Persist.
          PersistDockConfig(fresh);
          // Rebuild the dock.
          RebuildAppOrbs();
          // Close the popover.
          window.Floatam.Menus.Close();
          // Confirm.
          window.Floatam.Toasts.Show("Custom orb created", "Success", orbName + " sits at the end of the dock");
        });
        // Attach the create button.
        panel.appendChild(createButton);
        // The reset row (only when any customization exists).
        if (config.Order.length > 0 || config.Hidden.length > 0 || config.Custom.length > 0) {
          // The reset button.
          const resetButton = document.createElement("button");
          // Mark it.
          resetButton.className = "ActionButton ActionButtonDanger";
          // Set the type.
          resetButton.type = "button";
          // Set the label.
          resetButton.textContent = "Reset Customization";
          // Wire the reset.
          resetButton.addEventListener("click", () => {
            // Erase the block.
            window.Floatam.Storage.Remove("DockConfig");
            // Rebuild.
            RebuildAppOrbs();
            // Close.
            window.Floatam.Menus.Close();
            // Confirm.
            window.Floatam.Toasts.Show("Dock reset", "Success", "The default orb order is back");
          });
          // Attach it.
          panel.appendChild(resetButton);
        }
      }, "Above");
    }

    // Render the initial orb row.
    RebuildAppOrbs();

    // Build the chips lane for minimized windows.
    const chipsLane = BuildChipsLane();
    // Attach it.
    dockRoot.appendChild(chipsLane);

    // Build the trailing divider.
    const trailingDivider = document.createElement("div");
    // Mark it.
    trailingDivider.className = "DockDivider";
    // Attach it.
    dockRoot.appendChild(trailingDivider);

    // Build the palette button.
    const paletteOrb = BuildOrb("Command", "Command palette (Ctrl+K)", () => window.Floatam.Palette.Open());
    // Attach it.
    dockRoot.appendChild(paletteOrb);

    // Build the settings button.
    const settingsOrb = BuildOrb("Settings", "Settings (Ctrl+,)", () => window.Floatam.Settings.Open());
    // Attach it.
    dockRoot.appendChild(settingsOrb);

    // Build the theme quick-toggle.
    const themeOrb = BuildOrb("Moon", "Toggle light / dark theme", () => {
      // Run the toggle.
      const newTheme = window.Floatam.ThemeEngine.ToggleLightDark();
      // Announce it.
      window.Floatam.Toasts.Show("Theme switched", "Success", newTheme);
    });
    // Attach it.
    dockRoot.appendChild(themeOrb);

    // Wire the dock drag. The grip is THE handle (the remodeled affordance): a press that lands on
    // the grip, a divider, the chips lane or the dock's own empty padding moves the dock; presses on
    // orbs and chips stay clicks, so the launcher never "messes" under a casual click again.
    // Pointer capture keeps the drag alive through fast moves; pointercancel and window blur end it
    // cleanly; positions are coalesced into animation frames so the dock never stutters behind the pointer.
    function StartDockDrag(event) {
      // Only the primary button drags.
      if (event.button !== 0) {
        // Ignore.
        return;
      }
      // Real controls keep their normal behavior (clicks, never drags).
      if (event.target.closest("button")) {
        // Let the control handle the press.
        return;
      }
      // Only the remodeled drag affordances start a move: the grip itself, the dividers, the chips
      // lane and the dock's empty padding row — a press near the orbs never teleports the dock.
      const onHandle = (event.target === dockRoot) || Boolean(event.target.closest(".DockGrip, .DockDivider, .DockChipsLane"));
      // Presses anywhere else on the toolbar (the orb row's inner spacing) are plain clicks.
      if (!onHandle) {
        // Not a drag.
        return;
      }
      // Close any open fan so it never lingers above a moving dock.
      window.Floatam.Menus.Close();
      // Remember the pointer origin.
      const originX = event.clientX;
      // The vertical origin.
      const originY = event.clientY;
      // The dock origin — with the all-pixel anchoring model the layout box IS the visual box, so
      // offsetLeft/offsetTop describe exactly where the user grabbed the dock (the old
      // transform-anchored default made these numbers describe a phantom half-off box).
      const startLeft = dockRoot.offsetLeft;
      // The dock top.
      const startTop = dockRoot.offsetTop;
      // The latest proposed position (applied on the next frame).
      let pendingLeft = startLeft;
      // The pending top.
      let pendingTop = startTop;
      // The scheduled frame handle.
      let frameId = null;
      // Mark the dragging state (CSS stills the orbs and the blur while moving).
      dockRoot.classList.add("DockDragging");
      // Capture the pointer on the dock root so every move retargets here.
      dockRoot.setPointerCapture(event.pointerId);
      // Apply the pending position on the next animation frame.
      function ApplyPending() {
        // Reset the handle.
        frameId = null;
        // Apply the left.
        dockRoot.style.left = pendingLeft + "px";
        // Apply the top.
        dockRoot.style.top = pendingTop + "px";
      }
      // Track whether the pointer actually moved the dock.
      let dragMoved = false;
      // Handle moves.
      const onMove = (moveEvent) => {
        // Mark real movement only past a 2px slop, so the micro-jitter of a plain click never counts as a drag.
        if (Math.abs(moveEvent.clientX - originX) > 2 || Math.abs(moveEvent.clientY - originY) > 2) {
          // This is a real drag.
          dragMoved = true;
        }
        // Read the live clamp bounds.
        const bounds = LayerBounds();
        // Compute the next position clamped into the layer.
        pendingLeft = window.Floatam.Utils.Clamp(startLeft + (moveEvent.clientX - originX), 8, Math.max(8, bounds.Width - dockRoot.offsetWidth - 8));
        // The clamped top.
        pendingTop = window.Floatam.Utils.Clamp(startTop + (moveEvent.clientY - originY), 8, Math.max(8, bounds.Height - dockRoot.offsetHeight - 8));
        // Coalesce the write into a frame.
        if (frameId === null) {
          // Schedule it.
          frameId = requestAnimationFrame(ApplyPending);
        }
      };
      // Finish the drag.
      function FinishDrag() {
        // Release the listeners.
        dockRoot.removeEventListener("pointermove", onMove);
        // Remove the up listener.
        dockRoot.removeEventListener("pointerup", FinishDrag);
        // Remove the cancel listener.
        dockRoot.removeEventListener("pointercancel", FinishDrag);
        // Remove the armed blur listener too (a stale one fired on every later Alt+Tab).
        window.removeEventListener("blur", onBlur);
        // Drop the dragging class.
        dockRoot.classList.remove("DockDragging");
        // Drop any unapplied frame.
        if (frameId !== null) {
          // Cancel it.
          cancelAnimationFrame(frameId);
          // Apply the final position synchronously.
          ApplyPending();
        }
        // A press that never passed the 2px slop is a click, not a drag: nothing was moved, so
        // nothing is pinned and nothing is persisted (the dock keeps its default spot or its
        // explicit spot exactly where it was).
        if (!dragMoved) {
          // Nothing to persist.
          return;
        }
        // A real move leaves the responsive default forever: the dock is explicit from here on.
        dockRoot.dataset.anchored = "explicit";
        // Persist the final position.
        PersistDockPosition(dockRoot.offsetLeft, dockRoot.offsetTop);
      }
      // Attach the move listener.
      dockRoot.addEventListener("pointermove", onMove);
      // Attach the up listener.
      dockRoot.addEventListener("pointerup", FinishDrag);
      // A canceled pointer (touch takeover, OS gestures) ends the drag just like a release.
      dockRoot.addEventListener("pointercancel", FinishDrag);
      // The window losing focus (Alt+Tab) must never strand a half-finished drag. The listener is
      // removed on every exit path so a LATER, unrelated blur never re-runs the drag teardown.
      const onBlur = () => FinishDrag();
      // Arm it.
      window.addEventListener("blur", onBlur, { once: true });
    }
    // The dock's drag handle set (grip, dividers, chips lane, empty padding) starts the move.
    dockRoot.addEventListener("pointerdown", StartDockDrag);
    // Double-clicking the grip returns the dock to its default bottom-center spot.
    grip.addEventListener("dblclick", () => {
      // Forget the saved spot.
      window.Floatam.Storage.Remove("DockPosition");
      // Clear the explicit anchoring marker.
      delete dockRoot.dataset.anchored;
      // Re-apply the default placement (it computes the fresh bottom-center pixels).
      ApplySavedPosition();
      // Confirm.
      window.Floatam.Toasts.Show("Dock repositioned", "Info", "Back to the bottom-center default");
    });
    // Keyboard users can nudge the dock with the arrow keys from the grip (Shift+Arrow nudges by 40px).
    grip.addEventListener("keydown", (event) => {
      // Only the arrows matter.
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
        // Skip the rest.
        return;
      }
      // Stop the default scroll.
      event.preventDefault();
      // The step width.
      const step = event.shiftKey ? 40 : 10;
      // Read the live bounds.
      const bounds = LayerBounds();
      // Resolve the direction.
      const deltaLeft = event.key === "ArrowLeft" ? -step : (event.key === "ArrowRight" ? step : 0);
      // The vertical delta.
      const deltaTop = event.key === "ArrowUp" ? -step : (event.key === "ArrowDown" ? step : 0);
      // Apply the clamped nudge (the all-pixel anchor keeps offsetLeft honest — no pinning pass).
      dockRoot.style.left = window.Floatam.Utils.Clamp(dockRoot.offsetLeft + deltaLeft, 8, Math.max(8, bounds.Width - dockRoot.offsetWidth - 8)) + "px";
      // The clamped top.
      dockRoot.style.top = window.Floatam.Utils.Clamp(dockRoot.offsetTop + deltaTop, 8, Math.max(8, bounds.Height - dockRoot.offsetHeight - 8)) + "px";
      // The dock is explicit from the first nudge on.
      dockRoot.dataset.anchored = "explicit";
      // Persist the nudge.
      PersistDockPosition(dockRoot.offsetLeft, dockRoot.offsetTop);
    });

    // The dock context menu (right-click anywhere on the toolbar).
    window.Floatam.Menus.AttachContextMenu(dockRoot, () => [
      // The all-apps overview.
      { Label: "All Apps", Icon: "AppGrid", Action: () => logoOrb.click() },
      // The palette.
      { Label: "Command Palette", Icon: "Command", Shortcut: "Ctrl+K", Action: () => window.Floatam.Palette.Open() },
      // A separator.
      { Kind: "Separator" },
      // The dock customization editor (reorder, hide, custom orbs).
      { Label: "Customize Dock…", Icon: "Edit", Action: () => OpenCustomizePopover() },
      // The dock profiles (save, load, share, import).
      { Label: "Dock Profiles…", Icon: "Layers", Action: () => OpenProfilesPopover(dockRoot) },
      // The auto-hide toggle (reflected live from the stored setting).
      { Kind: "Check", Label: "Auto-Hide Dock", Icon: "Collapse", Checked: AutoHideEnabled(), Action: () => {
        // Flip the stored switch.
        SetAutoHide(!AutoHideEnabled());
        // Confirm the new state.
        window.Floatam.Toasts.Show(AutoHideEnabled() ? "Dock auto-hide on" : "Dock auto-hide off", "Success", AutoHideEnabled() ? "The dock tucks away when the pointer leaves it" : "The dock stays put");
      } },
      // A separator.
      { Kind: "Separator" },
      // The appearance toggle.
      { Label: "Toggle Light / Dark", Icon: "Sun", Action: () => window.Floatam.ThemeEngine.ToggleLightDark() },
      // The settings dialog.
      { Label: "Settings", Icon: "Settings", Shortcut: "Ctrl+,", Action: () => window.Floatam.Settings.Open() },
      // A separator.
      { Kind: "Separator" },
      // Return the dock to its default bottom-center spot.
      { Label: "Reset Dock Position", Icon: "Refresh", Action: () => {
        // Forget the saved spot.
        window.Floatam.Storage.Remove("DockPosition");
        // Clear the explicit anchoring marker.
        delete dockRoot.dataset.anchored;
        // Re-run the default placement logic (fresh bottom-center pixels).
        ApplySavedPosition();
        // Confirm.
        window.Floatam.Toasts.Show("Dock repositioned", "Info", "Back to the bottom-center default");
      } },
      // The about window.
      { Label: "About Floatam", Icon: "Info", Action: () => window.Floatam.OpenApp("About") }
    ]);

    // ---- The dock auto-hide mechanism -------------------------------------------------------
    // When the setting is on, the dock tucks itself mostly out of sight once the pointer leaves it
    // (a short delayed fade), leaving a thin reveal strip over its last position; moving the pointer
    // onto the strip (or a window minimizing) brings the dock straight back.

    // The live preview override while the settings dialog is open (null = read the stored value).
    let autoHidePreview = null;

    // Read the auto-hide switch: the settings preview outranks the stored value while the dialog
    // is open, so flipping the toggle shows its effect immediately (draft-until-save).
    function AutoHideEnabled() {
      // The preview wins while armed.
      if (autoHidePreview !== null) {
        // Hand the previewed state back.
        return autoHidePreview;
      }
      // Read the general block defensively.
      const general = window.Floatam.Storage.Get("General", {}) || {};
      // The switch.
      return general.DockAutoHide === true;
    }

    // The settings dialog previews the switch live through this bus channel.
    window.Floatam.Utils.Bus.On("DockAutoHideChanged", (payload) => {
      // Adopt the previewed state.
      autoHidePreview = payload.Enabled === true;
      // Reveal first so the user always sees the dock they just configured.
      RevealDock();
    });

    // When the settings dialog closes the preview ends: the stored value is the truth again
    // (saved or cancelled alike — a cancelled preview must not linger).
    window.Floatam.Utils.Bus.On("SettingsClosed", () => {
      // Drop the preview.
      autoHidePreview = null;
      // Apply the stored state afresh.
      if (AutoHideEnabled()) {
        // Re-arm the delayed hide.
        ScheduleHide();
      } else {
        // Reveal and stay.
        RevealDock();
      }
    });

    // Write the auto-hide switch and apply the live state.
    function SetAutoHide(enabled) {
      // Read the general block.
      const general = window.Floatam.Storage.Get("General", {}) || {};
      // Write the switch.
      general.DockAutoHide = enabled;
      // Persist.
      window.Floatam.Storage.Set("General", general);
      // Apply immediately.
      if (enabled) {
        // Arm the hide timer so the fresh state shows its effect.
        ScheduleHide();
      } else {
        // Reveal and stay.
        RevealDock();
      }
    }

    // The reveal strip element (created on demand).
    let revealStrip = null;
    // The pending hide timer.
    let hideTimer = null;

    // Build (or reuse) the reveal strip positioned over the dock's box.
    function EnsureRevealStrip() {
      // Create it once.
      if (!revealStrip) {
        // Create the strip.
        revealStrip = document.createElement("div");
        // Mark it.
        revealStrip.className = "DockRevealStrip";
        // Label it for assistive technology.
        revealStrip.setAttribute("role", "button");
        // The accessible name.
        revealStrip.setAttribute("aria-label", "Reveal the Floatam dock");
        // Reveal on hover.
        revealStrip.addEventListener("pointerenter", RevealDock);
        // Reveal on click (touch users).
        revealStrip.addEventListener("click", RevealDock);
        // Mount it on the desktop layer.
        document.getElementById("DesktopLayer").appendChild(revealStrip);
      }
      // Position it over the dock's current box.
      revealStrip.style.left = dockRoot.offsetLeft + "px";
      // The top.
      revealStrip.style.top = dockRoot.offsetTop + "px";
      // The width.
      revealStrip.style.width = dockRoot.offsetWidth + "px";
      // The height.
      revealStrip.style.height = dockRoot.offsetHeight + "px";
      // Hand the strip back.
      return revealStrip;
    }

    // Hide the dock (the strip keeps its spot reachable).
    function HideDock() {
      // Only when the setting is on.
      if (!AutoHideEnabled()) {
        // Never hide otherwise.
        return;
      }
      // The pointer-over guard: a re-armed timer (a window minimized while the pointer never
      // left the dock) must not tuck the dock out from under the cursor.
      if (dockRoot.matches(":hover")) {
        // Stay revealed.
        return;
      }
      // Guard an already-hidden dock.
      if (dockRoot.classList.contains("DockHidden")) {
        // Done.
        return;
      }
      // Close any open fan first (it would otherwise float over an invisible dock).
      window.Floatam.Menus.Close();
      // Position the reveal strip over the dock's box.
      EnsureRevealStrip();
      // Show the strip.
      revealStrip.classList.add("DockRevealVisible");
      // Hide the dock.
      dockRoot.classList.add("DockHidden");
      // A tucked dock reserves nothing (windows may use the full layer again).
      PublishDockBand();
    }

    // Reveal the dock and re-arm the hide timer.
    function RevealDock() {
      // Cancel a pending hide.
      clearTimeout(hideTimer);
      // Show the dock.
      dockRoot.classList.remove("DockHidden");
      // Hide the strip while the dock is out.
      if (revealStrip) {
        // Hide it.
        revealStrip.classList.remove("DockRevealVisible");
      }
      // A revealed dock reserves its band again.
      PublishDockBand();
      // Re-arm the delayed hide (the pointer may be sitting on the dock right now).
      ScheduleHide();
    }

    // Arm the delayed hide after the pointer leaves the dock.
    function ScheduleHide() {
      // Only when the setting is on.
      if (!AutoHideEnabled()) {
        // Nothing to arm.
        return;
      }
      // Cancel the previous timer.
      clearTimeout(hideTimer);
      // Arm the fresh one.
      hideTimer = setTimeout(HideDock, 700);
    }

    // The pointer entering the dock cancels any pending hide.
    dockRoot.addEventListener("pointerenter", () => {
      // Cancel it.
      clearTimeout(hideTimer);
      // Make sure it is visible.
      dockRoot.classList.remove("DockHidden");
      // Hide the strip too.
      if (revealStrip) {
        // Hide it.
        revealStrip.classList.remove("DockRevealVisible");
      }
    });
    // The pointer leaving the dock arms the delayed hide.
    dockRoot.addEventListener("pointerleave", ScheduleHide);
    // A minimized window always reveals the dock (its restore chip must be visible).
    window.Floatam.Utils.Bus.On("WindowMinimized", RevealDock);
    // Arm the initial hide timer once the dock settles (the setting may already be on).
    ScheduleHide();

    // Subscribe to the window lifecycle for the chips lane.
    window.Floatam.Utils.Bus.On("WindowMinimized", (payload) => {
      // Guard duplicates (a stale second event for the same window must not stack a second chip).
      if (chipsLane.querySelector('[data-window-id="' + payload.Id + '"]')) {
        // The chip already exists.
        return;
      }
      // Build the restore chip.
      const chip = document.createElement("button");
      // Mark it.
      chip.className = "DockChip";
      // Identify it by the window id.
      chip.dataset.windowId = payload.Id;
      // Label it.
      chip.setAttribute("aria-label", "Restore " + payload.Title);
      // Attach the tooltip through the shared channel.
      window.Floatam.Utils.AttachTooltip(chip, "Restore " + payload.Title + " — right-click for more options");
      // Insert the app icon.
      chip.appendChild(window.Floatam.Icons.Get(payload.Icon, 15));
      // Attach the label.
      chip.appendChild(document.createTextNode(payload.Title));
      // Wire the restore.
      chip.addEventListener("click", () => {
        // Ask the registry to restore the window.
        window.Floatam.Utils.Bus.Emit("RestoreWindow", { Id: payload.Id });
      });
      // The chip context menu: restore or close that window.
      window.Floatam.Menus.AttachContextMenu(chip, () => [
        // Restore it.
        { Label: "Restore " + payload.Title, Icon: "Maximize", Action: () => window.Floatam.Utils.Bus.Emit("RestoreWindow", { Id: payload.Id }) },
        // Close it for good (minimized windows close through the manager).
        { Label: "Close " + payload.Title, Icon: "Close", Danger: true, Action: () => window.Floatam.Windows.CloseById(payload.Id) }
      ]);
      // Attach the chip.
      chipsLane.appendChild(chip);
    });
    // Remove chips when windows restore.
    window.Floatam.Utils.Bus.On("WindowRestored", (payload) => {
      // Find EVERY matching chip (a duplicate-guarded history can leave more than one).
      chipsLane.querySelectorAll('[data-window-id="' + payload.Id + '"]').forEach((chip) => chip.remove());
    });
    // Remove chips when windows close.
    window.Floatam.Utils.Bus.On("WindowClosed", (payload) => {
      // Find EVERY matching chip the same way.
      chipsLane.querySelectorAll('[data-window-id="' + payload.Id + '"]').forEach((chip) => chip.remove());
    });

    // Mount the dock above the windows.
    document.getElementById("DesktopLayer").appendChild(dockRoot);
    // Apply the saved or default position.
    ApplySavedPosition();
    // A default-anchored dock re-centers itself whenever its OWN size changes (the compact mode
    // shrinks the orbs, chips arrive and leave, the wrap re-flows) — the placement pass reads the
    // dock's live size, so a re-wrap right after a resize used to leave the dock parked with the
    // stale geometry of a single measurement. Idempotent and cheap: it only writes while the
    // default anchoring is active.
    if (typeof ResizeObserver === "function") {
      // Hold the observer handle.
      let recenterHandle = null;
      // Observe the dock root.
      const recenterObserver = new ResizeObserver(() => {
        // Only the responsive default follows the size.
        if (!IsDefaultAnchored()) {
          // An explicitly placed dock is clamped by Dock.Refit instead.
          return;
        }
        // Coalesce the re-center into one frame (a wrap re-flow fires several entries).
        if (recenterHandle !== null) {
          // Already scheduled.
          return;
        }
        // Schedule the placement pass.
        recenterHandle = requestAnimationFrame(() => {
          // Forget the handle.
          recenterHandle = null;
          // Re-apply the fresh default geometry.
          ApplySavedPosition();
        });
      });
      // Start observing.
      recenterObserver.observe(dockRoot);
    }
  };

  // Re-clamp the dock into the current layer bounds (called when the viewport resizes, e.g. the
  // desktop shell's compact splash mode, so the dock never ends up outside the visible area).
  Dock.Refit = function () {
    // Only meaningful once built.
    if (!dockRoot) {
      // Nothing to refit.
      return;
    }
    // A default-anchored dock follows the fresh bottom-center spot instead of being clamped
    // (the old bottom-offset anchor claimed CSS kept it inside; the all-pixel model re-centers).
    if (IsDefaultAnchored()) {
      // Re-apply the responsive default.
      ApplySavedPosition();
      // Done.
      return;
    }
    // Read the live bounds.
    const bounds = LayerBounds();
    // Clamp the explicit spot into them.
    ApplySavedPosition();
    // Belt and braces: clamp once more against the live size (chips may have changed the width).
    const left = window.Floatam.Utils.Clamp(dockRoot.offsetLeft, 8, Math.max(8, bounds.Width - dockRoot.offsetWidth - 8));
    // The top.
    const top = window.Floatam.Utils.Clamp(dockRoot.offsetTop, 8, Math.max(8, bounds.Height - dockRoot.offsetHeight - 8));
    // Apply both.
    dockRoot.style.left = left + "px";
    // And the top.
    dockRoot.style.top = top + "px";
  };

  // Attach the module to the global namespace.
  window.Floatam.Dock = Dock;
})();
