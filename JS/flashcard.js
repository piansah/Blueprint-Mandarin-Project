/* © 2026 Alpian — Mandarin Journey. All rights reserved. */
/* ============================================================
   FLASHCARD.JS — Flashcard Engine + SRS (SM-2 Full) + Swipe/Touch/Mouse/Keyboard

   SRS Rules:
   - Hafal (quality=5):
       srs_level 0 → interval 1 hari
       srs_level 1 → interval 6 hari
       srs_level 2+ → interval = round(interval × ease_factor)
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

/* Set untuk lacak kartu yang sudah dicatat lupa di sesi ini
   (supaya recycle tidak mengubah nilai pertama yang jujur) */
let _fcLupaIds = new Set();

/* Buffer review sementara — TIDAK disimpan ke DB sampai done screen.
   Map<cardId, quality> — hanya simpan review pertama yang jujur per kartu */
let _fcPendingReviews = new Map();

/* ── XP State ── */
/* XP sesi sebelumnya untuk deck ini — diambil dari user_scores saat start.
   Digunakan untuk hitung selisih (anti-farming). */
let _fcPrevSessionXP = 0;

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
   SRS ENGINE — SM-2 Full
   Hafal:
     srs_level 0 → interval 1
     srs_level 1 → interval 6
     srs_level 2+ → interval = round(prev_interval × ease_factor)
     ease_factor = min(3.5, ef + 0.1)
   Lupa:
     interval = 1, srs_level = 0
     ease_factor = max(1.3, ef - 0.2)
══════════════════════════════════════════════════════════════ */
function srsCalc(prev, quality) {
  let { srs_level, interval_days, ease_factor } = prev;

  if (quality < 3) {
    /* Lupa: reset sepenuhnya */
    srs_level = 0;
    interval_days = 1;
    ease_factor = Math.max(1.3, ease_factor - 0.2);
  } else if (quality === 3) {
    /* Ragu: interval naik tapi ef tidak berubah */
    if (srs_level === 0) {
      interval_days = 1;
    } else if (srs_level === 1) {
      interval_days = 3;
    } else {
      interval_days = Math.max(1, Math.round(interval_days * ease_factor));
    }
    srs_level += 1;
    /* Ease factor tidak berubah */
  } else {
    /* Hafal: bootstrap interval untuk 2 review pertama */
    if (srs_level === 0) {
      interval_days = 1;
    } else if (srs_level === 1) {
      interval_days = 3;
    } else {
      interval_days = Math.max(1, Math.round(interval_days * ease_factor));
    }
    srs_level += 1;
    /* Ease factor naik setiap hafal, cap di 3.5 */
    ease_factor = Math.min(3.5, ease_factor + 0.1);
  }

  const next = new Date();
  next.setDate(next.getDate() + interval_days);
  const next_review = next.toISOString().split("T")[0];

  return { srs_level, interval_days, ease_factor, next_review };
}

/* Simpan hasil review satu kartu ke Supabase */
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
      card_id: cardId,
      srs_level: next.srs_level,
      interval_days: next.interval_days,
      ease_factor: next.ease_factor,
      last_reviewed: _todayStr(),
      next_review: next.next_review,
    },
    { onConflict: "user_id,card_id" },
  );
}

