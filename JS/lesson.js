/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   LESSON.JS — v10: fixes & improvements
   - FIX: Hapus duplikat fungsi (_lessonFallbackSimilarity, _updateMicBtn, _setLessonSpkFb)
   - FIX: Dictation TTS auto-play saat soal muncul
   - FIX: Hapus auto-advance (tidak ada lagi setTimeout nextQuestion di showFeedback)
   - FIX: Match card tidak menghilang — tetap terlihat dgn state "matched"
   - FIX: TTS diputar saat tap match card yang sudah matched
   - NEW: Animasi petir ciamik di streak bar (≥3 dan ≥5)
   - NEW: SFX modern, lebih kaya, volume lebih keras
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
// SFX + HAPTIC + CONFETTI
// ============================================================
function _lessonSFX(type) {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();

    if (type === "correct") {
      // Chord mayor C-E-G dengan attack cepat dan reverb via delay
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0, ctx.currentTime);
      masterGain.gain.linearRampToValueAtTime(0.35, ctx.currentTime + 0.015);
      masterGain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + 0.75,
      );
      masterGain.connect(ctx.destination);

      const freqs = [523.25, 659.25, 783.99, 1046.5]; // C5 E5 G5 C6
      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const oscGain = ctx.createGain();
        osc.type = i === 3 ? "triangle" : "sine";
        osc.frequency.setValueAtTime(freq, ctx.currentTime);
        oscGain.gain.setValueAtTime(i === 3 ? 0.5 : 1.0, ctx.currentTime);
        osc.connect(oscGain);
        oscGain.connect(masterGain);
        osc.start(ctx.currentTime + i * 0.03);
        osc.stop(ctx.currentTime + 0.75);
      });

      // Shimmer: high sine pulse
      const shimmer = ctx.createOscillator();
      const shimGain = ctx.createGain();
      shimmer.type = "sine";
      shimmer.frequency.setValueAtTime(2093, ctx.currentTime);
      shimmer.frequency.exponentialRampToValueAtTime(
        3000,
        ctx.currentTime + 0.18,
      );
      shimGain.gain.setValueAtTime(0.18, ctx.currentTime);
      shimGain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      shimmer.connect(shimGain);
      shimGain.connect(ctx.destination);
      shimmer.start(ctx.currentTime);
      shimmer.stop(ctx.currentTime + 0.22);
    } else {
      // Wrong: impact thud + descending tone
      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.38, ctx.currentTime);
      masterGain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + 0.38,
      );
      masterGain.connect(ctx.destination);

      // Thud (noise burst)
      const bufLen = ctx.sampleRate * 0.08;
      const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++)
        data[i] = (Math.random() * 2 - 1) * (1 - i / bufLen);
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.45, ctx.currentTime);
      noiseGain.gain.exponentialRampToValueAtTime(
        0.001,
        ctx.currentTime + 0.08,
      );
      noise.connect(noiseGain);
      noiseGain.connect(ctx.destination);
      noise.start(ctx.currentTime);

      // Descending tone
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(320, ctx.currentTime + 0.04);
      osc.frequency.exponentialRampToValueAtTime(140, ctx.currentTime + 0.35);
      osc.connect(masterGain);
      osc.start(ctx.currentTime + 0.04);
      osc.stop(ctx.currentTime + 0.38);
    }
  } catch (_) {}
}

function _lessonHaptic(type) {
  if (!navigator.vibrate) return;
  if (type === "correct") navigator.vibrate(40);
  else navigator.vibrate([40, 60, 40]);
}

function _lessonBurst() {
  const colors = [
    "#e8c96d",
    "#f97316",
    "#4c8fff",
    "#a78bfa",
    "#34d399",
    "#f472b6",
  ];
  for (let i = 0; i < 42; i++) {
    const dot = document.createElement("div");
    const size = Math.random() * 9 + 5;
    const color = colors[Math.floor(Math.random() * colors.length)];
    const angle = Math.random() * 360;
    const dist = Math.random() * 200 + 80;
    const dur = Math.random() * 700 + 650;
    const isCircle = Math.random() > 0.4;

    dot.style.cssText = `
      position:fixed; left:50%; top:42%;
      width:${size}px; height:${size}px;
      border-radius:${isCircle ? "50%" : "3px"};
      background:${color};
      pointer-events:none; z-index:9999;
      transform:translate(-50%,-50%);
    `;
    document.body.appendChild(dot);

    const rad = (angle * Math.PI) / 180;
    const tx = Math.cos(rad) * dist;
    const ty = Math.sin(rad) * dist - 60;

    dot.animate(
      [
        { transform: `translate(-50%,-50%) scale(1) rotate(0deg)`, opacity: 1 },
        {
          transform: `translate(calc(-50% + ${tx}px), calc(-50% + ${ty}px)) scale(0) rotate(${Math.random() * 360}deg)`,
          opacity: 0,
        },
      ],
      {
        duration: dur,
        easing: "cubic-bezier(0, 0.9, 0.57, 1)",
        fill: "forwards",
      },
    ).onfinish = () => dot.remove();
  }
}

// ============================================================
// STREAK BAR + LIGHTNING ANIMATION
// ============================================================
function _updateStreakBar() {
  const fill = document.getElementById("lessonProgressFillTop");
  if (!fill) return;
  const streak = lessonState.currentStreak;

  fill.classList.remove("streak-3", "streak-5");

  if (streak >= 5) {
    fill.classList.add("streak-5");
    _spawnLightningBolts(fill, 3, "#fff700");
  } else if (streak >= 3) {
    fill.classList.add("streak-3");
    _spawnLightningBolts(fill, 1, "#ffe066");
  }
}

