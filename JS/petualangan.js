/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PETUALANGAN.JS — Snake Path Map (Duolingo-style smooth)
   ============================================================ */

/* ══════════════════════════════════════════
   STATE
══════════════════════════════════════════ */
let _currentTier = "dasar";
let _tierUnlocked = { dasar: true, lanjut: false, master: false };
let _pendingSkipTier = null;
let _allSectionsData = [];

let _activeTooltipId = null;
let _tooltipEl = null;
let _rendering = false;
const _allUnits = {};
const _allSections = {};

const TIER_ORDER = ["dasar", "lanjut", "master"];
const TIER_LABEL = {
  dasar: "Tingkat Dasar",
  lanjut: "Tingkat Lanjut",
  master: "Tingkat Master",
};
const TIER_HSK = { dasar: "HSK 1–2", lanjut: "HSK 3–4", master: "HSK 5–6" };

async function _unlockTier(tier) {
  if (_tierUnlocked[tier]) return;
  _tierUnlocked[tier] = true;
  if (!currentUser) return;

  const unlockedArr = Object.keys(_tierUnlocked).filter(
    (t) => _tierUnlocked[t],
  );

  await supa
    .from("user_lesson_progress")
    .update({ unlocked_tiers: unlockedArr })
    .eq("user_id", currentUser.id);
}

_pendingSkipTier = null;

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

  const { data: lessonRows, error: errL } = await supa
    .from("adv_lesson_questions")
    .select("unit_id, lesson_order");

  if (errL) console.error("lesson counts error:", errL);

  const lessonMaxMap = {};
  (lessonRows || []).forEach(({ unit_id, lesson_order }) => {
    if (!lessonMaxMap[unit_id] || lesson_order > lessonMaxMap[unit_id])
      lessonMaxMap[unit_id] = lesson_order;
  });

  const progressMap = {};
  if (currentUser) {
    const { data: progressRows, error: errP } = await supa
      .from("user_lesson_progress")
      .select("unit_id, completed_lesson_order, unlocked_tiers")
      .eq("user_id", currentUser.id);

    if (!errP) {
      (progressRows || []).forEach(({ unit_id, completed_lesson_order }) => {
        progressMap[unit_id] = completed_lesson_order;
      });

      // Load unlocked_tiers dari row pertama yang punya datanya
      const tierRow = progressRows?.find((r) => r.unlocked_tiers?.length);
      if (tierRow?.unlocked_tiers) {
        tierRow.unlocked_tiers.forEach((t) => {
          _tierUnlocked[t] = true;
        });
      }
    }
  }

  const sortedUnits = [...units].sort((a, b) => a.order - b.order);

  const unitsByTier = { dasar: [], lanjut: [], master: [] };
  sortedUnits.forEach((u) => {
    const sec = sections.find((s) => s.id === u.section_id);
    const tier = sec?.tier || "dasar";
    if (unitsByTier[tier]) unitsByTier[tier].push(u);
  });

  const computedStatus = {};

  TIER_ORDER.forEach((tier) => {
    const tierUnits = unitsByTier[tier];
    for (let i = 0; i < tierUnits.length; i++) {
      const u = tierUnits[i];
      const total = lessonMaxMap[u.id] || 0;
      const done = progressMap[u.id] || 0;
      const isCompleted = total > 0 && done >= total;

      if (isCompleted) {
        computedStatus[u.id] = "completed";
      } else if (i === 0 && _tierUnlocked[tier]) {
        computedStatus[u.id] = "available";
      } else if (i > 0 && computedStatus[tierUnits[i - 1].id] === "completed") {
        computedStatus[u.id] = "available";
      } else {
        computedStatus[u.id] = "locked";
      }
    }

    const nextTier = TIER_ORDER[TIER_ORDER.indexOf(tier) + 1];
    if (nextTier) {
      const allDone =
        tierUnits.length > 0 &&
        tierUnits.every((u) => computedStatus[u.id] === "completed");
      if (allDone) _unlockTier(nextTier); // <-- ganti dari langsung set
    }
  });

  const getCompleted = (id) => progressMap[id] || 0;
  const getNextLesson = (id) => (progressMap[id] || 0) + 1;

  _allSectionsData = sections.map((sec) => ({
    ...sec,
    colorClass: `section-${sec.id}`,
    units: units
      .filter((u) => u.section_id === sec.id)
      .map((u) => ({
        ...u,
        status: computedStatus[u.id] || "locked",
        totalLessons: lessonMaxMap[u.id] || 0,
        completedLessons: getCompleted(u.id),
        nextLessonOrder: getNextLesson(u.id),
      })),
  }));

  _syncDropdownState();

  return _allSectionsData.filter((s) => s.tier === _currentTier);
}

