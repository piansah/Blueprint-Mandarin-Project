/* ============================================================
   ONBOARDING.JS — First-time Onboarding (6 slides)
   Ditampilkan sekali saat user pertama kali membuka app.
   Disimpan di localStorage: "hsk_onboarding_done" = "1"
   ============================================================ */

const LS_ONBOARDING = "hsk_onboarding_done";
const OB_TOTAL = 6;
let _obCur = 0;
let _obReadTimer = null;
let _obReadStep = 0;

function _obUpdateDotIndicator(n) {
  const DOT_SIZE = 6;
  const DOT_GAP = 6;
  const INDICATOR_W = 14;
  const PADDING_L = 4; // padding kiri wrapper
  // Center indicator di atas dot ke-n
  const dotCenter = PADDING_L + n * (DOT_SIZE + DOT_GAP) + DOT_SIZE / 2;
  const offset = dotCenter - INDICATOR_W / 2;
  const indicator = document.getElementById("ob-dot-indicator");
  if (indicator) indicator.style.transform = `translateX(${offset}px)`;
}

function checkOnboarding() {
  if (localStorage.getItem(LS_ONBOARDING)) return false;
  _showOnboarding();
  return true;
}

function _showOnboarding() {
  const el = document.getElementById("onboarding-overlay");
  if (!el) return;
  document.body.classList.add("ob-open");
  _obRenderDots();
  el.style.display = "flex";
  _obCur = 0;
  _obGoTo(0);
}

function _obRenderDots() {
  const container = document.getElementById("ob-dots-fixed");
  if (!container) return;
  container.innerHTML = "";
  // Wrapper relative supaya indicator bisa absolute tanpa ganggu flex dots
  const wrapper = document.createElement("div");
  wrapper.style.cssText =
    "position:relative; display:flex; gap:6px; align-items:center; padding:0 4px;";
  // Dot items dulu
  for (let i = 0; i < OB_TOTAL; i++) {
    const d = document.createElement("div");
    d.className = "ob-dot";
    d.onclick = () => _obGoTo(i);
    wrapper.appendChild(d);
  }
  // Indicator pill kuning — absolute di atas dots, append terakhir
  const indicator = document.createElement("div");
  indicator.className = "ob-dot-indicator";
  indicator.id = "ob-dot-indicator";
  wrapper.appendChild(indicator);
  container.appendChild(wrapper);
  _obUpdateDotIndicator(0);
}

function _finishOnboarding() {
  localStorage.setItem(LS_ONBOARDING, "1");
  document.body.classList.remove("ob-open");
  const el = document.getElementById("onboarding-overlay");
  if (!el) return;
  el.classList.add("hiding");
  setTimeout(() => {
    el.style.display = "none";
    el.classList.remove("hiding");
  }, 420);
}

/* ── Navigation ── */
function _obGoTo(n) {
  if (n >= OB_TOTAL) {
    _finishOnboarding();
    return;
  }
  _obCur = n;

  // slide track
  const track = document.getElementById("ob-track");
  if (track) track.style.transform = `translateX(${-n * (100 / OB_TOTAL)}%)`;

  // dots — geser indicator
  _obUpdateDotIndicator(n);

  // skip button
  const skip = document.getElementById("ob-skip");
  if (skip) skip.style.display = n === OB_TOTAL - 1 ? "none" : "";

  // Arrow nav visibility
  const prev = document.getElementById("ob-arrow-prev");
  const next = document.getElementById("ob-arrow-next");
  if (prev) prev.classList.toggle("hidden", n === 0);
  if (next) next.classList.toggle("hidden", n === OB_TOTAL - 1);

  // Mulai Belajar button — hanya tampil di slide terakhir
  const bar = document.getElementById("ob-finish-bar");
  if (bar) bar.classList.toggle("visible", n === OB_TOTAL - 1);

  // trigger slide-specific animations
  if (n === 3) _obStartKalFC();
  if (n === 4) _obStartRead();
  else _obStopRead();
  if (n === 5) _obStartPath();
  else _obStopPath();
}

/* ── Slide 3: Kalimat Flashcard auto-reveal ── */
function _obStartKalFC() {
  const card = document.getElementById("ob-kalfc");
  const prog = document.getElementById("ob-reveal-fill");
  if (!card) return;
  // reset
  card.classList.remove("revealed");
  if (prog) prog.style.width = "0%";
  // auto-reveal setelah 1.2s
  setTimeout(() => {
    if (_obCur !== 3) return;
    card.classList.add("revealed");
    if (prog) prog.style.width = "100%";
  }, 1200);
}

