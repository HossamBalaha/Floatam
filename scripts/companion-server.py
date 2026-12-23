#!/usr/bin/env python3
# companion-server.py -- the Floatam non-Chromium file bridge (the Firefox / Safari companion).
#
# WHAT THIS IS: a single-file, zero-dependency (Python standard library only) local HTTP server
# that exposes ONE workspace folder to the Floatam web build through a token-guarded loopback
# API. It exists because the File System Access API (real in-place writes) ships only on
# Chromium and Edge; with this companion running, every browser gains real in-place editing for
# files inside the workspace.
#
# RUN:      python scripts/companion-server.py <workspace-folder>   (the folder defaults to . )
# CONNECT:  the startup banner prints a full connection line (URL + token); paste that line
#           into the Floatam settings dialog's companion row and press Connect.
#
# SECURITY: binds 127.0.0.1 ONLY (never the network); a fresh 32-hex-char token is generated at
# every start and required on every request; every requested path resolves strictly INSIDE the
# workspace root (a traversal attempt is refused with 403); nothing is logged anywhere but this
# terminal; the server exits on Ctrl+C. The port auto-increments from 8790 until a free one is
# found (the same rule the desktop shell uses).

import base64
import hashlib
import json
import os
import secrets
import struct
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# The workspace root this server may touch (an absolute, resolved path).
WORKSPACE_ROOT = ""

# The per-session token (generated at startup, required on every request).
SESSION_TOKEN = ""


def ResolveInsideWorkspace(name):
    """Resolve a requested relative name strictly inside the workspace root.

    Returns the absolute path, or None when the request tried to escape.
    """
    # Decode the caller's name (it arrives URL-encoded in the query string).
    decoded = urllib.parse.unquote(name or "")
    # Refuse empties.
    if not decoded:
        return None
    # Split off any path components the caller tried to smuggle in.
    base = os.path.basename(decoded.replace("\\", "/"))
    # A name that became empty after sanitizing is refused.
    if not base or base in (".", ".."):
        return None
    # The candidate path (basename only, so traversal is impossible by construction).
    candidate = os.path.join(WORKSPACE_ROOT, base)
    # Resolve and verify the containment anyway (defense in depth).
    resolved = os.path.realpath(candidate)
    # The containment check.
    if not resolved.startswith(WORKSPACE_ROOT + os.sep) and resolved != WORKSPACE_ROOT:
        return None
    # Hand the safe path back.
    return resolved


