/* ============================================================
   QUIZ.JS — Quiz Engine (load, build, render, submit, retry)
   Urutan Tipe:
     Tipe 1 (A): Hanzi → Arti Indonesia    ← hitam/normal
     Tipe 2 (B): Pinyin → Arti Indonesia   ← colorPy berwarna
     Tipe 3 (C): Hanzi → Pilih Pinyin      ← hitam/normal  
     Tipe 4 (D): Lengkapi Kalimat Rumpang
   ============================================================ */

let currentQuizData = null;
let currentQuizKey = null;
let allQ = [];
let answered = {};
let totalCorrect = 0;
let totalAnswered = 0;
let activeQuizTab = "all";

const _quizCache = {};
const _quizSetsCache = null;

/* ── Render teks soal sesuai tipe ── */
function renderQText(q) {
  const classes = {
    0: "q-text hanzi-text", // Tipe 1: Hanzi → Arti (hitam/normal)
    1: "q-text pinyin-text", // Tipe 2: Pinyin → Arti (colorPy)
    2: "q-text hanzi-text", // Tipe 3: Hanzi → Pinyin (hitam/normal)
    3: "q-text rumpang-text", // Tipe 4: Kalimat rumpang
  };

  switch (q.si) {
    case 0:
    case 2: // Hanzi (tipe 1 & 3): tampilkan Hanzi besar HITAM
      return `<div class="${classes[q.si]}">${q.q}</div>`;
    case 1: // Pinyin (tipe 2): tampilkan Pinyin BERW ARNA
      return `<div class="${classes[q.si]}">${colorPy(q.q)}</div>`;
    case 3: // Kalimat rumpang
      return `<div class="${classes[q.si]}">${renderRumpang(q.q)}</div>`;
    default:
      return `<div class="q-text">${q.q}</div>`;
  }
}

/* ── Render kalimat rumpang ── */
function renderRumpang(text) {
  return text.replace(/_{2,}/g, '<span class="blank">＿＿＿</span>');
}

/* ── Load Quiz dari Supabase ── */
async function loadQuizFromDB(key) {
  if (_quizCache[key]) return _quizCache[key];

  const [metaRes, questRes] = await Promise.all([
    supa.from("quiz_sets").select("title, sub").eq("key", key).single(),
    supa
      .from("quiz_questions")
      .select("section, sort_order, question, options, answer_index")
      .eq("quiz_key", key)
      .order("section")
      .order("sort_order"),
  ]);

  if (metaRes.error)
    throw new Error(`Gagal load quiz meta ${key}: ${metaRes.error.message}`);
  if (questRes.error)
    throw new Error(`Gagal load quiz soal ${key}: ${questRes.error.message}`);

  const result = {
    title: metaRes.data.title,
    sub: metaRes.data.sub,
    A: [],
    B: [],
    C: [],
    D: [],
  };

  questRes.data.forEach((row) => {
    result[row.section].push({
      q: row.question,
      opts: row.options,
      ans: row.answer_index,
    });
  });

  _quizCache[key] = result;
  return result;
}

/* ── Start Quiz ── */
async function startQuiz(key) {
  currentQuizKey = key;
  closeLayer("layer-quiz", true);
  showScreen("quiz-screen");

  const titleEl = document.getElementById("quiz-title");
  const subEl = document.getElementById("quiz-sub");

  titleEl.textContent = "Memuat soal...";
  subEl.textContent = "";
  window.scrollTo(0, 0);

  try {
    currentQuizData = await loadQuizFromDB(key);
    titleEl.textContent = currentQuizData.title;
    subEl.textContent = currentQuizData.sub;
    document.getElementById("r-title").textContent =
      "Hasil " + currentQuizData.title.split("—")[0].trim();
  } catch (err) {
    alert("Gagal memuat soal. Periksa koneksi internet.\n\n" + err.message);
    backToDash();
    return;
  }

  const saved = lsGet(LS_QUIZ_STATE);
  const savedQuiz = saved[key];

  if (savedQuiz?.allQ?.length === 100) {
    allQ = savedQuiz.allQ;
    answered = savedQuiz.answered || {};
    totalCorrect = Object.values(answered).filter((v) => v === true).length;
    totalAnswered = Object.keys(answered).length;
    renderQuiz();
  } else {
    buildQuiz();
    renderQuiz();
  }

  updateLive();
}

