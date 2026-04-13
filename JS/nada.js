/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   NADA.JS — Latihan Nada Mandarin
   ============================================================ */

/* ── State ── */
let _nadaItems = [];
let _nadaIdx = 0;
let _nadaTotal = 10;
let _nadaCorrect = 0;
let _nadaWrong = 0;
let _nadaAnswered = false;
let _nadaTitle = "";

/* Cache history nada dari Supabase: Map<hanzi, { correct, wrong }> */
let _nadaHistoryCache = new Map();

/* ── Tone helpers ── */
const _NADATM = {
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
const _NADATONED = {
  a: ["ā", "á", "ǎ", "à"],
  e: ["ē", "é", "ě", "è"],
  i: ["ī", "í", "ǐ", "ì"],
  o: ["ō", "ó", "ǒ", "ò"],
  u: ["ū", "ú", "ǔ", "ù"],
  ü: ["ǖ", "ǘ", "ǚ", "ǜ"],
};

function _nadaGetTone(py) {
  for (const c of py) if (_NADATM[c]) return _NADATM[c];
  return 0;
}

function _nadaStripTone(s) {
  return s
    .split("")
    .map((c) => {
      const map = {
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
        ǖ: "ü",
        ǘ: "ü",
        ǚ: "ü",
        ǜ: "ü",
      };
      return map[c] || c;
    })
    .join("");
}

function _nadaApplyTone(syl, n) {
  const idx = n - 1;
  const s = syl.toLowerCase();
  for (const v of ["a", "e", "o", "ü", "i", "u"]) {
    if (s.includes(v) && _NADATONED[v]) {
      return s.replace(v, _NADATONED[v][idx]);
    }
  }
  return syl;
}

/* ── Ambil suku kata pertama pinyin (support spasi & sambung) ──
   Contoh: "zàijiàn" → "zài", "nǐ hǎo" → "nǐ"              */
function _nadaFirstSyl(py) {
  const trimmed = py.trim();
  // Kalau ada spasi, split langsung
  if (/\s/.test(trimmed)) return trimmed.split(/\s+/)[0];
  // Tanpa spasi: cari batas suku kata pertama dengan pola pinyin
  // Suku kata = (konsonan awal opsional) + vokal(+) + (konsonan akhir opsional)
  // Vokal pinyin termasuk yang bertanda nada
  const TONED = "āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ";
  const VOWELS = "aeiouüāáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ";
  const INITIALS = [
    "zh",
    "ch",
    "sh",
    "b",
    "p",
    "m",
    "f",
    "d",
    "t",
    "n",
    "l",
    "g",
    "k",
    "h",
    "j",
    "q",
    "x",
    "r",
    "z",
    "c",
    "s",
    "y",
    "w",
  ];
  let i = 0;
  // Coba cocokkan konsonan awal (initial)
  for (const ini of INITIALS) {
    if (trimmed.toLowerCase().startsWith(ini)) {
      i = ini.length;
      break;
    }
  }
  // Lanjut selama masih vokal atau karakter bertanda nada
  let hasVowel = false;
  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (VOWELS.includes(ch)) {
      hasVowel = true;
      i++;
    } else if (hasVowel) break;
    else break;
  }
  // Konsonan akhir suku kata: n, ng, r (tapi 'ng' tidak split 'ng' dari 'n')
  if (hasVowel && i < trimmed.length) {
    const rest = trimmed.slice(i).toLowerCase();
    if (rest.startsWith("ng")) i += 2;
    else if (rest[0] === "n" && !VOWELS.includes(rest[1] || "")) i += 1;
    else if (rest[0] === "r" && !VOWELS.includes(rest[1] || "")) i += 1;
  }
  return i > 0 ? trimmed.slice(0, i) : trimmed.split(/\s+/)[0];
}

/* ── Render pinyin dengan warna per suku kata sesuai nadanya ── */
function _nadaColorPy(py) {
  return py
    .trim()
    .split(/\s+/)
    .map((syl) => {
      const t = _nadaGetTone(syl);
      if (t >= 1 && t <= 4) return `<span class="t${t}">${syl}</span>`;
      return `<span class="t0">${syl}</span>`;
    })
    .join(" ");
}

