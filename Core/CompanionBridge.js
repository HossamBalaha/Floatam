// CompanionBridge.js — the non-Chromium file bridge (the Firefox / Safari in-place path).
// Contract: the File System Access API (real in-place writes) exists only on Chromium and Edge;
// Firefox and Safari users fall back to downloads. This module adds a THIRD tier: a lightweight
// local companion server the user runs on their own machine (scripts/companion-server.py — one
// file, Python standard library only, zero dependencies). The companion exposes ONE workspace
// folder through a token-guarded localhost API; this bridge connects to it and routes saves,
// reads, renames and deletes through it, so tools gain real in-place editing on every browser.
// Security posture: the server binds 127.0.0.1 only (never the network), every request carries
// a per-session token printed at startup, paths are resolved INSIDE the workspace root (a
// traversal attempt is refused), and nothing is ever sent anywhere else — the connection is
// loopback-only by construction.

// Wrap the module in an IIFE.
(function () {
  // The module object.
  const Companion = {};

  // The default companion endpoint (the port auto-increments on the server side when busy,
  // so the URL from the server's startup banner is what the user pastes).
  const DefaultEndpoint = "http://127.0.0.1:8790";

  // The connection state (held at module scope so every tool shares one session).
  let connected = false;
  // The endpoint URL text.
  let endpointUrl = "";
  // The session token.
  let sessionToken = "";
  // The workspace root name (from the handshake; display only).
  let workspaceRoot = "";

  // Report whether a companion session is connected right now.
  Companion.IsConnected = function () {
    // The flag.
    return connected;
  };

  // Report the connection details (the status row reads this).
  Companion.Status = function () {
    // The shape.
    return { Connected: connected, Endpoint: endpointUrl, Root: workspaceRoot };
  };

  // Build the request URL with the token riding the query string.
  function BuildUrl(route, params) {
    // The parameter parts.
    const parts = ["t=" + encodeURIComponent(sessionToken)];
    // Add the caller's parameters.
    Object.keys(params || {}).forEach((key) => {
      // Skip nulls.
      if (params[key] !== undefined && params[key] !== null) {
        // Add.
        parts.push(encodeURIComponent(key) + "=" + encodeURIComponent(params[key]));
      }
    });
    // The full URL.
    return endpointUrl.replace(/\/$/, "") + route + "?" + parts.join("&");
  }

  // Perform one fetch with the honest error mapping (refused connections mean the companion is
  // not running, which is a normal state the UI must present without stack traces).
  async function CompanionFetch(url, options) {
    // Guard the whole fetch.
    try {
      // The fetch.
      const response = await fetch(url, options);
      // The JSON body.
      const payload = await response.json().catch(() => ({}));
      // The HTTP-level failure.
      if (!response.ok) {
        // The honest error (the companion's message when present).
        throw new Error(payload.Error || ("The companion answered " + response.status));
      }
      // Hand the payload back.
      return payload;
    } catch (fetchError) {
      // A network refusal means the server is down or the token is wrong.
      if (fetchError instanceof TypeError) {
        // The honest phrasing.
        throw new Error("The companion server is not reachable at " + endpointUrl + " - start it with: python scripts/companion-server.py <folder>");
      }
      // Re-throw the carried error.
      throw fetchError;
    }
  }

  // Connect to a companion (the URL may carry the token as its query string, the way the
  // startup banner prints it: http://127.0.0.1:8790/?t=<token>).
  Companion.Connect = async function (urlText) {
    // The URL text (the default when blank).
    let rawUrl = (urlText || "").trim() || DefaultEndpoint;
    // The token from the pasted URL when present.
    let tokenFromUrl = "";
    // Parse it.
    try {
      // The URL object.
      const parsed = new URL(rawUrl);
      // The token parameter.
      tokenFromUrl = parsed.searchParams.get("t") || "";
      // Strip the query from the endpoint.
      parsed.search = "";
      // The clean endpoint.
      rawUrl = parsed.toString().replace(/\/$/, "");
    } catch (parseError) {
      // Keep the raw text (the fetch below reports the malformed URL).
    }
    // Ask for the token when the URL carried none (the settings dialog collects it).
    if (!tokenFromUrl) {
      // The prompt-free refusal (the UI passes the token inside the URL; a bare URL is a
      // misconfiguration the user should see clearly).
      throw new Error("The companion URL must carry its token (copy the full connection line the server printed)");
    }
    // Hold the endpoint.
    endpointUrl = rawUrl;
    // Hold the token.
    sessionToken = tokenFromUrl;
    // The handshake.
    const handshake = await CompanionFetch(BuildUrl("/handshake"), { method: "GET" });
    // The failure path (a wrong token answers 403 with this message).
    if (!handshake.Ok) {
      // Reset.
      connected = false;
      // The honest error.
      throw new Error(handshake.Error || "The companion refused the handshake");
    }
    // Adopt the state.
    connected = true;
    // The workspace name.
    workspaceRoot = handshake.Root || "workspace";
    // Hand the state back.
    return Companion.Status();
  };

  // Disconnect (the session simply drops; the server keeps running until the user stops it).
  Companion.Disconnect = function () {
    // Reset.
    connected = false;
    // Clear.
    endpointUrl = "";
    // Clear.
    sessionToken = "";
    // Clear.
    workspaceRoot = "";
  };

  // List the workspace files (a flat list of {Name, Size} entries).
  Companion.List = async function () {
    // Guard the connection.
    if (!connected) {
      // Refuse.
      throw new Error("The companion is not connected");
    }
    // The list call.
    const payload = await CompanionFetch(BuildUrl("/list"), { method: "GET" });
    // Hand the files back.
    return payload.Files || [];
  };

  // Read one workspace file as an ArrayBuffer.
  Companion.Read = async function (name) {
    // Guard the connection.
    if (!connected) {
      // Refuse.
      throw new Error("The companion is not connected");
    }
    // The read call (binary).
    const response = await fetch(BuildUrl("/read", { Name: name }));
    // The failure path.
    if (!response.ok) {
      // The honest error.
      const payload = await response.json().catch(() => ({}));
      // Throw.
      throw new Error(payload.Error || ("The companion answered " + response.status));
    }
    // The bytes.
    return await response.arrayBuffer();
  };

  // Write (or overwrite) one workspace file. Resolves {Saved, Name}.
  Companion.Write = async function (name, bytes) {
    // Guard the connection.
    if (!connected) {
      // Refuse.
      throw new Error("The companion is not connected");
    }
    // The write call.
    const payload = await CompanionFetch(BuildUrl("/write", { Name: name }), { method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: bytes });
    // The outcome.
    return { Saved: Boolean(payload.Ok), Name: payload.Name || name };
  };

  // Rename one workspace file.
  Companion.Rename = async function (fromName, toName) {
    // Guard the connection.
    if (!connected) {
      // Refuse.
      throw new Error("The companion is not connected");
    }
    // The rename call.
    return CompanionFetch(BuildUrl("/rename", { From: fromName, To: toName }), { method: "POST" });
  };

  // Delete one workspace file.
  Companion.Delete = async function (name) {
    // Guard the connection.
    if (!connected) {
      // Refuse.
      throw new Error("The companion is not connected");
    }
    // The delete call.
    return CompanionFetch(BuildUrl("/delete", { Name: name }), { method: "POST" });
  };

  // Pick files THROUGH the companion: the browser's <input> path is replaced by an in-page
  // picker over the workspace listing (Firefox and Safari gain a real file list with real
  // in-place writes behind it). Resolves [{Name, Size}] — the caller reads via Companion.Read.
  Companion.PickFiles = async function () {
    // Guard the connection.
    if (!connected) {
      // Refuse.
      throw new Error("The companion is not connected");
    }
    // The listing.
    const files = await Companion.List();
    // The picked names (resolved when the dialog settles).
    return new Promise((resolve) => {
      // The dialog host.
      const host = document.createElement("div");
      // Mark it.
      host.className = "CompanionPicker";
      // The dialog card.
      const card = document.createElement("div");
      // Mark it.
      card.className = "CompanionPickerCard";
      // The heading.
      const heading = document.createElement("h3");
      // The text.
      heading.textContent = "Pick files from " + workspaceRoot;
      // Attach it.
      card.appendChild(heading);
      // The note.
      const note = document.createElement("p");
      // The text.
      note.textContent = "The companion workspace serves these files. Picked files open through the loopback bridge and save back in place.";
      // Style it.
      note.style.fontSize = "12px";
      // Attach it.
      card.appendChild(note);
      // The list host.
      const listHost = document.createElement("div");
      // The geometry.
      listHost.style.maxHeight = "320px";
      listHost.style.overflowY = "auto";
      // Attach it.
      card.appendChild(listHost);
      // The empty state.
      if (files.length === 0) {
        // The empty text.
        const empty = document.createElement("p");
        // The text.
        empty.textContent = "The workspace folder is empty.";
        // Attach it.
        listHost.appendChild(empty);
      }
      // The chosen set.
      const chosen = new Set();
      // One row per file.
      files.forEach((fileEntry) => {
        // The label.
        const row = document.createElement("label");
        // The geometry.
        row.style.display = "flex";
        row.style.alignItems = "center";
        row.style.gap = "8px";
        row.style.padding = "4px 0";
        // The checkbox.
        const checkbox = document.createElement("input");
        // Configure it.
        checkbox.type = "checkbox";
        // The value.
        checkbox.value = fileEntry.Name;
        // Wire it.
        checkbox.addEventListener("change", () => {
          // Track.
          if (checkbox.checked) {
            // Add.
            chosen.add(fileEntry.Name);
          } else {
            // Remove.
            chosen.delete(fileEntry.Name);
          }
        });
        // Attach it.
        row.appendChild(checkbox);
        // The name text.
        const nameText = document.createElement("span");
        // The text.
        nameText.textContent = fileEntry.Name + " (" + window.Floatam.Utils.FormatBytes(fileEntry.Size) + ")";
        // Attach it.
        row.appendChild(nameText);
        // Attach the row.
        listHost.appendChild(row);
      });
      // The button row.
      const buttonRow = document.createElement("div");
      // The geometry.
      buttonRow.style.display = "flex";
      buttonRow.style.gap = "8px";
      buttonRow.style.justifyContent = "flex-end";
      buttonRow.style.marginTop = "12px";
      // The cancel button.
      const cancelButton = document.createElement("button");
      // Mark it.
      cancelButton.className = "MiniButton";
      // The type.
      cancelButton.type = "button";
      // The label.
      cancelButton.textContent = "Cancel";
      // Wire it.
      cancelButton.addEventListener("click", () => {
        // Close.
        host.remove();
        // Settle empty.
        resolve([]);
      });
      // Attach it.
      buttonRow.appendChild(cancelButton);
      // The open button.
      const openButton = document.createElement("button");
      // Mark it.
      openButton.className = "MiniButton";
      // The type.
      openButton.type = "button";
      // The label.
      openButton.textContent = "Open picked";
      // Wire it.
      openButton.addEventListener("click", () => {
        // The picked entries.
        const picked = files.filter((fileEntry) => chosen.has(fileEntry.Name));
        // Close.
        host.remove();
        // Settle.
        resolve(picked);
      });
      // Attach it.
      buttonRow.appendChild(openButton);
      // Attach the row.
      card.appendChild(buttonRow);
      // Attach the card.
      host.appendChild(card);
      // The overlay style (an inline modal shell; the stylesheet refines it when present).
      host.style.position = "fixed";
      host.style.inset = "0";
      host.style.background = "rgba(0,0,0,0.45)";
      host.style.display = "flex";
      host.style.alignItems = "center";
      host.style.justifyContent = "center";
      host.style.zIndex = "9000";
      // The card style.
      card.style.background = "var(--surface)";
      card.style.color = "var(--text)";
      card.style.borderRadius = "12px";
      card.style.padding = "18px";
      card.style.width = "min(560px, 92vw)";
      card.style.boxShadow = "0 18px 48px rgba(0,0,0,0.35)";
      // Attach the host.
      document.body.appendChild(host);
      // A click on the overlay closes (a cancel, not an error).
      host.addEventListener("click", (event) => {
        // Only the overlay itself.
        if (event.target === host) {
          // Close.
          host.remove();
          // Settle empty.
          resolve([]);
        }
      });
    });
  };

  // Expose the module.
  window.Floatam.Companion = Companion;
})();