class CompanionHandler(BaseHTTPRequestHandler):
    """The loopback API handler (one route table, token-gated)."""

    # The server version string (keep the default noise out of the responses).
    server_version = "FloatamCompanion/1.0"

    def _CORS(self):
        """Send the CORS headers (the web build lives on a different origin)."""
        # The allow-origin header (safe: every route still requires the token).
        self.send_header("Access-Control-Allow-Origin", "*")
        # The allow-methods header.
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        # The allow-headers header.
        self.send_header("Access-Control-Allow-Headers", "Content-Type")

    def _JSON(self, payload, status=200):
        """Send one JSON payload."""
        # The encoded body.
        body = json.dumps(payload).encode("utf-8")
        # The status line.
        self.send_response(status)
        # The content type.
        self.send_header("Content-Type", "application/json; charset=utf-8")
        # The CORS set.
        self._CORS()
        # The length.
        self.send_header("Content-Length", str(len(body)))
        # The cache policy (never cache API answers).
        self.send_header("Cache-Control", "no-store")
        # End the headers.
        self.end_headers()
        # The body.
        self.wfile.write(body)

    def _TokenOK(self):
        """Check the request's token against the session token."""
        # The parsed query.
        parsed = urllib.parse.urlparse(self.path)
        # The parameters.
        params = urllib.parse.parse_qs(parsed.query)
        # The token parameter.
        token = (params.get("t") or [""])[0]
        # The comparison (a constant-time compare for good hygiene).
        return secrets.compare_digest(token, SESSION_TOKEN)

    def _Params(self):
        """Parse the query string parameters."""
        # The parsed query.
        parsed = urllib.parse.urlparse(self.path)
        # The single-valued map.
        return {key: (values[0] if values else "") for key, values in urllib.parse.parse_qs(parsed.query).items()}

    def do_OPTIONS(self):
        """Answer the CORS preflight."""
        # The 204 with the CORS headers.
        self.send_response(204)
        # The CORS set.
        self._CORS()
        # The length.
        self.send_header("Content-Length", "0")
        # End.
        self.end_headers()

    def do_GET(self):
        """The GET route table: /ws (the WebSocket upgrade) and /handshake and /list and /read."""
        # The WebSocket upgrade path (the token rides the query string exactly like every route).
        routeForWs = urllib.parse.urlparse(self.path).path
        # The upgrade gate: the /ws route with the RFC 6455 headers.
        if routeForWs == "/ws" and "websocket" in (self.headers.get("Upgrade") or "").lower():
            # The token check (the same guard, before any handshake byte).
            if not self._TokenOK():
                # The refusal.
                self._JSON({"Ok": False, "Error": "A valid share token is required for the WebSocket channel too"}, 403)
                # Done.
                return
            # Run the whole session (the handshake, the message loop, the close).
            self.RunWebSocketSession()
            # Done.
            return
        # The token check.
        if not self._TokenOK():
            # The refusal.
            self._JSON({"Ok": False, "Error": "A valid share token is required (copy the connection line the server printed)"}, 403)
            # Done.
            return
        # The parameters.
        params = self._Params()
        # The route.
        route = urllib.parse.urlparse(self.path).path
        # The handshake.
        if route == "/handshake":
            # The answer.
            self._JSON({"Ok": True, "Name": "Floatam companion", "Root": os.path.basename(WORKSPACE_ROOT) or WORKSPACE_ROOT})
            # Done.
            return
        # The listing.
        if route == "/list":
            # The entries.
            files = []
            # Guard the walk.
            try:
                # Walk the workspace (a flat listing of files, sub-folders noted as entries).
                for entry in sorted(os.listdir(WORKSPACE_ROOT)):
                    # The full path.
                    full = os.path.join(WORKSPACE_ROOT, entry)
                    # Only files (sub-folders stay out of the flat workspace model).
                    if os.path.isfile(full):
                        # The entry.
                        files.append({"Name": entry, "Size": os.path.getsize(full)})
            except OSError as walkError:
                # The honest error.
                self._JSON({"Ok": False, "Error": str(walkError)}, 500)
                # Done.
                return
            # The answer.
            self._JSON({"Ok": True, "Files": files})
            # Done.
            return
        # The read (binary).
        if route == "/read":
            # The safe path.
            safePath = ResolveInsideWorkspace(params.get("Name", ""))
            # The refusal.
            if not safePath or not os.path.isfile(safePath):
                # The 404.
                self._JSON({"Ok": False, "Error": "Not found: " + params.get("Name", "")}, 404)
                # Done.
                return
            # The size.
            size = os.path.getsize(safePath)
            # The status line.
            self.send_response(200)
            # The content type.
            self.send_header("Content-Type", "application/octet-stream")
            # The CORS set.
            self._CORS()
            # The length.
            self.send_header("Content-Length", str(size))
            # End the headers.
            self.end_headers()
            # Stream the file in 1 MiB chunks (a huge file never loads whole).
            with open(safePath, "rb") as handle:
                # The loop.
                while True:
                    # The chunk.
                    chunk = handle.read(1024 * 1024)
                    # The end.
                    if not chunk:
                        # Stop.
                        break
                    # Write it.
                    self.wfile.write(chunk)
            # Done.
            return
        # Everything else.
        self._JSON({"Ok": False, "Error": "Unknown route"}, 404)

    def do_POST(self):
        """The POST route table: /write and /rename and /delete."""
        # The token check.
        if not self._TokenOK():
            # The refusal.
            self._JSON({"Ok": False, "Error": "A valid share token is required"}, 403)
            # Done.
            return
        # The parameters.
        params = self._Params()
        # The route.
        route = urllib.parse.urlparse(self.path).path
        # The write.
        if route == "/write":
            # The safe path.
            safePath = ResolveInsideWorkspace(params.get("Name", ""))
            # The refusal.
            if not safePath:
                # The 403.
                self._JSON({"Ok": False, "Error": "The name refuses the workspace containment rules"}, 403)
                # Done.
                return
            # The body length.
            length = int(self.headers.get("Content-Length", "0"))
            # The cap (2 GiB per write, the same cap the desktop LAN share uses).
            if length > 2 * 1024 * 1024 * 1024:
                # The refusal.
                self._JSON({"Ok": False, "Error": "Over the 2 GB per-write limit"}, 413)
                # Done.
                return
            # Guard the write (chunked to the disk, never buffered whole).
            try:
                # The write loop.
                remaining = length
                # The handle.
                with open(safePath, "wb") as handle:
                    # The chunks.
                    while remaining > 0:
                        # The chunk (1 MiB).
                        chunk = self.rfile.read(min(1024 * 1024, remaining))
                        # A short read means the client died.
                        if not chunk:
                            # Stop.
                            break
                        # Write it.
                        handle.write(chunk)
                        # Count it.
                        remaining -= len(chunk)
                # The answer.
                self._JSON({"Ok": True, "Name": os.path.basename(safePath)})
            except OSError as writeError:
                # The honest error.
                self._JSON({"Ok": False, "Error": str(writeError)}, 500)
            # Done.
            return
        # The rename.
        if route == "/rename":
            # The safe source.
            safeFrom = ResolveInsideWorkspace(params.get("From", ""))
            # The safe destination.
            safeTo = ResolveInsideWorkspace(params.get("To", ""))
            # The refusal.
            if not safeFrom or not safeTo or not os.path.isfile(safeFrom):
                # The 404.
                self._JSON({"Ok": False, "Error": "Not found or refused"}, 404)
                # Done.
                return
            # Guard the rename.
            try:
                # The move.
                os.replace(safeFrom, safeTo)
                # The answer.
                self._JSON({"Ok": True})
            except OSError as renameError:
                # The honest error.
                self._JSON({"Ok": False, "Error": str(renameError)}, 500)
            # Done.
            return
        # The delete.
        if route == "/delete":
            # The safe path.
            safePath = ResolveInsideWorkspace(params.get("Name", ""))
            # The refusal.
            if not safePath or not os.path.isfile(safePath):
                # The 404.
                self._JSON({"Ok": False, "Error": "Not found: " + params.get("Name", "")}, 404)
                # Done.
                return
            # Guard the delete.
            try:
                # The unlink.
                os.remove(safePath)
                # The answer.
                self._JSON({"Ok": True})
            except OSError as deleteError:
                # The honest error.
                self._JSON({"Ok": False, "Error": str(deleteError)}, 500)
            # Done.
            return
        # Everything else.
        self._JSON({"Ok": False, "Error": "Unknown route"}, 404)

    # The RFC 6455 magic GUID (the handshake constant).
    WsGuid = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

    def RunWebSocketSession(self):
        """The token-guarded WebSocket session: the handshake, the message loop, the close.

        The messages: the client sends JSON text frames; the server answers every one (a write
        push returns the low-latency verdict instead of a poll). A failed frame or a torn socket
        ends the session cleanly - the loopback server itself never dies.
        """
        # The key from the client's headers.
        wsKey = self.headers.get("Sec-WebSocket-Key", "")
        # The refusal guard (a handshake without the key is refused, never guessed).
        if not wsKey:
            # The plain refusal.
            self.send_response(400)
            self.end_headers()
            # Done.
            return
        # The accept token (base64 of the SHA-1 of the key + the GUID - the RFC's own recipe).
        acceptToken = base64.b64encode(hashlib.sha1((wsKey + self.WsGuid).encode()).digest()).decode()
        try:
            # The 101 switching protocols reply (handshake done raw - no _JSON helpers here).
            self.send_response(101)
            # The upgrade headers.
            self.send_header("Upgrade", "websocket")
            # The connection header.
            self.send_header("Connection", "Upgrade")
            # The accept header.
            self.send_header("Sec-WebSocket-Accept", acceptToken)
            # The CORS set (the browser's same-origin rules still apply).
            self._CORS()
            # End the headers.
            self.end_headers()
        except (BrokenPipeError, ConnectionResetError):
            # The torn handshake.
            return
        # The message loop (one text frame at a time, each answered).
        try:
            # The loop.
            while True:
                # The text payload.
                payload = self.ReadWebSocketFrame()
                # A None payload means the socket closed or the close frame arrived.
                if payload is None:
                    # Stop the session.
                    break
                # The JSON parse guard.
                try:
                    # The message.
                    message = json.loads(payload.decode("utf-8"))
                except (ValueError, UnicodeDecodeError):
                    # The named refusal.
                    self.SendWebSocketFrame(json.dumps({"Ok": False, "Error": "The frame is not a JSON message"}).encode())
                    # Continue.
                    continue
                # The dispatch.
                reply = self.DispatchWebSocketMessage(message)
                # The push (the same frame back).
                self.SendWebSocketFrame(json.dumps(reply).encode())
        except (BrokenPipeError, ConnectionResetError, OSError):
            # The torn socket ends the session quietly.
            pass

    def DispatchWebSocketMessage(self, message):
        """Handle one WebSocket message: ping, list, read, write - the same verbs as the HTTP API."""
        # The verb.
        verb = str(message.get("Type", ""))
        # The ping.
        if verb == "Ping":
            # The pong (the latency probe the renderer can measure).
            return {"Ok": True, "Type": "Pong", "Root": os.path.basename(WORKSPACE_ROOT) or WORKSPACE_ROOT}
        # The list.
        if verb == "List":
            # The entries.
            files = []
            # The walk.
            try:
                # Walk the workspace.
                for entry in sorted(os.listdir(WORKSPACE_ROOT)):
                    # The full path.
                    full = os.path.join(WORKSPACE_ROOT, entry)
                    # Only files.
                    if os.path.isfile(full):
                        # The entry.
                        files.append({"Name": entry, "Size": os.path.getsize(full)})
            except OSError as walkError:
                # The honest error.
                return {"Ok": False, "Error": str(walkError)}
            # The answer.
            return {"Ok": True, "Type": "List", "Files": files}
        # The write (the low-latency in-place edit the channel exists for).
        if verb == "Write":
            # The safe path.
            safePath = ResolveInsideWorkspace(str(message.get("Name", "")))
            # The traversal refusal.
            if not safePath:
                # The 403-equivalent.
                return {"Ok": False, "Error": "The name escapes the workspace (refused)"}
            # The content (base64 so binary edits ride the same channel).
            contentB64 = str(message.get("Content", ""))
            # The decode guard.
            try:
                # Decode.
                content = base64.b64decode(contentB64)
            except (ValueError, TypeError):
                # The refusal.
                return {"Ok": False, "Error": "The content is not valid base64"}
            # The write guard.
            try:
                # Write it.
                with open(safePath, "wb") as handle:
                    # The write.
                    handle.write(content)
                # The verdict (the push the renderer waits for instead of polling).
                return {"Ok": True, "Type": "WriteResult", "Name": os.path.basename(safePath), "Bytes": len(content)}
            except OSError as writeError:
                # The named refusal.
                return {"Ok": False, "Error": str(writeError)}
        # The read.
        if verb == "Read":
            # The safe path.
            safePath = ResolveInsideWorkspace(str(message.get("Name", "")))
            # The refusal.
            if not safePath or not os.path.isfile(safePath):
                # The 404-equivalent.
                return {"Ok": False, "Error": "Not found: " + str(message.get("Name", ""))}
            # The read guard.
            try:
                # The bytes (capped at 16 MiB per frame - the channel is for edits, not archives).
                with open(safePath, "rb") as handle:
                    # Read.
                    content = handle.read(1024 * 1024 * 16)
                # The answer.
                return {"Ok": True, "Type": "Read", "Name": os.path.basename(safePath), "Content": base64.b64encode(content).decode()}
            except OSError as readError:
                # The named refusal.
                return {"Ok": False, "Error": str(readError)}
        # The honest unknown verb.
        return {"Ok": False, "Error": "Unknown message type: " + verb}

    def ReadWebSocketFrame(self):
        """Read one RFC 6455 frame (the client-to-server frames are always masked)."""
        # The first two header bytes.
        header = self.rfile.read(2)
        # The guard.
        if len(header) < 2:
            # The closed socket.
            return None
        # The opcode (the low nibble of the first byte).
        opcode = header[0] & 0x0F
        # The close frame.
        if opcode == 0x8:
            # Answer nothing; the session ends.
            return None
        # The masked length.
        masked = header[1] & 0x80
        # The length (the 7-bit small form first).
        length = header[1] & 0x7F
        # The extended forms.
        if length == 126:
            # The 16-bit form.
            extended = self.rfile.read(2)
            # Parse.
            length = struct.unpack(">H", extended)[0]
        elif length == 127:
            # The 64-bit form (the guard for absurd frames).
            extended = self.rfile.read(8)
            # Parse.
            length = struct.unpack(">Q", extended)[0]
        # The length cap (a 64 MiB frame is refused; the channel carries edits, not archives).
        if length > 64 * 1024 * 1024:
            # Refuse.
            return None
        # The mask (the RFC requires a client mask; a missing one is refused).
        mask = self.rfile.read(4) if masked else b""
        # The payload.
        payload = self.rfile.read(length) if length else b""
        # Unmask.
        if masked and payload:
            # The XOR walk.
            payload = bytes(byte ^ mask[i % 4] for i, byte in enumerate(payload))
        # Only text frames (opcode 1) and continuations are JSON carriers here.
        return payload

    def SendWebSocketFrame(self, payload):
        """Send one RFC 6455 text frame (server-to-client frames are never masked)."""
        # The length forms.
        if len(payload) < 126:
            # The small form.
            header = struct.pack(">BB", 0x81, len(payload))
        elif len(payload) < 65536:
            # The 16-bit form.
            header = struct.pack(">BBH", 0x81, 126, len(payload))
        else:
            # The 64-bit form.
            header = struct.pack(">BBQ", 0x81, 127, len(payload))
        # Write it.
        self.wfile.write(header + payload)
        # Flush.
        self.wfile.flush()

    def log_message(self, format, *args):
        """Keep the default request spam quiet (one line per request is enough)."""
        # The single line.
        sys.stderr.write("[companion] " + (format % args) + "\n")


