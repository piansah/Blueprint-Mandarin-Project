/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   LESSON/INDEX.JS — State, openLesson, fetchQuestions
   ============================================================ */

// ============================================================
// STATE
// ============================================================
let lessonState = {
  _pendingRender: null,
  unitId: null,
  unitData: null,
  questions: [],
  currentIdx: 0,
  answered: false,
  correctCount: 0,
  wrongCount: 0,
  selectedOption: null,
  arrangeAnswer: [],
  matchSelected: null,
  matchDoneCount: 0,
  matchAllCorrect: false,
  currentLessonOrder: 1,
  totalLessons: 0,
  currentStreak: 0,
  combo5Bonus: 0,
  combo10Bonus: 0,
  _wrongQueue: [],
  _isReviewRound: false,
  _lastWasWrong: false,
  _needsMapRefresh: false,
  _originalTotal: 0,
  _originalCorrect: 0,
  _originalWrong: 0,
  // Vocab intro
  _vocabList: [],
  _vocabIdx: 0,
};

let matchTemp = { type: null, idx: null };

// ============================================================
// HARDWARE BACK BUTTON HANDLER
// ============================================================
let _lessonBackHandlerActive = false;

function _lessonPushHistoryState() {
  history.pushState({ lessonActive: true }, "", location.href);
}

function _lessonIsVocabActive() {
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

function _lessonInstallBackHandler() {
  if (_lessonBackHandlerActive) return;
  _lessonBackHandlerActive = true;
  setTimeout(() => {
    _lessonPushHistoryState();
    window.addEventListener("popstate", _lessonBackHandler);
  }, 100);
}

function _lessonRemoveBackHandler() {
  if (!_lessonBackHandlerActive) return;
  _lessonBackHandlerActive = false;
  window.removeEventListener("popstate", _lessonBackHandler);
}

// ============================================================
// OPEN LESSON
// ============================================================
async function openLesson(unitId, unitData, sectionData, onFetchDone) {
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
  matchTemp = { type: null, idx: null };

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
  const vocabForLesson = vocabRaw?.[String(lessonOrder)] || null;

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
async function fetchQuestions(unitId, lessonOrder) {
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
// EXPOSE GLOBALS
// ============================================================
window.openLesson = openLesson;
