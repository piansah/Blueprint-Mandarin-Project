/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PETUALANGAN.JS — Core: state, fetch, snake path, render utama
   Depends on (load sebelum file ini):
     - petualangan-tier.js
     - petualangan-nodes.js
     - petualangan-tooltip.js
     - petualangan-overlay.js
     - petualangan-picker.js
     - bg-cards.js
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
   REFRESH
══════════════════════════════════════════ */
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
   SECTION BANNER STYLE
══════════════════════════════════════════ */
function _getSectionBannerStyle(icon) {
  const code = (icon || "").codePointAt(0) || 0;
  const hue1 = code % 360;
  const hue2 = (hue1 + 40) % 360;
  return `background:linear-gradient(135deg,hsl(${hue1},70%,60%,0.13),hsl(${hue2},70%,60%,0.13));border:1.5px solid hsl(${hue1},70%,60%,0.27);`;
}

/* ══════════════════════════════════════════
   ULANGI (dipanggil dari tooltip)
══════════════════════════════════════════ */
function _petUlangi(unitId) {
  _hideTooltip();
  setTimeout(() => _showLessonPicker(unitId), 160);
}
window._petUlangi = _petUlangi;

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
