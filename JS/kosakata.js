/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   KOSAKATA.JS — Daftar Kata (Deck Grid, Isi Deck, Vok Forms)
   FIX: Query .or() diganti dua query terpisah agar tidak 400
   FIX: initGlobalSearchCache pakai pagination agar semua HSK termuat
   ============================================================ */

let kosvokData = [];
let kosvokSearchTerm = "";
let kosAllData = [];
let kosFiltered = [];
let kosInitialized = false;
let kosCurrentSetId = null;
let kosCurrentDayNum = null;
let kosCurrentTitle = "";
let kosSetsCache = null;
let _kosActiveHSK = "all";

/* ── HSK Filter for Kos Deck Grid ── */
function filterKosHSK(level) {
  _kosActiveHSK = level;
  _applyKosDeckFilter();
}

function _applyKosDeckFilter() {
  const grid = document.getElementById("kos-deck-grid");
  if (!grid) return;
  const searchTerm = (document.getElementById("kos-global-search")?.value || "")
    .toLowerCase()
    .trim();
  if (searchTerm) return;
  grid.querySelectorAll(".item-card[data-hsk]").forEach((card) => {
    card.style.display =
      _kosActiveHSK === "all" || card.dataset.hsk === _kosActiveHSK
        ? ""
        : "none";
  });
}

/* ══════════════════════════════════════════════════════════════
   GLOBAL WORD SEARCH
══════════════════════════════════════════════════════════════ */
let _globalSearchCache = null;
let _globalSearchTimer = null;

/* FIX: Pisah query jadi dua — default sets + own sets — hindari .or()
   FIX: Fetch flashcard_cards pakai pagination (1000/page) agar semua HSK termuat
   FIX: Expose _initGlobalSearchCachePromise agar tidak ada parallel double-fetch */
let _initGlobalSearchCachePromise = null;

async function initGlobalSearchCache() {
  if (_globalSearchCache) return;
  // Deduplicate: kalau sedang di-fetch, tunggu promise yang sama
  if (_initGlobalSearchCachePromise) return _initGlobalSearchCachePromise;

  _initGlobalSearchCachePromise = (async () => {
    const userId = currentUser?.id;
    let sets = [];

    /* Query 1: default sets */
    const { data: defaultSets, error: e1 } = await supa
      .from("flashcard_sets")
      .select("id, badge, title, hsk_level")
      .eq("is_default", true)
      .order("id", { ascending: true });

    if (!e1 && defaultSets) sets = [...defaultSets];

    /* Query 2: sets milik user (jika login) */
    if (userId) {
      const { data: ownSets, error: e2 } = await supa
        .from("flashcard_sets")
        .select("id, badge, title, hsk_level")
        .eq("created_by", userId)
        .order("id", { ascending: true });

      if (!e2 && ownSets) {
        const existingIds = new Set(sets.map((s) => s.id));
        ownSets.forEach((s) => {
          if (!existingIds.has(s.id)) sets.push(s);
        });
      }
    }

    if (!sets.length) return;

    /* Buat map setId -> hsk_level untuk inject ke tiap kartu */
    const setHskMap = {};
    sets.forEach((s) => {
      setHskMap[s.id] = s.hsk_level || 1;
    });

    const setIds = sets.map((s) => s.id);

    /* FIX UTAMA: Pagination — fetch 1000 kartu per halaman
       Supabase default limit 1000, tanpa ini HSK 4-6 terpotong */
    const PAGE = 1000;
    let from = 0;
    let allCards = [];

    while (true) {
      const { data, error } = await supa
        .from("flashcard_cards")
        .select("*")
        .in("set_id", setIds)
        .order("set_id", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);

      if (error || !data || data.length === 0) break;

      allCards = allCards.concat(data);
      if (data.length < PAGE) break; // halaman terakhir
      from += PAGE;
    }

    if (allCards.length) {
      /* Inject hsk_level ke tiap kartu agar bisa dipakai filter nanti */
      _globalSearchCache = allCards.map((c) => ({
        ...c,
        hsk_level: setHskMap[c.set_id] || 1,
      }));
    }
  })();

  return _initGlobalSearchCachePromise;
}

/* ── Warm-up: init cache di background setelah user login / app start ──
   Dipanggil dari auth.js setelah login sukses, dan dari initApp setelah
   initKeys() selesai — sehingga saat user pertama kali mengetik di search,
   data sudah siap di memori tanpa delay. */
function warmUpGlobalSearchCache() {
  if (_globalSearchCache || _initGlobalSearchCachePromise) return;
  // Fire-and-forget — tidak blokir apapun
  initGlobalSearchCache().catch(() => {
    // Reset promise supaya bisa dicoba lagi nanti
    _initGlobalSearchCachePromise = null;
  });
}

/* Deteksi apakah query adalah bahasa Indonesia (bukan hanzi/pinyin) */
function _isIndonesianQuery(raw) {
  if (/[\u4e00-\u9fff]/.test(raw)) return false; // ada hanzi
  if (/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/i.test(raw)) return false; // tone mark
  if (/[a-z]+[1-5]/i.test(raw)) return false; // pinyin angka: ma1, ni3
  return true;
}

async function onKosGlobalSearch() {
  const input = document.getElementById("kos-global-search");
  const clearBtn = document.getElementById("kos-global-clear");
  if (clearBtn) clearBtn.style.display = input?.value ? "" : "none";
  clearTimeout(_globalSearchTimer);
  _globalSearchTimer = setTimeout(() => _runKosGlobalSearch(), 200);
}

