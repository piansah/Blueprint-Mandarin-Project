/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   FLASHCARD.JS — Flashcard Engine + SRS (SM-2 Full) + Swipe/Touch/Mouse/Keyboard
   FIX: Query .or() di renderFCGrid diganti dua query terpisah
   FIX: Event listener cleanup — listeners hanya aktif saat FC screen aktif

   SRS Rules:
   - Hafal (quality=5):
       srs_level 0 ❯❯ interval 1 hari
       srs_level 1 ❯❯ interval 6 hari
       srs_level 2+ ❯❯ interval = round(interval × ease_factor)
       ease_factor naik: min(3.5, ef + 0.1)
   - Lupa (quality=0):
       interval = 1, srs_level = 0
       ease_factor turun: max(1.3, ef - 0.2)
   - Recycle: kartu lupa masuk ulang di akhir antrian sesi (nilai tetap jujur)
   ============================================================ */

/* ── State ── */
let currentFCKey = null;
let currentFCSetId = null;
let fcCards = [];
let fcIdx = 0;
let fcFlipState = 0;
let _fcUniqueTotal = 0;
let _fcHafal = 0;
let _fcLupa = 0;

/* Set untuk lacak kartu yang sudah dicatat lupa di sesi ini */
let _fcLupaIds = new Set();

/* Buffer review sementara — TIDAK disimpan ke DB sampai done screen.
   Map<cardId, quality> — hanya simpan review pertama yang jujur per kartu */
let _fcPendingReviews = new Map();

/* XP State */
let _fcPrevSessionXP = 0;

/* Event listener references for cleanup */
let _fcEventListeners = {
  mousedown: null,
  mousemove: null,
  mouseup: null,
  keydown: null,
  touchstart: null,
  touchmove: null,
  touchend: null,
  touchcancel: null,
};
let _fcIsActive = false;
let _fcWrapElement = null;

/* ══════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════ */
function _todayStr() {
  return new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, timezone lokal browser
}

async function _getUser() {
  if (!supa?.auth?.getUser) return null;
  const { data } = await supa.auth.getUser();
  return data?.user ?? null;
}

/* ══════════════════════════════════════════════════════════════
   SRS ENGINE — SM-2 Full
══════════════════════════════════════════════════════════════ */
function srsCalc(prev, quality) {
  let { srs_level, interval_days, ease_factor } = prev;

  if (quality < 3) {
    /* Lupa: reset sepenuhnya */
    srs_level = 0;
    interval_days = 1;
    ease_factor = Math.max(1.3, ease_factor - 0.2);
  } else {
    /* Hafal: bootstrap interval untuk 2 review pertama */
    if (srs_level === 0) {
      interval_days = 1;
    } else if (srs_level === 1) {
      interval_days = 6;
    } else {
      interval_days = Math.max(1, Math.round(interval_days * ease_factor));
    }
    srs_level += 1;
    /* EF naik proporsional sesuai srs_level — kartu baru lebih hati-hati,
       kartu yang sudah terbukti hafal berkali-kali tumbuh lebih agresif.
       Level 1 → +0.02, Level 2 → +0.04, Level 3 → +0.06, dst, max +0.1 */
    const efBoost = Math.min(0.1, 0.02 * srs_level);
    ease_factor = Math.min(3.5, ease_factor + efBoost);
  }

  const next = new Date();
  next.setDate(next.getDate() + interval_days);
  const next_review = next.toISOString().split("T")[0];

  return { srs_level, interval_days, ease_factor, next_review };
}

async function srsSaveReview(cardId, quality) {
  const user = await _getUser();
  if (!user || !cardId) return;

  const { data: existing } = await supa
    .from("user_card_progress")
    .select("srs_level, interval_days, ease_factor")
    .eq("user_id", user.id)
    .eq("card_id", cardId)
    .maybeSingle();

  const prev = existing ?? { srs_level: 0, interval_days: 1, ease_factor: 2.5 };
  const next = srsCalc(prev, quality);

  const { error: upsertErr } = await supa.from("user_card_progress").upsert(
    {
      user_id: user.id,
      card_id: cardId,
      srs_level: next.srs_level,
      interval_days: next.interval_days,
      ease_factor: next.ease_factor,
      last_reviewed: _todayStr(),
      next_review: next.next_review,
    },
    { onConflict: "user_id,card_id" },
  );
  if (upsertErr) throw upsertErr;
}

/* FIX: Chunk .in() query agar tidak over URL limit (400 error) */
function _chunkArray(arr, size) {
  const chunks = [];
  for (let i = 0; i < arr.length; i += size) {
    chunks.push(arr.slice(i, i + size));
  }
  return chunks;
}

async function srsFetchProgress(cardIds) {
  const user = await _getUser();
  if (!user || !cardIds.length) return new Map();

  /* Chunk per 100 ID agar URL tidak terlalu panjang */
  const chunks = _chunkArray(cardIds, 100);
  const allRows = [];

  for (const chunk of chunks) {
    const { data } = await supa
      .from("user_card_progress")
      .select(
        "card_id, srs_level, interval_days, ease_factor, next_review, last_reviewed",
      )
      .eq("user_id", user.id)
      .in("card_id", chunk);
    if (data) allRows.push(...data);
  }

  const map = new Map();
  allRows.forEach((r) => map.set(r.card_id, r));
  return map;
}

