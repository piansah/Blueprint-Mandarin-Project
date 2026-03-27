/* ============================================================
   CONFIG.JS — Supabase Initialization & App Constants
   ============================================================ */

const SUPA_URL = "https://lnrtzyvhnqzkomklyfct.supabase.co";
const SUPA_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxucnR6eXZobnF6a29ta2x5ZmN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5MjU4NDAsImV4cCI6MjA4OTUwMTg0MH0.fB83sxLzNPf150JVVRe_Uvuv-R4ecD78E4KHXCnQV_0";

const supa = supabase.createClient(SUPA_URL, SUPA_KEY);

/* ── Quiz Keys (HSK 1 & 2) ── */
const QUIZ_KEYS = [
  // HSK 1 Quiz Keys (q1 - q29)
  "q1","q2","q3","q4","q5","q6","q7","q8","q9","q10",
  "q11","q12","q13","q14","q15","q16","q17","q18","q19","q20",
  "q21","q22","q23","q24","q25","q26","q27","q28","q29",
  // HSK 2 Quiz Keys (q30 - q68)
  "q30","q31","q32","q33","q34","q35","q36","q37","q38","q39",
  "q40","q41","q42","q43","q44","q45","q46","q47","q48","q49",
  "q50","q51","q52","q53","q54","q55","q56","q57","q58","q59",
  "q60","q61","q62","q63","q64","q65","q66","q67","q68"
];

/* ── Hanzi Keys (HSK 1 & 2) ── */
const HANZI_KEYS = [
  // HSK 1 Hanzi Keys (h3 - h29)
  "h3","h6","h9","h12","h15","h18","h21","h24","h29",
  // HSK 2 Hanzi Keys (h32 - h68)
  "h32","h35","h38","h41","h44","h47","h50","h53","h56","h59","h62","h65","h68"
];

/* ── Kalimat Keys (HSK 1 & 2) ── */
const KALIMAT_KEYS = [
  // HSK 1 Kalimat Keys (k3 - k29)
  "k3","k6","k9","k12","k15","k18","k21","k24","k29",
  // HSK 2 Kalimat Keys (k32 - k68)
  "k32","k35","k38","k41","k44","k47","k50","k53","k56","k59","k62","k65","k68"
];

/* ── Flashcard Keys ── */
const FC_KEYS = Array.from({ length: 64 }, (_, i) => `fc${i + 1}`);

/* ── Derived Constants ── */
const TOTAL_DAYS = QUIZ_KEYS.length;

const LS_HAN       = "hsk_han";
const LS_QUIZ_STATE = "hsk_quiz_state";
const LS_KAL_STATE  = "hsk_kal_state";