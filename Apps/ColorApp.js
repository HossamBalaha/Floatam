// ColorApp.js — the Color Picker & Converter: exact conversion between HEX, RGB, HSL and CMYK
// with a live swatch, harmony palettes, saved colors, WCAG contrast readouts and an eyedropper
// in the browsers that ship the EyeDropper API (the others get an honest, reachable explanation).

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // Round to the nearest integer with a tiny epsilon so exact half values that arrive as
  // 0.4999999 through floating point still round up (hsl(210,100%,50%) must be #0080ff).
  function RoundChannel(value) {
    // The epsilon-corrected round.
    return Math.round(value + 1e-9);
  }

  // Format one 8-bit channel as a two-digit hex pair.
  function FormatHexPair(value) {
    // Pad the lowercase pair.
    return value.toString(16).padStart(2, "0");
  }

  // Format an RGB triple as a #rrggbb string.
  function FormatHex(color) {
    // Compose the six digits.
    return "#" + FormatHexPair(color.R) + FormatHexPair(color.G) + FormatHexPair(color.B);
  }

  // Parse a hex string (#abc or #aabbcc) into an RGB triple; null when invalid.
  function ParseHex(text) {
    // Strip the leading # and any stray whitespace.
    const body = String(text || "").trim().replace(/^#/, "");
    // The short form expands each digit twice.
    if (/^[0-9a-fA-F]{3}$/.test(body)) {
      // Expand and recurse.
      return ParseHex(body.charAt(0) + body.charAt(0) + body.charAt(1) + body.charAt(1) + body.charAt(2) + body.charAt(2));
    }
    // The long form must be exactly six hex digits.
    if (!/^[0-9a-fA-F]{6}$/.test(body)) {
      // Refuse anything else.
      return null;
    }
    // Parse the three channels.
    return { R: parseInt(body.slice(0, 2), 16), G: parseInt(body.slice(2, 4), 16), B: parseInt(body.slice(4, 6), 16) };
  }

  // Convert 8-bit RGB to HSL (h 0-360, s and l 0-100), the standard formulas.
  function RgbToHsl(color) {
    // Normalize the red channel to 0..1.
    const rn = color.R / 255;
    // Normalize the green channel to 0..1.
    const gn = color.G / 255;
    // Normalize the blue channel to 0..1.
    const bn = color.B / 255;
    // The brightest channel.
    const maxValue = Math.max(rn, gn, bn);
    // The darkest channel.
    const minValue = Math.min(rn, gn, bn);
    // The lightness is the midpoint.
    const lightness = (maxValue + minValue) / 2;
    // Hue starts achromatic.
    let hue = 0;
    // Saturation starts achromatic.
    let saturation = 0;
    // Chromatic colors compute both.
    if (maxValue !== minValue) {
      // The chroma.
      const chroma = maxValue - minValue;
      // Saturation depends on the lightness half.
      saturation = lightness > 0.5 ? chroma / (2 - maxValue - minValue) : chroma / (maxValue + minValue);
      // Branch on the dominant channel.
      if (maxValue === rn) {
        // Red dominant wraps the wheel.
        hue = (gn - bn) / chroma + (gn < bn ? 6 : 0);
      } else if (maxValue === gn) {
        // Green dominant sits at 120 degrees.
        hue = (bn - rn) / chroma + 2;
      } else {
        // Blue dominant sits at 240 degrees.
        hue = (rn - gn) / chroma + 4;
      }
      // Scale to degrees.
      hue = hue * 60;
    }
    // Round to whole display units.
    return { H: RoundChannel(hue), S: RoundChannel(saturation * 100), L: RoundChannel(lightness * 100) };
  }

  // Convert HSL (h 0-360, s and l 0-100) to 8-bit RGB, the standard formulas.
  function HslToRgb(h, s, l) {
    // Normalize the hue into 0..1.
    const hn = (((h % 360) + 360) % 360) / 360;
    // Normalize the saturation.
    const sn = Floatam.Utils.Clamp(s, 0, 100) / 100;
    // Normalize the lightness.
    const ln = Floatam.Utils.Clamp(l, 0, 100) / 100;
    // Achromatic colors short-circuit to a gray.
    if (sn === 0) {
      // The gray value.
      const gray = RoundChannel(ln * 255);
      // Return it on all channels.
      return { R: gray, G: gray, B: gray };
    }
    // The upper axis of the HSL bicone.
    const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
    // The lower axis.
    const p = 2 * ln - q;
    // Evaluate one channel through the standard piecewise hue ramp.
    function Channel(t) {
      // The wrapped channel position.
      let tt = t;
      // Wrap the negatives.
      if (tt < 0) {
        // Shift up.
        tt += 1;
      }
      // Wrap the overflow.
      if (tt > 1) {
        // Shift down.
        tt -= 1;
      }
      // The rising edge before 60 degrees.
      if (tt < 1 / 6) {
        // Ramp from p to q.
        return p + (q - p) * 6 * tt;
      }
      // The upper plateau.
      if (tt < 1 / 2) {
        // Hold q.
        return q;
      }
      // The falling edge.
      if (tt < 2 / 3) {
        // Ramp back toward p.
        return p + (q - p) * (2 / 3 - tt) * 6;
      }
      // The lower plateau.
      return p;
    }
    // Scale the three channels to 8 bits.
    return { R: RoundChannel(Channel(hn + 1 / 3) * 255), G: RoundChannel(Channel(hn) * 255), B: RoundChannel(Channel(hn - 1 / 3) * 255) };
  }

  // Convert 8-bit RGB to CMYK percentages (c, m, y, k 0-100), the standard formulas.
  function RgbToCmyk(color) {
    // The key (black) channel is one minus the brightest channel.
    const k = 1 - Math.max(color.R, color.G, color.B) / 255;
    // Pure black short-circuits to full key and no ink.
    if (k >= 1) {
      // No ink needed.
      return { C: 0, M: 0, Y: 0, K: 100 };
    }
    // The ink channels scale by the brightness that remains.
    return {
      C: RoundChannel((1 - color.R / 255 - k) / (1 - k) * 100),
      M: RoundChannel((1 - color.G / 255 - k) / (1 - k) * 100),
      Y: RoundChannel((1 - color.B / 255 - k) / (1 - k) * 100),
      K: RoundChannel(k * 100)
    };
  }

  // Convert CMYK percentages (0-100) to 8-bit RGB, the standard formulas.
  function CmykToRgb(c, m, y, k) {
    // Each channel subtracts its ink and then the key.
    return {
      R: RoundChannel(255 * (1 - Floatam.Utils.Clamp(c, 0, 100) / 100) * (1 - Floatam.Utils.Clamp(k, 0, 100) / 100)),
      G: RoundChannel(255 * (1 - Floatam.Utils.Clamp(m, 0, 100) / 100) * (1 - Floatam.Utils.Clamp(k, 0, 100) / 100)),
      B: RoundChannel(255 * (1 - Floatam.Utils.Clamp(y, 0, 100) / 100) * (1 - Floatam.Utils.Clamp(k, 0, 100) / 100))
    };
  }

  // Compute the WCAG relative luminance of an RGB triple.
  function RelativeLuminance(color) {
    // Linearize one 8-bit channel per the WCAG formulas.
    function Linear(channelValue) {
      // Normalize to 0..1.
      const c = channelValue / 255;
      // The low-end linear segment.
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    // The weighted sum of the linearized channels.
    return 0.2126 * Linear(color.R) + 0.7152 * Linear(color.G) + 0.0722 * Linear(color.B);
  }

  // Compute the WCAG contrast ratio between two luminances.
  function ContrastRatio(luminanceA, luminanceB) {
    // The lighter luminance leads.
    const lighter = Math.max(luminanceA, luminanceB);
    // The darker luminance follows.
    const darker = Math.min(luminanceA, luminanceB);
    // The ratio formula.
    return (lighter + 0.05) / (darker + 0.05);
  }

  // Rate a contrast ratio per WCAG: 7+ is AAA, 4.5+ is AA, 3+ is AA large text, else a fail.
  function RateContrast(ratio) {
    // The strictest grade.
    if (ratio >= 7) {
      // AAA.
      return "AAA";
    }
    // The normal-text grade.
    if (ratio >= 4.5) {
      // AA.
      return "AA";
    }
    // The large-text-only grade.
    if (ratio >= 3) {
      // AA large text.
      return "AA large text";
    }
    // A fail.
    return "Fail";
  }

  // The harmony recipes: seven [hue delta, saturation delta, lightness delta] steps each, the
  // base color first (every palette row shows the base plus six derived swatches).
  const HarmonyRecipes = {
    // The opposite hue plus lightness steps of both.
    Complementary: [[0, 0, 0], [0, 0, 12], [0, 0, -12], [180, 0, 0], [180, 0, 12], [180, 0, -12], [180, 0, 24]],
    // The neighboring hues on both sides.
    Analogous: [[0, 0, 0], [-30, 0, 0], [30, 0, 0], [-60, 0, 0], [60, 0, 0], [-30, 0, 12], [30, 0, -12]],
    // Three hues a third of the wheel apart.
    Triadic: [[0, 0, 0], [0, 0, 12], [0, 0, -12], [120, 0, 0], [120, 0, 12], [240, 0, 0], [240, 0, -12]],
    // Two complementary pairs a quarter turn apart.
    Tetradic: [[0, 0, 0], [90, 0, 0], [180, 0, 0], [270, 0, 0], [0, 0, 12], [180, 0, -12], [90, 0, -12]],
    // Five lightness steps of the single hue plus two saturation accents.
    Monochromatic: [[0, 0, 0], [0, 0, 15], [0, 0, -15], [0, 0, 30], [0, 0, -30], [0, -25, 0], [0, 25, 0]]
  };

  // Describe one recipe step for the tooltips and the palette export.
  function DescribeStep(step, index) {
    // The base swatch has the plain name.
    if (index === 0) {
      // Its name.
      return "Base";
    }
    // The spoken parts.
    const parts = [];
    // A hue rotation.
    if (step[0] !== 0) {
      // Name it.
      parts.push("Hue " + (step[0] > 0 ? "+" : "") + step[0]);
    }
    // A saturation shift.
    if (step[1] !== 0) {
      // Name it.
      parts.push("Saturation " + (step[1] > 0 ? "+" : "") + step[1]);
    }
    // A lightness shift.
    if (step[2] !== 0) {
      // Name it.
      parts.push("Lightness " + (step[2] > 0 ? "+" : "") + step[2]);
    }
    // Join the parts.
    return parts.join(", ");
  }

  // Build the seven palette colors for one harmony from a base color.
  function BuildHarmonyColors(harmonyName, baseColor) {
    // The base HSL triple (in the whole-number display units the rest of the app shows).
    const baseHsl = RgbToHsl(baseColor);
    // Map every recipe step to a concrete color, keeping the base swatch exact.
    return HarmonyRecipes[harmonyName].map((step, stepIndex) => {
      // The base swatch is the base color verbatim.
      if (stepIndex === 0) {
        // Exact.
        return baseColor;
      }
      // Rotate the hue (wrapping both ways) and clamp the other two channels.
      return HslToRgb((((baseHsl.H + step[0]) % 360) + 360) % 360, Floatam.Utils.Clamp(baseHsl.S + step[1], 0, 100), Floatam.Utils.Clamp(baseHsl.L + step[2], 0, 100));
    });
  }

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "ColorStudio",
    // The window title.
    Title: "Color Picker & Converter",
    // The dock icon.
    Icon: "Palette",
    // The blurb.
    Blurb: "Convert between HEX, RGB, HSL and CMYK, build palettes and pick colors from the screen.",
    // The preferred geometry.
    Width: 980,
    // The preferred height.
    Height: 700,
    // The single tool this window hosts.
    Tools: [
      { Id: "ColorConverter", Label: "Color Picker & Converter", Icon: "Palette", Description: "Convert between HEX, RGB, HSL and CMYK with a live swatch, harmony palettes and an eyedropper in supporting browsers." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // The canonical current color as 8-bit RGB channels.
      let currentColor = { R: 79, G: 134, B: 239 };
      // The currently selected harmony.
      let currentHarmony = "Complementary";

      // Build the big live swatch.
      const swatch = document.createElement("div");
      // Fix the height.
      swatch.style.height = "120px";
      // Round the corners.
      swatch.style.borderRadius = "12px";
      // Frame it.
      swatch.style.border = "1px solid rgba(128,128,128,0.35)";
      // Center the label.
      swatch.style.display = "flex";
      // Center the label vertically.
      swatch.style.alignItems = "center";
      // Center the label horizontally.
      swatch.style.justifyContent = "center";
      // Announce it as an image to assistive technology.
      swatch.setAttribute("role", "img");
      // Label it.
      swatch.setAttribute("aria-label", "Current color swatch");
      // Let color changes read as live.
      swatch.style.transition = "background 120ms ease";
      // Attach it.
      content.appendChild(swatch);

      // The swatch label (the hex and the HSL triple).
      const swatchLabel = document.createElement("span");
      // Make it readable over any background.
      swatchLabel.style.fontWeight = "700";
      // Size it up.
      swatchLabel.style.fontSize = "18px";
      // Space the glyphs.
      swatchLabel.style.letterSpacing = "0.5px";
      // Attach it.
      swatch.appendChild(swatchLabel);

      // Build the picker row.
      const pickerRow = document.createElement("div");
      // Mark it.
      pickerRow.className = "OptionRow";
      // Attach it.
      content.appendChild(pickerRow);

      // The design-system color picker: a swatch button that opens the suite's OWN popover (the
      // native <input type="color"> chrome ignores every theme and differs per OS). The popover
      // carries a saturation/value square, a hue strip, live hex/RGB readouts and full keyboard
      // control — every pixel of it follows the app's design language.
      const colorPickerSwatch = document.createElement("button");
      // Mark it.
      colorPickerSwatch.className = "ColorSwatchButton";
      // Set the type.
      colorPickerSwatch.type = "button";
      // Label it for assistive technology.
      colorPickerSwatch.setAttribute("aria-label", "Open the visual color picker");
      // The swatch fills from the live color (kept in sync in RefreshDisplays).
      colorPickerSwatch.setAttribute("aria-expanded", "false");
      // Give it a visible footprint.
      colorPickerSwatch.style.width = "46px";
      // Give it a visible footprint.
      colorPickerSwatch.style.height = "30px";
      // Attach it.
      pickerRow.appendChild(colorPickerSwatch);

      // The popover host (positioned beside the swatch; one instance per window).
      const pickerPopover = document.createElement("div");
      // Mark it.
      pickerPopover.className = "ColorPopover";
      // Start hidden.
      pickerPopover.style.display = "none";
      // Attach to the window content so it escapes the row's flex layout.
      content.appendChild(pickerPopover);
      // Close the popover when the window content scrolls (it anchors to the swatch's position,
      // so a scroll must retire it instead of letting it drift away from the swatch).
      content.addEventListener("scroll", () => SetPopoverVisible(false));

      // The popover's working hue (the SV square derives from it).
      let popoverHue = 220;

      // The popover's SV canvas (the saturation/value square).
      const svCanvas = document.createElement("canvas");
      // The square's footprint.
      svCanvas.width = 208;
      svCanvas.height = 150;
      // Label it for assistive technology.
      svCanvas.setAttribute("role", "application");
      svCanvas.setAttribute("aria-label", "Saturation and value square; arrow keys adjust, Escape closes");
      // Attach it.
      pickerPopover.appendChild(svCanvas);

      // The hue strip canvas.
      const hueCanvas = document.createElement("canvas");
      // The strip's footprint.
      hueCanvas.width = 208;
      hueCanvas.height = 16;
      // Label it for assistive technology.
      hueCanvas.setAttribute("role", "slider");
      hueCanvas.setAttribute("aria-label", "Hue strip");
      hueCanvas.setAttribute("aria-valuemin", "0");
      hueCanvas.setAttribute("aria-valuemax", "359");
      // Attach it.
      pickerPopover.appendChild(hueCanvas);

      // The popover readout line (hex + RGB).
      const popoverReadout = document.createElement("div");
      // Mark it.
      popoverReadout.className = "ColorPopoverReadout";
      // Attach it.
      pickerPopover.appendChild(popoverReadout);

      // Convert hue/saturation/value to the RGB triple.
      function HsvToRgb(h, s, v) {
        // The chroma.
        const c = v * s;
        // The hue sector.
        const hp = h / 60;
        // The second-largest component.
        const x = c * (1 - Math.abs((hp % 2) - 1));
        // The RGB before offset.
        let rgb = [0, 0, 0];
        // The sector.
        if (hp >= 0 && hp < 1) { rgb = [c, x, 0]; } else if (hp >= 1 && hp < 2) { rgb = [x, c, 0]; } else if (hp >= 2 && hp < 3) { rgb = [0, c, x]; } else if (hp >= 3 && hp < 4) { rgb = [0, x, c]; } else if (hp >= 4 && hp < 5) { rgb = [x, 0, c]; } else { rgb = [c, 0, x]; }
        // The value offset.
        const m = v - c;
        // Scale to 8-bit and round.
        return rgb.map((channel) => Math.round((channel + m) * 255));
      }

      // Convert RGB to hue/saturation/value.
      function RgbToHsv(r, g, b) {
        // The normalized channels.
        const rn = r / 255, gn = g / 255, bn = b / 255;
        // The extremes.
        const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
        // The value.
        const v = max;
        // The saturation.
        const s = (max === 0) ? 0 : (max - min) / max;
        // The hue.
        let h = 0;
        // Only a colored pixel carries a hue.
        if (max !== min) {
          // The dominant channel decides.
          if (max === rn) { h = 60 * (((gn - bn) / (max - min)) % 6); } else if (max === gn) { h = 60 * ((bn - rn) / (max - min) + 2); } else { h = 60 * ((rn - gn) / (max - min) + 4); }
        }
        // Wrap the negative sector.
        if (h < 0) { h += 360; }
        // Hand the triple back.
        return { H: h, S: s, V: v };
      }

      // Repaint the SV square for the current hue.
      function PaintSvSquare() {
        // The context.
        const ctx = svCanvas.getContext("2d");
        // Paint every pixel row from white (top) to the hue's own color (bottom).
        for (let y = 0; y < svCanvas.height; y += 1) {
          // The row's saturation ramp: x runs 0 (white) to full saturation (right).
          for (let x = 0; x < svCanvas.width; x += 4) {
            // The pixel's saturation and value.
            const sat = x / (svCanvas.width - 1);
            // The value runs from 1 at the top to 0 at the bottom.
            const val = 1 - (y / (svCanvas.height - 1));
            // The color.
            const rgb = HsvToRgb(popoverHue, sat, val);
            // Paint the 4px block.
            ctx.fillStyle = "rgb(" + rgb.join(",") + ")";
            ctx.fillRect(x, y, 4, 1);
          }
        }
      }

      // Repaint the hue strip.
      function PaintHueStrip() {
        // The context.
        const ctx = hueCanvas.getContext("2d");
        // Sweep the hue across the strip.
        for (let x = 0; x < hueCanvas.width; x += 1) {
          // This column's hue.
          const hue = (x / (hueCanvas.width - 1)) * 360;
          // The column's color.
          const rgb = HsvToRgb(hue, 1, 1);
          // Paint it.
          ctx.fillStyle = "rgb(" + rgb.join(",") + ")";
          ctx.fillRect(x, 0, 1, hueCanvas.height);
        }
      }

      // The live cursor positions on both canvases.
      let svCursor = { X: 0.5, Y: 0.5 };
      // The hue cursor's fractional position.
      let hueCursor = 0.6;

      // Paint the cursors over the canvases (a focus ring circle on the SV square, a needle on the strip).
      function PaintCursors() {
        // Repaint the square first (the cursor marks are painted on top).
        PaintSvSquare();
        // The SV context.
        const ctx = svCanvas.getContext("2d");
        // The cursor's pixel position.
        const cx = Math.round(svCursor.X * (svCanvas.width - 1));
        // The cursor's pixel position.
        const cy = Math.round(svCursor.Y * (svCanvas.height - 1));
        // The focus ring.
        ctx.strokeStyle = "rgba(255,255,255,0.95)";
        // The ring's line width.
        ctx.lineWidth = 2;
        // Stroke the ring.
        ctx.beginPath(); ctx.arc(cx, cy, 6, 0, Math.PI * 2); ctx.stroke();
        // The contrasting inner ring.
        ctx.strokeStyle = "rgba(0,0,0,0.6)";
        // Stroke it.
        ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.stroke();
        // Repaint the strip.
        PaintHueStrip();
        // The hue context.
        const hctx = hueCanvas.getContext("2d");
        // The needle's x position.
        const nx = Math.round(hueCursor * (hueCanvas.width - 1));
        // The needle.
        hctx.fillStyle = "#ffffff";
        // Paint the needle body.
        hctx.fillRect(nx - 1, 0, 2, hueCanvas.height);
        // The needle outline for contrast.
        hctx.strokeStyle = "rgba(0,0,0,0.7)";
        // Stroke the outline.
        hctx.strokeRect(nx - 1.5, 0.5, 3, hueCanvas.height - 1);
      }

      // Apply the popover's current HSV to the app's color.
      function ApplyPopover() {
        // The RGB for the cursor position.
        const rgb = HsvToRgb(popoverHue, svCursor.X, 1 - svCursor.Y);
        // Apply it through the same entry point the native picker used.
        ApplyHex("#" + rgb.map((channel) => channel.toString(16).padStart(2, "0")).join(""), "Picker");
        // The readout.
        popoverReadout.textContent = "#" + rgb.map((channel) => channel.toString(16).padStart(2, "0")).join("") + "   RGB(" + rgb.join(", ") + ")";
      }

      // Show or hide the popover.
      function SetPopoverVisible(visible) {
        // Apply.
        pickerPopover.style.display = visible ? "flex" : "none";
        // Mirror the expanded state for assistive technology.
        colorPickerSwatch.setAttribute("aria-expanded", visible ? "true" : "false");
        // Position it under the swatch on the show path.
        if (visible) {
          // The swatch's box and the content's box (the popover positions inside the content).
          const box = colorPickerSwatch.getBoundingClientRect();
          // The content's box for the relative offset.
          const contentBox = content.getBoundingClientRect();
          // The popover sizes itself from content; place it under the swatch, clamped inside the window.
          pickerPopover.style.left = Math.max(8, Math.min(box.left - contentBox.left, content.clientWidth - 232)) + "px";
          // A hand's width under the swatch, clamped so the ~300px popover stays inside the window.
          pickerPopover.style.top = Math.max(8, Math.min(box.bottom - contentBox.top + 8, content.clientHeight - 310)) + "px";
          // Sync the popover's cursors from the current color.
          const hsv = RgbToHsv(currentColor.R, currentColor.G, currentColor.B);
          // Adopt the hue.
          popoverHue = hsv.H;
          // The saturation maps to x.
          svCursor = { X: hsv.S, Y: 1 - hsv.V };
          // The hue maps to the strip.
          hueCursor = hsv.H / 360;
          // Repaint everything.
          PaintCursors();
          // Refresh the readout.
          popoverReadout.textContent = FormatHex(currentColor) + "   RGB(" + [currentColor.R, currentColor.G, currentColor.B].join(", ") + ")";
          // Move the focus into the square for the keyboard path.
          svCanvas.focus();
        }
      }

      // The drag state (a shared flag so a mouse-up outside the canvas still ends the drag).
      let draggingOn = null;
      // Pick from a pointer event on the SV square.
      function PickSvAt(pointerEvent) {
        // The canvas's box.
        const rect = svCanvas.getBoundingClientRect();
        // The fractional position, clamped.
        svCursor = { X: Math.min(1, Math.max(0, (pointerEvent.clientX - rect.left) / rect.width)), Y: Math.min(1, Math.max(0, (pointerEvent.clientY - rect.top) / rect.height)) };
        // Repaint and apply.
        PaintCursors();
        ApplyPopover();
      }
      // Pick from a pointer event on the hue strip.
      function PickHueAt(pointerEvent) {
        // The strip's box.
        const rect = hueCanvas.getBoundingClientRect();
        // The fractional hue, clamped.
        hueCursor = Math.min(1, Math.max(0, (pointerEvent.clientX - rect.left) / rect.width));
        // The hue in degrees.
        popoverHue = hueCursor * 360;
        // Repaint and apply.
        PaintCursors();
        ApplyPopover();
      }
      // Wire the square's pointer events.
      svCanvas.tabIndex = 0;
      svCanvas.addEventListener("pointerdown", (downEvent) => { draggingOn = "sv"; PickSvAt(downEvent); downEvent.preventDefault(); });
      // Wire the strip's pointer events.
      hueCanvas.tabIndex = 0;
      hueCanvas.addEventListener("pointerdown", (downEvent) => { draggingOn = "hue"; PickHueAt(downEvent); downEvent.preventDefault(); });
      // The shared move/up listeners (they route to whichever canvas owns the drag).
      content.ownerDocument.addEventListener("pointermove", (moveEvent) => { if (draggingOn === "sv") { PickSvAt(moveEvent); } else if (draggingOn === "hue") { PickHueAt(moveEvent); } });
      // The drag ends on any pointer-up.
      content.ownerDocument.addEventListener("pointerup", () => { draggingOn = null; });
      // The square's keyboard path (the arrows nudge saturation and value).
      svCanvas.addEventListener("keydown", (keyEvent) => {
        // The step in fractional units.
        const step = (keyEvent.shiftKey ? 0.1 : 0.02);
        // The horizontal axis.
        if (keyEvent.key === "ArrowLeft") { svCursor.X = Math.max(0, svCursor.X - step); }
        if (keyEvent.key === "ArrowRight") { svCursor.X = Math.min(1, svCursor.X + step); }
        // The vertical axis.
        if (keyEvent.key === "ArrowUp") { svCursor.Y = Math.max(0, svCursor.Y - step); }
        if (keyEvent.key === "ArrowDown") { svCursor.Y = Math.min(1, svCursor.Y + step); }
        // The Escape key closes the popover.
        if (keyEvent.key === "Escape") { SetPopoverVisible(false); colorPickerSwatch.focus(); return; }
        // Apply on any arrow.
        if (keyEvent.key.startsWith("Arrow")) { PaintCursors(); ApplyPopover(); keyEvent.preventDefault(); }
      });
      // The strip's keyboard path (the arrows sweep the hue).
      hueCanvas.addEventListener("keydown", (keyEvent) => {
        // The step in fractional units.
        const step = (keyEvent.shiftKey ? 0.1 : 0.02);
        // The hue sweep.
        if (keyEvent.key === "ArrowLeft") { hueCursor = Math.max(0, hueCursor - step); }
        if (keyEvent.key === "ArrowRight") { hueCursor = Math.min(1, hueCursor + step); }
        // The Escape key closes the popover.
        if (keyEvent.key === "Escape") { SetPopoverVisible(false); colorPickerSwatch.focus(); return; }
        // Apply on any arrow.
        if (keyEvent.key === "ArrowLeft" || keyEvent.key === "ArrowRight") { popoverHue = hueCursor * 360; PaintCursors(); ApplyPopover(); keyEvent.preventDefault(); }
      });
      // The swatch toggles the popover.
      colorPickerSwatch.addEventListener("click", () => SetPopoverVisible(pickerPopover.style.display === "none"));
      // The popover closes on an outside click (the same three-way contract every layer honors).
      content.ownerDocument.addEventListener("pointerdown", (outsideEvent) => {
        // Only when open.
        if (pickerPopover.style.display === "none") { return; }
        // Inside clicks keep the popover open.
        if (pickerPopover.contains(outsideEvent.target) || outsideEvent.target === colorPickerSwatch) { return; }
        // Close it.
        SetPopoverVisible(false);
      });

      // The eyedropper button.
      const eyedropperButton = document.createElement("button");
      // Mark it.
      eyedropperButton.className = "MiniButton";
      // Set the type.
      eyedropperButton.type = "button";
      // Insert the icon.
      eyedropperButton.appendChild(Floatam.Icons.Get("Scan", 13));
      // Append the label.
      eyedropperButton.appendChild(document.createTextNode("Pick from Screen"));
      // Attach it.
      pickerRow.appendChild(eyedropperButton);

      // The status and rounding note (shared slot for the invalid-hex notice and the round-trip note).
      const noteLabel = document.createElement("span");
      // Keep it visually quiet.
      noteLabel.style.opacity = "0.75";
      // Size it down.
      noteLabel.style.fontSize = "12px";
      // Let it grow to the row's end.
      noteLabel.style.flex = "1";
      // Attach it.
      pickerRow.appendChild(noteLabel);

      // Detect the pick paths honestly: the desktop bridge carries its own screen picker, the web
      // build depends on the EyeDropper API, and the rest get the reachable explanation.
      const desktopPickSupported = !!(window.FloatamBridge && typeof window.FloatamBridge.PickScreenColor === "function");
      // The web EyeDropper detection.
      const eyeDropperSupported = desktopPickSupported || (typeof window.EyeDropper === "function");
      // The unsupported path stays keyboard-reachable but honestly marked (never a silent no-op).
      if (!eyeDropperSupported) {
        // Mark it disabled for assistive technology without removing focusability.
        eyedropperButton.setAttribute("aria-disabled", "true");
        // Dim it visually.
        eyedropperButton.style.opacity = "0.5";
        // Explain on hover through the styled tooltip channel.
        Floatam.Utils.AttachTooltip(eyedropperButton, "No screen picker in this build - the desktop shell carries one");
      } else if (desktopPickSupported) {
        // Explain the desktop path on hover.
        Floatam.Utils.AttachTooltip(eyedropperButton, "The shell hides, the screen freezes under a magnifier - click picks, Escape cancels");
      }

      // Wire the eyedropper: the DESKTOP bridge picks from the real screen (the shell hides,
      // every display freezes under a magnifier overlay); the web EyeDropper path follows; the
      // rest get the honest, reachable explanation.
      eyedropperButton.addEventListener("click", async () => {
        // The desktop bridge path (the real screen under a magnifier, the app hidden away).
        if (window.FloatamBridge && typeof window.FloatamBridge.PickScreenColor === "function") {
          try {
            // Run the pick.
            const result = await window.FloatamBridge.PickScreenColor();
            // The honest failure path.
            if (!result || !result.Ok) {
              // Explain.
              Floatam.Toasts.Show("Screen pick failed", "Error", String(result && result.Error || "The screen capture was refused"));
              // Stop.
              return;
            }
            // The cancel is quiet but honest.
            if (result.Cancelled) {
              // The cancellation notice.
              Floatam.Toasts.Show("Screen pick cancelled", "Info");
              // Stop.
              return;
            }
            // Apply the picked hex.
            ApplyHex(result.Hex, "Picker");
            // Confirm with the coordinates.
            Floatam.Toasts.Show("Color picked from screen", "Success", result.Hex + " at " + result.X + ", " + result.Y);
          } catch (bridgeError) {
            // Explain the real failure.
            Floatam.Toasts.Show("Screen pick failed", "Error", String(bridgeError.message || bridgeError));
          }
          // Done (the desktop path never falls through to the web API).
          return;
        }
        // The honest unavailable path for browsers without either picker.
        if (!eyeDropperSupported) {
          // Explain (a click never goes silently unanswered).
          Floatam.Toasts.Show("Eyedropper unavailable", "Info", "The EyeDropper API is unavailable in this browser - the desktop shell carries its own screen picker");
          // Stop.
          return;
        }
        // Open the picker defensively so a rejection surfaces instead of throwing.
        try {
          // Create the dropper.
          const dropper = new window.EyeDropper();
          // Open it and await the picked color.
          const result = await dropper.open();
          // Apply the picked hex.
          ApplyHex(result.sRGBHex, "Picker");
          // Confirm.
          Floatam.Toasts.Show("Color picked", "Success", result.sRGBHex);
        } catch (dropperError) {
          // A user cancel is quiet but honest.
          if (dropperError && (dropperError.name === "AbortError" || dropperError.name === "NotAllowedError")) {
            // The cancellation notice.
            Floatam.Toasts.Show("Eyedropper cancelled", "Info");
          } else {
            // Explain the real failure.
            Floatam.Toasts.Show("Eyedropper failed", "Error", String(dropperError.message || dropperError));
          }
        }
      });

      // Build the HEX row.
      const hexRow = document.createElement("div");
      // Mark it.
      hexRow.className = "OptionRow";
      // Attach it.
      content.appendChild(hexRow);

      // The HEX row label.
      const hexLabel = document.createElement("span");
      // Set the text.
      hexLabel.textContent = "HEX";
      // Match the numeric rows' label width.
      hexLabel.style.minWidth = "44px";
      // Attach it.
      hexRow.appendChild(hexLabel);

      // The hex input.
      const hexInput = document.createElement("input");
      // Mark it.
      hexInput.className = "FindInput";
      // Make it a text field.
      hexInput.type = "text";
      // Give it room.
      hexInput.style.width = "140px";
      // Label it.
      hexInput.setAttribute("aria-label", "HEX color value");
      // Hint the expected format.
      hexInput.placeholder = "#4f86ef";
      // Attach it.
      hexRow.appendChild(hexInput);

      // Build one labeled numeric input row and hand back its inputs.
      function BuildNumberRow(rowLabel, fieldDefs) {
        // The row.
        const row = document.createElement("div");
        // Mark it.
        row.className = "OptionRow";
        // Attach it.
        content.appendChild(row);
        // The row label.
        const label = document.createElement("span");
        // Set the text.
        label.textContent = rowLabel;
        // Give every row label the same width so the columns line up.
        label.style.minWidth = "44px";
        // Attach it.
        row.appendChild(label);
        // The row's inputs.
        const inputs = [];
        // One input per field definition.
        fieldDefs.forEach((fieldDef) => {
          // The design-system number field (no native spinner chrome in any theme).
          const numberField = Floatam.Utils.CreateNumberField({ Min: fieldDef.Min, Max: fieldDef.Max, Step: 1, Value: 0, Width: 86, Label: rowLabel + " " + fieldDef.Name });
          // Attach the wrapper (the field keeps the row's baseline).
          numberField.Root.style.marginRight = "10px";
          // Attach it.
          row.appendChild(numberField.Root);
          // Track the real input element (the app reads .value from it as before).
          inputs.push(numberField.Input);
        });
        // Hand back the inputs.
        return inputs;
      }

      // The RGB row.
      const rgbInputs = BuildNumberRow("RGB", [{ Name: "red", Min: 0, Max: 255 }, { Name: "green", Min: 0, Max: 255 }, { Name: "blue", Min: 0, Max: 255 }]);
      // The HSL row.
      const hslInputs = BuildNumberRow("HSL", [{ Name: "hue", Min: 0, Max: 360 }, { Name: "saturation", Min: 0, Max: 100 }, { Name: "lightness", Min: 0, Max: 100 }]);
      // The CMYK row.
      const cmykInputs = BuildNumberRow("CMYK", [{ Name: "cyan", Min: 0, Max: 100 }, { Name: "magenta", Min: 0, Max: 100 }, { Name: "yellow", Min: 0, Max: 100 }, { Name: "key", Min: 0, Max: 100 }]);

      // The contrast checker line.
      const contrastLine = document.createElement("div");
      // Mark it.
      contrastLine.className = "OptionRow";
      // Attach it.
      content.appendChild(contrastLine);

      // The vs-white readout.
      const contrastWhiteLabel = document.createElement("span");
      // Attach it.
      contrastLine.appendChild(contrastWhiteLabel);
      // The vs-black readout.
      const contrastBlackLabel = document.createElement("span");
      // Attach it.
      contrastLine.appendChild(contrastBlackLabel);

      // Build the harmony palette section.
      const harmonySection = document.createElement("div");
      // Mark it.
      harmonySection.className = "AppSection";
      // Attach it.
      content.appendChild(harmonySection);

      // The section label.
      const harmonyLabel = document.createElement("span");
      // Set the text.
      harmonyLabel.textContent = "Harmony palettes";
      // Keep it quiet.
      harmonyLabel.style.opacity = "0.75";
      // Attach it.
      harmonySection.appendChild(harmonyLabel);

      // The harmony buttons row.
      const harmonyRow = document.createElement("div");
      // Mark it.
      harmonyRow.className = "OptionRow";
      // Attach it.
      harmonySection.appendChild(harmonyRow);

      // The harmony buttons.
      const harmonyButtons = [];
      // One button per recipe.
      Object.keys(HarmonyRecipes).forEach((harmonyName) => {
        // The button.
        const harmonyButton = document.createElement("button");
        // Mark it.
        harmonyButton.className = "MiniButton";
        // Set the type.
        harmonyButton.type = "button";
        // Remember the harmony it selects.
        harmonyButton.dataset.harmony = harmonyName;
        // Label it (the monochromatic recipe notes its five lightness steps).
        harmonyButton.textContent = harmonyName === "Monochromatic" ? "Monochromatic (5 steps)" : harmonyName;
        // Wire the selection.
        harmonyButton.addEventListener("click", () => {
          // Remember the harmony.
          currentHarmony = harmonyName;
          // Re-render the palette row.
          RenderPalette();
          // Refresh the pressed states.
          MarkHarmonyButtons();
        });
        // Attach it.
        harmonyRow.appendChild(harmonyButton);
        // Track it.
        harmonyButtons.push(harmonyButton);
      });

      // The palette swatch row (rebuilt per harmony and per color change).
      const paletteRow = document.createElement("div");
      // Lay the seven swatches out evenly.
      paletteRow.style.display = "flex";
      // Give them a little air.
      paletteRow.style.gap = "8px";
      // Attach it.
      harmonySection.appendChild(paletteRow);

      // The palette export row.
      const paletteExportRow = document.createElement("div");
      // Mark it.
      paletteExportRow.className = "OptionRow";
      // Attach it.
      harmonySection.appendChild(paletteExportRow);

      // The palette download button.
      const downloadPaletteButton = document.createElement("button");
      // Mark it.
      downloadPaletteButton.className = "MiniButton";
      // Set the type.
      downloadPaletteButton.type = "button";
      // Insert the icon.
      downloadPaletteButton.appendChild(Floatam.Icons.Get("Download", 13));
      // Append the label.
      downloadPaletteButton.appendChild(document.createTextNode("Download Palette (.txt)"));
      // Attach it.
      paletteExportRow.appendChild(downloadPaletteButton);

      // The copy-all button.
      const copyAllButton = document.createElement("button");
      // Mark it.
      copyAllButton.className = "MiniButton";
      // Set the type.
      copyAllButton.type = "button";
      // Insert the icon.
      copyAllButton.appendChild(Floatam.Icons.Get("Copy", 13));
      // Append the label.
      copyAllButton.appendChild(document.createTextNode("Copy All"));
      // Attach it.
      paletteExportRow.appendChild(copyAllButton);

      // Build the saved colors section.
      const savedSection = document.createElement("div");
      // Mark it.
      savedSection.className = "AppSection";
      // Attach it.
      content.appendChild(savedSection);

      // The section label.
      const savedLabel = document.createElement("span");
      // Set the text.
      savedLabel.textContent = "Saved colors";
      // Keep it quiet.
      savedLabel.style.opacity = "0.75";
      // Attach it.
      savedSection.appendChild(savedLabel);

      // The saved colors management row.
      const savedRow = document.createElement("div");
      // Mark it.
      savedRow.className = "OptionRow";
      // Attach it.
      savedSection.appendChild(savedRow);

      // The save-current button.
      const saveCurrentButton = document.createElement("button");
      // Mark it.
      saveCurrentButton.className = "MiniButton";
      // Set the type.
      saveCurrentButton.type = "button";
      // Insert the icon.
      saveCurrentButton.appendChild(Floatam.Icons.Get("Save", 13));
      // Append the label.
      saveCurrentButton.appendChild(document.createTextNode("Save Current"));
      // Attach it.
      savedRow.appendChild(saveCurrentButton);

      // The saved swatch strip.
      const savedStrip = document.createElement("div");
      // Lay the swatches out with wrapping.
      savedStrip.style.display = "flex";
      // Wrap long strips.
      savedStrip.style.flexWrap = "wrap";
      // Give them a little air.
      savedStrip.style.gap = "8px";
      // Attach it.
      savedSection.appendChild(savedStrip);

      // Read one numeric input as a finite number (empty or invalid fields read as null).
      function ReadNumber(input) {
        // Parse the field.
        const value = Number(input.value);
        // Null unless the field holds a finite number.
        return input.value !== "" && Number.isFinite(value) ? value : null;
      }

      // Set the canonical color and refresh every readout.
      function ApplyColor(color, sourceKind) {
        // Clamp and round the channels to valid 8-bit values.
        currentColor = { R: Floatam.Utils.Clamp(Math.round(color.R), 0, 255), G: Floatam.Utils.Clamp(Math.round(color.G), 0, 255), B: Floatam.Utils.Clamp(Math.round(color.B), 0, 255) };
        // Refresh every readout.
        RefreshDisplays(sourceKind);
        // Clear the note (the HSL and CMYK callers set a rounding note right after when earned).
        noteLabel.textContent = "";
        // Hand the color back for chaining.
        return currentColor;
      }

      // Refresh every readout from the canonical color (the source row's own inputs are left
      // untouched so the user's caret never jumps mid-edit).
      function RefreshDisplays(sourceKind) {
        // The hex form.
        const hexText = FormatHex(currentColor);
        // The HSL form.
        const hsl = RgbToHsl(currentColor);
        // The CMYK form.
        const cmyk = RgbToCmyk(currentColor);
        // Refresh the hex field when it is not the source.
        if (sourceKind !== "Hex") {
          // Set it.
          hexInput.value = hexText;
        }
        // Refresh the swatch button (it always shows the exact current color).
        colorPickerSwatch.style.background = hexText;
        // Refresh the RGB fields when they are not the source.
        if (sourceKind !== "Rgb") {
          // Set the red field.
          rgbInputs[0].value = String(currentColor.R);
          // Set the green field.
          rgbInputs[1].value = String(currentColor.G);
          // Set the blue field.
          rgbInputs[2].value = String(currentColor.B);
        }
        // Refresh the HSL fields when they are not the source.
        if (sourceKind !== "Hsl") {
          // Set the hue field.
          hslInputs[0].value = String(hsl.H);
          // Set the saturation field.
          hslInputs[1].value = String(hsl.S);
          // Set the lightness field.
          hslInputs[2].value = String(hsl.L);
        }
        // Refresh the CMYK fields when they are not the source.
        if (sourceKind !== "Cmyk") {
          // Set the cyan field.
          cmykInputs[0].value = String(cmyk.C);
          // Set the magenta field.
          cmykInputs[1].value = String(cmyk.M);
          // Set the yellow field.
          cmykInputs[2].value = String(cmyk.Y);
          // Set the key field.
          cmykInputs[3].value = String(cmyk.K);
        }
        // Paint the swatch.
        swatch.style.background = hexText;
        // Label it with the hex and the HSL triple.
        swatchLabel.textContent = hexText + "  -  H " + hsl.H + "  S " + hsl.S + "  L " + hsl.L;
        // Flip the label color for readability over any background.
        swatchLabel.style.color = RelativeLuminance(currentColor) > 0.18 ? "#111111" : "#ffffff";
        // The current color's luminance.
        const luminance = RelativeLuminance(currentColor);
        // The vs-white ratio.
        const whiteRatio = ContrastRatio(luminance, 1);
        // The vs-black ratio.
        const blackRatio = ContrastRatio(luminance, 0);
        // Set the vs-white readout.
        contrastWhiteLabel.textContent = "vs white " + whiteRatio.toFixed(1) + ":1 " + RateContrast(whiteRatio);
        // Set the vs-black readout.
        contrastBlackLabel.textContent = "vs black " + blackRatio.toFixed(1) + ":1 " + RateContrast(blackRatio);
        // Rebuild the harmony palette for the new color.
        RenderPalette();
      }

      // Rebuild the harmony palette row for the current color and harmony.
      function RenderPalette() {
        // Clear the row.
        paletteRow.textContent = "";
        // The seven palette colors.
        const colors = BuildHarmonyColors(currentHarmony, currentColor);
        // The recipe steps behind them (for the names).
        const steps = HarmonyRecipes[currentHarmony];
        // One swatch per color.
        colors.forEach((color, colorIndex) => {
          // The swatch's hex.
          const hexText = FormatHex(color);
          // The swatch itself.
          const paletteSwatch = document.createElement("button");
          // Set the type.
          paletteSwatch.type = "button";
          // Paint it.
          paletteSwatch.style.background = hexText;
          // Let it share the row.
          paletteSwatch.style.flex = "1";
          // Fix the height.
          paletteSwatch.style.height = "56px";
          // Round it.
          paletteSwatch.style.borderRadius = "8px";
          // Frame it.
          paletteSwatch.style.border = "1px solid rgba(128,128,128,0.35)";
          // Show the hex on hover.
          paletteSwatch.setAttribute("title", hexText + " - " + DescribeStep(steps[colorIndex], colorIndex));
          // Announce the action.
          paletteSwatch.setAttribute("aria-label", "Copy " + hexText);
          // Wire the copy.
          paletteSwatch.addEventListener("click", async () => {
            // Copy the hex.
            const copied = await Floatam.Utils.CopyToClipboard(hexText);
            // Report the real outcome.
            Floatam.Toasts.Show(copied ? "Copied" : "Copy blocked by the browser", copied ? "Success" : "Error", hexText);
          });
          // Attach it.
          paletteRow.appendChild(paletteSwatch);
        });
      }

      // Mark the pressed state of the harmony buttons.
      function MarkHarmonyButtons() {
        // One button per harmony.
        harmonyButtons.forEach((button) => {
          // Pressed when it is the active harmony.
          const active = button.dataset.harmony === currentHarmony;
          // Announce the state.
          button.setAttribute("aria-pressed", active ? "true" : "false");
          // Emphasize the active button.
          button.style.fontWeight = active ? "600" : "";
        });
      }

      // Read the saved colors (newest first).
      function ReadSavedColors() {
        // Read defensively so a corrupt value can never crash the app.
        const stored = Floatam.Storage.Get("SavedColors", []);
        // Only an array of strings survives.
        return Array.isArray(stored) ? stored.filter((entry) => typeof entry === "string") : [];
      }

      // Persist the saved colors (capped at 24, newest first).
      function WriteSavedColors(colors) {
        // Persist the trimmed list.
        Floatam.Storage.Set("SavedColors", colors.slice(0, 24));
      }

      // Rebuild the saved swatch strip.
      function RefreshSavedStrip() {
        // Clear it.
        savedStrip.textContent = "";
        // The saved colors.
        const saved = ReadSavedColors();
        // The honest empty note.
        if (saved.length === 0) {
          // The note.
          const note = document.createElement("span");
          // Set it.
          note.textContent = "No saved colors yet - Save Current adds the swatch above.";
          // Attach it.
          savedStrip.appendChild(note);
          // Done.
          return;
        }
        // One swatch plus remover per saved color.
        saved.forEach((hexText) => {
          // The pair wrapper.
          const wrapper = document.createElement("div");
          // Lay the pair out inline.
          wrapper.style.display = "inline-flex";
          // Align them.
          wrapper.style.alignItems = "center";
          // Give them room.
          wrapper.style.gap = "4px";
          // Attach it.
          savedStrip.appendChild(wrapper);
          // The swatch button.
          const savedSwatch = document.createElement("button");
          // Set the type.
          savedSwatch.type = "button";
          // Paint it.
          savedSwatch.style.background = hexText;
          // Size it.
          savedSwatch.style.width = "34px";
          // Size it.
          savedSwatch.style.height = "28px";
          // Round it.
          savedSwatch.style.borderRadius = "6px";
          // Frame it.
          savedSwatch.style.border = "1px solid rgba(128,128,128,0.35)";
          // Show the hex on hover.
          savedSwatch.setAttribute("title", hexText);
          // Announce the action.
          savedSwatch.setAttribute("aria-label", "Load " + hexText);
          // Wire the load.
          savedSwatch.addEventListener("click", () => {
            // Apply the saved hex.
            ApplyHex(hexText, "Saved");
          });
          // Attach it.
          wrapper.appendChild(savedSwatch);
          // The remove button.
          const removeButton = document.createElement("button");
          // Mark it.
          removeButton.className = "MiniButton";
          // Set the type.
          removeButton.type = "button";
          // Label it.
          removeButton.setAttribute("aria-label", "Remove " + hexText + " from the saved colors");
          // Set the glyph.
          removeButton.textContent = "\u00d7";
          // Wire the removal.
          removeButton.addEventListener("click", () => {
            // Remove every copy and persist.
            WriteSavedColors(ReadSavedColors().filter((entry) => entry !== hexText));
            // Rebuild the strip.
            RefreshSavedStrip();
            // Confirm.
            Floatam.Toasts.Show("Color removed", "Success", hexText);
          });
          // Attach it.
          wrapper.appendChild(removeButton);
        });
      }

      // Apply a hex string from an external source (the eyedropper or a saved swatch).
      function ApplyHex(hexText, sourceKind) {
        // Parse it.
        const parsed = ParseHex(hexText);
        // Apply when valid.
        if (parsed) {
          // Apply it.
          ApplyColor(parsed, sourceKind);
        }
      }

      // Apply an edit from one input row (called debounced).
      function ApplyEdits(sourceKind) {
        // The hex row.
        if (sourceKind === "Hex") {
          // Parse the field.
          const parsed = ParseHex(hexInput.value);
          // Refuse invalid hex with an honest note (never a silent no-op).
          if (!parsed) {
            // The note.
            noteLabel.textContent = "Invalid hex - expected #rgb or #rrggbb";
            // Stop.
            return;
          }
          // Apply it.
          ApplyColor(parsed, "Hex");
          // Done.
          return;
        }
        // The RGB row.
        if (sourceKind === "Rgb") {
          // Read the three channels.
          const red = ReadNumber(rgbInputs[0]);
          // Read the three channels.
          const green = ReadNumber(rgbInputs[1]);
          // Read the three channels.
          const blue = ReadNumber(rgbInputs[2]);
          // Guard a half-typed row: wait until every field holds a number.
          if (red === null || green === null || blue === null) {
            // Wait.
            return;
          }
          // Apply the triple.
          ApplyColor({ R: red, G: green, B: blue }, "Rgb");
          // Done.
          return;
        }
        // The HSL row.
        if (sourceKind === "Hsl") {
          // Read the typed triple.
          const typed = { H: ReadNumber(hslInputs[0]), S: ReadNumber(hslInputs[1]), L: ReadNumber(hslInputs[2]) };
          // Guard a half-typed row: wait until every field holds a number.
          if (typed.H === null || typed.S === null || typed.L === null) {
            // Wait.
            return;
          }
          // Apply the conversion.
          ApplyColor(HslToRgb(typed.H, typed.S, typed.L), "Hsl");
          // The re-derived triple.
          const derived = RgbToHsl(currentColor);
          // The hue compares on the circle (359 and 0 are one step apart).
          const hueDelta = Math.abs(derived.H - typed.H);
          // The wrapped hue distance.
          const hueDistance = Math.min(hueDelta, 360 - hueDelta);
          // Any channel shifting by one or more is 8-bit rounding at work.
          if (hueDistance > 0.5 || Math.abs(derived.S - typed.S) >= 1 || Math.abs(derived.L - typed.L) >= 1) {
            // The honest note.
            noteLabel.textContent = "Rounding note: 8-bit channels shift the HSL readback by up to 1";
          }
          // Done.
          return;
        }
        // The CMYK row.
        if (sourceKind === "Cmyk") {
          // Read the typed quadruple.
          const typed = { C: ReadNumber(cmykInputs[0]), M: ReadNumber(cmykInputs[1]), Y: ReadNumber(cmykInputs[2]), K: ReadNumber(cmykInputs[3]) };
          // Guard a half-typed row: wait until every field holds a number.
          if (typed.C === null || typed.M === null || typed.Y === null || typed.K === null) {
            // Wait.
            return;
          }
          // Apply the conversion.
          ApplyColor(CmykToRgb(typed.C, typed.M, typed.Y, typed.K), "Cmyk");
          // The re-derived quadruple.
          const derived = RgbToCmyk(currentColor);
          // Any channel shifting by one or more is 8-bit rounding at work.
          if (Math.abs(derived.C - typed.C) >= 1 || Math.abs(derived.M - typed.M) >= 1 || Math.abs(derived.Y - typed.Y) >= 1 || Math.abs(derived.K - typed.K) >= 1) {
            // The honest note.
            noteLabel.textContent = "Rounding note: 8-bit channels shift the CMYK readback by up to 1";
          }
        }
      }

      // Copy the current hex (shared by the toolbar flow and the Tools menu).
      async function CopyCurrentHex() {
        // The current hex.
        const hexText = FormatHex(currentColor);
        // Copy it.
        const copied = await Floatam.Utils.CopyToClipboard(hexText);
        // Report the real outcome.
        Floatam.Toasts.Show(copied ? "Copied" : "Copy blocked by the browser", copied ? "Success" : "Error", hexText);
      }

      // Compose the palette text (one hex per line, each named).
      function BuildPaletteText() {
        // The header lines.
        const lines = ["Floatam Color Palette", "Harmony: " + currentHarmony, "Base: " + FormatHex(currentColor), ""];
        // The seven colors.
        const colors = BuildHarmonyColors(currentHarmony, currentColor);
        // The recipe steps behind them.
        const steps = HarmonyRecipes[currentHarmony];
        // One line per swatch.
        colors.forEach((color, colorIndex) => {
          // Append the numbered, named line.
          lines.push((colorIndex + 1) + ". " + DescribeStep(steps[colorIndex], colorIndex) + " " + FormatHex(color));
        });
        // Join the lines.
        return lines.join("\n") + "\n";
      }

      // The debounced edit applier (60ms).
      const scheduleApply = Floatam.Utils.Debounce(ApplyEdits, 60);

      // Wire the hex field.
      hexInput.addEventListener("input", () => scheduleApply("Hex"));
      // Wire the RGB fields.
      rgbInputs.forEach((input) => input.addEventListener("input", () => scheduleApply("Rgb")));
      // Wire the HSL fields.
      hslInputs.forEach((input) => input.addEventListener("input", () => scheduleApply("Hsl")));
      // Wire the CMYK fields.
      cmykInputs.forEach((input) => input.addEventListener("input", () => scheduleApply("Cmyk")));

      // Wire the save-current button.
      saveCurrentButton.addEventListener("click", () => {
        // The current hex.
        const hexText = FormatHex(currentColor);
        // Read the list and drop any older copy of the same color.
        const saved = ReadSavedColors().filter((entry) => entry !== hexText);
        // Prepend the new color (newest first).
        saved.unshift(hexText);
        // Persist (the cap trims the oldest).
        WriteSavedColors(saved);
        // Rebuild the strip.
        RefreshSavedStrip();
        // Confirm.
        Floatam.Toasts.Show("Color saved", "Success", hexText);
      });

      // Wire the palette download.
      downloadPaletteButton.addEventListener("click", () => {
        // Compose the text.
        const text = BuildPaletteText();
        // Package it.
        const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
        // Download it.
        Floatam.Utils.DownloadBlob(blob, "ColorPalette.txt");
        // Confirm.
        Floatam.Toasts.Show("Palette downloaded", "Success", "ColorPalette.txt");
      });

      // Wire the copy-all button.
      copyAllButton.addEventListener("click", async () => {
        // The seven hex values, one per line.
        const text = BuildHarmonyColors(currentHarmony, currentColor).map((color) => FormatHex(color)).join("\n");
        // Copy it.
        const copied = await Floatam.Utils.CopyToClipboard(text);
        // Report the real outcome.
        Floatam.Toasts.Show(copied ? "Palette copied" : "Copy blocked by the browser", copied ? "Success" : "Error");
      });

      // Render the initial readouts.
      RefreshDisplays("Init");
      // Render the initial saved strip.
      RefreshSavedStrip();
      // Mark the initial harmony button.
      MarkHarmonyButtons();

      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The Tools menu.
        { Label: "Tools", Items: [
          // Copy the current hex.
          { Label: "Copy Current HEX", Icon: "Copy", Action: () => CopyCurrentHex() },
          // Save the current color.
          { Label: "Save Current Color", Icon: "Save", Action: () => saveCurrentButton.click() },
          // A separator.
          { Kind: "Separator" },
          // The palette download.
          { Label: "Download Palette", Icon: "Download", Action: () => downloadPaletteButton.click() }
        ] },
        // The Help menu.
        { Label: "Help", Items: [
          // About.
          { Label: "About Color Picker & Converter", Icon: "Info", Action: () => Floatam.Toasts.Show("Color Picker & Converter", "Info", "HEX, RGB, HSL and CMYK conversion with harmony palettes, saved colors and contrast checks") }
        ] }
      ]);
    },
    // Close needs no cleanup: no Bus subscriptions or intervals are held, and the debounced
    // edit applier only ever touches this window's own nodes.
    OnClose: function () {
    }
  };

  // Register the app.
  Floatam.RegisterApp(appDef);
})();
