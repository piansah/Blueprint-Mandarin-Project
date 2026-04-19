/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   DASHBOARD.JS — Scores, Stats, Progress, Activity List
   ============================================================ */

/* ── localStorage Helpers ── */
function lsGet(key, fallback = null) {
  try { const v = localStorage.getItem(key); return v !== null ? JSON.parse(v) : fallback; }
  catch { return fallback; }
}
function lsSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { console.warn("[ls] set error:", key, e); }
}
function lsRemove(key) {
  try { localStorage.removeItem(key); } catch (e) { console.warn("[ls] remove error:", key, e); }
}

/* ── Score Objects ── */
const quizScores = {};
const quizMeta = {}; // { [key]: { allQ, answered } } — dari Supabase
const kalMeta = {}; // { [key]: { kalQ, kalAnswered } } — dari Supabase
const kalScores = {};

/* ── Cache for DB sets ── */
let _quizSetsCache = null;
let _kalSetsCache = null;
let _hanziSetsCache = null;

/* ── Score Objects ── */
// hanziScores: { [key]: score (0-100) } — diisi dari Supabase saat loadScores()
const hanziScores = {};

// fcScores: { [key]: xp } — XP per deck flashcard, type="fc_session"
const fcScores = {};

// nadaScores: { [key]: xp } — XP per sesi latihan nada, type="nada_session"
const nadaScores = {};

// speakingScores: { [key]: xp } — XP per sesi speaking, type="speaking_session"
const speakingScores = {};
// ceritaQuizScores: { [key]: score } — skor quiz pemahaman cerita
const ceritaQuizScores = {};

/* ── Streak Cache ── */
let _currentStreak = 0;
let _streakDates = new Set(); // simpan dates agar _renderStreak bisa akses
let _streakLoading = false; // guard: cegah race condition loadStreak paralel
// flag untuk mencegah double save

/* ── Unlock Notification Cache (untuk Kalimat & Hanzi) ── */
let _lastUnlockNotifiedKal = new Set();
let _lastUnlockNotifiedHan = new Set();

/* ── Ambil tanggal hari ini berdasarkan timezone lokal browser user ── */
function _todayWIB() {
  return new Date().toLocaleDateString("en-CA"); // format YYYY-MM-DD, timezone lokal
}

/* ── Render Heatmap Aktivitas ── */
async function renderHeatmap(prefetchedDates) {
  await new Promise((r) => requestAnimationFrame(r));
  const wrap = document.getElementById("heatmap-wrap");
  const streakLabel = document.getElementById("heatmap-streak-label");
  if (!wrap) return;

  // Hitung jumlah kolom (minggu) yang muat di container
  const CELL = 11; // px lebar kotak
  const GAP = 3; // px gap antar kotak
  const containerW =
    wrap.getBoundingClientRect().width || wrap.offsetWidth || 300;
  const WEEKS = Math.floor((containerW + GAP) / (CELL + GAP));
  const TOTAL_DAYS = WEEKS * 7;

  // Gunakan data yang sudah di-fetch loadStreak() jika tersedia — hindari double-fetch
  let activeDates =
    prefetchedDates instanceof Set ? prefetchedDates : new Set();
  if (!(prefetchedDates instanceof Set) && currentUser) {
    const since = (() => {
      const d = new Date();
      d.setDate(d.getDate() - TOTAL_DAYS - 7);
      return d.toISOString().slice(0, 10);
    })();
    const { data } = await supa
      .from("daily_streaks")
      .select("date")
      .eq("user_id", currentUser.id)
      .gte("date", since);
    if (data) data.forEach((r) => activeDates.add(r.date));
  }

  const today = _todayWIB();
  const todayDate = new Date(today);

  // Ujung kanan = Sabtu minggu ini (atau hari ini jika sudah Sabtu)
  const dayOfWeek = todayDate.getDay();
  const daysToSat = 6 - dayOfWeek;
  const endDate = new Date(todayDate);
  endDate.setDate(endDate.getDate() + daysToSat);

  // Kumpulkan info bulan per kolom untuk label
  const MONTH_SHORT = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "Mei",
    "Jun",
    "Jul",
    "Agu",
    "Sep",
    "Okt",
    "Nov",
    "Des",
  ];
  const monthLabels = []; // { colIdx, label }
  let lastMonth = -1;
  let lastLabelCol = -99;

  // Bangun data kolom
  const columns = [];
  for (let w = WEEKS - 1; w >= 0; w--) {
    const colIdx = WEEKS - 1 - w;
    const days = [];
    for (let d = 0; d < 7; d++) {
      const cellDate = new Date(endDate);
      cellDate.setDate(endDate.getDate() - (w * 7 + (6 - d)));
      const dateStr = cellDate.toISOString().slice(0, 10);
      days.push({ dateStr, month: cellDate.getMonth() });
    }
    // Label bulan muncul jika bulan berubah dan cukup jauh dari label sebelumnya
    const topMonth = days[0].month;
    if (topMonth !== lastMonth && colIdx - lastLabelCol >= 3) {
      monthLabels.push({ colIdx, label: MONTH_SHORT[topMonth] });
      lastLabelCol = colIdx;
      lastMonth = topMonth;
    }
    columns.push(days);
  }

  // Render grid dulu
  const grid = document.getElementById("heatmap-grid");
  if (!grid) return;
  grid.innerHTML = "";
  const colEls = []; // simpan referensi elemen kolom
  columns.forEach((days) => {
    const col = document.createElement("div");
    col.className = "heatmap-col";
    days.forEach(({ dateStr }) => {
      const isFuture = dateStr > today;
      const cell = document.createElement("div");
      cell.className = "heatmap-cell";
      if (isFuture) {
        cell.classList.add("hm-c0");
        cell.style.opacity = "0.3";
      } else if (activeDates.has(dateStr)) {
        cell.classList.add("hm-c3");
      } else {
        cell.classList.add("hm-c0");
      }
      if (dateStr === today) cell.classList.add("hm-today");
      col.appendChild(cell);
    });
    grid.appendChild(col);
    colEls.push(col);
  });

  // Render month labels — posisi dari kolom aktual setelah grid di-render
  const monthRow = document.getElementById("heatmap-months");
  if (monthRow) {
    monthRow.innerHTML = "";
    monthRow.style.position = "relative";
    monthRow.style.height = "12px";
    monthRow.style.width = "100%";
    await new Promise((r) => requestAnimationFrame(r)); // tunggu layout
    const gridRect = grid.getBoundingClientRect();
    monthLabels.forEach(({ colIdx, label }) => {
      const colEl = colEls[colIdx];
      if (!colEl) return;
      const colRect = colEl.getBoundingClientRect();
      const span = document.createElement("span");
      span.className = "heatmap-month-lbl";
      span.style.position = "absolute";
      span.style.left = colRect.left - gridRect.left + "px";
      span.textContent = label;
      monthRow.appendChild(span);
    });
  }

  // Update streak label — hanya tampil jika streak > 0
  if (streakLabel) {
    streakLabel.textContent = _currentStreak > 0 ? `🔥 ${_currentStreak}` : "";
  }

  // Update total hari belajar di stats
  const totalEl = document.getElementById("stat-total-days");
  if (totalEl && currentUser) {
    const { count } = await supa
      .from("daily_streaks")
      .select("date", { count: "exact", head: true })
      .eq("user_id", currentUser.id);
    if (count !== null) totalEl.textContent = count;
  }
}

