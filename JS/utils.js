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

function _loadTTSVoices() {
  _ttsVoices = window.speechSynthesis.getVoices();
}

if (window.speechSynthesis) {
  _loadTTSVoices();
  window.speechSynthesis.onvoiceschanged = _loadTTSVoices;
}

function speakMandarin(text, rate = 0.8) {
  if (!window.speechSynthesis || !text) return;

  // Toggle: kalau teks yang sama sedang diputar → stop saja
  if (_ttsCurrentText === text && speechSynthesis.speaking) {
    speechSynthesis.cancel();
    _ttsCurrentText = null;
    return;
  }

  // Cancel dulu, lalu delay sebelum speak — fix bug Chrome di mana
  // cancel() tidak selesai secara synchronous sehingga utterance baru
  // masuk queue sebelum cancel efektif (suara lama tetap jalan)
  speechSynthesis.cancel();
  _ttsCurrentText = text;

  setTimeout(() => {
    // Batalkan jika cancel dipanggil lagi sebelum timeout selesai
    if (_ttsCurrentText !== text) return;

    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-CN";
    utter.rate = rate;
    utter.pitch = 1;

    const zhVoice = _ttsVoices.find(
      (v) => v.lang.startsWith("zh-CN") || v.lang.startsWith("zh"),
    );
    if (zhVoice) utter.voice = zhVoice;

    utter.onend = () => {
      _ttsCurrentText = null;
    };
    utter.onerror = () => {
      _ttsCurrentText = null;
    };

    speechSynthesis.speak(utter);
  }, 0);
}

/* Hentikan TTS dan reset state — panggil ini, bukan speechSynthesis.cancel() langsung */
function cancelTTS() {
  _ttsCurrentText = null;
  speechSynthesis.cancel();
  setTimeout(() => speechSynthesis.cancel(), 80);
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