/* ══════════════════════════════════════════
   DROPDOWN HEADER
══════════════════════════════════════════ */
function _syncDropdownState() {
  // Update label teks di toggle button
  const labelEl = document.getElementById("pet-tier-toggle-label");
  if (labelEl) labelEl.textContent = TIER_LABEL[_currentTier];

  // Update active state & lock icon di tiap opsi
  document.querySelectorAll(".pet-tier-opt").forEach((btn) => {
    const tier = btn.dataset.tier;
    const isActive = tier === _currentTier;
    const isUnlocked = !!_tierUnlocked[tier];

    btn.classList.toggle("active", isActive);
    btn.classList.toggle("unlocked", isUnlocked);

    // check icon — tampil hanya saat active
    const check = btn.querySelector(".pet-tier-opt-check");
    if (check) check.style.opacity = isActive ? "1" : "0";

    // lock icon — tampil jika belum unlocked dan bukan active
    const lockEl = btn.querySelector(".pet-tier-opt-lock");
    if (lockEl) lockEl.style.display = !isActive && !isUnlocked ? "" : "none";
  });
}

function _petToggleDropdown() {
  const header = document.getElementById("pet-tier-header");
  if (!header) return;
  const isOpen = header.classList.toggle("open");

  // Tutup saat klik di luar
  if (isOpen) {
    setTimeout(() => {
      document.addEventListener("click", _petDropdownOutside, {
        once: true,
        capture: true,
      });
    }, 0);
  }
}

function _petDropdownOutside(e) {
  const header = document.getElementById("pet-tier-header");
  if (header && !header.contains(e.target)) {
    header.classList.remove("open");
  }
}

function _closeDropdown() {
  const header = document.getElementById("pet-tier-header");
  if (header) header.classList.remove("open");
}

/* ══════════════════════════════════════════
   TIER SWITCHER
══════════════════════════════════════════ */
function _petSwitchTier(tier) {
  _closeDropdown();

  if (tier === _currentTier) return;

  if (!_tierUnlocked[tier]) {
    _pendingSkipTier = tier;
    const body = document.getElementById("pet-skip-body");
    if (body)
      body.textContent = `Kamu belum menyelesaikan tier sebelumnya. Jika dilanjutkan, kamu akan langsung masuk ke ${TIER_LABEL[tier]} (${TIER_HSK[tier]}). Unit di dalam tier tetap harus diselesaikan satu per satu dari awal.`;
    const modal = document.getElementById("pet-skip-modal");
    if (modal) modal.style.display = "flex";
    return;
  }

  _applyTierSwitch(tier);
}

function _petSkipCancel() {
  _pendingSkipTier = null;
  const modal = document.getElementById("pet-skip-modal");
  if (modal) modal.style.display = "none";
  _syncDropdownState();
}

async function _petSkipConfirm() {
  if (!_pendingSkipTier) return;
  await _unlockTier(_pendingSkipTier);
  _applyTierSwitch(_pendingSkipTier);
  _petSkipCancel();
}

function _applyTierSwitch(tier) {
  _currentTier = tier;
  _syncDropdownState();
  renderPetualanganPath();
}

