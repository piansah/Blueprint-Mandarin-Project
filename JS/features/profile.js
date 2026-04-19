/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PROFILE.JS — Profile Screen
   Dipanggil dari navigation.js saat showScreen('profile-screen')
   XP & Level SELALU diambil dari _calcUserXP() / _currentStreak
   di dashboard.js — tidak ada perhitungan ulang di sini.
   SVG icons → semua dari assets/icons.js
   ============================================================ */

/* ── State ── */
let _profLoaded = false;
let _profData = null; // cache dari Supabase
let _profStats = {};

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
      : Promise.resolve(),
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
      .select("display_name, selected_avatar")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    _profData = !error && data ? data : {};
  } catch (e) {
    console.error("_loadProfileData:", e);
    _profData = {};
  }
}

/* Kumpulkan stats — XP & level diambil langsung dari dashboard.js */
async function _loadProfileStats() {
  if (!currentUser) return;
  try {
    const xp = typeof _calcUserXP === "function" ? _calcUserXP() : 0;
    const level = typeof calcLevel === "function" ? calcLevel(xp) : 1;
    const streak = typeof _currentStreak !== "undefined" ? _currentStreak : 0;

    const { data: progress, error: progErr } = await supa
      .from("user_card_progress")
      .select("card_id")
      .eq("user_id", currentUser.id);
    if (progErr) console.error("user_card_progress:", progErr);
    const kosakataCount = progress ? progress.length : 0;

    const { data: scores } = await supa
      .from("user_scores")
      .select("key, score, type")
      .eq("user_id", currentUser.id);
    const allScores = scores || [];
    const sesiCount = allScores.length;
    const quizRows = allScores.filter(
      (r) => r.type === "quiz" && r.score != null,
    );
    const akurasi = quizRows.length
      ? Math.round(
          quizRows.reduce((s, r) => s + (r.score || 0), 0) / quizRows.length,
        )
      : 0;

    let rank = "--";
    try {
      const { data: allUsers } = await supa
        .from("user_scores")
        .select("user_id, score, type");

      if (allUsers) {
        const xpMap = new Map();
        allUsers.forEach((r) => {
          if (!xpMap.has(r.user_id)) xpMap.set(r.user_id, []);
          xpMap.get(r.user_id).push({ type: r.type, score: r.score });
        });
        const xpTotals = new Map();
        for (const [uid, rows] of xpMap.entries()) {
          xpTotals.set(uid, _xpFromScoresRows(rows));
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

function _xpFromScoresRows(rows) {
  const XP_HIGH = 36,
    XP_MID = 18,
    XP_LOW = 9,
    XP_FLAT = 36,
    XP_CAP = 36;
  const xpFromScore = (score) =>
    score >= 80 ? XP_HIGH : score >= 60 ? XP_MID : XP_LOW;
  let xp = 0;
  rows.forEach(({ type, score }) => {
    if (type === "quiz" || type === "kal" || type === "grammar") {
      xp += xpFromScore(score);
    } else if (type === "hanzi") {
      if (score >= 100) xp += XP_FLAT;
    } else if (type === "cerita") {
      if (score >= 95) xp += XP_FLAT;
    } else if (
      type === "fc_session" ||
      type === "nada_session" ||
      type === "speaking_session"
    ) {
      xp += Math.min(score || 0, XP_CAP);
    } else if (type === "cerita_quiz") {
      xp += score >= 80 ? 20 : score >= 60 ? 12 : 6;
    }
  });
  return xp;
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

  const { xp, level, kosakataCount, sesiCount, akurasi, rank, streak } =
    _profStats;
  const displayName =
    _profData?.display_name ||
    _profileCache?.display_name ||
    currentUser?.email?.split("@")[0] ||
    "Pelajar";
  const email = currentUser?.email || "";
  const avatarUrl =
    typeof getActiveAvatarUrl === "function" ? getActiveAvatarUrl() : "";

  const titleId = _profileCache?.title_id || null;
  const gelar =
    titleId && typeof TITLES !== "undefined"
      ? TITLES.find((t) => t.id === titleId) || TITLES[0]
      : TITLES?.[0] || { hanzi: "初学者", pinyin: "Chūxuézhě" };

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
              ${SVG_CAMERA}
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
      <div class="prof-gelar">${gelar?.hz || "初心者"} — ${gelar?.label || "Pemula"}</div>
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
        <div class="prof-stat-icon">${SVG_STREAK}</div>
        <div class="prof-stat-num">${streak}</div>
        <div class="prof-stat-lbl">Hari Streak</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">${SVG_STAR_XP}</div>
        <div class="prof-stat-num gold">${xp.toLocaleString()}</div>
        <div class="prof-stat-lbl">Total XP</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">${SVG_BOOK}</div>
        <div class="prof-stat-num blue">${kosakataCount}</div>
        <div class="prof-stat-lbl">Kosakata</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">${SVG_TROPHY}</div>
        <div class="prof-stat-num">${sesiCount}</div>
        <div class="prof-stat-lbl">Sesi Belajar</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">${SVG_TARGET}</div>
        <div class="prof-stat-num">${akurasi > 0 ? akurasi + "%" : "--"}</div>
        <div class="prof-stat-lbl">Akurasi Quiz</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">${SVG_RANK}</div>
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

  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      const fill = document.getElementById("prof-xp-fill");
      if (fill) fill.style.width = Math.min(xpPct, 100) + "%";
    }),
  );
}

function _xpProgressInfo(level, xp) {
  if (typeof XP_PER_LEVEL !== "undefined") {
    const xpPrev = XP_PER_LEVEL[level - 1] || 0;
    const xpNext = XP_PER_LEVEL[level] || 0;
    return { xpForNext: xpNext - xpPrev, xpPrev };
  }
  const xpPrev = (level - 1) * 500;
  return { xpForNext: 500, xpPrev };
}

function _buildBadgeCountHTML() {
  if (typeof BADGES === "undefined" || !Array.isArray(BADGES)) return "";
  const unlockedIds = new Set(
    _profileCache && _profileCache.badges ? _profileCache.badges : [],
  );
  const earned = BADGES.filter((b) => unlockedIds.has(b.id)).length;
  if (earned === 0) return "";
  return `<span class="prof-badge-count">${earned} / ${BADGES.length}</span>`;
}

function _buildBadgesHTML() {
  if (typeof BADGES === "undefined" || !Array.isArray(BADGES)) {
    return '<div class="prof-empty">Data lencana tidak tersedia.</div>';
  }

  const unlockedIds = new Set(
    _profileCache && _profileCache.badges ? _profileCache.badges : [],
  );
  const earnedCount = BADGES.filter((b) => unlockedIds.has(b.id)).length;

  if (earnedCount === 0) {
    return `
      <div class="prof-badge-placeholder">
        <div class="prof-badge-placeholder-icon">🏅</div>
        <div class="prof-badge-placeholder-text">Belum ada lencana diraih</div>
        <div class="prof-badge-placeholder-sub">Terus belajar untuk membuka lencana pertamamu!</div>
      </div>`;
  }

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
  const old = document.getElementById("prof-logout-modal");
  if (old) old.remove();

  const modal = document.createElement("div");
  modal.id = "prof-logout-modal";
  modal.innerHTML = `
    <div class="prof-modal-backdrop" onclick="_profHideLogoutConfirm()"></div>
    <div class="prof-modal-box">
      <div class="prof-modal-icon">${SVG_LOGOUT}</div>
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

/* ── Ganti ikon header → ikon logout ── */
function _profSetHeaderLogoutBtn() {
  const btn = document.querySelector("#profile-screen .prof-edit-btn");
  if (!btn) return;
  btn.title = "Logout";
  btn.setAttribute("onclick", "_profDoLogout()");
  btn.innerHTML = SVG_LOGOUT;
}

/* ══════════════════════════════════════════
   RESET SAAT LOGOUT
══════════════════════════════════════════ */

function resetProfileCache() {
  _profLoaded = false;
  _profData = null;
  _profStats = {};
}
