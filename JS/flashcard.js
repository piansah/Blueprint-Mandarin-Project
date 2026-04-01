/* ============================================================
   FLASHCARD.JS — Flashcard Engine + SRS (SM-2) + Swipe/Touch/Mouse/Keyboard
   ============================================================ */

let currentFCKey   = null;
let currentFCSetId = null;
let fcCards        = [];
let fcIdx          = 0;
let fcFlipState    = 0;

/* ══════════════════════════════════════════════════════════════
   SRS ENGINE — SM-2 Algorithm
══════════════════════════════════════════════════════════════ */

/**
 * Hitung interval SRS berikutnya pakai algoritma SM-2.
 * @param {object} p  - progress saat ini { srs_level, interval_days, ease_factor }
 * @param {number} q  - kualitas jawaban: 0=Lupa, 3=Sulit, 5=Hafal
 * @returns {object}  - { srs_level, interval_days, ease_factor, next_review }
 */
function srsCalc(p, q) {
  let { srs_level, interval_days, ease_factor } = p;

  // Kalau lupa → reset ke awal
  if (q < 3) {
    srs_level    = 0;
    interval_days = 1;
  } else {
    // Update ease factor (EF baru)
    ease_factor = ease_factor + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    if (ease_factor < 1.3) ease_factor = 1.3;

    if (srs_level === 0)      interval_days = 1;
    else if (srs_level === 1) interval_days = 6;
    else                      interval_days = Math.round(interval_days * ease_factor);

    srs_level += 1;
  }

  const today      = new Date();
  const next       = new Date(today);
  next.setDate(today.getDate() + interval_days);
  const next_review = next.toISOString().split("T")[0];

  return { srs_level, interval_days, ease_factor, next_review };
}

/**
 * Simpan hasil review satu kartu ke Supabase.
 * @param {number} cardId  - id dari flashcard_cards
 * @param {number} quality - 0=Lupa, 3=Sulit, 5=Hafal
 */
async function srsSaveReview(cardId, quality) {
  const user = supa.auth.getUser ? (await supa.auth.getUser()).data?.user : null;
  if (!user) return; // Tidak login → skip

  // Ambil progress sebelumnya (kalau ada)
  const { data: existing } = await supa
    .from("user_card_progress")
    .select("*")
    .eq("user_id", user.id)
    .eq("card_id", cardId)
    .single();

  const prev = existing || { srs_level: 0, interval_days: 1, ease_factor: 2.5 };
  const next = srsCalc(prev, quality);
  const today = new Date().toISOString().split("T")[0];

  await supa.from("user_card_progress").upsert({
    user_id:       user.id,
    card_id:       cardId,
    srs_level:     next.srs_level,
    interval_days: next.interval_days,
    ease_factor:   next.ease_factor,
    last_reviewed: today,
    next_review:   next.next_review,
  }, { onConflict: "user_id,card_id" });
}

/**
 * Ambil semua progress SRS user untuk set ini.
 * Return: Map { card_id → { srs_level, next_review, ... } }
 */
async function srsFetchProgress(cardIds) {
  const user = supa.auth.getUser ? (await supa.auth.getUser()).data?.user : null;
  if (!user || !cardIds.length) return new Map();

  const { data } = await supa
    .from("user_card_progress")
    .select("card_id, srs_level, interval_days, ease_factor, next_review, last_reviewed")
    .eq("user_id", user.id)
    .in("card_id", cardIds);

  const map = new Map();
  (data || []).forEach((r) => map.set(r.card_id, r));
  return map;
}

