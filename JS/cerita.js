/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   CERITA.JS — Baca Cerita (Reading Mode)
   Fitur: Teks Hanzi tanpa pinyin, auto-scroll, zoom font,
          tap kata ❯❯ popup pinyin & arti, progress per user
   ============================================================ */

let currentCeritaKey = null;
let currentCeritaData = null; // { title, title_zh, paragraphs:[], vocab:{} }
let _ceritaCache = {};
let _ceritaSetsCache = null;

/* ── Comprehension Quiz State ── */
let _cqItems = []; // 3 soal hasil generate AI
let _cqIdx = 0; // soal aktif
let _cqCorrect = 0;
let _cqAnswered = false;
let _cqLoading = false;

let _ceritaScrolling = false;
let _ceritaScrollIv = null;
let _ceritaSpeed = 1;
let _ceritaFontSize = 22;
let _ceritaResetting = false; // block save saat reset sedang berjalan

/* ── Guard: hentikan semua aktivitas cerita ─────────────────
   Dipanggil dari closeCerita(), visibilitychange, dan pagehide
   supaya suara PASTI berhenti di semua jalur keluar.
   ─────────────────────────────────────────────────────────── */
function _ceritaStopAll() {
  // Hentikan auto-scroll
  if (_ceritaScrollIv) {
    cancelAnimationFrame(_ceritaScrollIv);
    _ceritaScrollIv = null;
  }
  _ceritaScrolling = false;

  // Hentikan speech via cancelTTS() — reset state + cancel ganda
  cancelTTS();
}

/* ── Pasang listener global sekali saat modul dimuat ────────
   visibilitychange: tab di-minimize/pindah tab ❯❯ suara berhenti
   pagehide       : navigasi keluar halaman (termasuk Android back)
   ─────────────────────────────────────────────────────────── */
document.addEventListener("visibilitychange", () => {
  if (document.hidden && currentCeritaKey) {
    _ceritaStopAll();
  }
});

window.addEventListener("pagehide", () => {
  _ceritaStopAll();
});

/* ── cerita_scores helper (pakai user_scores, type="cerita") ──
   score = scroll_pct (0–100), 100 = selesai
   ─────────────────────────────────────────────────────────── */
const ceritaScores = {}; // key ❯❯ scroll_pct

async function _ceritaUpsertScore(key, pct) {
  if (!currentUser) return;
  ceritaScores[key] = pct;
  _recordDailyStreak();
  // showXPToast TIDAK dipanggil di sini — hanya dipanggil saat pertama kali selesai
  await supa.from("user_scores").upsert(
    {
      user_id: currentUser.id,
      type: "cerita",
      key,
      score: pct,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,type,key" },
  );
}

async function _ceritaDeleteScore(key) {
  if (!currentUser) return;
  delete ceritaScores[key];
  await supa
    .from("user_scores")
    .delete()
    .eq("user_id", currentUser.id)
    .eq("type", "cerita")
    .eq("key", key);
}

/* Dipanggil dari loadScores() di dashboard.js setelah fetch user_scores.
   Tambahkan di loadScores():
     if (row.type === "cerita") ceritaScores[row.key] = row.score;
   Dan di akhir loadScores():
     updateCeritaDashboard();
     if (_ceritaSetsCache) renderCeritaList();
*/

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
  // Hentikan semua aktivitas sesi sebelumnya SEBELUM ganti key
  _ceritaStopAll();

  currentCeritaKey = key;

  closeLayer("layer-cerita", true);
  showScreen("cerita-screen");

  // Reset state
  _ceritaSpeed = 1;
  _ceritaFontSize = 22;
  _ceritaLastSavedPct = -1;

  // Loading state
  document.getElementById("cerita-title").textContent = "Memuat...";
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
  if (currentCeritaData.title_zh) {
    document.getElementById("cerita-title-zh").textContent =
      currentCeritaData.title_zh;
    document.getElementById("cerita-title-zh").style.display = "";
  } else {
    document.getElementById("cerita-title-zh").style.display = "none";
  }

  renderCeritaBody();

  // Reset scroll ke 0 SETELAH konten di-render — cegah browser scroll anchoring
  // mempertahankan posisi scroll dari cerita sebelumnya
  const sc = document.getElementById("cerita-scroll-container");
  if (sc) {
    sc.style.overflowAnchor = "none"; // matikan scroll anchoring sementara
    sc.scrollTop = 0;
    // Kembalikan setelah satu frame supaya tidak mengganggu UX scroll normal
    requestAnimationFrame(() => {
      sc.style.overflowAnchor = "";
    });
  }

  _restoreCeritaProgress(key);
}

