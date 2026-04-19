/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PETUALANGAN.JS — Snake Path Map (Duolingo-style smooth)
   FIX: hapus manipulasi manual lesson-screen di _petUnitStart
        dan _pickLesson — biarkan openLesson/showScreen yang handle
   FIX v2: tambah _petOverlayCancelled flag — cegah onDone() terpanggil
           setelah overlay di-cancel dari lessonClose(). Ini root cause
           dari _petUnitStart dipanggil dua kali setelah glitch back handler.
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

// FIX v2: flag untuk cancel overlay dari luar (lessonClose)
// Setiap kali overlay baru dibuat, flag ini di-reset ke false.
// lessonClose() set ke true → onDone() tidak jalan meski timer selesai.
let _petOverlayCancelled = false;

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

      const tierRow = progressRows?.find((r) => r.unlocked_tiers?.length);
      if (tierRow?.unlocked_tiers) {
        tierRow.unlocked_tiers.forEach((t) => {
          _tierUnlocked[t] = true;
        });
      }
      _tierUnlocked["dasar"] = true;
    }
  }

  const sortedUnits = [...units].sort((a, b) => {
    const secA = sections.find((s) => s.id === a.section_id);
    const secB = sections.find((s) => s.id === b.section_id);
    if (secA?.order !== secB?.order)
      return (secA?.order ?? 0) - (secB?.order ?? 0);
    return a.order - b.order;
  });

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
      if (allDone) _unlockTier(nextTier);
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
  const labelEl = document.getElementById("pet-tier-toggle-label");
  if (labelEl) labelEl.textContent = TIER_LABEL[_currentTier];

  document.querySelectorAll(".pet-tier-opt").forEach((btn) => {
    const tier = btn.dataset.tier;
    const isActive = tier === _currentTier;
    const isUnlocked = !!_tierUnlocked[tier];

    btn.classList.toggle("active", isActive);
    btn.classList.toggle("unlocked", isUnlocked);

    const check = btn.querySelector(".pet-tier-opt-check");
    if (check) check.style.opacity = isActive ? "1" : "0";

    const lockEl = btn.querySelector(".pet-tier-opt-lock");
    if (lockEl) lockEl.style.display = !isActive && !isUnlocked ? "" : "none";
  });
}

