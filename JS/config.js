/* ============================================================
   CONFIG.JS — Supabase Initialization & App Constants
   ============================================================ */

const SUPA_URL = "https://lnrtzyvhnqzkomklyfct.supabase.co";
const SUPA_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImxucnR6eXZobnF6a29ta2x5ZmN0Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzM5MjU4NDAsImV4cCI6MjA4OTUwMTg0MH0.fB83sxLzNPf150JVVRe_Uvuv-R4ecD78E4KHXCnQV_0";

const supa = supabase.createClient(SUPA_URL, SUPA_KEY);

/* ── Quiz Keys (HSK 1 & 2) ── */
const QUIZ_KEYS = [
  "q1","q2","q3","q4","q5","q6","q7","q8","q9","q10",
  "q11","q12","q13","q14","q15","q16","q17","q18","q19","q20",
  "q21","q22","q23","q24","q25",
  "q2_1","q2_2","q2_3","q2_4","q2_5","q2_6","q2_7","q2_8","q2_9","q2_10",
  "q2_11","q2_12","q2_13","q2_14","q2_15","q2_16","q2_17","q2_18","q2_19","q2_20",
  "q2_21","q2_22","q2_23","q2_24","q2_25","q2_26","q2_27","q2_28","q2_29","q2_30",
  "q2_31","q2_32","q2_33","q2_34","q2_35","q2_36","q2_37","q2_38","q2_39",
];

/* ── Hanzi Keys ── */
const HANZI_KEYS = [
  "h3","h6","h9","h12","h15","h18","h21","h25",
  "h30","h35","h40","h45","h50","h55","h60","h64",
];

/* ── Flashcard Keys ── */
const FC_KEYS = Array.from({ length: 64 }, (_, i) => `fc${i + 1}`);

/* ── Derived Constants ── */
const TOTAL_DAYS = QUIZ_KEYS.length;

const LS_HAN       = "hsk_han";
const LS_QUIZ_STATE = "hsk_quiz_state";
const LS_KAL_STATE  = "hsk_kal_state";
