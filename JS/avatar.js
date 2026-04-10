/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   AVATAR.JS — Koleksi Avatar, Unlock, Picker, Save/Load
   ============================================================
   API publik:
     initAvatarSystem()          → panggil setelah user login
     openAvatarPicker()          → buka modal picker
     closeAvatarPicker()         → tutup modal picker
     getActiveAvatarUrl()        → URL DiceBear avatar aktif
     _injectAvatarToProfile()    → inject avatar ke modal profil
   ============================================================ */

/* ══════════════════════════════════════════════
   1. KOLEKSI AVATAR
   15 avatar, 5 tier, masing-masing 3 avatar.
   Unlock berdasarkan level (calcLevel dari level.js).
   DiceBear API: https://api.dicebear.com/9.x/{style}/svg?seed={seed}&...
══════════════════════════════════════════════ */

const AVATAR_BASE = "https://api.dicebear.com/9.x";

const AVATAR_COLLECTION = [
  /* ── Tier 1: Pemula (gratis) ── */
  {
    id: "av_t1_1",
    tier: 1,
    minLevel: 0,
    name: "Murid Baru",
    hanzi: "初",
    style: "micah",
    seed: "mandarin-murid",
    bg: "b6e3f4",
    desc: "Langkah pertama perjalanan Mandarin.",
  },
  {
    id: "av_t1_2",
    tier: 1,
    minLevel: 0,
    name: "Si Pendiam",
    hanzi: "静",
    style: "micah",
    seed: "mandarin-pendiam",
    bg: "c0aede",
    desc: "Belajar dalam diam, tumbuh dalam hati.",
  },
  {
    id: "av_t1_3",
    tier: 1,
    minLevel: 0,
    name: "Pengembara",
    hanzi: "旅",
    style: "big-smile", // ← ganti ke big-smile
    seed: "mandarin-pengembara",
    bg: "ffd5dc",
    desc: "Tak kenal lelah mencari ilmu.",
  },

  /* ── Tier 2: Pelajar (level 21+) ── */
  {
    id: "av_t2_1",
    tier: 2,
    minLevel: 21,
    name: "Pelajar Kota",
    hanzi: "学",
    style: "big-smile", // ← ganti ke big-smile
    seed: "mandarin-kotaku",
    bg: "ffdfbf",
    desc: "Semangat baru, kota baru.",
  },
  {
    id: "av_t2_2",
    tier: 2,
    minLevel: 21,
    name: "Kutu Buku",
    hanzi: "书",
    style: "avataaars",
    seed: "mandarin-kutubuku",
    bg: "d1d4f9",
    desc: "Buku adalah jendela dunia.",
  },
  {
    id: "av_t2_3",
    tier: 2,
    minLevel: 25,
    name: "Si Semangat",
    hanzi: "火",
    style: "micah",
    seed: "mandarin-semangat",
    bg: "ffd5dc",
    desc: "Antusias di setiap sesi belajar.",
  },

  /* ── Tier 3: Mahir (level 41+) ── */
  {
    id: "av_t3_1",
    tier: 3,
    minLevel: 41,
    name: "Seniman Hanzi",
    hanzi: "艺",
    style: "micah",
    seed: "mandarin-seniman",
    bg: "b6e3f4",
    desc: "Menulis hanzi seperti melukis jiwa.",
  },
  {
    id: "av_t3_2",
    tier: 3,
    minLevel: 41,
    name: "Petualang",
    hanzi: "探",
    style: "big-smile", // ← ganti ke big-smile
    seed: "mandarin-petualang",
    bg: "c0aede",
    desc: "Bahasa membuka pintu dunia.",
  },
  {
    id: "av_t3_3",
    tier: 3,
    minLevel: 45,
    name: "Guru Muda",
    hanzi: "师",
    style: "big-smile", // ← ganti ke big-smile
    seed: "mandarin-gurumuda",
    bg: "ffdfbf",
    desc: "Berbagi ilmu, tumbuh bersama.",
  },

  /* ── Tier 4: Ahli (level 61+) ── */
  {
    id: "av_t4_1",
    tier: 4,
    minLevel: 61,
    name: "Ksatria Mandarin",
    hanzi: "侠",
    style: "micah",
    seed: "mandarin-ksatria",
    bg: "ffeaa7",
    desc: "Bahasa adalah senjata terkuatmu.",
  },
  {
    id: "av_t4_2",
    tier: 4,
    minLevel: 61,
    name: "Pertapa Bijak",
    hanzi: "慧",
    style: "big-smile", // ← ganti ke big-smile
    seed: "mandarin-pertapa",
    bg: "dfe6e9",
    desc: "Ketenangan adalah kekuatan sejati.",
  },
  {
    id: "av_t4_3",
    tier: 4,
    minLevel: 70,
    name: "Naga Emas",
    hanzi: "龙",
    style: "big-smile", // ← ganti ke big-smile
    seed: "mandarin-nagaemas",
    bg: "fdcb6e",
    desc: "Kekayaan ilmu yang tak ternilai.",
  },

  /* ── Tier 5: Master (level 81+) ── */
  {
    id: "av_t5_1",
    tier: 5,
    minLevel: 81,
    name: "Huáyǔ Dàshī",
    hanzi: "大",
    style: "micah",
    seed: "mandarin-dashi",
    bg: "fab1a0",
    desc: "华语大师 — Penguasa bahasa Mandarin.",
  },
  {
    id: "av_t5_2",
    tier: 5,
    minLevel: 90,
    name: "Sang Legenda",
    hanzi: "传",
    style: "micah",
    seed: "mandarin-legenda",
    bg: "a29bfe",
    desc: "Namamu tercatat dalam sejarah belajar.",
  },
  {
    id: "av_t5_3",
    tier: 5,
    minLevel: 100,
    name: "Naga Merah",
    hanzi: "王",
    style: "avataaars",
    seed: "mandarin-nagamerah",
    bg: "ff7675",
    desc: "龙王 — Raja para pelajar Mandarin.",
  },
];