async function refreshPetualangan() {
  // Clear data SETELAH render dimulai, bukan sebelum — hindari flicker kosong
  // _rendering guard di renderPetualanganPath akan handle concurrent call
  _allSectionsData = [];
  await renderPetualanganPath();
}
window.refreshPetualangan = refreshPetualangan;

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
function _renderSegmentArcs(status, totalLessons, completedLessons) {
  const r = 42;
  const cx = 46;
  const cy = 46;

  const total = totalLessons > 0 ? totalLessons : 4;
  const gapDeg = total <= 4 ? 12 : total <= 6 ? 9 : 6;
  const arcDeg = 360 / total - gapDeg;

  const COLOR_DONE = "#4ade80";
  const COLOR_ACTIVE = "#e8c96d";
  const COLOR_LOCKED = "#2a2a2a";

  let paths = "";
  for (let i = 0; i < total; i++) {
    const startDeg = -90 + i * (360 / total) + gapDeg / 2;
    const endDeg = startDeg + arcDeg;
    const x1 = cx + r * Math.cos((startDeg * Math.PI) / 180);
    const y1 = cy + r * Math.sin((startDeg * Math.PI) / 180);
    const x2 = cx + r * Math.cos((endDeg * Math.PI) / 180);
    const y2 = cy + r * Math.sin((endDeg * Math.PI) / 180);

    let color;
    if (status === "locked") {
      color = COLOR_LOCKED;
    } else if (i < completedLessons) {
      color = COLOR_DONE;
    } else if (i === completedLessons && status === "available") {
      color = COLOR_ACTIVE;
    } else {
      color = COLOR_LOCKED;
    }

    paths += `<path d="M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/>`;
  }

  if (status === "locked") return "";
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
      <div class="node-label" style="top: 30px;"></div>
    </div>
  `;
}

/* ══════════════════════════════════════════
   RENDER NODE STARS — melengkung jam 12:30–15
══════════════════════════════════════════ */
function _renderNodeStars(completedLessons, totalLessons) {
  const count = Math.min(completedLessons, totalLessons || completedLessons);
  if (count <= 0) return "";

  // cx/cy = center dari node-seg-wrap (92x92), orbit sedikit di luar arc (r=42)
  const cx = 44;
  const cy = 44;
  const orbitR = 40; // sedikit di luar lingkaran arc (r=42 + stroke ~5 + margin)

  // Rentang sudut: 15° (jam 12:30) → 90° (jam 3)
  const startDeg = 15;
  const endDeg = 90;

  let stars = "";
  for (let i = 0; i < count; i++) {
    const deg =
      count === 1
        ? (startDeg + endDeg) / 2
        : startDeg + (i / (count - 1)) * (endDeg - startDeg);
    const rad = (deg * Math.PI) / 180;
    const x = (cx + orbitR * Math.cos(rad)).toFixed(1);
    const y = (cy + orbitR * Math.sin(rad)).toFixed(1);
    stars += `<span class="node-star-orbit" style="left:${x}px;top:${y}px;">⭐</span>`;
  }

  return `<span class="node-stars-wrap">${stars}</span>`;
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
    ? `<span class="node-check">✓</span>${_renderNodeStars(unit.completedLessons, unit.totalLessons)}`
    : isAvailable
      ? `<span class="node-hanzi">${unit.hanzi}</span><div class="node-pulse"></div>`
      : `<span class="node-hanzi locked-hanzi">${unit.hanzi}</span>`;

  return `
    <div class="snake-node"
         style="left:${left}px; top:${top}px; animation-delay:${delay};"
         id="pnode-${unit.id}"
         onclick="_petTooltipToggle(${unit.id})">
      <div class="node-seg-wrap">
        ${_renderSegmentArcs(st, unit.totalLessons, unit.completedLessons)}
        <div class="node-circle ${st}" id="pcirc-${unit.id}">
          ${circleInner}
        </div>
      </div>
      <div class="node-label ${labelSide}"></div>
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

  if (_activeTooltipId === unitId) {
    _hideTooltip();
    return;
  }

  tt.classList.remove("visible", "tooltip-above", "scroll-hidden");

  const unit = _allUnits[unitId];
  if (!unit) return;

  const isCompleted = unit.status === "completed";
  const isAvailable = unit.status === "available";
  const isReview = unit.type === "review";

  let btnHtml = "";
  if (isCompleted) {
    btnHtml = `<button class="tooltip-btn ${isReview ? "btn-review" : "btn-start"}" onclick="_hideTooltip(); _showLessonPicker(${unit.id})">ULANGI</button>`;
  } else if (isAvailable) {
    btnHtml = `<button class="tooltip-btn ${isReview ? "btn-review" : "btn-start"}" onclick="_petUnitStart(${unit.id})">MULAI</button>`;
  } else {
    btnHtml = `<button class="tooltip-btn btn-locked" disabled>TERKUNCI</button>`;
  }

  let subLabel;
  if (isReview) {
    subLabel = "Ulasan Section";
  } else if (unit.totalLessons > 0) {
    const lessonNum = Math.min(unit.completedLessons + 1, unit.totalLessons);
    subLabel = isCompleted
      ? `${unit.totalLessons} pelajaran selesai ✓`
      : `Pelajaran ${lessonNum} dari ${unit.totalLessons}`;
  } else {
    subLabel = "Memuat data pelajaran...";
  }

  tt.innerHTML = `
    <div class="tooltip-title">${unit.icon} ${unit.title}</div>
    <div class="tooltip-sub">${subLabel}</div>
    ${btnHtml}
    <div class="tooltip-arrow"></div>
  `;

  const nodeEl = document.getElementById(`pnode-${unitId}`);
  const rect = nodeEl.getBoundingClientRect();
  const viewportH = window.innerHeight;
  const tooltipH = 150;
  const spaceBelow = viewportH - rect.bottom;

  const arrow = tt.querySelector(".tooltip-arrow");

  if (spaceBelow >= tooltipH) {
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
══════════════════════════════════════════ */
let _scrollTimer = null;

function _onPetualanganScroll() {
  if (!_activeTooltipId || !_tooltipEl) return;

  _tooltipEl.classList.add("scroll-hidden");
  _tooltipEl.classList.remove("visible");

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
  console.log("unitId:", unitId, "| nextLessonOrder:", unit?.nextLessonOrder);

  if (unit && typeof window.openLesson === "function") {
    window.openLesson(unitId, unit, section);
  } else {
    console.warn("openLesson not available");
    alert("Lesson screen akan segera hadir. Unit: " + unit?.title);
  }
}

/* ══════════════════════════════════════════
   LESSON PICKER — Bottom Sheet
══════════════════════════════════════════ */
function _showLessonPicker(unitId) {
  const unit = _allUnits[unitId];
  if (!unit) return;

  document.getElementById("lesson-picker-sheet")?.remove();

  const completedCount = unit.completedLessons;
  const total = unit.totalLessons;

  let lessonItems = "";
  for (let i = 1; i <= completedCount; i++) {
    const isDone = i < completedCount || completedCount >= total;
    const badge = isDone
      ? `<span class="lp-badge lp-done">✓ Selesai</span>`
      : `<span class="lp-badge lp-current">▶ Terakhir</span>`;

    lessonItems += `
      <div class="lp-item" onclick="_pickLesson(${unitId}, ${i})">
        <div class="lp-num">Pelajaran ${i}</div>
        ${badge}
      </div>
    `;
  }

  const sheet = document.createElement("div");
  sheet.id = "lesson-picker-sheet";
  sheet.className = "lp-sheet";
  sheet.innerHTML = `
    <div class="lp-backdrop" onclick="_closeLessonPicker()"></div>
    <div class="lp-panel">
      <div class="lp-handle"></div>
      <div class="lp-header">
        <span class="lp-icon">${unit.icon}</span>
        <div class="lp-title">${unit.title}</div>
        <button class="lp-close" onclick="_closeLessonPicker()">✕</button>
      </div>
      <div class="lp-subtitle">Pilih pelajaran yang ingin diulang</div>
      <div class="lp-list">${lessonItems}</div>
    </div>
  `;

  document.getElementById("petualangan-screen").appendChild(sheet);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => sheet.classList.add("lp-visible"));
  });
}

