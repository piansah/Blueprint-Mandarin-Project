/* ============================================================
   TOUR.JS — Dashboard Spotlight Tour
   Ditampilkan sekali setelah onboarding selesai.
   Key localStorage: "hsk_tour_done" = "1"
   ============================================================ */

const LS_TOUR = "hsk_tour_done";

/* ── Step Definitions ── */
const TOUR_STEPS = [
  {
    selector: ".mc-quiz",
    icon: "📝",
    title: "Quiz Harian",
    body: "100 soal per sesi — uji pemahamanmu tentang kosakata, nada, dan arti kata Mandarin. Mulai dari sini!",
    arrow: "top",
  },
  {
    selector: ".mc-vok",
    icon: "🗂️",
    title: "Daftar Kata (Flashcard)",
    body: "Hafalkan kosakata dengan kartu. Geser kanan kalau sudah hafal, geser kiri kalau perlu belajar lagi.",
    arrow: "top",
  },
  {
    selector: ".mc-hanzi",
    icon: "汉",
    title: "Baca Hanzi",
    body: "Latih membaca kalimat Mandarin lengkap. Ketuk tiap kartu untuk membuka pinyin, lalu artinya.",
    arrow: "top",
  },
  {
    selector: ".mc-kalimat",
    icon: "💬",
    title: "Latihan Kalimat",
    body: "Pilih terjemahan yang tepat dari kalimat Mandarin. Cocok untuk membangun intuisi membaca.",
    arrow: "bottom",
  },
  {
    selector: ".mc-grammar",
    icon: "🧩",
    title: "Pola Kalimat",
    body: "Susun kata-kata menjadi kalimat yang benar. Cara terbaik untuk memahami struktur bahasa Mandarin.",
    arrow: "bottom",
  },
  {
    selector: ".mc-cerita",
    icon: "📖",
    title: "Baca Cerita",
    body: "Baca cerita pendek dalam Mandarin. Ketuk kata untuk melihat pinyin dan artinya langsung.",
    arrow: "bottom",
  },
];

let _tourActive = false;
let _tourStep = 0;
let _tourScrolled = false;

/* ── Public: cek dan mulai tour ── */
function checkTour() {
  if (localStorage.getItem(LS_TOUR)) return;
  // Tunda sedikit agar dashboard sudah ter-render sempurna
  setTimeout(_startTour, 600);
}

/* ── Internal: init DOM ── */
function _ensureTourDOM() {
  if (document.getElementById("tour-overlay")) return;

  document.body.insertAdjacentHTML("beforeend", `
    <div id="tour-overlay">
      <svg id="tour-svg" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <mask id="tour-mask">
            <rect width="100%" height="100%" fill="white"/>
            <rect id="tour-hole" rx="18" fill="black"/>
          </mask>
        </defs>
        <rect id="tour-backdrop" width="100%" height="100%" mask="url(#tour-mask)"/>
      </svg>
      <div id="tour-ring"></div>
      <div id="tour-tooltip">
        <div class="tour-tooltip-inner" id="tour-tooltip-inner">
          <div class="tour-step-row">
            <div class="tour-step-dots" id="tour-dots"></div>
            <span class="tour-step-label" id="tour-step-label"></span>
          </div>
          <div class="tour-icon" id="tour-icon"></div>
          <div class="tour-title" id="tour-title"></div>
          <div class="tour-body" id="tour-body"></div>
          <div class="tour-btns">
            <button class="tour-btn-skip" onclick="endTour()">Lewati</button>
            <button class="tour-btn-next" id="tour-btn-next" onclick="nextTourStep()">
              Lanjut <span>→</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  `);
}

function _startTour() {
  // Hanya jalankan kalau di dashboard dan tidak ada layer aktif
  const isDash = document.getElementById("dash")?.classList.contains("active");
  const anyLayer = document.querySelectorAll(".layer.active").length > 0;
  if (!isDash || anyLayer) return;

  _ensureTourDOM();
  _tourActive = true;
  _tourStep = 0;
  _tourScrolled = false;

  const overlay = document.getElementById("tour-overlay");
  overlay.classList.add("active");

  // Tutup overlay kalau klik di luar tooltip
  overlay.addEventListener("click", _handleOverlayClick);

  _renderTourStep(_tourStep);
}

function _handleOverlayClick(e) {
  const tooltip = document.getElementById("tour-tooltip");
  if (tooltip && !tooltip.contains(e.target)) {
    // klik di area gelap = skip
    endTour();
  }
}

/* ── Render Step ── */
function _renderTourStep(idx) {
  const step = TOUR_STEPS[idx];
  const target = document.querySelector(step.selector);
  if (!target) { nextTourStep(); return; }

  // Scroll target ke view kalau perlu (khusus mobile)
  const rect = target.getBoundingClientRect();
  const viewH = window.innerHeight;
  if (rect.bottom > viewH - 40 || rect.top < 60) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    // Tunggu scroll selesai
    setTimeout(() => _positionTourStep(idx, target), 420);
    return;
  }
  _positionTourStep(idx, target);
}