/* ── Load Streak dari daily_streaks ── */
async function loadStreak() {
  if (!currentUser || _streakLoading) return;
  _streakLoading = true;
  try {
    // Batasi 400 hari — streak tidak perlu data lebih dari ~1 tahun
    const since = (() => {
      const d = new Date();
      d.setDate(d.getDate() - 400);
      return d.toISOString().slice(0, 10);
    })();

    const { data, error } = await supa
      .from("daily_streaks")
      .select("date")
      .eq("user_id", currentUser.id)
      .gte("date", since)
      .order("date", { ascending: false })
      .limit(400);

    if (error) {
      console.error("loadStreak:", error);
      return;
    }

    if (!data || data.length === 0) {
      _currentStreak = 0;
      _renderStreak();
      renderHeatmap(new Set());
      return;
    }

    const dates = new Set(data.map((r) => r.date));
    _streakDates = dates;
    const today = _todayWIB();
    const yesterday = (() => {
      const d = new Date(today);
      d.setDate(d.getDate() - 1);
      return d.toISOString().slice(0, 10);
    })();
    const startFrom = dates.has(today)
      ? today
      : dates.has(yesterday)
        ? yesterday
        : null;

    if (!startFrom) {
      _currentStreak = 0;
      _renderStreak();
      renderHeatmap(dates);
      return;
    }

    let streak = 0;
    const cur = new Date(startFrom);
    while (true) {
      const dateStr = cur.toISOString().slice(0, 10);
      if (dates.has(dateStr)) {
        streak++;
        cur.setDate(cur.getDate() - 1);
      } else break;
    }
    _currentStreak = streak;
    _renderStreak();
    renderHeatmap(dates);
  } finally {
    _streakLoading = false;
  }
}

/* ── Intensity tracker via localStorage ── */
function _incrementDayIntensity(date) {
  const key = "hm_intensity";
  const map = lsGet(key, {});
  map[date] = (map[date] || 0) + 1;
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 200);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  Object.keys(map).forEach((d) => { if (d < cutoffStr) delete map[d]; });
  lsSet(key, map);
}
function _getDayIntensity(date) {
  return lsGet("hm_intensity", {})[date] || 0;
}

/* ── Catat aktivitas hari ini ke daily_streaks ──
   Guard: cukup upsert & loadStreak sekali per hari.
   Kalau tanggal belum berubah sejak terakhir tercatat, skip upsert & fetch. */
let _streakRecordedDate = null; // format "YYYY-MM-DD" WIB
async function _recordDailyStreak() {
  if (!currentUser) return;
  const today = _todayWIB();
  _incrementDayIntensity(today);
  if (_streakRecordedDate === today) return; // sudah tercatat hari ini — skip
  _streakRecordedDate = today; // optimistic set agar panggilan paralel tidak dobel
  await supa
    .from("daily_streaks")
    .upsert(
      { user_id: currentUser.id, date: today },
      { onConflict: "user_id,date", ignoreDuplicates: true },
    );
  await loadStreak();
}

/* ── Update UI streak ── */
/* ── Update UI streak ── */
function _renderStreak() {
  // heatmap label (existing)
  const lbl = document.getElementById("heatmap-streak-label");
  if (lbl) lbl.textContent = _currentStreak > 0 ? `🔥 ${_currentStreak}` : "";

  // streak-banner: angka besar + stat skrg
  const bigEl = document.getElementById("streak-days-big");
  if (bigEl) bigEl.textContent = _currentStreak;
  // streak terbaik — hitung dari _streakDates
  const statBest = document.getElementById("streak-stat-best");
  if (statBest) statBest.textContent = _calcBestStreak(_streakDates);

  // konsistensi — hari aktif / total hari sejak pertama belajar
  const statKon = document.getElementById("streak-stat-kon");
  if (statKon) statKon.textContent = _calcKonsistensi(_streakDates) + "%";

  // 7 dot minggu ini
  _renderStreakDots(_streakDates);
}

function _calcBestStreak(dates) {
  if (!dates.size) return 0;
  const sorted = [...dates].sort();
  let best = 1,
    cur = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1]);
    const curr = new Date(sorted[i]);
    prev.setDate(prev.getDate() + 1);
    if (prev.toISOString().slice(0, 10) === sorted[i]) {
      cur++;
      if (cur > best) best = cur;
    } else {
      cur = 1;
    }
  }
  return best;
}

function _calcKonsistensi(dates) {
  if (!dates.size) return 0;
  const sorted = [...dates].sort();
  const first = new Date(sorted[0]);
  const today = new Date(_todayWIB());
  const totalDays = Math.round((today - first) / 86400000) + 1;
  return Math.round((dates.size / totalDays) * 100);
}

function _renderStreakDots(dates) {
  const row = document.getElementById("streak-dots-row");
  if (!row) return;
  const DAY_ID = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
  const today = new Date(_todayWIB());
  const todayStr = _todayWIB();

  // Mulai dari Senin minggu ini
  const dayOfWeek = today.getDay(); // 0=Min
  const monday = new Date(today);
  monday.setDate(today.getDate() - ((dayOfWeek + 6) % 7));

  row.innerHTML = "";
  for (let i = 0; i < 7; i++) {
    const d = new Date(monday);
    d.setDate(monday.getDate() + i);
    const dStr = d.toISOString().slice(0, 10);
    const isFuture = dStr > todayStr;
    const isToday = dStr === todayStr;
    const isDone = dates.has(dStr);

    const dot = document.createElement("div");
    dot.className = "s-dot" + (isToday ? " today" : isDone ? " done" : " miss");
    if (isFuture) dot.style.opacity = "0.3";

    dot.innerHTML = `
      <div class="s-dot-fill">
        <div class="s-dot-mark">${isToday ? "&#9679;" : isDone ? "&#10003;" : "&#8211;"}</div>
      </div>
      <div class="s-dot-day" ${isToday ? 'style="color:var(--gold);"' : ""}>${DAY_ID[d.getDay()]}</div>`;
    row.appendChild(dot);
  }
}
/* ══════════════════════════════════════════════
   LEVEL SYSTEM — berbasis total XP dinamis
══════════════════════════════════════════════ */

