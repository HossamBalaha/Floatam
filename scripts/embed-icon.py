#!/usr/bin/env python3
# embed-icon.py — embed the branded icon into a built Windows executable (rcedit).
# WHY: electron-builder embeds the icon at build time when it can, but users building by hand,
# or repacking a portable build, sometimes end up with a generic executable icon. This script
# applies the branded icon AFTER the build through rcedit — the documented, reversible path for
# users with Windows Developer Mode enabled (rcedit ships with the Electron toolchain and is on
# the PATH inside an activated developer prompt).
# USAGE: python scripts/embed-icon.py [--exe <path>]  (defaults to dist-desktop/Floatam-0.2.0-win-x64-Portable.exe patterns)

import argparse
import os
import shutil
import subprocess
import sys
import glob


def Main():
    parser = argparse.ArgumentParser(description="Embed the branded Floatam icon into a built Windows executable through rcedit.")
    parser.add_argument("--exe", default="", help="The executable to patch (default: the newest portable exe under dist-desktop/).")
    parser.add_argument("--icon", default=os.path.join("Assets", "icon.ico"), help="The icon file (default: Assets/icon.ico, 256 px).")
    args = parser.parse_args()

    exe = args.exe
    if (not exe):
        candidates = sorted(glob.glob(os.path.join("dist-desktop", "*-win-*-Portable.exe")), key=os.path.getmtime, reverse=True)
        if (not candidates):
            print("embed-icon: no --exe given and no portable exe under dist-desktop/ - build first or pass --exe.")
            return 1
        exe = candidates[0]
    if (not os.path.isfile(exe)):
        print("embed-icon: the executable was not found: %s" % exe)
        return 1
    if (not os.path.isfile(args.icon)):
        print("embed-icon: the icon was not found: %s" % args.icon)
        return 1

    rcedit = shutil.which("rcedit") or shutil.which("rcedit.exe")
    if (not rcedit):
        print("embed-icon: rcedit was not found on the PATH.")
        print("embed-icon: open a Windows Developer Prompt (or install electron-builder's rcedit) and re-run:")
        print("embed-icon:   python %s --exe \"%s\"" % (sys.argv[0], exe))
        return 2

    command = [rcedit, exe, "--set-icon", args.icon]
    print("embed-icon: %s" % " ".join(command))
    result = subprocess.run(command)
    if (result.returncode == 0):
        print("embed-icon: icon embedded into %s." % exe)
        return 0
    print("embed-icon: rcedit failed with exit code %d." % result.returncode)
    return result.returncode


if __name__ == "__main__":
    sys.exit(Main())
