/* ============================================================
   FLASHCARD.JS — Flashcard Engine + Swipe/Touch/Mouse/Keyboard
   ============================================================ */

let currentFCKey = null;
let currentFCSetId = null;
let fcCards = [];
let fcIdx = 0;
let fcFlipState = 0;

/* ── Start Flashcard ── */
async function startFC(key, setId) {
  currentFCKey = key;
  const derivedId = setId ?? parseInt(key.replace(/^fc/, ""));
  if (!isNaN(derivedId)) currentFCSetId = derivedId;

  // Reset state immediately before any awaits
  fcCards = [];
  fcIdx = 0;
  fcFlipState = 0;

  closeLayer("layer-fc", true);
  document
    .querySelectorAll(".screen")
    .forEach((s) => s.classList.remove("active"));
  document.getElementById("fc-screen").classList.add("active");
  _navStack = [{ type: "screen", id: "fc-screen" }];
  _pushAppHistory();
  setFabVisible(false);

  document.getElementById("fc-title").textContent = "Flashcard";
  document.getElementById("fc-sub").textContent = "Memuat kosakata...";
  document.getElementById("fc-card-wrap").style.display = "none";
  document.getElementById("fc-done-wrap").style.display = "none";

  const _hzEl = document.getElementById("fc-hanzi");
  if (_hzEl) _hzEl.textContent = "";
  const _fcCardEl = document.getElementById("fc-card");
  if (_fcCardEl) {
    _fcCardEl.style.transition = "none";
    _fcCardEl.classList.remove("flipped-once", "flipped-twice");
    void _fcCardEl.offsetWidth;
    _fcCardEl.style.transition = "";
  }

  if (currentFCSetId) {
    const { data: setMeta } = await supa
      .from("flashcard_sets")
      .select("title, badge")
      .eq("id", currentFCSetId)
      .single();
    if (setMeta)
      document.getElementById("fc-title").textContent = setMeta.title.replace(
        "Flashcard",
        "Daftar Kata",
      );
  }
  document.getElementById("fc-total").textContent = "...";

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

  const { data, error } = await supa
    .from("flashcard_cards")
    .select("*")
    .eq("set_id", currentFCSetId)
    .order("id", { ascending: true });
  loadEl.style.display = "none";

  if (error || !data || data.length === 0) {
    document.getElementById("fc-sub").textContent = error
      ? "Gagal memuat — cek koneksi"
      : "Belum ada kartu untuk hari ini";
    document.getElementById("fc-card-wrap").style.display = "";
    document.getElementById("fc-hanzi").textContent = error ? "⚠️" : "📭";
    return;
  }

  fcCards = shuffle(
    data.map((c) => ({
      hz: c.hanzi,
      py: c.pinyin,
      id: c.arti,
      _personal: !!c.added_by,
      _id: c.id,
    })),
  );
  fcIdx = 0;
  fcFlipState = 0;

  const personalCount = data.filter((c) => c.added_by).length;
  const defaultCount = data.length - personalCount;
  document.getElementById("fc-sub").textContent =
    personalCount > 0
      ? `${defaultCount} kata bawaan + ${personalCount} personal · ${fcCards.length} kartu`
      : `${fcCards.length} kartu`;
  document.getElementById("fc-total").textContent = fcCards.length;
  document.getElementById("fc-done-wrap").style.display = "none";
  document.getElementById("fc-card-wrap").style.display = "none";
  renderFCCard();
  document.getElementById("fc-card-wrap").style.display = "";
}

