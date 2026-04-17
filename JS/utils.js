/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   UTILS-SCREEN-ANIM.JS
   Animasi masuk / keluar layar — dapat dipakai dari mana saja.

   CARA PAKAI:
     screenEnter(el)                  → animasi masuk (slide up + fade in)
     screenEnter(el, { preset })      → pilih preset animasi
     screenLeave(el, onDone)          → animasi keluar, lalu callback
     screenEnterFrom(el, direction)   → masuk dari arah tertentu

   PRESET TERSEDIA:
     "slideUp"   (default) — naik dari bawah, cocok untuk result / done screen
     "fadeIn"              — fade saja, cocok untuk overlay ringan
     "pop"                 — scale dari kecil, cocok untuk modal / card
     "slideLeft"           — geser dari kanan ke kiri (next screen)
     "slideRight"          — geser dari kiri ke kanan (back)

   CONTOH PEMAKAIAN DI lesson.js → showResult():
     screenEnter(resultScreen);

   CONTOH PEMAKAIAN DI speaking / flashcard / lainnya:
     screenEnter(document.getElementById("my-panel"), { preset: "pop" });

   CONTOH KELUAR:
     screenLeave(el, () => showScreen("petualangan-screen"));
   ============================================================ */
   
/* ── Tone Map for colorPy ── */
const TM = {
  ā: 1,
  á: 2,
  ǎ: 3,
  à: 4,
  ē: 1,
  é: 2,
  ě: 3,
  è: 4,
  ī: 1,
  í: 2,
  ǐ: 3,
  ì: 4,
  ō: 1,
  ó: 2,
  ǒ: 3,
  ò: 4,
  ū: 1,
  ú: 2,
  ǔ: 3,
  ù: 4,
  ǖ: 1,
  ǘ: 2,
  ǚ: 3,
  ǜ: 4,
};

function tone(s) {
  for (const c of s) if (TM[c] !== undefined) return TM[c];
  return 0;
}

/* ── Split pinyin string menjadi suku kata individual ── */
function splitPinyin(word) {
  // Regex menangkap 1 suku kata: konsonan awal (opsional) + vokal + akhiran (ng/n/r opsional)
  const syllables = word.match(
    /[bpmfdtnlgkhjqxzcsryw]{0,2}[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜaeiouü]+(?:ng?|r)?/gi,
  );
  return syllables || [word];
}

function colorPy(str) {
  // Split per segmen: spasi/tanda baca vs kata
  return str
    .split(/(\s+|[,\.!?·。，！？、；：\(\)]+)/)
    .map((p) => {
      if (!p) return "";
      // Segmen spasi/tanda baca: kembalikan apa adanya
      if (/^[\s,\.!?·。，！？、；：\(\)]+$/.test(p)) return p;
      // Kata: split per suku kata, warnai masing-masing
      return splitPinyin(p)
        .map((syl) => `<span class="py t${tone(syl)}">${syl}</span>`)
        .join("");
    })
    .join("");
}

function hz(s) {
  return `<span class="hz">${s}</span>`;
}
function py(s) {
  return colorPy(s);
}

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
  } catch (e) {
    return {};
  }
}
function lsSet(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
  } catch (e) {}
}

/* ── Pinyin Search Engine ── */
const _TONE_MAP = {
  ā: "a",
  á: "a",
  ǎ: "a",
  à: "a",
  ē: "e",
  é: "e",
  ě: "e",
  è: "e",
  ī: "i",
  í: "i",
  ǐ: "i",
  ì: "i",
  ō: "o",
  ó: "o",
  ǒ: "o",
  ò: "o",
  ū: "u",
  ú: "u",
  ǔ: "u",
  ù: "u",
  ǖ: "u",
  ǘ: "u",
  ǚ: "u",
  ǜ: "u",
  ü: "u",
};

const _TONED = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

const _VOWELS = new Set("aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ");
const _FINAL = new Set(["n", "g", "r"]);

