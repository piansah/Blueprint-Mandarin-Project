/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   KALIMAT.JS — Latihan Kalimat Engine
   Filter / Tipe:
     hz-id-arti  (Tipe 1): Hanzi → Arti Indonesia       soal=Hanzi plain, opsi=plain
     pinyin-id   (Tipe 2): Pinyin → Arti Indonesia       soal=colorPy,     opsi=plain
     hz-pinyin   (Tipe 3): Hanzi → Pilih Pinyin          soal=Hanzi plain, opsi=colorPy
     kalimat-hz  (Tipe 4): Lengkapi Kalimat Rumpang      soal=rumpang,     opsi=plain
   ============================================================ */

let currentKalData = null;
let currentKalKey = null;
let kalQ = [];
let kalAnswered = {};
let kalCorrect = 0;
let kalAnsweredN = 0;
let activeFilter = "all";
let activeKalTab = "all";

const _kalCache = {};

/* ── Section definitions (sama untuk semua set) ── */
const KAL_SECTIONS = [
  {
    section_index: 1,
    badge: "1",
    title: "Hanzi → Pilih Arti",
    filter: "hz-id-arti",
  },
  {
    section_index: 2,
    badge: "2",
    title: "Pinyin → Pilih Arti",
    filter: "pinyin-id",
  },
  {
    section_index: 3,
    badge: "3",
    title: "Hanzi → Pilih Pinyin",
    filter: "hz-pinyin",
  },
  {
    section_index: 4,
    badge: "4",
    title: "Lengkapi Kalimat Hanzi",
    filter: "kalimat-hz",
  },
];

/* ── Render teks soal sesuai filter ── */
function renderKalQText(q) {
  switch (q.filter) {
    case "hz-id-arti": // Hanzi plain
      return `<div class="qtext q-hanzi">${q.q}</div>`;
    case "pinyin-id": // Pinyin berwarna
      return `<div class="qtext q-pinyin">${colorPy(q.q)}</div>`;
    case "hz-pinyin": // Hanzi plain
      return `<div class="qtext q-hanzi">${q.q}</div>`;
    case "kalimat-hz": // Kalimat rumpang
      return `<div class="qtext q-rumpang">${renderKalRumpang(q.q)}</div>`;
    default:
      return `<div class="qtext">${q.q}</div>`;
  }
}

/* ── Render opsi sesuai filter ── */
function renderKalOptLabel(filter, o) {
  // Tipe 3 (hz-pinyin): opsi adalah Pinyin ❯❯ colorPy
  return filter === "hz-pinyin" ? colorPy(o) : o;
}

/* ── Render kalimat rumpang: blank = garis saja, wrap CJK & terjemahan ── */
function renderKalRumpang(text) {
  let out = text.replace(/_{2,}/g, "\x00BLANK\x00");
  out = out.replace(/\(([^)]+)\)/g, '<span class="lat">($1)</span>');
  out = out.replace(
    /([\u4e00-\u9fff\u3400-\u4dbf\uff01-\uff5e\u3001-\u303f\u300c-\u300f]+)/g,
    '<span class="hz">$1</span>',
  );
  out = out.replace(/\x00BLANK\x00/g, '<span class="blank"> </span>');
  return out;
}

/* ── Load Kalimat from Supabase ── */
async function loadKalimatFromDB(key) {
  if (_kalCache[key]) return _kalCache[key];

  const [metaRes, questRes] = await Promise.all([
    supa.from("kalimat_sets").select("title, sub").eq("key", key).single(),
    supa
      .from("kalimat_questions")
      .select(
        "section_index, sort_order, question, question_type, options, answer_index",
      )
      .eq("kal_key", key)
      .order("section_index")
      .order("sort_order"),
  ]);

  if (metaRes.error)
    throw new Error(
      "Gagal load kalimat meta " + key + ": " + metaRes.error.message,
    );
  if (questRes.error)
    throw new Error(
      "Gagal load kalimat soal " + key + ": " + questRes.error.message,
    );

  const sections = KAL_SECTIONS.map((sec) => ({
    badge: sec.badge,
    title: sec.title,
    filter: sec.filter,
    count: 0,
    items: [],
    _sectionIndex: sec.section_index,
  }));

  const secIdxMap = {};
  sections.forEach((sec, arrayIdx) => {
    secIdxMap[sec._sectionIndex] = arrayIdx;
  });

  for (const row of questRes.data) {
    const arrayIdx = secIdxMap[row.section_index];
    if (arrayIdx === undefined) continue;
    const q =
      row.question_type === "hanzi"
        ? `<span class="hz">${row.question}</span>`
        : row.question;
    sections[arrayIdx].items.push({
      q,
      opts: row.options,
      ans: row.answer_index,
    });
  }

  const result = { title: metaRes.data.title, sub: metaRes.data.sub, sections };
  _kalCache[key] = result;
  return result;
}

