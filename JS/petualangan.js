/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PETUALANGAN.JS — Snake Path Map (Duolingo-style smooth)
   ============================================================ */

/* Status lokal sementara: key = unit.id, value = 'completed'|'available'|'locked' */
const LOCAL_STATUS = {
  1: "available",
  // semua lainnya → 'locked' (default)
};

function _unitStatus(unitId) {
  return LOCAL_STATUS[unitId] || "locked";
}

let _activeTooltipId = null;
let _tooltipEl = null;
const _allUnits = {}; // unitId → unit object
const _allSections = {}; // unitId → section object

/* ══════════════════════════════════════════
   FETCH DATA
══════════════════════════════════════════ */
async function fetchPetualanganData() {
  const { data: sections, error: errS } = await supa
    .from("adv_sections")
    .select("*")
    .order("order");

  if (errS) {
    console.error("sections fetch error:", errS);
    return null;
  }

  const { data: units, error: errU } = await supa
    .from("adv_units")
    .select("*")
    .order("order");

  if (errU) {
    console.error("units fetch error:", errU);
    return null;
  }

  return sections.map((sec) => ({
    ...sec,
    colorClass: `section-${sec.id}`,
    units: units
      .filter((u) => u.section_id === sec.id)
      .map((u) => ({ ...u, status: _unitStatus(u.id) })),
  }));
}

/* ══════════════════════════════════════════
   SNAKE PATH — kalkulasi titik kurva
══════════════════════════════════════════ */
const SNAKE_X_PATTERN = [0.5, 0.2, 0.8, 0.2, 0.8];

function _nodePos(idx, totalW, nodeSpacing, startY) {
  const xRatio = SNAKE_X_PATTERN[idx % SNAKE_X_PATTERN.length];
  return {
    x: totalW * xRatio,
    y: startY + idx * nodeSpacing,
  };
}

