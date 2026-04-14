/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   AUTH.JS — Auth State, Login, Logout, Auth Modal
   ============================================================ */

let currentUser = null;
let _authInitDone = false;
let _authListener = null;
let _lastBackgroundLoad = 0;
let _pendingSignedIn = false;

/* ── Guard loadGrammarCounts: skip jika data sudah ada ──
   Hasilnya statis (jumlah grammar pattern tidak berubah antar sesi),
   jadi cukup fetch sekali. Reset ke null dilakukan saat SIGNED_OUT / doLogout. */
function _loadGrammarCountsIfNeeded() {
  if (typeof _gramTotalCount !== "undefined" && _gramTotalCount !== null) {
    /* Data sudah ada — cukup update UI tanpa fetch ulang */
    if (typeof updateGrammarDashboard === "function") updateGrammarDashboard();
    return;
  }
  if (typeof loadGrammarCounts === "function") loadGrammarCounts();
}

/* ── Init Auth ── */
async function initAuth() {
  if (!QUIZ_KEYS.length) await initKeys();

  if (!_authListener) {
    const { data } = supa.auth.onAuthStateChange(async (event, session) => {
      currentUser = session?.user || null;
      updateAuthUI();

      if (event === "SIGNED_IN") {
        if (!_authInitDone) {
          _pendingSignedIn = true;
          return;
        }
        closeAuthModal();
        const onLoginScreen = document
          .getElementById("login-screen")
          ?.classList.contains("active");
        const anyScreenActive = !!document.querySelector(".screen.active");
        if (onLoginScreen || !anyScreenActive) showScreen("dash");
        /* Throttle: skip jika baru saja load dalam 5 detik (misal dari finally block) */
        const now = Date.now();
        if (now - _lastBackgroundLoad < 5_000) return;
        _lastBackgroundLoad = now;
        loadKosvok();
        loadScores();
        loadDashboardCounts();
        _loadGrammarCountsIfNeeded();
        updateHanziDashboard();
      } else if (event === "SIGNED_OUT") {
        closeAuthModal();
        const content = document.getElementById("auth-content");
        if (content) content.innerHTML = "";
        localStorage.removeItem(LS_ACTIVE_QUIZ);
        localStorage.removeItem(LS_ACTIVE_KAL);
        showScreen("login-screen");
        Object.keys(quizScores).forEach((k) => delete quizScores[k]);
        Object.keys(kalScores).forEach((k) => delete kalScores[k]);
        Object.keys(gramScores).forEach((k) => delete gramScores[k]);
        Object.keys(ceritaScores).forEach((k) => delete ceritaScores[k]);
        Object.keys(fcScores).forEach((k) => delete fcScores[k]);
        _gramSetsCache = null;
        _ceritaSetsCache = null;
        _ceritaTotalCount = null;
        if (typeof _streakRecordedDate !== "undefined")
          _streakRecordedDate = null;
        void renderActList();
        updateDailyProgress();
        renderStats();
        updateCeritaDashboard();
      } else if (
        ["TOKEN_REFRESHED", "USER_UPDATED", "INITIAL_SESSION"].includes(event)
      ) {
        if (currentUser && _authInitDone) {
          const now = Date.now();
          if (now - _lastBackgroundLoad > 30_000) {
            _lastBackgroundLoad = now;
            loadKosvok();
            loadScores();
            _loadGrammarCountsIfNeeded();
            updateHanziDashboard();
          }
        }
      }
    });
    _authListener = data;
  }

  const {
    data: { session },
  } = await supa.auth.getSession();
  currentUser = session?.user || null;

  if (currentUser) {
    _lastBackgroundLoad = Date.now();
    if (typeof initAvatarSystem === "function") await initAvatarSystem();
    updateAuthUI();
    loadKosvok();
    loadScores();
    loadDashboardCounts();
    _loadGrammarCountsIfNeeded();
    updateHanziDashboard();
  } else {
    updateAuthUI();
  }

  const _activeQuizKey = lsGet(LS_ACTIVE_QUIZ);
  const _activeKalKey = lsGet(LS_ACTIVE_KAL);
  const rawQuizKey = typeof _activeQuizKey === "string" ? _activeQuizKey : null;
  const rawKalKey = typeof _activeKalKey === "string" ? _activeKalKey : null;
  const quizState = rawQuizKey
    ? (lsGet(LS_QUIZ_STATE) || {})[rawQuizKey]
    : null;
  const kalState = rawKalKey ? (lsGet(LS_KAL_STATE) || {})[rawKalKey] : null;
  const quizInProgress = rawQuizKey && quizState && !quizState.submitted;
  const kalInProgress = rawKalKey && kalState && !kalState.submitted;
  const shouldRestoreQuiz = currentUser && quizInProgress;
  const shouldRestoreKal = currentUser && kalInProgress;
  if (!shouldRestoreQuiz) localStorage.removeItem(LS_ACTIVE_QUIZ);
  if (!shouldRestoreKal) localStorage.removeItem(LS_ACTIVE_KAL);

  try {
    if (shouldRestoreQuiz) {
      await startQuiz(rawQuizKey);
    } else if (shouldRestoreKal) {
      await startKalimat(rawKalKey);
    } else {
      if (currentUser) {
        const obShown = checkOnboarding();
        if (!obShown) {
          showScreen("dash");
          if (typeof checkTour === "function") checkTour();
        }
      } else {
        showScreen("login-screen");
      }
    }
  } catch (err) {
    console.error("initAuth restore error:", err);
    localStorage.removeItem(LS_ACTIVE_QUIZ);
    localStorage.removeItem(LS_ACTIVE_KAL);
    if (currentUser) showScreen("dash");
    else showScreen("login-screen");
  } finally {
    _authInitDone = true;
    document.body.classList.add("app-ready");

    if (_pendingSignedIn && currentUser) {
      _pendingSignedIn = false;
      const onLoginScreen = document
        .getElementById("login-screen")
        ?.classList.contains("active");
      const anyScreenActive = !!document.querySelector(".screen.active");
      if (onLoginScreen || !anyScreenActive) {
        const obShown = checkOnboarding();
        if (!obShown) {
          showScreen("dash");
          if (typeof checkTour === "function") checkTour();
        }
      }
      /* Set timestamp agar SIGNED_IN handler yang mungkin sudah lebih dulu
         tidak memicu loadScores ganda dalam 30 detik ke depan */
      _lastBackgroundLoad = Date.now();
      loadKosvok();
      loadScores();
      loadDashboardCounts();
      _loadGrammarCountsIfNeeded();
      updateHanziDashboard();
    }
  }
}

