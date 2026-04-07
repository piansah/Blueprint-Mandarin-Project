/* © 2026 Alpian — Mandarin Journey. All rights reserved. */
/* ============================================================
   APP-INIT.JS — Service Worker Registration & Theme Init
   (dipindah dari inline script index.html agar lolos CSP)
   ============================================================ */

/* ── PWA Service Worker ── */
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("/service-worker.js")
      .then((reg) => console.log("[SW] Registered:", reg.scope))
      .catch((err) => console.warn("[SW] Failed:", err));
  });
}

/* ── Theme Toggle ── */
(function () {
  const saved = localStorage.getItem("hsk_theme");
  if (saved === "light") {
    document.body.classList.add("light");
    const btn = document.getElementById("theme-toggle-btn");
    if (btn) btn.textContent = "☀️";
  }
})();

function toggleTheme() {
  const isLight = document.body.classList.toggle("light");
  const btn = document.getElementById("theme-toggle-btn");
  if (btn) btn.textContent = isLight ? "☀️" : "🌙";
  localStorage.setItem("hsk_theme", isLight ? "light" : "dark");
}

initApp();
