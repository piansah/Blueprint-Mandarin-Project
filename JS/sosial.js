/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   SOSIAL.JS — Leaderboard & Social Features
   Tab: Peringkat XP, Streak, Teman
   ============================================================ */

/* ── State ── */
let _sosialActiveTab = "xp"; // 'xp' | 'streak' | 'friends'
let _sosialActivePeriod = "week"; // 'week' | 'month' | 'all'
let _sosialLeaderboardCache = null;
let _sosialStreakCache = null;
let _sosialFriendsCache = null;
let _sosialLastFetch = 0;
let _sosialMyRank = null;
let _sosialTop3 = [];
let _sosialRankList = [];
let _sosialLastPeriod = "week";

/* ══════════════════════════════════════════════════════════════
   ENTRY POINT
══════════════════════════════════════════════════════════════ */

async function initSosialScreen() {
  const container = document.getElementById("sosial-scroll");
  if (!container) return;

  // Guest mode if not logged in
  if (!currentUser) {
    _renderSosialGuest();
    return;
  }

  // Reset state
  _sosialLeaderboardCache = null;
  _sosialStreakCache = null;
  _sosialFriendsCache = null;
  _sosialMyRank = null;
  _sosialTop3 = [];
  _sosialRankList = [];

  // Render skeleton
  _renderSosialSkeleton();

  // Load data based on active tab
  if (_sosialActiveTab === "xp") {
    await _loadXPLeaderboard(_sosialActivePeriod);
    _renderXPLeaderboard();
  } else if (_sosialActiveTab === "streak") {
    await _loadStreakLeaderboard(_sosialActivePeriod);
    _renderStreakLeaderboard();
  } else if (_sosialActiveTab === "friends") {
    await _loadFriendsList();
    _renderFriendsList();
  }
}

/* ══════════════════════════════════════════════════════════════
   TAB SWITCHING
══════════════════════════════════════════════════════════════ */

function sosialSwitchTab(tab) {
  _sosialActiveTab = tab;

  // Update UI
  document.querySelectorAll(".sosial-tab-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.tab === tab);
  });

  // Show/hide content containers
  const xpContainer = document.getElementById("sosial-xp-content");
  const streakContainer = document.getElementById("sosial-streak-content");
  const friendsContainer = document.getElementById("sosial-friends-content");

  if (xpContainer) xpContainer.style.display = tab === "xp" ? "block" : "none";
  if (streakContainer)
    streakContainer.style.display = tab === "streak" ? "block" : "none";
  if (friendsContainer)
    friendsContainer.style.display = tab === "friends" ? "block" : "none";

  // Load data if needed
  if (tab === "xp") {
    if (!_sosialLeaderboardCache || _sosialActivePeriod !== _sosialLastPeriod) {
      _loadXPLeaderboard(_sosialActivePeriod).then(() =>
        _renderXPLeaderboard(),
      );
    } else {
      _renderXPLeaderboard();
    }
  } else if (tab === "streak") {
    if (!_sosialStreakCache) {
      _loadStreakLeaderboard(_sosialActivePeriod).then(() =>
        _renderStreakLeaderboard(),
      );
    } else {
      _renderStreakLeaderboard();
    }
  } else if (tab === "friends") {
    if (!_sosialFriendsCache) {
      _loadFriendsList().then(() => _renderFriendsList());
    } else {
      _renderFriendsList();
    }
  }
}

function sosialSwitchPeriod(period, el) {
  _sosialActivePeriod = period;

  // Update UI
  document.querySelectorAll(".period-tab").forEach((tab) => {
    tab.classList.toggle("active", tab.dataset.period === period);
  });

  // Reload data
  if (_sosialActiveTab === "xp") {
    _loadXPLeaderboard(period).then(() => _renderXPLeaderboard());
  } else if (_sosialActiveTab === "streak") {
    _loadStreakLeaderboard(period).then(() => _renderStreakLeaderboard());
  }
}

/* ══════════════════════════════════════════════════════════════
   XP LEADERBOARD
══════════════════════════════════════════════════════════════ */