function _buildSnakePath(points) {
  if (points.length < 2) return "";
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];
    const t = 0.4;
    const cp1x = p1.x + (p2.x - p0.x) * t;
    const cp1y = p1.y + (p2.y - p0.y) * t;
    const cp2x = p2.x - (p3.x - p1.x) * t;
    const cp2y = p2.y - (p3.y - p1.y) * t;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x} ${p2.y}`;
  }
  return d;
}

/* ══════════════════════════════════════════
   RENDER SEGMENT ARCS (lesson only)
══════════════════════════════════════════ */
function _renderSegmentArcs(status) {
  const r = 42,
    cx = 46,
    cy = 46;
  const totalSegments = 4,
    gapDeg = 12;
  const arcDeg = 360 / totalSegments - gapDeg;
  const segColor =
    status === "completed"
      ? "#4ade80"
      : status === "available"
        ? "#e8c96d"
        : "#2a2a2a";
  let paths = "";
  for (let i = 0; i < totalSegments; i++) {
    const startDeg = -90 + i * (360 / totalSegments) + gapDeg / 2;
    const endDeg = startDeg + arcDeg;
    const x1 = cx + r * Math.cos((startDeg * Math.PI) / 180);
    const y1 = cy + r * Math.sin((startDeg * Math.PI) / 180);
    const x2 = cx + r * Math.cos((endDeg * Math.PI) / 180);
    const y2 = cy + r * Math.sin((endDeg * Math.PI) / 180);
    paths += `<path d="M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}" fill="none" stroke="${segColor}" stroke-width="5" stroke-linecap="round"/>`;
  }
  return `<svg class="node-seg-svg" viewBox="0 0 92 92" width="92" height="92"><g>${paths}</g></svg>`;
}

/* ══════════════════════════════════════════
   RENDER REVIEW NODE HTML
══════════════════════════════════════════ */
function _renderReviewNode(unit, pos, canvasW, delay) {
  const nodeR = 46;
  const left = pos.x - nodeR;
  const top = pos.y - nodeR;
  const st = unit.status;
  const labelSide = pos.x < canvasW * 0.5 ? "label-right" : "label-left";

  const isCompleted = st === "completed";
  const isAvailable = st === "available";

  const iconContent = isCompleted
    ? `<span class="node-review-icon">✅</span>`
    : isAvailable
      ? `<span class="node-review-icon">⭐</span>`
      : `<span class="node-review-icon" style="opacity:0.25">⭐</span>`;

  const pulseEl = isAvailable ? `<div class="node-review-pulse"></div>` : "";

  const tagClass = isCompleted ? "completed" : isAvailable ? "" : "locked";

  return `
    <div class="snake-node"
         style="left:${left}px; top:${top}px; animation-delay:${delay};"
         id="pnode-${unit.id}"
         onclick="_petTooltipToggle(${unit.id})">

      <div class="node-review-wrap">
        ${pulseEl}
        <div class="node-review-ring ${st}"></div>
        <div class="node-review-shape ${st}">
          ${iconContent}
        </div>
      </div>

      <div class="node-review-tag ${tagClass}">ULASAN</div>

      <div class="node-label ${labelSide}" style="top: 30px;">
        <div class="node-label-title">${unit.title}</div>
      </div>

    </div>
  `;
}

/* ══════════════════════════════════════════
   RENDER LESSON NODE HTML
══════════════════════════════════════════ */
function _renderLessonNode(unit, pos, canvasW, delay) {
  const nodeR = 46;
  const left = pos.x - nodeR;
  const top = pos.y - nodeR;
  const st = unit.status;
  const labelSide = pos.x < canvasW * 0.5 ? "label-right" : "label-left";

  const isCompleted = st === "completed";
  const isAvailable = st === "available";

  const circleInner = isCompleted
    ? `<span class="node-check">✓</span><span class="node-star">⭐</span>`
    : isAvailable
      ? `<span class="node-hanzi">${unit.hanzi}</span><div class="node-pulse"></div>`
      : `<span class="node-hanzi locked-hanzi">${unit.hanzi}</span>`;

  return `
    <div class="snake-node"
         style="left:${left}px; top:${top}px; animation-delay:${delay};"
         id="pnode-${unit.id}"
         onclick="_petTooltipToggle(${unit.id})">

      <div class="node-seg-wrap">
        ${_renderSegmentArcs(st)}
        <div class="node-circle ${st}" id="pcirc-${unit.id}">
          ${circleInner}
        </div>
      </div>

      <div class="node-label ${labelSide}">
        <div class="node-label-title">${unit.title}</div>
      </div>

    </div>
  `;
}

/* ══════════════════════════════════════════
   TOOLTIP — shared portal element
══════════════════════════════════════════ */
function _getTooltipEl() {
  if (!_tooltipEl) {
    _tooltipEl = document.createElement("div");
    _tooltipEl.className = "node-tooltip";
    _tooltipEl.id = "shared-pet-tooltip";
    document.getElementById("petualangan-screen").appendChild(_tooltipEl);
  }
  return _tooltipEl;
}

function _hideTooltip() {
  if (!_tooltipEl) return;
  _tooltipEl.classList.remove("visible");
  _activeTooltipId = null;
}

function _petTooltipToggle(unitId) {
  const tt = _getTooltipEl();

  // Klik node yang sama → tutup
  if (_activeTooltipId === unitId) {
    _hideTooltip();
    return;
  }

  // Tutup tooltip sebelumnya
  tt.classList.remove("visible", "tooltip-above", "scroll-hidden");

  const unit = _allUnits[unitId];
  if (!unit) return;

  const isCompleted = unit.status === "completed";
  const isAvailable = unit.status === "available";
  const isReview = unit.type === "review";

  // Tentukan label tombol
  let btnHtml = "";
  if (isCompleted) {
    btnHtml = `<button class="tooltip-btn ${isReview ? "btn-review" : "btn-start"}" onclick="_petUnitStart(${unit.id})">ULANGI</button>`;
  } else if (isAvailable) {
    btnHtml = `<button class="tooltip-btn ${isReview ? "btn-review" : "btn-start"}" onclick="_petUnitStart(${unit.id})">MULAI</button>`;
  } else {
    btnHtml = `<button class="tooltip-btn btn-locked" disabled>TERKUNCI</button>`;
  }

  const subLabel = isReview ? "Ulasan Section" : `Pelajaran 1 dari 4`;

  tt.innerHTML = `
    <div class="tooltip-title">${unit.icon} ${unit.title}</div>
    <div class="tooltip-sub">${subLabel}</div>
    ${btnHtml}
    <div class="tooltip-arrow"></div>
  `;

  // Posisi tooltip (atas / bawah node)
  const nodeEl = document.getElementById(`pnode-${unitId}`);
  const rect = nodeEl.getBoundingClientRect();
  const viewportH = window.innerHeight;
  const tooltipH = 150;
  const spaceBelow = viewportH - rect.bottom;

  const arrow = tt.querySelector(".tooltip-arrow");

  if (spaceBelow >= tooltipH) {
    // Tampil di bawah node
    tt.style.top = rect.bottom + 10 + "px";
    tt.style.bottom = "auto";
    tt.classList.remove("tooltip-above");
    if (arrow) {
      arrow.style.top = "-8px";
      arrow.style.bottom = "auto";
      arrow.style.borderTop = "none";
      arrow.style.borderBottom = "8px solid var(--bdr)";
    }
  } else {
    // Tampil di atas node
    tt.style.top = "auto";
    tt.style.bottom = viewportH - rect.top + 10 + "px";
    tt.classList.add("tooltip-above");
    if (arrow) {
      arrow.style.top = "auto";
      arrow.style.bottom = "-8px";
      arrow.style.borderBottom = "none";
      arrow.style.borderTop = "8px solid var(--bdr)";
    }
  }

  tt.style.left = rect.left + rect.width / 2 + "px";
  tt.classList.add("visible");
  _activeTooltipId = unitId;
}

function _petOutsideClick(e) {
  if (!_activeTooltipId) return;
  if (e.target.closest(`#pnode-${_activeTooltipId}`)) return;
  if (e.target.closest("#shared-pet-tooltip")) return;
  _hideTooltip();
}

