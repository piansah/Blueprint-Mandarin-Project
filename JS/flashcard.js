/* ============================================================
   FLASHCARD.JS — Flashcard Engine + SRS (SM-2) + Swipe/Touch/Mouse/Keyboard
   ============================================================ */

/* ── State ── */
let currentFCKey = null;
let currentFCSetId = null;
let currentFCDayNumber = null; // day_number set yang sedang dibuka
let fcCards = [];
let fcIdx = 0;
let fcFlipState = 0;
let _fcUniqueTotal = 0; // jumlah kartu unik sebelum recycle
let _fcHafalCount = 0; // jumlah swipe hafal dalam sesi ini

/* ══════════════════════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════════════════════ */
function _todayStr() {
  return new Date().toISOString().split("T")[0];
}

async function _getUser() {
  if (!supa?.auth?.getUser) return null;
  const { data } = await supa.auth.getUser();
  return data?.user ?? null;
}

/* ══════════════════════════════════════════════════════════════
   SRS ENGINE — Simplified SM-2
   Hafal : interval = max(1, round(interval x ease)),  srs_level++
   Lupa  : interval = 1, srs_level = 0, ease = max(1.3, ease - 0.2)
══════════════════════════════════════════════════════════════ */
function srsCalc(prev, quality) {
  let { srs_level, interval_days, ease_factor } = prev;

  if (quality < 3) {
    srs_level = 0;
    interval_days = 1;
    ease_factor = Math.max(1.3, ease_factor - 0.2);
  } else {
    interval_days = Math.max(1, Math.round(interval_days * ease_factor));
    srs_level += 1;
  }

  const next = new Date();
  next.setDate(next.getDate() + interval_days);
  const next_review = next.toISOString().split("T")[0];

  return { srs_level, interval_days, ease_factor, next_review };
}

/* Simpan hasil review satu kartu ke Supabase (card_id = uuid string) */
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

  await supa.from("user_card_progress").upsert(
    {
      user_id: user.id,
      card_id: cardId, // uuid string — dikirim apa adanya
      srs_level: next.srs_level,
      interval_days: next.interval_days,
      ease_factor: next.ease_factor,
      last_reviewed: _todayStr(),
      next_review: next.next_review,
    },
    { onConflict: "user_id,card_id" },
  );
}

/* Ambil progress SRS user untuk daftar card_id (uuid[]) */
async function srsFetchProgress(cardIds) {
  const user = await _getUser();
  if (!user || !cardIds.length) return new Map();

  const { data } = await supa
    .from("user_card_progress")
    .select(
      "card_id, srs_level, interval_days, ease_factor, next_review, last_reviewed",
    )
    .eq("user_id", user.id)
    .in("card_id", cardIds);

  const map = new Map();
  (data ?? []).forEach((r) => map.set(r.card_id, r));
  return map;
}

