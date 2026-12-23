// Boot.js — the pre-paint bootstrap, loaded synchronously from <head> before the stylesheet paints.
// Contract: the saved theme, typography and every accessibility switch are applied BEFORE first paint
// (no flash of wrong theme, no animated flash for reduced-motion users), and the frame-buster runs
// before any content renders. This file must stay dependency-free: every other module loads after it.

// Wrap the bootstrap in an IIFE.
(function () {
  // The storage prefix shared with Core/StorageManager.js.
  const keyPrefix = "FloatamV1:";

  // Read and parse a namespaced JSON value, returning the fallback on any failure.
  function ReadSetting(key, fallbackValue) {
    // Guard every access so private-mode browsers fall through cleanly.
    try {
      // Read the raw JSON string.
      const raw = localStorage.getItem(keyPrefix + key);
      // Absent keys resolve to the fallback.
      if (raw === null) {
        // Hand back the fallback.
        return fallbackValue;
      }
      // Parse and return the stored value.
      return JSON.parse(raw);
    } catch (readError) {
      // Corrupt or blocked storage resolves to the fallback.
      return fallbackValue;
    }
  }

  // Break out of any embedding frame (clickjacking guard; CSP frame-ancestors cannot be set through a meta tag).
  try {
    // Only act when the page is actually framed.
    if (window.top !== window.self) {
      // Replace the top document with this one.
      window.top.location = window.self.location;
    }
  } catch (frameError) {
    // A cross-origin top frame refuses the write; hide the document instead.
    document.documentElement.style.display = "none";
  }

  // Detect the Electron desktop shell: the preload exposes window.FloatamBridge before any page
  // script runs. Marking the document root here — still before first paint — lets the stylesheet
  // switch the whole page into the transparent splash mode (transparent body, the glass desktop
  // panel as the drag region) with zero flash and zero layout shift.
  if (window.FloatamBridge) {
    // Mark the shell host.
    document.documentElement.dataset.shell = "desktop";
    // Read the shell mode the main process passed as the ShellMode query parameter: "floating"
    // is the transparent splash, "standard" (and anything unknown) is the framed window. The
    // stylesheet reads this attribute to pick the right surface with zero flash.
    const shellModeParam = new URLSearchParams(window.location.search).get("ShellMode");
    // Mark the mode pre-paint.
    document.documentElement.dataset.shellmode = (shellModeParam === "floating") ? "floating" : "standard";
  }

  // The valid theme and typography ids (mirrors of the registries in Core/ThemeEngine.js, kept
  // inline so this dependency-free file can validate a stored id before first paint).
  const validThemeIds = ["ModernLight", "ModernDark", "Cyberpunk", "Matrix", "RetroArcade", "SolarizedLight", "SolarizedDark", "Monokai", "GitHubDark", "TritanopiaSafe", "HighContrastLight", "HighContrastDark", "OledBlack"];
  // The typography registry mirror.
  const validTypographyIds = ["Modern", "Retro", "Playful", "Elegant", "Mono"];

  // Read the saved general block (the tooltips switch must apply before first paint too, so the
  // styled hint layer is already in its saved state when the first frame renders).
  const general = ReadSetting("General", {});

  // Apply the tooltips switch before first paint.
  document.documentElement.dataset.tooltips = general.ShowTooltips === true ? "1" : "0";

  // Read the saved appearance block.
  const appearance = ReadSetting("Appearance", { Theme: "ModernLight", Typography: "Modern" });

  // Apply the saved interface theme before first paint — validated, so a stale or corrupted id
  // (an old import, a hand-edited store) falls back to the light default instead of an unthemed UI.
  document.documentElement.dataset.theme = validThemeIds.indexOf(appearance.Theme) !== -1 ? appearance.Theme : "ModernLight";

  // Apply the saved typography family before first paint (validated the same way).
  document.documentElement.dataset.typography = validTypographyIds.indexOf(appearance.Typography) !== -1 ? appearance.Typography : "Modern";

  // Apply the saved splash glass level before first paint — clamped to the 20-95% band the
  // settings slider enforces, so a hand-edited or imported store never renders the floating
  // shell invisible (or dead opaque) on the first frame.
  document.documentElement.style.setProperty("--splashGlass", String(Math.min(0.95, Math.max(0.2, Number(appearance.SplashGlass) || 0.78))));

  // Read the saved accessibility block.
  const accessibility = ReadSetting("Accessibility", {});

  // Honor the operating-system reduced-motion preference unless the user made an explicit choice.
  let reduceMotion = accessibility.ReduceMotion === true;
  // Check the OS-level preference when the user never chose explicitly.
  if (accessibility.ReduceMotion === undefined) {
    // Query the media feature defensively.
    try {
      // Adopt the OS setting.
      reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    } catch (mediaError) {
      // Unsupported media queries leave motion on.
      reduceMotion = false;
    }
  }

  // Apply every accessibility switch as a data attribute the stylesheet can react to (the scale
  // is clamped to the same 90–130 range the accessibility suite enforces, so an imported or
  // hand-edited 160 never renders oversized from the first frame).
  document.documentElement.dataset.textscale = String(Math.min(130, Math.max(90, Number(accessibility.TextScale) || 100)));
  // High contrast strengthens borders and text contrast across the whole UI.
  document.documentElement.dataset.highcontrast = accessibility.HighContrast ? "1" : "0";
  // Reduce motion disables animations and transitions everywhere.
  document.documentElement.dataset.reducemotion = reduceMotion ? "1" : "0";
  // The dyslexia-friendly mode switches to the hyperlegible font stack with relaxed spacing.
  document.documentElement.dataset.dyslexia = accessibility.DyslexiaFont ? "1" : "0";
  // The color-blind-safe palette swaps red/green status colors for blue/orange.
  document.documentElement.dataset.colorblind = accessibility.ColorBlindSafe ? "1" : "0";
  // Underlined links stay underlined even outside hover.
  document.documentElement.dataset.underlinelinks = accessibility.UnderlineLinks ? "1" : "0";
  // Large click targets raise every interactive element toward the 44px minimum.
  document.documentElement.dataset.largetargets = accessibility.LargeTargets ? "1" : "0";
  // Enhanced focus indicators strengthen the focus rings for keyboard navigation.
  document.documentElement.dataset.enhancedfocus = accessibility.EnhancedFocus ? "1" : "0";

  // ---- The PWA update banner and the offline outbox (deferred: nothing here blocks paint) ----
  // The persistent, user-friendly update notification: when a NEW service worker finishes
  // installing and waits, a banner appears; the new version applies ONLY on the user's click
  // (never a surprise reload). The click tells the worker to skip waiting, then reloads once
  // the new worker claims the page.
  function WireUpdateBanner() {
    // Guard the service worker API (file:// and older browsers have none).
    if (!("serviceWorker" in navigator)) {
      // Done.
      return;
    }
    // The banner builder.
    const ShowBanner = () => {
      // Only once.
      if (document.getElementById("FloatamUpdateBanner")) {
        // Done.
        return;
      }
      // The banner.
      const banner = document.createElement("div");
      // The id.
      banner.id = "FloatamUpdateBanner";
      // The inline style (this file loads before the stylesheet, so inline styles keep the
      // banner correct in every theme without a stylesheet dependency).
      banner.setAttribute("style", "position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:9990;display:flex;align-items:center;gap:12px;background:#0d9488;color:#ffffff;padding:10px 16px;border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,0.35);font:13px/1.4 system-ui,sans-serif;");
      // The text.
      const textSpan = document.createElement("span");
      // The message.
      textSpan.textContent = "A new version of Floatam is ready.";
      // Attach it.
      banner.appendChild(textSpan);
      // The reload button.
      const reloadButton = document.createElement("button");
      // The style.
      reloadButton.setAttribute("style", "background:#ffffff;color:#0d9488;border:none;border-radius:8px;padding:7px 14px;font:600 12px system-ui,sans-serif;cursor:pointer;");
      // The label.
      reloadButton.textContent = "Reload to update";
      // Label it.
      reloadButton.setAttribute("aria-label", "Apply the new Floatam version and reload");
      // Wire it.
      reloadButton.addEventListener("click", async () => {
        // Tell the waiting worker to take over.
        const registration = await navigator.serviceWorker.getRegistration();
        // The waiting worker.
        const waiting = registration && registration.waiting;
        // The apply message.
        if (waiting) {
          // Send it.
          waiting.postMessage({ Type: "Floatam:ApplyUpdate" });
        } else {
          // No waiting worker: a plain reload settles it.
          window.location.reload();
        }
      });
      // Attach it.
      banner.appendChild(reloadButton);
      // Attach the banner.
      document.body.appendChild(banner);
    };
    // The controller-change reload (fires once the new worker claims the page).
    let reloadedOnControllerChange = false;
    // Listen.
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      // Only once.
      if (reloadedOnControllerChange) {
        // Done.
        return;
      }
      // Mark it.
      reloadedOnControllerChange = true;
      // Reload (the new shell loads).
      window.location.reload();
    });
    // The worker messages (a manual "waiting" ping from the page's own registration check).
    navigator.serviceWorker.addEventListener("message", (event) => {
      // The update-ready ping.
      if (event.data && event.data.Type === "Floatam:UpdateReady") {
        // Show the banner.
        ShowBanner();
      }
      // The outbox replay nudge (the background-sync path).
      if (event.data && event.data.Type === "Floatam:ReplayOutbox") {
        // Announce it on the bus when the shell is up (the tools own their queues).
        if (window.Floatam && window.Floatam.Utils && window.Floatam.Utils.Bus) {
          // Emit.
          window.Floatam.Utils.Bus.Emit("ReplayOutbox", {});
        }
      }
    });
    // The registration poll (a waiting worker at load time shows the banner immediately).
    window.addEventListener("load", async () => {
      // The registration.
      const registration = await navigator.serviceWorker.getRegistration();
      // A waiting worker means the banner.
      if (registration && registration.waiting) {
        // Show it.
        ShowBanner();
      }
      // Announce every future waiting worker.
      registration && registration.addEventListener("updatefound", () => {
        // The installing worker.
        const installing = registration.installing;
        // Guard it.
        if (installing) {
          // When it lands, the banner goes up.
          installing.addEventListener("statechange", () => {
            // Installed + a controller means an update waits.
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              // Show it.
              ShowBanner();
            }
          });
        }
      });
    });
  }

  // The offline outbox registration: when the page comes back online, the background-sync tag
  // fires and the worker nudges every client to replay (the page owns the actual writes -
  // service workers cannot touch the File System Access handles).
  function WireOutboxSync() {
    // Guard the APIs.
    if (!("serviceWorker" in navigator) || !window.indexedDB) {
      // Done.
      return;
    }
    // The sync registration (best-effort; browsers without Background Sync settle silently).
    const RegisterSync = async () => {
      // Guard the registration access.
      try {
        // The registration.
        const registration = await navigator.serviceWorker.ready;
        // The sync API check.
        if (registration.sync && typeof registration.sync.register === "function") {
          // Register the Floatam tag.
          await registration.sync.register("floatam-outbox");
        }
      } catch (syncError) {
        // No Background Sync: the page's own online listeners still replay the queue.
      }
    };
    // Register once at load when a queue exists (the tools write the queue through the bus).
    window.addEventListener("load", () => RegisterSync());
    // Re-register when connectivity returns.
    window.addEventListener("online", () => RegisterSync());
  }

  // Wire both (deferred; nothing here blocks paint).
  WireUpdateBanner();
  WireOutboxSync();
})();
