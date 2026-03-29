/* ============================================================
   GRAMMAR.JS — Pola Kalimat Engine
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
let gramStates = []; // state tersimpan per soal { answer, used, checked, words }
let _gramSetsCache = null;
const gramScores = {};

/* ── Simpan state soal saat ini ke gramStates[idx] ── */
function _gramSaveState(idx) {
  gramStates[idx] = {
    answer: JSON.parse(JSON.stringify(gramAnswer)),
    used: [...gramChipUsed],
    checked: gramChecked,
    words: _gramGetCurrentWords(),
  };
}

/* ── Ambil urutan kata dari word bank DOM (preserves shuffle order) ── */
function _gramGetCurrentWords() {
  const bank = document.getElementById("gram-word-bank");
  if (!bank) return [];
  return [...bank.querySelectorAll(".gram-chip")].map((c) => ({
    word: c.dataset.word,
    pinyin: c.dataset.pinyin || "",
  }));
}

/* ── Restore state soal dari gramStates[idx] ── */
function _gramRestoreState(idx) {
  const s = gramStates[idx];
  if (!s) return false;
  gramAnswer = JSON.parse(JSON.stringify(s.answer));
  gramChipUsed = [...s.used];
  gramChecked = s.checked;
  return true;
}

/* ── Load Grammar Scores ── */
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
  Object.keys(gramScores).forEach((k) => delete gramScores[k]);
  data.forEach((r) => {
    gramScores[r.key] = r.score;
  });
  if (_gramSetsCache) renderGrammarList();
}

