/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   CORE/NAVIGATION.JS
   ============================================================ */

import { cancelTTS } from "../utilities/tts.js";
import { screenEnter } from "../utilities/screen-anim.js";

let _navStack = [];
export { _navStack };
export function setNavStack(val) {
  _navStack = val;
}
let _appHistory = [];
let _appHistIdx = -1;
let _isRestoringNav = false;
const _screenScrollPos = {};

const _NAVBAR_SCREENS = [
  "petualangan-screen",
  "dash",
  "search-screen",
  "sosial-screen",
  "profile-screen",
];

export function _syncNavbar() {
  const navbar = document.getElementById("bottom-navbar");
  if (!navbar) return;
  const activeScreen = document.querySelector(".screen.active")?.id || "dash";
  const anyLayerOpen = document.querySelectorAll(".layer.active").length > 0;
  const shouldShow = _NAVBAR_SCREENS.includes(activeScreen) && !anyLayerOpen;
  navbar.style.display = shouldShow ? "" : "none";
  document.querySelectorAll(".bnav-item").forEach((item) => {
    item.classList.toggle("active", item.dataset.screen === activeScreen);
  });
}

export function updateNavbar(_screenId) {
  _syncNavbar();
}

export function bnavGoTo(screenId) {
  if (screenId === "dash") {
    backToDash();
    return;
  }
  showScreen(screenId);
}

export function initNavbar() {
  _syncNavbar();
}

function _cleanupCurrentScreen() {
  const active = document.querySelector(".screen.active");
  if (!active) return;
  cancelTTS();
  if (active.id === "cerita-screen") {
    if (typeof window._ceritaStopAll === "function") window._ceritaStopAll();
  }
  const speakingDone = document.getElementById("speaking-done-screen");
  if (speakingDone) speakingDone.style.display = "none";
}

function _getSnapshot() {
  const activeScreen =
    document.querySelector(".screen.active")?.id || "petualangan-screen";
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

  // Kalau ada layer aktif, base screen harus dash
  if (snap.activeLayers.length > 0) {
    const dash = document.getElementById("dash");
    if (dash) dash.classList.add("active");
  } else {
    const screenEl = document.getElementById(snap.activeScreen);
    if (screenEl) screenEl.classList.add("active");
  }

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
  const isDash = snap.activeScreen === "dash" || anyLayer;
  setFabVisible(!anyLayer && isDash);
  _syncNavbar();
  _isRestoringNav = false;
}

export function _pushAppHistory() {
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

export function setFabVisible(visible) {
  const fab = document.getElementById("auth-fab");
  if (fab) fab.style.display = visible ? "" : "none";
}

export function openLayer(id) {
  document.getElementById(id).classList.add("active");
  document.body.style.overflow = "hidden";
  // Feature render functions — akses via window karena features belum dimigrasikan
  if (id === "layer-quiz") window.renderQuizList?.();
  if (id === "layer-kalimat") window.renderKalList?.();
  if (id === "layer-hanzi") window.renderHanziList?.();
  if (id === "layer-kos") window.renderKosDeckGrid?.();
  if (id === "layer-grammar") window.renderGrammarList?.();
  if (id === "layer-cerita") window.renderCeritaList?.();
  _navStack.push({ type: "layer", id });
  _pushAppHistory();
  setFabVisible(false);
  _syncNavbar();
}

export function closeLayer(id, _suppressHistory = false) {
  document.getElementById(id).classList.remove("active");
  document.body.style.overflow = "";
  _navStack = _navStack.filter((s) => !(s.type === "layer" && s.id === id));
  const anyLayerOpen = document.querySelectorAll(".layer.active").length > 0;
  const onDash = document.getElementById("dash")?.classList.contains("active");
  setFabVisible(!anyLayerOpen && !!onDash);
  if (!_suppressHistory) _pushAppHistory();
  _syncNavbar();
}

export function showScreen(id) {
  const currentScreen = document.querySelector(".screen.active");
  if (currentScreen)
    _screenScrollPos[currentScreen.id] = currentScreen.scrollTop;
  _cleanupCurrentScreen();
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById(id).classList.add("active");
  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  const newScreen = document.getElementById(id);
  newScreen.scrollTop = _screenScrollPos[id] ?? 0;
  _navStack = [{ type: "screen", id }];
  _pushAppHistory();
  setFabVisible(id === "dash");
  _syncNavbar();
  if (id === "profile-screen" && typeof window.initProfileScreen === "function")
    window.initProfileScreen();
  if (id === "sosial-screen" && typeof window.initSosialScreen === "function")
    window.initSosialScreen();
  if (
    id === "petualangan-screen" &&
    typeof window.renderPetualanganPath === "function"
  ) {
    setTimeout(window.renderPetualanganPath, 50);
  }
  if (id === "search-screen") {
    setTimeout(() => {
      const searchInput = document.querySelector(
        "#search-screen input, #search-screen .search-input",
      );
      if (searchInput) searchInput.focus();
    }, 100);
  }
}

export function backToDash() {
  const currentScreen = document.querySelector(".screen.active");
  if (currentScreen)
    _screenScrollPos[currentScreen.id] = currentScreen.scrollTop;
  _cleanupCurrentScreen();
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  const dash = document.getElementById("dash");
  dash.classList.add("active");
  dash.scrollTop = _screenScrollPos["dash"] ?? 0;
  _navStack = [{ type: "dash" }];
  _pushAppHistory();
  setFabVisible(true);
  _syncNavbar();
}

export function backToLayer(id) {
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
  setFabVisible(false);
  _syncNavbar();
  if (id === "layer-quiz") window.renderQuizList?.();
  if (id === "layer-kalimat") window.renderKalList?.();
  if (id === "layer-hanzi") window.renderHanziList?.();
  if (id === "layer-kos") window.renderKosDeckGrid?.();
  if (id === "layer-grammar") window.renderGrammarList?.();
  if (id === "layer-cerita") window.renderCeritaList?.();
}

/* ── Browser history init ── */
setTimeout(() => {
  const anyActive = document.querySelector(".screen.active");
  if (!anyActive) {
    const petualangan = document.getElementById("petualangan-screen");
    if (petualangan) petualangan.classList.add("active");
  }
  _appHistory = [_getSnapshot()];
  _appHistIdx = 0;
  history.replaceState({ hskApp: true, idx: 0 }, "", window.location.href);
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

/* ── Mouse back/forward ── */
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

/* ── Expose ke window (dipanggil dari HTML onclick) ── */
window.bnavGoTo = bnavGoTo;
window.showScreen = showScreen;
window.openLayer = openLayer;
window.closeLayer = closeLayer;
window.backToDash = backToDash;
window.backToLayer = backToLayer;