/* ── Render Card ── */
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

  // Inject tombol suara di fc-front jika belum ada
  const fcFront = el.querySelector(".fc-front");
  if (fcFront && !fcFront.querySelector(".fc-speak-btn")) {
    const speakBtn = document.createElement("button");
    speakBtn.className = "fc-speak-btn";
    speakBtn.innerHTML = "🔊";
    speakBtn.title = "Dengar pengucapan";
    speakBtn.onclick = (e) => {
      e.stopPropagation();
      speakMandarin(fcCards[fcIdx]?.hz, 0.7);
    };
    fcFront.appendChild(speakBtn);
  }

  // Auto-play suara saat kartu baru muncul
  setTimeout(() => speakMandarin(card.hz, 0.75), 350);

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
  if (hint) hint.style.display = "";
  const doneWrap = document.getElementById("fc-done-wrap");
  if (doneWrap) {
    doneWrap.style.minHeight = "";
    doneWrap.style.display = "none";
    doneWrap.style.flexDirection = "";
    doneWrap.style.alignItems = "";
    doneWrap.style.justifyContent = "";
  }

  document.getElementById("fc-cur").textContent = fcIdx + 1;
  document.getElementById("fc-prog").style.width =
    (fcIdx / fcCards.length) * 100 + "%";
}

/* ── Flip Card ── */
function flipFC() {
  const el = document.getElementById("fc-card");
  const b1 = el.querySelector(".fc-back1");
  const b2 = el.querySelector(".fc-back2");

  if (fcFlipState === 0) {
    b1.style.display = "";
    b2.style.display = "none";
    el.classList.add("flipped-once");
    fcFlipState = 1;
  } else if (fcFlipState === 1) {
    fcFlipState = -1;
    b1.style.display = "none";
    b2.style.display = "";
    el.classList.remove("flipped-once");
    el.classList.add("flipped-twice");
    const flipTimeout = setTimeout(() => {
      if (fcFlipState === -1) fcFlipState = 2;
    }, 600);
    el.addEventListener(
      "transitionend",
      () => {
        clearTimeout(flipTimeout);
        if (fcFlipState === -1) fcFlipState = 2;
      },
      { once: true },
    );
  } else if (fcFlipState === -1) {
    return;
  } else {
    fcNav(1);
  }
}

/* ── Navigate Cards ── */
function fcNav(dir) {
  fcIdx += dir;
  if (fcIdx < 0) fcIdx = 0;
  if (fcIdx >= fcCards.length) {
    showFCDone();
    return;
  }
  renderFCCard();
}

/* ── Show Done Screen ── */
function showFCDone() {
  document.getElementById("fc-card-wrap").style.display = "none";
  const doneWrap = document.getElementById("fc-done-wrap");
  doneWrap.style.display = "";
  const screen = document.getElementById("fc-screen");
  const screenH = screen ? screen.clientHeight : window.innerHeight;
  const hdEl = document.querySelector("#fc-screen .fc-hd");
  const hdH = hdEl ? hdEl.offsetHeight : 72;
  const progEl = document.querySelector("#fc-screen .fc-prog");
  const progH = progEl ? progEl.offsetHeight : 4;
  doneWrap.style.minHeight = screenH - hdH - progH + "px";
  doneWrap.style.display = "flex";
  doneWrap.style.flexDirection = "column";
  doneWrap.style.alignItems = "center";
  doneWrap.style.justifyContent = "center";
  document.getElementById("fc-prog").style.width = "100%";
  document.getElementById("fc-cur").textContent = fcCards.length;
  const hint = document.getElementById("fc-swipe-hint");
  if (hint) hint.style.display = "none";
}

/* ── Restart & Close ── */
function restartFC() {
  startFC(currentFCKey, currentFCSetId);
}
function closeFC() {
  if (kosCurrentSetId && currentFCKey === `fc${kosCurrentSetId}`)
    backToLayer("layer-kos-deck");
  else backToLayer("layer-fc");
}
function isFCDone(dayIdx) {
  const fcDone = lsGet("hsk_fc") || {};
  return !!fcDone[FC_KEYS[dayIdx]];
}

/* ── Render FC Grid (layer) ── */
async function renderFCGrid() {
  const grid = document.getElementById("fc-grid");
  if (!grid) return;
  const { data: sets, error } = await supa
    .from("flashcard_sets")
    .select("id, title, description, hsk_level, badge")
    .order("id", { ascending: true });
  if (error || !sets) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat data</div>';
    return;
  }
  grid.innerHTML = sets
    .map((s) => {
      const key = `fc${s.id}`;
      const desc = s.description || "20 kata baru";
      return `<div class="item-card" onclick="startFC('${key}', ${s.id})">
      <div class="item-card-top"><span class="day-badge">${s.badge || ((s.hsk_level || "hsk1") === "hsk1" ? "HSK 1" : "HSK 2")}</span></div>
      <div class="item-title">${s.title.replace("Flashcard", "Daftar Kata")}</div><div class="item-desc">${desc}</div>
      <div class="item-meta"><span class="item-date">20 kartu</span><button class="btn-open" onclick="event.stopPropagation();startFC('${key}', ${s.id})">Mulai →</button></div>
    </div>`;
    })
    .join("");
}

