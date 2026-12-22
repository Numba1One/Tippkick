// Speichert alle Dateien auf dem Tablet, damit die App ohne Internet läuft.
// Nach Änderungen an der App die Versionsnummer erhöhen.
const VERSION = "tippkick-2";
const DATEIEN = [
  "./", "style.css", "toene.js", "app.js", "manifest.webmanifest", "icon-192.png", "icon-512.png", "suedtribuene.jpg",
  "toene/hymne.ogg", "toene/jubel1.ogg", "toene/jubel2.ogg", "toene/jubel3.ogg",
  "toene/jubel4.wav", "toene/jubel5.ogg", "toene/jubel6.ogg", "toene/jubel7.ogg",
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(VERSION)
    .then((c) => c.addAll(DATEIEN.map((d) => new Request(d, { cache: "reload" }))))
    .then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys()
    .then((namen) => Promise.all(namen.filter((n) => n.startsWith("tippkick-") && n !== VERSION).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then((r) => r || fetch(e.request)));
});
