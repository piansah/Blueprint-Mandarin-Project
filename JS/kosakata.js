/* ============================================================
   KOSAKATA.JS — Daftar Kata (Deck Grid, Isi Deck, Vok Forms)
   ============================================================ */

let kosvokData = [];
let kosvokSearchTerm = "";
let editingVokId = null;
let kosAllData = [];
let kosFiltered = [];
let kosInitialized = false;
let kosCurrentSetId = null;
let kosCurrentDayNum = null;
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
  // If search is active, don't touch deck grid visibility (search results shown instead)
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
let _globalSearchCache = null; // all flashcard_cards from DB
let _globalSearchTimer = null;

async function initGlobalSearchCache() {
  if (_globalSearchCache) return;

  // Ambil set_ids yang accessible — sama persis dengan pola renderKosDeckGrid
  const userId = currentUser?.id;
  let setsQ = supa.from("flashcard_sets").select("id, badge, title");
  setsQ = userId
    ? setsQ.or(`is_default.eq.true,created_by.eq.${userId}`)
    : setsQ.eq("is_default", true);
  const { data: sets, error: setsErr } = await setsQ;
  if (setsErr || !sets || !sets.length) return;

  const setIds = sets.map((s) => s.id);

  // select * — sama persis dengan loadKosDeckData
  const { data, error } = await supa
    .from("flashcard_cards")
    .select("*")
    .in("set_id", setIds)
    .order("set_id", { ascending: true })
    .order("id", { ascending: true });
  if (!error && data) _globalSearchCache = data;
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
  if (!input || !resultsEl || !deckSection) return;

  const raw = input.value.trim();

  if (!raw) {
    // Back to deck grid
    resultsEl.style.display = "none";
    deckSection.style.display = "";
    document.getElementById("hsk-filter-kos").style.display = "";
    return;
  }

  // Hide deck grid, show results
  deckSection.style.display = "none";
  document.getElementById("hsk-filter-kos").style.display = "none";
  resultsEl.style.display = "";
  resultsEl.innerHTML =
    '<div style="text-align:center;padding:32px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Mencari...</div>';

  // Ensure cache
  if (!_globalSearchCache) {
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

  const results = _globalSearchCache.filter((c) => {
    const hanzi = (c.hanzi || "").toLowerCase();
    const arti = (c.arti || "").toLowerCase();
    const py = c.pinyin || "";
    if (hasTone)
      return (
        hanzi.includes(q) ||
        arti.includes(q) ||
        _matchPinyinTokens(py, queryTokens)
      );
    const qStrip = _stripTones(q).replace(/\s+/g, "");
    const pyStrip = _stripTones(py.toLowerCase()).replace(/\s+/g, "");
    return (
      hanzi.includes(q) ||
      arti.includes(q) ||
      py.toLowerCase().includes(q) ||
      pyStrip.includes(qStrip)
    );
  });

  if (results.length === 0) {
    resultsEl.innerHTML = `<div style="text-align:center;padding:48px 24px;color:var(--dim);">
      <div style="font-size:32px;margin-bottom:10px;">🔍</div>
      <div style="font-size:14px;">Tidak ditemukan untuk "<strong style="color:var(--txt);">${raw}</strong>"</div>
    </div>`;
    return;
  }

  // Build deck title map from cache
  const deckMap = {};
  if (kosSetsCache)
    kosSetsCache.forEach((s) => {
      deckMap[s.id] = s.badge || s.title;
    });

  resultsEl.innerHTML = `
    <div style="font-size:11px;color:var(--dim);padding:12px 20px 8px;">${results.length} kata ditemukan</div>
    <div id="kos-global-list" style="display:flex;flex-direction:column;gap:6px;padding:0 16px 80px;"></div>`;

  const listEl = document.getElementById("kos-global-list");
  // Store for click handler
  window._globalResults = results;
  listEl.innerHTML = results
    .map((c, idx) => {
      const deckLabel = deckMap[c.set_id]
        ? `<span style="font-size:9px;background:rgba(232,201,109,0.12);color:var(--gold);border:1px solid rgba(232,201,109,0.25);border-radius:5px;padding:1px 6px;">${deckMap[c.set_id]}</span>`
        : "";
      return `<div class="kos-item" onclick="openKosWordFromGlobal(${idx})" style="cursor:pointer;">
      <div class="kos-hz">${c.hanzi || ""}</div>
      <div class="kos-info">
        <div class="kos-py">${colorPy(c.pinyin || "")}</div>
        <div class="kos-arti">${c.arti || ""}</div>
      </div>
      <div class="kos-meta">${deckLabel}</div>
    </div>`;
    })
    .join("");
}

function openKosWordFromGlobal(idx) {
  const card = window._globalResults?.[idx];
  if (!card) return;
  // Set deck title for kos-word-sub context
  const deckMap = {};
  if (kosSetsCache)
    kosSetsCache.forEach((s) => {
      deckMap[s.id] = s.badge || s.title;
    });
  // Temporarily patch kos-deck-title for openKosWord context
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
   LEVEL 1 — DECK GRID
══════════════════════════════════════════════════════════════ */
async function renderKosDeckGrid() {
  const grid = document.getElementById("kos-deck-grid");
  if (!grid) return;
  if (kosSetsCache) {
    buildKosDeckGrid(kosSetsCache);
    return;
  }

  grid.innerHTML =
    '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

  const userId = currentUser?.id;
  let setsQuery = supa
    .from("flashcard_sets")
    .select(
      "id, title, description, is_default, created_by, hsk_level, badge, flashcard_cards(count)",
    )
    .order("id", { ascending: true });
  setsQuery = userId
    ? setsQuery.or(`is_default.eq.true,created_by.eq.${userId}`)
    : setsQuery.eq("is_default", true);

  const { data: sets, error } = await setsQuery;
  if (error || !sets) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat — cek koneksi</div>';
    return;
  }
  kosSetsCache = sets;
  const kosCountEl = document.getElementById("mc-kos-count");
  if (kosCountEl) kosCountEl.textContent = `${sets.length} Deck tersedia`;
  buildKosDeckGrid(sets);
}

function buildKosDeckGrid(sets) {
  const grid = document.getElementById("kos-deck-grid");
  if (!grid) return;
  grid.innerHTML = sets
    .map((s) => {
      const desc = s.description || "";
      const title = s.title.replace("Flashcard", "Daftar Kata");
      const hskLevel = (s.badge || "HSK 1").toLowerCase().replace(/\s+/g, "");
      const wordCount = s.flashcard_cards?.[0]?.count ?? 20;
      const badge =
        s.badge ||
        (hskLevel === "hsk1"
          ? "HSK 1"
          : hskLevel === "hsk2"
            ? "HSK 2"
            : hskLevel.toUpperCase().replace("HSK", "HSK "));
      const isOwned =
        !s.is_default && currentUser && s.created_by === currentUser.id;
      const delBtn = isOwned
        ? `<button class="kos-deck-del" onclick="event.stopPropagation();confirmDeleteDeck(${s.id},'${title}')" title="Hapus deck">✕</button>`
        : "";
      return `<div class="item-card" data-hsk="${hskLevel}" onclick="openKosDeck(${s.id},'${title}','${desc}')">
      <div class="item-card-top"><span class="day-badge">${badge}</span>${delBtn}</div>
      <div class="item-title">${title}</div><div class="item-desc">${desc}</div>
      <div class="item-meta"><span class="item-date">${wordCount} Kata</span><button class="btn-open" onclick="event.stopPropagation();openKosDeck(${s.id},'${title}','${desc}')">Buka →</button></div>
    </div>`;
    })
    .join("");
  // Reapply active HSK filter after grid renders
  _applyKosDeckFilter();
}

/* ══════════════════════════════════════════════════════════════
   LEVEL 2 — ISI DECK
══════════════════════════════════════════════════════════════ */
async function openKosDeck(setId, title, desc) {
  kosCurrentSetId = setId;
  kosCurrentDayNum = setId;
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
  await loadKosDeckData(setId);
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
  kosFiltered = kosAllData.filter((c) => {
    const hanzi = (c.hanzi || "").toLowerCase();
    const arti = (c.arti || "").toLowerCase();
    const py = c.pinyin || "";
    if (hasTone)
      return (
        hanzi.includes(q) ||
        arti.includes(q) ||
        _matchPinyinTokens(py, queryTokens)
      );
    const qStrip = _stripTones(q).replace(/\s+/g, "");
    const pyStrip = _stripTones(py.toLowerCase()).replace(/\s+/g, "");
    return (
      hanzi.includes(q) ||
      arti.includes(q) ||
      py.toLowerCase().includes(q) ||
      pyStrip.includes(qStrip)
    );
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
  // Store card data for click handler
  window._kosFilteredData = kosFiltered;

  listEl.innerHTML = kosFiltered
    .map((c, idx) => {
      const isPersonal = !!c.added_by;
      const editBtn = isPersonal
        ? `<div class="kos-btn edit" onclick="event.stopPropagation();openVokForm('${c.id}')" title="Edit">✏️</div>`
        : "";
      const delBtn = isPersonal
        ? `<div class="kos-btn del" onclick="event.stopPropagation();confirmDeleteKos('${c.id}','${(c.hanzi || "").replace(/'/g, "\\'")}','${(c.arti || "").replace(/'/g, "\\'")}')">−</div>`
        : "";
      const hasContoh = c.contoh_hanzi || c.contoh_pinyin;
      const contohDot = hasContoh
        ? `<span class="kos-contoh-dot" title="Ada contoh kalimat">💬</span>`
        : "";
      return `<div class="kos-item${isPersonal ? " personal" : ""}" onclick="openKosWord(_kosFilteredData[${idx}])" style="cursor:pointer;">
      <div class="kos-hz">${c.hanzi || ""}</div>
      <div class="kos-info"><div class="kos-py">${colorPy(c.pinyin || "")}</div><div class="kos-arti">${c.arti || ""}</div></div>
      <div class="kos-meta">${isPersonal ? '<span class="kos-no">Personal</span>' : `<span class="kos-no">#${idx + 1}</span>`}${contohDot}<div class="kos-actions">${editBtn}${delBtn}</div></div>
    </div>`;
    })
    .join("");
}

/* ── Open Flashcard from Kos ── */
function openKosFlashcard() {
  if (!kosCurrentSetId) return;
  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  startFC(`fc${kosCurrentSetId}`, kosCurrentSetId);
}

function openVokFormKos() {
  if (!currentUser) {
    openAuthModal();
    return;
  }
  openVokForm(null, false);
}

function refreshKosPersonal() {
  if (!kosInitialized || !kosCurrentSetId) return;
  const defaults = kosAllData.filter((c) => !c.added_by);
  const personal = kosvokData.filter((c) => c.set_id === kosCurrentSetId);
  kosAllData = [...defaults, ...personal];
  filterKos();
}

/* ══════════════════════════════════════════════════════════════
   KOSAKATA PERSONAL (layer-fc personal list)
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
      <div class="vok-actions">
        <div class="vok-btn edit" onclick="openVokForm('${v.id}')" title="Edit">✏️</div>
        <div class="vok-btn del"  onclick="deleteVok('${v.id}')"  title="Hapus">🗑️</div>
      </div>
    </div>`,
    )
    .join("");
}

function openVokFormFC() {
  if (!currentUser) {
    openAuthModal();
    return;
  }
  openVokForm(null, true);
}

async function openVokForm(id = null, fromFC = false) {
  editingVokId = id;
  const vok = id ? kosvokData.find((v) => v.id === id) : null;
  const vokDay = vok ? vok.set_id : null;
  const overlay = document.getElementById("vok-form-modal");
  const { data: sets } = await supa
    .from("flashcard_sets")
    .select("id, title, description, badge")
    .order("id", { ascending: true });
  const dayOpts = (sets || [])
    .map((s) => {
      const lbl = s.badge || s.title;
      const desc = s.description ? ` · ${s.description}` : "";
      return `<option value="${s.id}" ${vokDay === s.id ? "selected" : ""}>${lbl}${desc}</option>`;
    })
    .join("");
  const autoSetId = kosCurrentSetId || null;
  const autoSet = autoSetId
    ? (sets || []).find((s) => s.id === autoSetId)
    : null;
  const autoLabel = autoSet
    ? `${autoSet.badge || autoSet.title} · ${autoSet.description || ""}`
    : null;
  const sheetField = autoSetId
    ? `<input type="hidden" id="vok-fcday" value="${autoSetId}">`
    : `<div class="form-group"><label class="form-label">Masuk ke Flashcard Day *</label><select class="form-input" id="vok-fcday" style="cursor:pointer;max-height:200px;"><option value="">-- Flashcard Sheet --</option>${dayOpts}</select></div>`;
  document.getElementById("vok-form-content").innerHTML = `
    <div class="modal-title">${vok ? "Edit Kosakata" : "Tambah Kosakata"}</div>
    <div class="modal-sub">${autoLabel ? `Menambah ke: <strong>${autoLabel}</strong>` : vok ? "Ubah data kosakata" : "Tambahkan kosakata baru ke flashcard"}</div>
    <div class="auth-msg" id="vok-msg"></div>
    ${sheetField}
    <div class="form-group"><label class="form-label">Hanzi *</label><input class="form-input" id="vok-hanzi" placeholder="例: 你好" value="${vok?.hanzi || ""}" style="font-family:'Noto Sans SC',sans-serif;font-size:18px;"></div>
    <div class="form-group"><label class="form-label">Pinyin *</label><input class="form-input" id="vok-pinyin" placeholder="例: nǐ hǎo" value="${vok?.pinyin || ""}"></div>
    <div class="form-group"><label class="form-label">Arti *</label><input class="form-input" id="vok-arti" placeholder="例: Halo / Apa kabar" value="${vok?.arti || ""}"></div>
    <div class="form-group"><label class="form-label">Catatan <span style="color:var(--dim)">(opsional)</span></label><input class="form-input" id="vok-catatan" placeholder="Tips, konteks, dll." value="${vok?.catatan || ""}"></div>
    <button class="btn-primary" id="vok-save-btn" onclick="saveVok()">${vok ? "Simpan Perubahan" : "+ Simpan Kosakata"}</button>`;
  overlay.classList.add("active");
  document.getElementById("vok-hanzi").focus();
}

function closeVokForm() {
  document.getElementById("vok-form-modal").classList.remove("active");
  editingVokId = null;
}

async function saveVok() {
  const fcDay = document.getElementById("vok-fcday")?.value;
  const hanzi = document.getElementById("vok-hanzi")?.value?.trim();
  const pinyin = document.getElementById("vok-pinyin")?.value?.trim();
  const arti = document.getElementById("vok-arti")?.value?.trim();
  const catatan = document.getElementById("vok-catatan")?.value?.trim() || null;
  if (!fcDay || !hanzi || !pinyin || !arti) {
    const msg = document.getElementById("vok-msg");
    msg.className = "auth-msg err";
    msg.textContent = "Semua field wajib diisi termasuk hari.";
    return;
  }
  const btn = document.getElementById("vok-save-btn");
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span>Menyimpan...';
  const setId = parseInt(fcDay);
  const payload = {
    set_id: setId,
    hanzi,
    pinyin,
    arti,
    catatan,
    added_by: currentUser.id,
  };
  let error;
  if (editingVokId) {
    ({ error } = await supa
      .from("flashcard_cards")
      .update({ hanzi, pinyin, arti, catatan })
      .eq("id", editingVokId)
      .eq("added_by", currentUser.id));
  } else {
    ({ error } = await supa.from("flashcard_cards").insert(payload));
  }
  if (error) {
    btn.disabled = false;
    btn.textContent = editingVokId ? "Simpan Perubahan" : "+ Simpan Kosakata";
    const msg = document.getElementById("vok-msg");
    msg.className = "auth-msg err";
    msg.textContent = "Gagal menyimpan: " + error.message;
    return;
  }
  closeVokForm();
  await loadKosvok();
}

async function deleteVok(id) {
  if (!currentUser) return;
  if (!confirm("Hapus kosakata ini?")) return;
  const { error } = await supa
    .from("flashcard_cards")
    .delete()
    .eq("id", id)
    .eq("added_by", currentUser.id);
  if (error) {
    alert("Gagal hapus: " + error.message);
    return;
  }
  await loadKosvok();
}

/* ── Delete Kos Item ── */
function confirmDeleteKos(id, hanzi, arti) {
  const desc = document.getElementById("kos-del-desc");
  if (desc)
    desc.innerHTML = `<span style="font-size:18px;font-family:'Noto Sans SC',sans-serif;">${hanzi}</span> <span style="color:var(--dim2);">— ${arti}</span>`;
  const btn = document.getElementById("kos-del-confirm");
  if (btn) btn.onclick = () => executeDeleteKos(id);
  document.getElementById("kos-del-modal").classList.add("active");
}
function closeKosDelModal() {
  document.getElementById("kos-del-modal").classList.remove("active");
}

async function executeDeleteKos(id) {
  if (!currentUser) return;
  const btn = document.getElementById("kos-del-confirm");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Menghapus...";
  }
  const { error } = await supa
    .from("flashcard_cards")
    .delete()
    .eq("id", id)
    .eq("added_by", currentUser.id);
  if (error) {
    alert("Gagal hapus: " + error.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Hapus";
    }
    return;
  }
  kosvokData = kosvokData.filter((c) => c.id !== id);
  kosAllData = kosAllData.filter((c) => c.id !== id);
  renderFCPersonalList();
  closeKosDelModal();
  filterKos();
}

/* ── Add/Delete Deck ── */
function openAddDeckModal() {
  if (!currentUser) {
    openAuthModal();
    return;
  }
  const overlay = document.getElementById("deck-form-modal");
  document.getElementById("deck-form-content").innerHTML = `
    <div class="modal-title">Tambah Deck Baru</div>
    <div class="modal-sub">Deck baru akan ditambahkan ke Daftar Kata</div>
    <div class="auth-msg" id="deck-msg"></div>
    <div class="form-group"><label class="form-label">Nama Deck *</label><input class="form-input" id="deck-title-inp" type="text" placeholder="contoh: Daftar Kata Day 26" maxlength="60"/></div>
    <div class="form-group"><label class="form-label">HSK Level *</label><select class="form-input" id="deck-hsk-inp" style="cursor:pointer;"><option value="">-- Pilih Level --</option><option value="hsk1">HSK 1</option><option value="hsk2">HSK 2</option><option value="hsk3">HSK 3</option><option value="hsk4">HSK 4</option></select></div>
    <div class="form-group"><label class="form-label">Deskripsi</label><input class="form-input" id="deck-desc-inp" type="text" placeholder="contoh: Kata Benda Lanjutan · Kata Kerja Baru" maxlength="100"/></div>
    <button class="btn-submit" onclick="submitAddDeck()" style="width:100%;margin-top:8px;">Simpan Deck</button>`;
  overlay.classList.add("active");
  setTimeout(() => document.getElementById("deck-title-inp")?.focus(), 100);
}
function closeDeckModal() {
  document.getElementById("deck-form-modal").classList.remove("active");
}

async function submitAddDeck() {
  const title = document.getElementById("deck-title-inp")?.value.trim();
  const hskInp = document.getElementById("deck-hsk-inp")?.value;
  const desc = document.getElementById("deck-desc-inp")?.value.trim();
  const msg = document.getElementById("deck-msg");
  if (!title) {
    msg.className = "auth-msg err";
    msg.textContent = "Nama deck wajib diisi.";
    return;
  }
  if (!hskInp) {
    msg.className = "auth-msg err";
    msg.textContent = "HSK level wajib dipilih.";
    return;
  }
  const badgeMap = {
    hsk1: "HSK 1",
    hsk2: "HSK 2",
    hsk3: "HSK 3",
    hsk4: "HSK 4",
  };
  msg.className = "auth-msg";
  msg.textContent = "";
  const btn = document.querySelector("#deck-form-content .btn-submit");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Menyimpan...";
  }
  const { error } = await supa.from("flashcard_sets").insert({
    title,
    description: desc || null,
    hsk_level: hskInp,
    badge: badgeMap[hskInp] || hskInp.toUpperCase(),
    is_default: false,
    created_by: currentUser.id,
  });
  if (error) {
    msg.className = "auth-msg err";
    msg.textContent = "Gagal: " + error.message;
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Simpan Deck";
    }
    return;
  }
  kosSetsCache = null;
  closeDeckModal();
  await renderKosDeckGrid();
}

let _deckDelId = null;
function confirmDeleteDeck(setId, title) {
  if (!currentUser) {
    openAuthModal();
    return;
  }
  _deckDelId = setId;
  const desc = document.getElementById("deck-del-desc");
  if (desc) desc.textContent = `Deck "${title}" akan dihapus permanen.`;
  const btn = document.getElementById("deck-del-confirm");
  if (btn) btn.onclick = () => executeDeleteDeck(setId);
  document.getElementById("deck-del-modal").classList.add("active");
}
function closeDeckDelModal() {
  document.getElementById("deck-del-modal").classList.remove("active");
  _deckDelId = null;
}

/* ══════════════════════════════════════════════════════════════
   LEVEL 3 — DETAIL KATA (contoh kalimat)
══════════════════════════════════════════════════════════════ */

let _kosWordCache = {};

let _currentKosWord = null; // store current card for add contoh

async function openKosWord(card) {
  _currentKosWord = card;
  const subEl = document.getElementById("kos-word-sub");
  const bodyEl = document.getElementById("kos-word-body");

  // Sub header = nama deck (kos-deck-title) + arti kata
  const deckTitle =
    document.getElementById("kos-deck-title")?.textContent || "";
  subEl.textContent = deckTitle
    ? `${deckTitle} · ${card.arti || ""}`
    : card.arti || "";

  bodyEl.innerHTML =
    '<div style="text-align:center;padding:60px 20px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat contoh...</div>';

  // Show layer
  document.getElementById("layer-kos-word").classList.add("active");
  _navStack.push({ type: "layer", id: "layer-kos-word" });
  _pushAppHistory();

  // Hero card
  const _heroHz = card.hanzi || "";
  let html = `
    <div class="kwd-hero">
      <div class="kwd-hz">${_heroHz}</div>
      <div class="kwd-py">${colorPy(card.pinyin || "")}</div>
      <div class="kwd-arti">${card.arti || ""}</div>
      ${card.catatan ? `<div class="kwd-catatan">📝 ${card.catatan}</div>` : ""}
      <button class="kwd-speak-btn" onclick="speakMandarin(document.querySelector('.kwd-hz').textContent, 0.7)" title="Dengar pengucapan">🔊 Dengar</button>
    </div>`;

  // Built-in contoh from the card row itself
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

  // Tap built-in contoh → bunyi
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
    // Fetch from hanzi_items
    const { data: hData } = await supa
      .from("hanzi_items")
      .select("hanzi, pinyin, arti")
      .ilike("hanzi", `%${hanzi}%`)
      .limit(15);

    // Fetch user-contributed contoh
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
  const allItems = []; // simpan teks hanzi untuk event listener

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

  // Tap card → langsung bunyi (aman dari karakter Mandarin)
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
      .eq("added_by", currentUser.id)); // hanya bisa edit milik sendiri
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
    .eq("added_by", currentUser.id); // hanya bisa hapus milik sendiri
  if (error) {
    alert("Gagal hapus: " + error.message);
    return;
  }
  await _loadKosWordExamples(_currentKosWord?.hanzi);
}