/* ── Tampilkan tombol SRS setelah kartu di-flip ke sisi arti ── */
function showSRSButtons() {
  const existing = document.getElementById("fc-srs-btns");
  if (existing) { existing.style.display = "flex"; return; }

  const wrap = document.createElement("div");
  wrap.id = "fc-srs-btns";
  wrap.style.cssText = [
    "display:flex",
    "gap:10px",
    "justify-content:center",
    "padding:0 20px 8px",
    "flex-shrink:0",
    "animation:fcSwipeIn .25s ease",
  ].join(";");

  const btns = [
    { label: "🔁 Lupa",  q: 0, color: "#f87171", bg: "rgba(248,113,113,0.12)", border: "rgba(248,113,113,0.35)" },
    { label: "😅 Sulit", q: 3, color: "#fb923c", bg: "rgba(251,146,60,0.12)",  border: "rgba(251,146,60,0.35)" },
    { label: "✅ Hafal", q: 5, color: "#4ade80", bg: "rgba(74,222,128,0.12)",  border: "rgba(74,222,128,0.35)" },
  ];

  btns.forEach(({ label, q, color, bg, border }) => {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.style.cssText = [
      "flex:1",
      "max-width:110px",
      "padding:10px 6px",
      "border-radius:12px",
      `border:1px solid ${border}`,
      `background:${bg}`,
      `color:${color}`,
      "font-size:12px",
      "font-weight:700",
      "cursor:pointer",
      "font-family:var(--font-ui)",
      "transition:all .15s",
      "-webkit-tap-highlight-color:transparent",
    ].join(";");
    btn.addEventListener("click", () => srsRate(q));
    wrap.appendChild(btn);
  });

  // Sisipkan setelah fc-card-wrap
  const cardWrap = document.getElementById("fc-card-wrap");
  cardWrap.parentNode.insertBefore(wrap, cardWrap.nextSibling);
}

function hideSRSButtons() {
  const el = document.getElementById("fc-srs-btns");
  if (el) el.style.display = "none";
}

/**
 * Dipanggil saat user tekan tombol Lupa/Sulit/Hafal.
 * Simpan ke DB lalu maju ke kartu berikutnya.
 */
async function srsRate(quality) {
  const card = fcCards[fcIdx];
  if (!card) return;

  hideSRSButtons();

  // Simpan async (tidak await supaya UI tetap responsif)
  srsSaveReview(card._id, quality).catch(console.error);

  // Update label SRS di kartu ini (in-memory)
  card._srsQuality = quality;

  fcNav(1);
}

