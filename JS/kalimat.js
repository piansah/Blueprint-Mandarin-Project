/* ============================================================
   KALIMAT.JS — Latihan Kalimat Engine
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

// Mapping section_index ke filter dan tipe soal
const SECTION_MAP = {
  1: { filter: "pinyin-id", badge: "Tipe 1", title: "Pinyin → Arti Indonesia" },
  2: { filter: "hz-id-arti", badge: "Tipe 2", title: "Hanzi → Pilih Arti" },
  3: { filter: "id-hz", badge: "Tipe 3", title: "Arti → Hanzi" },
  4: { filter: "hz-pinyin", badge: "Tipe 4", title: "Hanzi → Pilih Pinyin" },
};

// Tab mapping untuk filter (1-based index)
const TAB_FILTER_MAP = {
  1: "pinyin-id",
  2: "hz-id-arti",
  3: "id-hz",
  4: "hz-pinyin",
};

/* ── Load Kalimat from Supabase ── */
async function loadKalimatFromDB(key) {
  if (_kalCache[key]) return _kalCache[key];

  const [metaRes, secRes, questRes] = await Promise.all([
    supa.from("kalimat_sets").select("title, sub").eq("key", key).single(),
    supa
      .from("kalimat_sections")
      .select("section_index, badge, title, filter")
      .eq("kal_key", key)
      .order("section_index", { ascending: true }),
    supa
      .from("kalimat_questions")
      .select(
        "section_index, sort_order, question, question_type, options, answer_index",
      )
      .eq("kal_key", key)
      .order("section_index", { ascending: true })
      .order("sort_order", { ascending: true }),
  ]);

  if (metaRes.error)
    throw new Error(
      "Gagal load kalimat meta " + key + ": " + metaRes.error.message,
    );
  if (secRes.error)
    throw new Error(
      "Gagal load kalimat sections " + key + ": " + secRes.error.message,
    );
  if (questRes.error)
    throw new Error(
      "Gagal load kalimat soal " + key + ": " + questRes.error.message,
    );

  const sectionsMap = {};
  for (const sec of secRes.data) {
    sectionsMap[sec.section_index] = {
      badge: sec.badge,
      title: sec.title,
      filter: sec.filter,
      count: 25,
      items: [],
    };
  }

  for (const row of questRes.data) {
    const si = row.section_index;
    if (!sectionsMap[si]) continue;

    let questionHtml = row.question;
    if (row.question_type === "hanzi") {
      questionHtml = `<span class="hz">${row.question}</span>`;
    } else if (row.question_type === "pinyin") {
      questionHtml = `<span class="py">${row.question}</span>`;
    }

    sectionsMap[si].items.push({
      q: questionHtml,
      opts: row.options,
      ans: row.answer_index,
    });
  }

  const result = {
    title: metaRes.data.title,
    sub: metaRes.data.sub,
    sections: Object.values(sectionsMap),
  };
  _kalCache[key] = result;
  return result;
}

/* ── Start Kalimat ── */
async function startKalimat(key) {
  currentKalKey = key;
  closeLayer("layer-kalimat", true);
  showScreen("kalimat-screen");

  document.getElementById("kal-title").textContent = "Memuat soal...";
  document.getElementById("kal-sub").textContent = "";
  window.scrollTo(0, 0);

  try {
    currentKalData = await loadKalimatFromDB(key);
  } catch (err) {
    alert("Gagal memuat latihan kalimat.\n\n" + err.message);
    backToDash();
    return;
  }

  document.getElementById("kal-title").textContent = currentKalData.title;
  document.getElementById("kal-sub").textContent =
    "100 Soal · Kalimat Kumulatif";

  const saved = lsGet(LS_KAL_STATE);
  if (saved[key] && saved[key].kalQ && saved[key].kalQ.length === 100) {
    kalQ = saved[key].kalQ;
    kalAnswered = saved[key].kalAnswered || {};
    kalCorrect = Object.values(kalAnswered).filter((v) => v === true).length;
    kalAnsweredN = Object.keys(kalAnswered).length;
  } else {
    buildKalimat();
  }

  renderKalimatTabs();
  renderKalimat("all");
  updateKalLive();
}

