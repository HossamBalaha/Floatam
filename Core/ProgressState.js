// ProgressState.js — the skeleton/progress discipline for every asynchronous operation.
// Contract from the loading rules: loading is a UI state, never an absence — every async operation shows a
// shape-matched status card immediately on action, holds a 300ms minimum with a 200ms fade, carries
// role="status", and never sticks: Done() and Fail() always settle the card.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Progress = {};

  // The minimum time a progress card stays on screen (the anti-flash rule).
  const MinHoldMs = 300;

  // The fade duration shared by the enter and exit transitions.
  const FadeMs = 200;

  // Track one operation inside a host element: returns a controller with Update, Done and Fail.
  Progress.Track = function (hostElement, label) {
    // Refuse to track into a missing host.
    if (!hostElement) {
      // Return an inert controller so callers never crash (Fail resolves like the real one —
      // `.catch()`/`.finally()` chaining on the old `() => {}` threw a TypeError).
      return { Update: () => {}, Done: () => Promise.resolve(), Fail: () => Promise.resolve() };
    }
    // Build the status card.
    const card = document.createElement("div");
    // Apply the progress card classes; the indeterminate shimmer shows until a fraction arrives.
    card.className = "ProgressCard";
    // Announce the operation once, not per frame.
    card.setAttribute("role", "status");
    // Build the label line.
    const labelLine = document.createElement("div");
    // Mark the label line.
    labelLine.className = "ProgressLabel";
    // Set the operation label.
    labelLine.textContent = label;
    // Attach the label.
    card.appendChild(labelLine);
    // Build the bar track.
    const barTrack = document.createElement("div");
    // Mark the track.
    barTrack.className = "ProgressTrack";
    // Build the bar fill.
    const barFill = document.createElement("div");
    // Mark the fill.
    barFill.className = "ProgressFill";
    // Attach the fill to the track.
    barTrack.appendChild(barFill);
    // Attach the track to the card.
    card.appendChild(barTrack);
    // Insert the card at the top of the host.
    hostElement.insertBefore(card, hostElement.firstChild);
    // Record when the card appeared for the minimum-hold rule.
    const startedAt = performance.now();
    // Hold the settled flag so double-settle is harmless.
    let settled = false;

    // Update the bar; a null fraction switches to the indeterminate shimmer.
    function Update(fraction) {
      // Ignore updates after settling.
      if (settled) {
        // Bail out.
        return;
      }
      // Check whether a concrete fraction was provided.
      if (fraction === null || fraction === undefined) {
        // Show the indeterminate shimmer.
        card.classList.add("ProgressIndeterminate");
        // Reset any explicit width.
        barFill.style.width = "0%";
      } else {
        // Drop the shimmer class when present.
        card.classList.remove("ProgressIndeterminate");
        // Clamp and apply the fraction.
        barFill.style.width = Math.round(window.Floatam.Utils.Clamp(fraction, 0, 1) * 100) + "%";
      }
    }

    // Settle the card as done, honoring the minimum hold, and resolve when fully faded.
    async function Done(doneMessage) {
      // Ignore double-settle.
      if (settled) {
        // Resolve immediately.
        return Promise.resolve();
      }
      // Mark the card settled.
      settled = true;
      // Complete the bar visually.
      barFill.style.width = "100%";
      // Swap the label to the completion message when one was provided.
      if (doneMessage) {
        // Update the label line.
        labelLine.textContent = doneMessage;
      }
      // Compute the remaining hold time.
      const remaining = MinHoldMs - (performance.now() - startedAt);
      // Sleep off the remainder when the operation finished too fast.
      if (remaining > 0) {
        // Hold the card.
        await window.Floatam.Utils.Sleep(remaining);
      }
      // Start the fade-out.
      card.classList.add("ProgressFading");
      // Wait out the fade.
      await window.Floatam.Utils.Sleep(FadeMs);
      // Remove the card from the host.
      card.remove();
    }

    // Settle the card as failed with the error message kept on screen briefly.
    async function Fail(failMessage) {
      // Ignore double-settle.
      if (settled) {
        // Resolve immediately.
        return Promise.resolve();
      }
      // Mark the card settled.
      settled = true;
      // Flag the error state for styling.
      card.classList.add("ProgressError");
      // Show the failure message on the label line.
      labelLine.textContent = failMessage || "The operation failed.";
      // Hold the failure message long enough to read.
      await window.Floatam.Utils.Sleep(2600);
      // Start the fade-out.
      card.classList.add("ProgressFading");
      // Wait out the fade.
      await window.Floatam.Utils.Sleep(FadeMs);
      // Remove the card from the host.
      card.remove();
    }

    // Expose the controller.
    return { Update, Done, Fail };
  };

  // Attach the module to the global namespace.
  window.Floatam.Progress = Progress;
})();
