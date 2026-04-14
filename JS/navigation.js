/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   NAVIGATION.JS — Screen/Layer Routing & Browser History
   Includes Bottom Navbar Controller
   ============================================================ */

let _navStack = [];
let _appHistory = [];
let _appHistIdx = -1;
let _isRestoringNav = false;

/* ══════════════════════════════════════════
   BOTTOM NAVBAR CONTROLLER
══════════════════════════════════════════ */

/**
 * Update tab aktif di bottom navbar.
 * @param {string} screenId  — ID screen yang sedang aktif
 */
function updateNavbar(screenId) {
  const items = document.querySelectorAll(".bnav-item");
  items.forEach((item) => {
    item.classList.toggle("active", item.dataset.screen === screenId);
  });

  // Navbar hanya tampil di 3 screen utama (dash, sosial, profile)
  // Sembunyikan saat di dalam screen belajar atau saat layer terbuka
  const navbarScreens = ["dash", "sosial-screen", "profile-screen"];
  const navbar = document.getElementById("bottom-navbar");
  if (!navbar) return;
  navbar.style.display = navbarScreens.includes(screenId) ? "" : "none";
}

/**
 * Navigasi dari bottom navbar.
 * - Tap "Profil" → showScreen('profile-screen')
 * - Tap "Sosial"  → showScreen('sosial-screen')
 * - Tap "Beranda" → backToDash()
 */
function bnavGoTo(screenId) {
  if (screenId === "dash") {
    backToDash();
    return;
  }
  showScreen(screenId);
}

/* ── Sembunyikan/tampilkan navbar saat layer dibuka/ditutup ── */
function _patchLayerForNavbar() {
  // Cegah double-patch
  if (window._navbarLayerPatched) return;
  window._navbarLayerPatched = true;

  const _origOpen = window.openLayer;
  const _origClose = window.closeLayer;

  if (typeof _origOpen === "function") {
    window.openLayer = function (id) {
      _origOpen(id);
      const navbar = document.getElementById("bottom-navbar");
      if (navbar) navbar.style.display = "none";
    };
  }

  if (typeof _origClose === "function") {
    window.closeLayer = function (id, suppressHistory) {
      _origClose(id, suppressHistory);
      // Tampilkan kembali kalau tidak ada layer lain yang masih terbuka
      const anyLayerOpen =
        document.querySelectorAll(".layer.active").length > 0;
      if (!anyLayerOpen) {
        const activeScreen = document.querySelector(".screen.active");
        const sid = activeScreen?.id || "dash";
        const navbarScreens = ["dash", "sosial-screen", "profile-screen"];
        const navbar = document.getElementById("bottom-navbar");
        if (navbar)
          navbar.style.display = navbarScreens.includes(sid) ? "" : "none";
      }
    };
  }
}

/* ── Init navbar saat app siap ── */
function initNavbar() {
  // Set state awal: beranda aktif
  updateNavbar("dash");
}

/* ══════════════════════════════════════════
   CORE NAVIGATION FUNCTIONS
══════════════════════════════════════════ */

/* ── Cleanup screen aktif sebelum navigasi keluar ────────────
   Hentikan semua aktivitas (TTS, scroll, dll) saat meninggalkan
   screen apapun. Tambahkan handler di sini kalau ada modul baru.
   ─────────────────────────────────────────────────────────── */
function _cleanupCurrentScreen() {
  const active = document.querySelector(".screen.active");
  if (!active) return;
  // Hentikan TTS saat keluar dari screen apapun
  if (typeof cancelTTS === "function") cancelTTS();
  // Cerita: tambahan stop auto-scroll
  if (active.id === "cerita-screen") {
    if (typeof _ceritaStopAll === "function") _ceritaStopAll();
  }
  // Tambahkan modul lain di sini kalau perlu
}

/* ── Snapshot ── */
function _getSnapshot() {
  const activeScreen = document.querySelector(".screen.active")?.id || "dash";
  const activeLayers = [...document.querySelectorAll(".layer.active")].map(
    (l) => l.id,
  );
  return { activeScreen, activeLayers };
}

function _restoreSnapshot(snap) {
  _cleanupCurrentScreen();
  _isRestoringNav = true;

  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  document.body.style.overflow = "";

  const screenEl = document.getElementById(snap.activeScreen);
  if (screenEl) screenEl.classList.add("active");

  snap.activeLayers.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.classList.add("active");
      document.body.style.overflow = "hidden";
    }
  });

  if (snap.activeLayers.length > 0) {
    _navStack = snap.activeLayers.map((id) => ({ type: "layer", id }));
  } else if (snap.activeScreen === "dash") {
    _navStack = [{ type: "dash" }];
  } else {
    _navStack = [{ type: "screen", id: snap.activeScreen }];
  }

  const anyLayer = snap.activeLayers.length > 0;
  const isDash = snap.activeScreen === "dash";
  setFabVisible(!anyLayer && isDash);
  _isRestoringNav = false;
}

