/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   HANZI.JS — Baca Kalimat Hanzi Engine
   v5 — title & sub diambil dari hanzi_sets saja (bukan hanzi_items)
   ============================================================ */

let currentHanziData = null;
let currentHanziKey = null;
let hState = [];
let hDone = 0;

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

  // 1. Mulai dari localStorage
  const saved = lsGet(LS_HAN);
  if (saved[key] && Array.isArray(saved[key])) {
    hState = saved[key];
    while (hState.length < totalItems) hState.push(0);
  } else {
    hState = new Array(totalItems).fill(0);
  }

  // 2. Selalu fetch dari Supabase jika login
  //    supaya reset & progress dari device lain ter-sync
  if (currentUser) {
    try {
      const { data } = await supa
        .from("user_scores")
        .select("score, meta")
        .eq("user_id", currentUser.id)
        .eq("type", "hanzi")
        .eq("key", key)
        .maybeSingle();

      if (data?.meta?.hState && Array.isArray(data.meta.hState)) {
        const remote = data.meta.hState;
        const remoteAllZero = remote.every((v) => v === 0);

        if (remoteAllZero) {
          // Device lain sudah reset — ikuti remote
          hState = new Array(totalItems).fill(0);
        } else {
          // Merge: ambil nilai tertinggi per kartu
          hState = Array.from(
            { length: Math.max(totalItems, remote.length) },
            (_, i) => Math.max(hState[i] || 0, remote[i] || 0),
          );
        }

        // Update localStorage
        const ls = lsGet(LS_HAN);
        ls[key] = hState;
        lsSet(LS_HAN, ls);
      }
    } catch (e) {
      console.warn("hanzi restore error:", e);
    }
  }

  hDone = hState.filter((s) => s >= 1).length;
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

  updateHStats();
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
    hDone++;
    if (hzEl) speakMandarin(hzEl.textContent, 0.75);
  }

  card.className = "h-card" + (hState[i] === 1 ? " step1" : " step2");

  if (hState[i] >= 1) document.getElementById("hpy-" + i).classList.add("show");
  if (hState[i] >= 2) document.getElementById("har-" + i).classList.add("show");

  const hint = card.querySelector(".h-hint");
  if (hint) hint.style.display = "none";

  updateHStats();

  // Simpan state sementara ke localStorage
  const saved = lsGet(LS_HAN);
  saved[currentHanziKey] = hState;
  lsSet(LS_HAN, saved);
  updateDailyProgress();

  // Simpan score 100 ke Supabase saat semua kartu selesai
  if (currentUser && hDone >= hState.length) {
    hanziScores[currentHanziKey] = 100;
    showXPToast(36, "Hanzi selesai");
    upsertScore("hanzi", currentHanziKey, 100).then(() => {
      updateHanziDashboard();
    });
  }
}

/* ── Update Stats ── */
function updateHStats() {
  const total = hState.length;
  document.getElementById("h-done").textContent = hDone;
  document.getElementById("h-left").textContent = total;
  document.getElementById("h-prog").style.width =
    total > 0 ? (hDone / total) * 100 + "%" : "0%";
  const txt = `${hDone} dari ${total} selesai`;
  document.getElementById("h-prog-txt").textContent = txt;
  const stickyTxt = document.getElementById("hanzi-sticky-txt");
  if (stickyTxt) stickyTxt.textContent = txt;
}

