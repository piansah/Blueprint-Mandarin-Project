/* ============================================================
   ONBOARDING.JS — First-time Onboarding (6 slides)
   Ditampilkan sekali saat user pertama kali membuka app.
   Disimpan di localStorage: "hsk_onboarding_done" = "1"
   ============================================================ */

const LS_ONBOARDING = "hsk_onboarding_done";
const OB_TOTAL = 7;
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
    _showFirstActionPopup();
  }, 420);
}

/* ── Pop-up "Mulai dari mana?" setelah onboarding ── */
function _showFirstActionPopup() {
  // Hanya tampil sekali — kalau sudah pernah buka flashcard/quiz, skip
  if (localStorage.getItem("hsk_first_action_shown")) return;
  localStorage.setItem("hsk_first_action_shown", "1");

  const overlay = document.createElement("div");
  overlay.id = "first-action-overlay";
  overlay.innerHTML = `
    <div class="fa-modal">
      <div class="fa-icon">汉</div>
      <div class="fa-title">Mulai dari mana?</div>
      <div class="fa-sub">Rekomendasi: mulai dengan Flashcard untuk hafal kosakata dasar dulu</div>
      <button class="fa-btn-primary" onclick="_closeFirstAction(); openKosvok();">
        🃏 Mulai Flashcard HSK 1
      </button>
      <button class="fa-btn-skip" onclick="_closeFirstAction();">Lihat dashboard dulu</button>
    </div>`;
  document.body.appendChild(overlay);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => overlay.classList.add("active")),
  );
}

function _closeFirstAction() {
  const el = document.getElementById("first-action-overlay");
  if (!el) return;
  el.classList.remove("active");
  el.classList.add("hiding");
  setTimeout(() => el.remove(), 320);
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
  if (n === 1) _obStartFlashcard();
  else _obStopFlashcard();
  if (n === 2) _obStartQuiz();
  if (n === 3) _obStartGrammar();
  else _obStopGrammar();
  if (n === 4) _obStartKalFC();
  if (n === 5) _obStartRead();
  else _obStopRead();
  if (n === 6) _obStartPath();
  else _obStopPath();
}

/* ── Slide 1: Flashcard deck entry animation ── */
let _obFcTimer = null;

function _obStopFlashcard() {
  if (_obFcTimer) {
    clearTimeout(_obFcTimer);
    _obFcTimer = null;
  }
}

function _obStartFlashcard() {
  _obStopFlashcard();
  const c1 = document.querySelector(".ob-fc-c1");
  const c2 = document.querySelector(".ob-fc-c2");
  const c3 = document.querySelector(".ob-fc-c3");
  const sw = document.querySelector(".ob-swipe-row");
  if (!c1) return;

  // Reset: sembunyikan semua kartu di luar layar bawah
  const reset = (el, delay, finalStyle) => {
    el.style.transition = "none";
    el.style.transform = finalStyle.replace(
      /rotate\(([^)]+)\)/,
      "rotate($1) translateY(120px)",
    );
    el.style.opacity = "0";
    _obFcTimer = setTimeout(() => {
      el.style.transition = `transform 0.55s cubic-bezier(0.34,1.56,0.64,1) ${delay}ms, opacity 0.4s ease ${delay}ms`;
      el.style.transform = finalStyle;
      el.style.opacity = el === c3 ? "0.4" : el === c2 ? "0.65" : "1";
    }, 80);
  };

  if (sw) {
    sw.style.opacity = "0";
  }

  reset(c3, 0, "rotate(-8deg) translateY(0)");
  reset(c2, 150, "rotate(-4deg) translateY(0)");
  reset(c1, 300, "rotate(0deg) translateY(0)");

  // swipe arrows muncul terakhir
  _obFcTimer = setTimeout(() => {
    if (sw) {
      sw.style.transition = "opacity 0.4s ease";
      sw.style.opacity = "1";
    }
  }, 800);
}
/* ── Slide 2: Quiz — opsi masuk satu-satu → A highlight ── */
let _obQuizTimers = [];

function _obStopQuiz() {
  _obQuizTimers.forEach((t) => clearTimeout(t));
  _obQuizTimers = [];
}

function _obStartQuiz() {
  _obStopQuiz();
  const opts = [
    document.getElementById("ob-qopt-a"),
    document.getElementById("ob-qopt-b"),
    document.getElementById("ob-qopt-c"),
    document.getElementById("ob-qopt-d"),
  ];
  if (!opts[0]) return;

  // reset semua: tersembunyi, hilangkan state correct
  opts.forEach((el) => {
    if (!el) return;
    el.style.transition = "none";
    el.style.opacity = "0";
    el.style.transform = "translateY(18px)";
    el.classList.remove("ob-opt-correct-anim");
  });

  // Tahap 1: opsi masuk satu per satu
  opts.forEach((el, i) => {
    if (!el) return;
    const t = setTimeout(
      () => {
        if (_obCur !== 2) return;
        el.style.transition = `opacity 0.38s ease, transform 0.42s cubic-bezier(0.34,1.3,0.64,1)`;
        el.style.opacity = "1";
        el.style.transform = "translateY(0)";
      },
      300 + i * 140,
    );
    _obQuizTimers.push(t);
  });

  // Tahap 2: setelah semua masuk, highlight A
  const highlightDelay = 300 + opts.length * 140 + 350;
  const t2 = setTimeout(() => {
    if (_obCur !== 2) return;
    const a = opts[0];
    if (!a) return;
    a.classList.add("ob-opt-correct-anim");
  }, highlightDelay);
  _obQuizTimers.push(t2);
}

