/* ============================================================
   PROGRESS.JS — Sistem Unlock Silabus + Onboarding Banner
   Alur: Hafal Flashcard Day N (≥10 hafal) → Quiz Harian Day N
         Selesai Quiz Day N → unlock Day N+1
         Setiap milestone (unlock_after) → Quiz Kumulatif & Flashcard Kalimat
   ============================================================ */

/* ── Cache progress user ── */
let _dayProgressCache = null; // Map<day_number, row>
let _kalSetsUnlock = null; // Array<{id, unlock_after}> dari kalimat_sets
let _hanziSetsUnlock = null; // Array<{id, unlock_after}> dari hanzi_sets

/* ── Ambil & cache semua progress user ── */
async function loadDayProgress() {
  if (!currentUser) return new Map();
  const { data, error } = await supa
    .from("user_day_progress")
    .select(
      "day_number, flashcard_done, flashcard_done_at, quiz_done, quiz_done_at, hafal_count",
    )
    .eq("user_id", currentUser.id);
  if (error) {
    console.error("loadDayProgress:", error);
    return new Map();
  }
  const map = new Map();
  (data ?? []).forEach((r) => map.set(r.day_number, r));
  _dayProgressCache = map;
  return map;
}

/* ── Day tertinggi yang flashcard_done = true ── */
function getCurrentFlashcardDay(progressMap) {
  let max = 0;
  (progressMap ?? _dayProgressCache ?? new Map()).forEach((r, day) => {
    if (r.flashcard_done && day > max) max = day;
  });
  return max;
}

/* ── Day tertinggi yang quiz_done = true ── */
function getCurrentQuizDay(progressMap) {
  let max = 0;
  (progressMap ?? _dayProgressCache ?? new Map()).forEach((r, day) => {
    if (r.quiz_done && day > max) max = day;
  });
  return max;
}

/* ── Cek apakah flashcard day N boleh dibuka ── */
function isFlashcardUnlocked(dayNum, progressMap) {
  const map = progressMap ?? _dayProgressCache ?? new Map();
  if (dayNum === 1) return true; // Day 1 selalu terbuka
  const prev = map.get(dayNum - 1);
  return !!prev?.quiz_done; // Day N terbuka jika quiz Day N-1 selesai
}

/* ── Cek apakah quiz harian day N boleh dibuka ── */
function isQuizUnlocked(dayNum, progressMap) {
  const map = progressMap ?? _dayProgressCache ?? new Map();
  const row = map.get(dayNum);
  return !!row?.flashcard_done; // quiz terbuka jika flashcard selesai
}

/* ── Cek apakah kumulatif terbuka berdasarkan unlock_after ── */
function isKumulatifUnlocked(unlockAfter, progressMap) {
  const quizDay = getCurrentQuizDay(
    progressMap ?? _dayProgressCache ?? new Map(),
  );
  return quizDay >= unlockAfter;
}

/* ══════════════════════════════════════════════════════════════
   UPSERT PROGRESS FLASHCARD — dipanggil dari flashcard.js
   Tiap swipe hafal (quality=5) → increment hafal_count
   Saat hafal_count >= 10 → set flashcard_done = true
══════════════════════════════════════════════════════════════ */
async function recordFlashcardHafal(dayNum) {
  if (!currentUser || !dayNum) return;

  /* Ambil row saat ini */
  const { data: existing } = await supa
    .from("user_day_progress")
    .select("hafal_count, flashcard_done")
    .eq("user_id", currentUser.id)
    .eq("day_number", dayNum)
    .maybeSingle();

  const prevCount = existing?.hafal_count ?? 0;
  const wasDone = existing?.flashcard_done ?? false;
  const newCount = prevCount + 1;
  const nowDone = newCount >= 10;

  const payload = {
    user_id: currentUser.id,
    day_number: dayNum,
    hafal_count: newCount,
  };

  /* Set flashcard_done hanya sekali saat pertama kali mencapai 10 */
  if (nowDone && !wasDone) {
    payload.flashcard_done = true;
    payload.flashcard_done_at = new Date().toISOString();
  }

  await supa
    .from("user_day_progress")
    .upsert(payload, { onConflict: "user_id,day_number" });

  /* Update cache lokal */
  if (_dayProgressCache) {
    const cached = _dayProgressCache.get(dayNum) ?? {};
    _dayProgressCache.set(dayNum, {
      ...cached,
      hafal_count: newCount,
      flashcard_done: nowDone || wasDone,
      flashcard_done_at:
        nowDone && !wasDone
          ? payload.flashcard_done_at
          : cached.flashcard_done_at,
    });
  }

  /* Refresh banner & dashboard cards jika baru saja unlock */
  if (nowDone && !wasDone) {
    _recordDailyStreak();
    renderOnboardingBanner();
    renderDashboardCardStatus();
  }
}

