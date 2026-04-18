/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   LESSON.JS — v7: bug fixes
   - FIX 1: Typo "Review Saol Salah" → "Review Soal Salah"
   - FIX 2: Hardware back button (browser/mobile) memunculkan
             konfirmasi keluar via popstate + history.pushState
   - FIX 3: Feedback panel tidak tembus (z-index & stacking)
   - FIX 4: Progress bar soal terakhir animasi ke 100% dulu,
             baru pindah screen setelah delay 400ms
   - FIX 5: padding-top lesson container dinaikkan ~10dvh
   ============================================================ */

// ============================================================
// STATE
// ============================================================
let lessonState = {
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
  // Lesson tracking
  currentLessonOrder: 1,
  totalLessons: 0,
  // Combo & XP tracking
  currentStreak: 0,
  combo5Bonus: 0,
  combo10Bonus: 0,
  // Review soal salah
  _wrongQueue: [],
  _isReviewRound: false,
  _lastWasWrong: false,
  _needsMapRefresh: false,
  // FIX performa: track total asli sebelum review round
  _originalTotal: 0,
  _originalCorrect: 0,
  _originalWrong: 0,
};

let matchTemp = { type: null, idx: null };

// ============================================================
// SVG ICONS
// ============================================================
const SVG_LISTEN = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
  <path d="M12 3C7.03 3 3 7.03 3 12C3 14.47 3.97 16.72 5.56 18.37L4.15 19.78C2.23 17.78 1 15.03 1 12C1 5.93 5.93 1 12 1C18.07 1 23 5.93 23 12C23 15.03 21.77 17.78 19.85 19.78L18.44 18.37C20.03 16.72 21 14.47 21 12C21 7.03 16.97 3 12 3Z" fill="currentColor"/>
  <path d="M12 7C9.24 7 7 9.24 7 12C7 13.38 7.56 14.62 8.46 15.54L7.05 16.95C5.79 15.68 5 13.93 5 12C5 8.13 8.13 5 12 5C15.87 5 19 8.13 19 12C19 13.93 18.21 15.68 16.95 16.95L15.54 15.54C16.44 14.62 17 13.38 17 12C17 9.24 14.76 7 12 7Z" fill="currentColor"/>
  <circle cx="12" cy="12" r="2.5" fill="currentColor"/>
</svg>`;

const SVG_MIC = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="9" y="2" width="6" height="11" rx="3" fill="currentColor"/>
  <path d="M5 11C5 14.87 8.13 18 12 18C15.87 18 19 14.87 19 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <line x1="12" y1="18" x2="12" y2="22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
  <line x1="8" y1="22" x2="16" y2="22" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>
</svg>`;

const SVG_MIC_REC = `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="9" y="2" width="6" height="11" rx="3" fill="#f87171"/>
  <path d="M5 11C5 14.87 8.13 18 12 18C15.87 18 19 14.87 19 11" stroke="#f87171" stroke-width="2" stroke-linecap="round"/>
  <line x1="12" y1="18" x2="12" y2="22" stroke="#f87171" stroke-width="2" stroke-linecap="round"/>
  <line x1="8" y1="22" x2="16" y2="22" stroke="#f87171" stroke-width="2" stroke-linecap="round"/>
  <circle cx="12" cy="12" r="10" stroke="#f87171" stroke-width="1.5" opacity="0.4"/>
</svg>`;

// ============================================================
// TTS HELPER
// ============================================================
function _lessonSpeak(text) {
  if (typeof speakMandarin === "function" && text) {
    speakMandarin(text, null, true);
  }
}

function _lessonGetCurrentHanzi() {
  const q = lessonState.questions[lessonState.currentIdx];
  if (!q) return null;
  if (q.type === "mc") {
    if (q.mode === "meaning_to_hanzi") return null;
    return q.question?.hanzi || null;
  }
  if (q.type === "tf" || q.type === "speaking")
    return q.question?.hanzi || null;
  if (q.type === "arrange") return null;
  if (q.type === "fill") return q.question?.full_hanzi || null;
  if (q.type === "match") return null;
  if (q.type === "dictation") return null;
  return null;
}

// ============================================================
// FIX 2: HARDWARE BACK BUTTON HANDLER
// Saat lesson aktif, tombol back browser/HP memunculkan
// konfirmasi keluar, bukan langsung keluar.
// ============================================================
let _lessonBackHandlerActive = false;

function _lessonPushHistoryState() {
  history.pushState({ lessonActive: true }, "", location.href);
}

function _lessonBackHandler(e) {
  // Jika result screen aktif, boleh keluar langsung
  const resultActive = document
    .getElementById("lesson-screen-result")
    ?.classList.contains("active");
  if (resultActive) {
    _lessonRemoveBackHandler();
    lessonClose();
    return;
  }
  // Jika soal pertama belum dijawab, boleh keluar langsung
  if (lessonState.currentIdx === 0 && !lessonState.answered) {
    _lessonRemoveBackHandler();
    lessonClose();
    return;
  }
  // Selain itu: push state lagi agar back tidak keluar, tampilkan modal
  _lessonPushHistoryState();
  lessonAskClose();
}

function _lessonInstallBackHandler() {
  if (_lessonBackHandlerActive) return;
  _lessonBackHandlerActive = true;
  _lessonPushHistoryState();
  window.addEventListener("popstate", _lessonBackHandler);
}

function _lessonRemoveBackHandler() {
  if (!_lessonBackHandlerActive) return;
  _lessonBackHandlerActive = false;
  window.removeEventListener("popstate", _lessonBackHandler);
}