/* Bobot XP per tipe aktivitas — tier berdasarkan skor */
const XP_WEIGHT = {
  high: 36, // skor >= 80
  mid: 18, // skor >= 60
  low: 9, // skor < 60
  flat: 36, // hanzi & cerita (tidak ada skor persentase)
};

function _xpFromScore(score) {
  if (score >= 80) return XP_WEIGHT.high;
  if (score >= 60) return XP_WEIGHT.mid;
  return XP_WEIGHT.low;
}

/* ── Hitung XP user saat ini ── */
function _calcUserXP() {
  let xp = 0;
  Object.keys(quizScores).forEach((k) => (xp += _xpFromScore(quizScores[k])));
  Object.keys(kalScores).forEach((k) => (xp += _xpFromScore(kalScores[k])));
  Object.keys(gramScores).forEach((k) => (xp += _xpFromScore(gramScores[k])));
  Object.keys(hanziScores).forEach((k) => {
    if (hanziScores[k] >= 100) xp += XP_WEIGHT.flat;
  });
  Object.keys(ceritaScores).forEach((k) => {
    if (ceritaScores[k] >= 95) xp += XP_WEIGHT.flat;
  });
  // Batasi XP per sesi maksimal sesuai XP_WEIGHT.high (36)
  const capXP = (v) => Math.min(v || 0, XP_WEIGHT.high);
  Object.keys(fcScores).forEach((k) => (xp += capXP(fcScores[k])));
  Object.keys(nadaScores).forEach((k) => (xp += capXP(nadaScores[k])));
  Object.keys(speakingScores).forEach((k) => (xp += capXP(speakingScores[k])));
  Object.keys(ceritaQuizScores).forEach((k) => {
    const score = ceritaQuizScores[k];
    if (score >= 80) xp += 20;
    else if (score >= 60) xp += 12;
    else xp += 6;
  });
  return xp;
}

/* ── Hitung max XP dari semua aktivitas di cache ── */
function _calcMaxXP() {
  const quizCount = _quizSetsCache ? _quizSetsCache.length : QUIZ_KEYS.length;
  const kalCount = _kalSetsCache ? _kalSetsCache.length : KALIMAT_KEYS.length;
  const gramCount = _gramSetsCache ? _gramSetsCache.length : 0;
  const hanziCount = _hanziSetsCache
    ? _hanziSetsCache.length
    : HANZI_KEYS.length;
  const ceritaCount = _ceritaSetsCache ? _ceritaSetsCache.length : 0;

  return (
    (quizCount + kalCount + gramCount + hanziCount + ceritaCount) *
    XP_WEIGHT.high
  );
}

/* ── Render Level card ── */
function _renderLevel() {
  const userXP = _calcUserXP();
  const elLevel = document.getElementById("stat-level");
  const elSub = document.getElementById("stat-level-sub");

  if (typeof calcLevel === "function") {
    const level = calcLevel(userXP);
    const tier = typeof calcTier === "function" ? calcTier(level) : null;
    if (elLevel) elLevel.textContent = level;
    if (elSub) elSub.textContent = `${userXP} XP`;
    if (elLevel && tier) elLevel.style.color = tier.color;
    if (typeof checkBadgeUnlock === "function") {
      // Hitung stats untuk sistem lencana baru
      const kosakataCount = Object.keys(fcScores).length * 20;
      const sesiCount =
        Object.keys(quizScores).length +
        Object.keys(kalScores).length +
        Object.keys(gramScores).length +
        Object.keys(hanziScores).length +
        Object.keys(ceritaScores).length +
        Object.keys(fcScores).length +
        Object.keys(nadaScores).length;
      checkBadgeUnlock(userXP, {
        streak: typeof _currentStreak !== "undefined" ? _currentStreak : 0,
        kosakata: kosakataCount,
        sesi: sesiCount,
      });
    }
  } else {
    const maxXP = _calcMaxXP();
    const level =
      maxXP > 0 ? Math.max(1, Math.floor((userXP / maxXP) * 100)) : 1;
    if (elLevel) elLevel.textContent = level;
    if (elSub) elSub.textContent = `${userXP} XP`;
  }
}