function _stripTones(s) {
  return s
    .split("")
    .map((c) => _TONE_MAP[c] || c)
    .join("");
}

function _hasToneNum(tok) {
  return /[a-züāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ][1-4]/i.test(tok);
}

function _applyTone(syl, num) {
  const n = parseInt(num) - 1;
  if (n < 0 || n > 3) return syl;
  const s = syl.replace("v", "ü");
  if (/a/.test(s)) return s.replace("a", _TONED.a[n]);
  if (/e/.test(s)) return s.replace("e", _TONED.e[n]);
  if (/ou/.test(s)) return s.replace("o", _TONED.o[n]);
  if (/uo/.test(s)) return s.replace("o", _TONED.o[n]);
  if (/ui/.test(s)) return s.replace("i", _TONED.i[n]);
  if (/iu/.test(s)) return s.replace("u", _TONED.u[n]);
  for (const v of [...s].reverse()) {
    if (_TONED[v])
      return (
        s.slice(0, s.lastIndexOf(v)) +
        _TONED[v][n] +
        s.slice(s.lastIndexOf(v) + 1)
      );
  }
  return s;
}

function _numToTone(str) {
  let s = str.replace(/v([1-4])/g, "ü$1").replace(/v(?=[^1-4]|$)/g, "ü");
  return s.replace(
    /([bpmfdtnlgkhjqxzcsryw]{0,2})([aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]+(?:ng?|r)?)([1-4])/gi,
    (_, c, v, n) => c + _applyTone(v, n),
  );
}

function _isSylBoundary(after) {
  if (!after) return true;
  if (_VOWELS.has(after)) return false;
  if (_FINAL.has(after)) return false;
  return true;
}

function _tokenizeInput(str) {
  if (str.includes(" ")) return str.trim().split(/\s+/).filter(Boolean);
  return (
    str.match(/[bpmfdtnlgkhjqxzcsryw]{0,2}[aeiouüv]+(?:ng?|r)?[1-4]?/gi) || [
      str,
    ]
  );
}

function _buildQueryTokens(input) {
  return _tokenizeInput(input.toLowerCase()).map((tok) => {
    if (_hasToneNum(tok))
      return { toned: _numToTone(tok).toLowerCase(), free: null };
    else return { toned: null, free: _stripTones(tok) };
  });
}

function _matchPinyinTokens(pyDB, queryTokens) {
  const dbClean = pyDB.toLowerCase().replace(/\s+/g, "");
  const dbStrip = _stripTones(dbClean);
  let pos = 0;
  for (const tok of queryTokens) {
    const q = tok.toned ? tok.toned.replace(/\s+/g, "") : tok.free;
    const src = tok.toned ? dbClean : dbStrip;
    let found = false,
      i = pos;
    while (true) {
      const p = src.indexOf(q, i);
      if (p === -1) break;
      if (p >= pos && _isSylBoundary(src[p + q.length])) {
        pos = p + q.length;
        found = true;
        break;
      }
      i = p + 1;
    }
    if (!found) return false;
  }
  return true;
}

/* ── Mandarin Text-to-Speech ── */
let _ttsVoices = [];
let _ttsCurrentText = null; // teks yang sedang diputar

/* Multi-tap speed cycle:
   Ketuk 1 → Normal (1.0×), Ketuk 2 → Pelan (0.6×),
   Ketuk 3 → Lebih Pelan (0.4×), Ketuk 4 → kembali Normal */
const _TTS_SPEEDS = [
  { rate: 1.0, label: "Normal" },
  { rate: 0.6, label: "Pelan" },
  { rate: 0.4, label: "Lebih Pelan" },
];
let _ttsTapCount = 0;   // jumlah ketukan sejak teks ini pertama diputar
let _ttsTapText  = null; // teks yang sedang di-track untuk multi-tap
let _ttsTapTimer = null; // reset tap-count jika >8 detik tidak diputar

function _loadTTSVoices() {
  _ttsVoices = window.speechSynthesis.getVoices();
}

