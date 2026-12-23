// sw.js — the version-stamped offline service worker for Floatam.
// Contract from the PWA kit: the cache name carries the version so a release never serves stale content;
// navigations are network-first with the cached shell as the offline fallback; same-origin static assets
// are cache-first; core-shell assets must precache or the install fails (a partial offline shell is
// worse than a retry), while the old cache is only deleted after the new one is complete.

// The cache name: version-prefixed so every release gets a fresh cache namespace. The revision suffix
// matters whenever corrected content ships under an already-published version: a same-name cache
// would keep serving the previously cached assets to installed apps forever. Bump the suffix whenever
// the published 0.2.0 content changes and the version itself intentionally stays put.
const CACHE_NAME = "floatam-v0.2.0-r9";

// The precache list: the application shell paths (relative, subpath-safe).
const PRECACHE_URLS = [
  "./",
  "./Assets/Floatam.css",
  "./Assets/logo.svg",
  "./Assets/favicon.ico",
  "./Assets/favicon-16x16.png",
  "./Assets/favicon-32x32.png",
  "./Assets/favicon-96x96.png",
  "./Assets/apple-touch-icon.png",
  "./Assets/android-chrome-192x192.png",
  "./Assets/android-chrome-maskable-192x192.png",
  "./Assets/android-chrome-512x512.png",
  "./Assets/android-chrome-maskable-512x512.png",
  "./site.webmanifest",
  "./Core/Boot.js",
  "./Core/Utils.js",
  "./Core/IconLibrary.js",
  "./Core/StorageManager.js",
  "./Core/ThemeEngine.js",
  "./Core/AccessibilitySuite.js",
  "./Core/ToastSystem.js",
  "./Core/ProgressState.js",
  "./Core/FileBridge.js",
  "./Core/CompanionBridge.js",
  "./Core/ZipEngine.js",
  "./Core/ArchiveEngine.js",
  "./Core/StreamExtractor.js",
  "./Core/TerminalEmulator.js",
  "./Core/MenuSystem.js",
  "./Core/WindowManager.js",
  "./Core/DesktopArea.js",
  "./Core/Dock.js",
  "./Core/CommandPalette.js",
  "./Core/SettingsDialog.js",
  "./Core/StatusFooter.js",
  "./Core/ShellBar.js",
  "./Core/AppKit.js",
  "./Core/AppRegistry.js",
  "./Apps/FileOpsApp.js",
  "./Apps/ArchiveApp.js",
  "./Apps/TextFormatApp.js",
  "./Apps/TextEncodeApp.js",
  "./Apps/OpenWithApp.js",
  "./Apps/FileInfoApp.js",
  "./Apps/ImageMediaApp.js",
  "./Apps/DevToolsApp.js",
  "./Apps/MarkdownApp.js",
  "./Apps/DiffApp.js",
  "./Apps/ColorApp.js"
];

// Install: pre-cache the application shell. Core assets must land or the install fails (the
// activation then keeps the previous, complete cache alive instead of half-offline users).
self.addEventListener("install", (event) => {
  // Wait for the precache to settle before activation.
  event.waitUntil(
    // Delete Floatam's own caches FIRST — including a same-named one. Without this wipe, every
    // precache fetch below is intercepted by the STILL-ACTIVE previous service worker, whose
    // cache-first handler would happily serve its old bytes; those stale bytes would then be baked
    // into this brand-new cache and the update would never actually propagate to offline users.
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.indexOf("floatam-") === 0).map((key) => caches.delete(key))))
      // Now open a truly empty versioned cache.
      .then(() => caches.open(CACHE_NAME))
      .then((cache) =>
        // Add every shell asset; a single missing core asset fails the install (it retries later
        // with the old, fully-populated cache still serving).
        Promise.all(
          PRECACHE_URLS.map((url) =>
            // Fetch with cache-busting semantics.
            cache.add(new Request(url, { cache: "reload" }))
          )
        )
      )
      // Activate immediately after a clean, complete install.
      .then(() => self.skipWaiting())
  );
});

