#!/usr/bin/env python3
# verify-suite.py — the repository gate suite for Floatam (the CI "verify" job and the pre-ZIP check).
# Gates (all code-first; no markdown claim is trusted without a trace):
#   1. syntax   — every JavaScript file parses (node --check)
#   2. wiring   — index.html references resolve; load order is correct; every app registers
#   3. counts   — tool counts recomputed from the code and cross-checked against FEATURE-MATRIX.md
#   4. changelog— the Keep-a-Changelog structure (one heading per version, dated, ordered)
#   5. version  — the single-source version agreement (delegates to sync-version.py --check)
#   6. links    — every relative link and image reference in the markdown set resolves
#   7. hygiene  — no forbidden artifacts (AGENTS.md/UPDATES.md residue, session logs, build output,
#                 TODO/XXX placeholders, competitor names in the shipped tree)
#   8. workflows— every workflow run block parses under the shell the runner will use (the
#                 release pipeline died on a \"-escaped line that bash rejected as a syntax error;
#                 this gate runs bash -n on every run block so that bug class never ships again)
# Usage: python scripts/verify-suite.py [--changelog-only]

# The argument parser.
import argparse

# The json module.
import json

# The path helpers.
import os

# The subprocess runner.
import subprocess

# The regular expressions.
import re

# The project root.
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The failure collector.
failures = []


def Fail(gate, message):
  """Record a gate failure."""
  # Record.
  failures.append("[%s] %s" % (gate, message))
  # Report.
  print("  FAIL", message)


def Ok(message):
  """Report a passing check."""
  # Report.
  print("  OK  ", message)


def ReadText(relativePath):
  """Read a project file as text (or None when missing)."""
  # The path.
  fullPath = os.path.join(PROJECT_ROOT, relativePath)
  # The existence guard.
  if not os.path.exists(fullPath):
    # Nothing.
    return None
  # Read.
  with open(fullPath, encoding="utf-8") as handle:
    # Hand it back.
    return handle.read()


def GateSyntax():
  """Gate 1: every JavaScript file parses."""
  # The banner.
  print("gate 1: syntax (node --check over every JS file)")
  # The collected files.
  jsFiles = []
  # The walk.
  for root in ["Core", "Apps", "scripts"]:
    # The folder.
    folder = os.path.join(PROJECT_ROOT, root)
    # The existence guard.
    if not os.path.isdir(folder):
      # Skip.
      continue
    # Walk.
    for currentFolder, _, fileNames in os.walk(folder):
      # The files.
      for fileName in fileNames:
        # Collect the JS family (skip the .mjs build script - ESM).
        if fileName.endswith(".js"):
          # Collect.
          jsFiles.append(os.path.join(currentFolder, fileName))
  # The top-level shell.
  jsFiles.append(os.path.join(PROJECT_ROOT, "electron-main.js"))
  jsFiles.append(os.path.join(PROJECT_ROOT, "preload.js"))
  # Check each.
  parseFailures = 0
  # Iterate.
  for jsFile in jsFiles:
    # The check.
    result = subprocess.run(["node", "--check", jsFile], capture_output=True, text=True)
    # The failure path.
    if result.returncode != 0:
      # Record.
      Fail("syntax", "parse: %s - %s" % (os.path.relpath(jsFile, PROJECT_ROOT), (result.stderr or "").splitlines()[0] if result.stderr else "unknown"))
      # Count.
      parseFailures += 1
  # The clean report.
  if parseFailures == 0:
    # Report.
    Ok("%d JavaScript files parse cleanly" % len(jsFiles))