const TIER_META = [
  { tier: 1, color: "#9999bb", label: "Pemula" },
  { tier: 2, color: "#60a5fa", label: "Pelajar" },
  { tier: 3, color: "#4ade80", label: "Mahir" },
  { tier: 4, color: "#e8c96d", label: "Ahli" },
  { tier: 5, color: "#f97316", label: "Master" },
];

/* ══════════════════════════════════════════════
   2. STATE & CACHE
══════════════════════════════════════════════ */

let _activeAvatarId = null; // id avatar yang sedang dipakai
let _avatarCacheLoaded = false;

/* ══════════════════════════════════════════════
   3. HELPER URL
══════════════════════════════════════════════ */

function _avatarUrl(av, size = 80) {
  let expression = "";
  if (av.id.includes("t1_2")) expression = "&mouth=sad&eyes=closed";
  else if (av.id.includes("t2_3")) expression = "&mouth=openSmile&eyes=happy";
  else if (av.id.includes("t5_3")) expression = "&mouth=smile&eyebrows=raised";
  else expression = "&mouth=smile&eyes=smiling"; // ← ubah dari default jadi smiling
  
  return `${AVATAR_BASE}/${av.style}/svg?seed=${av.seed}&backgroundColor=${av.bg}&radius=50&size=${size}${expression}`;
}

function getActiveAvatarUrl(size = 80) {
  const av =
    AVATAR_COLLECTION.find((a) => a.id === _activeAvatarId) ||
    AVATAR_COLLECTION[0];
  return _avatarUrl(av, size);
}

function _getCurrentLevel() {
  if (typeof calcLevel === "function" && typeof _calcUserXP === "function") {
    return calcLevel(_calcUserXP());
  }
  return 1;
}

function _isUnlocked(av) {
  return _getCurrentLevel() >= av.minLevel;
}

/* ══════════════════════════════════════════════
   4. LOAD & SAVE KE SUPABASE (user_profile)
   Kolom: selected_avatar (text)
══════════════════════════════════════════════ */

async function initAvatarSystem() {
  if (!currentUser) return;
  if (_avatarCacheLoaded && _activeAvatarId) return;
  try {
    const { data, error } = await supa
      .from("user_profile")
      .select("selected_avatar")
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (!error && data?.selected_avatar) {
      _activeAvatarId = data.selected_avatar;
    } else {
      _activeAvatarId = AVATAR_COLLECTION[0].id;
    }
    _avatarCacheLoaded = true;
    _refreshAvatarUI();
  } catch (e) {
    console.error("initAvatarSystem:", e);
  }
}