/* ── Start Kalimat ── */
async function startKalimat(key) {
  currentKalKey = key;
  closeLayer("layer-kalimat", true);
  showScreen("kalimat-screen");
  // lsSet(LS_ACTIVE_KAL) dipindah ke SETELAH load berhasil —
  // supaya refresh di dashboard tidak restore ke kalimat screen secara paksa.

  document.getElementById("kal-title").textContent = "Memuat soal...";
  document.getElementById("kal-sub").textContent = "";
  // Reset result panel & warn setiap kali kalimat dibuka — biar tidak ghost dari sesi lama
  document.getElementById("kal-res").classList.remove("show");
  const _kalWarnReset = document.getElementById("kal-warn");
  if (_kalWarnReset) {
    _kalWarnReset.classList.remove("show");
    _kalWarnReset.style.display = "none";
  }
  document.getElementById("kal-prog").style.width = "0%";
  window.scrollTo(0, 0);

  try {
    currentKalData = await loadKalimatFromDB(key);
  } catch (err) {
    showToast("Gagal memuat latihan kalimat. Cek koneksi.", "err");
    localStorage.removeItem(LS_ACTIVE_KAL);
    backToDash();
    return;
  }

  // Set active key SETELAH data berhasil di-load
  lsSet(LS_ACTIVE_KAL, key);

  document.getElementById("kal-title").textContent = currentKalData.title;
  document.getElementById("kal-sub").textContent =
    "60 Soal · kalimat kumulatif";

  const saved = lsGet(LS_KAL_STATE);
  const VALID_FILTERS = new Set([
    "hz-id-arti",
    "pinyin-id",
    "hz-pinyin",
    "kalimat-hz",
  ]);
  const savedState = saved[key];
  const isValidSave =
    savedState &&
    savedState.kalQ &&
    savedState.kalQ.length === 100 &&
    savedState.kalQ.every((q) => VALID_FILTERS.has(q.filter));

  if (isValidSave) {
    // Restore dari localStorage (device sama)
    kalQ = savedState.kalQ;
    kalAnswered = savedState.kalAnswered || {};
    kalCorrect = Object.values(kalAnswered).filter((v) => v === true).length;
    kalAnsweredN = Object.keys(kalAnswered).length;
    renderKalimatTabs();
    renderKalimat("all");
    updateKalLive();
    if (savedState.submitted) {
      submitKalimat(true);
    }
  } else if (currentUser && kalMeta[key]?.kalQ?.length === 100) {
    // Restore dari Supabase (device lain — localStorage kosong tapi sudah submit di device lain)
    const remote = kalMeta[key];
    kalQ = remote.kalQ;
    kalAnswered = remote.kalAnswered || {};
    kalCorrect = Object.values(kalAnswered).filter((v) => v === true).length;
    kalAnsweredN = Object.keys(kalAnswered).length;
    // Simpan ke localStorage supaya refresh berikutnya tidak perlu fetch lagi
    const ls = lsGet(LS_KAL_STATE);
    ls[key] = { kalQ, kalAnswered, submitted: true };
    lsSet(LS_KAL_STATE, ls);
    // LS_ACTIVE_KAL sudah di-set di atas setelah load berhasil — tidak perlu duplikat
    renderKalimatTabs();
    renderKalimat("all");
    updateKalLive();
    submitKalimat(true);
  } else {
    if (savedState) {
      delete saved[key];
      lsSet(LS_KAL_STATE, saved);
    }
    buildKalimat();
    renderKalimatTabs();
    renderKalimat("all");
    updateKalLive();
  }
}