async function _runKosGlobalSearch() {
  const input = document.getElementById("kos-global-search");
  const resultsEl = document.getElementById("kos-global-results");
  const deckSection = document.getElementById("kos-deck-section");
  const hskFilter = document.getElementById("hsk-filter-kos");

  // FIX: hapus deckSection dari guard — bisa null kalau dipanggil dari search-screen
  if (!input || !resultsEl) return;

  const raw = input.value.trim();

  if (!raw) {
    resultsEl.style.display = "none";
    if (deckSection) deckSection.style.display = "";
    if (hskFilter) hskFilter.style.display = "";
    return;
  }

  if (deckSection) deckSection.style.display = "none";
  if (hskFilter) hskFilter.style.display = "none";
  resultsEl.style.display = "";

  if (!_globalSearchCache) {
    // Cache belum siap (warm-up belum selesai atau user belum login saat init)
    // Tampilkan loading hanya saat ini, fetch sekarang
    resultsEl.innerHTML =
      '<div style="text-align:center;padding:32px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat kosakata...</div>';
    await initGlobalSearchCache();
  }
  if (!_globalSearchCache) {
    resultsEl.innerHTML =
      '<div style="text-align:center;padding:32px;color:var(--dim);">Gagal memuat data.</div>';
    return;
  }

  const q = raw.toLowerCase();
  const queryTokens = _buildQueryTokens(raw);
  const hasTone = queryTokens.some((t) => t.toned !== null);
  const isID = _isIndonesianQuery(raw);

  const results = _globalSearchCache.filter((c) => {
    const hanzi = (c.hanzi || "").toLowerCase();
    const arti = (c.arti || "").toLowerCase();
    const py = c.pinyin || "";

    if (hanzi.includes(q)) return true;

    if (hasTone) {
      if (_matchPinyinTokens(py, queryTokens)) return true;
    } else {
      const pyLower = py.toLowerCase();
      const qStrip = _stripTones(q);
      const queryParts = qStrip.split(/\s+/).filter(Boolean);
      const syllables = _stripTones(pyLower).split(/\s+/).filter(Boolean);
      if (queryParts.length > 1) {
        const found = syllables.some((_, i) =>
          queryParts.every((qp, j) => syllables[i + j]?.startsWith(qp)),
        );
        if (found) return true;
      } else {
        if (syllables.some((s) => s.startsWith(qStrip))) return true;
        const syllablesRaw = pyLower.split(/\s+/).filter(Boolean);
        if (syllablesRaw.some((s) => s.startsWith(q))) return true;
      }
    }

    if (isID) {
      const artiWords = arti.split(/[\s\/,;\-\(\)]+/).filter(Boolean);
      const queryParts = q.split(/\s+/).filter(Boolean);
      if (queryParts.length > 1) {
        return artiWords.some((_, i) =>
          queryParts.every((qp, j) => artiWords[i + j]?.startsWith(qp)),
        );
      }
      return artiWords.some((w) => w === q);
    }
    return arti.includes(q);
  });

  if (results.length === 0) {
    resultsEl.innerHTML = `<div style="text-align:center;padding:48px 24px;color:var(--dim);">
      <div style="font-size:32px;margin-bottom:10px;">🔍</div>
      <div style="font-size:14px;">Tidak ditemukan untuk "<strong style="color:var(--txt);">${raw}</strong>"</div>
    </div>`;
    return;
  }

  const deckMap = {};
  if (kosSetsCache)
    kosSetsCache.forEach((s) => {
      deckMap[s.id] = s.badge || s.title;
    });

  resultsEl.innerHTML = `
    <div style="font-size:11px;color:var(--dim);padding:12px 20px 8px;">${results.length} kata ditemukan</div>
    <div id="kos-global-list" style="display:flex;flex-direction:column;gap:6px;padding:0 16px 80px;"></div>`;

  const listEl = document.getElementById("kos-global-list");
  window._globalResults = results;

  /* ── DocumentFragment untuk search results ── */
  const frag = document.createDocumentFragment();

  results.forEach((c, idx) => {
    const deckLabel = deckMap[c.set_id]
      ? `<span style="font-size:9px;background:rgba(232,201,109,0.12);color:var(--gold);border:1px solid rgba(232,201,109,0.25);border-radius:5px;padding:1px 6px;">${deckMap[c.set_id]}</span>`
      : "";

    const item = document.createElement("div");
    item.className = "kos-item";
    item.dataset.gidx = idx;
    item.style.cursor = "pointer";
    item.innerHTML = `
      <div class="kos-hz">${c.hanzi || ""}</div>
      <div class="kos-info">
        <div class="kos-py">${colorPy(c.pinyin || "")}</div>
        <div class="kos-arti">${c.arti || ""}</div>
      </div>
      <div class="kos-meta">${deckLabel}</div>`;

    const hanzi = c.hanzi || "";
    let pressTimer = null;
    let didLongPress = false;
    let startX = 0,
      startY = 0,
      didMove = false;

    item.addEventListener(
      "touchstart",
      (e) => {
        didLongPress = false;
        didMove = false;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        pressTimer = setTimeout(() => {
          if (didMove) return;
          didLongPress = true;
          if (hanzi) speakMandarin(hanzi, 0.7);
          item.style.opacity = "0.6";
          setTimeout(() => {
            item.style.opacity = "";
          }, 300);
        }, 500);
      },
      { passive: true },
    );

    item.addEventListener(
      "touchmove",
      (e) => {
        const dx = Math.abs(e.touches[0].clientX - startX);
        const dy = Math.abs(e.touches[0].clientY - startY);
        if (dx > 8 || dy > 8) {
          didMove = true;
          clearTimeout(pressTimer);
        }
      },
      { passive: true },
    );

    item.addEventListener("touchend", () => {
      clearTimeout(pressTimer);
      if (!didLongPress && !didMove) openKosWordFromGlobal(idx);
    });
    item.addEventListener("mousedown", () => {
      didLongPress = false;
      pressTimer = setTimeout(() => {
        didLongPress = true;
        if (hanzi) speakMandarin(hanzi, 0.7);
        item.style.opacity = "0.6";
        setTimeout(() => {
          item.style.opacity = "";
        }, 300);
      }, 500);
    });
    item.addEventListener("mouseup", () => {
      clearTimeout(pressTimer);
      if (!didLongPress) openKosWordFromGlobal(idx);
    });
    item.addEventListener("mouseleave", () => clearTimeout(pressTimer));
    item.addEventListener("contextmenu", (e) => e.preventDefault());

    frag.appendChild(item);
  });

  listEl.appendChild(frag);
}

