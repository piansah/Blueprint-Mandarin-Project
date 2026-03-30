/* ============================================================
   HANZI.JS — Baca Kalimat Hanzi Engine
   ============================================================ */

let currentHanziData = null;
let currentHanziKey = null;
let hState = [];
let hDone = 0;
let _hanziChannel = null; // Supabase Realtime channel aktif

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
      .select(
        "section_label, section_tag, hanzi, pinyin, arti, hanzi_title, hanzi_sub",
      )
      .eq("hanzi_key", key)
      .order("sort_order"),
  ]);

  if (itemsRes.error)
    throw new Error("Gagal load hanzi " + key + ": " + itemsRes.error.message);
  if (!itemsRes.data || itemsRes.data.length === 0)
    throw new Error("Tidak ada data hanzi untuk key: " + key);

  const first = itemsRes.data[0];
  const title = metaRes.data?.title ?? first.hanzi_title ?? key;
  const sub = first.hanzi_sub ?? metaRes.data?.sub ?? "";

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
    alert("Gagal memuat baca hanzi.\n\n" + err.message);
    backToDash();
    return;
  }

  document.getElementById("hanzi-title").textContent = currentHanziData.title;
  document.getElementById("hanzi-sub").textContent = currentHanziData.sub;

  // Hitung total item aktual dari data yang dimuat
  const totalItems = currentHanziData.sections.reduce(
    (acc, sec) => acc + sec.items.length,
    0,
  );

  // Muat dari localStorage dulu (fallback / offline)
  const saved = lsGet(LS_HAN);
  if (saved[key]) {
    hState = saved[key];
    // Pastikan panjang array sesuai jumlah item aktual (bisa bertambah)
    while (hState.length < totalItems) hState.push(0);
    hDone = hState.filter((s) => s >= 2).length;
  } else {
    hState = new Array(totalItems).fill(0);
    hDone = 0;
  }

  // Sync dari Supabase jika user login — ambil state yang lebih maju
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
        const remoteState = data.meta.hState;
        // Merge: ambil nilai tertinggi per kartu dari local vs remote
        // Gunakan panjang terpanjang supaya tidak ada kartu yang hilang
        const mergeLen = Math.max(hState.length, remoteState.length);
        hState = Array.from({ length: mergeLen }, (_, i) =>
          Math.max(hState[i] || 0, remoteState[i] || 0),
        );
        hDone = hState.filter((s) => s >= 2).length;
        // Update localStorage agar offline tetap sinkron
        const ls = lsGet(LS_HAN);
        ls[key] = hState;
        lsSet(LS_HAN, ls);
      }
    } catch (e) {
      // meta column belum ada atau error jaringan — lanjut pakai localStorage
      console.warn("hanzi sync error:", e);
    }
  }

  renderHanzi();

  // ── Realtime: subscribe perubahan dari device lain ──
  _subscribeHanziRealtime(key);
}

/* ── Supabase Realtime Subscribe ── */
// ID unik per tab/device untuk membedakan update dari diri sendiri
const _hanziDeviceId = Math.random().toString(36).slice(2);

function _subscribeHanziRealtime(key) {
  // Unsubscribe channel lama dulu
  if (_hanziChannel) {
    supa.removeChannel(_hanziChannel);
    _hanziChannel = null;
  }
  if (!currentUser) return;

  _hanziChannel = supa
    .channel(`hanzi-${currentUser.id}-${key}`)
    .on(
      "postgres_changes",
      {
        event: "*",
        schema: "public",
        table: "user_scores",
      },
      (payload) => {
        const row = payload.new;
        // Filter manual: hanya proses row milik user & set yang sedang dibuka
        if (!row || row.user_id !== currentUser.id) return;
        if (row.type !== "hanzi" || row.key !== currentHanziKey) return;
        // Abaikan update yang berasal dari device ini sendiri
        if (row.meta?._deviceId === _hanziDeviceId) return;
        const remoteState = row.meta?.hState;
        if (!remoteState || !Array.isArray(remoteState)) return;

        // Merge: ambil nilai tertinggi
        const mergeLen = Math.max(hState.length, remoteState.length);
        let changed = false;
        for (let i = 0; i < mergeLen; i++) {
          const merged = Math.max(hState[i] || 0, remoteState[i] || 0);
          if (merged !== (hState[i] || 0)) {
            hState[i] = merged;
            changed = true;
          }
        }
        if (!changed) return;

        hDone = hState.filter((s) => s >= 2).length;
        // Update localStorage
        const ls = lsGet(LS_HAN);
        ls[currentHanziKey] = hState;
        lsSet(LS_HAN, ls);
        // Re-render hanya kartu yang berubah (lebih efisien dari full re-render)
        _patchHanziCards();
        updateHStats();
        updateDailyProgress();
      },
    )
    .subscribe();
}