// ============================================================
// OPEN LESSON
// ============================================================
async function openLesson(unitId, unitData, sectionData) {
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
  matchTemp = { type: null, idx: null };

  await fetchQuestions(unitId, lessonOrder);

  if (lessonState.questions.length > 0) {
    renderQuestion();
  } else {
    renderEmpty();
  }

  showScreen("lesson-screen");
  const actionBar = document.querySelector(".lesson-action-bar");
  const progressTop = document.querySelector(".lesson-progress-top");
  if (actionBar) actionBar.style.display = "";
  if (progressTop) progressTop.style.display = "";

  // FIX 2: pasang back handler saat lesson dibuka
  _lessonInstallBackHandler();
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
// RENDER EMPTY
// ============================================================
function renderEmpty() {
  const wrap = document.getElementById("lesson-question-wrap");
  if (wrap) {
    wrap.innerHTML = `
      <div style="text-align:center; padding:60px 20px;">
        <div style="font-size:48px;">📭</div>
        <div style="font-size:18px; margin-top:16px;">Belum ada soal</div>
      </div>
    `;
  }
  const btn = document.getElementById("lessonBtnCek");
  if (btn) btn.style.display = "none";
}

// ============================================================
// RENDER QUESTION
// ============================================================
function renderQuestion() {
  document.getElementById("lesson-screen-intro")?.classList.remove("active");
  document.getElementById("lesson-screen-question")?.classList.add("active");
  document.getElementById("lesson-screen-result")?.classList.remove("active");

  updateProgress();

  const q = lessonState.questions[lessonState.currentIdx];
  if (!q) return;

  const wrap = document.getElementById("lesson-question-wrap");
  if (!wrap) return;

  let html = "";

  // ========== MC ==========
  if (q.type === "mc") {
    const letters = ["A", "B", "C", "D"];
    const indexed = q.options.map((opt, i) => ({ opt, origIdx: i }));
    const shuffled = [...indexed].sort(() => Math.random() - 0.5);
    lessonState._mcShuffled = shuffled;

    if (q.mode === "meaning_to_hanzi") {
      html += `
      <div class="lesson-question-header">
        <div class="fill-sentence" style="font-size:18px; line-height:1.6;">${q.question.meaning}</div>
      </div>
      <div class="options">`;
      shuffled.forEach(({ opt, origIdx }, i) => {
        html += `
        <div class="option" onclick="selectOption(${i})" data-idx="${i}" data-orig="${origIdx}">
          <span class="opt-letter">${letters[i]}</span>
          <div class="opt-content">
            <div class="opt-hanzi">${opt.hanzi}</div>
            <div class="opt-pinyin" style="font-size:11px;color:var(--txt2,#aaa);">${opt.pinyin || ""}</div>
          </div>
        </div>`;
      });
      html += `</div>`;
    } else {
      const qHanzi = q.question.hanzi;
      html += `
      <div class="lesson-question-header" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
        <div class="hanzi-big">${qHanzi}</div>
        <div class="pinyin">${q.question.pinyin}</div>
      </div>
      <div class="options">`;
      shuffled.forEach(({ opt, origIdx }, i) => {
        const isString = typeof opt === "string";
        html += `
        <div class="option" onclick="selectOption(${i})" data-idx="${i}" data-orig="${origIdx}">
          <span class="opt-letter">${letters[i]}</span>
          <div class="opt-content">
            <div class="opt-meaning">${isString ? opt : opt.meaning}</div>
          </div>
        </div>`;
      });
      html += `</div>`;
    }
  }

  // ========== TF ==========
  else if (q.type === "tf") {
    const qHanzi = q.question.hanzi;
    html += `
      <div class="lesson-question-header" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
        <div class="hanzi-big">${qHanzi}</div>
        <div class="pinyin">${q.question.pinyin}</div>
      </div>
      <div class="tf-box">Terjemahan: "${q.statement}"</div>
      <div class="tf-options">
        <div class="tf-opt" onclick="selectTF(true)">✅ Benar</div>
        <div class="tf-opt" onclick="selectTF(false)">❌ Salah</div>
      </div>`;
  }

  // ========== ARRANGE ==========
  else if (q.type === "arrange") {
    if (q.mode === "arrange_meaning") {
      const qHanzi = q.question.hanzi;
      html += `
        <div class="lesson-question-header" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
          <div class="hanzi-big">${qHanzi}</div>
          <div class="pinyin">${q.question.pinyin}</div>
        </div>
        <div class="arrange-drop arrange-drop--meaning" id="arrangeDrop">
          <span class="placeholder">Ketuk kata untuk menyusun...</span>
        </div>
        <div class="word-bank" id="wordBank">`;
      const shuffled = [...q.words].sort(() => Math.random() - 0.5);
      shuffled.forEach((w) => {
        html += `
          <div class="word word--meaning" onclick="addWord(this)"
            data-hanzi="${w.hanzi}" data-pinyin="${w.pinyin}" data-meaning="${w.meaning}">
            <span class="word-meaning-label">${w.meaning}</span>
          </div>`;
      });
      html += `</div>`;
    } else {
      html += `
        <div class="instr">${q.question.target_meaning}</div>
        <div class="arrange-drop" id="arrangeDrop">
          <span class="placeholder">Ketuk kata untuk menyusun...</span>
        </div>
        <div class="word-bank" id="wordBank">`;
      const shuffled = [...q.words].sort(() => Math.random() - 0.5);
      shuffled.forEach((w) => {
        html += `
          <div class="word" onclick="addWord(this)"
            data-hanzi="${w.hanzi}" data-pinyin="${w.pinyin}" data-meaning="${w.meaning}">
            <span class="word-hz">${w.hanzi}</span>
            <span class="word-py">${w.pinyin}</span>
          </div>`;
      });
      html += `</div>`;
    }
  }

  // ========== MATCH ==========
  else if (q.type === "match") {
    const shuffledRight = [...q.pairs].sort(() => Math.random() - 0.5);
    html += `<div class="match-grid">`;
    q.pairs.forEach((p, i) => {
      const rightPair = shuffledRight[i];
      const rightOrigIdx = q.pairs.findIndex(
        (x) => x.meaning === rightPair.meaning,
      );
      html += `
      <div class="match-item hanzi-item" onclick="selectHanziWithListen(${i}, '${p.hanzi.replace(/'/g, "\\'")}' )" data-idx="${i}">
        <div>${p.hanzi}</div>
        <span class="match-pinyin">${p.pinyin}</span>
      </div>
      <div class="match-item meaning-item" onclick="selectMeaning(${rightOrigIdx})" data-idx="${rightOrigIdx}">
        <div class="match-meaning-text">${rightPair.meaning}</div>
      </div>`;
    });
    html += `</div>`;
  }

  // ========== FILL ==========
  else if (q.type === "fill") {
    let hintPinyin = q.question.full_pinyin;
    const blankWord = q.options[q.answer].hanzi;
    hintPinyin = hintPinyin.replace(blankWord, "_____");

    html += `
    <div class="fill-sentence">
      ${q.before}<span class="blank" id="blankSpan">___</span>${q.after}
    </div>
    <div class="pinyin hint-pinyin">${hintPinyin}</div>
    <div class="meaning hint-meaning">${q.question.full_meaning}</div>
    <div class="options">`;
    const letters = ["A", "B", "C", "D"];
    q.options.forEach((opt, i) => {
      html += `
      <div class="option" onclick="selectFill(${i})" data-idx="${i}">
        <span class="opt-letter">${letters[i]}</span>
        <div class="opt-content">
          <div class="opt-hanzi">${opt.hanzi}</div>
        </div>
      </div>`;
    });
    html += `</div>`;
  }

  // ========== DICTATION ==========
  else if (q.type === "dictation") {
    const letters = ["A", "B", "C", "D"];
    const indexed = q.options.map((opt, i) => ({ opt, origIdx: i }));
    const shuffled = [...indexed].sort(() => Math.random() - 0.5);
    lessonState._mcShuffled = shuffled;

    html += `
      <div class="dictation-prompt">
        <div class="dictation-hint">Dengarkan dan pilih hanzi yang benar</div>
        <button class="dictation-play-btn" id="dictationPlayBtn" onclick="_dictationPlay()">
          ${SVG_LISTEN}
          <span id="dictationPlayLabel">Putar Audio</span>
        </button>
      </div>
      <div class="options">`;
    shuffled.forEach(({ opt, origIdx }, i) => {
      html += `
        <div class="option" onclick="selectOption(${i})" data-idx="${i}" data-orig="${origIdx}">
          <span class="opt-letter">${letters[i]}</span>
          <div class="opt-content">
            <div class="opt-hanzi">${opt.hanzi}</div>
            <div class="opt-pinyin" style="font-size:11px;color:var(--txt2,#aaa);">${opt.pinyin || ""}</div>
          </div>
        </div>`;
    });
    html += `</div>`;
  }

  // ========== SPEAKING ==========
  else if (q.type === "speaking") {
    const qHanzi = q.question.hanzi;
    html += `
      <div class="lesson-question-header" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
        <div class="hanzi-big">${qHanzi}</div>
        <div class="pinyin">${q.question.pinyin}</div>
      </div>
      <div class="speaking-meaning">${q.question.meaning}</div>
      <button class="speak-btn" id="lessonMicBtn" onclick="toggleLessonMic()">
        ${SVG_MIC}
        <span id="lessonMicLabel">Coba Ucapkan</span>
      </button>
      <div class="lesson-spk-feedback" id="lessonSpkFb"></div>`;
  }

  wrap.innerHTML = html;

  // Reset state per soal
  lessonState.answered = false;
  lessonState.selectedOption = null;
  lessonState.arrangeAnswer = [];
  lessonState.matchDoneCount = 0;
  lessonState.matchAllCorrect = false;
  matchTemp = { type: null, idx: null };

  resetFeedback();
  setBtnReady(false);
  const btn = document.getElementById("lessonBtnCek");
  if (btn) {
    btn.textContent = "✓ Cek Jawaban";
    btn.className = "lesson-btn-cek";
    btn.style.display = "block";
  }

  if (q.type === "speaking") {
    if (btn) btn.style.display = "none";
  }

  // Auto-play TTS
  const hanziToSpeak = _lessonGetCurrentHanzi();
  if (hanziToSpeak) {
    setTimeout(() => _lessonSpeak(hanziToSpeak), 300);
  }
}

// ============================================================
// DICTATION HELPER
// ============================================================
function _dictationPlay() {
  const q = lessonState.questions[lessonState.currentIdx];
  if (!q || q.type !== "dictation") return;
  const hanzi = q.question?.hanzi;
  if (!hanzi) return;

  const btn = document.getElementById("dictationPlayBtn");
  const label = document.getElementById("dictationPlayLabel");
  if (btn) btn.classList.add("dictation-play-btn--playing");
  if (label) label.textContent = "Memutar...";

  _lessonSpeak(hanzi);

  setTimeout(() => {
    if (btn) btn.classList.remove("dictation-play-btn--playing");
    if (label) label.textContent = "Putar Lagi";
  }, 1800);
}

// ============================================================
// SPEAKING / MIC
// ============================================================
let _lessonMicActive = false;
let _lessonMicRecog = null;

function toggleLessonMic() {
  _lessonMicActive ? _stopLessonMic() : _startLessonMic();
}

function _startLessonMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    _setLessonSpkFb("err", "Browser tidak mendukung. Gunakan Chrome/Edge.");
    return;
  }

  _lessonMicActive = true;
  _updateMicBtn(true);
  _setLessonSpkFb("", "");

  const q = lessonState.questions[lessonState.currentIdx];

  _lessonMicRecog = new SR();
  _lessonMicRecog.lang = "zh-CN";
  _lessonMicRecog.interimResults = true;
  _lessonMicRecog.maxAlternatives = 3;

  _lessonMicRecog.onresult = (e) => {
    const result = e.results[0];
    if (!result.isFinal) {
      _setLessonSpkFb("interim", `"${result[0].transcript}" ...`);
      return;
    }

    const alternatives = Array.from({ length: result.length }, (_, i) =>
      result[i].transcript.trim(),
    );
    const first = alternatives[0];
    const hz = q.question?.hanzi || "";

    let bestScore = 0;
    alternatives.forEach((t) => {
      const sc =
        typeof _spkSimilarity === "function"
          ? _spkSimilarity(t, hz)
          : _lessonFallbackSimilarity(t, hz);
      if (sc > bestScore) bestScore = sc;
    });

    if (bestScore >= 80) {
      _setLessonSpkFb("ok", `✓ Bagus! ${bestScore}% — "${first}"`);
    } else if (bestScore >= 55) {
      _setLessonSpkFb("warn", `${bestScore}% — Hampir! "${first}"`);
    } else {
      _setLessonSpkFb("err", `${bestScore}% — Coba lagi? "${first}"`);
    }

    lessonState.selectedOption = bestScore;
    lessonState.answered = true;

    const btn = document.getElementById("lessonBtnCek");
    if (btn) {
      btn.style.display = "block";
      const isLast = lessonState.currentIdx >= lessonState.questions.length - 1;
      btn.textContent = isLast ? "Lihat Hasil" : "Lanjut →";

      if (bestScore >= 55) {
        lessonState.correctCount++;
        lessonState.currentStreak++;
        lessonState._lastWasWrong = false;
        btn.className = "lesson-btn-cek correct-state";

        if (
          lessonState.currentStreak > 0 &&
          lessonState.currentStreak % 5 === 0
        ) {
          lessonState.combo5Bonus += 6;
        }
        if (
          lessonState.correctCount > 0 &&
          lessonState.correctCount % 10 === 0
        ) {
          lessonState.combo10Bonus += 10;
        }
      } else {
        lessonState.wrongCount++;
        lessonState.currentStreak = 0;
        lessonState._lastWasWrong = true;
        btn.className = "lesson-btn-cek wrong-state";
      }
    }
  };

  _lessonMicRecog.onerror = (e) => {
    const msg =
      e.error === "not-allowed"
        ? "Izinkan akses mikrofon."
        : e.error === "no-speech"
          ? "Tidak ada suara, coba lagi."
          : "Error: " + e.error;
    _setLessonSpkFb("err", msg);
    _stopLessonMic();
  };

  _lessonMicRecog.onend = () => _stopLessonMic();
  _lessonMicRecog.start();
}

