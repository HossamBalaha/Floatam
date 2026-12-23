// build-suite.mjs — the `npm run build` / `bun run build` step for the static suite.
// Contract: the suite has NO bundler (that is the point — it runs from file:// with zero build
// output), so this "build" is the verification + validation pass that proves the tree is
// packagable: every JavaScript file parses (node --check), the HTML wiring is complete (every
// script the index references exists and every app file registers), the icon chain is present,
// and the manifest's icon set is whole. A build that passes here can be packaged by
// electron-builder with no surprises.

// Import the file-system module.
import fs from "node:fs";

// Import the path helpers.
import path from "node:path";

// Import the child-process module for node --check.
import { execFileSync } from "node:child_process";

// The project root (one level above this script).
const PROJECT_ROOT = path.join(import.meta.dirname, "..");

// The failure collector.
const failures = [];

// One check that records its outcome.
function Check(label, passed, detail) {
  // Record.
  if (passed) {
    // Report.
    console.log("  OK  ", label);
  } else {
    // Record the failure.
    failures.push(label + (detail ? " - " + detail : ""));
    // Report.
    console.error("  FAIL", label, detail || "");
  }
}

// Read a file as text.
function ReadText(relativePath) {
  // Hand it back.
  return fs.readFileSync(path.join(PROJECT_ROOT, relativePath), "utf-8");
}

// The banner.
console.log("build-suite: validating the static suite tree ...");

// 1. Every JavaScript file parses (node --check).
const jsFiles = [];
// The walk function.
function CollectJs(absolutePath) {
  // Read the entries.
  for (const entry of fs.readdirSync(absolutePath, { withFileTypes: true })) {
    // The child path.
    const childPath = path.join(absolutePath, entry.name);
    // Recurse into directories.
    if (entry.isDirectory()) {
      // Walk.
      CollectJs(childPath);
      // Next.
      continue;
    }
    // Collect the JS files (the electron scripts use CJS; the suite uses classic scripts).
    if (entry.name.endsWith(".js")) {
      // Collect.
      jsFiles.push(childPath);
    }
  }
}
// Walk the suite folders.
for (const root of ["Core", "Apps"]) {
  // Walk.
  CollectJs(path.join(PROJECT_ROOT, root));
}
// The top-level shell scripts too.
jsFiles.push(path.join(PROJECT_ROOT, "electron-main.js"));
jsFiles.push(path.join(PROJECT_ROOT, "preload.js"));
// Check each file.
for (const jsFile of jsFiles) {
  // The relative name for the report.
  const relativeName = path.relative(PROJECT_ROOT, jsFile);
  // Parse-check it.
  try {
    // node --check.
    execFileSync(process.execPath, ["--check", jsFile], { stdio: "pipe" });
    // Report the parse.
    console.log("  OK    parse:", relativeName);
  } catch (parseError) {
    // Record the failure with the first error line.
    const errorText = String(parseError.stderr || parseError.message).split("\n").filter(Boolean).slice(0, 2).join(" | ");
    // Record.
    failures.push("parse: " + relativeName + " - " + errorText);
    // Report.
    console.error("  FAIL  parse:", relativeName, errorText);
  }
}