/* ── Update Auth UI ── */
function updateAuthUI() {
  const fab = document.getElementById("auth-fab");
  if (!fab) return;
  if (currentUser) {
    if (
      typeof getActiveAvatarUrl === "function" &&
      typeof _avatarCacheLoaded !== "undefined" &&
      _avatarCacheLoaded
    ) {
      fab.innerHTML = `<img src="${getActiveAvatarUrl()}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;">`;
    } else {
      const avatar = currentUser.user_metadata?.avatar_url;
      if (avatar) {
        fab.innerHTML = `<img src="${avatar}" style="width:32px;height:32px;border-radius:50%;object-fit:cover;">`;
      } else {
        fab.textContent = "👤";
      }
    }
    fab.classList.add("logged-in");
    document.body.classList.add("user-logged-in");
    renderFCPersonalList();
  } else {
    fab.textContent = "🔒";
    fab.classList.remove("logged-in");
    document.body.classList.remove("user-logged-in");
    renderFCPersonalList();
  }
}

/* ── Auth Modal ── */
function openAuthModal() {
  // Kalau sudah login, langsung ke halaman profil — tidak perlu modal lagi
  if (currentUser) {
    if (typeof showScreen === "function") showScreen("profile-screen");
    return;
  }

  const overlay = document.getElementById("auth-modal");
  if (!overlay) return;
  overlay.classList.add("active");

  /* FIX: simpan posisi scroll sebelum dikunci agar tidak lompat saat tutup */
  const scrollY = window.scrollY;
  document.body.dataset.scrollY = scrollY;
  document.body.style.top = `-${scrollY}px`;
  document.body.classList.add("modal-open");

  /* Push state palsu agar back button menutup modal, bukan pindah page */
  history.pushState({ authModal: true }, "");

  showGoogleLogin();
}