if (window.speechSynthesis) {
  _loadTTSVoices();
  window.speechSynthesis.onvoiceschanged = _loadTTSVoices;
}

/* silent = true → skip badge (untuk grammar, nada, speaking) */
function speakMandarin(text, _ignoredRate, silent = false) {
  if (!window.speechSynthesis || !text) return;

  // Kalau teks berbeda dari yang sedang di-track → reset counter
  if (text !== _ttsTapText) {
    _ttsTapCount = 0;
    _ttsTapText  = text;
  }

  const stepIdx = _ttsTapCount % _TTS_SPEEDS.length;
  const { rate, label } = _TTS_SPEEDS[stepIdx];
  _ttsTapCount++;

  // Reset tap counter setelah 8 detik idle
  if (_ttsTapTimer) clearTimeout(_ttsTapTimer);
  _ttsTapTimer = setTimeout(() => {
    _ttsTapCount = 0;
    _ttsTapText  = null;
  }, 8000);

  if (!silent) _ttsShowSpeedBadge(label, rate);

  speechSynthesis.cancel();
  _ttsCurrentText = text;

  const utter = new SpeechSynthesisUtterance(text);
  utter.lang  = "zh-CN";
  utter.rate  = rate;
  utter.pitch = 1;

  const zhVoice = _ttsVoices.find(
    (v) => v.lang.startsWith("zh-CN") || v.lang.startsWith("zh"),
  );
  if (zhVoice) utter.voice = zhVoice;

  utter.onend  = () => { _ttsCurrentText = null; };
  utter.onerror = () => { _ttsCurrentText = null; };

  speechSynthesis.speak(utter);
}

/* ── Badge kecil penanda kecepatan aktif ── */
let _ttsBadgeTimer = null;
function _ttsShowSpeedBadge(label, rate) {
  let badge = document.getElementById("tts-speed-badge");
  if (!badge) {
    badge = document.createElement("div");
    badge.id = "tts-speed-badge";
    badge.style.cssText = [
      "position:fixed",
      "bottom:96px",
      "left:50%",
      "transform:translateX(-50%) translateY(6px)",
      "background:rgba(20,20,36,0.92)",
      "border:1px solid rgba(232,201,109,0.35)",
      "border-radius:20px",
      "padding:5px 14px",
      "font-family:'Poppins',sans-serif",
      "font-size:12px",
      "color:#e8c96d",
      "pointer-events:none",
      "z-index:9998",
      "opacity:0",
      "transition:opacity 0.18s ease, transform 0.18s ease",
      "white-space:nowrap",
    ].join(";");
    document.body.appendChild(badge);
  }
  const icon = rate >= 1.0 ? "🔊" : rate >= 0.6 ? "🐢" : "🐌";
  badge.textContent = `${icon} ${label}`;
  if (_ttsBadgeTimer) clearTimeout(_ttsBadgeTimer);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      badge.style.opacity = "1";
      badge.style.transform = "translateX(-50%) translateY(0)";
    });
  });
  _ttsBadgeTimer = setTimeout(() => {
    badge.style.opacity = "0";
    badge.style.transform = "translateX(-50%) translateY(6px)";
  }, 1600);
}

/* Hentikan TTS dan reset state — panggil ini, bukan speechSynthesis.cancel() langsung */
function cancelTTS() {
  _ttsCurrentText = null;
  _ttsTapCount    = 0;
  _ttsTapText     = null;
  if (_ttsTapTimer) { clearTimeout(_ttsTapTimer); _ttsTapTimer = null; }
  speechSynthesis.cancel();
}

/* ── General Toast Notification (ganti alert jelek) ── */
let _toastTimer = null;