/* ── Build Kalimat ── */
function buildKalimat() {
  kalQ = [];
  let gi = 0;
  currentKalData.sections.forEach((sec, si) => {
    shuffle(sec.items).forEach((q) => {
      const idx = [0, 1, 2, 3].slice(0, q.opts.length);
      const si2 = shuffle(idx);
      kalQ.push({
        si,
        filter: sec.filter,
        badge: sec.badge,
        title: sec.title,
        q: q.q,
        opts: si2.map((i) => q.opts[i]),
        ans: si2.indexOf(q.ans),
        gi: gi++,
      });
    });
  });
  kalAnswered = {};
  kalCorrect = 0;
  kalAnsweredN = 0;
}

/* ── Render Kalimat Tabs ── */
function renderKalimatTabs() {
  const tabs = document.getElementById("kal-tabs");
  if (tabs) tabs.style.display = "none";
  activeKalTab = "all";
  ["all", 0, 1, 2, 3].forEach((t) => {
    const el = document.getElementById("ktab-" + t);
    if (el) el.classList.toggle("active", t === "all");
  });
}

/* ── Filter Kalimat Tab ── */
function filterKalTab(tab, doScroll) {
  activeKalTab = tab;
  ["all", 0, 1, 2, 3].forEach((t) => {
    const el = document.getElementById("ktab-" + t);
    if (el) el.classList.toggle("active", t === tab);
  });
  const filterMap = {
    0: "hz-id-arti",
    1: "pinyin-id",
    2: "hz-pinyin",
    3: "kalimat-hz",
  };
  const f = tab === "all" ? "all" : (filterMap[tab] ?? "all");
  activeFilter = f;
  renderKalimat(f);
  if (doScroll) window.scrollTo({ top: 0, behavior: "smooth" });
}

function setFilter(f, el) {
  activeFilter = f;
  document
    .querySelectorAll("#kal-tabs .tab")
    .forEach((t) => t.classList.remove("active"));
  el.classList.add("active");
  renderKalimat(f);
}

