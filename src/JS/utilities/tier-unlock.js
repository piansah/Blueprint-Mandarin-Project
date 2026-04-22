/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   TIER-UNLOCK.JS — Sistem unlock tier terpusat (VERSI 3)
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

export const TIER_START_DECK = {
  pemula: 1,
  menengah: 15,
  lanjut: 25,
  master: 31,
  fasih: 39,
};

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
   GETTERS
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

export function getHighestUnlockedTier() {
  for (let i = TIER_ORDER.length - 1; i >= 0; i--) {
    if (_unlockedTiers[TIER_ORDER[i]]) return TIER_ORDER[i];
  }
  return "pemula";
}

export function getEntryPointDeck() {
  const highestTier = getHighestUnlockedTier();
  return TIER_START_DECK[highestTier] || 1;
}

export function isDeckBypassed(deckIndex) {
  const entryPoint = getEntryPointDeck();
  return deckIndex + 1 <= entryPoint;
}

export function isBypassedHSK(hskLevel) {
  const hsk = Number(hskLevel);
  const highestTier = getHighestUnlockedTier();
  const highestHSK = TIER_HSK[highestTier][0];
  return hsk <= highestHSK;
}

/* ══════════════════════════════════════════
   RESOLVE LOCK FUNCTIONS
══════════════════════════════════════════ */
export function resolveQuizLock({
  hskLevel,
  deckIndex,
  prevScore,
  threshold = 80,
}) {
  if (!isHSKUnlocked(hskLevel)) return { isLocked: true, reason: "tier" };
  if (deckIndex === 0) return { isLocked: false, reason: null };
  if (isDeckBypassed(deckIndex)) return { isLocked: false, reason: null };
  const isPrevCompleted = prevScore !== undefined && prevScore >= threshold;
  return isPrevCompleted
    ? { isLocked: false, reason: null }
    : { isLocked: true, reason: "sequential" };
}

export function resolveCumulativeLock({
  hskLevel,
  deckIndex,
  completedQuizCount,
  unlockAfter = 3,
}) {
  if (!isHSKUnlocked(hskLevel)) return { isLocked: true, reason: "tier" };
  const quizEntryPoint = getEntryPointDeck();
  const cumulativeEntryPoint = Math.floor(quizEntryPoint / unlockAfter);
  if (deckIndex + 1 <= cumulativeEntryPoint)
    return { isLocked: false, reason: null };
  const requiredQuizzes = (deckIndex + 1) * unlockAfter;
  const isUnlocked = (completedQuizCount || 0) >= requiredQuizzes;
  return isUnlocked
    ? { isLocked: false, reason: null }
    : { isLocked: true, reason: "sequential", requiredQuizzes };
}

export function resolveVocabLock({ hskLevel, deckIndex, prevDone }) {
  if (deckIndex === 0) return { isLocked: false, reason: null };
  if (isDeckBypassed(deckIndex)) return { isLocked: false, reason: null };
  return prevDone
    ? { isLocked: false, reason: null }
    : { isLocked: true, reason: "sequential" };
}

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
  if (!isHSKUnlocked(hskLevel)) return { isLocked: true, reason: "tier" };
  if (mode === "score")
    return resolveQuizLock({
      hskLevel,
      deckIndex: index,
      prevScore,
      threshold,
    });
  if (mode === "count")
    return resolveCumulativeLock({
      hskLevel,
      deckIndex: index,
      completedQuizCount: doneCount,
      unlockAfter: unlockAfter || 3,
    });
  if (mode === "done")
    return resolveVocabLock({ hskLevel, deckIndex: index, prevDone });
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
   LOAD DARI DB
   - Tidak ada timeout
   - _tiersLoaded hanya true jika data benar-benar ada
   - Kalau fetch sedang berjalan, caller lain tunggu promise yang sama
══════════════════════════════════════════ */
export async function loadUnlockedTiers() {
  const currentUser = getCurrentUser();
  if (!currentUser) return;

  // Kalau fetch sedang berjalan, tunggu promise yang sama
  if (_tiersLoadPromise) {
    await _tiersLoadPromise;
    return;
  }

  // Kalau sudah loaded dengan data valid, skip
  if (_tiersLoaded) return;

  _tiersLoadPromise = (async () => {
    try {
      const { data, error } = await supa
        .from("user_profile")
        .select("unlocked_tiers")
        .eq("user_id", currentUser.id)
        .maybeSingle();

      if (error) {
        console.warn("[TierUnlock] DB error:", error.message);
        return;
      }

      if (!data) {
        // Row belum ada — wajar untuk user baru, jangan set _tiersLoaded
        console.warn("[TierUnlock] user_profile row belum ada");
        return;
      }

      const tiers = data.unlocked_tiers ?? [];
      const newUnlocked = {
        pemula: true,
        menengah: false,
        lanjut: false,
        master: false,
        fasih: false,
      };
      tiers.forEach((t) => {
        const key = TIER_ALIAS[t] ?? t;
        if (key in newUnlocked) newUnlocked[key] = true;
      });
      newUnlocked.pemula = true; // pemula selalu terbuka
      _unlockedTiers = newUnlocked;
      _tiersLoaded = true;
      _syncToPetualangan();
    } catch (e) {
      console.warn("[TierUnlock] loadUnlockedTiers error:", e.message);
    } finally {
      _tiersLoadPromise = null;
    }
  })();

  await _tiersLoadPromise;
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
