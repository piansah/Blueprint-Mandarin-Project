/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   GRAMMAR.JS — Pola Kalimat Engine + localStorage Session Persistence
   v7 — fix: showGramDone variable names, saveGramScore, hide header on done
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
let _gramTotalCount = null;
const gramScores = {};

/* ── Review Round State ── */
let gramReviewRonde = 0;
let gramWrongQuestions = [];
let gramRonde1Correct = 0;
let gramRonde1Total = 0;

/* ── Key localStorage ── */
function _gramSessionKey(slug) {
  const uid = currentUser?.id || "guest";
  return `gram_session_${uid}_${slug}`;
}

/* ── Simpan state soal saat ini ke memory ── */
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

/* ── Restore state soal dari memory ── */
function _gramRestoreState(idx) {
  const s = gramStates[idx];
  if (!s) return false;
  gramAnswer = JSON.parse(JSON.stringify(s.answer));
  gramChipUsed = [...s.used];
  gramChecked = s.checked;
  return true;
}

/* ── Simpan sesi ke localStorage (fire-and-forget) ── */
function _gramSaveSession() {
  if (!currentGramPattern) return;
  const state = {
    gramQuestions,
    gramStates,
    gramIdx,
    gramCorrect,
    gramWrong,
    finished: gramIdx >= gramQuestions.length,
  };
  try {
    localStorage.setItem(
      _gramSessionKey(currentGramPattern.slug),
      JSON.stringify(state),
    );
  } catch (e) {
    console.warn("[gram] _gramSaveSession localStorage error:", e);
  }
}

/* ── Load sesi dari localStorage ── */
function _gramLoadSession(slug) {
  try {
    const raw = localStorage.getItem(_gramSessionKey(slug));
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.warn("[gram] _gramLoadSession parse error:", e);
    return null;
  }
}

/* ── Hapus sesi dari localStorage ── */
function _gramDeleteSession(slug) {
  try {
    localStorage.removeItem(_gramSessionKey(slug));
  } catch (e) {
    console.warn("[gram] _gramDeleteSession error:", e);
  }
}

/* ── Helper: show/hide elemen grammar screen ── */
function _gramShowHeader(visible) {
  const gramHd = document.querySelector("#grammar-screen .gram-hd");
  const gramProg = document.querySelector("#grammar-screen .gram-prog");
  if (gramHd) gramHd.style.display = visible ? "" : "none";
  if (gramProg) gramProg.style.display = visible ? "" : "none";
}

/* ── Render Grammar List ── */
async function renderGrammarList() {
  const grid = document.getElementById("grammar-list-grid");
  if (!grid) return;

  if (_gramSetsCache) {
    _renderGrammarGrid();
    return;
  }

  grid.innerHTML =
    '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

  const { data, error } = await supa
    .from("grammar_patterns")
    .select("id, title, slug, hsk_level, sub_title, badge, sort_order")
    .order("hsk_level", { ascending: true })
    .order("sort_order", { ascending: true });

  if (error) {
    grid.innerHTML = `<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat: ${error.message}</div>`;
    return;
  }

  _gramSetsCache = data || [];
  _renderGrammarGrid();
}

