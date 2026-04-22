/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   LESSON/INDEX.JS — State, openLesson, fetchQuestions
   ============================================================ */

import { supa } from "../core/config.js";
import { lessonState, matchTemp, setMatchTemp } from "./state.js";
import {
  _lessonShowLoading,
  _lessonHideLoading,
  renderVocabIntro,
  renderQuestion,
  renderEmpty,
} from "./render.js";
import { lessonClose, lessonAskClose } from "./nav.js";
import { _vocabPrev } from "./render.js";

// ============================================================
// HARDWARE BACK BUTTON HANDLER
// ============================================================
let _lessonBackHandlerActive = false;

function _lessonPushHistoryState() {
  history.pushState({ lessonActive: true }, "", location.href);
}

export function _lessonIsVocabActive() {
  const vocabWrap = document.getElementById("lesson-vocab-wrap");
  return (
    vocabWrap &&
    vocabWrap.style.display !== "none" &&
    vocabWrap.innerHTML.trim() !== ""
  );
}

function _lessonBackHandler(e) {
  if (_lessonIsVocabActive()) {
    if (lessonState._vocabIdx === 0) {
      _lessonRemoveBackHandler();
      lessonClose();
    } else {
      _lessonPushHistoryState();
      _vocabPrev();
    }
    return;
  }

  const resultActive = document
    .getElementById("lesson-screen-result")
    ?.classList.contains("active");
  if (resultActive) {
    _lessonRemoveBackHandler();
    lessonClose();
    return;
  }

  if (lessonState.currentIdx === 0 && !lessonState.answered) {
    _lessonRemoveBackHandler();
    lessonClose();
    return;
  }

  _lessonPushHistoryState();
  lessonAskClose();
}

export function _lessonInstallBackHandler() {
  if (_lessonBackHandlerActive) return;
  _lessonBackHandlerActive = true;
  setTimeout(() => {
    _lessonPushHistoryState();
    window.addEventListener("popstate", _lessonBackHandler);
  }, 100);
}

export function _lessonRemoveBackHandler() {
  if (!_lessonBackHandlerActive) return;
  _lessonBackHandlerActive = false;
  window.removeEventListener("popstate", _lessonBackHandler);
}

// ============================================================
// OPEN LESSON
// ============================================================
export async function openLesson(unitId, unitData, sectionData, onFetchDone) {
  console.log("openLesson", unitId, unitData);

  const lessonOrder = unitData.nextLessonOrder || 1;

  lessonState.unitId = unitId;
  lessonState.unitData = unitData;
  lessonState.currentIdx = 0;
  lessonState.answered = false;
  lessonState.correctCount = 0;
  lessonState.wrongCount = 0;
  lessonState.selectedOption = null;
  lessonState.arrangeAnswer = [];
  lessonState.matchDoneCount = 0;
  lessonState.matchAllCorrect = false;
  lessonState.currentStreak = 0;
  lessonState.combo5Bonus = 0;
  lessonState.combo10Bonus = 0;
  lessonState.currentLessonOrder = lessonOrder;
  lessonState.totalLessons = unitData.totalLessons || 0;
  lessonState._wrongQueue = [];
  lessonState._isReviewRound = false;
  lessonState._lastWasWrong = false;
  lessonState._needsMapRefresh = false;
  lessonState._originalTotal = 0;
  lessonState._originalCorrect = 0;
  lessonState._originalWrong = 0;
  lessonState._vocabList = [];
  lessonState._vocabIdx = 0;
  lessonState._pendingRender = null;
  setMatchTemp({ type: null, idx: null });

  const actionBar = document.querySelector(".lesson-action-bar");
  const progressTop = document.querySelector(".lesson-progress-top");
  if (actionBar) actionBar.style.display = "none";
  if (progressTop) progressTop.style.display = "none";

  const vocabWrap = document.getElementById("lesson-vocab-wrap");
  if (vocabWrap) {
    vocabWrap.innerHTML = "";
    vocabWrap.style.display = "none";
  }

  _lessonInstallBackHandler();
  _lessonShowLoading(unitData);

  await fetchQuestions(unitId, lessonOrder);

  if (typeof onFetchDone === "function") onFetchDone();

  _lessonHideLoading();

  const vocabRaw = unitData.vocab_intro;
  const isPracticeOrReview =
    unitData.type === "practice" || unitData.type === "review";
  const vocabForLesson =
    (!isPracticeOrReview && vocabRaw?.[String(lessonOrder)]) || null;

  if (
    vocabForLesson &&
    Array.isArray(vocabForLesson) &&
    vocabForLesson.length > 0
  ) {
    lessonState._vocabList = vocabForLesson;
    lessonState._vocabIdx = 0;
    lessonState._pendingRender = () => renderVocabIntro();
  } else {
    lessonState._pendingRender = () => {
      if (lessonState.questions.length > 0) renderQuestion();
      else renderEmpty();
    };
  }

  if (typeof lessonState._pendingRender === "function") {
    lessonState._pendingRender();
    lessonState._pendingRender = null;
  }
}

