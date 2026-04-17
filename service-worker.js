/* © 2026 Piansah — Mandarin Journey Service Worker v5 */
const CACHE_NAME = "mandarin-journey-v7";

const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/CSS/base.css",
  "/CSS/dashboard.css",
  "/CSS/layers.css",
  "/CSS/quiz.css",
  "/CSS/hanzi.css",
  "/CSS/kalimat.css",
  "/CSS/flashcard.css",
  "/CSS/petualangan.css",
  "/CSS/lesson.css",
  "/CSS/done-screen.css",
  "/CSS/speaking.css",
  "/CSS/auth.css",
  "/CSS/utils.css",
  "/CSS/avatar.css",
  "/CSS/grammar.css",
  "/CSS/cerita.css",
  "/CSS/level.css",
  "/CSS/srs-dashboard.css",
  "/CSS/onboarding.css",
  "/CSS/tour.css",
  "/CSS/search.css",
  "/CSS/nada.css",
  "/CSS/navbar.css",
  "/CSS/sosial.css",
  "/CSS/profile.css",
  "/JS/profile.js",
  "/JS/sosial.js",
  "/JS/config.js",
  "/JS/nada.js",
  "/JS/utils.js",
  "/JS/navigation.js",
  "/JS/dashboard.js",
  "/JS/quiz.js",
  "/JS/kalimat.js",
  "/JS/hanzi.js",
  "/JS/flashcard.js",
  "/JS/speaking.js",
  "/JS/kosakata.js",
  "/JS/grammar.js",
  "/JS/cerita.js",
  "/JS/petualangan.js",
  "/JS/auth.js",
  "/JS/lesson.js",
  "/JS/level.js",
  "/JS/avatar.js",
  "/JS/done-screen.js",
  "/JS/tour.js",
  "/JS/onboarding.js",
  "/JS/app-init.js",
];

/* Halaman statis yang harus di-fetch langsung dari network */
const STATIC_PAGES = ["/privacy.html", "/terms.html"];

/* ── Install: cache semua static assets ── */
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(STATIC_ASSETS)),
  );
  self.skipWaiting();
});

/* ── Activate: hapus cache lama ── */
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)),
        ),
      ),
  );
  self.clients.claim();
});

/* ── Fetch ── */
self.addEventListener("fetch", (e) => {
  const { request } = e;
  const url = new URL(request.url);

  // Jangan intercept request eksternal (Supabase, CDN, dll)
  if (url.origin !== self.location.origin) return;

  // Navigasi (refresh/buka app) — network-first, fallback ke cache
  // PENTING: cache-first menyebabkan blank kalau cache stale/tidak konsisten
  if (request.mode === "navigate") {
    if (STATIC_PAGES.includes(url.pathname)) {
      e.respondWith(fetch(request));
      return;
    }
    e.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone));
          }
          return res;
        })
        .catch(() => caches.match("/index.html")),
    );
    return;
  }

  // JS & CSS — network-first agar tidak serve file lama yang menyebabkan blank
  const isJsOrCss =
    url.pathname.endsWith(".js") || url.pathname.endsWith(".css");

  if (isJsOrCss) {
    e.respondWith(
      caches.match(request).then((cached) => {
        const fetchPromise = fetch(request)
          .then((res) => {
            if (res && res.status === 200) {
              const clone = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(request, clone));
            }
            return res;
          })
          .catch(() => null);
        // Serve cache langsung, update di background
        return cached || fetchPromise;
      }),
    );
    return;
  }
  // Asset lain (icons, dll) — cache-first, update di background
  e.respondWith(
    caches.match(request).then((cached) => {
      const fetchPromise = fetch(request)
        .then((res) => {
          if (res && res.status === 200) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(request, clone));
          }
          return res;
        })
        .catch(() => null);
      return cached || fetchPromise;
    }),
  );
});

/* ── Push: Tampilkan notifikasi ── */
self.addEventListener("push", (e) => {
  if (!e.data) return;
  let payload;
  try {
    payload = e.data.json();
  } catch {
    payload = { title: "Mandarin Journey", body: e.data.text() };
  }
  const title = payload.title || "Mandarin Journey";
  const options = {
    body: payload.body || "",
    icon: "/assets/icons/icon-192.png",
    badge: "/assets/icons/icon-192.png",
    tag: payload.tag || "mandarin-journey",
    data: { url: payload.url || "/", tag: payload.tag || "" },
    requireInteraction: false,
  };
  e.waitUntil(self.registration.showNotification(title, options));
});

/* ── Notification Click ── */
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const targetUrl = e.notification.data?.url || "/";
  e.waitUntil(
    clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin) && "focus" in client) {
            return client.focus();
          }
        }
        if (clients.openWindow) return clients.openWindow(targetUrl);
      }),
  );
});
