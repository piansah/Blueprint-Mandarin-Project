/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   NAVIGATION.JS — Screen/Layer Routing & Browser History
   v2 — Fix: refresh masuk quiz, back button keluar app
   ============================================================ */

let _navStack = [];
let _appHistory = [];
let _appHistIdx = -1;
let _isRestoringNav = false;

/* ── Cleanup screen aktif sebelum navigasi keluar ── */
function _cleanupCurrentScreen() {
  const active = document.querySelector(".screen.active");
  if (!active) return;
  if (typeof cancelTTS === "function") cancelTTS();
  if (active.id === "cerita-screen") {
    if (typeof _ceritaStopAll === "function") _ceritaStopAll();
  }
}

/* ── Snapshot state UI saat ini ── */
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

  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll(".layer").forEach((l) => l.classList.remove("active"));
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
}

/* ── Screen Navigation ── */
function showScreen(id) {
  _cleanupCurrentScreen();
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
  document.querySelectorAll(".layer").forEach((l) => l.classList.remove("active"));
  _navStack = [{ type: "screen", id }];
  _pushAppHistory();
  setFabVisible(id === "dash");
}

function backToDash() {
  _cleanupCurrentScreen();
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.getElementById("dash").classList.add("active");
  _navStack = [{ type: "dash" }];
  _pushAppHistory();
  setFabVisible(true);
}

function backToLayer(id) {
  _cleanupCurrentScreen();
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll(".layer").forEach((l) => l.classList.remove("active"));
  document.getElementById("dash").classList.add("active");
  document.getElementById(id).classList.add("active");
  document.body.style.overflow = "hidden";
  _navStack = [{ type: "layer", id }];
  _pushAppHistory();
  if (id === "layer-quiz") renderQuizList();
  if (id === "layer-kalimat") renderKalList();
  if (id === "layer-hanzi") renderHanziList();
  if (id === "layer-kos") renderKosDeckGrid();
  if (id === "layer-grammar") renderGrammarList();
  if (id === "layer-cerita") renderCeritaList();
}

/* ════════════════════════════════════════════════════════════
   BROWSER HISTORY — FIX UTAMA
   
   Bug lama:
   1. setTimeout 500ms snapshot state awal → kalau user navigate
      cepat (atau restore session quiz), snapshot malah nangkap
      screen quiz/flashcard bukan dash.
   2. popstate fallback hanya pushState lama → user stuck,
      tombol back terus intercept tanpa efek → "keluar app".
   
   Fix:
   1. Init history SELALU dari dash (baseline tetap), bukan dari
      snapshot DOM yang bisa sudah berubah saat timer jalan.
   2. popstate fallback → paksa _forceBackToDash() agar user
      tidak pernah stuck.
   3. Tambah guard: kalau popstate idx === 0 (baseline dash) dan
      user masih di screen lain → restore ke dash, jangan keluar.
   ════════════════════════════════════════════════════════════ */

/* Snapshot tetap untuk "titik awal" — selalu dashboard */
const _DASH_SNAP = { activeScreen: "dash", activeLayers: [] };

function _forceBackToDash() {
  /* Paksa UI ke dash tanpa push history baru */
  _isRestoringNav = true;
  _cleanupCurrentScreen();
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll(".layer").forEach((l) => l.classList.remove("active"));
  document.body.style.overflow = "";
  const dash = document.getElementById("dash");
  if (dash) dash.classList.add("active");
  _navStack = [{ type: "dash" }];
  setFabVisible(true);
  _isRestoringNav = false;

  /* Rebuild history dari titik ini supaya back selanjutnya normal */
  _appHistory = [{ ..._DASH_SNAP }];
  _appHistIdx = 0;
  history.replaceState({ hskApp: true, idx: 0 }, "", window.location.href);
}

/* Init: selalu set baseline = dash, tanpa menunggu DOM lagi */
document.addEventListener("DOMContentLoaded", () => {
  _appHistory = [{ ..._DASH_SNAP }];
  _appHistIdx = 0;
  history.replaceState({ hskApp: true, idx: 0 }, "", window.location.href);
});

/* Fallback: kalau script jalan setelah DOMContentLoaded (defer/module) */
if (document.readyState !== "loading") {
  _appHistory = [{ ..._DASH_SNAP }];
  _appHistIdx = 0;
  /* replaceState sudah dipanggil di atas atau akan dipanggil setelah DOM siap */
}

window.addEventListener("popstate", function (e) {
  const idx = e.state?.idx;

  /* State bukan milik app (misal: navigasi eksternal) → paksa ke dash */
  if (!e.state?.hskApp) {
    _forceBackToDash();
    return;
  }

  /* idx tidak valid atau di luar range history kita → paksa ke dash */
  if (idx === undefined || idx < 0 || !_appHistory[idx]) {
    _forceBackToDash();
    return;
  }

  /* idx === 0 = baseline dash; kalau user tekan back dari sini,
     browser akan coba keluar app. Kita cegat: kalau masih ada
     screen/layer aktif selain dash, kembalikan ke dash dulu. */
  if (idx === 0) {
    const snap = _appHistory[0];
    const currentScreen = document.querySelector(".screen.active")?.id;
    const anyLayer = document.querySelectorAll(".layer.active").length > 0;
    const alreadyOnDash = currentScreen === "dash" && !anyLayer;

    if (!alreadyOnDash) {
      /* User tekan back tapi masih di screen lain → kembalikan ke dash */
      _appHistIdx = 0;
      _restoreSnapshot(snap);
      /* Masukkan satu state baru di atas agar back berikutnya bisa intercept lagi */
      history.pushState({ hskApp: true, idx: 0 }, "", window.location.href);
      return;
    }

    /* Sudah di dash dan tekan back → biarkan browser keluar (normal) */
    return;
  }

  /* Normal: restore snapshot sesuai idx */
  if (idx !== _appHistIdx) {
    _appHistIdx = idx;
    _restoreSnapshot(_appHistory[_appHistIdx]);
  }
});

/* ── Mouse Back/Forward Buttons (desktop) ── */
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