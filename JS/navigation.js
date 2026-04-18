/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   NAVIGATION.JS — Screen/Layer Routing & Browser History
   Includes Bottom Navbar Controller
   ============================================================ */

let _navStack = [];
let _appHistory = [];
let _appHistIdx = -1;
let _isRestoringNav = false;
const _screenScrollPos = {};

/* ══════════════════════════════════════════
   BOTTOM NAVBAR CONTROLLER
══════════════════════════════════════════ */

const _NAVBAR_SCREENS = [
  "petualangan-screen",
  "dash",
  "search-screen",
  "sosial-screen",
  "profile-screen",
];

/**
 * Satu-satunya fungsi yang boleh mengatur visibilitas navbar.
 * Selalu cek dua kondisi: screen aktif harus navbar screen DAN
 * tidak ada layer yang sedang terbuka.
 */
function _syncNavbar() {
  const navbar = document.getElementById("bottom-navbar");
  if (!navbar) return;

  const activeScreen = document.querySelector(".screen.active")?.id || "dash";
  const anyLayerOpen = document.querySelectorAll(".layer.active").length > 0;
  const shouldShow = _NAVBAR_SCREENS.includes(activeScreen) && !anyLayerOpen;

  navbar.style.display = shouldShow ? "" : "none";

  // Update tab aktif
  const items = document.querySelectorAll(".bnav-item");
  items.forEach((item) => {
    item.classList.toggle("active", item.dataset.screen === activeScreen);
  });
}

/** Alias untuk kompatibilitas — selalu pakai _syncNavbar di bawahnya */
function updateNavbar(_screenId) {
  _syncNavbar();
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

/* ── Init navbar saat app siap ── */
function initNavbar() {
  _syncNavbar();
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
  if (typeof cancelTTS === "function") cancelTTS();
  if (active.id === "cerita-screen") {
    if (typeof _ceritaStopAll === "function") _ceritaStopAll();
  }

  // ← tambah ini: kalau ada done screen speaking, sembunyikan
  const speakingDone = document.getElementById("speaking-done-screen");
  if (speakingDone) speakingDone.style.display = "none";
}

/* ── Snapshot ── */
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
  _syncNavbar();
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
  _syncNavbar();
}

function closeLayer(id, _suppressHistory = false) {
  document.getElementById(id).classList.remove("active");
  document.body.style.overflow = "";
  _navStack = _navStack.filter((s) => !(s.type === "layer" && s.id === id));
  const anyLayerOpen = document.querySelectorAll(".layer.active").length > 0;
  const onDash = document.getElementById("dash")?.classList.contains("active");
  setFabVisible(!anyLayerOpen && !!onDash);
  if (!_suppressHistory) _pushAppHistory();
  _syncNavbar();
}

/* ── Screen Navigation ── */

function showScreen(id) {
  console.log(
    "%cshowScreen: " + id,
    "color:lime;font-size:16px",
    new Error().stack,
  );

  // Simpan scroll position screen yang sedang aktif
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

  // Reset scroll ke 0 saat pindah screen
  const newScreen = document.getElementById(id);
  newScreen.scrollTop = 0;

  _navStack = [{ type: "screen", id }];
  _pushAppHistory();
  setFabVisible(id === "dash");
  _syncNavbar();
  if (id === "profile-screen") initProfileScreen();
  if (id === "sosial-screen" && typeof initSosialScreen === "function")
    initSosialScreen();
  if (
    id === "petualangan-screen" &&
    typeof renderPetualanganPath === "function"
  ) {
    setTimeout(renderPetualanganPath, 50);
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

function backToDash() {
  // Simpan scroll position screen yang sedang aktif
  const currentScreen = document.querySelector(".screen.active");
  if (currentScreen)
    _screenScrollPos[currentScreen.id] = currentScreen.scrollTop;

  _cleanupCurrentScreen();
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  const dash = document.getElementById("dash");
  dash.classList.add("active");
  dash.scrollTop = 0;

  _navStack = [{ type: "dash" }];
  _pushAppHistory();
  setFabVisible(true);
  _syncNavbar();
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
  setFabVisible(false);
  _syncNavbar();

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

setTimeout(() => {
  // Set petualangan-screen sebagai screen aktif pertama jika belum ada screen aktif
  const anyActive = document.querySelector(".screen.active");
  if (!anyActive) {
    const petualangan = document.getElementById("petualangan-screen");
    if (petualangan) petualangan.classList.add("active");
  }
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

// function renderPetualanganPath() {
//   const container = document.getElementById("petualangan-path");
//   if (!container) return;

//   const units = [
//     {
//       id: 1,
//       title: "Makanan & Minuman",
//       sub: "Bagian 1, Unit 1",
//       status: "locked",
//       badge: "Terkunci",
//     },
//     {
//       id: 2,
//       title: "Memesan Makanan",
//       sub: "Bagian 1, Unit 2",
//       status: "active",
//       badge: "Mulai",
//     },
//     {
//       id: 3,
//       title: "Suka & Tidak Suka",
//       sub: "Bagian 1, Unit 3",
//       status: "locked",
//       badge: "Terkunci",
//     },
//     {
//       id: 4,
//       title: "Anggota Keluarga",
//       sub: "Bagian 2, Unit 1",
//       status: "locked",
//       badge: "Terkunci",
//     },
//     {
//       id: 5,
//       title: "Mendeskripsikan",
//       sub: "Bagian 2, Unit 2",
//       status: "locked",
//       badge: "Terkunci",
//     },
//   ];

//   let html = '<div class="path-track">';

//   units.forEach((unit, idx) => {
//     const isActive = unit.status === "active";
//     const isCompleted = unit.status === "completed";
//     const isLocked = unit.status === "locked";

//     // Lingkaran
//     html += `
//       <div class="path-item" data-id="${unit.id}">
//         <div class="path-circle ${unit.status}" onclick="onUnitClick(${unit.id})">
//           ${
//             isCompleted
//               ? '<div class="circle-check">✓</div>'
//               : isActive
//                 ? `<div class="circle-number">${unit.id}</div>`
//                 : '<div class="circle-lock">🔒</div>'
//           }
//         </div>
//         <div class="path-label">
//           <div class="path-title">${unit.title}</div>
//           <div class="path-sub">${unit.sub}</div>
//           <div class="path-badge">${unit.badge}</div>
//         </div>
//     `;

//     // Garis penghubung (kecuali node terakhir)
//     if (idx < units.length - 1) {
//       html += `<div class="path-connector ${isActive ? "active" : ""}"></div>`;
//     }

//     html += `</div>`;
//   });

//   html += "</div>";
//   container.innerHTML = html;
// }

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
