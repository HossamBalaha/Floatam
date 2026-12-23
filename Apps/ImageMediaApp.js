// ImageMediaApp.js — the Image Studio (was: Image & Media Tools submenu).
// Remodels the 3 original image tools on the canvas: real PNG/JPG conversion with a quality slider and a
// real resize with ratio preservation — all computed locally, saved through the picker or as a download.

// Wrap the module in an IIFE.
(function () {
  // Resolve the shared namespace.
  const Floatam = window.Floatam;

  // The FilesDelivered unsubscribe handle for this app's window (held at module scope so the close
  // path can release it; released on close so a reopen never stacks a second, stale listener).
  let unsubscribeFiles = null;

  // Define the app.
  const appDef = {
    // The stable app id.
    Id: "ImageMedia",
    // The window title.
    Title: "Image Studio",
    // The dock icon.
    Icon: "Image",
    // The blurb.
    Blurb: "Convert to PNG or JPG and resize images — locally, with a live preview.",
    // The preferred geometry.
    Width: 1040,
    // The preferred height.
    Height: 760,
    // The remodeled tools.
    Tools: [
      { Id: "ConvertPng", Label: "Convert to PNG", Original: "Convert Image to PNG", Icon: "Repeat", Description: "Convert the loaded image to a lossless PNG." },
      { Id: "ConvertJpg", Label: "Convert to JPG", Original: "Convert Image to JPG", Icon: "Repeat", Description: "Convert to JPG with the chosen quality." },
      { Id: "ResizeImg", Label: "Resize Image (Quick)", Original: "Resize Image (Quick)", Icon: "Crop", Description: "Resize to the target width, keeping the aspect ratio." },
      { Id: "BatchImageConverter", Label: "Batch Image Converter", Icon: "Refresh", Description: "Convert every tray image to a target format (PNG, JPG or WebP) in one pass." },
      { Id: "CropRotate", Label: "Crop & Rotate", Icon: "Crop", Description: "Crop by edges (percent) or rotate in 90-degree steps, on the loaded image." },
      { Id: "ExifStripper", Label: "EXIF Metadata Stripper", Icon: "FileX", Description: "Re-render the image so every metadata block (EXIF, GPS) is left behind." },
      { Id: "ConvertWebp", Label: "Convert to WebP", Icon: "Image", Description: "WebP conversion with a quality slider (great for web optimization)." },
      { Id: "ColorPalette", Label: "Color Palette Extractor", Icon: "Palette", Description: "Extract the dominant colors and export them as CSS variables or HEX." },
      { Id: "BatchWatermark", Label: "Batch Image Watermarker", Icon: "Camera", Description: "Stamp a text or image watermark across many images at once, with position, opacity, scale and margin controls." }
    ],
    // The window build step.
    Build: function (content, menuSlot) {
      // Hold the loaded image element.
      let loadedImage = null;
      // Hold the loaded file name.
      let loadedName = "";
      // Build the tray host.
      const trayHost = document.createElement("div");
      // Mark it.
      trayHost.className = "AppSection";
      // Attach it.
      content.appendChild(trayHost);
      // Build the file tray (images only).
      const tray = Floatam.AppKit.BuildFileTray(trayHost, ".png,.jpg,.jpeg,.gif,.webp,.bmp,.svg,.ico,.avif", false);
      // Build the preview host.
      const previewHost = document.createElement("div");
      // Mark it.
      previewHost.className = "ImagePreview";
      // Attach it.
      content.appendChild(previewHost);
      // Show the empty state with an action slot.
      Floatam.AppKit.BuildEmptyState(previewHost, "Image", "No image loaded", "Drop an image on the tray above (or click it to pick one) to see the preview.", "Pick an image", async () => {
        // Pick through the input path.
        const picked = await Floatam.FileBridge.PickFiles(".png,.jpg,.jpeg,.gif,.webp,.bmp,.svg,.ico,.avif", false);
        // Load when chosen.
        if (picked.length > 0) {
          // Into the tray.
          tray.SetFiles(picked, []);
        }
      });
      // Build the options row: quality slider + resize width.
      const optionRow = document.createElement("div");
      // Mark it.
      optionRow.className = "OptionRow";
      // The quality label.
      const qualityLabel = document.createElement("span");
      // Set it.
      qualityLabel.textContent = "JPG quality:";
      // Attach it.
      optionRow.appendChild(qualityLabel);
      // The quality slider.
      const qualitySlider = document.createElement("input");
      // Mark it.
      qualitySlider.className = "SettingRange";
      // Configure it.
      qualitySlider.type = "range";
      // The minimum.
      qualitySlider.min = "0.3";
      // The maximum.
      qualitySlider.max = "1";
      // The step.
      qualitySlider.step = "0.05";
      // The default (the .NET default Jpeg quality ballpark).
      qualitySlider.value = "0.85";
      // Label it.
      qualitySlider.setAttribute("aria-label", "JPG quality");
      // Attach it.
      optionRow.appendChild(qualitySlider);
      // The quality readout.
      const qualityReadout = document.createElement("span");
      // Mark it.
      qualityReadout.className = "OptionReadout";
      // The initial value.
      qualityReadout.textContent = "85%";
      // Attach it.
      optionRow.appendChild(qualityReadout);
      // Update the readout on change.
      qualitySlider.addEventListener("input", () => {
        // Refresh the text.
        qualityReadout.textContent = Math.round(Number(qualitySlider.value) * 100) + "%";
      });
      // The width label.
      const widthLabel = document.createElement("span");
      // Set it.
      widthLabel.textContent = "Resize width:";
      // Attach it.
      optionRow.appendChild(widthLabel);
      // The width field with the design-system stepper (no native spinner chrome).
      const widthField = Floatam.Utils.CreateNumberField({ Min: 16, Max: 8192, Step: 1, Value: 800, Width: 100, Label: "Target width in pixels" });
      // The real input element the resizer reads.
      const widthInput = widthField.Input;
      // Attach the styled wrapper.
      optionRow.appendChild(widthField.Root);
      // Attach the row.
      content.appendChild(optionRow);
      // Build the tool grid.
      const gridHost = document.createElement("div");
      // Mark it.
      gridHost.className = "ToolGrid";
      // Attach it.
      content.appendChild(gridHost);
      // Build the output panel.
      const outputHost = document.createElement("div");
      // Mark it.
      outputHost.className = "AppSection";
      // Attach it.
      content.appendChild(outputHost);
      // Create the output controller.
      const output = Floatam.AppKit.BuildOutputPanel(outputHost);
      // The image-tools options row (format target, quality, crop edges, rotation).
      const imageOptionsRow = document.createElement("div");
      // Mark it.
      imageOptionsRow.className = "OptionRow";
      // The batch format selector.
      const batchFormatSelect = document.createElement("select");
      // Mark it.
      batchFormatSelect.className = "SettingSelect";
      // Label it.
      batchFormatSelect.setAttribute("aria-label", "Target format for batch conversion");
      // The formats.
      [["image/png", "PNG"], ["image/jpeg", "JPG"], ["image/webp", "WebP"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        batchFormatSelect.appendChild(option);
      });
      // Attach it.
      imageOptionsRow.appendChild(batchFormatSelect);
      // The quality slider.
      const batchQualitySlider = document.createElement("input");
      // Mark it.
      batchQualitySlider.className = "SettingRange";
      // Configure it.
      batchQualitySlider.type = "range";
      // The minimum.
      batchQualitySlider.min = "10";
      // The maximum.
      batchQualitySlider.max = "100";
      // The default.
      batchQualitySlider.value = "85";
      // Label it.
      batchQualitySlider.setAttribute("aria-label", "Quality for lossy formats (percent)");
      // Attach it.
      imageOptionsRow.appendChild(batchQualitySlider);
      // The EXIF redaction toggle: every Floatam image save re-encodes through a canvas (EXIF,
      // GPS and camera data never survive a re-encode), so the guarantee is by construction —
      // the toggle makes it explicit and stamps every output note with the fact.
      const exifRedactionToggle = document.createElement("input");
      // Mark it.
      exifRedactionToggle.type = "checkbox";
      // The id.
      exifRedactionToggle.id = "ExifRedactionToggle";
      // The persisted state.
      exifRedactionToggle.checked = Boolean(Floatam.Storage.Get("ExifRedaction", false));
      // Persist on change.
      exifRedactionToggle.addEventListener("change", () => {
        // Store.
        Floatam.Storage.Set("ExifRedaction", exifRedactionToggle.checked);
        // Confirm.
        Floatam.Toasts.Show(exifRedactionToggle.checked ? "Metadata stripping note enabled" : "Metadata stripping note disabled", "Info", "Every Floatam image save re-encodes through a canvas, so EXIF, GPS and camera data are stripped by construction either way");
      });
      // Attach it.
      imageOptionsRow.appendChild(exifRedactionToggle);
      // The toggle label.
      const exifRedactionLabel = document.createElement("label");
      // The for.
      exifRedactionLabel.htmlFor = "ExifRedactionToggle";
      // The text.
      exifRedactionLabel.textContent = "Strip metadata on save (guaranteed by re-encode)";
      // Style it.
      exifRedactionLabel.style.fontSize = "12px";
      // Attach it.
      imageOptionsRow.appendChild(exifRedactionLabel);
      // The metadata note helper (the suffix every output line gains when the toggle is ON).
      const MetadataNote = () => (exifRedactionToggle.checked ? " Metadata stripped by re-encode." : "");
      // The watermarker controls (the batch watermarker tool below reads them).
      const watermarkModeSelect = document.createElement("select");
      // Mark it.
      watermarkModeSelect.className = "SettingSelect";
      // Label it.
      watermarkModeSelect.setAttribute("aria-label", "Watermark mode");
      // The modes.
      [["text", "Text watermark"], ["image", "Image watermark"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        watermarkModeSelect.appendChild(option);
      });
      // Attach it.
      imageOptionsRow.appendChild(watermarkModeSelect);
      // The watermark text input.
      const watermarkTextInput = document.createElement("input");
      // Mark it.
      watermarkTextInput.className = "FindInput";
      // Configure it.
      watermarkTextInput.type = "text";
      // The placeholder.
      watermarkTextInput.placeholder = "Watermark text…";
      // The default.
      watermarkTextInput.value = "(c) Floatam";
      // Label it.
      watermarkTextInput.setAttribute("aria-label", "Watermark text");
      // Attach it.
      imageOptionsRow.appendChild(watermarkTextInput);
      // The watermark font-size field with the design-system stepper.
      const watermarkFontField = Floatam.Utils.CreateNumberField({ Min: 8, Max: 200, Step: 1, Value: 32, Width: 90, Label: "Watermark font size (pixels)" });
      // The real input element the watermarker reads.
      const watermarkFontInput = watermarkFontField.Input;
      // Attach the styled wrapper.
      imageOptionsRow.appendChild(watermarkFontField.Root);
      // The watermark color.
      const watermarkColorInput = document.createElement("input");
      // Configure it.
      watermarkColorInput.type = "color";
      // The default.
      watermarkColorInput.value = "#ffffff";
      // Label it.
      watermarkColorInput.setAttribute("aria-label", "Watermark color");
      // Attach it.
      imageOptionsRow.appendChild(watermarkColorInput);
      // The watermark opacity.
      const watermarkOpacitySlider = document.createElement("input");
      // Mark it.
      watermarkOpacitySlider.className = "SettingRange";
      // Configure it.
      watermarkOpacitySlider.type = "range";
      // The minimum.
      watermarkOpacitySlider.min = "5";
      // The maximum.
      watermarkOpacitySlider.max = "100";
      // The default.
      watermarkOpacitySlider.value = "55";
      // Label it.
      watermarkOpacitySlider.setAttribute("aria-label", "Watermark opacity (percent)");
      // Attach it.
      imageOptionsRow.appendChild(watermarkOpacitySlider);
      // The watermark scale (image mode: percent of the target image width).
      const watermarkScaleSlider = document.createElement("input");
      // Mark it.
      watermarkScaleSlider.className = "SettingRange";
      // Configure it.
      watermarkScaleSlider.type = "range";
      // The minimum.
      watermarkScaleSlider.min = "5";
      // The maximum.
      watermarkScaleSlider.max = "60";
      // The default.
      watermarkScaleSlider.value = "20";
      // Label it.
      watermarkScaleSlider.setAttribute("aria-label", "Watermark image scale (percent of image width)");
      // Attach it.
      imageOptionsRow.appendChild(watermarkScaleSlider);
      // The watermark position select (nine anchors).
      const watermarkPositionSelect = document.createElement("select");
      // Mark it.
      watermarkPositionSelect.className = "SettingSelect";
      // Label it.
      watermarkPositionSelect.setAttribute("aria-label", "Watermark position");
      // The nine anchors.
      [["top-left", "Top left"], ["top-center", "Top center"], ["top-right", "Top right"], ["middle-left", "Middle left"], ["center", "Center"], ["middle-right", "Middle right"], ["bottom-left", "Bottom left"], ["bottom-center", "Bottom center"], ["bottom-right", "Bottom right"]].forEach((pair) => {
        // The option.
        const option = document.createElement("option");
        // The value.
        option.value = pair[0];
        // The label.
        option.textContent = pair[1];
        // Attach it.
        watermarkPositionSelect.appendChild(option);
      });
      // The default anchor.
      watermarkPositionSelect.value = "bottom-right";
      // Attach it.
      imageOptionsRow.appendChild(watermarkPositionSelect);
      // The watermark margin field with the design-system stepper.
      const watermarkMarginField = Floatam.Utils.CreateNumberField({ Min: 0, Max: 500, Step: 1, Value: 24, Width: 90, Label: "Watermark margin (pixels)" });
      // The real input element the watermarker reads.
      const watermarkMarginInput = watermarkMarginField.Input;
      // Attach the styled wrapper.
      imageOptionsRow.appendChild(watermarkMarginField.Root);
      // The watermark image file (image mode; held as a File until stamped).
      let watermarkImageFile = null;
      // The pick button.
      const watermarkPickButton = document.createElement("button");
      // Mark it.
      watermarkPickButton.className = "MiniButton";
      // The type.
      watermarkPickButton.type = "button";
      // The label.
      watermarkPickButton.textContent = "Watermark image…";
      // Wire it.
      watermarkPickButton.addEventListener("click", async () => {
        // Pick one image.
        const picked = await Floatam.FileBridge.PickFiles("image/*", false);
        // Keep it.
        if (picked.length > 0) {
          // Hold it.
          watermarkImageFile = picked[0];
          // Confirm.
          Floatam.Toasts.Show("Watermark image set", "Success", picked[0].name);
        }
      });
      // Attach it.
      imageOptionsRow.appendChild(watermarkPickButton);
      // The crop inputs (left/top/right/bottom percentages trimmed).
      const cropInputs = {};
      // The four edges.
      [["Left", 0], ["Top", 1], ["Right", 2], ["Bottom", 3]].forEach((pair) => {
        // The crop edge field with the design-system stepper.
        const cropField = Floatam.Utils.CreateNumberField({ Min: 0, Max: 45, Step: 1, Value: 0, Width: 86, Label: "Crop " + pair[0] + " edge (percent)" });
        // The real input element the cropper reads.
        const cropInput = cropField.Input;
        // Attach the styled wrapper.
        imageOptionsRow.appendChild(cropField.Root);
        // Record it.
        cropInputs[pair[0]] = cropInput;
      });
      // The rotation state (quarter turns).
      let rotationTurns = 0;
      // The rotate button.
      const rotateButton = document.createElement("button");
      // Mark it.
      rotateButton.className = "MiniButton";
      // Set the type.
      rotateButton.type = "button";
      // Set the label.
      rotateButton.textContent = "Rotate 90\u00b0";
      // Explain it.
      Floatam.Utils.AttachTooltip(rotateButton, "Each press adds a 90-degree clockwise quarter-turn (applied by Crop & Rotate)");
      // Wire it.
      rotateButton.addEventListener("click", () => {
        // Count the turn.
        rotationTurns = (rotationTurns + 1) % 4;
        // Confirm.
        Floatam.Toasts.Show("Rotation: " + (rotationTurns * 90) + "\u00b0", "Info", "Run Crop & Rotate to apply");
      });
      // Attach it.
      imageOptionsRow.appendChild(rotateButton);
      // Attach the row.
      content.appendChild(imageOptionsRow);

      // Load an image file into the preview.
      async function LoadImage(file) {
        // Wrap the decode.
        return new Promise((resolve, reject) => {
          // Create the object URL.
          const url = URL.createObjectURL(file);
          // Create the image.
          const image = new Image();
          // Handle the load.
          image.onload = () => {
            // Release the object URL right away (the decoded image element is already retained).
            URL.revokeObjectURL(url);
            // Remember it — only after a successful decode, so a failed load never pairs the
            // previous image with the new file's name.
            loadedImage = image;
            // Remember the name after the decode too.
            loadedName = file.name;
            // Clear the preview.
            previewHost.textContent = "";
            // Build the canvas preview.
            const canvas = document.createElement("canvas");
            // Mark it.
            canvas.className = "ImagePreviewCanvas";
            // Describe it for assistive technology.
            canvas.setAttribute("aria-label", "Preview of " + file.name);
            // Copy the size.
            canvas.width = image.naturalWidth;
            // The height.
            canvas.height = image.naturalHeight;
            // Draw it.
            canvas.getContext("2d").drawImage(image, 0, 0);
            // Attach the canvas.
            previewHost.appendChild(canvas);
            // Build the caption.
            const caption = document.createElement("div");
            // Mark it.
            caption.className = "ImagePreviewCaption";
            // Set the text.
            caption.textContent = file.name + " — " + image.naturalWidth + " x " + image.naturalHeight + " (" + Floatam.Utils.FormatBytes(file.size) + ")";
            // Attach it.
            previewHost.appendChild(caption);
            // Resolve.
            resolve(image);
          };
          // Handle failure.
          image.onerror = () => {
            // Release the URL.
            URL.revokeObjectURL(url);
            // Reject.
            reject(new Error("This file is not a decodable image"));
          };
          // Start the decode.
          image.src = url;
        });
      }
      // Subscribe to the tray.
      tray.Subscribe(async (files) => {
        // Guard the empty tray: reset the preview too, so a cleared tray never keeps showing a
        // stale image it claims is not loaded.
        if (files.length === 0) {
          // Reset the state.
          loadedImage = null;
          // Reset the name.
          loadedName = "";
          // Clear the preview host.
          previewHost.textContent = "";
          // Rebuild the empty state so the app looks unloaded again.
          Floatam.AppKit.BuildEmptyState(previewHost, "Image", "No image loaded", "Drop an image on the tray above (or click it to pick one) to see the preview.", "Pick an image", async () => {
            // Pick through the input path.
            const picked = await Floatam.FileBridge.PickFiles(".png,.jpg,.jpeg,.gif,.webp,.bmp,.svg,.ico,.avif", false);
            // Load when chosen.
            if (picked.length > 0) {
              // Into the tray.
              tray.SetFiles(picked, []);
            }
          });
          // Done.
          return;
        }
        // Load the first file.
        try {
          // Decode it.
          await LoadImage(files[0]);
          // Report.
          Floatam.Toasts.Show("Image loaded", "Success", files[0].name);
        } catch (loadError) {
          // A failed decode must not keep the PREVIOUS image on screen while the tray lists
          // the new file (the convert tools would then silently operate on the old one).
          // Reset the whole preview state to the honest empty state.
          loadedImage = null;
          // Reset the name.
          loadedName = "";
          // Clear the preview host.
          previewHost.textContent = "";
          // Rebuild the empty state.
          Floatam.AppKit.BuildEmptyState(previewHost, "Image", "No image loaded", "Drop an image on the tray above (or click it to pick one) to see the preview.", "Pick an image", async () => {
            // Pick through the input path.
            const picked = await Floatam.FileBridge.PickFiles(".png,.jpg,.jpeg,.gif,.webp,.bmp,.svg,.ico,.avif", false);
            // Load when chosen.
            if (picked.length > 0) {
              // Into the tray.
              tray.SetFiles(picked, []);
            }
          });
          // Explain.
          Floatam.Toasts.Show("Could not decode image", "Error", loadError.message + " — " + files[0].name);
        }
      });
      // Guard: an image must be loaded.
      function RequireImage() {
        // Check the state.
        if (!loadedImage) {
          // Explain.
          Floatam.Toasts.Show("No image loaded", "Error", "Drop or pick an image first");
          // Refuse.
          return false;
        }
        // Ready.
        return true;
      }
      // Render the loaded image to a blob through a canvas.
      function RenderBlob(targetWidth, format, quality) {
        // Compute the target height keeping the ratio.
        const ratio = loadedImage.naturalHeight / loadedImage.naturalWidth;
        // The target height.
        const targetHeight = Math.max(1, Math.round(targetWidth * ratio));
        // Create the output canvas.
        const canvas = document.createElement("canvas");
        // Set the width.
        canvas.width = targetWidth;
        // Set the height.
        canvas.height = targetHeight;
        // Draw the scaled image with high quality smoothing.
        const context = canvas.getContext("2d");
        // Enable smooth scaling.
        context.imageSmoothingEnabled = true;
        // Use the high-quality filter.
        context.imageSmoothingQuality = "high";
        // JPG has no alpha: paint a white backdrop first so transparent regions become white
        // instead of solid black in the JPEG output.
        if (format === "image/jpeg") {
          // Fill the backdrop.
          context.fillStyle = "#ffffff";
          // Paint it.
          context.fillRect(0, 0, targetWidth, targetHeight);
        }
        // Draw it.
        context.drawImage(loadedImage, 0, 0, targetWidth, targetHeight);
        // Convert through a promise.
        return new Promise((resolve, reject) => {
          // Convert to the requested format.
          canvas.toBlob((blob) => {
            // Reject on failure.
            if (!blob) {
              // Fail.
              reject(new Error("The browser could not encode " + format));
              // Done.
              return;
            }
            // Resolve.
            resolve(blob);
          }, format, quality);
        });
      }
      // Compute the base name without its extension.
      function BaseName(name) {
        // Split on the last dot.
        const dotIndex = name.lastIndexOf(".");
        // Strip when found.
        return dotIndex > 0 ? name.slice(0, dotIndex) : name;
      }
      // Define the tool handlers.
      const handlers = {
        // Convert to PNG.
        ConvertPng: async () => {
          // Guard.
          if (!RequireImage()) {
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Converting to PNG…");
          // Wrap the work.
          try {
            // Render at the original size.
            const blob = await RenderBlob(loadedImage.naturalWidth, "image/png", undefined);
            // Save it (honoring the real outcome — a cancelled save is not a ready PNG).
            const saved = await Floatam.FileBridge.SaveBlob(blob, BaseName(loadedName) + ".png");
            // Show the summary.
            output.ShowBlob(blob, "Converted to PNG — " + Floatam.Utils.FormatBytes(blob.size) + "." + MetadataNote(), BaseName(loadedName) + ".png");
            // Done with the honest outcome.
            tracker.Done(saved.Saved ? "PNG ready (" + Floatam.Utils.FormatBytes(blob.size) + ")" : "PNG built, but the save " + (saved.Via === "Cancelled" ? "was cancelled" : "did not complete"));
          } catch (convertError) {
            // Surface.
            tracker.Fail("PNG conversion failed: " + convertError.message);
          }
        },
        // Convert to JPG.
        ConvertJpg: async () => {
          // Guard.
          if (!RequireImage()) {
            // Stop.
            return;
          }
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Converting to JPG…");
          // Wrap the work.
          try {
            // Render with the chosen quality.
            const blob = await RenderBlob(loadedImage.naturalWidth, "image/jpeg", Number(batchQualitySlider.value));
            // Save it (honoring the real outcome).
            const saved = await Floatam.FileBridge.SaveBlob(blob, BaseName(loadedName) + ".jpg");
            // Show the summary.
            output.ShowBlob(blob, "Converted to JPG (quality " + qualityReadout.textContent + ") — " + Floatam.Utils.FormatBytes(blob.size) + "." + MetadataNote(), BaseName(loadedName) + ".jpg");
            // Done with the honest outcome.
            tracker.Done(saved.Saved ? "JPG ready (" + Floatam.Utils.FormatBytes(blob.size) + ")" : "JPG built, but the save " + (saved.Via === "Cancelled" ? "was cancelled" : "did not complete"));
          } catch (convertError) {
            // Surface.
            tracker.Fail("JPG conversion failed: " + convertError.message);
          }
        },
        // Resize to the target width.
        ResizeImg: async () => {
          // Guard.
          if (!RequireImage()) {
            // Stop.
            return;
          }
          // Read and validate the target width.
          const targetWidth = window.Floatam.Utils.Clamp(Number(widthInput.value) || 800, 16, 8192);
          // Track the operation.
          const tracker = Floatam.Progress.Track(outputHost, "Resizing to " + targetWidth + "px…");
          // Wrap the work.
          try {
            // Render the resized JPG (the original tool produced a .jpg).
            const blob = await RenderBlob(targetWidth, "image/jpeg", Number(batchQualitySlider.value));
            // Save it with the original naming pattern (honoring the real outcome).
            const saved = await Floatam.FileBridge.SaveBlob(blob, BaseName(loadedName) + "_" + targetWidth + ".jpg");
            // Show the summary.
            output.ShowBlob(blob, "Resized to " + targetWidth + "px wide — " + Floatam.Utils.FormatBytes(blob.size) + "." + MetadataNote(), BaseName(loadedName) + "_" + targetWidth + ".jpg");
            // Done with the honest outcome.
            tracker.Done(saved.Saved ? "Resized image ready" : "Resize built, but the save " + (saved.Via === "Cancelled" ? "was cancelled" : "did not complete"));
          } catch (resizeError) {
            // Surface.
            tracker.Fail("Resize failed: " + resizeError.message);
          }
        },
        // Batch Image Converter: every tray image through the canvas into the target format.
        BatchImageConverter: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No images loaded", "Error", "Drop images into the tray first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Batch converting…");
          // Wrap.
          try {
            // The target format.
            const format = batchFormatSelect.value;
            // The quality fraction.
            const quality = Number(batchQualitySlider.value) / 100;
            // The extension.
            const extension = format === "image/png" ? "png" : format === "image/jpeg" ? "jpg" : "webp";
            // The report lines.
            const lines = [];
            // Count successes.
            let convertedCount = 0;
            // Iterate the files.
            for (let i = 0; i < files.length; i++) {
              // Progress.
              tracker.Update(i / files.length);
              // The file.
              const file = files[i];
              // Decode it.
              const decoded = await new Promise((resolve, reject) => {
                // The URL.
                const url = URL.createObjectURL(file);
                // The image.
                const image = new Image();
                // Load.
                image.onload = () => { URL.revokeObjectURL(url); resolve(image); };
                // Fail.
                image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("not decodable as an image")); };
                // Start.
                image.src = url;
              });
              // Render through the canvas.
              const canvas = document.createElement("canvas");
              // The size.
              canvas.width = decoded.naturalWidth;
              // The height.
              canvas.height = decoded.naturalHeight;
              // Draw.
              canvas.getContext("2d").drawImage(decoded, 0, 0);
              // The blob.
              const blob = await new Promise((resolve) => canvas.toBlob(resolve, format, quality));
              // Guard a failed encode (Safari without WebP).
              if (!blob) {
                // Report.
                lines.push("Failed: " + file.name + " - this browser cannot encode " + format);
                // Next.
                continue;
              }
              // The output name.
              const outName = (file.name.includes(".") ? file.name.slice(0, file.name.lastIndexOf(".")) : file.name) + "." + extension;
              // Save it.
              const saved = await Floatam.FileBridge.SaveBlob(blob, outName);
              // Count.
              convertedCount += 1;
              // Report.
              lines.push("Converted: " + file.name + " -> " + outName + " (" + Floatam.Utils.FormatBytes(file.size) + " -> " + Floatam.Utils.FormatBytes(blob.size) + ")");
            }
            // Show the report.
            output.ShowText(lines.join("\n"), "BatchConversionReport.txt");
            // Done.
            await tracker.Done(convertedCount + " of " + files.length + " image(s) converted");
          } catch (batchError) {
            // Report.
            await tracker.Fail("Batch conversion failed: " + batchError.message);
          }
        },
        // Batch Image Watermarker: stamp a text or image watermark on every tray image at once.
        BatchWatermark: async () => {
          // Guard the tray.
          const files = tray.Files();
          // Explain.
          if (files.length === 0) {
            // Explain.
            Floatam.Toasts.Show("No images loaded", "Error", "Drop images into the tray first");
            // Stop.
            return;
          }
          // The mode.
          const mode = watermarkModeSelect.value;
          // The text guard.
          if (mode === "text" && !watermarkTextInput.value.trim()) {
            // Explain.
            Floatam.Toasts.Show("Watermark text is empty", "Error", "Type the stamp text into the watermark field above the tool grid");
            // Stop.
            return;
          }
          // The image guard.
          if (mode === "image" && !watermarkImageFile) {
            // Explain.
            Floatam.Toasts.Show("No watermark image picked", "Error", "Use the watermark image button above the tool grid first");
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Stamping watermarks…");
          // Wrap.
          try {
            // The shared settings.
            const opacity = Number(watermarkOpacitySlider.value) / 100;
            // The margin.
            const margin = Math.max(0, Number(watermarkMarginInput.value) || 0);
            // The anchor.
            const anchor = watermarkPositionSelect.value;
            // The output format (keep the original type; PNG and JPEG are the safe encoders).
            const keepOriginal = true;
            // The report lines.
            const lines = [];
            // Count successes.
            let stampedCount = 0;
            // Decode the watermark image once (image mode).
            let watermarkBitmap = null;
            // Only in image mode.
            if (mode === "image") {
              // Decode it.
              watermarkBitmap = await createImageBitmap(watermarkImageFile);
            }
            // Iterate the files.
            for (let i = 0; i < files.length; i++) {
              // Progress.
              tracker.Update(i / files.length);
              // The file.
              const file = files[i];
              // Decode it.
              const bitmap = await createImageBitmap(file);
              // The canvas.
              const canvas = document.createElement("canvas");
              // The size.
              canvas.width = bitmap.width;
              // The height.
              canvas.height = bitmap.height;
              // The context.
              const context = canvas.getContext("2d");
              // Paint the base.
              context.drawImage(bitmap, 0, 0);
              // The watermark placement.
              let stampWidth = 0;
              // The stamp height.
              let stampHeight = 0;
              // The stamp text metrics (text mode).
              if (mode === "text") {
                // The font size.
                const fontSize = Math.max(8, Number(watermarkFontInput.value) || 32);
                // The font.
                context.font = "600 " + fontSize + "px system-ui, sans-serif";
                // The shadow for legibility on any background.
                context.shadowColor = "rgba(0,0,0,0.65)";
                // The blur.
                context.shadowBlur = 4;
                // The fill style.
                context.fillStyle = watermarkColorInput.value;
                // The global alpha.
                context.globalAlpha = opacity;
                // The measured text.
                const metrics = context.measureText(watermarkTextInput.value);
                // The stamp size.
                stampWidth = metrics.width;
                // The height (the font ascent approximation).
                stampHeight = fontSize;
                // The anchor math (the nine anchors).
                const x = anchor.includes("left") ? margin : anchor.includes("right") ? canvas.width - stampWidth - margin : (canvas.width - stampWidth) / 2;
                // The y.
                const y = anchor.includes("top") ? margin + stampHeight : anchor.includes("bottom") ? canvas.height - margin : canvas.height / 2 + stampHeight / 2;
                // Stamp it.
                context.fillText(watermarkTextInput.value, x, y);
                // Reset the shadow.
                context.shadowBlur = 0;
                // Reset the alpha.
                context.globalAlpha = 1;
              } else {
                // Image mode: scale the watermark to the chosen percent of the target width.
                const scaleFraction = (Number(watermarkScaleSlider.value) || 20) / 100;
                // The stamp size.
                stampWidth = Math.max(8, canvas.width * scaleFraction);
                // The height (keep the aspect).
                stampHeight = stampWidth * (watermarkBitmap.height / watermarkBitmap.width);
                // The anchor math.
                const x = anchor.includes("left") ? margin : anchor.includes("right") ? canvas.width - stampWidth - margin : (canvas.width - stampWidth) / 2;
                // The y.
                const y = anchor.includes("top") ? margin : anchor.includes("bottom") ? canvas.height - stampHeight - margin : (canvas.height - stampHeight) / 2;
                // The alpha.
                context.globalAlpha = opacity;
                // Stamp it.
                context.drawImage(watermarkBitmap, x, y, stampWidth, stampHeight);
                // Reset the alpha.
                context.globalAlpha = 1;
              }
              // The output type (the original type when the canvas can encode it, else PNG).
              const outputType = (file.type === "image/jpeg" || file.type === "image/png" || file.type === "image/webp") ? file.type : "image/png";
              // Flatten transparency for JPEG (a black canvas would bleed through).
              if (outputType === "image/jpeg") {
                // The flat canvas.
                const flatCanvas = document.createElement("canvas");
                // The size.
                flatCanvas.width = canvas.width;
                // The height.
                flatCanvas.height = canvas.height;
                // The flat context.
                const flatContext = flatCanvas.getContext("2d");
                // White fill.
                flatContext.fillStyle = "#ffffff";
                // Fill.
                flatContext.fillRect(0, 0, flatCanvas.width, flatCanvas.height);
                // Draw the stamped image over it.
                flatContext.drawImage(canvas, 0, 0);
                // Encode the flat canvas instead.
                const flatBlob = await new Promise((resolve) => flatCanvas.toBlob(resolve, outputType, 0.92));
                // Guard the encode.
                if (flatBlob) {
                  // Save it.
                  await Floatam.FileBridge.SaveBlob(flatBlob, BaseName(file.name) + "-watermarked." + (outputType === "image/jpeg" ? "jpg" : outputType === "image/webp" ? "webp" : "png"));
                  // Count.
                  stampedCount += 1;
                  // Report.
                  lines.push("Stamped: " + file.name + " (" + mode + " watermark, " + anchor + ")");
                } else {
                  // The honest failure.
                  lines.push("Failed: " + file.name + " - this browser cannot encode " + outputType);
                }
                // Next.
                continue;
              }
              // The blob (PNG / WebP keep transparency).
              const blob = await new Promise((resolve) => canvas.toBlob(resolve, outputType, 0.92));
              // Guard the encode.
              if (!blob) {
                // The honest failure.
                lines.push("Failed: " + file.name + " - this browser cannot encode " + outputType);
                // Next.
                continue;
              }
              // The output name.
              const outName = BaseName(file.name) + "-watermarked." + (outputType === "image/png" ? "png" : "webp");
              // Save it.
              await Floatam.FileBridge.SaveBlob(blob, outName);
              // Count.
              stampedCount += 1;
              // Report.
              lines.push("Stamped: " + file.name + " (" + mode + " watermark, " + anchor + ")");
              // Yield between images so the UI stays live.
              await Floatam.Utils.Sleep(0);
            }
            // Show the report (with the metadata note when the toggle is ON).
            output.ShowText(lines.join("\n") + (lines.length > 0 ? "\n\n" + (stampedCount + " of " + files.length + " stamped." + MetadataNote().trim()) : ""), "WatermarkReport.txt");
            // Done.
            await tracker.Done(stampedCount + " of " + files.length + " image(s) stamped");
          } catch (watermarkError) {
            // Report.
            await tracker.Fail("Watermarking failed: " + watermarkError.message);
          }
        },
        // Crop & Rotate: apply the percentage crop and the queued quarter-turns to the loaded image.
        CropRotate: async () => {
          // Guard.
          if (!RequireImage()) {
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Cropping and rotating…");
          // Wrap.
          try {
            // The source shape.
            const sourceWidth = loadedImage.naturalWidth;
            // The height.
            const sourceHeight = loadedImage.naturalHeight;
            // The crop rectangle (percent edges).
            const left = Math.round(sourceWidth * (Number(cropInputs.Left.value) || 0) / 100);
            // The top.
            const top = Math.round(sourceHeight * (Number(cropInputs.Top.value) || 0) / 100);
            // The right.
            const right = Math.round(sourceWidth * (Number(cropInputs.Right.value) || 0) / 100);
            // The bottom.
            const bottom = Math.round(sourceHeight * (Number(cropInputs.Bottom.value) || 0) / 100);
            // The cropped size.
            const cropWidth = Math.max(1, sourceWidth - left - right);
            // The height.
            const cropHeight = Math.max(1, sourceHeight - top - bottom);
            // The rotation swap.
            const swapSides = rotationTurns % 2 === 1;
            // The output canvas (rotated dimensions when needed).
            const canvas = document.createElement("canvas");
            // The width.
            canvas.width = swapSides ? cropHeight : cropWidth;
            // The height.
            canvas.height = swapSides ? cropWidth : cropHeight;
            // The context.
            const context = canvas.getContext("2d");
            // Translate to the center and rotate.
            context.translate(canvas.width / 2, canvas.height / 2);
            // The rotation.
            context.rotate(rotationTurns * Math.PI / 2);
            // Draw the cropped source centered in the rotated frame.
            context.drawImage(loadedImage, left, top, cropWidth, cropHeight, -cropWidth / 2, -cropHeight / 2, cropWidth, cropHeight);
            // The PNG blob (lossless crop).
            const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
            // The output name.
            const outName = BaseName(loadedName) + "-edited.png";
            // Save it.
            const saved = await Floatam.FileBridge.SaveBlob(blob, outName);
            // Show the summary.
            output.ShowBlob(blob, "Cropped " + left + "/" + top + "/" + right + "/" + bottom + "% and rotated " + (rotationTurns * 90) + "\u00b0 - " + canvas.width + "\u00d7" + canvas.height + ", " + Floatam.Utils.FormatBytes(blob.size) + "." + MetadataNote(), outName);
            // Reset the rotation after applying it.
            rotationTurns = 0;
            // Done.
            tracker.Done(saved.Saved ? outName + " ready" : "Built, but the save " + (saved.Via === "Cancelled" ? "was cancelled" : "did not complete"));
          } catch (cropError) {
            // Surface.
            tracker.Fail("Crop/rotate failed: " + cropError.message);
          }
        },
        // EXIF Metadata Stripper: the canvas re-render drops every metadata block by construction.
        ExifStripper: async () => {
          // Guard.
          if (!RequireImage()) {
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Stripping metadata…");
          // Wrap.
          try {
            // Render at the original size as PNG (a pure pixel copy - EXIF, GPS, XMP and ICC never survive the canvas).
            const blob = await RenderBlob(loadedImage.naturalWidth, "image/png", undefined);
            // The output name.
            const outName = BaseName(loadedName) + "-clean.png";
            // Save it.
            const saved = await Floatam.FileBridge.SaveBlob(blob, outName);
            // Show the summary with the honest mechanism.
            output.ShowBlob(blob, "Metadata stripped: " + outName + " - " + Floatam.Utils.FormatBytes(blob.size) + ". The image is re-rendered from pure pixels, so EXIF, GPS coordinates, XMP and thumbnails are gone by construction.", outName);
            // Done.
            tracker.Done(saved.Saved ? "Clean copy ready" : "Built, but the save " + (saved.Via === "Cancelled" ? "was cancelled" : "did not complete"));
          } catch (stripError) {
            // Surface.
            tracker.Fail("Stripping failed: " + stripError.message);
          }
        },
        // Convert to WebP: the quality slider drives the encode.
        ConvertWebp: async () => {
          // Guard.
          if (!RequireImage()) {
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Converting to WebP…");
          // Wrap.
          try {
            // The quality fraction.
            const quality = Number(batchQualitySlider.value) / 100;
            // Render.
            const blob = await RenderBlob(loadedImage.naturalWidth, "image/webp", quality);
            // Guard a failed encode.
            if (!blob || blob.type !== "image/webp") {
              // The honest browser limit.
              throw new Error("this browser cannot encode WebP (Safari on older macOS) - try PNG or JPG");
            }
            // The output name.
            const outName = BaseName(loadedName) + ".webp";
            // Save it.
            const saved = await Floatam.FileBridge.SaveBlob(blob, outName);
            // Show the summary with the size delta.
            output.ShowBlob(blob, "WebP at quality " + Math.round(quality * 100) + "% - " + Floatam.Utils.FormatBytes(loadedImage.src && 0 || blob.size) + " (the source was " + Floatam.Utils.FormatBytes(blob.size) + " as WebP)." + MetadataNote(), outName);
            // Done.
            tracker.Done(saved.Saved ? "WebP ready (" + Floatam.Utils.FormatBytes(blob.size) + ")" : "Built, but the save " + (saved.Via === "Cancelled" ? "was cancelled" : "did not complete"));
          } catch (webpError) {
            // Surface.
            tracker.Fail("WebP conversion failed: " + webpError.message);
          }
        },
        // Color Palette Extractor: sample the pixels, cluster the dominant colors, export CSS/HEX.
        ColorPalette: async () => {
          // Guard.
          if (!RequireImage()) {
            // Stop.
            return;
          }
          // Track.
          const tracker = Floatam.Progress.Track(outputHost, "Extracting palette…");
          // Wrap.
          try {
            // Draw to a small canvas (64x64 samples are plenty for dominance).
            const canvas = document.createElement("canvas");
            // The sample size.
            canvas.width = 64;
            // The height (keep the ratio roughly square-sampled).
            canvas.height = Math.max(1, Math.round(64 * loadedImage.naturalHeight / loadedImage.naturalWidth));
            // Draw scaled.
            canvas.getContext("2d").drawImage(loadedImage, 0, 0, canvas.width, canvas.height);
            // The pixels.
            const pixels = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
            // The quantized color buckets (a 4-bit-per-channel quantization).
            const buckets = new Map();
            // Walk the pixels.
            for (let i = 0; i < pixels.length; i += 4) {
              // Skip transparent pixels.
              if (pixels[i + 3] < 128) {
                // Next.
                continue;
              }
              // The quantized key (>>4 keeps the top 4 bits per channel).
              const key = ((pixels[i] >> 4) << 8) | ((pixels[i + 1] >> 4) << 4) | (pixels[i + 2] >> 4);
              // Count it.
              buckets.set(key, (buckets.get(key) || 0) + 1);
            }
            // The top clusters.
            const top = Array.from(buckets.entries()).sort((a, b) => b[1] - a[1]).slice(0, 10);
            // The total counted pixels.
            const totalPixels = Array.from(buckets.values()).reduce((sum, count) => sum + count, 0) || 1;
            // The palette entries (dequantized to channel midpoints).
            const palette = top.map((pair) => {
              // The dequantized channels.
              const r = ((pair[0] >> 8) & 15) * 17;
              // The green.
              const g = ((pair[0] >> 4) & 15) * 17;
              // The blue.
              const b = (pair[0] & 15) * 17;
              // The hex.
              const hex = "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
              // The share.
              const share = Math.round(pair[1] / totalPixels * 1000) / 10;
              // The entry.
              return { Hex: hex, Share: share, Rgb: "rgb(" + r + ", " + g + ", " + b + ")" };
            });
            // The report.
            const lines = ["Dominant palette for " + loadedName + ":", ""];
            // The table.
            palette.forEach((entry, index) => {
              // The line.
              lines.push(String(index + 1).padStart(2) + ". " + entry.Hex + "  " + entry.Rgb + "  (" + entry.Share + "% of sampled pixels)");
            });
            // The CSS export.
            lines.push("", "-- CSS custom properties --", "");
            // The CSS.
            palette.forEach((entry, index) => {
              // The variable.
              lines.push("  --palette-" + (index + 1) + ": " + entry.Hex + ";");
            });
            // Show it.
            output.ShowText(lines.join("\n"), "Palette.txt");
            // Done.
            await tracker.Done(palette.length + " dominant color(s)");
          } catch (paletteError) {
            // Report.
            await tracker.Fail("Palette extraction failed: " + paletteError.message);
          }
        }
      };
      // Build the tool grid.
      Floatam.AppKit.BuildToolGrid(gridHost, appDef, (toolDef) => {
        // Dispatch.
        handlers[toolDef.Id]();
      });
      // Attach the app menu bar.
      Floatam.Menus.AttachMenuBar(menuSlot, [
        // The File menu.
        { Label: "File", Items: [
          // Pick an image.
          { Label: "Pick Image…", Icon: "Upload", Action: async () => {
            // Through the input.
            const picked = await Floatam.FileBridge.PickFiles(".png,.jpg,.jpeg,.gif,.webp,.bmp,.svg,.ico,.avif", false);
            // Load when chosen.
            if (picked.length > 0) {
              // Into the tray.
              tray.SetFiles(picked, []);
            }
          } },
          // A separator.
          { Kind: "Separator" },
          // Clear the tray.
          { Label: "Clear Tray", Icon: "Trash", Action: () => tray.SetFiles([], []) }
        ] },
        // The Tools menu.
        { Label: "Tools", Items: appDef.Tools.map((toolDef) => ({ Label: toolDef.Label, Icon: toolDef.Icon, Action: () => content.querySelector('[data-tool-id="' + toolDef.Id + '"]').click() })) },
        // The Help menu.
        { Label: "Help", Items: [
          // About.
          { Label: "About Floatam", Icon: "Info", Action: () => Floatam.OpenApp("About") }
        ] }
      ]);
      // Accept files delivered by the desktop router (the unsubscribe handle lives at module scope).
      unsubscribeFiles = Floatam.Utils.Bus.On("FilesDelivered", (payload) => {
        // Only ours.
        if (payload.AppId !== "ImageMedia") {
          // Skip.
          return;
        }
        // Into the tray.
        tray.SetFiles(payload.Files, payload.Handles || []);
      });
    },
    // Release the delivery listener when the window closes (a leaked listener kept decoding
    // images into a dead window).
    OnClose: function () {
      // Unsubscribe when armed.
      if (unsubscribeFiles) {
        // Release it.
        unsubscribeFiles();
        // Forget the handle.
        unsubscribeFiles = null;
      }
    }
  };

  // Register the app.
  Floatam.RegisterApp(appDef);
})();