/* Ambil progress SRS user untuk daftar card_id */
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
  _fcCurrentDayNumber = null; // mode due = tidak ada batasan urutan deck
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

  /* Ambil semua kartu due milik user */
  const { data: dueProgress } = await supa
    .from("user_card_progress")
    .select("card_id")
    .eq("user_id", user.id)
    .lte("next_review", today);

  const dueIds = (dueProgress ?? []).map((p) => p.card_id);

  if (dueIds.length === 0) {
    loadEl.style.display = "none";
    if (subEl) subEl.textContent = "Tidak ada kartu due hari ini 🎉";
    document.getElementById("fc-card-wrap").style.display = "";
    if (hzEl) hzEl.textContent = "🎉";
    return;
  }

  /* Ambil data kartu */
  const { data: cards, error } = await supa
    .from("flashcard_cards")
    .select("*")
    .in("id", dueIds);

  loadEl.style.display = "none";

  if (error || !cards || cards.length === 0) {
    if (subEl) subEl.textContent = "Gagal memuat kartu";
    return;
  }

  const srsMap = await srsFetchProgress(dueIds);

  const queue = shuffle(
    cards.map((c) => ({
      hz: c.hanzi,
      py: c.pinyin,
      id: c.arti,
      _id: c.id,
      _srs: srsMap.get(c.id) ?? null,
    })),
  );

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
  _fcCurrentDayNumber = null; // akan diisi saat ambil metadata set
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

    /* Ambil XP sesi sebelumnya untuk deck ini (anti-farming) */
    const _xpUser = await _getUser();
    if (_xpUser) {
      const { data: prevScore } = await supa
        .from("user_scores")
        .select("score")
        .eq("user_id", _xpUser.id)
        .eq("type", "fc_session")
        .eq("key", `fc${currentFCSetId}`)
        .maybeSingle();
      _fcPrevSessionXP = prevScore?.score ?? 0;
    }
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

  /* Kalau semua sudah hafal → review ulang semua */
  const queue = shuffle(dueCards.length > 0 ? dueCards : allCards);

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

  /* Sembunyikan button Ragu sampai user flip ke back2 */
  const raguBtn = document.getElementById("fc-ragu-btn");
  if (raguBtn) raguBtn.style.display = "none";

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

  /* Hint awal: suruh flip dulu */
  const hint = document.getElementById("fc-swipe-hint");
  if (hint) {
    hint.style.display = "";
    hint.textContent = "← Lupa · Ketuk kartu · Hafal →";
  }

  const doneWrap = document.getElementById("fc-done-wrap");
  if (doneWrap) {
    doneWrap.style.minHeight = "";
    doneWrap.style.display = "none";
    doneWrap.style.flexDirection = "";
    doneWrap.style.alignItems = "";
    doneWrap.style.justifyContent = "";
  }

  /* Progress bar bergerak berdasarkan kartu unik yang sudah diputuskan
     (hafal atau lupa pertama kali), tidak terhitung recycle */
  const uniqueTotal = _fcUniqueTotal;
  const uniqueDone = _fcHafal;
  document.getElementById("fc-prog").style.width =
    uniqueTotal > 0 ? (uniqueDone / uniqueTotal) * 100 + "%" : "0%";
}

/* ══════════════════════════════════════════════════════════════
   FLIP
   Tap 1x → pinyin + TTS
   Tap 2x → arti, hint berubah ke "← Lupa · Hafal →"
   Setelah flip 2x wajib swipe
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

    /* Baru sekarang tunjuk arah — user sudah lihat jawaban */
    const hint = document.getElementById("fc-swipe-hint");
    if (hint) hint.textContent = "← Lupa · Hafal →";

    /* Tampilkan button Ragu */
    const raguBtn = document.getElementById("fc-ragu-btn");
    if (raguBtn) raguBtn.style.display = "block";
  } else if (fcFlipState === -1) {
    /* Animasi flip masih berjalan — pastikan hint & Ragu tetap tampil */
    const raguBtn = document.getElementById("fc-ragu-btn");
    if (raguBtn) raguBtn.style.display = "block";
    const hint = document.getElementById("fc-swipe-hint");
    if (hint) hint.textContent = "← Lupa · Hafal →";
    return;
  }
  // fcFlipState === 2: wajib swipe, tap diabaikan
}