/* ══════════════════════════════════════════════════════════════
   EVENT LISTENER MANAGEMENT — Hanya aktif saat FC screen terbuka
══════════════════════════════════════════════════════════════ */
function _isFCActive() {
  return _fcIsActive && !!document.getElementById("fc-screen")?.classList.contains("active");
}

function _getFCCard() {
  return document.getElementById("fc-card");
}

function _getFCOvR() {
  return document.getElementById("fc-ov-right");
}

function _getFCOvL() {
  return document.getElementById("fc-ov-left");
}

function _getFCWrap() {
  return document.getElementById("fc-card-wrap");
}

/* Reset card position helper */
function _resetCardPos() {
  const el = _getFCCard();
  if (!el) return;
  el.classList.remove("is-dragging");
  el.style.transform = "";
  el.style.opacity = "";
  const r = _getFCOvR();
  if (r) r.style.opacity = "0";
  const l = _getFCOvL();
  if (l) l.style.opacity = "0";
}

/* Swipe animation state */
let _fcSwipeAnimating = false;
let _fcDragState = { sx: 0, sy: 0, sTime: 0, dragging: false };

function _applyDrag(dx) {
  const el = _getFCCard();
  if (!el) return;
  el.style.transform = `translateX(${dx}px) rotate(${dx * 0.07}deg)`;
  const ratio = Math.min(Math.abs(dx) / 90, 1);
  const r = _getFCOvR();
  if (r) r.style.opacity = dx > 0 ? ratio : "0";
  const l = _getFCOvL();
  if (l) l.style.opacity = dx < 0 ? ratio : "0";
}

function _handleStart(clientX, clientY) {
  if (!_isFCActive() || _fcSwipeAnimating) return;
  _fcDragState.sx = clientX;
  _fcDragState.sy = clientY;
  _fcDragState.sTime = Date.now();
  _fcDragState.dragging = true;
  const el = _getFCCard();
  if (el) el.classList.add("is-dragging");
}

function _handleMove(clientX, clientY) {
  if (!_fcDragState.dragging || !_isFCActive()) return;
  const dx = clientX - _fcDragState.sx;
  const dy = clientY - _fcDragState.sy;
  if (Math.abs(dx) > Math.abs(dy)) _applyDrag(dx);
}

function _dismissCard(dir) {
  if (_fcSwipeAnimating) return;
  _fcSwipeAnimating = true;

  const el = _getFCCard();
  if (!el) {
    _fcSwipeAnimating = false;
    return;
  }

  const quality = dir > 0 ? 5 : 0;
  const card = fcCards[fcIdx];

  /* Buffer review — catat review pertama yang jujur per kartu */
  if (card) {
    const isFirstLupa = quality === 0 && !_fcLupaIds.has(card._id);
    const isHafalBaru = quality === 5 && !_fcLupaIds.has(card._id);
    if ((isHafalBaru || isFirstLupa) && !_fcPendingReviews.has(card._id)) {
      _fcPendingReviews.set(card._id, quality);
    }
  }

  el.style.setProperty("--fc-tx", dir > 0 ? "130%" : "-130%");
  el.style.setProperty("--fc-rot", dir > 0 ? "18deg" : "-18deg");
  el.style.animation = "fcSwipeOut .32s cubic-bezier(.4,0,.6,1) forwards";

  el.addEventListener(
    "animationend",
    () => {
      el.style.animation = "";
      _resetCardPos();
      _fcSwipeAnimating = false;
      if (dir > 0) fcNavHafal();
      else fcNavLupa();
    },
    { once: true },
  );
}

function _handleEnd(clientX, clientY) {
  if (!_fcDragState.dragging || !_isFCActive()) {
    _fcDragState.dragging = false;
    return;
  }
  _fcDragState.dragging = false;
  const dx = clientX - _fcDragState.sx;
  const dy = clientY - _fcDragState.sy;
  const dist = Math.hypot(dx, dy);
  const dt = Date.now() - _fcDragState.sTime;

  if (dist < 10 && dt < 300) {
    _resetCardPos();
    flipFC();
    return;
  }

  if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= 60) {
    _dismissCard(dx > 0 ? 1 : -1);
  } else {
    const el = _getFCCard();
    if (el) {
      el.classList.remove("is-dragging");
      el.style.transition = "transform .25s ease, opacity .25s ease";
      _resetCardPos();
      setTimeout(() => {
        if (el) el.style.transition = "";
      }, 260);
    }
  }
}

/* Keyboard handler */
function _handleKeydown(e) {
  if (!_isFCActive()) return;
  if (e.key === "ArrowRight") {
    e.preventDefault();
    _dismissCard(1);
  } else if (e.key === "ArrowLeft") {
    e.preventDefault();
    _dismissCard(-1);
  } else if (e.key === " " || e.key === "Enter") {
    e.preventDefault();
    flipFC();
  }
}

/* Touch handlers */
let _lastTouchEnd = 0;