/* ── Tandai quiz day N selesai — dipanggil dari quiz engine ── */
async function recordQuizDone(dayNum) {
  if (!currentUser || !dayNum) return;
  await supa.from("user_day_progress").upsert(
    {
      user_id: currentUser.id,
      day_number: dayNum,
      quiz_done: true,
      quiz_done_at: new Date().toISOString(),
    },
    { onConflict: "user_id,day_number" },
  );

  if (_dayProgressCache) {
    const cached = _dayProgressCache.get(dayNum) ?? {};
    _dayProgressCache.set(dayNum, { ...cached, quiz_done: true });
  }

  _recordDailyStreak();
  renderOnboardingBanner();
  renderDashboardCardStatus();
}

/* ══════════════════════════════════════════════════════════════
   ONBOARDING BANNER
   Menampilkan langkah belajar hari ini di atas dashboard
══════════════════════════════════════════════════════════════ */
async function renderOnboardingBanner() {
  const banner = document.getElementById("onboarding-day-banner");
  if (!banner) return;

  /* Sembunyikan jika belum login */
  if (!currentUser) {
    banner.style.display = "none";
    return;
  }

  const map = _dayProgressCache ?? (await loadDayProgress());
  const fcDay = getCurrentFlashcardDay(map); // day tertinggi flashcard done
  const qDay = getCurrentQuizDay(map); // day tertinggi quiz done

  /* Day yang sedang aktif = quiz_done_day + 1, minimal 1 */
  const activeDay = Math.max(1, qDay + 1);

  /* Jika semua 68 day selesai → sembunyikan banner */
  if (qDay >= 68) {
    banner.style.display = "none";
    return;
  }

  const fcDone = map.get(activeDay)?.flashcard_done ?? false;
  const qDone = map.get(activeDay)?.quiz_done ?? false;
  const hafal = map.get(activeDay)?.hafal_count ?? 0;

  /* Tentukan langkah aktif */
  // Langkah 1: Hafal flashcard (belum done)
  // Langkah 2: Kerjakan quiz (flashcard done, quiz belum)
  // Langkah 3: Selesai hari ini (quiz done)
  const step = qDone ? 3 : fcDone ? 2 : 1;

  const stepData = [
    {
      num: "1",
      name: `Hafal Flashcard Day ${activeDay}`,
      sub: fcDone
        ? `${Math.min(hafal, 20)} kartu hafal ✓`
        : `${hafal}/10 kartu hafal`,
      done: fcDone,
      active: step === 1,
    },
    {
      num: "2",
      name: `Quiz Harian Day ${activeDay}`,
      sub: qDone
        ? "Selesai ✓"
        : fcDone
          ? "Siap dikerjakan"
          : "Selesaikan flashcard dulu",
      done: qDone,
      active: step === 2,
    },
    {
      num: "3",
      name: "Day selesai!",
      sub: qDone
        ? `Day ${activeDay + 1} terbuka`
        : `Day ${activeDay + 1} akan terbuka`,
      done: qDone,
      active: step === 3,
    },
  ];

  /* CTA button */
  let ctaLabel = "";
  let ctaOnclick = "";
  if (step === 1) {
    /* Cari set_id flashcard untuk activeDay */
    ctaLabel = `Mulai Flashcard Day ${activeDay} →`;
    ctaOnclick = `_startFlashcardDay(${activeDay})`;
  } else if (step === 2) {
    ctaLabel = `Kerjakan Quiz Day ${activeDay} →`;
    ctaOnclick = `_startQuizDay(${activeDay})`;
  } else {
    ctaLabel = `Lanjut ke Day ${activeDay + 1} →`;
    ctaOnclick = `_startFlashcardDay(${activeDay + 1})`;
  }

  const pct = Math.round(((step - 1) / 3) * 100);

  banner.style.display = "";
  banner.innerHTML = `
    <div class="ob-banner-top">
      <div class="ob-banner-title">Day ${activeDay} dari 68</div>
      <div class="ob-banner-pct">${step - 1} / 3 selesai</div>
    </div>
    <div class="ob-banner-steps">
      ${stepData
        .map(
          (s) => `
        <div class="ob-banner-step ${s.done ? "done" : s.active ? "active" : "idle"}">
          <div class="ob-banner-step-num">${s.done ? "✓" : s.active ? "→" : ""} Langkah ${s.num}</div>
          <div class="ob-banner-step-name">${s.name}</div>
          <div class="ob-banner-step-sub">${s.sub}</div>
        </div>
      `,
        )
        .join("")}
    </div>
    <div class="ob-banner-prog-wrap">
      <div class="ob-banner-prog-fill" style="width:${pct}%"></div>
    </div>
    <div class="ob-banner-cta">
      <button class="ob-banner-btn" onclick="${ctaOnclick}">${ctaLabel}</button>
      <span class="ob-banner-hint">20 kosakata · ~10 menit</span>
    </div>
  `;
}