function _stopLessonMic() {
  _lessonMicActive = false;
  if (_lessonMicRecog) {
    try {
      _lessonMicRecog.stop();
    } catch (_) {}
    _lessonMicRecog = null;
  }
  _updateMicBtn(false);
}

function _lessonFallbackSimilarity(a, b) {
  if (!a || !b) return 0;
  a = a.replace(/\s/g, "");
  b = b.replace(/\s/g, "");
  if (a === b) return 100;
  const maxLen = Math.max(a.length, b.length);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const curr = new Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      curr[j] =
        a[i - 1] === b[j - 1]
          ? prev[j - 1]
          : 1 + Math.min(prev[j], curr[j - 1], prev[j - 1]);
    }
    prev = [...curr];
  }
  return Math.max(0, Math.round((1 - prev[b.length] / maxLen) * 100));
}

function _updateMicBtn(active) {
  const btn = document.getElementById("lessonMicBtn");
  if (!btn) return;
  if (active) {
    btn.classList.add("speak-btn--recording");
    btn.innerHTML =
      SVG_MIC_REC + '<span id="lessonMicLabel">Mendengarkan...</span>';
  } else {
    btn.classList.remove("speak-btn--recording");
    btn.innerHTML = SVG_MIC + '<span id="lessonMicLabel">Coba Ucapkan</span>';
  }
}