function openKosWordFromGlobal(idx) {
  const card = window._globalResults?.[idx];
  if (!card) return;
  const deckMap = {};
  if (kosSetsCache)
    kosSetsCache.forEach((s) => {
      deckMap[s.id] = s.badge || s.title;
    });
  const titleEl = document.getElementById("kos-deck-title");
  if (titleEl) titleEl.textContent = deckMap[card.set_id] || "";
  openKosWord(card);
}

function clearKosGlobalSearch() {
  const input = document.getElementById("kos-global-search");
  if (input) input.value = "";
  const clearBtn = document.getElementById("kos-global-clear");
  if (clearBtn) clearBtn.style.display = "none";
  const resultsEl = document.getElementById("kos-global-results");
  const deckSection = document.getElementById("kos-deck-section");
  if (resultsEl) resultsEl.style.display = "none";
  if (deckSection) deckSection.style.display = "";
  const filterWrap = document.getElementById("hsk-filter-kos");
  if (filterWrap) filterWrap.style.display = "";
}

/* ══════════════════════════════════════════════════════════════
   DECK LOCK — Cek apakah deck N-1 sudah selesai
   "Selesai" = semua kartu deck N-1 ada di user_card_progress
══════════════════════════════════════════════════════════════ */

/* Cache lock status per setId untuk sesi ini */
let _kosLockCache = null; // Map<setId, boolean> — true = LOCKED
let _kosDoneSet = new Set(); // Set<setId> — deck yang semua kartunya sudah direview

async function _buildLockMap(sets) {
  if (!currentUser) return new Map();

  const sorted = [...sets].sort((a, b) => a.id - b.id);
  const allSetIds = sorted.map((s) => s.id);

  /* ──────────────────────────────────────────────────────────
     CHUNKING UNTUK SET IDS (karena 270 ID terlalu besar)
     ────────────────────────────────────────────────────────── */
  const SET_CHUNK_SIZE = 50;
  const setChunks = [];
  for (let i = 0; i < allSetIds.length; i += SET_CHUNK_SIZE) {
    setChunks.push(allSetIds.slice(i, i + SET_CHUNK_SIZE));
  }

  const allCards = [];
  for (const chunk of setChunks) {
    const { data, error } = await supa
      .from("flashcard_cards")
      .select("id, set_id")
      .in("set_id", chunk);
    if (error) {
      console.error("_buildLockMap fetch cards error:", error);
      continue;
    }
    if (data) allCards.push(...data);
  }

  if (allCards.length === 0) return new Map();

  /* Kelompokkan card ids per set */
  const cardsBySet = new Map();
  allCards.forEach((c) => {
    if (!cardsBySet.has(c.set_id)) cardsBySet.set(c.set_id, []);
    cardsBySet.get(c.set_id).push(c.id);
  });

  /* ──────────────────────────────────────────────────────────
     AMBIL PROGRESS USER (tanpa chunking, langsung query)
     ────────────────────────────────────────────────────────── */
  const { data: progress, error: progError } = await supa
    .from("user_card_progress")
    .select("card_id")
    .eq("user_id", currentUser.id);

  if (progError) {
    console.error("_buildLockMap fetch progress error:", progError);
    return new Map();
  }

  const reviewedIds = new Set((progress ?? []).map((p) => p.card_id));

  /* Hitung done set — deck yang semua kartunya sudah direview */
  _kosDoneSet.clear();
  sorted.forEach((s) => {
    const cards = cardsBySet.get(s.id) ?? [];
    if (cards.length > 0 && cards.every((id) => reviewedIds.has(id))) {
      _kosDoneSet.add(s.id);
    }
  });

  /* Hitung lock status tiap deck:
     - Deck pertama (index 0) selalu unlocked
     - Deck N locked jika deck N-1 belum semua kartunya di-review */
  const lockMap = new Map();
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0) {
      lockMap.set(sorted[i].id, false);
      continue;
    }
    const prevSetId = sorted[i - 1].id;
    const prevDone = _kosDoneSet.has(prevSetId);
    lockMap.set(sorted[i].id, !prevDone);
  }

  return lockMap;
}

/* ── Update progress bar Daftar Kata di menu card ── */
function _updateKosProgress(sets) {
  const valEl = document.getElementById("mc-kos-val");
  const fillEl = document.getElementById("mc-kos-fill");
  if (!valEl || !fillEl) return;
  const defaultSets = sets.filter((s) => s.is_default);
  const total = defaultSets.length;
  if (total === 0) return;
  const done = defaultSets.filter((s) => _kosDoneSet.has(s.id)).length;
  const pct = Math.round((done / total) * 100);
  valEl.textContent = `${done} / ${total}`;
  fillEl.style.width = pct + "%";
}

/* ── Refresh progress bar dari luar (dipanggil loadScores & showFCDone) ──
   Rebuild _kosDoneSet dari DB agar progress card di dashboard selalu akurat
   tanpa harus menunggu user buka layer Daftar Kata terlebih dahulu.         */