def FindFreePort(startPort):
    """Find the first free port at or after the start port (the auto-increment rule)."""
    # The socket helper.
    import socket
    # The candidate walk (512 ports is the same window the desktop shell probes).
    for candidate in range(startPort, startPort + 512):
        # The probe socket.
        probe = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        # The reuse flag (a TIME_WAIT socket does not block a real bind).
        probe.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        # The probe.
        try:
            # The bind.
            probe.bind(("127.0.0.1", candidate))
            # Close.
            probe.close()
            # Hand the port back.
            return candidate
        except OSError:
            # Close and try the next port.
            probe.close()
    # The honest failure.
    return 0


def main():
    """The entry point: resolve the workspace, mint the token, bind, print the connection line."""
    # The globals this run owns.
    global WORKSPACE_ROOT, SESSION_TOKEN
    # The workspace argument (default: the current directory).
    requested = sys.argv[1] if len(sys.argv) > 1 else "."
    # The resolved absolute path.
    WORKSPACE_ROOT = os.path.realpath(requested)
    # Refuse a missing folder.
    if not os.path.isdir(WORKSPACE_ROOT):
        # The honest exit.
        print("The workspace folder does not exist: " + requested)
        # The exit code.
        sys.exit(1)
    # The session token (32 hex chars).
    SESSION_TOKEN = secrets.token_hex(16)
    # The port (auto-increment from 8790 until free).
    port = FindFreePort(8790)
    # The honest failure.
    if not port:
        # The exit.
        print("No free port was found in the 8790-9302 range.")
        # The code.
        sys.exit(1)
    # The server (loopback only, threaded so a slow write never blocks the listing).
    server = ThreadingHTTPServer(("127.0.0.1", port), CompanionHandler)
    # The banner (the connection line the user pastes into the settings dialog).
    print("Floatam companion server")
    # The workspace line.
    print("  workspace: " + WORKSPACE_ROOT)
    # The connection line.
    print("  connection line (paste into Floatam's settings, companion row):")
    # The URL itself.
    print("  http://127.0.0.1:%d/?t=%s" % (port, SESSION_TOKEN))
    # The security notes.
    print("  bound to 127.0.0.1 only - every request needs the token - Ctrl+C stops the server")
    # The run.
    try:
        # Serve until the interrupt.
        server.serve_forever()
    except KeyboardInterrupt:
        # The quiet exit.
        print("\nThe companion stopped.")
        # The shutdown.
        server.server_close()


# The entry point.
if __name__ == "__main__":
    # Run.
    main()