function _handleTouchStart(e) {
  if (!_isFCActive()) return;
  /* Jangan intercept tap pada toolbar (Dengarkan / Coba Ucapkan) */
  if (e.target.closest("#spk-toolbar")) return;
  _handleStart(e.touches[0].clientX, e.touches[0].clientY);
}

function _handleTouchMove(e) {
  if (!_fcDragState.dragging || !_isFCActive()) return;
  const dx = e.touches[0].clientX - _fcDragState.sx;
  const dy = e.touches[0].clientY - _fcDragState.sy;
  if (Math.abs(dx) > Math.abs(dy) + 5) e.preventDefault();
  _handleMove(e.touches[0].clientX, e.touches[0].clientY);
}

function _handleTouchEnd(e) {
  if (!_isFCActive()) return;
  _lastTouchEnd = Date.now();
  _handleEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
}

function _handleTouchCancel() {
  _fcDragState.dragging = false;
  _resetCardPos();
}

/* Mouse handlers */
function _handleMouseDown(e) {
  if (!_isFCActive() || e.button !== 0 || _fcSwipeAnimating) return;
  if (Date.now() - _lastTouchEnd < 500) return;
  const wrap = _getFCWrap();
  if (!wrap?.contains(e.target)) return;
  /* Jangan intercept klik pada toolbar (Dengarkan / Coba Ucapkan) */
  if (e.target.closest("#spk-toolbar")) return;
  _handleStart(e.clientX, e.clientY);
}

function _handleMouseMove(e) {
  if (_fcDragState.dragging && _isFCActive()) _handleMove(e.clientX, e.clientY);
}

function _handleMouseUp(e) {
  if (!_fcDragState.dragging || !_isFCActive() || e.button !== 0) return;
  if (Date.now() - _lastTouchEnd < 500) return;
  _handleEnd(e.clientX, e.clientY);
}

/* Attach all event listeners */
function _attachFCEventListeners() {
  if (_fcEventListeners.mousedown) return; // already attached

  _fcEventListeners.mousedown = _handleMouseDown;
  _fcEventListeners.mousemove = _handleMouseMove;
  _fcEventListeners.mouseup = _handleMouseUp;
  _fcEventListeners.keydown = _handleKeydown;
  _fcEventListeners.touchstart = _handleTouchStart;
  _fcEventListeners.touchmove = _handleTouchMove;
  _fcEventListeners.touchend = _handleTouchEnd;
  _fcEventListeners.touchcancel = _handleTouchCancel;

  document.addEventListener("mousedown", _fcEventListeners.mousedown);
  document.addEventListener("mousemove", _fcEventListeners.mousemove);
  document.addEventListener("mouseup", _fcEventListeners.mouseup);
  document.addEventListener("keydown", _fcEventListeners.keydown);

  const wrap = _getFCWrap();
  if (wrap) {
    wrap.addEventListener("touchstart", _fcEventListeners.touchstart, { passive: true });
    wrap.addEventListener("touchmove", _fcEventListeners.touchmove, { passive: false });
    wrap.addEventListener("touchend", _fcEventListeners.touchend, { passive: true });
    wrap.addEventListener("touchcancel", _fcEventListeners.touchcancel, { passive: true });
  }
}

/* Detach all event listeners */
function _detachFCEventListeners() {
  if (!_fcEventListeners.mousedown) return;

  document.removeEventListener("mousedown", _fcEventListeners.mousedown);
  document.removeEventListener("mousemove", _fcEventListeners.mousemove);
  document.removeEventListener("mouseup", _fcEventListeners.mouseup);
  document.removeEventListener("keydown", _fcEventListeners.keydown);

  const wrap = _getFCWrap();
  if (wrap) {
    wrap.removeEventListener("touchstart", _fcEventListeners.touchstart);
    wrap.removeEventListener("touchmove", _fcEventListeners.touchmove);
    wrap.removeEventListener("touchend", _fcEventListeners.touchend);
    wrap.removeEventListener("touchcancel", _fcEventListeners.touchcancel);
  }

  _fcEventListeners = {
    mousedown: null,
    mousemove: null,
    mouseup: null,
    keydown: null,
    touchstart: null,
    touchmove: null,
    touchend: null,
    touchcancel: null,
  };
}

/* Activate FC mode — attach listeners and set flag */
function _activateFCMode() {
  if (_fcIsActive) return;
  _fcIsActive = true;
  _fcSwipeAnimating = false;
  _fcDragState = { sx: 0, sy: 0, sTime: 0, dragging: false };
  _attachFCEventListeners();
}

/* Deactivate FC mode — detach listeners and reset flag */
function _deactivateFCMode() {
  if (!_fcIsActive) return;
  _fcIsActive = false;
  _fcSwipeAnimating = false;
  _fcDragState.dragging = false;
  _detachFCEventListeners();
}