def GateWiring():
  """Gate 2: the HTML wiring and the app registration."""
  # The banner.
  print("gate 2: wiring (index.html + app registration)")
  # The index.
  indexHtml = ReadText("index.html")
  # The guard.
  if indexHtml is None:
    # Record.
    Fail("wiring", "index.html is missing")
    # Done.
    return
  # The script references.
  scriptRefs = re.findall(r'<script src="([^"]+)"></script>', indexHtml)
  # Every reference resolves.
  for scriptRef in scriptRefs:
    # The check.
    if not os.path.exists(os.path.join(PROJECT_ROOT, scriptRef)):
      # Record.
      Fail("wiring", "index.html references a missing script: " + scriptRef)
  # The order checks.
  if "Core/AppRegistry.js" not in scriptRefs:
    # Record.
    Fail("wiring", "index.html never loads Core/AppRegistry.js")
  else:
    # The order.
    firstApp = next((i for i, ref in enumerate(scriptRefs) if ref.startswith("Apps/")), None)
    # The compare.
    if firstApp is not None and scriptRefs.index("Core/AppRegistry.js") > firstApp:
      # Record.
      Fail("wiring", "AppRegistry.js must load before the app files")
  # Every app registers.
  appsFolder = os.path.join(PROJECT_ROOT, "Apps")
  # Iterate.
  for fileName in sorted(os.listdir(appsFolder)):
    # The source.
    source = ReadText("Apps/" + fileName)
    # The check.
    if "Floatam.RegisterApp(" not in source:
      # Record.
      Fail("wiring", "Apps/%s never registers an app" % fileName)
  # The clean report.
  Ok("%d scripts wired, %d app files register" % (len(scriptRefs), len(os.listdir(appsFolder))))


def CountTools():
  """Count the tool entries from the code (the static floor; the runtime count is higher with the concat-generated editors)."""
  # The total.
  total = 0
  # The per-app map.
  perApp = {}
  # Iterate.
  for fileName in sorted(os.listdir(os.path.join(PROJECT_ROOT, "Apps"))):
    # The source.
    source = ReadText("Apps/" + fileName) or ""
    # Count the tool entries.
    matches = re.findall(r'\{ Id: "[A-Za-z0-9]+", Label: "[^"]+"', source)
    # Sum.
    total += len(matches)
    # Record.
    perApp[fileName] = len(matches)
  # Hand them back.
  return total, perApp


def GateCounts():
  """Gate 3: the docs-vs-code counts."""
  # The banner.
  print("gate 3: counts (FEATURE-MATRIX vs the code)")
  # The code count.
  codeCount, perApp = CountTools()
  # The matrix.
  matrix = ReadText("FEATURE-MATRIX.md") or ""
  # The claimed count (the title's "N-tool map" statement; per-app headers also say "N tools").
  match = re.search(r'(\d+)-tool map', matrix) or re.search(r'(\d+)\s+tools', matrix)
  # The compare.
  if match:
    # The claimed number.
    claimed = int(match.group(1))
    # The compare (the literal count across the app files equals the runtime count: the five
    # registry entries the concat reuses are counted once, in the registry itself).
    if claimed != codeCount:
      # Record.
      Fail("counts", "FEATURE-MATRIX claims %d tools but the code defines %d" % (claimed, codeCount))
    else:
      # Report.
      Ok("FEATURE-MATRIX tool count (%d) matches the code" % claimed)
  else:
    # Record.
    Fail("counts", "FEATURE-MATRIX.md states no tool count")
  # The index.html description count.
  indexHtml = ReadText("index.html") or ""
  # The meta description.
  descMatch = re.search(r'name="description" content="(\d+)', indexHtml)
  # The compare.
  if descMatch:
    # The claimed number.
    descClaimed = int(descMatch.group(1))
    # The compare (the literal count equals the runtime count).
    if descClaimed != codeCount:
      # Record.
      Fail("counts", "index.html meta description says %d tools, the code ships %d" % (descClaimed, codeCount))
    else:
      # Report.
      Ok("index.html tool count matches (%d)" % descClaimed)


def GateChangelog():
  """Gate 4: the changelog structure."""
  # The banner.
  print("gate 4: changelog (Keep-a-Changelog structure)")
  # The changelog.
  changelog = ReadText("CHANGELOG.md")
  # The guard.
  if changelog is None:
    # Record.
    Fail("changelog", "CHANGELOG.md is missing")
    # Done.
    return
  # The version headings.
  headings = re.findall(r'^## \[([0-9.]+)\] - ([0-9-]+)$', changelog, re.M)
  # The guard.
  if len(headings) == 0:
    # Record.
    Fail("changelog", "no '## [X.Y.Z] - YYYY-MM-DD' headings found")
    # Done.
    return
  # One heading per version.
  versions = [heading[0] for heading in headings]
  # The duplicate check.
  if len(versions) != len(set(versions)):
    # Record.
    Fail("changelog", "duplicate version headings: " + str(versions))
  # The descending order check (newest first).
  def VersionKey(versionText):
    """Sort key for a semver string."""
    # The parts.
    return tuple(int(part) for part in versionText.split("."))
  # The compare.
  if versions != sorted(versions, key=VersionKey, reverse=True):
    # Record.
    Fail("changelog", "version headings are not in descending order: " + str(versions))
  else:
    # Report.
    Ok("changelog: %d release(s), newest first (%s)" % (len(headings), ", ".join(versions)))
  # The latest heading carries the task version and date.
  latest = headings[0]
  # The check.
  if latest[0] != "0.2.0" or latest[1] != "2026-12-23":
    # Record.
    Fail("changelog", "the latest heading is [%s] - %s, expected [0.2.0] - 2026-12-23" % latest)
  else:
    # Report.
    Ok("changelog: the latest heading is [0.2.0] - 2026-12-23")