/* ── Build Kalimat ── */
function buildKalimat() {
  kalQ = [];
  let gi = 0;

  currentKalData.sections.forEach((sec, idx) => {
    const sectionIndex = idx + 1; // sections array index 0 = section_index 1
    shuffle(sec.items).forEach((q) => {
      const optionIndices = [0, 1, 2, 3].slice(0, q.opts.length);
      const shuffledIndices = shuffle(optionIndices);

      kalQ.push({
        si: sectionIndex,
        filter: sec.filter,
        badge: sec.badge,
        title: sec.title,
        q: q.q,
        opts: shuffledIndices.map((i) => q.opts[i]),
        ans: shuffledIndices.indexOf(q.ans),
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
  const tabsContainer = document.getElementById("kal-tabs");
  if (!tabsContainer) return;

  tabsContainer.style.display = "flex";
  tabsContainer.innerHTML = `
    <button class="tab ${activeKalTab === "all" ? "active" : ""}" onclick="filterKalTab('all', true)">Semua</button>
    <button class="tab ${activeKalTab === 1 ? "active" : ""}" onclick="filterKalTab(1, true)">Pinyin → Arti</button>
    <button class="tab ${activeKalTab === 2 ? "active" : ""}" onclick="filterKalTab(2, true)">Hanzi → Arti</button>
    <button class="tab ${activeKalTab === 3 ? "active" : ""}" onclick="filterKalTab(3, true)">Arti → Hanzi</button>
    <button class="tab ${activeKalTab === 4 ? "active" : ""}" onclick="filterKalTab(4, true)">Hanzi → Pinyin</button>
  `;
}

/* ── Filter Kalimat Tab ── */
function filterKalTab(tab, doScroll) {
  activeKalTab = tab;
  renderKalimatTabs();

  const filterMap = {
    1: "pinyin-id",
    2: "hz-id-arti",
    3: "id-hz",
    4: "hz-pinyin",
  };

  const f = tab === "all" ? "all" : filterMap[tab];
  activeFilter = f;
  renderKalimat(f);

  if (doScroll) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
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
  if (!main) return;

  main.innerHTML = "";
  const filtered =
    filter === "all" ? kalQ : kalQ.filter((q) => q.filter === filter);
  let lastSi = -1;

  filtered.forEach((q, li) => {
    if (q.si !== lastSi) {
      lastSi = q.si;
      const sec = currentKalData.sections[lastSi - 1]; // section_index 1-based to array index 0-based
      if (sec) {
        main.innerHTML += `<div class="kal-sec-hd">
          <div class="kal-sec-badge">${sec.badge}</div>
          <div class="kal-sec-title">${sec.title}</div>
          <div class="kal-sec-cnt">${sec.count} soal</div>
        </div>`;
      }
    }

    const card = document.createElement("div");
    card.className = "qcard";
    card.id = `kc-${q.gi}`;
    if (kalAnswered[q.gi] !== undefined) {
      card.classList.add(kalAnswered[q.gi] ? "ok" : "bad");
    }

    const labels = ["A", "B", "C", "D"];
    const opts = q.opts
      .map((o, i) => {
        const isAnswered = kalAnswered[q.gi] !== undefined;
        let cls = "opt2";
        if (isAnswered) {
          if (i === q.ans) cls += " corr";
          else if (i === kalQ[q.gi].selectedIdx && !kalAnswered[q.gi])
            cls += " wrng";
        }
        return `<button class="${cls}" id="ko-${q.gi}-${i}" onclick="selectKal(${q.gi},${i},${q.ans})" ${isAnswered ? "disabled" : ""}>
        <span class="opt2-lbl">${labels[i]}</span>
        <span>${o}</span>
      </button>`;
      })
      .join("");

    card.innerHTML = `
      <div class="qtop">
        <span class="qno">${q.gi + 1}</span>
        <div class="qbody">
          <div class="qtext">${q.q}</div>
        </div>
      </div>
      <div class="opts2">${opts}</div>
      <div class="fb2" id="kfb-${q.gi}"></div>
    `;
    main.appendChild(card);
  });

  // Update status for already answered questions
  Object.keys(kalAnswered).forEach((gi) => {
    const q = kalQ[gi];
    if (!q) return;
    const card = document.getElementById("kc-" + gi);
    if (!card) return;
    card.classList.add(kalAnswered[gi] ? "ok" : "bad");

    for (let i = 0; i < q.opts.length; i++) {
      const b = document.getElementById(`ko-${gi}-${i}`);
      if (!b) continue;
      b.disabled = true;
      if (i === q.ans) b.classList.add("corr");
      else if (i === q.selectedIdx && !kalAnswered[gi]) b.classList.add("wrng");
    }

    const fb = document.getElementById("kfb-" + gi);
    if (
      fb &&
      !fb.className.includes("corr") &&
      !fb.className.includes("wrng")
    ) {
      fb.className = "fb2 " + (kalAnswered[gi] ? "corr" : "wrng");
      fb.textContent = kalAnswered[gi]
        ? "✓ Benar!"
        : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][q.ans]}`;
    }
  });
}

/* ── Select Kalimat Answer ── */
function selectKal(gi, sel, cor) {
  if (kalAnswered[gi] !== undefined) return;

  kalAnswered[gi] = sel === cor;
  kalQ[gi].selectedIdx = sel;

  if (kalAnswered[gi]) kalCorrect++;
  kalAnsweredN++;

  // Disable all buttons for this question
  for (let i = 0; i < kalQ[gi].opts.length; i++) {
    const b = document.getElementById(`ko-${gi}-${i}`);
    if (b) b.disabled = true;
  }

  // Highlight selected answer
  const sb = document.getElementById(`ko-${gi}-${sel}`);
  if (sb) sb.classList.add(kalAnswered[gi] ? "corr" : "wrng");

  // If wrong, highlight correct answer
  if (!kalAnswered[gi]) {
    const cb = document.getElementById(`ko-${gi}-${cor}`);
    if (cb) cb.classList.add("corr");
  }

  // Update card style
  const card = document.getElementById(`kc-${gi}`);
  if (card) card.classList.add(kalAnswered[gi] ? "ok" : "bad");

  // Update feedback
  const fb = document.getElementById(`kfb-${gi}`);
  if (fb) {
    fb.className = "fb2 " + (kalAnswered[gi] ? "corr" : "wrng");
    fb.textContent = kalAnswered[gi]
      ? "✓ Benar!"
      : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][cor]}`;
  }

  updateKalLive();

  // Save progress
  const saved = lsGet(LS_KAL_STATE);
  saved[currentKalKey] = { kalQ, kalAnswered };
  lsSet(LS_KAL_STATE, saved);
}

/* ── Update Live Score ── */
function updateKalLive() {
  const total = kalQ.length;
  const liveEl = document.getElementById("kal-live");
  const ansEl = document.getElementById("kal-ans");
  const stickyEl = document.getElementById("kal-sticky-txt");
  const progEl = document.getElementById("kal-prog");

  if (liveEl) liveEl.textContent = kalCorrect;
  if (ansEl) ansEl.textContent = kalAnsweredN;
  if (stickyEl) stickyEl.textContent = `${kalAnsweredN} / ${total} dijawab`;
  if (progEl)
    progEl.style.width = (total > 0 ? (kalAnsweredN / total) * 100 : 0) + "%";
}

/* ── Submit Kalimat ── */
function submitKalimat() {
  const total = kalQ.length;
  const skip = total - kalAnsweredN;
  const warn = document.getElementById("kal-warn");

  if (skip > 0) {
    warn.style.display = "block";
    warn.className = "warn show";
    warn.textContent = `⚠️ ${skip} soal belum dijawab — dihitung salah.`;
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
    msg = "Review Baca Hanzi untuk set ini dulu, lalu coba lagi.";
  } else {
    grade = "🔄 Review Lebih Banyak Dulu";
    msg = "Kembali ke Quiz dan Baca Hanzi, lalu coba lagi. Pasti bisa!";
  }

  document.getElementById("kr-grade").textContent = grade;
  document.getElementById("kr-msg").textContent = msg;

  const res = document.getElementById("kal-res");
  res.classList.add("show");
  res.scrollIntoView({ behavior: "smooth", block: "center" });

  document.getElementById("kal-prog").style.width = "100%";

  if (currentKalKey) saveKalScore(currentKalKey, kalCorrect);

  const kb = document.getElementById("ks-" + currentKalKey);
  if (kb) {
    kb.textContent = `${kalCorrect}/${total}`;
    kb.className = "status " + (kalCorrect >= 80 ? "done" : "new");
  }
}

/* ── Confirm Retry Kalimat ── */
function confirmRetryKalimat() {
  const desc = document.getElementById("retry-confirm-desc");
  if (desc)
    desc.textContent =
      "Soal akan diacak ulang dan skor latihan ini akan direset.";

  const btn = document.getElementById("retry-confirm-btn");
  if (btn)
    btn.onclick = () => {
      closeRetryConfirm();
      retryKalimat();
    };

  const modal = document.getElementById("retry-confirm-modal");
  if (modal) modal.classList.add("active");
}

function closeRetryConfirm() {
  const modal = document.getElementById("retry-confirm-modal");
  if (modal) modal.classList.remove("active");
}

/* ── Retry Kalimat ── */
function retryKalimat() {
  const resEl = document.getElementById("kal-res");
  if (resEl) resEl.classList.remove("show");

  const warnEl = document.getElementById("kal-warn");
  if (warnEl) {
    warnEl.style.display = "none";
    warnEl.classList.remove("show");
  }

  const saved = lsGet(LS_KAL_STATE);
  delete saved[currentKalKey];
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

  setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
}

function closeKalimat() {
  backToLayer("layer-kalimat");
}

/* ── Render Kalimat List (layer) ── */
let _kalSetsCache = null;

async function renderKalList() {
  const grid = document.getElementById("kal-list-grid");
  if (!grid) return;

  if (!_kalSetsCache) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

    const { data, error } = await supa
      .from("kalimat_sets")
      .select("key, title, sub, hsk_level")
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });

    if (error || !data) {
      grid.innerHTML =
        '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat — cek koneksi</div>';
      return;
    }
    _kalSetsCache = data;
  }

  grid.innerHTML = _kalSetsCache
    .map((s) => {
      const hsk = `hsk${s.hsk_level}`;
      const scoreVal = kalScores[s.key];
      const statusTxt = scoreVal !== undefined ? `${scoreVal}/100` : "Belum";
      const statusCls =
        scoreVal !== undefined ? (scoreVal >= 80 ? "done" : "new") : "new";

      return `<div class="item-card" data-hsk="${hsk}" onclick="startKalimat('${s.key}')">
      <div class="item-card-top">
        <span class="day-badge">HSK ${s.hsk_level}</span>
        <span class="status ${statusCls}" id="ks-${s.key}">${statusTxt}</span>
      </div>
      <div class="item-title">${escapeHtml(s.title)}</div>
      <div class="item-desc">${escapeHtml(s.sub)}</div>
      <div class="item-meta">
        <span class="item-date">100 soal · 4 tipe</span>
        <button class="btn-open" onclick="event.stopPropagation();startKalimat('${s.key}')">Mulai →</button>
      </div>
    </div>`;
    })
    .join("");

  const activePill = document.querySelector(
    "#hsk-filter-kalimat .hsk-pill.active",
  );
  if (activePill) {
    const txt = activePill.textContent.trim().toLowerCase().replace(/\s+/g, "");
    filterHSK("kalimat", txt === "semua" ? "all" : txt, activePill);
  }
}

// Helper function untuk escape HTML
function escapeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// Export functions that need to be globally accessible
window.startKalimat = startKalimat;
window.filterKalTab = filterKalTab;
window.setFilter = setFilter;
window.selectKal = selectKal;
window.submitKalimat = submitKalimat;
window.confirmRetryKalimat = confirmRetryKalimat;
window.closeRetryConfirm = closeRetryConfirm;
window.retryKalimat = retryKalimat;
window.closeKalimat = closeKalimat;
window.renderKalList = renderKalList;
