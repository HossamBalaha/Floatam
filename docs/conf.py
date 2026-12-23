# conf.py — the Sphinx configuration for the Floatam documentation.
# Contract: the version comes from package.json at build time (the single source); the mermaid
# fences render as diagrams (myst_fence_as_directive); the theme wears the product's palette.

# The configuration file for the Sphinx build.
import json

# The path helpers.
import os

# The project root (one level above this folder).
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The version, read from the single source (package.json).
with open(os.path.join(PROJECT_ROOT, "package.json"), encoding="utf-8") as handle:
  # Load the manifest.
  packageManifest = json.load(handle)

# The version string.
packageVersion = packageManifest.get("version", "0.2.0")

# -- Project information -----------------------------------------------------

project = "Floatam"
# The release equals the version (no extra tags).
release = packageVersion
# The author.
author = "Hossam Magdy Balaha"
# The copyright line.
copyright = "2026, Hossam Magdy Balaha"
# The short description.
description = "The floating app suite - 122 everyday file, text and media tools as floating, draggable windows."

# -- General configuration ---------------------------------------------------

# The extensions.
extensions = [
  # The Markdown parser.
  "myst_parser",
  # The mermaid diagram renderer.
  "sphinxcontrib.mermaid",
]

# The MyST settings: heading anchors for deep links, substitutions for the version, and the
# mermaid fences render as diagrams (not code blocks).
myst_heading_anchors = 3
# The enabled extras.
myst_enable_extensions = ["substitution"]
# The fences that become directives.
myst_fence_as_directive = ["mermaid"]
# The version substitution every page can use: {{ floatamVersion }}.
myst_substitutions = {
  "floatamVersion": packageVersion,
}
# The pinned mermaid runtime (the renderer version the diagrams are built against).
mermaid_version = "11"

# -- Options for HTML output -------------------------------------------------

# The theme.
html_theme = "furo"
# The tab title.
html_title = "Floatam"
# The canonical base URL (the ReadTheDocs host).
html_baseurl = "https://floatam.readthedocs.io/"
# The favicon (the product's own).
html_favicon = "_static/screenshots/favicon.png" if os.path.exists(os.path.join(os.path.dirname(__file__), "_static", "screenshots", "favicon.png")) else None
# The logo.
html_logo = "_static/logo.png"
# The static assets.
html_static_path = ["_static"]
# The extra stylesheet (the product palette).
html_css_files = ["extra.css"]
# The source-repository links Furo renders.
html_theme_options = {
  "source_repository": "https://github.com/HossamBalaha/Floatam/",
  "source_branch": "main",
  "source_directory": "docs/",
  # The top-of-page buttons.
  "top_of_page_buttons": ["view", "edit"],
}

# -- Options for the linkcheck builder ---------------------------------------

# The linkcheck skips the rate-limited and login-walled hosts.
linkcheck_ignore = [
  # The buy-me-a-coffee page rate-limits bots.
  r"https://www\.buymeacoffee\.com/.*",
]

# -- The measurement broadcast hook (one loader, every built page) -------------
#
# Contract from the GTM broadcast pattern: the measurement snippet reaches every built docs page
# through the html-page-context hook (never a per-page copy), it appends the container ONLY on
# public http(s) origins (localhost, loopback, private networks and file:// stay measurement-free
# on every local docs build), and it is consent-gated exactly like the app shell's loader
# (Assets/analytics.js): the container is fetched only after an explicit grant, which the app
# shell's banner or settings row records in localStorage under the same key.

# The measurement container id (must stay identical to Assets/analytics.js).
GTM_CONTAINER_ID = "GTM-TFR52DLC"

# The measurement snippet appended to every page's <head> (the container id is injected below
# through a placeholder replacement, so no fragile quote concatenation can break the JavaScript).
GTM_SNIPPET_TEMPLATE = """<script>
(function () {
  var containerId = "{{ContainerId}}";
  function IsPublicOrigin() {
    if (location.protocol !== "http:" && location.protocol !== "https:") { return false; }
    var host = location.hostname;
    if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "" || host.endsWith(".local")) { return false; }
    var m = host.match(/^(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})\\.(\\d{1,3})$/);
    if (m) { var a = Number(m[1]); var b = Number(m[2]); if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) { return false; } }
    return true;
  }
  window.dataLayer = window.dataLayer || [];
  function gtag() { dataLayer.push(arguments); }
  window.gtag = gtag;
  gtag("js", new Date());
  dataLayer.push({ "consent": { "ad_storage": "denied", "ad_user_data": "denied", "ad_personalization": "denied", "analytics_storage": "denied", "wait_for_update": 500 } });
  if (IsPublicOrigin()) {
    var consent = null;
    try { var raw = localStorage.getItem("FloatamV1:Measurement"); if (raw !== null) { var parsed = JSON.parse(raw); consent = (parsed && parsed.Consent === "Granted") ? "Granted" : "Denied"; } } catch (e) { consent = null; }
    if (consent === "Granted") {
      dataLayer.push({ "consent": { "ad_storage": "denied", "ad_user_data": "denied", "ad_personalization": "denied", "analytics_storage": "granted" } });
      var s = document.createElement("script");
      s.async = true;
      s.src = "https://www.googletagmanager.com/gtm.js?id=" + containerId;
      (document.head || document.documentElement).appendChild(s);
    }
  }
})();
</script>"""

# The final snippet with the container id substituted in.
GTM_SNIPPET = GTM_SNIPPET_TEMPLATE.replace("{{ContainerId}}", GTM_CONTAINER_ID)

# The Sphinx extension that appends the snippet to every built page.
def setup(app):
  """Wire the measurement snippet into every page's head."""
  # The page-context hook. Sphinx 9 emits html-page-context with the five-argument
  # signature (app, pagename, templatename, context, doctree); the handler must accept
  # all five or the build dies with "takes 4 positional arguments but 5 were given".
  def AddMeasurementSnippet(app, pagename, templatename, pagecontext, doctree):
    """Append the measurement snippet to the page's metatags block."""
    # Furo renders context["metatags"] inside <head>; appending is additive and safe.
    pagecontext["metatags"] = pagecontext.get("metatags", "") + GTM_SNIPPET

  # Register the hook for every HTML page built.
  app.connect("html-page-context", AddMeasurementSnippet)

# -- The nitpicky mode (docs-must-match-code) ----------------------------------

# Warnings are errors in CI (fail_on_warning in .readthedocs.yaml and -W locally).
nitpicky = False