/* ══════════════════════════════════════════════════════════════
   START FLASHCARD
══════════════════════════════════════════════════════════════ */
async function startFC(key, setId) {
  currentFCKey = key;
  currentFCSetId = setId ?? (parseInt(key.replace(/^fc/, ""), 10) || null);
  currentFCDayNumber = null; // akan diisi setelah ambil metadata set
  _fcHafalCount = 0; // reset counter hafal tiap sesi baru

  /* Reset state */
  fcCards = [];
  fcIdx = 0;
  fcFlipState = 0;
  _fcUniqueTotal = 0;

  /* Navigasi ke fc-screen */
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

  /* Ambil metadata set (termasuk day_number) */
  if (currentFCSetId) {
    const { data: meta } = await supa
      .from("flashcard_sets")
      .select("title, day_number")
      .eq("id", currentFCSetId)
      .single();
    if (meta && titleEl)
      titleEl.textContent = meta.title.replace("Flashcard", "Daftar Kata");
    if (meta?.day_number) currentFCDayNumber = meta.day_number; // simpan untuk recordFlashcardHafal
  }
  document.getElementById("fc-total").textContent = "...";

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

  /* Ambil progress SRS — card_id adalah uuid */
  const cardIds = data.map((c) => c.id);
  const srsMap = await srsFetchProgress(cardIds);
  const today = _todayStr();

  const allCards = data.map((c) => ({
    hz: c.hanzi,
    py: c.pinyin,
    id: c.arti, // arti Indonesia
    _id: c.id, // uuid primary key
    _personal: !!c.added_by,
    _srs: srsMap.get(c.id) ?? null,
    _srsQuality: null,
  }));

  /* Kartu jatuh tempo: belum pernah review, atau next_review <= hari ini */
  const dueCards = allCards.filter(
    (c) => !c._srs || c._srs.next_review <= today,
  );
  const doneCards = allCards.filter(
    (c) => c._srs && c._srs.next_review > today,
  );

  /* SRS murni: hanya tampilkan kartu due — tidak paksa semua kartu */
  if (dueCards.length === 0) {
    /* Semua kartu sudah direview dan belum jatuh tempo */
    const nextReviewDates = doneCards
      .map((c) => c._srs?.next_review)
      .filter(Boolean)
      .sort();
    const nextDate = nextReviewDates[0] ?? "besok";

    document.getElementById("fc-card-wrap").style.display = "none";

    const doneWrap = document.getElementById("fc-done-wrap");
    const screen = document.getElementById("fc-screen");
    const hdH = document.querySelector("#fc-screen .fc-hd")?.offsetHeight ?? 72;
    const progH =
      document.querySelector("#fc-screen .fc-prog-bar")?.offsetHeight ?? 4;
    doneWrap.style.minHeight =
      (screen?.clientHeight ?? window.innerHeight) - hdH - progH + "px";
    doneWrap.style.display = "flex";
    doneWrap.style.flexDirection = "column";
    doneWrap.style.alignItems = "center";
    doneWrap.style.justifyContent = "center";
    document.getElementById("fc-prog").style.width = "100%";

    const hint = document.getElementById("fc-swipe-hint");
    if (hint) hint.style.display = "none";

    doneWrap.innerHTML = `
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
        <div style="font-size:44px;line-height:1;margin-bottom:10px;">✅</div>
        <div style="font-family:var(--font-serif);font-size:22px;font-weight:700;color:var(--gold);margin-bottom:8px;">Semua Kartu Selesai!</div>
        <div style="font-size:13px;color:var(--dim2);margin-bottom:20px;">
          ${doneCards.length} kartu sudah direview.<br>Kembali review pada: <strong>${nextDate}</strong>
        </div>
        <div class="fc-done-divider"></div>
        <div class="fc-done-actions">
          <button class="fc-done-btn" onclick="restartFC()">🔀 Ulangi Semua</button>
          <button class="fc-done-btn" onclick="closeFC()">← Kembali</button>
        </div>
      </div>
    `;
    return;
  }

  const queue = shuffle(dueCards);

  fcCards = queue;
  fcIdx = 0;
  fcFlipState = 0;
  _fcUniqueTotal = queue.length;

  /* Subtitle */
  const personalCount = data.filter((c) => c.added_by).length;
  const defaultCount = data.length - personalCount;
  const dueLabel =
    dueCards.length < allCards.length
      ? ` · ${dueCards.length} due, ${doneCards.length} selesai`
      : "";
  if (subEl)
    subEl.textContent =
      (personalCount > 0
        ? `${defaultCount} bawaan + ${personalCount} personal`
        : `${queue.length} kartu`) + dueLabel;

  document.getElementById("fc-total").textContent = queue.length;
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
    hint.textContent = "← geser · ketuk kartu untuk flip · geser →";
  }

  const doneWrap = document.getElementById("fc-done-wrap");
  if (doneWrap) {
    doneWrap.style.minHeight = "";
    doneWrap.style.display = "none";
    doneWrap.style.flexDirection = "";
    doneWrap.style.alignItems = "";
    doneWrap.style.justifyContent = "";
  }

  const uniqueTotal = _fcUniqueTotal || fcCards.length;
  document.getElementById("fc-cur").textContent = Math.min(
    fcIdx + 1,
    uniqueTotal,
  );
  document.getElementById("fc-prog").style.width =
    (fcIdx / fcCards.length) * 100 + "%";
}

