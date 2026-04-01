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

/* ── Check & Show ── */
function checkOnboarding() {
  if (localStorage.getItem(LS_ONBOARDING)) return false;
  _showOnboarding();
  return true;
}

function _showOnboarding() {
  const el = document.getElementById("onboarding-overlay");
  if (!el) return;
  _obRenderDots();
  el.style.display = "flex";
  _obCur = 0;
  _obGoTo(0);
}

function _obRenderDots() {
  // Render dots into every .ob-dots element on every slide
  document.querySelectorAll(".ob-dots").forEach((container) => {
    container.innerHTML = "";
    for (let i = 0; i < OB_TOTAL; i++) {
      const d = document.createElement("div");
      d.className = "ob-dot" + (i === 0 ? " active" : "");
      d.onclick = () => _obGoTo(i);
      container.appendChild(d);
    }
  });
}

function _finishOnboarding() {
  localStorage.setItem(LS_ONBOARDING, "1");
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
  if (n >= OB_TOTAL) { _finishOnboarding(); return; }
  _obCur = n;

  // slide track
  const track = document.getElementById("ob-track");
  if (track) track.style.transform = `translateX(${-n * (100 / OB_TOTAL)}%)`;

  // dots — update semua container sekaligus
  document.querySelectorAll(".ob-dot").forEach((d, i) => {
    d.classList.toggle("active", i % OB_TOTAL === n);
  });

  // skip button
  const skip = document.getElementById("ob-skip");
  if (skip) skip.style.display = n === OB_TOTAL - 1 ? "none" : "";

  // button label
  const btn = document.getElementById("ob-btn");
  if (btn) btn.textContent = n === OB_TOTAL - 1 ? "Mulai Belajar →" : "Lanjut →";

  // trigger slide-specific animations
  if (n === 3) _obStartKalFC();
  if (n === 4) _obStartRead();
  else _obStopRead();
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
  if (_obReadTimer) { clearInterval(_obReadTimer); _obReadTimer = null; }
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
    if (_obCur !== 4) { _obStopRead(); return; }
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

/* ── Swipe gesture on overlay ── */
(function () {
  let _sx = 0, _sy = 0, _sTime = 0;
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
  });
})();
