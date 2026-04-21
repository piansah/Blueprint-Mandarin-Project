/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   TIER-UNLOCK.JS — Sistem unlock tier terpusat (VERSI 2)
   
   BREAKING CHANGES: Tidak ada — semua fungsi lama tetap ada.
   FITUR BARU:
     - resolveQuizLock()      untuk Quiz Harian & Grammar
     - resolveCumulativeLock() untuk Hanzi & Kalimat (Kumulatif)
     - getEntryPointDeck()    untuk mendapatkan deck pertama tier tertinggi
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

// Mapping tier → deck pertama (1-indexed)
// Berdasarkan struktur: HSK1-2: deck 1-14, HSK3: deck 15-24, HSK4: deck 25-30, HSK5: 31-38, HSK6: 39-45
export const TIER_START_DECK = {
  pemula: 1,
  menengah: 15,
  lanjut: 25,
  master: 31,
  fasih: 39,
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

let _tiersLoadPromise = null;
let _tiersLoaded = false;
const _unlockListeners = [];

/* ══════════════════════════════════════════
   GETTERS (fungsi lama — tetap ada)
══════════════════════════════════════════ */
export function getUnlockedTiers() {
  return { ..._unlockedTiers };
}

export function isTierUnlocked(tier) {
  const key = TIER_ALIAS[tier] ?? tier;
  return !!_unlockedTiers[key];
}

export function getUnlockedHSK() {
  const levels = new Set();
  TIER_ORDER.forEach((tier) => {
    if (_unlockedTiers[tier]) {
      TIER_HSK[tier].forEach((h) => levels.add(h));
    }
  });
  return [...levels].sort((a, b) => a - b);
}

export function isHSKUnlocked(hskLevel) {
  return getUnlockedHSK().includes(Number(hskLevel));
}

/**
 * MENDAPATKAN TIERTINGGI YANG TERBUKA
 */
export function getHighestUnlockedTier() {
  for (let i = TIER_ORDER.length - 1; i >= 0; i--) {
    if (_unlockedTiers[TIER_ORDER[i]]) return TIER_ORDER[i];
  }
  return "pemula";
}

/**
 * MENDAPATKAN DECK PERTAMA DARI TIERTERTINGGI
 * Contoh: tier tertinggi "menengah" → return 15
 */
export function getEntryPointDeck() {
  const highestTier = getHighestUnlockedTier();
  return TIER_START_DECK[highestTier] || 1;
}

/**
 * CEK APAKAH DECK INDEX TERMASUK BYPASS
 * Bypass = deck index < entry point deck pertama tier tertinggi
 * @param {number} deckIndex - 0-indexed
 * @returns {boolean}
 */
export function isDeckBypassed(deckIndex) {
  const entryPoint = getEntryPointDeck();
  // deckIndex 0 = deck 1
  return deckIndex + 1 <= entryPoint;
}

/**
 * Fungsi LAMA: isBypassedHSK — tetap ada untuk kompatibilitas
 * TAPI sekarang lebih spesifik: hanya untuk sequential lock di dalam satu HSK
 */
export function isBypassedHSK(hskLevel) {
  const hsk = Number(hskLevel);
  const highestTier = getHighestUnlockedTier();
  const highestHSK = TIER_HSK[highestTier][0];
  return hsk <= highestHSK;
}

/* ════════════════════════════════════════════════════════════
   FUNGSI BARU #1: RESOLVE QUIZ LOCK (Quiz Harian & Grammar)
   
   Aturan:
     - Tier lock: HSK belum terbuka
     - Deck 1 (index 0) selalu terbuka
     - Bypass: deck index < entry point tier tertinggi → terbuka
     - Sequential: cek prevScore ≥ threshold (default 80)
════════════════════════════════════════════════════════════ */
export function resolveQuizLock({
  hskLevel,
  deckIndex, // 0-indexed, deck ke berapa dalam list
  prevScore, // skor deck sebelumnya (0-100)
  threshold = 80,
}) {
  // Tier lock
  if (!isHSKUnlocked(hskLevel)) {
    return { isLocked: true, reason: "tier" };
  }

  // Deck pertama selalu terbuka
  if (deckIndex === 0) {
    return { isLocked: false, reason: null };
  }

  // Bypass: jika deck ini < entry point tier tertinggi
  if (isDeckBypassed(deckIndex)) {
    return { isLocked: false, reason: null };
  }

  // Sequential: cek skor deck sebelumnya
  const isPrevCompleted = prevScore !== undefined && prevScore >= threshold;

  return isPrevCompleted
    ? { isLocked: false, reason: null }
    : { isLocked: true, reason: "sequential" };
}

/* ════════════════════════════════════════════════════════════
   FUNGSI BARU #2: RESOLVE CUMULATIVE LOCK (Hanzi & Kalimat)
   
   Aturan:
     - Tier lock: HSK belum terbuka
     - Bypass: deck index < entry point cumulative
       (entry point cumulative = floor(entryPointQuiz / unlockAfter))
     - Sequential: butuh completedQuizCount >= (deckIndex + 1) * unlockAfter
════════════════════════════════════════════════════════════ */
export function resolveCumulativeLock({
  hskLevel,
  deckIndex, // 0-indexed
  completedQuizCount, // jumlah quiz harian yang sudah selesai (≥80)
  unlockAfter = 3, // dari database, default 3
}) {
  // Tier lock
  if (!isHSKUnlocked(hskLevel)) {
    return { isLocked: true, reason: "tier" };
  }

  // Hitung entry point cumulative berdasarkan quiz
  const quizEntryPoint = getEntryPointDeck();
  const cumulativeEntryPoint = Math.floor(quizEntryPoint / unlockAfter);

  // Bypass: deck index < entry point cumulative
  if (deckIndex + 1 <= cumulativeEntryPoint) {
    return { isLocked: false, reason: null };
  }

  // Sequential: butuh (deckIndex + 1) * unlockAfter quiz selesai
  const requiredQuizzes = (deckIndex + 1) * unlockAfter;
  const isUnlocked = (completedQuizCount || 0) >= requiredQuizzes;

  return isUnlocked
    ? { isLocked: false, reason: null }
    : { isLocked: true, reason: "sequential", requiredQuizzes };
}

/* ════════════════════════════════════════════════════════════
   FUNGSI BARU #3: RESOLVE VOCAB LOCK (Kosakata)
   
   Aturan:
     - Deck 1 (index 0) selalu terbuka
     - Bypass: jika tier lebih tinggi terbuka, semua deck di HSK yang sama terbuka
     - Sequential: cek prevDone (deck sebelumnya selesai)
════════════════════════════════════════════════════════════ */
// resolveVocabLock seharusnya:
export function resolveVocabLock({
  hskLevel,
  deckIndex, // 0-indexed, deck 1 = index 0
  prevDone, // deck sebelumnya sudah selesai?
}) {
  // Deck 1 (index 0) selalu terbuka
  if (deckIndex === 0) {
    return { isLocked: false, reason: null };
  }

  // Bypass: jika deck index < entry point tier tertinggi
  if (isDeckBypassed(deckIndex)) {
    return { isLocked: false, reason: null };
  }

  // Sequential: cek deck sebelumnya selesai
  return prevDone
    ? { isLocked: false, reason: null }
    : { isLocked: true, reason: "sequential" };
}

/* ════════════════════════════════════════════════════════════
   FUNGSI LAMA: resolveItemLock — tetap ada untuk kompatibilitas
   TAPI sekarang redirect ke fungsi baru berdasarkan mode
════════════════════════════════════════════════════════════ */
export function resolveItemLock({
  hskLevel,
  index,
  mode,
  prevScore,
  threshold = 80,
  doneCount,
  unlockAfter,
  prevDone,
}) {
  if (!isHSKUnlocked(hskLevel)) {
    return { isLocked: true, reason: "tier" };
  }

  if (mode === "score") {
    return resolveQuizLock({
      hskLevel,
      deckIndex: index,
      prevScore,
      threshold,
    });
  }

  if (mode === "count") {
    return resolveCumulativeLock({
      hskLevel,
      deckIndex: index,
      completedQuizCount: doneCount,
      unlockAfter: unlockAfter || 3,
    });
  }

  if (mode === "done") {
    return resolveVocabLock({
      hskLevel,
      deckIndex: index,
      prevDone,
    });
  }

  return { isLocked: false, reason: null };
}

export function lockMessage(reason, { prevTitle = "", unlockAfter = 0 } = {}) {
  if (reason === "tier") return "Selesaikan tier sebelumnya dulu!";
  if (unlockAfter > 0)
    return `Selesaikan Quiz ${unlockAfter} untuk membuka ini!`;
  if (prevTitle) return `Selesaikan "${prevTitle}" dulu!`;
  return "Selesaikan item sebelumnya dulu!";
}

/* ══════════════════════════════════════════
   LOAD DARI DB (sama seperti sebelumnya)
══════════════════════════════════════════ */
export async function loadUnlockedTiers() {
  const currentUser = getCurrentUser();
  if (!currentUser) return;
  if (_tiersLoaded) return;

  // Kalau fetch sedang berjalan, tunggu promise yang sama
  if (_tiersLoadPromise) {
    await _tiersLoadPromise;
    return;
  }

  // Simpan promise ke variabel lokal SEBELUM assign ke _tiersLoadPromise
  // agar finally tidak null-kan referensi yang masih di-await caller lain
  const promise = (async () => {
    try {
      const fetchWithTimeout = Promise.race([
        supa
          .from("user_profile")
          .select("unlocked_tiers")
          .eq("user_id", currentUser.id)
          .maybeSingle(),
        new Promise((_, reject) =>
          setTimeout(
            () => reject(new Error("loadUnlockedTiers timeout")),
            6000,
          ),
        ),
      ]);

      const { data, error } = await fetchWithTimeout;
      if (error || !data) return;

      const tiers = data.unlocked_tiers ?? [];
      const newUnlocked = { ..._unlockedTiers };
      tiers.forEach((t) => {
        const key = TIER_ALIAS[t] ?? t;
        if (key in newUnlocked) newUnlocked[key] = true;
      });
      newUnlocked.pemula = true;
      _unlockedTiers = newUnlocked;
      _tiersLoaded = true;
      _syncToPetualangan();
    } catch (e) {
      console.warn("[TierUnlock] loadUnlockedTiers gagal:", e.message);
    }
  })();

  _tiersLoadPromise = promise;

  try {
    await promise;
  } finally {
    // Null-kan SETELAH await selesai, bukan di dalam async block
    _tiersLoadPromise = null;
  }
}

export function resetTiersCache() {
  _tiersLoaded = false;
  _tiersLoadPromise = null;
  _unlockedTiers = {
    pemula: true,
    menengah: false,
    lanjut: false,
    master: false,
    fasih: false,
  };
}

/* ══════════════════════════════════════════
   UNLOCK TIER BARU
══════════════════════════════════════════ */
export async function unlockTier(tier) {
  const key = TIER_ALIAS[tier] ?? tier;
  if (_unlockedTiers[key]) return;

  _unlockedTiers[key] = true;

  const currentUser = getCurrentUser();
  if (currentUser) {
    const unlockedArr = Object.keys(_unlockedTiers).filter(
      (t) => _unlockedTiers[t],
    );
    await supa
      .from("user_profile")
      .upsert(
        { user_id: currentUser.id, unlocked_tiers: unlockedArr },
        { onConflict: "user_id" },
      );
  }

  _syncToPetualangan();
  _unlockListeners.forEach((fn) => {
    try {
      fn(key, getUnlockedHSK());
    } catch (e) {
      console.error(e);
    }
  });
  _refreshAllFeatures(key);
}

export function onTierUnlock(fn) {
  if (typeof fn === "function") _unlockListeners.push(fn);
}

/* ══════════════════════════════════════════
   SYNC & REFRESH
══════════════════════════════════════════ */
function _syncToPetualangan() {
  if (typeof window._setTierUnlockedFromGlobal === "function") {
    window._setTierUnlockedFromGlobal({ ..._unlockedTiers });
  }
}

function _refreshAllFeatures(newTier) {
  const hsk = getUnlockedHSK();
  if (typeof window.renderPetualanganPath === "function")
    window.renderPetualanganPath();
  if (
    document.getElementById("layer-kos")?.classList.contains("active") &&
    typeof window.renderKosDeckGrid === "function"
  )
    window.renderKosDeckGrid();
  if (
    document.getElementById("layer-quiz")?.classList.contains("active") &&
    typeof window.renderQuizList === "function"
  )
    window.renderQuizList();
  if (
    document.getElementById("layer-kalimat")?.classList.contains("active") &&
    typeof window.renderKalList === "function"
  )
    window.renderKalList();
  if (
    document.getElementById("grammar-screen")?.classList.contains("active") &&
    typeof window.renderGrammarList === "function"
  )
    window.renderGrammarList();
  console.log(`[TierUnlock] Tier "${newTier}" terbuka. HSK tersedia:`, hsk);
}

export function filterByUnlockedHSK(items) {
  const unlocked = getUnlockedHSK();
  return items.filter((item) => unlocked.includes(Number(item.hsk_level)));
}

/* ══════════════════════════════════════════
   EXPOSE KE WINDOW
══════════════════════════════════════════ */
window._tierUnlock = {
  getUnlockedTiers,
  isTierUnlocked,
  getUnlockedHSK,
  isHSKUnlocked,
  isBypassedHSK,
  getHighestUnlockedTier,
  getEntryPointDeck,
  isDeckBypassed,
  resolveQuizLock,
  resolveCumulativeLock,
  resolveVocabLock,
  resolveItemLock,
  lockMessage,
  loadUnlockedTiers,
  resetTiersCache,
  unlockTier,
  onTierUnlock,
  filterByUnlockedHSK,
  TIER_ORDER,
  TIER_LABEL,
  TIER_HSK,
  TIER_START_DECK,
};
