// Keeps the whole app on the phone, so it opens with no signal in a basement gym.
const CACHE = "rep-1"; // change this number whenever a file below changes
const FILES = ["./", "index.html", "style.css", "engine.js", "library.js", "sample.js", "app.js", "manifest.webmanifest", "icon.svg", "icon-180.png", "icon-512.png", "fonts/familjen-grotesk-latin-wght-normal.woff2"];

self.addEventListener("install", event => event.waitUntil((async () => {
  await (await caches.open(CACHE)).addAll(FILES.map(f => new Request(f, { cache: "reload" })));
  await self.skipWaiting();
})()));
self.addEventListener("activate", event => event.waitUntil((async () => {
  for (const name of await caches.keys()) if (name !== CACHE && /^(rep|workout)-/.test(name)) await caches.delete(name); // older versions of this app only
  await self.clients.claim();
})()));
self.addEventListener("fetch", event => {
  if (event.request.method !== "GET" || new URL(event.request.url).origin !== location.origin) return;
  event.respondWith((async () => (await (await caches.open(CACHE)).match(event.request, { ignoreSearch: true })) || fetch(event.request))());
});