/* ══════════════════════════════════════════════════════════════
   FLIP — Tap 1x = pinyin, Tap 2x = arti, wajib swipe untuk lanjut
══════════════════════════════════════════════════════════════ */
function flipFC() {
  const el = document.getElementById("fc-card");
  const b1 = el.querySelector(".fc-back1");
  const b2 = el.querySelector(".fc-back2");

  if (fcFlipState === 0) {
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
      speechSynthesis.speak(utt);
    }
  } else if (fcFlipState === 1) {
    fcFlipState = -1;
    b1.style.display = "none";
    b2.style.display = "";
    el.classList.remove("flipped-once");
    el.classList.add("flipped-twice");

    const unlock = () => {
      if (fcFlipState === -1) fcFlipState = 2;
    };
    const t = setTimeout(unlock, 600);
    el.addEventListener(
      "transitionend",
      () => {
        clearTimeout(t);
        unlock();
      },
      { once: true },
    );

    const hint = document.getElementById("fc-swipe-hint");
    if (hint) hint.textContent = "← lupa  ·  hafal →";
  } else if (fcFlipState === -1) {
    return; // animasi belum selesai
  }
  // fcFlipState === 2: harus swipe, tap diabaikan
}

/* ══════════════════════════════════════════════════════════════
   NAVIGASI
   Hafal (kanan) → maju, kartu tidak muncul lagi
   Lupa  (kiri)  → recycle ke belakang antrian
══════════════════════════════════════════════════════════════ */
/* ── Hafal: maju ke kartu berikutnya ── */
function fcNavHafal() {
  fcIdx += 1;
  if (fcIdx >= fcCards.length) {
    showFCDone();
    return;
  }
  renderFCCard();
}

/* ── Lupa: kartu dijadwalkan ulang SRS, langsung lanjut (tidak di-recycle) ── */
function fcNavLupa() {
  fcIdx += 1;
  if (fcIdx >= fcCards.length) {
    showFCDone();
    return;
  }
  renderFCCard();
}

/* ══════════════════════════════════════════════════════════════
   DONE SCREEN
══════════════════════════════════════════════════════════════ */
function showFCDone() {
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
  document.getElementById("fc-cur").textContent =
    _fcUniqueTotal || fcCards.length;

  const hint = document.getElementById("fc-swipe-hint");
  if (hint) hint.style.display = "none";

  _renderDoneStats();
}

function _renderDoneStats() {
  /* Hitung berdasarkan kartu unik saja (first-occurrence per _id) */
  const seen = new Set();
  let hafal = 0,
    lupa = 0;
  for (const c of fcCards) {
    if (seen.has(c._id)) continue;
    seen.add(c._id);
    if (c._srsQuality === 5) hafal++;
    else if (c._srsQuality === 0) lupa++;
  }
  const total = _fcUniqueTotal || seen.size;
  const pct = total > 0 ? Math.round((hafal / total) * 100) : 0;

  /* Info unlock quiz: tampil jika sudah ≥10 hafal di sesi ini */
  const unlockMsg =
    _fcHafalCount >= 10 && currentFCDayNumber
      ? `<div style="font-size:12px;color:#4ade80;margin-bottom:16px;">
        ✓ Quiz Harian Day ${currentFCDayNumber} terbuka!
       </div>`
      : _fcHafalCount > 0 && currentFCDayNumber
        ? `<div style="font-size:12px;color:var(--dim2);margin-bottom:16px;">
        ${_fcHafalCount}/10 hafal · belum unlock quiz
       </div>`
        : "";

  /* Next review terdekat dari kartu yang baru direview */
  const nextDates = fcCards
    .filter((c) => c._srsQuality === 5)
    .map((c) => c._srs?.next_review)
    .filter(Boolean)
    .sort();
  const nextReview =
    nextDates.length > 0
      ? `<div style="font-size:11px;color:var(--dim);margin-top:8px;">Review berikutnya: ${nextDates[0]}</div>`
      : "";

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
      <div style="font-size:13px;color:var(--dim2);margin-bottom:12px;">Sesi flashcard selesai.</div>
      ${unlockMsg}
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
      ${nextReview}
      <div class="fc-done-divider"></div>
      <div class="fc-done-actions">
        <button class="fc-done-btn" onclick="restartFC()">🔀 Ulangi</button>
        <button class="fc-done-btn" onclick="closeFC()">← Kembali</button>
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
  if (kosCurrentSetId && currentFCKey === `fc${kosCurrentSetId}`)
    backToLayer("layer-kos-deck");
  else backToLayer("layer-fc");
}