/* ── Render Body Teks ──────────────────────────────────────── */
function renderCeritaBody() {
  const vocab = currentCeritaData.vocab;
  const body = document.getElementById("cerita-body");
  const vocabWords = Object.keys(vocab).sort((a, b) => b.length - a.length);

  /* Reset/sembunyikan panel quiz dari sesi sebelumnya */
  const oldPanel = document.getElementById("cerita-cq-panel");
  if (oldPanel) oldPanel.style.display = "none";

  body.innerHTML = currentCeritaData.paragraphs
    .map((para, pi) => {
      const marked = markVocab(para, vocabWords, vocab);
      return `<p class="cerita-para" style="font-size:${_ceritaFontSize}px;" id="cerita-para-${pi}">${marked}<button class="cerita-speak-btn" data-para="${pi}" title="Dengar paragraf ini">🔊</button></p>`;
    })
    .join("");

  /* ── Inject tombol Uji Pemahaman + panel di bawah paragraf terakhir ── */
  const quizBtnHtml = `
    <div class="cerita-quiz-trigger" id="cerita-quiz-trigger">
      <div class="cerita-quiz-divider"></div>
      <button class="cerita-quiz-btn" onclick="startCeritaQuiz()">
        <span class="cerita-quiz-btn-icon">📝</span>
        <span>Uji Pemahaman</span>
        <span class="cerita-quiz-btn-sub">3 soal tentang cerita ini</span>
      </button>
    </div>
    <div class="cerita-cq-panel" id="cerita-cq-panel" style="display:none;"></div>`;
  body.insertAdjacentHTML("beforeend", quizBtnHtml);

  body.querySelectorAll(".cerita-speak-btn").forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      // Hanya bicara jika masih di halaman cerita
      if (!currentCeritaKey) return;
      const pi = parseInt(btn.dataset.para);
      const rawText = currentCeritaData.paragraphs[pi];
      if (rawText) speakMandarin(rawText, 0.8);
    });
  });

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

  // FIX: remove dulu sebelum add supaya listener tidak menumpuk
  document.removeEventListener("click", closeCeritaPopups);
  document.addEventListener("click", closeCeritaPopups);
}

function closeCeritaPopups() {
  document
    .querySelectorAll(".cerita-popup")
    .forEach((p) => (p.style.display = "none"));
}