async function executeDeleteDeck(setId) {
  const btn = document.getElementById("deck-del-confirm");
  if (btn) {
    btn.disabled = true;
    btn.textContent = "Menghapus...";
  }
  const { data: deckData, error: deckErr } = await supa
    .from("flashcard_sets")
    .select("created_by, is_default")
    .eq("id", setId)
    .single();
  if (deckErr || !deckData) {
    alert("Gagal memverifikasi deck.");
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Hapus";
    }
    return;
  }
  if (deckData.is_default || deckData.created_by !== currentUser?.id) {
    alert("Kamu tidak bisa menghapus deck ini.");
    closeDeckDelModal();
    return;
  }
  const { error: e1 } = await supa
    .from("flashcard_cards")
    .delete()
    .eq("set_id", setId)
    .eq("added_by", currentUser.id);
  if (e1) {
    alert("Gagal hapus kartu: " + e1.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Hapus";
    }
    return;
  }
  const { error: e2 } = await supa
    .from("flashcard_sets")
    .delete()
    .eq("id", setId)
    .eq("created_by", currentUser.id);
  if (e2) {
    alert("Gagal hapus deck: " + e2.message);
    if (btn) {
      btn.disabled = false;
      btn.textContent = "Hapus";
    }
    return;
  }
  kosSetsCache = null;
  closeDeckDelModal();
  await renderKosDeckGrid();
}