/* ── Slide 4: Baca Cerita auto-scroll ── */
function _obStopRead() {
  if (_obReadTimer) {
    clearInterval(_obReadTimer);
    _obReadTimer = null;
  }
}

function _obStartRead() {
  _obStopRead();
  _obReadStep = 0;
  const fill = document.getElementById("ob-read-fill");
  const p2 = document.getElementById("ob-read-p2");
  const p3 = document.getElementById("ob-read-p3");
  if (fill) fill.style.width = "15%";
  if (p2) p2.classList.add("dim");
  if (p3) p3.classList.add("dim");

  _obReadTimer = setInterval(() => {
    if (_obCur !== 4) {
      _obStopRead();
      return;
    }
    _obReadStep++;
    if (_obReadStep === 1 && p2) {
      p2.classList.remove("dim");
      if (fill) fill.style.width = "50%";
    } else if (_obReadStep === 2 && p3) {
      p3.classList.remove("dim");
      if (fill) fill.style.width = "85%";
    } else if (_obReadStep >= 3) {
      _obStopRead();
    }
  }, 1600);
}

/* ── Slide 5: Path Map animation ── */
let _obPathTimer = null;
let _obPathFrame = null;

function _obStopPath() {
  if (_obPathTimer) {
    clearTimeout(_obPathTimer);
    _obPathTimer = null;
  }
  if (_obPathFrame) {
    cancelAnimationFrame(_obPathFrame);
    _obPathFrame = null;
  }
  // reset
  const line = document.getElementById("ob-path-line");
  if (line) line.style.strokeDashoffset = "600";
  for (let i = 0; i < 4; i++) {
    const dot = document.getElementById("ob-pd-" + i);
    if (dot) dot.classList.remove("show");
    const lbl = document.getElementById("ob-pl-" + i);
    if (lbl) lbl.classList.remove("show");
  }
}

function _obStartPath() {
  _obStopPath();
  const line = document.getElementById("ob-path-line");
  if (!line) return;

  const totalLen = 600;
  const duration = 2200; // ms untuk draw garis
  // Titik-titik muncul saat garis mencapai ~25%, 50%, 75%, 100%
  const dotAt = [0, 0.28, 0.62, 0.95];
  const triggered = [false, false, false, false];
  let start = null;

  function step(ts) {
    if (_obCur !== 5) return;
    if (!start) start = ts;
    const progress = Math.min((ts - start) / duration, 1);
    line.style.strokeDashoffset = String(totalLen * (1 - progress));

    dotAt.forEach((threshold, i) => {
      if (!triggered[i] && progress >= threshold) {
        triggered[i] = true;
        const dot = document.getElementById("ob-pd-" + i);
        if (dot) dot.classList.add("show");
        const lbl = document.getElementById("ob-pl-" + i);
        if (lbl) lbl.classList.add("show");
      }
    });

    if (progress < 1) {
      _obPathFrame = requestAnimationFrame(step);
    } else {
      // Setelah selesai, loop ulang setelah jeda 1.5s
      _obPathTimer = setTimeout(() => {
        if (_obCur === 5) _obStartPath();
      }, 1500);
    }
  }

  _obPathFrame = requestAnimationFrame(step);
}

/* ── Swipe gesture on overlay ── */
(function () {
  let _sx = 0,
    _sy = 0,
    _sTime = 0;
  function _obTouchStart(e) {
    _sx = e.touches[0].clientX;
    _sy = e.touches[0].clientY;
    _sTime = Date.now();
  }
  function _obTouchEnd(e) {
    const dx = e.changedTouches[0].clientX - _sx;
    const dy = e.changedTouches[0].clientY - _sy;
    const dt = Date.now() - _sTime;
    if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 44 && dt < 400) {
      if (dx < 0 && _obCur < OB_TOTAL - 1) _obGoTo(_obCur + 1);
      else if (dx > 0 && _obCur > 0) _obGoTo(_obCur - 1);
    }
  }
  document.addEventListener("DOMContentLoaded", () => {
    const overlay = document.getElementById("onboarding-overlay");
    if (!overlay) return;
    overlay.addEventListener("touchstart", _obTouchStart, { passive: true });
    overlay.addEventListener("touchend", _obTouchEnd, { passive: true });
    // Keyboard arrow support untuk desktop
    document.addEventListener("keydown", (e) => {
      if (!overlay || overlay.style.display === "none") return;
      if (e.key === "ArrowRight" && _obCur < OB_TOTAL - 1) _obGoTo(_obCur + 1);
      if (e.key === "ArrowLeft" && _obCur > 0) _obGoTo(_obCur - 1);
    });
  });
})();
