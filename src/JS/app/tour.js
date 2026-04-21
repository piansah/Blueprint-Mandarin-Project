/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   APP/TOUR.JS — Dashboard Spotlight Tour
   ============================================================ */

const LS_TOUR = "hsk_tour_done";

const TOUR_STEPS = [
  { selector: ".mc-vok",     icon: "🃏", title: "Langkah pertama",  body: "Hafalkan kosakata dengan kartu. Geser kanan kalau sudah hafal, geser kiri kalau perlu belajar lagi." },
  { selector: ".mc-quiz",    icon: "📝", title: "Langkah kedua",    body: "100 soal per sesi — uji pemahamanmu tentang kosakata, nada, dan arti kata Mandarin. Setelah belajar kosakata" },
  { selector: ".mc-grammar", icon: "🚀", title: "Langkah ketiga",   body: "Susun kata-kata menjadi kalimat yang benar. Cara terbaik untuk memahami struktur bahasa Mandarin." },
  { selector: ".mc-hanzi",   icon: "👁️", title: "Langkah keempat",  body: "Latih membaca kalimat Mandarin lengkap. Ketuk tiap kartu untuk membuka pinyin, lalu artinya." },
  { selector: ".mc-kalimat", icon: "💬", title: "Langkah kelima",   body: "100 soal per sesi — dari kalimat Mandarin. Cocok untuk membangun intuisi membaca." },
  { selector: ".mc-cerita",  icon: "📖", title: "Langkah Terakhir", body: "Mode membaca dalam Mandarin. uji pemahaman dalam membaca mandarin setelah menyeleselesaikan seluruh quiz" },
];

let _tourActive = false;
let _tourStep = 0;
let _scrollRAF = null;
let _scrollListener = null;

export function checkTour() {
  if (localStorage.getItem(LS_TOUR)) return;
  setTimeout(_startTour, 700);
}

export function resetTour() { localStorage.removeItem(LS_TOUR); }

function _ensureTourDOM() {
  if (document.getElementById("tour-overlay")) return;
  document.body.insertAdjacentHTML("beforeend", `
    <div id="tour-overlay">
      <svg id="tour-svg" xmlns="http://www.w3.org/2000/svg">
        <defs><mask id="tour-mask"><rect width="100%" height="100%" fill="white"/><rect id="tour-hole" rx="18" fill="black"/></mask></defs>
        <rect id="tour-backdrop" width="100%" height="100%" mask="url(#tour-mask)"/>
      </svg>
      <div id="tour-ring"></div>
      <div id="tour-tooltip">
        <div class="tour-tooltip-inner" id="tour-tooltip-inner">
          <div class="tour-step-row"><div class="tour-step-dots" id="tour-dots"></div><span class="tour-step-label" id="tour-step-label"></span></div>
          <div class="tour-icon" id="tour-icon"></div>
          <div class="tour-title" id="tour-title"></div>
          <div class="tour-body" id="tour-body"></div>
          <div class="tour-btns">
            <button class="tour-btn-skip" onclick="endTour()">Lewati</button>
            <button class="tour-btn-next" id="tour-btn-next" onclick="nextTourStep()">Lanjut</button>
          </div>
        </div>
      </div>
    </div>`);
}

function _startTour() {
  const isDash = document.getElementById("dash")?.classList.contains("active");
  const anyLayer = document.querySelectorAll(".layer.active").length > 0;
  if (!isDash || anyLayer) return;
  _ensureTourDOM();
  _tourActive = true;
  _tourStep = 0;
  const overlay = document.getElementById("tour-overlay");
  overlay.style.display = "";
  overlay.style.pointerEvents = "";
  overlay.classList.add("active");
  overlay.addEventListener("click", _handleOverlayClick);
  _goToStep(0);
}

function _handleOverlayClick(e) {
  if (!document.getElementById("tour-tooltip")?.contains(e.target)) endTour();
}

function _goToStep(idx) {
  const step = TOUR_STEPS[idx];
  const target = document.querySelector(step.selector);
  if (!target) { nextTourStep(); return; }
  document.getElementById("tour-tooltip")?.classList.remove("visible");
  document.getElementById("tour-ring")?.classList.remove("visible");
  target.scrollIntoView({ behavior: "smooth", block: "center" });
  let lastY = window.scrollY, stable = 0;
  function pollScroll() {
    const y = window.scrollY;
    if (y === lastY) { stable++; if (stable >= 4) { _applyPosition(idx, target); return; } }
    else { stable = 0; lastY = y; }
    requestAnimationFrame(pollScroll);
  }
  requestAnimationFrame(pollScroll);
}