function _setLessonSpkFb(type, msg) {
  const el = document.getElementById("lessonSpkFb");
  if (!el) return;
  el.className =
    "lesson-spk-feedback" + (type ? " lesson-spk-fb--" + type : "");
  el.textContent = msg;
}

// ============================================================
// SELECT HANDLERS
// ============================================================
function selectOption(idx) {
  if (lessonState.answered) return;
  lessonState.selectedOption = idx;
  document.querySelectorAll(".option").forEach((el, i) => {
    el.classList.toggle("selected", i === idx);
  });
  setBtnReady(true);
}

function selectTF(val) {
  if (lessonState.answered) return;
  lessonState.selectedOption = val;
  document
    .querySelectorAll(".tf-opt")
    .forEach((el) => el.classList.remove("selected"));
  const target = val
    ? document.querySelector(".tf-opt:first-child")
    : document.querySelector(".tf-opt:last-child");
  if (target) target.classList.add("selected");
  setBtnReady(true);
}

function selectFill(idx) {
  if (lessonState.answered) return;
  lessonState.selectedOption = idx;
  const q = lessonState.questions[lessonState.currentIdx];
  document.querySelectorAll(".option").forEach((el, i) => {
    el.classList.toggle("selected", i === idx);
  });
  const blankSpan = document.getElementById("blankSpan");
  if (blankSpan && q.options) {
    blankSpan.textContent = q.options[idx].hanzi || q.options[idx].meaning;
    blankSpan.style.color = "var(--gold)";
  }
  setBtnReady(true);
}

function addWord(el) {
  if (lessonState.answered || el.classList.contains("placed")) return;

  const hanzi = el.getAttribute("data-hanzi");
  const pinyin = el.getAttribute("data-pinyin");
  const meaning = el.getAttribute("data-meaning");

  const wordBankEls = Array.from(document.querySelectorAll("#wordBank .word"));
  const elIdx = wordBankEls.indexOf(el);

  lessonState.arrangeAnswer.push({ hanzi, pinyin, meaning, el, elIdx });
  el.classList.add("placed");

  const q = lessonState.questions[lessonState.currentIdx];
  if (!(q.type === "arrange" && q.mode === "arrange_meaning")) {
    _lessonSpeak(hanzi);
  }

  const drop = document.getElementById("arrangeDrop");
  const placeholder = drop.querySelector(".placeholder");
  if (placeholder) placeholder.remove();

  const chip = document.createElement("div");
  const isMeaningMode = q.type === "arrange" && q.mode === "arrange_meaning";
  if (isMeaningMode) {
    chip.className = "placed-word placed-word--meaning";
    chip.innerHTML = `<span class="placed-meaning-label">${meaning}</span>`;
  } else {
    chip.className = "placed-word";
    chip.innerHTML = `<span class="placed-hz">${hanzi}</span><span class="chip-pinyin">${pinyin}</span>`;
  }
  chip.onclick = () => removeWord(chip, el);
  drop.appendChild(chip);

  setBtnReady(lessonState.arrangeAnswer.length > 0);
}

function removeWord(chip, origEl) {
  if (lessonState.answered) return;
  lessonState.arrangeAnswer = lessonState.arrangeAnswer.filter(
    (a) => a.el !== origEl,
  );
  chip.remove();
  origEl.classList.remove("placed");
  const drop = document.getElementById("arrangeDrop");
  if (!drop.querySelector(".placed-word")) {
    drop.innerHTML =
      '<span class="placeholder">Ketuk kata untuk menyusun...</span>';
  }
  setBtnReady(lessonState.arrangeAnswer.length > 0);
}

// ============================================================
// MATCH HANDLERS
// ============================================================
function selectHanziWithListen(idx, hanzi) {
  _lessonSpeak(hanzi);

  const el = document.querySelector(`.hanzi-item[data-idx="${idx}"]`);
  const isMatched = el?.classList.contains("matched");

  if (isMatched || lessonState.answered) return;

  if (matchTemp.type === null) {
    matchTemp = { type: "hanzi", idx };
    el?.classList.add("selected");
  } else if (matchTemp.type === "hanzi") {
    document
      .querySelector(`.hanzi-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: "hanzi", idx };
    el?.classList.add("selected");
  } else {
    _checkMatch(idx, matchTemp.idx);
    document
      .querySelector(`.meaning-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: null, idx: null };
  }
}

function selectMeaning(idx) {
  const el = document.querySelector(`.meaning-item[data-idx="${idx}"]`);
  const isMatched = el?.classList.contains("matched");

  if (isMatched) {
    const q = lessonState.questions[lessonState.currentIdx];
    const pair = q?.pairs?.[idx];
    if (pair?.hanzi) _lessonSpeak(pair.hanzi);
    return;
  }

  if (lessonState.answered) return;

  if (matchTemp.type === null) {
    matchTemp = { type: "meaning", idx };
    el?.classList.add("selected");
  } else if (matchTemp.type === "meaning") {
    document
      .querySelector(`.meaning-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: "meaning", idx };
    el?.classList.add("selected");
  } else {
    _checkMatch(matchTemp.idx, idx);
    document
      .querySelector(`.hanzi-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: null, idx: null };
  }
}