function _spawnLightningBolts(fillEl, count, color) {
  if (!fillEl) return;

  // Inject keyframes + style sekali
  if (!document.getElementById("_streak-bolt-style")) {
    const style = document.createElement("style");
    style.id = "_streak-bolt-style";
    style.textContent = `
      @keyframes _boltFlash {
        0%   { opacity:0; transform:translate(-50%,-50%) scaleY(0.5) rotate(-5deg); }
        12%  { opacity:1; transform:translate(-50%,-50%) scaleY(1.15) rotate(3deg); }
        28%  { opacity:0.7; transform:translate(-50%,-50%) scaleY(0.95) rotate(-2deg); }
        55%  { opacity:1; transform:translate(-50%,-50%) scaleY(1.05) rotate(1deg); }
        80%  { opacity:0.5; transform:translate(-50%,-50%) scaleY(1) rotate(0deg); }
        100% { opacity:0; transform:translate(-50%,-50%) scaleY(0.7) rotate(4deg); }
      }
      ._streak-bolt {
        position: fixed;
        pointer-events: none;
        z-index: 9999;
        animation: _boltFlash 0.6s cubic-bezier(.22,1,.36,1) forwards;
      }
    `;
    document.head.appendChild(style);
  }

  // Hitung posisi ujung kanan fill bar di layar
  const fillRect = fillEl.getBoundingClientRect();
  const fillRightX = fillRect.right;
  const fillCenterY = fillRect.top + fillRect.height / 2;

  for (let b = 0; b < count; b++) {
    setTimeout(() => {
      const bolt = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "svg",
      );
      bolt.setAttribute("viewBox", "0 0 14 28");
      bolt.setAttribute("width", "14");
      bolt.setAttribute("height", "28");
      bolt.setAttribute("fill", "none");
      bolt.classList.add("_streak-bolt");

      // Posisi: di ujung fill bar, jitter sedikit per bolt
      const jitterX = (b - (count - 1) / 2) * 14;
      const jitterY = (Math.random() - 0.5) * 8;
      bolt.style.left = fillRightX + jitterX + "px";
      bolt.style.top = fillCenterY + jitterY + "px";
      bolt.style.transform = "translate(-50%, -50%)";
      bolt.style.animationDelay = b * 0.07 + "s";

      // Badan petir utama
      const path = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      path.setAttribute("d", "M9 1L3 14h5L6 27l8-15H9L11 1z");
      path.setAttribute("fill", color);
      path.setAttribute("stroke", color);
      path.setAttribute("stroke-width", "0.8");
      path.setAttribute("stroke-linejoin", "round");
      bolt.appendChild(path);

      // Shard kiri atas
      const sh1 = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      sh1.setAttribute("d", "M3 9L0 6l2 6z");
      sh1.setAttribute("fill", color);
      sh1.setAttribute("opacity", "0.7");
      bolt.appendChild(sh1);

      // Shard kanan bawah
      const sh2 = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "path",
      );
      sh2.setAttribute("d", "M11 18l3 3-2-6z");
      sh2.setAttribute("fill", color);
      sh2.setAttribute("opacity", "0.7");
      bolt.appendChild(sh2);

      // Glow circle di tengah petir
      const glow = document.createElementNS(
        "http://www.w3.org/2000/svg",
        "circle",
      );
      glow.setAttribute("cx", "7");
      glow.setAttribute("cy", "14");
      glow.setAttribute("r", "3");
      glow.setAttribute("fill", color);
      glow.setAttribute("opacity", "0.35");
      bolt.appendChild(glow);

      document.body.appendChild(bolt);

      setTimeout(() => bolt.remove(), 750 + b * 70);
    }, b * 80);
  }
}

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

  await fetchQuestions(unitId, lessonOrder);

  if (typeof onFetchDone === "function") onFetchDone();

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
}

function _lessonShowLoading(unitData) {
  const wrap = document.getElementById("lesson-question-wrap");
  if (!wrap) return;

  document.getElementById("lesson-screen-intro")?.classList.remove("active");
  document.getElementById("lesson-screen-vocab")?.classList.remove("active");
  document.getElementById("lesson-screen-result")?.classList.remove("active");
  document.getElementById("lesson-screen-question")?.classList.add("active");

  const isUlangi = unitData._loadingMode === "ulangi";
  const accentColor = isUlangi ? "#4c8fff" : "#e8c96d";
  const subLabel = isUlangi
    ? "Menyiapkan ulangan..."
    : "Memulai petualangan baru...";
  const mapColor = isUlangi ? "#4c8fff" : "#e8c96d";
  const pinColor = isUlangi ? "#7b61ff" : "#f0a500";

  const mapIcon = `
    <svg width="52" height="52" viewBox="0 0 24 24" fill="none">
      <style>
        @keyframes _ll_unfold   { 0%{transform:scaleX(0.4) scaleY(0.6);opacity:0} 60%{transform:scaleX(1.08) scaleY(1.04);opacity:1} 80%{transform:scaleX(0.97) scaleY(0.98)} 100%{transform:scaleX(1) scaleY(1)} }
        @keyframes _ll_pinBnc   { 0%{transform:translateY(-6px);opacity:0} 60%{transform:translateY(2px);opacity:1} 80%{transform:translateY(-1px)} 100%{transform:translateY(0)} }
        @keyframes _ll_pathDraw { from{stroke-dashoffset:40;opacity:0} to{stroke-dashoffset:0;opacity:1} }
        ._lm { animation:_ll_unfold 0.55s cubic-bezier(.34,1.4,.64,1) 0.15s both; transform-origin:12px 12px; }
        ._lp { animation:_ll_pinBnc 0.45s cubic-bezier(.34,1.56,.64,1) 0.6s both; transform-origin:17px 9px; }
        ._ll { stroke-dasharray:40; animation:_ll_pathDraw 0.6s ease 0.75s both; }
      </style>
      <g class="_lm">
        <path d="M3 6.5L9 4L15 7L21 4.5V17.5L15 20L9 17L3 19.5V6.5Z"
              fill="${mapColor}" fill-opacity="0.18" stroke="${mapColor}" stroke-width="1.6" stroke-linejoin="round"/>
        <line x1="9" y1="4" x2="9" y2="17" stroke="${mapColor}" stroke-width="1.1" stroke-dasharray="2 1.5" opacity="0.55"/>
        <line x1="15" y1="7" x2="15" y2="20" stroke="${mapColor}" stroke-width="1.1" stroke-dasharray="2 1.5" opacity="0.55"/>
      </g>
      <g class="_ll">
        <path d="M5 16 Q7 12 10 13 Q13 14 14 11 Q15 9 17 9"
              stroke="${pinColor}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      </g>
      <g class="_lp">
        <circle cx="17" cy="8.5" r="2.2" fill="${pinColor}"/>
        <line x1="17" y1="10.7" x2="17" y2="13" stroke="${pinColor}" stroke-width="1.4" stroke-linecap="round"/>
      </g>
    </svg>`;

  wrap.innerHTML = `
    <style>
      @keyframes _ll_bounceIn { 0%{transform:scale(0.4);opacity:0} 60%{transform:scale(1.15);opacity:1} 80%{transform:scale(0.95)} 100%{transform:scale(1)} }
      @keyframes _ll_fadeUp   { from{transform:translateY(14px);opacity:0} to{transform:translateY(0);opacity:1} }
      @keyframes _ll_pulse    { 0%,100%{transform:scale(0.85);opacity:0.18} 50%{transform:scale(1.2);opacity:0.06} }
      @keyframes _ll_progFill { from{width:0%} to{width:100%} }
      @keyframes _ll_dotPop   { 0%{transform:scale(0);opacity:0} 60%{transform:scale(1.4);opacity:1} 100%{transform:scale(1);opacity:1} }
      @keyframes _ll_dotPulse { 0%,100%{transform:scale(1)} 50%{transform:scale(1.3)} }

      ._ll_wrap     { display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:60dvh; }
      ._ll_iconWrap { position:relative; width:88px; height:88px; margin-bottom:22px; }
      ._ll_pulse    { position:absolute; inset:-12px; border-radius:50%; background:${accentColor}; animation:_ll_pulse 1.8s ease-in-out infinite; }
      ._ll_iconBg   { width:88px; height:88px; border-radius:50%; display:flex; align-items:center; justify-content:center; animation:_ll_bounceIn 0.5s cubic-bezier(.34,1.56,.64,1) 0.1s both; }
      ._ll_title    { font-size:18px; font-weight:700; color:var(--txt,#f0f0f0); margin:0 0 6px; text-align:center; animation:_ll_fadeUp 0.45s ease 0.35s both; max-width:260px; }
      ._ll_sub      { font-size:13px; color:var(--dim,#aaa); text-align:center; margin-bottom:26px; animation:_ll_fadeUp 0.45s ease 0.5s both; }
      ._ll_progWrap { width:180px; height:8px; background:var(--sur2,#2a2a2a); border-radius:99px; overflow:hidden; margin-bottom:20px; animation:_ll_fadeUp 0.45s ease 0.6s both; }
      ._ll_progFill { height:100%; width:0%; background:${accentColor}; border-radius:99px; animation:_ll_progFill 1.6s cubic-bezier(.4,0,.2,1) 0.65s forwards; }
      ._ll_dots     { display:flex; gap:10px; align-items:center; }
      ._ll_dot      { width:10px; height:10px; border-radius:50%; background:var(--sur2,#333); opacity:0; transform:scale(0); }
      ._ll_dot._ll_dotActive { background:${accentColor}; }
    </style>
    <div class="_ll_wrap">
      <div class="_ll_iconWrap">
        <div class="_ll_pulse"></div>
        <div class="_ll_iconBg">${mapIcon}</div>
      </div>
      <div class="_ll_title">${unitData.icon ? unitData.icon + " " : ""}${unitData.title}</div>
      <div class="_ll_sub">${subLabel}</div>
      <div class="_ll_progWrap"><div class="_ll_progFill"></div></div>
      <div class="_ll_dots">
        <div class="_ll_dot" id="_llDot0"></div>
        <div class="_ll_dot" id="_llDot1"></div>
        <div class="_ll_dot" id="_llDot2"></div>
        <div class="_ll_dot" id="_llDot3"></div>
      </div>
    </div>
  `;

  const dotEls = [0, 1, 2, 3].map((i) => document.getElementById("_llDot" + i));

  function _showDot(i, isActive) {
    const d = dotEls[i];
    if (!d) return;
    d.style.animation = "none";
    void d.offsetWidth;
    d.classList.toggle("_ll_dotActive", isActive);
    d.style.animation =
      "_ll_dotPop 0.35s cubic-bezier(.34,1.56,.64,1) forwards" +
      (isActive ? ", _ll_dotPulse 0.9s ease-in-out infinite 0.35s" : "");
  }

  setTimeout(() => _showDot(0, true), 300);
  setTimeout(() => {
    _showDot(0, false);
    _showDot(1, true);
  }, 700);
  setTimeout(() => {
    _showDot(1, false);
    _showDot(2, true);
  }, 1050);
  setTimeout(() => {
    _showDot(2, false);
    _showDot(3, true);
  }, 1350);
}

