/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   NADA.JS — Latihan Nada Mandarin
   Dipanggil dari halaman kosakata deck:
     startNadaLatihan(kosAllData, title)
   ============================================================ */

/* ── State ── */
let _nadaItems  = [];   // array soal hasil generate dari kosakata
let _nadaIdx    = 0;
let _nadaMode   = 0;    // 0=dengar, 1=lihat pinyin
let _nadaTotal  = 10;
let _nadaCorrect = 0;
let _nadaWrong   = 0;
let _nadaAnswered = false;
let _nadaTitle  = '';

/* ── Tone helpers ── */
const _NADATM = {
  'ā':1,'á':2,'ǎ':3,'à':4,
  'ē':1,'é':2,'ě':3,'è':4,
  'ī':1,'í':2,'ǐ':3,'ì':4,
  'ō':1,'ó':2,'ǒ':3,'ò':4,
  'ū':1,'ú':2,'ǔ':3,'ù':4,
  'ǖ':1,'ǘ':2,'ǚ':3,'ǜ':4,
};
const _NADATONED = {
  a:['ā','á','ǎ','à'],
  e:['ē','é','ě','è'],
  i:['ī','í','ǐ','ì'],
  o:['ō','ó','ǒ','ò'],
  u:['ū','ú','ǔ','ù'],
  ü:['ǖ','ǘ','ǚ','ǜ'],
};

function _nadaGetTone(py) {
  for (const c of py) if (_NADATM[c]) return _NADATM[c];
  return 0;
}

function _nadaStripTone(s) {
  return s.split('').map(c => {
    const map = {'ā':'a','á':'a','ǎ':'a','à':'a','ē':'e','é':'e','ě':'e','è':'e',
      'ī':'i','í':'i','ǐ':'i','ì':'i','ō':'o','ó':'o','ǒ':'o','ò':'o',
      'ū':'u','ú':'u','ǔ':'u','ù':'u','ǖ':'ü','ǘ':'ü','ǚ':'ü','ǜ':'ü'};
    return map[c] || c;
  }).join('');
}

function _nadaApplyTone(syl, n) {
  const idx = n - 1;
  const s = syl.toLowerCase();
  for (const v of ['a','e','o','ü','i','u']) {
    if (s.includes(v) && _NADATONED[v]) {
      return s.replace(v, _NADATONED[v][idx]);
    }
  }
  return syl;
}

/* Ambil suku kata pertama dari pinyin (misal "nǐ hǎo" → "nǐ") */
function _nadaFirstSyl(py) {
  return py.trim().split(/\s+/)[0];
}

/* ── Generate soal dari kosAllData ── */
function _nadaBuildPool(cards) {
  // Filter: hanya kata yang punya nada jelas (1-4) di suku kata pertama
  const valid = cards.filter(c => {
    if (!c.hanzi || !c.pinyin) return false;
    const t = _nadaGetTone(_nadaFirstSyl(c.pinyin));
    return t >= 1 && t <= 4;
  });

  if (!valid.length) return [];

  // Shuffle dan ambil max 10
  const shuffled = _nadaShuffle([...valid]);
  return shuffled.slice(0, Math.min(10, shuffled.length)).map(c => {
    const syl    = _nadaFirstSyl(c.pinyin);
    const tone   = _nadaGetTone(syl);
    const base   = _nadaStripTone(syl);
    return {
      hz:       c.hanzi,
      py:       c.pinyin,
      arti:     c.arti || '',
      syl,
      tone,
      base,
      variants: [1,2,3,4].map(n => _nadaApplyTone(base, n)),
    };
  });
}

function _nadaShuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ── Entry Point ── */
function startNadaLatihan(cards, title) {
  _nadaItems   = _nadaBuildPool(cards);
  _nadaTitle   = title || 'Latihan Nada';
  _nadaTotal   = _nadaItems.length;
  _nadaIdx     = 0;
  _nadaCorrect = 0;
  _nadaWrong   = 0;
  _nadaMode    = 0;

  if (!_nadaTotal) {
    showToast('Tidak ada kata dengan nada untuk dilatih.', 'warn');
    return;
  }

  _nadaRenderScreen();
}