function selectHanzi(idx) {
  if (lessonState.answered) return;
  if (matchTemp.type === null) {
    matchTemp = { type: "hanzi", idx };
    document
      .querySelector(`.hanzi-item[data-idx="${idx}"]`)
      ?.classList.add("selected");
  } else if (matchTemp.type === "hanzi") {
    document
      .querySelector(`.hanzi-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: "hanzi", idx };
    document
      .querySelector(`.hanzi-item[data-idx="${idx}"]`)
      ?.classList.add("selected");
  } else {
    _checkMatch(idx, matchTemp.idx);
    document
      .querySelector(`.meaning-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: null, idx: null };
  }
}

function _checkMatch(hanziIdx, meaningIdx) {
  const hEl = document.querySelector(`.hanzi-item[data-idx="${hanziIdx}"]`);
  const mEl = document.querySelector(`.meaning-item[data-idx="${meaningIdx}"]`);
  if (hanziIdx === meaningIdx) {
    hEl?.classList.add("matched");
    mEl?.classList.add("matched");
    lessonState.matchDoneCount++;
    const q = lessonState.questions[lessonState.currentIdx];
    if (lessonState.matchDoneCount === q.pairs.length) {
      lessonState.matchAllCorrect = true;
      setBtnReady(true);
    }
  } else {
    hEl?.classList.add("wrong");
    mEl?.classList.add("wrong");
    setTimeout(() => {
      hEl?.classList.remove("wrong", "selected");
      mEl?.classList.remove("wrong", "selected");
    }, 400);
  }
}

// ============================================================
// CHECK ANSWER
// ============================================================
function handleCek() {
  if (
    !lessonState.answered &&
    document.getElementById("lessonBtnCek").classList.contains("ready")
  ) {
    checkAnswer();
  } else if (lessonState.answered) {
    nextQuestion();
  }
}

function checkAnswer() {
  lessonState.answered = true;
  const q = lessonState.questions[lessonState.currentIdx];
  let isCorrect = false;
  let correctHtml = "";

  // MC
  if (q.type === "mc") {
    const shuffled = lessonState._mcShuffled || [];
    const correctShuffledIdx = shuffled.findIndex(
      ({ origIdx }) => origIdx === q.answer,
    );
    isCorrect = lessonState.selectedOption === correctShuffledIdx;
    const correctOpt = q.options[q.answer];

    if (q.mode === "meaning_to_hanzi") {
      correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${correctOpt.hanzi}</div>
        <div class="fb-pinyin">${correctOpt.pinyin || ""}</div>
        <div class="fb-meaning">${q.question.meaning}</div>
      </div>`;
      if (isCorrect) setTimeout(() => _lessonSpeak(correctOpt.hanzi), 400);
    } else {
      const correctMeaning =
        typeof correctOpt === "string" ? correctOpt : correctOpt.meaning;
      correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${q.question.hanzi}</div>
        <div class="fb-pinyin">${q.question.pinyin}</div>
        <div class="fb-meaning">${correctMeaning}</div>
      </div>`;
      setTimeout(() => _lessonSpeak(q.question.hanzi), 400);
    }

    shuffled.forEach(({ origIdx }, i) => {
      const el = document.querySelector(`.option[data-idx="${i}"]`);
      if (el) {
        el.classList.remove("selected");
        if (origIdx === q.answer) el.classList.add("correct");
        else if (i === lessonState.selectedOption) el.classList.add("wrong");
      }
    });
  }

  // TF
  else if (q.type === "tf") {
    isCorrect = lessonState.selectedOption === q.answer;
    correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${q.question.hanzi}</div>
        <div class="fb-pinyin">${q.question.pinyin}</div>
        <div class="fb-meaning">${q.question.meaning}</div>
      </div>`;
    const tfOpts = document.querySelectorAll(".tf-opt");
    tfOpts.forEach((el) => el.classList.remove("selected"));
    if (q.answer) tfOpts[0]?.classList.add("correct");
    else tfOpts[1]?.classList.add("correct");
    if (!isCorrect) {
      if (lessonState.selectedOption) tfOpts[0]?.classList.add("wrong");
      else tfOpts[1]?.classList.add("wrong");
    }
  }

  // Arrange
  else if (q.type === "arrange") {
    if (q.mode === "arrange_meaning") {
      const userAnswer = lessonState.arrangeAnswer.map((a) => a.meaning);
      isCorrect = JSON.stringify(userAnswer) === JSON.stringify(q.answer);
      correctHtml = `
        <div class="feedback-answer-box">
          <div class="fb-hanzi">${q.question.hanzi}</div>
          <div class="fb-pinyin">${q.question.pinyin}</div>
          <div class="fb-meaning">${q.answer.join(" ")}</div>
        </div>`;
      document.querySelectorAll(".placed-word").forEach((chip) => {
        chip.classList.add(isCorrect ? "correct" : "wrong");
      });
      setTimeout(() => _lessonSpeak(q.question.hanzi), 400);
    } else {
      const userAnswer = lessonState.arrangeAnswer.map((a) => a.hanzi);
      isCorrect = JSON.stringify(userAnswer) === JSON.stringify(q.answer);
      correctHtml = `
        <div class="feedback-answer-box">
          <div class="fb-hanzi">${q.question.target_hanzi}</div>
          <div class="fb-pinyin">${q.question.target_pinyin}</div>
          <div class="fb-meaning">${q.question.target_meaning}</div>
        </div>`;
      document.querySelectorAll(".placed-word").forEach((chip) => {
        chip.classList.add(isCorrect ? "correct" : "wrong");
      });
      setTimeout(() => _lessonSpeak(q.question.target_hanzi), 400);
    }
  }

  // Match
  else if (q.type === "match") {
    isCorrect = lessonState.matchAllCorrect;
    correctHtml = `<div class="feedback-answer-box">Semua pasangan sudah benar!</div>`;
  }

  // Fill
  else if (q.type === "fill") {
    isCorrect = lessonState.selectedOption === q.answer;
    const correct = q.options[q.answer];
    correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${q.question.full_hanzi}</div>
        <div class="fb-pinyin">${q.question.full_pinyin}</div>
        <div class="fb-meaning">${q.question.full_meaning}</div>
      </div>`;
    const blankSpan = document.getElementById("blankSpan");
    if (blankSpan) {
      blankSpan.textContent = correct.hanzi || correct.meaning;
      blankSpan.style.color = isCorrect ? "var(--gold)" : "var(--red)";
      blankSpan.style.borderBottomColor = isCorrect
        ? "var(--gold)"
        : "var(--red)";
    }
    q.options.forEach((opt, i) => {
      const el = document.querySelector(`.option[data-idx="${i}"]`);
      if (el) {
        el.classList.remove("selected");
        if (i === q.answer) el.classList.add("correct");
        else if (i === lessonState.selectedOption) el.classList.add("wrong");
      }
    });
    if (q.question?.full_hanzi) {
      setTimeout(() => _lessonSpeak(q.question.full_hanzi), 400);
    }
  }

  // Dictation
  else if (q.type === "dictation") {
    const shuffled = lessonState._mcShuffled || [];
    const correctShuffledIdx = shuffled.findIndex(
      ({ origIdx }) => origIdx === q.answer,
    );
    isCorrect = lessonState.selectedOption === correctShuffledIdx;
    const correctOpt = q.options[q.answer];
    correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${correctOpt.hanzi}</div>
        <div class="fb-pinyin">${correctOpt.pinyin || ""}</div>
        <div class="fb-meaning">${correctOpt.meaning || ""}</div>
      </div>`;
    if (isCorrect) setTimeout(() => _lessonSpeak(correctOpt.hanzi), 400);
    shuffled.forEach(({ origIdx }, i) => {
      const el = document.querySelector(`.option[data-idx="${i}"]`);
      if (el) {
        el.classList.remove("selected");
        if (origIdx === q.answer) el.classList.add("correct");
        else if (i === lessonState.selectedOption) el.classList.add("wrong");
      }
    });
  }

  // Speaking — counter sudah dihandle di _startLessonMic()
  else if (q.type === "speaking") {
    const score = lessonState.selectedOption ?? 0;
    isCorrect = score >= 55;
    correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${q.question.hanzi}</div>
        <div class="fb-pinyin">${q.question.pinyin}</div>
        <div class="fb-meaning">${q.question.meaning}</div>
      </div>`;
  }

  // Naik counter untuk semua tipe KECUALI speaking
  if (q.type !== "speaking") {
    if (isCorrect) {
      lessonState.correctCount++;
      lessonState.currentStreak++;
      lessonState._lastWasWrong = false;
      if (
        lessonState.currentStreak > 0 &&
        lessonState.currentStreak % 5 === 0
      ) {
        lessonState.combo5Bonus += 6;
      }
      if (lessonState.correctCount > 0 && lessonState.correctCount % 10 === 0) {
        lessonState.combo10Bonus += 10;
      }
    } else {
      lessonState.wrongCount++;
      lessonState.currentStreak = 0;
      lessonState._lastWasWrong = true;
    }
  }

  showFeedback(isCorrect, correctHtml);

  // FIX 4: soal terakhir → animasi progress ke 100% dulu
  const isLast = lessonState.currentIdx >= lessonState.questions.length - 1;
  if (isLast) {
    // Paksa progress bar ke 100%
    _animateProgressTo100();
    // Ubah teks tombol setelah delay singkat agar tidak berubah sebelum animasi
    setTimeout(() => {
      const btn = document.getElementById("lessonBtnCek");
      if (btn) {
        btn.textContent = "Lihat Hasil";
        btn.className =
          "lesson-btn-cek " + (isCorrect ? "correct-state" : "wrong-state");
      }
    }, 50);
  } else {
    const btn = document.getElementById("lessonBtnCek");
    if (btn) {
      btn.textContent = "Lanjut →";
      btn.className =
        "lesson-btn-cek " + (isCorrect ? "correct-state" : "wrong-state");
    }
  }
}

