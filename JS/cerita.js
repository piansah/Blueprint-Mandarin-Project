/* ============================================================
   CERITA.JS — Baca Cerita (Reading Mode)
   Fitur: Teks Hanzi tanpa pinyin, auto-scroll, zoom font,
          tap kata → popup pinyin & arti, progress per user
   ============================================================ */

let currentCeritaKey = null;
let currentCeritaData = null; // { title, title_zh, paragraphs:[], vocab:{} }
let _ceritaCache = {};
let _ceritaSetsCache = null;

let _ceritaScrolling = false;
let _ceritaScrollIv = null;
let _ceritaSpeed = 1;
let _ceritaFontSize = 22;

/* ── Load Cerita dari Supabase ─────────────────────────────── */
async function loadCeritaFromDB(key) {
  if (_ceritaCache[key]) return _ceritaCache[key];

  const [metaRes, parasRes, vocabRes] = await Promise.all([
    supa.from("cerita_sets").select("*").eq("key", key).single(),
    supa
      .from("cerita_paragraphs")
      .select("para_index, hanzi_text")
      .eq("cerita_key", key)
      .order("para_index", { ascending: true }),
    supa
      .from("cerita_vocab")
      .select("hanzi, pinyin, arti")
      .eq("cerita_key", key)
      .order("sort_order", { ascending: true }),
  ]);

  if (metaRes.error)
    throw new Error("Gagal load cerita meta: " + metaRes.error.message);
  if (parasRes.error)
    throw new Error("Gagal load paragraf: " + parasRes.error.message);
  if (vocabRes.error)
    throw new Error("Gagal load kosakata: " + vocabRes.error.message);

  // Buat vocab map: hanzi -> { pinyin, arti }
  const vocab = {};
  (vocabRes.data || []).forEach((v) => {
    vocab[v.hanzi] = { pinyin: v.pinyin, arti: v.arti };
  });

  const result = {
    title: metaRes.data.title,
    title_zh: metaRes.data.title_zh || "",
    badge: metaRes.data.badge || "HSK 1",
    paragraphs: (parasRes.data || []).map((p) => p.hanzi_text),
    vocab,
  };
  _ceritaCache[key] = result;
  return result;
}

/* ── Mulai Baca Cerita ─────────────────────────────────────── */
async function startCerita(key) {
  currentCeritaKey = key;

  // Tutup layer, buka screen
  closeLayer("layer-cerita", true);
  showScreen("cerita-screen");

  // Reset state
  _ceritaScrolling = false;
  _ceritaSpeed = 1;
  _ceritaFontSize = 22;
  if (_ceritaScrollIv) {
    clearInterval(_ceritaScrollIv);
    _ceritaScrollIv = null;
  }

  // Loading state
  document.getElementById("cerita-title").textContent = "Memuat...";
  document.getElementById("cerita-sub").textContent = "";
  document.getElementById("cerita-body").innerHTML =
    '<div style="text-align:center;padding:60px 0;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat cerita...</div>';
  document.getElementById("cerita-progress-fill").style.width = "0%";
  const badge = document.getElementById("cerita-prog-badge");
  const label = document.getElementById("cerita-progress-label");
  if (badge) badge.classList.remove("done");
  if (label) label.textContent = "0%";
  document.getElementById("cerita-font-label").textContent = "22px";
  document.getElementById("cerita-speed-val").textContent = "1×";
  document.getElementById("cerita-play-icon").textContent = "▶";
  document.getElementById("cerita-play-label").textContent = "Auto-scroll";

  window.scrollTo(0, 0);

  try {
    currentCeritaData = await loadCeritaFromDB(key);
  } catch (err) {
    document.getElementById("cerita-body").innerHTML =
      `<div style="text-align:center;padding:60px;color:var(--dim);">⚠️ ${err.message}</div>`;
    return;
  }

  document.getElementById("cerita-title").textContent = currentCeritaData.title;
  document.getElementById("cerita-sub").textContent =
    currentCeritaData.badge +
    " · " +
    currentCeritaData.paragraphs.length +
    " paragraf";
  if (currentCeritaData.title_zh) {
    document.getElementById("cerita-title-zh").textContent =
      currentCeritaData.title_zh;
    document.getElementById("cerita-title-zh").style.display = "";
  } else {
    document.getElementById("cerita-title-zh").style.display = "none";
  }

  renderCeritaBody();
  loadCeritaProgress(key);
}