/* ── Simpan hState ke Supabase (dipanggil saat tutup) ── */
async function _hanziSaveState() {
  if (!currentUser || !currentHanziKey || !hState.length) return;

  const score =
    hDone >= hState.length ? 100 : Math.round((hDone / hState.length) * 100);

  hanziScores[currentHanziKey] = score;

  await supa.from("user_scores").upsert(
    {
      user_id: currentUser.id,
      type: "hanzi",
      key: currentHanziKey,
      score,
      meta: { hState: [...hState] },
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,type,key" },
  );
}

/* ── Reset Hanzi ── */
function resetHanzi() {
  const totalItems = currentHanziData
    ? currentHanziData.sections.reduce((acc, sec) => acc + sec.items.length, 0)
    : 0;

  hState = new Array(totalItems).fill(0);
  hDone = 0;

  // Hapus dari localStorage
  const saved = lsGet(LS_HAN);
  delete saved[currentHanziKey];
  lsSet(LS_HAN, saved);

  // Upsert state kosong ke Supabase
  // supaya device lain tahu sudah di-reset saat buka berikutnya
  if (currentUser) {
    delete hanziScores[currentHanziKey];
    supa
      .from("user_scores")
      .upsert(
        {
          user_id: currentUser.id,
          type: "hanzi",
          key: currentHanziKey,
          score: 0,
          meta: { hState: new Array(totalItems).fill(0) },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,type,key" },
      )
      .then(() => updateHanziDashboard());
  }
  updateDailyProgress();
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderHanzi();
  if (_hanziSetsCache) renderHanziList();
}

/* ── Close Hanzi ── */
function closeHanzi() {
  speechSynthesis.cancel();
  _hanziSaveState().catch((e) => console.warn("hanzi save on close error:", e));
  backToLayer("layer-hanzi");
}

/* ── Update Hanzi Progress on Dashboard ── */
async function updateHanziDashboard() {
  if (!HANZI_KEYS.length) await initKeys();
  const total = _hanziSetsCache ? _hanziSetsCache.length : HANZI_KEYS.length;
  const done = Object.values(hanziScores).filter((sc) => sc >= 100).length;

  const valEl = document.getElementById("mc-hanzi-val");
  const fillEl = document.getElementById("mc-hanzi-fill");
  if (valEl) valEl.textContent = `${done} / ${total || "?"}`;
  if (fillEl)
    fillEl.style.width = total > 0 ? (done / total) * 100 + "%" : "0%";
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
      const isDone = hanziScores[s.key] >= 100;
      const quizDone = _quizDoneCountByHSKHanzi(s.hsk_level);
      const isLocked = s.unlock_after > 0 && quizDone < s.unlock_after;
      const doneTag =
        isDone && !isLocked
          ? `<span class="item-done-tag">✓ Selesai</span>`
          : "";

      const lockedOnclick = `showToast('Selesaikan Quiz ${s.unlock_after} untuk membuka ini!', 'warn')`;
      return `<div class="item-card${isLocked ? " locked" : ""}" data-hsk="${hsk}" onclick="${isLocked ? lockedOnclick : `startHanzi('${s.key}')`}">
  <div class="item-card-top"><span class="day-badge">${badge}</span>${doneTag}</div>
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

/* ══════════════════════════════════════════════════════════════
   HANZI SPEAKING MODE
   Ambil 15 kalimat sekuensial berputar dari set yang sedang dibuka.
   Inject langsung ke fcCards — pakai fc-screen tanpa DB query baru.
   Offset sesi disimpan di localStorage per hanzi key.
   ══════════════════════════════════════════════════════════════ */

const LS_HANZI_SPK_OFFSET = "hsk_hanzi_spk_offset";
const HANZI_SPK_SESSION_SIZE = 15;

function startHanziSpeaking(key) {
  /* Pastikan data sudah di-cache oleh startHanzi() */
  const data = _hanziCache[key];
  if (!data) {
    showToast("Buka Baca Hanzi dulu sebelum Speaking.", "warn");
    return;
  }

  /* Flatten semua kalimat dari semua section */
  const allItems = [];
  data.sections.forEach((sec) => {
    sec.items.forEach((item) => allItems.push(item));
  });

  if (!allItems.length) {
    showToast("Tidak ada kalimat untuk sesi speaking.", "warn");
    return;
  }

  /* Hitung offset sesi — sekuensial berputar per 15 */
  const offsets = lsGet(LS_HANZI_SPK_OFFSET);
  const currentOffset = offsets[key] ?? 0;
  const total = allItems.length;
  const size  = Math.min(HANZI_SPK_SESSION_SIZE, total);

  /* Ambil 15 kalimat mulai dari offset, wrap-around */
  const session = [];
  for (let i = 0; i < size; i++) {
    session.push(allItems[(currentOffset + i) % total]);
  }

  /* Simpan offset berikutnya */
  offsets[key] = (currentOffset + size) % total;
  lsSet(LS_HANZI_SPK_OFFSET, offsets);

  /* Format ke struktur fcCards */
  const cards = session.map((item, idx) => ({
    hz:   item.hz,
    py:   item.py,
    id:   item.id,
    _id:  `hspk_${key}_${(currentOffset + idx) % total}`,
    _srs: null,
  }));

  /* Inject ke flashcard engine */
  _startFCWithCards(cards, {
    key:   "hanzi-speaking",
    title: data.title,
    sub:   `Speaking · ${size} kalimat · Sesi ${Math.floor(currentOffset / size) + 1}`,
  });
}

/* ── Inject cards langsung ke fc-screen tanpa query DB ── */
function _startFCWithCards(cards, { key, title, sub }) {
  /* Reset semua state flashcard */
  currentFCKey      = key;
  currentFCSetId    = null;
  fcCards           = cards;
  fcIdx             = 0;
  fcFlipState       = 0;
  _fcUniqueTotal    = cards.length;
  _fcHafal          = 0;
  _fcLupa           = 0;
  _fcLupaIds        = new Set();
  _fcPendingReviews = new Map();
  _fcPrevSessionXP  = 0;

  /* Navigasi ke fc-screen */
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.querySelectorAll(".layer").forEach((l) => l.classList.remove("active"));
  document.body.style.overflow = "";
  document.getElementById("fc-screen").classList.add("active");
  _navStack = [{ type: "screen", id: "fc-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  /* Set judul */
  const titleEl = document.getElementById("fc-title");
  const subEl   = document.getElementById("fc-sub");
  if (titleEl) titleEl.textContent = title;
  if (subEl)   subEl.textContent   = sub;

  /* Reset card UI */
  const cardEl = document.getElementById("fc-card");
  if (cardEl) {
    cardEl.style.transition = "none";
    cardEl.classList.remove("flipped-once", "flipped-twice");
    void cardEl.offsetWidth;
    cardEl.style.transition = "";
  }
  const hzEl = document.getElementById("fc-hanzi");
  if (hzEl) hzEl.textContent = "";

  /* Sembunyikan loading & done, tampilkan card */
  const loadEl = document.getElementById("fc-loading");
  if (loadEl) loadEl.style.display = "none";
  document.getElementById("fc-done-wrap").style.display = "none";
  document.getElementById("fc-card-wrap").style.display = "";

  renderFCCard();
}