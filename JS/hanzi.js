/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   HANZI.JS — Baca Kalimat Hanzi Engine
   v9 — localStorage read progress counter (tidak masuk dashboard)
   ============================================================ */
let _hanziSaved = false;
let currentHanziData = null;
let currentHanziKey = null;
let hState = [];

/* Set untuk lacak sesi yang sudah selesai di sesi aktif — deklarasi lokal
   agar tidak bergantung variabel global yang belum tentu ada */
const hanziDoneSessions = new Set();

const _hanziCache = {};

/* ── Counter tap kartu (in-memory, per sesi) ── */
let _hanziTapCount = 0;

/* ── Set index kartu yang sudah 2x tap (persist di localStorage) ── */
let _hanziReadDone = new Set();

/* ── LocalStorage helpers untuk read progress (tidak masuk dashboard) ── */
function _getHanziReadProgress(key) {
  try {
    const raw = localStorage.getItem("hanzi_read_progress");
    const data = raw ? JSON.parse(raw) : {};
    return new Set(data[key] || []);
  } catch {
    return new Set();
  }
}

function _setHanziReadProgress(key, indexSet) {
  try {
    const raw = localStorage.getItem("hanzi_read_progress");
    const data = raw ? JSON.parse(raw) : {};
    data[key] = [...indexSet];
    localStorage.setItem("hanzi_read_progress", JSON.stringify(data));
  } catch {}
}

function _clearHanziReadProgress(key) {
  try {
    const raw = localStorage.getItem("hanzi_read_progress");
    const data = raw ? JSON.parse(raw) : {};
    delete data[key];
    localStorage.setItem("hanzi_read_progress", JSON.stringify(data));
  } catch {}
}

function _hanziUpdateTapCounter() {
  const total = currentHanziData
    ? currentHanziData.sections.reduce((acc, sec) => acc + sec.items.length, 0)
    : 0;

  const count = _hanziReadDone.size;

  /* h-done / h-left — badge di header */
  const doneEl = document.getElementById("h-done");
  const leftEl = document.getElementById("h-left");
  if (doneEl) doneEl.textContent = count;
  if (leftEl) leftEl.textContent = total;

  /* h-prog-txt — teks di bawah grid */
  const txtEl = document.getElementById("h-prog-txt");
  if (txtEl) {
    txtEl.textContent =
      count >= total && total > 0
        ? `✓ Semua ${total} kartu selesai dibaca!`
        : `${count} dari ${total} selesai`;
    txtEl.classList.toggle("complete", count >= total && total > 0);
  }

  /* h-prog — progress bar fill */
  const fillEl = document.getElementById("h-prog");
  if (fillEl && total > 0) fillEl.style.width = (count / total) * 100 + "%";
}

/* ── Load Hanzi from Supabase ── */
async function loadHanziFromDB(key) {
  if (_hanziCache[key]) return _hanziCache[key];

  const [metaRes, itemsRes] = await Promise.all([
    supa
      .from("hanzi_sets")
      .select("title, sub, description")
      .eq("key", key)
      .single(),
    supa
      .from("hanzi_items")
      .select("section_label, section_tag, hanzi, pinyin, arti")
      .eq("hanzi_key", key)
      .order("sort_order"),
  ]);

  if (itemsRes.error)
    throw new Error("Gagal load hanzi " + key + ": " + itemsRes.error.message);
  if (!itemsRes.data || itemsRes.data.length === 0)
    throw new Error("Tidak ada data hanzi untuk key: " + key);

  if (metaRes.error)
    throw new Error(
      "Gagal load meta hanzi " + key + ": " + metaRes.error.message,
    );

  const title = metaRes.data?.title ?? key;
  const sub = metaRes.data?.sub ?? "";

  const sectionsMap = {};
  const sectionOrder = [];
  for (const row of itemsRes.data) {
    const lbl = row.section_label;
    if (!sectionsMap[lbl]) {
      sectionsMap[lbl] = { label: lbl, tag: row.section_tag, items: [] };
      sectionOrder.push(lbl);
    }
    sectionsMap[lbl].items.push({
      hz: row.hanzi,
      py: row.pinyin,
      id: row.arti,
    });
  }

  const result = {
    title,
    sub,
    sections: sectionOrder.map((lbl) => sectionsMap[lbl]),
  };
  _hanziCache[key] = result;
  return result;
}