/* ── Filter Quiz Tab ── */
function filterQuizTab(tab, doScroll = false) {
  activeQuizTab = tab;

  // Update tab buttons
  ["all", 0, 1, 2, 3].forEach((t) => {
    const el = document.getElementById("qtab-" + t);
    if (el) el.classList.toggle("active", t === tab);
  });

  // Update sections
  const sections = document.querySelectorAll("#quiz-main .section");
  const labels = ["1", "2", "3", "4"];

  sections.forEach((sec, idx) => {
    const visible = tab === "all" || tab === idx;
    sec.style.display = visible ? "" : "none";

    if (visible) {
      const secNum = sec.querySelector(".sec-num");
      const secCnt = sec.querySelector(".sec-cnt");

      if (secNum) secNum.textContent = labels[idx];
      if (secCnt) {
        secCnt.textContent =
          tab === "all" ? `${idx * 25 + 1}–${idx * 25 + 25}` : `1–25`;
      }

      // Update question numbers
      sec.querySelectorAll(".q-card").forEach((card, ci) => {
        const qNum = card.querySelector(".q-num");
        if (qNum) qNum.textContent = tab === "all" ? idx * 25 + ci + 1 : ci + 1;
      });
    }
  });

  if (doScroll) window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ── Build Quiz (acak soal) ── */
function buildQuiz() {
  allQ = [];
  let gi = 0;

  const sections = [
    {
      label: "1",
      title: "Hanzi → Arti Indonesia",
      sub: "Hanzi → pilih arti Indonesia",
      raw: currentQuizData.A,
    },
    {
      label: "2",
      title: "Pinyin → Arti Indonesia",
      sub: "Pinyin berwarna → pilih arti",
      raw: currentQuizData.B,
    },
    {
      label: "3",
      title: "Hanzi → Pilih Pinyin",
      sub: "Hanzi → pilih Pinyin yang tepat",
      raw: currentQuizData.C,
    },
    {
      label: "4",
      title: "Lengkapi Kalimat Rumpang",
      sub: "Pilih kata yang tepat untuk melengkapi kalimat",
      raw: currentQuizData.D,
    },
  ];

  sections.forEach((sec, si) => {
    shuffle(sec.raw).forEach((q) => {
      const idx = [0, 1, 2, 3].slice(0, q.opts.length);
      const si2 = shuffle(idx);

      allQ.push({
        si, // section index (0=A,1=B,2=C,3=D)
        label: sec.label,
        title: sec.title,
        sub: sec.sub,
        q: q.q,
        opts: si2.map((i) => q.opts[i]),
        ans: si2.indexOf(q.ans),
        gi: gi++,
      });
    });
  });

  answered = {};
  totalCorrect = 0;
  totalAnswered = 0;
  activeQuizTab = "all";
}

/* ── Render Quiz ── */
function renderQuiz() {
  const main = document.getElementById("quiz-main");
  main.innerHTML = "";

  ["1", "2", "3", "4"].forEach((lbl, si) => {
    const sectionQs = allQ.filter((q) => q.si === si);
    if (!sectionQs.length) return;

    const sectionDiv = document.createElement("div");
    sectionDiv.className = "section";

    sectionDiv.innerHTML = `
      <div class="sec-hd">
        <div class="sec-num">${lbl}</div>
        <div>
          <div class="sec-title-txt">${sectionQs[0].title}</div>
          <div class="sec-sub-txt">${sectionQs[0].sub}</div>
        </div>
        <div class="sec-cnt">Soal ${si * 25 + 1}–${si * 25 + 25}</div>
      </div>`;

    sectionQs.forEach((q, li) => {
      const card = createQuestionCard(q, si * 25 + li + 1);
      sectionDiv.appendChild(card);
    });

    main.appendChild(sectionDiv);
  });

  // Restore answered state
  restoreAnsweredState();
  filterQuizTab(activeQuizTab);
}

/* ── Create single question card ── */
function createQuestionCard(q, displayNum) {
  const card = document.createElement("div");
  card.className = "q-card";
  card.id = `card-${q.gi}`;

  const optionLabels = ["A", "B", "C", "D"];
  const optionsHTML = q.opts
    .map((opt, i) => {
      // Tipe 2 (Pinyin): gunakan colorPy, lainnya plain text
      const optText = q.si === 1 ? colorPy(opt) : opt;
      return `
      <button class="opt" id="opt-${q.gi}-${i}" 
              onclick="selectAns(${q.gi}, ${i}, ${q.ans})"
              data-correct="${i === q.ans}">
        <span class="opt-lbl">${optionLabels[i]}</span>
        <span>${optText}</span>
      </button>`;
    })
    .join("");

  card.innerHTML = `
    <div class="q-top">
      <span class="q-num">${displayNum}</span>
      ${renderQText(q)}
    </div>
    <div class="options">${optionsHTML}</div>
    <div class="fb" id="fb-${q.gi}"></div>`;

  return card;
}

/* ── Restore answered state ── */
function restoreAnsweredState() {
  Object.keys(answered).forEach((giStr) => {
    const gi = parseInt(giStr);
    const q = allQ[gi];
    if (!q) return;

    const card = document.getElementById(`card-${gi}`);
    if (!card) return;

    const isCorrect = answered[gi];
    card.classList.add(isCorrect ? "answered-correct" : "answered-wrong");

    // Update option buttons
    for (let i = 0; i < q.opts.length; i++) {
      const btn = document.getElementById(`opt-${gi}-${i}`);
      if (!btn) continue;

      btn.disabled = true;
      if (i === q.ans) {
        btn.classList.add(isCorrect ? "correct" : "show-correct");
      } else if (i === q.selectedIdx && !isCorrect) {
        btn.classList.add("wrong");
      }
    }

    // Update feedback
    const fb = document.getElementById(`fb-${gi}`);
    if (fb) {
      fb.className = `fb ${isCorrect ? "correct" : "wrong"}`;
      fb.textContent = isCorrect
        ? "✓ Benar!"
        : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][q.ans]}`;
    }
  });
}

/* ── Select Answer ── */
function selectAns(gi, selectedIdx, correctIdx) {
  if (answered[gi] !== undefined) return; // Already answered

  answered[gi] = selectedIdx === correctIdx;
  allQ[gi].selectedIdx = selectedIdx;

  if (answered[gi]) totalCorrect++;
  totalAnswered++;

  updateQuestionFeedback(gi, selectedIdx, correctIdx);
  updateLive();

  // Save state
  const saved = lsGet(LS_QUIZ_STATE);
  saved[currentQuizKey] = { allQ, answered };
  lsSet(LS_QUIZ_STATE, saved);
}

/* ── Update question feedback ── */
function updateQuestionFeedback(gi, selectedIdx, correctIdx) {
  const q = allQ[gi];

  // Disable all buttons
  for (let i = 0; i < q.opts.length; i++) {
    const btn = document.getElementById(`opt-${gi}-${i}`);
    if (btn) btn.disabled = true;
  }

  // Style selected answer
  const selectedBtn = document.getElementById(`opt-${gi}-${selectedIdx}`);
  if (selectedBtn) {
    selectedBtn.classList.add(answered[gi] ? "correct" : "wrong");
  }

  // Show correct answer if wrong
  if (!answered[gi]) {
    const correctBtn = document.getElementById(`opt-${gi}-${correctIdx}`);
    if (correctBtn) correctBtn.classList.add("show-correct");
  }

  // Update card & feedback
  const card = document.getElementById(`card-${gi}`);
  if (card)
    card.classList.add(answered[gi] ? "answered-correct" : "answered-wrong");

  const fb = document.getElementById(`fb-${gi}`);
  if (fb) {
    fb.className = `fb ${answered[gi] ? "correct" : "wrong"}`;
    fb.textContent = answered[gi]
      ? "✓ Benar!"
      : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][correctIdx]}`;
  }
}

/* ── Update Live Score ── */
function updateLive() {
  document.getElementById("live-score").textContent = totalCorrect;
  document.getElementById("ans-count").textContent = totalAnswered;
  document.getElementById("sticky-txt").textContent =
    `${totalAnswered} / 100 dijawab`;
  document.getElementById("prog").style.width =
    `${(totalAnswered / 100) * 100}%`;
}

/* ── Submit Quiz ── */
function submitQuiz() {
  const skip = 100 - totalAnswered;
  const warnBox = document.getElementById("warn-box");

  if (skip > 0) {
    warnBox.textContent = `⚠️ ${skip} soal belum dijawab — dihitung salah.`;
    warnBox.classList.add("show");
  }

  const pct = Math.round((totalCorrect / 100) * 100);

  // Update score display
  document.getElementById("r-score").textContent = `${totalCorrect} / 100`;
  document.getElementById("r-score").style.color =
    pct >= 80 ? "#4ade80" : pct >= 60 ? "var(--gold)" : "#f87171";

  document.getElementById("r-correct").textContent = totalCorrect;
  document.getElementById("r-wrong").textContent = 100 - totalCorrect - skip;
  document.getElementById("r-skip").textContent = skip;
  document.getElementById("r-pct").textContent = `${pct}%`;

  // Grade & message
  const grades = [
    {
      min: 90,
      grade: `⭐ Luar Biasa! ${currentQuizData.title.split("—")[0].trim()} dikuasai!`,
      msg: "Penguasaan hari ini sangat baik. Gas lanjut!",
    },
    {
      min: 80,
      grade: "✅ Bagus! Fondasi kuat.",
      msg: "Hampir sempurna! Review soal yang salah, lalu lanjut.",
    },
    {
      min: 70,
      grade: "📘 Cukup Baik — Perlu Sedikit Review",
      msg: "Sudah cukup! Review Pleco dulu lalu coba lagi. Target 80%+.",
    },
    {
      min: 60,
      grade: "⚠️ Perlu Review Lebih Banyak",
      msg: "Review modul dan Pleco 15 menit dulu. Coba lagi!",
    },
    {
      min: 0,
      grade: "🔄 Review Dulu Sebelum Lanjut",
      msg: "Kembali ke modul, review Pleco, lalu coba lagi. Pelan-pelan pasti bisa!",
    },
  ];

  const grade = grades.find((g) => pct >= g.min);
  document.getElementById("r-grade").textContent = grade.grade;
  document.getElementById("r-msg").textContent = grade.msg;

  // Show result panel
  const panel = document.getElementById("result-panel");
  panel.classList.add("show");
  panel.scrollIntoView({ behavior: "smooth", block: "center" });
  document.getElementById("prog").style.width = "100%";

  // Save score
  if (currentQuizKey) {
    saveScore(currentQuizKey, totalCorrect);
    updateQuizBadge(currentQuizKey, totalCorrect);
  }
}

/* ── Update Quiz Badge ── */
function updateQuizBadge(key, score) {
  const badge = document.getElementById(`qs-${key}`);
  if (badge) {
    badge.textContent = `${score}/100`;
    badge.className = `status ${score >= 80 ? "done" : "new"}`;
  }
}

/* ── Retry Quiz ── */
function confirmRetryQuiz() {
  document.getElementById("retry-confirm-desc").textContent =
    "Soal akan diacak ulang dan skor quiz ini akan direset.";
  document.getElementById("retry-confirm-btn").onclick = () => {
    closeRetryConfirm();
    retryQuiz();
  };
  document.getElementById("retry-confirm-modal").classList.add("active");
}

function closeRetryConfirm() {
  document.getElementById("retry-confirm-modal").classList.remove("active");
}

function retryQuiz() {
  document.getElementById("result-panel").classList.remove("show");
  document.getElementById("warn-box").classList.remove("show");

  if (currentQuizKey) {
    // Reset score
    delete quizScores[currentQuizKey];
    deleteScore("quiz", currentQuizKey);

    // Reset saved state
    const savedState = lsGet(LS_QUIZ_STATE);
    delete savedState[currentQuizKey];
    lsSet(LS_QUIZ_STATE, savedState);

    // Update UI
    const badge = document.getElementById(`qs-${currentQuizKey}`);
    if (badge) {
      badge.textContent = "Belum";
      badge.className = "status new";
    }

    updateDailyProgress();
    void renderActList();
  }

  buildQuiz();
  renderQuiz();
  updateLive();
  window.scrollTo(0, 0);
}

function closeQuiz() {
  backToLayer("layer-quiz");
}

/* ── Render Quiz List (layer) ── */
async function renderQuizList() {
  const grid = document.getElementById("quiz-list-grid");
  if (!grid) return;

  // Show loading
  grid.innerHTML = `
    <div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;">
      <span class="spinner"></span>Memuat...
    </div>`;

  try {
    if (!_quizSetsCache) {
      const { data, error } = await supa
        .from("quiz_sets")
        .select("key, title, sub, badge, hsk_level")
        .order("sort_order", { ascending: true });

      if (error || !data) {
        grid.innerHTML = `
          <div style="text-align:center;padding:40px;color:var(--dim);">
            Gagal memuat — cek koneksi
          </div>`;
        return;
      }
      _quizSetsCache = data;
    }

    // Render quiz cards
    grid.innerHTML = _quizSetsCache
      .map((s) => {
        const hsk = `hsk${s.hsk_level}`;
        const score = quizScores[s.key];
        const statusText = score !== undefined ? `${score}/100` : "Belum";
        const statusClass =
          score !== undefined ? (score >= 80 ? "done" : "new") : "new";

        return `
        <div class="item-card" data-hsk="${hsk}" onclick="startQuiz('${s.key}')">
          <div class="item-card-top">
            <span class="day-badge">${s.badge}</span>
            <span class="status ${statusClass}" id="qs-${s.key}">${statusText}</span>
          </div>
          <div class="item-title">${s.title}</div>
          <div class="item-desc">${s.sub}</div>
          <div class="item-meta">
            <span class="item-date">100 soal · 4 bagian</span>
            <button class="btn-open" onclick="event.stopPropagation();startQuiz('${s.key}')">
              Mulai →
            </button>
          </div>
        </div>`;
      })
      .join("");

    // Apply HSK filter if active
    const activePill = document.querySelector(
      "#hsk-filter-quiz .hsk-pill.active",
    );
    if (activePill) {
      const level = activePill.textContent
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
      filterHSK("quiz", level === "semua" ? "all" : level, activePill);
    }
  } catch (error) {
    console.error("Error rendering quiz list:", error);
    grid.innerHTML = `
      <div style="text-align:center;padding:40px;color:var(--dim);">
        Error: ${error.message}
      </div>`;
  }
}
