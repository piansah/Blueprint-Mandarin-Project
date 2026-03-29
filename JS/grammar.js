/* ============================================================
   GRAMMAR.JS — Pola Kalimat Engine (FIXED SCROLL)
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
const gramScores = {};

/* ── HELPER: Smooth Screen Switch (ANTI-SCROLL JUMP) ── */
function switchToScreen(screenId, callback) {
  // 1. Scroll ke atas INSTANT
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  document.body.scrollTop = 0;
  document.documentElement.scrollTop = 0;

  // 2. Hide semua screen
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));

  // 3. Show target screen
  const targetScreen = document.getElementById(screenId);
  if (!targetScreen) return;
  targetScreen.classList.add("active");

  // 4. Update navigation
  _navStack = [{ type: "screen", id: screenId }];
  _pushAppHistory();

  // 5. Execute callback setelah DOM settle
  requestAnimationFrame(() => {
    setTimeout(() => {
      if (callback) callback();
      // Final scroll setelah render
      window.scrollTo({ top: 0, left: 0, behavior: "instant" });
    }, 50);
  });
}

/* ── Simpan state soal saat ini ke gramStates[idx] ── */
function _gramSaveState(idx) {
  gramStates[idx] = {
    answer: JSON.parse(JSON.stringify(gramAnswer)),
    used: [...gramChipUsed],
    checked: gramChecked,
    words: _gramGetCurrentWords(),
  };
}

/* ── Ambil urutan kata dari word bank DOM ── */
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

/* ── Render Grammar List ── */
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

/* ── Start Grammar Session (FIXED SCROLL) ── */
async function startGrammar(patternId, slug) {
  closeLayer("grammar-layer", true); // Fixed layer ID
  setFabVisible(false);

  // *** USE SMOOTH SCREEN SWITCHER ***
  switchToScreen("grammar-screen", async () => {
    // Reset semua state
    gramIdx = 0;
    gramCorrect = 0;
    gramWrong = 0;
    gramChecked = false;
    gramStates = [];

    // Hide content dulu (prevent layout shift)
    const soalWrap = document.getElementById("gram-soal-wrap");
    const doneEl = document.getElementById("gram-done");
    const progFill = document.getElementById("gram-prog-fill");

    if (soalWrap) soalWrap.style.display = "none";
    if (doneEl) doneEl.classList.remove("show");
    if (progFill) progFill.style.width = "0%";

    // Loading text
    document.getElementById("gram-title").textContent = "Memuat...";
    document.getElementById("gram-sub").textContent = "";

    // Load data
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

    // Update title
    document.getElementById("gram-title").textContent =
      currentGramPattern.title;
    document.getElementById("gram-sub").textContent =
      `${gramQuestions.length} soal susun kata`;

    // Render
    renderGramTheory();
    if (soalWrap) soalWrap.style.display = "";
    renderGramSoal();
  });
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
  const rawWords =
    restoredWords ||
    shuffle(q.words.map((w, i) => ({ word: w, pinyin: pinyin[i] || "" })));

  if (!restoredWords) {
    gramAnswer = [];
    gramChipUsed = new Array(rawWords.length).fill(false);
    gramChecked = false;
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

  // Render result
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
  const s = gramStates[gramIdx];
  if (s) {
    _gramRestoreState(gramIdx);
    renderGramSoal(s.words);
  } else {
    renderGramSoal();
  }
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ── Next Soal (lanjutan) ── */
function gramNext() {
  _gramSaveState(gramIdx);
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
  startGrammar(currentGramPattern.id, currentGramPattern.slug);
}

/* ── Close Grammar Screen ── */
function closeGrammar() {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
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
