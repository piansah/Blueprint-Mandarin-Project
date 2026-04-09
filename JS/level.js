/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   LEVEL.JS — Level System, Titles (Gelar), Badges (Lencana)
   ============================================================
   Dipanggil dari dashboard.js:
     - calcLevel(userXP)         → angka level 1–100
     - calcTier(level)           → { label, color } untuk warna stat card
     - checkBadgeUnlock(userXP)  → cek & simpan badge + gelar ke user_profile
   ============================================================ */

/* ══════════════════════════════════════════════
   1. LEVEL THRESHOLDS
   Level 1–100, berbasis XP absolut.
   Formula: level bertambah 1 tiap XP_PER_LEVEL XP.
   Tapi kita pakai pendekatan dinamis dari maxXP di dashboard.js.
   calcLevel() menerima userXP dan mengembalikan level 1–100.
══════════════════════════════════════════════ */

function calcLevel(userXP) {
  if (!userXP || userXP <= 0) return 1;
  const maxXP = typeof _calcMaxXP === "function" ? _calcMaxXP() : 10000;
  if (maxXP <= 0) return 1;
  return Math.min(100, Math.max(1, Math.floor((userXP / maxXP) * 100)));
}

/* ══════════════════════════════════════════════
   2. TIER SYSTEM — warna level di stat card
   Setiap 20 level naik tier.
══════════════════════════════════════════════ */

const TIERS = [
  { minLevel: 1, label: "Pemula", color: "#9999bb" }, // dim2
  { minLevel: 21, label: "Pelajar", color: "#60a5fa" }, // blue
  { minLevel: 41, label: "Mahir", color: "#4ade80" }, // green
  { minLevel: 61, label: "Ahli", color: "#e8c96d" }, // gold
  { minLevel: 81, label: "Master", color: "#f97316" }, // orange
];

function calcTier(level) {
  let tier = TIERS[0];
  for (const t of TIERS) {
    if (level >= t.minLevel) tier = t;
  }
  return tier;
}

/* ══════════════════════════════════════════════
   3. GELAR — 10 gelar, unlock tiap 10 level
   Tema: perjalanan seorang perantau yang belajar
   bahasa & budaya Tionghoa dari nol hingga mahir.
══════════════════════════════════════════════ */

const TITLES = [
  {
    level: 10,
    id: "t1",
    hanzi: "初学者",
    pinyin: "Chūxuézhě",
    label: "Pemula",
    desc: "Langkah pertama selalu yang paling berani.",
  },
  {
    level: 20,
    id: "t2",
    hanzi: "学习者",
    pinyin: "Xuéxízhě",
    label: "Pelajar",
    desc: "Konsisten adalah kunci segala kemajuan.",
  },
  {
    level: 30,
    id: "t3",
    hanzi: "进步者",
    pinyin: "Jìnbùzhě",
    label: "Berkembang",
    desc: "Setiap hari sedikit lebih baik dari kemarin.",
  },
  {
    level: 40,
    id: "t4",
    hanzi: "熟练者",
    pinyin: "Shúliànzhě",
    label: "Terlatih",
    desc: "Tangan yang sering berlatih tidak pernah lupa.",
  },
  {
    level: 50,
    id: "t5",
    hanzi: "中坚者",
    pinyin: "Zhōngjiānzhě",
    label: "Menengah",
    desc: "Separuh perjalanan — yang paling berharga.",
  },
  {
    level: 60,
    id: "t6",
    hanzi: "精通者",
    pinyin: "Jīngtōngzhě",
    label: "Mahir",
    desc: "Kata-kata mulai mengalir seperti air.",
  },
  {
    level: 70,
    id: "t7",
    hanzi: "通晓者",
    pinyin: "Tōngxiǎozhě",
    label: "Ahli",
    desc: "Nuansa bahasa yang halus mulai terasa.",
  },
  {
    level: 80,
    id: "t8",
    hanzi: "卓越者",
    pinyin: "Zhuóyuèzhě",
    label: "Unggul",
    desc: "Melampaui batas yang pernah kamu bayangkan.",
  },
  {
    level: 90,
    id: "t9",
    hanzi: "大师级",
    pinyin: "Dàshī jí",
    label: "Pakar",
    desc: "Selangkah lagi menuju puncak.",
  },
  {
    level: 100,
    id: "t10",
    hanzi: "华语大师",
    pinyin: "Huáyǔ Dàshī",
    label: "Master Mandarin",
    desc: "万里长城，一步一步。",
  },
];