function _petToggleDropdown() {
  const header = document.getElementById("pet-tier-header");
  if (!header) return;
  const isOpen = header.classList.toggle("open");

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
  _allSectionsData = [];
  _rendering = false;
  _tierUnlocked = { dasar: true, lanjut: false, master: false };
  Object.keys(_allUnits).forEach((k) => delete _allUnits[k]);
  Object.keys(_allSections).forEach((k) => delete _allSections[k]);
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
  const gapDeg = total <= 4 ? 10 : total <= 6 ? 7 : 5;
  const sliceDeg = 360 / total;
  const arcDeg = sliceDeg - gapDeg;

  const COLOR_DONE = "#e8c96d";
  const COLOR_ACTIVE = "rgba(232,201,109,0.45)";
  const COLOR_LOCKED = "#2a2a2a";

  let paths = "";
  for (let i = 0; i < total; i++) {
    const startDeg = -90 + i * sliceDeg + gapDeg / 2;
    const endDeg = startDeg + arcDeg;

    const x1 = cx + r * Math.cos((startDeg * Math.PI) / 180);
    const y1 = cy + r * Math.sin((startDeg * Math.PI) / 180);
    const x2 = cx + r * Math.cos((endDeg * Math.PI) / 180);
    const y2 = cy + r * Math.sin((endDeg * Math.PI) / 180);

    const largeArc = arcDeg > 180 ? 1 : 0;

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

    paths += `<path d="M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${x2.toFixed(2)} ${y2.toFixed(2)}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"/>`;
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
      : `<span class="node-review-icon" style="opacity:0.25; animation:none;">⭐</span>`;

  const pulseEl = isAvailable ? `<div class="node-review-pulse"></div>` : "";
  const tagClass = isCompleted
    ? "completed"
    : isAvailable
      ? "available"
      : "locked";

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
      <div class="node-review-tag ${tagClass}"></div>
      <div class="node-label" style="top: 30px;"></div>
    </div>
  `;
}

/* ══════════════════════════════════════════
   RENDER NODE STARS
══════════════════════════════════════════ */
function _renderNodeStars(completedLessons, totalLessons) {
  const count = Math.min(completedLessons, totalLessons || completedLessons);
  if (count <= 0) return "";

  const cx = 44;
  const cy = 44;
  const orbitR = 40;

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
    document.body.appendChild(_tooltipEl); // ← ganti ini
  }
  return _tooltipEl;
}

function _hideTooltip() {
  if (!_tooltipEl) return;
  _tooltipEl.classList.remove("visible");
  _activeTooltipId = null;
}

function _petUlangi(unitId) {
  _hideTooltip();
  setTimeout(() => _showLessonPicker(unitId), 160);
}
window._petUlangi = _petUlangi;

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
    btnHtml = `<button class="tooltip-btn ${isReview ? "btn-review" : "btn-start"}" onclick="_petUlangi(${unit.id})">ULANGI</button>`;
  } else if (isAvailable) {
    btnHtml = `<button class="tooltip-btn ${isReview ? "btn-review" : "btn-start"}" onclick="_petUnitStart(${unit.id})">MULAI</button>`;
  } else {
    btnHtml = `<button class="tooltip-btn btn-locked" disabled>TERKUNCI</button>`;
  }

  let subLabel;
  if (isReview) {
    const sec = _allSections[unitId];
    subLabel = sec?.title ? `${sec.title}` : "Ulasan Section";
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

  // Clamp posisi horizontal agar tooltip tidak terpotong layar
  const tooltipW = 200;
  const margin = 10;
  const centerX = rect.left + rect.width / 2;
  const minCenter = tooltipW / 2 + margin;
  const maxCenter = window.innerWidth - tooltipW / 2 - margin;
  const clampedCenter = Math.max(minCenter, Math.min(centerX, maxCenter));

  tt.style.left = clampedCenter + "px";

  // Geser arrow supaya tetap menunjuk ke node
  if (arrow) {
    const arrowOffset = centerX - clampedCenter;
    arrow.style.left = `calc(50% + ${arrowOffset}px)`;
  }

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
function _onPetualanganScroll() {
  if (!_activeTooltipId || !_tooltipEl) return;
  _hideTooltip();
}

/* ══════════════════════════════════════════
   UNIT ACTION
   FIX: hapus manipulasi manual lesson-screen — biarkan openLesson() + showScreen() yang handle
══════════════════════════════════════════ */
function _petUnitStart(unitId) {
  _hideTooltip();
  const unit = _allUnits[unitId];
  const section = _allSections[unitId];
  if (!unit || typeof window.openLesson !== "function") return;
  _petShowLoadingOverlay(
    unit,
    (resolve) => {
      window.openLesson(unitId, unit, section, resolve);
    },
    "mulai",
  );
}

function _pickLesson(unitId, lessonOrder) {
  _closeLessonPicker();

  const unit = _allUnits[unitId];
  const section = _allSections[unitId];
  if (!unit || typeof window.openLesson !== "function") return;

  const unitOverride = { ...unit, nextLessonOrder: lessonOrder };

  setTimeout(() => {
    _petShowLoadingOverlay(
      unitOverride,
      (resolve) => {
        window.openLesson(unitId, unitOverride, section, resolve);
      },
      "ulangi",
    );
  }, 320);
}

/* ══════════════════════════════════════════
   CANCEL OVERLAY — dipanggil dari lessonClose()
   Mencegah onDone() terpanggil setelah lesson di-abort
   oleh back handler spurious, sehingga openLesson tidak
   terpanggil dua kali.
══════════════════════════════════════════ */
function _petCancelLoadingOverlay() {
  _petOverlayCancelled = true;
}
window._petCancelLoadingOverlay = _petCancelLoadingOverlay;

/* ══════════════════════════════════════════
   LOADING OVERLAY — animasi sebelum masuk lesson
   mode: "mulai" (emas) | "ulangi" (biru)
══════════════════════════════════════════ */
function _petShowLoadingOverlay(unit, onDone, mode) {
  document.getElementById("pet-loading-overlay")?.remove();
  _petOverlayCancelled = false;

  const unitData = { ...unit, _loadingMode: mode };
  showScreen("lesson-screen");
  _lessonShowLoading(unitData);

  const animDone = new Promise((resolve) => setTimeout(resolve, 3200));

  let fetchResolve;
  const fetchDone = new Promise((resolve) => {
    fetchResolve = resolve;
  });

  // Jalankan openLesson paralel, passing fetchResolve sebagai callback
  onDone(fetchResolve);

  Promise.all([fetchDone, animDone]).then(() => {
    if (_petOverlayCancelled) return;

    const actionBar = document.querySelector(".lesson-action-bar");
    const progressTop = document.querySelector(".lesson-progress-top");
    if (actionBar) actionBar.style.display = "";
    if (progressTop) progressTop.style.display = "";

    // Eksekusi render yang sudah disiapkan openLesson
    lessonState._pendingRender?.();
    lessonState._pendingRender = null;
  });
}
window._petCancelLoadingOverlay = _petCancelLoadingOverlay;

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

  document.body.appendChild(sheet);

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

function _getSectionBannerStyle(icon) {
  const code = (icon || "").codePointAt(0) || 0;
  const hue1 = code % 360;
  const hue2 = (hue1 + 40) % 360;
  const c1 = `hsl(${hue1},70%,60%)`;
  const c2 = `hsl(${hue2},70%,60%)`;
  return `background:linear-gradient(135deg,hsl(${hue1},70%,60%,0.13),hsl(${hue2},70%,60%,0.13));border:1.5px solid hsl(${hue1},70%,60%,0.27);`;
}

/* ══════════════════════════════════════════
   RENDER UTAMA
══════════════════════════════════════════ */
async function renderPetualanganPath() {
  if (_rendering) return;
  _rendering = true;

  const container = document.getElementById("petualangan-path");
  if (!container) {
    _rendering = false;
    return;
  }

  if (_tooltipEl) {
    _tooltipEl.remove();
    _tooltipEl = null;
  }
  _activeTooltipId = null;

  const screenEl = document.getElementById("petualangan-screen");
  if (screenEl) screenEl.removeEventListener("scroll", _onPetualanganScroll);
  document.removeEventListener("click", _petOutsideClick);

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
    const canvasH = startY + (Math.max(total, 1) - 1) * nodeSpacing + 100;

    const nodePoints = section.units.map((_, idx) =>
      _nodePos(idx, canvasW, nodeSpacing, startY),
    );

    const snakePath = _buildSnakePath(nodePoints);

    let greenSegments = "";
    for (let i = 0; i < section.units.length - 1; i++) {
      const curr = section.units[i];
      if (curr.status === "completed") {
        const p0 = nodePoints[Math.max(0, i - 1)];
        const p1 = nodePoints[i];
        const p2 = nodePoints[i + 1];
        const p3 = nodePoints[Math.min(section.units.length - 1, i + 2)];
        const t = 0.4;
        const cp1x = p1.x + (p2.x - p0.x) * t;
        const cp1y = p1.y + (p2.y - p0.y) * t;
        const cp2x = p2.x - (p3.x - p1.x) * t;
        const cp2y = p2.y - (p3.y - p1.y) * t;
        greenSegments += `<path d="M ${p1.x} ${p1.y} C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x} ${p2.y}" fill="none" stroke="rgba(232,201,109,0.5)" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity="1"/>`;
      }
    }

    html += `
      <div class="path-section-banner" style="${_getSectionBannerStyle(section.icon)}">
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

  const isRefresh = container.children.length > 0;
  if (isRefresh) container.classList.add("no-pop-anim");

  container.innerHTML = html;

  if (!isRefresh) {
    if (screenEl) screenEl.scrollTop = 0;
    requestAnimationFrame(() => {
      const firstAvail = container.querySelector(
        ".node-circle.available, .node-review-shape.available",
      );
      if (firstAvail) {
        const node = firstAvail.closest(".snake-node");
        if (node) {
          const nodeTop = node.offsetTop;
          const screenH = screenEl?.clientHeight || 600;
          const targetScroll = Math.max(0, nodeTop - screenH * 0.65);
          if (screenEl)
            screenEl.scrollTo({ top: targetScroll, behavior: "smooth" });
        }
      }
      requestAnimationFrame(() => _injectBgCards(container));
    });
  } else {
    requestAnimationFrame(() => _injectBgCards(container));
  }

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

// ── Background decorative hanzi cards ──
function _injectBgCards(container) {
  const HANZI = [
    "你",
    "好",
    "我",
    "的",
    "是",
    "不",
    "他",
    "她",
    "们",
    "学",
    "习",
    "语",
    "汉",
    "字",
    "说",
    "听",
    "读",
    "写",
    "人",
    "大",
    "小",
    "中",
    "国",
    "来",
    "去",
    "在",
    "有",
    "没",
    "什",
    "么",
    "哪",
    "这",
    "那",
    "里",
    "家",
    "做",
    "吃",
    "喝",
    "看",
    "想",
    "爱",
    "朋",
    "友",
    "老",
    "师",
    "生",
    "新",
    "年",
    "月",
    "日",
  ];

  const SIZES = [
    [30, 36, 14],
    [36, 44, 17],
    [44, 52, 20],
    [32, 40, 15],
  ];

  const NODE_RADIUS = 46;
  const GAP = 10;
  const screenW = window.innerWidth || 390;
  const margin = 4;

  let seed = 137;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) & 0xffffffff;
    return (seed >>> 0) / 0xffffffff;
  };

  const nodeList = [];
  const canvasWraps = container.querySelectorAll(".snake-canvas-wrap");
  canvasWraps.forEach((wrap) => {
    const wrapTop = wrap.offsetTop;
    const wrapLeft = wrap.offsetLeft;
    wrap.querySelectorAll(".snake-node").forEach((node) => {
      const styleTop = parseInt(node.style.top) || 0;
      const styleLeft = parseInt(node.style.left) || 0;
      nodeList.push({
        cx: wrapLeft + styleLeft + NODE_RADIUS,
        cy: wrapTop + styleTop + NODE_RADIUS,
      });
    });
  });

  if (!nodeList.length) return;

  const frag = document.createDocumentFragment();

  nodeList.forEach(({ cx, cy }, idx) => {
    if (idx === 0) return;
    if (rand() > 0.65) return;

    const clusterCount = rand() > 0.6 ? 3 : 2;
    const nodeIsRight = cx > screenW / 2;

    for (let c = 0; c < clusterCount; c++) {
      const sizeIdx = Math.floor(rand() * SIZES.length);
      const [w, h, fs] = SIZES[sizeIdx];

      const spreadY = (rand() - 0.5) * 100;
      const y = cy + spreadY - h / 2;

      let x;
      if (nodeIsRight) {
        const xStart = cx + NODE_RADIUS + GAP;
        const xMax = screenW - w - margin;
        if (xMax < xStart) {
          const xEnd = cx - NODE_RADIUS - GAP - w;
          x = Math.max(margin, xEnd - rand() * 40);
        } else {
          x = xStart + rand() * (xMax - xStart);
        }
      } else {
        const xEnd = cx - NODE_RADIUS - GAP - w;
        const xMin = margin;
        if (xEnd < xMin) {
          const xStart = cx + NODE_RADIUS + GAP;
          const xMax = screenW - w - margin;
          x = xStart + rand() * Math.max(0, xMax - xStart);
        } else {
          x = xMin + rand() * (xEnd - xMin);
        }
      }

      x = Math.max(margin, Math.min(screenW - w - margin, x));

      const rot = (rand() - 0.5) * 48;
      const dur = 3.5 + rand() * 2.5;
      const del = rand() * 5;

      const el = document.createElement("div");
      el.className = "pet-bg-card";
      el.textContent = HANZI[Math.floor(rand() * HANZI.length)];
      el.style.cssText = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;width:${w}px;height:${h}px;font-size:${fs}px;transform:rotate(${rot.toFixed(1)}deg);animation-duration:${dur.toFixed(2)}s;animation-delay:-${del.toFixed(2)}s;`;
      frag.appendChild(el);
    }
  });

  container.appendChild(frag);
}
