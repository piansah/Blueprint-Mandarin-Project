/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   QUIZ.JS — Quiz Engine (load, build, render, submit, retry)
   Urutan Tipe:
     Tipe 1 (A): Hanzi → Arti Indonesia
     Tipe 2 (B): Pinyin → Arti Indonesia   ❮❮ colorPy di sini
     Tipe 3 (C): Hanzi → Pilih Pinyin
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

/* ── Render teks soal sesuai tipe ── */
function renderQText(q) {
  switch (q.si) {
    case 0: // Hanzi ❯❯ Arti: Hanzi besar, warna default (putih)
      return `<div class="q-text q-hanzi"><span class="hz">${q.q}</span></div>`;
    case 1: // Pinyin ❯❯ Arti: Pinyin berwarna nada
      return `<div class="q-text q-pinyin">${colorPy(q.q)}</div>`;
    case 2: // Hanzi → Pilih Pinyin: Hanzi besar, warna default (putih)
      return `<div class="q-text q-hanzi"><span class="hz">${q.q}</span></div>`;
    case 3: // Kalimat rumpang: render ___ jadi blank visual
      return `<div class="q-text q-rumpang">${renderRumpang(q.q)}</div>`;
    default:
      return `<div class="q-text">${q.q}</div>`;
  }
}

/* ── Render kalimat rumpang: ganti ___ jadi <span class="blank">,
      wrap karakter CJK dengan <span class="hz"> ── */
function renderRumpang(text) {
  // 1. simpan blank dulu
  let out = text.replace(/_{2,}/g, "\x00BLANK\x00");
  // 2. wrap terjemahan dalam kurung () dengan .lat agar font-ui kecil
  out = out.replace(/\(([^)]+)\)/g, '<span class="lat">($1)</span>');
  // 3. wrap karakter CJK dengan .hz
  out = out.replace(
    /([\u4e00-\u9fff\u3400-\u4dbf\uff01-\uff5e\u3001-\u303f\u300c-\u300f]+)/g,
    '<span class="hz">$1</span>',
  );
  // 4. blank = garis saja, tanpa teks
  out = out.replace(/\x00BLANK\x00/g, '<span class="blank"> </span>');
  return out;
}

/* ── Load Quiz from Supabase ── */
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
    throw new Error(
      "Gagal load quiz meta " + key + ": " + metaRes.error.message,
    );
  if (questRes.error)
    throw new Error(
      "Gagal load quiz soal " + key + ": " + questRes.error.message,
    );

  const result = {
    title: metaRes.data.title,
    sub: metaRes.data.sub,
    A: [],
    B: [],
    C: [],
    D: [],
  };
  for (const row of questRes.data) {
    result[row.section].push({
      q: row.question,
      opts: row.options,
      ans: row.answer_index,
    });
  }
  _quizCache[key] = result;
  return result;
}