// FIX 4: helper animasi progress ke 100%
function _animateProgressTo100() {
  const fill = document.getElementById("lessonProgressFillTop");
  if (fill) {
    fill.style.transition = "width 0.35s ease";
    fill.style.width = "100%";
  }
  const counter = document.getElementById("lessonProgressCounter");
  const total = lessonState.questions.length;
  if (counter) counter.textContent = `${total}/${total}`;
}

// ============================================================
// NEXT QUESTION
// FIX 4: soal terakhir tunggu progress animasi selesai (400ms)
// ============================================================
function nextQuestion() {
  if (typeof cancelTTS === "function") cancelTTS();
  _stopLessonMic();

  const q = lessonState.questions[lessonState.currentIdx];
  if (q && !lessonState._isReviewRound && lessonState._lastWasWrong) {
    lessonState._wrongQueue.push({ ...q });
  }

  lessonState._lastWasWrong = false;
  lessonState.currentIdx++;

  const isAtEnd = lessonState.currentIdx >= lessonState.questions.length;

  // FIX 4: jika soal terakhir, tunggu animasi progress bar selesai
  const delay = isAtEnd ? 400 : 0;

  setTimeout(() => {
    if (isAtEnd) {
      if (!lessonState._isReviewRound && lessonState._wrongQueue.length > 0) {
        lessonState._originalTotal = lessonState.questions.length;
        lessonState._originalCorrect = lessonState.correctCount;
        lessonState._originalWrong = lessonState.wrongCount;

        lessonState._isReviewRound = true;
        lessonState.questions = [...lessonState._wrongQueue];
        lessonState._wrongQueue = [];
        lessonState.currentIdx = 0;
        lessonState.answered = false;
        lessonState.selectedOption = null;
        lessonState.arrangeAnswer = [];
        lessonState.matchDoneCount = 0;
        lessonState.matchAllCorrect = false;
        matchTemp = { type: null, idx: null };
        _showReviewBanner(() => renderQuestion());
      } else {
        showResult();
      }
    } else {
      renderQuestion();
    }
  }, delay);
}

// ============================================================
// REVIEW ROUND BANNER
// ============================================================
function _showReviewBanner(onDone) {
  const wrap = document.getElementById("lesson-question-wrap");
  if (!wrap) {
    onDone();
    return;
  }

  const btn = document.getElementById("lessonBtnCek");
  if (btn) btn.style.display = "none";

  wrap.innerHTML = `
    <div style="text-align:center; padding:80px 20px 60px;">
      <div style="font-size:52px; margin-bottom:16px;">🔁</div>
      <div style="font-size:20px; font-weight:700; color:var(--txt,#f0f0f0); margin-bottom:10px;">
        Ulang Soal yang Salah
      </div>
      <div style="font-size:14px; color:var(--txt2,#aaa); line-height:1.6;">
        Yuk coba lagi sebelum selesai!
      </div>
    </div>`;

  setTimeout(() => {
    if (btn) btn.style.display = "block";
    onDone();
  }, 1600);
}