function _lessonHideLoading() {
  const wrap = document.getElementById("lesson-question-wrap");
  if (wrap) wrap.innerHTML = "";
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
// SWIPE GESTURE untuk vocab screen
// ============================================================
let _vocabSwipeStartX = null;
let _vocabSwipeStartY = null;

function _vocabInstallSwipe() {
  const wrap = document.getElementById("lesson-vocab-wrap");
  if (!wrap) return;
  wrap.addEventListener("touchstart", _vocabTouchStart, { passive: true });
  wrap.addEventListener("touchend", _vocabTouchEnd, { passive: true });
}

function _vocabRemoveSwipe() {
  const wrap = document.getElementById("lesson-vocab-wrap");
  if (!wrap) return;
  wrap.removeEventListener("touchstart", _vocabTouchStart);
  wrap.removeEventListener("touchend", _vocabTouchEnd);
}

function _vocabTouchStart(e) {
  _vocabSwipeStartX = e.changedTouches[0].clientX;
  _vocabSwipeStartY = e.changedTouches[0].clientY;
}

function _vocabTouchEnd(e) {
  if (_vocabSwipeStartX === null) return;
  const dx = e.changedTouches[0].clientX - _vocabSwipeStartX;
  const dy = e.changedTouches[0].clientY - _vocabSwipeStartY;

  if (Math.abs(dy) > Math.abs(dx)) {
    _vocabSwipeStartX = null;
    return;
  }

  if (Math.abs(dx) < 50) {
    _vocabSwipeStartX = null;
    return;
  }

  if (dx < 0) {
    _vocabNext();
  } else {
    _vocabPrev();
  }

  _vocabSwipeStartX = null;
}

// ============================================================
// VOCAB INTRO — RENDER
// ============================================================
function renderVocabIntro() {
  const vocabWrap = document.getElementById("lesson-vocab-wrap");
  if (vocabWrap) vocabWrap.style.display = "";

  document.getElementById("lesson-screen-intro")?.classList.remove("active");
  document.getElementById("lesson-screen-question")?.classList.remove("active");
  document.getElementById("lesson-screen-result")?.classList.remove("active");
  document.getElementById("lesson-screen-vocab")?.classList.add("active");

  _vocabInstallSwipe();
  _renderVocabCard(null);
}

function _renderVocabCardAnimated(direction) {
  const wrap = document.getElementById("lesson-vocab-wrap");
  if (!wrap) {
    _renderVocabCard(null);
    return;
  }

  const card = wrap.querySelector(".vocab-card");
  if (card) {
    const outX = direction === "left" ? "-60px" : "60px";
    card.style.transition = "transform 0.18s ease, opacity 0.18s ease";
    card.style.transform = `translateX(${outX})`;
    card.style.opacity = "0";
  }

  setTimeout(() => {
    _renderVocabCard(direction);
  }, 160);
}

function _renderVocabCard(inDirection) {
  const list = lessonState._vocabList;
  const idx = lessonState._vocabIdx;
  const w = list[idx];
  const total = list.length;
  const isLast = idx === total - 1;

  _updateVocabProgressBar(idx, total);

  const wrap = document.getElementById("lesson-vocab-wrap");
  if (!wrap) return;

  let dotsHtml = '<div class="vocab-nav-dots">';
  for (let i = 0; i < total; i++) {
    dotsHtml += `<div class="vocab-dot${i === idx ? " active" : i < idx ? " done" : ""}"></div>`;
  }
  dotsHtml += "</div>";

  let examplesHtml = "";
  if (w.examples && w.examples.length > 0) {
    examplesHtml = '<div class="vocab-section-label">Contoh kalimat</div>';
    w.examples.forEach((ex) => {
      const highlighted = ex.hanzi.replace(
        new RegExp(w.hanzi, "g"),
        `<mark class="vocab-highlight">${w.hanzi}</mark>`,
      );
      examplesHtml += `
        <div class="vocab-example-box">
          <div class="vocab-ex-hanzi">${highlighted}</div>
          <div class="vocab-ex-pinyin">${ex.pinyin || ""}</div>
          <div class="vocab-ex-meaning">${ex.meaning || ""}</div>
        </div>`;
    });
  }

  let tipHtml = "";
  if (w.tip) {
    tipHtml = `
      <div class="vocab-section-label">Tips hafalan</div>
      <div class="vocab-tip-box">
        <div class="vocab-tip-icon">💡</div>
        <div class="vocab-tip-text">${w.tip}</div>
      </div>`;
  }

  let detailHtml = "";
  const chips = [];
  if (w.type) chips.push({ label: "Jenis kata", val: w.type });
  if (w.tone) chips.push({ label: "Nada", val: w.tone });
  if (w.rad) chips.push({ label: "Radikal", val: w.rad });
  if (chips.length > 0) {
    detailHtml = '<div class="vocab-chips">';
    chips.forEach((c) => {
      detailHtml += `
        <div class="vocab-chip">
          <span class="vocab-chip-label">${c.label}</span>
          <strong class="vocab-chip-val">${c.val}</strong>
        </div>`;
    });
    detailHtml += "</div>";
  }

  const inX =
    inDirection === "left" ? "60px" : inDirection === "right" ? "-60px" : "0px";
  const inOpacity = inDirection ? "0" : "1";

  wrap.innerHTML = `
    ${dotsHtml}

    <div class="vocab-card"
      style="transform:translateX(${inX});opacity:${inOpacity};transition:none;"
      onclick="_lessonSpeak('${w.hanzi.replace(/'/g, "\\'")}')">
      <div class="vocab-hanzi">${w.hanzi}</div>
      <div class="vocab-pinyin">${w.pinyin || ""}</div>
      <div class="vocab-meaning">${w.meaning || ""}</div>
      ${detailHtml}
    </div>

    ${examplesHtml}
    ${tipHtml}
  `;

  if (inDirection) {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const card = wrap.querySelector(".vocab-card");
        if (card) {
          card.style.transition =
            "transform 0.22s cubic-bezier(0.34,1.2,0.64,1), opacity 0.18s ease";
          card.style.transform = "translateX(0)";
          card.style.opacity = "1";
        }
      });
    });
  }

  const btn = document.getElementById("lessonBtnCek");
  if (btn) {
    btn.style.display = "block";
    btn.textContent = isLast ? "✓ Mulai Soal" : "Paham, lanjut";
    btn.className = "lesson-btn-cek ready";
    btn.onclick = () => _vocabNext();
  }

  const actionBar = document.querySelector(".lesson-action-bar");
  if (actionBar && !document.getElementById("lessonVocabSkipHint")) {
    const hint = document.createElement("div");
    hint.id = "lessonVocabSkipHint";
    hint.onclick = () => _vocabSkipAll();
    hint.textContent = "Lewati semua & langsung ke soal";
    actionBar.insertBefore(hint, btn);
  }

  const skipHint = document.getElementById("lessonVocabSkipHint");
  if (skipHint) skipHint.style.display = "block";

  setTimeout(() => _lessonSpeak(w.hanzi), 300);
}

