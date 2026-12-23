#!/usr/bin/env python3
"""gen-og-image.py — the Open Graph preview card for Floatam (1200x630).

Contract (mirrored from the kit's MakeOgImage.py pattern, rebranded for this product):
the card is GENERATED from the product's own palette and logo (never hand-maintained), the
text stays inside the central safe area (~80% width, 84px side margins) so aggressive feed
crops never eat it, and the script verifies its own output (no bright pixel may touch the
outer 60px frame). The old hand-made card ran its title to x=1198 (2px from the right edge
with a 196px left margin) — text escaping the card's right side. This generator replaces it.

Usage: python scripts/gen-og-image.py
"""

import os
import sys

from PIL import Image, ImageDraw, ImageFont

# The project root (one level above this file).
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The Open Graph card dimensions (the standard every feed renders sharpest).
CANVAS_WIDTH = 1200
CANVAS_HEIGHT = 630

# The safe-area margins: no text may enter the outer band.
MARGIN = 84

# The product palette (the same teal ramp the logo and theme carry).
BACKGROUND_TOP = (15, 118, 110)
BACKGROUND_BOTTOM = (11, 30, 45)
ACCENT = (45, 212, 191)
TEXT_MAIN = (248, 250, 252)
TEXT_MUTED = (153, 246, 228)
TEXT_SOFT = (148, 178, 175)

# The fonts tried in order until one loads successfully.
FONT_CANDIDATES = (
  "/usr/share/fonts/truetype/chinese/NotoSansSC-Bold.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
)
FONT_REGULAR_CANDIDATES = (
  "/usr/share/fonts/truetype/chinese/NotoSansSC-Regular.ttf",
  "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
)


def LoadFont(candidates, size):
  """Load the first available font at the requested size."""
  # Try each candidate path until one opens.
  for fontPath in candidates:
    if (os.path.isfile(fontPath)):
      # Return the first font that loads.
      return ImageFont.truetype(fontPath, size)
  # Fall back to Pillow's built-in bitmap font when nothing exists.
  return ImageFont.load_default()


def RenderCard(outputPath):
  """Render the Open Graph card and save it to the output path."""
  # Create the canvas.
  image = Image.new("RGB", (CANVAS_WIDTH, CANVAS_HEIGHT), BACKGROUND_BOTTOM)
  # Create the drawing context.
  draw = ImageDraw.Draw(image)
  # Paint the vertical teal gradient one row at a time.
  for y in range(CANVAS_HEIGHT):
    # Interpolate between the top and bottom colors.
    t = y / (CANVAS_HEIGHT - 1)
    rowColor = tuple(int(BACKGROUND_TOP[i] + (BACKGROUND_BOTTOM[i] - BACKGROUND_TOP[i]) * t) for i in range(3))
    # Draw the row.
    draw.line([(0, y), (CANVAS_WIDTH, y)], fill=rowColor)
  # The accent bar along the full left edge.
  draw.rectangle([0, 0, 14, CANVAS_HEIGHT], fill=ACCENT)
  # The logo tile (a rounded card with the stacked-windows glyph, echoing Assets/logo.svg).
  tileBox = [MARGIN, 96, MARGIN + 128, 224]
  draw.rounded_rectangle(tileBox, radius=28, fill=(19, 78, 74), outline=ACCENT, width=2)
  # The three stacked window cards inside the tile.
  draw.rounded_rectangle([MARGIN + 26, 112, MARGIN + 102, 158], radius=10, fill=(45, 212, 191), outline=None)
  draw.rounded_rectangle([MARGIN + 18, 130, MARGIN + 94, 176], radius=10, fill=(153, 246, 228), outline=None)
  draw.rounded_rectangle([MARGIN + 10, 148, MARGIN + 86, 194], radius=10, fill=(248, 250, 252), outline=None)
  # The title bar dots on the top card.
  draw.ellipse([MARGIN + 18, 154, MARGIN + 24, 160], fill=(19, 78, 74))
  draw.ellipse([MARGIN + 27, 154, MARGIN + 33, 160], fill=ACCENT)
  # The product name.
  titleFont = LoadFont(FONT_CANDIDATES, 92)
  # The subtitle font.
  subtitleFont = LoadFont(FONT_REGULAR_CANDIDATES, 40)
  # The domain strip font.
  domainFont = LoadFont(FONT_REGULAR_CANDIDATES, 34)
  # The title, vertically centered against the logo tile.
  titleText = "Floatam"
  # Measure the title for centering.
  titleBox = draw.textbbox((0, 0), titleText, font=titleFont)
  # The title's top anchor (tile center minus half the text height).
  titleTop = 96 + (128 - (titleBox[3] - titleBox[1])) // 2 - titleBox[1]
  # Draw the title to the right of the tile with a 36px gap.
  draw.text((MARGIN + 128 + 36, titleTop), titleText, font=titleFont, fill=TEXT_MAIN)
  # The tagline (two lines, both inside the safe area).
  tagline1 = "The floating app suite"
  tagline2 = "122 everyday tools as floating, draggable windows"
  # Draw the first tagline line.
  draw.text((MARGIN, 286), tagline1, font=subtitleFont, fill=TEXT_MUTED)
  # Draw the second tagline line.
  draw.text((MARGIN, 348), tagline2, font=subtitleFont, fill=TEXT_SOFT)
  # The domain strip at the bottom with the accent bullet.
  domainBottom = CANVAS_HEIGHT - 96
  # The accent bullet.
  draw.ellipse([MARGIN, domainBottom + 10, MARGIN + 22, domainBottom + 32], fill=ACCENT)
  # The domain text.
  draw.text((MARGIN + 42, domainBottom), "hossambalaha.github.io/Floatam", font=domainFont, fill=TEXT_SOFT)
  # The version chip at the bottom-right (right-aligned inside the safe area).
  chipText = "v" + ReadVersion()
  # Measure the chip text.
  chipBox = draw.textbbox((0, 0), chipText, font=domainFont)
  # The chip's right edge (the safe area's right bound).
  chipRight = CANVAS_WIDTH - MARGIN
  # Draw the chip text right-aligned.
  draw.text((chipRight - (chipBox[2] - chipBox[0]), domainBottom), chipText, font=domainFont, fill=TEXT_SOFT)
  # Save the card.
  image.save(outputPath, "PNG")
  # Return the path for the caller.
  return outputPath