// ============================================================
// SHOW RESULT
// ============================================================
function showResult() {
  // FIX 2: lepas back handler saat result tampil
  _lessonRemoveBackHandler();

  const actionBar = document.querySelector(".lesson-action-bar");
  const progressTop = document.querySelector(".lesson-progress-top");
  if (actionBar) actionBar.style.setProperty("display", "none", "important");
  if (progressTop)
    progressTop.style.setProperty("display", "none", "important");

  const container = document.querySelector(".lesson-screen-container");
  if (container) container.style.setProperty("padding-top", "0", "important");

  const btn = document.getElementById("lessonBtnCek");
  if (btn) btn.style.display = "none";

  const total =
    lessonState._isReviewRound && lessonState._originalTotal > 0
      ? lessonState._originalTotal
      : lessonState.questions.length;

  const correct =
    lessonState._isReviewRound && lessonState._originalTotal > 0
      ? lessonState._originalCorrect
      : lessonState.correctCount;

  const wrong =
    lessonState._isReviewRound && lessonState._originalTotal > 0
      ? lessonState._originalWrong
      : lessonState.wrongCount;

  const baseXP = 20;
  const correctXP = correct * 3;
  const xp =
    baseXP + correctXP + lessonState.combo5Bonus + lessonState.combo10Bonus;

  const questionScreen = document.getElementById("lesson-screen-question");
  const resultScreen = document.getElementById("lesson-screen-result");
  if (questionScreen) questionScreen.classList.remove("active");

  let resultWrap = document.getElementById("lesson-result-wrap");
  if (!resultWrap) {
    resultWrap = document.createElement("div");
    resultWrap.id = "lesson-result-wrap";
    resultWrap.className = "lesson-result-wrap";
    if (resultScreen) resultScreen.appendChild(resultWrap);
  }

  resultScreen.classList.add("active");
  resultWrap.style.display = "block";

  showDoneScreen("lesson-result-wrap", {
    correct: correct,
    wrong: wrong,
    total: total,
    xp: xp,
    btnMainLabel: "🔀 Ulangi Pelajaran",
    btnMainFn: "lessonRetry",
    btnSecLabel: "Kembali",
    btnSecFn: "lessonClose",
    showDots: true,
    showBurst: true,
    animateCounters: true,
  });

  const bonusTotal = lessonState.combo5Bonus + lessonState.combo10Bonus;
  if (bonusTotal > 0) {
    const xpRow = document.querySelector("#lesson-result-wrap .ds-xp-row");
    if (xpRow && !xpRow.querySelector(".ds-xp-bonus")) {
      const bonusDiv = document.createElement("div");
      bonusDiv.className = "ds-xp-bonus";
      bonusDiv.style.cssText =
        "color:var(--gold); margin-top:4px; font-size:11px;";
      bonusDiv.textContent = `🔥 Combo Bonus +${bonusTotal} XP`;
      xpRow.appendChild(bonusDiv);
    }
  }

  if (typeof showXPToast === "function") {
    const bonusLabel =
      bonusTotal > 0 ? "Lesson Selesai (+Bonus Combo)" : "Lesson Selesai";
    showXPToast(xp, bonusLabel);
  }

  saveLessonScore();

  if (typeof screenEnter === "function") {
    screenEnter(resultScreen, { preset: "slideUp" });
  }
}

// ============================================================
// UI HELPERS
// FIX 1: typo "Review Saol Salah" → "Review Soal Salah"
// ============================================================
function updateProgress() {
  const current = lessonState.currentIdx;
  const total = lessonState.questions.length;
  const pct = total > 0 ? (current / total) * 100 : 0;

  const progTop = document.querySelector(".lesson-progress-top");
  if (progTop && !progTop.querySelector(".lesson-progress-counter")) {
    progTop.innerHTML = `
      <button class="lesson-progress-close" onclick="lessonAskClose()">✕</button>
      <div class="lesson-progress-fill-top">
        <div id="lessonProgressFillTop" style="width:0%"></div>
      </div>
      <span class="lesson-progress-counter" id="lessonProgressCounter">${current + 1}/${total}</span>`;
  }

  const fill = document.getElementById("lessonProgressFillTop");
  if (fill) fill.style.width = pct + "%";

  const counter = document.getElementById("lessonProgressCounter");
  if (counter) counter.textContent = `${current + 1}/${total}`;

  // FIX 1: typo diperbaiki
  let reviewBadge = document.getElementById("lessonReviewBadge");
  if (!reviewBadge) {
    reviewBadge = document.createElement("div");
    reviewBadge.id = "lessonReviewBadge";
    reviewBadge.className = "lesson-review-badge";
    reviewBadge.textContent = "🔁 Review Soal Salah";
    document.getElementById("lesson-screen")?.appendChild(reviewBadge);
  }
  reviewBadge.style.display = lessonState._isReviewRound ? "" : "none";
}

function resetFeedback() {
  const panel = document.getElementById("lessonFeedbackPanel");
  if (panel) panel.className = "lesson-feedback-panel";
}

function setBtnReady(ready) {
  const btn = document.getElementById("lessonBtnCek");
  if (lessonState.answered || !btn) return;
  btn.className = "lesson-btn-cek " + (ready ? "ready" : "");
}

function showFeedback(isCorrect, answerHtml) {
  const panel = document.getElementById("lessonFeedbackPanel");
  const status = document.getElementById("lessonFeedbackStatus");
  const answer = document.getElementById("lessonFeedbackAnswer");
  if (!panel || !status || !answer) return;

  panel.className = `lesson-feedback-panel show ${isCorrect ? "correct" : "wrong"}`;
  status.innerText = isCorrect ? "✓ Benar!" : "✗ Salah";
  answer.innerHTML = isCorrect
    ? answerHtml || "<div>Bagus! Pertahankan.</div>"
    : `<div style="margin-bottom:8px;">Jawaban benar:</div>${answerHtml}`;
}

// ============================================================
// NAVIGATION
// ============================================================
function lessonRetry() {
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
  lessonState._wrongQueue = [];
  lessonState._isReviewRound = false;
  lessonState._lastWasWrong = false;
  lessonState._originalTotal = 0;
  lessonState._originalCorrect = 0;
  lessonState._originalWrong = 0;
  matchTemp = { type: null, idx: null };

  const actionBar = document.querySelector(".lesson-action-bar");
  const progressTop = document.querySelector(".lesson-progress-top");
  if (actionBar) actionBar.style.removeProperty("display");
  if (progressTop) progressTop.style.removeProperty("display");

  const container = document.querySelector(".lesson-screen-container");
  if (container) container.style.removeProperty("padding-top");

  const progTop = document.querySelector(".lesson-progress-top");
  if (progTop) progTop.innerHTML = "";

  // FIX 2: pasang kembali back handler saat retry
  _lessonInstallBackHandler();

  renderQuestion();
}