function _updateVocabProgressBar(idx, total) {
  const progTop = document.querySelector(".lesson-progress-top");
  if (!progTop) return;
  progTop.innerHTML = `
    <button class="lesson-progress-close" onclick="lessonAskClose()">✕</button>
    <div class="lesson-progress-fill-top">
      <div id="lessonProgressFillTop" style="width:${((idx + 1) / total) * 100}%"></div>
    </div>`;
}

function _vocabPrev() {
  if (lessonState._vocabIdx > 0) {
    lessonState._vocabIdx--;
    _renderVocabCardAnimated("right");
  }
}

function _vocabNext() {
  const list = lessonState._vocabList;
  const idx = lessonState._vocabIdx;

  if (idx < list.length - 1) {
    lessonState._vocabIdx++;
    _renderVocabCardAnimated("left");
  } else {
    _vocabDone();
  }
}

function _vocabSkipAll() {
  _vocabDone();
}

function _vocabDone() {
  _vocabRemoveSwipe();

  document.getElementById("lesson-screen-vocab")?.classList.remove("active");

  const vocabWrap = document.getElementById("lesson-vocab-wrap");
  if (!vocabWrap) {
    _vocabDoneExecute();
    return;
  }

  vocabWrap.style.transition = "transform 0.22s ease, opacity 0.22s ease";
  vocabWrap.style.transform = "translateX(-40px)";
  vocabWrap.style.opacity = "0";
  vocabWrap.style.pointerEvents = "none";

  setTimeout(() => {
    vocabWrap.innerHTML = "";
    vocabWrap.style.display = "none";
    vocabWrap.style.transition = "";
    vocabWrap.style.transform = "";
    vocabWrap.style.opacity = "";
    vocabWrap.style.pointerEvents = "";
    _vocabDoneExecute();
  }, 220);
}

