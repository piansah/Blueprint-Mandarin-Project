/* ============================================================
   DASHBOARD.JS — Scores, Stats, Progress, Activity List
   ============================================================ */

/* ── Score Objects ── */
const quizScores = {};
const kalScores = {};

/* ── Cache for DB sets ── */
let _quizSetsCache = null;
let _kalSetsCache = null;
let _hanziSetsCache = null;

/* ── Load Scores from Supabase ── */
async function loadScores() {
  if (!currentUser) return;
  const { data, error } = await supa
    .from("user_scores")
    .select("key, score, type")
    .eq("user_id", currentUser.id);
  if (error) {
    console.error("loadScores error:", error);
    return;
  }

  Object.keys(quizScores).forEach((k) => delete quizScores[k]);
  Object.keys(kalScores).forEach((k) => delete kalScores[k]);

  data.forEach((row) => {
    if (row.type === "quiz") quizScores[row.key] = row.score;
    if (row.type === "kal") kalScores[row.key] = row.score;
  });

  renderStats();
  if (_quizSetsCache) renderQuizList();
  if (_kalSetsCache) renderKalList();
}

/* ── Upsert / Delete Score ── */
async function upsertScore(type, key, score) {
  if (!currentUser) return;
  await supa.from("user_scores").upsert(
    {
      user_id: currentUser.id,
      type,
      key,
      score,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,type,key" },
  );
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

async function saveScore(key, score) {
  if (!currentUser) {
    alert("Login dulu untuk menyimpan skor!");
    return;
  }
  quizScores[key] = score;
  await upsertScore("quiz", key, score);
  renderStats();
  await renderActList();
  updateDailyProgress();
}

async function saveKalScore(key, score) {
  if (!currentUser) {
    alert("Login dulu untuk menyimpan skor!");
    return;
  }
  kalScores[key] = score;
  await upsertScore("kal", key, score);
  await renderActList();
  updateDailyProgress();
}

/* ── Render Stats Cards ── */
function renderStats() {
  const done = QUIZ_KEYS.filter((k) => quizScores[k] !== undefined).length;
  const scores = QUIZ_KEYS.map((k) => quizScores[k]).filter(
    (v) => v !== undefined,
  );
  const best = scores.length ? Math.max(...scores) : null;

  const statTotal = document.getElementById("stat-total");
  if (statTotal) statTotal.textContent = done;
  const statBest = document.getElementById("stat-best");
  if (statBest) statBest.textContent = best !== null ? best + "/100" : "—";
  const subEl = document.querySelector("#stat-total + .sc-l + .sc-sub");
  if (subEl) subEl.textContent = `dari ${QUIZ_KEYS.length} quiz`;
}

/* ── Render Activity List ── */
async function renderActList() {
  const belumEl = document.getElementById("act-list-belum");
  const selesaiEl = document.getElementById("act-list-selesai");
  if (!belumEl || !selesaiEl) return;

  if (!_quizSetsCache) {
    const { data, error } = await supa
      .from("quiz_sets")
      .select("key, title, sub, badge, hsk_level")
      .order("sort_order", { ascending: true });
    if (!error && data) _quizSetsCache = data;
  }
  if (!_kalSetsCache) {
    const { data, error } = await supa
      .from("kalimat_sets")
      .select("key, title, sub, hsk_level")
      .order("hsk_level", { ascending: true })
      .order("sort_order", { ascending: true });
    if (!error && data) _kalSetsCache = data;
  }

  const quizMeta = _quizSetsCache
    ? _quizSetsCache.map((s) => ({ key: s.key, label: s.title, type: "quiz" }))
    : QUIZ_KEYS.map((key) => ({ key, label: `Quiz ${key}`, type: "quiz" }));

  const _kalFallback = [
    // HSK 1 Sets
    {
      key: "k3",
      label: "Latihan Kalimat — Level 1",
      type: "kal",
      hsk_level: 1,
      sort_order: 1,
    },
    {
      key: "k6",
      label: "Latihan Kalimat — Level 2",
      type: "kal",
      hsk_level: 1,
      sort_order: 2,
    },
    {
      key: "k9",
      label: "Latihan Kalimat — Level 3",
      type: "kal",
      hsk_level: 1,
      sort_order: 3,
    },
    {
      key: "k12",
      label: "Latihan Kalimat — Level 4",
      type: "kal",
      hsk_level: 1,
      sort_order: 4,
    },
    {
      key: "k15",
      label: "Latihan Kalimat — Level 5",
      type: "kal",
      hsk_level: 1,
      sort_order: 5,
    },
    {
      key: "k18",
      label: "Latihan Kalimat — Level 6",
      type: "kal",
      hsk_level: 1,
      sort_order: 6,
    },
    {
      key: "k21",
      label: "Latihan Kalimat — Level 7",
      type: "kal",
      hsk_level: 1,
      sort_order: 7,
    },
    {
      key: "k24",
      label: "Latihan Kalimat — Level 8",
      type: "kal",
      hsk_level: 1,
      sort_order: 8,
    },
    {
      key: "k29",
      label: "Latihan Kalimat — Level 9",
      type: "kal",
      hsk_level: 1,
      sort_order: 9,
    },

    // HSK 2 Sets
    {
      key: "k32",
      label: "Latihan Kalimat — Level 1",
      type: "kal",
      hsk_level: 2,
      sort_order: 1,
    },
    {
      key: "k35",
      label: "Latihan Kalimat — Level 2",
      type: "kal",
      hsk_level: 2,
      sort_order: 2,
    },
    {
      key: "k38",
      label: "Latihan Kalimat — Level 3",
      type: "kal",
      hsk_level: 2,
      sort_order: 3,
    },
    {
      key: "k41",
      label: "Latihan Kalimat — Level 4",
      type: "kal",
      hsk_level: 2,
      sort_order: 4,
    },
    {
      key: "k44",
      label: "Latihan Kalimat — Level 5",
      type: "kal",
      hsk_level: 2,
      sort_order: 5,
    },
    {
      key: "k47",
      label: "Latihan Kalimat — Level 6",
      type: "kal",
      hsk_level: 2,
      sort_order: 6,
    },
    {
      key: "k50",
      label: "Latihan Kalimat — Level 7",
      type: "kal",
      hsk_level: 2,
      sort_order: 7,
    },
    {
      key: "k53",
      label: "Latihan Kalimat — Level 8",
      type: "kal",
      hsk_level: 2,
      sort_order: 8,
    },
    {
      key: "k56",
      label: "Latihan Kalimat — Level 9",
      type: "kal",
      hsk_level: 2,
      sort_order: 9,
    },
    {
      key: "k59",
      label: "Latihan Kalimat — Level 10",
      type: "kal",
      hsk_level: 2,
      sort_order: 10,
    },
    {
      key: "k62",
      label: "Latihan Kalimat — Level 11",
      type: "kal",
      hsk_level: 2,
      sort_order: 11,
    },
    {
      key: "k65",
      label: "Latihan Kalimat — Level 12",
      type: "kal",
      hsk_level: 2,
      sort_order: 12,
    },
    {
      key: "k68",
      label: "Latihan Kalimat — Level 13",
      type: "kal",
      hsk_level: 2,
      sort_order: 13,
    },
  ];
  const kalMeta = _kalSetsCache
    ? _kalSetsCache.map((s) => ({ key: s.key, label: s.title, type: "kal" }))
    : _kalFallback;

  const allMeta = [...quizMeta, ...kalMeta];
  const belum = [];
  const selesai = [];

  allMeta.forEach((m) => {
    const scores = m.type === "quiz" ? quizScores : kalScores;
    const s = scores[m.key];
    const scoreColor =
      s !== undefined
        ? s >= 80
          ? "#4ade80"
          : s >= 60
            ? "var(--gold)"
            : "#f87171"
        : "";
    const badge =
      s !== undefined
        ? `<span style="font-size:11px;font-weight:600;color:${scoreColor}">${s}/100</span>`
        : "";
    const typeTag =
      m.type === "kal"
        ? `<span style="font-size:9px;color:var(--t2);background:rgba(26,122,74,.15);padding:1px 6px;border-radius:4px;margin-right:6px;">Kalimat</span>`
        : `<span style="font-size:9px;color:var(--t1);background:rgba(192,57,43,.12);padding:1px 6px;border-radius:4px;margin-right:6px;">Quiz</span>`;
    const item = `<div class="act-item"><div class="act-dot"></div><div class="act-name">${typeTag}${m.label}</div>${badge}</div>`;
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

/* ── Update Daily Progress ── */
function updateDailyProgress() {
  const KAL_KEYS_ALL = [
    // HSK 1 Keys
    "k3",
    "k6",
    "k9",
    "k12",
    "k15",
    "k18",
    "k21",
    "k24",
    "k29",
    // HSK 2 Keys
    "k32",
    "k35",
    "k38",
    "k41",
    "k44",
    "k47",
    "k50",
    "k53",
    "k56",
    "k59",
    "k62",
    "k65",
    "k68",
  ];
  const quizDone = QUIZ_KEYS.filter((k) => quizScores[k] !== undefined).length;
  const kalDone = KAL_KEYS_ALL.filter((k) => kalScores[k] !== undefined).length;
  const totalQuiz = QUIZ_KEYS.length;
  const totalKal = KAL_KEYS_ALL.length;
  const daysDone = QUIZ_KEYS.filter((k) => quizScores[k] !== undefined).length;

  const qv = document.getElementById("mc-quiz-val");
  const qf = document.getElementById("mc-quiz-fill");
  if (qv) qv.textContent = `${quizDone} / ${totalQuiz}`;
  if (qf) qf.style.width = (quizDone / totalQuiz) * 100 + "%";

  const kv = document.getElementById("mc-kal-val");
  const kf = document.getElementById("mc-kal-fill");
  if (kv) kv.textContent = `${kalDone} / ${totalKal}`;
  if (kf) kf.style.width = (kalDone / totalKal) * 100 + "%";

  const statDays = document.getElementById("stat-days");
  if (statDays) statDays.textContent = daysDone;

  const totalQuizLabel = document.querySelector(
    "#stat-total + .sc-l + .sc-sub",
  );
  if (totalQuizLabel)
    totalQuizLabel.textContent = `dari ${QUIZ_KEYS.length} quiz`;
  const totalDaysLabel = document.querySelector("#stat-days + .sc-l + .sc-sub");
  if (totalDaysLabel)
    totalDaysLabel.textContent = `dari ${QUIZ_KEYS.length} sesi`;

  const mcQuizCount = document.getElementById("mc-quiz-count");
  if (mcQuizCount)
    mcQuizCount.textContent = `${QUIZ_KEYS.length} Quiz tersedia`;
  const mcKalCount = document.getElementById("mc-kal-count");
  if (mcKalCount) mcKalCount.textContent = `${totalKal} Latihan tersedia`;
  const hanziCountEl = document.getElementById("mc-hanzi-count");
  if (hanziCountEl)
    hanziCountEl.textContent = `${HANZI_KEYS.length} Set tersedia`;
}

/* ── Load Dashboard Counts from DB ── */
async function loadDashboardCounts() {
  const { count: quizCount } = await supa
    .from("quiz_sets")
    .select("id", { count: "exact", head: true });
  const quizEl = document.getElementById("mc-quiz-count");
  if (quizEl && quizCount !== null)
    quizEl.textContent = `${quizCount} Quiz tersedia`;
  const quizSubEl = document.getElementById("layer-quiz-sub");
  if (quizSubEl && quizCount !== null)
    quizSubEl.textContent = `100 soal per day · 4 bagian · ${quizCount} quiz`;

  // ✅ TAMBAHKAN INI — sync progress bar dengan total dari DB
  if (quizCount !== null) {
    const quizDone = QUIZ_KEYS.filter(
      (k) => quizScores[k] !== undefined,
    ).length;
    const qv = document.getElementById("mc-quiz-val");
    const qf = document.getElementById("mc-quiz-fill");
    if (qv) qv.textContent = `${quizDone} / ${quizCount}`;
    if (qf) qf.style.width = (quizDone / quizCount) * 100 + "%";

    const statDaysLabel = document.querySelector(
      "#stat-total + .sc-l + .sc-sub",
    );
    if (statDaysLabel) statDaysLabel.textContent = `dari ${quizCount} quiz`;
    const mcQuizCount = document.getElementById("mc-quiz-count");
    if (mcQuizCount) mcQuizCount.textContent = `${quizCount} Quiz tersedia`;
  }

  const { count: kalCount } = await supa
    .from("kalimat_sets")
    .select("id", { count: "exact", head: true });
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

  const { count: hanziCount } = await supa
    .from("hanzi_sets")
    .select("id", { count: "exact", head: true });
  const hanziEl = document.getElementById("mc-hanzi-count");
  if (hanziEl && hanziCount !== null)
    hanziEl.textContent = `${hanziCount} Set tersedia`;

  const userId = currentUser?.id;
  let setsQuery = supa
    .from("flashcard_sets")
    .select("id", { count: "exact", head: true });
  setsQuery = userId
    ? setsQuery.or(`is_default.eq.true,created_by.eq.${userId}`)
    : setsQuery.eq("is_default", true);
  const { count: deckCount } = await setsQuery;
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
  const wrap = pillEl.closest(".hsk-filter-wrap");
  wrap
    .querySelectorAll(".hsk-pill")
    .forEach((p) => p.classList.remove("active"));
  pillEl.classList.add("active");
  if (type === "kos") {
    filterKosHSK(level);
    return;
  }
  const layerMap = {
    quiz: "layer-quiz",
    kalimat: "layer-kalimat",
    hanzi: "layer-hanzi",
  };
  const layer = document.getElementById(layerMap[type]);
  if (!layer) return;
  layer.querySelectorAll(".item-card[data-hsk]").forEach((card) => {
    card.style.display =
      level === "all" || card.dataset.hsk === level ? "" : "none";
  });
}

/* ── Init ── */
(async () => {
  await renderActList();
  updateDailyProgress();
})();
