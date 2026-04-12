/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   HANZI.JS — Baca Kalimat Hanzi Engine
   v6 — tampilan saja, tanpa score & progress tracking
   ============================================================ */

let currentHanziData = null;
let currentHanziKey = null;
let hState = [];

const _hanziCache = {};

/* ── Load Hanzi from Supabase ── */
async function loadHanziFromDB(key) {
  if (_hanziCache[key]) return _hanziCache[key];

  const [metaRes, itemsRes] = await Promise.all([
    supa
      .from("hanzi_sets")
      .select("title, sub, description")
      .eq("key", key)
      .single(),
    supa
      .from("hanzi_items")
      .select("section_label, section_tag, hanzi, pinyin, arti")
      .eq("hanzi_key", key)
      .order("sort_order"),
  ]);

  if (itemsRes.error)
    throw new Error("Gagal load hanzi " + key + ": " + itemsRes.error.message);
  if (!itemsRes.data || itemsRes.data.length === 0)
    throw new Error("Tidak ada data hanzi untuk key: " + key);

  if (metaRes.error)
    throw new Error(
      "Gagal load meta hanzi " + key + ": " + metaRes.error.message,
    );

  const title = metaRes.data?.title ?? key;
  const sub = metaRes.data?.sub ?? "";

  const sectionsMap = {};
  const sectionOrder = [];
  for (const row of itemsRes.data) {
    const lbl = row.section_label;
    if (!sectionsMap[lbl]) {
      sectionsMap[lbl] = { label: lbl, tag: row.section_tag, items: [] };
      sectionOrder.push(lbl);
    }
    sectionsMap[lbl].items.push({
      hz: row.hanzi,
      py: row.pinyin,
      id: row.arti,
    });
  }

  const result = {
    title,
    sub,
    sections: sectionOrder.map((lbl) => sectionsMap[lbl]),
  };
  _hanziCache[key] = result;
  return result;
}

/* ── Start Hanzi ── */
async function startHanzi(key) {
  currentHanziKey = key;
  closeLayer("layer-hanzi", true);
  showScreen("hanzi-screen");

  document.getElementById("hanzi-title").textContent = "Memuat...";
  document.getElementById("hanzi-sub").textContent = "";
  window.scrollTo(0, 0);

  try {
    currentHanziData = await loadHanziFromDB(key);
  } catch (err) {
    showToast("Gagal memuat hanzi. Cek koneksi kamu.", "err");
    backToDash();
    return;
  }

  document.getElementById("hanzi-title").textContent = currentHanziData.title;
  document.getElementById("hanzi-sub").textContent = currentHanziData.sub;

  const totalItems = currentHanziData.sections.reduce(
    (acc, sec) => acc + sec.items.length,
    0,
  );
  hState = new Array(totalItems).fill(0);

  renderHanzi();
}

/* ── Render Hanzi ── */
function renderHanzi() {
  const main = document.getElementById("hanzi-main");
  main.innerHTML = "";
  let gi = 0;

  currentHanziData.sections.forEach((sec) => {
    const sd = document.createElement("div");
    sd.innerHTML = `<div class="h-sec-label"><span>${sec.tag}</span>${sec.label}</div>`;

    const grid = document.createElement("div");
    grid.className = "h-grid";

    sec.items.forEach((item) => {
      const i = gi++;
      const card = document.createElement("div");
      card.className =
        "h-card" +
        (hState[i] === 1 ? " step1" : hState[i] === 2 ? " step2" : "");
      card.id = "hc-" + i;
      card.onclick = () => advanceH(i);

      const pyShow = hState[i] >= 1 ? " show" : "";
      const artiShow = hState[i] >= 2 ? " show" : "";

      card.innerHTML =
        `<span class="h-card-num">${i + 1}</span>` +
        `<div class="h-hz">${item.hz}</div>` +
        `<div class="h-py${pyShow}" id="hpy-${i}">${colorPy(item.py)}</div>` +
        `<div class="h-arti${artiShow}" id="har-${i}">🇮🇩 ${item.id}</div>` +
        `<div class="h-hint">ketuk untuk buka</div>`;

      grid.appendChild(card);
    });

    sd.appendChild(grid);
    main.appendChild(sd);
  });
}