function _positionTourStep(idx, target) {
  const step = TOUR_STEPS[idx];
  const PAD = 10; // padding sekitar highlight
  const rect = target.getBoundingClientRect();

  // ── Update hole (spotlight) ──
  const hole = document.getElementById("tour-hole");
  if (hole) {
    hole.setAttribute("x",      rect.left   - PAD);
    hole.setAttribute("y",      rect.top    - PAD);
    hole.setAttribute("width",  rect.width  + PAD * 2);
    hole.setAttribute("height", rect.height + PAD * 2);
  }

  // ── Update ring ──
  const ring = document.getElementById("tour-ring");
  if (ring) {
    ring.style.top    = (rect.top    - PAD) + "px";
    ring.style.left   = (rect.left   - PAD) + "px";
    ring.style.width  = (rect.width  + PAD * 2) + "px";
    ring.style.height = (rect.height + PAD * 2) + "px";
    ring.classList.add("visible");
  }

  // ── Update tooltip content ──
  const inner = document.getElementById("tour-tooltip-inner");
  if (inner) {
    inner.style.animation = "none";
    void inner.offsetWidth; // reflow trigger
    inner.style.animation = "";
  }

  document.getElementById("tour-icon").textContent  = step.icon;
  document.getElementById("tour-title").textContent = step.title;
  document.getElementById("tour-body").textContent  = step.body;

  // Dots
  const dotsEl = document.getElementById("tour-dots");
  dotsEl.innerHTML = TOUR_STEPS.map((_, i) =>
    `<div class="tour-step-dot${i === idx ? " active" : ""}"></div>`
  ).join("");
  document.getElementById("tour-step-label").textContent = `${idx + 1} / ${TOUR_STEPS.length}`;

  // Tombol next/finish
  const btnNext = document.getElementById("tour-btn-next");
  const isLast = idx === TOUR_STEPS.length - 1;
  btnNext.innerHTML = isLast ? "Mulai Belajar 🎉" : "Lanjut <span>→</span>";
  btnNext.classList.toggle("finish", isLast);

  // ── Position tooltip ──
  const tooltip = document.getElementById("tour-tooltip");
  const TOOLTIP_W = 280;
  const TOOLTIP_MARGIN = 16;
  const viewW = window.innerWidth;
  const viewH = window.innerHeight;

  // Hitung posisi horizontal — coba sejajar kiri target, clamp ke layar
  let tooltipLeft = rect.left - PAD;
  tooltipLeft = Math.max(TOOLTIP_MARGIN, Math.min(tooltipLeft, viewW - TOOLTIP_W - TOOLTIP_MARGIN));

  // Posisi vertikal — bawah target (arrow-top) atau atas target (arrow-bottom)
  let tooltipTop;
  const spaceBelow = viewH - (rect.bottom + PAD);
  const spaceAbove = rect.top - PAD;

  let arrowDir = step.arrow;
  // Override arrow kalau ruang tidak cukup
  if (arrowDir === "top" && spaceBelow < 160) arrowDir = "bottom";
  if (arrowDir === "bottom" && spaceAbove < 160) arrowDir = "top";

  if (arrowDir === "top") {
    tooltipTop = rect.bottom + PAD + 14;
  } else {
    // Estimasi tinggi tooltip (~160px)
    tooltipTop = rect.top - PAD - 14 - 160;
    tooltipTop = Math.max(TOOLTIP_MARGIN, tooltipTop);
  }

  tooltip.style.left = tooltipLeft + "px";
  tooltip.style.top  = tooltipTop  + "px";
  tooltip.className  = `arrow-${arrowDir}`;
  tooltip.classList.add("visible");
}

/* ── Navigation ── */
function nextTourStep() {
  _tourStep++;
  if (_tourStep >= TOUR_STEPS.length) {
    endTour();
    return;
  }

  // Sembunyikan tooltip sebentar saat transisi
  const tooltip = document.getElementById("tour-tooltip");
  if (tooltip) {
    tooltip.classList.remove("visible");
    setTimeout(() => _renderTourStep(_tourStep), 180);
  } else {
    _renderTourStep(_tourStep);
  }
}

function endTour() {
  if (!_tourActive) return;
  _tourActive = false;
  localStorage.setItem(LS_TOUR, "1");

  const overlay = document.getElementById("tour-overlay");
  if (!overlay) return;
  overlay.removeEventListener("click", _handleOverlayClick);
  overlay.classList.remove("active");

  const ring = document.getElementById("tour-ring");
  if (ring) ring.classList.remove("visible");
  const tooltip = document.getElementById("tour-tooltip");
  if (tooltip) tooltip.classList.remove("visible");

  // Scroll balik ke atas
  window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ── Reset tour (untuk testing — bisa dipanggil dari console) ── */
function resetTour() {
  localStorage.removeItem(LS_TOUR);
}

/* ── Handle window resize saat tour aktif ── */
window.addEventListener("resize", () => {
  if (!_tourActive) return;
  const step = TOUR_STEPS[_tourStep];
  const target = document.querySelector(step?.selector);
  if (target) _positionTourStep(_tourStep, target);
});