function isFCDone(dayIdx) {
  const fcDone = lsGet("hsk_fc") || {};
  return !!fcDone[FC_KEYS[dayIdx]];
}

/* ══════════════════════════════════════════════════════════════
   FC GRID — daftar flashcard set dengan due-count
══════════════════════════════════════════════════════════════ */
async function renderFCGrid() {
  const grid = document.getElementById("fc-grid");
  if (!grid) return;

  grid.innerHTML =
    '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

  const { data: sets, error } = await supa
    .from("flashcard_sets")
    .select("id, title, description, hsk_level, badge")
    .order("id", { ascending: true });

  if (error || !sets) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat data</div>';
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

      /* Kartu belum pernah review → due */
      allCards.forEach((c) => {
        if (!reviewedIds.has(c.id))
          dueMap.set(c.set_id, (dueMap.get(c.set_id) ?? 0) + 1);
      });
      /* Kartu sudah review tapi next_review <= hari ini → due */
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
        s.badge || ((s.hsk_level || "hsk1") === "hsk1" ? "HSK 1" : "HSK 2");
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
            <button class="btn-open" onclick="event.stopPropagation();startFC('${key}',${s.id})">Mulai →</button>
          </div>
        </div>`;
    })
    .join("");
}

function openKosvok() {
  openLayer("layer-fc");
  renderFCGrid();
}

/* ══════════════════════════════════════════════════════════════
   SWIPE ENGINE — Touch + Mouse + Keyboard
   Kanan → Hafal (q=5),  Kiri → Lupa (q=0, recycle)
══════════════════════════════════════════════════════════════ */
(function () {
  let sx = 0,
    sy = 0,
    sTime = 0,
    dragging = false;
  const MIN_SWIPE = 60;
  const MAX_TAP_MOV = 10;
  const MAX_TAP_MS = 300;
  let _lastTouchEnd = 0;
  let _animating = false;

  const isFC = () =>
    !!document.getElementById("fc-screen")?.classList.contains("active");
  const getCard = () => document.getElementById("fc-card");
  const getOvR = () => document.getElementById("fc-ov-right");
  const getOvL = () => document.getElementById("fc-ov-left");
  const getWrap = () => document.getElementById("fc-card-wrap");

  function resetCardPos() {
    const el = getCard();
    if (!el) return;
    el.classList.remove("is-dragging");
    el.style.transform = "";
    el.style.opacity = "";
    const r = getOvR();
    if (r) r.style.opacity = "0";
    const l = getOvL();
    if (l) l.style.opacity = "0";
  }

  function dismissCard(dir) {
    if (_animating) return;
    _animating = true;

    const el = getCard();
    if (!el) {
      _animating = false;
      return;
    }

    const quality = dir > 0 ? 5 : 0;
    const card = fcCards[fcIdx];
    if (card) {
      card._srsQuality = quality;
      srsSaveReview(card._id, quality).catch(console.error);

      /* Catat swipe hafal ke user_day_progress untuk unlock sistem */
      if (quality === 5 && currentFCDayNumber) {
        _fcHafalCount++;
        if (typeof recordFlashcardHafal === "function")
          recordFlashcardHafal(currentFCDayNumber).catch(console.error);
      }
    }

    el.style.setProperty("--fc-tx", dir > 0 ? "130%" : "-130%");
    el.style.setProperty("--fc-rot", dir > 0 ? "18deg" : "-18deg");
    el.style.animation = "fcSwipeOut .32s cubic-bezier(.4,0,.6,1) forwards";

    el.addEventListener(
      "animationend",
      () => {
        el.style.animation = "";
        resetCardPos();
        _animating = false;
        if (dir > 0) fcNavHafal();
        else fcNavLupa();
      },
      { once: true },
    );
  }

  function applyDrag(dx) {
    const el = getCard();
    if (!el) return;
    el.style.transform = `translateX(${dx}px) rotate(${dx * 0.07}deg)`;
    const ratio = Math.min(Math.abs(dx) / 90, 1);
    const r = getOvR();
    if (r) r.style.opacity = dx > 0 ? ratio : "0";
    const l = getOvL();
    if (l) l.style.opacity = dx < 0 ? ratio : "0";
  }

  function handleStart(clientX, clientY) {
    if (!isFC() || _animating) return;
    sx = clientX;
    sy = clientY;
    sTime = Date.now();
    dragging = true;
    const el = getCard();
    if (el) el.classList.add("is-dragging");
  }

  function handleMove(clientX, clientY) {
    if (!dragging || !isFC()) return;
    const dx = clientX - sx,
      dy = clientY - sy;
    if (Math.abs(dx) > Math.abs(dy)) applyDrag(dx);
  }

  function handleEnd(clientX, clientY) {
    if (!dragging || !isFC()) return;
    dragging = false;
    const dx = clientX - sx,
      dy = clientY - sy;
    const dist = Math.hypot(dx, dy);
    const dt = Date.now() - sTime;

    if (dist < MAX_TAP_MOV && dt < MAX_TAP_MS) {
      resetCardPos();
      flipFC();
      return;
    }

    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) >= MIN_SWIPE) {
      dismissCard(dx > 0 ? 1 : -1);
    } else {
      const el = getCard();
      if (el) {
        el.classList.remove("is-dragging");
        el.style.transition = "transform .25s ease, opacity .25s ease";
        resetCardPos();
        setTimeout(() => {
          el.style.transition = "";
        }, 260);
      }
    }
  }

  /* ── Touch ── */
  function attachListeners() {
    const wrap = getWrap();
    if (!wrap) return;

    wrap.addEventListener(
      "touchstart",
      (e) => handleStart(e.touches[0].clientX, e.touches[0].clientY),
      { passive: true },
    );

    wrap.addEventListener(
      "touchmove",
      (e) => {
        if (!dragging || !isFC()) return;
        const dx = e.touches[0].clientX - sx,
          dy = e.touches[0].clientY - sy;
        if (Math.abs(dx) > Math.abs(dy) + 5) e.preventDefault();
        handleMove(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: false },
    );

    wrap.addEventListener(
      "touchend",
      (e) => {
        _lastTouchEnd = Date.now();
        handleEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY);
      },
      { passive: true },
    );

    wrap.addEventListener(
      "touchcancel",
      () => {
        dragging = false;
        resetCardPos();
      },
      { passive: true },
    );
  }

  /* ── Mouse ── */
  document.addEventListener("mousedown", (e) => {
    if (!isFC() || e.button !== 0 || _animating) return;
    if (Date.now() - _lastTouchEnd < 500) return;
    const wrap = getWrap();
    if (!wrap?.contains(e.target)) return;
    handleStart(e.clientX, e.clientY);
  });
  document.addEventListener("mousemove", (e) => {
    if (dragging && isFC()) handleMove(e.clientX, e.clientY);
  });
  document.addEventListener("mouseup", (e) => {
    if (!dragging || !isFC() || e.button !== 0) return;
    if (Date.now() - _lastTouchEnd < 500) return;
    handleEnd(e.clientX, e.clientY);
  });

  /* ── Keyboard: → Hafal, ← Lupa, Space/Enter flip ── */
  document.addEventListener("keydown", (e) => {
    if (!isFC()) return;
    if (e.key === "ArrowRight") {
      e.preventDefault();
      dismissCard(1);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      dismissCard(-1);
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      flipFC();
    }
  });

  if (document.readyState === "loading")
    document.addEventListener("DOMContentLoaded", attachListeners);
  else attachListeners();
})();