/* ── Mulai flashcard untuk day tertentu ── */
async function _startFlashcardDay(dayNum) {
  /* Cari set_id di flashcard_sets berdasarkan day_number */
  const { data } = await supa
    .from("flashcard_sets")
    .select("id")
    .eq("day_number", dayNum)
    .single();
  if (!data) return;
  const key = `fc${data.id}`;
  /* Tutup layer jika ada yang terbuka lalu mulai flashcard */
  startFC(key, data.id);
}

/* ── Mulai quiz untuk day tertentu ── */
async function _startQuizDay(dayNum) {
  const { data } = await supa
    .from("quiz_sets")
    .select("id, key")
    .eq("day_number", dayNum)
    .single();
  if (!data) {
    openLayer("layer-quiz");
    return;
  }
  /* Panggil fungsi startQuiz yang sudah ada */
  if (typeof startQuiz === "function")
    startQuiz(data.key ?? `q${data.id}`, data.id);
  else openLayer("layer-quiz");
}

/* ══════════════════════════════════════════════════════════════
   STATUS MENU CARDS — badge due/terbuka/terkunci
══════════════════════════════════════════════════════════════ */
async function renderDashboardCardStatus() {
  if (!currentUser) return;
  const map = _dayProgressCache ?? (await loadDayProgress());
  const fcDay = getCurrentFlashcardDay(map);
  const qDay = getCurrentQuizDay(map);
  const activeDay = Math.max(1, qDay + 1);

  /* ── Daftar Kata (Flashcard Kosakata) ── */
  _setCardBadge(
    "mc-kos-badge",
    isFlashcardUnlocked(activeDay, map)
      ? map.get(activeDay)?.flashcard_done
        ? "selesai"
        : "hari ini"
      : "terkunci",
  );

  /* ── Quiz Harian ── */
  const quizUnlocked = isQuizUnlocked(activeDay, map);
  _setCardBadge(
    "mc-quiz-badge",
    map.get(activeDay)?.quiz_done
      ? "selesai"
      : quizUnlocked
        ? "siap"
        : "terkunci",
  );
  _setCardLock(
    "menu-card-quiz",
    !quizUnlocked && !map.get(activeDay)?.quiz_done,
  );

  /* ── Quiz Kumulatif (kalimat_sets) ── */
  if (!_kalSetsUnlock) {
    const { data } = await supa.from("kalimat_sets").select("id, unlock_after");
    _kalSetsUnlock = (data ?? []).sort(
      (a, b) => (a.unlock_after ?? 0) - (b.unlock_after ?? 0),
    );
  }
  const kalUnlocked = _kalSetsUnlock.some((s) =>
    isKumulatifUnlocked(s.unlock_after, map),
  );
  _setCardBadge(
    "mc-kal-badge",
    kalUnlocked
      ? "terbuka"
      : `setelah Day ${_kalSetsUnlock[0]?.unlock_after ?? "?"}`,
  );
  _setCardLock("menu-card-kal", !kalUnlocked);

  /* ── Flashcard Kalimat (hanzi_sets) ── */
  if (!_hanziSetsUnlock) {
    const { data } = await supa.from("hanzi_sets").select("id, unlock_after");
    _hanziSetsUnlock = (data ?? []).sort(
      (a, b) => (a.unlock_after ?? 0) - (b.unlock_after ?? 0),
    );
  }
  const hanziUnlocked = _hanziSetsUnlock.some((s) =>
    isKumulatifUnlocked(s.unlock_after, map),
  );
  _setCardBadge(
    "mc-hanzi-badge",
    hanziUnlocked
      ? "terbuka"
      : `setelah Day ${_hanziSetsUnlock[0]?.unlock_after ?? "?"}`,
  );
  _setCardLock("menu-card-hanzi", !hanziUnlocked);
}

/* ── Helper: set teks badge di dalam menu card ── */
function _setCardBadge(elId, text) {
  const el = document.getElementById(elId);
  if (!el) return;
  el.textContent = text;
  el.className = "mc-status-badge";
  if (text === "selesai") el.classList.add("badge-done");
  else if (text === "hari ini" || text === "siap" || text === "terbuka")
    el.classList.add("badge-open");
  else el.classList.add("badge-lock");
}

/* ── Helper: kunci/buka klik menu card ── */
function _setCardLock(elId, locked) {
  const el = document.getElementById(elId);
  if (!el) return;
  if (locked) {
    el.classList.add("mc-locked");
    el.style.pointerEvents = "none";
    el.style.opacity = "0.45";
  } else {
    el.classList.remove("mc-locked");
    el.style.removeProperty("pointer-events");
    el.style.removeProperty("opacity");
  }
}

/* ══════════════════════════════════════════════════════════════
   INIT — dipanggil saat user login / dashboard dimuat
══════════════════════════════════════════════════════════════ */
async function initProgressSystem() {
  if (!currentUser) return;
  await loadDayProgress();
  renderOnboardingBanner();
  renderDashboardCardStatus();
}
