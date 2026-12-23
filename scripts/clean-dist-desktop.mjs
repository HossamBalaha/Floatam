// clean-dist-desktop.mjs — the dist-desktop sweeper, run before electron-builder.
// Contract (mirrored from the reference application): a stale output folder breaks the packager in
// two silent ways — a held-open Setup.exe from a manual run makes NSIS fail AFTER the slow build,
// and leftover artifacts from an older version attach to the new release. The sweep removes the
// folder wholesale; electron-builder recreates it deterministically.

// Import the file-system module.
import fs from "node:fs";

// Import the path helpers.
import path from "node:path";

// The project root (one level above this script).
const PROJECT_ROOT = path.join(import.meta.dirname, "..");

// The packager output folder.
const OUTPUT_DIR = path.join(PROJECT_ROOT, "dist-desktop");

// Sweep when present.
if (fs.existsSync(OUTPUT_DIR)) {
  // Remove the whole tree.
  fs.rmSync(OUTPUT_DIR, { recursive: true, force: true });
  // Report.
  console.log("clean-dist-desktop: swept dist-desktop/");
} else {
  // Nothing to sweep.
  console.log("clean-dist-desktop: dist-desktop/ absent - nothing to sweep");
}