/* ── Advance Card Step ── */
function advanceH(i) {
  const card = document.getElementById("hc-" + i);
  const hzEl = card?.querySelector(".h-hz");

  // Sudah step2: ketuk lagi = putar ulang TTS saja, state tidak berubah
  if (hState[i] >= 2) {
    if (hzEl) speakMandarin(hzEl.textContent, 0.75);
    return;
  }

  hState[i]++;
  if (hState[i] === 1) {
    if (hzEl) speakMandarin(hzEl.textContent, 0.75);
  }

  card.className = "h-card" + (hState[i] === 1 ? " step1" : " step2");

  if (hState[i] >= 1) document.getElementById("hpy-" + i).classList.add("show");
  if (hState[i] >= 2) document.getElementById("har-" + i).classList.add("show");

  const hint = card.querySelector(".h-hint");
  if (hint) hint.style.display = "none";
}

/* ── Reset Hanzi ── */
function resetHanzi() {
  const totalItems = currentHanziData
    ? currentHanziData.sections.reduce((acc, sec) => acc + sec.items.length, 0)
    : 0;

  hState = new Array(totalItems).fill(0);
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderHanzi();
}

/* ── Close Hanzi ── */
function closeHanzi() {
  speechSynthesis.cancel();
  backToLayer("layer-hanzi");
}

/* ── Progress helper (stub) ── */
function renderHanziProgress() {}

/* ── Hitung berapa quiz harian HSK tertentu yang sudah selesai ── */
function _quizDoneCountByHSKHanzi(hskLevel) {
  if (!_quizSetsCache) return 0;
  return _quizSetsCache.filter(
    (q) => q.hsk_level === hskLevel && quizScores[q.key] !== undefined,
  ).length;
}

/* ── Render Hanzi List (layer) ── */
async function renderHanziList() {
  const grid = document.getElementById("hanzi-list-grid");
  if (!grid) return;

  const cacheComplete =
    _hanziSetsCache && _hanziSetsCache[0]?.description !== undefined;

  if (!cacheComplete) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

    const { data, error } = await supa
      .from("hanzi_sets")
      .select(
        "key, title, sub, description, badge, hsk_level, sort_order, unlock_after",
      )
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });

    if (error) {
      grid.innerHTML = `<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat: ${error.message}</div>`;
      return;
    }
    if (!data || data.length === 0) {
      grid.innerHTML =
        '<div style="text-align:center;padding:40px;color:var(--dim);">Belum ada data set hanzi</div>';
      return;
    }
    _hanziSetsCache = data;
  }

  // Pastikan _quizSetsCache terisi — fetch jika belum ada
  if (!_quizSetsCache) {
    const { data: qData } = await supa
      .from("quiz_sets")
      .select("key, hsk_level")
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });
    if (qData) _quizSetsCache = qData;
  }

  grid.innerHTML = _hanziSetsCache
    .map((s) => {
      const hsk = `hsk${s.hsk_level}`;
      const badge = s.badge || (s.hsk_level ? `HSK ${s.hsk_level}` : "HSK");
      const desc = s.description || s.sub || "100 Kalimat Kumulatif";
      const quizDone = _quizDoneCountByHSKHanzi(s.hsk_level);
      const isLocked = s.unlock_after > 0 && quizDone < s.unlock_after;

      const lockedOnclick = `showToast('Selesaikan Quiz ${s.unlock_after} untuk membuka ini!', 'warn')`;
      return `<div class="item-card${isLocked ? " locked" : ""}" data-hsk="${hsk}" onclick="${isLocked ? lockedOnclick : `startHanzi('${s.key}')`}">
  <div class="item-card-top"><span class="day-badge">${badge}</span></div>
  <div class="item-title">${s.title || s.key}</div>
  <div class="item-desc">${desc}</div>
  <div class="item-meta">
    <span class="item-date">100 Kalimat Kumulatif</span>
    <button class="btn-open" onclick="event.stopPropagation();${isLocked ? lockedOnclick : `startHanzi('${s.key}')`}">${isLocked ? "🔒" : "Buka"}</button>
  </div>
</div>`;
    })
    .join("");

  // Support dropdown (baru) dan pill (lama)
  const activeItem = document.querySelector(
    "#hsk-filter-hanzi .hsk-dropdown-item.active",
  );
  if (activeItem) {
    const level = activeItem.dataset.level || "all";
    filterHSK("hanzi", level, null);
  } else {
    const activePill = document.querySelector(
      "#hsk-filter-hanzi .hsk-pill.active",
    );
    if (activePill) {
      const txt = activePill.textContent
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
      filterHSK("hanzi", txt === "semua" ? "all" : txt, activePill);
    }
  }
}