async function refreshKosDashboardProgress() {
  // Paksa rebuild lock map agar _kosDoneSet selalu fresh dari DB setelah sesi FC
  _kosLockCache = null;
  // Jika cache sudah ada, pakai cache
  if (kosSetsCache) {
    _kosLockCache = await _buildLockMap(kosSetsCache);
    _updateKosProgress(kosSetsCache);
    return;
  }

  // Jika cache belum ada, fetch langsung dari DB (seperti quiz)
  const userId = currentUser?.id;
  let sets = [];

  // Ambil default sets
  const { data: defaultSets, error: e1 } = await supa
    .from("flashcard_sets")
    .select(
      "id, title, description, is_default, created_by, hsk_level, badge, flashcard_cards(count)",
    )
    .eq("is_default", true)
    .order("id", { ascending: true });

  if (!e1 && defaultSets) sets = [...defaultSets];

  // Ambil own sets jika login
  if (userId) {
    const { data: ownSets, error: e2 } = await supa
      .from("flashcard_sets")
      .select(
        "id, title, description, is_default, created_by, hsk_level, badge, flashcard_cards(count)",
      )
      .eq("created_by", userId)
      .order("id", { ascending: true });

    if (!e2 && ownSets) {
      const existingIds = new Set(sets.map((s) => s.id));
      ownSets.forEach((s) => {
        if (!existingIds.has(s.id)) sets.push(s);
      });
    }
  }

  sets.sort((a, b) => a.id - b.id);

  if (!sets.length) return;

  // Simpan ke cache untuk下次
  kosSetsCache = sets;

  // Update total deck di UI
  const kosCountEl = document.getElementById("mc-kos-count");
  if (kosCountEl) kosCountEl.textContent = `${sets.length} Deck tersedia`;

  // Build lock map dan update progress
  _kosLockCache = await _buildLockMap(sets);
  _updateKosProgress(sets);
}

/* ══════════════════════════════════════════════════════════════
   LEVEL 1 — DECK GRID
══════════════════════════════════════════════════════════════ */
async function renderKosDeckGrid() {
  const grid = document.getElementById("kos-deck-grid");
  if (!grid) return;

  // Pakai cache hanya jika keduanya ada.
  // _kosLockCache di-null-kan oleh closeFC() agar done-status selalu fresh
  // setelah user menyelesaikan sesi flashcard.
  if (kosSetsCache && _kosLockCache) {
    buildKosDeckGrid(kosSetsCache, _kosLockCache);
    _updateKosProgress(kosSetsCache);
    return;
  }

  grid.innerHTML =
    '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

  const userId = currentUser?.id;
  let sets = [];

  /* FIX: Pisah jadi dua query, tidak pakai .or() */
  const { data: defaultSets, error: e1 } = await supa
    .from("flashcard_sets")
    .select(
      "id, title, description, is_default, created_by, hsk_level, badge, flashcard_cards(count)",
    )
    .eq("is_default", true)
    .order("id", { ascending: true });

  if (!e1 && defaultSets) sets = [...defaultSets];

  if (userId) {
    const { data: ownSets, error: e2 } = await supa
      .from("flashcard_sets")
      .select(
        "id, title, description, is_default, created_by, hsk_level, badge, flashcard_cards(count)",
      )
      .eq("created_by", userId)
      .order("id", { ascending: true });

    if (e2) console.warn("renderKosDeckGrid ownSets error:", e2);
    if (!e2 && ownSets) {
      const existingIds = new Set(sets.map((s) => s.id));
      ownSets.forEach((s) => {
        if (!existingIds.has(s.id)) sets.push(s);
      });
    }
  }

  sets.sort((a, b) => a.id - b.id);

  if (!sets.length) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat — cek koneksi</div>';
    return;
  }

  kosSetsCache = sets;
  const kosCountEl = document.getElementById("mc-kos-count");
  if (kosCountEl) kosCountEl.textContent = `${sets.length} Deck tersedia`;

  _kosLockCache = await _buildLockMap(sets);

  buildKosDeckGrid(sets, _kosLockCache);
  _updateKosProgress(sets);
}

function buildKosDeckGrid(sets, lockMap) {
  const grid = document.getElementById("kos-deck-grid");
  if (!grid) return;

  /* ── DocumentFragment: render semua card, lalu satu kali insert ke DOM ── */
  const frag = document.createDocumentFragment();

  sets.forEach((s) => {
    const desc = s.description || "";
    const title = s.title.replace("Flashcard", "Daftar Kata");
    const hskNum = s.hsk_level || 1;
    const hskLevel = `hsk${hskNum}`;
    const wordCount = s.flashcard_cards?.[0]?.count ?? 20;
    const badge = s.badge || `HSK ${hskNum}`;
    const isDone = _kosDoneSet.has(s.id);
    const statusTxt = isDone ? `${wordCount}/${wordCount}` : "Belum";
    const statusCls = isDone ? "done" : "new";

    const card = document.createElement("div");
    card.className = "item-card";
    card.dataset.hsk = hskLevel;
    card.innerHTML = `
      <div class="item-card-top"><span class="day-badge">${badge}</span><span class="status ${statusCls}">${statusTxt}</span></div>
      <div class="item-title">${title}</div>
      <div class="item-desc">${desc}</div>
      <div class="item-meta">
        <span class="item-date">${wordCount} Kosakata ⬩ HSK 3.0</span>
        <button class="btn-open">Buka</button>
      </div>`;

    const openFn = () => openKosDeck(s.id, title, desc);
    card.addEventListener("click", openFn);
    card.querySelector(".btn-open").addEventListener("click", (e) => {
      e.stopPropagation();
      openFn();
    });

    frag.appendChild(card);
  });

  /* Satu operasi DOM */
  grid.innerHTML = "";
  grid.appendChild(frag);
  _applyKosDeckFilter();
}

/* ══════════════════════════════════════════════════════════════
   LEVEL 2 — ISI DECK
══════════════════════════════════════════════════════════════ */
async function openKosDeck(setId, title, desc) {
  kosCurrentSetId = setId;
  kosCurrentDayNum = setId;
  kosCurrentTitle = title || "";
  kosInitialized = false;
  kosAllData = [];
  const titleEl = document.getElementById("kos-deck-title");
  const subEl = document.getElementById("kos-deck-sub");
  if (titleEl) titleEl.textContent = title;
  if (subEl) subEl.textContent = desc;
  const search = document.getElementById("kos-search");
  if (search) search.value = "";
  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  document.getElementById("layer-kos-deck").classList.add("active");
  _navStack = _navStack.filter((s) => s.id !== "layer-kos");
  _navStack.push({ type: "layer", id: "layer-kos-deck" });
  _pushAppHistory();

  _updateFlashcardBtn(setId);
  _updateNadaBtn(setId);

  await loadKosDeckData(setId);
}

