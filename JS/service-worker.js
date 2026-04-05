/* © 2026 Alpian — Mandarin Journey Service Worker v2 */
const CACHE_NAME = "mandarin-journey-v2";

const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/CSS/base.css",
  "/CSS/dashboard.css",
  "/CSS/layers.css",
  "/CSS/quiz.css",
  "/CSS/hanzi.css",
  "/CSS/kalimat.css",
  "/CSS/flashcard.css",
  "/CSS/auth.css",
  "/CSS/grammar.css",
  "/CSS/cerita.css",
  "/CSS/srs-dashboard.css",
  "/CSS/onboarding.css",
  "/CSS/tour.css",
  "/JS/config.js",
  "/JS/utils.js",
  "/JS/navigation.js",
  "/JS/dashboard.js",
  "/JS/quiz.js",
  "/JS/kalimat.js",
  "/JS/hanzi.js",
  "/JS/flashcard.js",
  "/JS/kosakata.js",
  "/JS/grammar.js",
  "/JS/cerita.js",
  "/JS/auth.js",
  "/JS/tour.js",
  "/JS/onboarding.js"
];

/* ── Install: cache semua static assets ── */
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

/* ── Activate: hapus cache lama ── */
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      )
    )
  );
  self.clients.claim();
});

/* ── Fetch: Cache first untuk asset, Network first untuk navigasi ── */
self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);

  // Jangan intercept request eksternal (Supabase, CDN, dll)
  if (url.origin !== self.location.origin) return;

  // Navigasi (refresh/buka app) → langsung serve index.html dari cache
  if (request.mode === "navigate") {
    e.respondWith(
      caches.match("/index.html").then((cached) => {
        if (cached) return cached;
        return fetch(request);
      })
    );
    return;
  }

  // Asset (CSS, JS, icons) → cache first, update di background
  e.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request).then((res) => {
        if (res && res.status === 200) {
          const resClone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, resClone));
        }
        return res;
      }).catch(() => null);

      return cached || fetchPromise;
    })
  );
});