/* ══════════════════════════════════════════════════════════════
   START FLASHCARD
══════════════════════════════════════════════════════════════ */
async function startFC(key, setId) {
  currentFCKey   = key;
  const derivedId = setId ?? parseInt(key.replace(/^fc/, ""));
  if (!isNaN(derivedId)) currentFCSetId = derivedId;

  // Reset state sebelum await
  fcCards = []; fcIdx = 0; fcFlipState = 0;
  hideSRSButtons();

  closeLayer("layer-fc", true);
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  document.getElementById("fc-screen").classList.add("active");
  _navStack = [{ type:"screen", id:"fc-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  document.getElementById("fc-title").textContent = "Flashcard";
  document.getElementById("fc-sub").textContent   = "Memuat kosakata...";
  document.getElementById("fc-card-wrap").style.display = "none";
  document.getElementById("fc-done-wrap").style.display = "none";

  const _hzEl = document.getElementById("fc-hanzi");
  if (_hzEl) _hzEl.textContent = "";
  const _fcCardEl = document.getElementById("fc-card");
  if (_fcCardEl) {
    _fcCardEl.style.transition = "none";
    _fcCardEl.classList.remove("flipped-once","flipped-twice");
    void _fcCardEl.offsetWidth;
    _fcCardEl.style.transition = "";
  }

  if (currentFCSetId) {
    const { data: setMeta } = await supa.from("flashcard_sets").select("title, badge").eq("id", currentFCSetId).single();
    if (setMeta) document.getElementById("fc-title").textContent = setMeta.title.replace("Flashcard","Daftar Kata");
  }
  document.getElementById("fc-total").textContent = "...";

  const wrap   = document.querySelector(".fc-wrap");
  let loadEl   = document.getElementById("fc-loading");
  if (!loadEl) {
    loadEl = document.createElement("div");
    loadEl.id = "fc-loading";
    loadEl.style.cssText = "text-align:center;padding:60px 0;color:var(--dim);font-size:13px;";
    loadEl.innerHTML = '<span class="spinner"></span>Memuat kartu...';
    wrap.insertBefore(loadEl, wrap.firstChild);
  }
  loadEl.style.display = "";

  // Ambil kartu dari DB
  const { data, error } = await supa
    .from("flashcard_cards")
    .select("*")
    .eq("set_id", currentFCSetId)
    .order("id", { ascending: true });

  loadEl.style.display = "none";

  if (error || !data || data.length === 0) {
    document.getElementById("fc-sub").textContent         = error ? "Gagal memuat — cek koneksi" : "Belum ada kartu untuk hari ini";
    document.getElementById("fc-card-wrap").style.display = "";
    document.getElementById("fc-hanzi").textContent       = error ? "⚠️" : "📭";
    return;
  }

  // Ambil progress SRS user (paralel)
  const cardIds   = data.map((c) => c.id);
  const srsMap    = await srsFetchProgress(cardIds);
  const todayStr  = new Date().toISOString().split("T")[0];

  // Pisah: kartu yang due hari ini vs belum due
  const allCards = data.map((c) => ({
    hz: c.hanzi, py: c.pinyin, id: c.arti,
    _personal: !!c.added_by, _id: c.id,
    _srs: srsMap.get(c.id) || null,
  }));

  const dueCards  = allCards.filter((c) => !c._srs || c._srs.next_review <= todayStr);
  const newCards  = allCards.filter((c) => !c._srs); // belum pernah direview
  const doneCards = allCards.filter((c) =>  c._srs && c._srs.next_review > todayStr);

  // Prioritas: due dulu (di-shuffle), baru kartu baru (jika due kosong)
  // Kalau semua sudah selesai untuk hari ini → tampilkan semua (review mode)
  let queue;
  if (dueCards.length > 0) {
    queue = shuffle(dueCards);
  } else {
    // Semua sudah review hari ini → mode review ulang semua
    queue = shuffle(allCards);
  }

  fcCards = queue;
  fcIdx   = 0; fcFlipState = 0;

  // Label subtitle
  const personalCount = data.filter((c) => c.added_by).length;
  const defaultCount  = data.length - personalCount;
  const dueLabel      = dueCards.length < allCards.length
    ? ` · ${dueCards.length} due, ${doneCards.length} selesai`
    : "";
  document.getElementById("fc-sub").textContent =
    (personalCount > 0
      ? `${defaultCount} bawaan + ${personalCount} personal`
      : `${fcCards.length} kartu`) + dueLabel;

  document.getElementById("fc-total").textContent = fcCards.length;
  document.getElementById("fc-done-wrap").style.display = "none";
  document.getElementById("fc-card-wrap").style.display = "none";
  renderFCCard();
  document.getElementById("fc-card-wrap").style.display = "";
}

/* ══════════════════════════════════════════════════════════════
   RENDER & FLIP
══════════════════════════════════════════════════════════════ */
function renderFCCard() {
  if (fcIdx >= fcCards.length) { showFCDone(); return; }
  const card = fcCards[fcIdx];
  fcFlipState = 0;
  hideSRSButtons();

  const el = document.getElementById("fc-card");
  el.style.transition = "none";
  el.classList.remove("flipped-once","flipped-twice");
  el.querySelector(".fc-back1").style.display = "none";
  el.querySelector(".fc-back2").style.display = "none";

  document.getElementById("fc-hanzi").textContent  = card.hz;
  document.getElementById("fc-hanzi2").textContent = card.hz;
  document.getElementById("fc-hanzi3").textContent = card.hz;
  document.getElementById("fc-pinyin").innerHTML   = colorPy(card.py);
  document.getElementById("fc-pinyin2").innerHTML  = colorPy(card.py);
  document.getElementById("fc-arti").textContent   = card.id;

  // SRS badge kecil di sudut kartu (level)
  _renderSRSBadge(card);

  const ovR = document.getElementById("fc-ov-right");
  const ovL = document.getElementById("fc-ov-left");
  if (ovR) ovR.style.opacity = "0";
  if (ovL) ovL.style.opacity = "0";

  void el.offsetWidth;
  el.style.transition = "";
  el.style.animation  = "fcSwipeIn .3s ease";
  el.addEventListener("animationend", () => { el.style.animation = ""; }, { once: true });

  const hint = document.getElementById("fc-swipe-hint");
  if (hint) hint.style.display = "";

  const doneWrap = document.getElementById("fc-done-wrap");
  if (doneWrap) {
    doneWrap.style.minHeight     = "";
    doneWrap.style.display       = "none";
    doneWrap.style.flexDirection = "";
    doneWrap.style.alignItems    = "";
    doneWrap.style.justifyContent = "";
  }

  document.getElementById("fc-cur").textContent  = fcIdx + 1;
  document.getElementById("fc-prog").style.width = (fcIdx / fcCards.length) * 100 + "%";
}

/* ── Badge SRS level kecil di kartu ── */
function _renderSRSBadge(card) {
  const el = document.getElementById("fc-card");
  let badge = el.querySelector(".fc-srs-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.className = "fc-srs-badge";
    badge.style.cssText = [
      "position:absolute",
      "top:10px",
      "left:12px",
      "font-size:9px",
      "font-weight:700",
      "padding:2px 7px",
      "border-radius:20px",
      "z-index:10",
      "pointer-events:none",
      "opacity:0.75",
    ].join(";");
    el.querySelector(".fc-front").appendChild(badge);
  }

  if (!card._srs) {
    badge.textContent    = "BARU";
    badge.style.background = "rgba(96,165,250,0.18)";
    badge.style.color      = "#60a5fa";
    badge.style.border     = "1px solid rgba(96,165,250,0.3)";
  } else {
    const lvl = card._srs.srs_level;
    const colors = [
      { bg:"rgba(248,113,113,0.15)", c:"#f87171", b:"rgba(248,113,113,0.3)", lbl:"LV 0" },
      { bg:"rgba(251,146,60,0.15)",  c:"#fb923c", b:"rgba(251,146,60,0.3)",  lbl:"LV 1" },
      { bg:"rgba(250,204,21,0.15)",  c:"#facc15", b:"rgba(250,204,21,0.3)",  lbl:"LV 2" },
      { bg:"rgba(74,222,128,0.15)",  c:"#4ade80", b:"rgba(74,222,128,0.3)",  lbl:"LV 3" },
      { bg:"rgba(232,201,109,0.18)", c:"var(--gold)", b:"rgba(232,201,109,0.35)", lbl:`LV ${lvl}` },
    ];
    const ci = Math.min(lvl, colors.length - 1);
    badge.textContent      = colors[ci].lbl;
    badge.style.background = colors[ci].bg;
    badge.style.color      = colors[ci].c;
    badge.style.border     = `1px solid ${colors[ci].b}`;
  }
}

/* ── Flip Card ── */
function flipFC() {
  const el = document.getElementById("fc-card");
  const b1 = el.querySelector(".fc-back1");
  const b2 = el.querySelector(".fc-back2");

  if (fcFlipState === 0) {
    // Flip pertama → tampilkan pinyin
    b1.style.display = ""; b2.style.display = "none";
    el.classList.add("flipped-once");
    fcFlipState = 1;

    // Auto-speak
    const card = fcCards[fcIdx];
    if (card?.hz) {
      speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(card.hz);
      utt.lang = "zh-CN"; utt.rate = 0.85;
      speechSynthesis.speak(utt);
    }

  } else if (fcFlipState === 1) {
    // Flip kedua → tampilkan arti + tombol SRS
    fcFlipState = -1;
    b1.style.display = "none"; b2.style.display = "";
    el.classList.remove("flipped-once");
    el.classList.add("flipped-twice");

    const flipTimeout = setTimeout(() => {
      if (fcFlipState === -1) { fcFlipState = 2; showSRSButtons(); }
    }, 600);
    el.addEventListener("transitionend", () => {
      clearTimeout(flipTimeout);
      if (fcFlipState === -1) { fcFlipState = 2; showSRSButtons(); }
    }, { once: true });

  } else if (fcFlipState === -1) {
    return; // Sedang animasi, abaikan

  } else {
    // Sudah di sisi arti dan tidak ada tombol SRS (fallback)
    fcNav(1);
  }
}

/* ══════════════════════════════════════════════════════════════
   NAVIGATE & DONE
══════════════════════════════════════════════════════════════ */
function fcNav(dir) {
  hideSRSButtons();
  fcIdx += dir;
  if (fcIdx < 0) fcIdx = 0;
  if (fcIdx >= fcCards.length) { showFCDone(); return; }
  renderFCCard();
}

function showFCDone() {
  hideSRSButtons();
  document.getElementById("fc-card-wrap").style.display = "none";

  const doneWrap = document.getElementById("fc-done-wrap");
  const screen   = document.getElementById("fc-screen");
  const screenH  = screen ? screen.clientHeight : window.innerHeight;
  const hdEl     = document.querySelector("#fc-screen .fc-hd");
  const hdH      = hdEl ? hdEl.offsetHeight : 72;
  const progEl   = document.querySelector("#fc-screen .fc-prog");
  const progH    = progEl ? progEl.offsetHeight : 4;

  doneWrap.style.minHeight      = (screenH - hdH - progH) + "px";
  doneWrap.style.display        = "flex";
  doneWrap.style.flexDirection  = "column";
  doneWrap.style.alignItems     = "center";
  doneWrap.style.justifyContent = "center";

  document.getElementById("fc-prog").style.width = "100%";
  document.getElementById("fc-cur").textContent  = fcCards.length;

  const hint = document.getElementById("fc-swipe-hint");
  if (hint) hint.style.display = "none";

  // Statistik sesi
  _renderDoneStats();
}

function _renderDoneStats() {
  const hafal  = fcCards.filter((c) => c._srsQuality === 5).length;
  const sulit  = fcCards.filter((c) => c._srsQuality === 3).length;
  const lupa   = fcCards.filter((c) => c._srsQuality === 0).length;
  const total  = fcCards.length;

  let statsEl = document.getElementById("fc-done-stats");
  if (!statsEl) {
    statsEl = document.createElement("div");
    statsEl.id = "fc-done-stats";
    statsEl.style.cssText = "margin-top:12px;display:flex;gap:12px;justify-content:center;";
    const doneWrap = document.getElementById("fc-done-wrap");
    // Sisipkan setelah .fc-done-sub
    const sub = doneWrap.querySelector(".fc-done-sub");
    if (sub) sub.insertAdjacentElement("afterend", statsEl);
    else doneWrap.appendChild(statsEl);
  }

  const pct = total > 0 ? Math.round((hafal / total) * 100) : 0;

  statsEl.innerHTML = [
    _statChip("✅", hafal, "#4ade80", "rgba(74,222,128,0.12)"),
    _statChip("😅", sulit, "#fb923c", "rgba(251,146,60,0.12)"),
    _statChip("🔁", lupa,  "#f87171", "rgba(248,113,113,0.12)"),
    `<div style="font-size:11px;color:var(--dim2);align-self:center;margin-left:4px;">${pct}% hafal</div>`,
  ].join("");
}

function _statChip(icon, count, color, bg) {
  return `<div style="display:flex;align-items:center;gap:5px;padding:6px 12px;border-radius:20px;background:${bg};color:${color};font-size:12px;font-weight:700;">${icon} ${count}</div>`;
}

/* ══════════════════════════════════════════════════════════════
   RESTART & CLOSE
══════════════════════════════════════════════════════════════ */
function restartFC() {
  speechSynthesis.cancel();
  hideSRSButtons();
  startFC(currentFCKey, currentFCSetId);
}

function closeFC() {
  speechSynthesis.cancel();
  hideSRSButtons();
  if (kosCurrentSetId && currentFCKey === `fc${kosCurrentSetId}`) backToLayer("layer-kos-deck");
  else                                                              backToLayer("layer-fc");
}

function isFCDone(dayIdx) {
  const fcDone = lsGet("hsk_fc") || {};
  return !!fcDone[FC_KEYS[dayIdx]];
}

/* ══════════════════════════════════════════════════════════════
   FC GRID (layer-fc)
══════════════════════════════════════════════════════════════ */
async function renderFCGrid() {
  const grid = document.getElementById("fc-grid");
  if (!grid) return;

  const { data: sets, error } = await supa
    .from("flashcard_sets")
    .select("id, title, description, hsk_level, badge")
    .order("id", { ascending: true });

  if (error || !sets) {
    grid.innerHTML = '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat data</div>';
    return;
  }

  // Ambil jumlah kartu yang due hari ini per set (kalau user sudah login)
  const todayStr = new Date().toISOString().split("T")[0];
  const user     = supa.auth.getUser ? (await supa.auth.getUser()).data?.user : null;
  let dueMap     = new Map(); // setId → dueCount

  if (user) {
    // Ambil semua progress sekaligus
    const { data: allProgress } = await supa
      .from("user_card_progress")
      .select("card_id, next_review")
      .eq("user_id", user.id);

    // Ambil mapping card_id → set_id
    const { data: allCards } = await supa
      .from("flashcard_cards")
      .select("id, set_id");

    if (allProgress && allCards) {
      const cardToSet = new Map(allCards.map((c) => [c.id, c.set_id]));
      const reviewedIds = new Set(allProgress.map((p) => p.card_id));

      // Hitung kartu baru (belum pernah direview) per set
      allCards.forEach((c) => {
        if (!reviewedIds.has(c.id)) {
          dueMap.set(c.set_id, (dueMap.get(c.set_id) || 0) + 1);
        }
      });

      // Tambah kartu yang due hari ini (sudah pernah review tapi jadwal sudah tiba)
      allProgress.forEach((p) => {
        if (p.next_review <= todayStr) {
          const sid = cardToSet.get(p.card_id);
          if (sid) dueMap.set(sid, (dueMap.get(sid) || 0) + 1);
        }
      });
    }
  }

  grid.innerHTML = sets.map((s) => {
    const key      = `fc${s.id}`;
    const desc     = s.description || "20 kata baru";
    const dueCount = dueMap.get(s.id);
    const dueTag   = dueCount != null
      ? `<span style="display:inline-flex;align-items:center;gap:4px;background:rgba(232,201,109,0.12);border:1px solid rgba(232,201,109,0.25);border-radius:20px;padding:2px 8px;font-size:10px;color:var(--gold);font-weight:600;">⏰ ${dueCount} due</span>`
      : `<span class="item-date">20 kartu</span>`;

    return `<div class="item-card" onclick="startFC('${key}', ${s.id})">
      <div class="item-card-top"><span class="day-badge">${s.badge || ((s.hsk_level||"hsk1")==="hsk1"?"HSK 1":"HSK 2")}</span></div>
      <div class="item-title">${s.title.replace("Flashcard","Daftar Kata")}</div>
      <div class="item-desc">${desc}</div>
      <div class="item-meta">${dueTag}<button class="btn-open" onclick="event.stopPropagation();startFC('${key}', ${s.id})">Mulai →</button></div>
    </div>`;
  }).join("");
}

function openKosvok() { openLayer("layer-fc"); renderFCGrid(); }

/* ══════════════════════════════════════════════════════════════
   SWIPE ENGINE (Touch + Mouse + Keyboard)
══════════════════════════════════════════════════════════════ */
(function () {
  let sx=0, sy=0, sTime=0, dragging=false, curX=0;
  const MIN_SWIPE    = 60;
  const MAX_TAP_MOVE = 10;
  const MAX_TAP_MS   = 300;
  let _lastTouchEnd  = 0;
  let _animating     = false;

  function isFC()    { return document.getElementById("fc-screen")?.classList.contains("active"); }
  function getCard() { return document.getElementById("fc-card"); }
  function getOvR()  { return document.getElementById("fc-ov-right"); }
  function getOvL()  { return document.getElementById("fc-ov-left"); }
  function getWrap() { return document.getElementById("fc-card-wrap"); }

  function resetCardPos() {
    const el = getCard(); if (!el) return;
    el.classList.remove("is-dragging");
    el.style.transform = ""; el.style.opacity = "";
    const r = getOvR(); if (r) r.style.opacity = "0";
    const l = getOvL(); if (l) l.style.opacity = "0";
  }

  function dismissCard(dir) {
    // Swipe tanpa rating SRS → otomatis "Sulit" (q=3) supaya tetap tercatat
    if (_animating) return; _animating = true;
    const el = getCard(); if (!el) { _animating = false; return; }

    // Kanan = hafal (q=5), Kiri = lupa (q=0)
    const quality = dir > 0 ? 5 : 0;
    const card    = fcCards[fcIdx];
    if (card) {
      card._srsQuality = quality;
      srsSaveReview(card._id, quality).catch(console.error);
    }

    el.style.setProperty("--fc-tx",  dir > 0 ? "130%" : "-130%");
    el.style.setProperty("--fc-rot", dir > 0 ? "18deg" : "-18deg");
    el.style.animation = "fcSwipeOut .32s cubic-bezier(.4,0,.6,1) forwards";
    el.addEventListener("animationend", () => {
      el.style.animation = "";
      resetCardPos();
      _animating = false;
      hideSRSButtons();
      fcNav(dir);
    }, { once: true });
  }

  function applyDrag(dx) {
    const el  = getCard(); if (!el) return;
    const rot = dx * 0.07;
    el.style.transform = `translateX(${dx}px) rotate(${rot}deg)`;
    const ratio = Math.min(Math.abs(dx) / 90, 1);
    const r = getOvR(); const l = getOvL();
    if (r) r.style.opacity = dx > 0 ? ratio : "0";
    if (l) l.style.opacity = dx < 0 ? ratio : "0";
  }

  function handleStart(clientX, clientY) {
    if (!isFC() || _animating) return false;
    sx = clientX; sy = clientY; sTime = Date.now(); curX = 0; dragging = true;
    const el = getCard(); if (el) el.classList.add("is-dragging");
    return true;
  }

  function handleMove(clientX, clientY) {
    if (!dragging || !isFC()) return;
    curX = clientX - sx;
    const dy = clientY - sy;
    if (Math.abs(curX) > Math.abs(dy)) applyDrag(curX);
  }

  function handleEnd(clientX, clientY) {
    if (!dragging || !isFC()) return;
    dragging = false;
    const dx   = clientX - sx, dy = clientY - sy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const dt   = Date.now() - sTime;

    if (dist < MAX_TAP_MOVE && dt < MAX_TAP_MS) { resetCardPos(); flipFC(); return; }
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= MIN_SWIPE) {
      dismissCard(dx > 0 ? 1 : -1);
    } else {
      const el = getCard();
      if (el) { el.classList.remove("is-dragging"); el.style.transition = "transform .25s ease, opacity .25s ease"; }
      resetCardPos();
      setTimeout(() => { const c = getCard(); if (c) c.style.transition = ""; }, 260);
    }
  }

  function attachListeners() {
    const wrap = getWrap(); if (!wrap) return;
    wrap.addEventListener("touchstart",  (e) => { handleStart(e.touches[0].clientX, e.touches[0].clientY); }, { passive: true });
    wrap.addEventListener("touchmove",   (e) => {
      if (!dragging || !isFC()) return;
      const dx = e.touches[0].clientX - sx, dy = e.touches[0].clientY - sy;
      if (Math.abs(dx) > Math.abs(dy) + 5) e.preventDefault();
      handleMove(e.touches[0].clientX, e.touches[0].clientY);
    }, { passive: false });
    wrap.addEventListener("touchend",    (e) => { _lastTouchEnd = Date.now(); handleEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY); }, { passive: true });
    wrap.addEventListener("touchcancel", ()  => { dragging = false; resetCardPos(); }, { passive: true });
  }

  // Mouse (desktop)
  document.addEventListener("mousedown", (e) => {
    if (!isFC() || e.button !== 0 || _animating) return;
    if (Date.now() - _lastTouchEnd < 500) return;
    const wrap = getWrap(); if (!wrap || !wrap.contains(e.target)) return;
    handleStart(e.clientX, e.clientY);
  });
  document.addEventListener("mousemove", (e) => { if (!dragging || !isFC()) return; handleMove(e.clientX, e.clientY); });
  document.addEventListener("mouseup",   (e) => { if (!dragging || !isFC() || e.button !== 0) return; if (Date.now() - _lastTouchEnd < 500) return; handleEnd(e.clientX, e.clientY); });

  // Keyboard
  document.addEventListener("keydown", (e) => {
    if (!isFC()) return;
    if      (e.key === "ArrowRight")              { e.preventDefault(); dismissCard(1);  }
    else if (e.key === "ArrowLeft")               { e.preventDefault(); dismissCard(-1); }
    else if (e.key === " " || e.key === "Enter")  { e.preventDefault(); flipFC();        }
    // Shortcut SRS: 1=Lupa, 2=Sulit, 3=Hafal (hanya saat tombol SRS tampil)
    else if (e.key === "1") { const b = document.getElementById("fc-srs-btns"); if (b && b.style.display !== "none") srsRate(0); }
    else if (e.key === "2") { const b = document.getElementById("fc-srs-btns"); if (b && b.style.display !== "none") srsRate(3); }
    else if (e.key === "3") { const b = document.getElementById("fc-srs-btns"); if (b && b.style.display !== "none") srsRate(5); }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", attachListeners);
  else                                   attachListeners();
})();