/* ── Render Grammar List (layer) ── */
async function renderGrammarList() {
  const grid = document.getElementById("grammar-list-grid");
  if (!grid) return;

  if (!_gramSetsCache) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
    const { data, error } = await supa
      .from("grammar_patterns")
      .select("id, title, slug, hsk_level, theory_text, badge, sort_order")
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });
    if (error) {
      grid.innerHTML = `<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat: ${error.message}</div>`;
      return;
    }
    _gramSetsCache = data;
  }

  grid.innerHTML = _gramSetsCache
    .map((p) => {
      const hsk = `hsk${p.hsk_level}`;
      const score = gramScores[p.slug];
      const scoreHtml =
        score !== undefined
          ? `<span class="status done">${score}/5</span>`
          : `<span class="status new">Mulai</span>`;
      return `<div class="item-card" data-hsk="${hsk}" onclick="startGrammar(${p.id}, '${p.slug}')">
      <div class="item-card-top">
        <span class="day-badge">${p.badge || "HSK " + p.hsk_level}</span>
        ${scoreHtml}
      </div>
      <div class="item-title">${p.title}</div>
      <div class="item-desc">${p.theory_text ? p.theory_text.substring(0, 80) + "..." : ""}</div>
      <div class="item-meta">
        <span class="item-date">5 soal susun kata</span>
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

/* ── Start Grammar Session ── */
async function startGrammar(patternId, slug) {
  closeLayer("layer-grammar", true);
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById("grammar-screen").classList.add("active");
  _navStack = [{ type: "screen", id: "grammar-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  gramIdx = 0;
  gramCorrect = 0;
  gramWrong = 0;
  gramChecked = false;
  gramStates = []; // reset semua state tersimpan

  document.getElementById("gram-title").textContent = "Memuat...";
  document.getElementById("gram-sub").textContent = "";
  document.getElementById("gram-done").classList.remove("show");
  document.getElementById("gram-soal-wrap").style.display = "";
  document.getElementById("gram-prog-fill").style.width = "0%";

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

  document.getElementById("gram-title").textContent = currentGramPattern.title;
  document.getElementById("gram-sub").textContent =
    `${gramQuestions.length} soal susun kata`;

  renderGramTheory();
  renderGramSoal();
}

/* ── Render Theory Card ── */
function renderGramTheory() {
  const p = currentGramPattern;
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
  exEl.classList.remove("open");
  toggleEl.textContent = "Lihat contoh ▾";
}

/* ── Toggle Theory Examples ── */
function toggleGramTheory() {
  const exEl = document.getElementById("gram-theory-ex");
  const toggleEl = document.getElementById("gram-theory-toggle");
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

  // Pakai kata yang sudah di-shuffle sebelumnya (dari state), atau shuffle baru
  const pinyin = q.pinyin_word || [];
  const rawWords =
    restoredWords ||
    shuffle(q.words.map((w, i) => ({ word: w, pinyin: pinyin[i] || "" })));
  const words = rawWords;

  // Jika tidak ada restore, reset state soal ini
  if (!restoredWords) {
    gramAnswer = [];
    gramChipUsed = new Array(words.length).fill(false);
    gramChecked = false;
  }

  const progress = (gramIdx / total) * 100;
  document.getElementById("gram-prog-fill").style.width = progress + "%";
  document.getElementById("gram-score-n").textContent = gramCorrect;
  document.getElementById("gram-score-l").textContent = `dari ${gramIdx}`;
  document.getElementById("gram-counter-num").textContent =
    `${gramIdx + 1} / ${total}`;
  document.getElementById("gram-soal-label").textContent =
    `Soal ${gramIdx + 1} dari ${total} — susun kata`;
  document.getElementById("gram-soal-target").textContent = q.translation;

  // Render result banner sesuai state tersimpan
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

  // Tombol check/next sesuai state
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
  renderGramWordBank(words);
}

/* ── Render Answer Zone ── */
function renderGramAnswerZone() {
  const zone = document.getElementById("gram-answer-zone");
  if (gramAnswer.length === 0) {
    zone.classList.remove("has-words");
    zone.innerHTML =
      '<span class="gram-answer-placeholder">Ketuk kata di bawah untuk menyusun...</span>';
    return;
  }
  zone.classList.add("has-words");
  zone.innerHTML = gramAnswer
    .map(
      (a, i) =>
        `<div class="gram-chip answer" onclick="gramRemoveWord(${i})">
      <span class="gram-chip-pinyin">${a.pinyin || ""}</span>
      <span class="gram-chip-hanzi">${a.word}</span>
    </div>`,
    )
    .join("");
}

/* ── Render Word Bank ── */
function renderGramWordBank(words) {
  const bank = document.getElementById("gram-word-bank");
  bank.innerHTML = words
    .map(
      (w, i) =>
        `<div class="gram-chip${gramChipUsed[i] ? " used" : ""}"
          data-idx="${i}"
          data-word="${w.word.replace(/"/g, "&quot;")}"
          data-pinyin="${(w.pinyin || "").replace(/"/g, "&quot;")}"
          onclick="gramAddWord(${i}, '${w.word.replace(/'/g, "\'")}', '${(w.pinyin || "").replace(/'/g, "\'")}', this)">
      <span class="gram-chip-pinyin">${w.pinyin || ""}</span>
      <span class="gram-chip-hanzi">${w.word}</span>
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
  resultEl.className = "gram-result";
  resultEl.textContent = "";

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
  const chips = bank.querySelectorAll(".gram-chip");
  chips.forEach((chip) => {
    if (parseInt(chip.dataset.idx) === item.idx) chip.classList.remove("used");
  });

  renderGramAnswerZone();
  const resultEl = document.getElementById("gram-result");
  resultEl.className = "gram-result";
  resultEl.textContent = "";

  const nextBtn = document.getElementById("gram-btn-next");
  if (nextBtn) nextBtn.style.display = "none";
}

