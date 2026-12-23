// IconLibrary.js — the one icon set Floatam uses everywhere (menus, dock, apps, buttons).
// A single 24x24 stroke icon family rendered from inline path data so the suite stays offline and dependency-free.

// Reuse the shared namespace.
window.Floatam = window.Floatam || {};

// Wrap the module in an IIFE to keep the icon table private.
(function () {
  // Hold the module object for this file.
  const Icons = {};

  // The inner markup of every icon, keyed by name; the outer <svg> wrapper is applied by Get().
  const IconSet = {
    Close: '<path d="M6 6l12 12"/><path d="M18 6L6 18"/>',
    Minimize: '<path d="M5 12h14"/>',
    Maximize: '<rect x="5" y="5" width="14" height="14" rx="2"/>',
    Restore: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 16V7a2 2 0 0 1 2-2h9"/>',
    Settings: '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>',
    Command: '<path d="M18 3a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3 3 3 0 0 0 3-3 3 3 0 0 0-3-3H6a3 3 0 0 0-3 3 3 3 0 0 0 3 3 3 3 0 0 0 3-3V6a3 3 0 0 0-3-3 3 3 0 0 0-3 3 3 3 0 0 0 3 3h12a3 3 0 0 0 3-3 3 3 0 0 0-3-3z"/>',
    Search: '<circle cx="11" cy="11" r="7"/><path d="M16.6 16.6L21 21"/>',
    ChevronDown: '<path d="M6 9l6 6 6-6"/>',
    ChevronRight: '<path d="M9 6l6 6-6 6"/>',
    Grip: '<circle cx="9" cy="6" r="1.1"/><circle cx="15" cy="6" r="1.1"/><circle cx="9" cy="12" r="1.1"/><circle cx="15" cy="12" r="1.1"/><circle cx="9" cy="18" r="1.1"/><circle cx="15" cy="18" r="1.1"/>',
    Info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><path d="M12 8h.01"/>',
    Check: '<path d="M5 13l4 4L19 7"/>',
    Alert: '<path d="M10.3 4.1L2.6 18a2 2 0 0 0 1.7 3h15.4a2 2 0 0 0 1.7-3L13.7 4.1a2 2 0 0 0-3.4 0z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
    Sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="M4.9 4.9l1.4 1.4"/><path d="M17.7 17.7l1.4 1.4"/><path d="M19.1 4.9l-1.4 1.4"/><path d="M6.3 17.7l-1.4 1.4"/>',
    Moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    Download: '<path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M7 10l5 5 5-5"/><path d="M12 15V3"/>',
    Upload: '<path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M7 8l5-5 5 5"/><path d="M12 3v12"/>',
    Save: '<path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><path d="M17 21v-8H7v8"/><path d="M7 3v5h8"/>',
    Copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    Folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
    FolderOpen: '<path d="M6 14V6a2 2 0 0 1 2-2h4l2 3h6a2 2 0 0 1 2 2v5"/><path d="M3 14h18l-2.2 6.4a1 1 0 0 1-.95.6H6.15a1 1 0 0 1-.95-.6L3 14z"/>',
    FolderDown: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><path d="M12 10v7"/><path d="M9 14l3 3 3-3"/>',
    File: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    FileText: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    FilePlus: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M12 11v6"/><path d="M9 14h6"/>',
    FileX: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M9.5 10.5l5 5"/><path d="M14.5 10.5l-5 5"/>',
    Image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    Video: '<rect x="2" y="6" width="14" height="12" rx="2"/><path d="M16 12l6-3.5v7z"/>',
    Trash: '<path d="M3 6h18"/><path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/>',
    Edit: '<path d="M17 3a2.8 2.8 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>',
    Refresh: '<path d="M23 4v6h-6"/><path d="M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10"/><path d="M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>',
    Plus: '<path d="M12 5v14"/><path d="M5 12h14"/>',
    ExternalLink: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><path d="M15 3h6v6"/><path d="M10 14L21 3"/>',
    Zap: '<path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/>',
    Layers: '<path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/>',
    Archive: '<path d="M21 8v13H3V8"/><path d="M1 3h22v5H1z"/><path d="M10 12h4"/>',
    Tag: '<path d="M20.6 13.4L11 3H3v8l9.6 10.4a2 2 0 0 0 2.9 0l5.1-5.1a2 2 0 0 0 0-2.9z"/><path d="M7 7h.01"/>',
    Type: '<path d="M4 7V4h16v3"/><path d="M9 20h6"/><path d="M12 4v16"/>',
    Upper: '<path d="M12 19V5"/><path d="M5 12l7-7 7 7"/>',
    Lower: '<path d="M12 5v14"/><path d="M5 12l7 7 7-7"/>',
    Clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 3"/>',
    Scissors: '<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M20 4L8.1 15.9"/><path d="M14.5 15.5L20 21"/><path d="M8.1 8.1L12 12"/>',
    Star: '<path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/>',
    Camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    Scan: '<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 12h10"/>',
    Chart: '<path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/>',
    Palette: '<circle cx="13.5" cy="6.5" r="1.2"/><circle cx="17.5" cy="10.5" r="1.2"/><circle cx="8.5" cy="7.5" r="1.2"/><circle cx="6.5" cy="12.5" r="1.2"/><path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c1.9 0 3-1.3 3-2.7 0-.7-.3-1.3-.7-1.8-.4-.4-.7-1-.7-1.5 0-1.1.9-2 2-2h2.4c2.2 0 4-1.8 4-4C22 6 17.5 2 12 2z"/>',
    Hash: '<path d="M4 9h16"/><path d="M4 15h16"/><path d="M10 3L8 21"/><path d="M16 3l-2 18"/>',
    Expand: '<path d="M15 3h6v6"/><path d="M9 21H3v-6"/><path d="M21 3l-7 7"/><path d="M3 21l7-7"/>',
    Crop: '<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>',
    Code: '<path d="M16 18l6-6-6-6"/><path d="M8 6l-6 6 6 6"/>',
    Terminal: '<path d="M4 17l6-5-6-5"/><path d="M12 19h8"/>',
    Braces: '<path d="M8 3H7a2 2 0 0 0-2 2v4a2 2 0 0 1-2 2 2 2 0 0 1 2 2v4a2 2 0 0 0 2 2h1"/><path d="M16 3h1a2 2 0 0 1 2 2v4a2 2 0 0 0 2 2 2 2 0 0 0-2 2v4a2 2 0 0 1-2 2h-1"/>',
    Link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    Collapse: '<path d="M3 6h18"/><path d="M3 12h13"/><path d="M3 18h9"/>',
    Wind: '<path d="M9.6 4.6A2 2 0 1 1 11 8H2"/><path d="M12.6 19.4A2 2 0 1 0 14 16H2"/><path d="M17.5 8a2.5 2.5 0 1 1 2 4H2"/>',
    Swap: '<path d="M8 3L4 7l4 4"/><path d="M4 7h16"/><path d="M16 21l4-4-4-4"/><path d="M20 17H4"/>',
    Shield: '<path d="M12 22s8-3.5 8-10V5l-8-3-8 3v7c0 6.5 8 10 8 10z"/>',
    Camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    Globe2: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a15 15 0 0 1 0 18 15 15 0 0 1 0-18z"/>',
    Grid: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/>',
    Wand: '<path d="M15 4V2"/><path d="M15 10V8"/><path d="M12 7h-2"/><path d="M20 7h-2"/><path d="M3 21l9-9"/><path d="M13 6l1 1"/>',
    Terminal: '<path d="M4 17l6-5-6-5"/><path d="M12 19h8"/>',
    Translate: '<path d="M5 8l6 6"/><path d="M4 14l6-6 2-2"/><path d="M2 5h12"/><path d="M7 2h1"/><path d="M22 22l-5-10-5 10"/><path d="M14 18h6"/>',
    List: '<path d="M8 6h13"/><path d="M8 12h13"/><path d="M8 18h13"/><path d="M3 6h.01"/><path d="M3 12h.01"/><path d="M3 18h.01"/>',
    AlignBottom: '<path d="M4 4h16"/><path d="M4 10h16"/><path d="M4 16h10"/><path d="M2 21h20"/>',
    Play: '<path d="M6 4l14 8-14 8z"/>',
    Repeat: '<path d="M17 1l4 4-4 4"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><path d="M7 23l-4-4 4-4"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>',
    Book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    Cube: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7L12 12l8.7-5"/><path d="M12 22V12"/>',
    AppGrid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    Volume: '<path d="M11 5L6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/>',
    Move: '<path d="M5 9l-3 3 3 3"/><path d="M9 5l3-3 3 3"/><path d="M15 19l-3 3-3-3"/><path d="M19 9l3 3-3 3"/><path d="M2 12h20"/><path d="M12 2v20"/>',
    Pin: '<path d="M8 3h8"/><path d="M10 3v5l-2.5 4h9L14 8V3"/><path d="M12 12v9"/>',
    Monitor: '<rect x="2" y="4" width="20" height="14" rx="2"/><path d="M8 21h8"/><path d="M12 18v3"/>',
    Globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3c3 3.5 3 14.5 0 18"/><path d="M12 3c-3 3.5-3 14.5 0 18"/>',
    Package: '<path d="M21 8l-9-5-9 5v8l9 5 9-5V8z"/><path d="M3 8l9 5 9-5"/><path d="M12 13v8"/>',
    Lock: '<rect x="4" y="11" width="16" height="9" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    Eye: '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7-11-7-11-7z"/><circle cx="12" cy="12" r="3"/>',
    Binary: '<rect x="3" y="3" width="7" height="10" rx="1.5"/><rect x="14" y="11" width="7" height="10" rx="1.5"/><path d="M6.5 21h0"/><path d="M17.5 3h0"/>',
    Ruler: '<path d="M2 15.5L15.5 2L22 8.5L8.5 22z"/><path d="M6 12l2 2"/><path d="M9.5 8.5l2 2"/><path d="M13 5l2 2"/>'
  };

  // Build a styled SVG element for the named icon at the requested pixel size.
  Icons.Get = function (name, pixelSize) {
    // Default the size to 18 pixels when the caller omitted it.
    const size = pixelSize || 18;
    // Look up the inner markup, falling back to the info glyph for unknown names.
    const markup = IconSet[name] || IconSet.Info;
    // Create the outer SVG element with the shared stroke styling.
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    // Configure the standard 24x24 view box.
    svg.setAttribute("viewBox", "0 0 24 24");
    // Size the icon to the requested pixel value.
    svg.setAttribute("width", String(size));
    // Keep width and height identical so icons stay square.
    svg.setAttribute("height", String(size));
    // Fill nothing; strokes carry the shape.
    svg.setAttribute("fill", "none");
    // Inherit the text color of the surrounding context.
    svg.setAttribute("stroke", "currentColor");
    // Use the family stroke width.
    svg.setAttribute("stroke-width", "1.8");
    // Round the line ends for the soft family look.
    svg.setAttribute("stroke-linecap", "round");
    // Round the joins the same way.
    svg.setAttribute("stroke-linejoin", "round");
    // Hide the glyph from assistive technology; labels live beside the icon.
    svg.setAttribute("aria-hidden", "true");
    // Mark the element with the icon class for styling.
    svg.classList.add("Icon");
    // Inject the icon markup.
    svg.innerHTML = markup;
    // Return the finished element.
    return svg;
  };

  // Return the sorted list of every available icon name (used by tests and docs).
  Icons.Names = function () {
    // Sort a copy of the key set so the list is stable.
    return Object.keys(IconSet).sort();
  };

  // Attach the module to the global namespace.
  window.Floatam.Icons = Icons;
})();