function showToast(msg, type = "info") {
  // type: "info" | "warn" | "err" | "ok"
  const existing = document.getElementById("app-toast");
  if (existing) existing.remove();
  if (_toastTimer) clearTimeout(_toastTimer);

  const colors = {
    info: {
      bg: "rgba(30,30,50,0.97)",
      border: "rgba(232,201,109,0.25)",
      icon: "ℹ️",
    },
    warn: {
      bg: "rgba(30,30,50,0.97)",
      border: "rgba(232,201,109,0.5)",
      icon: "⚠️",
    },
    err: {
      bg: "rgba(40,20,20,0.97)",
      border: "rgba(248,113,113,0.4)",
      icon: "✕",
    },
    ok: {
      bg: "rgba(20,40,30,0.97)",
      border: "rgba(74,222,128,0.4)",
      icon: "✓",
    },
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
    toast.addEventListener("transitionend", () => toast.remove(), {
      once: true,
    });
  }, duration);
}

/* ── XP Toast Notification ── */
let _xpToastTimer = null;

function showXPToast(xp, label) {
  // Hanya tampilkan XP toast jika user sudah login
  if (!currentUser) return;

  // Hapus toast lama kalau masih ada
  const existing = document.getElementById("xp-toast");
  if (existing) existing.remove();
  if (_xpToastTimer) clearTimeout(_xpToastTimer);

  const toast = document.createElement("div");
  toast.id = "xp-toast";
  toast.innerHTML = `<span class="xp-toast-points">+${xp} XP</span><span class="xp-toast-label">${label}</span>`;
  document.body.appendChild(toast);

  // Trigger animasi masuk
  requestAnimationFrame(() => {
    requestAnimationFrame(() => toast.classList.add("show"));
  });

  // Auto-hide setelah 2.5 detik
  _xpToastTimer = setTimeout(() => {
    toast.classList.remove("show");
    toast.addEventListener("transitionend", () => toast.remove(), {
      once: true,
    });
  }, 2500);


}

/* ── Hitung XP dari array scores (untuk leaderboard) ── */
function calculateXPFromScores(scoresArray) {
  let xp = 0;

  for (const s of scoresArray) {
    const score = s.score || 0;

    // Quiz, Kalimat, Grammar (konversi persentase ke XP)
    if (s.type === "quiz" || s.type === "kal" || s.type === "grammar") {
      if (score >= 80) xp += 36;
      else if (score >= 60) xp += 18;
      else xp += 9;
    }
    // Hanzi (selesai baca = 36 XP)
    else if (s.type === "hanzi") {
      if (score >= 100) xp += 36;
    }
    // Cerita (baca selesai = 36 XP)
    else if (s.type === "cerita") {
      if (score >= 95) xp += 36;
    }
    // Cerita Quiz (konversi persentase ke XP)
    else if (s.type === "cerita_quiz") {
      if (score >= 80) xp += 20;
      else if (score >= 60) xp += 12;
      else xp += 6;
    }
    // FC Session, Nada Session, Speaking Session (langsung XP)
    else if (
      s.type === "fc_session" ||
      s.type === "nada_session" ||
      s.type === "speaking_session"
    ) {
      xp += score;
    }
    // Default: tambahkan langsung (fallback)
    else {
      xp += score;
    }
  }

  return xp;
}


// ============================================================
// PRESET DEFINITIONS
// ============================================================
const _SCREEN_PRESETS = {
  slideUp: {
    from: { transform: "translateY(48px)", opacity: "0" },
    to:   { transform: "translateY(0)",    opacity: "1" },
    easing: "cubic-bezier(0.34, 1.56, 0.64, 1)",
    duration: 380,
  },
  fadeIn: {
    from: { transform: "none", opacity: "0" },
    to:   { transform: "none", opacity: "1" },
    easing: "ease",
    duration: 260,
  },
  pop: {
    from: { transform: "scale(0.88)", opacity: "0" },
    to:   { transform: "scale(1)",    opacity: "1" },
    easing: "cubic-bezier(0.34, 1.56, 0.64, 1)",
    duration: 340,
  },
  slideLeft: {
    from: { transform: "translateX(48px)", opacity: "0" },
    to:   { transform: "translateX(0)",    opacity: "1" },
    easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
    duration: 320,
  },
  slideRight: {
    from: { transform: "translateX(-48px)", opacity: "0" },
    to:   { transform: "translateX(0)",     opacity: "1" },
    easing: "cubic-bezier(0.25, 0.46, 0.45, 0.94)",
    duration: 320,
  },
};