/* ── Patch hanya kartu yang state-nya berubah (tanpa re-render full) ── */
function _patchHanziCards() {
  let gi = 0;
  if (!currentHanziData) return;
  currentHanziData.sections.forEach((sec) => {
    sec.items.forEach(() => {
      const i = gi++;
      const card = document.getElementById("hc-" + i);
      if (!card) return;
      const s = hState[i] || 0;
      card.className =
        "h-card" + (s === 1 ? " step1" : s === 2 ? " step2" : "");
      const pyEl = document.getElementById("hpy-" + i);
      const artiEl = document.getElementById("har-" + i);
      const hint = card.querySelector(".h-hint");
      if (pyEl) {
        if (s >= 1) pyEl.classList.add("show");
        else pyEl.classList.remove("show");
      }
      if (artiEl) {
        if (s >= 2) artiEl.classList.add("show");
        else artiEl.classList.remove("show");
      }
      if (hint) hint.style.display = s > 0 ? "none" : "";
    });
  });
}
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
      card.innerHTML = `<span class="h-card-num">${i + 1}</span><div class="h-hz">${item.hz}</div><div class="h-py${pyShow}" id="hpy-${i}">${colorPy(item.py)}</div><div class="h-arti${artiShow}" id="har-${i}">🇮🇩 ${item.id}</div><div class="h-hint">ketuk untuk buka</div>`;
      grid.appendChild(card);
    });
    sd.appendChild(grid);
    main.appendChild(sd);
  });
  updateHStats();
}

