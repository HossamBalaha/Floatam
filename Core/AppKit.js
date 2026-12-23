// AppKit.js — the shared building blocks every tool app composes its window from: the file tray, the tool
// grid, the output panel, the text editor pane and the confirm dialog. One engine per semantic operation,
// so all seven apps behave identically.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Kit = {};

  // A single overlay host for the confirm dialog.
  let confirmHost = null;

  // The serialized-dialog queue: a second Confirm while one is pending waits its turn instead of
  // wiping the first dialog's buttons (which used to leave the first promise forever unresolved).
  let confirmChain = Promise.resolve();

  // Report whether a confirm dialog is currently on screen (the global shortcuts consult this so
  // Ctrl+K / Ctrl+, never open a hidden input behind the confirm scrim).
  Kit.HasPendingConfirm = function () {
    // The overlay is live exactly while a dialog is showing.
    return Boolean(confirmHost && confirmHost.classList.contains("ConfirmVisible"));
  };

  // Ask a destructive-action question; resolves true only on explicit confirmation. Concurrent
  // calls are serialized: each dialog shows only after the previous one resolved.
  Kit.Confirm = function (titleText, bodyText) {
    // Honor the general switch: when the user disabled confirmations, proceed.
    const general = window.Floatam.Storage.Get("General", {});
    // Skip the dialog when disabled.
    if (general.ConfirmDestructive === false) {
      // Resolve immediately.
      return Promise.resolve(true);
    }
    // The dialog runner (built once per call, shown when its turn arrives).
    const runDialog = () => new Promise((resolve) => {
      // Build the host on first use.
      if (!confirmHost) {
        // Create the overlay.
        confirmHost = document.createElement("div");
        // Mark it.
        confirmHost.className = "ConfirmOverlay";
        // Announce the dialog.
        confirmHost.setAttribute("role", "dialog");
        // Mark it modal.
        confirmHost.setAttribute("aria-modal", "true");
        // Attach it.
        document.body.appendChild(confirmHost);
      }
      // Remember the invoker so focus returns to it on resolve.
      const invoker = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      // Clear any stale content.
      confirmHost.textContent = "";
      // Name the dialog for assistive technology (an unnamed dialog is invisible to screen readers).
      confirmHost.setAttribute("aria-label", titleText);
      // Show the overlay.
      confirmHost.classList.add("ConfirmVisible");
      // Build the box.
      const box = document.createElement("div");
      // Mark it.
      box.className = "ConfirmBox";
      // Build the title.
      const title = document.createElement("h3");
      // Set the text.
      title.textContent = titleText;
      // Attach it.
      box.appendChild(title);
      // Build the body.
      const body = document.createElement("p");
      // Set the text.
      body.textContent = bodyText;
      // Attach it.
      box.appendChild(body);
      // Build the actions row.
      const actions = document.createElement("div");
      // Mark it.
      actions.className = "ConfirmActions";
      // The shared settle path: hide, restore focus, resolve.
      const settle = (answer) => {
        // Hide the overlay.
        confirmHost.classList.remove("ConfirmVisible");
        // Return focus to the invoker when it is still on screen.
        if (invoker && document.contains(invoker)) {
          // Focus it.
          invoker.focus({ preventScroll: true });
        }
        // Resolve with the answer.
        resolve(answer);
      };
      // The cancel button.
      const cancelButton = document.createElement("button");
      // Mark it.
      cancelButton.className = "ActionButton";
      // Set the type.
      cancelButton.type = "button";
      // Set the label.
      cancelButton.textContent = "Cancel";
      // Wire the resolution.
      cancelButton.addEventListener("click", () => settle(false));
      // Attach it.
      actions.appendChild(cancelButton);
      // The confirm button.
      const confirmButton = document.createElement("button");
      // Mark it with the danger style.
      confirmButton.className = "ActionButton ActionButtonDanger";
      // Set the type.
      confirmButton.type = "button";
      // Set the label.
      confirmButton.textContent = "Confirm";
      // Wire the resolution.
      confirmButton.addEventListener("click", () => settle(true));
      // Attach it.
      actions.appendChild(confirmButton);
      // Attach the actions.
      box.appendChild(actions);
      // Attach the box.
      confirmHost.appendChild(box);
      // Focus the cancel button (the safe default).
      cancelButton.focus();
      // Tab stays inside the dialog (a modal must trap focus); Escape resolves negatively.
      confirmHost.onkeydown = (event) => {
        // Check the key.
        if (event.key === "Escape") {
          // Stop the default.
          event.preventDefault();
          // Settle negatively.
          settle(false);
        }
        // Trap the Tab key inside the dialog (Shift+Tab included).
        if (event.key === "Tab") {
          // Stop the default page-wide move.
          event.preventDefault();
          // The two focusable buttons in order.
          const focusables = [cancelButton, confirmButton];
          // The current index.
          const current = focusables.indexOf(document.activeElement);
          // Move forward (or wrap to the first from the last).
          const next = event.shiftKey ? (current <= 0 ? focusables.length - 1 : current - 1) : (current === focusables.length - 1 ? 0 : current + 1);
          // Focus the target.
          focusables[next].focus();
        }
      };
    });
    // Queue the dialog behind any pending one; the chain itself never breaks on answers.
    const answer = confirmChain.then(runDialog, runDialog);
    // Keep the chain alive regardless of the outcome.
    confirmChain = answer.then(() => undefined, () => undefined);
    // Hand the answer to the caller.
    return answer;
  };

  // Build a file tray: a drop zone, a pick button and the loaded file chips.
  // The returned controller exposes Files(), Handles(), SetFiles(), Subscribe() and Refresh().
  Kit.BuildFileTray = function (trayHost, acceptList, multiple) {
    // Create the controller state.
    const state = { FileList: [], HandleMap: new Map(), Listeners: [] };
    // Build the drop zone.
    const dropZone = document.createElement("div");
    // Mark it.
    dropZone.className = "DropZone";
    // Announce the status.
    dropZone.setAttribute("role", "button");
    // Label it.
    dropZone.setAttribute("aria-label", "Drop files here or click to pick");
    // Make it focusable.
    dropZone.setAttribute("tabindex", "0");
    // Build the zone icon.
    const zoneIcon = window.Floatam.Icons.Get("Upload", 22);
    // Attach it.
    dropZone.appendChild(zoneIcon);
    // Build the zone label.
    const zoneLabel = document.createElement("span");
    // Set the text.
    zoneLabel.textContent = "Drop files here — or click to pick";
    // Attach it.
    dropZone.appendChild(zoneLabel);
    // Build the hidden picker input (the accessible and testable path).
    const hiddenInput = document.createElement("input");
    // Mark it for tests.
    hiddenInput.className = "HiddenFileInput";
    // Configure it.
    hiddenInput.type = "file";
    // Apply the accept list.
    if (acceptList) {
      // Set the accept attribute.
      hiddenInput.setAttribute("accept", acceptList);
    }
    // Enable multiple files when requested.
    if (multiple !== false) {
      // Set the attribute.
      hiddenInput.setAttribute("multiple", "multiple");
    }
    // Wire the change.
    hiddenInput.addEventListener("change", () => {
      // Load the chosen files.
      controller.SetFiles(Array.from(hiddenInput.files || []), []);
      // Reset the input so the same file can be re-picked.
      hiddenInput.value = "";
    });
    // Attach the input.
    dropZone.appendChild(hiddenInput);
    // Open the picker on click.
    dropZone.addEventListener("click", (event) => {
      // Ignore presses on the input itself.
      if (event.target === hiddenInput) {
        // Let it work.
        return;
      }
      // Open the picker.
      hiddenInput.click();
    });
    // Open the picker on Enter for keyboard users.
    dropZone.addEventListener("keydown", (event) => {
      // Enter and space activate.
      if (event.key === "Enter" || event.key === " ") {
        // Stop the default.
        event.preventDefault();
        // Open the picker.
        hiddenInput.click();
      }
    });
    // Highlight the zone during file hovers.
    dropZone.addEventListener("dragover", (event) => {
      // Allow the drop.
      event.preventDefault();
      // Add the highlight class.
      dropZone.classList.add("DropZoneActive");
    });
    // Clear the highlight (a leave into the zone's own children is not a real leave).
    dropZone.addEventListener("dragleave", (event) => {
      // Ignore leaves that land inside the zone itself (the icon/label crossing used to flicker).
      if (event.relatedTarget && dropZone.contains(event.relatedTarget)) {
        // Not a real exit.
        return;
      }
      // Remove it.
      dropZone.classList.remove("DropZoneActive");
    });
    // Accept the drop.
    dropZone.addEventListener("drop", async (event) => {
      // Stop the desktop router from also handling it.
      event.preventDefault();
      event.stopPropagation();
      // Clear the highlight.
      dropZone.classList.remove("DropZoneActive");
      // Clear the desktop-level drop hint too (this zone owns the drop now).
      if (window.Floatam.Desktop && window.Floatam.Desktop.ClearDropHint) {
        // Drop the big overlay.
        window.Floatam.Desktop.ClearDropHint();
      }
      // Collect the files.
      const dropped = Array.from(event.dataTransfer.files);
      // Extract handles when the browser provides them.
      const items = Array.from(event.dataTransfer.items || []);
      // Resolve the handles.
      const handles = await Promise.all(items.map((item) => window.Floatam.FileBridge.HandleFromDrop(item)));
      // Load them.
      controller.SetFiles(dropped, handles.filter(Boolean));
    });
    // Attach the drop zone.
    trayHost.appendChild(dropZone);
    // Build the chips lane.
    const chipsLane = document.createElement("div");
    // Mark it.
    chipsLane.className = "FileChips";
    // Attach it.
    trayHost.appendChild(chipsLane);
    // Define the controller.
    const controller = {
      // Read the current file list.
      Files: () => state.FileList,
      // Read the handle map keyed by the File OBJECT (identity): two same-named files used to
      // cross-wire each other's handles under a name key, moving one file's bytes but deleting
      // the other's original. Look handles up with Handles().get(file).
      Handles: () => state.HandleMap,
      // Read the handle for one file (a small convenience over the identity-keyed map).
      HandleFor: (file) => (file ? state.HandleMap.get(file) || null : null),
      // Subscribe to tray changes.
      Subscribe: (listener) => {
        // Register the listener.
        state.Listeners.push(listener);
      },
      // Replace the loaded files and refresh.
      SetFiles: (fileList, handleList) => {
        // Store the files.
        state.FileList = fileList || [];
        // Rebuild the handle map keyed by file identity, pairing one-to-one in order (duplicate
        // names pair with duplicate handles one-to-one, never all with the first).
        state.HandleMap = new Map();
        // The unpaired handle pool (spliced as pairs form).
        const pool = (handleList || []).slice();
        // Pair each file with the next unused same-named handle.
        state.FileList.forEach((file) => {
          // Find the first unused handle with the same name.
          const index = pool.findIndex((handle) => handle && handle.name === file.name);
          // Pair when found.
          if (index !== -1) {
            // Bind the handle to this exact file object.
            state.HandleMap.set(file, pool[index]);
            // Remove the handle from the pool so the next same-named file takes the next one.
            pool.splice(index, 1);
          }
        });
        // Refresh the chips.
        Refresh();
        // Notify the listeners.
        state.Listeners.forEach((listener) => {
          // Deliver defensively.
          try {
            // Call it.
            listener(state.FileList);
          } catch (listenerError) {
            // Log and continue.
            console.error("Tray listener failed:", listenerError);
          }
        });
      },
      // Access the drop zone element (used by the FilesDelivered bus wiring).
      DropZone: dropZone
    };
    // Refresh the chips lane from the state.
    function Refresh() {
      // Clear the lane.
      chipsLane.textContent = "";
      // Show the empty hint when no files are loaded.
      if (state.FileList.length === 0) {
        // Done; CSS keeps the lane hidden.
        return;
      }
      // Add one chip per file.
      state.FileList.forEach((file) => {
        // Build the chip.
        const chip = document.createElement("span");
        // Mark it.
        chip.className = "FileChip";
        // Mark in-place capability.
        if (state.HandleMap.has(file)) {
          // Flag it.
          chip.classList.add("FileChipInPlace");
        }
        // Insert the file icon.
        chip.appendChild(window.Floatam.Icons.Get("File", 13));
        // Build the name element.
        const nameElement = document.createElement("span");
        // Set the name.
        nameElement.textContent = file.name;
        // Attach it.
        chip.appendChild(nameElement);
        // Build the size element.
        const sizeElement = document.createElement("small");
        // Set the size.
        sizeElement.textContent = window.Floatam.Utils.FormatBytes(file.size);
        // Attach it.
        chip.appendChild(sizeElement);
        // Build the remove button.
        const removeButton = document.createElement("button");
        // Mark it.
        removeButton.className = "FileChipRemove";
        // Label it.
        removeButton.setAttribute("aria-label", "Remove " + file.name + " from the tray");
        // Set the type.
        removeButton.type = "button";
        // Insert the icon.
        removeButton.appendChild(window.Floatam.Icons.Get("Close", 11));
        // Wire the removal.
        removeButton.addEventListener("click", () => {
          // Drop the file from the list.
          state.FileList = state.FileList.filter((item) => item !== file);
          // Drop its handle too (a removed file must never keep a live in-place handle behind).
          state.HandleMap.delete(file);
          // Refresh.
          Refresh();
          // Notify (defensively, like every listener path).
          state.Listeners.forEach((listener) => {
            try {
              listener(state.FileList);
            } catch (listenerError) {
              console.error("Tray listener failed:", listenerError);
            }
          });
        });
        // Attach the remove button.
        chip.appendChild(removeButton);
        // The contextual quick-actions menu: right-click a file chip for the five most probable
        // tools for THAT file type (the probability table ranks per extension; the deep links
        // open the owning app and flash the tool card).
        window.Floatam.Menus.AttachContextMenu(chip, () => {
          // The extension (lowercased, dotless; empty for extensionless files).
          const extension = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "";
          // The ranking table: the five tools that statistically fit each file family. The
          // entries are [appId, toolId] pairs; the table is walked best-match-first.
          const quickActions = window.Floatam.Utils.QuickActionsFor(extension);
          // Build the menu items from the pairs.
          const items = [
            // The header names the file.
            { Kind: "Header", Label: file.name },
            // A separator.
            { Kind: "Separator" }
          ];
          // Append every resolved pair.
          quickActions.forEach((pair) => {
            // Look the app up.
            const appDef = window.Floatam.GetApp(pair.App);
            // Resolve the tool.
            const toolDef = appDef && (appDef.Tools || []).find((tool) => tool.Id === pair.Tool);
            // Keep only live pairs.
            if (appDef && toolDef) {
              // Add the item.
              items.push({ Label: toolDef.Label, Icon: toolDef.Icon, Tooltip: "Open " + appDef.Title + " at this tool", Action: () => window.Floatam.OpenTool(pair.App, pair.Tool) });
            }
          });
          // The honest empty fallback (no family matched).
          if (items.length === 2) {
            // The fallback item.
            items.push({ Label: "Open All Apps", Icon: "AppGrid", Action: () => window.Floatam.Palette.Open() });
          }
          // Hand the items back.
          return items;
        });
        // Attach the chip.
        chipsLane.appendChild(chip);
      });
    }
    // Return the controller.
    return controller;
  };

  // Build the tool grid: one card per tool, deep-linkable through data attributes.
  Kit.BuildToolGrid = function (gridHost, appDef, runHandler) {
    // Add one card per tool.
    appDef.Tools.forEach((toolDef) => {
      // Build the card.
      const card = document.createElement("button");
      // Mark it.
      card.className = "ToolCard";
      // Identify the tool for deep links.
      card.dataset.toolId = toolDef.Id;
      // Set the type.
      card.type = "button";
      // Announce the tool cleanly (label + description) instead of the concatenated visible
      // text (label + hint + description all rolled into the accessible name before).
      card.setAttribute("aria-label", toolDef.Label + (toolDef.Description ? ". " + toolDef.Description : ""));
      // Attach the tooltip through the shared channel.
      window.Floatam.Utils.AttachTooltip(card, toolDef.Description || toolDef.Label);
      // Build the icon slot.
      const iconSlot = document.createElement("span");
      // Mark it.
      iconSlot.className = "ToolCardIcon";
      // Hide the decorative icon from assistive technology (the aria-label carries the meaning).
      iconSlot.setAttribute("aria-hidden", "true");
      // Insert the icon.
      iconSlot.appendChild(window.Floatam.Icons.Get(toolDef.Icon, 20));
      // Attach it.
      card.appendChild(iconSlot);
      // Build the label.
      const label = document.createElement("span");
      // Mark it.
      label.className = "ToolCardLabel";
      // Set the text.
      label.textContent = toolDef.Label;
      // Attach it.
      card.appendChild(label);
      // Build the original-name hint — only when the remodeled label actually differs from the
      // original suite's name ("Move to Downloads was: Move to Downloads" was pure noise).
      if (toolDef.Original && toolDef.Original !== toolDef.Label) {
        // Build the hint.
        const hint = document.createElement("small");
        // Mark it.
        hint.className = "ToolCardHint";
        // Set the original menu label.
        hint.textContent = "was: " + toolDef.Original;
        // Attach it.
        card.appendChild(hint);
      }
      // Wire the run.
      card.addEventListener("click", () => runHandler(toolDef, card));
      // Attach the card.
      gridHost.appendChild(card);
    });
  };

  // Build an output panel: a result area with copy, save and download actions.
  Kit.BuildOutputPanel = function (panelHost) {
    // Create the state.
    const state = { Blob: null, Text: "", Name: "FloatamOutput.txt" };
    // Build the header row.
    const header = document.createElement("div");
    // Mark it.
    header.className = "OutputHeader";
    // The title.
    const title = document.createElement("span");
    // Set it.
    title.textContent = "Result";
    // Attach it.
    header.appendChild(title);
    // The actions row.
    const actions = document.createElement("div");
    // Mark it.
    actions.className = "OutputActions";
    // The copy button.
    const copyButton = document.createElement("button");
    // Mark it.
    copyButton.className = "MiniButton";
    // Set the type.
    copyButton.type = "button";
    // Label it.
    copyButton.setAttribute("aria-label", "Copy result to clipboard");
    // Insert the icon.
    copyButton.appendChild(window.Floatam.Icons.Get("Copy", 13));
    // Append the label.
    copyButton.appendChild(document.createTextNode("Copy"));
    // Wire the copy.
    copyButton.addEventListener("click", async () => {
      // Copy the text.
      const copied = await window.Floatam.Utils.CopyToClipboard(state.Text);
      // Report.
      window.Floatam.Toasts.Show(copied ? "Copied to clipboard" : "Copy blocked", copied ? "Success" : "Error");
    });
    // Attach it.
    actions.appendChild(copyButton);
    // The save button.
    const saveButton = document.createElement("button");
    // Mark it.
    saveButton.className = "MiniButton";
    // Set the type.
    saveButton.type = "button";
    // Label it.
    saveButton.setAttribute("aria-label", "Save result to a file");
    // Insert the icon.
    saveButton.appendChild(window.Floatam.Icons.Get("Save", 13));
    // Append the label.
    saveButton.appendChild(document.createTextNode("Save"));
    // Wire the save.
    saveButton.addEventListener("click", async () => {
      // Guard empty output.
      if (!state.Blob) {
        // Nothing to save.
        window.Floatam.Toasts.Show("Nothing to save yet", "Error");
        // Done.
        return;
      }
      // Save through the bridge.
      const outcome = await window.Floatam.FileBridge.SaveBlob(state.Blob, state.Name);
      // Report the real outcome (every other save path toasts; this one used to stay silent).
      if (outcome && outcome.Saved) {
        // Saved.
        window.Floatam.Toasts.Show("Saved", "Success", outcome.Via === "Download" ? "Downloaded through the browser" : "Written through the save picker");
      } else if (outcome && outcome.Via === "Cancelled") {
        // The user closed the picker.
        window.Floatam.Toasts.Show("Save cancelled", "Info");
      } else if (outcome && outcome.Error) {
        // A real failure.
        window.Floatam.Toasts.Show("Save failed", "Error", outcome.Error);
      }
    });
    // Attach it.
    actions.appendChild(saveButton);
    // The speak button.
    const speakButton = document.createElement("button");
    // Mark it.
    speakButton.className = "MiniButton";
    // Set the type.
    speakButton.type = "button";
    // Label it.
    speakButton.setAttribute("aria-label", "Read the result aloud");
    // Insert the icon.
    speakButton.appendChild(window.Floatam.Icons.Get("Volume", 13));
    // Append the label.
    speakButton.appendChild(document.createTextNode("Read"));
    // Track whether this panel's speech is currently playing so the one button toggles
    // between starting the reading and cancelling it (clicking Read again used to queue a
    // second, overlapping utterance instead of stopping the first).
    let speaking = false;
    // Flip the button back to its idle "Read" look.
    function ResetSpeakButton() {
      // No longer speaking.
      speaking = false;
      // Restore the idle icon.
      speakButton.replaceChildren(window.Floatam.Icons.Get("Volume", 13), document.createTextNode("Read"));
      // Restore the idle label.
      speakButton.setAttribute("aria-label", "Read the result aloud");
      // Restore the idle tooltip.
      window.Floatam.Utils.AttachTooltip(speakButton, "Read the result aloud with the chosen voice");
    }
    // Flip the button into its active "Stop" look.
    function ArmStopButton() {
      // Now speaking.
      speaking = true;
      // Swap to the stop icon.
      speakButton.replaceChildren(window.Floatam.Icons.Get("Close", 13), document.createTextNode("Stop"));
      // Swap the label for assistive technology.
      speakButton.setAttribute("aria-label", "Stop reading aloud");
      // Swap the tooltip too.
      window.Floatam.Utils.AttachTooltip(speakButton, "Stop the current reading");
    }
    // Wire the toggle.
    speakButton.addEventListener("click", () => {
      // Guard the API.
      if (!window.speechSynthesis) {
        // Honest refusal.
        window.Floatam.Toasts.Show("Speech unavailable", "Error", "This browser does not expose the speech synthesis API");
        // Done.
        return;
      }
      // The second click cancels the first: flip back to idle and cancel every queued utterance.
      if (speaking) {
        // Cancel the reading.
        window.speechSynthesis.cancel();
        // Restore the idle button.
        ResetSpeakButton();
        // Done.
        return;
      }
      // Guard empty text.
      if (!state.Text) {
        // Nothing to speak.
        window.Floatam.Toasts.Show("Nothing to read yet", "Error");
        // Done.
        return;
      }
      // Read the voice settings.
      const voice = window.Floatam.Storage.Get("Voice", { VoiceName: "", Rate: 1 });
      // Create the utterance.
      const utterance = new SpeechSynthesisUtterance(state.Text.slice(0, 4000));
      // Apply the chosen voice.
      const chosen = window.speechSynthesis.getVoices().find((candidate) => candidate.name === voice.VoiceName);
      // Apply it.
      if (chosen) {
        // Use it.
        utterance.voice = chosen;
      }
      // Apply the rate.
      utterance.rate = voice.Rate || 1;
      // Return to the idle button when the reading finishes on its own (or is ended by the engine).
      utterance.onend = ResetSpeakButton;
      // An engine-side error also returns to the idle button (never a stuck Stop).
      utterance.onerror = ResetSpeakButton;
      // Arm the Stop look before the first sound.
      ArmStopButton();
      // Speak.
      window.speechSynthesis.speak(utterance);
    });
    // Stop this panel's reading when its window closes (a closed window used to leave an
    // unstoppable reading running with its Stop button gone). The listener removes itself
    // once its panel is gone so repeated window builds never stack stale handlers.
    const releaseCloseListener = window.Floatam.Utils.Bus.On("WindowClosed", () => {
      // Stay armed while the panel is still on screen.
      if (panelHost.isConnected) {
        // Keep listening.
        return;
      }
      // Cancel a live reading whose Stop button just vanished.
      if (speaking && window.speechSynthesis) {
        // Cancel the orphaned reading.
        window.speechSynthesis.cancel();
        // Restore the idle state.
        ResetSpeakButton();
      }
      // The panel is gone: release this listener for good.
      releaseCloseListener();
    });
    // Attach it.
    actions.appendChild(speakButton);
    // Attach the actions.
    header.appendChild(actions);
    // Attach the header.
    panelHost.appendChild(header);
    // Build the result area.
    const resultArea = document.createElement("pre");
    // Mark it.
    resultArea.className = "OutputArea";
    // Announce it.
    resultArea.setAttribute("role", "output");
    // Set the empty-state text.
    resultArea.textContent = "Run a tool to see its result here.";
    // Attach it.
    panelHost.appendChild(resultArea);
    // Return the controller.
    return {
      // Show a text result.
      ShowText: (text, suggestedName) => {
        // Store the text.
        state.Text = String(text);
        // Build the blob.
        state.Blob = new Blob([state.Text], { type: "text/plain;charset=utf-8" });
        // Remember the suggested name.
        state.Name = suggestedName || state.Name;
        // Render the text.
        resultArea.textContent = state.Text;
      },
      // Show a binary result (preview line + downloadable blob).
      ShowBlob: (blob, previewText, suggestedName) => {
        // Store the blob.
        state.Blob = blob;
        // Store the preview text.
        state.Text = previewText || "";
        // Remember the name.
        state.Name = suggestedName || state.Name;
        // Render the preview.
        resultArea.textContent = state.Text;
      },
      // Access the raw result area element.
      Area: resultArea
    };
  };

  // Build the empty-state card with an action slot.
  Kit.BuildEmptyState = function (host, iconName, titleText, bodyText, actionLabel, actionHandler) {
    // Build the card.
    const card = document.createElement("div");
    // Mark it.
    card.className = "EmptyState";
    // Insert the icon.
    card.appendChild(window.Floatam.Icons.Get(iconName, 26));
    // The title.
    const title = document.createElement("h3");
    // Set it.
    title.textContent = titleText;
    // Attach it.
    card.appendChild(title);
    // The body.
    const body = document.createElement("p");
    // Set it.
    body.textContent = bodyText;
    // Attach it.
    card.appendChild(body);
    // The action slot.
    if (actionLabel && actionHandler) {
      // Build the button.
      const action = document.createElement("button");
      // Mark it.
      action.className = "ActionButton ActionButtonPrimary";
      // Set the type.
      action.type = "button";
      // Set the label.
      action.textContent = actionLabel;
      // Wire it.
      action.addEventListener("click", actionHandler);
      // Attach it.
      card.appendChild(action);
    }
    // Attach the card.
    host.appendChild(card);
    // Return it.
    return card;
  };

  // Attach the module to the global namespace.
  window.Floatam.AppKit = Kit;
})();
