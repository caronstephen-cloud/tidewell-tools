const CACHE = "sitterlog-v1";
const FILES = ["./", "index.html", "profile.js", "core.js", "license.js", "app.js", "manifest.json", "icon.png", "help.html"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES))));
self.addEventListener("fetch", (e) => e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request))));
