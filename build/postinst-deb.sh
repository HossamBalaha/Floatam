#!/bin/sh
# postinst-deb.sh — the Debian package post-install script for Floatam.
# Registers the deep-link protocol and the desktop entry at INSTALL time (runtime registration alone
# leaves file managers and xdg-open without an association until the app has run once).

set -e

# The desktop file the packaged app ships.
DESKTOP_FILE="/usr/share/applications/floatam.desktop"

# Register the URL handler only when the desktop file exists.
if [ -f "$DESKTOP_FILE" ]; then
  # Add the protocol to the desktop entry when it is missing.
  if ! grep -q "MimeType=x-scheme-handler/floatam;" "$DESKTOP_FILE"; then
    # Append the MimeType line.
    echo "MimeType=x-scheme-handler/floatam;" >> "$DESKTOP_FILE"
  fi
  # Update the desktop database so file managers pick it up.
  update-desktop-database /usr/share/applications || true
  # Set the default handler for the scheme.
  xdg-mime default floatam.desktop x-scheme-handler/floatam || true
fi

# Exit cleanly.
exit 0