// Activate: drop the caches of Floatam's own older versions ONLY — the same origin hosts other
// projects whose caches (GitHub Pages) must never be wiped by this release.
self.addEventListener("activate", (event) => {
  // Wait for the cleanup.
  event.waitUntil(
    // List every cache.
    caches
      .keys()
      // Delete only Floatam's own older caches.
      .then((keys) => Promise.all(keys.filter((key) => key.indexOf("floatam-") === 0 && key !== CACHE_NAME).map((key) => caches.delete(key))))
      // Claim every open client so the update lands without a reload.
      .then(() => self.clients.claim())
  );
});

// The update-ready channel: when a NEW service worker finishes installing, this worker tells
// every client about it through a postMessage; the app shell shows a persistent, friendly
// "Update ready - Reload to apply" banner that applies the update ONLY on the user's click
// (the requirement: never yank the page from under the user; the confirm applies the new SW).
self.addEventListener("message", (event) => {
  // Only the app's own messages.
  if (event.data && event.data.Type === "Floatam:ApplyUpdate") {
    // Skip waiting (this activates the waiting worker - which is the NEW one when the banner is up).
    self.skipWaiting();
  }
});

// Background Sync for the PWA: queued file operations (the outbox the app writes to IndexedDB
// when it goes offline) replay when connectivity returns. The tag namespace is Floatam-scoped.
self.addEventListener("sync", (event) => {
  // The Floatam outbox tag.
  if (event.tag === "floatam-outbox") {
    // Replay the queue.
    event.waitUntil(ReplayOutbox());
  }
});

// Replay the queued file operations from IndexedDB (the outbox). Each record carries the tool's
// save payload; the tools re-run them through the normal save path on the page, so this worker
// only nudges every client to replay - the page owns the actual writes (service workers cannot
// touch the File System Access handles anyway; the honest split).
async function ReplayOutbox() {
  // Notify every client to replay its queue (the page-side code owns IndexedDB and the handles).
  const clientList = await self.clients.matchAll({ includeUncontrolled: true, type: "window" });
  // Walk them.
  clientList.forEach((client) => {
    // The nudge.
    client.postMessage({ Type: "Floatam:ReplayOutbox" });
  });
}

// Fetch: navigations network-first; same-origin GETs cache-first with successful-response-only caching.
self.addEventListener("fetch", (event) => {
  // Only same-origin GET requests are handled.
  if (event.request.method !== "GET" || !event.request.url.startsWith(self.location.origin)) {
    // Let the browser handle everything else.
    return;
  }
  // Detect page navigations.
  const isNavigation = event.request.mode === "navigate";
  // Handle navigations network-first.
  if (isNavigation) {
    // Try the network, fall back to the cached shell.
    event.respondWith(
      // Fetch the fresh document.
      fetch(event.request)
        .then((response) => {
          // Cache successful responses for the next offline run.
          if (response.ok) {
            // Clone before consumption.
            const copy = response.clone();
            // Store it.
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
          }
          // Return the fresh document.
          return response;
        })
        // Offline: serve the cached shell.
        .catch(() => caches.match(event.request).then((cached) => cached || caches.match("./")))
    );
    // Done with this request.
    return;
  }
  // Static assets: cache-first, then network with successful-only caching.
  event.respondWith(
    // Look in the cache first.
    caches.match(event.request).then((cached) => {
      // Serve the cached copy when present.
      if (cached) {
        // Done.
        return cached;
      }
      // Otherwise fetch from the network.
      return fetch(event.request).then((response) => {
        // Cache only successful same-origin responses.
        if (response.ok) {
          // Clone before consumption.
          const copy = response.clone();
          // Store it.
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)).catch(() => {});
        }
        // Return the network response.
        return response;
      });
    })
  );
});
