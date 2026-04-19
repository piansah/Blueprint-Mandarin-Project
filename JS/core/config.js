/* ============================================================
   CONFIG.JS — Supabase Initialization & App Constants
   © 2026 Piansah — Mandarin Journey. All rights reserved.
   ============================================================ */

const SUPA_URL = "https://lnrtzyvhnqzkomklyfct.supabase.co";
const SUPA_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxucnR6eXZobnF6a29ta2x5ZmN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5MjU4NDAsImV4cCI6MjA4OTUwMTg0MH0.fB83sxLzNPf150JVVRe_Uvuv-R4ecD78E4KHXCnQV_0";

const supa = supabase.createClient(SUPA_URL, SUPA_KEY, {
  auth: {
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    storageKey: "hsk_supabase_session",
  },
});

/* ── Keys — populated at runtime by initKeys() ── */
let QUIZ_KEYS = [];
let HANZI_KEYS = [];
let KALIMAT_KEYS = [];
let FC_KEYS = [];
let TOTAL_DAYS = 0;

/* ── LocalStorage Constants ── */
const LS_HAN       = "hsk_han";
const LS_QUIZ_STATE  = "hsk_quiz_state";
const LS_KAL_STATE   = "hsk_kal_state";
const LS_GRAM_STATE  = "hsk_gram_state";
const LS_ACTIVE_QUIZ = "hsk_active_quiz";
const LS_ACTIVE_KAL  = "hsk_active_kal";

/* ── XP Constants ── */
// Flashcard
const XP_FC_PER_CARD     = 2;   // XP per kartu yang benar (quality 5)
const XP_FC_MATURE_BONUS = 5;   // bonus untuk mature card (interval ≥ 21 hari)
const XP_FC_BASE         = 10;  // XP base untuk done screen
const XP_FC_PER_HAFAL    = 2;   // XP per kartu hafal di done screen
// Cerita
const XP_CERITA_SELESAI   = 36; // XP saat cerita selesai dibaca
const XP_CERITA_QUIZ_HIGH = 20; // XP quiz pemahaman: skor ≥ 80%
const XP_CERITA_QUIZ_MID  = 12; // XP quiz pemahaman: skor ≥ 60%
const XP_CERITA_QUIZ_LOW  = 6;  // XP quiz pemahaman: skor < 60%
// Speaking
const XP_SPEAKING         = 20; // XP saat sesi speaking selesai

/* ============================================================
   THROTTLE — cegah spam query ke Supabase
   Cara pakai:
     if (!throttleOp("loadScores")) return;
     if (!throttleOp("renderQuizList", 2000)) return;
   Default cooldown: 1000ms. Key bebas, per operasi.
   ============================================================ */
const _throttleTs = {};

function throttleOp(key, ms = 1000) {
  const now = Date.now();
  if (_throttleTs[key] && now - _throttleTs[key] < ms) return false;
  _throttleTs[key] = now;
  return true;
}

/* Reset throttle tertentu — pakai saat user eksplisit refresh/reload */
function resetThrottle(key) {
  delete _throttleTs[key];
}

/* ============================================================
   RLS CHECK — cek semua tabel sekaligus, log hasilnya
   Panggil sekali dari console: checkRLS()
   Tidak perlu cek manual satu-satu di dashboard.
   ============================================================ */
async function checkRLS() {
  const tables = [
    "quiz_sets",
    "hanzi_sets",
    "kalimat_sets",
    "flashcard_sets",
    "hanzi_items",
    "user_scores",
  ];

  console.group("🔒 RLS Check — Mandarin Journey");

  for (const tbl of tables) {
    const { error } = await supa.from(tbl).insert({}).select().limit(1);

    if (!error) {
      console.warn(
        `⚠️  ${tbl}: INSERT berhasil tanpa auth — RLS mungkin OFF atau terlalu longgar`,
      );
    } else if (error.code === "42501") {
      console.log(`✅ ${tbl}: RLS aktif (INSERT ditolak dengan benar)`);
    } else if (error.code === "23502") {
      console.warn(
        `⚠️  ${tbl}: RLS mungkin OFF — query lolos ke DB (not-null error: ${error.message})`,
      );
    } else {
      console.info(`ℹ️  ${tbl}: error ${error.code} — ${error.message}`);
    }
  }

  console.groupEnd();
  console.log("💡 Untuk fix: Supabase Dashboard ❯❯ Authentication ❯❯ Policies");
}

/* ============================================================
   FETCH ALL KEYS — parallel, idempoten
   ============================================================ */
let _initKeysPromise = null;

async function initKeys() {
  if (_initKeysPromise && QUIZ_KEYS.length > 0) return _initKeysPromise;
  _initKeysPromise = null;

  _initKeysPromise = (async () => {
    const [quizRes, hanziRes, kalRes, fcRes] = await Promise.all([
      supa
        .from("quiz_sets")
        .select("key")
        .order("sort_order", { ascending: true }),
      supa
        .from("hanzi_sets")
        .select("key")
        .order("sort_order", { ascending: true }),
      supa
        .from("kalimat_sets")
        .select("key")
        .order("sort_order", { ascending: true }),
      supa
        .from("flashcard_sets")
        .select("id")
        .order("sort_order", { ascending: true }),
    ]);

    if (quizRes.error) console.error("initKeys: quiz_sets", quizRes.error);
    if (hanziRes.error) console.error("initKeys: hanzi_sets", hanziRes.error);
    if (kalRes.error)   console.error("initKeys: kalimat_sets", kalRes.error);
    if (fcRes.error)    console.error("initKeys: flashcard_sets", fcRes.error);

    QUIZ_KEYS    = (quizRes.data  || []).map((r) => r.key);
    HANZI_KEYS   = (hanziRes.data || []).map((r) => r.key);
    KALIMAT_KEYS = (kalRes.data   || []).map((r) => r.key);
    FC_KEYS      = (fcRes.data    || []).map((r) => `fc${r.id}`);
    TOTAL_DAYS   = QUIZ_KEYS.length;

    if (!QUIZ_KEYS.length && !HANZI_KEYS.length) {
      _initKeysPromise = null;
    }
  })();

  return _initKeysPromise;
}

/* ── Scores ready promise ── */
let _scoresLoadedResolve = null;
let _scoresHaveLoaded = false;
const scoresLoaded = new Promise((resolve) => {
  _scoresLoadedResolve = resolve;
});

function signalScoresLoaded() {
  _scoresHaveLoaded = true;
  if (_scoresLoadedResolve) {
    _scoresLoadedResolve();
    _scoresLoadedResolve = null;
  }
}

/* ── App Entry Point ── */
async function initApp() {
  await initKeys();
  await initAuth();
  if (typeof initNavbar === "function") initNavbar();
  if (typeof warmUpGlobalSearchCache === "function") {
    warmUpGlobalSearchCache();
  }
}