async function _saveSelectedAvatar(avatarId) {
  if (!currentUser) return;
  _activeAvatarId = avatarId;
  _refreshAvatarUI();
  try {
    await supa.from("user_profile").upsert(
      {
        user_id: currentUser.id,
        selected_avatar: avatarId,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    /* Sync ke _profileCache di level.js jika ada */
    if (typeof _profileCache !== "undefined" && _profileCache) {
      _profileCache.selected_avatar = avatarId;
    }
  } catch (e) {
    console.error("_saveSelectedAvatar:", e);
  }
}

/* ══════════════════════════════════════════════
   5. REFRESH UI — FAB + modal profil
══════════════════════════════════════════════ */

function _refreshAvatarUI() {
  /* FAB pojok kanan atas */
  const fab = document.getElementById("auth-fab");
  if (fab && currentUser) {
    fab.innerHTML = `<img src="${getActiveAvatarUrl(32)}"
      style="width:32px;height:32px;border-radius:50%;object-fit:cover;">`;
  }
  /* Ring di modal profil */
  const ring = document.getElementById("upv2-avatar-img");
  if (ring) {
    ring.src = getActiveAvatarUrl(80);
  }
}

/* ══════════════════════════════════════════════
   6. INJECT AVATAR KE showUserPanel()
   Dipanggil dari auth.js setelah HTML modal dirender.
══════════════════════════════════════════════ */

function _injectAvatarToProfile() {
  const ring = document.getElementById("upv2-avatar-img");
  if (ring) ring.src = getActiveAvatarUrl(80);
}

/* ══════════════════════════════════════════════
   7. AVATAR PICKER MODAL
══════════════════════════════════════════════ */

function openAvatarPicker() {
  /* Hapus picker lama jika ada */
  const old = document.getElementById("avatar-picker-overlay");
  if (old) old.remove();

  const level = _getCurrentLevel();

  const overlay = document.createElement("div");
  overlay.id = "avatar-picker-overlay";
  overlay.className = "av-picker-overlay";
  overlay.onclick = (e) => {
    if (e.target === overlay) closeAvatarPicker();
  };

  overlay.innerHTML = `
    <div class="av-picker-modal">
      <div class="av-picker-header">
        <span class="av-picker-title">Pilih Avatar</span>
        <button class="av-picker-close" onclick="closeAvatarPicker()">✕</button>
      </div>
      <div class="av-picker-body" id="av-picker-body">
        ${_buildPickerHTML(level)}
      </div>
    </div>`;

  document.body.appendChild(overlay);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => overlay.classList.add("active")),
  );
}

function closeAvatarPicker() {
  const overlay = document.getElementById("avatar-picker-overlay");
  if (!overlay) return;
  overlay.classList.remove("active");
  overlay.addEventListener("transitionend", () => overlay.remove(), {
    once: true,
  });
}

function _buildPickerHTML(level) {
  let html = "";
  for (const tm of TIER_META) {
    const avatarsInTier = AVATAR_COLLECTION.filter((a) => a.tier === tm.tier);
    html += `
      <div class="av-tier-row">
        <div class="av-tier-label">
          <span class="av-tier-dot" style="background:${tm.color}"></span>
          ${tm.label}
        </div>
        <div class="av-grid">`;

    for (const av of avatarsInTier) {
      const unlocked = level >= av.minLevel;
      const active = av.id === _activeAvatarId;
      const cls = [
        "av-card",
        unlocked ? "unlocked" : "locked",
        active ? "active" : "",
      ]
        .join(" ")
        .trim();
      const onclick = unlocked ? `onSelectAvatar('${av.id}')` : "";
      html += `
        <div class="${cls}" ${onclick ? `onclick="${onclick}"` : ""} title="${av.name}">
          <div class="av-card-img">
            <img src="${_avatarUrl(av, 80)}" loading="lazy" alt="${av.name}">
            ${!unlocked ? `<div class="av-lock-veil"><span class="av-lock-icon">🔒</span><span class="av-lock-lv">Lv ${av.minLevel}</span></div>` : ""}
            ${active ? `<div class="av-active-tick">✓</div>` : ""}
          </div>
          <div class="av-card-name">${av.name}</div>
          <div class="av-card-hanzi">${av.hanzi}</div>
        </div>`;
    }
    html += `</div></div>`;
  }
  return html;
}

function onSelectAvatar(avatarId) {
  /* Tandai active secara visual dulu (instan) */
  document.querySelectorAll(".av-card").forEach((c) => {
    c.classList.remove("active");
    const tick = c.querySelector(".av-active-tick");
    if (tick) tick.remove();
  });
  const picked = document.querySelector(
    `[onclick="onSelectAvatar('${avatarId}')"]`,
  );
  if (picked) {
    picked.classList.add("active");
    const img = picked.querySelector(".av-card-img");
    if (img && !img.querySelector(".av-active-tick")) {
      const tick = document.createElement("div");
      tick.className = "av-active-tick";
      tick.textContent = "✓";
      img.appendChild(tick);
    }
  }
  /* Simpan ke DB */
  _saveSelectedAvatar(avatarId);
  /* Tutup picker setelah 300ms biar user lihat efek */
  setTimeout(closeAvatarPicker, 350);
}

/* ══════════════════════════════════════════════
   8. RESET SAAT LOGOUT
   Tambahkan di doLogout() di auth.js:
     if (typeof resetAvatarCache === "function") resetAvatarCache();
══════════════════════════════════════════════ */

function resetAvatarCache() {
  _activeAvatarId = null;
  _avatarCacheLoaded = false;
}
