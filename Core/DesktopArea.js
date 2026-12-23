// DesktopArea.js — the desktop surface: wallpaper, the global drop router and the desktop context menu.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Desktop = {};

  // The extension routing table that maps dropped files to the best app.
  const RoutingTable = [
    // Images route to the Image Studio.
    { AppId: "ImageMedia", Extensions: ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "ico", "avif"] },
    // Archives route to the Archive app.
    { AppId: "Archive", Extensions: ["zip"] },
    // Structured data routes to the Encoding app.
    { AppId: "TextEncode", Extensions: ["json", "b64", "url"] },
    // Video and audio route to the File Inspector.
    { AppId: "FileInfo", Extensions: ["mp4", "webm", "mov", "mkv", "avi", "mp3", "wav", "ogg", "m4a"] },
    // Text-like files route to the Text Workbench.
    { AppId: "TextFormat", Extensions: ["txt", "md", "csv", "log", "xml", "yml", "yaml", "ini", "cfg", "html", "css", "js", "ts", "py", "ps1"] }
  ];

  // Pick the best app for a dropped file list (the most frequent match wins; FileOps is the fallback).
  function RouteFiles(fileList) {
    // Count the routing votes per app.
    const votes = {};
    // Vote per file.
    fileList.forEach((file) => {
      // Extract the lowercase extension.
      const extension = (file.name.split(".").pop() || "").toLowerCase();
      // Find the routing row that claims it.
      const row = RoutingTable.find((candidate) => candidate.Extensions.indexOf(extension) !== -1);
      // Count the vote when a row matched.
      if (row) {
        // Increment the app's count.
        votes[row.AppId] = (votes[row.AppId] || 0) + 1;
      } else {
        // Unknown types vote for File Operations.
        votes.FileOps = (votes.FileOps || 0) + 1;
      }
    });
    // Find the app with the most votes.
    let bestApp = "FileOps";
    // Track the top count.
    let bestCount = -1;
    // Iterate the votes.
    Object.keys(votes).forEach((appId) => {
      // Compare against the current best.
      if (votes[appId] > bestCount) {
        // Take the lead.
        bestApp = appId;
        // Remember the count.
        bestCount = votes[appId];
      }
    });
    // Return the winner.
    return bestApp;
  }

  // The desktop context-menu items, exposed so the status footer can serve the same menu on
  // right-click (the footer carries the desktop menu in every mode, next to the shell title bar's
  // caption cluster).
  Desktop.DesktopMenuItems = function () {
    // The same list the desktop surface serves.
    return [
      // The palette shortcut.
      { Label: "Open Command Palette", Icon: "Command", Shortcut: "Ctrl+K", Action: () => window.Floatam.Palette.Open() },
      // A visual separator.
      { Kind: "Separator" },
      // The quick arrangement actions.
      { Label: "Arrange Windows (Cascade)", Icon: "Layers", Action: () => window.Floatam.Windows.ArrangeCascade() },
      // Minimize everything for a clean desktop.
      { Label: "Minimize All Windows", Icon: "Minimize", Action: () => window.Floatam.Windows.MinimizeAll() },
      // Close everything.
      { Label: "Close All Windows", Icon: "Close", Danger: true, Action: () => window.Floatam.Windows.CloseAll() },
      // Another separator.
      { Kind: "Separator" },
      // The appearance toggle.
      { Label: "Toggle Light / Dark", Icon: "Sun", Action: () => window.Floatam.ThemeEngine.ToggleLightDark() },
      // The settings dialog.
      { Label: "Settings", Icon: "Settings", Shortcut: "Ctrl+,", Action: () => window.Floatam.Settings.Open() },
      // The about window.
      { Label: "About Floatam", Icon: "Info", Action: () => window.Floatam.OpenApp("About") }
    ];
  };

  // Initialize the desktop surface.
  Desktop.Init = function () {
    // Grab the desktop layer element.
    const layer = document.getElementById("DesktopLayer");
    // Guard against a missing layer.
    if (!layer) {
      // Nothing to wire.
      return;
    }
    // The tutorial-mode hint bar: a slim guide strip at the top of the desktop that names the
    // drop zones, the FSA requirement and the core shortcuts while the mode is on (the switch
    // lives in Settings, General; the bar builds and tears down through the bus event).
    let tutorialBar = null;
    // Build (or rebuild) the bar.
    function ReflectTutorialMode(enabled) {
      // Remove the existing bar first (an off-on flip rebuilds it cleanly).
      if (tutorialBar) {
        // Remove it.
        tutorialBar.remove();
        // Forget it.
        tutorialBar = null;
      }
      // Only build when on.
      if (!enabled) {
        // Done.
        return;
      }
      // The bar.
      tutorialBar = document.createElement("div");
      // Mark it.
      tutorialBar.className = "TutorialBar";
      // The label.
      tutorialBar.setAttribute("role", "status");
      // The guide text (the FSA caveat is honest about Firefox and Safari).
      tutorialBar.textContent = "Tutorial mode — drop files anywhere on this desktop and they route by type (a window's tray loads them directly). In-place edits need the File System Access API (Chrome or Edge; Firefox and Safari fall back to downloads). Ctrl+K searches every tool; right-click anything for its menu; drag windows by their title bars.";
      // Mount it above everything except the shell bar and toasts.
      document.body.appendChild(tutorialBar);
    }
    // Reflect the saved state at boot.
    const generalAtBoot = window.Floatam.Storage.Get("General", {});
    // Build when saved on.
    ReflectTutorialMode(generalAtBoot.TutorialMode === true);
    // Follow the settings switch live.
    window.Floatam.Utils.Bus.On("TutorialModeChanged", (payload) => {
      // Reflect it.
      ReflectTutorialMode(payload && payload.Enabled === true);
    });
    // Wire the desktop context menu (right-click). The shell title bar is the only drag surface
    // in the whole app, so right-clicking the bare desktop serves the themed Floatam menu in every
    // mode — the web build and the desktop shell behave identically here.
    window.Floatam.Menus.AttachContextMenu(layer, () => {
      // Serve the desktop list fresh at every right-click.
      return Desktop.DesktopMenuItems();
    });
    // Wire the global drag-and-drop router. The overlay must NEVER get stranded: a capture-phase
    // drop/dragend listener always clears it (app drop zones stop propagation on the bubble path), and
    // a freshness watchdog hides it when no dragover arrived for 350ms (cancelled drags, drops into
    // native zones, Esc while dragging).
    let dragDepth = 0;
    // The last dragover timestamp.
    let lastDragOverAt = 0;
    // The watchdog interval handle.
    let watchdogId = null;
    // Hide the drop hint.
    function ClearDropHint() {
      // Reset the nesting counter.
      dragDepth = 0;
      // Drop the overlay class.
      layer.classList.remove("DesktopDropActive");
      // Drop the over-window variant.
      layer.classList.remove("DesktopDropOverWindow");
      // Stop the watchdog.
      if (watchdogId !== null) {
        // Clear it.
        clearInterval(watchdogId);
        // Forget the handle.
        watchdogId = null;
      }
    }
    // Expose the clear path so app drop zones can clear the hint after handling their own drop.
    Desktop.ClearDropHint = ClearDropHint;
    // Show the drop hint while files are dragged over the desktop.
    window.addEventListener("dragenter", (event) => {
      // Only react to file drags.
      if (!event.dataTransfer || Array.from(event.dataTransfer.types || []).indexOf("Files") === -1) {
        // Ignore other drags.
        return;
      }
      // Count the nested enters.
      dragDepth += 1;
      // Toggle the overlay class on the layer.
      layer.classList.add("DesktopDropActive");
      // Arm the freshness watchdog when it is not running yet.
      if (watchdogId === null) {
        // Remember the start.
        lastDragOverAt = Date.now();
        // Run the watchdog.
        watchdogId = setInterval(() => {
          // Hide the hint when no dragover arrived recently (the drag ended anywhere, even quietly).
          if (Date.now() - lastDragOverAt > 350) {
            // Clear everything.
            ClearDropHint();
          }
        }, 200);
      }
    });
    // Clear the hint when the drag leaves (only file drags keep the counter honest).
    window.addEventListener("dragleave", (event) => {
      // Non-file drags never incremented the counter.
      if (event.dataTransfer && Array.from(event.dataTransfer.types || []).indexOf("Files") === -1) {
        // Ignore them.
        return;
      }
      // Decrement the nesting.
      dragDepth -= 1;
      // Clear when fully left.
      if (dragDepth <= 0) {
        // Reset the counter.
        dragDepth = 0;
        // Remove the overlay class.
        layer.classList.remove("DesktopDropActive");
        // Remove the over-window variant too.
        layer.classList.remove("DesktopDropOverWindow");
      }
    });
    // Prevent the default browser behavior of opening dropped files, refresh the watchdog, and hide
    // the big overlay while the pointer is over an app window (its own drop zone highlights there).
    window.addEventListener("dragover", (event) => {
      // Only for file drags.
      if (event.dataTransfer && Array.from(event.dataTransfer.types || []).indexOf("Files") !== -1) {
        // Allow the drop.
        event.preventDefault();
        // Refresh the watchdog timestamp.
        lastDragOverAt = Date.now();
        // Check whether the drag hovers an app window.
        const overWindow = Boolean(event.target.closest && event.target.closest(".FloatWindow"));
        // Toggle the over-window variant (CSS hides the big message; the window's zone highlights).
        layer.classList.toggle("DesktopDropOverWindow", overWindow);
      }
    });
    // The capture-phase safety net: no matter where the drop lands (app zones stop propagation) or
    // how the drag ends, the overlay state is always cleared first.
    window.addEventListener("drop", () => ClearDropHint(), true);
    // A drag ending on the source side (dragend) clears it too.
    window.addEventListener("dragend", () => ClearDropHint(), true);
    // The window losing focus mid-drag (Alt+Tab away, a OS dialog taking over) also retires the
    // hint: without this, dropping files and immediately switching windows left the dashed
    // "still dragging" overlay on the desktop until the next drag.
    window.addEventListener("blur", () => ClearDropHint());
    // Route the actual drop.
    window.addEventListener("drop", async (event) => {
      // Only handle file drops.
      if (!event.dataTransfer || event.dataTransfer.files.length === 0) {
        // Nothing to route.
        return;
      }
      // Allow the drop (prevent the browser opening the file).
      event.preventDefault();
      // Collect the dropped files.
      const dropped = Array.from(event.dataTransfer.files);
      // Drops that landed inside an app window belong to that window's app when it is a registered
      // tool app (its drop zone handles its own tray; anywhere else inside the window still routes
      // the files to that app). Internal windows like the welcome card have no app, so those fall
      // through to the type router instead of erroring on an unknown id.
      const windowRecord = event.target.closest ? window.Floatam.Windows.FromElement(event.target) : null;
      // The owner is only trusted when the registry knows it.
      const ownerApp = (windowRecord && window.Floatam.GetApp(windowRecord.Id) && windowRecord.Id !== "About") ? windowRecord.Id : null;
      // Resolve the target app: the owning window first, then the type router.
      const targetApp = ownerApp || RouteFiles(dropped);
      // Extract handles for the dropped items when the browser provides them.
      const items = Array.from(event.dataTransfer.items || []);
      // Collect the file handles asynchronously.
      const handles = await Promise.all(items.map((item) => window.Floatam.FileBridge.HandleFromDrop(item)));
      // Open (or focus) the target app.
      window.Floatam.OpenApp(targetApp);
      // Hand the files (and any handles) to the app through the bus.
      window.Floatam.Utils.Bus.Emit("FilesDelivered", { AppId: targetApp, Files: dropped, Handles: handles.filter(Boolean) });
      // Tell the user where the files went.
      const appDef = window.Floatam.GetApp(targetApp);
      // Announce the routing honestly (window delivery and type routing say so).
      window.Floatam.Toasts.Show("Opened in " + (appDef ? appDef.Title : targetApp), "Info", dropped.length + " file(s) " + (ownerApp ? "delivered to the open window" : "routed by type"));
    });
  };

  // Attach the module to the global namespace.
  window.Floatam.Desktop = Desktop;
})();