/* ══════════════════════════════════════════
   SCROLL → HIDE TOOLTIP
   Pasang listener pada elemen scroll-nya (#petualangan-screen)
══════════════════════════════════════════ */
let _scrollTimer = null;

function _onPetualanganScroll() {
  if (!_activeTooltipId || !_tooltipEl) return;

  // Sembunyikan langsung (tanpa animasi)
  _tooltipEl.classList.add("scroll-hidden");
  _tooltipEl.classList.remove("visible");

  // Bersihkan state setelah scroll berhenti (debounce 150ms)
  clearTimeout(_scrollTimer);
  _scrollTimer = setTimeout(() => {
    _activeTooltipId = null;
    if (_tooltipEl) _tooltipEl.classList.remove("scroll-hidden");
  }, 150);
}

/* ══════════════════════════════════════════
   UNIT ACTION
══════════════════════════════════════════ */
function _petUnitStart(unitId) {
  _hideTooltip();

  const unit = _allUnits[unitId];
  const section = _allSections[unitId];

  console.log("=== _petUnitStart called ===");
  console.log("unitId:", unitId);
  console.log("unit:", unit);
  console.log("typeof window.openLesson:", typeof window.openLesson);

  if (unit && typeof window.openLesson === "function") {
    console.log("Calling window.openLesson...");
    window.openLesson(unitId, unit, section);
  } else {
    console.warn("openLesson not available");
    alert("Lesson screen akan segera hadir. Unit: " + unit?.title);
  }
}
/* ══════════════════════════════════════════
   RENDER UTAMA
══════════════════════════════════════════ */
async function renderPetualanganPath() {
  const container = document.getElementById("petualangan-path");
  if (!container) return;

  const sections = await fetchPetualanganData();
  if (!sections) {
    container.innerHTML = `<p class="path-error">Gagal memuat data. Coba lagi.</p>`;
    return;
  }

  // Reset shared tooltip dari render sebelumnya
  if (_tooltipEl) {
    _tooltipEl.remove();
    _tooltipEl = null;
  }
  _activeTooltipId = null;

  // Hapus listener lama supaya tidak menumpuk
  const screenEl = document.getElementById("petualangan-screen");
  if (screenEl) {
    screenEl.removeEventListener("scroll", _onPetualanganScroll);
  }
  document.removeEventListener("click", _petOutsideClick);

  let html = "";

  sections.forEach((section) => {
    const completed = section.units.filter(
      (u) => u.status === "completed",
    ).length;
    const total = section.units.length;

    const canvasW = 300;
    const nodeSpacing = 130;
    const startY = 60;
    const canvasH = startY + (total - 1) * nodeSpacing + 100;
    const nodeR = 46;

    const nodePoints = section.units.map((_, idx) =>
      _nodePos(idx, canvasW, nodeSpacing, startY),
    );

    const snakePath = _buildSnakePath(nodePoints);

    // === Section Banner ===
    html += `
      <div class="path-section-banner ${section.colorClass}">
        <div class="psb-icon">${section.icon}</div>
        <div class="psb-text">
          <div class="psb-title">${section.title}</div>
          <div class="psb-sub">HSK ${section.hsk_level} · ${total} unit</div>
        </div>
        <div class="psb-progress">${completed}/${total}</div>
      </div>
    `;

    // === Snake Canvas ===
    html += `<div class="snake-canvas-wrap" style="width:${canvasW}px; height:${canvasH}px; position:relative; margin:0 auto;">`;

    // Path background
    html += `
      <svg class="snake-path-svg" width="${canvasW}" height="${canvasH}"
           viewBox="0 0 ${canvasW} ${canvasH}"
           style="position:absolute;top:0;left:0;pointer-events:none;">
        <path d="${snakePath}" fill="none"
              stroke="#2a2a2a" stroke-width="10"
              stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
    `;

    // Nodes
    section.units.forEach((unit, idx) => {
      _allUnits[unit.id] = unit;
      _allSections[unit.id] = section;

      const pos = nodePoints[idx];
      const delay = idx * 70 + "ms";
      const type = unit.type || "lesson"; // kolom type dari DB

      if (type === "review") {
        html += _renderReviewNode(unit, pos, canvasW, delay);
      } else {
        html += _renderLessonNode(unit, pos, canvasW, delay);
      }
    });

    html += `</div>`; // snake-canvas-wrap
    html += `<div style="height:16px"></div>`;
  });

  html += `
    <div class="path-coming-soon">
      <div class="path-coming-circle">✨</div>
      <div class="path-coming-label">Lebih banyak unit segera hadir…</div>
    </div>
  `;

  container.innerHTML = html;

  // Pasang listeners setelah render
  setTimeout(() => {
    document.addEventListener("click", _petOutsideClick, { passive: true });

    const scr = document.getElementById("petualangan-screen");
    if (scr) {
      scr.addEventListener("scroll", _onPetualanganScroll, { passive: true });
    }
  }, 100);
}
