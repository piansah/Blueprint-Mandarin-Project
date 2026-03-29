/* ============================================================
   GRAMMAR.JS — Pola Kalimat Engine (FIX SCROLL + OPENING)
   ============================================================ */

let grammarPatterns = [];
let currentGramPattern = null;
let gramQuestions = [];
let gramIdx = 0;
let gramAnswer = [];
let gramChipUsed = [];
let gramCorrect = 0;
let gramWrong = 0;
let gramChecked = false;
let gramStates = [];
let _gramSetsCache = null;
let _gramTotalCount = null; // cache total count dari DB
const gramScores = {};

const LS_GRAM_STATE = "hsk_gram_state";

/* ── Simpan seluruh sesi ke localStorage ── */
function _gramSaveLs() {
  if (!currentGramPattern) return;
  const key = currentGramPattern.slug;
  const saved = lsGet(LS_GRAM_STATE);
  saved[key] = {
    gramQuestions,
    gramStates,
    gramIdx,
    gramCorrect,
    gramWrong,
  };
  lsSet(LS_GRAM_STATE, saved);
}

/* ── Simpan state soal saat ini ── */
function _gramSaveState(idx) {
  gramStates[idx] = {
    answer: JSON.parse(JSON.stringify(gramAnswer)),
    used: [...gramChipUsed],
    checked: gramChecked,
    words: _gramGetCurrentWords(),
  };
}

/* ── Ambil kata dari word bank ── */
function _gramGetCurrentWords() {
  const bank = document.getElementById("gram-word-bank");
  if (!bank) return [];
  return [...bank.querySelectorAll(".gram-chip")].map((c) => ({
    word: c.dataset.word,
    pinyin: c.dataset.pinyin || "",
  }));
}

/* ── Restore state soal ── */
function _gramRestoreState(idx) {
  const s = gramStates[idx];
  if (!s) return false;
  gramAnswer = JSON.parse(JSON.stringify(s.answer));
  gramChipUsed = [...s.used];
  gramChecked = s.checked;
  return true;
}

/* ── Load Grammar Scores (internal — dipanggil via loadScores() di dashboard.js) ── */
async function loadGrammarScores() {
  if (!currentUser) return;
  const { data, error } = await supa
    .from("user_scores")
    .select("key, score")
    .eq("user_id", currentUser.id)
    .eq("type", "grammar");
  if (error) {
    console.error("loadGrammarScores:", error);
    return;
  }
  // Clear AFTER data is ready, not before — prevents flash of empty progress
  Object.keys(gramScores).forEach((k) => delete gramScores[k]);
  data.forEach((r) => {
    gramScores[r.key] = r.score;
  });
  updateGrammarDashboard();
  if (_gramSetsCache) renderGrammarList();
}

/* ── Render Grammar List ── */
async function renderGrammarList() {
  const grid = document.getElementById("grammar-list-grid");
  if (!grid) return;

  if (!_gramSetsCache) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
    const { data, error } = await supa
      .from("grammar_patterns")
      .select(
        "id, title, slug, hsk_level, theory_text, sub_title, badge, sort_order",
      )
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });
    if (error) {
      grid.innerHTML = `<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat: ${error.message}</div>`;
      return;
    }
    // Fetch question counts per pattern
    const { data: qCounts } = await supa
      .from("grammar_questions")
      .select("pattern_id");
    const countMap = {};
    if (qCounts)
      qCounts.forEach((r) => {
        countMap[r.pattern_id] = (countMap[r.pattern_id] || 0) + 1;
      });
    _gramSetsCache = (data || []).map((p) => ({
      ...p,
      question_count: countMap[p.id] || 0,
    }));
  }

  grid.innerHTML = _gramSetsCache
    .map((p) => {
      const hsk = `hsk${p.hsk_level}`;
      const score = gramScores[p.slug];
      const qCount = p.question_count || "?";
      const scoreHtml =
        score !== undefined
          ? `<span class="status done">${score}%</span>`
          : `<span class="status new">Belum</span>`;
      return `<div class="item-card" data-hsk="${hsk}" onclick="startGrammar(${p.id}, '${p.slug}')">
        <div class="item-card-top">
          <span class="day-badge">${p.badge || "HSK " + p.hsk_level}</span>
          ${scoreHtml}
        </div>
        <div class="item-title">${p.title}</div>
        <div class="item-desc">${p.sub_title || ""}</div>
        <div class="item-meta">
          <span class="item-date">${qCount} soal susun kata</span>
          <button class="btn-open" onclick="event.stopPropagation();startGrammar(${p.id}, '${p.slug}')">Mulai →</button>
        </div>
      </div>`;
    })
    .join("");

  const activePill = document.querySelector(
    "#hsk-filter-grammar .hsk-pill.active",
  );
  if (activePill) {
    const txt = activePill.textContent.trim().toLowerCase().replace(/\s+/g, "");
    filterHSK("grammar", txt === "semua" ? "all" : txt, activePill);
  }
}

