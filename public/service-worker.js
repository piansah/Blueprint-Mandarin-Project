/* © 2026 Piansah — Mandarin Journey Service Worker v5 */
const CACHE_NAME = "mandarin-journey-v8";

const STATIC_ASSETS = [
  "/",
  "/index.html",
  "/manifest.json",
  "/assets/icons/icon-192.png",
  "/assets/icons/icon-512.png",
  "/assets/icons/icon.js",

  /* ── CSS ── */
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
  "/CSS/app-init.css",
  "/CSS/tulis-hanzi.css",
  

  /* ── JS: core ── */
  "/JS/core/config.js",
  "/JS/core/auth.js",
  "/JS/core/navigation.js",
  "/JS/core/level.js",

  "/JS/core/done-screen.js",

  /* ── JS: utilities ── */
  "/JS/utilities/helpers.js",
  "/JS/utilities/pinyin.js",
  "/JS/utilities/tts.js",
  "/JS/utilities/xp.js",
  "/JS/utilities/sfx.js",
  "/JS/utilities/screen-anim.js",

  /* ── JS: features ── */
  "/JS/features/avatar.js",
  "/JS/features/dashboard.js",
  "/JS/features/quiz.js",
  "/JS/features/kalimat.js",
  "/JS/features/hanzi.js",
  "/JS/features/flashcard.js",
  "/JS/features/kosakata.js",
  "/JS/features/grammar.js",
  "/JS/features/cerita.js",
  "/JS/features/nada.js",
  "/JS/features/speaking.js",
  "/JS/features/petualangan.js",
  "/JS/features/profile.js",
  "/JS/features/sosial.js",
  "/JS/features/stat-api.js",
  "/JS/features/tulis-hanzi.js",

  /* ── JS: lesson (split module) ── */
  "/JS/lesson/index.js",
  "/JS/lesson/nav.js",
  "/JS/lesson/render.js",
  "/JS/lesson/check.js",
  "/JS/lesson/mic.js",
  "/JS/lesson/save.js",

  /* ── JS: Petualangan (split module) ── */
  "/JS/petualangan/bg-cards.js",
  "/JS/petualangan/petualangan-tier.js",
  "/JS/petualangan/petualangan-nodes.js",
  "/JS/petualangan/petualangan-tooltip.js",
  "/JS/petualangan/petualangan-overlay.js",
  "/JS/petualangan/petualangan-picker.js",
  "/JS/petualangan/petualangan.js",

  /* ── JS: app ── */
  "/JS/app/onboarding.js",
  "/JS/app/tour.js",
  "/JS/app/app-init.js",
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

  // JS & CSS — network-first agar tidak serve file lama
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
