/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   SPEAKING.JS — Dengarkan & Coba Ucapkan di Flashcard Screen
   v3 — CSS dipisah ke speaking.css
   Toolbar HTML sudah ada di index.html (#spk-toolbar).
   ============================================================ */

const SR_API = window.SpeechRecognition || window.webkitSpeechRecognition;
const SPK_SUPPORTED = !!SR_API;

let _spkRecog = null;
let _spkIsRec = false;
let _spkFbTimer = null;

/* ── Init: tandai tombol mic jika browser tidak support ── */
document.addEventListener("DOMContentLoaded", () => {
  if (!SPK_SUPPORTED) {
    const btn = document.getElementById("spk-btn-mic");
    if (btn) {
      btn.classList.add("spk-tb-disabled");
      btn.title = "Browser tidak mendukung. Gunakan Chrome atau Edge.";
    }
  }
});

/* ── Patch renderFCCard: reset speaking state tiap ganti kartu ── */
(function _patchRenderFCCard() {
  function _tryPatch() {
    if (typeof renderFCCard !== "function") return false;
    const _orig = renderFCCard;
    window.renderFCCard = function (...args) {
      _spkReset();
      _orig.apply(this, args);
    };
    return true;
  }
  if (!_tryPatch()) {
    document.addEventListener("DOMContentLoaded", _tryPatch);
  }
})();

function _spkReset() {
  _spkStopRec(true);
  _spkHideFb();
}

/* ════════════════════ DENGARKAN ════════════════════ */
function _spkListen() {
  if (typeof fcCards === "undefined" || !fcCards.length) return;
  const card = fcCards[fcIdx];
  if (!card?.hz) return;

  if (typeof speakMandarin === "function") {
    speakMandarin(card.hz, null, true);
  } else {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(card.hz);
    u.lang = "zh-CN";
    u.rate = 0.75;
    const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith("zh"));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }
}

/* ════════════════════ COBA UCAPKAN ════════════════════ */
function _spkToggleRec() {
  if (!SPK_SUPPORTED) {
    _spkShowFb("err", "Browser tidak mendukung. Gunakan Chrome atau Edge.");
    return;
  }
  _spkIsRec ? _spkStopRec() : _spkStartRec();
}