function _renderGrammarGrid() {
  const grid = document.getElementById("grammar-list-grid");
  if (!grid || !_gramSetsCache) return;

  grid.innerHTML = _gramSetsCache
    .map((p, i) => {
      const hsk = `hsk${p.hsk_level}`;
      const score = gramScores[p.slug];
      const prevSlug = i > 0 ? _gramSetsCache[i - 1].slug : null;
      const isLocked = i > 0 && !(gramScores[prevSlug] >= 80);
      const scoreHtml =
        score !== undefined
          ? `<span class="status done">${score}%</span>`
          : `<span class="status new">Belum</span>`;
      const prevTitle = i > 0 ? _gramSetsCache[i - 1].title : "";
      const safePrevTitle = prevTitle.replace(/"/g, "&quot;");
      const lockedOnclick = `_gramLockedToast(this)`;
      return `<div class="item-card${isLocked ? " locked" : ""}" data-hsk="${hsk}" data-prev-title="${safePrevTitle}" onclick="${isLocked ? lockedOnclick : `startGrammar(${p.id}, '${p.slug}')`}">
        <div class="item-card-top">
          <span class="day-badge">${p.badge || "HSK " + p.hsk_level}</span>
          ${scoreHtml}
        </div>
        <div class="item-title">${p.title}</div>
        ${p.sub_title ? `<div class="gram-card-sub">${p.sub_title}</div>` : ""}
        <div class="item-meta">
          <span class="item-date">Susun kata — Grammar</span>
          <button class="btn-open" onclick="event.stopPropagation();${isLocked ? lockedOnclick : `startGrammar(${p.id}, '${p.slug}')`}">${isLocked ? "🔒" : "Mulai"}</button>
        </div>
      </div>`;
    })
    .join("");

  const activeItem = document.querySelector(
    "#hsk-filter-grammar .hsk-dropdown-item.active",
  );
  if (activeItem) {
    filterHSK("grammar", activeItem.dataset.level || "all", null);
  } else {
    const activePill = document.querySelector(
      "#hsk-filter-grammar .hsk-pill.active",
    );
    if (activePill) {
      const txt = activePill.textContent
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
      filterHSK("grammar", txt === "semua" ? "all" : txt, activePill);
    }
  }
}

/* ── Truncate helper ── */
function _gramTruncate(str, maxLen) {
  if (!str) return "";
  return str.length > maxLen ? str.slice(0, maxLen).trimEnd() + "…" : str;
}

/* ── Locked deck toast ── */
function _gramLockedToast(el) {
  const title = el.closest("[data-prev-title]")?.dataset.prevTitle || "";
  showToast(`Selesaikan dulu latihan sebelumnya!`, "warn");
}

/* ── Start Grammar Session ── */
async function startGrammar(patternId, slug) {
  // 1. Close layer
  try {
    closeLayer("layer-grammar", true);
  } catch (e) {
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
  if (typeof updateNavbar === "function") updateNavbar("grammar-screen");

  _navStack = [{ type: "screen", id: "grammar-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  // 4. Reset state
  gramIdx = 0;
  gramCorrect = 0;
  gramWrong = 0;
  gramChecked = false;
  gramStates = [];
  gramReviewRonde = 0;
  gramWrongQuestions = [];
  gramRonde1Correct = 0;
  gramRonde1Total = 0;

  // 5. Setup UI loading — restore header & semua phase
  const soalPhase = document.getElementById("gram-soal-phase");
  const theoryPhase = document.getElementById("gram-theory-phase");
  const doneEl = document.getElementById("gram-done");
  const progFill = document.getElementById("gram-prog-fill");
  const footerTheory = document.getElementById("gram-footer-theory");
  const footerSoal = document.getElementById("gram-footer-soal");

  _gramShowHeader(true); // ← restore header yg mungkin di-hide oleh done screen
  if (soalPhase) soalPhase.style.display = "none";
  if (theoryPhase) theoryPhase.style.display = "none";
  if (doneEl) doneEl.classList.remove("show");
  if (progFill) progFill.style.width = "0%";
  if (footerTheory) footerTheory.style.display = "none";
  if (footerSoal) footerSoal.style.display = "none";

  document.getElementById("gram-title").textContent = "Memuat...";
  document.getElementById("gram-sub").textContent = "";

  // 6. Load data dari DB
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
      showToast("Gagal memuat data grammar. Cek koneksi kamu.", "err");
      closeGrammar();
      return;
    }

    currentGramPattern = patternRes.data;
    gramQuestions = questionsRes.data;

    document.getElementById("gram-title").textContent = _gramTruncate(
      currentGramPattern.title,
      40,
    );
    document.getElementById("gram-sub").textContent = _gramTruncate(
      currentGramPattern.sub_title || `${gramQuestions.length} soal susun kata`,
      55,
    );

    // Restore sesi dari localStorage jika ada dan valid
    const savedSession = _gramLoadSession(slug);
    const isValidSession =
      savedSession &&
      savedSession.gramQuestions &&
      savedSession.gramQuestions.length === gramQuestions.length;

    if (isValidSession) {
      gramQuestions = savedSession.gramQuestions;
      gramStates = savedSession.gramStates || [];
      gramIdx = savedSession.gramIdx || 0;
      gramCorrect = savedSession.gramCorrect || 0;
      gramWrong = savedSession.gramWrong || 0;

      // Jika sesi sudah selesai — langsung tampil done screen
      if (savedSession.finished) {
        renderGramTheory();
        showGramDone();
        return;
      }

      // Restore answer state untuk soal saat ini
      const curState = gramStates[gramIdx];
      if (curState) {
        gramAnswer = JSON.parse(JSON.stringify(curState.answer || []));
        gramChipUsed = [...(curState.used || [])];
        gramChecked = curState.checked || false;
      }
    }

    renderGramTheory();
    const _restoredQ = gramQuestions[gramIdx];
    window._gramRestoredWds =
      isValidSession && _restoredQ?._shuffledWords
        ? _restoredQ._shuffledWords
        : undefined;

    // Tampilkan fase teori dulu
    if (theoryPhase) theoryPhase.style.display = "";
    if (footerTheory) footerTheory.style.display = "";
  } catch (error) {
    console.error("startGrammar error:", error);
    showToast("Gagal memuat grammar. Coba lagi.", "err");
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
  if (exEl) exEl.classList.add("open");

  const toggleEl = document.getElementById("gram-theory-toggle");
  if (toggleEl) toggleEl.style.display = "none";
}

/* ── Mulai Latihan (dari fase teori ke soal) ── */
function gramStartSoal() {
  const theoryPhase = document.getElementById("gram-theory-phase");
  const soalPhase = document.getElementById("gram-soal-phase");
  const footerTheory = document.getElementById("gram-footer-theory");
  const footerSoal = document.getElementById("gram-footer-soal");
  if (theoryPhase) theoryPhase.style.display = "none";
  if (soalPhase) soalPhase.style.display = "";
  if (footerTheory) footerTheory.style.display = "none";
  if (footerSoal) footerSoal.style.display = "";

  const savedState = gramStates[gramIdx];
  if (savedState) {
    _gramRestoreState(gramIdx);
    renderGramSoal(savedState.words);
  } else {
    renderGramSoal(window._gramRestoredWds);
  }
  window._gramRestoredWds = undefined;
  window.scrollTo({ top: 0, behavior: "instant" });
}

/* ── Toggle Theory Examples (tidak dipakai) ── */
function toggleGramTheory() {}

/* ── Render Current Soal ── */
function renderGramSoal(restoredWords) {
  if (gramIdx >= gramQuestions.length) {
    showGramDone();
    return;
  }

  const q = gramQuestions[gramIdx];
  const total = gramQuestions.length;

  const pinyin = q.pinyin_word || [];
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
    _gramSaveSession();
  }

  const progress = (gramIdx / total) * 100;
  document.getElementById("gram-prog-fill").style.width = progress + "%";
  document.getElementById("gram-score-n").textContent = gramCorrect;
  document.getElementById("gram-score-l").textContent = `${gramIdx}`;

  const rondeLabel =
    gramReviewRonde > 0
      ? `Review R${gramReviewRonde + 1} — Soal ${gramIdx + 1} dari ${total}`
      : `Soal ${gramIdx + 1} dari ${total} — Susun Kata`;
  document.getElementById("gram-soal-label").textContent = rondeLabel;
  document.getElementById("gram-soal-target").textContent = q.translation;

  // Render result banner
  const resultEl = document.getElementById("gram-result");
  if (gramChecked) {
    const userArr = gramAnswer.map((a) => a.word);
    const isCorrect = _gramIsCorrect(userArr, q.correct_order, q.alt_orders);
    resultEl.className = isCorrect
      ? "gram-result correct"
      : "gram-result wrong";
    const mainText = isCorrect
      ? `✓ Benar! ${q.correct_order.join("")} — ${q.translation}`
      : `✗ Belum tepat. Urutan benar: ${q.correct_order.join("")}`;
    const explanationHtml = q.explanation
      ? `<div class="gram-result-explanation">${q.explanation}</div>`
      : "";
    resultEl.innerHTML = `<div class="gram-result-main">${mainText}</div>${explanationHtml}`;
  } else {
    resultEl.className = "gram-result";
    resultEl.innerHTML = "";
  }

  // Update buttons
  const checkBtn = document.getElementById("gram-btn-check");
  const nextBtn = document.getElementById("gram-btn-next");
  const prevBtn = document.getElementById("gram-btn-prev");

  if (gramChecked) {
    if (checkBtn) checkBtn.style.display = "none";
    if (nextBtn) {
      nextBtn.style.display = "";
      const isLastSoal = gramIdx >= total - 1;
      if (isLastSoal) {
        const userArr = gramAnswer.map((a) => a.word);
        const isCorrect = _gramIsCorrect(
          userArr,
          q.correct_order,
          q.alt_orders,
        );
        const remainingWrong = isCorrect
          ? gramWrongQuestions.filter((wq) => wq.id !== q.id).length
          : gramWrongQuestions.length;
        nextBtn.textContent = remainingWrong > 0 ? "Lanjut" : "Lihat Hasil";
      } else {
        nextBtn.textContent = "Lanjut";
      }
    }
  } else {
    if (checkBtn) {
      checkBtn.style.display = "";
      checkBtn.disabled = false;
    }
    if (nextBtn) nextBtn.style.display = "none";
  }

  if (prevBtn) {
    if (gramIdx === 0) {
      prevBtn.disabled = false;
      prevBtn.textContent = "Teori";
    } else {
      prevBtn.disabled = false;
      prevBtn.textContent = "Sebelumnya";
    }
  }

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
  speakMandarin(word, null, true);
  renderGramAnswerZone();

  const resultEl = document.getElementById("gram-result");
  if (resultEl) {
    resultEl.className = "gram-result";
    resultEl.innerHTML = "";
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
    resultEl.innerHTML = "";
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

  const _explanationHtml = q.explanation
    ? `<div class="gram-result-explanation">${q.explanation}</div>`
    : "";

  if (isCorrect) {
    gramCorrect++;
    if (resultEl) {
      resultEl.className = "gram-result correct";
      resultEl.innerHTML = `<div class="gram-result-main">✓ Benar! ${q.correct_order.join("")} — ${q.translation}</div>${_explanationHtml}`;
    }
    setTimeout(() => speakMandarin(q.correct_order.join(""), null, true), 300);
  } else {
    gramWrong++;
    if (!gramWrongQuestions.find((wq) => wq.id === q.id)) {
      gramWrongQuestions.push(q);
    }
    if (resultEl) {
      resultEl.className = "gram-result wrong";
      resultEl.innerHTML = `<div class="gram-result-main">✗ Belum tepat. Urutan benar: ${q.correct_order.join("")}</div>${_explanationHtml}`;
    }
  }

  document.getElementById("gram-score-n").textContent = gramCorrect;
  document.getElementById("gram-score-l").textContent = `${gramIdx + 1}`;

  const isLast = gramIdx >= total - 1;
  const nextBtn = document.getElementById("gram-btn-next");
  if (nextBtn) {
    nextBtn.style.display = "";
    if (isLast) {
      const newWrongCount = isCorrect
        ? gramWrongQuestions.filter((wq) => wq.id !== q.id).length
        : gramWrongQuestions.length;
      nextBtn.textContent = newWrongCount > 0 ? "Lanjut" : "Lihat Hasil";
    } else {
      nextBtn.textContent = "Lanjut";
    }
  }

  _gramSaveState(gramIdx);
  _gramSaveSession();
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
  if (gramIdx === 0) {
    _gramSaveState(gramIdx);
    const soalPhase = document.getElementById("gram-soal-phase");
    const theoryPhase = document.getElementById("gram-theory-phase");
    const footerTheory = document.getElementById("gram-footer-theory");
    const footerSoal = document.getElementById("gram-footer-soal");
    if (soalPhase) soalPhase.style.display = "none";
    if (theoryPhase) theoryPhase.style.display = "";
    if (footerTheory) footerTheory.style.display = "";
    if (footerSoal) footerSoal.style.display = "none";
    window.scrollTo({ top: 0, behavior: "instant" });
    return;
  }
  _gramSaveState(gramIdx);
  gramIdx--;
  _gramSaveSession();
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
  _gramSaveSession();
  if (gramIdx >= gramQuestions.length) {
    if (gramWrongQuestions.length > 0) {
      _gramStartReviewRonde();
    } else {
      showGramDone();
    }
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

/* ── Mulai Ronde Review (soal yang salah) ── */
function _gramStartReviewRonde() {
  if (gramReviewRonde === 0) {
    gramRonde1Correct = gramCorrect;
    gramRonde1Total = gramQuestions.length;
    const pct =
      gramRonde1Total > 0
        ? Math.round((gramRonde1Correct / gramRonde1Total) * 100)
        : 0;
    if (currentUser && currentGramPattern) {
      gramScores[currentGramPattern.slug] = pct;
      upsertScore("grammar", currentGramPattern.slug, pct);
      updateGrammarDashboard();
      if (_gramSetsCache) renderGrammarList();
    }
  }

  gramReviewRonde++;

  gramQuestions = shuffle([...gramWrongQuestions]).map((q) => {
    const cloned = { ...q };
    delete cloned._shuffledWords;
    return cloned;
  });
  gramWrongQuestions = [];
  gramIdx = 0;
  gramCorrect = 0;
  gramWrong = 0;
  gramChecked = false;
  gramStates = [];
  gramAnswer = [];
  gramChipUsed = [];

  const subEl = document.getElementById("gram-sub");
  if (subEl)
    subEl.textContent = `Ronde ${gramReviewRonde + 1} — Review Salah (${gramQuestions.length} soal)`;

  const doneEl = document.getElementById("gram-done");
  const progFill = document.getElementById("gram-prog-fill");
  const soalPhase = document.getElementById("gram-soal-phase");
  const footerSoal = document.getElementById("gram-footer-soal");

  // Restore header & soal phase untuk ronde review
  _gramShowHeader(true);
  if (doneEl) doneEl.classList.remove("show");
  if (progFill) progFill.style.width = "0%";
  if (soalPhase) soalPhase.style.display = "";
  if (footerSoal) footerSoal.style.display = "";

  renderGramSoal();
  window.scrollTo({ top: 0, behavior: "instant" });
}

/* ── Show Done Screen ── */
async function showGramDone() {
  // ✅ FIX: pakai variable yang benar
  const total = gramQuestions.length;
  const correct = gramCorrect;
  const wrong = gramWrong;
  const pct = total > 0 ? Math.round((correct / total) * 100) : 0;
  const xp = pct >= 80 ? 36 : pct >= 60 ? 18 : 9;

  // ✅ Hide header, progress, soal, footer
  _gramShowHeader(false);
  const soalPhase = document.getElementById("gram-soal-phase");
  const theoryPhase = document.getElementById("gram-theory-phase");
  const footerSoal = document.getElementById("gram-footer-soal");
  const footerTheory = document.getElementById("gram-footer-theory");
  const footerParent = document.querySelector("#grammar-screen .gram-footer");

  if (soalPhase) soalPhase.style.display = "none";
  if (theoryPhase) theoryPhase.style.display = "none";
  if (footerSoal) footerSoal.style.display = "none";
  if (footerTheory) footerTheory.style.display = "none";
  if (footerParent) footerParent.style.display = "none";

  window.scrollTo({ top: 0, behavior: "instant" });

  const doneEl = document.getElementById("gram-done");
  if (!doneEl) return;
  doneEl.classList.add("show");

  // ✅ FIX: btnMainFn & btnSecFn pakai nama fungsi yang benar
  showDoneScreen("gram-done", {
    correct,
    wrong,
    total,
    xp,
    btnMainLabel: "🔀 Ulangi",
    btnMainFn: "gramRestart",
    btnSecLabel: "Kembali",
    btnSecFn: "closeGrammar",
  });

  showXPToast(xp, "Grammar selesai");

  // ✅ FIX: ganti saveGramScore (tidak ada) dengan upsertScore
  if (currentUser && currentGramPattern) {
    gramScores[currentGramPattern.slug] = pct;
    upsertScore("grammar", currentGramPattern.slug, pct);
    updateGrammarDashboard();
    if (_gramSetsCache) renderGrammarList();
  }
  _gramDeleteSession(currentGramPattern?.slug);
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

  // Tampilkan kembali footer
  const footerParent = document.querySelector("#grammar-screen .gram-footer");
  if (footerParent) footerParent.style.display = "";

  _gramDeleteSession(currentGramPattern.slug);
  delete gramScores[currentGramPattern.slug];
  deleteScore("grammar", currentGramPattern.slug);
  updateGrammarDashboard();
  if (_gramSetsCache) renderGrammarList();
  startGrammar(currentGramPattern.id, currentGramPattern.slug);
}

function gramStartSoal() {
  // Tampilkan kembali footer
  const footerParent = document.querySelector("#grammar-screen .gram-footer");
  if (footerParent) footerParent.style.display = "";

  const theoryPhase = document.getElementById("gram-theory-phase");
  const soalPhase = document.getElementById("gram-soal-phase");
  const footerTheory = document.getElementById("gram-footer-theory");
  const footerSoal = document.getElementById("gram-footer-soal");

  if (theoryPhase) theoryPhase.style.display = "none";
  if (soalPhase) soalPhase.style.display = "";
  if (footerTheory) footerTheory.style.display = "none";
  if (footerSoal) footerSoal.style.display = "";

  const savedState = gramStates[gramIdx];
  if (savedState) {
    _gramRestoreState(gramIdx);
    renderGramSoal(savedState.words);
  } else {
    renderGramSoal(window._gramRestoredWds);
  }
  window._gramRestoredWds = undefined;
  window.scrollTo({ top: 0, behavior: "instant" });
}

/* ── Close Grammar Screen ── */
function closeGrammar() {
  window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  backToLayer("layer-grammar");
}

/* ── Update Grammar Progress on Dashboard ── */
function updateGrammarDashboard() {
  const done = Object.keys(gramScores).filter(
    (k) => gramScores[k] >= 80,
  ).length;
  const total = _gramSetsCache ? _gramSetsCache.length : _gramTotalCount;

  const progEl = document.getElementById("mc-grammar-val");
  if (progEl) progEl.textContent = `${done} / ${total ?? "?"}`;

  const fill = document.getElementById("mc-grammar-fill");
  if (fill && total) fill.style.width = (done / total) * 100 + "%";
}

/* ── Load Dashboard Grammar Count ── */
async function loadGrammarCounts() {
  if (_gramTotalCount !== null) {
    updateGrammarDashboard();
    return;
  }

  const { count } = await supa
    .from("grammar_patterns")
    .select("id", { count: "exact", head: true });

  if (count !== null) _gramTotalCount = count;

  const el = document.getElementById("mc-grammar-count");
  if (el && count !== null) el.textContent = `${count} Pola tersedia`;

  updateGrammarDashboard();
}