/* ══════════════════════════════════════════════════════════════
   START FC DUE — Review semua kartu due lintas semua deck
══════════════════════════════════════════════════════════════ */
async function startFCDue() {
  currentFCKey = "due";
  currentFCSetId = null;

  /* Reset state */
  fcCards = [];
  fcIdx = 0;
  fcFlipState = 0;
  _fcUniqueTotal = 0;
  _fcHafal = 0;
  _fcLupa = 0;
  _fcLupaIds = new Set();
  _fcPendingReviews = new Map();
  _fcPrevSessionXP = 0;

  /* Activate FC event listeners */
  _activateFCMode();

  document
    .querySelectorAll(".layer")
    .forEach((l) => l.classList.remove("active"));
  document.body.style.overflow = "";
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById("fc-screen").classList.add("active");
  _navStack = [{ type: "screen", id: "fc-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  /* Reset UI */
  const titleEl = document.getElementById("fc-title");
  const subEl = document.getElementById("fc-sub");
  if (titleEl) titleEl.textContent = "Review Due";
  if (subEl) subEl.textContent = "Memuat kartu...";

  document.getElementById("fc-card-wrap").style.display = "none";
  document.getElementById("fc-done-wrap").style.display = "none";

  const cardEl = document.getElementById("fc-card");
  if (cardEl) {
    cardEl.style.transition = "none";
    cardEl.classList.remove("flipped-once", "flipped-twice");
    void cardEl.offsetWidth;
    cardEl.style.transition = "";
  }
  const hzEl = document.getElementById("fc-hanzi");
  if (hzEl) hzEl.textContent = "";

  /* Loading */
  const wrap = document.querySelector(".fc-wrap");
  let loadEl = document.getElementById("fc-loading");
  if (!loadEl) {
    loadEl = document.createElement("div");
    loadEl.id = "fc-loading";
    loadEl.style.cssText =
      "text-align:center;padding:60px 0;color:var(--dim);font-size:13px;";
    loadEl.innerHTML = '<span class="spinner"></span>Memuat kartu...';
    wrap.insertBefore(loadEl, wrap.firstChild);
  }
  loadEl.style.display = "";

  const today = _todayStr();
  const user = await _getUser();

  if (!user) {
    loadEl.style.display = "none";
    if (subEl) subEl.textContent = "Login dulu untuk review due";
    return;
  }

  /* Ambil semua progress milik user (card_id + next_review + last_reviewed) */
  const { data: allProgress } = await supa
    .from("user_card_progress")
    .select("card_id, next_review, last_reviewed")
    .eq("user_id", user.id);

  /* progressMap: card_id → { next_review, last_reviewed } */
  const progressMap = new Map(
    (allProgress ?? []).map((p) => [p.card_id, { next_review: p.next_review, last_reviewed: p.last_reviewed }]),
  );

  /* Ambil SEMUA kartu dari semua deck default */
  const { data: allCards, error: cardErr } = await supa
    .from("flashcard_cards")
    .select("id, hanzi, pinyin, arti, set_id");

  loadEl.style.display = "none";

  if (cardErr || !allCards || allCards.length === 0) {
    if (subEl) subEl.textContent = "Gagal memuat kartu";
    return;
  }

  /* Due = sudah pernah direview (ada di progressMap) DAN next_review <= today.
     Kartu yang belum pernah direview (tidak ada di progressMap) tidak dimasukkan —
     supaya Review Due tidak menarik semua kartu DB yang belum dibuka user. */
  const dueCards = allCards.filter((c) => {
    const p = progressMap.get(c.id);
    if (!p) return false;                  // belum pernah dibuka, skip
    return p.next_review <= today;
  });

  if (dueCards.length === 0) {
    if (subEl) subEl.textContent = "Tidak ada kartu due hari ini 🎉";
    document.getElementById("fc-card-wrap").style.display = "";
    if (hzEl) hzEl.textContent = "🎉";
    return;
  }

  const dueIds = dueCards.map((c) => c.id);
  const srsMap = await srsFetchProgress(dueIds);

  /* Urutkan by overdue terlama duluan, lalu shuffle dalam grup yang sama hari */
  const today2 = _todayStr();
  const mapped1 = dueCards.map((c) => ({
    hz: c.hanzi,
    py: c.pinyin,
    id: c.arti,
    _id: c.id,
    _srs: srsMap.get(c.id) ?? null,
  }));
  mapped1.sort((a, b) => {
    const da = a._srs?.next_review ?? today2;
    const db = b._srs?.next_review ?? today2;
    return da < db ? -1 : da > db ? 1 : 0; // overdue terlama duluan
  });
  const queue = mapped1;

  fcCards = queue;
  fcIdx = 0;
  fcFlipState = 0;
  _fcUniqueTotal = queue.length;

  if (subEl) subEl.textContent = `${queue.length} kartu due hari ini`;

  document.getElementById("fc-done-wrap").style.display = "none";
  document.getElementById("fc-card-wrap").style.display = "none";
  renderFCCard();
  document.getElementById("fc-card-wrap").style.display = "";
}

/* ══════════════════════════════════════════════════════════════
   START FLASHCARD
══════════════════════════════════════════════════════════════ */
async function startFC(key, setId) {
  currentFCKey = key;
  currentFCSetId = setId ?? (parseInt(key.replace(/^fc/, ""), 10) || null);

  /* Reset state */
  fcCards = [];
  fcIdx = 0;
  fcFlipState = 0;
  _fcUniqueTotal = 0;
  _fcHafal = 0;
  _fcLupa = 0;
  _fcLupaIds = new Set();
  _fcPendingReviews = new Map();
  _fcPrevSessionXP = 0;

  /* Activate FC event listeners */
  _activateFCMode();

  closeLayer("layer-fc", true);
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById("fc-screen").classList.add("active");
  _navStack = [{ type: "screen", id: "fc-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  /* Reset UI */
  const titleEl = document.getElementById("fc-title");
  const subEl = document.getElementById("fc-sub");
  if (titleEl) titleEl.textContent = "Flashcard";
  if (subEl) subEl.textContent = "Memuat kosakata...";

  document.getElementById("fc-card-wrap").style.display = "none";
  document.getElementById("fc-done-wrap").style.display = "none";

  const cardEl = document.getElementById("fc-card");
  if (cardEl) {
    cardEl.style.transition = "none";
    cardEl.classList.remove("flipped-once", "flipped-twice");
    void cardEl.offsetWidth;
    cardEl.style.transition = "";
  }
  const hzEl = document.getElementById("fc-hanzi");
  if (hzEl) hzEl.textContent = "";

  /* Ambil metadata set */
  if (currentFCSetId) {
    const { data: meta } = await supa
      .from("flashcard_sets")
      .select("title, description")
      .eq("id", currentFCSetId)
      .single();
    if (meta && titleEl)
      titleEl.textContent = meta.title.replace("Flashcard", "Daftar Kata");
    if (meta?.description && subEl) subEl.textContent = meta.description;
  }

  /* Loading indicator */
  const wrap = document.querySelector(".fc-wrap");
  let loadEl = document.getElementById("fc-loading");
  if (!loadEl) {
    loadEl = document.createElement("div");
    loadEl.id = "fc-loading";
    loadEl.style.cssText =
      "text-align:center;padding:60px 0;color:var(--dim);font-size:13px;";
    loadEl.innerHTML = '<span class="spinner"></span>Memuat kartu...';
    wrap.insertBefore(loadEl, wrap.firstChild);
  }
  loadEl.style.display = "";

  /* Ambil kartu dari DB */
  const { data, error } = await supa
    .from("flashcard_cards")
    .select("*")
    .eq("set_id", currentFCSetId)
    .order("created_at", { ascending: true });

  loadEl.style.display = "none";

  if (error || !data || data.length === 0) {
    if (subEl)
      subEl.textContent = error
        ? "Gagal memuat — cek koneksi"
        : "Belum ada kartu";
    document.getElementById("fc-card-wrap").style.display = "";
    if (hzEl) hzEl.textContent = error ? "⚠️" : "📭";
    return;
  }

  /* Ambil progress SRS */
  const cardIds = data.map((c) => c.id);
  const srsMap = await srsFetchProgress(cardIds);
  const today = _todayStr();

  const allCards = data.map((c) => ({
    hz: c.hanzi,
    py: c.pinyin,
    id: c.arti,
    _id: c.id,
    _srs: srsMap.get(c.id) ?? null,
  }));

  /* Kartu due: belum pernah review, atau next_review <= hari ini */
  const dueCards = allCards.filter(
    (c) => !c._srs || c._srs.next_review <= today,
  );

  /* Kalau semua sudah hafal ❯❯ review ulang semua */
  const _source = dueCards.length > 0 ? dueCards : allCards;
  /* Urutkan by overdue terlama duluan */
  _source.sort((a, b) => {
    const da = a._srs?.next_review ?? _todayStr();
    const db = b._srs?.next_review ?? _todayStr();
    return da < db ? -1 : da > db ? 1 : 0;
  });
  const queue = _source;

  fcCards = queue;
  fcIdx = 0;
  fcFlipState = 0;
  _fcUniqueTotal = queue.length;

  document.getElementById("fc-done-wrap").style.display = "none";
  document.getElementById("fc-card-wrap").style.display = "none";
  renderFCCard();
  document.getElementById("fc-card-wrap").style.display = "";
}

/* ══════════════════════════════════════════════════════════════
   RENDER KARTU
══════════════════════════════════════════════════════════════ */
function renderFCCard() {
  if (fcIdx >= fcCards.length) {
    showFCDone();
    return;
  }

  const card = fcCards[fcIdx];
  fcFlipState = 0;

  const el = document.getElementById("fc-card");
  el.style.transition = "none";
  el.classList.remove("flipped-once", "flipped-twice");
  el.querySelector(".fc-back1").style.display = "none";
  el.querySelector(".fc-back2").style.display = "none";

  document.getElementById("fc-hanzi").textContent = card.hz;
  document.getElementById("fc-hanzi2").textContent = card.hz;
  document.getElementById("fc-hanzi3").textContent = card.hz;
  document.getElementById("fc-pinyin").innerHTML = colorPy(card.py);
  document.getElementById("fc-pinyin2").innerHTML = colorPy(card.py);
  document.getElementById("fc-arti").textContent = card.id;

  const ovR = document.getElementById("fc-ov-right");
  const ovL = document.getElementById("fc-ov-left");
  if (ovR) ovR.style.opacity = "0";
  if (ovL) ovL.style.opacity = "0";

  void el.offsetWidth;
  el.style.transition = "";
  el.style.animation = "fcSwipeIn .3s ease";
  el.addEventListener(
    "animationend",
    () => {
      el.style.animation = "";
    },
    { once: true },
  );

  const hint = document.getElementById("fc-swipe-hint");
  if (hint) {
    hint.style.display = "";
    hint.textContent = "« Lupa · Ketuk kartu · Hafal »";
  }

  const doneWrap = document.getElementById("fc-done-wrap");
  if (doneWrap) {
    doneWrap.style.minHeight = "";
    doneWrap.style.display = "none";
    doneWrap.style.flexDirection = "";
    doneWrap.style.alignItems = "";
    doneWrap.style.justifyContent = "";
  }

  /* Progress bar */
  const uniqueTotal = _fcUniqueTotal;
  const uniqueDone = _fcHafal;
  document.getElementById("fc-prog").style.width =
    uniqueTotal > 0 ? (uniqueDone / uniqueTotal) * 100 + "%" : "0%";

  /* Counter */
  const numEl = document.getElementById("fc-count-num");
  const denomEl = document.getElementById("fc-count-denom");
  if (numEl) numEl.textContent = uniqueDone;
  if (denomEl) denomEl.textContent = uniqueTotal;
}

/* ══════════════════════════════════════════════════════════════
   FLIP
══════════════════════════════════════════════════════════════ */
function flipFC() {
  const el = document.getElementById("fc-card");
  const b1 = el.querySelector(".fc-back1");
  const b2 = el.querySelector(".fc-back2");

  if (fcFlipState === 0) {
    // TAP 1: muncul pinyin + TTS
    b1.style.display = "";
    b2.style.display = "none";
    el.classList.add("flipped-once");
    fcFlipState = 1;

    const card = fcCards[fcIdx];
    if (card?.hz) {
      speechSynthesis.cancel();
      const utt = new SpeechSynthesisUtterance(card.hz);
      utt.lang = "zh-CN";
      utt.rate = 0.85;
      speechSynthesis.speak(utt); // ✅ TTS di sini
    }
  } 
  else if (fcFlipState === 1) {
    // TAP 2: animasi ke arti
    fcFlipState = -1;
    b1.style.display = "none";
    b2.style.display = "";
    el.classList.remove("flipped-once");
    el.classList.add("flipped-twice");

    const unlock = () => {
      if (fcFlipState === -1) fcFlipState = 2;
    };
    const t = setTimeout(unlock, 600);
    el.addEventListener("transitionend", () => {
      clearTimeout(t);
      unlock();
    }, { once: true });

    // ❗ Ini BUKAN TTS, cuma ganti teks petunjuk
    const hint = document.getElementById("fc-swipe-hint");
    if (hint) hint.textContent = "« Lupa · Ketuk kartu · Hafal »";
  } 
  else if (fcFlipState === -1) {
    return; // sedang animasi, tap diabaikan
  }
  // fcFlipState === 2: tap diabaikan (tidak ada kode)
}

/* ══════════════════════════════════════════════════════════════
   NAVIGASI
══════════════════════════════════════════════════════════════ */
function fcNavHafal() {
  const card = fcCards[fcIdx];

  if (card && _fcLupaIds.has(card._id)) {
    // kartu recycle — tidak ubah counter
  } else {
    _fcHafal += 1;
  }

  fcIdx += 1;
  if (fcIdx >= fcCards.length) {
    showFCDone();
    return;
  }
  renderFCCard();
}

function fcNavLupa() {
  const card = fcCards[fcIdx];

  if (card && !_fcLupaIds.has(card._id)) {
    _fcLupaIds.add(card._id);
    _fcLupa += 1;
  }

  /* Recycle: masukkan kembali di akhir antrian */
  if (card) {
    fcCards.push({ ...card });
  }

  fcIdx += 1;
  if (fcIdx >= fcCards.length) {
    showFCDone();
    return;
  }
  renderFCCard();
}

/* ══════════════════════════════════════════════════════════════
   FLUSH PENDING REVIEWS — Kirim semua review ke DB
══════════════════════════════════════════════════════════════ */
async function _doFlushPendingReviews() {
  if (_fcPendingReviews.size === 0) return;

  const entries = Array.from(_fcPendingReviews.entries());
  _fcPendingReviews = new Map();

  /* Tampilkan XP toast DULU sebelum DB write */
  await _grantSessionXP(entries);

  /* DB write — ditunggu agar tidak hilang kalau user langsung close */
  await Promise.all(
    entries.map(([cardId, quality]) =>
      srsSaveReview(cardId, quality).catch(console.error),
    ),
  );
}

async function _flushPendingReviews() {
  if (_fcPendingReviews.size === 0) return;
  await _doFlushPendingReviews();
}

/* ── XP Sesi Selesai ── */
async function _grantSessionXP(reviewEntries) {
  const total = _fcUniqueTotal;
  if (total === 0) return;

  let xpNow = 0;
  for (const [cardId, quality] of reviewEntries) {
    if (quality !== 5) continue;
    xpNow += 2;

    /* Bonus mature card */
    const card = fcCards.find((c) => c._id === cardId);
    if (card?._srs && card._srs.interval_days >= 21) {
      xpNow += 5;
    }
  }

  if (xpNow === 0) return;

  const hafal = Math.min(_fcHafal, total);
  const pct = Math.round((hafal / total) * 100);

  showXPToast(xpNow, `Sesi selesai ${pct}% hafal`);

  if (!currentFCSetId) return;
  const user = await _getUser();
  if (!user) return;

  /* Ambil score lama — simpan yang lebih besar (tidak turun) */
  const fcKey = `fc${currentFCSetId}`;
  const prevScore =
    typeof fcScores !== "undefined" ? (fcScores[fcKey] ?? 0) : 0;
  const finalScore = Math.max(prevScore, xpNow);

  try {
    await supa.from("user_scores").upsert(
      {
        user_id: user.id,
        type: "fc_session",
        key: fcKey,
        score: finalScore,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,type,key" },
    );
  } catch (e) {
    console.error("upsert user_scores failed:", e);
  }

  /* Update in-memory fcScores dan refresh semua UI dashboard terkait */
  if (typeof fcScores !== "undefined") {
    fcScores[fcKey] = finalScore;
  }
  if (typeof _renderLevel === "function") _renderLevel();
  if (typeof updateDailyProgress === "function") updateDailyProgress();
}

/* ══════════════════════════════════════════════════════════════
   DONE SCREEN
══════════════════════════════════════════════════════════════ */
async function showFCDone() {
  /* Flush ke DB DULU dan tunggu selesai — memastikan updateSrsDashboard
     membaca data yang sudah ter-commit, bukan data lama. */
  try {
    await _flushPendingReviews();
  } catch (e) {
    console.error("Flush reviews failed:", e);
  }

  document.getElementById("fc-card-wrap").style.display = "none";

  const doneWrap = document.getElementById("fc-done-wrap");
  const screen = document.getElementById("fc-screen");
  const hdH = document.querySelector("#fc-screen .fc-hd")?.offsetHeight ?? 72;
  const progH =
    document.querySelector("#fc-screen .fc-prog")?.offsetHeight ?? 4;

  doneWrap.style.minHeight =
    (screen?.clientHeight ?? window.innerHeight) - hdH - progH + "px";
  doneWrap.style.display = "flex";
  doneWrap.style.flexDirection = "column";
  doneWrap.style.alignItems = "center";
  doneWrap.style.justifyContent = "center";

  document.getElementById("fc-prog").style.width = "100%";

  const hint = document.getElementById("fc-swipe-hint");
  if (hint) hint.style.display = "none";

  _renderDoneStats();

  /* Catat streak hari ini */
  if (typeof _recordDailyStreak === "function")
    _recordDailyStreak().catch(console.error);

  /* Refresh level in-memory */
  if (typeof _renderLevel === "function") _renderLevel();

  /* Refresh SRS banner + progress Daftar Kata — DB sudah ter-commit di atas */
  await Promise.all([
    typeof updateSrsDashboard === "function"
      ? updateSrsDashboard().catch(console.error)
      : Promise.resolve(),
    typeof refreshKosDashboardProgress === "function"
      ? refreshKosDashboardProgress().catch(console.error)
      : Promise.resolve(),
    typeof renderSRSSection === "function"
      ? renderSRSSection().catch(console.error)
      : Promise.resolve(),
  ]).then(() => {
    /* Setelah banner terupdate, reload scores penuh untuk sinkronisasi XP */
    if (typeof loadScores === "function") loadScores().catch(console.error);
  });
}

function _renderDoneStats() {
  const total = _fcUniqueTotal;
  const hafal = Math.min(_fcHafal, total);
  const lupa = Math.min(_fcLupa, total);
  const pct = total > 0 ? Math.round((hafal / total) * 100) : 0;

  document.getElementById("fc-done-wrap").innerHTML = `
    <div style="
      margin: 0 20px;
      background: var(--sur);
      border: 1px solid var(--bdr);
      border-radius: 20px;
      padding: 28px 24px 24px;
      width: 100%;
      max-width: 320px;
      box-sizing: border-box;
      text-align: center;
    ">
      <div style="font-size:44px;line-height:1;margin-bottom:10px;">🎉</div>
      <div style="font-family:var(--font-serif);font-size:26px;font-weight:700;color:var(--gold);margin-bottom:6px;">Selesai!</div>
      <div style="font-size:13px;color:var(--dim2);margin-bottom:20px;">Kartu yang lupa akan muncul lagi besok.</div>
      <div class="fc-done-chips">
        <div class="fc-done-chip fc-done-chip--hafal">
          <span class="fc-done-chip-num">${hafal}</span>
          <span class="fc-done-chip-lbl">Hafal</span>
        </div>
        <div class="fc-done-chip fc-done-chip--lupa">
          <span class="fc-done-chip-num">${lupa}</span>
          <span class="fc-done-chip-lbl">Lupa</span>
        </div>
        <div class="fc-done-chip fc-done-chip--pct">
          <span class="fc-done-chip-num">${pct}%</span>
          <span class="fc-done-chip-lbl">hafal</span>
        </div>
      </div>
      <div class="fc-done-divider"></div>
      <div class="fc-done-actions">
        <button class="fc-done-btn" onclick="restartFC()">🔀 Ulangi</button>
        <button class="fc-done-btn" onclick="closeFC()">Kembali</button>
      </div>
    </div>
  `;
}

/* ══════════════════════════════════════════════════════════════
   RESTART & CLOSE
══════════════════════════════════════════════════════════════ */
function restartFC() {
  speechSynthesis.cancel();
  startFC(currentFCKey, currentFCSetId);
}

function closeFC() {
  speechSynthesis.cancel();
  
  /* Deactivate FC event listeners */
  _deactivateFCMode();
  
  // Invalidate lock cache — saat user kembali ke layer Daftar Kata,
  // renderKosDeckGrid() akan rebuild done-status dari DB yang sudah terupdate.
  if (typeof invalidateKosLockCache === "function") invalidateKosLockCache();
  if (typeof loadSRSStats === "function") loadSRSStats().catch(console.error);
  if (currentFCKey === "due") {
    /* Refresh SRS banner + progress Daftar Kata langsung saat kembali ke dashboard.
       loadScores() juga dipanggil untuk sinkronisasi XP/level. */
    if (typeof updateSrsDashboard === "function")
      updateSrsDashboard().catch(console.error);
    if (typeof refreshKosDashboardProgress === "function")
      refreshKosDashboardProgress().catch(console.error);
    if (typeof loadScores === "function") loadScores().catch(console.error);
    backToDash();
  } else if (kosCurrentSetId && currentFCKey === `fc${kosCurrentSetId}`)
    backToLayer("layer-kos-deck");
  else backToLayer("layer-fc");
}

function isFCDone(dayIdx) {
  const fcDone = lsGet("hsk_fc") || {};
  return !!fcDone[FC_KEYS[dayIdx]];
}

/* ══════════════════════════════════════════════════════════════
   FC GRID — daftar flashcard set dengan due-count
   FIX: Query dipisah jadi dua — tidak pakai .or()
══════════════════════════════════════════════════════════════ */
async function renderFCGrid() {
  const grid = document.getElementById("fc-grid");
  if (!grid) return;

  grid.innerHTML =
    '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

  const userId = currentUser?.id;
  let sets = [];

  /* Query 1: default sets */
  const { data: defaultSets, error: e1 } = await supa
    .from("flashcard_sets")
    .select("id, title, description, hsk_level, badge")
    .eq("is_default", true)
    .order("id", { ascending: true });

  if (e1 || !defaultSets) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat data</div>';
    return;
  }
  sets = [...defaultSets];

  /* Query 2: sets milik user (jika login) */
  if (userId) {
    const { data: ownSets, error: e2 } = await supa
      .from("flashcard_sets")
      .select("id, title, description, hsk_level, badge")
      .eq("created_by", userId)
      .order("id", { ascending: true });

    if (e2) console.warn("renderFCGrid ownSets error:", e2);
    if (ownSets) {
      const existingIds = new Set(sets.map((s) => s.id));
      ownSets.forEach((s) => {
        if (!existingIds.has(s.id)) sets.push(s);
      });
    }
  }

  /* Sort gabungan */
  sets.sort((a, b) => a.id - b.id);

  if (!sets.length) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);">Belum ada data</div>';
    return;
  }

  const today = _todayStr();
  const user = await _getUser();
  const dueMap = new Map();

  if (user) {
    const [{ data: allProgress }, { data: allCards }] = await Promise.all([
      supa
        .from("user_card_progress")
        .select("card_id, next_review")
        .eq("user_id", user.id),
      supa.from("flashcard_cards").select("id, set_id"),
    ]);

    if (allProgress && allCards) {
      const cardToSet = new Map(allCards.map((c) => [c.id, c.set_id]));
      const reviewedIds = new Set(allProgress.map((p) => p.card_id));

      allCards.forEach((c) => {
        if (!reviewedIds.has(c.id))
          dueMap.set(c.set_id, (dueMap.get(c.set_id) ?? 0) + 1);
      });
      allProgress.forEach((p) => {
        if (p.next_review <= today) {
          const sid = cardToSet.get(p.card_id);
          if (sid) dueMap.set(sid, (dueMap.get(sid) ?? 0) + 1);
        }
      });
    }
  }

  grid.innerHTML = sets
    .map((s) => {
      const key = `fc${s.id}`;
      const desc = s.description || "20 kata baru";
      const badge =
        s.badge || `HSK ${(s.hsk_level || "hsk1").replace("hsk", "")}`;
      const dueCount = dueMap.get(s.id);
      const dueTag =
        dueCount != null
          ? `<span style="display:inline-flex;align-items:center;gap:4px;background:rgba(232,201,109,0.12);border:1px solid rgba(232,201,109,0.25);border-radius:20px;padding:2px 8px;font-size:10px;color:var(--gold);font-weight:600;">⏰ ${dueCount} due</span>`
          : `<span class="item-date">20 kartu</span>`;

      return `
        <div class="item-card" onclick="startFC('${key}', ${s.id})">
          <div class="item-card-top"><span class="day-badge">${badge}</span></div>
          <div class="item-title">${s.title.replace("Flashcard", "Daftar Kata")}</div>
          <div class="item-desc">${desc}</div>
          <div class="item-meta">
            ${dueTag}
            <button class="btn-open" onclick="event.stopPropagation();startFC('${key}',${s.id})">Mulai</button>
          </div>
        </div>`;
    })
    .join("");
}

function openKosvok() {
  openLayer("layer-fc");
  renderFCGrid();
}