function _spkStartRec() {
  _spkIsRec = true;
  _spkSetMicUI(true);
  _spkHideFb();

  _spkRecog = new SR_API();
  _spkRecog.lang = "zh-CN";
  _spkRecog.interimResults = true;
  _spkRecog.maxAlternatives = 3;

  let _lastInterim = null;

  _spkRecog.onresult = (e) => {
    const result = e.results[0];
    const isFinal = result.isFinal;
    const first = result[0].transcript.trim();

    if (!isFinal) {
      _lastInterim = result;
      _spkShowFb("interim", '"' + first + '" ...');
      return;
    }

    const card = fcCards[fcIdx];

    /* Kumpulkan semua alternatif dari speech recognition */
    const alternatives = [];
    for (let i = 0; i < result.length; i++) {
      alternatives.push(result[i].transcript.trim());
    }

    /* Cek match langsung dulu */
    let matched = alternatives.some((t) => _spkMatch(t, card));

    /* Fallback homofon: kalau tidak match, cek apakah transcript adalah hanzi
       yang pinyinnya (strip tones) sama dengan pinyin kartu aktif.
       Ini menangani semua kasus homofon (她/他/它, 哪/那, dll) tanpa tabel manual. */
    if (!matched) {
      const cardPyPlain = _spkStripTones(card.py).replace(/\s+/g, "");
      matched = alternatives.some((t) => {
        /* Cari kartu lain di sesi ini yang hanzinya = transcript tapi pinyinnya sama */
        const t2 = t.trim();
        return (
          typeof fcCards !== "undefined" &&
          fcCards.some(
            (c) =>
              c.hz === t2 &&
              _spkStripTones(c.py).replace(/\s+/g, "") === cardPyPlain,
          )
        );
      });
    }

    /* Hitung best score untuk feedback */
    let bestScore = 0;
    alternatives.forEach((t) => {
      const sc = _spkSimilarity(t, card.hz);
      if (sc > bestScore) bestScore = sc;
    });
    if (matched) bestScore = Math.max(bestScore, 85);

    if (bestScore >= 80) {
      _spkShowFb("ok", `✓ Bagus! ${bestScore}% Tepat Sekali!\n"${first}"`);
    } else if (bestScore >= 60) {
      _spkShowFb("warn", `${bestScore}% — Hampir Sesuai\n"${first}"`);
    } else {
      _spkShowFb("err", `${bestScore}% — HUH WKWK?!\n"${first}"`);
    }
  };

  _spkRecog.onerror = (e) => {
    const msg =
      e.error === "not-allowed"
        ? "Izinkan akses mikrofon di browser."
        : e.error === "no-speech"
          ? "Tidak ada suara, coba lagi."
          : "Error: " + e.error;
    _spkShowFb("err", msg);
    _spkStopRec(true);
  };

  _spkRecog.onend = () => {
    /* Kalau onresult tidak pernah final tapi ada interim — proses sebagai final */
    if (_lastInterim) {
      const result = _lastInterim;
      _lastInterim = null;
      const first = result[0].transcript.trim();
      const card = fcCards[fcIdx];
      const alternatives = [];
      for (let i = 0; i < result.length; i++)
        alternatives.push(result[i].transcript.trim());
      let matched = alternatives.some((t) => _spkMatch(t, card));
      if (!matched) {
        const cardPyPlain = _spkStripTones(card.py).replace(/\s+/g, "");
        matched = alternatives.some((t) => {
          const t2 = t.trim();
          return (
            typeof fcCards !== "undefined" &&
            fcCards.some(
              (c) =>
                c.hz === t2 &&
                _spkStripTones(c.py).replace(/\s+/g, "") === cardPyPlain,
            )
          );
        });
      }
      let bestScore = 0;
      alternatives.forEach((t) => {
        const sc = _spkSimilarity(t, card.hz);
        if (sc > bestScore) bestScore = sc;
      });
      if (matched) bestScore = Math.max(bestScore, 85);
      if (bestScore >= 80)
        _spkShowFb(
          "ok",
          `✓ Bagus! ${bestScore}% Tepat Sekali!
"${first}"`,
        );
      else if (bestScore >= 60)
        _spkShowFb(
          "warn",
          `${bestScore}% — Hampir Sesuai
"${first}"`,
        );
      else
        _spkShowFb(
          "err",
          `${bestScore}% — HUH WKWK?!
"${first}"`,
        );
    }
    _spkStopRec(true);
  };
  _spkRecog.start();
}

function _spkStopRec(silent) {
  _spkIsRec = false;
  if (_spkRecog) {
    try {
      _spkRecog.stop();
    } catch (_) {}
    _spkRecog = null;
  }
  _spkSetMicUI(false);
}

/* ════════════════════════════════════════════════════
   PENCOCOKAN — threshold 75%
   1. Cocok hanzi PERSIS → benar
   2. Cocok hanzi SEBAGIAN ≥75% → benar
   3. Cocok pinyin SEBAGIAN ≥75% → benar
════════════════════════════════════════════════════ */
function _normalizeChinese(str) {
  if (!str) return "";
  return str
    .replace(/[，,、。．？!！；;：""''「」『』【】（）()·\s]/g, "")
    .trim();
}

function _spkSimilarity(a, b) {
  a = _normalizeChinese(a);
  b = _normalizeChinese(b);
  if (!a || !b) return 0;
  if (a === b) return 100;
  if (a.includes(b) || b.includes(a)) return 85;
  const longer = a.length >= b.length ? a : b;
  const shorter = a.length >= b.length ? b : a;
  let matches = 0;
  const usedIdx = new Set();
  for (let i = 0; i < shorter.length; i++) {
    const idx = longer.indexOf(shorter[i]);
    if (idx !== -1 && !usedIdx.has(idx)) {
      matches++;
      usedIdx.add(idx);
    }
  }
  return Math.round((matches / longer.length) * 100);
}