/* ── Start Hanzi ── */
async function startHanzi(key) {
  currentHanziKey = key;
  _hanziSaved = false;
  closeLayer("layer-hanzi", true);
  showScreen("hanzi-screen");

  document.getElementById("hanzi-title").textContent = "Memuat...";
  document.getElementById("hanzi-sub").textContent = "";
  window.scrollTo(0, 0);

  try {
    currentHanziData = await loadHanziFromDB(key);
  } catch (err) {
    showToast("Gagal memuat hanzi. Cek koneksi kamu.", "err");
    backToDash();
    return;
  }

  document.getElementById("hanzi-title").textContent = currentHanziData.title;
  document.getElementById("hanzi-sub").textContent = currentHanziData.sub;

  const totalItems = currentHanziData.sections.reduce(
    (acc, sec) => acc + sec.items.length,
    0,
  );
  hState = new Array(totalItems).fill(0);

  /* Muat progress dari localStorage — restore state kartu yang sudah dibuka */
  _hanziReadDone = _getHanziReadProgress(key);
  _hanziTapCount = _hanziReadDone.size;

  /* Restore hState berdasarkan kartu yang sudah selesai */
  _hanziReadDone.forEach((i) => {
    hState[i] = 2;
  });

  _hanziUpdateTapCounter();
  renderHanzi();
}

/* ── Render Hanzi ── */
function renderHanzi() {
  const main = document.getElementById("hanzi-main");
  main.innerHTML = "";
  let gi = 0;

  currentHanziData.sections.forEach((sec) => {
    const sd = document.createElement("div");
    sd.innerHTML = `<div class="h-sec-label"><span>${sec.tag}</span>${sec.label}</div>`;

    const grid = document.createElement("div");
    grid.className = "h-grid";

    sec.items.forEach((item) => {
      const i = gi++;
      const card = document.createElement("div");
      card.className =
        "h-card" +
        (hState[i] === 1 ? " step1" : hState[i] === 2 ? " step2" : "");
      card.id = "hc-" + i;
      card.onclick = () => advanceH(i);

      const pyShow = hState[i] >= 1 ? " show" : "";
      const artiShow = hState[i] >= 2 ? " show" : "";
      const hintHide = hState[i] >= 1 ? ' style="display:none"' : "";

      card.innerHTML =
        `<span class="h-card-num">${i + 1}</span>` +
        `<div class="h-hz">${item.hz}</div>` +
        `<div class="h-py${pyShow}" id="hpy-${i}">${colorPy(item.py)}</div>` +
        `<div class="h-arti${artiShow}" id="har-${i}">🇮🇩 ${item.id}</div>` +
        `<div class="h-hint"${hintHide}>ketuk untuk buka</div>`;

      grid.appendChild(card);
    });

    sd.appendChild(grid);
    main.appendChild(sd);
  });

  _hanziUpdateTapCounter();
}

/* ── Advance Card Step ── */
function advanceH(i) {
  const card = document.getElementById("hc-" + i);
  const hzEl = card?.querySelector(".h-hz");

  if (hState[i] >= 2) {
    if (hzEl) speakMandarin(hzEl.textContent, 0.75);
    return;
  }

  hState[i]++;
  if (hState[i] === 1) {
    if (hzEl) speakMandarin(hzEl.textContent, 0.75);
  }

  card.className = "h-card" + (hState[i] === 1 ? " step1" : " step2");

  if (hState[i] >= 1) document.getElementById("hpy-" + i).classList.add("show");
  if (hState[i] >= 2) {
    document.getElementById("har-" + i).classList.add("show");

    if (!_hanziReadDone.has(i)) {
      _hanziReadDone.add(i);
      _setHanziReadProgress(currentHanziKey, _hanziReadDone);
      _hanziTapCount = _hanziReadDone.size;
      _hanziUpdateTapCounter();

      // CEK: apakah semua kartu sudah selesai?
      const total = currentHanziData.sections.reduce(
        (acc, sec) => acc + sec.items.length,
        0,
      );
      if (_hanziReadDone.size === total && total > 0 && !_hanziSaved) {
        _hanziSaved = true;
        _saveHanziProgress();
      }
    }
  }

  const hint = card.querySelector(".h-hint");
  if (hint) hint.style.display = "none";
}

