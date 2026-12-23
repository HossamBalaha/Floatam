// TerminalEmulator.js — the renderer-side VT100/ANSI terminal emulator for the interactive TTY.
// Contract: a compact screen model (a rows x cols grid of styled cells) that interprets the escape
// sequences full-screen programs actually emit (vim, top, htop, nano), repaints only the changed
// rows on animation frames through textContent (injection-safe by construction), and forwards
// keyboard input to the desktop bridge's TTY channel through one shared listener pair guarded by a
// session token. Unknown sequences are consumed and ignored — never rendered as text, never thrown.
// Scrollback is deliberately absent: alternate-screen programs repaint the whole screen anyway.

// Reuse the shared namespace (Utils loads before this file).
window.Floatam = window.Floatam || {};

// Wrap the module in an IIFE.
(function () {
  // Hold the module object for this file.
  const Terminal = {};

  // The fixed 16-color xterm palette (SGR 30-37 / 90-97 and 40-47 / 100-107 map onto these indexes).
  const Palette = ["#000000", "#cd0000", "#00cd00", "#cdcd00", "#0000ee", "#cd00cd", "#00cdcd", "#e5e5e5", "#7f7f7f", "#ff0000", "#00ff00", "#ffff00", "#5c5cff", "#ff00ff", "#00ffff", "#ffffff"];

  // The default foreground.
  const DefaultFg = "#cccccc";
  // The default background.
  const DefaultBg = "#0c0c0c";

  // The monospace stack every terminal surface renders with.
  const FontStack = "\"Cascadia Mono\", Consolas, \"Courier New\", monospace";

  // The tab-stop width.
  const TabWidth = 8;

  // The geometry guards (a host never shrinks below or grows past these).
  const Limits = { MinCols: 20, MaxCols: 500, MinRows: 6, MaxRows: 200 };

  // The named-key translation table (the CSI forms real programs expect).
  const KeyTranslations = {
    // Enter, Backspace, Tab and Escape.
    Enter: "\r", Backspace: "\x7f", Tab: "\t", Escape: "\x1b",
    // The arrow keys.
    ArrowUp: "\x1b[A", ArrowDown: "\x1b[B", ArrowRight: "\x1b[C", ArrowLeft: "\x1b[D",
    // Home, End, Delete and the page keys.
    Home: "\x1b[H", End: "\x1b[F", Delete: "\x1b[3~", PageUp: "\x1b[5~", PageDown: "\x1b[6~"
  };

  // The module-level session token (a number; every Start and Kill bumps it, and every stale push
  // dies comparing against it — that compare is the whole unsubscribe, because the preload API
  // returns no listener handle to remove).
  let sessionToken = 0;

  // The active session's output feed (the one shared output listener dispatches through here).
  let activeFeed = null;

  // The active session's close handler (the one shared close listener dispatches through here).
  let activeClosed = null;

  // Whether the one shared listener pair is already registered.
  let ttyHooked = false;

  // Register the one shared TTY listener pair (the module load calls this; Start re-checks it so a
  // bridge that appears late still gets hooked exactly once).
  function HookTtyListeners() {
    // Once only.
    if (ttyHooked) {
      // Done.
      return;
    }
    // The bridge must expose both channels.
    if (!window.FloatamBridge || typeof window.FloatamBridge.OnTtyOutput !== "function" || typeof window.FloatamBridge.OnTtyClosed !== "function") {
      // Nothing to hook yet.
      return;
    }
    // Claim the one pair.
    ttyHooked = true;
    // The output stream dispatches to the active session's feed.
    window.FloatamBridge.OnTtyOutput((payload) => {
      // Only an armed dispatch delivers (a killed session's stale chunks die in the token compare).
      if (activeFeed && payload && typeof payload.Chunk === "string") {
        // Deliver the chunk.
        activeFeed(payload.Chunk);
      }
    });
    // The session end retires the dispatch first, then tells the session.
    window.FloatamBridge.OnTtyClosed((payload) => {
      // The captured close handler.
      const closed = activeClosed;
      // The dispatch dies with the session (late output drops from here on).
      activeFeed = null;
      // The close handler too.
      activeClosed = null;
      // Deliver when a session was listening.
      if (closed) {
        // Tell it.
        closed(payload);
      }
    });
  }

  // Hook the bridge at module load (the preload exposes it before any page script runs).
  HookTtyListeners();

  // Clamp a value into a whole number inside the inclusive range.
  function ClampInt(value, minValue, maxValue) {
    // Floor the value into a whole number (junk reads as zero).
    const number = Math.floor(Number(value) || 0);
    // Apply the lower bound, then the upper.
    return Math.min(Math.max(number, minValue), maxValue);
  }

  // Build a terminal host inside the given element and return its controller.
  Terminal.BuildTerminalHost = function (hostElement, options) {
    // Read the options defensively.
    const config = options || {};
    // The initial column count (clamped into the guards; the ResizeObserver adopts the real box later).
    let cols = ClampInt(config.Cols || 100, Limits.MinCols, Limits.MaxCols);
    // The initial row count.
    let rows = ClampInt(config.Rows || 28, Limits.MinRows, Limits.MaxRows);
    // The font size in pixels (a sanity clamp around the default).
    const fontSize = ClampInt(config.FontSize || 13, 8, 32);
    // The active cell grid: grid[y][x] is one { Char, Fg, Bg, Bold, Dim, Inverse } cell.
    let grid = [];
    // The main-screen grid, held aside while the alternate screen is active.
    let mainGrid = null;
    // Whether the alternate screen buffer is showing.
    let altActive = false;
    // The cursor: the column, the row, the visibility flag and the deferred-wrap flag.
    let cursor = { x: 0, y: 0, visible: true, wrapPending: false };
    // The saved cursor (DECSC, CSI s and the alternate screen).
    let savedCursor = { x: 0, y: 0 };
    // The pen applied to every printed cell: the palette indexes (null means the default) and the flags.
    let pen = { Fg: null, Bg: null, Bold: false, Dim: false, Inverse: false };
    // The saved pen.
    let savedPen = { Fg: null, Bg: null, Bold: false, Dim: false, Inverse: false };
    // The scroll region (inclusive, zero-based; the full screen by default).
    let region = { top: 0, bottom: rows - 1 };
    // The parser state machine and its CSI parameter accumulator.
    let parser = { state: "ground", params: "" };
    // The render state: the probe, the row elements, the dirty flags, the paint memo and the error banner.
    let view = { probe: null, rowEls: [], dirty: [], framePending: false, painted: { x: -1, y: -1, visible: true }, error: null };
    // Whether a session runs on this host.
    let running = false;
    // Whether the running session sits on the node-pty tier (the only tier that forwards resizes).
    let tierIsPty = false;
    // The measured cell geometry (the probe latches it once).
    let cell = { width: 9, height: 17, measured: false };

    // Build one blank cell (erased cells keep the current background — background-color erase).
    function BlankCell() {
      // The space carrying the current colors.
      return { Char: " ", Fg: pen.Fg, Bg: pen.Bg, Bold: false, Dim: false, Inverse: false };
    }

    // Build one blank row of the given width.
    function BlankRow(width) {
      // The row.
      const row = [];
      // One blank cell per column.
      for (let x = 0; x < width; x += 1) {
        // Append it.
        row.push(BlankCell());
      }
      // Hand it back.
      return row;
    }

    // Build a whole blank grid at the given geometry.
    function BuildBlankGrid(width, height) {
      // The grid.
      const fresh = [];
      // One blank row per line.
      for (let y = 0; y < height; y += 1) {
        // Append it.
        fresh.push(BlankRow(width));
      }
      // Hand it back.
      return fresh;
    }

    // Apply a map of inline styles in one call.
    function ApplyStyles(element, styleMap) {
      // Walk the keys.
      for (const key of Object.keys(styleMap)) {
        // Set the style.
        element.style[key] = styleMap[key];
      }
    }

    // Mark one row for the next paint (out-of-range marks are ignored).
    function MarkRowDirty(y) {
      // Guard the bounds.
      if (y >= 0 && y < rows) {
        // Mark it.
        view.dirty[y] = true;
      }
    }

    // Mark every row (full repaints: resizes, alt-screen swaps and resets).
    function MarkAllDirty() {
      // Walk the rows.
      for (let y = 0; y < rows; y += 1) {
        // Mark it.
        view.dirty[y] = true;
      }
    }

    // Place the cursor at a zero-based column and row (clamped; an explicit move cancels a pending wrap).
    function PlaceCursor(x, y) {
      // Clamp the column into the screen.
      cursor.x = Math.min(Math.max(x, 0), cols - 1);
      // Clamp the row.
      cursor.y = Math.min(Math.max(y, 0), rows - 1);
      // The wrap flag dies.
      cursor.wrapPending = false;
    }

    // Save the cursor and the pen (DECSC, CSI s and the alternate screen).
    function SaveCursor() {
      // The position.
      savedCursor = { x: cursor.x, y: cursor.y };
      // The pen.
      savedPen = { Fg: pen.Fg, Bg: pen.Bg, Bold: pen.Bold, Dim: pen.Dim, Inverse: pen.Inverse };
    }

    // Restore the cursor and the pen (DECRC, CSI u and the alternate screen).
    function RestoreCursor() {
      // The position.
      PlaceCursor(savedCursor.x, savedCursor.y);
      // The pen.
      pen = { Fg: savedPen.Fg, Bg: savedPen.Bg, Bold: savedPen.Bold, Dim: savedPen.Dim, Inverse: savedPen.Inverse };
    }

    // Blank one whole row.
    function ClearRow(y) {
      // A fresh blank row lands in the grid.
      grid[y] = BlankRow(cols);
      // Mark it.
      MarkRowDirty(y);
    }

    // Blank a column span inside one row (inclusive on both ends; callers pass valid rows).
    function EraseSpan(y, fromX, toX) {
      // Walk the clamped span.
      for (let x = Math.max(0, fromX); x <= Math.min(cols - 1, toX); x += 1) {
        // Blank the cell.
        grid[y][x] = BlankCell();
      }
      // Mark it.
      MarkRowDirty(y);
    }

    // Erase the display (CSI J): 0 cursor-to-end, 1 start-to-cursor, 2 and 3 everything.
    function EraseDisplay(mode) {
      // Mode 0 (the default): the cursor's line tail and every line below.
      if (mode === 0) {
        // The tail.
        EraseSpan(cursor.y, cursor.x, cols - 1);
        // Every line below.
        for (let y = cursor.y + 1; y < rows; y += 1) {
          // Clear it.
          ClearRow(y);
        }
      }
      // Mode 1: every line above and the cursor's line head.
      else if (mode === 1) {
        // Every line above.
        for (let y = 0; y < cursor.y; y += 1) {
          // Clear it.
          ClearRow(y);
        }
        // The head.
        EraseSpan(cursor.y, 0, cursor.x);
      }
      // Mode 2 (and the scrollback-flavored 3): everything.
      else {
        // Every line.
        for (let y = 0; y < rows; y += 1) {
          // Clear it.
          ClearRow(y);
        }
      }
    }

    // Erase inside the cursor's line (CSI K): 0 cursor-to-end, 1 start-to-cursor, 2 the whole line.
    function EraseLine(mode) {
      // Mode 1 covers the line head.
      if (mode === 1) {
        // The head.
        EraseSpan(cursor.y, 0, cursor.x);
      }
      // Mode 2 covers the whole line.
      else if (mode === 2) {
        // The whole line.
        EraseSpan(cursor.y, 0, cols - 1);
      }
      // The default covers the tail.
      else {
        // The tail.
        EraseSpan(cursor.y, cursor.x, cols - 1);
      }
    }

    // Erase characters at the cursor (CSI X) without moving it.
    function EraseChars(count) {
      // Blank from the cursor through the count, clamped at the right edge.
      for (let x = cursor.x; x < Math.min(cols, cursor.x + Math.max(count, 1)); x += 1) {
        // Blank the cell.
        grid[cursor.y][x] = BlankCell();
      }
      // Mark the row.
      MarkRowDirty(cursor.y);
    }

    // Shift lines inside the scroll region: one line leaves at removeAt, a blank enters at insertAt
    // (the one shifter behind scrolling, insert and delete).
    function ShiftRegionLines(removeAt, insertAt, count) {
      // Clamp the count into the region's height (a junk count still shifts one line).
      const lines = Math.min(Math.max(count, 1), region.bottom - region.top + 1);
      // Shift once per line.
      for (let i = 0; i < lines; i += 1) {
        // The line that falls off.
        grid.splice(removeAt, 1);
        // The blank that enters.
        grid.splice(insertAt, 0, BlankRow(cols));
      }
      // Mark the whole region for the next paint.
      for (let y = region.top; y <= region.bottom; y += 1) {
        // Mark it.
        MarkRowDirty(y);
      }
    }

    // Insert blank lines at the cursor row (CSI L; the lines below shift down inside the region).
    function InsertLines(count) {
      // Outside the scroll region the sequence is a no-op.
      if (cursor.y < region.top || cursor.y > region.bottom) {
        // Ignore it.
        return;
      }
      // The region's bottom line falls off, a blank enters at the cursor.
      ShiftRegionLines(region.bottom, cursor.y, count);
    }

    // Delete lines at the cursor row (CSI M; the lines below shift up inside the region).
    function DeleteLines(count) {
      // Outside the scroll region the sequence is a no-op.
      if (cursor.y < region.top || cursor.y > region.bottom) {
        // Ignore it.
        return;
      }
      // The cursor line falls off, a blank enters at the region's bottom.
      ShiftRegionLines(cursor.y, region.bottom, count);
    }

    // Scroll the region up (CSI S; the top line falls off, a blank enters at the bottom).
    function ScrollUp(count) {
      // Shift.
      ShiftRegionLines(region.top, region.bottom, count);
    }

    // Scroll the region down (CSI T; the bottom line falls off, a blank enters at the top).
    function ScrollDown(count) {
      // Shift.
      ShiftRegionLines(region.bottom, region.top, count);
    }

    // Move down one line, scrolling the region when the cursor sits on its bottom edge.
    function LineFeed() {
      // The wrap flag dies on any vertical move.
      cursor.wrapPending = false;
      // The region bottom scrolls; anywhere else the cursor steps down (clamped at the screen bottom).
      if (cursor.y === region.bottom) {
        // Scroll one line.
        ShiftRegionLines(region.top, region.bottom, 1);
      }
      // Step down when a line remains.
      else if (cursor.y < rows - 1) {
        // Move.
        cursor.y += 1;
      }
    }

    // Move up one line, scrolling the region when the cursor sits on its top edge.
    function ReverseLineFeed() {
      // The wrap flag dies.
      cursor.wrapPending = false;
      // The region top scrolls; anywhere else the cursor steps up (clamped at the top).
      if (cursor.y === region.top) {
        // Scroll one line.
        ShiftRegionLines(region.bottom, region.top, 1);
      }
      // Step up when a line remains.
      else if (cursor.y > 0) {
        // Move.
        cursor.y -= 1;
      }
    }

    // Return the carriage to column zero.
    function CarriageReturn() {
      // Column zero.
      cursor.x = 0;
      // The wrap flag dies.
      cursor.wrapPending = false;
    }

    // Backspace one column (clamped at the left edge).
    function Backspace() {
      // Move left when possible.
      if (cursor.x > 0) {
        // Move.
        cursor.x -= 1;
      }
      // The wrap flag dies.
      cursor.wrapPending = false;
    }

    // Advance to the next tab stop (clamped at the right edge).
    function HorizontalTab() {
      // The next stop.
      const nextStop = cursor.x + (TabWidth - (cursor.x % TabWidth));
      // Clamp.
      cursor.x = Math.min(nextStop, cols - 1);
      // The wrap flag dies.
      cursor.wrapPending = false;
    }

    // Carriage return plus line feed (ESC E).
    function NextLine() {
      // Return.
      CarriageReturn();
      // Feed.
      LineFeed();
    }

    // Print one character at the cursor with the current pen.
    function PrintChar(ch) {
      // A pending wrap lands the next character at the start of the next line first.
      if (cursor.wrapPending) {
        // Clear the flag.
        cursor.wrapPending = false;
        // Column zero.
        cursor.x = 0;
        // Down one line (scrolling the region when the bottom edge is reached).
        LineFeed();
      }
      // Write the styled cell.
      grid[cursor.y][cursor.x] = { Char: ch, Fg: pen.Fg, Bg: pen.Bg, Bold: pen.Bold, Dim: pen.Dim, Inverse: pen.Inverse };
      // Mark the row.
      MarkRowDirty(cursor.y);
      // The last column arms the deferred wrap instead of moving past the edge.
      cursor.wrapPending = cursor.x >= cols - 1;
      // Advance when the wrap was not armed.
      if (!cursor.wrapPending) {
        // Move right.
        cursor.x += 1;
      }
    }

    // Enter the alternate screen buffer (full-screen programs draw here; 1049 also saves the cursor).
    function EnterAltScreen(savePosition) {
      // Save the cursor when the mode asks for it.
      if (savePosition) {
        // Save it.
        SaveCursor();
      }
      // Switch once (a redundant enter must not clobber the held main screen).
      if (!altActive) {
        // Hold the main screen aside.
        mainGrid = grid;
        // A fresh blank alternate grid.
        grid = BuildBlankGrid(cols, rows);
        // Mark it.
        altActive = true;
      }
      // The scroll region resets.
      region = { top: 0, bottom: rows - 1 };
      // Home the cursor.
      PlaceCursor(0, 0);
      // Repaint everything.
      MarkAllDirty();
    }

    // Leave the alternate screen buffer (the main screen comes back; 1049 also restores the cursor).
    function LeaveAltScreen(restorePosition) {
      // Bring the held main screen back when one exists.
      if (altActive && mainGrid) {
        // Restore it.
        grid = mainGrid;
        // Drop the reference.
        mainGrid = null;
        // Clear the flag.
        altActive = false;
      }
      // The scroll region resets.
      region = { top: 0, bottom: rows - 1 };
      // Restore the cursor when the mode asks for it.
      if (restorePosition) {
        // Restore it.
        RestoreCursor();
      }
      // Repaint everything.
      MarkAllDirty();
    }

    // Set the scrolling region (CSI r — one-based inclusive bounds; the cursor homes).
    function SetScrollRegion(top, bottom) {
      // Clamp the top into the screen.
      const safeTop = Math.max(1, top);
      // Clamp the bottom.
      const safeBottom = Math.min(rows, bottom);
      // A degenerate region is refused.
      if (safeBottom <= safeTop) {
        // Ignore it.
        return;
      }
      // Adopt the bounds (zero-based internally).
      region = { top: safeTop - 1, bottom: safeBottom - 1 };
      // The region change homes the cursor.
      PlaceCursor(0, 0);
    }

    // Apply one select-graphic-rendition sequence (CSI m) to the pen.
    function ApplySgr(rawParams) {
      // A bare CSI m is the reset.
      if (rawParams.length === 1 && rawParams[0] === "") {
        // Read it as zero.
        rawParams[0] = "0";
      }
      // Walk the codes.
      for (let i = 0; i < rawParams.length; i += 1) {
        // The code.
        const code = parseInt(rawParams[i], 10);
        // Junk slots are skipped.
        if (isNaN(code)) {
          // Next.
          continue;
        }
        // Zero resets the whole pen.
        if (code === 0) {
          // The default pen.
          pen = { Fg: null, Bg: null, Bold: false, Dim: false, Inverse: false };
        }
        // 22 turns bold and dim off together.
        else if (code === 22) {
          // Bold off.
          pen.Bold = false;
          // Dim off.
          pen.Dim = false;
        }
        // 39 returns the default foreground.
        else if (code === 39) {
          // Clear it.
          pen.Fg = null;
        }
        // 49 returns the default background.
        else if (code === 49) {
          // Clear it.
          pen.Bg = null;
        }
        // The simple flag codes come from the table (1 bold, 2 dim, 7 inverse, 27 inverse off).
        else if (SgrFlags[code]) {
          // Apply the flag.
          pen[SgrFlags[code][0]] = SgrFlags[code][1];
        }
        // The foreground palette codes (30-37 normal, 90-97 bright).
        else if ((code >= 30 && code <= 37) || (code >= 90 && code <= 97)) {
          // The palette index (the bright block sits eight slots up).
          pen.Fg = code >= 90 ? code - 82 : code - 30;
        }
        // The background palette codes (40-47 normal, 100-107 bright).
        else if ((code >= 40 && code <= 47) || (code >= 100 && code <= 107)) {
          // The palette index.
          pen.Bg = code >= 100 ? code - 92 : code - 40;
        }
        // The extended-color introducers (38 / 48) swallow their own parameters so the slots never misrender.
        else if (code === 38 || code === 48) {
          // The color-space slot.
          const kind = parseInt(rawParams[i + 1], 10);
          // The 256-color form swallows two slots, the truecolor form four.
          i += kind === 5 ? 2 : (kind === 2 ? 4 : 1);
        }
        // Every other code (italic, underline, blink) is consumed and ignored — the cell model has no such flag.
      }
    }

    // Apply the private-mode set/reset (CSI ? ... h / l).
    function ApplyPrivateModes(rawParams, enable) {
      // Walk the mode numbers.
      for (let i = 0; i < rawParams.length; i += 1) {
        // The mode.
        const mode = parseInt(rawParams[i], 10);
        // Junk slots are skipped.
        if (isNaN(mode)) {
          // Next.
          continue;
        }
        // Mode 25 shows and hides the cursor.
        if (mode === 25) {
          // Reflect it.
          cursor.visible = enable;
        }
        // The alternate-screen modes (1049 carries the cursor save/restore; 1047 and 47 are the older spellings).
        else if (mode === 1049 || mode === 1047 || mode === 47) {
          // Enter or leave.
          if (enable) {
            // Enter it.
            EnterAltScreen(mode === 1049);
          }
          // Leave it.
          else {
            // Leave.
            LeaveAltScreen(mode === 1049);
          }
        }
        // Every other private mode (bracketed paste, mouse reporting, focus events) is consumed and ignored.
      }
    }

    // Reset the screen to a blank state (every fresh session starts clean).
    function ResetScreen() {
      // Leave the alternate buffer without restoring it when one is active.
      if (altActive) {
        // Drop the held reference.
        mainGrid = null;
        // Clear the flag.
        altActive = false;
      }
      // A fresh blank grid.
      grid = BuildBlankGrid(cols, rows);
      // The cursor home and visible.
      cursor = { x: 0, y: 0, visible: true, wrapPending: false };
      // The default pen.
      pen = { Fg: null, Bg: null, Bold: false, Dim: false, Inverse: false };
      // The saved copies reset too.
      savedCursor = { x: 0, y: 0 };
      // The saved pen.
      savedPen = { Fg: null, Bg: null, Bold: false, Dim: false, Inverse: false };
      // The full-screen region.
      region = { top: 0, bottom: rows - 1 };
      // The parser parks.
      parser = { state: "ground", params: "" };
      // Repaint everything.
      MarkAllDirty();
    }

    // The SGR flag table: the code maps to the pen key and its value.
    const SgrFlags = { 1: ["Bold", true], 2: ["Dim", true], 7: ["Inverse", true], 27: ["Inverse", false] };

    // The ground-state control characters (the LF family shares one handler; BEL is absent and thus ignored).
    const ControlTable = { "\r": CarriageReturn, "\n": LineFeed, "\x0b": LineFeed, "\x0c": LineFeed, "\x08": Backspace, "\t": HorizontalTab };

    // The two-byte escape actions (the introducers switch the parser state instead).
    const EscapeActions = { "7": SaveCursor, "8": RestoreCursor, D: LineFeed, M: ReverseLineFeed, E: NextLine, c: ResetScreen };

    // The relative cursor moves: the final byte maps to its column and row step per unit.
    const CsiMoves = { A: [0, -1], B: [0, 1], C: [1, 0], D: [-1, 0] };

    // The one-parameter CSI actions: the final byte maps to its handler and default parameter.
    const CsiActions = {
      // Erase the display (J) and the line (K); the cursor-to-end mode is the default.
      J: [EraseDisplay, 0], K: [EraseLine, 0],
      // Insert lines (L), delete lines (M), erase characters (X), scroll up (S) and scroll down (T).
      L: [InsertLines, 1], M: [DeleteLines, 1], X: [EraseChars, 1], S: [ScrollUp, 1], T: [ScrollDown, 1]
    };

    // Dispatch one finished CSI sequence (the final byte plus the accumulated parameters).
    function DispatchCsi(finalByte) {
      // Whether a private-mode marker led the parameters.
      const isPrivate = parser.params.indexOf("?") === 0;
      // The parameter slots with the private markers stripped.
      const rawParams = parser.params.replace(/\?/g, "").split(";");

      // Read one parameter slot with a fallback for absent or junk slots.
      function Param(slot, fallback) {
        // The raw slot.
        const raw = rawParams[slot];
        // Absent or empty slots use the fallback.
        if (raw === undefined || raw === "") {
          // The fallback.
          return fallback;
        }
        // Parse defensively.
        const value = parseInt(raw, 10);
        // Junk uses the fallback too.
        return isNaN(value) ? fallback : value;
      }

      // The cursor position (CSI H and its alias f — one-based row, then column).
      if (finalByte === "H" || finalByte === "f") {
        // Place it.
        PlaceCursor(Param(1, 1) - 1, Param(0, 1) - 1);
        // Done.
        return;
      }
      // The relative cursor moves (CSI A up, B down, C right, D left).
      if (CsiMoves[finalByte]) {
        // The step pair.
        const pair = CsiMoves[finalByte];
        // Move by the parameter (one is the default).
        PlaceCursor(cursor.x + pair[0] * Param(0, 1), cursor.y + pair[1] * Param(0, 1));
        // Done.
        return;
      }
      // The column-absolute move (CSI G, one-based).
      if (finalByte === "G") {
        // Move.
        PlaceCursor(Param(0, 1) - 1, cursor.y);
        // Done.
        return;
      }
      // The row-absolute move (CSI d, one-based).
      if (finalByte === "d") {
        // Move.
        PlaceCursor(cursor.x, Param(0, 1) - 1);
        // Done.
        return;
      }
      // The one-parameter actions (erase, insert, delete, scroll).
      if (CsiActions[finalByte]) {
        // Run the handler with its default parameter.
        CsiActions[finalByte][0](Param(0, CsiActions[finalByte][1]));
        // Done.
        return;
      }
      // The SGR pen (a private variant is a request, not a pen change).
      if (finalByte === "m" && !isPrivate) {
        // Apply it.
        ApplySgr(rawParams);
        // Done.
        return;
      }
      // The scroll region (CSI r — one-based inclusive bounds).
      if (finalByte === "r" && !isPrivate) {
        // Set it.
        SetScrollRegion(Param(0, 1), Param(1, rows));
        // Done.
        return;
      }
      // Save the cursor (CSI s).
      if (finalByte === "s" && !isPrivate) {
        // Save it.
        SaveCursor();
        // Done.
        return;
      }
      // Restore the cursor (CSI u).
      if (finalByte === "u" && !isPrivate) {
        // Restore it.
        RestoreCursor();
        // Done.
        return;
      }
      // The private set/reset modes (CSI ? ... h / l).
      if ((finalByte === "h" || finalByte === "l") && isPrivate) {
        // Apply them.
        ApplyPrivateModes(rawParams, finalByte === "h");
        // Done.
        return;
      }
      // Every other final byte (device attributes, mouse encodings, mode requests) is consumed and
      // ignored — nothing renders as text and nothing throws.
    }

    // Handle the byte that follows ESC (the introducers switch states, the rest act or vanish).
    function HandleEscape(ch) {
      // A fresh ESC restarts the sequence.
      if (ch === "\x1b") {
        // Stay in the escape state.
        return;
      }
      // "[" opens a CSI and "]" an OSC, both with a clean accumulator.
      if (ch === "[" || ch === "]") {
        // The target state.
        parser.state = (ch === "[") ? "csi" : "osc";
        // Reset the parameter accumulator.
        parser.params = "";
        // Done.
        return;
      }
      // A charset designation swallows one more byte.
      if ("()*+#%".indexOf(ch) !== -1) {
        // Enter the swallow state.
        parser.state = "charset";
        // Done.
        return;
      }
      // Everything else lands back on the ground state.
      parser.state = "ground";
      // The known finals act; the unknown ones are consumed and ignored.
      if (EscapeActions[ch]) {
        // Run it.
        EscapeActions[ch]();
      }
    }

    // Feed raw program output through the parser (printables paint cells, escapes drive the model).
    function Feed(text) {
      // Walk the chunk one character at a time.
      for (let i = 0; i < text.length; i += 1) {
        // The character.
        const ch = text[i];
        // The character code.
        const code = text.charCodeAt(i);
        // The ground state handles the printables and the C0 controls.
        if (parser.state === "ground") {
          // The table's controls dispatch (BEL and friends are absent: ignored).
          if (ControlTable[ch]) {
            // Run it.
            ControlTable[ch]();
          }
          // ESC enters the sequence parser.
          else if (code === 0x1b) {
            // Switch.
            parser.state = "escape";
          }
          // Printables paint (DEL never prints).
          else if (code >= 0x20 && code !== 0x7f) {
            // Print it.
            PrintChar(ch);
          }
        }
        // The escape state consumes the byte after ESC.
        else if (parser.state === "escape") {
          // Handle it.
          HandleEscape(ch);
        }
        // The CSI state accumulates parameters until a final byte lands.
        else if (parser.state === "csi") {
          // Parameter bytes (the digits, ";" and the private markers) accumulate.
          if (code >= 0x30 && code <= 0x3f) {
            // Accumulate.
            parser.params += ch;
          }
          // The final byte dispatches.
          else if (code >= 0x40 && code <= 0x7e) {
            // Back to ground.
            parser.state = "ground";
            // Dispatch.
            DispatchCsi(ch);
          }
          // A fresh ESC restarts the sequence; anything else is consumed silently.
          else if (code === 0x1b) {
            // Restart.
            parser.state = "escape";
          }
        }
        // The OSC states consume the string until BEL or the ST terminator.
        else if (parser.state === "osc" || parser.state === "oscEscape") {
          // BEL ends the string; ESC backslash is the ST terminator.
          if (code === 0x07 || (parser.state === "oscEscape" && ch === "\\")) {
            // Done.
            parser.state = "ground";
          }
          // An ESC may open the ST terminator.
          else if (code === 0x1b) {
            // Watch the next byte.
            parser.state = "oscEscape";
          }
          // Every other byte is consumed silently (titles never render).
        }
        // The charset state swallows the one designator byte.
        else if (parser.state === "charset") {
          // Consume it.
          parser.state = "ground";
        }
      }
      // Repaint at most once per animation frame.
      SchedulePaint();
    }

    // Schedule at most one paint per animation frame (a burst of output coalesces into one paint).
    function SchedulePaint() {
      // A queued frame means the pending paint already covers this change.
      if (view.framePending) {
        // Done.
        return;
      }
      // Mark it.
      view.framePending = true;
      // Queue the coalesced paint.
      requestAnimationFrame(() => {
        // Clear the flag.
        view.framePending = false;
        // Paint.
        PaintNow();
      });
    }

    // Paint the dirty rows.
    function PaintNow() {
      // A moved cursor repaints the row it left and the row it landed on.
      if (view.painted.x !== cursor.x || view.painted.y !== cursor.y) {
        // The row the previous paint showed the cursor on.
        MarkRowDirty(view.painted.y);
        // The row the cursor sits on now.
        MarkRowDirty(cursor.y);
      }
      // A visibility flip repaints the cursor row too.
      if (view.painted.visible !== cursor.visible) {
        // Mark it.
        MarkRowDirty(cursor.y);
      }
      // Walk the rows.
      for (let y = 0; y < rows; y += 1) {
        // Skip the clean ones.
        if (!view.dirty[y]) {
          // Next.
          continue;
        }
        // Clear the flag before the render.
        view.dirty[y] = false;
        // Render the row.
        RenderRow(y);
      }
      // Remember what this paint showed.
      view.painted = { x: cursor.x, y: cursor.y, visible: cursor.visible };
    }

    // Render one row (a uniform default row paints as one text node; anything else builds style runs).
    function RenderRow(y) {
      // The row element.
      const rowEl = view.rowEls[y];
      // The row's cells.
      const cells = grid[y];
      // Whether the cursor cell sits on this row (a visible cursor renders as a block).
      const cursorRow = cursor.visible && y === cursor.y;
      // The row's text.
      let text = "";
      // Whether any cell carries a non-default style.
      let styled = cursorRow;
      // Probe the row in one pass.
      for (let x = 0; x < cols; x += 1) {
        // Accumulate the text.
        text += cells[x].Char;
        // Detect a styled cell.
        if (cells[x].Fg !== null || cells[x].Bg !== null || cells[x].Bold || cells[x].Dim || cells[x].Inverse) {
          // Remember it.
          styled = true;
        }
      }
      // The fast path: one text node carries the whole uniform row.
      if (!styled) {
        // Replace any previous runs wholesale.
        rowEl.textContent = text;
        // Done.
        return;
      }
      // The styled path: drop the previous content.
      rowEl.textContent = "";
      // Walk the row in runs of identical style.
      let start = 0;
      // The run walker.
      while (start < cols) {
        // The run's first cell.
        const firstCell = cells[start];
        // The run's effective inverse flag (the cursor cell renders inverted).
        const firstInverse = firstCell.Inverse || (cursorRow && start === cursor.x);
        // The run ends at the first style change.
        let end = start + 1;
        // Extend while the style holds.
        while (end < cols && cells[end].Fg === firstCell.Fg && cells[end].Bg === firstCell.Bg && cells[end].Bold === firstCell.Bold && cells[end].Dim === firstCell.Dim && (cells[end].Inverse || (cursorRow && end === cursor.x)) === firstInverse) {
          // Extend.
          end += 1;
        }
        // The run's text.
        const runText = cells.slice(start, end).map((oneCell) => oneCell.Char).join("");
        // A default-styled run paints as a bare text node.
        if (firstCell.Fg === null && firstCell.Bg === null && !firstCell.Bold && !firstCell.Dim && !firstInverse) {
          // Append it.
          rowEl.appendChild(document.createTextNode(runText));
        }
        // Everything else paints as a styled span.
        else {
          // The span.
          const span = document.createElement("span");
          // The effective foreground (inverse swaps the pair; the defaults fill the gaps).
          span.style.color = firstInverse ? (firstCell.Bg === null ? DefaultBg : Palette[firstCell.Bg]) : (firstCell.Fg === null ? DefaultFg : Palette[firstCell.Fg]);
          // The effective background (null keeps the host's own).
          const backColor = firstInverse ? (firstCell.Fg === null ? DefaultFg : Palette[firstCell.Fg]) : (firstCell.Bg === null ? null : Palette[firstCell.Bg]);
          // Set it only when it differs from the host's.
          if (backColor !== null) {
            // Set it.
            span.style.backgroundColor = backColor;
          }
          // Bold paints heavier.
          if (firstCell.Bold) {
            // Set it.
            span.style.fontWeight = "700";
          }
          // Dim paints fainter.
          if (firstCell.Dim) {
            // Set it.
            span.style.opacity = "0.55";
          }
          // The run's text.
          span.textContent = runText;
          // Append it.
          rowEl.appendChild(span);
        }
        // The next run.
        start = end;
      }
    }

    // Rebuild the row elements for the current geometry.
    function BuildRowElements() {
      // Drop the old row elements (the probe and any error banner stay).
      view.rowEls.forEach((rowEl) => rowEl.remove());
      // Reset the parallel array.
      view.rowEls = [];
      // One div per row.
      for (let y = 0; y < rows; y += 1) {
        // The row element.
        const rowEl = document.createElement("div");
        // Mark it (the stylesheet hook; the layout comes from the host's inline styles).
        rowEl.className = "TerminalRow";
        // Attach it to the host.
        hostElement.appendChild(rowEl);
        // Remember it.
        view.rowEls.push(rowEl);
      }
      // Fresh dirty flags, all set for the first paint.
      view.dirty = new Array(rows).fill(true);
    }

    // Measure the ten-character reference row once (the probe shares the host's font metrics, and
    // the font never changes after the build).
    function MeasureCell() {
      // Once only.
      if (cell.measured) {
        // Done.
        return;
      }
      // The probe's box (zero until the host is laid out and visible).
      const box = view.probe.getBoundingClientRect();
      // A real box latches the measurement.
      if (box.width > 0 && box.height > 0) {
        // The per-glyph width (ten reference glyphs).
        cell.width = box.width / 10;
        // The row height.
        cell.height = box.height;
        // Latch it.
        cell.measured = true;
      }
    }

    // Rebuild the grid at a new geometry, preserving the overlapping content region.
    function ResizeGrid(newCols, newRows) {
      // The buffers to rebuild: the active screen and, during an alternate-screen session, the held main screen.
      const buffers = altActive ? [grid, mainGrid] : [grid];
      // Walk them.
      for (let b = 0; b < buffers.length; b += 1) {
        // The rebuilt buffer.
        const rebuilt = [];
        // Walk the new rows.
        for (let y = 0; y < newRows; y += 1) {
          // The source row when the old grid has one.
          const sourceRow = (buffers[b] && y < rows) ? buffers[b][y] : null;
          // The rebuilt row.
          const row = [];
          // Walk the new columns.
          for (let x = 0; x < newCols; x += 1) {
            // Copy the old cell where it exists, blank elsewhere.
            row.push((sourceRow && x < cols) ? sourceRow[x] : BlankCell());
          }
          // Append it.
          rebuilt.push(row);
        }
        // Land the rebuilt buffer (the first slot is the active screen).
        if (b === 0) {
          // The active screen.
          grid = rebuilt;
        }
        // The held main screen.
        else {
          // The held screen.
          mainGrid = rebuilt;
        }
      }
      // Adopt the new geometry.
      cols = newCols;
      // The row count.
      rows = newRows;
      // The scroll region resets (the old bounds rarely survive a resize).
      region = { top: 0, bottom: rows - 1 };
      // Clamp the cursor into the new grid.
      PlaceCursor(cursor.x, cursor.y);
      // Rebuild the row elements.
      BuildRowElements();
      // Repaint everything.
      MarkAllDirty();
      // Schedule it.
      SchedulePaint();
    }

    // Recompute the geometry from the host's box and the measured cell (the ResizeObserver and the
    // controller's Resize share this path).
    function RecomputeSize() {
      // Measure the reference row when it has not been measured yet.
      MeasureCell();
      // A hidden host or a missing measurement has nothing to compute.
      if (!cell.measured || hostElement.clientWidth < 10 || hostElement.clientHeight < 10) {
        // Done.
        return;
      }
      // The new column count (whole cells, clamped into the guards).
      const newCols = ClampInt(hostElement.clientWidth / cell.width, Limits.MinCols, Limits.MaxCols);
      // The new row count.
      const newRows = ClampInt(hostElement.clientHeight / cell.height, Limits.MinRows, Limits.MaxRows);
      // An unchanged geometry is a no-op.
      if (newCols === cols && newRows === rows) {
        // Done.
        return;
      }
      // Rebuild the grid, preserving the overlap.
      ResizeGrid(newCols, newRows);
      // Forward the new geometry to a running node-pty session (the script tier cannot resize).
      if (running && tierIsPty && window.FloatamBridge && typeof window.FloatamBridge.TtyResize === "function") {
        // Fire and forget (a rejection is swallowed).
        window.FloatamBridge.TtyResize(cols, rows).catch(() => {});
      }
    }

    // Show the error banner inside the host (a refused session explains itself here).
    function ShowError(message) {
      // Create it on demand.
      if (!view.error) {
        // The banner.
        view.error = document.createElement("div");
        // Mark it.
        view.error.className = "TerminalError";
        // The look (inline so the host stays self-contained wherever it mounts).
        ApplyStyles(view.error, { position: "absolute", top: "8px", left: "8px", right: "8px", padding: "8px 10px", borderRadius: "8px", background: "rgba(205, 0, 0, 0.18)", border: "1px solid #cd0000", color: "#ff8080", fontFamily: FontStack, fontSize: "12px", lineHeight: "1.4", whiteSpace: "pre-wrap", pointerEvents: "none" });
        // Attach it above the rows.
        hostElement.appendChild(view.error);
      }
      // The honest text.
      view.error.textContent = message;
    }

    // Hide the error banner.
    function HideError() {
      // Drop it when present.
      if (view.error) {
        // Remove it from the DOM.
        view.error.remove();
        // Forget it.
        view.error = null;
      }
    }

    // Send raw input to the running session.
    function WriteToSession(text) {
      // Only a live session receives input.
      if (running && window.FloatamBridge && typeof window.FloatamBridge.TtyInput === "function") {
        // Forward it (a rejection is swallowed; the close push owns the state).
        window.FloatamBridge.TtyInput(text).catch(() => {});
      }
    }

    // Focus the terminal host (the keyboard wiring lives on the host).
    function FocusHost() {
      // Focus it.
      hostElement.focus();
    }

    // Report whether a session runs.
    function IsSessionRunning() {
      // The flag.
      return running;
    }

    // The bridge reported the session's end (the shared listener already dropped the dispatch).
    function HandleSessionClosed() {
      // Not running anymore.
      running = false;
      // The tier flag retires with the session.
      tierIsPty = false;
    }

    // Start an interactive session (the bridge owns the process; the emulator owns the pixels).
    async function StartSession(command, args, cwd) {
      // A running session owns the host until it is killed.
      if (running) {
        // Refuse the overlap.
        return;
      }
      // The bridge must expose the TTY channel.
      if (!window.FloatamBridge || typeof window.FloatamBridge.StartTtySession !== "function") {
        // The honest error inside the host.
        ShowError("The interactive terminal exists in the desktop app only.");
        // Not running.
        running = false;
        // Done.
        return;
      }
      // Make sure the one shared listener pair exists (a bridge that appeared late gets hooked here).
      HookTtyListeners();
      // Bump the module token: this session owns it from here on.
      sessionToken += 1;
      // The captured token (every stale push dies comparing against it).
      const token = sessionToken;
      // The chunks that arrive before the reply resolves (held so the tier note stays the first line).
      let earlyChunks = [];
      // This session's feed owns the shared dispatch.
      activeFeed = (chunk) => {
        // The token compare (a kill or a newer start invalidated this session).
        if (token !== sessionToken) {
          // Drop the stale chunk.
          return;
        }
        // The reply is still pending: hold the chunk.
        if (earlyChunks !== null) {
          // Hold it.
          earlyChunks.push(chunk);
          // Done.
          return;
        }
        // Feed the emulator.
        Feed(chunk);
      };
      // The close dispatch (the same token compare guards it).
      activeClosed = () => {
        // The compare.
        if (token === sessionToken) {
          // Retire the session.
          HandleSessionClosed();
        }
      };
      // Clear any stale error banner.
      HideError();
      // A fresh screen for the fresh session.
      ResetScreen();
      // The invoke's reply.
      let result = null;
      // Guard the invoke (a hung channel reads as a refusal, never a crash).
      try {
        // Ask for the session with the current geometry.
        result = await window.FloatamBridge.StartTtySession(command, args || [], cols, rows, cwd || ".");
      } catch (startError) {
        // The refusal shape.
        result = { Ok: false, Error: "The TTY session could not be started." };
      }
      // A stale reply no-ops (a kill or a newer start raced this one).
      if (token !== sessionToken) {
        // Drop it.
        return;
      }
      // The refusal path renders the error inside the host and reports not-running.
      if (!result || !result.Ok) {
        // The honest message.
        ShowError((result && result.Error) ? result.Error : "The TTY session could not be started.");
        // Not running.
        running = false;
        // The dispatch dies with the session.
        activeFeed = null;
        // The close handler too.
        activeClosed = null;
        // Done.
        return;
      }
      // The session is live.
      running = true;
      // The tier string (absent reads as the limited tier).
      const tier = (typeof result.Tier === "string") ? result.Tier : "";
      // Whether the session runs on the full node-pty tier (the tier name leads with it; the script
      // tier's advice text mentions node-pty too, so a leading match is the honest test).
      tierIsPty = tier.indexOf("node-pty") === 0;
      // The script(1) tier says so once, in gray (SGR 90), on the first line.
      if (!tierIsPty) {
        // The note.
        Feed("\x1b[90mnote: script(1) tier - resize is not forwarded\x1b[0m\r\n");
      }
      // Release the chunks that arrived before the reply (the note line stays the first line).
      const heldChunks = earlyChunks;
      // Stop holding new ones.
      earlyChunks = null;
      // Feed the held chunks in order.
      for (let i = 0; i < heldChunks.length; i += 1) {
        // Feed it.
        Feed(heldChunks[i]);
      }
      // The first paint.
      SchedulePaint();
    }

    // Kill the running session (the token invalidation is the unsubscribe: every push armed against
    // the old token drops in the compare from here on).
    function KillSession() {
      // Bump the module token.
      sessionToken += 1;
      // Drop the dispatch target.
      activeFeed = null;
      // The close handler too.
      activeClosed = null;
      // Not running anymore.
      running = false;
      // The tier flag resets.
      tierIsPty = false;
      // Ask the main process to end the child (fire and forget; a rejection is swallowed).
      if (window.FloatamBridge && typeof window.FloatamBridge.KillTtySession === "function") {
        // Kill it.
        window.FloatamBridge.KillTtySession().catch(() => {});
      }
    }

    // Guard the host element.
    if (!hostElement) {
      // Nothing to build on.
      return null;
    }

    // The terminal look (inline so the host stays self-contained wherever it mounts).
    ApplyStyles(hostElement, { fontFamily: FontStack, fontSize: fontSize + "px", lineHeight: "1.25", whiteSpace: "pre", background: DefaultBg, color: DefaultFg, overflow: "hidden", outline: "none", cursor: "text", position: "relative" });
    // Make the host focusable (the keyboard surface is the whole element).
    hostElement.setAttribute("tabindex", "0");
    // The application role tells assistive technology the keys are handled here.
    hostElement.setAttribute("role", "application");
    // The label.
    hostElement.setAttribute("aria-label", "Interactive terminal");

    // The measurement probe (a ten-character reference row in the host's own font, invisible).
    view.probe = document.createElement("div");
    // Mark it.
    view.probe.className = "TerminalProbe";
    // The probe's look (hidden and non-interactive; the font matches the rows).
    ApplyStyles(view.probe, { fontFamily: FontStack, fontSize: fontSize + "px", lineHeight: "1.25", whiteSpace: "pre", position: "absolute", top: "0", left: "0", visibility: "hidden", pointerEvents: "none" });
    // Ten reference glyphs.
    view.probe.textContent = "0000000000";
    // Hidden from assistive technology.
    view.probe.setAttribute("aria-hidden", "true");
    // Attach it inside the host (the same font context).
    hostElement.appendChild(view.probe);

    // The initial blank screen.
    ResetScreen();
    // The row elements for it.
    BuildRowElements();
    // The first paint.
    SchedulePaint();

    // Translate keydowns into terminal input (every handled key is consumed so the page never reacts).
    hostElement.addEventListener("keydown", (event) => {
      // The named-key translation from the table (Enter, the arrows, the tilde family).
      let out = Object.prototype.hasOwnProperty.call(KeyTranslations, event.key) ? KeyTranslations[event.key] : null;
      // Ctrl+A..Ctrl+Z send the matching control codes when no Alt or Meta rides along.
      if (out === null && event.ctrlKey && !event.altKey && !event.metaKey && event.key.length === 1) {
        // The normalized letter.
        const letter = event.key.toLowerCase();
        // Only the alphabet maps to control codes.
        if (letter >= "a" && letter <= "z") {
          // The control code (a maps to \x01 through z to \x1a).
          out = String.fromCharCode(letter.charCodeAt(0) - 96);
        }
      }
      // Printable characters type themselves (AltGr reports as ctrl+alt and still types).
      else if (out === null && event.key.length === 1 && !event.metaKey && (!event.ctrlKey || event.altKey)) {
        // The character itself.
        out = event.key;
      }
      // Handled keys never reach the page (no scrolling, no shortcuts).
      if (out !== null) {
        // Stop the browser default.
        event.preventDefault();
        // Send it to the session.
        WriteToSession(out);
      }
    });

    // Translate pastes into session input (the host has no editable surface of its own).
    hostElement.addEventListener("paste", (event) => {
      // The clipboard payload.
      const text = event.clipboardData ? event.clipboardData.getData("text") : "";
      // An empty paste is a no-op.
      if (!text) {
        // Done.
        return;
      }
      // Stop the default paste.
      event.preventDefault();
      // Send it.
      WriteToSession(text);
    });

    // Observe the host's box (the pane resizes, the window resizes, the drawer toggles).
    if (typeof ResizeObserver === "function") {
      // Watch the host and recompute the geometry on every box change.
      new ResizeObserver(() => RecomputeSize()).observe(hostElement);
    }

    // The controller the consumer drives.
    const controller = {
      // Start an interactive session (the command, its arguments and the working directory).
      Start: StartSession,
      // Send raw input to the running session.
      Write: WriteToSession,
      // Recompute the geometry from the host's box.
      Resize: RecomputeSize,
      // Focus the terminal host.
      Focus: FocusHost,
      // Kill the running session.
      Kill: KillSession,
      // Report whether a session runs.
      IsRunning: IsSessionRunning
    };

    // Hand the controller back.
    return controller;
  };

  // Attach the module to the global namespace.
  window.Floatam.Terminal = Terminal;
})();