/* ══════════════════════════════════════════════════════════════
   NAVIGASI
   Hafal (kanan) → SRS interval SM-2 penuh, lanjut kartu berikutnya
   Lupa  (kiri)  → SRS direset, recycle ke akhir antrian
                   nilai lupa dicatat SEKALI saja (jujur)
══════════════════════════════════════════════════════════════ */
function fcRagu() {
  const card = fcCards[fcIdx];
  if (!card) return;

  /* Buffer review — quality 3, hanya jika belum ada review untuk kartu ini */
  if (!_fcPendingReviews.has(card._id) && !_fcLupaIds.has(card._id)) {
    _fcPendingReviews.set(card._id, 3);
  }

  /* Animasi swipe out ke kanan dengan jarak lebih pendek */
  const el = document.getElementById("fc-card");
  if (!el) return;
  el.style.setProperty("--fc-tx", "130%");
  el.style.setProperty("--fc-rot", "8deg");
  el.style.animation = "fcSwipeOut .32s cubic-bezier(.4,0,.6,1) forwards";
  el.addEventListener("animationend", () => {
    el.style.animation = "";
    const ovR = document.getElementById("fc-ov-right");
    const ovL = document.getElementById("fc-ov-left");
    if (ovR) ovR.style.opacity = "0";
    if (ovL) ovL.style.opacity = "0";
    el.style.transform = "";
    el.style.opacity = "";
    fcNavRagu();
  }, { once: true });
}

function fcNavRagu() {
  const card = fcCards[fcIdx];

  /* Ragu tidak dihitung sebagai hafal maupun lupa di counter */
  if (card && !_fcLupaIds.has(card._id)) {
    _fcHafal += 1;
  }

  fcIdx += 1;
  if (fcIdx >= fcCards.length) {
    showFCDone();
    return;
  }
  renderFCCard();
}