function _updateFlashcardBtn(setId) {
  const btn = document.getElementById("kos-flashcard-btn");
  if (!btn) return;

  const locked = _kosLockCache?.get(setId) ?? false;

  if (locked) {
    btn.dataset.locked = "1";
    btn.style.opacity = "0.45";
    btn.style.cursor = "not-allowed";
    btn.innerHTML = "🔒 Flashcard";
  } else {
    delete btn.dataset.locked;
    btn.style.opacity = "";
    btn.style.cursor = "";
    btn.innerHTML = "Flashcard";
  }
}

function _updateNadaBtn(setId) {
  const btn = document.getElementById("kos-nada-btn");
  if (!btn) return;

  const locked = _kosLockCache?.get(setId) ?? false;

  if (locked) {
    btn.dataset.locked = "1";
    btn.style.opacity = "0.45";
    btn.style.cursor = "not-allowed";
    btn.innerHTML = "🔒 Latihan Nada";
  } else {
    delete btn.dataset.locked;
    btn.style.opacity = "";
    btn.style.cursor = "";
    btn.innerHTML = "🎵 Latihan Nada";
  }
}

async function loadKosDeckData(setId) {
  const listEl = document.getElementById("kos-list");
  if (!listEl) return;
  listEl.innerHTML =
    '<div class="kos-empty"><span class="spinner"></span></div>';
  const { data, error } = await supa
    .from("flashcard_cards")
    .select("*")
    .eq("set_id", setId)
    .order("id", { ascending: true });
  if (error || !data) {
    listEl.innerHTML =
      '<div class="kos-empty">Gagal memuat — cek koneksi</div>';
    return;
  }
  const personal = (currentUser ? kosvokData : []).filter(
    (c) => c.set_id === setId,
  );
  kosAllData = [...data.filter((c) => !c.added_by), ...personal];
  kosInitialized = true;
  filterKos();
}

function closeKosDeck() {
  document.getElementById("layer-kos-deck").classList.remove("active");
  document.getElementById("layer-kos").classList.add("active");
  _navStack = _navStack.filter((s) => s.id !== "layer-kos-deck");
  _navStack.push({ type: "layer", id: "layer-kos" });
  _pushAppHistory();
}

/* ── Search / Filter ── */
function filterKos() {
  const raw = (document.getElementById("kos-search")?.value || "").trim();
  if (!raw) {
    kosFiltered = [...kosAllData];
    renderKosItems();
    return;
  }
  const q = raw.toLowerCase();
  const queryTokens = _buildQueryTokens(raw);
  const hasTone = queryTokens.some((t) => t.toned !== null);
  const isID = _isIndonesianQuery(raw);

  kosFiltered = kosAllData.filter((c) => {
    const hanzi = (c.hanzi || "").toLowerCase();
    const arti = (c.arti || "").toLowerCase();
    const py = c.pinyin || "";

    if (hanzi.includes(q)) return true;

    if (hasTone) {
      if (_matchPinyinTokens(py, queryTokens)) return true;
    } else {
      const pyLower = py.toLowerCase();
      const qStrip = _stripTones(q);
      const queryParts = qStrip.split(/\s+/).filter(Boolean);
      const syllables = _stripTones(pyLower).split(/\s+/).filter(Boolean);
      if (queryParts.length > 1) {
        // Multi-suku kata: cari urutan berurutan (misal "ni hao", "xie xie")
        const found = syllables.some((_, i) =>
          queryParts.every((qp, j) => syllables[i + j]?.startsWith(qp)),
        );
        if (found) return true;
      } else {
        if (syllables.some((s) => s.startsWith(qStrip))) return true;
        const syllablesRaw = pyLower.split(/\s+/).filter(Boolean);
        if (syllablesRaw.some((s) => s.startsWith(q))) return true;
      }
    }

    if (isID) {
      const artiWords = arti.split(/[\s\/,;\-\(\)]+/).filter(Boolean);
      const queryParts = q.split(/\s+/).filter(Boolean);
      if (queryParts.length > 1) {
        // Multi-kata: cari urutan berurutan (misal "terima kasih", "selamat pagi")
        return artiWords.some((_, i) =>
          queryParts.every((qp, j) => artiWords[i + j]?.startsWith(qp)),
        );
      }
      return artiWords.some((w) => w === q);
    }
    return arti.includes(q);
  });
  renderKosItems();
}

