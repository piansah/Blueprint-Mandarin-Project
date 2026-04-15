/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PROFILE.JS — Profile Screen
   Dipanggil dari navigation.js saat showScreen('profile-screen')
   ============================================================ */

/* ── State ── */
let _profLoaded = false;
let _profData = null; // cache dari Supabase

/* ── Entry point ── */
async function initProfileScreen() {
  _profSetHeaderLogoutBtn();
  if (!currentUser) {
    _renderProfileGuest();
    return;
  }
  _renderProfileSkeleton();
  await Promise.all([
    _loadProfileData(),
    _loadProfileStats(),
    typeof initAvatarSystem === "function"
      ? initAvatarSystem()
      : Promise.resolve(), // ← TAMBAH
  ]);
  _renderProfileFull();
}

/* ══════════════════════════════════════════
   DATA LOADING
══════════════════════════════════════════ */

async function _loadProfileData() {
  if (!currentUser) return;
  try {
    const { data, error } = await supa
      .from("user_profile")
      .select("display_name, selected_avatar, title_id")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (!error && data) {
      _profData = data;
    } else {
      _profData = {};
    }
  } catch (e) {
    console.error("_loadProfileData:", e);
    _profData = {};
  }
}

/* Kumpulkan stats dari data lokal + Supabase */
let _profStats = {};

async function _loadProfileStats() {
  if (!currentUser) return;
  try {
    // XP & level dari level.js
    const xp = typeof _calcUserXP === "function" ? _calcUserXP() : 0;
    const level = typeof calcLevel === "function" ? calcLevel(xp) : 1;

    // ═══════════════════════════════════════════════════════════
    // PERBAIKAN: Ambil semua progress user, hitung length-nya
    // ═══════════════════════════════════════════════════════════
    const { data: progress, error: progErr } = await supa
      .from("user_card_progress")
      .select("card_id") // ← HAPUS head:true, ambil data array
      .eq("user_id", currentUser.id);

    // Hitung jumlah kartu dari panjang array
    const kosakataCount = progress ? progress.length : 0;

    if (progErr) {
      console.error("Failed to load user_card_progress:", progErr);
    }

    // Ambil semua scores user — untuk sesi belajar, akurasi, dll
    const { data: scores } = await supa
      .from("user_scores")
      .select("key, score, type")
      .eq("user_id", currentUser.id);

    const allScores = scores || [];

    // Sesi belajar = total semua baris score
    const sesiCount = allScores.length;

    // Akurasi quiz = rata-rata score dari type quiz
    const quizRows = allScores.filter(
      (r) => r.type === "quiz" && r.score != null,
    );
    const akurasi = quizRows.length
      ? Math.round(
          quizRows.reduce((s, r) => s + (r.score || 0), 0) / quizRows.length,
        )
      : 0;

    // Peringkat — sinkron dengan period aktif di sosial.js (week / month)
    let rank = "--";
    try {
      // Baca period aktif dari DOM tombol sosial (sama persis dengan sosial.js)
      // Fallback ke "week" jika tidak bisa ditentukan
      const activePeriodEl = document.querySelector(".period-tab.active");
      const activePeriod = activePeriodEl?.dataset?.period || "week";

      // Tentukan startDate berdasarkan period
      let startDate = null;
      const now = new Date();
      if (activePeriod === "week") {
        startDate = new Date(now);
        startDate.setDate(now.getDate() - 7);
      } else if (activePeriod === "month") {
        startDate = new Date(now);
        startDate.setDate(now.getDate() - 30);
      }

      // Ambil semua scores dalam period (filter by updated_at jika ada startDate)
      let allUsersQuery = supa
        .from("user_scores")
        .select("user_id, score, type");
      if (startDate) {
        allUsersQuery = allUsersQuery.gte(
          "updated_at",
          startDate.toISOString(),
        );
      }
      const { data: allUsers } = await allUsersQuery;

      if (allUsers) {
        // Gunakan calculateXPFromScores jika tersedia (sama dengan sosial.js),
        // fallback ke penjumlahan sederhana
        const calcXP =
          typeof calculateXPFromScores === "function"
            ? (rows) => calculateXPFromScores(rows)
            : (rows) => rows.reduce((s, r) => s + (r.score || 0), 0);

        // Kelompokkan per user_id
        const xpMap = new Map();
        allUsers.forEach((r) => {
          if (!xpMap.has(r.user_id)) xpMap.set(r.user_id, []);
          xpMap.get(r.user_id).push({ type: r.type, score: r.score });
        });

        // Hitung XP tiap user
        const xpTotals = new Map();
        for (const [uid, rows] of xpMap.entries()) {
          xpTotals.set(uid, calcXP(rows));
        }

        const myXP = xpTotals.get(currentUser.id) || 0;
        const higher = Array.from(xpTotals.values()).filter(
          (v) => v > myXP,
        ).length;
        rank = `#${higher + 1}`;
      }
    } catch (e) {
      rank = "--";
    }

    // Streak
    const streak = typeof _currentStreak !== "undefined" ? _currentStreak : 0;

    _profStats = {
      xp,
      level,
      kosakataCount,
      sesiCount,
      akurasi,
      rank,
      streak,
      allScores,
    };

    // Debug: lihat hasilnya di console
    console.log("Profile Stats:", { kosakataCount, sesiCount, xp });
  } catch (e) {
    console.error("_loadProfileStats:", e);
    _profStats = {
      xp: 0,
      level: 1,
      kosakataCount: 0,
      sesiCount: 0,
      akurasi: 0,
      rank: "--",
      streak: 0,
      allScores: [],
    };
  }
}