/* ── Load Scores from Supabase ── */
async function loadScores() {
  if (!currentUser) return;
  // Catat timestamp load ini — digunakan auth.js untuk throttle TOKEN_REFRESHED
  _lastBackgroundLoad = Date.now();

  // FIX Bug 1 & Bug 2: fetch scores + sets cache secara paralel dari awal.
  // Sebelumnya sets cache hanya terisi via renderActList() — progress bar menu
  // card tidak bisa dirender sampai renderActList() selesai, dan renderQuizList()
  // bisa terpanggil saat cache masih kosong sehingga spinner tidak berhenti.
  // Sekarang _quizSetsCache dan _kalSetsCache dijamin terisi sebelum render UI.
  const [scoresRes] = await Promise.all([
    supa
      .from("user_scores")
      .select("key, score, type, meta")
      .eq("user_id", currentUser.id),
    !_quizSetsCache
      ? typeof _ensureQuizSetsCache === "function"
        ? _ensureQuizSetsCache()
        : supa
            .from("quiz_sets")
            .select("key, title, sub, badge, hsk_level")
            .order("sort_order", { ascending: true })
            .then(({ data, error }) => {
              if (!error && data) _quizSetsCache = data;
            })
      : Promise.resolve(),
    !_kalSetsCache
      ? supa
          .from("kalimat_sets")
          .select("key, title, sub, hsk_level, unlock_after")
          .order("hsk_level", { ascending: true })
          .order("sort_order", { ascending: true })
          .then(({ data, error }) => {
            if (!error && data) _kalSetsCache = data;
          })
      : Promise.resolve(),
    !_hanziSetsCache
      ? supa
          .from("hanzi_sets")
          .select(
            "key, title, sub, description, badge, hsk_level, sort_order, unlock_after",
          )
          .order("hsk_level", { ascending: true })
          .order("sort_order", { ascending: true })
          .then(({ data, error }) => {
            if (!error && data) _hanziSetsCache = data;
          })
      : Promise.resolve(),
  ]);

  if (scoresRes.error) {
    console.error("loadScores error:", scoresRes.error);
    return;
  }
  const data = scoresRes.data;

  Object.keys(quizScores).forEach((k) => delete quizScores[k]);
  Object.keys(kalScores).forEach((k) => delete kalScores[k]);
  Object.keys(quizMeta).forEach((k) => delete quizMeta[k]);
  Object.keys(kalMeta).forEach((k) => delete kalMeta[k]);
  Object.keys(gramScores).forEach((k) => delete gramScores[k]);
  Object.keys(ceritaScores).forEach((k) => delete ceritaScores[k]);
  Object.keys(hanziScores).forEach((k) => delete hanziScores[k]);
  Object.keys(fcScores).forEach((k) => delete fcScores[k]);
  Object.keys(nadaScores).forEach((k) => delete nadaScores[k]);
  Object.keys(speakingScores).forEach((k) => delete speakingScores[k]);
  Object.keys(ceritaQuizScores).forEach((k) => delete ceritaQuizScores[k]);

  data.forEach((row) => {
    if (row.type === "quiz") {
      quizScores[row.key] = row.score;
      if (row.meta) quizMeta[row.key] = row.meta;
    }
    if (row.type === "kal") {
      kalScores[row.key] = row.score;
      if (row.meta) kalMeta[row.key] = row.meta;
    }
    if (row.type === "grammar") gramScores[row.key] = row.score;
    if (row.type === "cerita") ceritaScores[row.key] = row.score;
    if (row.type === "hanzi") hanziScores[row.key] = row.score;
    if (row.type === "fc_session") fcScores[row.key] = row.score;
    if (row.type === "speaking_session") speakingScores[row.key] = row.score;
    if (row.type === "nada_session") nadaScores[row.key] = row.score;
    if (row.type === "cerita_quiz") ceritaQuizScores[row.key] = row.score;
  });

  renderStats();

  // Update UI yang hanya butuh scores (sudah ada di memori) — jalankan SEKARANG,
  // sebelum await operasi berat di bawah, supaya progress bar dashboard dan
  // quiz/kal list langsung tampil tanpa menunggu loadStreak/renderActList.
  updateDailyProgress();
  updateGrammarDashboard();
  updateHanziDashboard();
  updateCeritaDashboard();
  if (_quizSetsCache) renderQuizList();
  if (_kalSetsCache) renderKalList();
  if (_gramSetsCache) renderGrammarList();
  if (typeof refreshKosDashboardProgress === "function")
    refreshKosDashboardProgress().catch(console.error);

  // Sinyal ke renderQuizList bahwa scores sudah siap (untuk patch grid jika
  // renderQuizList dipanggil sebelum loadScores selesai — misal user buka layer cepat)
  signalScoresLoaded();

  // Prefetch quiz berikutnya di background — tanpa await, tidak blokir UI
  _prefetchNextQuiz();

  // Jalankan operasi berat secara paralel — tidak ada dependensi dari UI di atas
  await Promise.all([
    loadStreak(),
    renderActList(),
    _gramTotalCount === null ? loadGrammarCounts() : Promise.resolve(),
    updateSrsDashboard(),
  ]);

  // Cek unlock untuk Kalimat dan Hanzi, tampilkan toast jika ada yang baru terbuka
  checkUnlockAndNotify().catch(console.error);
}

/* ── Cek unlock untuk Kalimat dan Hanzi setelah scores update ──
   Toast hanya muncul SEKALI per deck (pakai Set cache) */
async function checkUnlockAndNotify() {
  if (!currentUser || !_quizSetsCache) return;

  // 1. CEK KALIMAT (Quiz Kumulatif)
  if (_kalSetsCache && _kalSetsCache.length) {
    for (const s of _kalSetsCache) {
      // Hitung berapa quiz harian HSK ini yang sudah selesai
      const quizDone = _quizSetsCache.filter(
        (q) => q.hsk_level === s.hsk_level && quizScores[q.key] !== undefined,
      ).length;

      // Cek apakah baru saja terbuka (sebelumnya locked, sekarang unlocked)
      const wasLocked =
        !_lastUnlockNotifiedKal.has(s.key) &&
        s.unlock_after > 0 &&
        quizDone < s.unlock_after;
      const nowUnlocked = s.unlock_after > 0 && quizDone >= s.unlock_after;

      if (wasLocked && nowUnlocked) {
        _lastUnlockNotifiedKal.add(s.key);
        showToast(`🎉 Quiz Kumulatif "${s.title}" telah terbuka!`, "success");
      }
    }
  }

  // 2. CEK HANZI (Flashcard Kumulatif)
  if (_hanziSetsCache && _hanziSetsCache.length) {
    for (const s of _hanziSetsCache) {
      // Hitung berapa quiz harian HSK ini yang sudah selesai
      const quizDone = _quizSetsCache.filter(
        (q) => q.hsk_level === s.hsk_level && quizScores[q.key] !== undefined,
      ).length;

      // Cek apakah baru saja terbuka (sebelumnya locked, sekarang unlocked)
      const wasLocked =
        !_lastUnlockNotifiedHan.has(s.key) &&
        s.unlock_after > 0 &&
        quizDone < s.unlock_after;
      const nowUnlocked = s.unlock_after > 0 && quizDone >= s.unlock_after;

      if (wasLocked && nowUnlocked) {
        _lastUnlockNotifiedHan.add(s.key);
        showToast(
          `🎉 Flashcard Kumulatif "${s.title}" telah terbuka!`,
          "success",
        );
      }
    }
  }
}

/* ── Upsert / Delete Score ── */
async function upsertScore(type, key, score, meta = null) {
  if (!currentUser) return;
  const payload = {
    user_id: currentUser.id,
    type,
    key,
    score,
    updated_at: new Date().toISOString(),
  };
  if (meta !== null) payload.meta = meta;
  await supa
    .from("user_scores")
    .upsert(payload, { onConflict: "user_id,type,key" });
  _recordDailyStreak().catch(console.error); // catat aktivitas hari ini
}

async function deleteScore(type, key) {
  if (!currentUser) return;
  await supa
    .from("user_scores")
    .delete()
    .eq("user_id", currentUser.id)
    .eq("type", type)
    .eq("key", key);
}

