/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   HANZI.JS — Baca Kalimat Hanzi Engine
   v6 — tampilan saja, tanpa score & progress tracking
   ============================================================ */

let currentHanziData = null;
let currentHanziKey = null;
let hState = [];

const _hanziCache = {};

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

      card.innerHTML =
        `<span class="h-card-num">${i + 1}</span>` +
        `<div class="h-hz">${item.hz}</div>` +
        `<div class="h-py${pyShow}" id="hpy-${i}">${colorPy(item.py)}</div>` +
        `<div class="h-arti${artiShow}" id="har-${i}">🇮🇩 ${item.id}</div>` +
        `<div class="h-hint">ketuk untuk buka</div>`;

      grid.appendChild(card);
    });

    sd.appendChild(grid);
    main.appendChild(sd);
  });

  /* ── Sticky bottom bar: button Latihan ── */
  let bar = document.getElementById("hanzi-bottom-bar");
  if (!bar) {
    bar = document.createElement("div");
    bar.id = "hanzi-bottom-bar";
    bar.style.cssText =
      "position:fixed;bottom:0;left:0;right:0;z-index:60;" +
      "background:var(--sur);border-top:1px solid var(--bdr);" +
      "padding:12px 16px;display:flex;justify-content:center;";
    bar.innerHTML =
      `<button class="btn-latihan-hanzi" onclick="startHanziLatihan()">📝 Latihan</button>`;
    document.getElementById("hanzi-screen").appendChild(bar);
  }
}

/* ── Advance Card Step ── */
function advanceH(i) {
  const card = document.getElementById("hc-" + i);
  const hzEl = card?.querySelector(".h-hz");

  // Sudah step2: ketuk lagi = putar ulang TTS saja, state tidak berubah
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
  if (hState[i] >= 2) document.getElementById("har-" + i).classList.add("show");

  const hint = card.querySelector(".h-hint");
  if (hint) hint.style.display = "none";
}