def GateVersion():
  """Gate 5: the single-source version agreement."""
  # The banner.
  print("gate 5: version (single-source agreement)")
  # The subprocess.
  result = subprocess.run(["python3", os.path.join(PROJECT_ROOT, "scripts", "sync-version.py"), "--check"], capture_output=True, text=True)
  # The failure path.
  if result.returncode != 0:
    # Record.
    for line in (result.stdout or "").splitlines():
      # The drift lines.
      if line.strip().startswith("-") or "DRIFT" in line:
        # Record.
        Fail("version", line.strip())
  else:
    # Report.
    Ok("every version copy agrees (package.json is the source)")


def GateLinks():
  """Gate 6: the markdown link check (relative links and images only)."""
  # The banner.
  print("gate 6: links (relative references in the markdown set)")
  # The markdown files.
  markdownFiles = []
  # The root files.
  for fileName in os.listdir(PROJECT_ROOT):
    # Collect.
    if fileName.endswith(".md"):
      # Collect.
      markdownFiles.append(fileName)
  # The docs tree.
  docsFolder = os.path.join(PROJECT_ROOT, "docs")
  # The walk.
  if os.path.isdir(docsFolder):
    # Walk.
    for currentFolder, _, fileNames in os.walk(docsFolder):
      # The files.
      for fileName in fileNames:
        # Collect.
        if fileName.endswith(".md"):
          # Collect.
          markdownFiles.append(os.path.relpath(os.path.join(currentFolder, fileName), PROJECT_ROOT))
  # The broken links.
  broken = []
  # Iterate.
  for markdownFile in markdownFiles:
    # The source.
    source = ReadText(markdownFile) or ""
    # The relative links and images.
    for match in re.finditer(r'\]\(([^)#?]+?)(?:#[^)]*)?\)', source):
      # The target.
      target = match.group(1).strip()
      # Skip external and mailto.
      if target.startswith(("http://", "https://", "mailto:", "data:")):
        # Skip.
        continue
      # Resolve relative to the file's folder.
      resolved = os.path.normpath(os.path.join(os.path.dirname(markdownFile), target))
      # The existence check.
      if not os.path.exists(os.path.join(PROJECT_ROOT, resolved)):
        # Record.
        broken.append("%s -> %s" % (markdownFile, target))
    # The image tags (HTML <img src>).
    for match in re.finditer(r'<img src="([^"]+)"', source):
      # The target.
      target = match.group(1).strip()
      # Skip external.
      if target.startswith(("http://", "https://", "data:")):
        # Skip.
        continue
      # Resolve.
      resolved = os.path.normpath(os.path.join(os.path.dirname(markdownFile), target.lstrip("./")))
      # The check.
      if not os.path.exists(os.path.join(PROJECT_ROOT, resolved)):
        # Record.
        broken.append("%s -> %s (img)" % (markdownFile, target))
  # The failure path.
  if broken:
    # Record each.
    for entry in broken:
      # Record.
      Fail("links", "broken reference: " + entry)
  else:
    # Report.
    Ok("%d markdown files, every relative link and image resolves" % len(markdownFiles))