async function saveScore(key, score, meta = null) {
  if (!currentUser) {
    showToast("Login dulu untuk menyimpan skor 🔒", "warn");
    return;
  }
  // Update in-memory langsung — tidak perlu re-fetch dari DB
  quizScores[key] = score;
  if (meta) quizMeta[key] = meta;
  lsSet("hsk_last_quiz_key", key);
  showXPToast(score >= 80 ? 36 : score >= 60 ? 18 : 9, "Quiz selesai");

  // Upsert ke DB (fire-and-forget untuk UI, tidak di-await)
  upsertScore("quiz", key, score, meta).catch(console.error);

  // Re-render dari data in-memory — tanpa fetch DB
  renderStats();
  updateDailyProgress();

  // Re-render act list dari cache — hanya jika cache sudah ada (tidak fetch ulang)
  if (
    _quizSetsCache &&
    _kalSetsCache &&
    _gramSetsCache &&
    _hanziSetsCache &&
    _ceritaSetsCache
  ) {
    _renderActListFromCache();
  }
}

async function saveKalScore(key, score, meta = null) {
  if (!currentUser) {
    showToast("Login dulu untuk menyimpan skor 🔒", "warn");
    return;
  }
  // Update in-memory langsung — tidak perlu re-fetch dari DB
  kalScores[key] = score;
  if (meta) kalMeta[key] = meta;
  showXPToast(score >= 80 ? 36 : score >= 60 ? 18 : 9, "Kalimat selesai");

  // Upsert ke DB (fire-and-forget untuk UI)
  upsertScore("kal", key, score, meta).catch(console.error);

  // Re-render dari data in-memory — tanpa fetch DB
  updateDailyProgress();

  // Re-render act list dari cache — hanya jika cache sudah ada
  if (
    _quizSetsCache &&
    _kalSetsCache &&
    _gramSetsCache &&
    _hanziSetsCache &&
    _ceritaSetsCache
  ) {
    _renderActListFromCache();
  }
}

/* ── Render Stats Cards ── */
function renderStats() {
  _renderStreak();
  _renderLevel();
  const totalDone =
    Object.keys(quizScores).length +
    Object.keys(kalScores).length +
    Object.keys(gramScores).length +
    Object.keys(hanziScores).filter((k) => hanziScores[k] >= 100).length +
    Object.keys(ceritaScores).filter((k) => ceritaScores[k] >= 95).length +
    Object.keys(fcScores).filter((k) => fcScores[k] > 0).length +
    Object.keys(nadaScores).filter((k) => nadaScores[k] > 0).length +
    Object.keys(ceritaQuizScores).filter((k) => ceritaQuizScores[k] > 0)
      .length +
    Object.keys(speakingScores).filter((k) => speakingScores[k] > 0).length;
  const statBest = document.getElementById("stat-best");
  if (statBest) statBest.textContent = totalDone > 0 ? totalDone : "—";
  if (!currentUser) renderHeatmap();
}

/* ── Render Activity List ── */
async function renderActList() {
  const belumEl = document.getElementById("act-list-belum");
  const selesaiEl = document.getElementById("act-list-selesai");
  if (!belumEl || !selesaiEl) return;

  // Kumpulkan fetch yang belum ada cache-nya, jalankan paralel
  const fetches = [];
  if (!_quizSetsCache)
    fetches.push(
      supa
        .from("quiz_sets")
        .select("key, title, sub, badge, hsk_level")
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (!error && data) _quizSetsCache = data;
        }),
    );
  if (!_kalSetsCache)
    fetches.push(
      supa
        .from("kalimat_sets")
        .select("key, title, sub, hsk_level")
        .order("hsk_level", { ascending: true })
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (!error && data) _kalSetsCache = data;
        }),
    );
  if (!_gramSetsCache)
    fetches.push(
      supa
        .from("grammar_patterns")
        .select("id, title, slug, hsk_level")
        .order("hsk_level", { ascending: true })
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (!error && data) _gramSetsCache = data;
        }),
    );
  if (!_hanziSetsCache)
    fetches.push(
      supa
        .from("hanzi_sets")
        .select("key, title, sub, description, badge, hsk_level, sort_order")
        .order("hsk_level", { ascending: true })
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (!error && data) _hanziSetsCache = data;
        }),
    );
  if (!_ceritaSetsCache)
    fetches.push(
      supa
        .from("cerita_sets")
        .select(
          "key, title, title_zh, description, badge, hsk_level, total_chars, sort_order",
        )
        .eq("is_published", true)
        .order("hsk_level", { ascending: true })
        .order("sort_order", { ascending: true })
        .then(({ data, error }) => {
          if (!error && data) _ceritaSetsCache = data;
        }),
    );

  // Semua fetch berjalan paralel — sebelumnya sequential 5 × ~400ms
  if (fetches.length > 0) await Promise.all(fetches);

  const quizSetsMeta = _quizSetsCache
    ? _quizSetsCache.map((s) => ({
        key: s.key,
        label: s.title,
        type: "quiz",
        hsk: `hsk${s.hsk_level || 1}`,
      }))
    : QUIZ_KEYS.map((key) => ({
        key,
        label: `Quiz ${key}`,
        type: "quiz",
        hsk: "hsk1",
      }));

  const kalSetsMeta = _kalSetsCache
    ? _kalSetsCache.map((s) => ({
        key: s.key,
        label: s.title,
        type: "kal",
        hsk: `hsk${s.hsk_level || 1}`,
      }))
    : KALIMAT_KEYS.map((key) => ({
        key,
        label: `Latihan Kalimat — ${key}`,
        type: "kal",
        hsk: "hsk1",
      }));

  const gramMeta = _gramSetsCache
    ? _gramSetsCache.map((s) => ({
        key: s.slug,
        label: s.title,
        type: "grammar",
        hsk: `hsk${s.hsk_level || 1}`,
      }))
    : [];

  const hanziMeta = _hanziSetsCache
    ? _hanziSetsCache.map((s) => ({
        key: s.key,
        label: s.title,
        type: "hanzi",
        hsk: `hsk${s.hsk_level || 1}`,
      }))
    : HANZI_KEYS.map((key) => ({
        key,
        label: `Hanzi ${key}`,
        type: "hanzi",
        hsk: "hsk1",
      }));

  const ceritaMeta = _ceritaSetsCache
    ? _ceritaSetsCache.map((s) => ({
        key: s.key,
        label: s.title,
        type: "cerita",
        hsk: `hsk${s.hsk_level || 1}`,
      }))
    : [];

  const TYPE_LABEL = {
    quiz: { text: "Quiz", cls: "act-tag-quiz" },
    kal: { text: "Kalimat", cls: "act-tag-kal" },
    grammar: { text: "Pola", cls: "act-tag-grammar" },
    hanzi: { text: "Hanzi", cls: "act-tag-hanzi" },
    cerita: { text: "Cerita", cls: "act-tag-cerita" },
  };

  const allMeta = [
    ...quizSetsMeta,
    ...kalSetsMeta,
    ...gramMeta,
    ...hanziMeta,
    ...ceritaMeta,
  ];
  const belum = [];
  const selesai = [];

  allMeta.forEach((m) => {
    let s;
    if (m.type === "quiz") s = quizScores[m.key];
    else if (m.type === "kal") s = kalScores[m.key];
    else if (m.type === "grammar") s = gramScores[m.key];
    else if (m.type === "hanzi") {
      // Prioritas: Supabase score (cross-device). Fallback ke localStorage untuk guest.
      if (currentUser) {
        const sc = hanziScores[m.key];
        s = sc !== undefined && sc >= 100 ? 100 : undefined;
      } else {
        const saved = lsGet(LS_HAN);
        const st = saved[m.key];
        s = st && st.filter((v) => v >= 2).length >= 100 ? 100 : undefined;
      }
    } else if (m.type === "cerita") {
      const pct = ceritaScores[m.key];
      s = pct !== undefined && pct >= 95 ? 100 : undefined;
    }

    const tl = TYPE_LABEL[m.type];
    const typeTag = `<span class="act-tag ${tl.cls}">${tl.text}</span>`;

    const scoreColor =
      s !== undefined
        ? s >= 80
          ? "var(--green)"
          : s >= 60
            ? "var(--gold)"
            : "var(--red)"
        : "";
    const unit = m.type === "grammar" || m.type === "cerita" ? "%" : "/100";
    const badge =
      s !== undefined
        ? `<span style="font-size:11px;font-weight:600;color:${scoreColor}">${s}${unit}</span>`
        : "";

    const item = `<div class="act-item" data-type="${m.type}" data-hsk="${m.hsk}"><div class="act-dot"></div><div class="act-name">${typeTag}${m.label}</div>${badge}</div>`;
    if (s !== undefined) selesai.push(item);
    else belum.push(item);
  });

  belumEl.innerHTML = belum.length
    ? belum.join("")
    : '<div class="prog-section-empty">🎉 Semua sudah selesai!</div>';
  selesaiEl.innerHTML = selesai.length
    ? selesai.join("")
    : '<div class="prog-section-empty">Belum ada yang selesai</div>';

  const tabB = document.getElementById("prog-tab-belum");
  const tabS = document.getElementById("prog-tab-selesai");
  if (tabB) tabB.textContent = `Belum (${belum.length})`;
  if (tabS) tabS.textContent = `Selesai (${selesai.length})`;

  // Re-apply active filters after re-render
  _applyProgFilters();
}