async function _loadXPLeaderboard(period) {
  // Throttle: 30 detik
  if (!throttleOp("leaderboard_xp", 30000) && _sosialLeaderboardCache) {
    return;
  }

  const container = document.getElementById("sosial-xp-content");
  if (container) {
    container.innerHTML =
      '<div class="sosial-loading"><span class="spinner"></span> Memuat peringkat...</div>';
    container.style.display = "block";
  }

  try {
    // Hitung tanggal mulai berdasarkan period
    let startDate = null;
    const now = new Date();
    if (period === "week") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 7);
    } else if (period === "month") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 30);
    }

    // PERBAIKAN: pakai updated_at (karena created_at tidak ada di tabel)
    let query = supa
      .from("user_scores")
      .select("user_id, score, updated_at, type");

    if (startDate) {
      const startStr = startDate.toISOString();
      query = query.gte("updated_at", startStr);
    }

    const { data: scores, error } = await query;

    if (error) {
      console.error("_loadXPLeaderboard query error:", error);
      throw new Error(error.message);
    }

    if (!scores || scores.length === 0) {
      _sosialLeaderboardCache = [];
      _sosialMyRank = null;
      _renderXPLeaderboardEmpty();
      return;
    }

    // Group by user_id, sum XP
    const userXPMap = new Map();
    scores.forEach((s) => {
      const xpValue = s.score || 0;
      const current = userXPMap.get(s.user_id) || 0;
      userXPMap.set(s.user_id, current + xpValue);
    });

    const userIds = Array.from(userXPMap.keys());
    if (userIds.length === 0) {
      _sosialLeaderboardCache = [];
      _sosialMyRank = null;
      _renderXPLeaderboardEmpty();
      return;
    }

    // Fetch user profiles
    const { data: profiles, error: profError } = await supa
      .from("user_profile")
      .select("user_id, display_name, selected_avatar")
      .in("user_id", userIds);

    if (profError) {
      console.error("_loadXPLeaderboard profile error:", profError);
    }

    const profileMap = new Map();
    (profiles || []).forEach((p) => {
      profileMap.set(p.user_id, p);
    });

    // Build leaderboard array
    const leaderboard = [];
    for (const [userId, totalXP] of userXPMap.entries()) {
      const profile = profileMap.get(userId);
      let displayName = profile?.display_name;
      if (!displayName || displayName === "") {
        displayName = "Pelajar";
      }
      leaderboard.push({
        user_id: userId,
        xp: totalXP,
        display_name: displayName,
        selected_avatar: profile?.selected_avatar || null,
        isMe: userId === currentUser.id,
      });
    }

    // Sort by XP descending
    leaderboard.sort((a, b) => b.xp - a.xp);

    // Assign ranks
    leaderboard.forEach((item, idx) => {
      item.rank = idx + 1;
    });

    _sosialLeaderboardCache = leaderboard;
    _sosialLastPeriod = period;

    // Find current user's rank
    _sosialMyRank = leaderboard.find((item) => item.isMe) || null;

    // Extract top 3
    _sosialTop3 = leaderboard.slice(0, 3);
    _sosialRankList = leaderboard.slice(3, 13); // rank 4-13

    _renderXPLeaderboard();
  } catch (err) {
    console.error("_loadXPLeaderboard error:", err);
    const container = document.getElementById("sosial-xp-content");
    if (container) {
      container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">⚠️</div><div>Gagal memuat leaderboard: ${err.message || "Coba lagi nanti"}</div></div>`;
    }
  }
}