/* ══════════════════════════════════════════
   RENDER HELPERS
══════════════════════════════════════════ */

function _renderProfileGuest() {
  const scroll = document.getElementById("prof-scroll");
  if (!scroll) return;
  scroll.innerHTML = `
    <div class="prof-guest-wrap">
      <div class="prof-guest-icon">🌟</div>
      <div class="prof-guest-title">Belum Login</div>
      <div class="prof-guest-sub">Login untuk melihat profil, lencana,<br>dan progress belajarmu.</div>
      <button class="prof-guest-btn" onclick="openAuthModal()">Login / Daftar</button>
    </div>`;
}

function _renderProfileSkeleton() {
  const scroll = document.getElementById("prof-scroll");
  if (!scroll) return;
  scroll.innerHTML = `
    <div class="prof-hero">
      <div style="width:76px;height:76px;border-radius:50%;" class="prof-skeleton"></div>
      <div style="width:120px;height:18px;margin-top:8px;" class="prof-skeleton"></div>
      <div style="width:160px;height:12px;" class="prof-skeleton"></div>
    </div>
    <div class="prof-xp-section">
      <div style="width:100%;height:6px;" class="prof-skeleton"></div>
    </div>
    <div class="prof-stats-grid">
      ${Array(6).fill('<div class="prof-stat-cell"><div style="width:40px;height:16px;" class="prof-skeleton"></div><div style="width:56px;height:10px;margin-top:4px;" class="prof-skeleton"></div></div>').join("")}
    </div>`;
}