/* ── Reset Hanzi ── */
function resetHanzi() {
  const totalItems = currentHanziData
    ? currentHanziData.sections.reduce((acc, sec) => acc + sec.items.length, 0)
    : 0;

  hState = new Array(totalItems).fill(0);
  _hanziReadDone = new Set();
  _hanziTapCount = 0;
  _hanziSaved = false;
  _clearHanziReadProgress(currentHanziKey);
  _hanziUpdateTapCounter();
  window.scrollTo({ top: 0, behavior: "smooth" });
  renderHanzi();
}

/* ── Close Hanzi ── */
function closeHanzi() {
  speechSynthesis.cancel();
  const bar = document.getElementById("hanzi-bottom-bar");
  if (bar) bar.remove();
  backToLayer("layer-hanzi");
}

/* ══════════════════════════════════════════════════════════════
   LATIHAN SPEAKING
══════════════════════════════════════════════════════════════ */

let _spItems = [];
let _spIdx = 0;

function startHanziLatihan() {
  _spItems = [];
  currentHanziData.sections.forEach((sec) => {
    sec.items.forEach((item) => _spItems.push(item));
  });
  if (!_spItems.length) return;

  const pool = [..._spItems].sort(() => Math.random() - 0.5).slice(0, 15);
  _spItems = pool;
  _spIdx = 0;

  _renderSpeakingScreen();
}

function _onSpeakingPopState() {
  window.removeEventListener("popstate", _onSpeakingPopState);
  closeSpeakingScreen(true);
}

function _renderSpeakingScreen() {
  let scr = document.getElementById("hanzi-speaking-screen");
  if (!scr) {
    scr = document.createElement("div");
    scr.id = "hanzi-speaking-screen";
    scr.style.cssText =
      "position:fixed;inset:0;z-index:200;background:var(--bg);" +
      "display:flex;flex-direction:column;font-family:var(--font-ui);";
    document.body.appendChild(scr);
    history.pushState({ speakingScreen: true }, "");
    window.addEventListener("popstate", _onSpeakingPopState);
  }

  const item = _spItems[_spIdx];
  const total = _spItems.length;
  const pct = (((_spIdx + 1) / total) * 100).toFixed(1);

  scr.innerHTML = `
    <div class="sp-hd">
      <div>
        <div class="sp-hd-title">Latihan Speaking</div>
        <div class="sp-hd-sub">${currentHanziData.sub || currentHanziData.title}</div>
      </div>
      <div class="sp-counter">
        <div class="sp-counter-num">${_spIdx + 1}</div>
        <div class="sp-counter-denom">dari ${total}</div>
      </div>
    </div>

    <div class="sp-prog">
      <div class="sp-prog-fill" style="width:${pct}%"></div>
    </div>

    <div class="sp-body">
      <div class="sp-instr">Baca kalimat ini dengan jelas</div>

      <div class="sp-card">
        <div class="sp-card-hz">${item.hz}</div>
        <div class="sp-card-py">${colorPy(item.py)}</div>
        <div class="sp-card-arti">🇮🇩 ${item.id}</div>
      </div>

      <div id="hsp-toolbar">
        <div class="hsp-btn-row">
          <button id="hsp-btn-listen" class="spk-tb-btn" onclick="_spkListenHanzi()">
            <span class="spk-tb-icon" id="hsp-listen-icon">🔊</span>
            <span id="hsp-listen-txt">Dengarkan</span>
          </button>
          <button id="hsp-btn-mic" class="spk-tb-btn" onclick="_spkToggleRecHanzi()">
            <span class="spk-tb-icon" id="hsp-mic-icon">🎙</span>
            <span id="hsp-mic-txt">Coba Ucapkan</span>
          </button>
        </div>
        <div id="hsp-feedback" class="spk-fb spk-fb--hidden"></div>
      </div>
    </div>

    <div class="sp-nav">
      <button class="btn-latihan-hanzi" onclick="_spActionTap()">Selanjutnya</button>
    </div>`;
}