function _renderXPLeaderboard() {
  const container = document.getElementById("sosial-xp-content");
  if (!container) return;

  if (!_sosialLeaderboardCache || _sosialLeaderboardCache.length === 0) {
    _renderXPLeaderboardEmpty();
    return;
  }

  let html = "";

  // Podium top 3
  if (_sosialTop3.length > 0) {
    html += `<div class="sosial-podium"><div class="podium-row">`;

    // Reorder: rank 2 (left), rank 1 (center), rank 3 (right)
    const rank2 = _sosialTop3.find((item) => item.rank === 2);
    const rank1 = _sosialTop3.find((item) => item.rank === 1);
    const rank3 = _sosialTop3.find((item) => item.rank === 3);

    const renderPodiumItem = (item, rankClass, medal) => {
      if (!item) return "";
      const avatarChar = _getAvatarChar(item.selected_avatar);
      const gelar = _getGelarByXP(item.xp);
      return `
        <div class="podium-item ${rankClass}">
          <div class="podium-medal">${medal}</div>
          <div class="podium-avatar">${avatarChar}</div>
          <div class="podium-name">${_escapeHtml(item.display_name)}</div>
          <div class="podium-gelar">${gelar?.hanzi || "学者"}</div>
          <div class="podium-xp">${item.xp.toLocaleString()} XP</div>
          <div class="podium-bar"></div>
        </div>
      `;
    };

    html += renderPodiumItem(rank2, "r2", "🥈");
    html += renderPodiumItem(rank1, "r1", "🥇");
    html += renderPodiumItem(rank3, "r3", "🥉");

    html += `</div></div>`;
  }

  // Divider
  const totalRank = _sosialRankList.length + 3;
  html += `<div class="sosial-divider">Peringkat 4–${totalRank}</div>`;

  // Rank list 4-13
  _sosialRankList.forEach((item) => {
    const avatarChar = _getAvatarChar(item.selected_avatar);
    const gelar = _getGelarByXP(item.xp);
    const xpPercent = _getXpPercent(item.xp);
    const isMe = item.isMe;

    html += `
      <div class="sosial-list-item ${isMe ? "is-me" : ""}">
        <div class="sosial-rank-num">${item.rank}</div>
        <div class="sosial-list-avatar">${avatarChar}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name">${_escapeHtml(item.display_name)}${isMe ? " · Kamu" : ""}</div>
          <div class="sosial-list-sub">
            <span style="color:var(--dim2);">${gelar?.label || "Pelajar"}</span>
          </div>
        </div>
        <div class="sosial-list-right">
          <div class="sosial-list-xp-num">${item.xp.toLocaleString()}</div>
          <div class="sosial-list-xp-lbl">XP</div>
          <div class="xp-mini-bar">
            <div class="xp-mini-fill" style="width:${xpPercent}%"></div>
          </div>
        </div>
      </div>
    `;
  });

  // My rank banner (if not in top 13)
  if (_sosialMyRank && _sosialMyRank.rank > 13) {
    const rankAbove = _sosialRankList[_sosialRankList.length - 1];
    const xpGap = rankAbove ? rankAbove.xp - _sosialMyRank.xp : 0;
    const xpPercentNext = rankAbove
      ? Math.min(100, ((_sosialMyRank.xp - (rankAbove.xp - 500)) / 500) * 100)
      : 0;

    html += `
      <div class="my-rank-banner">
        <div>
          <div class="my-rank-num">#${_sosialMyRank.rank}</div>
          <div class="my-rank-sub">peringkatmu</div>
        </div>
        <div style="flex:1; padding: 0 10px;">
          <div style="font-size:10px; color:var(--dim2); margin-bottom:4px;">
            ${rankAbove ? `Jarak ke #${rankAbove.rank} · ${_escapeHtml(rankAbove.display_name)}` : "Pertahankan belajarmu!"}
          </div>
          <div class="xp-mini-bar" style="width:100%; height:4px;">
            <div class="xp-mini-fill" style="width:${xpPercentNext}%;"></div>
          </div>
          <div style="font-size:10px; color:var(--dim2); margin-top:3px;">
            ${xpGap > 0 ? `${xpGap.toLocaleString()} XP lagi` : "Selamat! Kamu naik peringkat!"}
          </div>
        </div>
        <div class="sosial-list-xp-num">${_sosialMyRank.xp.toLocaleString()} XP</div>
      </div>
    `;
  }

  container.innerHTML = html;
}

function _renderXPLeaderboardEmpty() {
  const container = document.getElementById("sosial-xp-content");
  if (!container) return;
  container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">📊</div><div>Belum ada data peringkat untuk periode ini.<br>Terus belajar untuk masuk leaderboard!</div></div>`;
}

/* ══════════════════════════════════════════════════════════════
   STREAK LEADERBOARD
══════════════════════════════════════════════════════════════ */

async function _loadStreakLeaderboard(period) {
  if (!throttleOp("leaderboard_streak", 30000) && _sosialStreakCache) {
    return;
  }

  const container = document.getElementById("sosial-streak-content");
  if (container) {
    container.innerHTML =
      '<div class="sosial-loading"><span class="spinner"></span> Memuat streak...</div>';
    container.style.display = "block";
  }

  try {
    // Hitung tanggal mulai berdasarkan period
    let startDate = null;
    const now = new Date();
    if (period === "week") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 7);
    } else if (period === "month") {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 30);
    }

    // Query daily_streaks
    let query = supa.from("daily_streaks").select("user_id, date");

    if (startDate) {
      const startStr = startDate.toISOString().slice(0, 10);
      query = query.gte("date", startStr);
    }

    const { data: streaks, error } = await query;

    if (error) {
      console.error("_loadStreakLeaderboard error:", error);
      throw new Error(error.message);
    }

    if (!streaks || streaks.length === 0) {
      _sosialStreakCache = [];
      _renderStreakLeaderboardEmpty();
      return;
    }

    // Group by user_id, count unique dates
    const userStreakMap = new Map();
    streaks.forEach((s) => {
      const current = userStreakMap.get(s.user_id) || new Set();
      current.add(s.date);
      userStreakMap.set(s.user_id, current);
    });

    // Convert to streak count
    const userStreakCounts = [];
    for (const [userId, datesSet] of userStreakMap.entries()) {
      userStreakCounts.push({
        user_id: userId,
        streak: datesSet.size,
      });
    }

    // Sort by streak descending
    userStreakCounts.sort((a, b) => b.streak - a.streak);

    // Ambil user_ids
    const userIds = userStreakCounts.map((item) => item.user_id);
    if (userIds.length === 0) {
      _sosialStreakCache = [];
      _renderStreakLeaderboardEmpty();
      return;
    }

    // Fetch user profiles
    const { data: profiles, error: profError } = await supa
      .from("user_profile")
      .select("user_id, display_name, selected_avatar")
      .in("user_id", userIds);

    if (profError) {
      console.error("_loadStreakLeaderboard profile error:", profError);
    }

    const profileMap = new Map();
    (profiles || []).forEach((p) => {
      profileMap.set(p.user_id, p);
    });

    // Build leaderboard
    const leaderboard = userStreakCounts.map((item, idx) => {
      const profile = profileMap.get(item.user_id);
      let displayName = profile?.display_name || "Pelajar";
      return {
        user_id: item.user_id,
        streak: item.streak,
        display_name: displayName,
        selected_avatar: profile?.selected_avatar || null,
        rank: idx + 1,
        isMe: item.user_id === currentUser.id,
      };
    });

    _sosialStreakCache = leaderboard;

    // Get current user's streak for banner
    await _loadCurrentUserStreak();
  } catch (err) {
    console.error("_loadStreakLeaderboard error:", err);
    const container = document.getElementById("sosial-streak-content");
    if (container) {
      container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">⚠️</div><div>Gagal memuat streak: ${err.message || "Coba lagi nanti"}</div></div>`;
    }
  }
}