// 2. The HTML wiring: every script the index references exists.
const indexHtml = ReadText("index.html");
// The referenced script paths.
const scriptRefs = [...indexHtml.matchAll(/<script src="([^"]+)"><\/script>/g)].map((match) => match[1]);
// Every referenced script must exist.
for (const scriptRef of scriptRefs) {
  // The check.
  Check("wiring: " + scriptRef + " exists", fs.existsSync(path.join(PROJECT_ROOT, scriptRef.replace(/^\.\//, ""))));
}
// The wiring must include the registry BEFORE the apps (the singleton boot order).
const registryIndex = scriptRefs.indexOf("Core/AppRegistry.js");
// The first app.
const firstAppIndex = scriptRefs.findIndex((ref) => ref.startsWith("Apps/"));
// The order check.
Check("wiring: AppRegistry loads before the apps", registryIndex !== -1 && firstAppIndex !== -1 && registryIndex < firstAppIndex);
// The ArchiveEngine must load after the ZipEngine (it builds on the exports).
const zipIndex = scriptRefs.indexOf("Core/ZipEngine.js");
// The archive engine.
const archiveIndex = scriptRefs.indexOf("Core/ArchiveEngine.js");
// The dependency order.
Check("wiring: ArchiveEngine loads after ZipEngine", zipIndex !== -1 && archiveIndex !== -1 && zipIndex < archiveIndex);

// 3. Every app file registers an app (the register call exists).
for (const appFile of fs.readdirSync(path.join(PROJECT_ROOT, "Apps"))) {
  // The check.
  Check("register: Apps/" + appFile + " calls RegisterApp", ReadText("Apps/" + appFile).includes("Floatam.RegisterApp("));
}

// 4. The icon chain is present (the gen-favicons.py output set).
for (const iconFile of ["favicon-16x16.png", "favicon-32x32.png", "favicon-96x96.png", "apple-touch-icon.png", "android-chrome-192x192.png", "android-chrome-512x512.png", "mstile-150x150.png", "favicon.ico", "icon.ico", "splash-logo.png", "logo.svg"]) {
  // The check.
  Check("icons: Assets/" + iconFile, fs.existsSync(path.join(PROJECT_ROOT, "Assets", iconFile)));
}

// 5. The manifest icons resolve.
const manifest = JSON.parse(ReadText("site.webmanifest"));
// The icon entries.
for (const iconEntry of manifest.icons || []) {
  // The check.
  Check("manifest icon: " + iconEntry.src, fs.existsSync(path.join(PROJECT_ROOT, iconEntry.src.replace("./", ""))));
}

// 6. The CSS is non-empty and the stylesheet is linked.
Check("stylesheet: Floatam.css linked", indexHtml.includes("Assets/Floatam.css"));
Check("stylesheet: Floatam.css non-empty", fs.statSync(path.join(PROJECT_ROOT, "Assets", "Floatam.css")).size > 10000);

// 7. The tool count: the apps define tool cards (a wiring break shows as a missing handler).
let toolCount = 0;
// The per-app count.
for (const appFile of fs.readdirSync(path.join(PROJECT_ROOT, "Apps"))) {
  // The source.
  const source = ReadText("Apps/" + appFile);
  // Count the tool entries (the { Id: "X", Label: pattern inside the Tools arrays).
  const matches = source.match(/\{ Id: "[A-Za-z0-9]+", Label: "[^"]+"/g);
  // The concat-generated editors (OpenWith) add more; the static count is the floor.
  if (matches) {
    // Sum.
    toolCount += matches.length;
  }
}
// The floor check (the shipped count at 0.2.0 is 78; anything below 70 means a broken Tools array).
Check("tools: at least 70 tool entries defined (found " + toolCount + ")", toolCount >= 70);

// 8. The screen-picker overlay script: the main process builds it as a STRING and injects it
// through executeJavaScript, so a broken script (a main-process expression leaking unquoted into
// the text, a stray quote) is invisible to the parse checks above — the overlay page throws at
// RUNTIME, the injection rejects, and the pick dies as a silent "cancelled" (the shell reappearing
// a second after the click). This gate compiles the generated script and proves the gesture
// listeners exist, so that defect class can never ship again.
try {
  // The main process source.
  const electronMainSource = ReadText("electron-main.js");
  // Locate the picker-script builder.
  const builderStart = electronMainSource.indexOf("function BuildPickerScript(");
  // It must exist.
  if (builderStart === -1) {
    // Fail the gate.
    Check("picker: BuildPickerScript exists", false);
  } else {
    // Brace-match the function body.
    let builderDepth = 0;
    let builderEnd = -1;
    for (let i = builderStart; i < electronMainSource.length; i += 1) {
      // Track the nesting.
      const ch = electronMainSource[i];
      // Open.
      if (ch === "{") { builderDepth += 1; }
      // Close.
      if (ch === "}") { builderDepth -= 1; if (builderDepth === 0) { builderEnd = i + 1; break; } }
    }
    // The extracted function text.
    const builderText = electronMainSource.slice(builderStart, builderEnd);
    // Evaluate it in this scope (it is self-contained: parameters only).
    const builderFactory = new Function(builderText + "; return BuildPickerScript;")();
    // Generate the script exactly as the handler does (a sample data URL, HiDPI, a secondary display origin).
    const generatedScript = builderFactory("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", 1.25, 1920, 108);
    // The compile proof (a syntax error throws here).
    new Function(generatedScript);
    // The shape proof: the gesture listeners and the origin baking must all be present.
    const requiredTokens = ["addEventListener('mousemove'", "addEventListener('mousedown'", "addEventListener('keydown'", "addEventListener('contextmenu'", "return new Promise", "originX=", "originY="];
    // The missing set.
    const missingTokens = requiredTokens.filter((token) => generatedScript.indexOf(token) === -1);
    // The embedded-frame proof: the data URL must be baked as a string LITERAL, never an
    // identifier expression the overlay cannot resolve.
    const identifierLeak = /\bdataUrl\b/.test(generatedScript);
    // The single-copy proof: the (now multi-megabyte) capture literal must appear EXACTLY once in
    // the script — a second copy for the background layer doubles the injection for nothing.
    const dataUrlEmbeddings = (generatedScript.match(/data:image\/png;base64,/g) || []).length;
    // The frame must reuse the image source at runtime instead of re-embedding it.
    const reusesSource = generatedScript.indexOf("backgroundImage='url('+img.src+')'") !== -1;
    // The gate verdict.
    Check("picker: overlay script compiles, gestures wired, no identifier leak", missingTokens.length === 0 && !identifierLeak, missingTokens.join(",") + (identifierLeak ? " dataUrl leaked into the overlay text" : ""));
    // The capture-resolution gate: the main process must request the thumbnail through the REAL
    // Electron option (thumbnailSize). The previous thumbnailWidth/thumbnailHeight keys are
    // silently ignored as unknown options, so every capture returned at the ~150x150 DEFAULT
    // thumbnail and the overlay stretched it across the screen — the "screenshot is pixelized,
    // not the real screen" report.
    const captureUsesThumbnailSize = electronMainSource.indexOf("thumbnailSize: { width: Math.ceil(maxPhysicalWidth), height: Math.ceil(maxPhysicalHeight) }") !== -1;
    Check("picker: capture requests physical-pixel thumbnails, one embedding, source reused", captureUsesThumbnailSize && dataUrlEmbeddings === 1 && reusesSource, "embeddings=" + dataUrlEmbeddings + ", reusesSource=" + reusesSource);
  }
} catch (pickerError) {
  // The compile itself failed.
  Check("picker: overlay script compiles, gestures wired, no identifier leak", false, String(pickerError.message));
}

// 9. The orphaned-class scan: every class the apps and core reference (className=, El(tag, "Class"),
// classList.add) must exist in the stylesheet. A referenced-but-undefined class renders the raw
// OS control silently — the .FindArea case (three apps) and the .CodeArea case (five editor
// sites) both shipped that way: no error, no warning, just gray-bordered textareas inside a
// themed UI. The whitelist carries the by-design hooks: elements fully styled inline to stay
// mount-independent (the terminal's self-contained rows, the dock's off-screen hint, the
// companion dialog host) and the runtime state classes.
try {
  // The stylesheet's defined class set (any selector position).
  const definedClasses = new Set();
  for (const cssMatch of fs.readFileSync(path.join(PROJECT_ROOT, "Assets", "Floatam.css"), "utf-8").matchAll(/\.([A-Za-z][A-Za-z0-9]+)/g)) {
    definedClasses.add(cssMatch[1]);
  }
  // The by-design inline-styled hooks and runtime state classes.
  const whitelisted = new Set(["CompanionPicker", "DockFanHint", "TerminalRow", "TerminalError", "TerminalProbe", "Active", "Selected", "Open", "Pinned", "Disabled", "Hidden", "Compact", "Busy", "Dragging", "Focused"]);
  // The collected references (class -> files).
  const classRefs = new Map();
  // The record helper.
  const record = (tokenList, file) => {
    // Split the multi-class token lists.
    for (const cls of tokenList.trim().split(/\s+/)) {
      // Skip empties.
      if (!cls) { continue; }
      // Register the file.
      if (!classRefs.has(cls)) { classRefs.set(cls, new Set()); }
      classRefs.get(cls).add(file);
    }
  };
  // Walk the app and core sources.
  for (const dir of ["Apps", "Core"]) {
    // Each file.
    for (const jsName of fs.readdirSync(path.join(PROJECT_ROOT, dir))) {
      // Only JS.
      if (!jsName.endsWith(".js")) { continue; }
      // The relative name.
      const relName = dir + "/" + jsName;
      // The source.
      const source = ReadText(relName);
      // className = "X Y".
      for (const match of source.matchAll(/className\s*=\s*"([A-Za-z0-9 _-]+)"/g)) { record(match[1], relName); }
      // El(tag, "Class").
      for (const match of source.matchAll(/El\("[a-z]+",\s*"([A-Za-z0-9 _-]+)"/g)) { record(match[1], relName); }
      // classList.add("X").
      for (const match of source.matchAll(/classList\.add\("([A-Za-z0-9 _-]+)"\)/g)) { record(match[1], relName); }
    }
  }
  // The orphans.
  const orphaned = [...classRefs.entries()].filter(([cls]) => !definedClasses.has(cls) && !whitelisted.has(cls));
  // The gate verdict (list every orphan in the detail).
  Check("classes: every referenced class is styled (or whitelisted)", orphaned.length === 0, orphaned.map(([cls, files]) => cls + " -> " + [...files].join(", ")).join(" | "));
} catch (orphanError) {
  // The scan itself failed.
  Check("classes: every referenced class is styled (or whitelisted)", false, String(orphanError.message));
}

// The summary.
if (failures.length > 0) {
  // Fail the build.
  console.error("build-suite: FAILED with", failures.length, "error(s):");
  // List them.
  failures.forEach((failure) => console.error("  -", failure));
  // Exit non-zero.
  process.exit(1);
}
// The success report.
console.log("build-suite: OK -", jsFiles.length, "JS files parsed,", scriptRefs.length, "scripts wired,", toolCount, "tool entries defined.");