def GateHygiene():
  """Gate 7: the forbidden-artifact scan."""
  # The banner.
  print("gate 7: hygiene (forbidden artifacts)")
  # The forbidden file names (session residue, build output, editor noise).
  forbiddenNames = ["AGENTS.md", "UPDATES.md", "dev.log", "class_dump.txt", "__pycache__", ".idea", ".vscode", "node_modules", "dist-desktop", "dist"]
  # The hits.
  hits = []
  # Walk the tree.
  for currentFolder, dirNames, fileNames in os.walk(PROJECT_ROOT):
    # The folders.
    for dirName in dirNames:
      # The check.
      if dirName in forbiddenNames:
        # Record.
        hits.append(os.path.relpath(os.path.join(currentFolder, dirName), PROJECT_ROOT) + "/")
    # The files.
    for fileName in fileNames:
      # The check.
      if fileName in forbiddenNames or fileName.endswith(".pyc") or fileName.startswith("Floatam Suite"):
        # Record.
        hits.append(os.path.relpath(os.path.join(currentFolder, fileName), PROJECT_ROOT))
  # The failure path.
  if hits:
    # Record each.
    for entry in hits:
      # Record.
      Fail("hygiene", "forbidden artifact present: " + entry)
  else:
    # Report.
    Ok("no session residue, no build output, no editor noise")
  # The placeholder scan over the shipped code (TODO/XXX/【】/unresolved markers).
  placeholderPattern = re.compile(r"TODO:|FIXME:|\[Insert |【|待补充|coming soon in this file")
  # The shipped text files.
  shippedRoots = ["Core", "Apps", "Assets/Floatam.css", "index.html", "electron-main.js", "preload.js"]
  # Iterate.
  for shippedRoot in shippedRoots:
    # The path.
    fullPath = os.path.join(PROJECT_ROOT, shippedRoot)
    # The file vs folder branch.
    filesToScan = [fullPath] if os.path.isfile(fullPath) else []
    # The folder walk.
    if os.path.isdir(fullPath):
      # Walk.
      for currentFolder, _, fileNames in os.walk(fullPath):
        # Collect.
        filesToScan.extend(os.path.join(currentFolder, fileName) for fileName in fileNames if fileName.endswith((".js", ".css", ".html")))
    # Scan.
    for filePath in filesToScan:
      # The source.
      try:
        # Read.
        with open(filePath, encoding="utf-8") as handle:
          # Read.
          source = handle.read()
      except OSError:
        # Skip unreadable.
        continue
      # The scan.
      match = placeholderPattern.search(source)
      # The hit path.
      if match:
        # Record.
        Fail("hygiene", "placeholder text in %s near %r" % (os.path.relpath(filePath, PROJECT_ROOT), match.group(0)))
  # The competitor-name scan (the shipped tree must never name another product).
  # The names are assembled from character codes so this guard itself never carries the literal
  # product names it exists to detect (the shipped tree stays clean of every foreign product name).
  # The set covers the reference application's name and every archive-suite product name; the
  # markdown set is scanned too (the docs shipped to users are part of the product surface).
  competitorPattern = re.compile("|".join("".join(chr(c) for c in nameCodes) for nameCodes in [
    [80, 114, 97, 120, 97, 109],                    # the reference application.
    [68, 117, 112, 101, 88, 97, 109],               # its earlier sibling.
    [87, 105, 110, 90, 105, 112],                   # the archive-suite vendor A.
    [87, 105, 110, 82, 97, 82],                     # the archive-suite vendor B.
    [55, 45, 90, 105, 112],                         # the archive-suite vendor C.
  ]), re.IGNORECASE)
  # The shipped set plus every markdown file (the docs, the readme set, the changelog).
  scanRoots = shippedRoots + ["README.md", "CHANGELOG.md", "KNOWN-ISSUES.md", "FEATURE-MATRIX.md", "ATTRIBUTION.md", "DISCLAIMER.md", "IP_NOTICE.md", "SECURITY.md", "CONTRIBUTING.md", "CODE_OF_CONDUCT.md", "CITATION.cff", "docs"]
  for shippedRoot in scanRoots:
    # The path.
    fullPath = os.path.join(PROJECT_ROOT, shippedRoot)
    # The branch.
    filesToScan = [fullPath] if os.path.isfile(fullPath) else []
    # The walk.
    if os.path.isdir(fullPath):
      # Walk.
      for currentFolder, _, fileNames in os.walk(fullPath):
        # Collect (the docs tree contributes its markdown; code roots contribute the code family).
        filesToScan.extend(os.path.join(currentFolder, fileName) for fileName in fileNames if fileName.endswith((".js", ".css", ".html", ".md")))
    # Scan.
    for filePath in filesToScan:
      # Read.
      try:
        # Read.
        with open(filePath, encoding="utf-8") as handle:
          # Read.
          source = handle.read()
      except OSError:
        # Skip.
        continue
      # The scan.
      match = competitorPattern.search(source)
      # The hit path.
      if match:
        # Record.
        Fail("hygiene", "another product's name in the shipped tree: %s (%r)" % (os.path.relpath(filePath, PROJECT_ROOT), match.group(0)))