def ReadVersion():
  """Read the version from the single source (package.json)."""
  # Import the JSON parser.
  import json
  # The manifest path.
  manifestPath = os.path.join(PROJECT_ROOT, "package.json")
  # Read and parse the manifest.
  with open(manifestPath, encoding="utf-8") as handle:
    # Return the version field.
    return json.load(handle).get("version", "0.0.0")


def VerifyCard(outputPath):
  """Verify no bright (text) pixel enters the outer 60px frame of the card."""
  # Open the saved card.
  image = Image.open(outputPath).convert("RGB")
  # The pixel accessor.
  px = image.load()
  # The width and height.
  w, h = image.size
  # The violations collector.
  violations = []
  # Scan the outer frame band (60px) for bright text-like pixels.
  for y in range(0, h, 2):
    for x in list(range(0, 60, 2)) + list(range(w - 60, w, 2)):
      # The pixel color.
      c = px[x, y]
      # A bright text-like pixel in the frame means the text escaped the safe area.
      if (c[0] > 200 and c[1] > 200 and c[2] > 200) or (c[0] > 140 and c[1] > 200 and c[2] > 170):
        # Record the violation.
        violations.append((x, y, c))
  # Report and fail when any text escaped.
  if (violations):
    print("FAIL: %d bright pixels inside the 60px safe frame: %s ..." % (len(violations), violations[:5]))
    return False
  # Also confirm the full bright bounding box sits inside the margins.
  minX, maxX = w, 0
  # Scan for the bright bounding box.
  for y in range(0, h, 2):
    for x in range(0, w, 2):
      c = px[x, y]
      if (c[0] > 200 and c[1] > 200 and c[2] > 200) or (c[0] > 140 and c[1] > 200 and c[2] > 170):
        minX = min(minX, x)
        maxX = max(maxX, x)
  # The right margin check.
  rightMargin = w - 1 - maxX
  # Fail when the text touches the safe frame.
  if (rightMargin < 60 or minX < 60):
    print("FAIL: bright bbox x=[%d,%d] (left margin %d, right margin %d)" % (minX, maxX, minX, rightMargin))
    return False
  print("OK: bright bbox x=[%d,%d] (left margin %dpx, right margin %dpx), 60px frame clean" % (minX, maxX, minX, rightMargin))
  # Pass.
  return True


def main():
  """Generate and verify the Open Graph card."""
  # The output path.
  outputPath = os.path.join(PROJECT_ROOT, "Assets", "og-image.png")
  # Render the card.
  RenderCard(outputPath)
  # Verify the safe area.
  if (not VerifyCard(outputPath)):
    # Fail the generator when the text escaped.
    return 1
  # Report success.
  print("og-image.png regenerated (%dx%d, %d bytes)" % (CANVAS_WIDTH, CANVAS_HEIGHT, os.path.getsize(outputPath)))
  # Success.
  return 0


if (__name__ == "__main__"):
  # Run the generator and propagate the exit code.
  sys.exit(main())
