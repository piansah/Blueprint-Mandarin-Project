/* ============================================================
   CONFIG.JS — Supabase Initialization & App Constants
   ============================================================ */

const SUPA_URL = "https://lnrtzyvhnqzkomklyfct.supabase.co";
const SUPA_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxucnR6eXZobnF6a29ta2x5ZmN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5MjU4NDAsImV4cCI6MjA4OTUwMTg0MH0.fB83sxLzNPf150JVVRe_Uvuv-R4ecD78E4KHXCnQV_0";

const supa = supabase.createClient(SUPA_URL, SUPA_KEY);

/* ── Dynamic Keys (diisi oleh initAppKeys()) ── */
let QUIZ_KEYS  = [];
let HANZI_KEYS = [];
let FC_KEYS    = [];
let KAL_KEYS   = [];

/* ── Derived (diupdate setelah initAppKeys()) ── */
let TOTAL_DAYS = 0;

/* ── LocalStorage Keys ── */
const LS_HAN        = "hsk_han";
const LS_QUIZ_STATE = "hsk_quiz_state";
const LS_KAL_STATE  = "hsk_kal_state";

/* ── Init: Load semua keys dari DB ── */
async function initAppKeys() {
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

  if (quizRes.data  && quizRes.data.length)  QUIZ_KEYS  = quizRes.data.map((r) => r.key);
  if (hanziRes.data && hanziRes.data.length) HANZI_KEYS = hanziRes.data.map((r) => r.key);
  if (fcRes.data    && fcRes.data.length)    FC_KEYS    = fcRes.data.map((r) => `fc${r.id}`);
  if (kalRes.data   && kalRes.data.length)   KAL_KEYS   = kalRes.data.map((r) => r.key);

  TOTAL_DAYS = QUIZ_KEYS.length;

  if (quizRes.error)  console.error("initAppKeys: quiz_sets error",      quizRes.error);
  if (hanziRes.error) console.error("initAppKeys: hanzi_sets error",     hanziRes.error);
  if (fcRes.error)    console.error("initAppKeys: flashcard_sets error", fcRes.error);
  if (kalRes.error)   console.error("initAppKeys: kalimat_sets error",   kalRes.error);
}