async function _loadCurrentUserStreak() {
  if (!currentUser) return;

  try {
    // Get user's streak data
    const { data: streaks, error } = await supa
      .from("daily_streaks")
      .select("date")
      .eq("user_id", currentUser.id)
      .order("date", { ascending: false });

    if (error) throw error;

    const dates = new Set(streaks?.map((s) => s.date) || []);
    const currentStreak = dates.size;

    // Calculate best streak (consecutive days)
    let bestStreak = 0;
    if (streaks && streaks.length > 0) {
      const sortedDates = streaks.map((s) => s.date).sort();
      let streak = 1;
      for (let i = 1; i < sortedDates.length; i++) {
        const prev = new Date(sortedDates[i - 1]);
        const curr = new Date(sortedDates[i]);
        const diffDays = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
        if (diffDays === 1) {
          streak++;
        } else {
          bestStreak = Math.max(bestStreak, streak);
          streak = 1;
        }
      }
      bestStreak = Math.max(bestStreak, streak);
    }

    // Render streak banner
    await _renderStreakBanner(currentStreak, bestStreak);
  } catch (err) {
    console.error("_loadCurrentUserStreak error:", err);
  }
}

async function _renderStreakBanner(currentStreak, bestStreak) {
  const bannerContainer = document.getElementById("sosial-streak-banner");
  if (!bannerContainer) return;

  // Get last 7 days activity
  const today = new Date().toLocaleDateString("en-CA");
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Days.push(d.toLocaleDateString("en-CA"));
  }

  const { data: userStreakData } = await supa
    .from("daily_streaks")
    .select("date")
    .eq("user_id", currentUser.id)
    .in("date", last7Days);

  const activeDates = new Set(userStreakData?.map((d) => d.date) || []);
  const dayNames = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];

  let dotsHtml = '<div class="streak-dots-row">';
  last7Days.forEach((date, idx) => {
    const isActive = activeDates.has(date);
    const isToday = date === today;
    let statusClass = "";
    let mark = "";

    if (isToday) {
      statusClass = "today";
      mark = "●";
    } else if (isActive) {
      statusClass = "done";
      mark = "✓";
    } else {
      statusClass = "miss";
      mark = "✗";
    }

    dotsHtml += `
      <div class="s-dot ${statusClass}">
        <div class="s-dot-fill">
          <div class="s-dot-mark">${mark}</div>
        </div>
        <div class="s-dot-day">${dayNames[idx]}</div>
      </div>
    `;
  });
  dotsHtml += "</div>";

  const consistency = Math.round((activeDates.size / 7) * 100);

  bannerContainer.innerHTML = `
    <div class="streak-banner">
      <div class="streak-banner-inner">
        <div class="streak-banner-top">
          <div>
            <div class="streak-banner-label">Streak kamu</div>
            <div style="display:flex;align-items:baseline;gap:6px;margin-top:4px;">
              <div class="streak-days-big">${currentStreak}</div>
              <div class="streak-days-lbl">hari belajar</div>
            </div>
          </div>
          <div style="display:flex;flex-direction:column;align-items:center;gap:2px;">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C9 7 6 9 6 13a6 6 0 0012 0c0-4-3-6-6-11z" fill="#e8c96d" opacity="0.9"/>
              <path d="M12 10c-1 2.5-2 3.5-2 5a2 2 0 004 0c0-1.5-1-2.5-2-5z" fill="#fff" opacity="0.4"/>
            </svg>
          </div>
        </div>

        ${dotsHtml}

        <div class="streak-stats-row">
          <div class="streak-stat">
            <div class="streak-stat-n">${currentStreak}</div>
            <div class="streak-stat-l">Total hari</div>
          </div>
          <div class="streak-stat">
            <div class="streak-stat-n">${bestStreak}</div>
            <div class="streak-stat-l">Streak terbaik</div>
          </div>
          <div class="streak-stat">
            <div class="streak-stat-n">${consistency}%</div>
            <div class="streak-stat-l">Konsistensi</div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function _renderStreakLeaderboard() {
  const container = document.getElementById("sosial-streak-content");
  if (!container) return;

  if (!_sosialStreakCache || _sosialStreakCache.length === 0) {
    _renderStreakLeaderboardEmpty();
    return;
  }

  // Ambil top 3 streak
  const top3 = _sosialStreakCache.slice(0, 3);
  const restList = _sosialStreakCache.slice(3, 13);

  let html = "";

  // Top 3 streak
  if (top3.length > 0) {
    html += `<div class="sosial-podium"><div class="podium-row">`;

    const rank2 = top3.find((item) => item.rank === 2);
    const rank1 = top3.find((item) => item.rank === 1);
    const rank3 = top3.find((item) => item.rank === 3);

    const renderStreakPodium = (item, rankClass, medal) => {
      if (!item) return "";
      const avatarChar = _getAvatarChar(item.selected_avatar);
      return `
        <div class="podium-item ${rankClass}">
          <div class="podium-medal">${medal}</div>
          <div class="podium-avatar">${avatarChar}</div>
          <div class="podium-name">${_escapeHtml(item.display_name)}</div>
          <div class="podium-gelar">🔥 ${item.streak} hari</div>
          <div class="podium-xp">${item.streak} hari streak</div>
          <div class="podium-bar"></div>
        </div>
      `;
    };

    html += renderStreakPodium(rank2, "r2", "🥈");
    html += renderStreakPodium(rank1, "r1", "🥇");
    html += renderStreakPodium(rank3, "r3", "🥉");

    html += `</div></div>`;
  }

  html += `<div class="sosial-divider">Selengkapnya</div>`;

  restList.forEach((item) => {
    const avatarChar = _getAvatarChar(item.selected_avatar);
    const isMe = item.isMe;

    html += `
      <div class="sosial-list-item ${isMe ? "is-me" : ""}">
        <div class="sosial-rank-num">${item.rank}</div>
        <div class="sosial-list-avatar">${avatarChar}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name">${_escapeHtml(item.display_name)}${isMe ? " · Kamu" : ""}</div>
          <div class="sosial-list-sub">
            <div class="streak-pill"><div class="streak-pill-dot"></div>${item.streak} hari streak</div>
          </div>
        </div>
        <div class="sosial-list-right">
          <div class="sosial-list-xp-num">${item.streak}</div>
          <div class="sosial-list-xp-lbl">hari</div>
        </div>
      </div>
    `;
  });

  // My rank banner for streak
  const myStreakItem = _sosialStreakCache.find((item) => item.isMe);
  if (myStreakItem && myStreakItem.rank > 13) {
    const rankAbove = restList[restList.length - 1];
    const gap = rankAbove ? rankAbove.streak - myStreakItem.streak : 0;

    html += `
      <div class="my-rank-banner">
        <div>
          <div class="my-rank-num">#${myStreakItem.rank}</div>
          <div class="my-rank-sub">peringkat streakmu</div>
        </div>
        <div style="flex:1; padding: 0 10px;">
          <div style="font-size:10px; color:var(--dim2); margin-bottom:4px;">
            ${rankAbove ? `Jarak ke #${rankAbove.rank} · ${_escapeHtml(rankAbove.display_name)}` : "Pertahankan streakmu!"}
          </div>
          <div class="xp-mini-bar" style="width:100%; height:4px;">
            <div class="xp-mini-fill" style="width:${Math.min(100, (myStreakItem.streak / (rankAbove?.streak || 1)) * 100)}%;"></div>
          </div>
          <div style="font-size:10px; color:var(--dim2); margin-top:3px;">
            ${gap > 0 ? `${gap} hari lagi` : "Selamat! Kamu naik peringkat!"}
          </div>
        </div>
        <div style="font-size:12px; color:var(--green); font-weight:600;">${myStreakItem.streak} hari</div>
      </div>
    `;
  }

  container.innerHTML = html;
}

function _renderStreakLeaderboardEmpty() {
  const container = document.getElementById("sosial-streak-content");
  if (!container) return;
  container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">🔥</div><div>Belum ada data streak untuk periode ini.<br>Belajar setiap hari untuk membangun streak!</div></div>`;
}

