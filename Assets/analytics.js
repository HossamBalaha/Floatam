// analytics.js — the measurement broadcast loader (one loader, every page).
// Contract from the GTM broadcast pattern: the measurement container is injected from exactly ONE
// shared script that every public page loads (the app shell, the 404 page and the Sphinx docs all
// point here or replicate this exact loader), never a per-page copy. The loader appends the
// container ONLY on public web origins — localhost, 127.0.0.1, *.local, file:// and the desktop
// shell all return before anything is fetched, so the portable app and local copies stay
// measurement-free. Measurement is consent-gated: nothing loads until the visitor granted it (the
// slim web banner or the settings row), and the granted/denied choice persists locally.
(function () {
  // The measurement container id this deployment uses.
  const containerId = "GTM-TFR52DLC";
  // The storage prefix shared with Core/StorageManager.js and Core/Boot.js.
  const keyPrefix = "FloatamV1:";
  // The dataLayer queue and the gtag shim are defined unconditionally (they only buffer events;
  // nothing is transmitted until the container script itself loads).
  window.dataLayer = window.dataLayer || [];
  // The gtag shim pushes its arguments onto the dataLayer.
  function gtag() {
    // Queue the call.
    window.dataLayer.push(arguments);
  }
  // Expose the shim (the standard global).
  window.gtag = gtag;
  // Stamp the queue with the load time (the standard js event).
  gtag("js", new Date());
  // Push a default-deny Google Consent Mode v2 state BEFORE any container load, so an undecided
  // or declined visitor generates no measurement traffic and no measurement cookies.
  window.dataLayer.push({ "consent": { "ad_storage": "denied", "ad_user_data": "denied", "ad_personalization": "denied", "analytics_storage": "denied", "wait_for_update": 500 } });

  // Report whether the current origin is a public web origin (the guard the pattern requires).
  function IsPublicOrigin() {
    // Only http(s) pages can carry measurement at all.
    if (window.location.protocol !== "http:" && window.location.protocol !== "https:") {
      // file://, electron:, chrome-extension: and friends stay measurement-free.
      return false;
    }
    // The hostname must not be a local shape.
    const host = window.location.hostname;
    // The local and loopback families.
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "0.0.0.0" || host === "" || host.endsWith(".local") || host.endsWith(".localdomain") || host.endsWith(".internal")) {
      // Local stays measurement-free.
      return false;
    }
    // A private-network IPv4 literal (10.x, 172.16-31.x, 192.168.x) stays measurement-free too.
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    // The check.
    if (ipv4) {
      // The octets.
      const a = Number(ipv4[1]);
      // The second octet (for the 172 range).
      const b = Number(ipv4[2]);
      // The private ranges.
      if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || a === 192 && b === 168) {
        // Private networks stay measurement-free.
        return false;
      }
    }
    // Everything else is a public origin (the GitHub Pages site, the ReadTheDocs mirror).
    return true;
  }

  // Read the stored measurement consent value: "Granted", "Denied" or null (not decided yet).
  function ReadConsent() {
    // Guard every access so blocked storage never crashes the loader.
    try {
      // Read and parse the stored block.
      const raw = localStorage.getItem(keyPrefix + "Measurement");
      // Absent keys resolve to undecided.
      if (raw === null) {
        // Undecided.
        return null;
      }
      // Parse.
      const parsed = JSON.parse(raw);
      // The consent field.
      return (parsed && parsed.Consent === "Granted") ? "Granted" : "Denied";
    } catch (readError) {
      // Blocked storage resolves to undecided (the banner asks again).
      return null;
    }
  }

  // Record the measurement consent choice (shared with the settings row and the banner).
  function WriteConsent(granted) {
    // Guard blocked storage.
    try {
      // Persist the choice.
      localStorage.setItem(keyPrefix + "Measurement", JSON.stringify({ Consent: granted ? "Granted" : "Denied", Updated: new Date().toISOString() }));
    } catch (writeError) {
      // A blocked store cannot remember the choice; the session keeps its current state.
    }
  }

  // Inject the container script (only ever called on a public origin with consent granted).
  function LoadContainer() {
    // Push the granted consent state BEFORE the container loads.
    window.dataLayer.push({ "consent": { "ad_storage": "denied", "ad_user_data": "denied", "ad_personalization": "denied", "analytics_storage": "granted" } });
    // The container loader element.
    const script = document.createElement("script");
    // The async fetch.
    script.async = true;
    // The container source.
    script.src = "https://www.googletagmanager.com/gtm.js?id=" + containerId;
    // Insert it before the first other script so the container is live early.
    const firstScript = document.getElementsByTagName("script")[0];
    // Attach it.
    if (firstScript && firstScript.parentNode) {
      // Insert before.
      firstScript.parentNode.insertBefore(script, firstScript);
    } else {
      // No other script: append to the head (or the document element).
      (document.head || document.documentElement).appendChild(script);
    }
  }

  // The single decision point, shared by the immediate load, the banner and the settings row.
  function ApplyMeasurementState() {
    // Non-public origins never load anything.
    if (!IsPublicOrigin()) {
      // Done.
      return;
    }
    // Read the stored choice.
    const consent = ReadConsent();
    // Load only on an explicit grant.
    if (consent === "Granted") {
      // Load the container.
      LoadContainer();
      // Done.
      return;
    }
    // Undecided visitors on the app shell get the slim ask-once banner (the docs pages and the
    // 404 page skip the banner and simply stay measurement-free until a choice is made on the
    // app shell or in settings — a banner on every docs page would be noise).
    if (consent === null && document.body && !document.querySelector("[data-floatam-measurement-banner]")) {
      // Show the banner.
      ShowConsentBanner();
    }
  }

  // Show the slim, once-only measurement ask (public origins, undecided visitors only).
  function ShowConsentBanner() {
    // The banner host.
    const banner = document.createElement("div");
    // Mark it for the one-banner guard.
    banner.setAttribute("data-floatam-measurement-banner", "1");
    // The class (styled in Floatam.css; self-contained inline fallback styles keep it decent even
    // on the docs pages where the app stylesheet is absent).
    banner.setAttribute("role", "region");
    // The accessible name.
    banner.setAttribute("aria-label", "Measurement consent");
    // The inline styles (a self-contained banner survives on any host page).
    banner.style.cssText = "position:fixed;bottom:12px;left:12px;right:12px;z-index:2147483000;display:flex;gap:12px;align-items:center;flex-wrap:wrap;max-width:640px;margin:0 auto;padding:12px 16px;background:#0b1220;color:#e6edf7;border:1px solid #2dd4bf33;border-radius:12px;font:13px/1.5 system-ui,sans-serif;box-shadow:0 8px 30px #0006";
    // The text (the honest disclosure in one sentence).
    const text = document.createElement("span");
    // The disclosure.
    text.textContent = "Floatam's website loads Google Analytics (via Google Tag Manager " + containerId + ") to see which pages help people. Nothing loads until you allow it; page URLs and timestamps only — no file content, no inputs.";
    // Flex growth.
    text.style.flex = "1 1 320px";
    // Attach it.
    banner.appendChild(text);
    // The allow button.
    const allow = document.createElement("button");
    // The label.
    allow.textContent = "Allow";
    // The styles.
    allow.style.cssText = "padding:7px 14px;border-radius:8px;border:0;background:#2dd4bf;color:#06251f;font-weight:600;cursor:pointer";
    // The accessible label.
    allow.setAttribute("aria-label", "Allow measurement");
    // Wire the grant.
    allow.addEventListener("click", () => {
      // Persist the grant.
      WriteConsent(true);
      // Remove the banner.
      banner.remove();
      // Load the container now.
      LoadContainer();
    });
    // Attach it.
    banner.appendChild(allow);
    // The decline button.
    const decline = document.createElement("button");
    // The label.
    decline.textContent = "Keep it off";
    // The styles.
    decline.style.cssText = "padding:7px 14px;border-radius:8px;border:1px solid #3a4a63;background:transparent;color:#e6edf7;cursor:pointer";
    // The accessible label.
    decline.setAttribute("aria-label", "Keep measurement off");
    // Wire the denial.
    decline.addEventListener("click", () => {
      // Persist the denial.
      WriteConsent(false);
      // Remove the banner.
      banner.remove();
    });
    // Attach it.
    banner.appendChild(decline);
    // Mount the banner at the end of the body (the body exists when this runs).
    document.body.appendChild(banner);
  }

  // Expose the shared control surface for the settings row (the app shell uses it).
  window.FloatamMeasurement = {
    // The container id every surface names in the privacy statement.
    ContainerId: containerId,
    // Whether the current page is a public origin (the settings row shows the honest state).
    IsPublicOrigin: IsPublicOrigin,
    // Read the stored choice.
    ReadConsent: ReadConsent,
    // Record a choice and apply it immediately.
    SetConsent: function (granted) {
      // Persist.
      WriteConsent(granted);
      // A grant loads the container right away (a denial just stops future loads).
      if (granted && IsPublicOrigin() && !document.querySelector('script[src*="googletagmanager.com/gtm.js"]')) {
        // Load it.
        LoadContainer();
      }
    }
  };

  // Run the decision once the DOM is ready (the banner needs a body).
  if (document.readyState === "loading") {
    // Wait for the DOM.
    document.addEventListener("DOMContentLoaded", ApplyMeasurementState);
  } else {
    // The DOM is already ready.
    ApplyMeasurementState();
  }
})();
