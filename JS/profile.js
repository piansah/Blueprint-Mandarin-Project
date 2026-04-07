/* © 2026 Alpian — Mandarin Journey. All rights reserved. */
/* ============================================================
   PROFILE.JS — Level, Tier, Badge System & Profile Panel
   
   XP bersumber dari dua tempat:
   1. _calcUserXP()     → in-memory (dari quizScores, kalScores, dll)
   2. user_profile.total_xp → Supabase (di-sync via trigger dari user_scores)
   
   Kita pakai _calcUserXP() untuk UI real-time (sudah ada di dashboard.js),
   dan user_profile hanya untuk sinkronisasi cross-device.
   ============================================================ */

/* ══════════════════════════════════════════════
   LEVEL SYSTEM
   XP untuk naik ke level N = N × 100
   Level 1 butuh 100 XP, Level 2 butuh 200 XP, dst
   Total kumulatif untuk capai level N = N(N+1)/2 × 100
══════════════════════════════════════════════ */

function calcLevel(totalXP) {
  if (!totalXP || totalXP <= 0) return 1;
  let level = 1;
  while (totalXP >= (((level + 1) * (level + 2)) / 2) * 100) {
    level++;
  }
  return Math.min(level, 50);
}

function xpForLevel(n) {
  if (n <= 1) return 0;
  return (((n - 1) * n) / 2) * 100;
}

function xpNeededForNext(n) {
  return n * 100;
}

function xpInCurrentLevel(totalXP, level) {
  return totalXP - xpForLevel(level);
}

function levelProgress(totalXP, level) {
  const current = xpInCurrentLevel(totalXP, level);
  const needed = xpNeededForNext(level);
  return Math.min(Math.round((current / needed) * 100), 100);
}

/* ══════════════════════════════════════════════
   TIER SYSTEM
   Lv 1–10  = 🌱 Pemula
   Lv 11–20 = 📖 Pelajar
   Lv 21–30 = ⚡ Mahir
   Lv 31–40 = 🔥 Ahli
   Lv 41–50 = 👑 Master
══════════════════════════════════════════════ */

const TIERS = [
  {
    min: 1,
    max: 10,
    name: "Pemula",
    icon: "🌱",
    color: "#6ee7b7",
    colorDim: "rgba(110,231,183,0.15)",
  },
  {
    min: 11,
    max: 20,
    name: "Pelajar",
    icon: "📖",
    color: "#93c5fd",
    colorDim: "rgba(147,197,253,0.15)",
  },
  {
    min: 21,
    max: 30,
    name: "Mahir",
    icon: "⚡",
    color: "#fbbf24",
    colorDim: "rgba(251,191,36,0.15)",
  },
  {
    min: 31,
    max: 40,
    name: "Ahli",
    icon: "🔥",
    color: "#fb923c",
    colorDim: "rgba(251,146,60,0.15)",
  },
  {
    min: 41,
    max: 50,
    name: "Master",
    icon: "👑",
    color: "#e8c96d",
    colorDim: "rgba(232,201,109,0.2)",
  },
];

function calcTier(level) {
  return TIERS.find((t) => level >= t.min && level <= t.max) || TIERS[0];
}

/* ══════════════════════════════════════════════
   BADGE SYSTEM — level milestone
══════════════════════════════════════════════ */

const LEVEL_BADGES = [
  {
    id: "lv10",
    level: 10,
    icon: "🥉",
    name: "Langkah Pertama",
    desc: "Mencapai Level 10",
  },
  {
    id: "lv20",
    level: 20,
    icon: "🥈",
    name: "Pelajar Sejati",
    desc: "Mencapai Level 20",
  },
  {
    id: "lv30",
    level: 30,
    icon: "🥇",
    name: "Mahir Mandarin",
    desc: "Mencapai Level 30",
  },
  {
    id: "lv40",
    level: 40,
    icon: "💎",
    name: "Ahli Bahasa",
    desc: "Mencapai Level 40",
  },
  {
    id: "lv50",
    level: 50,
    icon: "👑",
    name: "Master Mandarin",
    desc: "Mencapai Level 50",
  },
];

function calcEarnedBadges(level) {
  return LEVEL_BADGES.filter((b) => level >= b.level);
}

/* ══════════════════════════════════════════════
   BADGE & TIER UNLOCK NOTIF
   Dipanggil setiap kali XP user berubah
══════════════════════════════════════════════ */

let _lastCheckedLevel = 0;

function checkBadgeUnlock(newXP) {
  const newLevel = calcLevel(newXP);
  if (newLevel <= _lastCheckedLevel) return;

  LEVEL_BADGES.forEach((badge) => {
    if (newLevel >= badge.level && _lastCheckedLevel < badge.level) {
      _showBadgeUnlock(badge);
    }
  });

  const oldTier = calcTier(Math.max(_lastCheckedLevel, 1));
  const newTier = calcTier(newLevel);
  if (newTier.name !== oldTier.name) {
    setTimeout(() => _showTierUnlock(newTier), 1200);
  }

  _lastCheckedLevel = newLevel;
}

function _showBadgeUnlock(badge) {
  const el = document.createElement("div");
  el.className = "badge-unlock-toast";
  el.innerHTML = `
    <div class="but-icon">${badge.icon}</div>
    <div class="but-info">
      <div class="but-title">Badge Baru! 🎉</div>
      <div class="but-name">${badge.name}</div>
      <div class="but-desc">${badge.desc}</div>
    </div>
  `;
  document.body.appendChild(el);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => el.classList.add("show")),
  );
  setTimeout(() => {
    el.classList.remove("show");
    el.addEventListener("transitionend", () => el.remove(), { once: true });
  }, 4000);
}