function _spkMatch(transcript, card) {
  if (!card) return false;
  const t = transcript.toLowerCase().replace(/\s+/g, "");
  const hz = card.hz;
  const py = card.py;

  /* Lapis 1: cocok hanzi PERSIS */
  if (t === hz) return true;

  /* Lapis 2: cocok hanzi SEBAGIAN — minimum 75% karakter */
  if (hz.includes(t) && t.length >= 1) {
    if (t.length / hz.length >= 0.75) return true;
  }

  /* Lapis 3: cocok pinyin — minimum 75% karakter pinyin */
  const pyPlain = _spkStripTones(py).replace(/\s+/g, "");
  const tLatin = _spkStripTones(t);

  if (tLatin.length >= 2 && pyPlain.includes(tLatin)) {
    if (tLatin.length / pyPlain.length >= 0.75) return true;
  }

  /* Lapis 3b: pinyin user lebih panjang dari kartu (edge case) */
  if (tLatin.length >= 2 && tLatin.includes(pyPlain)) return true;

  return false;
}

function _spkStripTones(s) {
  const MAP = {
    "\u0101": "a",
    "\u00e1": "a",
    "\u01ce": "a",
    "\u00e0": "a",
    "\u0113": "e",
    "\u00e9": "e",
    "\u011b": "e",
    "\u00e8": "e",
    "\u012b": "i",
    "\u00ed": "i",
    "\u01d0": "i",
    "\u00ec": "i",
    "\u014d": "o",
    "\u00f3": "o",
    "\u01d2": "o",
    "\u00f2": "o",
    "\u016b": "u",
    "\u00fa": "u",
    "\u01d4": "u",
    "\u00f9": "u",
    "\u01d6": "u",
    "\u01d8": "u",
    "\u01da": "u",
    "\u01dc": "u",
  };
  return s
    .toLowerCase()
    .split("")
    .map((c) => (MAP[c] !== undefined ? MAP[c] : c))
    .join("");
}

/* ════════════════════ UI HELPERS ════════════════════ */
function _spkSetMicUI(active) {
  const btn = document.getElementById("spk-btn-mic");
  const icon = document.getElementById("spk-mic-icon");
  const txt = document.getElementById("spk-mic-txt");
  if (!btn) return;
  if (active) {
    btn.classList.add("spk-tb-recording");
    if (icon) icon.innerHTML = '<span class="spk-dot-pulse"></span>';
    if (txt) txt.textContent = "Mendengarkan...";
  } else {
    btn.classList.remove("spk-tb-recording");
    if (icon) icon.textContent = "\uD83C\uDF99";
    if (txt) txt.textContent = "Coba Ucapkan";
  }
}

function _spkShowFb(type, msg) {
  const fb = document.getElementById("spk-feedback");
  if (!fb) return;
  if (_spkFbTimer) clearTimeout(_spkFbTimer);
  fb.className = "spk-fb spk-fb--" + type;
  const parts = msg.trim().split("\n");
  fb.innerHTML =
    `<span class="spk-fb-label">${parts[0]}</span>` +
    (parts[1] ? `<br><span class="spk-fb-hanzi">${parts[1]}</span>` : "");
  const duration =
    type === "ok"
      ? 2500
      : type === "warn"
        ? 4500
        : type === "err"
          ? 5000
          : 3000;
  _spkFbTimer = setTimeout(_spkHideFb, duration);
}

function _spkHideFb() {
  if (_spkFbTimer) clearTimeout(_spkFbTimer);
  const fb = document.getElementById("spk-feedback");
  if (fb) fb.className = "spk-fb spk-fb--hidden";
}
