/* ============================================================
   CONFIG.JS — Supabase Initialization & App Constants
   ============================================================ */

const SUPA_URL = "https://lnrtzyvhnqzkomklyfct.supabase.co";
const SUPA_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxucnR6eXZobnF6a29ta2x5ZmN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5MjU4NDAsImV4cCI6MjA4OTUwMTg0MH0.fB83sxLzNPf150JVVRe_Uvuv-R4ecD78E4KHXCnQV_0";

const supa = supabase.createClient(SUPA_URL, SUPA_KEY);

/* ── Dynamic Keys (diisi oleh initAppKeys) ── */
let QUIZ_KEYS  = [];
let HANZI_KEYS = [];
let FC_KEYS    = [];
let KAL_KEYS   = [];

/* ── Derived (diupdate setelah initAppKeys) ── */
let TOTAL_DAYS = 0;
let isInitialized = false;

/* ── LocalStorage Keys ── */
const LS_HAN        = "hsk_han";
const LS_QUIZ_STATE = "hsk_quiz_state";
const LS_KAL_STATE  = "hsk_kal_state";

/* ── Init App Keys from DB ── */
async function initAppKeys() {
  try {
    const [quizRes, hanziRes, fcRes, kalRes] = await Promise.all([
      supa.from("quiz_sets")
        .select("key")
        .order("sort_order", { ascending: true }),
      supa.from("hanzi_sets")
        .select("key")
        .order("hsk_level", { ascending: true })
        .order("sort_order", { ascending: true }),
      supa.from("flashcard_sets")
        .select("id")
        .order("id", { ascending: true }),
      supa.from("kalimat_sets")
        .select("key")
        .order("hsk_level", { ascending: true })
        .order("sort_order", { ascending: true }),
    ]);

    if (quizRes.data && quizRes.data.length) {
      QUIZ_KEYS = quizRes.data.map((r) => r.key);
    } else if (quizRes.error) {
      console.error("initAppKeys: quiz_sets error", quizRes.error);
    }

    if (hanziRes.data && hanziRes.data.length) {
      HANZI_KEYS = hanziRes.data.map((r) => r.key);
    } else if (hanziRes.error) {
      console.error("initAppKeys: hanzi_sets error", hanziRes.error);
    }

    if (fcRes.data && fcRes.data.length) {
      FC_KEYS = fcRes.data.map((r) => `fc${r.id}`);
    } else if (fcRes.error) {
      console.error("initAppKeys: flashcard_sets error", fcRes.error);
    }

    if (kalRes.data && kalRes.data.length) {
      KAL_KEYS = kalRes.data.map((r) => r.key);
    } else if (kalRes.error) {
      console.error("initAppKeys: kalimat_sets error", kalRes.error);
    }

    TOTAL_DAYS = QUIZ_KEYS.length;
    isInitialized = true;

    console.log("✅ App initialized:", {
      quizKeys: QUIZ_KEYS.length,
      hanziKeys: HANZI_KEYS.length,
      fcKeys: FC_KEYS.length,
      kalKeys: KAL_KEYS.length,
      totalDays: TOTAL_DAYS
    });

    return true;
  } catch (error) {
    console.error("initAppKeys: unexpected error", error);
    return false;
  }
}

/* ── Wait for initialization before using keys ── */
async function waitForInit() {
  if (!isInitialized) {
    await initAppKeys();
  }
  return isInitialized;
}

/* ── Helper functions to get keys safely ── */
function getQuizKeys() {
  if (!isInitialized) {
    console.warn("⚠️ App not initialized yet, call initAppKeys() first");
  }
  return QUIZ_KEYS;
}

function getHanziKeys() {
  if (!isInitialized) {
    console.warn("⚠️ App not initialized yet, call initAppKeys() first");
  }
  return HANZI_KEYS;
}

function getFcKeys() {
  if (!isInitialized) {
    console.warn("⚠️ App not initialized yet, call initAppKeys() first");
  }
  return FC_KEYS;
}

function getKalKeys() {
  if (!isInitialized) {
    console.warn("⚠️ App not initialized yet, call initAppKeys() first");
  }
  return KAL_KEYS;
}

/* ── Export untuk digunakan di file lain (jika menggunakan modules) ── */
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    supa,
    initAppKeys,
    waitForInit,
    getQuizKeys,
    getHanziKeys,
    getFcKeys,
    getKalKeys,
    QUIZ_KEYS,
    HANZI_KEYS,
    FC_KEYS,
    KAL_KEYS,
    TOTAL_DAYS,
    LS_HAN,
    LS_QUIZ_STATE,
    LS_KAL_STATE
  };
}