/* ── Advance Card Step ── */
function advanceH(i) {
  if (hState[i] < 2) {
    if (hState[i] === 1) hDone++;
    hState[i]++;
    const card = document.getElementById("hc-" + i);
    card.className = "h-card" + (hState[i] === 1 ? " step1" : " step2");
    if (hState[i] >= 1)
      document.getElementById("hpy-" + i).classList.add("show");
    if (hState[i] >= 2)
      document.getElementById("har-" + i).classList.add("show");
    const h = card.querySelector(".h-hint");
    if (h) h.style.display = "none";
    updateHStats();
    const saved = lsGet(LS_HAN);
    saved[currentHanziKey] = hState;
    lsSet(LS_HAN, saved);
    updateDailyProgress();

    // Sync ke Supabase setiap ada perubahan (bukan hanya saat 100/100)
    if (currentUser) {
      const total = hState.length;
      const pct = total > 0 ? Math.round((hDone / total) * 100) : 0;
      hanziScores[currentHanziKey] = pct; // update cache in-memory langsung
      supa
        .from("user_scores")
        .upsert(
          {
            user_id: currentUser.id,
            type: "hanzi",
            key: currentHanziKey,
            score: pct,
            meta: { hState: [...hState], _deviceId: _hanziDeviceId },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,type,key" },
        )
        .then(({ error }) => {
          if (error) console.warn("hanzi upsert error:", error.message);
        });
      if (hDone >= hState.length) updateHanziDashboard();
    }
  }
}

/* ── Update Stats ── */
function updateHStats() {
  const total = hState.length;
  document.getElementById("h-done").textContent = hDone;
  document.getElementById("h-left").textContent = total;
  document.getElementById("h-prog").style.width =
    total > 0 ? (hDone / total) * 100 + "%" : "0%";
  document.getElementById("h-prog-txt").textContent =
    `${hDone} dari ${total} selesai`;
}

/* ── Reset & Close ── */
function resetHanzi() {
  const totalItems = currentHanziData
    ? currentHanziData.sections.reduce((acc, sec) => acc + sec.items.length, 0)
    : 100;
  hState = new Array(totalItems).fill(0);
  hDone = 0;
  const saved = lsGet(LS_HAN);
  delete saved[currentHanziKey];
  lsSet(LS_HAN, saved);
  // Hapus skor dari user_scores jika ada
  if (currentUser) {
    deleteScore("hanzi", currentHanziKey);
    updateHanziDashboard();
  }
  updateDailyProgress();
  renderHanzi();
}
function closeHanzi() {
  // Unsubscribe realtime supaya tidak ada listener menggantung
  if (_hanziChannel) {
    supa.removeChannel(_hanziChannel);
    _hanziChannel = null;
  }
  backToLayer("layer-hanzi");
}

/* ── Update Hanzi Progress on Dashboard ── */
async function updateHanziDashboard() {
  // Pastikan HANZI_KEYS sudah terisi (bisa kosong kalau dipanggil sebelum initKeys selesai)
  if (!HANZI_KEYS.length) await initKeys();
  const total = _hanziSetsCache ? _hanziSetsCache.length : HANZI_KEYS.length;
  let done = 0;

  if (currentUser) {
    // Pakai hanziScores yang sudah di-load oleh loadScores() — cross-device accurate.
    // Kalau masih kosong (belum loadScores), fetch sekali dari Supabase.
    if (Object.keys(hanziScores).length > 0) {
      done = Object.values(hanziScores).filter((sc) => sc >= 100).length;
    } else {
      try {
        const { data } = await supa
          .from("user_scores")
          .select("key, score")
          .eq("user_id", currentUser.id)
          .eq("type", "hanzi");
        if (data) {
          data.forEach((r) => {
            hanziScores[r.key] = r.score;
          });
          done = data.filter((r) => r.score >= 100).length;
        }
      } catch (e) {
        console.warn("updateHanziDashboard fetch error:", e);
        // Fallback ke localStorage kalau network error
        const saved = lsGet(LS_HAN);
        done = HANZI_KEYS.filter((k) => {
          const s = saved[k];
          return (
            s && s.filter((v) => v >= 2).length >= s.length && s.length > 0
          );
        }).length;
      }
    }
  } else {
    // Guest: pakai localStorage
    const saved = lsGet(LS_HAN);
    done = HANZI_KEYS.filter((k) => {
      const s = saved[k];
      return s && s.filter((v) => v >= 2).length >= s.length && s.length > 0;
    }).length;
  }

  const valEl = document.getElementById("mc-hanzi-val");
  const fillEl = document.getElementById("mc-hanzi-fill");
  if (valEl) valEl.textContent = `${done} / ${total || "?"}`;
  if (fillEl)
    fillEl.style.width = total > 0 ? (done / total) * 100 + "%" : "0%";
}

/* ── Progress helper ── */
function renderHanziProgress() {}

/* ── Render Hanzi List (layer) ── */
async function renderHanziList() {
  const grid = document.getElementById("hanzi-list-grid");
  if (!grid) return;
  // Cek apakah cache sudah punya kolom lengkap (description ada)
  const cacheComplete =
    _hanziSetsCache && _hanziSetsCache[0]?.description !== undefined;
  if (!cacheComplete) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
    const { data, error } = await supa
      .from("hanzi_sets")
      .select("key, title, sub, description, badge, hsk_level, sort_order")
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
  grid.innerHTML = _hanziSetsCache
    .map((s) => {
      const hsk = `hsk${s.hsk_level}`;
      const badge = s.badge || (s.hsk_level ? `HSK ${s.hsk_level}` : "HSK");
      const desc = s.description || s.sub || "100 kalimat Hanzi";
      // Teks meta bawah (misal "100 kalimat") ambil dari description singkat atau default
      const metaCount = s.description ? s.description : "100 kalimat";
      return `<div class="item-card" data-hsk="${hsk}" onclick="startHanzi('${s.key}')">
      <div class="item-card-top"><span class="day-badge">${badge}</span></div>
      <div class="item-title">${s.title || s.key}</div><div class="item-desc">${desc}</div>
      <div class="item-meta"><span class="item-date">${metaCount}</span><button class="btn-open" onclick="event.stopPropagation();startHanzi('${s.key}')">Buka →</button></div>
    </div>`;
    })
    .join("");
  const activePill = document.querySelector(
    "#hsk-filter-hanzi .hsk-pill.active",
  );
  if (activePill) {
    const txt = activePill.textContent.trim().toLowerCase().replace(/\s+/g, "");
    filterHSK("hanzi", txt === "semua" ? "all" : txt, activePill);
  }
}