function openKosvok() {
  openLayer("layer-fc");
  renderFCGrid();
}

/* ═══════════════════════════════════════════════════════════
   SWIPE ENGINE (Touch + Mouse + Keyboard)
═══════════════════════════════════════════════════════════ */
(function () {
  let sx = 0,
    sy = 0,
    sTime = 0,
    dragging = false,
    curX = 0;
  const MIN_SWIPE = 60;
  const MAX_TAP_MOVE = 10;
  const MAX_TAP_MS = 300;
  let _lastTouchEnd = 0;
  let _animating = false;

  function isFC() {
    return document.getElementById("fc-screen")?.classList.contains("active");
  }
  function getCard() {
    return document.getElementById("fc-card");
  }
  function getOvR() {
    return document.getElementById("fc-ov-right");
  }
  function getOvL() {
    return document.getElementById("fc-ov-left");
  }
  function getWrap() {
    return document.getElementById("fc-card-wrap");
  }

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
    el.style.setProperty("--fc-tx", dir > 0 ? "130%" : "-130%");
    el.style.setProperty("--fc-rot", dir > 0 ? "18deg" : "-18deg");
    el.style.animation = "fcSwipeOut .32s cubic-bezier(.4,0,.6,1) forwards";
    el.addEventListener(
      "animationend",
      () => {
        el.style.animation = "";
        resetCardPos();
        _animating = false;
        fcNav(dir);
      },
      { once: true },
    );
  }

  function applyDrag(dx) {
    const el = getCard();
    if (!el) return;
    const rot = dx * 0.07;
    el.style.transform = `translateX(${dx}px) rotate(${rot}deg)`;
    const ratio = Math.min(Math.abs(dx) / 90, 1);
    const r = getOvR();
    const l = getOvL();
    if (r) r.style.opacity = dx > 0 ? ratio : "0";
    if (l) l.style.opacity = dx < 0 ? ratio : "0";
  }

  function handleStart(clientX, clientY) {
    if (!isFC() || _animating) return false;
    sx = clientX;
    sy = clientY;
    sTime = Date.now();
    curX = 0;
    dragging = true;
    const el = getCard();
    if (el) el.classList.add("is-dragging");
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
    const dx = clientX - sx,
      dy = clientY - sy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const dt = Date.now() - sTime;
    if (dist < MAX_TAP_MOVE && dt < MAX_TAP_MS) {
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
      }
      resetCardPos();
      setTimeout(() => {
        const c = getCard();
        if (c) c.style.transition = "";
      }, 260);
    }
  }

  function attachListeners() {
    const wrap = getWrap();
    if (!wrap) return;
    wrap.addEventListener(
      "touchstart",
      (e) => {
        handleStart(e.touches[0].clientX, e.touches[0].clientY);
      },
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

  // Mouse (desktop)
  document.addEventListener("mousedown", (e) => {
    if (!isFC() || e.button !== 0 || _animating) return;
    if (Date.now() - _lastTouchEnd < 500) return;
    const wrap = getWrap();
    if (!wrap || !wrap.contains(e.target)) return;
    handleStart(e.clientX, e.clientY);
  });
  document.addEventListener("mousemove", (e) => {
    if (!dragging || !isFC()) return;
    handleMove(e.clientX, e.clientY);
  });
  document.addEventListener("mouseup", (e) => {
    if (!dragging || !isFC() || e.button !== 0) return;
    if (Date.now() - _lastTouchEnd < 500) return;
    handleEnd(e.clientX, e.clientY);
  });

  // Keyboard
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