function _vocabDoneExecute() {
  const btn = document.getElementById("lessonBtnCek");
  if (btn) {
    btn.onclick = () => handleCek();
    btn.textContent = "✓ PERIKSA";
    btn.className = "lesson-btn-cek";
  }

  const skipHint = document.getElementById("lessonVocabSkipHint");
  if (skipHint) skipHint.remove();

  if (lessonState.questions.length > 0) {
    renderQuestion();
  } else {
    renderEmpty();
  }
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
      </div>`;
  }
  const btn = document.getElementById("lessonBtnCek");
  if (btn) btn.style.display = "none";
}

// ============================================================
// RENDER QUESTION
// ============================================================
function renderQuestion() {
  document.getElementById("lesson-screen-intro")?.classList.remove("active");
  document.getElementById("lesson-screen-vocab")?.classList.remove("active");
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
    <div class="mc-quote-card">
      <span class="mc-quote-mark mc-quote-mark--open">"</span>
      <div class="mc-quote-text">${q.question.meaning}</div>
      <span class="mc-quote-mark mc-quote-mark--close">"</span>
    </div>
    <div class="options">`;
      shuffled.forEach(({ opt, origIdx }, i) => {
        html += `
      <div class="option" onclick="selectOption(${i})" data-idx="${i}" data-orig="${origIdx}">
        <span class="opt-letter">${letters[i]}</span>
        <div class="opt-content">
          <div class="opt-hanzi">${opt.hanzi}</div>
          <div class="opt-pinyin">${opt.pinyin || ""}</div>
        </div>
      </div>`;
      });
      html += `</div>`;
    } else {
      const qHanzi = q.question.hanzi;
      html += `
    <div class="mc-quote-card" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
      <span class="mc-quote-mark mc-quote-mark--open">"</span>
      <div class="mc-quote-hanzi">${qHanzi}</div>
      <div class="mc-quote-pinyin">${q.question.pinyin}</div>
      <span class="mc-quote-mark mc-quote-mark--close">"</span>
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
    <div class="mc-quote-card" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
      <span class="mc-quote-mark mc-quote-mark--open">"</span>
      <div class="mc-quote-hanzi">${qHanzi}</div>
      <div class="mc-quote-pinyin">${q.question.pinyin}</div>
      <span class="mc-quote-mark mc-quote-mark--close">"</span>
    </div>
    <div class="tf-statement-box">
      <span class="tf-statement-label">Terjemahan</span>
      <div class="tf-statement-text">"${q.statement}"</div>
    </div>
    <div class="tf-options">
      <div class="tf-opt tf-opt--true" onclick="selectTF(true)">
        <span class="tf-opt-icon">✓</span>
        <span class="tf-opt-label">Benar</span>
      </div>
      <div class="tf-opt tf-opt--false" onclick="selectTF(false)">
        <span class="tf-opt-icon">✗</span>
        <span class="tf-opt-label">Salah</span>
      </div>
    </div>`;
  }

  // ========== ARRANGE ==========
  else if (q.type === "arrange") {
    if (q.mode === "arrange_meaning") {
      const qHanzi = q.question.hanzi;
      html += `
        <div class="mc-quote-card" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
        <span class="mc-quote-mark mc-quote-mark--open">"</span>
        <div class="mc-quote-hanzi">${qHanzi}</div>
        <div class="mc-quote-pinyin">${q.question.pinyin}</div>
        <div class="mc-quote-text" style="font-size:12px;color:var(--dim);margin-top:4px;font-weight:400;">Susun artinya dalam bahasa Indonesia</div>
        <span class="mc-quote-mark mc-quote-mark--close">"</span>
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
        <div class="mc-quote-card">
        <span class="mc-quote-mark mc-quote-mark--open">"</span>
        <div class="mc-quote-text">${q.question.target_meaning}</div>
        <span class="mc-quote-mark mc-quote-mark--close">"</span>
        </div>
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
    html += `
    <div style="font-size:13px;color:var(--dim);margin-bottom:10px;">
        <strong style="color:var(--txt);font-weight:600;">Cocokkan</strong> hanzi dengan artinya
    </div>
    <div class="match-grid">`;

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
  <div class="mc-quote-card">
    <span class="mc-quote-mark mc-quote-mark--open">"</span>
    <div class="mc-quote-hanzi" style="font-size:28px;line-height:1.6;margin-bottom:4px;">
      ${q.before}<span class="blank" id="blankSpan">___</span>${q.after}
    </div>
    <div class="mc-quote-pinyin">${hintPinyin}</div>
    <div class="mc-quote-text" style="font-size:12px;color:var(--dim);margin-top:4px;font-weight:400;">${q.question.full_meaning}</div>
    <span class="mc-quote-mark mc-quote-mark--close">"</span>
  </div>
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
    <div class="mc-quote-card dictation-card" id="dictationCard" onclick="_dictationPlay()" style="cursor:pointer; min-height:130px;">
      <div class="dictation-wave" id="dictationWave">
        <span style="height:8px"></span><span style="height:20px"></span>
        <span style="height:30px"></span><span style="height:16px"></span>
        <span style="height:36px"></span><span style="height:24px"></span>
        <span style="height:14px"></span><span style="height:28px"></span>
        <span style="height:10px"></span><span style="height:22px"></span>
        <span style="height:32px"></span><span style="height:12px"></span>
      </div>
    </div>
    <div class="options">`;

    shuffled.forEach(({ opt, origIdx }, i) => {
      html += `
      <div class="option" onclick="selectOption(${i})" data-idx="${i}" data-orig="${origIdx}">
        <span class="opt-letter">${letters[i]}</span>
        <div class="opt-content">
          <div class="opt-hanzi">${opt.hanzi}</div>
        </div>
      </div>`;
    });

    html += `</div>`;
  }

  // ========== SPEAKING ==========
  else if (q.type === "speaking") {
    const qHanzi = q.question.hanzi;
    html += `
    <div class="mc-quote-card" onclick="_lessonSpeak('${qHanzi.replace(/'/g, "\\'")}')">
      <span class="mc-quote-mark mc-quote-mark--open">"</span>
      <div class="mc-quote-hanzi">${qHanzi}</div>
      <div class="mc-quote-pinyin">${q.question.pinyin}</div>
      <div class="speaking-meaning">${q.question.meaning}</div>
      <span class="mc-quote-mark mc-quote-mark--close">"</span>
    </div>
    <button class="speak-btn" id="lessonMicBtn" onclick="toggleLessonMic()">
      ${SVG_MIC}
      <span id="lessonMicLabel">Coba Ucapkan</span>
    </button>
    <div class="dictation-wave" id="lessonMicWave" style="justify-content:center;margin-top:12px;">
      <span></span><span></span><span></span><span></span><span></span>
      <span></span><span></span><span></span><span></span><span></span>
      <span></span><span></span>
    </div>
    <div class="lesson-spk-feedback" id="lessonSpkFb"></div>`;
  }

  wrap.innerHTML = html;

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
    btn.textContent = "✓ PERIKSA";
    btn.className = "lesson-btn-cek";
    btn.style.display = "block";
    btn.onclick = () => handleCek();
  }

  if (q.type === "speaking") {
    if (btn) btn.style.display = "none";
  }

  // Auto TTS: dictation langsung play, speaking tidak auto (user yang memulai mic)
  if (q.type === "dictation") {
    setTimeout(() => _dictationPlay(), 400);
  } else if (q.type !== "speaking") {
    const hanziToSpeak = _lessonGetCurrentHanzi();
    if (hanziToSpeak) {
      setTimeout(() => _lessonSpeak(hanziToSpeak), 300);
    }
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

  const card = document.getElementById("dictationCard");
  const wave = document.getElementById("dictationWave");

  if (card) card.style.borderColor = "var(--gold)";
  if (wave) wave.classList.add("dictation-wave--playing");

  _lessonSpeak(hanzi);

  setTimeout(() => {
    if (card) card.style.borderColor = "";
    if (wave) wave.classList.remove("dictation-wave--playing");
  }, 2000);
}

// ============================================================
// SPEAKING / MIC
// ============================================================
let _lessonMicActive = false;
let _lessonMicRecog = null;
let _lessonAudioCtx = null;
let _lessonAnalyser = null;
let _lessonWaveRAF = null;

