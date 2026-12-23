#!/usr/bin/env python3
# apply-codesign.py — the documented, automated code-signing path for Floatam's built artifacts.
# Contract: sponsors or community members with their own VALID code-signing certificate run this
# script against the built executables; it wraps signtool (Windows) or codesign (macOS) with the
# exact Floatam artifact list, the timestamping server, and the honest verification report. The
# project itself ships unsigned binaries with SHA-256 sidecars (KNOWN-ISSUES states it); this
# script exists so anyone who CAN sign, signs correctly, without inventing a certificate story.

# The standard-library imports.
import argparse
import hashlib
import os
import subprocess
import sys

# The project root (one level above this script's folder).
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The desktop build output folder.
DIST_FOLDER = os.path.join(PROJECT_ROOT, "dist-desktop")

# The signable artifact patterns per platform (the release names the workflow already ships).
SIGNABLE_PATTERNS = {
  "windows": ["-win-x64-Portable.exe", "-win-x64-Setup.exe"],
  "macos": ["-mac-arm64-Portable.zip", "-mac-arm64-Setup.dmg", "-mac-x64-Portable.zip", "-mac-x64-Setup.dmg"]
}


def Sha256Of(path):
  """Hash one file with SHA-256 (the same sidecar format the release ships)."""
  # The incremental hash.
  digest = hashlib.sha256()
  # The read.
  with open(path, "rb") as handle:
    # Chunk.
    for chunk in iter(lambda: handle.read(1024 * 1024), b""):
      # Update.
      digest.update(chunk)
  # The hex.
  return digest.hexdigest()


def CollectArtifacts(platform):
  """Collect every signable artifact that exists in dist-desktop for the platform."""
  # The matches.
  matches = []
  # Walk the output folder.
  if not os.path.isdir(DIST_FOLDER):
    # Nothing built yet.
    return matches
  # Walk.
  for fileName in sorted(os.listdir(DIST_FOLDER)):
    # The pattern gate.
    if any(fileName.endswith(pattern) for pattern in SIGNABLE_PATTERNS[platform]):
      # The full path.
      fullPath = os.path.join(DIST_FOLDER, fileName)
      # Only files.
      if os.path.isfile(fullPath):
        # Collect.
        matches.append(fullPath)
  # Hand them back.
  return matches


def SignWindows(artifact, certificateThumbprint, timestampUrl):
  """Sign one Windows artifact through signtool with the certificate's thumbprint."""
  # The command (the thumbprint form never puts the secret on the command line).
  command = [
    "signtool", "sign", "/fd", "SHA256", "/td", "SHA256",
    "/tr", timestampUrl,
    "/sha1", certificateThumbprint,
    artifact
  ]
  # The run.
  return command, subprocess.run(command, capture_output=True, text=True)


def SignMacos(artifact, identity, timestampUrl):
  """Sign one macOS artifact through codesign with the named identity."""
  # The command.
  command = [
    "codesign", "--force", "--verify", "--verbose",
    "--sign", identity,
    "--timestamp",
    artifact
  ]
  # The run.
  return command, subprocess.run(command, capture_output=True, text=True)


def main():
  """The entry point."""
  # The argument parser.
  parser = argparse.ArgumentParser(description="Apply a valid code-signing certificate to Floatam's built artifacts.")
  # The platform choice.
  parser.add_argument("--platform", choices=["windows", "macos"], default=("windows" if sys.platform == "win32" else "macos"), help="The artifact family to sign (default: this machine's platform).")
  # The certificate reference: the thumbprint on Windows, the keychain identity on macOS.
  parser.add_argument("--certificate", required=True, help="The SHA-1 thumbprint (Windows) or the keychain identity name (macOS) of YOUR valid certificate.")
  # The timestamping server (RFC 3161).
  parser.add_argument("--timestamp", default="http://timestamp.digicert.com", help="The RFC 3161 timestamping server (default: DigiCert).")
  # The dry-run flag.
  parser.add_argument("--dry-run", action="store_true", help="Print the exact commands without executing them.")
  # Parse.
  args = parser.parse_args()

  # The banner.
  print("apply-codesign: signing the Floatam artifacts in", DIST_FOLDER)
  # The artifacts.
  artifacts = CollectArtifacts(args.platform)
  # The honest empty report.
  if not artifacts:
    # Explain.
    print("  No signable artifacts found - run the desktop build first:")
    print("    python scripts/gen-favicons.py && npm run build && node scripts/dereference-standalone.js && npx electron-builder --" + ("win" if args.platform == "windows" else "mac") + " --publish never")
    # Stop.
    return 1

  # The verdict lines.
  verdicts = []
  # Walk the artifacts.
  for artifact in artifacts:
    # The before-hash (the report's integrity anchor).
    beforeHash = Sha256Of(artifact)
    # The command.
    if args.platform == "windows":
      # The signtool path.
      command, result = (SignWindows(artifact, args.certificate, args.timestamp) if not args.dry_run else (["signtool", "sign", "/sha1", args.certificate, artifact], None))
    else:
      # The codesign path.
      command, result = (SignMacos(artifact, args.certificate, args.timestamp) if not args.dry_run else (["codesign", "--sign", args.certificate, artifact], None))
    # Print the command.
    print("  ", " ".join(command))
    # The dry-run verdict.
    if args.dry_run:
      # The verdict.
      verdicts.append((os.path.basename(artifact), "DRY-RUN", beforeHash))
      # Continue.
      continue
    # The real verdict.
    verdicts.append((os.path.basename(artifact), "SIGNED" if result.returncode == 0 else "FAILED", beforeHash))
    # The error output.
    if result.returncode != 0:
      # The stderr.
      print("      failure:", (result.stderr or result.stdout or "").strip().splitlines()[:3])

  # The report.
  print()
  print("  Report:")
  # Walk the verdicts.
  for name, verdict, beforeHash in verdicts:
    # The line.
    print("    {:<48} {:<10} sha256 {:<16}".format(name, verdict, beforeHash[:16]))
  # The honest tail.
  print()
  print("  Notes:")
  print("    - The signature embeds at the file level; re-verify with " + ("signtool verify /pa /v <file>" if args.platform == "windows" else "codesign --verify --deep --strict <file>") + ".")
  print("    - A timestamped signature survives the certificate's expiry (RFC 3161).")
  print("    - The project's own releases stay unsigned with SHA-256 sidecars; this script is the community's signing path, documented in KNOWN-ISSUES.")
  # The exit code.
  return 0 if all(verdict != "FAILED" for _, verdict, _ in verdicts) else 1


# The entry point.
if __name__ == "__main__":
  # Run.
  sys.exit(main())
