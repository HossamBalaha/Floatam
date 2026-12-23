#!/usr/bin/env python3
# gen-favicons.py — the one-logo icon chain for Floatam.
# Contract (mirrored from the reference application): ONE source (Assets/logo.svg) generates every
# derivative — the web favicon suite (PNGs + favicon.ico), the desktop icon.ico at 256 px for the
# Windows executable/installer, and the TRANSPARENT splash-logo.png for the Electron splash and the
# tray. The OS icons stay OPAQUE (a transparent taskbar icon renders as a hole); only the splash
# variant strips the background. Run: python scripts/gen-favicons.py (cwd-independent).

# The path helpers.
import os
import sys

# The SVG rendering engine.
import cairosvg

# The image processing library.
from PIL import Image

# Resolve the project root (one level above this script's folder).
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The one source of every icon.
SOURCE_LOGO = os.path.join(PROJECT_ROOT, "Assets", "logo.svg")

# The output folder (the web-served asset folder).
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "Assets")


def RenderPng(size, outputName, transparentBackground=False):
  """Render the source SVG at a square size into Assets/<outputName>."""
  # The output path.
  outputPath = os.path.join(OUTPUT_DIR, outputName)
  # Render through cairosvg.
  cairosvg.svg2png(url=SOURCE_LOGO, write_to=outputPath, output_width=size, output_height=size)
  # The transparent variant strips the corner-sampled background.
  if transparentBackground:
    # Open the fresh render.
    image = Image.open(outputPath).convert("RGBA")
    # Sample the four corners.
    cornerColors = [image.getpixel((1, 1)), image.getpixel((image.width - 2, 1)), image.getpixel((1, image.height - 2)), image.getpixel((image.width - 2, image.height - 2))]
    # Only strip when every corner agrees (the logo carries a solid backdrop).
    if all(color == cornerColors[0] for color in cornerColors):
      # The backdrop color.
      backdrop = cornerColors[0][:3]
      # Walk the pixels and clear everything close to the backdrop.
      pixels = image.load()
      # The tolerance (the same value the reference uses).
      tolerance = 40
      # Walk.
      for y in range(image.height):
        # One row.
        for x in range(image.width):
          # The pixel.
          red, green, blue, alpha = pixels[x, y]
          # Close enough to the backdrop?
          if (abs(red - backdrop[0]) <= tolerance and abs(green - backdrop[1]) <= tolerance and abs(blue - backdrop[2]) <= tolerance):
            # Clear it.
            pixels[x, y] = (red, green, blue, 0)
      # Save the stripped variant.
      image.save(outputPath)
  # Report.
  print("  wrote", outputName, "(" + str(size) + "x" + str(size) + ")")


def BuildIco(sizes, outputName):
  """Build a multi-size .ico from fresh renders of the source."""
  # The rendered frames.
  frames = []
  # Render each size.
  for size in sizes:
    # A scratch render.
    scratchPath = os.path.join(OUTPUT_DIR, ".favicon-scratch-%d.png" % size)
    # Render.
    cairosvg.svg2png(url=SOURCE_LOGO, write_to=scratchPath, output_width=size, output_height=size)
    # Load it as RGBA.
    frames.append(Image.open(scratchPath).convert("RGBA"))
    # Drop the scratch file.
    os.remove(scratchPath)
  # The output path.
  outputPath = os.path.join(OUTPUT_DIR, outputName)
  # Save the multi-frame icon (the first frame is the largest).
  frames[0].save(outputPath, format="ICO", sizes=[(frame.width, frame.height) for frame in frames], append_images=frames[1:])
  # Report.
  print("  wrote", outputName, "(sizes:", ", ".join(str(frame.width) for frame in frames), ")")


def Main():
  """Generate the whole suite."""
  # Guard the source.
  if not os.path.exists(SOURCE_LOGO):
    # Fail loudly.
    print("ERROR: the source logo is missing:", SOURCE_LOGO)
    # Exit.
    sys.exit(1)
  # The banner.
  print("Generating the Floatam icon suite from Assets/logo.svg ...")
  # The web PNG suite.
  RenderPng(16, "favicon-16x16.png")
  # The 32 px.
  RenderPng(32, "favicon-32x32.png")
  # The 96 px.
  RenderPng(96, "favicon-96x96.png")
  # The apple touch icon.
  RenderPng(180, "apple-touch-icon.png")
  # The android chrome icons.
  RenderPng(192, "android-chrome-192x192.png")
  # The 512.
  RenderPng(512, "android-chrome-512x512.png")
  # The maskable variants (same render; the manifest marks them maskable).
  RenderPng(192, "android-chrome-maskable-192x192.png")
  # The 512 maskable.
  RenderPng(512, "android-chrome-maskable-512x512.png")
  # The Windows tile icon.
  RenderPng(150, "mstile-150x150.png")
  # The web favicon.ico (16/32/48).
  BuildIco([48, 32, 16], "favicon.ico")
  # The DESKTOP icon.ico (16..256 — the >=256 px source the packager embeds in the exe).
  BuildIco([256, 128, 64, 48, 32, 16], "icon.ico")
  # The TRANSPARENT splash logo (the Electron splash + the tray icon).
  RenderPng(512, "splash-logo.png", transparentBackground=True)
  # Done.
  print("Icon suite complete: 12 files in Assets/ (web favicon.ico, desktop icon.ico at 256 px, transparent splash-logo.png).")


# Run the generator.
if __name__ == "__main__":
  # Go.
  Main()