/* ── Slide 3: Grammar — susun kalimat chip by chip ── */
let _obGramTimers = [];

function _obStopGrammar() {
  _obGramTimers.forEach((t) => clearTimeout(t));
  _obGramTimers = [];
}

function _obStartGrammar() {
  _obStopGrammar();

  // Reset drop zone
  const dropZone = document.getElementById("ob-gram-drop");
  const bankEl = document.getElementById("ob-gram-bank");
  const fb = document.getElementById("ob-gram-fb");
  if (!dropZone || !bankEl) return;

  // Reset state
  dropZone.innerHTML =
    '<span class="ob-gram-placeholder">susun di sini...</span>';
  fb.style.opacity = "0";
  fb.textContent = "";

  const chips = bankEl.querySelectorAll(".ob-gram-chip");
  chips.forEach((c) => {
    c.style.transition = "none";
    c.style.opacity = "0";
    c.style.transform = "translateY(10px)";
    c.classList.remove("ob-gram-used");
  });

  // Urutan chip yang "dipilih": 我 → 吃 → 饭
  const order = ["ob-gc-wo", "ob-gc-chi", "ob-gc-fan"];

  // Chip bank muncul satu per satu
  chips.forEach((c, i) => {
    const t = setTimeout(
      () => {
        if (_obCur !== 3) return;
        c.style.transition =
          "opacity 0.35s ease, transform 0.4s cubic-bezier(0.34,1.3,0.64,1)";
        c.style.opacity = "1";
        c.style.transform = "translateY(0)";
      },
      300 + i * 130,
    );
    _obGramTimers.push(t);
  });

  // Chip dipindah ke drop zone satu per satu
  const startDrop = 300 + chips.length * 130 + 300;
  order.forEach((id, i) => {
    const t = setTimeout(
      () => {
        if (_obCur !== 3) return;
        const chip = document.getElementById(id);
        if (!chip) return;
        chip.classList.add("ob-gram-used");

        // Tambah chip clone ke drop zone
        const clone = document.createElement("div");
        clone.className = "ob-gram-chip ob-gram-dropped";
        clone.innerHTML = chip.innerHTML;
        clone.style.opacity = "0";
        clone.style.transform = "scale(0.8) translateY(6px)";
        // Hapus placeholder
        const ph = dropZone.querySelector(".ob-gram-placeholder");
        if (ph) ph.remove();
        dropZone.appendChild(clone);
        requestAnimationFrame(() => {
          clone.style.transition =
            "opacity 0.3s ease, transform 0.35s cubic-bezier(0.34,1.4,0.64,1)";
          clone.style.opacity = "1";
          clone.style.transform = "scale(1) translateY(0)";
        });
      },
      startDrop + i * 500,
    );
    _obGramTimers.push(t);
  });

  // Setelah semua chip masuk → tampil feedback benar
  const fbDelay = startDrop + order.length * 500 + 200;
  const t3 = setTimeout(() => {
    if (_obCur !== 3) return;
    fb.textContent = "✓ Benar! 我吃饭 = Saya makan nasi.";
    fb.style.transition = "opacity 0.4s ease";
    fb.style.opacity = "1";
  }, fbDelay);
  _obGramTimers.push(t3);
}

function _obStartKalFC() {
  const card = document.getElementById("ob-kalfc");
  const prog = document.getElementById("ob-reveal-fill");
  const pyEl = card ? card.querySelector(".ob-kalfc-py") : null;
  const idEl = card ? card.querySelector(".ob-kalfc-id") : null;
  if (!card) return;

  // reset: semua tersembunyi
  card.classList.remove("revealed", "revealed-py");
  if (prog) prog.style.width = "0%";
  if (pyEl) {
    pyEl.style.opacity = "0";
    pyEl.style.transform = "translateY(4px)";
  }
  if (idEl) {
    idEl.style.opacity = "0";
    idEl.style.transform = "translateY(4px)";
  }

  // Tahap 1: pinyin muncul setelah 1s
  setTimeout(() => {
    if (_obCur !== 4) return;
    if (pyEl) {
      pyEl.style.transition = "opacity 0.45s ease, transform 0.45s ease";
      pyEl.style.opacity = "1";
      pyEl.style.transform = "translateY(0)";
    }
    if (prog) prog.style.width = "50%";
    // Tahap 2: arti muncul setelah 1s lagi
    setTimeout(() => {
      if (_obCur !== 4) return;
      if (idEl) {
        idEl.style.transition =
          "opacity 0.45s ease 0.08s, transform 0.45s ease 0.08s";
        idEl.style.opacity = "1";
        idEl.style.transform = "translateY(0)";
      }
      if (prog) prog.style.width = "100%";
      card.classList.add("revealed"); // supaya ob-kalfc-tap disembunyikan
    }, 1000);
  }, 1000);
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
    if (_obCur !== 5) {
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
  if (line) line.style.strokeDashoffset = "750";
  for (let i = 0; i < 5; i++) {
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

  const totalLen = 750;
  const duration = 2200; // ms untuk draw garis
  const dotAt = [0, 0.25, 0.5, 0.75, 1.0];
  const triggered = [false, false, false, false, false];
  let start = null;

  function step(ts) {
    if (_obCur !== 6) return;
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
        if (_obCur === 6) _obStartPath();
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