/* ── Render Body Teks ──────────────────────────────────────── */
function renderCeritaBody() {
  const vocab = currentCeritaData.vocab;
  const body = document.getElementById("cerita-body");

  // Kita perlu menandai semua kata yang ada di vocab
  // Strategi: sort vocab by length desc (panjang dulu), lalu wrap dengan span.hl
  const vocabWords = Object.keys(vocab).sort((a, b) => b.length - a.length);

  body.innerHTML = currentCeritaData.paragraphs
    .map((para, pi) => {
      const marked = markVocab(para, vocabWords, vocab);
      return `<p class="cerita-para" style="font-size:${_ceritaFontSize}px;" id="cerita-para-${pi}">${marked}</p>`;
    })
    .join("");

  // Pasang event listener ke semua .cerita-hl
  body.querySelectorAll(".cerita-hl").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      const allPopups = body.querySelectorAll(".cerita-popup");
      const myPopup = el.querySelector(".cerita-popup");
      const isOpen = myPopup.style.display === "block";
      allPopups.forEach((p) => (p.style.display = "none"));
      if (!isOpen) myPopup.style.display = "block";
    });
  });

  document.addEventListener("click", closeCeritaPopups, { capture: false });
}

function closeCeritaPopups() {
  document
    .querySelectorAll(".cerita-popup")
    .forEach((p) => (p.style.display = "none"));
}

/* ── Tandai Kata Kosakata dalam Teks ──────────────────────── */
function markVocab(text, vocabWords, vocab) {
  // Ganti kata terpanjang dulu supaya tidak overlap
  let result = text;
  const placeholders = {};
  let pidx = 0;

  vocabWords.forEach((word) => {
    const v = vocab[word];
    const pid = `__HL${pidx++}__`;
    const tag = `<span class="cerita-hl" style="position:relative;display:inline-block;">${word}<span class="cerita-popup"><span class="cerita-py">${v.pinyin}</span><span class="cerita-ar">${v.arti}</span></span></span>`;
    // Ganti SEMUA kemunculan kata ini
    result = result.split(word).join(pid);
    placeholders[pid] = tag;
  });

  // Kembalikan placeholder ke tag HTML
  Object.entries(placeholders).forEach(([pid, tag]) => {
    result = result.split(pid).join(tag);
  });

  return result;
}

/* ── Auto Scroll ───────────────────────────────────────────── */
function toggleCeritaScroll() {
  _ceritaScrolling = !_ceritaScrolling;
  const playIcon = document.getElementById("cerita-play-icon");
  const playLabel = document.getElementById("cerita-play-label");
  const sc = document.getElementById("cerita-scroll-container");

  if (_ceritaScrolling) {
    playIcon.textContent = "⏸";
    playLabel.textContent = "Pause";
    _ceritaScrollIv = setInterval(() => {
      sc.scrollTop += _ceritaSpeed;
      updateCeritaProgress();
      if (sc.scrollTop >= sc.scrollHeight - sc.clientHeight) {
        clearInterval(_ceritaScrollIv);
        _ceritaScrollIv = null;
        _ceritaScrolling = false;
        playIcon.textContent = "▶";
        playLabel.textContent = "Auto-scroll";
        // Tandai selesai
        saveCeritaDone();
      }
    }, 30);
  } else {
    clearInterval(_ceritaScrollIv);
    _ceritaScrollIv = null;
    playIcon.textContent = "▶";
    playLabel.textContent = "Auto-scroll";
  }
}

function changeCeritaSpeed(delta) {
  _ceritaSpeed = Math.min(
    4,
    Math.max(0.5, Math.round((_ceritaSpeed + delta) * 10) / 10),
  );
  document.getElementById("cerita-speed-val").textContent = _ceritaSpeed + "×";
}

/* ── Zoom Font ─────────────────────────────────────────────── */
function changeCeritaFont(delta) {
  _ceritaFontSize = Math.min(40, Math.max(16, _ceritaFontSize + delta));
  document.getElementById("cerita-font-label").textContent =
    _ceritaFontSize + "px";
  document.querySelectorAll(".cerita-para").forEach((p) => {
    p.style.fontSize = _ceritaFontSize + "px";
  });
}

/* ── Progress ──────────────────────────────────────────────── */
function updateCeritaProgress() {
  const sc = document.getElementById("cerita-scroll-container");
  const max = sc.scrollHeight - sc.clientHeight;
  const pct = max <= 0 ? 100 : Math.round((sc.scrollTop / max) * 100);
  document.getElementById("cerita-progress-fill").style.width = pct + "%";

  const badge = document.getElementById("cerita-prog-badge");
  const label = document.getElementById("cerita-progress-label");
  if (pct >= 95) {
    label.textContent = "Reset";
    badge.classList.add("done");
    saveCeritaDone();
  } else {
    label.textContent = pct + "%";
    badge.classList.remove("done");
  }
}

