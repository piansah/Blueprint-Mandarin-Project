/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   TIER-UNLOCK.JS — Sistem unlock tier terpusat
   
   Tier mengontrol HSK level mana yang bisa diakses user
   di semua fitur: Petualangan, Kosakata, Quiz Harian,
   Flashcard Kumulatif (Kalimat), Quiz Kumulatif, Grammar.

   Mapping tier → HSK:
     pemula   → [1, 2]
     menengah → [3]
     lanjut   → [4]
     master   → [5]
     fasih    → [6]

   Cara pakai:
     import { getUnlockedHSK, isTierUnlocked, onTierUnlock }
       from './tier-unlock.js';
   ============================================================ */

import { supa } from "../core/config.js";
import { getCurrentUser } from "../core/auth.js";

/* ══════════════════════════════════════════
   KONSTANTA
══════════════════════════════════════════ */
export const TIER_ORDER = ["pemula", "menengah", "lanjut", "master", "fasih"];

export const TIER_LABEL = {
  pemula: "Tingkat Pemula",
  menengah: "Tingkat Menengah",
  lanjut: "Tingkat Lanjut",
  master: "Tingkat Master",
  fasih: "Tingkat Fasih",
};

export const TIER_HSK = {
  pemula: [1, 2],
  menengah: [3],
  lanjut: [4],
  master: [5],
  fasih: [6],
};

// Alias DB lama → key baru (kompatibilitas migrasi)
const TIER_ALIAS = { dasar: "pemula" };

/* ══════════════════════════════════════════
   STATE
══════════════════════════════════════════ */
let _unlockedTiers = {
  pemula: true,
  menengah: false,
  lanjut: false,
  master: false,
  fasih: false,
};

// Callbacks yang dipanggil saat tier baru di-unlock
const _unlockListeners = [];

/* ══════════════════════════════════════════
   GETTERS
══════════════════════════════════════════ */

/** Semua tier yang sudah terbuka */
export function getUnlockedTiers() {
  return { ..._unlockedTiers };
}

/** Cek apakah tier tertentu sudah terbuka */
export function isTierUnlocked(tier) {
  const key = TIER_ALIAS[tier] ?? tier;
  return !!_unlockedTiers[key];
}

/**
 * Semua HSK level yang sudah bisa diakses user.
 * Contoh: jika pemula + menengah terbuka → [1, 2, 3]
 */
export function getUnlockedHSK() {
  const levels = new Set();
  TIER_ORDER.forEach((tier) => {
    if (_unlockedTiers[tier]) {
      TIER_HSK[tier].forEach((h) => levels.add(h));
    }
  });
  return [...levels].sort((a, b) => a - b);
}

/**
 * Cek apakah HSK level tertentu sudah bisa diakses.
 * Dipakai oleh masing-masing fitur untuk filter konten.
 */
export function isHSKUnlocked(hskLevel) {
  return getUnlockedHSK().includes(Number(hskLevel));
}
/* ══════════════════════════════════════════
   LOAD DARI DB
══════════════════════════════════════════ */

/**
 * Load unlocked_tiers dari user_profile.
 * Dipanggil saat app init / login.
 */
export async function loadUnlockedTiers() {
  const currentUser = getCurrentUser();
  if (!currentUser) return;

  const { data, error } = await supa
    .from("user_profile")
    .select("unlocked_tiers")
    .eq("user_id", currentUser.id)
    .single();

  if (error || !data) return;

  const tiers = data.unlocked_tiers ?? [];
  const newUnlocked = { ..._unlockedTiers };

  tiers.forEach((t) => {
    const key = TIER_ALIAS[t] ?? t;
    if (key in newUnlocked) newUnlocked[key] = true;
  });

  // Pemula selalu terbuka
  newUnlocked.pemula = true;

  _unlockedTiers = newUnlocked;

  // Sync ke module petualangan-tier jika sudah loaded
  _syncToPetualangan();
}

/* ══════════════════════════════════════════
   UNLOCK TIER BARU
══════════════════════════════════════════ */

/**
 * Unlock tier baru — simpan ke DB dan trigger semua fitur.
 * Dipanggil dari petualangan.js saat semua unit tier selesai.
 */