/* ── Reset Soal ── */
function gramReset() {
  // Kalau sudah dicek, undo hasil dulu
  if (gramChecked) {
    const q = gramQuestions[gramIdx];
    const userArr = gramAnswer.map((a) => a.word);
    const wasCorrect = _gramIsCorrect(userArr, q.correct_order, q.alt_orders);
    if (wasCorrect) gramCorrect = Math.max(0, gramCorrect - 1);
    else gramWrong = Math.max(0, gramWrong - 1);
    gramChecked = false;
    document.getElementById("gram-score-n").textContent = gramCorrect;
    document.getElementById("gram-score-l").textContent = `dari ${gramIdx}`;
  }

  gramAnswer = [];
  gramChipUsed = new Array(gramChipUsed.length).fill(false);
  const bank = document.getElementById("gram-word-bank");
  bank
    .querySelectorAll(".gram-chip")
    .forEach((c) => c.classList.remove("used"));
  renderGramAnswerZone();

  const resultEl = document.getElementById("gram-result");
  resultEl.className = "gram-result";
  resultEl.textContent = "";

  const nextBtn = document.getElementById("gram-btn-next");
  const checkBtn = document.getElementById("gram-btn-check");
  if (nextBtn) nextBtn.style.display = "none";
  if (checkBtn) {
    checkBtn.style.display = "";
    checkBtn.disabled = false;
  }

  // Update state tersimpan juga
  _gramSaveState(gramIdx);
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
    resultEl.className = "gram-result correct";
    resultEl.textContent = `✓ Benar! ${q.correct_order.join("")} — ${q.translation}`;
  } else {
    gramWrong++;
    resultEl.className = "gram-result wrong";
    resultEl.textContent = `✗ Belum tepat. Urutan benar: ${q.correct_order.join("")}`;
  }

  document.getElementById("gram-score-n").textContent = gramCorrect;
  document.getElementById("gram-score-l").textContent = `dari ${gramIdx + 1}`;

  const isLast = gramIdx >= total - 1;
  const nextBtn = document.getElementById("gram-btn-next");
  if (nextBtn) {
    nextBtn.style.display = "";
    nextBtn.textContent = isLast ? "Lihat Hasil" : "Lanjut →";
  }

  // Simpan state setelah dicek
  _gramSaveState(gramIdx);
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

/* ── Prev Soal (simpan state dulu, lalu restore soal sebelumnya) ── */
function gramPrev() {
  if (gramIdx <= 0) return;
  _gramSaveState(gramIdx); // simpan state soal sekarang
  gramIdx--;
  const s = gramStates[gramIdx];
  if (s) {
    _gramRestoreState(gramIdx);
    renderGramSoal(s.words); // render dengan kata yang sudah di-shuffle sebelumnya
  } else {
    renderGramSoal();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ── Next Soal (simpan state dulu, lalu lanjut) ── */
function gramNext() {
  _gramSaveState(gramIdx); // simpan state soal sekarang
  gramIdx++;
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

  const scoreVal = Math.round((gramCorrect / total) * 5);
  if (currentUser && currentGramPattern) {
    gramScores[currentGramPattern.slug] = scoreVal;
    await upsertScore("grammar", currentGramPattern.slug, scoreVal);
    if (_gramSetsCache) renderGrammarList();
  }
}

/* ── Restart ── */
function gramRestart() {
  if (!currentGramPattern) return;
  startGrammar(currentGramPattern.id, currentGramPattern.slug);
}

/* ── Close Grammar Screen ── */
function closeGrammar() {
  backToLayer("layer-grammar");
}

/* ── Load Dashboard Grammar Count ── */
async function loadGrammarCounts() {
  const { count } = await supa
    .from("grammar_patterns")
    .select("id", { count: "exact", head: true });
  const el = document.getElementById("mc-grammar-count");
  if (el && count !== null) el.textContent = `${count} Pola tersedia`;

  const progEl = document.getElementById("mc-grammar-val");
  if (progEl) {
    const done = Object.keys(gramScores).length;
    progEl.textContent = `${done} / ${count || "?"}`;
    const fill = document.getElementById("mc-grammar-fill");
    if (fill && count) fill.style.width = (done / count) * 100 + "%";
  }
}