function _closeLessonPicker() {
  const sheet = document.getElementById("lesson-picker-sheet");
  if (!sheet) return;
  sheet.classList.remove("lp-visible");
  setTimeout(() => sheet.remove(), 300);
}

function _pickLesson(unitId, lessonOrder) {
  _closeLessonPicker();
  const unit = _allUnits[unitId];
  const section = _allSections[unitId];
  if (!unit || typeof window.openLesson !== "function") return;

  const unitOverride = { ...unit, nextLessonOrder: lessonOrder };
  setTimeout(() => {
    window.openLesson(unitId, unitOverride, section);
  }, 320);
}

/* ══════════════════════════════════════════
   RENDER UTAMA
══════════════════════════════════════════ */
async function renderPetualanganPath() {
  // Guard: cegah concurrent render yang menyebabkan kedip ganda
  if (_rendering) return;
  _rendering = true;

  const container = document.getElementById("petualangan-path");
  if (!container) {
    _rendering = false;
    return;
  }

  // Reset tooltip
  if (_tooltipEl) {
    _tooltipEl.remove();
    _tooltipEl = null;
  }
  _activeTooltipId = null;

  // Hapus listeners lama
  const screenEl = document.getElementById("petualangan-screen");
  if (screenEl) screenEl.removeEventListener("scroll", _onPetualanganScroll);
  document.removeEventListener("click", _petOutsideClick);

  // Fetch atau refilter
  let sections;
  try {
    if (_allSectionsData.length > 0) {
      sections = _allSectionsData.filter((s) => s.tier === _currentTier);
    } else {
      sections = await fetchPetualanganData();
      if (!sections) {
        container.innerHTML = `<p class="path-error">Gagal memuat data. Coba lagi.</p>`;
        _rendering = false;
        return;
      }
    }
  } catch (e) {
    console.error("renderPetualanganPath fetch error:", e);
    _rendering = false;
    return;
  }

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

    const nodePoints = section.units.map((_, idx) =>
      _nodePos(idx, canvasW, nodeSpacing, startY),
    );

    const snakePath = _buildSnakePath(nodePoints);

    // Green overlay path untuk segmen antar node yang keduanya completed
    let greenSegments = "";
    for (let i = 0; i < section.units.length - 1; i++) {
      const curr = section.units[i];
      const next = section.units[i + 1];
      if (curr.status === "completed" && next.status === "completed") {
        const p0 = nodePoints[Math.max(0, i - 1)];
        const p1 = nodePoints[i];
        const p2 = nodePoints[i + 1];
        const p3 = nodePoints[Math.min(section.units.length - 1, i + 2)];
        const t = 0.4;
        const cp1x = p1.x + (p2.x - p0.x) * t;
        const cp1y = p1.y + (p2.y - p0.y) * t;
        const cp2x = p2.x - (p3.x - p1.x) * t;
        const cp2y = p2.y - (p3.y - p1.y) * t;
        greenSegments += `<path d="M ${p1.x} ${p1.y} C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x} ${p2.y}" fill="none" stroke="#4ade80" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="0.75"/>`;
      }
    }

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

    html += `<div class="snake-canvas-wrap" style="width:${canvasW}px; height:${canvasH}px; position:relative; margin:0 auto;">`;

    html += `
      <svg class="snake-path-svg" width="${canvasW}" height="${canvasH}"
           viewBox="0 0 ${canvasW} ${canvasH}"
           style="position:absolute;top:0;left:0;pointer-events:none;">
        <path d="${snakePath}" fill="none"
              stroke="#2a2a2a" stroke-width="10"
              stroke-linecap="round" stroke-linejoin="round"/>
        ${greenSegments}
      </svg>
    `;

    section.units.forEach((unit, idx) => {
      _allUnits[unit.id] = unit;
      _allSections[unit.id] = section;

      const pos = nodePoints[idx];
      // Saat refresh: delay = 0 supaya tidak ada animasi stagger
      const delay = idx * 70 + "ms";
      const type = unit.type || "lesson";

      if (type === "review") {
        html += _renderReviewNode(unit, pos, canvasW, delay);
      } else {
        html += _renderLessonNode(unit, pos, canvasW, delay);
      }
    });

    html += `</div>`;
    html += `<div style="height:16px"></div>`;
  });

  if (sections.length === 0) {
    html += `
      <div class="path-empty-tier">
        <div class="path-empty-icon">🚧</div>
        <div class="path-empty-label">Konten ${TIER_LABEL[_currentTier]} segera hadir…</div>
      </div>
    `;
  }

  html += `
    <div class="path-coming-soon">
      <div class="path-coming-circle">✨</div>
      <div class="path-coming-label">Lebih banyak unit segera hadir…</div>
    </div>
  `;

  // ── Fix glitch: skip animasi nodePopIn saat refresh ──
  const isRefresh = container.children.length > 0;
  if (isRefresh) container.classList.add("no-pop-anim");

  container.innerHTML = html;

  // Reset scroll hanya saat pertama render, bukan saat refresh dari lesson
  if (!isRefresh) {
    if (screenEl) screenEl.scrollTop = 0;
    // Auto-scroll ke node available pertama setelah render
    requestAnimationFrame(() => {
      const firstAvail = container.querySelector(
        ".node-circle.available, .node-review-shape.available",
      );
      if (firstAvail) {
        const node = firstAvail.closest(".snake-node");
        if (node) {
          const nodeTop = node.offsetTop;
          const screenH = screenEl?.clientHeight || 600;
          const targetScroll = Math.max(0, nodeTop - screenH * 0.4);
          if (screenEl)
            screenEl.scrollTo({ top: targetScroll, behavior: "smooth" });
        }
      }
    });
  }

  // Hapus flag di frame berikutnya
  if (isRefresh) {
    requestAnimationFrame(() => container.classList.remove("no-pop-anim"));
  }

  setTimeout(() => {
    document.addEventListener("click", _petOutsideClick, { passive: true });
    const scr = document.getElementById("petualangan-screen");
    if (scr)
      scr.addEventListener("scroll", _onPetualanganScroll, { passive: true });
  }, 100);

  _rendering = false;
}