/* ── Render screen ── */
function _nadaRenderScreen() {
  let scr = document.getElementById('nada-screen');
  if (!scr) {
    scr = document.createElement('div');
    scr.id = 'nada-screen';
    document.body.appendChild(scr);
    history.pushState({ nadaScreen: true }, '');
    window.addEventListener('popstate', _nadaOnPopState);
  }

  _nadaAnswered = false;
  const q   = _nadaItems[_nadaIdx];
  const pct = ((_nadaIdx + 1) / _nadaTotal * 100).toFixed(1);

  scr.innerHTML = `
    <div class="nada-hd">
      <div>
        <div class="nada-hd-title">Latihan Nada</div>
        <div class="nada-hd-sub">${_nadaTitle}</div>
      </div>
      <div class="nada-counter">
        <div class="nada-counter-num">${_nadaIdx + 1}</div>
        <div class="nada-counter-denom">dari ${_nadaTotal}</div>
      </div>
    </div>

    <div class="nada-prog">
      <div class="nada-prog-fill" style="width:${pct}%"></div>
    </div>

    <div class="nada-mode-tabs">
      <button class="nada-tab${_nadaMode===0?' active':''}" onclick="_nadaSwitchMode(0)">🔊 Dengar</button>
      <button class="nada-tab${_nadaMode===1?' active':''}" onclick="_nadaSwitchMode(1)">👁 Lihat Pinyin</button>
    </div>

    <div class="nada-body">
      <div class="nada-instr" id="nada-instr">
        ${_nadaMode===0 ? 'Dengarkan, lalu pilih nada yang benar' : 'Pinyin tanpa nada — pilih nada yang benar'}
      </div>

      <div class="nada-card" id="nada-card">
        <div class="nada-hz" id="nada-hz">${_nadaMode===0 ? '？' : q.hz}</div>
        ${_nadaMode===0
          ? `<button class="nada-play-btn" id="nada-play" onclick="_nadaPlay()">🔊</button>`
          : `<div class="nada-py-stripped" id="nada-py-stripped">${_nadaStripTone(q.syl)}</div>`
        }
        <div class="nada-py-reveal" id="nada-py-reveal"></div>
        <div class="nada-arti-reveal" id="nada-arti-reveal"></div>

        <div class="nada-variants" id="nada-variants"></div>
      </div>

      <div class="nada-legend">
        <div class="nada-legend-item"><span class="nada-dot t1"></span>Nada 1 — datar</div>
        <div class="nada-legend-item"><span class="nada-dot t2"></span>Nada 2 — naik</div>
        <div class="nada-legend-item"><span class="nada-dot t3"></span>Nada 3 — turun-naik</div>
        <div class="nada-legend-item"><span class="nada-dot t4"></span>Nada 4 — turun</div>
      </div>

      <div class="nada-choices" id="nada-choices">
        ${[1,2,3,4].map(n => `
          <button class="nada-choice t${n}" id="nada-c${n}" onclick="_nadaAnswer(${n})">
            <span class="nada-choice-num">NADA ${n}</span>
            <span class="nada-choice-mark">${_nadaApplyTone(q.base, n)}</span>
            <span class="nada-choice-desc">${['datar tinggi','naik','turun-naik','turun tajam'][n-1]}</span>
          </button>
        `).join('')}
      </div>

      <div class="nada-feedback" id="nada-feedback"></div>
    </div>

    <div class="nada-nav">
      <button class="nada-next-btn" id="nada-next" onclick="_nadaNext()">Lanjut →</button>
    </div>
  `;

  // Auto-play di mode dengar
  if (_nadaMode === 0) {
    setTimeout(() => _nadaPlay(), 400);
  }
}

/* ── Switch mode ── */
function _nadaSwitchMode(m) {
  _nadaMode    = m;
  _nadaIdx     = 0;
  _nadaCorrect = 0;
  _nadaWrong   = 0;
  _nadaItems   = _nadaBuildPool(_nadaItems.map(i => ({
    hanzi: i.hz, pinyin: i.py, arti: i.arti
  })));
  _nadaRenderScreen();
}