function lessonClose() {
  const doneScreen = document.getElementById("lesson-screen-result");

  // FIX 2: lepas back handler
  _lessonRemoveBackHandler();

  const executeExit = () => {
    if (typeof cancelTTS === "function") cancelTTS();
    _stopLessonMic();

    const actionBar = document.querySelector(".lesson-action-bar");
    const progressTop = document.querySelector(".lesson-progress-top");
    if (actionBar) actionBar.style.display = "none";
    if (progressTop) progressTop.style.display = "none";

    const needsRefresh = lessonState._needsMapRefresh;
    if (needsRefresh) {
      lessonState._needsMapRefresh = false;
      if (typeof window.refreshPetualangan === "function") {
        window.refreshPetualangan();
      }
    }

    showScreen("petualangan-screen");
  };

  if (doneScreen?.classList.contains("active")) {
    if (typeof screenLeave === "function") {
      screenLeave(doneScreen, executeExit);
    } else {
      doneScreen.classList.add("screen-exit-fade");
      setTimeout(() => {
        executeExit();
        doneScreen.classList.remove("screen-exit-fade");
      }, 280);
    }
  } else {
    executeExit();
  }
}

function lessonAskClose() {
  const resultActive = document
    .getElementById("lesson-screen-result")
    ?.classList.contains("active");
  if (resultActive || (lessonState.currentIdx === 0 && !lessonState.answered)) {
    lessonClose();
    return;
  }

  document.getElementById("lesson-exit-modal")?.remove();

  const modal = document.createElement("div");
  modal.id = "lesson-exit-modal";
  modal.className = "lesson-exit-modal";
  modal.innerHTML = `
    <div class="modal-card">
      <div style="font-size:40px;margin-bottom:12px;">🚪</div>
      <div style="font-size:18px;font-weight:700;color:var(--txt,#f0f0f0);margin-bottom:8px;">
        Keluar dari Lesson?
      </div>
      <div style="font-size:13px;color:var(--txt2,#aaa);margin-bottom:24px;line-height:1.5;">
        Progresmu di lesson ini akan hilang. Yakin ingin keluar?
      </div>
      <div style="display:flex;gap:10px;">
        <button class="modal-continue-btn" onclick="document.getElementById('lesson-exit-modal').remove()">
          Lanjutkan
        </button>
        <button class="modal-exit-btn" onclick="document.getElementById('lesson-exit-modal').remove(); lessonClose();">
          Keluar
        </button>
      </div>
    </div>`;
  document.body.appendChild(modal);
}

// ============================================================
// SAVE LESSON SCORE
// ============================================================
async function saveLessonScore() {
  const total =
    lessonState._isReviewRound && lessonState._originalTotal > 0
      ? lessonState._originalTotal
      : lessonState.questions.length;
  const correct =
    lessonState._isReviewRound && lessonState._originalTotal > 0
      ? lessonState._originalCorrect
      : lessonState.correctCount;
  const wrong =
    lessonState._isReviewRound && lessonState._originalTotal > 0
      ? lessonState._originalWrong
      : lessonState.wrongCount;

  const acc = total > 0 ? Math.round((correct / total) * 100) : 0;
  const baseXP = 20;
  const correctXP = correct * 3;
  const totalXP =
    baseXP + correctXP + lessonState.combo5Bonus + lessonState.combo10Bonus;

  if (!currentUser) {
    console.warn("Tidak ada user yang login, skor tidak disimpan");
    return;
  }

  const key = `unit_${lessonState.unitId}_lesson_${lessonState.currentLessonOrder}`;

  const { data: existing } = await supa
    .from("user_scores")
    .select("score")
    .eq("user_id", currentUser.id)
    .eq("type", "lesson")
    .eq("key", key)
    .maybeSingle();

  const oldScore = existing?.score ?? 0;

  if (totalXP <= oldScore) {
    console.log(`Skor tidak diperbarui: baru=${totalXP} ≤ lama=${oldScore}`);
    await updateLessonProgress();
    return;
  }

  const payload = {
    user_id: currentUser.id,
    type: "lesson",
    key: key,
    score: totalXP,
    meta: {
      unit_id: lessonState.unitId,
      lesson_order: lessonState.currentLessonOrder,
      total_questions: total,
      correct_count: correct,
      wrong_count: wrong,
      accuracy: acc,
      combo5_bonus: lessonState.combo5Bonus,
      combo10_bonus: lessonState.combo10Bonus,
      completed_at: new Date().toISOString(),
    },
  };

  const { error } = await supa
    .from("user_scores")
    .upsert(payload, { onConflict: "user_id,type,key" });

  if (error) {
    console.error("Gagal menyimpan skor:", error);
  } else {
    console.log(`Skor diperbarui: ${oldScore} → ${totalXP} (${key})`);
  }

  await updateLessonProgress();
}

async function updateLessonProgress() {
  if (!currentUser) return;

  const { data: existing } = await supa
    .from("user_lesson_progress")
    .select("completed_lesson_order")
    .eq("user_id", currentUser.id)
    .eq("unit_id", lessonState.unitId)
    .maybeSingle();

  const oldCompleted = existing?.completed_lesson_order ?? 0;
  const newCompleted = Math.max(oldCompleted, lessonState.currentLessonOrder);

  await supa.from("user_lesson_progress").upsert(
    {
      user_id: currentUser.id,
      unit_id: lessonState.unitId,
      completed_lesson_order: newCompleted,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id, unit_id" },
  );

  lessonState._needsMapRefresh = true;
}

// ============================================================
// EXPOSE GLOBALS
// ============================================================
window.openLesson = openLesson;
window.lessonRetry = lessonRetry;
window.lessonClose = lessonClose;
window.lessonAskClose = lessonAskClose;
window.handleCek = handleCek;
window.selectOption = selectOption;
window.selectTF = selectTF;
window.selectFill = selectFill;
window.addWord = addWord;
window.selectHanzi = selectHanzi;
window.selectMeaning = selectMeaning;
window.toggleLessonMic = toggleLessonMic;
window._lessonSpeak = _lessonSpeak;
window._dictationPlay = _dictationPlay;
window.selectHanziWithListen = selectHanziWithListen;
