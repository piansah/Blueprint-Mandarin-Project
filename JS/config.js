/* ============================================================
   CONFIG.JS — Supabase Initialization & App Constants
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
const LS_HAN = "hsk_han";
const LS_QUIZ_STATE = "hsk_quiz_state";
const LS_KAL_STATE = "hsk_kal_state";
const LS_GRAM_STATE = "hsk_gram_state";
const LS_ACTIVE_QUIZ = "hsk_active_quiz";
const LS_ACTIVE_KAL = "hsk_active_kal";

/* ── Fetch All Keys from DB (parallel, idempoten) ── */
let _initKeysPromise = null;

async function initKeys() {
  // Reuse promise hanya kalau sebelumnya BERHASIL (QUIZ_KEYS sudah terisi).
  // Kalau sebelumnya error / kosong, reset dan coba lagi.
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
    if (kalRes.error) console.error("initKeys: kalimat_sets", kalRes.error);
    if (fcRes.error) console.error("initKeys: flashcard_sets", fcRes.error);

    QUIZ_KEYS = (quizRes.data || []).map((r) => r.key);
    HANZI_KEYS = (hanziRes.data || []).map((r) => r.key);
    KALIMAT_KEYS = (kalRes.data || []).map((r) => r.key);
    FC_KEYS = (fcRes.data || []).map((r) => `fc${r.id}`);
    TOTAL_DAYS = QUIZ_KEYS.length;

    // Kalau masih kosong (semua query gagal), reset promise
    // supaya pemanggil berikutnya bisa retry
    if (!QUIZ_KEYS.length && !HANZI_KEYS.length) {
      _initKeysPromise = null;
    }
  })();

  return _initKeysPromise;
}

/* ── Scores ready promise — di-resolve oleh auth.js setelah fetch scores selesai ── */
let _scoresLoadedResolve = null;
let _scoresHaveLoaded = false; // flag permanen: true setelah scores pertama kali di-load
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
  checkOnboarding(); // tampilkan onboarding jika belum pernah (cek localStorage)
  await initAuth();
  // Tour: untuk user yang sudah lewati onboarding tapi belum lihat tour
  if (localStorage.getItem("hsk_onboarding_done")) {
    if (typeof checkTour === "function") checkTour();
  }
}