function _renderProfileFull() {
  const scroll = document.getElementById("prof-scroll");
  if (!scroll) return;

  const {
    xp,
    level,
    kosakataCount,
    sesiCount,
    akurasi,
    rank,
    streak,
    allScores,
  } = _profStats;
  const displayName =
    _profData?.display_name ||
    _profileCache?.display_name ||
    currentUser?.email?.split("@")[0] ||
    "Pelajar";
  const email = currentUser?.email || "";
  const avatarUrl =
    typeof getActiveAvatarUrl === "function" ? getActiveAvatarUrl() : "";

  // Gelar dari level.js
  // BENAR — ambil dari _profileCache.title_id via TITLES (level.js)
  const titleId = _profileCache?.title_id || null;
  const gelar =
    titleId && typeof TITLES !== "undefined"
      ? TITLES.find((t) => t.id === titleId) || TITLES[0]
      : TITLES?.[0] || { hanzi: "初学者", pinyin: "Chūxuézhě" };

  // XP progress ke level berikutnya
  const { xpForNext, xpPrev } = _xpProgressInfo(level, xp);
  const xpPct =
    xpForNext > 0 ? Math.round(((xp - xpPrev) / xpForNext) * 100) : 100;
  const xpLeft = xpForNext > 0 ? xpPrev + xpForNext - xp : 0;

  scroll.innerHTML = `
    <!-- HERO -->
    <div class="prof-hero">
      <div class="prof-avatar-wrap" onclick="openAvatarPicker()">
        <div class="prof-avatar-ring">
          <div class="prof-avatar-inner" id="prof-avatar-inner">
            ${
              avatarUrl
                ? `<img src="${avatarUrl}" alt="Avatar">`
                : `<span>${gelar?.hanzi?.[0] || "初"}</span>`
            }
            <div class="prof-avatar-overlay">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/>
                <circle cx="12" cy="13" r="4"/>
              </svg>
            </div>
          </div>
        </div>
        <div class="prof-level-badge">Lv ${level}</div>
      </div>
      <div class="prof-name-wrap">
        <div class="prof-name" id="prof-name" onclick="_profStartEditName()">${_escHtml(displayName)}</div>
        <input type="text" class="prof-name-input" id="prof-name-input" value="${_escHtml(displayName)}"
          onkeydown="if(event.key==='Enter')_profSaveName()" maxlength="30">
        <button class="prof-name-save" id="prof-name-save" onclick="_profSaveName()">✓</button>
      </div>
      <div class="prof-email">${_escHtml(email)}</div>
      ${_buildGelarPickerHTML(titleId, level)}
    </div>

    <!-- XP BAR -->
    <div class="prof-xp-section">
      <div class="prof-xp-label-row">
        <span class="prof-xp-label">XP Progress</span>
        <span class="prof-xp-val">${xp.toLocaleString()} XP</span>
      </div>
      <div class="prof-xp-bar">
        <div class="prof-xp-fill" id="prof-xp-fill" style="width:0%"></div>
      </div>
      <div class="prof-xp-next">
        ${xpLeft > 0 ? `${xpLeft.toLocaleString()} XP lagi ke Level ${level + 1}` : "Level Maksimum 🎉"}
      </div>
    </div>

    <!-- STATS GRID -->
    <div class="prof-stats-grid">
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M16 3C16 3 10 10 10 17C10 20.3 12.7 23 16 23C19.3 23 22 20.3 22 17C22 10 16 3 16 3Z" fill="#ef4444"/>
            <path d="M16 10C16 10 13 14 13 17.5C13 19.4 14.3 21 16 21C17.7 21 19 19.4 19 17.5C19 14 16 10 16 10Z" fill="#dc2626"/>
            <path d="M16 16C16 16 14.5 17.5 14.5 18.8C14.5 19.7 15.2 20.5 16 20.5C16.8 20.5 17.5 19.7 17.5 18.8C17.5 17.5 16 16 16 16Z" fill="#fca5a5"/>
          </svg>
        </div>
        <div class="prof-stat-num">${streak}</div>
        <div class="prof-stat-lbl">Hari Streak</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M16 4L19.6 11.5L28 12.7L22 18.5L23.5 27L16 23.1L8.5 27L10 18.5L4 12.7L12.4 11.5L16 4Z" fill="#fef08a"/>
            <path d="M16 4L19.6 11.5L28 12.7L22 18.5L23.5 27L16 23.1V4Z" fill="#eab308"/>
            <path d="M16 8L18.5 13.2L24 14L20 17.8L21 23L16 20.3L11 23L12 17.8L8 14L13.5 13.2L16 8Z" fill="#fde047"/>
          </svg>
        </div>
        <div class="prof-stat-num gold">${xp.toLocaleString()}</div>
        <div class="prof-stat-lbl">Total XP</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M6 8C6 8 10 7 16 9V26C10 24 6 25 6 25V8Z" fill="#bfdbfe"/>
            <path d="M26 8C26 8 22 7 16 9V26C22 24 26 25 26 25V8Z" fill="#60a5fa"/>
            <path d="M16 9V26" stroke="#3b82f6" stroke-width="1.2"/>
            <path d="M9 12C10.5 11.5 12 11.3 14 11.5" stroke="#3b82f6" stroke-width="1.2" stroke-linecap="round"/>
            <path d="M9 15C10.5 14.5 12 14.3 14 14.5" stroke="#3b82f6" stroke-width="1.2" stroke-linecap="round"/>
            <path d="M18 12C19.5 11.5 21.5 11.5 23 12" stroke="#1d4ed8" stroke-width="1.2" stroke-linecap="round"/>
            <path d="M18 15C19.5 14.5 21.5 14.5 23 15" stroke="#1d4ed8" stroke-width="1.2" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="prof-stat-num blue">${kosakataCount}</div>
        <div class="prof-stat-lbl">Kosakata</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="9" y="6" width="14" height="3" rx="1.5" fill="#99f6e4"/>
            <rect x="9" y="23" width="14" height="3" rx="1.5" fill="#2dd4bf"/>
            <path d="M11 9C11 9 12 15 16 17C20 15 21 9 21 9H11Z" fill="#99f6e4"/>
            <path d="M11 23C11 23 12 17 16 17C20 17 21 23 21 23H11Z" fill="#2dd4bf"/>
            <path d="M13.5 20C14.5 18.5 16 18 16 18C16 18 17.5 18.5 18.5 20" stroke="#0f766e" stroke-width="1" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="prof-stat-num">${sesiCount}</div>
        <div class="prof-stat-lbl">Sesi Belajar</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="16" cy="16" r="11" fill="#ede9fe"/>
            <circle cx="16" cy="16" r="7" fill="#c4b5fd"/>
            <circle cx="16" cy="16" r="3.5" fill="#a78bfa"/>
            <circle cx="16" cy="16" r="1.2" fill="#fff"/>
            <path d="M16 5V8M16 24V27M5 16H8M24 16H27" stroke="#7c3aed" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
        </div>
        <div class="prof-stat-num">${akurasi > 0 ? akurasi + "%" : "--"}</div>
        <div class="prof-stat-lbl">Akurasi Quiz</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="28" height="28" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M10 7H22V17C22 20.3 19.3 23 16 23C12.7 23 10 20.3 10 17V7Z" fill="#fbcfe8"/>
            <path d="M16 7H22V17C22 20.3 19.3 23 16 23V7Z" fill="#f472b6"/>
            <path d="M7 9H10V15C10 15 8 14 7 12V9Z" fill="#fbcfe8"/>
            <path d="M25 9H22V15C22 15 24 14 25 12V9Z" fill="#f9a8d4"/>
            <rect x="13" y="23" width="6" height="3" fill="#f472b6"/>
            <rect x="11" y="26" width="10" height="2" rx="1" fill="#ec4899"/>
          </svg>
        </div>
        <div class="prof-stat-num">${rank}</div>
        <div class="prof-stat-lbl">Peringkat</div>
      </div>
    </div>

    <!-- LENCANA -->
    <div class="prof-section" style="border-bottom:none">
      <div class="prof-section-header">
        <div class="prof-section-title">Lencana Diraih</div>
        ${_buildBadgeCountHTML()}
      </div>
      <div class="prof-badge-grid" id="prof-badge-grid">
        ${_buildBadgesHTML()}
      </div>
    </div>

    <div style="height:16px;"></div>
  `;

  // Animasi XP bar
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const fill = document.getElementById("prof-xp-fill");
      if (fill) fill.style.width = Math.min(xpPct, 100) + "%";
    }),
  );
}