/* ══════════════════════════════════════════════
   4. BADGE / LENCANA — 9 badge, tiap 10 quiz nilai 100
   Tema: elemen & fenomena alam yang melambangkan
   ketekunan dan kesempurnaan.
══════════════════════════════════════════════ */

const BADGES = [
  {
    count: 10,
    id: "b1",
    hanzi: "初",
    label: "Langkah Pertama",
    desc: "10 quiz sempurna — awal dari segalanya.",
  },
  {
    count: 20,
    id: "b2",
    hanzi: "进",
    label: "Melangkah Maju",
    desc: "20 quiz sempurna — terus melangkah ke depan.",
  },
  {
    count: 30,
    id: "b3",
    hanzi: "成",
    label: "Mulai Terbentuk",
    desc: "30 quiz sempurna — fondasi yang kokoh.",
  },
  {
    count: 40,
    id: "b4",
    hanzi: "熟",
    label: "Semakin Fasih",
    desc: "40 quiz sempurna — tangan yang sudah terlatih.",
  },
  {
    count: 50,
    id: "b5",
    hanzi: "中",
    label: "Di Tengah Jalan",
    desc: "50 quiz sempurna — separuh perjalanan telah usai.",
  },
  {
    count: 60,
    id: "b6",
    hanzi: "通",
    label: "Menembus Batas",
    desc: "60 quiz sempurna — pemahaman yang mengalir bebas.",
  },
  {
    count: 70,
    id: "b7",
    hanzi: "精",
    label: "Semakin Presisi",
    desc: "70 quiz sempurna — ketepatan yang terasah.",
  },
  {
    count: 80,
    id: "b8",
    hanzi: "卓",
    label: "Menonjol",
    desc: "80 quiz sempurna — melampaui kebanyakan.",
  },
  {
    count: 90,
    id: "b9",
    hanzi: "极",
    label: "Hampir Puncak",
    desc: "90 quiz sempurna — ujung jari menyentuh langit.",
  },
];

/* ══════════════════════════════════════════════
   5. HITUNG PERFECT QUIZ COUNT
   Dari quizScores global — berapa yang bernilai 100.
══════════════════════════════════════════════ */

function _calcPerfectQuizCount() {
  if (typeof quizScores === "undefined") return 0;
  return Object.values(quizScores).filter((s) => s === 100).length;
}

/* ══════════════════════════════════════════════
   6. CEK & SIMPAN UNLOCK KE user_profile
   Dipanggil dari _renderLevel() di dashboard.js.
   - Baca user_profile dari Supabase
   - Bandingkan dengan threshold saat ini
   - Kalau ada yang baru unlock → simpan + toast
══════════════════════════════════════════════ */

let _profileCache = null; // cache lokal agar tidak fetch tiap render
let _profileFetchDone = false; // flag: sudah pernah fetch atau belum

async function _loadUserProfile() {
  if (!currentUser) return null;
  if (_profileCache) return _profileCache;
  const { data, error } = await supa
    .from("user_profile")
    .select("badges, title_id, perfect_quiz_count, selected_avatar")
    .eq("user_id", currentUser.id)
    .maybeSingle();
  if (error) {
    console.error("_loadUserProfile:", error);
    return null;
  }
  _profileCache = data || {
    badges: [],
    title_id: null,
    perfect_quiz_count: 0,
    selected_avatar: null,
  };
  /* Sync avatar cache */
  if (_profileCache.selected_avatar && typeof _activeAvatarId !== "undefined") {
    _activeAvatarId = _profileCache.selected_avatar;
  }
  return _profileCache;
}

async function _saveUserProfile(patch) {
  if (!currentUser) return;
  _profileCache = { ..._profileCache, ...patch };
  await supa.from("user_profile").upsert(
    {
      user_id: currentUser.id,
      ...patch,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
}

/* ── Tampilkan toast unlock (badge / gelar) ── */
function _showUnlockToast(type, item) {
  const existing = document.getElementById("unlock-toast");
  if (existing) existing.remove();

  const toast = document.createElement("div");
  toast.id = "unlock-toast";

  if (type === "badge") {
    toast.innerHTML = `
      <div class="unlock-toast-icon" style="font-family:var(--font-hanzi);font-size:32px;line-height:1;color:var(--gold)">${item.hanzi}</div>
      <div class="unlock-toast-body">
        <div class="unlock-toast-tag">Lencana Baru!</div>
        <div class="unlock-toast-name">${item.label}</div>
        <div class="unlock-toast-desc">${item.desc}</div>
      </div>`;
  } else {
    toast.innerHTML = `
      <div class="unlock-toast-icon" style="font-family:var(--font-hanzi);font-size:28px;line-height:1">${item.hanzi.slice(0, 1)}</div>
      <div class="unlock-toast-body">
        <div class="unlock-toast-tag">Gelar Baru!</div>
        <div class="unlock-toast-name">${item.label}</div>
        <div class="unlock-toast-desc">${item.pinyin}</div>
      </div>`;
  }

  document.body.appendChild(toast);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => toast.classList.add("show")),
  );
  setTimeout(() => {
    toast.classList.remove("show");
    toast.addEventListener("transitionend", () => toast.remove(), {
      once: true,
    });
  }, 3500);
}