/* ── Lanjut / Selesai ── */
function _spActionTap() {
  speechSynthesis.cancel();
  if (typeof _spkStopRec === "function") _spkStopRec(true);
  _hspHideFb();
  _hspSetMicUI(false);

  if (_spIdx >= _spItems.length - 1) {
    closeSpeakingScreen();
  } else {
    _spIdx++;
    _renderSpeakingScreen();
  }
}

/* ── Done Screen ── */
function _showHanziDoneScreen() {
  window.removeEventListener("popstate", _onSpeakingPopState);
  const scr = document.getElementById("hanzi-speaking-screen");
  if (!scr) return;

  scr.innerHTML = `
    <div class="sp-hd">
      <div>
        <div class="sp-hd-title">Latihan Speaking</div>
        <div class="sp-hd-sub">${currentHanziData.sub || currentHanziData.title}</div>
      </div>
    </div>
    <div class="sp-prog">
      <div class="sp-prog-fill" style="width:100%"></div>
    </div>
    <div style="flex:1;display:flex;align-items:center;justify-content:center;padding:20px;">
      <div class="sp-done-card">
        <div class="sp-done-emoji">🎉</div>
        <div class="sp-done-title">Selesai!</div>
        <div class="sp-done-sub">Kartu yang lupa akan muncul lagi besok.</div>
        <div class="fc-done-chips">
          <div class="fc-done-chip fc-done-chip--hafal">
            <span class="fc-done-chip-num">${_spItems.length}</span>
            <span class="fc-done-chip-lbl">Kalimat</span>
          </div>
          <div class="fc-done-chip fc-done-chip--pct">
            <span class="fc-done-chip-num">+20</span>
            <span class="fc-done-chip-lbl">XP</span>
          </div>
        </div>
        <div class="fc-done-divider"></div>
        <div class="fc-done-actions">
          <button class="fc-done-btn" onclick="_restartHanziLatihan()">🔀 Ulangi</button>
          <button class="fc-done-btn" onclick="_closeHanziDone()">Kembali</button>
        </div>
      </div>
    </div>`;

  // HAPUS atau JANGAN panggil _saveHanziProgress() di sini
} //sudah

function _restartHanziLatihan() {
  const scr = document.getElementById("hanzi-speaking-screen");
  if (scr) scr.remove();
  startHanziLatihan();
}

function _closeHanziDone() {
  window.removeEventListener("popstate", _onSpeakingPopState);
  speechSynthesis.cancel();
  const scr = document.getElementById("hanzi-speaking-screen");
  if (scr) scr.remove();
  history.back();
}

