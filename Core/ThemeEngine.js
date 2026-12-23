// ThemeEngine.js — the interface-theme registry and its applier.
// Contract from the theme-system pattern: ONE registry lists every theme (the picker, the settings row and the
// docs page all read this list); light is the default; the theme applies live as picked and persists instantly;
// the CSS token layer in Assets/Floatam.css implements each registry entry as a [data-theme] block.

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const ThemeEngine = {};

  // The one registry of interface themes; CSS implements the matching [data-theme] token blocks.
  ThemeEngine.Registry = [
    { Id: "ModernLight", Label: "Modern Minimal (Light)", Mode: "Light", Swatch: ["#f4f6fa", "#0d9488"] },
    { Id: "ModernDark", Label: "Modern Minimal (Dark)", Mode: "Dark", Swatch: ["#0b1220", "#2dd4bf"] },
    { Id: "Cyberpunk", Label: "Cyberpunk", Mode: "Dark", Swatch: ["#0a0a14", "#ff2fb3"] },
    { Id: "Matrix", Label: "Matrix", Mode: "Dark", Swatch: ["#000800", "#22ff55"] },
    { Id: "RetroArcade", Label: "Retro Arcade", Mode: "Light", Swatch: ["#f5ecd7", "#e2571e"] },
    { Id: "SolarizedLight", Label: "Solarized Light", Mode: "Light", Swatch: ["#fdf6e3", "#268bd2"] },
    { Id: "SolarizedDark", Label: "Solarized Dark", Mode: "Dark", Swatch: ["#002b36", "#2aa198"] },
    { Id: "Monokai", Label: "Monokai", Mode: "Dark", Swatch: ["#272822", "#f92672"] },
    { Id: "GitHubDark", Label: "GitHub Dark", Mode: "Dark", Swatch: ["#0d1117", "#58a6ff"] },
    { Id: "TritanopiaSafe", Label: "Tritanopia-safe (Light)", Mode: "Light", Swatch: ["#f6f3ed", "#b45309"] },
    { Id: "HighContrastLight", Label: "High Contrast (Light)", Mode: "Light", Swatch: ["#ffffff", "#000000"] },
    { Id: "HighContrastDark", Label: "High Contrast (Dark)", Mode: "Dark", Swatch: ["#000000", "#ffffff"] },
    { Id: "OledBlack", Label: "OLED Pure Black", Mode: "Dark", Swatch: ["#000000", "#00e5a0"], Hint: "Pure #000000 surfaces save OLED power" }
  ];

  // The typography families applied through the data-typography attribute.
  ThemeEngine.TypographyRegistry = [
    { Id: "Modern", Label: "Modern", Hint: "System sans stack" },
    { Id: "Retro", Label: "Retro", Hint: "Terminal mono stack" },
    { Id: "Playful", Label: "Playful", Hint: "Rounded stack" },
    { Id: "Elegant", Label: "Elegant", Hint: "Serif stack" },
    { Id: "Mono", Label: "Mono", Hint: "Code mono stack" }
  ];

  // Read the live theme id from the document.
  ThemeEngine.CurrentTheme = function () {
    // Return the applied data-theme value, defaulting to the light default.
    return document.documentElement.dataset.theme || "ModernLight";
  };

  // Read the live typography id from the document.
  ThemeEngine.CurrentTypography = function () {
    // Return the applied data-typography value, defaulting to Modern.
    return document.documentElement.dataset.typography || "Modern";
  };

  // Report whether the current theme is a dark-mode theme.
  ThemeEngine.IsDark = function () {
    // Look the theme up in the registry.
    const entry = ThemeEngine.Registry.find((item) => item.Id === ThemeEngine.CurrentTheme());
    // Dark when the registry says so (the light default when the id is unknown).
    return Boolean(entry && entry.Mode === "Dark");
  };

  // Apply a theme instantly (used for live preview and for the persistent choice).
  ThemeEngine.ApplyTheme = function (themeId) {
    // Validate the id against the registry.
    const entry = ThemeEngine.Registry.find((item) => item.Id === themeId);
    // Unknown ids fall back to the light default.
    const safeId = entry ? entry.Id : "ModernLight";
    // Apply the attribute the CSS token layer reacts to.
    document.documentElement.dataset.theme = safeId;
    // Announce the change so the status footer and dock can refresh their chips.
    window.Floatam.Utils.Bus.Emit("ThemeChanged", safeId);
    // Return the id actually applied.
    return safeId;
  };

  // Apply a typography family instantly.
  ThemeEngine.ApplyTypography = function (typographyId) {
    // Validate the id against the typography registry.
    const entry = ThemeEngine.TypographyRegistry.find((item) => item.Id === typographyId);
    // Unknown ids fall back to Modern.
    const safeId = entry ? entry.Id : "Modern";
    // Apply the attribute the font stacks react to.
    document.documentElement.dataset.typography = safeId;
    // Return the id actually applied.
    return safeId;
  };

  // Persist the current appearance choices (called on Save from the settings dialog and by quick toggles).
  ThemeEngine.Persist = function () {
    // Write the appearance block MERGED over the stored one: replacing the whole key would
    // drop every sibling field (SplashGlass) the settings dialog and the boot path store
    // there, resetting the user's splash transparency after a quick theme toggle.
    const stored = window.Floatam.Storage.Get("Appearance", {}) || {};
    window.Floatam.Storage.Set("Appearance", Object.assign({}, stored, { Theme: ThemeEngine.CurrentTheme(), Typography: ThemeEngine.CurrentTypography() }));
  };

  // Toggle between the light and dark defaults of the current family (the dock quick-toggle).
  ThemeEngine.ToggleLightDark = function () {
    // Read the current theme entry.
    const currentEntry = ThemeEngine.Registry.find((item) => item.Id === ThemeEngine.CurrentTheme());
    // Detect the dark state from the registry.
    const isDark = Boolean(currentEntry && currentEntry.Mode === "Dark");
    // Stay inside the current family ONLY when a real pair exists (Modern, Solarized, High Contrast).
    // replaceAll (not replace): a first-occurrence replace could leave a second "Dark"/"Light"
    // inside a future id, silently pairing with the wrong theme.
    const pairedId = isDark ? currentEntry.Id.replaceAll("Dark", "Light") : currentEntry.Id.replaceAll("Light", "Dark");
    // The pair only counts when the replace actually changed the id AND the registry holds it.
    const pairedEntry = (pairedId !== currentEntry.Id) ? ThemeEngine.Registry.find((item) => item.Id === pairedId) : null;
    // Choose the target: the real pair when it exists, otherwise the modern defaults (an
    // unpaired theme like Cyberpunk or Matrix flips to the Modern light/dark default instead of
    // silently re-applying itself).
    const targetId = pairedEntry ? pairedEntry.Id : (isDark ? "ModernLight" : "ModernDark");
    // Apply the chosen theme.
    ThemeEngine.ApplyTheme(targetId);
    // Persist the change immediately (theme is an instant-apply family).
    ThemeEngine.Persist();
    // Return the new theme id for the toast message.
    return targetId;
  };

  // Attach the module to the global namespace.
  window.Floatam.ThemeEngine = ThemeEngine;
})();