/* ── Tandai Kata Kosakata dalam Teks ──────────────────────── */
function markVocab(text, vocabWords, vocab) {
  let result = text;
  const placeholders = {};
  let pidx = 0;

  vocabWords.forEach((word) => {
    const v = vocab[word];
    const pid = `__HL${pidx++}__`;
    // FIX: onclick popup-speak pakai guard currentCeritaKey
    const tag = `<span class="cerita-hl" style="position:relative;display:inline-block;">${word}<span class="cerita-popup"><span class="cerita-py">${v.pinyin}</span><span class="cerita-ar">${v.arti}</span><button class="cerita-popup-speak" onclick="event.stopPropagation();if(currentCeritaKey)speakMandarin('${word}',0.8)" title="Dengar">🔊</button></span></span>`;
    result = result.split(word).join(pid);
    placeholders[pid] = tag;
  });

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

    // Gunakan requestAnimationFrame agar scroll smooth & sinkron dengan refresh layar
    let lastTs = null;
    let scrollAccum = 0; // akumulator float supaya nilai desimal tidak hilang
    // Simpan key sesi saat RAF dimulai — guard supaya closure lama tidak
    // terus berjalan kalau user sudah pindah ke cerita lain
    const _rafSessionKey = currentCeritaKey;
    function _ceritaRAF(ts) {
      // Hentikan jika di-pause/stop ATAU user sudah buka cerita lain
      if (!_ceritaScrolling || currentCeritaKey !== _rafSessionKey) return;

      if (lastTs !== null) {
        const delta = ts - lastTs; // ms sejak frame sebelumnya
        // Akumulasi px sebagai float, baru apply ke scrollTop sebagai integer
        scrollAccum += (_ceritaSpeed / 30) * delta;
        const step = Math.floor(scrollAccum);
        if (step >= 1) {
          sc.scrollTop += step;
          scrollAccum -= step;
          updateCeritaProgress();
        }

        if (sc.scrollTop >= sc.scrollHeight - sc.clientHeight) {
          _ceritaScrolling = false;
          _ceritaScrollIv = null;
          scrollAccum = 0;
          playIcon.textContent = "▶";
          playLabel.textContent = "Auto-scroll";
          return; // selesai, hentikan loop
        }
      }

      lastTs = ts;
      _ceritaScrollIv = requestAnimationFrame(_ceritaRAF);
    }

    _ceritaScrollIv = requestAnimationFrame(_ceritaRAF);
  } else {
    if (_ceritaScrollIv) {
      cancelAnimationFrame(_ceritaScrollIv);
      _ceritaScrollIv = null;
    }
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

let _ceritaLastSavedPct = -1;

function updateCeritaProgress() {
  const sc = document.getElementById("cerita-scroll-container");
  if (!sc) return;
  const max = sc.scrollHeight - sc.clientHeight;
  // Guard: kalau max <= 0 artinya DOM belum selesai layout — jangan anggap selesai
  if (max <= 0) return;
  const pct = Math.round((sc.scrollTop / max) * 100);

  document.getElementById("cerita-progress-fill").style.width = pct + "%";

  const badge = document.getElementById("cerita-prog-badge");
  const label = document.getElementById("cerita-progress-label");

  if (pct >= 95) {
    if (label) label.textContent = "Reset";
    if (badge) badge.classList.add("done");
    // Hanya simpan & tampilkan toast sekali waktu pertama kali selesai
    if (_ceritaLastSavedPct < 95 && !_ceritaResetting) {
      _ceritaLastSavedPct = 100;
      showXPToast(36, "Cerita selesai"); // ❮❮ toast hanya muncul di sini
      _saveCeritaScore(100).catch(console.error);
    }
  } else {
    if (label) label.textContent = pct + "%";
    if (badge) badge.classList.remove("done");
    // Simpan setiap kenaikan 5% — tanpa toast
    if (pct - _ceritaLastSavedPct >= 5) {
      _ceritaLastSavedPct = pct;
      _saveCeritaScore(pct).catch(console.error);
    }
  }
}

async function _saveCeritaScore(pct) {
  if (!currentCeritaKey || _ceritaResetting) return;
  await _ceritaUpsertScore(currentCeritaKey, pct);
  updateCeritaDashboard();
  if (_ceritaSetsCache) renderCeritaList();
}

/* Restore posisi scroll dari ceritaScores saat buka cerita */
function _restoreCeritaProgress(key) {
  const pct = ceritaScores[key];
  // Kalau cerita ini belum pernah dibuka atau sudah di-reset, skip
  if (!pct || pct <= 0) return;
  // Kalau cerita sudah selesai (100%), tidak perlu restore scroll ke bawah.
  // Biarkan user mulai dari atas — ini juga mencegah auto-scroll ke bawah
  // saat membuka ulang cerita yang sudah selesai, yang memicu XP toast lagi.
  if (pct >= 100) return;
  const sc = document.getElementById("cerita-scroll-container");
  if (!sc) return;
  setTimeout(() => {
    // Guard: pastikan user masih di cerita yang sama saat setTimeout fire
    if (currentCeritaKey !== key) return;
    const max = sc.scrollHeight - sc.clientHeight;
    // Guard: DOM belum selesai layout — jangan set scroll supaya tidak salah hitung
    if (max <= 0) return;
    sc.scrollTop = (max * pct) / 100;
    const realPct = Math.round((sc.scrollTop / max) * 100);
    document.getElementById("cerita-progress-fill").style.width = realPct + "%";
    const badge = document.getElementById("cerita-prog-badge");
    const label = document.getElementById("cerita-progress-label");
    if (realPct >= 95) {
      if (label) label.textContent = "Reset";
      if (badge) badge.classList.add("done");
    } else {
      if (label) label.textContent = realPct + "%";
      if (badge) badge.classList.remove("done");
    }
    _ceritaLastSavedPct = realPct;
  }, 120);
}

/* ── Confirm Reset (ikut pola grammar confirmGramRestart) ──── */
function confirmCeritaReset() {
  const titleEl = document.getElementById("retry-confirm-title");
  const descEl = document.getElementById("retry-confirm-desc");
  const warningEl = document.getElementById("retry-confirm-warning");
  const btnEl = document.getElementById("retry-confirm-btn");
  const modalEl = document.getElementById("retry-confirm-modal");

  if (titleEl) titleEl.textContent = "Reset Progress Cerita?";
  if (descEl)
    descEl.textContent = "Progress membaca cerita ini akan direset ke awal.";
  if (warningEl)
    warningEl.textContent =
      "⚠️ Progress akan dihapus dan cerita mulai dari awal.";
  if (btnEl) {
    btnEl.onclick = () => {
      closeRetryConfirm();
      _doCeritaReset();
    };
  }
  if (modalEl) modalEl.classList.add("active");
}

/* ── Eksekusi Reset (dipanggil setelah confirm) ────────────── */
function _doCeritaReset() {
  if (!currentCeritaKey) return;

  // Block onscroll dari nulis score baru selama reset
  _ceritaResetting = true;

  // Hentikan auto-scroll supaya interval tidak terus nulis score
  if (_ceritaScrollIv) {
    cancelAnimationFrame(_ceritaScrollIv);
    _ceritaScrollIv = null;
    _ceritaScrolling = false;
    document.getElementById("cerita-play-icon").textContent = "▶";
    document.getElementById("cerita-play-label").textContent = "Auto-scroll";
  }

  // Hapus dari memory dulu (sync) — supaya updateCeritaDashboard langsung benar
  delete ceritaScores[currentCeritaKey];

  // Reset UI
  const badge = document.getElementById("cerita-prog-badge");
  const label = document.getElementById("cerita-progress-label");
  if (badge) badge.classList.remove("done");
  if (label) label.textContent = "0%";
  document.getElementById("cerita-progress-fill").style.width = "0%";
  // Set ke 100 dulu supaya kondisi _ceritaLastSavedPct < 95
  // tidak terpenuhi kalau onscroll terpicu sebelum scrollTop settle ke 0.
  _ceritaLastSavedPct = 100;

  // Reset scroll ke atas — ini bisa memicu event onscroll
  const sc = document.getElementById("cerita-scroll-container");
  if (sc) sc.scrollTop = 0;

  // Sekarang aman reset ke -1 karena scrollTop sudah 0 (pct = 0, bukan 95+)
  _ceritaLastSavedPct = -1;

  // Perbarui dashboard & list segera (pakai memory yang sudah dihapus)
  updateCeritaDashboard();
  if (_ceritaSetsCache) renderCeritaList();

  // Hapus dari DB (fire-and-forget)
  if (currentUser) {
    supa
      .from("user_scores")
      .delete()
      .eq("user_id", currentUser.id)
      .eq("type", "cerita")
      .eq("key", currentCeritaKey)
      .then(() => {});
  }

  // Angkat flag setelah scroll settle (cegah onscroll spurious)
  setTimeout(() => {
    _ceritaResetting = false;
  }, 500);
}

/* ══════════════════════════════════════════════════════════════
   COMPREHENSION QUIZ — Generate via Claude API
══════════════════════════════════════════════════════════════ */

/* ── Entry: buka panel quiz ── */
async function startCeritaQuiz() {
  if (_cqLoading) return;

  const panel = document.getElementById("cerita-cq-panel");
  if (!panel) return;

  // Reset state
  _cqItems = [];
  _cqIdx = 0;
  _cqCorrect = 0;
  _cqAnswered = false;

  // Tampilkan panel + loading
  panel.style.display = "block";
  panel.scrollIntoView({ behavior: "smooth", block: "start" });
  _cqRenderLoading();

  // Generate soal
  _cqLoading = true;
  try {
    _cqItems = await _cqGenerate();
  } catch (e) {
    console.warn("_cqGenerate error:", e);
    _cqItems = [];
  }
  _cqLoading = false;

  if (!_cqItems.length) {
    panel.innerHTML = `<div class="cq-error">Gagal membuat soal. Coba lagi nanti.</div>`;
    return;
  }

  _cqRenderQuestion();
}

/* ── Generate soal via Claude API ── */
async function _cqGenerate() {
  if (!currentCeritaData) return [];

  const fullText = currentCeritaData.paragraphs.join(" ");
  // Batasi panjang teks agar tidak melebihi token limit
  const excerpt = fullText.slice(0, 1200);

  const prompt = `Kamu adalah guru Bahasa Mandarin. Buat tepat 3 soal pilihan ganda tentang isi cerita berikut.

Cerita: "${excerpt}"

Aturan WAJIB:
- Setiap soal harus bisa dijawab HANYA dari isi cerita di atas
- Pertanyaan dalam Bahasa Indonesia yang singkat
- Setiap soal punya tepat 3 pilihan jawaban (a, b, c)
- Satu jawaban benar, dua pengecoh masuk akal
- correctIndex adalah 0, 1, atau 2 (index array)
- Sertakan penjelasan singkat (1 kalimat) mengapa jawaban benar

Balas HANYA dengan JSON valid ini, tidak ada teks lain:
{"questions":[{"q":"...","options":["...","...","..."],"correctIndex":0,"explanation":"..."},{"q":"...","options":["...","...","..."],"correctIndex":1,"explanation":"..."},{"q":"...","options":["...","...","..."],"correctIndex":2,"explanation":"..."}]}`;

  const resp = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      messages: [{ role: "user", content: prompt }],
    }),
  });

  const data = await resp.json();
  const raw = (data.content || []).map((b) => b.text || "").join("");

  // Strip markdown fences kalau ada
  const clean = raw.replace(/```json|```/gi, "").trim();
  const parsed = JSON.parse(clean);
  return parsed.questions || [];
}