function _showTierUnlock(tier) {
  const el = document.createElement("div");
  el.className = "tier-unlock-toast";
  el.innerHTML = `
    <div class="tut-glow" style="background:${tier.color}22"></div>
    <div class="tut-icon">${tier.icon}</div>
    <div class="tut-info">
      <div class="tut-title">Tier Baru!</div>
      <div class="tut-name" style="color:${tier.color}">${tier.name}</div>
    </div>
  `;
  document.body.appendChild(el);
  requestAnimationFrame(() =>
    requestAnimationFrame(() => el.classList.add("show")),
  );
  setTimeout(() => {
    el.classList.remove("show");
    el.addEventListener("transitionend", () => el.remove(), { once: true });
  }, 3500);
}

/* ══════════════════════════════════════════════
   PROFILE PANEL — menggantikan showUserPanel() di auth.js
══════════════════════════════════════════════ */

function showUserPanel() {
  const email = currentUser.email;
  const name =
    currentUser.user_metadata?.full_name ||
    currentUser.user_metadata?.name ||
    email.split("@")[0];
  const avatar = currentUser.user_metadata?.avatar_url;
  const initials = name.substring(0, 2).toUpperCase();

  const totalXP = _calcUserXP();
  const level = calcLevel(totalXP);
  const tier = calcTier(level);
  const pct = levelProgress(totalXP, level);
  const xpCur = xpInCurrentLevel(totalXP, level);
  const xpNext = xpNeededForNext(level);

  /* Sync _lastCheckedLevel supaya badge unlock tidak re-trigger saat buka panel */
  _lastCheckedLevel = level;

  const avatarHTML = avatar
    ? `<img src="${avatar}" class="prof-avatar-img" alt="${name}">`
    : `<div class="prof-avatar-placeholder">${initials}</div>`;

  const badgesHTML = LEVEL_BADGES.map((badge) => {
    const isEarned = level >= badge.level;
    return `
      <div class="prof-badge-item ${isEarned ? "earned" : "locked"}" title="${badge.desc}">
        <div class="prof-badge-icon">${isEarned ? badge.icon : "🔒"}</div>
        <div class="prof-badge-name">${badge.name}</div>
        <div class="prof-badge-lv">Level ${badge.level}</div>
      </div>`;
  }).join("");

  const tiersHTML = TIERS.map((t, i) => {
    const isCurrent = tier.name === t.name;
    const isDone = level > t.max;
    const lineHTML =
      i < TIERS.length - 1
        ? `<div class="prof-tier-line ${isDone ? "done" : ""}"></div>`
        : "";
    return `
      <div class="prof-tier-node ${isCurrent ? "current" : ""} ${isDone ? "done" : ""}">
        <div class="prof-tier-dot" style="${isCurrent || isDone ? `background:${t.color};box-shadow:0 0 10px ${t.color}55` : ""}">
          ${isDone ? "✓" : t.icon}
        </div>
        <div class="prof-tier-node-name" style="${isCurrent ? `color:${t.color};font-weight:700` : ""}">${t.name}</div>
      </div>${lineHTML}`;
  }).join("");

  document.getElementById("auth-content").innerHTML = `
    <div class="prof-panel">

      <!-- Header: avatar + info -->
      <div class="prof-header">
        <div class="prof-avatar-wrap" style="border-color:${tier.color}">
          ${avatarHTML}
          <div class="prof-tier-badge" style="background:${tier.colorDim};border-color:${tier.color}44">
            ${tier.icon}
          </div>
        </div>
        <div class="prof-header-info">
          <div class="prof-name">${name}</div>
          <div class="prof-email">${email}</div>
          <div class="prof-tier-label" style="color:${tier.color}">${tier.icon} ${tier.name}</div>
        </div>
      </div>

      <!-- Level + XP bar -->
      <div class="prof-level-card" style="border-color:${tier.color}33">
        <div class="prof-level-row">
          <div class="prof-level-left">
            <span class="prof-level-num" style="color:${tier.color}">Lv ${level}</span>
            <span class="prof-level-title">Level</span>
          </div>
          <div class="prof-xp-right">
            <span class="prof-xp-cur">${xpCur} XP</span>
            <span class="prof-xp-sep">/</span>
            <span class="prof-xp-next">${xpNext} XP</span>
          </div>
        </div>
        <div class="prof-xp-bar-wrap">
          <div class="prof-xp-bar-bg">
            <div class="prof-xp-bar-fill" style="width:0%;background:${tier.color}"></div>
          </div>
          <span class="prof-xp-pct" style="color:${tier.color}">${pct}%</span>
        </div>
        <div class="prof-total-xp">${totalXP} Total XP</div>
      </div>

      <!-- Tier road -->
      <div class="prof-tier-road">
        ${tiersHTML}
      </div>

      <!-- Badge Collection -->
      <div class="prof-badges-section">
        <div class="prof-section-title">Koleksi Badge</div>
        <div class="prof-badges-grid">${badgesHTML}</div>
      </div>

      <!-- Logout -->
      <button class="btn-logout" onclick="doLogout()">Logout</button>
    </div>
  `;

  /* Animasi XP bar setelah render */
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const fill = document.querySelector(".prof-xp-bar-fill");
      if (fill) {
        fill.style.transition = "width 0.8s cubic-bezier(0.34,1.2,0.64,1)";
        fill.style.width = pct + "%";
      }
    });
  });
}
