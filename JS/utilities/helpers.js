/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   UTILITIES/HELPERS.JS
   Fungsi umum: shuffle, localStorage, toast, XP toast,
   XP calculator.
   Dipakai oleh: hampir semua file fitur
   ============================================================ */

/* ── Shuffle (Fisher-Yates) ── */
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ── LocalStorage Helpers ── */
function lsGet(key) {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : {};
  } catch (e) { return {}; }
}

function lsSet(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

/* ── General Toast ── */
let _toastTimer = null;

function showToast(msg, type = "info") {
  const existing = document.getElementById("app-toast");
  if (existing) existing.remove();
  if (_toastTimer) clearTimeout(_toastTimer);

  const colors = {
    info: { bg: "rgba(30,30,50,0.97)", border: "rgba(232,201,109,0.25)", icon: "ℹ️" },
    warn: { bg: "rgba(30,30,50,0.97)", border: "rgba(232,201,109,0.5)",  icon: "⚠️" },
    err:  { bg: "rgba(40,20,20,0.97)", border: "rgba(248,113,113,0.4)",  icon: "✕" },
    ok:   { bg: "rgba(20,40,30,0.97)", border: "rgba(74,222,128,0.4)",   icon: "✓" },
  };
  const c = colors[type] || colors.info;

  const toast = document.createElement("div");
  toast.id = "app-toast";
  toast.style.cssText = `
    position:fixed; bottom:88px; left:50%; transform:translateX(-50%) translateY(16px);
    background:${c.bg}; border:1px solid ${c.border}; border-radius:12px;
    padding:12px 20px; display:flex; align-items:center; gap:10px;
    font-family:'Poppins',sans-serif; font-size:13px; color:var(--txt);
    box-shadow:0 8px 32px rgba(0,0,0,0.4); z-index:9999; max-width:320px;
    opacity:0; transition:opacity 0.2s ease, transform 0.2s ease; white-space:nowrap;
  `;
  toast.innerHTML = `<span style="font-size:16px;flex-shrink:0">${c.icon}</span><span>${msg}</span>`;
  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      toast.style.opacity = "1";
      toast.style.transform = "translateX(-50%) translateY(0)";
    });
  });

  const duration = type === "err" ? 3500 : 2500;
  _toastTimer = setTimeout(() => {
    toast.style.opacity = "0";
    toast.style.transform = "translateX(-50%) translateY(8px)";
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
  }, duration);
}

/* ── XP Toast ── */
let _xpToastTimer = null;

function showXPToast(xp, label) {
  if (!currentUser) return;
  const existing = document.getElementById("xp-toast");
  if (existing) existing.remove();
  if (_xpToastTimer) clearTimeout(_xpToastTimer);

  const toast = document.createElement("div");
  toast.id = "xp-toast";
  toast.innerHTML = `<span class="xp-toast-points">+${xp} XP</span><span class="xp-toast-label">${label}</span>`;
  document.body.appendChild(toast);

  requestAnimationFrame(() => {
    requestAnimationFrame(() => toast.classList.add("show"));
  });

  _xpToastTimer = setTimeout(() => {
    toast.classList.remove("show");
    toast.addEventListener("transitionend", () => toast.remove(), { once: true });
  }, 2500);
}

/* ── Hitung XP dari scores array ── */
function calculateXPFromScores(scoresArray) {
  let xp = 0;
  for (const s of scoresArray) {
    const score = s.score || 0;
    if (s.type === "quiz" || s.type === "kal" || s.type === "grammar") {
      if (score >= 80) xp += 36;
      else if (score >= 60) xp += 18;
      else xp += 9;
    } else if (s.type === "hanzi") {
      if (score >= 100) xp += 36;
    } else if (s.type === "cerita") {
      if (score >= 95) xp += 36;
    } else if (s.type === "cerita_quiz") {
      if (score >= 80) xp += 20;
      else if (score >= 60) xp += 12;
      else xp += 6;
    } else if (
      s.type === "fc_session" ||
      s.type === "nada_session" ||
      s.type === "speaking_session"
    ) {
      xp += score;
    } else {
      xp += score;
    }
  }
  return xp;
}