/* ── Render: loading ── */
function _cqRenderLoading() {
  const panel = document.getElementById("cerita-cq-panel");
  if (!panel) return;
  panel.innerHTML = `
    <div class="cq-header">
      <span class="cq-badge">Uji Pemahaman</span>
    </div>
    <div class="cq-loading">
      <span class="spinner"></span> Menyiapkan soal...
    </div>`;
}

/* ── Render: soal aktif ── */
function _cqRenderQuestion() {
  const panel = document.getElementById("cerita-cq-panel");
  if (!panel || !_cqItems.length) return;

  const q = _cqItems[_cqIdx];
  const pct = (((_cqIdx + 1) / _cqItems.length) * 100).toFixed(0);
  _cqAnswered = false;

  panel.innerHTML = `
    <div class="cq-header">
      <span class="cq-badge">Uji Pemahaman</span>
      <span class="cq-counter">${_cqIdx + 1} / ${_cqItems.length}</span>
    </div>
    <div class="cq-prog"><div class="cq-prog-fill" style="width:${pct}%"></div></div>
    <div class="cq-qnum">Soal ${_cqIdx + 1}</div>
    <div class="cq-qtext">${q.q}</div>
    <div class="cq-opts" id="cq-opts">
      ${q.options
        .map(
          (opt, i) => `
        <button class="cq-opt" id="cq-opt-${i}" onclick="_cqAnswer(${i})">
          <span class="cq-opt-lbl">${["A", "B", "C"][i]}</span>
          <span>${opt}</span>
        </button>`,
        )
        .join("")}
    </div>
    <div class="cq-feedback" id="cq-feedback"></div>
    <div class="cq-nav">
      <button class="cq-next-btn" id="cq-next" onclick="_cqNext()" disabled>
        ${_cqIdx === _cqItems.length - 1 ? "Lihat Hasil" : "Lanjut →"}
      </button>
    </div>`;
}