// ============================================================
// FETCH FROM DB
// ============================================================
export async function fetchQuestions(unitId, lessonOrder) {
  const { data, error } = await supa
    .from("adv_lesson_questions")
    .select("*")
    .eq("unit_id", unitId)
    .eq("lesson_order", lessonOrder)
    .order("question_order");

  if (error) {
    console.error("Fetch error:", error);
    lessonState.questions = [];
    return;
  }

  lessonState.questions = data.map((q) => ({
    id: q.id,
    type: q.type,
    ...q.data,
  }));

  console.log(
    `Questions loaded: ${lessonState.questions.length} (unit ${unitId}, lesson_order ${lessonOrder})`,
  );
}

// ============================================================
// LESSON RESUME — Save/Restore ke localStorage
// ============================================================
const _LS_KEY = "mj_lesson_resume";
const _RESUME_TTL = 30 * 60 * 1000; // 30 menit

export function saveLessonStateToStorage() {
  if (!lessonState.unitId) return;
  try {
    localStorage.setItem(
      _LS_KEY,
      JSON.stringify({
        unitId: lessonState.unitId,
        unitData: lessonState.unitData,
        currentIdx: lessonState.currentIdx,
        currentLessonOrder: lessonState.currentLessonOrder,
        correctCount: lessonState.correctCount,
        wrongCount: lessonState.wrongCount,
        currentStreak: lessonState.currentStreak,
        combo5Bonus: lessonState.combo5Bonus,
        combo10Bonus: lessonState.combo10Bonus,
        _isReviewRound: lessonState._isReviewRound,
        _originalTotal: lessonState._originalTotal,
        _originalCorrect: lessonState._originalCorrect,
        _originalWrong: lessonState._originalWrong,
        savedAt: Date.now(),
      }),
    );
  } catch (e) {
    console.warn("saveLessonStateToStorage:", e);
  }
}

export function clearLessonStateFromStorage() {
  localStorage.removeItem(_LS_KEY);
}

export async function tryResumeLessonFromStorage() {
  try {
    const raw = localStorage.getItem(_LS_KEY);
    if (!raw) return false;

    const saved = JSON.parse(raw);

    // Expired
    if (Date.now() - saved.savedAt > _RESUME_TTL) {
      localStorage.removeItem(_LS_KEY);
      return false;
    }

    // Buka lesson dari awal dulu (load questions)
    await openLesson(saved.unitId, saved.unitData, null, null);

    // Restore progress ke soal yang terakhir dikerjakan
    lessonState.currentIdx = saved.currentIdx;
    lessonState.correctCount = saved.correctCount;
    lessonState.wrongCount = saved.wrongCount;
    lessonState.currentStreak = saved.currentStreak;
    lessonState.combo5Bonus = saved.combo5Bonus;
    lessonState.combo10Bonus = saved.combo10Bonus;
    lessonState._isReviewRound = saved._isReviewRound;
    lessonState._originalTotal = saved._originalTotal;
    lessonState._originalCorrect = saved._originalCorrect;
    lessonState._originalWrong = saved._originalWrong;

    // Re-render soal di posisi terakhir
    if (lessonState.questions.length > 0) renderQuestion();

    console.log(
      `Lesson resumed: unit ${saved.unitId}, idx ${saved.currentIdx}`,
    );
    return true;
  } catch (e) {
    console.warn("tryResumeLessonFromStorage:", e);
    localStorage.removeItem(_LS_KEY);
    return false;
  }
}

// ============================================================
// EXPOSE GLOBALS
// ============================================================
window.openLesson = openLesson;
window.saveLessonStateToStorage = saveLessonStateToStorage;
window.clearLessonStateFromStorage = clearLessonStateFromStorage;
window.tryResumeLessonFromStorage = tryResumeLessonFromStorage;
