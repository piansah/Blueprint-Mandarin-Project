/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   AVATAR.JS — Koleksi Avatar, Unlock, Picker, Save/Load
   ============================================================
   PAKAI FILE PNG LOKAL (1.jpg - 15.jpg)
   Simpan file di: /assets/avatars/
   
   API publik:
     initAvatarSystem()          → panggil setelah user login
     openAvatarPicker()          → buka modal picker
     closeAvatarPicker()         → tutup modal picker
     getActiveAvatarUrl()        → URL avatar aktif (file lokal)
     _injectAvatarToProfile()    → inject avatar ke modal profil
   ============================================================ */

/* ══════════════════════════════════════════════
   1. KOLEKSI AVATAR
   15 avatar, 5 tier, masing-masing 3 avatar.
   Unlock berdasarkan level (calcLevel dari level.js).
   PAKAI FILE PNG LOKAL (1.jpg s/d 15.jpg)
══════════════════════════════════════════════ */

const AVATAR_COLLECTION = [
  /* ── Tier 1: Pemula (gratis) ── */
  {
    id: "av_1",
    tier: 1,
    minLevel: 0,
    name: "Murid Baru",
    hanzi: "初",
    imageUrl: "/assets/avatars/1.jpg",
    desc: "Langkah pertama perjalanan Mandarin.",
  },
  {
    id: "av_2",
    tier: 1,
    minLevel: 0,
    name: "Si Pendiam",
    hanzi: "静",
    imageUrl: "/assets/avatars/2.jpg",
    desc: "Belajar dalam diam, tumbuh dalam hati.",
  },
  {
    id: "av_3",
    tier: 1,
    minLevel: 0,
    name: "Pengembara",
    hanzi: "旅",
    imageUrl: "/assets/avatars/3.jpg",
    desc: "Tak kenal lelah mencari ilmu.",
  },

  /* ── Tier 2: Pelajar (level 21+) ── */
  {
    id: "av_4",
    tier: 2,
    minLevel: 21,
    name: "Pelajar Kota",
    hanzi: "学",
    imageUrl: "/assets/avatars/4.jpg",
    desc: "Semangat baru, kota baru.",
  },
  {
    id: "av_5",
    tier: 2,
    minLevel: 21,
    name: "Kutu Buku",
    hanzi: "书",
    imageUrl: "/assets/avatars/5.jpg",
    desc: "Buku adalah jendela dunia.",
  },
  {
    id: "av_6",
    tier: 2,
    minLevel: 25,
    name: "Si Semangat",
    hanzi: "火",
    imageUrl: "/assets/avatars/6.jpg",
    desc: "Antusias di setiap sesi belajar.",
  },

  /* ── Tier 3: Mahir (level 41+) ── */
  {
    id: "av_7",
    tier: 3,
    minLevel: 41,
    name: "Seniman Hanzi",
    hanzi: "艺",
    imageUrl: "/assets/avatars/7.jpg",
    desc: "Menulis hanzi seperti melukis jiwa.",
  },
  {
    id: "av_8",
    tier: 3,
    minLevel: 41,
    name: "Petualang",
    hanzi: "探",
    imageUrl: "/assets/avatars/8.jpg",
    desc: "Bahasa membuka pintu dunia.",
  },
  {
    id: "av_9",
    tier: 3,
    minLevel: 45,
    name: "Guru Muda",
    hanzi: "师",
    imageUrl: "/assets/avatars/9.jpg",
    desc: "Berbagi ilmu, tumbuh bersama.",
  },

  /* ── Tier 4: Ahli (level 61+) ── */
  {
    id: "av_10",
    tier: 4,
    minLevel: 61,
    name: "Ksatria Mandarin",
    hanzi: "侠",
    imageUrl: "/assets/avatars/10.jpg",
    desc: "Bahasa adalah senjata terkuatmu.",
  },
  {
    id: "av_11",
    tier: 4,
    minLevel: 61,
    name: "Pertapa Bijak",
    hanzi: "慧",
    imageUrl: "/assets/avatars/11.jpg",
    desc: "Ketenangan adalah kekuatan sejati.",
  },
  {
    id: "av_12",
    tier: 4,
    minLevel: 70,
    name: "Naga Emas",
    hanzi: "龙",
    imageUrl: "/assets/avatars/12.jpg",
    desc: "Kekayaan ilmu yang tak ternilai.",
  },

  /* ── Tier 5: Master (level 81+) ── */
  {
    id: "av_13",
    tier: 5,
    minLevel: 81,
    name: "Huáyǔ Dàshī",
    hanzi: "大",
    imageUrl: "/assets/avatars/13.jpg",
    desc: "华语大师 — Penguasa bahasa Mandarin.",
  },
  {
    id: "av_14",
    tier: 5,
    minLevel: 90,
    name: "Sang Legenda",
    hanzi: "传",
    imageUrl: "/assets/avatars/14.jpg",
    desc: "Namamu tercatat dalam sejarah belajar.",
  },
  {
    id: "av_15",
    tier: 5,
    minLevel: 100,
    name: "Naga Merah",
    hanzi: "王",
    imageUrl: "/assets/avatars/15.jpg",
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

let _activeAvatarId = null;
let _avatarCacheLoaded = false;

/* ══════════════════════════════════════════════
   3. HELPER URL (LANGSUNG PAKAI FILE PNG)
══════════════════════════════════════════════ */

function getAvatarUrl(av) {
  return av.imageUrl;
}

function getActiveAvatarUrl() {
  const av = AVATAR_COLLECTION.find((a) => a.id === _activeAvatarId) || AVATAR_COLLECTION[0];
  return getAvatarUrl(av);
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
      .select("selected_avatar, custom_avatar_url")  // ← tambah custom_avatar_url
      .eq("user_id", currentUser.id)
      .maybeSingle();
    if (!error && data) {
      if (data.custom_avatar_url && typeof _profileCache !== "undefined") {
        _profileCache.custom_avatar_url = data.custom_avatar_url;
      }
      _activeAvatarId = data.selected_avatar || AVATAR_COLLECTION[0].id;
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
  const fab = document.getElementById("auth-fab");
  if (fab && currentUser) {
    fab.innerHTML = `<img src="${getActiveAvatarUrl()}"
      style="width:32px;height:32px;border-radius:50%;object-fit:cover;">`;
  }
  const ring = document.getElementById("upv2-avatar-img");
  if (ring) {
    ring.src = getActiveAvatarUrl();
  }
}

/* ══════════════════════════════════════════════
   6. INJECT AVATAR KE showUserPanel()
   Dipanggil dari auth.js setelah HTML modal dirender.
══════════════════════════════════════════════ */

function _injectAvatarToProfile() {
  const ring = document.getElementById("upv2-avatar-img");
  if (ring) ring.src = getActiveAvatarUrl();
}

/* ══════════════════════════════════════════════
   7. AVATAR PICKER MODAL
══════════════════════════════════════════════ */

function openAvatarPicker() {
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
        <!-- Opsi Upload Foto -->
        <div class="av-upload-section">
          <button class="av-upload-btn" onclick="uploadCustomAvatar(); closeAvatarPicker();">
            📷 Upload Foto
          </button>
          <button class="av-remove-btn" onclick="removeCustomAvatar(); closeAvatarPicker();">
            🗑️ Hapus Foto
          </button>
        </div>
        <div class="av-divider"></div>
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
            <img src="${av.imageUrl}" loading="lazy" alt="${av.name}">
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
  // Update UI picker: tandai avatar yang dipilih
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
  
  // Simpan ke database & update cache
  _saveSelectedAvatar(avatarId);
  
  // ========== PERBAIKAN: Update UI Profile Screen ==========
  // Cek apakah profile screen sedang aktif
  const profileScreen = document.getElementById("profile-screen");
  if (profileScreen && profileScreen.classList.contains("active")) {
    // Update avatar di profile screen langsung
    const profileAvatarInner = document.querySelector("#profile-screen .prof-avatar-inner");
    if (profileAvatarInner) {
      const avatarUrl = getActiveAvatarUrl();
      profileAvatarInner.innerHTML = `<img src="${avatarUrl}" alt="Avatar">`;
    }
    
    // Update juga avatar di navbar (jika ada)
    const navAvatar = document.querySelector("#bottom-navbar .bnav-avatar-img");
    if (navAvatar) {
      navAvatar.src = getActiveAvatarUrl();
    }
    
    // Update auth modal avatar (jika terbuka)
    const authAvatarImg = document.getElementById("upv2-avatar-img");
    if (authAvatarImg) {
      authAvatarImg.src = getActiveAvatarUrl();
    }
  }
  // ========================================================
  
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

/* ══════════════════════════════════════════════
   9. UPLOAD FOTO SENDIRI (Galeri/Camera)
══════════════════════════════════════════════ */

// Buka file picker untuk pilih foto
function uploadCustomAvatar() {
  // Buat input file hidden
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/jpeg,image/png,image/jpg,image/webp';
  input.onchange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    
    // Validasi ukuran (max 2MB)
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran foto maksimal 2MB', 'err');
      return;
    }
    
    // Validasi tipe
    if (!file.type.startsWith('image/')) {
      showToast('Pilih file gambar (JPEG/PNG)', 'err');
      return;
    }
    
    // Konversi ke base64 atau upload ke Supabase Storage
    const reader = new FileReader();
    reader.onload = async (event) => {
      const base64 = event.target.result;
      await _saveCustomAvatar(base64);
    };
    reader.readAsDataURL(file);
  };
  input.click();
}

// Simpan custom avatar ke Supabase
async function _saveCustomAvatar(base64Data) {
  if (!currentUser) return;
  
  try {
    // Simpan base64 langsung ke database (untuk sederhana)
    // Atau upload ke Supabase Storage (lebih baik)
    await supa.from("user_profile").upsert(
      {
        user_id: currentUser.id,
        custom_avatar_url: base64Data,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    
    // Refresh avatar yang aktif
    _activeAvatarId = null;
    _avatarCacheLoaded = false;
    await initAvatarSystem();
    
    showToast('Foto berhasil diupload!', 'ok');
  } catch (e) {
    console.error("_saveCustomAvatar:", e);
    showToast('Gagal upload foto', 'err');
  }
}

// Hapus custom avatar (kembali ke avatar default)
async function removeCustomAvatar() {
  if (!currentUser) return;
  
  try {
    await supa.from("user_profile").upsert(
      {
        user_id: currentUser.id,
        custom_avatar_url: null,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" },
    );
    
    // Reset ke avatar default (av_1)
    _activeAvatarId = 'av_1';
    await _saveSelectedAvatar('av_1');
    
    showToast('Kembali ke avatar default', 'ok');
  } catch (e) {
    console.error("removeCustomAvatar:", e);
  }
}

// Get active avatar URL (prioritas: custom > selected_avatar)
function getActiveAvatarUrl() {
  // Cek custom avatar dulu
  if (_profileCache?.custom_avatar_url) {
    return _profileCache.custom_avatar_url;
  }
  
  const av = AVATAR_COLLECTION.find((a) => a.id === _activeAvatarId) || AVATAR_COLLECTION[0];
  return getAvatarUrl(av);
}