#!/usr/bin/env python3
# gen-docs-figures.py — the script-counted figures for the documentation.
# Contract: a chart of hand-typed numbers is a defect. Both figures below are COUNTED from the
# tree by this script: (1) the tools-per-app bar chart (the app inventories), and (2) the
# tools-per-category composition chart. The charts render into docs/_static/ and the docs pages
# reference them; every run recomputes from the live code.

# The path helpers.
import os
import re

# The plotting library.
import matplotlib

# The non-interactive backend.
matplotlib.use("Agg")

# The plotting interface.
import matplotlib.pyplot as plt

# The project root.
PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# The output folder.
OUTPUT_DIR = os.path.join(PROJECT_ROOT, "docs", "_static")

# The font registration for the chart labels (the sandbox's CJK-capable default).
plt.rcParams["font.sans-serif"] = ["DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False


def CountToolsPerApp():
  """Count the tool entries per app file from the code."""
  # The per-app map.
  perApp = {}
  # Iterate the app files.
  appsFolder = os.path.join(PROJECT_ROOT, "Apps")
  # Sorted for a stable chart.
  for fileName in sorted(os.listdir(appsFolder)):
    # Read the source.
    with open(os.path.join(appsFolder, fileName), encoding="utf-8") as handle:
      # Read.
      source = handle.read()
    # Count the tool-entry literals (this equals the runtime count; see verify-suite.py gate 3).
    matches = re.findall(r'\{ Id: "[A-Za-z0-9]+", Label: "[^"]+"', source)
    # Record under the app id.
    appId = re.search(r'Id: "([A-Za-z]+)"', source)
    # Record.
    perApp[appId.group(1) if appId else fileName] = len(matches)
  # Hand them back.
  return perApp


def ChartToolsPerApp(perApp):
  """Render the tools-per-app horizontal bar chart."""
  # The figure.
  fig, axis = plt.subplots(figsize=(7.2, 3.6), constrained_layout=True)
  # The sorted pairs (largest first for a readable chart).
  items = sorted(perApp.items(), key=lambda pair: pair[1])
  # The labels.
  labels = [pair[0] for pair in items]
  # The values.
  values = [pair[1] for pair in items]
  # The bars.
  bars = axis.barh(labels, values, color="#0d9488", height=0.62)
  # The value annotations at the bar ends.
  for bar, value in zip(bars, values):
    # The text.
    axis.text(bar.get_width() + 0.25, bar.get_y() + bar.get_height() / 2, str(value), va="center", fontsize=10, color="#333333")
  # The axis labels.
  axis.set_xlabel("Tools (counted from the code by scripts/gen-docs-figures.py)", fontsize=9)
  # The title.
  axis.set_title("Floatam tool inventory per app (total: %d)" % sum(values), fontsize=11)
  # The spines off.
  for spine in ["top", "right"]:
    # Hide.
    axis.spines[spine].set_visible(False)
  # The grid behind the bars.
  axis.grid(axis="x", alpha=0.25, linestyle="--")
  # Behind.
  axis.set_axisbelow(True)
  # The output path.
  outputPath = os.path.join(OUTPUT_DIR, "tools-per-app.png")
  # Save.
  fig.savefig(outputPath, dpi=150)
  # Close.
  plt.close(fig)
  # Report.
  print("  wrote docs/_static/tools-per-app.png (total %d tools)" % sum(values))


def ChartCategoryComposition(perApp):
  """Render the category composition pie (the dock categories)."""
  # The figure.
  fig, axis = plt.subplots(figsize=(6.4, 4.2), constrained_layout=True)
  # The pairs.
  items = sorted(perApp.items(), key=lambda pair: pair[1], reverse=True)
  # The labels with counts.
  labels = ["%s (%d)" % (pair[0], pair[1]) for pair in items]
  # The values.
  values = [pair[1] for pair in items]
  # The palette (the product's teal-anchored family).
  colors = ["#0d9488", "#14b8a6", "#2dd4bf", "#5eead4", "#99f6e4", "#cffaf0", "#a7f3d0"]
  # The pie.
  axis.pie(values, labels=labels, colors=colors[:len(values)], startangle=120, counterclock=False, wedgeprops={"edgecolor": "white", "linewidth": 1.5}, textprops={"fontsize": 9})
  # The title.
  axis.set_title("Where the %d tools live (the seven dock apps)" % sum(values), fontsize=11)
  # The output path.
  outputPath = os.path.join(OUTPUT_DIR, "tools-composition.png")
  # Save.
  fig.savefig(outputPath, dpi=150)
  # Close.
  plt.close(fig)
  # Report.
  print("  wrote docs/_static/tools-composition.png")


def Main():
  """Generate every figure."""
  # The banner.
  print("gen-docs-figures: counting the tree and rendering the docs charts ...")
  # Ensure the output folder.
  os.makedirs(OUTPUT_DIR, exist_ok=True)
  # The counts.
  perApp = CountToolsPerApp()
  # The charts.
  ChartToolsPerApp(perApp)
  ChartCategoryComposition(perApp)
  # Done.
  print("gen-docs-figures: done - every value above was counted from Apps/*.js by this script.")


# Run the generator.
if __name__ == "__main__":
  # Go.
  Main()