function closeAuthModal() {
  const overlay = document.getElementById("auth-modal");
  if (!overlay) return;
  if (!overlay.classList.contains("active")) return;
  overlay.classList.remove("active");

  /* FIX: pulihkan posisi scroll setelah modal ditutup */
  const scrollY = parseInt(document.body.dataset.scrollY || "0");
  document.body.classList.remove("modal-open");
  document.body.style.top = "";
  window.scrollTo(0, scrollY);
}

/* Tangkap back button — tutup modal, jangan pindah page */
window.addEventListener("popstate", (e) => {
  const overlay = document.getElementById("auth-modal");
  if (overlay?.classList.contains("active")) {
    closeAuthModal();
  }
});

function showGoogleLogin() {
  const tpl = document.getElementById("tpl-google-login");
  const content = document.getElementById("auth-content");
  content.innerHTML = "";
  content.appendChild(tpl.content.cloneNode(true));
}

function showUserPanel() {
  const email = currentUser.email;
  const googleName =
    currentUser.user_metadata?.full_name ||
    currentUser.user_metadata?.name ||
    email.split("@")[0];
  const name =
    (typeof _profileCache !== "undefined" && _profileCache?.display_name) ||
    googleName;
  const avatar = currentUser.user_metadata?.avatar_url;
  const initials = name.substring(0, 2).toUpperCase();

  const avatarSrc =
    typeof getActiveAvatarUrl === "function" &&
    typeof _avatarCacheLoaded !== "undefined" &&
    _avatarCacheLoaded
      ? getActiveAvatarUrl()
      : avatar || null;

  const tpl = document.getElementById("tpl-user-panel");
  const content = document.getElementById("auth-content");
  content.innerHTML = "";
  const node = tpl.content.cloneNode(true);

  /* ── Avatar ── */
  const ring = node.querySelector(".upv2-avatar-ring");
  if (avatarSrc) {
    const img = document.createElement("img");
    img.id = "upv2-avatar-img";
    img.src = avatarSrc;
    img.style.cssText =
      "width:100%;height:100%;object-fit:cover;border-radius:50%;";
    ring.appendChild(img);
  } else {
    const div = document.createElement("div");
    div.className = "profile-avatar-initials";
    div.textContent = initials;
    ring.appendChild(div);
  }

  /* ── Teks dinamis ── */
  node.querySelector("#upv2-name-display").textContent = name;
  node.querySelector("#upv2-rename-input").value = name;
  node.querySelector(".upv2-email").textContent = email;

  content.appendChild(node);

  if (typeof _injectProfileFromCache === "function") _injectProfileFromCache();
  if (typeof _injectAvatarToProfile === "function") _injectAvatarToProfile();
}

function toggleRenameInput() {
  const form = document.getElementById("upv2-rename-form");
  const nameDisplay = document.getElementById("upv2-name-display");
  const renameBtn = document.querySelector(".upv2-rename-btn");
  if (!form) return;
  const isHidden = form.style.display === "none";
  form.style.display = isHidden ? "flex" : "none";
  if (nameDisplay) nameDisplay.style.display = isHidden ? "none" : "";
  if (renameBtn) renameBtn.style.display = isHidden ? "none" : "";
  if (isHidden) {
    const input = document.getElementById("upv2-rename-input");
    if (input) {
      input.focus();
      input.select();
    }
  }
}