/* ══════════════════════════════════════════════════════════════
   RENDER ACT LIST FROM CACHE — tanpa fetch DB sama sekali.
   Dipanggil setelah saveScore / saveKalScore untuk update UI
   instan tanpa menunggu round-trip ke Supabase.
   Prasyarat: semua *SetsCache sudah terisi (dijamin oleh guard di saveScore).
══════════════════════════════════════════════════════════════ */
function _renderActListFromCache() {
  const belumEl = document.getElementById("act-list-belum");
  const selesaiEl = document.getElementById("act-list-selesai");
  if (!belumEl || !selesaiEl) return;

  const quizSetsMeta = (_quizSetsCache || []).map((s) => ({
    key: s.key,
    label: s.title,
    type: "quiz",
    hsk: `hsk${s.hsk_level || 1}`,
  }));
  const kalSetsMeta = (_kalSetsCache || []).map((s) => ({
    key: s.key,
    label: s.title,
    type: "kal",
    hsk: `hsk${s.hsk_level || 1}`,
  }));
  const gramMeta = (_gramSetsCache || []).map((s) => ({
    key: s.slug,
    label: s.title,
    type: "grammar",
    hsk: `hsk${s.hsk_level || 1}`,
  }));
  const hanziMeta = (_hanziSetsCache || []).map((s) => ({
    key: s.key,
    label: s.title,
    type: "hanzi",
    hsk: `hsk${s.hsk_level || 1}`,
  }));
  const ceritaMeta = (_ceritaSetsCache || []).map((s) => ({
    key: s.key,
    label: s.title,
    type: "cerita",
    hsk: `hsk${s.hsk_level || 1}`,
  }));

  const TYPE_LABEL = {
    quiz: { text: "Quiz", cls: "act-tag-quiz" },
    kal: { text: "Kalimat", cls: "act-tag-kal" },
    grammar: { text: "Pola", cls: "act-tag-grammar" },
    hanzi: { text: "Hanzi", cls: "act-tag-hanzi" },
    cerita: { text: "Cerita", cls: "act-tag-cerita" },
  };

  const allMeta = [
    ...quizSetsMeta,
    ...kalSetsMeta,
    ...gramMeta,
    ...hanziMeta,
    ...ceritaMeta,
  ];
  const belum = [];
  const selesai = [];

  allMeta.forEach((m) => {
    let s;
    if (m.type === "quiz") s = quizScores[m.key];
    else if (m.type === "kal") s = kalScores[m.key];
    else if (m.type === "grammar") s = gramScores[m.key];
    else if (m.type === "hanzi") {
      if (currentUser) {
        const sc = hanziScores[m.key];
        s = sc !== undefined && sc >= 100 ? 100 : undefined;
      } else {
        const saved = lsGet(LS_HAN);
        const st = saved[m.key];
        s = st && st.filter((v) => v >= 2).length >= 100 ? 100 : undefined;
      }
    } else if (m.type === "cerita") {
      const pct = ceritaScores[m.key];
      s = pct !== undefined && pct >= 95 ? 100 : undefined;
    }

    const tl = TYPE_LABEL[m.type];
    const typeTag = `<span class="act-tag ${tl.cls}">${tl.text}</span>`;
    const scoreColor =
      s !== undefined
        ? s >= 80
          ? "var(--green)"
          : s >= 60
            ? "var(--gold)"
            : "var(--red)"
        : "";
    const unit = m.type === "grammar" || m.type === "cerita" ? "%" : "/100";
    const badge =
      s !== undefined
        ? `<span style="font-size:11px;font-weight:600;color:${scoreColor}">${s}${unit}</span>`
        : "";

    const item = `<div class="act-item" data-type="${m.type}" data-hsk="${m.hsk}"><div class="act-dot"></div><div class="act-name">${typeTag}${m.label}</div>${badge}</div>`;
    if (s !== undefined) selesai.push(item);
    else belum.push(item);
  });

  belumEl.innerHTML = belum.length
    ? belum.join("")
    : '<div class="prog-section-empty">🎉 Semua sudah selesai!</div>';
  selesaiEl.innerHTML = selesai.length
    ? selesai.join("")
    : '<div class="prog-section-empty">Belum ada yang selesai</div>';

  const tabB = document.getElementById("prog-tab-belum");
  const tabS = document.getElementById("prog-tab-selesai");
  if (tabB) tabB.textContent = `Belum (${belum.length})`;
  if (tabS) tabS.textContent = `Selesai (${selesai.length})`;

  _applyProgFilters();
}

