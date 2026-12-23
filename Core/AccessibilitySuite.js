// AccessibilitySuite.js — the accessibility switches and their applier.
// Contract: one suite of switches, each applied instantly through a document-level data attribute the
// stylesheet reacts to, stacked freely, persisted across reloads, applied before first paint by Core/Boot.js.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Suite = {};

  // The canonical switch inventory (the settings tab, the menu mirror and the docs page all read this list).
  Suite.Switches = [
    { Key: "TextScale", Label: "Text size", Kind: "Scale", Description: "Scale the whole interface text between 90% and 130%." },
    { Key: "HighContrast", Label: "High contrast mode", Kind: "Toggle", Description: "Stronger borders and text contrast across the whole UI." },
    { Key: "ReduceMotion", Label: "Reduce motion", Kind: "Toggle", Description: "Disable animations and transitions; the OS preference is honored by default." },
    { Key: "DyslexiaFont", Label: "Dyslexia-friendly mode", Kind: "Toggle", Description: "Relaxed letter and word spacing on a hyperlegible font stack." },
    { Key: "ColorBlindSafe", Label: "Color-blind friendly palette", Kind: "Toggle", Description: "Swap red/green status colors for a color-blind-safe blue/orange set." },
    { Key: "UnderlineLinks", Label: "Underline links", Kind: "Toggle", Description: "Keep links underlined even outside hover." },
    { Key: "LargeTargets", Label: "Large click targets", Kind: "Toggle", Description: "Raise every interactive element toward the 44px minimum." },
    { Key: "EnhancedFocus", Label: "Enhanced focus indicators", Kind: "Toggle", Description: "Stronger focus rings for keyboard navigation." }
  ];

  // Read the saved accessibility block.
  Suite.Read = function () {
    // Read through the storage manager with a safe default.
    return window.Floatam.Storage.Get("Accessibility", {});
  };

  // Apply a settings block to the document (called on boot by Boot.js and on change by the settings dialog).
  Suite.Apply = function (settings) {
    // Resolve the reduce-motion value with the OS default.
    let reduceMotion = settings.ReduceMotion === true;
    // Adopt the OS preference when the user never chose explicitly.
    if (settings.ReduceMotion === undefined) {
      // Query the media feature defensively.
      try {
        // Adopt the OS setting.
        reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      } catch (mediaError) {
        // Unsupported media queries leave motion on.
        reduceMotion = false;
      }
    }
    // Apply every switch through its data attribute (the text scale snaps to the 5% steps the
    // CSS implements — an off-step value from a hand-edited store used to render at 100%).
    const clampedScale = window.Floatam.Utils.Clamp(settings.TextScale || 100, 90, 130);
    // Snap to the nearest implemented step.
    const snappedScale = Math.round(clampedScale / 5) * 5;
    // Write the snapped value.
    document.documentElement.dataset.textscale = String(snappedScale);
    // High contrast.
    document.documentElement.dataset.highcontrast = settings.HighContrast ? "1" : "0";
    // Reduce motion.
    document.documentElement.dataset.reducemotion = reduceMotion ? "1" : "0";
    // Dyslexia-friendly spacing and fonts.
    document.documentElement.dataset.dyslexia = settings.DyslexiaFont ? "1" : "0";
    // Color-blind-safe status palette.
    document.documentElement.dataset.colorblind = settings.ColorBlindSafe ? "1" : "0";
    // Underlined links.
    document.documentElement.dataset.underlinelinks = settings.UnderlineLinks ? "1" : "0";
    // Large click targets.
    document.documentElement.dataset.largetargets = settings.LargeTargets ? "1" : "0";
    // Enhanced focus rings.
    document.documentElement.dataset.enhancedfocus = settings.EnhancedFocus ? "1" : "0";
  };

  // Persist a settings block.
  Suite.Persist = function (settings) {
    // Write the whole block in one key.
    window.Floatam.Storage.Set("Accessibility", settings);
  };

  // Produce the factory defaults for a fresh install or a reset.
  Suite.Defaults = function () {
    // Every switch off, text scale at 100% — except ReduceMotion stays UNDEFINED: an unset value
    // keeps following the OS preference instead of pinning motion on for reduced-motion users.
    return { TextScale: 100, HighContrast: false, ReduceMotion: undefined, DyslexiaFont: false, ColorBlindSafe: false, UnderlineLinks: false, LargeTargets: false, EnhancedFocus: false };
  };

  // Follow the operating-system reduce-motion preference live (no reload needed when the OS
  // setting flips mid-session, and only when the user never made an explicit choice).
  try {
    // Resolve the media query once.
    const reduceMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    // React to changes.
    reduceMotionQuery.addEventListener("change", () => {
      // Read the saved block.
      const saved = Suite.Read();
      // Only an explicit choice survives a live OS change.
      if (saved.ReduceMotion === undefined) {
        // Re-apply the whole block so the OS setting takes effect immediately.
        Suite.Apply(saved);
      }
    });
  } catch (motionQueryError) {
    // Unsupported media queries leave the switch on the saved state.
  }

  // Attach the module to the global namespace.
  window.Floatam.Accessibility = Suite;
})();