async function saveDisplayName() {
  const input = document.getElementById("upv2-rename-input");
  if (!input) return;
  const newName = input.value.trim();
  if (!newName) {
    showToast("Nama tidak boleh kosong", "warn");
    return;
  }
  if (newName.length > 30) {
    showToast("Maksimal 30 karakter", "warn");
    return;
  }

  const saveBtn = document.querySelector(".upv2-rename-save");
  if (saveBtn) {
    saveBtn.disabled = true;
    saveBtn.textContent = "Menyimpan...";
  }

  try {
    const { error } = await supa
      .from("user_profile")
      .upsert(
        {
          user_id: currentUser.id,
          display_name: newName,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );
    if (error) throw error;

    /* Update cache lokal */
    if (typeof _profileCache !== "undefined" && _profileCache) {
      _profileCache.display_name = newName;
    }

    /* Update tampilan */
    const nameDisplay = document.getElementById("upv2-name-display");
    if (nameDisplay) nameDisplay.textContent = newName;
    toggleRenameInput();
    showToast("Nama berhasil diubah!", "ok");
  } catch (e) {
    showToast("Gagal menyimpan: " + e.message, "err");
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = "Simpan";
    }
  }
}

/* ── Google Login (from login screen) ── */
async function doGoogleLoginScreen() {
  const btn = document.getElementById("btn-login");
  const msg = document.getElementById("login-msg");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Membuka Google...';
  const { error } = await supa.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: "https://mandarin-journey.vercel.app/" },
  });
  if (error) {
    btn.disabled = false;
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg"><path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/><path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853"/><path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/><path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z" fill="#EA4335"/></svg> Masuk dengan Google`;
    if (msg) msg.textContent = "Gagal: " + error.message;
  }
}

/* ── Google Login (from auth modal) ── */
async function doGoogleLogin() {
  const btn = document.getElementById("btn-google-login");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Membuka Google...';
  const { error } = await supa.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: "https://mandarin-journey.vercel.app/" },
  });
  if (error) {
    btn.disabled = false;
    btn.innerHTML = `<svg width="18" height="18" viewBox="0 0 18 18" xmlns="http://www.w3.org/2000/svg"><path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/><path d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.908-2.259c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332A8.997 8.997 0 0 0 9 18z" fill="#34A853"/><path d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A8.996 8.996 0 0 0 0 9c0 1.452.348 2.827.957 4.042l3.007-2.332z" fill="#FBBC05"/><path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0A8.997 8.997 0 0 0 .957 4.958L3.964 6.29C4.672 4.163 6.656 3.58 9 3.58z" fill="#EA4335"/></svg> Masuk dengan Google`;
    const msg = document.getElementById("auth-msg");
    if (msg) {
      msg.className = "auth-msg err";
      msg.textContent = "Gagal: " + error.message;
    }
  }
}

/* ── Logout ── */
async function doLogout() {
  kosvokData = [];
  kosInitialized = false;
  kosSetsCache = null;
  _quizSetsCache = null;
  _kalSetsCache = null;
  _hanziSetsCache = null;
  _hanziCache && Object.keys(_hanziCache).forEach((k) => delete _hanziCache[k]);
  _gramSetsCache = null;
  _ceritaSetsCache = null;
  _ceritaTotalCount = null;
  if (typeof _streakRecordedDate !== "undefined") _streakRecordedDate = null;
  Object.keys(hanziScores).forEach((k) => delete hanziScores[k]);
  Object.keys(gramScores).forEach((k) => delete gramScores[k]);
  Object.keys(ceritaScores).forEach((k) => delete ceritaScores[k]);
  Object.keys(fcScores).forEach((k) => delete fcScores[k]);
  lsSet(LS_GRAM_STATE, {});

  if (typeof resetLevelCache === "function") resetLevelCache();
  if (typeof resetAvatarCache === "function") resetAvatarCache();
  if (typeof resetProfileCache === "function") resetProfileCache();
  if (typeof resetGlobalSearchCache === "function") resetGlobalSearchCache();

  await supa.auth.signOut();
}