/* ── Main: cek unlock ── */
let _badgeCheckTs = 0;
async function checkBadgeUnlock(userXP) {
  if (!currentUser) return;

  const now = Date.now();
  if (now - _badgeCheckTs < 10_000) return; // throttle 10 detik
  _badgeCheckTs = now;

  const level = calcLevel(userXP);
  const perfectCount = _calcPerfectQuizCount();

  // Lazy-load profil — hanya sekali per sesi, tidak blokir render
  if (!_profileFetchDone) {
    _profileFetchDone = true;
    await _loadUserProfile();
  }

  if (!_profileCache) return;

  const unlockedBadges = new Set(_profileCache.badges || []);
  let newBadge = null;
  let newTitle = null;
  let dirty = false;

  // Cek badge baru
  for (const badge of BADGES) {
    if (perfectCount >= badge.count && !unlockedBadges.has(badge.id)) {
      unlockedBadges.add(badge.id);
      newBadge = badge;
      dirty = true;
    }
  }

  // Cek gelar baru (ambil gelar tertinggi yang layak)
  let currentTitleId = _profileCache.title_id;
  let highestTitle = null;
  for (const title of TITLES) {
    if (level >= title.level) highestTitle = title;
  }
  if (highestTitle && highestTitle.id !== currentTitleId) {
    currentTitleId = highestTitle.id;
    newTitle = highestTitle;
    dirty = true;
  }

  // Simpan ke DB kalau ada perubahan
  if (dirty) {
    await _saveUserProfile({
      badges: [...unlockedBadges],
      title_id: currentTitleId,
      perfect_quiz_count: perfectCount,
    });
    // Tampilkan toast — gelar lebih prioritas dari badge
    if (newTitle) _showUnlockToast("title", newTitle);
    else if (newBadge) _showUnlockToast("badge", newBadge);
  }

  // Render UI gelar & badge ke dashboard
  _renderTitleBadgeUI(level, [...unlockedBadges], currentTitleId);
}

/* ══════════════════════════════════════════════
   7. RENDER UI — Gelar & Badge di Dashboard
══════════════════════════════════════════════ */

function _renderTitleBadgeUI(level, unlockedBadgeIds, currentTitleId) {
  _renderActiveTitle(currentTitleId);
  _renderBadgeRow(unlockedBadgeIds, level);
}

/* ── Tampilkan gelar aktif di samping angka level ── */
function _renderActiveTitle(titleId) {
  const oldEl = document.getElementById("stat-title-label");
  if (oldEl) {
    oldEl.textContent = "";
    oldEl.style.display = "none";
  }

  const el = document.getElementById("stat-level-title");
  if (!el) return;

  if (!titleId) {
    el.textContent = "";
    return;
  }
  const title = TITLES.find((t) => t.id === titleId);
  if (!title) return;

  el.textContent = `· ${title.hanzi} ${title.label}`;
  el.title = title.pinyin;
}

/* ── Render baris badge di dashboard — hanya yang sudah unlock ── */
function _renderBadgeRow(unlockedBadgeIds, level) {
  const wrap = document.getElementById("badge-row-wrap");
  const sec = document.querySelector(".badge-sec");
  if (!wrap) return;

  const unlockedSet = new Set(unlockedBadgeIds);
  const unlockedBadges = BADGES.filter((b) => unlockedSet.has(b.id));

  // Kalau belum ada badge sama sekali, sembunyikan section
  if (unlockedBadges.length === 0) {
    if (sec) sec.style.display = "none";
    wrap.innerHTML = "";
    return;
  }

  if (sec) sec.style.display = "";

  const html = unlockedBadges
    .map(
      (b) => `
    <div class="badge-chip badge-unlocked"
         title="${b.label}&#10;${b.desc}&#10;Syarat: ${b.count} quiz nilai 100">
      <span class="badge-chip-icon">${b.hanzi}</span>
      <span class="badge-chip-label">${b.label.split(" ")[0]}</span>
    </div>`,
    )
    .join("");

  wrap.innerHTML = html;
  wrap.style.display = "";

  // Juga update badge di auth modal (foto profil)
  _renderProfileBadges(unlockedBadges);
}