/* ── Render Kalimat Questions ── */
function renderKalimat(filter) {
  const main = document.getElementById("kal-main");
  main.innerHTML = "";
  const filtered =
    filter === "all" ? kalQ : kalQ.filter((q) => q.filter === filter);

  // Pre-hitung range soal per section (1-15, 16-30, dst)
  const secRanges = {};
  filtered.forEach((q, li) => {
    if (!secRanges[q.si]) secRanges[q.si] = { start: li + 1, end: li + 1 };
    else secRanges[q.si].end = li + 1;
  });

  let lastSi = -1;

  filtered.forEach((q, li) => {
    // Section header
    if (q.si !== lastSi) {
      lastSi = q.si;
      const sec = currentKalData.sections[q.si];
      const range = secRanges[q.si];
      const rangeTxt =
        range.start === range.end
          ? `${range.start}`
          : `${range.start}–${range.end}`;
      main.innerHTML += `<div class="kal-sec-hd"><div class="kal-sec-badge">${sec.badge}</div><div class="kal-sec-title">${sec.title}</div><div class="kal-sec-cnt">${rangeTxt}</div></div>`;
    }

    const card = document.createElement("div");
    card.className = "qcard";
    card.id = `kc-${q.gi}`;
    if (kalAnswered[q.gi] !== undefined)
      card.classList.add(kalAnswered[q.gi] ? "ok" : "bad");

    const isAnswered = kalAnswered[q.gi] !== undefined;
    const opts = q.opts
      .map((o, i) => {
        const labs = ["A", "B", "C", "D"];
        const optLabel = renderKalOptLabel(q.filter, o);
        let cls = "opt2";
        if (q.filter === "kalimat-hz") cls += " opt-hz";
        if (isAnswered) {
          if (i === q.ans) cls += " corr";
          else if (i === kalQ[q.gi].selectedIdx && !kalAnswered[q.gi])
            cls += " wrng";
        }
        return `<button class="${cls}" id="ko-${q.gi}-${i}"
        onclick="selectKal(${q.gi},${i},${q.ans})"
        ${isAnswered ? "disabled" : ""}>
        <span class="opt2-lbl">${labs[i]}</span>
        <span>${optLabel}</span>
      </button>`;
      })
      .join("");

    card.innerHTML = `
      <div class="qtop">
        <span class="qno">${q.gi + 1}</span>
        <div class="qbody">${renderKalQText(q)}</div>
      </div>
      <div class="opts2">${opts}</div>
      <div class="fb2" id="kfb-${q.gi}"></div>`;

    // Restore feedback jika sudah dijawab
    if (isAnswered) {
      const fb = card.querySelector(`#kfb-${q.gi}`);
      if (fb) {
        fb.className = "fb2 " + (kalAnswered[q.gi] ? "corr" : "wrng");
        fb.textContent = kalAnswered[q.gi]
          ? "✓ Benar!"
          : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][q.ans]}`;
      }
    }

    main.appendChild(card);
  });
}

/* ── Select Kalimat Answer ── */
function selectKal(gi, sel, cor) {
  if (kalAnswered[gi] !== undefined) return;
  kalAnswered[gi] = sel === cor;
  kalQ[gi].selectedIdx = sel;
  if (kalAnswered[gi]) kalCorrect++;
  kalAnsweredN++;

  for (let i = 0; i < kalQ[gi].opts.length; i++) {
    const b = document.getElementById(`ko-${gi}-${i}`);
    if (b) b.disabled = true;
  }
  const sb = document.getElementById(`ko-${gi}-${sel}`);
  if (sb) sb.classList.add(kalAnswered[gi] ? "corr" : "wrng");
  if (!kalAnswered[gi]) {
    const cb = document.getElementById(`ko-${gi}-${cor}`);
    if (cb) cb.classList.add("corr");
  }
  const card = document.getElementById(`kc-${gi}`);
  if (card) card.classList.add(kalAnswered[gi] ? "ok" : "bad");
  const fb = document.getElementById(`kfb-${gi}`);
  if (fb) {
    fb.className = "fb2 " + (kalAnswered[gi] ? "corr" : "wrng");
    fb.textContent = kalAnswered[gi]
      ? "✓ Benar!"
      : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][cor]}`;
  }

  updateKalLive();

  const saved = lsGet(LS_KAL_STATE);
  saved[currentKalKey] = { kalQ, kalAnswered, submitted: false };
  lsSet(LS_KAL_STATE, saved);
}

/* ── Update Live Score ── */
function updateKalLive() {
  const total = kalQ.length;
  document.getElementById("kal-live").textContent = kalCorrect;
  document.getElementById("kal-ans").textContent = kalAnsweredN;
  document.getElementById("kal-sticky-txt").textContent =
    `${kalAnsweredN} / ${total} dijawab`;
  document.getElementById("kal-prog").style.width =
    (total > 0 ? (kalAnsweredN / total) * 100 : 0) + "%";
}

/* ── Submit Kalimat ── */
// silent=true ❯❯ dipanggil saat restore (tanpa smooth scroll)
function submitKalimat(silent = false) {
  const total = kalQ.length;
  const skip = total - kalAnsweredN;
  const warn = document.getElementById("kal-warn");
  if (skip > 0) {
    warn.style.display = "block";
    warn.className = "warn show";
    warn.textContent = `⚠️ ${skip} soal belum dijawab — dihitung salah.`;
  } else {
    warn.style.display = "none";
    warn.classList.remove("show");
  }

  const pct = Math.round((kalCorrect / total) * 100);
  const rs = document.getElementById("kr-score");
  rs.textContent = `${kalCorrect} / ${total}`;
  rs.style.color = pct >= 80 ? "#4ade80" : pct >= 60 ? "#f0c040" : "#f87171";

  document.getElementById("kr-correct").textContent = kalCorrect;
  document.getElementById("kr-wrong").textContent = total - kalCorrect - skip;
  document.getElementById("kr-skip").textContent = skip;
  document.getElementById("kr-pct").textContent = pct + "%";

  let grade, msg;
  if (pct >= 90) {
    grade = `⭐ Luar Biasa! ${currentKalData.title} dikuasai!`;
    msg = "Penguasaan kalimat sangat baik. Siap lanjut ke level berikutnya!";
  } else if (pct >= 80) {
    grade = "✅ Bagus! Pemahaman kalimat kuat.";
    msg = "Hampir sempurna! Review kalimat yang salah lalu lanjut.";
  } else if (pct >= 70) {
    grade = "📘 Cukup Baik — Perlu Sedikit Review";
    msg = "Review Flashcard Kumulatif untuk set ini dulu, lalu coba lagi.";
  } else {
    grade = "🔄 Review Lebih Banyak Dulu";
    msg =
      "Kembali ke Quiz dan Flashcard Kumulatif, lalu coba lagi. Pasti bisa!";
  }

  document.getElementById("kr-grade").textContent = grade;
  document.getElementById("kr-msg").textContent = msg;

  const res = document.getElementById("kal-res");
  res.classList.add("show");
  document.getElementById("kal-prog").style.width = "100%";

  showDoneScreen("kal-res", {
    correct: kalCorrect,
    wrong: kalWrong, // hitung: total - kalCorrect - kalSkipped
    total: total,
    xp: xp,
    btnMainLabel: "🔀 Ulangi",
    btnMainFn: "confirmRetryKalimat",
    btnSecLabel: "Kembali",
    btnSecFn: "closeKalimat",
  });

  if (!silent) {
    res.scrollIntoView({ behavior: "smooth", block: "center" });
    showXPToast(xp, "Kalimat selesai");
  }

  // Simpan score & flag submitted ke localStorage
  if (currentKalKey) {
    // Hanya saveKalScore saat bukan restore (silent=false), hindari double-save & side-effect
    if (!silent) {
      saveKalScore(currentKalKey, kalCorrect, { kalQ, kalAnswered });

      const savedSt = lsGet(LS_KAL_STATE);
      if (savedSt[currentKalKey]) {
        savedSt[currentKalKey].submitted = true;
        lsSet(LS_KAL_STATE, savedSt);
      }

      const xp = pct >= 80 ? 36 : pct >= 60 ? 18 : 9;
      showXPToast(xp, "Kalimat selesai");
    }
  }

  const kb = document.getElementById("ks-" + currentKalKey);
  if (kb) {
    kb.textContent = `${kalCorrect}/${total}`;
    kb.className = "status " + (kalCorrect >= 80 ? "done" : "new");
  }
}

/* ── Confirm Retry Kalimat ── */
function confirmRetryKalimat() {
  document.getElementById("retry-confirm-desc").textContent =
    "Soal akan diacak ulang dan skor latihan ini akan direset.";
  document.getElementById("retry-confirm-btn").onclick = () => {
    closeRetryConfirm();
    retryKalimat();
  };
  document.getElementById("retry-confirm-modal").classList.add("active");
}

/* ── Retry Kalimat ── */
function retryKalimat() {
  document.getElementById("kal-res").classList.remove("show");
  const w = document.getElementById("kal-warn");
  w.style.display = "none";
  w.classList.remove("show");

  const saved = lsGet(LS_KAL_STATE);
  delete saved[currentKalKey]; // termasuk flag submitted
  lsSet(LS_KAL_STATE, saved);
  delete kalScores[currentKalKey];
  deleteScore("kal", currentKalKey);

  const kb = document.getElementById("ks-" + currentKalKey);
  if (kb) {
    kb.textContent = "Belum";
    kb.className = "status new";
  }

  buildKalimat();
  renderKalimat(activeFilter);
  updateKalLive();
  // Set ulang active key supaya soal baru tetap ter-restore saat refresh
  if (currentKalKey) lsSet(LS_ACTIVE_KAL, currentKalKey);
  setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
}

function closeKalimat() {
  localStorage.removeItem(LS_ACTIVE_KAL);
  backToLayer("layer-kalimat");
}

/* ── Hitung berapa quiz harian HSK tertentu yang sudah selesai ── */
function _quizDoneCountByHSK(hskLevel) {
  if (!_quizSetsCache) return 0;
  return _quizSetsCache.filter(
    (q) => q.hsk_level === hskLevel && quizScores[q.key] !== undefined,
  ).length;
}

let _kalListFetchPromise = null; // dedupe: cegah double-fetch

/* ── Helper: render kalimat cards ke grid (tanpa fetch) ── */
function _renderKalGrid() {
  const grid = document.getElementById("kal-list-grid");
  if (!grid || !_kalSetsCache) return;
  grid.innerHTML = _kalSetsCache
    .map((s) => {
      const hsk = `hsk${s.hsk_level}`;
      const scoreVal = kalScores[s.key];
      const quizDone = _quizDoneCountByHSK(s.hsk_level);
      const isLocked = s.unlock_after > 0 && quizDone < s.unlock_after;
      const statusTxt = scoreVal !== undefined ? `${scoreVal}/100` : "Belum";
      const statusCls =
        scoreVal !== undefined ? (scoreVal >= 80 ? "done" : "new") : "new";
      const lockedOnclick = `showToast('Selesaikan Quiz ${s.unlock_after} untuk membuka ini!', 'warn')`;
      return `<div class="item-card${isLocked ? " locked" : ""}" data-hsk="${hsk}" onclick="${isLocked ? lockedOnclick : `startKalimat('${s.key}')`}">
      <div class="item-card-top"><span class="day-badge">HSK ${s.hsk_level}</span>${!isLocked ? `<span class="status ${statusCls}" id="ks-${s.key}">${statusTxt}</span>` : ""}</div>
      <div class="item-title">${s.title}</div><div class="item-desc">${s.sub}</div>
      <div class="item-meta"><span class="item-date">60 soal · 4 tipe</span><button class="btn-open" onclick="event.stopPropagation();${isLocked ? lockedOnclick : `startKalimat('${s.key}')`}">${isLocked ? "🔒" : "Mulai"}</button></div>
    </div>`;
    })
    .join("");

  const activeItem = document.querySelector(
    "#hsk-filter-kalimat .hsk-dropdown-item.active",
  );
  if (activeItem) {
    filterHSK("kalimat", activeItem.dataset.level || "all", null);
  } else {
    const activePill = document.querySelector(
      "#hsk-filter-kalimat .hsk-pill.active",
    );
    if (activePill) {
      const txt = activePill.textContent
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
      filterHSK("kalimat", txt === "semua" ? "all" : txt, activePill);
    }
  }
}

/* ── Render Kalimat List (layer) ── */
async function renderKalList() {
  const grid = document.getElementById("kal-list-grid");
  if (!grid) return;

  // Step 1: Fetch kalimat_sets jika belum ada — dedupe supaya tidak double-fetch
  if (!_kalSetsCache) {
    if (!_kalListFetchPromise) {
      grid.innerHTML =
        '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
      _kalListFetchPromise = supa
        .from("kalimat_sets")
        .select("key, title, sub, hsk_level, unlock_after")
        .order("hsk_level", { ascending: true })
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (error || !data) {
            grid.innerHTML =
              '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat — cek koneksi</div>';
            _kalListFetchPromise = null;
            throw error;
          }
          _kalSetsCache = data;
        });
    }
    try {
      await _kalListFetchPromise;
    } catch {
      return;
    }
  }

  // Step 2: Pastikan _quizSetsCache terisi (untuk logika unlock_after)
  if (!_quizSetsCache) {
    const { data: qData } = await supa
      .from("quiz_sets")
      .select("key, hsk_level")
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });
    if (qData) _quizSetsCache = qData;
  }

  // Step 3: Render langsung — cache sudah pasti terisi di sini
  _renderKalGrid();

  // Step 4: Jika user login dan scores belum ready, patch grid setelah scores datang
  if (currentUser && !_scoresHaveLoaded && !_kalScoresPatchScheduled) {
    _kalScoresPatchScheduled = true;
    scoresLoaded.then(() => {
      _kalScoresPatchScheduled = false;
      _renderKalGrid();
    });
  }
}
let _kalScoresPatchScheduled = false;