/* ── Jawab soal ── */
function _cqAnswer(selected) {
  if (_cqAnswered) return;
  _cqAnswered = true;

  const q = _cqItems[_cqIdx];
  const correct = selected === q.correctIndex;
  if (correct) _cqCorrect++;

  // Warnai semua opsi
  for (let i = 0; i < q.options.length; i++) {
    const btn = document.getElementById("cq-opt-" + i);
    if (!btn) continue;
    btn.disabled = true;
    if (i === q.correctIndex) btn.classList.add("cq-opt--correct");
    else if (i === selected && !correct) btn.classList.add("cq-opt--wrong");
  }

  // Feedback
  const fb = document.getElementById("cq-feedback");
  if (fb) {
    fb.className = "cq-feedback cq-feedback--" + (correct ? "ok" : "err");
    fb.innerHTML =
      (correct ? "✓ Benar! " : "✗ Salah. ") + (q.explanation || "");
  }

  // Enable next
  const next = document.getElementById("cq-next");
  if (next) next.disabled = false;

  // Simpan hasil ke DB (fire-and-forget)
  _cqSaveResult(correct).catch(console.warn);
}

/* ── Simpan hasil per soal ke user_scores ──
   type="cerita_quiz", key=ceritaKey, score=persen benar kumulatif
── */
async function _cqSaveResult(isCorrect) {
  if (!currentUser || !currentCeritaKey) return;
  // Hitung skor sementara (sampai soal saat ini)
  const answered = _cqIdx + 1;
  const score = Math.round((_cqCorrect / answered) * 100);
  try {
    await supa.from("user_scores").upsert(
      {
        user_id: currentUser.id,
        type: "cerita_quiz",
        key: currentCeritaKey,
        score,
        meta: { correct: _cqCorrect, total: _cqItems.length },
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,type,key" },
    );
  } catch (e) {
    console.warn("_cqSaveResult:", e);
  }
}

/* ── Lanjut ke soal berikutnya atau tampilkan hasil ── */
function _cqNext() {
  _cqIdx++;
  if (_cqIdx >= _cqItems.length) {
    _cqShowDone();
    return;
  }
  _cqRenderQuestion();
}

/* ── Done screen ── */
function _cqShowDone() {
  const panel = document.getElementById("cerita-cq-panel");
  if (!panel) return;

  const pct = Math.round((_cqCorrect / _cqItems.length) * 100);
  const wrong = _cqItems.length - _cqCorrect;
  const emoji = pct >= 80 ? "🎉" : pct >= 60 ? "💪" : "📚";
  const title =
    pct >= 80 ? "Hebat!" : pct >= 60 ? "Lumayan!" : "Terus Berlatih!";

  panel.innerHTML = `
    <div class="cq-header">
      <span class="cq-badge">Uji Pemahaman</span>
    </div>
    <div class="cq-done">
      <div class="cq-done-emoji">${emoji}</div>
      <div class="cq-done-title">${title}</div>
      <div class="cq-done-sub">${_cqCorrect} dari ${_cqItems.length} soal benar</div>
      <div class="fc-done-chips">
        <div class="fc-done-chip fc-done-chip--hafal">
          <span class="fc-done-chip-num">${_cqCorrect}</span>
          <span class="fc-done-chip-lbl">Benar</span>
        </div>
        <div class="fc-done-chip fc-done-chip--lupa">
          <span class="fc-done-chip-num">${wrong}</span>
          <span class="fc-done-chip-lbl">Salah</span>
        </div>
        <div class="fc-done-chip fc-done-chip--pct">
          <span class="fc-done-chip-num">${pct}%</span>
          <span class="fc-done-chip-lbl">Skor</span>
        </div>
      </div>
      <div class="fc-done-divider"></div>
      <div class="fc-done-actions">
        <button class="fc-done-btn" onclick="startCeritaQuiz()">🔀 Coba Lagi</button>
        <button class="fc-done-btn" onclick="_cqClose()">Tutup</button>
      </div>
    </div>`;

  const xp = pct >= 80 ? 20 : pct >= 60 ? 12 : 6;
  if (typeof showXPToast === "function") showXPToast(xp, "Uji Pemahaman");
}

/* ── Tutup panel quiz ── */
function _cqClose() {
  const panel = document.getElementById("cerita-cq-panel");
  if (panel) panel.style.display = "none";
}

/* ── Tutup & Kembali ───────────────────────────────────────── */
function closeCerita() {
  // Hentikan scroll & suara via guard terpusat
  _ceritaStopAll();

  // Hapus listener popup dari document
  document.removeEventListener("click", closeCeritaPopups);

  // Reset key supaya _saveCeritaScore & speakMandarin inline tidak jalan setelah keluar
  currentCeritaKey = null;
  currentCeritaData = null;

  backToLayer("layer-cerita");
}

/* ── Update Dashboard Card ─────────────────────────────────── */
async function updateCeritaDashboard() {
  let total = _ceritaSetsCache ? _ceritaSetsCache.length : null;
  if (total === null) {
    const { count } = await supa
      .from("cerita_sets")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true);
    total = count ?? 0;
  }

  // Selesai = score >= 95
  const done = Object.keys(ceritaScores).filter(
    (k) => ceritaScores[k] >= 95,
  ).length;

  const valEl = document.getElementById("mc-cerita-val");
  const fillEl = document.getElementById("mc-cerita-fill");
  if (valEl) valEl.textContent = `${done} / ${total}`;
  if (fillEl && total) fillEl.style.width = (done / total) * 100 + "%";

  // Perbarui act-list di dashboard jika renderProgList tersedia
  if (typeof renderProgList === "function") renderProgList();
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

  grid.innerHTML = _ceritaSetsCache
    .map((s) => {
      const hsk = `hsk${s.hsk_level}`;
      const pct = ceritaScores[s.key];
      const isDone = pct !== undefined && pct >= 95;
      const inProgress = pct !== undefined && pct > 0 && pct < 95;
      const doneTag = isDone
        ? `<span class="item-done-tag">✓ Selesai</span>`
        : inProgress
          ? `<span class="item-done-tag" style="opacity:.65">${pct}%</span>`
          : "";
      const chars = s.total_chars ? `${s.total_chars} karakter` : "—";
      return `<div class="item-card" data-hsk="${hsk}" onclick="startCerita('${s.key}')">
      <div class="item-card-top"><span class="day-badge">${s.badge}</span>${doneTag}</div>
      <div class="item-title">${s.title}</div>
      ${s.title_zh ? `<div style="font-size:13px;color:var(--dim2);font-family:'Noto Sans SC',sans-serif;margin-top:2px;">${s.title_zh}</div>` : ""}
      <div class="item-meta"><span class="item-date">${chars}</span><button class="btn-open" onclick="event.stopPropagation();startCerita('${s.key}')">Baca</button></div>
    </div>`;
    })
    .join("");

  const activeItem = document.querySelector(
    "#hsk-filter-cerita .hsk-dropdown-item.active",
  );
  if (activeItem) {
    filterHSK("cerita", activeItem.dataset.level || "all", null);
  } else {
    const activePill = document.querySelector(
      "#hsk-filter-cerita .hsk-pill.active",
    );
    if (activePill) {
      const txt = activePill.textContent
        .trim()
        .toLowerCase()
        .replace(/\s+/g, "");
      filterHSK("cerita", txt === "semua" ? "all" : txt, activePill);
    }
  }
}

/* ── Helper untuk dashboard renderProgList ─────────────────────
   Mengembalikan array item progress cerita yang bisa dirender
   oleh dashboard.js di act-list dengan data-type="cerita".
   Dipanggil dari renderProgList() setelah _ceritaSetsCache terisi.
   Format: [{ key, title, title_zh, pct, done }]
   ─────────────────────────────────────────────────────────── */
function getCeritaProgItems() {
  if (!_ceritaSetsCache) return [];
  return _ceritaSetsCache.map((s) => {
    const pct = ceritaScores[s.key];
    return {
      key: s.key,
      title: s.title,
      title_zh: s.title_zh || "",
      pct: pct ?? 0,
      done: pct !== undefined && pct >= 95,
    };
  });
}