function fcNavHafal() {
  const card = fcCards[fcIdx];

  // Kalau kartu ini sebelumnya lupa → abaikan, tidak ubah counter
  if (card && _fcLupaIds.has(card._id)) {
    // tidak ada koreksi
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

  /* Catat lupa hanya jika PERTAMA KALI kartu ini lupa di sesi ini */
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
   FLUSH PENDING REVIEWS — Kirim semua review ke DB saat done screen
   Dipanggil hanya dari showFCDone() supaya data tidak masuk DB
   sebelum sesi selesai.

   Untuk startFC (deck spesifik):
     Sebelum flush, cek apakah deck day_number N-1 sudah selesai.
     "Selesai" = semua kartu dari set tersebut ada di user_card_progress.
     Kalau N-1 belum selesai -> batalkan, tidak simpan apapun.

   Untuk startFCDue (review lintas deck):
     currentFCSetId = null -> selalu flush tanpa cek.
══════════════════════════════════════════════════════════════ */
async function _flushPendingReviews() {
  if (_fcPendingReviews.size === 0) return;

  const _doFlush = async () => {
    const entries = Array.from(_fcPendingReviews.entries());
    _fcPendingReviews = new Map();
    await Promise.all(
      entries.map(([cardId, quality]) =>
        srsSaveReview(cardId, quality).catch(console.error),
      ),
    );
  };

  /* startFCDue: tidak ada setId, langsung flush */
  if (!currentFCSetId) {
    await _doFlush();
    return;
  }

  /* Ambil day_number deck saat ini */
  const { data: currentSet } = await supa
    .from("flashcard_sets")
    .select("day_number")
    .eq("id", currentFCSetId)
    .single();

  if (!currentSet) {
    _fcPendingReviews = new Map();
    return;
  }

  const dayN = currentSet.day_number;

  /* Deck pertama (day 1): tidak ada deck sebelumnya, langsung flush */
  if (dayN <= 1) {
    await _doFlush();
    return;
  }

  /* Ambil set dengan day_number = N-1 */
  const { data: prevSet } = await supa
    .from("flashcard_sets")
    .select("id")
    .eq("day_number", dayN - 1)
    .single();

  if (!prevSet) {
    _fcPendingReviews = new Map();
    return;
  }

  /* Ambil semua kartu dari deck N-1 */
  const { data: prevCards } = await supa
    .from("flashcard_cards")
    .select("id")
    .eq("set_id", prevSet.id);

  if (!prevCards || prevCards.length === 0) {
    _fcPendingReviews = new Map();
    return;
  }

  const user = await _getUser();
  if (!user) {
    _fcPendingReviews = new Map();
    return;
  }

  /* Cek apakah semua kartu deck N-1 ada di user_card_progress */
  const prevCardIds = prevCards.map((c) => c.id);
  const { data: progress } = await supa
    .from("user_card_progress")
    .select("card_id")
    .eq("user_id", user.id)
    .in("card_id", prevCardIds);

  const doneIds = new Set((progress ?? []).map((p) => p.card_id));
  const prevDeckDone = prevCardIds.every((id) => doneIds.has(id));

  /* Kalau deck N-1 belum selesai -> batalkan, tidak simpan apapun */
  if (!prevDeckDone) {
    _fcPendingReviews = new Map();
    return;
  }

  /* Semua aman -> flush */
  await _doFlush();
}

/* ── XP Sesi Selesai ─────────────────────────────────────────
   XP dihitung di akhir sesi dari kartu yang pertama kali hafal:
   - +2 XP per kartu hafal pertama (bukan recycle)
   - +5 XP per kartu mature (interval >= 21 hari) yang hafal pertama
   Anti-farming: hanya beri selisih dari skor terbaik sebelumnya.
   Simpan skor terbaru ke user_scores type="fc_session".
──────────────────────────────────────────────────────────── */
async function _grantSessionXP() {
  const total = _fcUniqueTotal;
  if (total === 0) return;

  /* Hitung XP dari pending reviews — hanya kartu hafal pertama kali */
  let xpNow = 0;
  for (const [cardId, quality] of _fcPendingReviews) {
    if (quality !== 5) continue; // skip lupa
    xpNow += 2; // base XP per card hafal

    /* Bonus mature card — cari dari fcCards */
    const card = fcCards.find((c) => c._id === cardId);
    if (card?._srs && card._srs.interval_days >= 21) {
      xpNow += 5;
    }
  }

  if (xpNow === 0) return;

  const delta = xpNow - _fcPrevSessionXP;
  if (delta <= 0) return; // tidak ada improvement

  const hafal = Math.min(_fcHafal, total);
  const pct = Math.round((hafal / total) * 100);

  /* Tampilkan XP toast di akhir sesi */
  setTimeout(() => showXPToast(delta, `Sesi selesai ${pct}% hafal`), 400);

  /* Simpan skor terbaru supaya sesi berikutnya pakai nilai ini */
  if (!currentFCSetId) return;
  const user = await _getUser();
  if (!user) return;

  await supa.from("user_scores").upsert(
    {
      user_id: user.id,
      type: "fc_session",
      key: `fc${currentFCSetId}`,
      score: xpNow,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,type,key" },
  );
  _fcPrevSessionXP = xpNow;

  /* Update in-memory fcScores supaya dashboard XP langsung terupdate */
  if (typeof fcScores !== "undefined") {
    fcScores[`fc${currentFCSetId}`] = xpNow;
    if (typeof _renderLevel === "function") _renderLevel();
  }
}

/* ══════════════════════════════════════════════════════════════
   DONE SCREEN
══════════════════════════════════════════════════════════════ */
function showFCDone() {
  /* XP dihitung dulu sebelum map dikosongkan oleh flush */
  _grantSessionXP().catch(console.error);

  /* Flush semua review ke DB — baru disimpan setelah sesi selesai */
  _flushPendingReviews().catch(console.error);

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
  if (currentFCKey === "due") backToDash();
  else if (kosCurrentSetId && currentFCKey === `fc${kosCurrentSetId}`)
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
   Kanan → Hafal (q=5)
   Kiri  → Lupa  (q=0, recycle ke akhir antrian, nilai tetap jujur)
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

    /* Buffer review — TIDAK simpan ke DB sekarang.
       Hanya catat review pertama yang jujur per kartu (hafal baru atau lupa pertama).
       Flush ke DB dilakukan saat done screen ditampilkan. */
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