function _applyPosition(idx, target) {
  if (!_tourActive) return;
  const step = TOUR_STEPS[idx];
  const PAD = 10;
  const rect = target.getBoundingClientRect();
  _updateHoleRing(rect, PAD);
  const inner = document.getElementById("tour-tooltip-inner");
  if (inner) { inner.style.animation="none"; void inner.offsetWidth; inner.style.animation=""; }
  document.getElementById("tour-icon").textContent = step.icon;
  document.getElementById("tour-title").textContent = step.title;
  document.getElementById("tour-body").textContent = step.body;
  document.getElementById("tour-dots").innerHTML = TOUR_STEPS.map((_,i) => `<div class="tour-step-dot${i===idx?" active":""}"></div>`).join("");
  document.getElementById("tour-step-label").textContent = `${idx+1} / ${TOUR_STEPS.length}`;
  const isLast = idx === TOUR_STEPS.length - 1;
  const btnNext = document.getElementById("tour-btn-next");
  btnNext.innerHTML = isLast ? "Mulai Belajar 🎉" : "Lanjut";
  btnNext.classList.toggle("finish", isLast);
  const tooltip = document.getElementById("tour-tooltip");
  tooltip.style.visibility = "hidden";
  tooltip.classList.add("visible");
  const actualH = tooltip.offsetHeight;
  tooltip.style.visibility = "";
  _updateTooltipPos(rect, PAD, actualH);
  _attachScrollListener(idx, target);
}

function _updateHoleRing(rect, PAD) {
  const hole = document.getElementById("tour-hole");
  if (hole) { hole.setAttribute("x",rect.left-PAD); hole.setAttribute("y",rect.top-PAD); hole.setAttribute("width",rect.width+PAD*2); hole.setAttribute("height",rect.height+PAD*2); }
  const ring = document.getElementById("tour-ring");
  if (ring) { ring.style.top=rect.top-PAD+"px"; ring.style.left=rect.left-PAD+"px"; ring.style.width=rect.width+PAD*2+"px"; ring.style.height=rect.height+PAD*2+"px"; ring.classList.add("visible"); }
}

function _updateTooltipPos(rect, PAD, TOOLTIP_H=220) {
  const TOOLTIP_W=280, MARGIN=16, GAP=12;
  const viewW=window.visualViewport?.width??window.innerWidth;
  const viewH=window.visualViewport?.height??window.innerHeight;
  const spaceBelow=viewH-rect.bottom-PAD, spaceAbove=rect.top-PAD;
  let arrowDir, tooltipTop;
  if (spaceBelow>=TOOLTIP_H+GAP) { arrowDir="top"; tooltipTop=rect.bottom+PAD+GAP; }
  else if (spaceAbove>=TOOLTIP_H+GAP) { arrowDir="bottom"; tooltipTop=rect.top-PAD-GAP-TOOLTIP_H; }
  else { arrowDir="top"; tooltipTop=rect.bottom+PAD+GAP; }
  tooltipTop=Math.max(MARGIN,Math.min(tooltipTop,viewH-TOOLTIP_H-MARGIN));
  const tooltipLeft=Math.max(MARGIN,Math.min(rect.left-PAD,viewW-TOOLTIP_W-MARGIN));
  const tooltip=document.getElementById("tour-tooltip");
  if (tooltip) { tooltip.style.top=tooltipTop+"px"; tooltip.style.left=tooltipLeft+"px"; tooltip.className=`arrow-${arrowDir}`; tooltip.classList.add("visible"); }
}

function _attachScrollListener(idx, target) {
  _detachScrollListener();
  _scrollListener = () => {
    if (!_tourActive) return;
    if (_scrollRAF) cancelAnimationFrame(_scrollRAF);
    _scrollRAF = requestAnimationFrame(() => {
      const PAD=10, rect=target.getBoundingClientRect(), tooltip=document.getElementById("tour-tooltip"), actualH=tooltip?.offsetHeight??220;
      _updateHoleRing(rect,PAD); _updateTooltipPos(rect,PAD,actualH);
    });
  };
  window.addEventListener("scroll", _scrollListener, { passive: true });
}

function _detachScrollListener() {
  if (_scrollListener) { window.removeEventListener("scroll",_scrollListener); _scrollListener=null; }
  if (_scrollRAF) { cancelAnimationFrame(_scrollRAF); _scrollRAF=null; }
}

export function nextTourStep() {
  _tourStep++;
  if (_tourStep>=TOUR_STEPS.length) { endTour(); return; }
  _detachScrollListener();
  _goToStep(_tourStep);
}

export function endTour() {
  if (!_tourActive) return;
  _tourActive = false;
  localStorage.setItem(LS_TOUR, "1");
  _detachScrollListener();
  const overlay=document.getElementById("tour-overlay");
  if (overlay) { overlay.removeEventListener("click",_handleOverlayClick); overlay.classList.remove("active"); overlay.style.pointerEvents="none"; overlay.style.display="none"; }
  document.getElementById("tour-ring")?.classList.remove("visible");
  document.getElementById("tour-tooltip")?.classList.remove("visible");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

window.addEventListener("resize", () => {
  if (!_tourActive) return;
  const target = document.querySelector(TOUR_STEPS[_tourStep]?.selector);
  if (target) _applyPosition(_tourStep, target);
});

/* ── Expose ke window ── */
window.checkTour    = checkTour;
window.resetTour    = resetTour;
window.nextTourStep = nextTourStep;
window.endTour      = endTour;