/* ── Start Quiz ── */
async function startQuiz(key) {
  currentQuizKey = key;
  closeLayer("layer-quiz", true);
  showScreen("quiz-screen");
  // LS_ACTIVE_QUIZ di-set oleh selectAns() saat jawaban pertama masuk —
  // bukan di startQuiz — supaya refresh tanpa menjawab tidak restore ke quiz screen.

  // Reset result panel & warn setiap kali quiz dibuka — biar tidak ghost dari sesi lama
  document.getElementById("result-panel").classList.remove("show");
  document.getElementById("warn-box").classList.remove("show");
  document.getElementById("prog").style.width = "0%";

  document.getElementById("quiz-title").textContent = "Memuat soal...";
  document.getElementById("quiz-sub").textContent = "";
  window.scrollTo(0, 0);

  try {
    currentQuizData = await loadQuizFromDB(key);
  } catch (err) {
    showToast("Gagal memuat soal. Periksa koneksi kamu.", "err");
    localStorage.removeItem(LS_ACTIVE_QUIZ);
    backToDash();
    return;
  }

  // LS_ACTIVE_QUIZ tidak di-set di sini — akan di-set oleh selectAns() saat
  // jawaban pertama masuk. Ini mencegah restore quiz saat user hanya membuka
  // quiz lalu langsung refresh/back tanpa menjawab apapun.

  document.getElementById("quiz-title").textContent = currentQuizData.title;
  document.getElementById("quiz-sub").textContent = currentQuizData.sub;
  document.getElementById("r-title").textContent =
    "Hasil " + currentQuizData.title.split("—")[0].trim();

  // Prefetch quiz berikutnya di background — user yang buka quiz ini
  // kemungkinan besar akan lanjut ke quiz berikutnya setelah selesai
  if (_quizSetsCache) {
    const idx = _quizSetsCache.findIndex((s) => s.key === key);
    const nextKey =
      idx >= 0 && idx + 1 < _quizSetsCache.length
        ? _quizSetsCache[idx + 1].key
        : null;
    if (nextKey && !_quizCache[nextKey]) {
      loadQuizFromDB(nextKey).catch(() => {}); // fire-and-forget
    }
  }

  const saved = lsGet(LS_QUIZ_STATE);
  const savedState = saved[key];
  const isValidSave =
    savedState && savedState.allQ && savedState.allQ.length === 100;

  if (isValidSave) {
    // Restore dari localStorage (device sama)
    allQ = savedState.allQ;
    answered = savedState.answered || {};
    totalCorrect = Object.values(answered).filter((v) => v === true).length;
    totalAnswered = Object.keys(answered).length;
    renderQuiz();
    updateLive();
    if (savedState.submitted) {
      submitQuiz(true);
    }
  } else if (currentUser && quizMeta[key]?.allQ?.length === 100) {
    // Restore dari Supabase (device lain — localStorage kosong tapi sudah submit di device lain)
    const remote = quizMeta[key];
    allQ = remote.allQ;
    answered = remote.answered || {};
    totalCorrect = Object.values(answered).filter((v) => v === true).length;
    totalAnswered = Object.keys(answered).length;
    // Simpan ke localStorage supaya refresh berikutnya tidak perlu fetch lagi
    const ls = lsGet(LS_QUIZ_STATE);
    ls[key] = { allQ, answered, submitted: true };
    lsSet(LS_QUIZ_STATE, ls);
    // Restore dari Supabase: submitted=true ❯❯ tidak perlu set LS_ACTIVE_QUIZ
    renderQuiz();
    updateLive();
    submitQuiz(true);
  } else {
    buildQuiz();
    renderQuiz();
    updateLive();
  }
}