/* ══════════════════════════════════════════════════════════════
   FRIENDS LIST
══════════════════════════════════════════════════════════════ */

async function _loadFriendsList() {
  if (!throttleOp("friends_list", 60000) && _sosialFriendsCache) {
    _renderFriendsList();
    return;
  }

  const container = document.getElementById("sosial-friends-content");
  if (container) {
    container.innerHTML =
      '<div class="sosial-loading"><span class="spinner"></span> Memuat teman...</div>';
    container.style.display = "block";
  }

  try {
    // Untuk MVP, tampilkan user dengan XP tertinggi sebagai rekomendasi teman
    const { data: topUsers, error } = await supa
      .from("user_scores")
      .select("user_id")
      .limit(30);

    if (error) throw error;

    const userIds = [...new Set((topUsers || []).map((u) => u.user_id))];
    if (userIds.length === 0) {
      _sosialFriendsCache = [];
      _renderFriendsListEmpty();
      return;
    }

    const { data: profiles, error: profError } = await supa
      .from("user_profile")
      .select("user_id, display_name, selected_avatar")
      .in("user_id", userIds);

    if (profError) {
      console.error("_loadFriendsList profile error:", profError);
    }

    const profileMap = new Map();
    (profiles || []).forEach((p) => {
      profileMap.set(p.user_id, p);
    });

    const friendsList = userIds.slice(0, 20).map((uid, idx) => {
      const profile = profileMap.get(uid);
      let displayName = profile?.display_name;
      if (!displayName || displayName === "") {
        displayName = `Pelajar ${idx + 1}`;
      }
      return {
        user_id: uid,
        display_name: displayName,
        selected_avatar: profile?.selected_avatar || null,
        isMe: uid === currentUser.id,
      };
    });

    // Filter out current user and sort by name
    const filtered = friendsList.filter((f) => !f.isMe);
    filtered.sort((a, b) => a.display_name.localeCompare(b.display_name));

    _sosialFriendsCache = filtered;
    _renderFriendsList();
  } catch (err) {
    console.error("_loadFriendsList error:", err);
    const container = document.getElementById("sosial-friends-content");
    if (container) {
      container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">⚠️</div><div>Gagal memuat daftar teman: ${err.message || "Coba lagi nanti"}</div></div>`;
    }
  }
}

