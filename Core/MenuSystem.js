// MenuSystem.js — the animated menu engine: menu bars, dropdowns, submenus, context menus and popovers.
// Contract from the menu-bar pattern: hover-to-open with a short delay, hover-to-switch while a menu is open,
// real arrow-key navigation (left/right between triggers, up/down within items, Home/End, wraparound),
// three-way close (Escape re-focusing the trigger, one outside click, a visible affordance),
// tooltips rendered on disabled items too, and a staggered entry animation for every dropdown item.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Menus = {};

  // The hover delay before a menu opens on plain hover (milliseconds).
  const HoverOpenDelayMs = 130;

  // The grace period before an open menu closes after the pointer leaves (milliseconds).
  const LeaveGraceMs = 300;

  // Hold the currently open dropdown state shared by the whole menu system.
  const openState = {
    // The dropdown element currently shown.
    Panel: null,
    // The trigger element the dropdown belongs to.
    Trigger: null,
    // The menu-bar owner when the dropdown belongs to a bar.
    Bar: null,
    // The timer for the leave grace.
    CloseTimer: null,
    // The timer for the pending hover open.
    OpenTimer: null
  };

  // Read the tooltips setting (falls back to on when the key is absent).
  function TooltipsEnabled() {
    // Delegate to the shared helper (single source of truth with the settings dialog).
    return window.Floatam.Utils.TooltipsEnabled();
  }

  // Apply the tooltip attribute through the shared channel (the styled layer renders it; the native
  // title stays unused so the setting really silences every hint, on disabled rows too).
  function ApplyTooltip(element, tooltipText) {
    // Delegate to the shared attacher.
    window.Floatam.Utils.AttachTooltip(element, tooltipText);
  }

  // Clear the pending close timer.
  function CancelCloseTimer() {
    // Clear when armed.
    if (openState.CloseTimer) {
      // Disarm it.
      clearTimeout(openState.CloseTimer);
      // Forget the handle.
      openState.CloseTimer = null;
    }
  }

  // Close the currently open dropdown, returning focus to its trigger when requested.
  function CloseOpenMenu(refocusTrigger) {
    // Nothing to do when no dropdown is open.
    if (!openState.Panel) {
      // Bail out.
      return;
    }
    // Capture the panel and trigger before clearing state.
    const panel = openState.Panel;
    // Capture the trigger for focus restoration.
    const trigger = openState.Trigger;
    // Clear the shared state.
    openState.Panel = null;
    openState.Trigger = null;
    openState.Bar = null;
    // Disarm any timers.
    CancelCloseTimer();
    clearTimeout(openState.OpenTimer);
    // Remove the trigger's open marker.
    if (trigger) {
      // Drop the open class.
      trigger.classList.remove("MenuTriggerOpen");
      // Drop the aria-expanded state.
      trigger.setAttribute("aria-expanded", "false");
    }
    // Play the exit transition then remove the panel.
    panel.classList.add("MenuPanelClosing");
    // Remove after the short exit animation.
    setTimeout(() => panel.remove(), 140);
    // Restore focus to the trigger for keyboard users when requested.
    if (refocusTrigger && trigger && document.contains(trigger)) {
      // Focus the trigger.
      trigger.focus();
    }
  }

  // Arm the leave-close grace timer.
  function ArmCloseGrace() {
    // Disarm any previous timer first.
    CancelCloseTimer();
    // Arm the new grace period.
    openState.CloseTimer = setTimeout(() => CloseOpenMenu(false), LeaveGraceMs);
  }

  // Build one menu item element from its definition.
  function BuildItem(itemDef, index, panel, onClose) {
    // Separators render as a rule.
    if (itemDef.Kind === "Separator") {
      // Build the rule element.
      const rule = document.createElement("div");
      // Mark it.
      rule.className = "MenuSeparator";
      // Attach the divider role.
      rule.setAttribute("role", "separator");
      // Return it; separators take no stagger index.
      return rule;
    }
    // Headers render as a non-interactive label.
    if (itemDef.Kind === "Header") {
      // Build the header element.
      const header = document.createElement("div");
      // Mark it.
      header.className = "MenuHeader";
      // Set its text.
      header.textContent = itemDef.Label;
      // Return it.
      return header;
    }
    // Build the interactive row.
    const row = document.createElement("button");
    // Apply the base class plus modifiers.
    row.className = "MenuItem" + (itemDef.Danger ? " MenuItemDanger" : "") + (itemDef.Disabled ? " MenuItemDisabled" : "");
    // Announce the item's role.
    row.setAttribute("role", itemDef.Items ? "menuitemsubmenu" : "menuitem");
    // Set the button type so it never submits forms.
    row.type = "button";
    // Stagger the entry animation by index (CSSOM writes are CSP-safe).
    row.style.animationDelay = Math.min(index * 18, 220) + "ms";
    // Attach the tooltip, including on disabled rows (the contract).
    ApplyTooltip(row, itemDef.Tooltip || itemDef.Description || "");
    // Mark disabled rows for assistive technology.
    if (itemDef.Disabled) {
      // Set the disabled state.
      row.disabled = true;
      // Announce it too.
      row.setAttribute("aria-disabled", "true");
    }
    // Check items show a visible indicator.
    if (itemDef.Kind === "Check") {
      // Build the indicator slot.
      const checkSlot = document.createElement("span");
      // Mark it.
      checkSlot.className = "MenuItemCheck" + (itemDef.Checked ? " MenuItemChecked" : "");
      // Insert the check icon when checked.
      if (itemDef.Checked) {
        // Add the icon.
        checkSlot.appendChild(window.Floatam.Icons.Get("Check", 13));
      }
      // Attach the slot.
      row.appendChild(checkSlot);
      // Announce the toggle state.
      row.setAttribute("aria-checked", itemDef.Checked ? "true" : "false");
    }
    // Icon items show their glyph.
    if (itemDef.Icon) {
      // Build the icon slot.
      const iconSlot = document.createElement("span");
      // Mark it.
      iconSlot.className = "MenuItemIcon";
      // Insert the icon.
      iconSlot.appendChild(window.Floatam.Icons.Get(itemDef.Icon, 15));
      // Attach the slot.
      row.appendChild(iconSlot);
    }
    // Build the label slot.
    const labelSlot = document.createElement("span");
    // Mark it.
    labelSlot.className = "MenuItemLabel";
    // Set the label text.
    labelSlot.textContent = itemDef.Label;
    // Attach the label.
    row.appendChild(labelSlot);
    // Build the shortcut slot (always present; "—" when there is none).
    const shortcutSlot = document.createElement("span");
    // Mark it.
    shortcutSlot.className = "MenuItemShortcut";
    // Set the shortcut text or the explicit dash.
    shortcutSlot.textContent = itemDef.Shortcut || "—";
    // Attach the shortcut.
    row.appendChild(shortcutSlot);
    // Nested submenus render an expander and open on hover/click.
    if (itemDef.Items) {
      // Build the expander slot.
      const expanderSlot = document.createElement("span");
      // Mark it.
      expanderSlot.className = "MenuItemExpander";
      // Insert the chevron.
      expanderSlot.appendChild(window.Floatam.Icons.Get("ChevronRight", 13));
      // Attach the expander.
      row.appendChild(expanderSlot);
      // Open the submenu on hover (with the shared delay).
      row.addEventListener("pointerenter", () => {
        // Only one submenu lane is open at a time.
        // Remove any previously opened sibling submenu.
        panel.querySelectorAll(".SubMenuPanel").forEach((existing) => existing.remove());
        // Build the submenu panel.
        const subPanel = BuildPanel(itemDef.Items, "SubMenuPanel");
        // Position it beside the row after attachment.
        document.body.appendChild(subPanel);
        // Position and register it.
        PlaceSubMenu(row, subPanel);
        // Close the submenu when the pointer leaves it for the grace period.
        subPanel.addEventListener("pointerleave", ArmCloseGrace);
        // Keep the parent open while the pointer is inside the submenu.
        subPanel.addEventListener("pointerenter", CancelCloseTimer);
      });
      // The keyboard path opens the submenu with ArrowRight and hands focus to its first row.
      row.addEventListener("keydown", (event) => {
        // Only the right arrow opens.
        if (event.key === "ArrowRight") {
          // Stop the default.
          event.preventDefault();
          // Drop any stale submenu first.
          panel.querySelectorAll(".SubMenuPanel").forEach((existing) => existing.remove());
          // Build the submenu panel.
          const subPanel = BuildPanel(itemDef.Items, "SubMenuPanel");
          // Attach for measurement.
          document.body.appendChild(subPanel);
          // Position and register it.
          PlaceSubMenu(row, subPanel);
          // Focus its first interactive row.
          const firstSubItem = subPanel.querySelector(".MenuItem:not(.MenuItemDisabled)");
          // Focus when present.
          if (firstSubItem) {
            // Move focus in.
            firstSubItem.focus();
          }
        }
      });
    }
    // Wire the activation for enabled rows without submenus.
    if (!itemDef.Disabled && itemDef.Action) {
      // Handle clicks.
      row.addEventListener("click", () => {
        // Run the action.
        itemDef.Action();
        // Close the whole menu after activation.
        onClose();
      });
    }
    // Return the finished row.
    return row;
  }

  // Build a dropdown panel from item definitions.
  function BuildPanel(itemDefs, extraClass) {
    // Create the panel element.
    const panel = document.createElement("div");
    // Apply the base and extra classes.
    panel.className = "MenuPanel " + (extraClass || "");
    // Announce the menu role.
    panel.setAttribute("role", "menu");
    // Build every item.
    itemDefs.forEach((itemDef, index) => {
      // Append the built row; the onClose closes the whole state.
      panel.appendChild(BuildItem(itemDef, index, panel, () => CloseOpenMenu(false)));
    });
    // Return the panel.
    return panel;
  }

  // Position one submenu panel beside its owner row, flipping and clamping to the viewport.
  function PlaceSubMenu(row, subPanel) {
    // Read the row's box for positioning.
    const box = row.getBoundingClientRect();
    // Place the submenu at the row's right edge.
    subPanel.style.left = box.right + 4 + "px";
    // Align tops.
    subPanel.style.top = box.top + "px";
    // Flip to the left when it would overflow the viewport, clamped so the submenu never starts
    // left of the viewport either (a wide submenu on a narrow window used to lose its left edge).
    if (box.right + 4 + subPanel.offsetWidth > window.innerWidth - 8) {
      // Open leftwards instead.
      subPanel.style.left = window.Floatam.Utils.Clamp(box.left - subPanel.offsetWidth - 4, 8, Math.max(8, window.innerWidth - subPanel.offsetWidth - 8)) + "px";
    }
    // Keep the submenu inside the viewport vertically.
    if (box.top + subPanel.offsetHeight > window.innerHeight - 8) {
      // Slide up to fit.
      subPanel.style.top = Math.max(8, window.innerHeight - subPanel.offsetHeight - 8) + "px";
    }
  }

  // Position a panel under its anchor, flipping and clamping to the viewport.
  function PositionPanelBelow(panel, anchorElement) {
    // Read the anchor's box.
    const box = anchorElement.getBoundingClientRect();
    // Default to the anchor's left edge.
    let left = box.left;
    // Default to just below the anchor.
    let top = box.bottom + 6;
    // Measure after a forced layout.
    const panelWidth = panel.offsetWidth || 220;
    // Measure the height.
    const panelHeight = panel.offsetHeight || 200;
    // Clamp horizontally into the viewport.
    if (left + panelWidth > window.innerWidth - 8) {
      // Shift left to fit.
      left = Math.max(8, window.innerWidth - panelWidth - 8);
    }
    // Flip above the anchor when there is no room below but room above.
    if (top + panelHeight > window.innerHeight - 8 && box.top - panelHeight - 6 > 8) {
      // Open upwards.
      top = box.top - panelHeight - 6;
    }
    // Clamp vertically into the viewport even when the panel is taller than the screen (a
    // long menu opened near the bottom edge used to overflow past the bottom with no flip room).
    if (top + panelHeight > window.innerHeight - 8) {
      // Pin it to the bottom edge.
      top = Math.max(8, window.innerHeight - panelHeight - 8);
    }
    // Apply the final coordinates.
    panel.style.left = left + "px";
    // Apply the vertical position.
    panel.style.top = top + "px";
  }

  // Attach a menu bar to a host element; menus is [{ Label, Icon, Items: [...] }].
  Menus.AttachMenuBar = function (hostElement, menus) {
    // Create the bar element.
    const bar = document.createElement("nav");
    // Mark it.
    bar.className = "MenuBar";
    // Announce the menubar role.
    bar.setAttribute("role", "menubar");
    // Label the bar for assistive technology.
    bar.setAttribute("aria-label", "Application menu bar");
    // Build a trigger per top-level menu.
    menus.forEach((menuDef, menuIndex) => {
      // Create the trigger button.
      const trigger = document.createElement("button");
      // Mark it.
      trigger.className = "MenuTrigger";
      // Set the button type.
      trigger.type = "button";
      // Announce the submenu ownership.
      trigger.setAttribute("aria-haspopup", "menu");
      // Start collapsed.
      trigger.setAttribute("aria-expanded", "false");
      // Set the trigger label.
      trigger.textContent = menuDef.Label;
      // Set the tab order position naturally.
      trigger.dataset.menuIndex = String(menuIndex);
      // Open on click (the keyboard-accessible path).
      trigger.addEventListener("click", () => {
        // Toggle when this trigger's menu is already open.
        if (openState.Trigger === trigger && openState.Panel) {
          // Close and refocus (the three-way close).
          CloseOpenMenu(true);
        } else {
          // Open this trigger's menu.
          OpenBarMenu(bar, trigger, menuDef);
        }
      });
      // Hover opens after the delay; hover-switch when any menu is open.
      trigger.addEventListener("pointerenter", () => {
        // Cancel any pending close first.
        CancelCloseTimer();
        // Switch immediately when a menu is already open on this bar.
        if (openState.Bar === bar && openState.Trigger && openState.Trigger !== trigger) {
          // Open the hovered menu at once.
          OpenBarMenu(bar, trigger, menuDef);
        } else if (!openState.Panel) {
          // Arm the delayed open.
          clearTimeout(openState.OpenTimer);
          // Schedule the hover open.
          openState.OpenTimer = setTimeout(() => OpenBarMenu(bar, trigger, menuDef), HoverOpenDelayMs);
        }
      });
      // Keyboard navigation on the trigger.
      trigger.addEventListener("keydown", (event) => {
        // Right arrow moves to the next trigger, opening its menu.
        if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
          // Stop the default scroll.
          event.preventDefault();
          // Compute the step direction.
          const step = event.key === "ArrowRight" ? 1 : -1;
          // Find the sibling trigger in that direction.
          const siblings = Array.from(bar.querySelectorAll(".MenuTrigger"));
          // Current position.
          const position = siblings.indexOf(trigger);
          // The wrapped target index.
          const target = (position + step + siblings.length) % siblings.length;
          // Focus the sibling trigger.
          siblings[target].focus();
          // Open the sibling's menu (hover-switch semantics for the keyboard).
          siblings[target].click();
        }
        // Down arrow or Enter opens the menu with the first item focused.
        if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
          // Stop the default.
          event.preventDefault();
          // Open when not already open.
          if (openState.Trigger !== trigger) {
            // Open the menu.
            OpenBarMenu(bar, trigger, menuDef);
          }
        }
      });
      // Attach the trigger to the bar.
      bar.appendChild(trigger);
    });
    // Attach the bar to the host.
    hostElement.appendChild(bar);
    // Return the bar element.
    return bar;
  };

  // Open one menu of a menu bar under its trigger.
  function OpenBarMenu(bar, trigger, menuDef) {
    // Close any previously open menu without refocusing it.
    CloseOpenMenu(false);
    // Clear any pending open timer.
    clearTimeout(openState.OpenTimer);
    // Build the panel from the menu definition.
    const panel = BuildPanel(menuDef.Items || [], "");
    // Attach to the document first so measurement works.
    document.body.appendChild(panel);
    // Position it under the trigger.
    PositionPanelBelow(panel, trigger);
    // Record the open state.
    openState.Panel = panel;
    openState.Trigger = trigger;
    openState.Bar = bar;
    // Mark the trigger open.
    trigger.classList.add("MenuTriggerOpen");
    // Announce the expanded state.
    trigger.setAttribute("aria-expanded", "true");
    // Focus the first interactive item for keyboard users.
    const firstItem = panel.querySelector(".MenuItem:not(.MenuItemDisabled)");
    // Focus it when present.
    if (firstItem) {
      // Move the focus in.
      firstItem.focus();
    }
    // Keep the menu open while the pointer is inside the panel.
    panel.addEventListener("pointerenter", CancelCloseTimer);
    // Arm the grace close when the pointer leaves the panel.
    panel.addEventListener("pointerleave", ArmCloseGrace);
    // Arm the grace close when the pointer leaves the whole bar.
    bar.addEventListener("pointerleave", ArmCloseGrace);
    // Cancel the close when the pointer re-enters the bar.
    bar.addEventListener("pointerenter", CancelCloseTimer);
  }

  // Panel-wide keyboard navigation (roving arrows with wraparound).
  document.addEventListener("keydown", (event) => {
    // Only act when a panel is open.
    if (!openState.Panel) {
      // Nothing to navigate.
      return;
    }
    // Escape closes and refocuses the trigger — and stops here so the settings dialog (or any
    // lower layer) never closes under the same key press.
    if (event.key === "Escape") {
      // Stop the default.
      event.preventDefault();
      // Stop the propagation to the lower layers.
      event.stopPropagation();
      // Close with focus restoration.
      CloseOpenMenu(true);
    }
    // Tab closes too (menus are not tab stops).
    if (event.key === "Tab") {
      // Close without moving focus (the browser handles the tab).
      CloseOpenMenu(false);
    }
    // Handle the vertical navigation keys.
    if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") {
      // Stop the default scroll.
      event.preventDefault();
      // Collect the interactive rows of the open panel (and any open submenu).
      const activePanel = document.querySelector(".SubMenuPanel") || openState.Panel;
      // The rows list.
      const rows = Array.from(activePanel.querySelectorAll(".MenuItem"));
      // Nothing to do without rows.
      if (rows.length === 0) {
        // Bail out.
        return;
      }
      // Find the currently focused row.
      const focusedIndex = rows.indexOf(document.activeElement);
      // Compute the target index per key.
      let targetIndex = focusedIndex;
      // Apply the key semantics.
      if (event.key === "ArrowDown") {
        // Step down with wraparound.
        targetIndex = (focusedIndex + 1) % rows.length;
      } else if (event.key === "ArrowUp") {
        // Step up with wraparound.
        targetIndex = (focusedIndex - 1 + rows.length) % rows.length;
      } else if (event.key === "Home") {
        // Jump to the first row.
        targetIndex = 0;
      } else if (event.key === "End") {
        // Jump to the last row.
        targetIndex = rows.length - 1;
      }
      // Focus the target row.
      rows[targetIndex].focus();
    }
    // ArrowLeft inside a submenu returns focus to the parent menu.
    if (event.key === "ArrowLeft") {
      // Only meaningful while a submenu is open.
      const subPanel = document.querySelector(".SubMenuPanel");
      // Check the focus lives inside it.
      if (subPanel && subPanel.contains(document.activeElement)) {
        // Stop the default.
        event.preventDefault();
        // Drop the submenu.
        subPanel.remove();
        // Return focus to the owning panel so the arrows keep working.
        const parentRow = openState.Panel && openState.Panel.querySelector(".MenuItem:focus");
        // Focus the parent row when present, otherwise the panel's first row.
        (parentRow || (openState.Panel && openState.Panel.querySelector(".MenuItem:not(.MenuItemDisabled)")) || openState.Panel).focus();
      }
    }
  });

  // A window losing focus (switching apps, Alt+Tab) closes any open menu: a menu left open under
  // another window is a stale pointer trap.
  window.addEventListener("blur", () => {
    // Close quietly (the trigger may be gone).
    CloseOpenMenu(false);
  });

  // One outside click closes any open menu (the second close path).
  document.addEventListener("pointerdown", (event) => {
    // Only act when a menu is open.
    if (!openState.Panel) {
      // Nothing to close.
      return;
    }
    // Check whether the press landed inside the panel or its trigger.
    const insidePanel = openState.Panel.contains(event.target);
    // Check the trigger.
    const insideTrigger = openState.Trigger && openState.Trigger.contains(event.target);
    // Check any open submenu.
    const insideSubMenu = Boolean(event.target.closest && event.target.closest(".SubMenuPanel"));
    // Close when the press landed outside all of them.
    if (!insidePanel && !insideTrigger && !insideSubMenu) {
      // Close without refocusing (the user clicked elsewhere).
      CloseOpenMenu(false);
    }
  });

  // Attach a context menu to any element: itemDefsOrFn is either the item list or a function returning
  // it (fresh at every right-click, so states like checkmarks stay current). Clicks on editable fields
  // keep the browser's native menu so text editing keeps its clipboard entries.
  Menus.AttachContextMenu = function (element, itemDefsOrFn) {
    // Wire the contextmenu event.
    element.addEventListener("contextmenu", (event) => {
      // Editable surfaces keep the native menu (copy/cut/paste must stay reachable).
      const editable = event.target.closest("input, textarea, select, [contenteditable='true']");
      // Skip the custom menu on editable targets.
      if (editable) {
        // Let the browser serve its menu.
        return;
      }
      // Buttons may opt out individually through data-native-menu.
      if (event.target.closest("[data-native-menu='1']")) {
        // Keep the native menu there too.
        return;
      }
      // Stop the browser's default menu on suite surfaces.
      event.preventDefault();
      // Stop the press from bubbling to the desktop router (which would double-open).
      event.stopPropagation();
      // Resolve the fresh item list.
      const itemDefs = typeof itemDefsOrFn === "function" ? itemDefsOrFn() : itemDefsOrFn;
      // Guard the empty case honestly (no menu at all).
      if (!itemDefs || itemDefs.length === 0) {
        // Nothing to serve.
        return;
      }
      // Open the menu at the pointer.
      Menus.OpenContextMenu(event.clientX, event.clientY, itemDefs);
    });
  };

  // Open a context menu at screen coordinates; items use the same definition shape.
  Menus.OpenContextMenu = function (x, y, itemDefs) {
    // Close any open menu first.
    CloseOpenMenu(false);
    // Build the panel.
    const panel = BuildPanel(itemDefs, "");
    // Attach for measurement.
    document.body.appendChild(panel);
    // Position at the requested coordinates, clamped into the viewport.
    const panelWidth = panel.offsetWidth || 200;
    // Measure the height.
    const panelHeight = panel.offsetHeight || 160;
    // Clamp horizontally.
    const left = Math.min(Math.max(8, x), Math.max(8, window.innerWidth - panelWidth - 8));
    // Clamp vertically.
    const top = Math.min(Math.max(8, y), Math.max(8, window.innerHeight - panelHeight - 8));
    // Apply the position.
    panel.style.left = left + "px";
    // Apply the vertical position.
    panel.style.top = top + "px";
    // Record the open state with a synthetic trigger of the panel itself.
    openState.Panel = panel;
    openState.Trigger = null;
    openState.Bar = null;
    // Focus the first item.
    const firstItem = panel.querySelector(".MenuItem:not(.MenuItemDisabled)");
    // Focus when present.
    if (firstItem) {
      // Move focus in.
      firstItem.focus();
    }
    // Arm the grace close on leave.
    panel.addEventListener("pointerleave", ArmCloseGrace);
    // Cancel on re-enter.
    panel.addEventListener("pointerenter", CancelCloseTimer);
    // Return the panel.
    return panel;
  };

  // Open an anchored popover with fully custom content (used by the dock fan panels).
  // The builder receives the panel element and populates it; alignment is "Below" or "Above".
  Menus.OpenPopover = function (anchorElement, builderFn, alignment) {
    // Close any open menu first.
    CloseOpenMenu(false);
    // Create the popover shell.
    const panel = document.createElement("div");
    // Mark it as an animated popover panel.
    panel.className = "MenuPanel PopoverPanel";
    // Hand the shell to the builder for content.
    builderFn(panel);
    // Attach for measurement.
    document.body.appendChild(panel);
    // Read the anchor box.
    const box = anchorElement.getBoundingClientRect();
    // Center horizontally on the anchor by default.
    let left = box.left + box.width / 2 - panel.offsetWidth / 2;
    // Clamp into the viewport.
    left = Math.min(Math.max(8, left), Math.max(8, window.innerWidth - panel.offsetWidth - 8));
    // Choose the vertical placement.
    let top = (alignment === "Above") ? (box.top - panel.offsetHeight - 10) : (box.bottom + 10);
    // Flip when there is no room on the chosen side.
    if (alignment === "Above" && top < 8) {
      // Open below instead.
      top = box.bottom + 10;
    } else if (alignment !== "Above" && top + panel.offsetHeight > window.innerHeight - 8) {
      // Open above instead.
      top = box.top - panel.offsetHeight - 10;
    }
    // Clamp the final top.
    top = Math.max(8, top);
    // Apply the position.
    panel.style.left = left + "px";
    // Apply the vertical position.
    panel.style.top = top + "px";
    // Record the open state.
    openState.Panel = panel;
    openState.Trigger = anchorElement;
    openState.Bar = null;
    // Keep open while the pointer is inside.
    panel.addEventListener("pointerenter", CancelCloseTimer);
    // Arm the grace close on leave.
    panel.addEventListener("pointerleave", ArmCloseGrace);
    // Anchor hover keeps the popover alive — but the two listeners are attached ONCE per anchor
    // (every open used to stack a fresh pair, so a fiftieth hover ran fifty grace handlers).
    if (!anchorElement.dataset.popoverWired) {
      // Mark it.
      anchorElement.dataset.popoverWired = "1";
      // Hover cancels the pending close.
      anchorElement.addEventListener("pointerenter", () => {
        // Only while this anchor's popover is the open one.
        if (openState.Trigger === anchorElement) {
          // Keep it open.
          CancelCloseTimer();
        }
      });
      // Leaving the anchor arms the grace.
      anchorElement.addEventListener("pointerleave", () => {
        // Only while this anchor's popover is the open one.
        if (openState.Trigger === anchorElement) {
          // Arm the grace close.
          ArmCloseGrace();
        }
      });
    }
    // Return the panel so callers can focus content.
    return panel;
  };

  // Report whether any menu is currently open (used by tests and the palette).
  Menus.IsOpen = function () {
    // Expose the state.
    return Boolean(openState.Panel);
  };

  // Close any open menu (public path used by the palette and window focus changes).
  Menus.Close = function () {
    // Delegate to the internal closer.
    CloseOpenMenu(false);
  };

  // Attach the module to the global namespace.
  window.Floatam.Menus = Menus;
})();
