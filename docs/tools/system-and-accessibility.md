# System & Accessibility Lab

:::{admonition} TL;DR
:class: tip
7 system tools in one window: the **Clipboard History Manager** (the session's last 50 entries in main-process memory only), the **Session State Exporter / Importer** (the whole shell state in one JSON), the **Custom Theme Builder** (live token tweaks exported as a versioned JSON theme file), the **Screenshot Annotator** (the screen frozen through the bridge, then rectangles / arrows / redactions in-app), the **Accessibility Contrast Simulator** (WCAG AA/AAA grading plus the four color-vision-deficiency matrices), the **Local Error Dashboard** (anonymized error codes aggregated locally) and the **Localhost Tunneling Helper** (the exact cloudflared commands).
:::

## The tools

| Tool | What it does | Notes |
| --- | --- | --- |
| **Clipboard History Manager** | Captures the clipboard on demand and keeps the last 50 entries | The ring lives in the desktop shell's main-process memory — never a disk write, dead when the app quits; the web build states the boundary and points at the OS's own clipboard history |
| **Session State Exporter / Importer** | Exports the shell state (open windows with geometry, the settings, the counters) into one JSON; restores it | A foreign JSON is refused by the Product guard; the restore applies storage keys and names what it did (windows are listed, storage restored) |
| **Custom Theme Builder** | Tweaks a copy of any registry theme (accent, canvas, text, border) with a live preview card | "Preview Live on the App" applies the tokens until reload; the export is a versioned JSON theme file (ThemeFormat 1) for sharing |
| **Screenshot Annotator** | Freezes the whole screen through the desktop bridge (optional countdown, shell hidden), then edits in-app | Rectangle / arrow / redaction drawing with a dashed preview; Ctrl+Z undo; the PNG save; the web build states the boundary |
| **Accessibility Contrast Simulator** | Grades any color pair for WCAG 2.1 AA (4.5:1), large-text AA (3:1) and AAA (7:1) | The pair is also rendered through the protanopia / deuteranopia / tritanopia / achromatopsia matrices, each with its simulated ratio |
| **Local Error Dashboard** | Aggregates the session's error codes locally | Window errors and unhandled rejections count as anonymized codes (the message's first word + the file — never values, never messages); the counts die with the page |
| **Localhost Tunneling Helper** | Prints the exact cloudflared commands for a temporary public URL | The quick tunnel (no account) and the named tunnel (your account); the honest limits — the URL is temporary and public, and the tool never installs or executes anything itself |

## The contrast grading flow

```{mermaid}
flowchart LR
  F[Foreground hex] --> L[sRGB linearization]
  B[Background hex] --> L
  L --> U[Relative luminance]
  U --> R[Contrast ratio]
  R --> A{4.5:1?}
  A -- pass --> AA[AA normal text PASS]
  A -- fail --> F1[AA FAIL]
  R --> T{7:1?}
  T -- pass --> AAAA[AAA PASS]
  F[Foreground hex] --> S[The 4 CVD matrices]
  B[Background hex] --> S
  S --> SR[The simulated ratios<br/>protan / deutan / tritan / achroma]
```

## The honest limits

The clipboard ring and the screenshot capture need the desktop shell — a web page cannot
poll the clipboard or capture the screen, and the tools say so instead of failing silently.
The session exporter restores storage; it deliberately does not reopen windows (a window
needs its app's build step, and the report says which apps to reopen). The theme builder's
live preview touches four tokens; a full theme file (with every token) ships through the
export. The CVD matrices are the standard linear approximations — they state the trend, not
an exact per-observer prediction. The error dashboard is local by construction: the hook
never reads values, never stores messages, never touches the network — the no-telemetry
guarantee holds verbatim.