/* ── Filter Quiz Tab ── */
function filterQuizTab(tab, doScroll) {
  activeQuizTab = tab;
  ["all", 0, 1, 2, 3].forEach((t) => {
    const el = document.getElementById("qtab-" + t);
    if (el) el.classList.toggle("active", t === tab);
  });
  const sections = document.querySelectorAll("#quiz-main .section");
  const labels = ["1", "2", "3", "4"];
  sections.forEach((sec, idx) => {
    const visible = tab === "all" || tab === idx;
    sec.style.display = visible ? "" : "none";
    if (visible) {
      const secNum = sec.querySelector(".sec-num");
      if (secNum) secNum.textContent = labels[idx];
      const secCnt = sec.querySelector(".sec-cnt");
      if (secCnt)
        secCnt.textContent =
          tab === "all" ? `${idx * 25 + 1}–${idx * 25 + 25}` : `1–25`;
      sec.querySelectorAll(".q-card").forEach((card, ci) => {
        const qNum = card.querySelector(".q-num");
        if (qNum) qNum.textContent = tab === "all" ? idx * 25 + ci + 1 : ci + 1;
      });
    }
  });
  if (doScroll) window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ── Build Quiz ── */
function buildQuiz() {
  allQ = [];
  let gi = 0;
  const secs = [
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
      sub: "Hanzi → Pilih Pinyin yang tepat",
      raw: currentQuizData.C,
    },
    {
      label: "4",
      title: "Lengkapi Kalimat Rumpang",
      sub: "Pilih kata yang tepat untuk melengkapi",
      raw: currentQuizData.D,
    },
  ];
  secs.forEach((sec, si) => {
    const shuffled = [...shuffle(sec.raw.slice(0, 20)), ...sec.raw.slice(20)];
    shuffled.forEach((q) => {
      const idx = [0, 1, 2, 3].slice(0, q.opts.length);
      const si2 = shuffle(idx);
      allQ.push({
        si,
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
    const sq = allQ.filter((q) => q.si === si);
    if (!sq.length) return;

    const secDiv = document.createElement("div");
    secDiv.className = "section";
    const start = si * 25 + 1,
      end = si * 25 + 25;
    secDiv.innerHTML = `
      <div class="sec-hd">
        <div class="sec-num">${lbl}</div>
        <div>
          <div class="sec-title-txt">${sq[0].title}</div>
          <div class="sec-sub-txt">${sq[0].sub}</div>
        </div>
        <div class="sec-cnt">Soal ${start}–${end}</div>
      </div>`;

    sq.forEach((q, li) => {
      const card = document.createElement("div");
      card.className = "q-card";
      card.id = `card-${q.gi}`;

      const opts = q.opts
        .map((o, i) => {
          const labs = ["A", "B", "C", "D"];
          const optLabel = q.si === 2 ? colorPy(o) : o;
          // si=3 (rumpang): opsi berisi hanzi → tambah class opt-hz
          const optClass = q.si === 3 ? "opt opt-hz" : "opt";
          return `<button class="${optClass}" id="opt-${q.gi}-${i}" onclick="selectAns(${q.gi},${i},${q.ans})" data-c="${i === q.ans}"><span class="opt-lbl">${labs[i]}</span><span>${optLabel}</span></button>`;
        })
        .join("");

      card.innerHTML = `<div class="q-top"><span class="q-num">${si * 25 + li + 1}</span>${renderQText(q)}</div><div class="options">${opts}</div><div class="fb" id="fb-${q.gi}"></div>`;

      secDiv.appendChild(card);
    });

    main.appendChild(secDiv);
  });

  // Restore state untuk soal yang sudah dijawab
  Object.keys(answered).forEach((gi) => {
    gi = parseInt(gi);
    const q = allQ[gi];
    if (!q) return;
    const card = document.getElementById("card-" + gi);
    if (!card) return;
    card.classList.add(answered[gi] ? "answered-correct" : "answered-wrong");
    for (let i = 0; i < q.opts.length; i++) {
      const b = document.getElementById(`opt-${gi}-${i}`);
      if (b) {
        b.disabled = true;
        if (i === q.ans)
          b.classList.add(answered[gi] ? "correct" : "show-correct");
        else if (i === q.selectedIdx && !answered[gi]) b.classList.add("wrong");
      }
    }
    const fb = document.getElementById("fb-" + gi);
    if (fb) {
      fb.className = "fb " + (answered[gi] ? "correct" : "wrong");
      fb.textContent = answered[gi]
        ? "✓ Benar!"
        : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][q.ans]}`;
    }
  });

  filterQuizTab(activeQuizTab);
}

/* ── Select Answer ── */
function selectAns(gi, sel, cor) {
  if (answered[gi] !== undefined) return;
  answered[gi] = sel === cor;
  allQ[gi].selectedIdx = sel;
  if (answered[gi]) totalCorrect++;
  totalAnswered++;

  for (let i = 0; i < allQ[gi].opts.length; i++) {
    const b = document.getElementById(`opt-${gi}-${i}`);
    if (b) b.disabled = true;
  }
  const sb = document.getElementById(`opt-${gi}-${sel}`);
  if (sb) sb.classList.add(answered[gi] ? "correct" : "wrong");
  if (!answered[gi]) {
    const cb = document.getElementById(`opt-${gi}-${cor}`);
    if (cb) cb.classList.add("show-correct");
  }
  const card = document.getElementById(`card-${gi}`);
  if (card)
    card.classList.add(answered[gi] ? "answered-correct" : "answered-wrong");
  const fb = document.getElementById(`fb-${gi}`);
  if (fb) {
    fb.className = "fb " + (answered[gi] ? "correct" : "wrong");
    fb.textContent = answered[gi]
      ? "✓ Benar!"
      : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][cor]}`;
  }

  updateLive();

  const saved = lsGet(LS_QUIZ_STATE);
  saved[currentQuizKey] = { allQ, answered, submitted: false };
  lsSet(LS_QUIZ_STATE, saved);
  // Set active key saat pertama kali menjawab — bukan saat startQuiz —
  // supaya restore hanya terjadi kalau user memang sedang mengerjakan
  if (currentQuizKey) lsSet(LS_ACTIVE_QUIZ, currentQuizKey);
}

/* ── Update Live Score ── */
function updateLive() {
  document.getElementById("live-score").textContent = totalCorrect;
  document.getElementById("ans-count").textContent = totalAnswered;
  document.getElementById("sticky-txt").textContent =
    `${totalAnswered} / 100 dijawab`;
  document.getElementById("prog").style.width =
    (totalAnswered / 100) * 100 + "%";
}

/* ── Submit Quiz ── */

// silent=true ❯❯ dipanggil saat restore (tanpa smooth scroll)
function submitQuiz(silent = false) {
  const skip = 100 - totalAnswered;
  const warn = document.getElementById("warn-box");
  if (skip > 0) {
    warn.textContent = `⚠️ ${skip} soal belum dijawab — dihitung salah.`;
    warn.classList.add("show");
  } else {
    warn.classList.remove("show");
  }

  const pct = Math.round((totalCorrect / 100) * 100);
  const rs = document.getElementById("r-score");
  rs.textContent = `${totalCorrect} / 100`;
  rs.style.color =
    pct >= 80 ? "#4ade80" : pct >= 60 ? "var(--gold)" : "#f87171";

  document.getElementById("r-correct").textContent = totalCorrect;
  document.getElementById("r-wrong").textContent = 100 - totalCorrect - skip;
  document.getElementById("r-skip").textContent = skip;
  document.getElementById("r-pct").textContent = pct + "%";

  let grade, msg;
  if (pct >= 90) {
    grade = `⭐ Luar Biasa! ${currentQuizData.title.split("—")[0].trim()} dikuasai!`;
    msg = "Penguasaan hari ini sangat baik. Gas lanjut!";
  } else if (pct >= 80) {
    grade = "✅ Bagus! Fondasi kuat.";
    msg = "Hampir sempurna! Review soal yang salah, lalu lanjut.";
  } else if (pct >= 70) {
    grade = "📘 Cukup Baik — Perlu Sedikit Review";
    msg = "Sudah cukup! Review Pleco dulu lalu coba lagi. Target 80%+.";
  } else if (pct >= 60) {
    grade = "⚠️ Perlu Review Lebih Banyak";
    msg = "Review modul dan Pleco 15 menit dulu. Coba lagi!";
  } else {
    grade = "🔄 Review Dulu Sebelum Lanjut";
    msg =
      "Kembali ke modul, review Pleco, lalu coba lagi. Pelan-pelan pasti bisa!";
  }

  document.getElementById("r-grade").textContent = grade;
  document.getElementById("r-msg").textContent = msg;

  const panel = document.getElementById("result-panel");
  panel.classList.add("show");
  document.getElementById("prog").style.width = "100%";

  if (!silent) {
    panel.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  // Simpan score & flag submitted ke localStorage
  if (currentQuizKey) {
    // Hanya saveScore saat bukan restore (silent=false), hindari double-save & side-effect
    if (!silent) {
      saveScore(currentQuizKey, totalCorrect, { allQ, answered });

      const savedSt = lsGet(LS_QUIZ_STATE);
      if (savedSt[currentQuizKey]) {
        savedSt[currentQuizKey].submitted = true;
        lsSet(LS_QUIZ_STATE, savedSt);
      }

      const xp = pct >= 80 ? 36 : pct >= 60 ? 18 : 9;
      showXPToast(xp, "Quiz selesai");
      // Quiz selesai ❯❯ hapus restore key supaya refresh berikutnya ke dash
      localStorage.removeItem(LS_ACTIVE_QUIZ);
    }
  }

  const badge = document.getElementById("qs-" + currentQuizKey);
  if (badge) {
    badge.textContent = totalCorrect + "/100";
    badge.className = "status " + (totalCorrect >= 80 ? "done" : "new");
  }
}

/* ── Confirm Retry ── */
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

/* ── Retry Quiz ── */
function retryQuiz() {
  document.getElementById("result-panel").classList.remove("show");
  document.getElementById("warn-box").classList.remove("show");
  if (currentQuizKey) {
    delete quizScores[currentQuizKey];
    deleteScore("quiz", currentQuizKey);
    const savedState = lsGet(LS_QUIZ_STATE);
    delete savedState[currentQuizKey]; // termasuk flag submitted
    lsSet(LS_QUIZ_STATE, savedState);
    const badge = document.getElementById("qs-" + currentQuizKey);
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
  // TIDAK set LS_ACTIVE_QUIZ di sini — retryQuiz bukan "sedang mengerjakan baru",
  // soal baru akan di-set oleh selectAns() saat jawaban pertama masuk.
  // Ini mencegah restore paksa ke quiz screen saat refresh dari dashboard.
  window.scrollTo(0, 0);
}

function closeQuiz() {
  localStorage.removeItem(LS_ACTIVE_QUIZ);
  backToLayer("layer-quiz");
}

let _quizListFetchPromise = null; // dedupe: cegah double-fetch

/* ── Locked quiz toast — baca judul dari data-prev-title, zero string injection ── */
function _quizLockedToast(el) {
  const title = el.closest("[data-prev-title]")?.dataset.prevTitle || "";
  showToast(`Selesaikan “${title}” dulu!`, "warn");
}

/* ── Helper: render quiz cards ke grid (tanpa fetch) ── */
function _renderQuizGrid() {
  const grid = document.getElementById("quiz-list-grid");
  if (!grid || !_quizSetsCache) return;
  grid.innerHTML = _quizSetsCache
    .map((s, i) => {
      const hsk = `hsk${s.hsk_level}`;
      const scoreVal = quizScores[s.key];
      const prevKey = i > 0 ? _quizSetsCache[i - 1].key : null;
      const isLocked = i > 0 && !(quizScores[prevKey] >= 80);
      const statusTxt = scoreVal !== undefined ? `${scoreVal}/100` : "Belum";
      const statusCls =
        scoreVal !== undefined ? (scoreVal >= 80 ? "done" : "new") : "new";
      const lockIcon = isLocked
        ? `<span class="item-card-lock-icon">🔒</span>`
        : "";
      const prevTitle = i > 0 ? _quizSetsCache[i - 1].title : "";
      const safePrevTitle = prevTitle.replace(/"/g, "&quot;");
      return `<div class="item-card${isLocked ? " locked" : ""}" data-hsk="${hsk}" data-prev-title="${safePrevTitle}" onclick="${isLocked ? "_quizLockedToast(this)" : `startQuiz('${s.key}')`}">
      <div class="item-card-top"><span class="day-badge">${s.badge}</span><span class="status ${statusCls}" id="qs-${s.key}">${statusTxt}</span></div>
      <div class="item-title">${s.title}</div><div class="item-desc">${s.sub}</div>
      <div class="item-meta"><span class="item-date">100 soal · 4 bagian</span><button class="btn-open" onclick="event.stopPropagation();${isLocked ? "_quizLockedToast(this)" : `startQuiz('${s.key}')`}">${isLocked ? "🔒" : "Mulai"}</button></div>
    </div>`;
    })
    .join("");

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
}

/* ── Render Quiz List (layer) ── */
async function renderQuizList() {
  const grid = document.getElementById("quiz-list-grid");
  if (!grid) return;

  // Step 1: Fetch sets data jika belum ada — dedupe supaya tidak double-fetch.
  // FIX Bug 2: _quizListFetchPromise di-reset setelah resolve sukses (bukan hanya
  // di error path) supaya layer yang ditutup-buka ulang tidak stuck di promise lama.
  if (!_quizSetsCache) {
    if (!_quizListFetchPromise) {
      grid.innerHTML =
        '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
      _quizListFetchPromise = supa
        .from("quiz_sets")
        .select("key, title, sub, badge, hsk_level")
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (error || !data) {
            _quizListFetchPromise = null; // reset supaya bisa retry
            throw error;
          }
          _quizSetsCache = data;
          _quizListFetchPromise = null; // reset setelah sukses
        });
    }
    // Tunggu fetch selesai (semua pemanggil concurrent nunggu promise yang sama)
    try {
      await _quizListFetchPromise;
    } catch {
      // Hanya tampilkan error kalau cache masih kosong — bisa saja loadScores()
      // sudah mengisi _quizSetsCache lebih cepat saat kita menunggu di sini
      if (!_quizSetsCache) {
        grid.innerHTML =
          '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat — cek koneksi</div>';
        return;
      }
    }
  }

  // Step 2: Render langsung — cache sudah pasti terisi di sini
  _renderQuizGrid();

  // Step 3: Jika user login dan scores belum ready, patch grid setelah scores datang
  // Pasang hanya satu kali dengan flag
  if (currentUser && !_scoresHaveLoaded && !_quizScoresPatchScheduled) {
    _quizScoresPatchScheduled = true;
    scoresLoaded.then(() => {
      _quizScoresPatchScheduled = false;
      _renderQuizGrid();
      // Prefetch quiz berikutnya setelah scores siap
      _prefetchNextQuiz();
    });
  } else if (_scoresHaveLoaded) {
    // Scores sudah ada — langsung prefetch
    _prefetchNextQuiz();
  }
}
let _quizScoresPatchScheduled = false;
