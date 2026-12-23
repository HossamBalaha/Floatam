// ToastSystem.js — the non-blocking notification stack.
// Success and info toasts announce politely (role="status"); errors assert (role="alert").
// Every toast offers a visible dismiss control and auto-dismisses; nothing blocks the UI.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Toasts = {};

  // Hold the stack container once it is created.
  let stackHost = null;

  // Ensure the stack container exists in the document.
  function EnsureHost() {
    // Create the host on first use.
    if (!stackHost) {
      // Build the container element.
      stackHost = document.createElement("div");
      // Apply the stack class the stylesheet positions.
      stackHost.className = "ToastStack";
      // The per-toast roles carry the announcement semantics; a live region on the host would
      // double-announce and downgrade every error to polite.
      // Attach it to the document body.
      document.body.appendChild(stackHost);
    }
    // Return the ready host.
    return stackHost;
  }

  // Show a toast; kind is one of "Info", "Success", "Error".
  Toasts.Show = function (message, kind, detailText) {
    // Resolve the host.
    const host = EnsureHost();
    // Normalize the kind.
    const safeKind = kind || "Info";
    // Pick the icon that matches the kind.
    const iconName = safeKind === "Success" ? "Check" : (safeKind === "Error" ? "Alert" : "Info");
    // Cap the stack: a burst of notifications must never grow the column past the screen, so the
    // oldest toasts retire early once the column holds five live entries.
    const liveToasts = Array.from(host.querySelectorAll(".Toast")).filter((toast) => toast.dataset.dismissing !== "1");
    // Retire the overflow from the oldest side.
    while (liveToasts.length >= 5) {
      // Drop the oldest still-live toast.
      Dismiss(liveToasts.shift());
    }
    // Build the toast element.
    const toast = document.createElement("div");
    // Apply the base and kind classes.
    toast.className = "Toast Toast" + safeKind;
    // Errors assert, everything else announces politely.
    toast.setAttribute("role", safeKind === "Error" ? "alert" : "status");
    // Build the icon slot.
    const iconSlot = document.createElement("span");
    // Mark the icon slot.
    iconSlot.className = "ToastIcon";
    // Insert the icon element.
    iconSlot.appendChild(window.Floatam.Icons.Get(iconName, 16));
    // Attach the icon to the toast.
    toast.appendChild(iconSlot);
    // Build the text column.
    const textColumn = document.createElement("span");
    // Mark the text column.
    textColumn.className = "ToastText";
    // Add the main message line.
    const mainLine = document.createElement("strong");
    // Set the message text.
    mainLine.textContent = message;
    // Attach the main line.
    textColumn.appendChild(mainLine);
    // Add the optional detail line.
    if (detailText) {
      // Build the detail element.
      const detailLine = document.createElement("small");
      // Set the detail text.
      detailLine.textContent = detailText;
      // Attach the detail line.
      textColumn.appendChild(detailLine);
    }
    // Attach the text column to the toast.
    toast.appendChild(textColumn);
    // Build the dismiss button (the visible close affordance).
    const dismissButton = document.createElement("button");
    // Mark the dismiss button.
    dismissButton.className = "ToastDismiss";
    // Label it for screen readers.
    dismissButton.setAttribute("aria-label", "Dismiss notification");
    // Set the button type so it never submits a form.
    dismissButton.type = "button";
    // Insert the close icon.
    dismissButton.appendChild(window.Floatam.Icons.Get("Close", 14));
    // Wire the dismiss handler.
    dismissButton.addEventListener("click", () => Dismiss(toast));
    // Attach the dismiss button to the toast.
    toast.appendChild(dismissButton);
    // Mount the toast on the stack.
    host.appendChild(toast);
    // Force a layout read so the entry transition triggers reliably.
    void toast.offsetWidth;
    // Reveal the toast with the entry animation.
    toast.classList.add("ToastVisible");
    // Schedule the auto-dismiss; errors stay twice as long.
    const lifetime = safeKind === "Error" ? 8000 : 4000;
    // Hold the timer handle so manual dismissal and hover can re-arm it.
    let timerId = setTimeout(() => Dismiss(toast), lifetime);
    // Keep the toast while the pointer hovers it, then re-arm a shortened dismissal once the
    // pointer leaves (a hover must pause the timer, not cancel it forever).
    toast.addEventListener("pointerenter", () => clearTimeout(timerId));
    // Leave re-arms with a grace so reading continues.
    toast.addEventListener("pointerleave", () => {
      // Re-arm a shortened timer.
      clearTimeout(timerId);
      // The shortened grace.
      timerId = setTimeout(() => Dismiss(toast), 1600);
    });
    // Manual dismissal clears the pending timer first.
    dismissButton.addEventListener("click", () => clearTimeout(timerId), { once: true });
    // Return the toast handle with a real programmatic dismiss (the advertised API used to return
    // the bare element with no reachable dismiss).
    return { Element: toast, Dismiss: () => Dismiss(toast) };
  };

  // Dismiss a toast with the exit transition.
  function Dismiss(toast) {
    // Ignore double-dismiss calls.
    if (toast.dataset.dismissing === "1") {
      // Bail out.
      return;
    }
    // Mark the toast as dismissing.
    toast.dataset.dismissing = "1";
    // Trigger the exit class.
    toast.classList.remove("ToastVisible");
    // Remove the node after the exit transition completes.
    setTimeout(() => toast.remove(), 260);
  }

  // Attach the module to the global namespace.
  window.Floatam.Toasts = Toasts;
})();
