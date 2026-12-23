#!/usr/bin/env python3
# sync-version.py — the single-source version gate for Floatam.
# Contract: package.json holds THE version (the one editable place). Every other copy —
# CITATION.cff (version + date-released), sw.js (the version-stamped cache name), the JSON-LD
# softwareVersion in index.html, the AppVersion constant in Core/SettingsDialog.js, the boot line
# in Core/AppRegistry.js and docs/conf.py — must agree with it. With --check the script exits 1 on
# drift (the CI gate); with --write (or no flag) it rewrites every copy to match.

# The argument parser.
import argparse

# The json reader/writer.
import json

# The path helpers.
import os

# The regular expressions.
import re

# The root of the project.
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The release date (the single dated-release date; the changelog heading carries the same one).
RELEASE_DATE = "2026-12-23"


def ReadText(relativePath):
  """Read a project file as text."""
  # Hand it back.
  with open(os.path.join(PROJECT_ROOT, relativePath), encoding="utf-8") as handle:
    # Read.
    return handle.read()


def WriteText(relativePath, text):
  """Write a project file as text."""
  # Write.
  with open(os.path.join(PROJECT_ROOT, relativePath), "w", encoding="utf-8") as handle:
    # Write.
    handle.write(text)


def Main():
  """Sync or check every version copy."""
  # The argument parser.
  parser = argparse.ArgumentParser(description="Sync the single-source version across the tree.")
  # The check flag.
  parser.add_argument("--check", action="store_true", help="Verify every copy agrees; exit 1 on drift.")
  # The parsed arguments.
  args = parser.parse_args()
  # The source of truth.
  packageJson = json.load(open(os.path.join(PROJECT_ROOT, "package.json"), encoding="utf-8"))
  # The version.
  version = packageJson["version"]
  # The drift collector.
  drifts = []
  # The write actions.
  writes = []

  # 1. CITATION.cff: version + date-released.
  citation = ReadText("CITATION.cff")
  # The version line.
  citationVersion = re.search(r'^version:\s*"?([0-9.]+)"?', citation, re.M)
  # Drift?
  if citationVersion and citationVersion.group(1) != version:
    # Record.
    drifts.append("CITATION.cff version is %s, expected %s" % (citationVersion.group(1), version))
    # The fix.
    if not args.check:
      # Rewrite.
      citation = re.sub(r'^(version:\s*"?)[0-9.]+("?)$', r"\g<1>" + version + r"\g<2>", citation, count=1, flags=re.M)
      # The date too.
      citation = re.sub(r'^(date-released:\s*"?)[0-9-]+("?)$', r"\g<1>" + RELEASE_DATE + r"\g<2>", citation, count=1, flags=re.M)
      # Queue.
      writes.append(("CITATION.cff", citation))
  # The date check.
  citationDate = re.search(r'^date-released:\s*"?([0-9-]+)"?', citation, re.M)
  # Drift?
  if citationDate and citationDate.group(1) != RELEASE_DATE:
    # Record.
    drifts.append("CITATION.cff date-released is %s, expected %s" % (citationDate.group(1), RELEASE_DATE))
    # The fix.
    if not args.check:
      # Rewrite the date only.
      fresh = re.sub(r'^(date-released:\s*"?)[0-9-]+("?)$', r"\g<1>" + RELEASE_DATE + r"\g<2>", citation, count=1, flags=re.M)
      # Queue (deduplicated by path).
      writes = [(path, text) for (path, text) in writes if path != "CITATION.cff"] + [("CITATION.cff", fresh)]

  # 2. sw.js: the version-stamped cache name (FloatamCache-v0.2.0).
  sw = ReadText("sw.js")
  # The cache stamp.
  swMatch = re.search(r'FloatamCache-v([0-9.]+)', sw)
  # Drift?
  if swMatch and swMatch.group(1) != version:
    # Record.
    drifts.append("sw.js cache stamp is v%s, expected v%s" % (swMatch.group(1), version))
    # The fix.
    if not args.check:
      # Rewrite.
      sw = sw.replace("FloatamCache-v" + swMatch.group(1), "FloatamCache-v" + version, 1)
      # Queue.
      writes.append(("sw.js", sw))

  # 3. index.html: the JSON-LD softwareVersion.
  indexHtml = ReadText("index.html")
  # The version string.
  indexMatch = re.search(r'"softwareVersion":\s*"([0-9.]+)"', indexHtml)
  # Drift?
  if indexMatch and indexMatch.group(1) != version:
    # Record.
    drifts.append("index.html softwareVersion is %s, expected %s" % (indexMatch.group(1), version))
    # The fix.
    if not args.check:
      # Rewrite.
      indexHtml = indexHtml.replace('"softwareVersion": "%s"' % indexMatch.group(1), '"softwareVersion": "%s"' % version, 1)
      # Queue.
      writes.append(("index.html", indexHtml))

  # 4. Core/SettingsDialog.js: the AppVersion constant.
  settings = ReadText("Core/SettingsDialog.js")
  # The constant.
  settingsMatch = re.search(r'const AppVersion = "([0-9.]+)";', settings)
  # Drift?
  if settingsMatch and settingsMatch.group(1) != version:
    # Record.
    drifts.append("Core/SettingsDialog.js AppVersion is %s, expected %s" % (settingsMatch.group(1), version))
    # The fix.
    if not args.check:
      # Rewrite.
      settings = settings.replace('const AppVersion = "%s";' % settingsMatch.group(1), 'const AppVersion = "%s";' % version, 1)
      # Queue.
      writes.append(("Core/SettingsDialog.js", settings))

  # 5. Core/AppRegistry.js: the boot console line.
  registry = ReadText("Core/AppRegistry.js")
  # The boot line.
  registryMatch = re.search(r'console\.info\("Floatam ([0-9.]+) booted', registry)
  # Drift?
  if registryMatch and registryMatch.group(1) != version:
    # Record.
    drifts.append("Core/AppRegistry.js boot line is %s, expected %s" % (registryMatch.group(1), version))
    # The fix.
    if not args.check:
      # Rewrite.
      registry = registry.replace('console.info("Floatam %s booted' % registryMatch.group(1), 'console.info("Floatam %s booted' % version, 1)
      # Queue.
      writes.append(("Core/AppRegistry.js", registry))

  # 6. docs/conf.py: the release variable (when the docs tree exists).
  confPath = os.path.join(PROJECT_ROOT, "docs", "conf.py")
  # The existence check.
  if os.path.exists(confPath):
    # Read.
    conf = ReadText("docs/conf.py")
    # The release.
    confMatch = re.search(r'^release\s*=\s*"([0-9.]+)"', conf, re.M)
    # Drift?
    if confMatch and confMatch.group(1) != version:
      # Record.
      drifts.append("docs/conf.py release is %s, expected %s" % (confMatch.group(1), version))
      # The fix.
      if not args.check:
        # Rewrite.
        conf = re.sub(r'(^release\s*=\s*")[0-9.]+(")', r"\g<1>" + version + r"\g<2>", conf, count=1, flags=re.M)
        # Queue.
        writes.append(("docs/conf.py", conf))

  # 7. The changelog heading carries the same version and date.
  changelog = ReadText("CHANGELOG.md")
  # The heading.
  headingMatch = re.search(r'^## \[([0-9.]+)\] - ([0-9-]+)$', changelog, re.M)
  # Drift?
  if headingMatch and (headingMatch.group(1) != version or headingMatch.group(2) != RELEASE_DATE):
    # Record.
    drifts.append("CHANGELOG.md heading is [%s] - %s, expected [%s] - %s" % (headingMatch.group(1), headingMatch.group(2), version, RELEASE_DATE))
    # No auto-fix: the changelog heading is a human decision (the gate names it instead).

  # Report.
  if drifts:
    # List them.
    print("sync-version: DRIFT DETECTED against package.json %s:" % version)
    # Each one.
    for drift in drifts:
      # Report.
      print("  -", drift)
    # The write path.
    if not args.check:
      # Apply the queued writes.
      for (relativePath, text) in writes:
        # Write.
        WriteText(relativePath, text)
        # Report.
        print("  fixed:", relativePath)
      # The unfixed leftovers.
      if len(writes) < len(drifts):
        # Report.
        print("  NOTE: changelog headings are never auto-rewritten; update CHANGELOG.md by hand.")
    # Exit non-zero in check mode.
    if args.check:
      # Exit.
      raise SystemExit(1)
  else:
    # The clean report.
    print("sync-version: every version copy agrees with package.json %s (date %s)." % (version, RELEASE_DATE))


# Run the sync.
if __name__ == "__main__":
  # Go.
  Main()