function _pushAppHistory() {
  if (_isRestoringNav) return;
  _appHistory = _appHistory.slice(0, _appHistIdx + 1);
  _appHistory.push(_getSnapshot());
  _appHistIdx = _appHistory.length - 1;
  history.pushState(
    { hskApp: true, idx: _appHistIdx },
    "",
    window.location.href,
  );
}

/* ── FAB Visibility ── */
function setFabVisible(visible) {
  const fab = document.getElementById("auth-fab");
  if (fab) fab.style.display = visible ? "" : "none";
}

/* ── Layer Navigation ── */
function openLayer(id) {
  document.getElementById(id).classList.add("active");
  document.body.style.overflow = "hidden";
  if (id === "layer-quiz") renderQuizList();
  if (id === "layer-kalimat") renderKalList();
  if (id === "layer-hanzi") renderHanziList();
  if (id === "layer-kos") renderKosDeckGrid();
  if (id === "layer-grammar") renderGrammarList();
  if (id === "layer-cerita") renderCeritaList();
  _navStack.push({ type: "layer", id });
  _pushAppHistory();
  setFabVisible(false);
}

function closeLayer(id, _suppressHistory = false) {
  document.getElementById(id).classList.remove("active");
  document.body.style.overflow = "";
  _navStack = _navStack.filter((s) => !(s.type === "layer" && s.id === id));
  const anyLayerOpen = document.querySelectorAll(".layer.active").length > 0;
  const onDash = document.getElementById("dash")?.classList.contains("active");
  setFabVisible(!anyLayerOpen && !!onDash);
  if (!_suppressHistory) _pushAppHistory();
  if (!anyLayerOpen) {
    updateNavbar("dash");
    setFabVisible(true);

    // 🔧 FORCE dengan setTimeout
    setTimeout(() => {
      const navbar = document.getElementById("bottom-navbar");
      if (navbar) navbar.style.display = "";
    }, 50);
  }
}

/* ── Screen Navigation ── */
function showScreen(id) {
  _cleanupCurrentScreen();
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  _navStack = [{ type: "screen", id }];
  _pushAppHistory();
  setFabVisible(id === "dash");

  updateNavbar(id);
  if (id === "profile-screen") initProfileScreen();
  if (id === "sosial-screen" && typeof initSosialScreen === "function")
    initSosialScreen();
}

function backToDash() {
  _cleanupCurrentScreen();
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById("dash").classList.add("active");
  _navStack = [{ type: "dash" }];
  _pushAppHistory();
  updateNavbar("dash");

  // 🔧 FORCE langsung
  const navbar = document.getElementById("bottom-navbar");
  if (navbar) navbar.style.display = "";

  setFabVisible(true);
}

function backToLayer(id) {
  _cleanupCurrentScreen();
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  document.getElementById("dash").classList.add("active");
  document.getElementById(id).classList.add("active");
  document.body.style.overflow = "hidden";
  _navStack = [{ type: "layer", id }];
  _pushAppHistory();

  // 🔧 FORCE: navbar harus HILANG karena layer aktif
  const navbar = document.getElementById("bottom-navbar");
  if (navbar) navbar.style.display = "none";
  setFabVisible(false);

  if (id === "layer-quiz") renderQuizList();
  if (id === "layer-kalimat") renderKalList();
  if (id === "layer-hanzi") renderHanziList();
  if (id === "layer-kos") renderKosDeckGrid();
  if (id === "layer-grammar") renderGrammarList();
  if (id === "layer-cerita") renderCeritaList();
}

/* ══════════════════════════════════════════
   BROWSER HISTORY & INITIALIZATION
══════════════════════════════════════════ */

// Apply navbar layer patch
_patchLayerForNavbar();

setTimeout(() => {
  _appHistory = [_getSnapshot()];
  _appHistIdx = 0;
  history.replaceState({ hskApp: true, idx: 0 }, "", window.location.href);
  // Initialize navbar after DOM is ready
  initNavbar();
}, 500);

window.addEventListener("popstate", function (e) {
  const idx = e.state?.idx;
  if (idx === undefined || idx < 0 || !_appHistory[idx]) {
    history.pushState(
      { hskApp: true, idx: _appHistIdx },
      "",
      window.location.href,
    );
    return;
  }
  if (idx !== _appHistIdx) {
    _appHistIdx = idx;
    _restoreSnapshot(_appHistory[_appHistIdx]);
  }
});

/* ── Mouse Back/Forward Buttons ── */
document.addEventListener("mousedown", (e) => {
  if (e.button === 3 || e.button === 4) e.preventDefault();
});
document.addEventListener("mouseup", (e) => {
  if (e.button === 3 || e.button === 4) e.preventDefault();
});
document.addEventListener("click", (e) => {
  if (e.button === 3 || e.button === 4) e.preventDefault();
});
document.addEventListener("auxclick", (e) => {
  if (e.button === 3 || e.button === 4) {
    e.preventDefault();
    e.stopPropagation();
  }
});