/* ══════════════════════════════════════════════
   8. RESET CACHE — dipanggil saat logout
   Tambahkan ini di doLogout() di auth.js:
     if (typeof resetLevelCache === "function") resetLevelCache();
══════════════════════════════════════════════ */

function resetLevelCache() {
  _profileCache = null;
  _profileFetchDone = false;
}

/* ══════════════════════════════════════════════
   9. INJECT BADGE & GELAR KE AUTH MODAL
   Dipanggil dari auth.js showUserPanel() setelah HTML dirender:
     if (typeof _injectProfileFromCache === "function") _injectProfileFromCache();
══════════════════════════════════════════════ */

function _injectProfileFromCache() {
  if (!_profileCache) return;

  const unlockedBadges = BADGES.filter((b) =>
    (_profileCache.badges || []).includes(b.id),
  );

  // ── Gelar chip ──
  const chip = document.getElementById("profile-gelar-chip");
  const hzEl = document.getElementById("profile-gelar-hz");
  const lblEl = document.getElementById("profile-gelar-label");
  const pyEl = document.getElementById("profile-gelar-pinyin");
  if (chip && _profileCache.title_id) {
    const title = TITLES.find((t) => t.id === _profileCache.title_id);
    if (title) {
      if (hzEl) hzEl.textContent = title.hanzi;
      if (lblEl) lblEl.textContent = title.label;
      if (pyEl) pyEl.textContent = `· ${title.pinyin}`;
      chip.style.display = "";
    }
  }

  // ── Stat: level ──
  const statLevel = document.getElementById("profile-stat-level");
  if (statLevel && typeof calcLevel === "function") {
    // Ambil XP dari dashboard.js jika tersedia
    const xp = typeof _calcUserXP === "function" ? _calcUserXP() : 0;
    statLevel.textContent = calcLevel(xp);
  }

  // ── Stat: quiz sempurna ──
  const statQuiz = document.getElementById("profile-stat-quiz");
  if (statQuiz) statQuiz.textContent = _profileCache.perfect_quiz_count || 0;

  // ── Stat: gelar count ──
  const statGelar = document.getElementById("profile-stat-gelar");
  if (statGelar) {
    const titleIdx = _profileCache.title_id
      ? TITLES.findIndex((t) => t.id === _profileCache.title_id) + 1
      : 0;
    statGelar.textContent = `${titleIdx}/${TITLES.length}`;
  }

  // ── Badge grid ──
  _renderProfileBadges(unlockedBadges);
}

/* ── Render badge grid di profile modal (v2) ── */
function _renderProfileBadges(unlockedBadges) {
  const grid = document.getElementById("profile-badge-grid");
  if (grid) {
    const countEl = document.getElementById("profile-badge-count");
    if (countEl) {
      const n = unlockedBadges?.length ?? 0;
      countEl.textContent = n > 0 ? `${n} / ${BADGES.length}` : "";
    }

    if (!unlockedBadges || unlockedBadges.length === 0) {
      grid.innerHTML = `<div class="upv2-badge-empty">Belum ada lencana — selesaikan quiz dengan nilai 100</div>`;
    } else {
      grid.innerHTML = BADGES.map((b) => {
        const unlocked = unlockedBadges.some((u) => u.id === b.id);
        return `<div class="upv2-badge-item ${unlocked ? "unlocked" : "locked"}"
                     title="${b.label}&#10;${b.desc}">
          <span class="upv2-badge-hz">${b.hanzi}</span>
          <span class="upv2-badge-lbl">${b.label}</span>
        </div>`;
      }).join("");
    }
    return;
  }
  // Fallback: strip lama
  const container = document.getElementById("profile-badge-strip");
  if (!container) return;
  if (!unlockedBadges || unlockedBadges.length === 0) {
    container.style.display = "none";
    return;
  }
  container.style.display = "flex";
  container.innerHTML = unlockedBadges
    .map(
      (b) => `
    <div class="profile-badge-chip" title="${b.label}: ${b.desc}">
      ${b.hanzi}
    </div>`,
    )
    .join("");
}

/* Alias lama — jaga kompatibilitas kalau masih ada pemanggilan lama */
function injectProfileBadgeStrip() {
  _injectProfileFromCache();
}
