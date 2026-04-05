/* © 2026 Alpian — Mandarin Journey Service Worker */
const CACHE_NAME = "mandarin-journey-v1";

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

/* ── Fetch: Network first, fallback ke cache ── */
self.addEventListener("fetch", (e) => {
  // Jangan intercept request ke Supabase / API eksternal
  if (e.request.url.includes("supabase.co") ||
      e.request.url.includes("cdn.jsdelivr.net")) {
    return;
  }

  e.respondWith(
    fetch(e.request)
      .then((res) => {
        // Simpan response fresh ke cache
        const resClone = res.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(e.request, resClone));
        return res;
      })
      .catch(() => caches.match(e.request))
  );
});