const _SCREEN_LEAVE_PRESETS = {
  slideDown: {
    from: { transform: "translateY(0)",    opacity: "1" },
    to:   { transform: "translateY(32px)", opacity: "0" },
    easing: "ease",
    duration: 280,
  },
  fadeOut: {
    from: { transform: "none", opacity: "1" },
    to:   { transform: "none", opacity: "0" },
    easing: "ease",
    duration: 220,
  },
};

// ============================================================
// screenEnter(el, options)
// Jalankan animasi MASUK pada elemen.
// options: { preset: "slideUp" | "fadeIn" | "pop" | "slideLeft" | "slideRight",
//            duration: ms (override),
//            delay: ms }
// ============================================================
function screenEnter(el, options = {}) {
  if (!el) return;

  const presetName = options.preset || "slideUp";
  const preset     = _SCREEN_PRESETS[presetName] || _SCREEN_PRESETS.slideUp;
  const duration   = options.duration ?? preset.duration;
  const delay      = options.delay    ?? 0;

  // Batalkan animasi yang mungkin sedang berjalan
  el.style.transition = "none";

  // Set state awal (from)
  Object.assign(el.style, preset.from);

  // Paksa reflow agar browser "melihat" state awal sebelum transisi
  // eslint-disable-next-line no-unused-expressions
  el.offsetHeight;

  // Set transisi & state akhir (to) setelah delay
  setTimeout(() => {
    el.style.transition = [
      `transform ${duration}ms ${preset.easing}`,
      `opacity ${Math.round(duration * 0.8)}ms ease`,
    ].join(", ");

    Object.assign(el.style, preset.to);

    // Bersihkan inline style setelah animasi selesai
    setTimeout(() => {
      el.style.transition = "";
      el.style.transform  = "";
      el.style.opacity    = "";
    }, duration + delay + 20);
  }, delay);
}

// ============================================================
// screenLeave(el, onDone, options)
// Jalankan animasi KELUAR, lalu panggil onDone().
// options: { preset: "slideDown" | "fadeOut",
//            duration: ms }
// ============================================================
function screenLeave(el, onDone, options = {}) {
  if (!el) {
    if (typeof onDone === "function") onDone();
    return;
  }

  const presetName = options.preset || "slideDown";
  const preset     = _SCREEN_LEAVE_PRESETS[presetName] || _SCREEN_LEAVE_PRESETS.slideDown;
  const duration   = options.duration ?? preset.duration;

  el.style.transition = "none";
  Object.assign(el.style, preset.from);
  // eslint-disable-next-line no-unused-expressions
  el.offsetHeight;

  el.style.transition = [
    `transform ${duration}ms ${preset.easing}`,
    `opacity ${duration}ms ${preset.easing}`,
  ].join(", ");
  el.style.pointerEvents = "none";

  Object.assign(el.style, preset.to);

  setTimeout(() => {
    el.style.transition    = "";
    el.style.pointerEvents = "";
    if (typeof onDone === "function") onDone();
  }, duration + 10);
}

// ============================================================
// screenEnterFrom(el, direction)
// Shorthand arah masuk: "bottom" | "top" | "left" | "right" | "center"
// ============================================================
function screenEnterFrom(el, direction = "bottom") {
  const MAP = {
    bottom: "slideUp",
    top:    "slideRight",   // dari atas → efek slide kanan cukup
    left:   "slideLeft",
    right:  "slideRight",
    center: "pop",
  };
  screenEnter(el, { preset: MAP[direction] || "slideUp" });
}

// ============================================================
// EXPOSE GLOBALS
// ============================================================
window.screenEnter     = screenEnter;
window.screenLeave     = screenLeave;
window.screenEnterFrom = screenEnterFrom;