function renderKosItems() {
  const listEl = document.getElementById("kos-list");
  const countEl = document.getElementById("kos-count-label");
  if (!listEl) return;
  if (kosFiltered.length === 0) {
    if (countEl) countEl.style.display = "none";
    listEl.innerHTML =
      '<div class="kos-empty"><div style="font-size:32px;margin-bottom:8px;">🔍</div><div>Tidak ditemukan</div></div>';
    return;
  }
  if (countEl) {
    countEl.style.display = "";
    countEl.textContent = `${kosFiltered.length} kata`;
  }
  window._kosFilteredData = kosFiltered;

  /* ── DocumentFragment: satu kali DOM insert, tidak ada layout thrashing ── */
  const frag = document.createDocumentFragment();

  kosFiltered.forEach((c, idx) => {
    const hasContoh = c.contoh_hanzi || c.contoh_pinyin;

    const item = document.createElement("div");
    item.className = "kos-item";
    item.dataset.idx = idx;
    item.style.cursor = "pointer";

    const hzEl = document.createElement("div");
    hzEl.className = "kos-hz";
    hzEl.textContent = c.hanzi || "";

    const infoEl = document.createElement("div");
    infoEl.className = "kos-info";
    infoEl.innerHTML = `<div class="kos-py">${colorPy(c.pinyin || "")}</div><div class="kos-arti">${c.arti || ""}</div>`;

    const metaEl = document.createElement("div");
    metaEl.className = "kos-meta";
    metaEl.innerHTML = `<span class="kos-no">#${idx + 1}</span>${hasContoh ? '<span class="kos-contoh-dot" title="Ada contoh kalimat">💬</span>' : ""}`;

    item.appendChild(hzEl);
    item.appendChild(infoEl);
    item.appendChild(metaEl);

    /* ── Event listeners langsung ke elemen, bukan via innerHTML+querySelector ── */
    const hanzi = c.hanzi || "";
    let pressTimer = null;
    let didLongPress = false;
    let startX = 0,
      startY = 0,
      didMove = false;

    item.addEventListener(
      "touchstart",
      (e) => {
        didLongPress = false;
        didMove = false;
        startX = e.touches[0].clientX;
        startY = e.touches[0].clientY;
        pressTimer = setTimeout(() => {
          if (didMove) return;
          didLongPress = true;
          if (hanzi) speakMandarin(hanzi, 0.7);
          item.style.opacity = "0.6";
          setTimeout(() => {
            item.style.opacity = "";
          }, 300);
        }, 500);
      },
      { passive: true },
    );

    item.addEventListener(
      "touchmove",
      (e) => {
        const dx = Math.abs(e.touches[0].clientX - startX);
        const dy = Math.abs(e.touches[0].clientY - startY);
        if (dx > 8 || dy > 8) {
          didMove = true;
          clearTimeout(pressTimer);
        }
      },
      { passive: true },
    );

    item.addEventListener("touchend", () => {
      clearTimeout(pressTimer);
      if (!didLongPress && !didMove) openKosWord(_kosFilteredData[idx]);
    });

    item.addEventListener("mousedown", () => {
      didLongPress = false;
      pressTimer = setTimeout(() => {
        didLongPress = true;
        if (hanzi) speakMandarin(hanzi, 0.7);
        item.style.opacity = "0.6";
        setTimeout(() => {
          item.style.opacity = "";
        }, 300);
      }, 500);
    });
    item.addEventListener("mouseup", () => {
      clearTimeout(pressTimer);
      if (!didLongPress) openKosWord(_kosFilteredData[idx]);
    });
    item.addEventListener("mouseleave", () => clearTimeout(pressTimer));
    item.addEventListener("contextmenu", (e) => e.preventDefault());

    frag.appendChild(item);
  });

  /* Satu operasi DOM — tidak ada reflow berulang */
  listEl.innerHTML = "";
  listEl.appendChild(frag);
}

/* ── Open Flashcard from Kos ── */
async function openKosFlashcard() {
  if (!kosCurrentSetId) return;

  const locked = _kosLockCache?.get(kosCurrentSetId) ?? false;

  if (locked) {
    const sorted = (kosSetsCache ?? []).slice().sort((a, b) => a.id - b.id);
    const idx = sorted.findIndex((s) => s.id === kosCurrentSetId);
    const prevDesc = idx > 0 ? sorted[idx - 1].description : "deck sebelumnya";
    showToast(`Selesaikan "${prevDesc}" dulu 🔒`, "err");
    return;
  }

  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  startFC(`fc${kosCurrentSetId}`, kosCurrentSetId);
}

function openKosNada() {
  if (!kosCurrentSetId) return;

  const locked = _kosLockCache?.get(kosCurrentSetId) ?? false;

  if (locked) {
    const sorted = (kosSetsCache ?? []).slice().sort((a, b) => a.id - b.id);
    const idx = sorted.findIndex((s) => s.id === kosCurrentSetId);
    const prevDesc = idx > 0 ? sorted[idx - 1].description : "deck sebelumnya";
    showToast(`Selesaikan "${prevDesc}" dulu 🔒`, "err");
    return;
  }

  startNadaLatihan(kosAllData, kosCurrentTitle);
}

function refreshKosPersonal() {
  if (!kosInitialized || !kosCurrentSetId) return;
  const defaults = kosAllData.filter((c) => !c.added_by);
  const personal = kosvokData.filter((c) => c.set_id === kosCurrentSetId);
  kosAllData = [...defaults, ...personal];
  filterKos();
}

function invalidateKosLockCache() {
  _kosLockCache = null;
}

/* ══════════════════════════════════════════════════════════════
   KOSAKATA PERSONAL
══════════════════════════════════════════════════════════════ */
async function loadKosvok() {
  if (!currentUser) return;
  const { data, error } = await supa
    .from("flashcard_cards")
    .select("*")
    .eq("added_by", currentUser.id)
    .order("id", { ascending: false });
  if (!error && data) {
    kosvokData = data;
    updateAuthUI();
    renderFCPersonalList();
    refreshKosPersonal();
  }
}

function renderFCPersonalList() {
  const listEl = document.getElementById("fc-personal-list");
  const countEl = document.getElementById("fc-personal-count");
  const emptyTxt = document.getElementById("fc-personal-empty-txt");
  if (!listEl) return;
  if (!currentUser) {
    if (countEl) countEl.textContent = "0";
    if (emptyTxt) emptyTxt.textContent = "Login untuk tambah kosakata personal";
    listEl.innerHTML = `<div style="text-align:center;padding:24px;color:var(--dim);font-size:12px;"><div style="font-size:28px;margin-bottom:8px;">🔒</div><div>Login untuk tambah kosakata personal</div><button class="btn-login-now" style="margin-top:12px;" onclick="openAuthModal()">Masuk dengan Google</button></div>`;
    return;
  }
  if (countEl) countEl.textContent = kosvokData.length;
  if (kosvokData.length === 0) {
    listEl.innerHTML = `<div style="text-align:center;padding:24px;color:var(--dim);font-size:12px;"><div style="font-size:28px;margin-bottom:8px;">✨</div><div>Belum ada kosakata personal</div><div style="margin-top:6px;font-size:11px;">Klik "+ Tambah" untuk menambahkan</div></div>`;
    return;
  }
  listEl.innerHTML = kosvokData
    .map(
      (v) => `
    <div class="vok-card" style="margin-bottom:8px;">
      <div class="vok-hanzi">${v.hanzi}</div>
      <div class="vok-info">
        <div class="vok-pinyin">${colorPy(v.pinyin)}</div>
        <div class="vok-arti">${v.arti}</div>
        <div style="font-size:10px;color:var(--gold);margin-top:3px;">📌 Flashcard Set #${v.set_id}</div>
        ${v.catatan ? `<div class="vok-catatan">📝 ${v.catatan}</div>` : ""}
      </div>
    </div>`,
    )
    .join("");
}