/* ── XP progress info (butuh xpPerLevel dari level.js kalau ada) ── */
function _xpProgressInfo(level, xp) {
  // Pakai fungsi level.js kalau tersedia
  if (typeof XP_PER_LEVEL !== "undefined") {
    const xpPrev = XP_PER_LEVEL[level - 1] || 0;
    const xpNext = XP_PER_LEVEL[level] || 0;
    return { xpForNext: xpNext - xpPrev, xpPrev };
  }
  // Fallback linear 500 XP per level
  const xpPrev = (level - 1) * 500;
  return { xpForNext: 500, xpPrev };
}

/* ── Hitung badge count untuk label pill ── */
function _buildBadgeCountHTML() {
  if (typeof BADGES === "undefined" || !Array.isArray(BADGES)) return "";
  const unlockedIds = new Set(
    _profileCache && _profileCache.badges ? _profileCache.badges : [],
  );
  const earned = BADGES.filter((b) => unlockedIds.has(b.id)).length;
  if (earned === 0) return "";
  return `<span class="prof-badge-count">${earned} / ${BADGES.length}</span>`;
}

/* ── Bangun HTML lencana dari BADGES (level.js) + _profileCache ── */
function _buildBadgesHTML() {
  if (typeof BADGES === "undefined" || !Array.isArray(BADGES)) {
    return '<div class="prof-empty">Data lencana tidak tersedia.</div>';
  }

  const unlockedIds = new Set(
    _profileCache && _profileCache.badges ? _profileCache.badges : [],
  );
  const earnedCount = BADGES.filter((b) => unlockedIds.has(b.id)).length;

  // Placeholder jika belum ada satu pun
  if (earnedCount === 0) {
    return `
      <div class="prof-badge-placeholder">
        <div class="prof-badge-placeholder-icon">🏅</div>
        <div class="prof-badge-placeholder-text">Belum ada lencana diraih</div>
        <div class="prof-badge-placeholder-sub">Terus belajar untuk membuka lencana pertamamu!</div>
      </div>`;
  }

  // Kelompokkan per kategori
  const CAT_LABELS = {
    streak: "🔥 Streak",
    kosakata: "📖 Kosakata",
    sesi: "⏱ Sesi Belajar",
    xp: "⭐ XP",
  };

  const groups = {};
  for (const b of BADGES) {
    if (!groups[b.cat]) groups[b.cat] = [];
    groups[b.cat].push(b);
  }

  let html = "";
  for (const [cat, badges] of Object.entries(groups)) {
    // Cek apakah ada yang earned di kategori ini — skip kategori yang semua locked
    const hasEarned = badges.some((b) => unlockedIds.has(b.id));
    if (!hasEarned) continue;

    html += `<div class="prof-badge-cat-label">${CAT_LABELS[cat] || cat}</div>`;
    html += '<div class="prof-badge-row">';
    for (const b of badges) {
      const earned = unlockedIds.has(b.id);
      html += `
        <div class="prof-badge ${earned ? "earned" : "locked"}" title="${b.label}: ${b.desc}">
          <div class="prof-badge-icon">${b.hanzi}</div>
          <div class="prof-badge-info">
            <div class="prof-badge-name">${b.label}</div>
            <div class="prof-badge-desc">${b.desc}</div>
          </div>
          ${earned ? '<div class="prof-badge-dot"></div>' : ""}
        </div>`;
    }
    html += "</div>";
  }

  return html;
}