/* ── Save progress hanzi ke Supabase & update dashboard ── */
async function _saveHanziProgress() {
  hanziScores[currentHanziKey] = 100;
  updateHanziDashboard();

  if (typeof _recordDailyStreak === "function")
    _recordDailyStreak().catch(console.error);

  if (!currentUser) return;

  try {
    await supa.from("user_scores").upsert(
      {
        user_id: currentUser.id,
        type: "hanzi",
        key: currentHanziKey,
        score: 100,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,type,key" },
    );
    if (typeof renderActList === "function")
      renderActList().catch(console.error);
    if (typeof _renderLevel === "function") _renderLevel();
  } catch (e) {
    console.error("saveHanziProgress error:", e);
  }
}

/* ── Save XP speaking ke Supabase ── */
async function _saveSpeakingXP() {
  if (!currentUser) return;

  try {
    const key = currentHanziKey + "_speaking";
    await supa.from("user_scores").upsert(
      {
        user_id: currentUser.id,
        type: "speaking_session",
        key: key,
        score: 20,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,type,key" },
    );

    // Update in-memory jika ada object speakingScores
    if (typeof speakingScores !== "undefined") {
      const prevScore = speakingScores[key] ?? 0;
      speakingScores[key] = Math.max(prevScore, 20);
    }

    // Refresh UI
    if (typeof _renderLevel === "function") _renderLevel();
    if (typeof renderStats === "function") renderStats();
    if (typeof updateDailyProgress === "function") updateDailyProgress();

    // Catat aktivitas harian
    if (typeof _recordDailyStreak === "function") {
      _recordDailyStreak().catch(console.error);
    }
  } catch (e) {
    console.error("saveSpeakingXP error:", e);
  }
} // sudah

/* ══════════════════════════════════════════════════════════════
   HANZI SPEAKING ADAPTER
   v2 — Fixed: ignore punctuation & spaces
══════════════════════════════════════════════════════════════ */

/* ── NORMALISASI STRING: hapus spasi, koma, titik, tanda baca ── */
function _normalizeChinese(str) {
  if (!str) return "";
  return str
    .replace(/[，,、。．？!！；;：""''「」『』【】（）()·\s]/g, "")
    .trim();
}

function _spkGetHanziCard() {
  if (!_spItems || !_spItems[_spIdx]) return null;
  const item = _spItems[_spIdx];
  return { hz: item.hz, py: item.py, id: item.id };
}

/* ── Local UI helpers ── */
function _hspSetMicUI(active) {
  const btn = document.getElementById("hsp-btn-mic");
  const icon = document.getElementById("hsp-mic-icon");
  const txt = document.getElementById("hsp-mic-txt");
  if (!btn) return;
  if (active) {
    btn.classList.add("spk-tb-recording");
    if (icon) icon.innerHTML = '<span class="spk-dot-pulse"></span>';
    if (txt) txt.textContent = "Mendengarkan...";
  } else {
    btn.classList.remove("spk-tb-recording");
    if (icon) icon.textContent = "🎙";
    if (txt) txt.textContent = "Coba Ucapkan";
  }
}

/* ── FEEDBACK dengan durasi panjang untuk merah & kuning ── */
let _hspFbTimeout = null;

function _hspShowFb(type, msg) {
  const fb = document.getElementById("hsp-feedback");
  if (!fb) return;

  if (_hspFbTimeout) clearTimeout(_hspFbTimeout);

  fb.className = "spk-fb spk-fb--" + type;
  const _fbParts = msg.trim().split("\n");
  fb.innerHTML =
    `<span style="font-weight:500;font-size:13px;">${_fbParts[0]}</span>` +
    (_fbParts[1]
      ? `<br><span style="font-size:12px;opacity:0.75;">${_fbParts[1]}</span>`
      : "");

  let duration = 4000;
  switch (type) {
    case "interim":
      duration = 3000;
      break;
    case "warn":
      duration = 4500;
      break;
    case "err":
      duration = 5000;
      break;
    case "ok":
      duration = 2500;
      break;
  }

  _hspFbTimeout = setTimeout(() => {
    if (fb) fb.className = "spk-fb spk-fb--hidden";
  }, duration);
}

function _hspHideFb() {
  if (_hspFbTimeout) clearTimeout(_hspFbTimeout);
  const fb = document.getElementById("hsp-feedback");
  if (fb) fb.className = "spk-fb spk-fb--hidden";
}

/* ── Similarity score (0–100) antara dua string hanzi (abaikan tanda baca) ── */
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

/* ── Hapus tone dari pinyin ── */
function _spkStripTones(py) {
  if (!py) return "";
  const toneMap = {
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
    ǖ: "v",
    ǘ: "v",
    ǚ: "v",
    ǜ: "v",
  };
  return py.replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g, (m) => toneMap[m] || m);
}

/* ── Cek apakah ucapan cocok dengan kartu (abaikan tanda baca) ── */
function _spkMatch(spoken, targetCard) {
  const spokenNorm = _normalizeChinese(spoken);
  const targetNorm = _normalizeChinese(targetCard.hz);

  if (spokenNorm === targetNorm) return true;
  if (spokenNorm.includes(targetNorm) || targetNorm.includes(spokenNorm))
    return true;

  const cardPyPlain = _spkStripTones(targetCard.py).replace(/\s+/g, "");
  if (spokenNorm === cardPyPlain) return true;
  if (spokenNorm.includes(cardPyPlain) || cardPyPlain.includes(spokenNorm))
    return true;

  return _spkSimilarity(spokenNorm, targetNorm) >= 75;
}

/* Dengarkan — multi-tap cycle kecepatan, tanpa badge */
function _spkListenHanzi() {
  const card = _spkGetHanziCard();
  if (!card) return;
  const iconEl = document.getElementById("hsp-listen-icon");
  const txtEl = document.getElementById("hsp-listen-txt");
  speakMandarin(card.hz, null, true);
  const stepIdx = (_ttsTapCount - 1) % _TTS_SPEEDS.length;
  const labels = ["Dengarkan", "Pelan", "Lebih Pelan"];
  const icons = ["🔊", "🐢", "🐌"];
  if (iconEl) iconEl.textContent = icons[stepIdx] || "🔊";
  if (txtEl) txtEl.textContent = labels[stepIdx] || "Dengarkan";
}

/* Coba Ucapkan */
function _spkToggleRecHanzi() {
  if (!SPK_SUPPORTED) {
    _hspShowFb("err", "Browser tidak mendukung. Gunakan Chrome atau Edge.");
    return;
  }
  if (_spkIsRec) {
    _spkStopRec();
    return;
  }

  _spkIsRec = true;
  _hspSetMicUI(true);
  _hspHideFb();

  _spkRecog = new SR_API();
  _spkRecog.lang = "zh-CN";
  _spkRecog.interimResults = true;
  _spkRecog.maxAlternatives = 3;

  _spkRecog.onresult = (e) => {
    const result = e.results[0];
    const isFinal = result.isFinal;
    const first = result[0].transcript.trim();

    if (!isFinal) {
      _hspShowFb("interim", '"' + first + '" ...');
      return;
    }

    const card = _spkGetHanziCard();
    const alternatives = [];
    for (let i = 0; i < result.length; i++) {
      alternatives.push(result[i].transcript.trim());
    }

    let matched = alternatives.some((t) => _spkMatch(t, card));

    let bestScore = 0;
    alternatives.forEach((t) => {
      const sc = _spkSimilarity(t, card.hz);
      if (sc > bestScore) bestScore = sc;
    });

    if (matched) bestScore = Math.max(bestScore, 85);

    if (bestScore >= 80) {
      _hspShowFb("ok", `✓ Bagus! ${bestScore}% Tepat Sekali!\n"${first}"`);
    } else if (bestScore >= 60) {
      _hspShowFb("warn", `${bestScore}% — Hampir Sesuai\n"${first}"`);
    } else {
      _hspShowFb("err", `${bestScore}% — HUH WKWK?!\n"${first}"`);
    }
  };

  let _spkEnded = false;
  const _spkDone = () => {
    if (_spkEnded) return;
    _spkEnded = true;
    if (_spkRecog) {
      try {
        _spkRecog.stop();
      } catch (e) {}
      _spkRecog = null;
    }
    _spkIsRec = false;
    _hspSetMicUI(false);
  };

  _spkRecog.onerror = (e) => {
    const msg =
      e.error === "not-allowed"
        ? "Izinkan akses mikrofon di browser."
        : e.error === "no-speech"
          ? "Tidak ada suara, coba lagi."
          : "Error: " + e.error;
    _hspShowFb("err", msg);
    _spkDone();
  };

  _spkRecog.onend = () => {
    _spkDone();
  };
  _spkRecog.start();
}

function _spkStopRec(skipMicReset = false) {
  if (_spkRecog) {
    try {
      _spkRecog.stop();
    } catch (e) {}
    _spkRecog = null;
  }
  _spkIsRec = false;
  if (!skipMicReset) _hspSetMicUI(false);
}

function closeSpeakingScreen(fromPopState = false) {
  window.removeEventListener("popstate", _onSpeakingPopState);
  if (!fromPopState) history.back();
  speechSynthesis.cancel();
  _spkStopRec(true);
  _hspHideFb();

  const scr = document.getElementById("hanzi-speaking-screen");
  if (!scr) return;

  const isFinished = _spIdx >= _spItems.length - 1;

  if (isFinished) {
    hanziDoneSessions.add(currentHanziKey);
    showXPToast(20, "Speaking selesai");
    _showHanziDoneScreen();
    _saveSpeakingXP().catch(console.error); // ← GANTI dengan fungsi baru
    return;
  }

  scr.remove();
} //sudah

/* ── Update Hanzi Dashboard ── */
function updateHanziDashboard() {
  const total = _hanziSetsCache
    ? _hanziSetsCache.length
    : typeof HANZI_KEYS !== "undefined"
      ? HANZI_KEYS.length
      : 0;
  const done = Object.values(hanziScores).filter((sc) => sc >= 100).length;

  const valEl = document.getElementById("mc-hanzi-val");
  const fillEl = document.getElementById("mc-hanzi-fill");
  if (valEl) valEl.textContent = `${done} / ${total || "?"}`;
  if (fillEl)
    fillEl.style.width = total > 0 ? (done / total) * 100 + "%" : "0%";
}

/* ── Hitung berapa quiz harian HSK tertentu yang sudah selesai ── */
function _quizDoneCountByHSKHanzi(hskLevel) {
  if (!_quizSetsCache) return 0;
  return _quizSetsCache.filter(
    (q) => q.hsk_level === hskLevel && quizScores[q.key] !== undefined,
  ).length;
}

/* ── Render Hanzi List (layer) ── */
async function renderHanziList() {
  const grid = document.getElementById("hanzi-list-grid");
  if (!grid) return;

  const cacheComplete =
    _hanziSetsCache && _hanziSetsCache[0]?.description !== undefined;

  if (!cacheComplete) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';

    const { data, error } = await supa
      .from("hanzi_sets")
      .select(
        "key, title, sub, description, badge, hsk_level, sort_order, unlock_after",
      )
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });

    if (error) {
      grid.innerHTML = `<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat: ${error.message}</div>`;
      return;
    }
    if (!data || data.length === 0) {
      grid.innerHTML =
        '<div style="text-align:center;padding:40px;color:var(--dim);">Belum ada data set hanzi</div>';
      return;
    }
    _hanziSetsCache = data;
  }

  if (!_quizSetsCache) {
    const { data: qData } = await supa
      .from("quiz_sets")
      .select("key, hsk_level")
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });
    if (qData) _quizSetsCache = qData;
  }

  grid.innerHTML = _hanziSetsCache
    .map((s) => {
      const hsk = `hsk${s.hsk_level}`;
      const badge = s.badge || (s.hsk_level ? `HSK ${s.hsk_level}` : "HSK");
      const desc = s.description || s.sub || "Kalimat Kumulatif";
      const quizDone = _quizDoneCountByHSKHanzi(s.hsk_level);
      const isLocked = s.unlock_after > 0 && quizDone < s.unlock_after;
      const isDone = hanziScores[s.key] >= 100;

      const lockedOnclick = `showToast('Selesaikan Quiz ${s.unlock_after} untuk membuka ini!', 'warn')`;
      return `<div class="item-card${isLocked ? " locked" : ""}${isDone ? " done" : ""}" data-hsk="${hsk}" onclick="${isLocked ? lockedOnclick : `startHanzi('${s.key}')`}">
  <div class="item-card-top"><span class="day-badge">${badge}</span>${isDone ? '<span class="item-done-badge">✓ Selesai</span>' : ""}</div>
  <div class="item-title">${s.title || s.key}</div>
  <div class="item-desc">${desc}</div>
  <div class="item-meta">
    <span class="item-date">Kalimat Kumulatif</span>
    <button class="btn-open" onclick="event.stopPropagation();${isLocked ? lockedOnclick : `startHanzi('${s.key}')`}">${isLocked ? "🔒" : isDone ? "Ulangi" : "Buka"}</button>
  </div>
</div>`;
    })
    .join("");

  const activeItem = document.querySelector(
    "#hsk-filter-hanzi .hsk-dropdown-item.active",
  );
  if (activeItem) {
    const level = activeItem.dataset.level || "all";
    filterHSK("hanzi", level, null);
  } else {
    const activePill = document.querySelector(
      "#hsk-filter-hanzi .hsk-pill.active",
    );
    if (activePill) {
      const txt = activePill.textContent
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
      filterHSK("hanzi", txt === "semua" ? "all" : txt, activePill);
    }
  }
}