/* ══════════════════════════════════════════════════════════════
   LEVEL 3 — DETAIL KATA (contoh kalimat)
══════════════════════════════════════════════════════════════ */

let _kosWordCache = {};
let _currentKosWord = null;

async function openKosWord(card) {
  _currentKosWord = card;
  const subEl = document.getElementById("kos-word-sub");
  const bodyEl = document.getElementById("kos-word-body");

  const deckDesc =
    kosSetsCache?.find((s) => s.id === card.set_id)?.description || "";
  subEl.textContent = deckDesc;

  bodyEl.innerHTML =
    '<div style="text-align:center;padding:60px 20px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat contoh...</div>';

  document.getElementById("layer-kos-word").classList.add("active");
  _navStack.push({ type: "layer", id: "layer-kos-word" });
  _pushAppHistory();

  const _heroHz = card.hanzi || "";

  const _WORD_CLASS_LABEL = {
    noun: "Nomina · 名词 (míngcí)",
    verb: "Verba · 动词 (dòngcí)",
    adj: "Adjektiva · 形容词 (xíngróngcí)",
    adv: "Adverbia · 副词 (fùcí)",
    conj: "Konjungsi · 连词 (liáncí)",
    particle: "Partikel · 助词 (zhùcí)",
    pron: "Pronomina · 代词 (dàicí)",
    num: "Numeralia · 数词 (shùcí)",
    classifier: "Klasifikator · 量词 (liàngcí)",
    prep: "Preposisi · 介词 (jiècí)",
    interj: "Interjeksi · 叹词 (tàncí)",
    onom: "Onomatope · 拟声词 (nǐshēngcí)",
  };
  const wcLabel = _WORD_CLASS_LABEL[card.word_class] || "";

  let html = `
    <div class="kwd-hero" style="position:relative;">
      <button class="kwd-speak-icon" onclick="speakMandarin(document.querySelector('.kwd-hz').textContent, 0.7)" title="Dengar pengucapan">🔊</button>
      <div class="kwd-hz">${_heroHz}</div>
      <div class="kwd-py">${colorPy(card.pinyin || "")}</div>
      <div class="kwd-arti">${card.arti || ""}</div>
      ${wcLabel ? `<div class="kwd-word-class">${wcLabel}</div>` : ""}
      ${card.catatan ? `<div class="kwd-catatan">📝 ${card.catatan}</div>` : ""}
    </div>`;

  const hasBuiltIn = card.contoh_hanzi || card.contoh_pinyin;
  if (hasBuiltIn) {
    html += `
    <div class="kwd-example-card" data-builtin-hz="${(card.contoh_hanzi || "").replace(/"/g, "&quot;")}" style="margin:16px 16px 0;cursor:pointer;">
      ${card.contoh_hanzi ? `<div class="kwd-ex-hz">${card.contoh_hanzi}</div>` : ""}
      ${card.contoh_pinyin ? `<div class="kwd-ex-py">${colorPy(card.contoh_pinyin)}</div>` : ""}
      ${card.contoh_arti ? `<div class="kwd-ex-id">🇮🇩 ${card.contoh_arti}</div>` : ""}
    </div>`;
  }

  bodyEl.innerHTML =
    html +
    `<div id="kwd-examples-list" style="padding-top:8px;"><div style="text-align:center;padding:28px;color:var(--dim);font-size:12px;"><span class="spinner"></span></div></div>`;

  const builtInCard = bodyEl.querySelector(
    ".kwd-example-card[data-builtin-hz]",
  );
  if (builtInCard) {
    builtInCard.addEventListener("click", () => {
      const text = builtInCard.dataset.builtinHz;
      if (text) speakMandarin(text, 0.8);
    });
  }

  await _loadKosWordExamples(card.hanzi);
}

async function _loadKosWordExamples(hanzi) {
  const listEl = document.getElementById("kwd-examples-list");
  if (!listEl) return;

  try {
    const { data: hData } = await supa
      .from("hanzi_items")
      .select("hanzi, pinyin, arti")
      .ilike("hanzi", `%${hanzi}%`)
      .limit(15);

    const { data: uData } = await supa
      .from("word_examples")
      .select("id, hanzi, pinyin, arti, added_by")
      .ilike("hanzi", `%${hanzi}%`)
      .order("id", { ascending: true });

    _renderKosWordExamples(listEl, hData || [], uData || []);
  } catch (e) {
    listEl.innerHTML = `<div style="text-align:center;padding:24px;color:var(--dim);font-size:12px;">Gagal memuat contoh.</div>`;
  }
}