async function saveCeritaDone() {
  if (!currentUser || !currentCeritaKey) return;
  await supa
    .from("cerita_progress")
    .upsert(
      {
        user_id: currentUser.id,
        cerita_key: currentCeritaKey,
        scroll_pct: 100,
        is_done: true,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,cerita_key" },
    );
  updateCeritaDashboard();
}

async function loadCeritaProgress(key) {
  if (!currentUser) return;
  const { data } = await supa
    .from("cerita_progress")
    .select("scroll_pct, is_done")
    .eq("user_id", currentUser.id)
    .eq("cerita_key", key)
    .single();
  if (data && data.scroll_pct > 0) {
    // Restore posisi scroll
    const sc = document.getElementById("cerita-scroll-container");
    const pct = data.scroll_pct / 100;
    setTimeout(() => {
      sc.scrollTop = (sc.scrollHeight - sc.clientHeight) * pct;
      updateCeritaProgress();
    }, 100);
  }
}

/* ── Reset Progress ────────────────────────────────────────── */
async function resetCeritaProgress() {
  if (!currentCeritaKey) return;
  // Reset scroll ke atas
  const sc = document.getElementById("cerita-scroll-container");
  if (sc) sc.scrollTop = 0;
  // Reset badge
  const badge = document.getElementById("cerita-prog-badge");
  const label = document.getElementById("cerita-progress-label");
  if (badge) badge.classList.remove("done");
  if (label) label.textContent = "0%";
  document.getElementById("cerita-progress-fill").style.width = "0%";
  // Hapus dari DB
  if (currentUser) {
    await supa
      .from("cerita_progress")
      .delete()
      .eq("user_id", currentUser.id)
      .eq("cerita_key", currentCeritaKey);
    updateCeritaDashboard();
  }
}

/* ── Tutup & Kembali ───────────────────────────────────────── */
function closeCerita() {
  if (_ceritaScrollIv) {
    clearInterval(_ceritaScrollIv);
    _ceritaScrollIv = null;
  }
  _ceritaScrolling = false;
  document.removeEventListener("click", closeCeritaPopups);
  backToLayer("layer-cerita");
}

/* ── Update Dashboard Card ─────────────────────────────────── */
async function updateCeritaDashboard() {
  if (!currentUser) return;

  // Ambil total dari cache atau langsung DB kalau cache belum ada
  let total = _ceritaSetsCache ? _ceritaSetsCache.length : null;
  if (total === null) {
    const { count } = await supa
      .from("cerita_sets")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true);
    total = count ?? 0;
  }

  const { data } = await supa
    .from("cerita_progress")
    .select("cerita_key")
    .eq("user_id", currentUser.id)
    .eq("is_done", true);
  const done = data ? data.length : 0;

  const valEl = document.getElementById("mc-cerita-val");
  const fillEl = document.getElementById("mc-cerita-fill");
  if (valEl) valEl.textContent = `${done} / ${total}`;
  if (fillEl && total) fillEl.style.width = (done / total) * 100 + "%";
}

/* ── Render List Cerita (layer) ────────────────────────────── */
async function renderCeritaList() {
  const grid = document.getElementById("cerita-list-grid");
  if (!grid) return;

  if (!_ceritaSetsCache) {
    grid.innerHTML =
      '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
    const { data, error } = await supa
      .from("cerita_sets")
      .select(
        "key, title, title_zh, description, badge, hsk_level, total_chars, sort_order",
      )
      .eq("is_published", true)
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });
    if (error || !data) {
      grid.innerHTML = `<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat cerita</div>`;
      return;
    }
    _ceritaSetsCache = data;
  }

  // Ambil progress user
  let doneKeys = new Set();
  if (currentUser) {
    const { data: prog } = await supa
      .from("cerita_progress")
      .select("cerita_key")
      .eq("user_id", currentUser.id)
      .eq("is_done", true);
    if (prog) prog.forEach((p) => doneKeys.add(p.cerita_key));
  }

  grid.innerHTML = _ceritaSetsCache
    .map((s) => {
      const hsk = `hsk${s.hsk_level}`;
      const isDone = doneKeys.has(s.key);
      const doneTag = isDone
        ? `<span class="item-done-tag">✓ Selesai</span>`
        : "";
      const chars = s.total_chars ? `${s.total_chars} karakter` : "—";
      return `<div class="item-card" data-hsk="${hsk}" onclick="startCerita('${s.key}')">
      <div class="item-card-top"><span class="day-badge">${s.badge}</span>${doneTag}</div>
      <div class="item-title">${s.title}</div>
      <div class="item-desc">${s.description || ""}</div>
      ${s.title_zh ? `<div style="font-size:13px;color:var(--dim2);font-family:'Noto Sans SC',sans-serif;margin-top:2px;">${s.title_zh}</div>` : ""}
      <div class="item-meta"><span class="item-date">${chars}</span><button class="btn-open" onclick="event.stopPropagation();startCerita('${s.key}')">Baca →</button></div>
    </div>`;
    })
    .join("");

  // Apply HSK filter aktif
  const activePill = document.querySelector(
    "#hsk-filter-cerita .hsk-pill.active",
  );
  if (activePill) {
    const txt = activePill.textContent.trim().toLowerCase().replace(/\s+/g, "");
    filterHSK("cerita", txt === "semua" ? "all" : txt, activePill);
  }
}

/* ── Hook ke openLayer ─────────────────────────────────────── */
// Tambahkan di navigation.js: if (id === "layer-cerita") renderCeritaList();
// atau panggil manual di onclick dashboard card