/* ── Filter State ── */
let _progTypeFilter = "all";

function filterProgType(el) {
  document
    .querySelectorAll(".prog-type-pill")
    .forEach((p) => p.classList.remove("active"));
  el.classList.add("active");
  _progTypeFilter = el.dataset.type;
  _applyProgFilters();
}

function _applyProgFilters() {
  const belumEl = document.getElementById("act-list-belum");
  const selesaiEl = document.getElementById("act-list-selesai");
  const tabB = document.getElementById("prog-tab-belum");
  const tabS = document.getElementById("prog-tab-selesai");

  let belumCount = 0,
    selesaiCount = 0;

  [belumEl, selesaiEl].forEach((list) => {
    if (!list) return;
    list.querySelectorAll(".act-item[data-type]").forEach((item) => {
      const visible =
        _progTypeFilter === "all" || item.dataset.type === _progTypeFilter;
      item.style.display = visible ? "" : "none";
      if (visible) {
        if (list.id === "act-list-belum") belumCount++;
        else selesaiCount++;
      }
    });
  });

  if (tabB) tabB.textContent = `Belum (${belumCount})`;
  if (tabS) tabS.textContent = `Selesai (${selesaiCount})`;
}

/* ── Switch Progress Tab ── */
function switchProgTab(tab) {
  const belumEl = document.getElementById("act-list-belum");
  const selesaiEl = document.getElementById("act-list-selesai");
  const tabBelum = document.getElementById("prog-tab-belum");
  const tabSelesai = document.getElementById("prog-tab-selesai");
  if (!belumEl || !selesaiEl) return;
  if (tab === "belum") {
    belumEl.style.display = "";
    selesaiEl.style.display = "none";
    tabBelum.classList.add("active");
    tabSelesai.classList.remove("active");
  } else {
    belumEl.style.display = "none";
    selesaiEl.style.display = "";
    tabBelum.classList.remove("active");
    tabSelesai.classList.add("active");
  }
}

/* ── Update SRS Kosakata Banner ── */
async function updateSrsDashboard() {
  const sec = document.getElementById("srs-sec");
  if (!sec) return;

  if (!currentUser) {
    sec.style.display = "none";
    return;
  }

  const today = _todayWIB();

  const { data: progress } = await supa
    .from("user_card_progress")
    .select("srs_level, next_review, last_reviewed")
    .eq("user_id", currentUser.id);

  const reviewed = progress ?? [];
  const total = reviewed.length;

  /* Logika sama dengan result board flashcard:
     - Hafal  = direview hari ini DAN srs_level >= 1
               (artinya hafal sejak pertama, bukan hasil recycle dari lupa)
     - Lupa   = direview hari ini DAN srs_level = 0
               (nilai pertama yang jujur — kartu lupa lalu hafal di recycle
                tidak disimpan ulang ke DB, jadi srs_level tetap 0) */
  const todayCards = reviewed.filter((r) => r.last_reviewed === today);
  const hafalToday = todayCards.filter((r) => r.srs_level >= 1).length;
  const lupaToday = todayCards.filter((r) => r.srs_level === 0).length;
  const totalToday = hafalToday + lupaToday;

  const dueCount = reviewed.filter((r) => r.next_review <= today).length;
  const pct = totalToday > 0 ? Math.round((hafalToday / totalToday) * 100) : 0;

  document.getElementById("srs-total").textContent = total;
  document.getElementById("srs-mature").textContent = hafalToday;
  document.getElementById("srs-due").textContent = dueCount;
  document.getElementById("srs-bar-fill").style.width = pct + "%";
  document.getElementById("srs-bar-text").textContent =
    totalToday > 0
      ? `${hafalToday} hafal hari ini · ${lupaToday} lupa hari ini`
      : `Belum ada sesi hari ini`;
  document.getElementById("srs-bar-pct").textContent =
    totalToday > 0 ? pct + "%" : "";

  const badge = document.getElementById("srs-due-badge");
  const badgeCount = document.getElementById("srs-due-count");
  if (badge && badgeCount) {
    badgeCount.textContent = dueCount;
    badge.style.display = dueCount > 0 ? "" : "none";
  }

  sec.style.display = "";
}

function updateDailyProgress() {
  const quizDone = QUIZ_KEYS.filter((k) => quizScores[k] !== undefined).length;
  const kalDone = KALIMAT_KEYS.filter((k) => kalScores[k] !== undefined).length;
  const totalQuiz = QUIZ_KEYS.length;
  const totalKal = KALIMAT_KEYS.length;
  const qv = document.getElementById("mc-quiz-val");
  const qf = document.getElementById("mc-quiz-fill");
  if (qv) qv.textContent = `${quizDone} / ${totalQuiz}`;
  if (qf) qf.style.width = (quizDone / totalQuiz) * 100 + "%";

  const kv = document.getElementById("mc-kal-val");
  const kf = document.getElementById("mc-kal-fill");
  if (kv) kv.textContent = `${kalDone} / ${totalKal}`;
  if (kf) kf.style.width = (kalDone / totalKal) * 100 + "%";

  _renderStreak();
  _renderLevel();

  const mcQuizCount = document.getElementById("mc-quiz-count");
  if (mcQuizCount)
    mcQuizCount.textContent = `${QUIZ_KEYS.length} Quiz tersedia`;
  const mcKalCount = document.getElementById("mc-kal-count");
  if (mcKalCount) mcKalCount.textContent = `${totalKal} Latihan tersedia`;
  const hanziCountEl = document.getElementById("mc-hanzi-count");
  if (hanziCountEl)
    hanziCountEl.textContent = `${HANZI_KEYS.length} Set tersedia`;
  updateHanziDashboard();
}

/* ── Load Dashboard Counts from DB ── */
let _dashCountsLoaded = false;