function toggleLessonMic() {
  _lessonMicActive ? _stopLessonMic() : _startLessonMic();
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

function _startLessonMic() {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    _setLessonSpkFb("err", "Browser tidak mendukung. Gunakan Chrome/Edge.");
    return;
  }

  // Cancel TTS dulu agar tidak konflik dengan mic (penyebab utama mic tidak deteksi suara)
  if (typeof cancelTTS === "function") cancelTTS();
  else speechSynthesis.cancel();

  const q = lessonState.questions[lessonState.currentIdx];

  // Jeda 150ms setelah TTS cancel agar audio subsystem bebas
  setTimeout(() => {
    _lessonMicActive = true;
    _updateMicBtn(true);
    _setLessonSpkFb("", "");

    // Visualisasi gelombang suara via Web Audio API
    navigator.mediaDevices
      ?.getUserMedia({ audio: true })
      .then((stream) => {
        _lessonAudioCtx = new (window.AudioContext || window.webkitAudioContext)();
        _lessonAnalyser = _lessonAudioCtx.createAnalyser();
        _lessonAnalyser.fftSize = 64;
        const src = _lessonAudioCtx.createMediaStreamSource(stream);
        src.connect(_lessonAnalyser);
        const dataArr = new Uint8Array(_lessonAnalyser.frequencyBinCount);

        function _drawWave() {
          if (!_lessonMicActive) return;
          _lessonWaveRAF = requestAnimationFrame(_drawWave);
          _lessonAnalyser.getByteFrequencyData(dataArr);
          const wave =
            document.getElementById("dictationWave") ||
            document.getElementById("lessonMicWave");
          if (!wave) return;
          const bars = wave.querySelectorAll("span");
          bars.forEach((bar, i) => {
            const val = dataArr[i % dataArr.length] || 0;
            const h = Math.max(4, Math.round((val / 255) * 40));
            bar.style.height = h + "px";
            bar.style.opacity = val > 10 ? "0.9" : "0.25";
          });
        }
        _drawWave();
      })
      .catch(() => {
        // Gagal getUserMedia — tetap lanjut tanpa visualisasi
      });

    _lessonMicRecog = new SR();
    _lessonMicRecog.lang = "zh-CN";
    _lessonMicRecog.continuous = false;      // Fix: explicit false agar auto-stop bekerja
    _lessonMicRecog.interimResults = true;
    _lessonMicRecog.maxAlternatives = 3;

    _lessonMicRecog.onresult = (e) => {
      const result = e.results[0];

      // Interim: tampilkan teks sementara
      if (!result.isFinal) {
        _setLessonSpkFb("interim", `"${result[0].transcript}" ...`);
        return;
      }

      // Final: kumpulkan semua alternatif
      const alternatives = Array.from(
        { length: result.length },
        (_, i) => result[i].transcript.trim()
      );
      const first = alternatives[0];
      const hz = q.question?.hanzi || "";

      // Hitung skor terbaik dari semua alternatif
      let bestScore = 0;
      alternatives.forEach((t) => {
        const sc =
          typeof _spkSimilarity === "function"
            ? _spkSimilarity(t, hz)
            : _lessonFallbackSimilarity(t, hz);
        if (sc > bestScore) bestScore = sc;
      });

      // Tampilkan feedback skor
      if (bestScore >= 80) {
        _setLessonSpkFb("ok", `✓ Bagus! ${bestScore}% — "${first}"`);
      } else if (bestScore >= 55) {
        _setLessonSpkFb("warn", `${bestScore}% — Hampir! "${first}"`);
      } else {
        _setLessonSpkFb("err", `${bestScore}% — Coba lagi? "${first}"`);
      }

      // Tandai sudah dijawab
      lessonState.selectedOption = bestScore;
      lessonState.answered = true;

      // Hitung skor dan tampilkan feedback panel
      const isCorrect = bestScore >= 55;
      const correctHtml = `
        <div class="feedback-answer-box">
          <div class="fb-hanzi">${q.question.hanzi}</div>
          <div class="fb-pinyin">${q.question.pinyin}</div>
          <div class="fb-meaning">${q.question.meaning}</div>
          <div style="font-size:12px;margin-top:6px;color:var(--dim);">${bestScore}% — "${first}"</div>
        </div>`;
      showFeedback(isCorrect, correctHtml);

      // Update streak & counter
      if (isCorrect) {
        lessonState.correctCount++;
        lessonState.currentStreak++;
        lessonState._lastWasWrong = false;
        if (lessonState.currentStreak > 0 && lessonState.currentStreak % 5 === 0)
          lessonState.combo5Bonus += 6;
        if (lessonState.correctCount > 0 && lessonState.correctCount % 10 === 0)
          lessonState.combo10Bonus += 10;
      } else {
        lessonState.wrongCount++;
        lessonState.currentStreak = 0;
        lessonState._lastWasWrong = true;
      }
      _updateStreakBar();

      // Tampilkan tombol lanjut
      const btn = document.getElementById("lessonBtnCek");
      if (btn) {
        btn.style.display = "block";
        const isLast =
          lessonState.currentIdx >= lessonState.questions.length - 1;
        btn.textContent = isLast ? "Lihat Hasil" : "Berikutnya";
        btn.className =
          "lesson-btn-cek " + (isCorrect ? "correct-state" : "wrong-state");
      }

      // Stop mic setelah hasil final didapat
      _stopLessonMic();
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

    // Fix: onend tanpa hasil = tidak ada suara terdeteksi
    _lessonMicRecog.onend = () => {
      if (_lessonMicActive) {
        // onend terpanggil tapi belum ada hasil final = timeout / no-speech
        _setLessonSpkFb("err", "Tidak ada suara terdeteksi, coba lagi.");
        _stopLessonMic();
      }
    };

    _lessonMicRecog.start();
  }, 150);
}

function _stopLessonMic() {
  _lessonMicActive = false;
  if (_lessonWaveRAF) {
    cancelAnimationFrame(_lessonWaveRAF);
    _lessonWaveRAF = null;
  }
  if (_lessonAudioCtx) {
    try {
      _lessonAudioCtx.close();
    } catch (_) {}
    _lessonAudioCtx = null;
  }
  _lessonAnalyser = null;
  if (_lessonMicRecog) {
    try {
      _lessonMicRecog.stop();
    } catch (_) {}
    _lessonMicRecog = null;
  }
  _updateMicBtn(false);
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
  // Setelah semua match, tap masih bisa untuk TTS saja
  const el = document.querySelector(`.hanzi-item[data-idx="${idx}"]`);
  const isMatched = el?.classList.contains("matched");

  if (lessonState.matchAllCorrect) {
    // Semua sudah selesai — hanya TTS, tidak ada selection
    _lessonSpeak(hanzi);
    return;
  }

  _lessonSpeak(hanzi);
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

  if (lessonState.matchAllCorrect) {
    // Semua sudah selesai — hanya TTS dari pasangan yang sesuai
    const q = lessonState.questions[lessonState.currentIdx];
    const pair = q?.pairs?.[idx];
    if (pair?.hanzi) _lessonSpeak(pair.hanzi);
    return;
  }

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
    // ── BENAR: card tetap tampil, hanya ubah state visual ──
    hEl?.classList.remove("selected");
    mEl?.classList.remove("selected");
    hEl?.classList.add("matched");
    mEl?.classList.add("matched");

    // Pointer events nonaktif agar tidak bisa diklik ulang
    if (hEl) hEl.style.pointerEvents = "none";
    if (mEl) mEl.style.pointerEvents = "none";

    // TTS untuk pair yang baru saja match
    const q = lessonState.questions[lessonState.currentIdx];
    const pair = q?.pairs?.[hanziIdx];
    if (pair?.hanzi) {
      setTimeout(() => _lessonSpeak(pair.hanzi), 200);
    }

    lessonState.matchDoneCount++;
    if (lessonState.matchDoneCount === q.pairs.length) {
      lessonState.matchAllCorrect = true;
      // Semua sudah match — TTS semua pasangan secara berurutan
      q.pairs.forEach((p, i) => {
        setTimeout(() => _lessonSpeak(p.hanzi), 500 + i * 700);
      });
      setTimeout(() => setBtnReady(true), 600);
    }
  } else {
    // ── SALAH: flash merah, reshuffle kolom kanan ──
    hEl?.classList.add("wrong");
    mEl?.classList.add("wrong");

    setTimeout(() => {
      hEl?.classList.remove("wrong", "selected");
      mEl?.classList.remove("wrong", "selected");

      // Reshuffle hanya kolom kanan yang belum matched
      const grid = document.querySelector(".match-grid");
      if (!grid) return;

      const meaningEls = Array.from(
        grid.querySelectorAll(".meaning-item"),
      ).filter((el) => !el.classList.contains("matched"));

      if (meaningEls.length < 2) return;

      const contents = meaningEls.map((el) => el.innerHTML);
      const dataIdxs = meaningEls.map((el) => el.getAttribute("data-idx"));
      const onclicks = meaningEls.map((el) => el.getAttribute("onclick"));

      for (let i = contents.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [contents[i], contents[j]] = [contents[j], contents[i]];
        [dataIdxs[i], dataIdxs[j]] = [dataIdxs[j], dataIdxs[i]];
        [onclicks[i], onclicks[j]] = [onclicks[j], onclicks[i]];
      }

      meaningEls.forEach((el) => {
        el.style.transition = "opacity 0.15s ease, transform 0.15s ease";
        el.style.opacity = "0";
        el.style.transform = "scale(0.9)";
      });

      setTimeout(() => {
        meaningEls.forEach((el, i) => {
          el.innerHTML = contents[i];
          el.setAttribute("data-idx", dataIdxs[i]);
          el.setAttribute("onclick", onclicks[i]);
          el.style.opacity = "1";
          el.style.transform = "scale(1)";
        });
      }, 160);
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
  } else if (q.type === "tf") {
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
  } else if (q.type === "arrange") {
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
  } else if (q.type === "match") {
    isCorrect = lessonState.matchAllCorrect;
    correctHtml = `<div class="feedback-answer-box">Semua pasangan sudah benar!</div>`;
  } else if (q.type === "fill") {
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
    if (q.question?.full_hanzi)
      setTimeout(() => _lessonSpeak(q.question.full_hanzi), 400);
  } else if (q.type === "dictation") {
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
  } else if (q.type === "speaking") {
    const score = lessonState.selectedOption ?? 0;
    isCorrect = score >= 55;
    correctHtml = `
    <div class="feedback-answer-box">
      <div class="fb-hanzi">${q.question.hanzi}</div>
      <div class="fb-pinyin">${q.question.pinyin}</div>
      <div class="fb-meaning">${q.question.meaning}</div>
    </div>`;
  }

  if (q.type !== "speaking") {
    if (isCorrect) {
      lessonState.correctCount++;
      lessonState.currentStreak++;
      lessonState._lastWasWrong = false;
      if (lessonState.currentStreak > 0 && lessonState.currentStreak % 5 === 0)
        lessonState.combo5Bonus += 6;
      if (lessonState.correctCount > 0 && lessonState.correctCount % 10 === 0)
        lessonState.combo10Bonus += 10;
    } else {
      lessonState.wrongCount++;
      lessonState.currentStreak = 0;
      lessonState._lastWasWrong = true;
    }
  }

  _updateStreakBar();
  showFeedback(isCorrect, correctHtml);

  const isLast = lessonState.currentIdx >= lessonState.questions.length - 1;
  if (isLast) {
    _animateProgressTo100();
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
      btn.textContent = "Lanjut";
      btn.className =
        "lesson-btn-cek " + (isCorrect ? "correct-state" : "wrong-state");
    }
  }
}

function _animateProgressTo100() {
  const fill = document.getElementById("lessonProgressFillTop");
  if (fill) {
    fill.style.transition = "width 0.35s ease";
    fill.style.width = "100%";
  }
}

// ============================================================
// NEXT QUESTION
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

  resetFeedback();

  const badge = document.getElementById("lessonReviewBadge");
  if (badge) badge.style.display = "none";

  wrap.innerHTML = `
    <style>
      @keyframes _rb_spin { to { transform: rotate(360deg); } }
      @keyframes _rb_bounceIn { 0% { transform: scale(0.4); opacity: 0; } 60% { transform: scale(1.15); opacity: 1; } 80% { transform: scale(0.95); } 100% { transform: scale(1); } }
      @keyframes _rb_fadeUp { from { transform: translateY(14px); opacity: 0; } to { transform: translateY(0); opacity: 1; } }
      @keyframes _rb_dotPop { 0% { transform: scale(0); opacity: 0; } 60% { transform: scale(1.4); opacity: 1; } 100% { transform: scale(1); opacity: 1; } }
      @keyframes _rb_dotPulse { 0%, 100% { transform: scale(1); } 50% { transform: scale(1.3); } }
      @keyframes _rb_pulse { 0% { transform: scale(0.85); opacity: 0.45; } 50% { transform: scale(1.2); opacity: 0.1; } 100% { transform: scale(0.85); opacity: 0.45; } }
      @keyframes _rb_progFill { from { width: 0%; } to { width: 100%; } }
      ._rb_wrap { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 60dvh; }
      ._rb_iconWrap { position: relative; width: 88px; height: 88px; margin-bottom: 22px; }
      ._rb_pulse { position: absolute; inset: -12px; border-radius: 50%; background: var(--gold); opacity: 0.2; animation: _rb_pulse 1.8s ease-in-out infinite; }
      ._rb_iconBg { width: 88px; height: 88px; border-radius: 20px; background: linear-gradient(135deg, #4c8fff, #7b61ff); display: flex; align-items: center; justify-content: center; animation: _rb_bounceIn 0.5s cubic-bezier(.34,1.56,.64,1) 0.1s both; }
      ._rb_spinner { animation: _rb_spin 1.1s linear infinite; transform-origin: center; }
      ._rb_title { font-size: 20px; font-weight: 700; color: var(--txt, #f0f0f0); margin: 0 0 8px; text-align: center; animation: _rb_fadeUp 0.45s ease 0.35s both; }
      ._rb_sub { font-size: 13px; color: var(--dim, #aaa); text-align: center; margin-bottom: 28px; animation: _rb_fadeUp 0.45s ease 0.5s both; }
      ._rb_progWrap { width: 180px; height: 8px; background: var(--sur2, #2a2a2a); border-radius: 99px; overflow: hidden; margin-bottom: 20px; animation: _rb_fadeUp 0.45s ease 0.6s both; }
      ._rb_progFill { height: 100%; width: 0%; background: var(--gold, #e8c96d); border-radius: 99px; animation: _rb_progFill 1.4s cubic-bezier(.4,0,.2,1) 0.65s forwards; }
      ._rb_dots { display: flex; gap: 10px; align-items: center; }
      ._rb_dot { width: 10px; height: 10px; border-radius: 50%; background: var(--sur2, #333); opacity: 0; transform: scale(0); }
      ._rb_dot._rb_dotActive { background: var(--gold, #e8c96d); }
    </style>
    <div class="_rb_wrap">
      <div class="_rb_iconWrap">
        <div class="_rb_pulse"></div>
        <div class="_rb_iconBg">
          <svg class="_rb_spinner" width="44" height="44" viewBox="0 0 24 24" fill="none">
            <path d="M4 12C4 7.58 7.58 4 12 4C14.21 4 16.21 4.88 17.68 6.32" stroke="white" stroke-width="2.5" stroke-linecap="round"/>
            <path d="M20 12C20 16.42 16.42 20 12 20C9.79 20 7.79 19.12 6.32 17.68" stroke="white" stroke-width="2.5" stroke-linecap="round"/>
            <polyline points="17,3 18,7 14,6.5" stroke="white" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
            <polyline points="7,21 6,17 10,17.5" stroke="white" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>
          </svg>
        </div>
      </div>
      <div class="_rb_title">Ulang Soal yang Salah</div>
      <div class="_rb_sub">Yuk coba lagi sebelum selesai!</div>
      <div class="_rb_progWrap"><div class="_rb_progFill"></div></div>
      <div class="_rb_dots">
        <div class="_rb_dot" id="_rbDot0"></div>
        <div class="_rb_dot" id="_rbDot1"></div>
        <div class="_rb_dot" id="_rbDot2"></div>
        <div class="_rb_dot" id="_rbDot3"></div>
      </div>
    </div>`;

  const dotEls = [0, 1, 2, 3].map((i) => document.getElementById("_rbDot" + i));
  function _showDot(i, isActive) {
    const d = dotEls[i];
    if (!d) return;
    d.style.animation = "none";
    void d.offsetWidth;
    d.classList.toggle("_rb_dotActive", isActive);
    d.style.animation =
      "_rb_dotPop 0.35s cubic-bezier(.34,1.56,.64,1) forwards" +
      (isActive ? ", _rb_dotPulse 0.9s ease-in-out infinite 0.35s" : "");
  }

  setTimeout(() => _showDot(0, true), 300);
  setTimeout(() => {
    _showDot(0, false);
    _showDot(1, true);
  }, 700);
  setTimeout(() => {
    _showDot(1, false);
    _showDot(2, true);
  }, 1050);
  setTimeout(() => {
    _showDot(2, false);
    _showDot(3, true);
  }, 1350);
  setTimeout(() => {
    if (btn) btn.style.display = "block";
    onDone();
  }, 3200);
}