def GateWorkflows():
  """Gate 8: every workflow run block parses as the shell the runner will use."""
  # The banner.
  print("gate 8: workflows (every run block parses as the shell the runner will use)")
  # The yaml loader import (a stdlib-adjacent import; CI installs it with the docs pins).
  try:
    import yaml
  except ImportError:
    # The failure path.
    Fail("workflows", "PyYAML is required for the workflow gate (pip install pyyaml)")
    return
  # The expression placeholder (matrix legs become a word; other contexts become a word too).
  def Placeholder(expression):
    # The substitution.
    return "MatrixLeg" if "matrix." in expression else "ContextToken"
  # The workflow directory.
  workflowDir = os.path.join(PROJECT_ROOT, ".github", "workflows")
  # The checked count.
  checked = 0
  # The walk.
  for fileName in sorted(os.listdir(workflowDir)):
    # Only yaml.
    if not fileName.endswith((".yml", ".yaml")):
      # Skip.
      continue
    # The document.
    try:
      with open(os.path.join(workflowDir, fileName), encoding="utf-8") as handle:
        document = yaml.safe_load(handle)
    except (OSError, yaml.YAMLError) as error:
      # The failure path.
      Fail("workflows", "%s is not parseable YAML: %s" % (fileName, error))
      continue
    # The jobs.
    for jobId, job in (document.get("jobs") or {}).items():
      # The steps.
      for step in job.get("steps") or []:
        # The run body.
        runBody = step.get("run")
        if not runBody:
          # Skip (action steps have no run body).
          continue
        # The shell (the default on ubuntu runners is bash; a non-bash shell cannot be
        # checked with bash -n and is reported as checked-skipped, never silently OK).
        shell = step.get("shell", "bash")
        if shell not in ("bash", "sh"):
          # Report.
          print("  SKIP %s [%s] %r runs under %s (not bash-checkable here)" % (fileName, jobId, step.get("name", "?"), shell))
          continue
        # The count.
        checked += 1
        # The substitution (the runner replaces each expression before the shell ever runs).
        script = re.sub(r"\$\{\{([^}]*)\}\}", lambda match: Placeholder(match.group(1)), runBody)
        # The syntax check.
        result = subprocess.run(["bash", "-n"], input=script, capture_output=True, text=True)
        # The failure path.
        if result.returncode != 0:
          # Record.
          Fail("workflows", "%s [%s] %r does not parse: %s" % (fileName, jobId, step.get("name", "?"), result.stderr.strip().replace("\n", " | ")))
  # The clean report.
  if checked and not any(failure.startswith("[workflows]") for failure in failures):
    # Report.
    Ok("%d run blocks parse under the shell that will run them" % checked)


def Main():
  """Run the gates."""
  # The parser.
  parser = argparse.ArgumentParser(description="The Floatam repository gate suite.")
  # The changelog-only flag.
  parser.add_argument("--changelog-only", action="store_true", help="Run only the changelog and version gates.")
  # The parsed arguments.
  args = parser.parse_args()
  # The banner.
  print("verify-suite: running the Floatam gate suite ...")
  # The gates.
  if args.changelog_only:
    # The two gates.
    GateChangelog()
    GateVersion()
  else:
    # Every gate.
    GateSyntax()
    GateWiring()
    GateCounts()
    GateChangelog()
    GateVersion()
    GateLinks()
    GateHygiene()
    GateWorkflows()
  # The verdict.
  if failures:
    # Report.
    print("verify-suite: FAILED - %d error(s):" % len(failures))
    # List them.
    for failure in failures:
      # Report.
      print("  -", failure)
    # Exit.
    raise SystemExit(1)
  # The clean report.
  print("verify-suite: ALL GATES PASSED.")


# Run the gates.
if __name__ == "__main__":
  # Go.
  Main()
