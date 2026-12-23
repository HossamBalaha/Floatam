// dereference-standalone.js — the symlink eliminator, run before electron-builder.
// Contract (mirrored from the reference application): a recursive walk over the suite tree replaces
// every symbolic link with a real copy, because the packager does not follow symlinks — a checkout
// that carries them (Windows developers, some CI caches) would ship a broken bundle. On a clean
// tree this script is a fast no-op that still prints the walk as its proof of work.

// Import the file-system module.
const fs = require("fs");

// Import the path helpers.
const path = require("path");

// The project root (one level above this script).
const PROJECT_ROOT = path.join(__dirname, "..");

// The folders the packager reads (the suite itself; node_modules is the packager's own business).
const WALK_ROOTS = ["Assets", "Core", "Apps", "build"];

// Count the replaced links for the report.
let replacedCount = 0;

// Walk one directory recursively, replacing every symlink with a real copy.
function DereferenceTree(absolutePath) {
  // Read the entries (defensively: a missing root is a no-op, not a crash).
  let entries = [];
  // Try the read.
  try {
    // Read.
    entries = fs.readdirSync(absolutePath, { withFileTypes: true });
  } catch (readError) {
    // Report and continue.
    console.warn("dereference-standalone: skipping", absolutePath, "-", readError.message);
    // Done with this root.
    return;
  }
  // Walk the entries.
  for (const entry of entries) {
    // The absolute child path.
    const childPath = path.join(absolutePath, entry.name);
    // The symlink check (lstat never follows the link itself).
    let isLink = false;
    // Try.
    try {
      // lstat.
      isLink = fs.lstatSync(childPath).isSymbolicLink();
    } catch (statError) {
      // A broken link or a vanished race: skip it.
      continue;
    }
    // The link path.
    if (isLink) {
      // Resolve the real target.
      let realPath = null;
      // Try.
      try {
        // realpath.
        realPath = fs.realpathSync(childPath);
      } catch (resolveError) {
        // A broken link: remove it (it would break the package build).
        fs.unlinkSync(childPath);
        // Count it.
        replacedCount += 1;
        // Report.
        console.log("  removed broken link:", path.relative(PROJECT_ROOT, childPath));
        // Next.
        continue;
      }
      // Remove the link.
      fs.unlinkSync(childPath);
      // Copy the real target over it (a directory or a file alike).
      fs.cpSync(realPath, childPath, { recursive: true });
      // Count it.
      replacedCount += 1;
      // Report.
      console.log("  dereferenced:", path.relative(PROJECT_ROOT, childPath), "->", path.relative(PROJECT_ROOT, realPath));
      // Continue into the fresh copy (it may hold more links).
      DereferenceTree(childPath);
      // Next.
      continue;
    }
    // Recurse into plain directories.
    if (entry.isDirectory()) {
      // Walk it.
      DereferenceTree(childPath);
    }
  }
}

// Run the walk over every root.
console.log("dereference-standalone: walking the suite tree ...");
// The roots.
for (const root of WALK_ROOTS) {
  // Walk.
  DereferenceTree(path.join(PROJECT_ROOT, root));
}
// The summary.
console.log("dereference-standalone: done -", replacedCount, "symlink(s) replaced (0 on a clean tree).");