// ============================================================
// SHOW RESULT
// ============================================================
function showResult() {
  resetFeedback();
  const reviewBadge = document.getElementById("lessonReviewBadge");
  if (reviewBadge) reviewBadge.style.display = "none";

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
    correct,
    wrong,
    total,
    xp,
    btnMainLabel: "Ulangi Pelajaran",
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
// ============================================================
function updateProgress() {
  const current = lessonState.currentIdx;
  const total = lessonState.questions.length;
  const pct = total > 0 ? (current / total) * 100 : 0;

  const progTop = document.querySelector(".lesson-progress-top");
  if (progTop && !progTop.querySelector(".lesson-progress-fill-top")) {
    progTop.innerHTML = `
      <button class="lesson-progress-close" onclick="lessonAskClose()">✕</button>
      <div class="lesson-progress-fill-top">
        <div id="lessonProgressFillTop" style="width:0%"></div>
      </div>`;
  }

  const fill = document.getElementById("lessonProgressFillTop");
  if (fill) fill.style.width = pct + "%";

  let reviewBadge = document.getElementById("lessonReviewBadge");
  if (!reviewBadge) {
    reviewBadge = document.createElement("div");
    reviewBadge.id = "lessonReviewBadge";
    reviewBadge.className = "lesson-review-badge";
    reviewBadge.textContent = "";
    document.getElementById("lesson-screen")?.appendChild(reviewBadge);
  }
  reviewBadge.style.display = lessonState._isReviewRound ? "" : "none";
}

function resetFeedback() {
  const panel = document.getElementById("lessonFeedbackPanel");
  if (panel) {
    panel.className = "lesson-feedback-panel";
    panel.style.maxHeight = "";
    panel.style.padding = "";
  }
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

  _lessonSFX(isCorrect ? "correct" : "wrong");
  _lessonHaptic(isCorrect ? "correct" : "wrong");

  if (
    isCorrect &&
    !lessonState._isReviewRound &&
    lessonState.correctCount === 1
  ) {
    _lessonBurst();
  }

  // Auto-advance DIHAPUS — user harus tap tombol sendiri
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
  lessonState._vocabIdx = 0;
  matchTemp = { type: null, idx: null };

  const actionBar = document.querySelector(".lesson-action-bar");
  const progressTop = document.querySelector(".lesson-progress-top");
  if (actionBar) actionBar.style.removeProperty("display");
  if (progressTop) progressTop.style.removeProperty("display");

  const container = document.querySelector(".lesson-screen-container");
  if (container) {
    container.style.removeProperty("padding-top");
    void container.offsetHeight;
  }

  document.getElementById("lesson-screen-result")?.classList.remove("active");

  const progTop = document.querySelector(".lesson-progress-top");
  if (progTop) progTop.innerHTML = "";

  const vocabWrap = document.getElementById("lesson-vocab-wrap");
  if (vocabWrap) {
    vocabWrap.style.display = "";
    vocabWrap.style.transform = "";
    vocabWrap.style.opacity = "";
  }

  _lessonInstallBackHandler();

  if (lessonState._vocabList.length > 0) {
    renderVocabIntro();
  } else {
    renderQuestion();
  }
}

function lessonClose() {
  const doneScreen = document.getElementById("lesson-screen-result");
  _lessonRemoveBackHandler();
  _vocabRemoveSwipe();

  const executeExit = () => {
    if (typeof cancelTTS === "function") cancelTTS();
    _stopLessonMic();

    const actionBar = document.querySelector(".lesson-action-bar");
    const progressTop = document.querySelector(".lesson-progress-top");
    if (actionBar) actionBar.style.display = "none";
    if (progressTop) progressTop.style.display = "none";

    document.getElementById("lesson-screen-vocab")?.classList.remove("active");
    document.getElementById("lesson-screen-result")?.classList.remove("active");
    document
      .getElementById("lesson-screen-question")
      ?.classList.remove("active");

    const container = document.querySelector(".lesson-screen-container");
    if (container) {
      container.style.removeProperty("padding-top");
      void container.offsetHeight;
    }

    const vocabWrap = document.getElementById("lesson-vocab-wrap");
    if (vocabWrap) {
      vocabWrap.innerHTML = "";
      vocabWrap.style.display = "none";
      vocabWrap.style.transform = "";
      vocabWrap.style.opacity = "";
    }

    const needsRefresh = lessonState._needsMapRefresh;
    if (needsRefresh) {
      lessonState._needsMapRefresh = false;
      if (typeof window.refreshPetualangan === "function")
        window.refreshPetualangan();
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
  const vocabActive = _lessonIsVocabActive();

  if (
    resultActive ||
    (lessonState.currentIdx === 0 && !lessonState.answered && !vocabActive)
  ) {
    lessonClose();
    return;
  }

  document.getElementById("lesson-exit-modal")?.remove();

  const modal = document.createElement("div");
  modal.id = "lesson-exit-modal";
  modal.className = "lesson-exit-modal";
  modal.innerHTML = `
    <div class="modal-card" id="lesson-exit-card">
      <div style="font-size:40px;margin-bottom:12px;">🚪</div>
      <div style="font-size:18px;font-weight:700;color:var(--txt,#f0f0f0);margin-bottom:8px;">Keluar dari Lesson?</div>
      <div style="font-size:13px;color:var(--txt2,#aaa);margin-bottom:24px;line-height:1.5;">Progresmu di lesson ini akan hilang. Yakin ingin keluar?</div>
      <div style="display:flex;gap:10px;">
        <button class="modal-continue-btn" onclick="_lessonModalClose()">Lanjutkan</button>
        <button class="modal-exit-btn" onclick="_lessonModalExit()">Keluar</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  const card = document.getElementById("lesson-exit-card");
  if (card) screenEnter(card, { preset: "pop" });
}

function _lessonModalClose() {
  const card = document.getElementById("lesson-exit-card");
  const modal = document.getElementById("lesson-exit-modal");
  if (card && typeof screenLeave === "function") {
    screenLeave(card, () => modal?.remove());
  } else {
    modal?.remove();
  }
}

function _lessonModalExit() {
  const card = document.getElementById("lesson-exit-card");
  const modal = document.getElementById("lesson-exit-modal");
  if (card && typeof screenLeave === "function") {
    screenLeave(card, () => {
      modal?.remove();
      lessonClose();
    });
  } else {
    modal?.remove();
    lessonClose();
  }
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
    key,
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
window._vocabNext = _vocabNext;
window._vocabPrev = _vocabPrev;
window._vocabSkipAll = _vocabSkipAll;
window._lessonModalClose = _lessonModalClose;
window._lessonModalExit = _lessonModalExit;