/* ── Play audio ── */
function _nadaPlay() {
  const q = _nadaItems[_nadaIdx];
  if (!q || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(q.hz);
  u.lang = 'zh-CN';
  u.rate = 0.75;
  const v = speechSynthesis.getVoices().find(x => x.lang.startsWith('zh'));
  if (v) u.voice = v;
  const btn = document.getElementById('nada-play');
  if (btn) { btn.classList.add('playing'); btn.textContent = '🔊'; }
  u.onend = u.onerror = () => {
    if (btn) btn.classList.remove('playing');
  };
  speechSynthesis.speak(u);
}

/* ── Answer ── */
function _nadaAnswer(selected) {
  if (_nadaAnswered) return;
  _nadaAnswered = true;

  const q = _nadaItems[_nadaIdx];
  const correct = selected === q.tone;

  if (correct) _nadaCorrect++; else _nadaWrong++;

  // Warnai pilihan
  for (let n = 1; n <= 4; n++) {
    const btn = document.getElementById('nada-c' + n);
    if (!btn) continue;
    btn.disabled = true;
    if (n === q.tone) btn.classList.add('correct-ans');
    else if (n === selected && !correct) btn.classList.add('wrong-ans');
  }

  // Reveal card
  const card = document.getElementById('nada-card');
  if (card) card.classList.add(correct ? 'correct' : 'wrong');

  const hzEl = document.getElementById('nada-hz');
  if (hzEl) hzEl.textContent = q.hz;

  const pyEl = document.getElementById('nada-py-reveal');
  if (pyEl) { pyEl.textContent = q.py; pyEl.classList.add('show'); }

  const artiEl = document.getElementById('nada-arti-reveal');
  if (artiEl) { artiEl.textContent = '🇮🇩 ' + q.arti; artiEl.classList.add('show'); }

  // Tampilkan semua varian nada
  const varEl = document.getElementById('nada-variants');
  if (varEl) {
    varEl.innerHTML = q.variants.map((v, i) =>
      `<span class="nada-var t${i+1}">${v}</span>`
    ).join('');
    varEl.classList.add('show');
  }

  // Feedback
  const fb = document.getElementById('nada-feedback');
  if (fb) {
    fb.textContent = correct
      ? `✓ Benar! ${q.hz} = ${q.py} — ${q.arti}`
      : `✗ Salah. Yang benar nada ${q.tone}: ${q.py}`;
    fb.className = 'nada-feedback show ' + (correct ? 'ok' : 'err');
  }

  // Tampilkan tombol lanjut
  const next = document.getElementById('nada-next');
  if (next) next.classList.add('show');
}

/* ── Next ── */
function _nadaNext() {
  _nadaIdx++;
  if (_nadaIdx >= _nadaTotal) {
    _nadaShowDone();
    return;
  }
  _nadaRenderScreen();
}

/* ── Done Screen ── */
function _nadaShowDone() {
  const pct = Math.round(_nadaCorrect / _nadaTotal * 100);
  const emoji = pct >= 80 ? '🎉' : pct >= 60 ? '💪' : '📚';
  const title = pct >= 80 ? 'Hebat!' : pct >= 60 ? 'Lumayan!' : 'Terus Berlatih!';

  const scr = document.getElementById('nada-screen');
  if (!scr) return;
  scr.innerHTML = `
    <div class="nada-hd">
      <div>
        <div class="nada-hd-title">Latihan Nada</div>
        <div class="nada-hd-sub">${_nadaTitle}</div>
      </div>
    </div>
    <div class="nada-prog"><div class="nada-prog-fill" style="width:100%"></div></div>
    <div style="flex:1;display:flex;align-items:center;justify-content:center;padding:20px;">
      <div class="nada-done-card">
        <div class="nada-done-emoji">${emoji}</div>
        <div class="nada-done-title">${title}</div>
        <div class="nada-done-sub">${_nadaCorrect} dari ${_nadaTotal} soal benar</div>
        <div class="fc-done-chips">
          <div class="fc-done-chip fc-done-chip--hafal">
            <span class="fc-done-chip-num">${_nadaCorrect}</span>
            <span class="fc-done-chip-lbl">Benar</span>
          </div>
          <div class="fc-done-chip fc-done-chip--lupa">
            <span class="fc-done-chip-num">${_nadaWrong}</span>
            <span class="fc-done-chip-lbl">Salah</span>
          </div>
          <div class="fc-done-chip fc-done-chip--pct">
            <span class="fc-done-chip-num">${pct}%</span>
            <span class="fc-done-chip-lbl">Skor</span>
          </div>
        </div>
        <div class="fc-done-divider"></div>
        <div class="fc-done-actions">
          <button class="fc-done-btn" onclick="_nadaRestart()">🔀 Ulangi</button>
          <button class="fc-done-btn" onclick="_nadaClose()">Kembali</button>
        </div>
      </div>
    </div>
  `;

  if (typeof showXPToast === 'function') showXPToast(10, 'Latihan Nada');
}

/* ── Restart ── */
function _nadaRestart() {
  _nadaIdx     = 0;
  _nadaCorrect = 0;
  _nadaWrong   = 0;
  _nadaItems   = _nadaBuildPool(_nadaItems.map(i => ({
    hanzi: i.hz, pinyin: i.py, arti: i.arti
  })));
  _nadaRenderScreen();
}

/* ── Close ── */
function _nadaOnPopState() {
  window.removeEventListener('popstate', _nadaOnPopState);
  _nadaClose(true);
}

function _nadaClose(fromPopState = false) {
  window.removeEventListener('popstate', _nadaOnPopState);
  if (!fromPopState) history.back();
  speechSynthesis.cancel();
  const scr = document.getElementById('nada-screen');
  if (scr) scr.remove();
}