function _renderFriendsList() {
  const container = document.getElementById("sosial-friends-content");
  if (!container) return;

  if (!_sosialFriendsCache || _sosialFriendsCache.length === 0) {
    _renderFriendsListEmpty();
    return;
  }

  let html = `<div class="sosial-divider">Teman Aktif</div>`;

  _sosialFriendsCache.forEach((friend) => {
    const avatarChar = _getAvatarChar(friend.selected_avatar);

    html += `
      <div class="sosial-list-item">
        <div class="sosial-list-avatar">${avatarChar}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name">${_escapeHtml(friend.display_name)}</div>
          <div class="sosial-list-sub">
            <span style="color:var(--dim2);">Belajar Mandarin</span>
          </div>
        </div>
        <div class="sosial-list-right">
          <button class="btn-follow" style="background:var(--sur2); border:1px solid var(--bdr); border-radius:20px; padding:4px 12px; font-size:10px; color:var(--dim2); cursor:pointer;" onclick="showToast('Fitur follow akan segera hadir!', 'info')">
            Follow
          </button>
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}

function _renderFriendsListEmpty() {
  const container = document.getElementById("sosial-friends-content");
  if (!container) return;
  container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">👥</div><div>Belum ada teman.<br>Ajak temanmu belajar Mandarin!</div></div>`;
}

/* ══════════════════════════════════════════════════════════════
   RENDER HELPERS
══════════════════════════════════════════════════════════════ */

function _renderSosialGuest() {
  const container = document.getElementById("sosial-scroll");
  if (!container) return;
  container.innerHTML = `
    <div class="sosial-guest-wrap">
      <div class="sosial-guest-icon">🏆</div>
      <div class="sosial-guest-title">Komunitas Belajar</div>
      <div class="sosial-guest-sub">Login untuk melihat peringkat dan bersaing dengan pembelajar lain!</div>
      <button class="sosial-guest-btn" onclick="openAuthModal()">Login / Daftar</button>
    </div>
  `;
}

function _renderSosialSkeleton() {
  const container = document.getElementById("sosial-scroll");
  if (!container) return;
  container.innerHTML = `
    <div class="sosial-loading">
      <span class="spinner"></span> Memuat...
    </div>
  `;
}

function _getAvatarChar(selectedAvatarId) {
  if (!selectedAvatarId) return "学";
  // Coba cari dari AVATAR_COLLECTION (global dari avatar.js)
  if (typeof AVATAR_COLLECTION !== "undefined" && AVATAR_COLLECTION) {
    const avatar = AVATAR_COLLECTION.find((a) => a.id === selectedAvatarId);
    if (avatar && avatar.hanzi) return avatar.hanzi;
  }
  return "学";
}

function _getGelarByXP(xp) {
  // Gunakan sistem level yang sudah ada
  if (
    typeof calcLevel === "function" &&
    typeof TITLES !== "undefined" &&
    TITLES
  ) {
    const level = calcLevel(xp);

    // Cari gelar tertinggi yang levelnya <= level user
    let gelar = TITLES[0]; // default: level 10
    for (const t of TITLES) {
      if (level >= t.level) gelar = t;
    }
    return { hanzi: gelar.hanzi, label: gelar.label };
  }

  // Fallback jika sistem level tidak tersedia
  return { hanzi: "初学", label: "Pemula" };
}

function _getXpPercent(xp) {
  let maxXP = 10000;
  if (typeof _calcMaxXP === "function") {
    maxXP = _calcMaxXP();
  }
  return Math.min(100, Math.round((xp / maxXP) * 100));
}

function _escapeHtml(str) {
  if (!str) return "";
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
