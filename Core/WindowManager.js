// WindowManager.js — the floating-window engine: the heart of the Floatam experience.
// Every app runs inside a floating, draggable, resizable window that remembers its bounds.
// Contract: persisted and sanity-checked window state (bounds clamped to the viewport, degenerate sizes
// dropped), focus management through a z-order counter, minimize-to-dock, maximize with restore,
// debounced persistence writes, and open/close animations that respect the reduce-motion switch.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Windows = {};

  // The minimum sane window size (the effective floor adapts to narrow shells below).
  const MinWidth = 420;
  // The minimum sane height.
  const MinHeight = 320;

  // The effective width floor: the compact desktop shell leaves only a narrow glass band, so on any
  // viewport narrower than the floor plus margins, the floor gives way to (work area - 32) with a
  // 320 px absolute minimum instead.
  function EffectiveMinWidth() {
    // The work-area-limited floor.
    const viewportFloor = Math.max(320, WorkBounds().Width - 32);
    // The smaller of the fixed and work-area floors wins.
    return Math.min(MinWidth, viewportFloor);
  }

  // The window work area: the desktop layer's client box (in the desktop shell that is the glass
  // panel below the title bar and above the footer strip — NOT the raw viewport). Clamping windows
  // against the raw viewport used to let them slide under the shell bar and the floating footer;
  // in the web build the layer is the full viewport minus the footer strip, so windows stop above
  // the footer there too. Every clamp in this module reads these bounds.
  function WorkBounds() {
    // Read the desktop layer.
    const layer = document.getElementById("DesktopLayer");
    // Fall back to the raw viewport when the layer is somehow absent.
    if (!layer) {
      // The viewport is the work area.
      return { Width: window.innerWidth, Height: window.innerHeight };
    }
    // The dock's reserved band (published by Core/Dock.js as a root CSS variable): a visible
    // dock hugging the bottom band of the desktop keeps its strip out of the window placements,
    // the drag clamps and the cascades — window content used to slide under the dock and its
    // bottom controls (Copy, Save, the last tool cards) became unreachable.
    const dockBand = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--floatam-dock-band")) || 0;
    // The layer's client box minus the reserved band (never below a usable floor).
    return { Width: layer.clientWidth, Height: Math.max(300, layer.clientHeight - dockBand) };
  }

  // The top-level z counter.
  let zCounter = 100;

  // The registry of live windows by window id.
  const liveWindows = new Map();

  // The cascade offset counter for default placements.
  let cascadeStep = 0;

  // Persist the bounds of one window (debounced per window by the caller's own debounce).
  function PersistBounds(windowId, bounds) {
    // Read the whole bounds map.
    const allBounds = window.Floatam.Storage.Get("WindowBounds", {});
    // Update this window's entry.
    allBounds[windowId] = bounds;
    // Write the map back.
    window.Floatam.Storage.Set("WindowBounds", allBounds);
  }

  // Build a debounced persister per window id.
  function MakePersister(windowId) {
    // Hold the timer handle.
    let timerId = null;
    // Hold the latest bounds.
    let pendingBounds = null;
    // Return the debounced writer.
    return function (bounds) {
      // Remember the latest value.
      pendingBounds = bounds;
      // Cancel the previous write.
      clearTimeout(timerId);
      // Schedule the coalesced write.
      timerId = setTimeout(() => PersistBounds(windowId, pendingBounds), 800);
    };
  }

  // Clamp stored bounds so the window lands FULLY inside the current viewport with a margin; returns
  // null when the record is too broken to trust (fresh cascade instead).
  function SanitizeBounds(stored) {
    // Reject missing or malformed records.
    if (!stored || typeof stored !== "object") {
      // Signal distrust.
      return null;
    }
    // Read the raw fields.
    const width = Number(stored.Width) || 0;
    // Height read the same way.
    const height = Number(stored.Height) || 0;
    // Left position.
    const left = Number(stored.Left) || 0;
    // Top position.
    const top = Number(stored.Top) || 0;
    // Reject degenerate sizes (the persisted-corruption guard from the desktop contract).
    if (width < EffectiveMinWidth() || height < MinHeight || width > 16384 || height > 16384) {
      // Signal distrust.
      return null;
    }
    // Auto-fit: the size never exceeds the live work area (a window remembered on a big monitor must
    // still open fully visible on a small one, which is why no manual dragging should ever be needed).
    const fitWidth = Math.min(width, Math.max(EffectiveMinWidth(), WorkBounds().Width - 32));
    // The fitted height.
    const fitHeight = Math.min(height, Math.max(MinHeight, WorkBounds().Height - 96));
    // Auto-fit the position: the whole window stays inside the work area with an 8px margin.
    const fitLeft = window.Floatam.Utils.Clamp(left, 8, Math.max(8, WorkBounds().Width - fitWidth - 8));
    // The clamped top.
    const fitTop = window.Floatam.Utils.Clamp(top, 8, Math.max(8, WorkBounds().Height - fitHeight - 56));
    // Return the fitted, trusted bounds.
    return { Width: fitWidth, Height: fitHeight, Left: fitLeft, Top: fitTop };
  }

  // Refit one live window fully inside the work area (used when the viewport shrinks, e.g. the
  // desktop shell's compact splash mode, so open windows never end up half off-screen — nor under
  // the shell title bar or the footer strip).
  function RefitWindow(record) {
    // Skip maximized windows (they follow the viewport by CSS).
    if (record.Maximized) {
      // Nothing to refit.
      return;
    }
    // Clamp the size into the work area.
    const width = Math.min(record.Root.offsetWidth, Math.max(EffectiveMinWidth(), WorkBounds().Width - 32));
    // The height.
    const height = Math.min(record.Root.offsetHeight, Math.max(MinHeight, WorkBounds().Height - 96));
    // Apply the clamped size.
    record.Root.style.width = width + "px";
    // The height too.
    record.Root.style.height = height + "px";
    // Clamp the position inside with margins.
    const left = window.Floatam.Utils.Clamp(record.Root.offsetLeft, 8, Math.max(8, WorkBounds().Width - width - 8));
    // The top.
    const top = window.Floatam.Utils.Clamp(record.Root.offsetTop, 8, Math.max(8, WorkBounds().Height - height - 56));
    // Apply the position.
    record.Root.style.left = left + "px";
    // The top too.
    record.Root.style.top = top + "px";
  }

  // Compute the default cascade position for a new window.
  function CascadePosition(width, height) {
    // The per-step offset.
    const step = 34;
    // The maximum steps before wrapping.
    const maxSteps = 6;
    // The step index for this window.
    const index = cascadeStep % maxSteps;
    // Advance the global counter.
    cascadeStep += 1;
    // Compute the raw position.
    let left = 120 + index * step;
    // The vertical start.
    let top = 96 + index * step;
    // Clamp so the window stays fully inside the work area when possible.
    left = Math.min(left, Math.max(8, WorkBounds().Width - width - 16));
    // Clamp the top the same way.
    top = Math.min(top, Math.max(8, WorkBounds().Height - height - 64));
    // Return the position.
    return { Left: Math.max(8, left), Top: Math.max(8, top) };
  }

  // Hold the currently focused window record (the snap shortcuts and the footer act on it).
  let focusedRecord = null;

  // Focus a window record: bring it to the front and mark it active (no announcement: the
  // footer count only changes on open/close, not on every focus raise).
  function FocusWindow(record) {
    // Remember the focused record for the snap shortcuts.
    focusedRecord = record;
    // Raise the z-order.
    zCounter += 1;
    // Apply the new z-index.
    record.Root.style.zIndex = String(zCounter);
    // Mark this window focused.
    record.Root.classList.add("WindowFocused");
    // Drop the focused class from every other live window.
    liveWindows.forEach((other) => {
      // Skip the focused one.
      if (other !== record) {
        // Unfocus it.
        other.Root.classList.remove("WindowFocused");
      }
    });
    // Refresh the Focus Mode dimming (the newly focused window becomes the lit one).
    ApplyFocusModeClasses();
  }

  // Focus the window record and announce the live count to the status footer (open/close paths).
  function FocusWindowAndAnnounce(record) {
    // Delegate to the silent focuser.
    FocusWindow(record);
    // Announce the change for the status footer.
    window.Floatam.Utils.Bus.Emit("WindowsChanged", { Count: liveWindows.size });
  }

  // Read the current bounds of a window element.
  function ReadBounds(root) {
    // Read the layout numbers from the style (always px units set by this module).
    return { Width: root.offsetWidth, Height: root.offsetHeight, Left: root.offsetLeft, Top: root.offsetTop };
  }

  // Read the single-window preference (default ON: opening an app closes the others and centers the
  // new window; OFF: every window stays open and the placements cascade apart).
  function SingleWindowModeOn() {
    // Read the general family (anything other than an explicit false keeps the default ON).
    const general = window.Floatam.Storage.Get("General", {});
    // The default-true read.
    return general.SingleWindowMode !== false;
  }

  // Sweep the other tool windows closed when single-window mode is on (internal windows - About,
  // Welcome - stay: they are not tools, and the sweep exists to keep the tool surface uncluttered).
  function SweepOtherWindows(keepAppId) {
    // Nothing to sweep in the off mode.
    if (!SingleWindowModeOn()) {
      // Done.
      return;
    }
    // Close every other live window.
    liveWindows.forEach((record, appId) => {
      // Skip the window being opened and the internal windows.
      if (appId !== keepAppId && appId !== "About" && appId !== "Welcome") {
        // Close it (the manager handles the animation, chips and persistence).
        record.Close();
      }
    });
  }

  // Compute the centered placement for single-window mode (the whole window centered in the work
  // area with the same margins the sanitizer uses).
  function CenteredPosition(width, height) {
    // The work area.
    const bounds = WorkBounds();
    // Center horizontally with a 24px breathing margin from the edges.
    const left = Math.max(24, Math.round((bounds.Width - width) / 2));
    // Center vertically slightly above the optical middle (title bars read better high).
    const top = Math.max(24, Math.round((bounds.Height - height) / 2) - 32);
    // Hand the pair back.
    return { Left: left, Top: top };
  }

  // Open (or focus) a floating window; spec: { AppId, Title, Icon, Width, Height, Build, OnClose, OnFirstOpen }.
  Windows.Open = function (spec) {
    // Focus the existing instance when this app window is already open (singleton per app).
    if (liveWindows.has(spec.AppId)) {
      // Retrieve the live record.
      const existing = liveWindows.get(spec.AppId);
      // Restore it when minimized.
      existing.Restore();
      // Focus and raise it.
      FocusWindow(existing);
      // Return the existing record.
      return existing;
    }
    // The single-window sweep: when the preference is on (default), opening this window closes
    // every other TOOL window first so they do not all pile open - the requested behavior.
    SweepOtherWindows(spec.AppId);
    // Purge a still-fading root from a close that is mid-animation (a fast re-open used to stack
    // two visible roots for the same app).
    document.querySelectorAll('.FloatWindow[data-app-id="' + spec.AppId + '"].WindowClosing').forEach((staleRoot) => staleRoot.remove());
    // Resolve the window's preferred size (a comfortable default; the app's own spec wins).
    const preferredWidth = spec.Width || 800;
    // The height preference.
    const preferredHeight = spec.Height || 580;
    // The live work bounds (the desktop layer minus the dock's reserved band): the size clamp
    // reads the SAME bounds as the placement, so a window can never be sized taller than the
    // space it will be placed in (its bottom row used to land under the dock).
    const clampBounds = WorkBounds();
    // Clamp the size against the work area.
    const width = Math.min(preferredWidth, Math.max(EffectiveMinWidth(), clampBounds.Width - 32));
    // Clamp the height.
    const height = Math.min(preferredHeight, Math.max(MinHeight, clampBounds.Height - 16));
    // Read the stored bounds when present.
    const stored = SanitizeBounds(window.Floatam.Storage.Get("WindowBounds", {})[spec.AppId]);
    // Use the stored size when trusted, otherwise the preferred size.
    const finalWidth = stored ? stored.Width : width;
    // Final height.
    const finalHeight = stored ? stored.Height : height;
    // Compute the placement AFTER the final size is known: single-window mode centers the new
    // window (the requested default), while the multi-window mode keeps the remembered position
    // or cascades a fresh one (the shifted placements the user asked for in the off mode).
    const position = SingleWindowModeOn() ? CenteredPosition(finalWidth, finalHeight) : (stored ? { Left: stored.Left, Top: stored.Top } : CascadePosition(finalWidth, finalHeight));
    // Create the window record.
    const record = { Id: spec.AppId, Minimized: false, Maximized: false, PreMaxBounds: null, Title: spec.Title, Icon: spec.Icon };
    // Build the root element.
    const root = document.createElement("section");
    // Apply the window classes; it enters with the open animation.
    root.className = "FloatWindow WindowFocused";
    // Announce the region.
    root.setAttribute("role", "region");
    // Label it with the window title.
    root.setAttribute("aria-label", spec.Title);
    // Carry the app id on the element so the drop router and tests can resolve the owner.
    root.dataset.appId = spec.AppId;
    // Set the initial geometry.
    root.style.left = position.Left + "px";
    // The top position.
    root.style.top = position.Top + "px";
    // The width.
    root.style.width = finalWidth + "px";
    // The height.
    root.style.height = finalHeight + "px";
    // Store the root on the record.
    record.Root = root;

    // Build the title bar.
    const titleBar = document.createElement("header");
    // Mark it.
    titleBar.className = "WindowTitleBar";
    // Build the icon slot.
    const iconSlot = document.createElement("span");
    // Mark it.
    iconSlot.className = "WindowTitleIcon";
    // Insert the app icon.
    iconSlot.appendChild(window.Floatam.Icons.Get(spec.Icon, 17));
    // Attach the icon.
    titleBar.appendChild(iconSlot);
    // Build the title text.
    const titleText = document.createElement("span");
    // Mark it.
    titleText.className = "WindowTitleText";
    // Set the title.
    titleText.textContent = spec.Title;
    // Attach the title.
    titleBar.appendChild(titleText);
    // Build the menu slot (the app fills it through spec.Build).
    const menuSlot = document.createElement("span");
    // Mark it.
    menuSlot.className = "WindowMenuSlot";
    // Attach the slot.
    titleBar.appendChild(menuSlot);
    // Build the window controls.
    const controls = document.createElement("span");
    // Mark the controls group.
    controls.className = "WindowControls";
    // Create the minimize button.
    const minimizeButton = document.createElement("button");
    // Mark it.
    minimizeButton.className = "WindowButton";
    // Label it for assistive technology.
    minimizeButton.setAttribute("aria-label", "Minimize window");
    // Explain the hover hint through the shared styled channel.
    window.Floatam.Utils.AttachTooltip(minimizeButton, "Minimize to the dock (a chip brings the window back)");
    // Set the type.
    minimizeButton.type = "button";
    // Insert the icon.
    minimizeButton.appendChild(window.Floatam.Icons.Get("Minimize", 14));
    // Wire minimize.
    minimizeButton.addEventListener("click", (event) => {
      // Keep the press from starting a drag.
      event.stopPropagation();
      // Minimize the window.
      record.Minimize();
    });
    // Attach the minimize button.
    controls.appendChild(minimizeButton);
    // Create the maximize button.
    const maximizeButton = document.createElement("button");
    // Mark it.
    maximizeButton.className = "WindowButton";
    // Label it.
    maximizeButton.setAttribute("aria-label", "Maximize or restore window");
    // Explain the hover hint through the shared styled channel.
    window.Floatam.Utils.AttachTooltip(maximizeButton, "Maximize / restore (double-click the title bar works too)");
    // Set the type.
    maximizeButton.type = "button";
    // Insert the icon.
    maximizeButton.appendChild(window.Floatam.Icons.Get("Maximize", 14));
    // Wire maximize toggle.
    maximizeButton.addEventListener("click", (event) => {
      // Keep the press from starting a drag.
      event.stopPropagation();
      // Toggle the maximized state.
      record.ToggleMaximize();
    });
    // Reflect the maximized state on the button (the CSS shows the pressed state).
    maximizeButton.setAttribute("aria-pressed", "false");
    // Attach the maximize button.
    controls.appendChild(maximizeButton);
    // Create the snap button (the window-snap presets): one click cycles the window through the
    // half-screen zones — left, right, top, bottom — and back to its free position.
    const snapButton = document.createElement("button");
    // Mark it.
    snapButton.className = "WindowButton";
    // Label it.
    snapButton.setAttribute("aria-label", "Snap window to a screen half");
    // Explain the cycle on hover through the shared styled channel.
    window.Floatam.Utils.AttachTooltip(snapButton, "Snap presets — cycle: left half, right half, top half, bottom half, back to free (shortcut: Ctrl+Alt+Arrows)");
    // Set the type.
    snapButton.type = "button";
    // Insert the icon.
    snapButton.appendChild(window.Floatam.Icons.Get("Collapse", 14));
    // Wire the snap cycle.
    snapButton.addEventListener("click", (event) => {
      // Keep the press from starting a drag.
      event.stopPropagation();
      // Run the cycle on this window.
      SnapCycle(record, snapButton);
    });
    // Attach the snap button.
    controls.appendChild(snapButton);
    // Create the close button.
    const closeButton = document.createElement("button");
    // Mark it with the danger accent.
    closeButton.className = "WindowButton WindowButtonClose";
    // Label it.
    closeButton.setAttribute("aria-label", "Close window");
    // Explain the hover hint through the shared styled channel.
    window.Floatam.Utils.AttachTooltip(closeButton, "Close this window");
    // Set the type.
    closeButton.type = "button";
    // Insert the icon.
    closeButton.appendChild(window.Floatam.Icons.Get("Close", 14));
    // Wire close.
    closeButton.addEventListener("click", (event) => {
      // Keep the press from starting a drag.
      event.stopPropagation();
      // Close the window.
      record.Close();
    });
    // Attach the close button.
    controls.appendChild(closeButton);
    // Attach the controls.
    titleBar.appendChild(controls);
    // Attach the title bar to the root.
    root.appendChild(titleBar);

    // Build the content area.
    const content = document.createElement("div");
    // Mark it; it is the single scrollable child (zero inner scrollbars rule).
    content.className = "WindowContent";
    // Attach the content area.
    root.appendChild(content);
    // Store the content element on the record.
    record.Content = content;

    // Build the resize handle.
    const resizeHandle = document.createElement("div");
    // Mark it.
    resizeHandle.className = "WindowResizeHandle";
    // Label it for assistive technology.
    resizeHandle.setAttribute("aria-label", "Resize window (arrow keys, Shift for larger steps)");
    // Explain the hover hint through the shared styled channel.
    window.Floatam.Utils.AttachTooltip(resizeHandle, "Drag to resize — or focus it and use the arrow keys (Shift = 64 px steps)");
    // Announce it as a focusable separator (a slider role without a value would be invalid ARIA).
    resizeHandle.setAttribute("role", "separator");
    // Make it keyboard-reachable so windows resize without a mouse too.
    resizeHandle.setAttribute("tabindex", "0");
    // Attach the handle.
    root.appendChild(resizeHandle);

    // The debounced bounds persister for this window.
    const persist = MakePersister(spec.AppId);

    // The scroll-state tracker: the window carries the WindowScrolls class exactly when its
    // content pane actually overflows (a vertical scrollbar is live). The redesigned resize
    // grip reads the class so it can hug the scrollbar gutter's edge — one visual column at
    // the window's right edge — instead of sitting beside a dead band; windows without a
    // scrollbar keep their full corner (the grip paints nothing by default).
    const updateScrollState = () => {
      // The overflow verdict (scrollHeight over clientHeight means the rail is live).
      const scrolls = content.scrollHeight > content.clientHeight + 1;
      // Apply or clear the state class (idempotent toggling, no layout thrash).
      root.classList.toggle("WindowScrolls", scrolls);
    };
    // Run it once the content has its first layout.
    requestAnimationFrame(updateScrollState);
    // Re-check on every content mutation (tools mount, results grow, images load).
    const scrollObserver = new MutationObserver(window.Floatam.Utils.Debounce(updateScrollState, 80));
    // Observe the content pane only (the window body is the one surface that can overflow).
    scrollObserver.observe(content, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"] });
    // Re-check on window resizes too (a resize can add or remove the rail mid-session).
    const onWindowResize = () => updateScrollState();
    // Listen passively (the check reads layout, never blocks the resize).
    window.addEventListener("resize", onWindowResize, { passive: true });
    // Clean the observer and the listener when the window closes (no leak): the record's Close
    // runs the registered teardown stack before the root leaves the DOM.
    record.OnTeardown = record.OnTeardown || [];
    record.OnTeardown.push(() => {
      // Disconnect the observer.
      scrollObserver.disconnect();
      // Drop the listener.
      window.removeEventListener("resize", onWindowResize);
    });

    // Wire dragging through pointer capture on the title bar.
    titleBar.addEventListener("pointerdown", (event) => {
      // Ignore drags that start on buttons or menus.
      if (event.target.closest("button") || event.target.closest(".MenuBar")) {
        // Let the control handle the event.
        return;
      }
      // Only the primary button drags.
      if (event.button !== 0) {
        // Ignore other buttons.
        return;
      }
      // Restore from maximized on drag (the familiar desktop behavior): the window returns to its
      // remembered size with the horizontal grab point carried over proportionally, so the title
      // bar stays under the cursor instead of teleporting to the maximized origin.
      if (record.Maximized) {
        // Exit maximized state without animation.
        record.ToggleMaximize(true);
        // The layer's origin: window positions are layer-relative, pointer events are not (the
        // shell's glass panel starts below the title bar, so the raw clientY would land the window
        // that many pixels too high).
        const layerBox = document.getElementById("DesktopLayer").getBoundingClientRect();
        // The proportional grab position across the maximized width.
        const grabRatio = event.clientX / Math.max(1, window.innerWidth);
        // Keep the cursor over the restored title bar horizontally.
        const carriedLeft = Math.round(event.clientX - layerBox.left - root.offsetWidth * grabRatio);
        // Apply it (clamped reachable, like a plain drag).
        root.style.left = window.Floatam.Utils.Clamp(carriedLeft, 120 - root.offsetWidth, WorkBounds().Width - 120) + "px";
        // The cursor sits over the title bar vertically.
        root.style.top = Math.max(0, event.clientY - layerBox.top - 24) + "px";
      }
      // Remember the drag origin.
      const dragOriginX = event.clientX;
      // The vertical origin.
      const dragOriginY = event.clientY;
      // The window's origin (read AFTER any same-frame restore so it reflects the real position).
      const startLeft = root.offsetLeft;
      // The window's top.
      const startTop = root.offsetTop;
      // Capture the pointer so the drag survives fast moves.
      titleBar.setPointerCapture(event.pointerId);
      // Add the dragging class (disables transitions during the drag).
      root.classList.add("WindowDragging");
      // Handle the move.
      const onMove = (moveEvent) => {
        // Compute the proposed position.
        let nextLeft = startLeft + (moveEvent.clientX - dragOriginX);
        // The proposed top.
        let nextTop = startTop + (moveEvent.clientY - dragOriginY);
        // Clamp: at least 120px of width stays reachable horizontally.
        nextLeft = window.Floatam.Utils.Clamp(nextLeft, 120 - root.offsetWidth, WorkBounds().Width - 120);
        // Clamp: the title bar never leaves the top and stays reachable.
        nextTop = window.Floatam.Utils.Clamp(nextTop, 0, WorkBounds().Height - 48);
        // Apply the position.
        root.style.left = nextLeft + "px";
        // Apply the top.
        root.style.top = nextTop + "px";
      };
      // Finish the drag.
      const onUp = () => {
        // Release the listeners.
        titleBar.removeEventListener("pointermove", onMove);
        // Remove the up listener too.
        titleBar.removeEventListener("pointerup", onUp);
        // Remove the cancel listener (a canceled pointer ends the drag the same way).
        titleBar.removeEventListener("pointercancel", onUp);
        // Drop the dragging class.
        root.classList.remove("WindowDragging");
        // A manual drag frees the window from any snap zone (the cycle restarts cleanly).
        record.SnapZone = null;
        // Persist the new bounds.
        persist(ReadBounds(root));
      };
      // Attach the move listener.
      titleBar.addEventListener("pointermove", onMove);
      // Attach the up listener.
      titleBar.addEventListener("pointerup", onUp);
      // A canceled pointer (touch takeover, OS gesture) ends the drag cleanly too.
      titleBar.addEventListener("pointercancel", onUp);
    });

    // The title-bar context menu (right-click): the classic window menu.
    window.Floatam.Menus.AttachContextMenu(titleBar, () => [
      // Restore when minimized is impossible from the bar (it is hidden), so maximize rules here.
      { Label: record.Maximized ? "Restore Size" : "Maximize", Icon: "Maximize", Shortcut: "Dbl-click", Action: () => record.ToggleMaximize() },
      // The snap presets: the four half-screen zones plus the free restore.
      { Label: "Snap Left", Icon: "Collapse", Shortcut: "Ctrl+Alt+←", Action: () => window.Floatam.Windows.Snap(record, "Left") },
      // Snap right.
      { Label: "Snap Right", Icon: "Collapse", Shortcut: "Ctrl+Alt+→", Action: () => window.Floatam.Windows.Snap(record, "Right") },
      // Snap top.
      { Label: "Snap Top", Icon: "Collapse", Shortcut: "Ctrl+Alt+↑", Action: () => window.Floatam.Windows.Snap(record, "Top") },
      // Snap bottom.
      { Label: "Snap Bottom", Icon: "Collapse", Shortcut: "Ctrl+Alt+↓", Action: () => window.Floatam.Windows.Snap(record, "Bottom") },
      // Free the window from its snap zone.
      { Label: "Free Position", Icon: "Expand", Shortcut: "Ctrl+Alt+Home", Action: () => window.Floatam.Windows.Snap(record, "Free") },
      // Minimize to the dock chip.
      { Label: "Minimize", Icon: "Minimize", Action: () => record.Minimize() },
      // A separator.
      { Kind: "Separator" },
      // The arrangement actions.
      { Label: "Arrange All (Cascade)", Icon: "Layers", Action: () => window.Floatam.Windows.ArrangeCascade() },
      { Label: "Minimize All Windows", Icon: "Minimize", Action: () => window.Floatam.Windows.MinimizeAll() },
      // A separator.
      { Kind: "Separator" },
      // Close this window.
      { Label: "Close", Icon: "Close", Danger: true, Action: () => record.Close() }
    ]);

    // Double-click on the title bar toggles maximize.
    titleBar.addEventListener("dblclick", (event) => {
      // Ignore double-clicks on controls.
      if (event.target.closest("button") || event.target.closest(".MenuBar")) {
        // Let the control handle it.
        return;
      }
      // Toggle maximized.
      record.ToggleMaximize();
    });

    // Wire resizing through the corner handle.
    resizeHandle.addEventListener("pointerdown", (event) => {
      // Only the primary button resizes.
      if (event.button !== 0) {
        // Ignore other buttons.
        return;
      }
      // Remember the origin.
      const originX = event.clientX;
      // The vertical origin.
      const originY = event.clientY;
      // The starting size.
      const startWidth = root.offsetWidth;
      // The starting height.
      const startHeight = root.offsetHeight;
      // Capture the pointer.
      resizeHandle.setPointerCapture(event.pointerId);
      // Add the resizing class.
      root.classList.add("WindowResizing");
      // Handle the move.
      const onMove = (moveEvent) => {
        // Compute the proposed size clamped to the minimums and the viewport.
        const nextWidth = window.Floatam.Utils.Clamp(startWidth + (moveEvent.clientX - originX), EffectiveMinWidth(), WorkBounds().Width - 16);
        // The clamped height.
        const nextHeight = window.Floatam.Utils.Clamp(startHeight + (moveEvent.clientY - originY), MinHeight, WorkBounds().Height - 16);
        // Apply the width.
        root.style.width = nextWidth + "px";
        // Apply the height.
        root.style.height = nextHeight + "px";
        // Keep the right and bottom edges inside the viewport while growing (the position was
        // never re-clamped during a resize before, so a window could grow off-screen).
        root.style.left = Math.min(root.offsetLeft, Math.max(8, WorkBounds().Width - nextWidth - 8)) + "px";
        // The top too.
        root.style.top = Math.min(root.offsetTop, Math.max(8, WorkBounds().Height - nextHeight - 8)) + "px";
      };
      // Finish the resize.
      const onUp = () => {
        // Release the listeners.
        resizeHandle.removeEventListener("pointermove", onMove);
        // Remove the up listener.
        resizeHandle.removeEventListener("pointerup", onUp);
        // Remove the cancel listener (a canceled pointer ends the resize the same way).
        resizeHandle.removeEventListener("pointercancel", onUp);
        // Drop the resizing class.
        root.classList.remove("WindowResizing");
        // A manual resize frees the window from any snap zone (the cycle restarts cleanly).
        record.SnapZone = null;
        // Persist the new bounds.
        persist(ReadBounds(root));
      };
      // Attach the move listener.
      resizeHandle.addEventListener("pointermove", onMove);
      // Attach the up listener.
      resizeHandle.addEventListener("pointerup", onUp);
      // A canceled pointer ends the resize cleanly too.
      resizeHandle.addEventListener("pointercancel", onUp);
    });

    // The keyboard resize path: arrow keys step the size (Shift for larger steps), so a window
    // resizes without a mouse too. Growing is bounded by the live viewport edges.
    resizeHandle.addEventListener("keydown", (event) => {
      // Only the arrows resize.
      if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].indexOf(event.key) === -1) {
        // Skip the rest.
        return;
      }
      // Stop the default scroll.
      event.preventDefault();
      // A maximized window ignores size nudges (its size is the viewport).
      if (record.Maximized) {
        // Nothing to resize.
        return;
      }
      // The step width.
      const step = event.shiftKey ? 64 : 16;
      // The proposed size.
      let nextWidth = root.offsetWidth;
      // The proposed height.
      let nextHeight = root.offsetHeight;
      // Apply the direction.
      if (event.key === "ArrowLeft") {
        // Narrower.
        nextWidth -= step;
      }
      if (event.key === "ArrowRight") {
        // Wider.
        nextWidth += step;
      }
      if (event.key === "ArrowUp") {
        // Shorter.
        nextHeight -= step;
      }
      if (event.key === "ArrowDown") {
        // Taller.
        nextHeight += step;
      }
      // Clamp into the minimums and the space left to the viewport edges.
      nextWidth = window.Floatam.Utils.Clamp(nextWidth, EffectiveMinWidth(), Math.max(EffectiveMinWidth(), WorkBounds().Width - root.offsetLeft - 8));
      // The height clamp.
      nextHeight = window.Floatam.Utils.Clamp(nextHeight, MinHeight, Math.max(MinHeight, WorkBounds().Height - root.offsetTop - 8));
      // Apply the size.
      root.style.width = nextWidth + "px";
      // The height.
      root.style.height = nextHeight + "px";
      // Persist the new bounds.
      persist(ReadBounds(root));
    });

    // The window-content context menu (right-click): the app's own tools plus the window controls, so
    // right-click is always useful inside a window (editable fields keep the native clipboard menu).
    window.Floatam.Menus.AttachContextMenu(root, () => {
      // Resolve the app definition.
      const appDef = window.Floatam.GetApp(spec.AppId);
      // Start with the window controls.
      const items = [
        // The header names the window.
        { Kind: "Header", Label: spec.Title },
        // Minimize.
        { Label: "Minimize", Icon: "Minimize", Action: () => record.Minimize() },
        // Maximize toggle.
        { Label: record.Maximized ? "Restore Size" : "Maximize", Icon: "Maximize", Action: () => record.ToggleMaximize() },
        // A separator.
        { Kind: "Separator" }
      ];
      // Add the app's tool deep links when it has any.
      if (appDef && appDef.Tools && appDef.Tools.length > 0) {
        // One entry per tool (capped at 12 to keep the menu on screen).
        appDef.Tools.slice(0, 12).forEach((toolDef) => {
          // The deep link.
          items.push({ Label: toolDef.Label, Icon: toolDef.Icon, Action: () => window.Floatam.OpenTool(appDef.Id, toolDef.Id) });
        });
        // A separator before the window actions.
        items.push({ Kind: "Separator" });
      }
      // Close is always last.
      items.push({ Label: "Close", Icon: "Close", Danger: true, Action: () => record.Close() });
      // Serve the assembled list.
      return items;
    });

    // Focus the window on any press inside it.
    root.addEventListener("pointerdown", () => FocusWindow(record));

    // Implement the record's imperative API.
    record.Close = function () {
      // Give the app a chance to veto or clean up — a broken cleanup handler must never make a
      // window unclosable, so the veto answer only counts when the call survives its own errors.
      let veto = false;
      // Wrap the app's close hook defensively.
      try {
        // Run it.
        veto = (spec.OnClose && spec.OnClose() === false);
      } catch (closeHookError) {
        // Report the broken hook but keep closing: a stranded, unclosable window is worse.
        console.error("Floatam: an app's close hook failed:", closeHookError);
      }
      // Honor a legitimate veto.
      if (veto) {
        // The app vetoed the close.
        return;
      }
      // Run the registered teardown stack (observers, listeners the window registered) — each
      // entry is wrapped so one broken hook never blocks the rest of the cleanup.
      (record.OnTeardown || []).forEach((teardown) => {
        // Wrap defensively.
        try {
          // Run it.
          teardown();
        } catch (teardownError) {
          // Report, keep closing.
          console.error("Floatam: a window teardown hook failed:", teardownError);
        }
      });
      // Drop the record from the registry.
      liveWindows.delete(spec.AppId);
      // Play the close animation then remove.
      root.classList.add("WindowClosing");
      // Remove after the animation.
      setTimeout(() => root.remove(), 180);
      // Announce the change.
      window.Floatam.Utils.Bus.Emit("WindowsChanged", { Count: liveWindows.size });
      // Announce the close for the dock chips.
      window.Floatam.Utils.Bus.Emit("WindowClosed", { Id: spec.AppId });
    };
    // Minimize hides the window and raises a dock chip.
    record.Minimize = function () {
      // Guard the already-minimized case (MinimizeAll over an already-minimized window used to stack
      // a duplicate dock chip and re-emit the event).
      if (record.Minimized) {
        // Nothing to do.
        return;
      }
      // Mark minimized.
      record.Minimized = true;
      // Play the exit animation first, then hide (a bare display:none had no animation at all).
      root.classList.add("WindowMinimizing");
      // The hide lands after the animation.
      minimizeTimer = setTimeout(() => {
        // Drop the animation class.
        root.classList.remove("WindowMinimizing");
        // Apply the real hide.
        root.classList.add("WindowMinimized");
        // Forget the handle.
        minimizeTimer = null;
      }, 160);
      // Announce for the dock.
      window.Floatam.Utils.Bus.Emit("WindowMinimized", { Id: spec.AppId, Title: spec.Title, Icon: spec.Icon });
      // Raise the topmost remaining visible window so keyboard focus never falls to the body.
      const visible = Array.from(liveWindows.values()).filter((other) => !other.Minimized);
      // Order by the live z-index.
      visible.sort((a, b) => Number(b.Root.style.zIndex || 0) - Number(a.Root.style.zIndex || 0));
      // Focus the top one when any remains.
      if (visible.length > 0) {
        // Focus it.
        FocusWindow(visible[0]);
        // Move real keyboard focus onto its title bar button when reachable.
        const firstControl = visible[0].Root.querySelector(".WindowControls button");
        // Focus when present.
        if (firstControl) {
          // Focus the control.
          firstControl.focus({ preventScroll: true });
        }
      }
    };
    // The pending minimize-animation timer (canceled by a quick restore).
    let minimizeTimer = null;
    // Restore shows a minimized window again.
    record.Restore = function () {
      // Only meaningful when minimized.
      if (!record.Minimized) {
        // Nothing to do.
        return;
      }
      // Clear the flag.
      record.Minimized = false;
      // Cancel a still-playing minimize animation (a quick restore never finishes the hide).
      if (minimizeTimer !== null) {
        // Cancel it.
        clearTimeout(minimizeTimer);
        // Forget the handle.
        minimizeTimer = null;
      }
      // Drop both the animation and the hide class.
      root.classList.remove("WindowMinimizing");
      root.classList.remove("WindowMinimized");
      // Announce for the dock.
      window.Floatam.Utils.Bus.Emit("WindowRestored", { Id: spec.AppId });
    };
    // Toggle the maximized state; silent skips the animation during drags.
    record.ToggleMaximize = function (silent) {
      // Capture the current bounds when growing.
      if (!record.Maximized) {
        // Remember the restore bounds.
        record.PreMaxBounds = ReadBounds(root);
        // Mark maximized.
        record.Maximized = true;
        // Apply the class (CSS fills the desktop area).
        root.classList.add("WindowMaximized");
        // Reflect the pressed state on the title-bar button when it lives.
        const maxButton = root.querySelector(".WindowButton[aria-label='Maximize or restore window']");
        // Mark it pressed.
        if (maxButton) {
          // Pressed.
          maxButton.setAttribute("aria-pressed", "true");
        }
        // Skip the transition when requested.
        if (silent) {
          // Disable transitions for this frame.
          root.classList.add("WindowNoTransition");
          // Re-enable on the next frame.
          requestAnimationFrame(() => root.classList.remove("WindowNoTransition"));
        }
      } else {
        // Mark restored.
        record.Maximized = false;
        // Remove the class.
        root.classList.remove("WindowMaximized");
        // Reflect the unpressed state on the title-bar button when it lives.
        const maxButton = root.querySelector(".WindowButton[aria-label='Maximize or restore window']");
        // Mark it unpressed.
        if (maxButton) {
          // Released.
          maxButton.setAttribute("aria-pressed", "false");
        }
        // Skip the transition when requested (a drag restoring from maximized needs the real
        // position synchronously, not 180 ms later).
        if (silent) {
          // Disable transitions for this frame.
          root.classList.add("WindowNoTransition");
          // Re-enable on the next frame.
          requestAnimationFrame(() => root.classList.remove("WindowNoTransition"));
        }
        // Restore the previous bounds when captured.
        if (record.PreMaxBounds) {
          // Apply the width.
          root.style.width = record.PreMaxBounds.Width + "px";
          // Apply the height.
          root.style.height = record.PreMaxBounds.Height + "px";
          // Apply the left.
          root.style.left = record.PreMaxBounds.Left + "px";
          // Apply the top.
          root.style.top = record.PreMaxBounds.Top + "px";
        }
      }
    };
    // Focus externally.
    record.Focus = function () {
      // Delegate to the internal focuser.
      FocusWindow(record);
    };
    // Flash a highlight ring on the window (used by tool deep-links).
    record.Flash = function () {
      // Add the flash class.
      root.classList.add("WindowFlash");
      // Remove it after the animation.
      setTimeout(() => root.classList.remove("WindowFlash"), 1400);
    };

    // Register the live window.
    liveWindows.set(spec.AppId, record);
    // Mount the window on the desktop layer.
    document.getElementById("DesktopLayer").appendChild(root);
    // Focus it.
    FocusWindowAndAnnounce(record);
    // Let the app build its content.
    if (spec.Build) {
      // Pass the content element, the menu slot and the record.
      spec.Build(content, menuSlot, record);
    }
    // Announce the opening.
    window.Floatam.Utils.Bus.Emit("WindowOpened", { Id: spec.AppId, Title: spec.Title, Icon: spec.Icon });
    // Return the record.
    return record;
  };

  // Close every open window (used by the desktop menu); one broken close hook used to abort the
  // whole sweep, leaving every later window stranded open.
  Windows.CloseAll = function () {
    // Close a snapshot of the records, each one individually guarded.
    Array.from(liveWindows.values()).forEach((record) => {
      // Wrap the per-window close so a failure never stops the loop.
      try {
        // Close it.
        record.Close();
      } catch (closeError) {
        // Report and continue with the rest.
        console.error("Floatam: closing a window failed:", closeError);
      }
    });
  };

  // Close one window by app id, minimized or not (used by the dock chip context menu).
  Windows.CloseById = function (appId) {
    // Look the record up.
    const record = liveWindows.get(appId);
    // Close it when present.
    if (record) {
      // Delegate to the record's own close path (veto-aware, hook-guarded).
      record.Close();
    }
  };

  // Resolve the record a snap should act on: the given one, or the focused window.
  function SnapTargetRecord(record) {
    // The explicit record wins.
    if (record && liveWindows.has(record.Id)) {
      // Use it.
      return record;
    }
    // Fall back to the focused record when it is still live.
    if (focusedRecord && liveWindows.has(focusedRecord.Id)) {
      // Use the focused one.
      return focusedRecord;
    }
    // Nothing to snap.
    return null;
  }

  // Snap one window to a zone preset: Left, Right, Top, Bottom, TopLeft, TopRight, BottomLeft,
  // BottomRight or Free (restore the pre-snap bounds). The zone fills exactly half of the work
  // area (a quarter for the corners), clamped by the same minimum sizes a manual resize uses.
  Windows.Snap = function (recordOrZone, zoneName) {
    // Accept both call shapes: Snap(record, "Left") and Snap("Left") (the focused window).
    const record = typeof recordOrZone === "string" ? SnapTargetRecord(null) : SnapTargetRecord(recordOrZone);
    // The zone name resolves from either shape.
    const zone = typeof recordOrZone === "string" ? recordOrZone : zoneName;
    // Nothing to do without a live window.
    if (!record) {
      // Report honestly.
      window.Floatam.Toasts.Show("No window to snap", "Info", "Open a tool window first");
      // Done.
      return;
    }
    // Leave maximized first (a snap replaces the maximized fill).
    if (record.Maximized) {
      // Restore the free bounds.
      record.ToggleMaximize(true);
    }
    // Restore the pre-snap bounds when the zone is Free.
    if (zone === "Free") {
      // Apply the remembered free bounds when present.
      if (record.PreSnapBounds) {
        // Width.
        record.Root.style.width = record.PreSnapBounds.Width + "px";
        // Height.
        record.Root.style.height = record.PreSnapBounds.Height + "px";
        // Left.
        record.Root.style.left = record.PreSnapBounds.Left + "px";
        // Top.
        record.Root.style.top = record.PreSnapBounds.Top + "px";
      }
      // Forget the snap state.
      record.SnapZone = null;
      // Done.
      return;
    }
    // Remember the free bounds before the first snap of this cycle.
    if (!record.SnapZone) {
      // Capture them.
      record.PreSnapBounds = ReadBounds(record.Root);
    }
    // The work area every zone fills.
    const bounds = WorkBounds();
    // The horizontal half.
    const halfWidth = Math.max(EffectiveMinWidth(), Math.floor((bounds.Width - 24) / 2));
    // The vertical half.
    const halfHeight = Math.max(MinHeight, Math.floor((bounds.Height - 88) / 2));
    // The third width (the three-column snaps).
    const thirdWidth = Math.max(EffectiveMinWidth(), Math.floor((bounds.Width - 32) / 3));
    // The golden major width (61.8% of the work area).
    const goldenMajorWidth = Math.max(EffectiveMinWidth(), Math.floor((bounds.Width - 24) * 0.618));
    // The golden minor width (the remaining 38.2%).
    const goldenMinorWidth = Math.max(EffectiveMinWidth(), bounds.Width - 24 - goldenMajorWidth);
    // The zone geometry table.
    const zones = {
      // The left half.
      Left: { Width: halfWidth, Height: Math.max(MinHeight, bounds.Height - 88), Left: 8, Top: 8 },
      // The right half.
      Right: { Width: halfWidth, Height: Math.max(MinHeight, bounds.Height - 88), Left: bounds.Width - halfWidth - 8, Top: 8 },
      // The top half.
      Top: { Width: Math.max(EffectiveMinWidth(), bounds.Width - 24), Height: halfHeight, Left: 8, Top: 8 },
      // The bottom half.
      Bottom: { Width: Math.max(EffectiveMinWidth(), bounds.Width - 24), Height: halfHeight, Left: 8, Top: bounds.Height - halfHeight - 56 },
      // The top-left quarter.
      TopLeft: { Width: halfWidth, Height: halfHeight, Left: 8, Top: 8 },
      // The top-right quarter.
      TopRight: { Width: halfWidth, Height: halfHeight, Left: bounds.Width - halfWidth - 8, Top: 8 },
      // The bottom-left quarter.
      BottomLeft: { Width: halfWidth, Height: halfHeight, Left: 8, Top: bounds.Height - halfHeight - 56 },
      // The bottom-right quarter.
      BottomRight: { Width: halfWidth, Height: halfHeight, Left: bounds.Width - halfWidth - 8, Top: bounds.Height - halfHeight - 56 },
      // The three-column snaps (a third of the work area each).
      ThirdLeft: { Width: thirdWidth, Height: Math.max(MinHeight, bounds.Height - 88), Left: 8, Top: 8 },
      // The middle third.
      ThirdMiddle: { Width: thirdWidth, Height: Math.max(MinHeight, bounds.Height - 88), Left: Math.floor((bounds.Width - thirdWidth) / 2), Top: 8 },
      // The right third.
      ThirdRight: { Width: thirdWidth, Height: Math.max(MinHeight, bounds.Height - 88), Left: bounds.Width - thirdWidth - 8, Top: 8 },
      // The golden-ratio snaps (the 61.8% major side and the 38.2% minor side).
      GoldenLeft: { Width: goldenMajorWidth, Height: Math.max(MinHeight, bounds.Height - 88), Left: 8, Top: 8 },
      // The minor golden side.
      GoldenRight: { Width: goldenMinorWidth, Height: Math.max(MinHeight, bounds.Height - 88), Left: bounds.Width - goldenMinorWidth - 8, Top: 8 }
    };
    // Resolve the zone geometry.
    const geometry = zones[zone] || zones.Left;
    // Apply the snap geometry.
    record.Root.style.width = geometry.Width + "px";
    // The height.
    record.Root.style.height = geometry.Height + "px";
    // The left.
    record.Root.style.left = geometry.Left + "px";
    // The top.
    record.Root.style.top = geometry.Top + "px";
    // Remember the active zone.
    record.SnapZone = zone;
    // Bring the snapped window to the front so the snap is visible.
    FocusWindow(record);
  };

  // Cycle one window through the half-screen zones (the title-bar snap button): left, right,
  // top, bottom, then back to its free position.
  function SnapCycle(record, snapButton) {
    // The cycle order.
    const order = ["Left", "Right", "Top", "Bottom", "Free"];
    // The current position in the cycle (a fresh window starts before "Left").
    const current = record.SnapZone ? order.indexOf(record.SnapZone) : -1;
    // The next zone (wraps back to Left after Free).
    const next = order[(current + 1) % order.length];
    // Apply it.
    Windows.Snap(record, next);
    // Announce the zone for feedback.
    window.Floatam.Toasts.Show(next === "Free" ? "Window freed" : "Snapped to " + next.toLowerCase() + " half", "Info", next === "Free" ? "Back to its free position" : "Ctrl+Alt+Arrows snap directly; Ctrl+Alt+Home frees");
  }

  // The tiling layouts (arrange EVERY live window, not just one): three columns, a 2x2 grid and
  // the golden-ratio split. The cascade stays the free-form alternative.
  Windows.TileLayout = function (layoutName) {
    // The live, non-minimized windows in focus order (the focused window lands first).
    const records = Array.from(liveWindows.values()).filter((record) => !record.Minimized);
    // Nothing to arrange.
    if (records.length === 0) {
      // Explain.
      window.Floatam.Toasts.Show("No windows to tile", "Info", "Open a tool window first");
      // Done.
      return;
    }
    // The work area.
    const bounds = WorkBounds();
    // The usable width (an 8px margin on each side).
    const usableWidth = bounds.Width - 16;
    // The usable height (the shell bar above, the dock below).
    const usableHeight = bounds.Height - 88;
    // The minimum-clamped geometry helper.
    const ClampGeometry = (geometry) => {
      // The width clamp.
      const width = Math.max(EffectiveMinWidth(), geometry.Width);
      // The height clamp.
      const height = Math.max(MinHeight, geometry.Height);
      // The clamped shape.
      return { Width: width, Height: height, Left: Math.min(geometry.Left, Math.max(8, bounds.Width - width - 8)), Top: geometry.Top };
    };
    // The per-layout geometry list.
    let geometries = [];
    // The three-column layout.
    if (layoutName === "ThreeColumns") {
      // The column width (three columns with 8px gutters).
      const columnWidth = Math.floor((usableWidth - 16) / 3);
      // One geometry per window (capped at three columns; extras stack in the last column's tab area visually).
      const columns = [8, 8 + columnWidth + 8, 8 + (columnWidth + 8) * 2];
      // The geometry per window.
      records.forEach((record, index) => {
        // The column (round-robin past the third).
        geometries.push(ClampGeometry({ Width: columnWidth, Height: usableHeight, Left: columns[index % 3], Top: 8 }));
      });
    } else if (layoutName === "Grid2x2") {
      // The cell width (two columns with an 8px gutter).
      const cellWidth = Math.floor((usableWidth - 8) / 2);
      // The cell height (two rows with an 8px gutter).
      const cellHeight = Math.floor((usableHeight - 8) / 2);
      // The four anchors.
      const anchors = [{ Left: 8, Top: 8 }, { Left: 8 + cellWidth + 8, Top: 8 }, { Left: 8, Top: 8 + cellHeight + 8 }, { Left: 8 + cellWidth + 8, Top: 8 + cellHeight + 8 }];
      // The geometry per window (round-robin past the fourth cell).
      records.forEach((record, index) => {
        // The anchor.
        const anchor = anchors[index % 4];
        // The geometry.
        geometries.push(ClampGeometry({ Width: cellWidth, Height: cellHeight, Left: anchor.Left, Top: anchor.Top }));
      });
    } else if (layoutName === "GoldenRatio") {
      // The golden split: the first window takes the major column (61.8%), the rest stack in the minor column.
      const majorWidth = Math.floor(usableWidth * 0.618);
      // The minor width.
      const minorWidth = usableWidth - majorWidth - 8;
      // The first record.
      geometries.push(ClampGeometry({ Width: majorWidth, Height: usableHeight, Left: 8, Top: 8 }));
      // The rest stack vertically in the minor column.
      const rest = records.slice(1);
      // The per-window height.
      const restHeight = rest.length > 0 ? Math.floor((usableHeight - (rest.length - 1) * 8) / rest.length) : 0;
      // Walk them.
      rest.forEach((record, index) => {
        // The geometry.
        geometries.push(ClampGeometry({ Width: minorWidth, Height: restHeight, Left: 8 + majorWidth + 8, Top: 8 + index * (restHeight + 8) }));
      });
    } else {
      // The honest refusal for an unknown layout.
      window.Floatam.Toasts.Show("Unknown tiling layout", "Error", "The layouts are ThreeColumns, Grid2x2 and GoldenRatio");
      // Done.
      return;
    }
    // Apply every geometry (leave maximized first so the fill does not fight the tile).
    records.forEach((record, index) => {
      // Leave maximized.
      if (record.Maximized) {
        // Restore.
        record.ToggleMaximize(true);
      }
      // The geometry.
      const geometry = geometries[index];
      // Apply it.
      record.Root.style.width = geometry.Width + "px";
      // The height.
      record.Root.style.height = geometry.Height + "px";
      // The left.
      record.Root.style.left = geometry.Left + "px";
      // The top.
      record.Root.style.top = geometry.Top + "px";
      // Mark the snap state (a manual drag frees it as usual).
      record.SnapZone = "Tiled";
    });
    // Announce the layout.
    window.Floatam.Toasts.Show(records.length + " window(s) tiled", "Success", layoutName === "ThreeColumns" ? "Three columns" : layoutName === "Grid2x2" ? "2 x 2 grid" : "Golden ratio (61.8 / 38.2)");
  };

  // The Focus Mode state: when ON, every window except the focused one dims (the CSS class on
  // the desktop layer does the dimming; this function only flips the state and the classes).
  let focusModeActive = false;

  // Toggle or set Focus Mode (dim everything but the focused window).
  Windows.SetFocusMode = function (enabledFlag) {
    // Adopt the state.
    focusModeActive = Boolean(enabledFlag);
    // The desktop layer element.
    const desktopLayer = document.getElementById("DesktopLayer");
    // Guard it.
    if (desktopLayer) {
      // The dim class.
      desktopLayer.classList.toggle("FocusModeActive", focusModeActive);
    }
    // Re-apply the lit window (the focused record keeps full brightness).
    ApplyFocusModeClasses();
    // Announce it.
    window.Floatam.Toasts.Show(focusModeActive ? "Focus Mode on" : "Focus Mode off", "Info", focusModeActive ? "Everything but the focused window is dimmed - click a window to move the focus, or toggle Focus Mode off" : "All windows are back to full brightness");
    // Announce for assistive technology too.
    window.Floatam.Utils.Bus.Emit("FocusModeChanged", focusModeActive);
  };

  // Report the Focus Mode state.
  Windows.IsFocusMode = function () {
    // The state.
    return focusModeActive;
  };

  // Apply the Focus Mode classes to every live window (the focused one is lit).
  function ApplyFocusModeClasses() {
    // Nothing to do when off.
    if (!focusModeActive) {
      // Clear every window.
      liveWindows.forEach((record) => record.Root.classList.remove("FocusDimmed"));
      // Done.
      return;
    }
    // Walk the live windows.
    liveWindows.forEach((record) => {
      // The focused (or hover-target) window stays lit.
      const lit = record === focusedRecord;
      // The class.
      record.Root.classList.toggle("FocusDimmed", !lit);
    });
  };

  // The currently focused live window (null when none).
  Windows.Focused = function () {
    // The live focused record or nothing.
    return (focusedRecord && liveWindows.has(focusedRecord.Id)) ? focusedRecord : null;
  };

  // Restore a minimized window by app id and raise it — the dock chip path. This works for EVERY
  // window (registered apps and internal ones like the welcome card): the restore used to route
  // through the app registry, so an unregistered window minimized to a chip could never come back.
  Windows.RestoreById = function (appId) {
    // Look the record up.
    const record = liveWindows.get(appId);
    // Restore and focus when present.
    if (record) {
      // Bring it back from the chip.
      record.Restore();
      // Raise and focus it.
      FocusWindow(record);
    }
  };

  // Resolve the live window record that owns a DOM element (used by the drop router).
  Windows.FromElement = function (element) {
    // Walk up to the owning window root.
    const root = element && element.closest ? element.closest(".FloatWindow") : null;
    // Resolve through the app id the root carries.
    return root ? (liveWindows.get(root.dataset.appId) || null) : null;
  };

  // Refit every live window into the viewport (the shell's compact mode shrinks it live).
  Windows.RefitAll = function () {
    // Refit each live record.
    liveWindows.forEach((record) => RefitWindow(record));
    // Refit the dock's remembered spot too so it never ends up outside the glass.
    if (window.Floatam.Dock && window.Floatam.Dock.Refit) {
      // Ask the dock to re-clamp.
      window.Floatam.Dock.Refit();
    }
  };

  // The viewport changing size refits every window so nothing is ever stranded off-screen.
  window.addEventListener("resize", window.Floatam.Utils.Debounce(() => Windows.RefitAll(), 150));

  // Minimize every open window.
  Windows.MinimizeAll = function () {
    // Minimize each live record.
    liveWindows.forEach((record) => record.Minimize());
  };

  // Arrange all windows in a cascade.
  Windows.ArrangeCascade = function () {
    // Reset the cascade counter for a deterministic arrangement.
    cascadeStep = 0;
    // Arrange each live window.
    liveWindows.forEach((record) => {
      // Restore minimized windows first.
      record.Restore();
      // Exit maximized state.
      if (record.Maximized) {
        // Restore the size.
        record.ToggleMaximize(true);
      }
      // Compute the cascade slot.
      const slot = CascadePosition(record.Root.offsetWidth, record.Root.offsetHeight);
      // Apply the position.
      record.Root.style.left = slot.Left + "px";
      // Apply the top.
      record.Root.style.top = slot.Top + "px";
    });
    // Persist the arrangement in one write, MERGING over the remembered bounds map so the saved
    // spots of closed apps survive (the old whole-map replace silently erased them).
    const allBounds = window.Floatam.Storage.Get("WindowBounds", {});
    // Collect the fresh bounds per live window.
    liveWindows.forEach((record) => {
      // Record the bounds.
      allBounds[record.Id] = ReadBounds(record.Root);
    });
    // Write the map once.
    window.Floatam.Storage.Set("WindowBounds", allBounds);
  };

  // Report the number of live windows.
  Windows.Count = function () {
    // Expose the registry size.
    return liveWindows.size;
  };

  // Report whether a window with the given app id is open.
  Windows.IsOpen = function (appId) {
    // Look it up.
    return liveWindows.has(appId);
  };

  // Report whether a window with the given app id is open AND minimized (the session restore
  // reads this so restored windows keep their minimized state instead of raising).
  Windows.IsMinimized = function (appId) {
    // Read the live record.
    const record = liveWindows.get(appId);
    // Minimized only when the record exists and carries the flag.
    return Boolean(record && record.Minimized);
  };

  // Attach the module to the global namespace.
  window.Floatam.Windows = Windows;
})();
