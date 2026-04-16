/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   LESSON.JS — v2: fix hint leaks, TTS auto-play, speaking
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
// TTS HELPER — auto-play saat soal muncul
// ============================================================
function _lessonSpeak(text) {
  if (typeof speakMandarin === "function" && text) {
    speakMandarin(text, null, true);
  }
}

function _lessonGetCurrentHanzi() {
  const q = lessonState.questions[lessonState.currentIdx];
  if (!q) return null;
  if (q.type === "mc" || q.type === "tf" || q.type === "speaking")
    return q.question?.hanzi || null;
  if (q.type === "arrange") return null; // ← Arrange tidak auto-play
  if (q.type === "fill") return q.question?.full_hanzi || null;
  if (q.type === "match") return null;
  return null;
}

// ============================================================
// OPEN LESSON
// ============================================================
async function openLesson(unitId, unitData, sectionData) {
  console.log("openLesson", unitId, unitData);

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
  matchTemp = { type: null, idx: null };

  await fetchQuestions(unitId, 1);

  if (lessonState.questions.length > 0) {
    renderQuestion();
  } else {
    renderEmpty();
  }

  showScreen("lesson-screen");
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

  console.log("Questions loaded:", lessonState.questions.length);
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
// LISTEN BUTTON HTML
// ============================================================
function _listenBtnHtml(hanzi) {
  if (!hanzi) return "";
  return `
    <button class="lesson-listen-btn" onclick="_lessonSpeak('${hanzi.replace(/'/g, "\\'")}')">
      ${SVG_LISTEN}
    </button>
  `;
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

  const typeNames = {
    mc: "PILIHAN GANDA",
    tf: "BENAR / SALAH",
    arrange: "SUSUN KATA",
    match: "COCOKKAN",
    fill: "ISI RUMPANG",
    speaking: "UCAPKAN",
  };

  let html = `
    <div class="lesson-counter">${lessonState.currentIdx + 1} / ${lessonState.questions.length}</div>
    <div class="lesson-card">
      <div class="lesson-type">${typeNames[q.type] || "SOAL"}</div>
  `;

  // ========== MC ==========
  // Soal: hanzi + pinyin (TANPA arti)
  // Pilihan: jika pilihan punya hanzi → tampilkan hanzi+pinyin (tanpa arti)
  //          jika pilihan hanya arti → tampilkan arti saja
  // ========== MC ==========
  if (q.type === "mc") {
    const qHanzi = q.question.hanzi;
    html += `
    <div class="lesson-question-header" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
      <div class="hanzi-big">${qHanzi}</div>
      <div class="pinyin">${q.question.pinyin}</div>
    </div>
    <div class="options">
  `;
    const letters = ["A", "B", "C", "D"];
    // Shuffle options, track correct answer index
    const indexed = q.options.map((opt, i) => ({ opt, origIdx: i }));
    const shuffled = [...indexed].sort(() => Math.random() - 0.5);
    // Store shuffled order on state so checkAnswer can find correct
    lessonState._mcShuffled = shuffled;
    shuffled.forEach(({ opt, origIdx }, i) => {
      const isString = typeof opt === "string";
      html += `
      <div class="option" onclick="selectOption(${i})" data-idx="${i}" data-orig="${origIdx}">
        <span class="opt-letter">${letters[i]}</span>
        <div class="opt-content">
          <div class="opt-meaning">${isString ? opt : opt.meaning}</div>
        </div>
      </div>
    `;
    });
    html += `</div>`;
  }
  // ========== TF ==========
  // Soal: hanzi + pinyin (TANPA arti di soal utama)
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
      </div>
    `;
  }

  // ========== ARRANGE ==========
  // Soal: instruksi arti (target_meaning), tidak bocorkan hanzi
  else if (q.type === "arrange") {
    const targetHanzi = q.question.target_hanzi;
    html += `
      <div class="instr">${q.question.target_meaning}</div>
      <div class="arrange-drop" id="arrangeDrop">
        <span class="placeholder">Ketuk kata untuk menyusun...</span>
      </div>
      <div class="word-bank" id="wordBank">
    `;
    const shuffled = [...q.words].sort(() => Math.random() - 0.5);
    shuffled.forEach((w) => {
      html += `
        <div class="word" onclick="addWord(this)"
          data-hanzi="${w.hanzi}" data-pinyin="${w.pinyin}" data-meaning="${w.meaning}">
          <span class="word-hz">${w.hanzi}</span>
          <span class="word-py">${w.pinyin}</span>
        </div>
      `;
    });
    html += `</div>`;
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
      <div class="match-item hanzi-item" onclick="selectHanziWithListen(${i}, '${p.hanzi.replace(/'/g, "\\'")}')" data-idx="${i}">
        <div>${p.hanzi}</div>
        <span class="match-pinyin">${p.pinyin}</span>
      </div>
      <div class="match-item meaning-item" onclick="selectMeaning(${rightOrigIdx})" data-idx="${rightOrigIdx}">
        <div class="match-meaning-text">${rightPair.meaning}</div>
      </div>
    `;
    });
    html += `</div>`;
  }

  // ========== FILL ==========
  else if (q.type === "fill") {
    // Buat pinyin rumpang (ganti kata yang hilang dengan ___)
    let hintPinyin = q.question.full_pinyin;
    const blankWord = q.options[q.answer].hanzi;
    const blankPinyin = q.options[q.answer].pinyin;
    hintPinyin = hintPinyin.replace(blankWord, "_____");

    html += `
    <div class="fill-sentence">
      ${q.before}<span class="blank" id="blankSpan">___</span>${q.after}
    </div>
    <div class="pinyin hint-pinyin">${hintPinyin}</div>
    <div class="meaning hint-meaning">${q.question.full_meaning}</div>
    <div class="options">
  `;
    const letters = ["A", "B", "C", "D"];
    q.options.forEach((opt, i) => {
      html += `
      <div class="option" onclick="selectFill(${i})" data-idx="${i}">
        <span class="opt-letter">${letters[i]}</span>
        <div class="opt-content">
          <div class="opt-hanzi">${opt.hanzi}</div>
          <div class="opt-pinyin">${opt.pinyin}</div>
          <div class="opt-meaning">${opt.meaning}</div>
        </div>
      </div>
    `;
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
      <div class="lesson-spk-feedback" id="lessonSpkFb"></div>
    `;
  }

  html += `</div>`;
  wrap.innerHTML = html;

  // Reset state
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

  // Speaking: btn Cek Jawaban tidak relevan, sembunyikan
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
// SPEAKING (lesson-specific)
// ============================================================
let _lessonMicActive = false;
let _lessonMicRecog = null;

function toggleLessonMic() {
  if (_lessonMicActive) {
    _stopLessonMic();
  } else {
    _startLessonMic();
  }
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

    // Hitung skor
    let bestScore = 0;
    alternatives.forEach((t) => {
      const sc = _lessonSimilarity(t, hz);
      if (sc > bestScore) bestScore = sc;
    });

    if (bestScore >= 80) {
      _setLessonSpkFb("ok", `✓ Bagus! ${bestScore}% — "${first}"`);
    } else if (bestScore >= 55) {
      _setLessonSpkFb("warn", `${bestScore}% — Hampir! "${first}"`);
    } else {
      _setLessonSpkFb("err", `${bestScore}% — Coba lagi? "${first}"`);
    }

    // Anggap selesai, tampilkan tombol lanjut
    lessonState.selectedOption = true;
    lessonState.answered = true;
    const btn = document.getElementById("lessonBtnCek");
    if (btn) {
      btn.style.display = "block";
      btn.textContent =
        lessonState.currentIdx >= lessonState.questions.length - 1
          ? "Lihat Hasil"
          : "Lanjut →";
      btn.className = "lesson-btn-cek correct-state";
      lessonState.correctCount++;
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

function _updateMicBtn(active) {
  const btn = document.getElementById("lessonMicBtn");
  const label = document.getElementById("lessonMicLabel");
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

function _lessonSimilarity(a, b) {
  if (!a || !b) return 0;
  a = a.replace(/\s/g, "");
  b = b.replace(/\s/g, "");
  if (a === b) return 100;
  const maxLen = Math.max(a.length, b.length);
  // Simple Levenshtein
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  const curr = new Array(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      curr[j] =
        a[i - 1] === b[j - 1]
          ? prev[j - 1]
          : 1 + Math.min(prev[j], curr[j - 1], prev[j - 1]);
    }
    prev.splice(0, prev.length, ...curr);
  }
  return Math.max(0, Math.round((1 - prev[b.length] / maxLen) * 100));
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
  // Tampilkan pilihan di blank, tapi belum bocorkan jawaban benar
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

  lessonState.arrangeAnswer.push({ hanzi, pinyin, meaning, el });
  el.classList.add("placed");

  // TTS per kata yang dipilih
  _lessonSpeak(hanzi);

  const drop = document.getElementById("arrangeDrop");
  const placeholder = drop.querySelector(".placeholder");
  if (placeholder) placeholder.remove();

  const chip = document.createElement("div");
  chip.className = "placed-word";
  chip.innerHTML = `<span class="placed-hz">${hanzi}</span><span class="chip-pinyin">${pinyin}</span>`;
  chip.onclick = () => removeWord(chip, el);
  drop.appendChild(chip);

  const q = lessonState.questions[lessonState.currentIdx];
  // Button aktif ketika jumlah kata = panjang jawaban yang benar
  setBtnReady(lessonState.arrangeAnswer.length === q.answer.length);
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
  const q = lessonState.questions[lessonState.currentIdx];
  setBtnReady(lessonState.arrangeAnswer.length === q.answer.length);
}

function selectHanzi(idx) {
  if (lessonState.answered) return;
  if (matchTemp.type === null) {
    matchTemp = { type: "hanzi", idx };
    document
      .querySelector(`.hanzi-item[data-idx="${idx}"]`)
      .classList.add("selected");
  } else if (matchTemp.type === "hanzi") {
    document
      .querySelector(`.hanzi-item[data-idx="${matchTemp.idx}"]`)
      .classList.remove("selected");
    matchTemp = { type: "hanzi", idx };
    document
      .querySelector(`.hanzi-item[data-idx="${idx}"]`)
      .classList.add("selected");
  } else {
    const hanziIdx = idx;
    const meaningIdx = matchTemp.idx;
    _checkMatch(hanziIdx, meaningIdx);
    document
      .querySelector(`.meaning-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: null, idx: null };
  }
}