/* ── Start Grammar Session (FIXED OPENING + SCROLL) ── */
async function startGrammar(patternId, slug) {
  // 1. Close layer SAFE
  try {
    closeLayer("layer-grammar", true);
  } catch (e) {
    // Fallback manual close
    const layer =
      document.querySelector(".layer.active[data-layer='grammar']") ||
      document.getElementById("layer-grammar");
    if (layer) layer.classList.remove("active");
  }

  // 2. Scroll ke atas
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });

  // 3. Switch screen
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  const grammarScreen = document.getElementById("grammar-screen");
  if (grammarScreen) grammarScreen.classList.add("active");

  _navStack = [{ type: "screen", id: "grammar-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  // 4. Reset state
  gramIdx = 0;
  gramCorrect = 0;
  gramWrong = 0;
  gramChecked = false;
  gramStates = [];

  // 5. Setup UI loading
  const soalWrap = document.getElementById("gram-soal-wrap");
  const doneEl = document.getElementById("gram-done");
  const progFill = document.getElementById("gram-prog-fill");

  if (soalWrap) soalWrap.style.display = "none";
  if (doneEl) doneEl.classList.remove("show");
  if (progFill) progFill.style.width = "0%";

  document.getElementById("gram-title").textContent = "Memuat...";
  document.getElementById("gram-sub").textContent = "";

  // 6. Load data
  try {
    const [patternRes, questionsRes] = await Promise.all([
      supa.from("grammar_patterns").select("*").eq("id", patternId).single(),
      supa
        .from("grammar_questions")
        .select("*")
        .eq("pattern_id", patternId)
        .order("sort_order", { ascending: true }),
    ]);

    if (patternRes.error || questionsRes.error) {
      alert("Gagal memuat data pola kalimat.");
      closeGrammar();
      return;
    }

    currentGramPattern = patternRes.data;
    gramQuestions = questionsRes.data;

    document.getElementById("gram-title").textContent =
      currentGramPattern.title;
    document.getElementById("gram-sub").textContent =
      `${gramQuestions.length} soal susun kata`;

    // Cek localStorage — restore jika ada sesi yang tersimpan
    const _lsSaved = lsGet(LS_GRAM_STATE);
    const _lsState = _lsSaved[slug];
    const _isValidSave =
      _lsState &&
      _lsState.gramQuestions &&
      _lsState.gramQuestions.length === gramQuestions.length;

    if (_isValidSave) {
      gramQuestions = _lsState.gramQuestions;
      gramStates = _lsState.gramStates || [];
      gramIdx = _lsState.gramIdx || 0;
      gramCorrect = _lsState.gramCorrect || 0;
      gramWrong = _lsState.gramWrong || 0;
    }

    renderGramTheory();
    if (soalWrap) soalWrap.style.display = "";
    renderGramSoal();
  } catch (error) {
    console.error("startGrammar error:", error);
    alert("Error loading grammar data");
    closeGrammar();
  }

  // 7. Final scroll
  setTimeout(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, 150);
}

/* ── Render Theory Card ── */
function renderGramTheory() {
  const p = currentGramPattern;
  if (!p) return;

  document.getElementById("gram-theory-title").textContent = p.title;
  document.getElementById("gram-theory-body").textContent = p.theory_text || "";

  const exList = document.getElementById("gram-ex-list");
  const examples = p.example_json || [];
  exList.innerHTML = examples
    .map(
      (ex, i) => `
      <div class="gram-ex-item">
        <div class="gram-ex-hz">${ex.hz}</div>
        <div class="gram-ex-py">${colorPy(ex.py)}</div>
        <div class="gram-ex-id">${ex.id}</div>
      </div>
      ${i < examples.length - 1 ? '<div style="height:1px;background:var(--bdr);margin:2px 0;"></div>' : ""}
    `,
    )
    .join("");

  const exEl = document.getElementById("gram-theory-ex");
  const toggleEl = document.getElementById("gram-theory-toggle");
  if (exEl) exEl.classList.remove("open");
  if (toggleEl) toggleEl.textContent = "Lihat contoh ▾";
}

/* ── Toggle Theory Examples ── */
function toggleGramTheory() {
  const exEl = document.getElementById("gram-theory-ex");
  const toggleEl = document.getElementById("gram-theory-toggle");
  if (!exEl || !toggleEl) return;

  const isOpen = exEl.classList.toggle("open");
  toggleEl.textContent = isOpen ? "Sembunyikan ▴" : "Lihat contoh ▾";
}

/* ── Render Current Soal ── */
function renderGramSoal(restoredWords) {
  if (gramIdx >= gramQuestions.length) {
    showGramDone();
    return;
  }

  const q = gramQuestions[gramIdx];
  const total = gramQuestions.length;

  const pinyin = q.pinyin_word || [];
  // Jika belum ada shuffled words tersimpan di question, buat dan simpan sekarang
  if (!q._shuffledWords) {
    q._shuffledWords = shuffle(
      q.words.map((w, i) => ({ word: w, pinyin: pinyin[i] || "" })),
    );
  }
  const rawWords = restoredWords || q._shuffledWords;

  if (!restoredWords) {
    gramAnswer = [];
    gramChipUsed = new Array(rawWords.length).fill(false);
    gramChecked = false;
    _gramSaveLs(); // simpan urutan kata yang sudah di-shuffle
  }

  const progress = (gramIdx / total) * 100;
  document.getElementById("gram-prog-fill").style.width = progress + "%";
  document.getElementById("gram-score-n").textContent = gramCorrect;
  document.getElementById("gram-score-l").textContent = `${gramIdx}`;
  document.getElementById("gram-counter-num").textContent =
    `${gramIdx + 1} / ${total}`;
  document.getElementById("gram-soal-label").textContent =
    `Soal ${gramIdx + 1} dari ${total} — susun kata`;
  document.getElementById("gram-soal-target").textContent = q.translation;

  // Render result banner
  const resultEl = document.getElementById("gram-result");
  if (gramChecked) {
    const userArr = gramAnswer.map((a) => a.word);
    const isCorrect = _gramIsCorrect(userArr, q.correct_order, q.alt_orders);
    resultEl.className = isCorrect
      ? "gram-result correct"
      : "gram-result wrong";
    resultEl.textContent = isCorrect
      ? `✓ Benar! ${q.correct_order.join("")} — ${q.translation}`
      : `✗ Belum tepat. Urutan benar: ${q.correct_order.join("")}`;
  } else {
    resultEl.className = "gram-result";
    resultEl.textContent = "";
  }

  // Update buttons
  const checkBtn = document.getElementById("gram-btn-check");
  const nextBtn = document.getElementById("gram-btn-next");
  const prevBtn = document.getElementById("gram-btn-prev");

  if (gramChecked) {
    if (checkBtn) checkBtn.style.display = "none";
    if (nextBtn) {
      nextBtn.style.display = "";
      nextBtn.textContent = gramIdx >= total - 1 ? "Lihat Hasil" : "Lanjut →";
    }
  } else {
    if (checkBtn) {
      checkBtn.style.display = "";
      checkBtn.disabled = false;
    }
    if (nextBtn) nextBtn.style.display = "none";
  }

  if (prevBtn) prevBtn.disabled = gramIdx === 0;

  renderGramAnswerZone();
  renderGramWordBank(rawWords);
}

/* ── Render Answer Zone ── */
function renderGramAnswerZone() {
  const zone = document.getElementById("gram-answer-zone");
  if (!zone) return;

  if (gramAnswer.length === 0) {
    zone.classList.remove("has-words");
    zone.innerHTML =
      '<span class="gram-answer-placeholder">Ketuk kata di bawah untuk menyusun...</span>';
    return;
  }

  zone.classList.add("has-words");
  zone.innerHTML = gramAnswer
    .map(
      (a, i) => `<div class="gram-chip answer" onclick="gramRemoveWord(${i})">
      <span class="gram-chip-hanzi">${a.word}</span>
      <span class="gram-chip-pinyin">${a.pinyin || ""}</span>
    </div>`,
    )
    .join("");
}

/* ── Render Word Bank ── */
function renderGramWordBank(words) {
  const bank = document.getElementById("gram-word-bank");
  if (!bank) return;

  bank.innerHTML = words
    .map(
      (w, i) => `<div class="gram-chip${gramChipUsed[i] ? " used" : ""}"
      data-idx="${i}"
      data-word="${w.word.replace(/"/g, "&quot;")}"
      data-pinyin="${(w.pinyin || "").replace(/"/g, "&quot;")}"
      onclick="gramAddWord(${i}, '${w.word.replace(/'/g, "\\'")}', '${(w.pinyin || "").replace(/'/g, "\\'")}', this)">
      <span class="gram-chip-hanzi">${w.word}</span>
      <span class="gram-chip-pinyin">${w.pinyin || ""}</span>
    </div>`,
    )
    .join("");
}

/* ── Add Word to Answer ── */
function gramAddWord(idx, word, pinyin, el) {
  if (gramChipUsed[idx] || gramChecked) return;
  gramChipUsed[idx] = true;
  gramAnswer.push({ idx, word, pinyin: pinyin || "" });
  el.classList.add("used");
  renderGramAnswerZone();

  const resultEl = document.getElementById("gram-result");
  if (resultEl) {
    resultEl.className = "gram-result";
    resultEl.textContent = "";
  }

  const nextBtn = document.getElementById("gram-btn-next");
  const checkBtn = document.getElementById("gram-btn-check");
  if (nextBtn) nextBtn.style.display = "none";
  if (checkBtn) {
    checkBtn.style.display = "";
    checkBtn.disabled = false;
  }
}

/* ── Remove Word from Answer ── */
function gramRemoveWord(ansIdx) {
  if (gramChecked) return;
  const item = gramAnswer[ansIdx];
  gramChipUsed[item.idx] = false;
  gramAnswer.splice(ansIdx, 1);

  const bank = document.getElementById("gram-word-bank");
  if (bank) {
    bank.querySelectorAll(".gram-chip").forEach((chip) => {
      if (parseInt(chip.dataset.idx) === item.idx)
        chip.classList.remove("used");
    });
  }

  renderGramAnswerZone();
  const resultEl = document.getElementById("gram-result");
  if (resultEl) {
    resultEl.className = "gram-result";
    resultEl.textContent = "";
  }

  const nextBtn = document.getElementById("gram-btn-next");
  if (nextBtn) nextBtn.style.display = "none";
}

/* ── Check Answer ── */
function gramCheck() {
  const q = gramQuestions[gramIdx];
  const total = gramQuestions.length;
  if (gramAnswer.length < q.correct_order.length) return;

  gramChecked = true;
  const checkBtn = document.getElementById("gram-btn-check");
  if (checkBtn) checkBtn.style.display = "none";

  const userArr = gramAnswer.map((a) => a.word);
  const isCorrect = _gramIsCorrect(userArr, q.correct_order, q.alt_orders);
  const resultEl = document.getElementById("gram-result");

  if (isCorrect) {
    gramCorrect++;
    if (resultEl) {
      resultEl.className = "gram-result correct";
      resultEl.textContent = `✓ Benar! ${q.correct_order.join("")} — ${q.translation}`;
    }
  } else {
    gramWrong++;
    if (resultEl) {
      resultEl.className = "gram-result wrong";
      resultEl.textContent = `✗ Belum tepat. Urutan benar: ${q.correct_order.join("")}`;
    }
  }

  document.getElementById("gram-score-n").textContent = gramCorrect;
  document.getElementById("gram-score-l").textContent = `${gramIdx + 1}`;

  const isLast = gramIdx >= total - 1;
  const nextBtn = document.getElementById("gram-btn-next");
  if (nextBtn) {
    nextBtn.style.display = "";
    nextBtn.textContent = isLast ? "Lihat Hasil" : "Lanjut →";
  }

  _gramSaveState(gramIdx);
  _gramSaveLs();
}

/* ── Validate Answer ── */
function _gramIsCorrect(userArr, correctOrder, altOrders) {
  const userStr = JSON.stringify(userArr);
  if (userStr === JSON.stringify(correctOrder)) return true;
  if (altOrders && altOrders.length > 0) {
    return altOrders.some((alt) => userStr === JSON.stringify(alt));
  }
  return false;
}

/* ── Prev Soal ── */
function gramPrev() {
  if (gramIdx <= 0) return;
  _gramSaveState(gramIdx);
  gramIdx--;
  _gramSaveLs();
  const s = gramStates[gramIdx];
  if (s) {
    _gramRestoreState(gramIdx);
    renderGramSoal(s.words);
  } else {
    renderGramSoal();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ── Next Soal ── */
function gramNext() {
  _gramSaveState(gramIdx);
  gramIdx++;
  _gramSaveLs();
  if (gramIdx >= gramQuestions.length) {
    showGramDone();
  } else {
    const s = gramStates[gramIdx];
    if (s) {
      _gramRestoreState(gramIdx);
      renderGramSoal(s.words);
    } else {
      renderGramSoal();
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
}

/* ── Show Done Screen ── */
async function showGramDone() {
  document.getElementById("gram-soal-wrap").style.display = "none";
  document.getElementById("gram-done").classList.add("show");
  document.getElementById("gram-prog-fill").style.width = "100%";

  const total = gramQuestions.length;
  const skipped = total - gramCorrect - gramWrong;
  const pct = total > 0 ? Math.round((gramCorrect / total) * 100) : 0;

  document.getElementById("gram-done-pct").textContent = pct + "%";
  document.getElementById("gram-done-total").textContent =
    `${gramCorrect} dari ${total} benar`;
  document.getElementById("gram-done-correct").textContent = gramCorrect;
  document.getElementById("gram-done-wrong").textContent = gramWrong;

  const skippedEl = document.getElementById("gram-done-skipped");
  if (skippedEl) skippedEl.textContent = skipped;

  const scoreVal = pct;
  if (currentUser && currentGramPattern) {
    gramScores[currentGramPattern.slug] = scoreVal;
    await upsertScore("grammar", currentGramPattern.slug, scoreVal);
    updateGrammarDashboard();
    if (_gramSetsCache) renderGrammarList();
  }
  // Hapus sesi dari localStorage — sudah selesai
  if (currentGramPattern) {
    const _lsDone = lsGet(LS_GRAM_STATE);
    delete _lsDone[currentGramPattern.slug];
    lsSet(LS_GRAM_STATE, _lsDone);
  }
}

/* ── Confirm Restart ── */
function confirmGramRestart() {
  const descEl = document.getElementById("retry-confirm-desc");
  const btnEl = document.getElementById("retry-confirm-btn");
  const modalEl = document.getElementById("retry-confirm-modal");

  if (descEl)
    descEl.textContent =
      "Soal akan diacak ulang dan skor latihan ini akan direset.";
  if (btnEl) {
    btnEl.onclick = () => {
      closeRetryConfirm();
      gramRestart();
    };
  }
  if (modalEl) modalEl.classList.add("active");
}

/* ── Restart ── */
function gramRestart() {
  if (!currentGramPattern) return;
  // Hapus sesi tersimpan supaya mulai segar
  const _lsR = lsGet(LS_GRAM_STATE);
  delete _lsR[currentGramPattern.slug];
  lsSet(LS_GRAM_STATE, _lsR);
  startGrammar(currentGramPattern.id, currentGramPattern.slug);
}

/* ── Close Grammar Screen ── */
function closeGrammar() {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  backToLayer("layer-grammar");
}

/* ── Update Grammar Progress on Dashboard ── */
function updateGrammarDashboard() {
  const done = Object.keys(gramScores).length;
  const total = _gramSetsCache ? _gramSetsCache.length : _gramTotalCount;

  const progEl = document.getElementById("mc-grammar-val");
  if (progEl) progEl.textContent = `${done} / ${total ?? "?"}`;

  const fill = document.getElementById("mc-grammar-fill");
  if (fill && total) fill.style.width = (done / total) * 100 + "%";
}

/* ── Load Dashboard Grammar Count ── */
async function loadGrammarCounts() {
  const { count } = await supa
    .from("grammar_patterns")
    .select("id", { count: "exact", head: true });

  if (count !== null) _gramTotalCount = count;

  const el = document.getElementById("mc-grammar-count");
  if (el && count !== null) el.textContent = `${count} Pola tersedia`;

  // Setelah count diketahui, update dashboard dengan data scores yang sudah ada
  updateGrammarDashboard();
}