export async function unlockTier(tier) {
  const key = TIER_ALIAS[tier] ?? tier;
  if (_unlockedTiers[key]) return; // sudah terbuka

  _unlockedTiers[key] = true;

  // Simpan ke DB
  const currentUser = getCurrentUser();
  if (currentUser) {
    const unlockedArr = Object.keys(_unlockedTiers).filter(
      (t) => _unlockedTiers[t],
    );

    await supa
      .from("user_profile")
      .update({ unlocked_tiers: unlockedArr })
      .eq("user_id", currentUser.id);
  }

  // Sync ke petualangan-tier
  _syncToPetualangan();

  // Notify semua listener (fitur lain)
  _unlockListeners.forEach((fn) => {
    try {
      fn(key, getUnlockedHSK());
    } catch (e) {
      console.error(e);
    }
  });

  // Refresh semua fitur yang sedang terbuka di DOM
  _refreshAllFeatures(key);
}

/* ══════════════════════════════════════════
   LISTENER SYSTEM
   Fitur lain bisa daftar callback saat tier unlock
══════════════════════════════════════════ */

/**
 * Daftar callback yang dipanggil saat tier baru terbuka.
 * @param {function} fn - fn(newTier, unlockedHSKArr)
 */
export function onTierUnlock(fn) {
  if (typeof fn === "function") _unlockListeners.push(fn);
}

/* ══════════════════════════════════════════
   SYNC KE FITUR LAIN
══════════════════════════════════════════ */

/** Sync state ke petualangan-tier.js */
function _syncToPetualangan() {
  if (typeof window._setTierUnlockedFromGlobal === "function") {
    window._setTierUnlockedFromGlobal({ ..._unlockedTiers });
  }
}

/**
 * Refresh semua fitur yang relevan setelah tier unlock.
 * Hanya re-render yang layernya sedang aktif di DOM.
 */
function _refreshAllFeatures(newTier) {
  const hsk = getUnlockedHSK();

  // Petualangan
  if (typeof window.renderPetualanganPath === "function") {
    window.renderPetualanganPath();
  }

  // Kosakata — re-render deck grid jika layernya aktif
  if (
    document.getElementById("layer-kos")?.classList.contains("active") &&
    typeof window.renderKosDeckGrid === "function"
  ) {
    window.renderKosDeckGrid();
  }

  // Quiz Harian — re-render list jika layernya aktif
  if (
    document.getElementById("layer-quiz")?.classList.contains("active") &&
    typeof window.renderQuizList === "function"
  ) {
    window.renderQuizList();
  }

  // Kalimat / Flashcard Kumulatif — re-render jika layernya aktif
  if (
    document.getElementById("layer-kalimat")?.classList.contains("active") &&
    typeof window.renderKalList === "function"
  ) {
    window.renderKalList();
  }

  // Grammar — re-render jika layernya aktif
  if (
    document.getElementById("grammar-screen")?.classList.contains("active") &&
    typeof window.renderGrammarList === "function"
  ) {
    window.renderGrammarList();
  }

  console.log(`[TierUnlock] Tier "${newTier}" terbuka. HSK tersedia:`, hsk);
}

/* ══════════════════════════════════════════
   HELPER UNTUK FITUR — filter konten by tier
══════════════════════════════════════════ */

/**
 * Filter array konten berdasarkan hsk_level yang sudah terbuka.
 * Dipakai di fitur yang fetch semua data sekaligus.
 *
 * @param {Array} items - array dengan field hsk_level
 * @returns {Array} hanya item yang HSK-nya sudah terbuka
 */
export function filterByUnlockedHSK(items) {
  const unlocked = getUnlockedHSK();
  return items.filter((item) => unlocked.includes(Number(item.hsk_level)));
}

/**
 * Untuk fitur yang pakai sequential lock (item ke-i terbuka
 * jika item ke-(i-1) selesai), tier hanya mengontrol apakah
 * HSK level itu BISA diakses sama sekali atau tidak.
 * Lock internal per item tetap dihandle fitur masing-masing.
 *
 * Contoh pakai di kosakata._buildLockMap:
 *   const tieredSets = filterByUnlockedHSK(sets);
 *   // lanjut build lockMap seperti biasa dengan tieredSets
 */

/* ══════════════════════════════════════════
   EXPOSE KE WINDOW (untuk file non-module)
══════════════════════════════════════════ */
window._tierUnlock = {
  getUnlockedTiers,
  isTierUnlocked,
  getUnlockedHSK,
  isHSKUnlocked,
  loadUnlockedTiers,
  unlockTier,
  onTierUnlock,
  filterByUnlockedHSK,
  TIER_ORDER,
  TIER_LABEL,
  TIER_HSK,
};