/* ── Escape HTML ── */
function _escHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/* ══════════════════════════════════════════
   EDIT NAMA INLINE
══════════════════════════════════════════ */

function _profStartEditName() {
  const nameEl = document.getElementById("prof-name");
  const inputEl = document.getElementById("prof-name-input");
  const saveEl = document.getElementById("prof-name-save");
  if (!nameEl || !inputEl) return;
  nameEl.style.display = "none";
  inputEl.style.display = "block";
  saveEl.style.display = "block";
  inputEl.value = nameEl.textContent.trim();
  inputEl.focus();
  inputEl.select();
}

async function _profSaveName() {
  const nameEl = document.getElementById("prof-name");
  const inputEl = document.getElementById("prof-name-input");
  const saveEl = document.getElementById("prof-name-save");
  if (!inputEl || !currentUser) return;

  const newName = inputEl.value.trim();
  if (!newName) return;

  if (nameEl) nameEl.textContent = newName;
  inputEl.style.display = "none";
  saveEl.style.display = "none";
  if (nameEl) nameEl.style.display = "block";

  try {
    await supa.from("user_profile").upsert(
      {
        user_id: currentUser.id,
        display_name: newName,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (typeof showToast === "function") showToast("Nama disimpan!", "ok");
  } catch (e) {
    console.error("_profSaveName:", e);
    if (typeof showToast === "function")
      showToast("Gagal menyimpan nama.", "err");
  }
}

/* ══════════════════════════════════════════
   LOGOUT
══════════════════════════════════════════ */

function _profDoLogout() {
  _profShowLogoutConfirm();
}

function _profShowLogoutConfirm() {
  // Hapus modal lama kalau ada
  const old = document.getElementById("prof-logout-modal");
  if (old) old.remove();

  const modal = document.createElement("div");
  modal.id = "prof-logout-modal";
  modal.innerHTML = `
    <div class="prof-modal-backdrop" onclick="_profHideLogoutConfirm()"></div>
    <div class="prof-modal-box">
      <div class="prof-modal-icon">
        <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#e05555" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
          <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
          <polyline points="16 17 21 12 16 7"/>
          <line x1="21" y1="12" x2="9" y2="12"/>
        </svg>
      </div>
      <div class="prof-modal-title">Keluar?</div>
      <div class="prof-modal-sub">Kamu yakin ingin logout dari akun ini?</div>
      <div class="prof-modal-actions">
        <button class="prof-modal-cancel" onclick="_profHideLogoutConfirm()">Batal</button>
        <button class="prof-modal-confirm" onclick="_profConfirmLogout()">Logout</button>
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  requestAnimationFrame(() => modal.classList.add("visible"));
}

function _profHideLogoutConfirm() {
  const modal = document.getElementById("prof-logout-modal");
  if (!modal) return;
  modal.classList.remove("visible");
  setTimeout(() => modal.remove(), 200);
}

function _profConfirmLogout() {
  _profHideLogoutConfirm();
  if (typeof doLogout === "function") doLogout();
}

/* ── Ganti ikon pensil header → ikon logout ── */
function _profSetHeaderLogoutBtn() {
  const btn = document.querySelector("#profile-screen .prof-edit-btn");
  if (!btn) return;
  btn.title = "Logout";
  btn.setAttribute("onclick", "_profDoLogout()");
  btn.innerHTML = `
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#e05555" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
      <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/>
      <polyline points="16 17 21 12 16 7"/>
      <line x1="21" y1="12" x2="9" y2="12"/>
    </svg>`;
}

/* ══════════════════════════════════════════
   GELAR PICKER (Fitur 5)
══════════════════════════════════════════ */

function _buildGelarPickerHTML(currentTitleId, level) {
  if (typeof TITLES === "undefined" || !Array.isArray(TITLES)) {
    return `<div class="prof-gelar">${TITLES?.[0]?.hanzi || "初学者"}</div>`;
  }

  const unlockedTitles = TITLES.filter((t) => level >= t.level);

  if (unlockedTitles.length <= 1) {
    const g = unlockedTitles[0] || TITLES[0];
    return `<div class="prof-gelar">${g.hanzi} — ${g.label}</div>`;
  }

  const active =
    TITLES.find((t) => t.id === currentTitleId) || unlockedTitles[0];

  return `
    <div class="prof-gelar-picker-wrap" id="prof-gelar-picker-wrap">
      <div class="prof-gelar prof-gelar-trigger"
           id="prof-gelar-trigger"
           onclick="_profToggleGelarPicker()"
           title="Tap untuk ganti gelar">
        ${active.hanzi} — ${active.label}
        <span class="prof-gelar-chevron">›</span>
      </div>
      <div class="prof-gelar-dropdown" id="prof-gelar-dropdown" style="display:none;">
        <div class="prof-gelar-dropdown-title">Pilih Gelar</div>
        ${unlockedTitles
          .map(
            (t) => `
          <div class="prof-gelar-option ${t.id === (currentTitleId || unlockedTitles[0].id) ? "active" : ""}"
               onclick="_profSelectGelar('${t.id}')">
            <span class="prof-gelar-option-hanzi">${t.hanzi}</span>
            <span class="prof-gelar-option-label">${t.label}</span>
            ${t.id === (currentTitleId || unlockedTitles[0].id) ? '<span class="prof-gelar-option-check">✓</span>' : ""}
          </div>`,
          )
          .join("")}
      </div>
    </div>`;
}

function _profToggleGelarPicker() {
  const dropdown = document.getElementById("prof-gelar-dropdown");
  const trigger = document.getElementById("prof-gelar-trigger");
  if (!dropdown) return;

  const isOpen = dropdown.style.display === "block";
  dropdown.style.display = isOpen ? "none" : "block";
  if (trigger) trigger.classList.toggle("open", !isOpen);
}

async function _profSelectGelar(titleId) {
  const dropdown = document.getElementById("prof-gelar-dropdown");
  const trigger = document.getElementById("prof-gelar-trigger");
  if (dropdown) dropdown.style.display = "none";
  if (trigger) trigger.classList.remove("open");

  if (!currentUser || typeof TITLES === "undefined") return;

  const chosen = TITLES.find((t) => t.id === titleId);
  if (!chosen) return;

  // Update UI optimistic
  if (trigger) {
    trigger.innerHTML = `${chosen.hanzi} — ${chosen.label} <span class="prof-gelar-chevron">›</span>`;
  }

  // Simpan ke Supabase
  try {
    const { error } = await supa
      .from("user_profile")
      .upsert(
        { user_id: currentUser.id, title_id: titleId, updated_at: new Date().toISOString() },
        { onConflict: "user_id" },
      );
    if (error) throw error;

    if (typeof _profileCache !== "undefined" && _profileCache) {
      _profileCache.title_id = titleId;
    }

    if (typeof showToast === "function") showToast("Gelar diperbarui! " + chosen.hanzi, "ok");
  } catch (e) {
    console.error("_profSelectGelar:", e);
    if (typeof showToast === "function") showToast("Gagal menyimpan gelar.", "err");
  }
}

// Tutup dropdown saat klik di luar
document.addEventListener("click", function (e) {
  const wrap = document.getElementById("prof-gelar-picker-wrap");
  if (wrap && !wrap.contains(e.target)) {
    const dropdown = document.getElementById("prof-gelar-dropdown");
    const trigger = document.getElementById("prof-gelar-trigger");
    if (dropdown) dropdown.style.display = "none";
    if (trigger) trigger.classList.remove("open");
  }
});



function resetProfileCache() {
  _profLoaded = false;
  _profData = null;
  _profStats = {};
}