/* ── Generate soal ── */
function _nadaBuildPool(cards) {
  const valid = cards.filter((c) => {
    if (!c.hanzi || !c.pinyin) return false;
    const t = _nadaGetTone(_nadaFirstSyl(c.pinyin));
    return t >= 1 && t <= 4;
  });
  if (!valid.length) return [];

  /* ── Adaptive weighting berdasarkan history ──
     Error rate tinggi → weight tinggi → lebih sering muncul.
     Kata baru (belum ada history) → weight 1 (normal).
     Rumus weight: 1 + (wrong / max(1, correct+wrong)) × 3
     Artinya: error rate 100% → weight 4, error rate 0% → weight 1 */
  const weighted = [];
  for (const c of valid) {
    const h = _nadaHistoryCache.get(c.hanzi);
    let weight = 1;
    if (h) {
      const total = h.correct + h.wrong;
      const errorRate = total > 0 ? h.wrong / total : 0;
      weight = Math.round(1 + errorRate * 3);
    }
    for (let w = 0; w < weight; w++) weighted.push(c);
  }

  const shuffled = _nadaShuffle(weighted);

  /* Deduplikasi — ambil 10 unik */
  const seen = new Set();
  const picked = [];
  for (const c of shuffled) {
    if (seen.has(c.hanzi)) continue;
    seen.add(c.hanzi);
    picked.push(c);
    if (picked.length >= 10) break;
  }

  return picked.map((c) => {
    const syl = _nadaFirstSyl(c.pinyin);
    const tone = _nadaGetTone(syl);
    const base = _nadaStripTone(syl);
    const rest = c.pinyin.slice(syl.length);
    return {
      hz: c.hanzi,
      py: c.pinyin,
      arti: c.arti || "",
      syl,
      tone,
      base,
      variants: [1, 2, 3, 4].map((n) => _nadaApplyTone(base, n) + rest),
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

/* ── Load history dari Supabase ── */
async function _nadaLoadHistory(hanziList) {
  if (!currentUser || !hanziList.length) return;
  try {
    const { data, error } = await supa
      .from("user_scores")
      .select("key, meta")
      .eq("user_id", currentUser.id)
      .eq("type", "nada_history")
      .in("key", hanziList);
    if (error || !data) return;
    _nadaHistoryCache = new Map(
      data.map((r) => [
        r.key,
        { correct: r.meta?.correct ?? 0, wrong: r.meta?.wrong ?? 0 },
      ]),
    );
  } catch (e) {
    console.error("_nadaLoadHistory:", e);
  }
}

/* ── Simpan hasil jawaban ke Supabase (upsert) ── */
async function _nadaSaveHistory(hanzi, isCorrect) {
  if (!currentUser || !hanzi) return;
  const prev = _nadaHistoryCache.get(hanzi) ?? { correct: 0, wrong: 0 };
  const next = {
    correct: prev.correct + (isCorrect ? 1 : 0),
    wrong: prev.wrong + (isCorrect ? 0 : 1),
  };
  _nadaHistoryCache.set(hanzi, next);
  try {
    await supa.from("user_scores").upsert(
      {
        user_id: currentUser.id,
        type: "nada_history",
        key: hanzi,
        score: 0,
        meta: next,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,type,key" },
    );
  } catch (e) {
    console.error("_nadaSaveHistory:", e);
  }
}

/* ── Entry Point ── */
async function startNadaLatihan(cards, title) {
  _nadaTitle = title || "Latihan Nada";
  _nadaIdx = 0;
  _nadaCorrect = 0;
  _nadaWrong = 0;

  /* Load history dulu sebelum build pool agar weighting akurat */
  const hanziList = cards.map((c) => c.hanzi).filter(Boolean);
  await _nadaLoadHistory(hanziList);

  _nadaItems = _nadaBuildPool(cards);
  _nadaTotal = _nadaItems.length;

  if (!_nadaTotal) {
    showToast("Tidak ada kata dengan nada untuk dilatih.", "warn");
    return;
  }
  _nadaRenderScreen();
}

/* ── Render screen ── */
function _nadaRenderScreen() {
  let scr = document.getElementById("nada-screen");
  if (!scr) {
    scr = document.createElement("div");
    scr.id = "nada-screen";
    document.body.appendChild(scr);
    history.pushState({ nadaScreen: true }, "");
    window.addEventListener("popstate", _nadaOnPopState);
  }

  _nadaAnswered = false;
  const q = _nadaItems[_nadaIdx];
  const pct = (((_nadaIdx + 1) / _nadaTotal) * 100).toFixed(1);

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

    <div class="nada-body">
      <div class="nada-instr">Dengarkan, lalu pilih nada yang benar</div>

      <div class="nada-card" id="nada-card" onclick="_nadaPlay()" role="button" tabindex="0">
        <div class="nada-tts-icon">🔊</div>
        <div class="nada-hz placeholder" id="nada-hz">?</div>
        <div class="nada-py-reveal" id="nada-py-reveal"></div>
        <div class="nada-arti-reveal" id="nada-arti-reveal"></div>
      </div>

      <div class="nada-legend">
        <div class="nada-legend-item"><span class="nada-dot t1"></span>Nada 1 — datar</div>
        <div class="nada-legend-item"><span class="nada-dot t2"></span>Nada 2 — naik</div>
        <div class="nada-legend-item"><span class="nada-dot t3"></span>Nada 3 — turun-naik</div>
        <div class="nada-legend-item"><span class="nada-dot t4"></span>Nada 4 — turun</div>
      </div>

      <div class="nada-choices" id="nada-choices">
        ${[1, 2, 3, 4]
          .map(
            (n) => `
          <button class="nada-choice t${n}" id="nada-c${n}" onclick="_nadaAnswer(${n})">
            <span class="nada-choice-num">NADA ${n}</span>
            <span class="nada-choice-mark">${_nadaColorPy(q.variants[n - 1])}</span>
            <span class="nada-choice-desc">${["datar tinggi", "naik", "turun-naik", "turun tajam"][n - 1]}</span>
          </button>
        `,
          )
          .join("")}
      </div>

      <div class="nada-feedback" id="nada-feedback"></div>
    </div>

    <div class="nada-nav">
      <button class="nada-next-btn" id="nada-next" onclick="_nadaNext()" disabled>Lanjut →</button>
    </div>
  `;

  setTimeout(() => _nadaPlay(), 400);
}

/* ── Play TTS ── */
function _nadaPlay() {
  const q = _nadaItems[_nadaIdx];
  if (!q || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(q.hz);
  u.lang = "zh-CN";
  u.rate = 0.75;
  const v = speechSynthesis.getVoices().find((x) => x.lang.startsWith("zh"));
  if (v) u.voice = v;
  speechSynthesis.speak(u);
}

/* ── Answer ── */
function _nadaAnswer(selected) {
  if (_nadaAnswered) return;
  _nadaAnswered = true;

  const q = _nadaItems[_nadaIdx];
  const correct = selected === q.tone;

  if (correct) _nadaCorrect++;
  else _nadaWrong++;

  /* Simpan hasil ke Supabase untuk adaptive weighting sesi berikutnya */
  _nadaSaveHistory(q.hz, correct);

  for (let n = 1; n <= 4; n++) {
    const btn = document.getElementById("nada-c" + n);
    if (!btn) continue;
    btn.disabled = true;
    if (n === q.tone) btn.classList.add("correct-ans");
    else if (n === selected && !correct) btn.classList.add("wrong-ans");
  }

  const card = document.getElementById("nada-card");
  if (card) card.classList.add(correct ? "correct" : "wrong");

  const hzEl = document.getElementById("nada-hz");
  if (hzEl) {
    hzEl.textContent = q.hz;
    hzEl.classList.remove("placeholder");
  }

  const pyEl = document.getElementById("nada-py-reveal");
  if (pyEl) {
    pyEl.innerHTML = _nadaColorPy(q.py);
    pyEl.classList.add("show");
  }

  const artiEl = document.getElementById("nada-arti-reveal");
  if (artiEl) {
    artiEl.textContent = "🇮🇩 " + q.arti;
    artiEl.classList.add("show");
  }

  const fb = document.getElementById("nada-feedback");
  if (fb) {
    const pyColored = _nadaColorPy(q.py);
    fb.innerHTML = correct
      ? `✓ Benar! ${q.hz} = ${pyColored} — ${q.arti}`
      : `✗ Salah. Yang benar nada ${q.tone}: ${pyColored}`;
    fb.className = "nada-feedback show " + (correct ? "ok" : "err");
  }

  const next = document.getElementById("nada-next");
  if (next) next.disabled = false;
}
const stripped1 =
  _nadaStripTone(
    firstSyl,
  ).toLowerCase(); /* ── Rule 1: Nada 3 + Nada 3 → nada 2 ── */

if (t1 === 3 && t2 === 3) {
  const spoken = _nadaApplyTone(_nadaStripTone(firstSyl), 2);

  return `💡 Dalam percakapan, <b>${firstSyl}</b> diucapkan nada 2 → <b>${spoken}</b> karena diikuti <b>${secondSyl}</b> (nada 3). Ini disebut <i>tone sandhi</i> (变调 biàndiào).`;
} /* ── Rule 2: 不 + nada 4 → 不 jadi nada 2 ── */

if (stripped1 === "bu" && t1 === 4 && t2 === 4) {
  return `💡 Dalam percakapan, <b>bù</b> diucapkan nada 2 → <b>bú</b> karena diikuti <b>${secondSyl}</b> (nada 4). Ini disebut <i>tone sandhi</i> (变调 biàndiào).`;
} /* ── Rule 3: 一 berubah sesuai nada berikutnya ── */

if (stripped1 === "yi" && t1 === 1) {
  if (t2 === 4) {
    return `💡 Dalam percakapan, <b>yī</b> diucapkan nada 2 → <b>yí</b> karena diikuti <b>${secondSyl}</b> (nada 4). Ini disebut <i>tone sandhi</i> (变调 biàndiào).`;
  }

  if (t2 >= 1 && t2 <= 3) {
    return `💡 Dalam percakapan, <b>yī</b> diucapkan nada 4 → <b>yì</b> karena diikuti <b>${secondSyl}</b> (nada ${t2}). Ini disebut <i>tone sandhi</i> (变调 biàndiào).`;
  }
}

return null;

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
  const pct = Math.round((_nadaCorrect / _nadaTotal) * 100);
  const emoji = pct >= 80 ? "🎉" : pct >= 60 ? "💪" : "📚";
  const title =
    pct >= 80 ? "Hebat!" : pct >= 60 ? "Lumayan!" : "Terus Berlatih!";

  const scr = document.getElementById("nada-screen");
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

  if (typeof showXPToast === "function") showXPToast(10, "Latihan Nada");
}

/* ── Restart ── */
function _nadaRestart() {
  _nadaIdx = 0;
  _nadaCorrect = 0;
  _nadaWrong = 0;
  _nadaItems = _nadaBuildPool(
    _nadaItems.map((i) => ({
      hanzi: i.hz,
      pinyin: i.py,
      arti: i.arti,
    })),
  );
  _nadaRenderScreen();
}

/* ── Close ── */
function _nadaOnPopState() {
  window.removeEventListener("popstate", _nadaOnPopState);
  _nadaClose(true);
}

function _nadaClose(fromPopState = false) {
  window.removeEventListener("popstate", _nadaOnPopState);
  if (!fromPopState) history.back();
  speechSynthesis.cancel();
  const scr = document.getElementById("nada-screen");
  if (scr) scr.remove();
}