/* ── Reset Hanzi ── */
function resetHanzi() {
  const totalItems = currentHanziData
    ? currentHanziData.sections.reduce((acc, sec) => acc + sec.items.length, 0)
    : 0;

  hState = new Array(totalItems).fill(0);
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

let _spItems = [];   // flat array semua item dari deck aktif
let _spIdx   = 0;    // index soal sekarang

function startHanziLatihan() {
  // Kumpulkan semua item jadi flat array
  _spItems = [];
  currentHanziData.sections.forEach((sec) => {
    sec.items.forEach((item) => _spItems.push(item));
  });
  if (!_spItems.length) return;

  // Ambil 15 acak (atau semua jika < 15)
  const pool = [..._spItems].sort(() => Math.random() - 0.5).slice(0, 15);
  _spItems = pool;
  _spIdx = 0;

  _renderSpeakingScreen();
}

function _onSpeakingPopState() {
  window.removeEventListener("popstate", _onSpeakingPopState);
  closeSpeakingScreen(true); // true = skip history.back() karena sudah dipicu popstate
}

function _renderSpeakingScreen() {
  // Buat screen jika belum ada
  let scr = document.getElementById("hanzi-speaking-screen");
  if (!scr) {
    scr = document.createElement("div");
    scr.id = "hanzi-speaking-screen";
    scr.style.cssText =
      "position:fixed;inset:0;z-index:200;background:var(--bg);" +
      "display:flex;flex-direction:column;font-family:var(--font-ui);";
    document.body.appendChild(scr);
    // Push state agar back gesture/tombol fisik bisa menutup screen
    history.pushState({ speakingScreen: true }, "");
    window.addEventListener("popstate", _onSpeakingPopState);
  }

  const item  = _spItems[_spIdx];
  const total = _spItems.length;
  const pct   = (((_spIdx + 1) / total) * 100).toFixed(1);
  const isFirst = _spIdx === 0;
  const isLast  = _spIdx === total - 1;

  scr.innerHTML = `
    <div class="sp-hd">
      <div>
        <div class="sp-hd-title">Latihan Speaking</div>
        <div class="sp-hd-sub">${currentHanziData.sub || currentHanziData.title}</div>
      </div>
      <div class="sp-hd-num">${_spIdx + 1} / ${total}</div>
    </div>

    <div class="sp-prog">
      <div class="sp-prog-fill" style="width:${pct}%"></div>
    </div>

    <div class="sp-body">
      <div class="sp-instr">Baca kalimat ini dengan keras</div>

      <div class="sp-card" onclick="_spkListenHanzi()">
        <div class="sp-card-hz">${item.hz}</div>
        <div class="sp-card-py">${colorPy(item.py)}</div>
        <div class="sp-card-arti">🇮🇩 ${item.id}</div>
        <div class="sp-card-hint">Ketuk kartu untuk dengarkan</div>
      </div>

      <div id="hsp-toolbar">
        <button id="hsp-btn-listen" class="spk-tb-btn" onclick="_spkListenHanzi()">
          <span class="spk-tb-icon">▶</span> Dengarkan
        </button>
        <button id="hsp-btn-mic" class="spk-tb-btn" onclick="_spkToggleRecHanzi()">
          <span class="spk-tb-icon" id="hsp-mic-icon">🎙</span>
          <span id="hsp-mic-txt">Coba Ucapkan</span>
        </button>
        <div id="hsp-feedback" class="spk-fb spk-fb--hidden"></div>
      </div>
    </div>

    <div class="sp-nav">
      <button class="sp-action-btn" id="sp-action-btn" onclick="_spActionTap()">Lanjut →</button>
    </div>`;
}

/* ── Lanjut / Selesai ── */
function _spActionTap() {
  speechSynthesis.cancel();
  if (typeof _spkStopRec  === "function") _spkStopRec(true);
  _hspHideFb();
  _hspSetMicUI(false);
  const isLast = _spIdx >= _spItems.length - 1;
  if (isLast) {
    closeSpeakingScreen();
  } else {
    _spIdx++;
    _renderSpeakingScreen();
  }
}

/* ══════════════════════════════════════════════════════════════
   HANZI SPEAKING ADAPTER
   Menjembatani speaking.js (yang pakai fcCards/fcIdx)
   agar bisa dipakai di hanzi speaking screen.
══════════════════════════════════════════════════════════════ */

/* Adapter: baca kartu aktif dari _spItems/_spIdx */
function _spkGetHanziCard() {
  if (!_spItems || !_spItems[_spIdx]) return null;
  const item = _spItems[_spIdx];
  // Return dalam format yang dimengerti speaking.js (_spkMatch & _spkListen)
  return { hz: item.hz, py: item.py, id: item.id };
}

/* ── Local UI helpers (pakai ID hsp-* agar tidak clash dengan fc-screen) ── */
function _hspSetMicUI(active) {
  const btn  = document.getElementById('hsp-btn-mic');
  const icon = document.getElementById('hsp-mic-icon');
  const txt  = document.getElementById('hsp-mic-txt');
  if (!btn) return;
  if (active) {
    btn.classList.add('spk-tb-recording');
    if (icon) icon.innerHTML = '<span class="spk-dot-pulse"></span>';
    if (txt)  txt.textContent = 'Mendengarkan...';
  } else {
    btn.classList.remove('spk-tb-recording');
    if (icon) icon.textContent = '🎙';
    if (txt)  txt.textContent  = 'Coba Ucapkan';
  }
}

function _hspShowFb(type, msg) {
  const fb = document.getElementById('hsp-feedback');
  if (!fb) return;
  fb.className   = 'spk-fb spk-fb--' + type;
  fb.textContent = msg;
  if (type !== 'interim') setTimeout(() => {
    if (fb) fb.className = 'spk-fb spk-fb--hidden';
  }, 3500);
}

function _hspHideFb() {
  const fb = document.getElementById('hsp-feedback');
  if (fb) fb.className = 'spk-fb spk-fb--hidden';
}

/* Dengarkan — pakai speakMandarin global */
function _spkListenHanzi() {
  const card = _spkGetHanziCard();
  if (!card) return;
  if (typeof speakMandarin === "function") {
    speakMandarin(card.hz, 0.75);
  } else {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(card.hz);
    u.lang = "zh-CN"; u.rate = 0.75;
    speechSynthesis.speak(u);
  }
  const btn = document.getElementById("hsp-btn-listen");
  if (btn) {
    btn.classList.add("spk-tb-flash");
    setTimeout(() => btn.classList.remove("spk-tb-flash"), 500);
  }
}

/* Coba Ucapkan — copy persis _spkStartRec dari speaking.js, ganti fcCards[fcIdx] */
function _spkToggleRecHanzi() {
  if (!SPK_SUPPORTED) {
    _hspShowFb('err', 'Browser tidak mendukung. Gunakan Chrome atau Edge.');
    return;
  }
  if (_spkIsRec) {
    // Override _spkSetMicUI sebelum stop agar reset UI hanzi bukan fc
    const _orig = window._spkSetMicUI;
    window._spkSetMicUI = _hspSetMicUI;
    _spkStopRec();
    window._spkSetMicUI = _orig;
    return;
  }

  // Override _spkSetMicUI agar semua UI call dari _spkStopRec target hanzi screen
  const _origSetMicUI = window._spkSetMicUI;
  window._spkSetMicUI = _hspSetMicUI;

  _spkIsRec = true;
  _hspSetMicUI(true);
  _hspHideFb();

  _spkRecog = new SR_API();
  _spkRecog.lang            = 'zh-CN';
  _spkRecog.interimResults  = true;
  _spkRecog.maxAlternatives = 3;

  _spkRecog.onresult = (e) => {
    const result  = e.results[0];
    const isFinal = result.isFinal;
    const first   = result[0].transcript.trim();

    if (!isFinal) {
      _hspShowFb('interim', '"' + first + '" ...');
      return;
    }

    const card = _spkGetHanziCard(); // ← satu-satunya beda dari speaking.js

    const alternatives = [];
    for (let i = 0; i < result.length; i++) {
      alternatives.push(result[i].transcript.trim());
    }

    let matched = alternatives.some(t => _spkMatch(t, card));

    if (!matched) {
      const cardPyPlain = _spkStripTones(card.py).replace(/\s+/g, '');
      matched = alternatives.some(t => {
        const t2 = t.trim();
        return _spItems.some(c =>   // ← pakai _spItems bukan fcCards
          c.hz === t2 && _spkStripTones(c.py).replace(/\s+/g, '') === cardPyPlain
        );
      });
    }

    matched
      ? _hspShowFb('ok',   '✓ Bagus! Terdeteksi: "' + first + '"')
      : _hspShowFb('warn', 'Kurang tepat: "' + first + '" — coba lagi');
  };

  _spkRecog.onerror = (e) => {
    const msg =
      e.error === 'not-allowed' ? 'Izinkan akses mikrofon di browser.' :
      e.error === 'no-speech'   ? 'Tidak ada suara, coba lagi.' :
                                  'Error: ' + e.error;
    _hspShowFb('err', msg);
    _spkStopRec(true);
  };

  _spkRecog.onend = () => {
    _spkStopRec(true);
    window._spkSetMicUI = _origSetMicUI; // restore
  };
  _spkRecog.start();
}

function closeSpeakingScreen(fromPopState = false) {
  window.removeEventListener("popstate", _onSpeakingPopState);
  if (!fromPopState) history.back();
  speechSynthesis.cancel();
  const scr = document.getElementById("hanzi-speaking-screen");
  if (!scr) return;

  // Tandai deck ini selesai jika sudah sampai soal terakhir
  if (_spIdx >= _spItems.length - 1) {
    hanziDoneSessions.add(currentHanziKey);
    showXPToast(20, "Speaking selesai");

    // Simpan ke Supabase
    if (currentUser) {
      hanziScores[currentHanziKey] = 100;
      supa.from("user_scores").upsert(
        {
          user_id: currentUser.id,
          type: "hanzi",
          key: currentHanziKey,
          score: 100,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id,type,key" },
      ).then(() => updateHanziDashboard());
    } else {
      updateHanziDashboard();
    }
  }

  scr.remove();
}

/* ── Update Hanzi Dashboard ── */
function updateHanziDashboard() {
  const total = _hanziSetsCache ? _hanziSetsCache.length : HANZI_KEYS.length;
  const done  = Object.values(hanziScores).filter((sc) => sc >= 100).length;

  const valEl  = document.getElementById("mc-hanzi-val");
  const fillEl = document.getElementById("mc-hanzi-fill");
  if (valEl)  valEl.textContent  = `${done} / ${total || "?"}`;
  if (fillEl) fillEl.style.width = total > 0 ? (done / total) * 100 + "%" : "0%";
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

  // Pastikan _quizSetsCache terisi — fetch jika belum ada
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

      const lockedOnclick = `showToast('Selesaikan Quiz ${s.unlock_after} untuk membuka ini!', 'warn')`;
      return `<div class="item-card${isLocked ? " locked" : ""}" data-hsk="${hsk}" onclick="${isLocked ? lockedOnclick : `startHanzi('${s.key}')`}">
  <div class="item-card-top"><span class="day-badge">${badge}</span></div>
  <div class="item-title">${s.title || s.key}</div>
  <div class="item-desc">${desc}</div>
  <div class="item-meta">
    <span class="item-date">Kalimat Kumulatif</span>
    <button class="btn-open" onclick="event.stopPropagation();${isLocked ? lockedOnclick : `startHanzi('${s.key}')`}">${isLocked ? "🔒" : "Buka"}</button>
  </div>
</div>`;
    })
    .join("");

  // Support dropdown (baru) dan pill (lama)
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