async function loadDashboardCounts() {
  // Jangan fetch ulang — counts tidak berubah selama sesi
  if (_dashCountsLoaded) return;
  _dashCountsLoaded = true;

  // Jalankan semua 5 query secara paralel — sebelumnya sequential (~1-2s), sekarang ~200-400ms
  const [
    { count: quizCount },
    { count: kalCount },
    { count: hanziCount },
    { count: ceritaCount },
    { count: deckCount },
  ] = await Promise.all([
    supa.from("quiz_sets").select("id", { count: "exact", head: true }),
    supa.from("kalimat_sets").select("id", { count: "exact", head: true }),
    supa.from("hanzi_sets").select("id", { count: "exact", head: true }),
    supa
      .from("cerita_sets")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true),
    supa
      .from("flashcard_sets")
      .select("id", { count: "exact", head: true })
      .eq("is_default", true),
  ]);

  const quizEl = document.getElementById("mc-quiz-count");
  if (quizEl && quizCount !== null)
    quizEl.textContent = `${quizCount} Quiz tersedia`;
  const quizSubEl = document.getElementById("layer-quiz-sub");
  if (quizSubEl && quizCount !== null)
    quizSubEl.textContent = `100 soal per day · 4 bagian · ${quizCount} quiz`;

  const kalEl = document.getElementById("mc-kal-count");
  if (kalEl && kalCount !== null)
    kalEl.textContent = `${kalCount} Latihan tersedia`;
  const kalSubEl2 = document.getElementById("layer-kal-sub");
  if (kalSubEl2 && kalCount !== null)
    kalSubEl2.textContent = `Kalimat kumulatif · ${kalCount} set`;
  const kv = document.getElementById("mc-kal-val");
  if (kv && kalCount !== null) {
    const done = kv.textContent.split("/")[0].trim();
    kv.textContent = `${done} / ${kalCount}`;
  }

  const hanziEl = document.getElementById("mc-hanzi-count");
  if (hanziEl && hanziCount !== null)
    hanziEl.textContent = `${hanziCount} Set tersedia`;

  const ceritaEl = document.getElementById("mc-cerita-count");
  if (ceritaEl && ceritaCount !== null)
    ceritaEl.textContent = `${ceritaCount} Cerita tersedia`;

  const kosEl = document.getElementById("mc-kos-count");
  if (kosEl && deckCount !== null)
    kosEl.textContent = `${deckCount} Deck tersedia`;
}

/* ── Hanzi helpers ── */
function getHanziDoneCount(key) {
  const saved = lsGet(LS_HAN);
  if (!saved[key]) return 0;
  return saved[key].filter((s) => s >= 2).length;
}
function isHanziDayDone(dayIdx) {
  return getHanziDoneCount(HANZI_KEYS[dayIdx]) >= 100;
}
function isQuizDayDone(dayIdx) {
  return quizScores[QUIZ_KEYS[dayIdx]] !== undefined;
}
function getDaysDone() {
  return QUIZ_KEYS.filter((k) => quizScores[k] !== undefined).length;
}

/* ── HSK Filter ── */
function filterHSK(type, level, pillEl) {
  // Support dropdown (pillEl bisa null kalau dipanggil dari restore)
  if (pillEl) {
    const wrap = pillEl.closest(".hsk-filter-wrap");
    if (wrap) {
      wrap
        .querySelectorAll(".hsk-pill")
        .forEach((p) => p.classList.remove("active"));
      pillEl.classList.add("active");
    }
  }
  if (type === "kos") {
    filterKosHSK(level);
    return;
  }
  const layerMap = {
    quiz: "layer-quiz",
    kalimat: "layer-kalimat",
    hanzi: "layer-hanzi",
    grammar: "layer-grammar",
    cerita: "layer-cerita",
  };
  const layer = document.getElementById(layerMap[type]);
  if (!layer) return;
  layer.querySelectorAll(".item-card[data-hsk]").forEach((card) => {
    card.style.display =
      level === "all" || card.dataset.hsk === level ? "" : "none";
  });
}

/* ── HSK Dropdown helpers ── */
function toggleHSKDropdown(el) {
  const isOpen = el.classList.contains("open");
  // Tutup semua dropdown lain dulu
  document
    .querySelectorAll(".hsk-dropdown.open")
    .forEach((d) => d.classList.remove("open"));
  if (!isOpen) el.classList.add("open");
}

function filterHSKDropdown(e, type, level, itemEl) {
  e.stopPropagation();
  const dropdown = itemEl.closest(".hsk-dropdown");
  // Update label
  dropdown.querySelector(".hsk-dropdown-val").textContent = itemEl.textContent;
  // Update active item
  dropdown
    .querySelectorAll(".hsk-dropdown-item")
    .forEach((i) => i.classList.remove("active"));
  itemEl.classList.add("active");
  // Tutup dropdown
  dropdown.classList.remove("open");
  // Jalankan filter (reuse logic filterHSK)
  if (type === "kos") {
    filterKosHSK(level);
    return;
  }
  const layerMap = {
    quiz: "layer-quiz",
    hanzi: "layer-hanzi",
    kalimat: "layer-kalimat",
    grammar: "layer-grammar",
    cerita: "layer-cerita",
  };
  const layer = document.getElementById(layerMap[type]);
  if (!layer) return;
  layer.querySelectorAll(".item-card[data-hsk]").forEach((card) => {
    card.style.display =
      level === "all" || card.dataset.hsk === level ? "" : "none";
  });
}

// Tutup dropdown kalau klik di luar
document.addEventListener("click", (e) => {
  if (!e.target.closest(".hsk-dropdown")) {
    document
      .querySelectorAll(".hsk-dropdown.open")
      .forEach((d) => d.classList.remove("open"));
  }
});

/* ── Prefetch quiz berikutnya di background ──────────────────
   Dipanggil setelah loadScores() selesai. Cari quiz pertama
   yang belum pernah dikerjakan, fetch soalnya ke cache — supaya
   saat user klik "Mulai" data sudah siap di memori.
   ─────────────────────────────────────────────────────────── */
function _prefetchNextQuiz() {
  if (!_quizSetsCache || !_quizSetsCache.length) return;
  const nextSet = _quizSetsCache.find((s) => quizScores[s.key] === undefined);
  if (!nextSet) return;
  // loadQuizFromDB ada di quiz.js — hanya panggil jika belum ada di cache
  if (typeof loadQuizFromDB === "function" && !_quizCache?.[nextSet.key]) {
    loadQuizFromDB(nextSet.key).catch(() => {}); // fire-and-forget, error diabaikan
  }
}
