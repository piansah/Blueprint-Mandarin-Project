/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PWA-INSTALL.JS — Install prompt handler
   ============================================================ */

let _deferredPrompt = null;

window.addEventListener("beforeinstallprompt", (e) => {
  e.preventDefault();
  _deferredPrompt = e;
  _showInstallBanner();
});

window.addEventListener("appinstalled", () => {
  _deferredPrompt = null;
  _hideInstallBanner();
});

function _showInstallBanner() {
  // Jangan tampil kalau sudah standalone (sudah diinstall)
  if (window.matchMedia("(display-mode: standalone)").matches) return;

  const existing = document.getElementById("pwa-install-banner");
  if (existing) return;

  const banner = document.createElement("div");
  banner.id = "pwa-install-banner";
  banner.innerHTML = `
    <div class="pwa-banner-left">
      <img src="/assets/icons/icon-192.png" class="pwa-banner-icon" alt="">
      <div class="pwa-banner-text">
        <div class="pwa-banner-title">Install Mandarin Journey</div>
        <div class="pwa-banner-sub">Akses lebih cepat tanpa browser</div>
      </div>
    </div>
    <div class="pwa-banner-actions">
      <button class="pwa-banner-dismiss" onclick="window._pwaInstallDismiss()">Nanti</button>
      <button class="pwa-banner-install" onclick="window._pwaInstallNow()">Install</button>
    </div>`;
  document.body.appendChild(banner);
  requestAnimationFrame(() => banner.classList.add("visible"));
}

function _hideInstallBanner() {
  const banner = document.getElementById("pwa-install-banner");
  if (!banner) return;
  banner.classList.remove("visible");
  setTimeout(() => banner.remove(), 300);
}

window._pwaInstallNow = async () => {
  if (!_deferredPrompt) return;
  _deferredPrompt.prompt();
  const { outcome } = await _deferredPrompt.userChoice;
  _deferredPrompt = null;
  _hideInstallBanner();
};

window._pwaInstallDismiss = () => {
  _hideInstallBanner();
  // Simpan ke sessionStorage supaya tidak muncul lagi di sesi ini
  sessionStorage.setItem("pwa-install-dismissed", "1");
};