function _renderKosWordExamples(listEl, hanziItems, userExamples) {
  let html = "";
  const allItems = [];

  hanziItems.forEach((h, idx) => {
    allItems.push(h.hanzi || "");
    html += `
    <div class="kwd-example-card" data-speak-idx="${idx}" style="cursor:pointer;">
      <div class="kwd-ex-hz">${h.hanzi}</div>
      <div class="kwd-ex-py">${colorPy(h.pinyin)}</div>
      <div class="kwd-ex-id">🇮🇩 ${h.arti}</div>
    </div>`;
  });

  const baseIdx = allItems.length;
  userExamples.forEach((u, idx) => {
    const isOwner = currentUser && u.added_by === currentUser.id;
    allItems.push(u.hanzi || "");
    const actions = isOwner
      ? `
      <div class="kwd-ex-actions">
        <button class="kwd-ex-btn" onclick="event.stopPropagation();openContohEdit(${u.id},'${(u.hanzi || "").replace(/'/g, "\\'")}','${(u.pinyin || "").replace(/'/g, "\\'")}','${(u.arti || "").replace(/'/g, "\\'")}')">✏️ Edit</button>
        <button class="kwd-ex-btn del" onclick="event.stopPropagation();deleteContoh(${u.id})">✕</button>
      </div>`
      : "";
    html += `
    <div class="kwd-example-card" data-speak-idx="${baseIdx + idx}" style="cursor:pointer;">
      ${u.hanzi ? `<div class="kwd-ex-hz">${u.hanzi}</div>` : ""}
      ${u.pinyin ? `<div class="kwd-ex-py">${colorPy(u.pinyin)}</div>` : ""}
      ${u.arti ? `<div class="kwd-ex-id">🇮🇩 ${u.arti}</div>` : ""}
      ${actions}
    </div>`;
  });

  if (!html) {
    html = `<div class="kwd-empty">Belum ada contoh kalimat.<br>Klik <strong>+ Tambah</strong> untuk menambahkan.</div>`;
  }

  listEl.innerHTML = html;

  listEl
    .querySelectorAll(".kwd-example-card[data-speak-idx]")
    .forEach((card) => {
      card.addEventListener("click", () => {
        const idx = parseInt(card.dataset.speakIdx);
        const text = allItems[idx];
        if (text) speakMandarin(text, 0.8);
      });
    });
}

function closeKosWord() {
  document.getElementById("layer-kos-word").classList.remove("active");
  _navStack = _navStack.filter((s) => s.id !== "layer-kos-word");
  _pushAppHistory();
}

/* ── Contoh Kalimat Form ── */
let _editingContohId = null;

function openKosContohForm() {
  _editingContohId = null;
  _renderContohForm(null);
}

function openContohEdit(id, hanzi, pinyin, arti) {
  _editingContohId = id;
  _renderContohForm({ id, hanzi, pinyin, arti });
}

function _renderContohForm(data) {
  document.getElementById("contoh-form-content").innerHTML = `
    <div class="modal-title">${data ? "Edit Contoh" : "Tambah Contoh Kalimat"}</div>
    <div class="modal-sub">Untuk kata: <strong style="color:var(--gold);font-family:'Noto Sans SC',sans-serif;">${_currentKosWord?.hanzi || ""}</strong></div>
    <div class="auth-msg" id="contoh-msg"></div>
    <div class="form-group">
      <label class="form-label">Kalimat Hanzi *</label>
      <input class="form-input" id="contoh-hanzi" placeholder="例: 请进，请坐！" value="${data?.hanzi || ""}" style="font-family:'Noto Sans SC',sans-serif;font-size:17px;">
    </div>
    <div class="form-group">
      <label class="form-label">Pinyin</label>
      <input class="form-input" id="contoh-pinyin" placeholder="例: Qǐng jìn, qǐng zuò!" value="${data?.pinyin || ""}">
    </div>
    <div class="form-group">
      <label class="form-label">Arti (Indonesia)</label>
      <input class="form-input" id="contoh-arti" placeholder="例: Silakan masuk, silakan duduk!" value="${data?.arti || ""}">
    </div>
    <button class="btn-primary" id="contoh-save-btn" onclick="saveContoh()">${data ? "Simpan Perubahan" : "+ Tambah Contoh"}</button>`;
  document.getElementById("contoh-form-modal").classList.add("active");
  setTimeout(() => document.getElementById("contoh-hanzi")?.focus(), 100);
}

function closeContohForm() {
  document.getElementById("contoh-form-modal").classList.remove("active");
  _editingContohId = null;
}

async function saveContoh() {
  const hanzi = document.getElementById("contoh-hanzi")?.value.trim();
  const pinyin = document.getElementById("contoh-pinyin")?.value.trim() || null;
  const arti = document.getElementById("contoh-arti")?.value.trim() || null;
  const msg = document.getElementById("contoh-msg");

  if (!hanzi) {
    msg.className = "auth-msg err";
    msg.textContent = "Kalimat Hanzi wajib diisi.";
    return;
  }

  if (!currentUser) {
    msg.className = "auth-msg err";
    msg.textContent = "Login dulu untuk menambah contoh.";
    return;
  }

  const btn = document.getElementById("contoh-save-btn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Menyimpan...';

  const wordHanzi = _currentKosWord?.hanzi;
  let error;

  if (_editingContohId) {
    ({ error } = await supa
      .from("word_examples")
      .update({ hanzi, pinyin, arti })
      .eq("id", _editingContohId)
      .eq("added_by", currentUser.id));
  } else {
    ({ error } = await supa.from("word_examples").insert({
      word_hanzi: wordHanzi,
      hanzi,
      pinyin,
      arti,
      added_by: currentUser.id,
    }));
  }

  if (error) {
    btn.disabled = false;
    btn.textContent = _editingContohId ? "Simpan Perubahan" : "+ Tambah Contoh";
    msg.className = "auth-msg err";
    msg.textContent = "Gagal: " + error.message;
    return;
  }

  closeContohForm();
  await _loadKosWordExamples(wordHanzi);
}

async function deleteContoh(id) {
  if (!currentUser) return;
  if (!confirm("Hapus contoh kalimat ini?")) return;
  const { error } = await supa
    .from("word_examples")
    .delete()
    .eq("id", id)
    .eq("added_by", currentUser.id);
  if (error) {
    showToast("Gagal hapus. Coba lagi.", "err");
    return;
  }
  await _loadKosWordExamples(_currentKosWord?.hanzi);
}
