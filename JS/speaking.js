/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   SPEAKING.JS — Dengarkan & Coba Ucapkan di Flashcard Screen
   Toolbar HTML sudah ada di index.html (#spk-toolbar).
   File ini hanya mengurus:
     - _spkListen()      → TTS hanzi kartu aktif
     - _spkToggleRec()   → Web Speech Recognition + feedback
     - Reset state saat kartu berganti (patch renderFCCard)
     - Inject CSS sekali saat load
   ============================================================ */

const SR_API        = window.SpeechRecognition || window.webkitSpeechRecognition;
const SPK_SUPPORTED = !!SR_API;

let _spkRecog   = null;
let _spkIsRec   = false;
let _spkFbTimer = null;

/* ── Init: tandai tombol mic jika tidak support ── */
document.addEventListener('DOMContentLoaded', () => {
  if (!SPK_SUPPORTED) {
    const btn = document.getElementById('spk-btn-mic');
    if (btn) {
      btn.classList.add('spk-tb-disabled');
      btn.title = 'Browser tidak mendukung. Gunakan Chrome atau Edge.';
    }
  }
});

/* ── Patch renderFCCard: reset speaking state tiap ganti kartu ── */
(function _patchRenderFCCard() {
  function _tryPatch() {
    if (typeof renderFCCard !== 'function') return false;
    const _orig = renderFCCard;
    window.renderFCCard = function (...args) {
      _spkReset();
      _orig.apply(this, args);
    };
    return true;
  }
  if (!_tryPatch()) {
    document.addEventListener('DOMContentLoaded', _tryPatch);
  }
})();

function _spkReset() {
  _spkStopRec(true);
  _spkHideFb();
}

/* ════════════════════ DENGARKAN ════════════════════ */
function _spkListen() {
  if (typeof fcCards === 'undefined' || !fcCards.length) return;
  const card = fcCards[fcIdx];
  if (!card?.hz) return;

  if (typeof speakMandarin === 'function') {
    speakMandarin(card.hz, 0.75);
  } else {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(card.hz);
    u.lang = 'zh-CN'; u.rate = 0.75;
    const v = speechSynthesis.getVoices().find(x => x.lang.startsWith('zh'));
    if (v) u.voice = v;
    speechSynthesis.speak(u);
  }

  const btn = document.getElementById('spk-btn-listen');
  if (btn) {
    btn.classList.add('spk-tb-flash');
    setTimeout(() => btn.classList.remove('spk-tb-flash'), 500);
  }
}

/* ════════════════════ COBA UCAPKAN ════════════════════ */
function _spkToggleRec() {
  if (!SPK_SUPPORTED) {
    _spkShowFb('err', 'Browser tidak mendukung. Gunakan Chrome atau Edge.');
    return;
  }
  _spkIsRec ? _spkStopRec() : _spkStartRec();
}

function _spkStartRec() {
  _spkIsRec = true;
  _spkSetMicUI(true);
  _spkHideFb();

  _spkRecog = new SR_API();
  _spkRecog.lang            = 'zh-CN';
  _spkRecog.interimResults  = true;
  _spkRecog.maxAlternatives = 3;

  _spkRecog.onresult = (e) => {
    const transcript = e.results[0][0].transcript.trim();
    const isFinal    = e.results[0].isFinal;

    if (!isFinal) {
      _spkShowFb('interim', '"' + transcript + '" ...');
      return;
    }

    const card    = fcCards[fcIdx];
    const matched = _spkMatch(transcript, card);
    matched
      ? _spkShowFb('ok',   '✓ Bagus! Terdeteksi: "' + transcript + '"')
      : _spkShowFb('warn', 'Kurang tepat: "' + transcript + '" — coba lagi');
  };

  _spkRecog.onerror = (e) => {
    const msg =
      e.error === 'not-allowed' ? 'Izinkan akses mikrofon di browser.' :
      e.error === 'no-speech'   ? 'Tidak ada suara, coba lagi.' :
                                  'Error: ' + e.error;
    _spkShowFb('err', msg);
    _spkStopRec(true);
  };

  _spkRecog.onend = () => _spkStopRec(true);
  _spkRecog.start();
}

function _spkStopRec(silent) {
  _spkIsRec = false;
  if (_spkRecog) { try { _spkRecog.stop(); } catch (_) {} _spkRecog = null; }
  _spkSetMicUI(false);
}

/* ════════════════════ PENCOCOKAN ════════════════════ */
function _spkMatch(transcript, card) {
  if (!card) return false;
  const t = transcript.toLowerCase().replace(/\s+/g, '');
  if (t === card.hz || card.hz.includes(transcript)) return true;
  const pyPlain = _spkStripTones(card.py).replace(/\s+/g, '');
  const tLatin  = _spkStripTones(t);
  if (pyPlain.includes(tLatin) || tLatin.includes(pyPlain)) return true;
  return false;
}

function _spkStripTones(s) {
  const MAP = {
    '\u0101':'a','\u00e1':'a','\u01ce':'a','\u00e0':'a',
    '\u0113':'e','\u00e9':'e','\u011b':'e','\u00e8':'e',
    '\u012b':'i','\u00ed':'i','\u01d0':'i','\u00ec':'i',
    '\u014d':'o','\u00f3':'o','\u01d2':'o','\u00f2':'o',
    '\u016b':'u','\u00fa':'u','\u01d4':'u','\u00f9':'u',
    '\u01d6':'u','\u01d8':'u','\u01da':'u','\u01dc':'u',
  };
  return s.toLowerCase().split('').map(c => MAP[c] !== undefined ? MAP[c] : c).join('');
}

/* ════════════════════ UI HELPERS ════════════════════ */
function _spkSetMicUI(active) {
  const btn  = document.getElementById('spk-btn-mic');
  const icon = document.getElementById('spk-mic-icon');
  const txt  = document.getElementById('spk-mic-txt');
  if (!btn) return;
  if (active) {
    btn.classList.add('spk-tb-recording');
    if (icon) icon.innerHTML = '<span class="spk-dot-pulse"></span>';
    if (txt)  txt.textContent = 'Mendengarkan...';
  } else {
    btn.classList.remove('spk-tb-recording');
    if (icon) icon.textContent = '\uD83C\uDF99';
    if (txt)  txt.textContent  = 'Coba Ucapkan';
  }
}

function _spkShowFb(type, msg) {
  const fb = document.getElementById('spk-feedback');
  if (!fb) return;
  fb.className   = 'spk-fb spk-fb--' + type;
  fb.textContent = msg;
  if (_spkFbTimer) clearTimeout(_spkFbTimer);
  if (type !== 'interim') _spkFbTimer = setTimeout(_spkHideFb, 3500);
}

function _spkHideFb() {
  const fb = document.getElementById('spk-feedback');
  if (fb) fb.className = 'spk-fb spk-fb--hidden';
}

/* ════════════════════ CSS ════════════════════ */
(function() {
  if (document.getElementById('spk-styles')) return;
  const s = document.createElement('style');
  s.id = 'spk-styles';
  s.textContent = [
    '#spk-toolbar{display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:14px;padding:0 16px 4px}',
    '.spk-tb-btn{display:inline-flex;align-items:center;gap:7px;padding:9px 22px;border-radius:50px;border:1px solid var(--bdr,rgba(255,255,255,.12));background:var(--sur,rgba(255,255,255,.05));color:var(--txt,#e8e8e8);font-family:var(--font,"Poppins",sans-serif);font-size:13px;font-weight:500;cursor:pointer;transition:background .15s,border-color .15s,transform .1s;-webkit-tap-highlight-color:transparent;user-select:none}',
    '.spk-tb-btn:hover{background:var(--sur2,rgba(255,255,255,.09));border-color:var(--bdr2,rgba(255,255,255,.22))}',
    '.spk-tb-btn:active{transform:scale(.95)}',
    '.spk-tb-icon{font-size:15px;line-height:1}',
    '.spk-tb-btn.spk-tb-flash{background:rgba(232,201,109,.14);border-color:rgba(232,201,109,.4)}',
    '.spk-tb-btn.spk-tb-recording{background:rgba(248,113,113,.12);border-color:rgba(248,113,113,.38);color:#fca5a5}',
    '.spk-tb-btn.spk-tb-disabled{opacity:.38;cursor:not-allowed;pointer-events:none}',
    '.spk-dot-pulse{display:inline-block;width:8px;height:8px;border-radius:50%;background:#f87171;animation:spkPulse .7s ease-in-out infinite alternate}',
    '@keyframes spkPulse{from{opacity:.4;transform:scale(.7)}to{opacity:1;transform:scale(1.2)}}',
    '.spk-fb{width:100%;text-align:center;font-size:12px;padding:7px 14px;border-radius:10px;transition:opacity .2s;line-height:1.4}',
    '.spk-fb--hidden{opacity:0;pointer-events:none;height:0;padding:0;margin:0}',
    '.spk-fb--interim{opacity:.6;color:var(--dim2,#888);background:transparent;border:none}',
    '.spk-fb--ok{background:rgba(74,222,128,.12);color:#86efac;border:1px solid rgba(74,222,128,.25)}',
    '.spk-fb--warn{background:rgba(232,201,109,.12);color:var(--gold,#e8c96d);border:1px solid rgba(232,201,109,.25)}',
    '.spk-fb--err{background:rgba(248,113,113,.12);color:#fca5a5;border:1px solid rgba(248,113,113,.25)}',
  ].join('');
  document.head.appendChild(s);
})();