function selectHanziWithListen(idx, hanzi) {
  _lessonSpeak(hanzi);
  // Panggil selectHanzi asli tanpa mengubah apapun
  if (matchTemp.type === null) {
    matchTemp = { type: "hanzi", idx };
    document
      .querySelector(`.hanzi-item[data-idx="${idx}"]`)
      .classList.add("selected");
  } else if (matchTemp.type === "hanzi") {
    document
      .querySelector(`.hanzi-item[data-idx="${matchTemp.idx}"]`)
      .classList.remove("selected");
    matchTemp = { type: "hanzi", idx };
    document
      .querySelector(`.hanzi-item[data-idx="${idx}"]`)
      .classList.add("selected");
  } else {
    const hanziIdx = idx;
    const meaningIdx = matchTemp.idx;
    _checkMatch(hanziIdx, meaningIdx);
    document
      .querySelector(`.meaning-item[data-idx="${matchTemp.idx}"]`)
      ?.classList.remove("selected");
    matchTemp = { type: null, idx: null };
  }
}

function selectMeaning(idx) {
  if (lessonState.answered) return;
  if (matchTemp.type === null) {
    matchTemp = { type: "meaning", idx };
    document
      .querySelector(`.meaning-item[data-idx="${idx}"]`)
      .classList.add("selected");
  } else if (matchTemp.type === "meaning") {
    document
      .querySelector(`.meaning-item[data-idx="${matchTemp.idx}"]`)
      .classList.remove("selected");
    matchTemp = { type: "meaning", idx };
    document
      .querySelector(`.meaning-item[data-idx="${idx}"]`)
      .classList.add("selected");
  } else {
    const meaningIdx = idx;
    const hanziIdx = matchTemp.idx;
    _checkMatch(hanziIdx, meaningIdx);
    document
      .querySelector(`.hanzi-item[data-idx="${matchTemp.idx}"]`)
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
    // Find which shuffled position holds the correct answer (origIdx === q.answer)
    const correctShuffledIdx = shuffled.findIndex(
      ({ origIdx }) => origIdx === q.answer,
    );
    isCorrect = lessonState.selectedOption === correctShuffledIdx;
    const correctOpt = q.options[q.answer];
    const correctMeaning =
      typeof correctOpt === "string" ? correctOpt : correctOpt.meaning;
    correctHtml = `
    <div class="feedback-answer-box">
      <div class="fb-hanzi">${q.question.hanzi}</div>
      <div class="fb-pinyin">${q.question.pinyin}</div>
      <div class="fb-meaning">${correctMeaning}</div>
    </div>
  `;
    shuffled.forEach(({ origIdx }, i) => {
      const el = document.querySelector(`.option[data-idx="${i}"]`);
      if (el) {
        el.classList.remove("selected");
        if (origIdx === q.answer) el.classList.add("correct");
        else if (i === lessonState.selectedOption) el.classList.add("wrong");
      }
    });
    // TTS jawaban benar setelah cek
    setTimeout(() => _lessonSpeak(q.question.hanzi), 400);
  }

  // TF
  else if (q.type === "tf") {
    isCorrect = lessonState.selectedOption === q.answer;
    correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${q.question.hanzi}</div>
        <div class="fb-pinyin">${q.question.pinyin}</div>
        <div class="fb-meaning">${q.question.meaning}</div>
      </div>
    `;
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
    const userAnswer = lessonState.arrangeAnswer.map((a) => a.hanzi);
    isCorrect = JSON.stringify(userAnswer) === JSON.stringify(q.answer);
    correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${q.question.target_hanzi}</div>
        <div class="fb-pinyin">${q.question.target_pinyin}</div>
        <div class="fb-meaning">${q.question.target_meaning}</div>
      </div>
    `;
    document.querySelectorAll(".placed-word").forEach((chip) => {
      chip.classList.add(isCorrect ? "correct" : "wrong");
    });
    // TTS kalimat penuh setelah cek
    setTimeout(() => _lessonSpeak(q.question.target_hanzi), 400);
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
      </div>
    `;
    // Setelah cek, tampilkan jawaban benar di blank
    const blankSpan = document.getElementById("blankSpan");
    if (blankSpan) {
      blankSpan.textContent = correct.hanzi || correct.meaning;
      blankSpan.style.color = isCorrect ? "var(--green)" : "var(--red)";
      blankSpan.style.borderBottomColor = isCorrect
        ? "var(--green)"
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
    // Auto-play kalimat penuh setelah jawab
    if (q.question?.full_hanzi) {
      setTimeout(() => _lessonSpeak(q.question.full_hanzi), 400);
    }
  }

  // Speaking — sudah ditangani di _startLessonMic, tapi fallback di sini
  else if (q.type === "speaking") {
    isCorrect = true;
    correctHtml = `
      <div class="feedback-answer-box">
        <div class="fb-hanzi">${q.question.hanzi}</div>
        <div class="fb-pinyin">${q.question.pinyin}</div>
        <div class="fb-meaning">${q.question.meaning}</div>
      </div>
    `;
  }

  if (q.type !== "speaking") {
    if (isCorrect) lessonState.correctCount++;
    else lessonState.wrongCount++;
  }

  showFeedback(isCorrect, correctHtml);

  const btn = document.getElementById("lessonBtnCek");
  const isLast = lessonState.currentIdx >= lessonState.questions.length - 1;
  btn.textContent = isLast ? "Lihat Hasil" : "Lanjut →";
  btn.className =
    "lesson-btn-cek " + (isCorrect ? "correct-state" : "wrong-state");
}

function nextQuestion() {
  if (typeof cancelTTS === "function") cancelTTS();
  _stopLessonMic();
  lessonState.currentIdx++;
  if (lessonState.currentIdx >= lessonState.questions.length) {
    showResult();
  } else {
    renderQuestion();
  }
}

// ============================================================
// RESULT
// ============================================================
function showResult() {
  document.getElementById("lesson-screen-question")?.classList.remove("active");
  document.getElementById("lesson-screen-result")?.classList.add("active");

  const total = lessonState.questions.length;
  const acc = Math.round((lessonState.correctCount / total) * 100);
  const xp = lessonState.correctCount * 10;

  document.getElementById("lessonResCorrect").innerText =
    lessonState.correctCount;
  document.getElementById("lessonResWrong").innerText = lessonState.wrongCount;
  document.getElementById("lessonResAccuracy").innerText = acc + "%";
  document.getElementById("lessonXpBadge").innerHTML = `+${xp} XP`;

  const btn = document.getElementById("lessonBtnCek");
  if (btn) btn.style.display = "none";
}

// ============================================================
// UI HELPERS
// ============================================================
function updateProgress() {
  const current = lessonState.currentIdx;
  const total = lessonState.questions.length;
  const pct = total > 0 ? (current / total) * 100 : 0;
  const fill = document.getElementById("lessonProgressFillTop");
  if (fill) fill.style.width = pct + "%";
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

  if (isCorrect) {
    answer.innerHTML = answerHtml || "<div>Bagus! Pertahankan.</div>";
  } else {
    answer.innerHTML = `<div style="margin-bottom:8px;">Jawaban yang benar:</div>${answerHtml}`;
  }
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
  matchTemp = { type: null, idx: null };
  renderQuestion();
}

function lessonClose() {
  if (typeof cancelTTS === "function") cancelTTS();
  _stopLessonMic();
  showScreen("petualangan-screen");
}

// ============================================================
// EXPOSE GLOBALS
// ============================================================
window.openLesson = openLesson;
window.lessonRetry = lessonRetry;
window.lessonClose = lessonClose;
window.handleCek = handleCek;
window.selectOption = selectOption;
window.selectTF = selectTF;
window.selectFill = selectFill;
window.addWord = addWord;
window.selectHanzi = selectHanzi;
window.selectMeaning = selectMeaning;
window.toggleLessonMic = toggleLessonMic;
window._lessonSpeak = _lessonSpeak;
