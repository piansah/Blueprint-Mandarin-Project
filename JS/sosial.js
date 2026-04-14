/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   SOSIAL.JS — Leaderboard & Social Features
   Tab: Peringkat XP, Streak, Teman
   ============================================================ */

/* ── State ── */
let _sosialActiveTab = 'xp'; // 'xp' | 'streak' | 'friends'
let _sosialActivePeriod = 'week'; // 'week' | 'month' | 'all'
let _sosialLeaderboardCache = null;
let _sosialLastFetch = 0;
let _sosialMyRank = null;
let _sosialTop3 = [];
let _sosialRankList = [];

/* ══════════════════════════════════════════════════════════════
   ENTRY POINT
══════════════════════════════════════════════════════════════ */

async function initSosialScreen() {
  const container = document.getElementById('sosial-scroll');
  if (!container) return;

  // Guest mode if not logged in
  if (!currentUser) {
    _renderSosialGuest();
    return;
  }

  // Reset state
  _sosialLeaderboardCache = null;
  _sosialMyRank = null;
  _sosialTop3 = [];
  _sosialRankList = [];

  // Render skeleton
  _renderSosialSkeleton();

  // Load data based on active tab
  if (_sosialActiveTab === 'xp') {
    await _loadXPLeaderboard(_sosialActivePeriod);
    _renderXPLeaderboard();
  } else if (_sosialActiveTab === 'streak') {
    await _loadStreakLeaderboard(_sosialActivePeriod);
    _renderStreakLeaderboard();
  } else if (_sosialActiveTab === 'friends') {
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
  document.querySelectorAll('.sosial-tab-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });

  // Show/hide content containers
  const xpContainer = document.getElementById('sosial-xp-content');
  const streakContainer = document.getElementById('sosial-streak-content');
  const friendsContainer = document.getElementById('sosial-friends-content');

  if (xpContainer) xpContainer.style.display = tab === 'xp' ? '' : 'none';
  if (streakContainer) streakContainer.style.display = tab === 'streak' ? '' : 'none';
  if (friendsContainer) friendsContainer.style.display = tab === 'friends' ? '' : 'none';

  // Load data if needed
  if (tab === 'xp') {
    if (!_sosialLeaderboardCache || _sosialActivePeriod !== _sosialLastPeriod) {
      _loadXPLeaderboard(_sosialActivePeriod).then(() => _renderXPLeaderboard());
    } else {
      _renderXPLeaderboard();
    }
  } else if (tab === 'streak') {
    _loadStreakLeaderboard(_sosialActivePeriod).then(() => _renderStreakLeaderboard());
  } else if (tab === 'friends') {
    _loadFriendsList().then(() => _renderFriendsList());
  }
}

function sosialSwitchPeriod(period, el) {
  _sosialActivePeriod = period;

  // Update UI
  document.querySelectorAll('.period-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.period === period);
  });

  // Reload data
  if (_sosialActiveTab === 'xp') {
    _loadXPLeaderboard(period).then(() => _renderXPLeaderboard());
  } else if (_sosialActiveTab === 'streak') {
    _loadStreakLeaderboard(period).then(() => _renderStreakLeaderboard());
  }
}

/* ══════════════════════════════════════════════════════════════
   XP LEADERBOARD
══════════════════════════════════════════════════════════════ */

async function _loadXPLeaderboard(period) {
  // Throttle: 30 detik
  if (!throttleOp('leaderboard_xp', 30000) && _sosialLeaderboardCache) {
    return;
  }

  const container = document.getElementById('sosial-xp-content');
  if (container) {
    container.innerHTML = '<div class="sosial-loading"><span class="spinner"></span> Memuat peringkat...</div>';
  }

  try {
    // Hitung tanggal mulai berdasarkan period
    let startDate = null;
    const now = new Date();
    if (period === 'week') {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 7);
    } else if (period === 'month') {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 30);
    }

    // Query user_scores
    let query = supa.from('user_scores').select('user_id, score, created_at, type');

    if (startDate) {
      query = query.gte('created_at', startDate.toISOString());
    }

    const { data: scores, error } = await query;

    if (error) throw error;

    // Group by user_id, sum XP
    const userXPMap = new Map();
    (scores || []).forEach(s => {
      // Skip jika score bukan XP yang valid (cerita_quiz, fc_session, dll sudah include)
      const xpValue = s.score || 0;
      const current = userXPMap.get(s.user_id) || 0;
      userXPMap.set(s.user_id, current + xpValue);
    });

    // Ambil semua user_ids yang unik
    const userIds = Array.from(userXPMap.keys());
    if (userIds.length === 0) {
      _sosialLeaderboardCache = [];
      _sosialMyRank = null;
      return;
    }

    // Fetch user profiles
    const { data: profiles, error: profError } = await supa
      .from('user_profile')
      .select('user_id, display_name, selected_avatar')
      .in('user_id', userIds);

    if (profError) throw profError;

    // Fetch auth users untuk email (fallback name)
    const { data: users, error: userError } = await supa.auth.admin.listUsers();
    const userMap = new Map();
    if (!userError && users) {
      users.users.forEach(u => {
        userMap.set(u.id, u.email?.split('@')[0] || 'Pengguna');
      });
    }

    // Build leaderboard array
    const profileMap = new Map();
    (profiles || []).forEach(p => {
      profileMap.set(p.user_id, p);
    });

    const leaderboard = [];
    for (const [userId, totalXP] of userXPMap.entries()) {
      const profile = profileMap.get(userId);
      let displayName = profile?.display_name;
      if (!displayName || displayName === '') {
        displayName = userMap.get(userId) || 'Pelajar';
      }
      const avatar = profile?.selected_avatar || null;
      leaderboard.push({
        user_id: userId,
        xp: totalXP,
        display_name: displayName,
        selected_avatar: avatar,
        isMe: userId === currentUser.id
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
    _sosialMyRank = leaderboard.find(item => item.isMe) || null;

    // Extract top 3
    _sosialTop3 = leaderboard.slice(0, 3);
    _sosialRankList = leaderboard.slice(3, 13); // rank 4-13

  } catch (err) {
    console.error('_loadXPLeaderboard error:', err);
    const container = document.getElementById('sosial-xp-content');
    if (container) {
      container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">⚠️</div><div>Gagal memuat leaderboard</div></div>`;
    }
  }
}

function _renderXPLeaderboard() {
  const container = document.getElementById('sosial-xp-content');
  if (!container) return;

  if (!_sosialLeaderboardCache || _sosialLeaderboardCache.length === 0) {
    container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">📊</div><div>Belum ada data peringkat untuk periode ini</div></div>`;
    return;
  }

  let html = '';

  // Podium top 3
  if (_sosialTop3.length > 0) {
    html += `<div class="sosial-podium"><div class="podium-row">`;

    // Reorder: rank 2 (left), rank 1 (center), rank 3 (right)
    const rank2 = _sosialTop3.find(item => item.rank === 2);
    const rank1 = _sosialTop3.find(item => item.rank === 1);
    const rank3 = _sosialTop3.find(item => item.rank === 3);

    const renderPodiumItem = (item, rankClass, medal) => {
      if (!item) return '';
      const avatarChar = _getAvatarChar(item.selected_avatar);
      const gelar = _getGelarByXP(item.xp);
      return `
        <div class="podium-item ${rankClass}">
          <div class="podium-medal">${medal}</div>
          <div class="podium-avatar">${avatarChar}</div>
          <div class="podium-name">${_escapeHtml(item.display_name)}</div>
          <div class="podium-gelar">${gelar?.hanzi || '学者'}</div>
          <div class="podium-xp">${item.xp.toLocaleString()} XP</div>
          <div class="podium-bar"></div>
        </div>
      `;
    };

    html += renderPodiumItem(rank2, 'r2', '🥈');
    html += renderPodiumItem(rank1, 'r1', '🥇');
    html += renderPodiumItem(rank3, 'r3', '🥉');

    html += `</div></div>`;
  }

  // Divider
  html += `<div class="sosial-divider">Peringkat 4–${_sosialRankList.length + 3}</div>`;

  // Rank list 4-13
  _sosialRankList.forEach(item => {
    const avatarChar = _getAvatarChar(item.selected_avatar);
    const gelar = _getGelarByXP(item.xp);
    const xpPercent = _getXpPercent(item.xp);
    const isMe = item.isMe;

    html += `
      <div class="sosial-list-item ${isMe ? 'is-me' : ''}">
        <div class="sosial-rank-num">${item.rank}</div>
        <div class="sosial-list-avatar">${avatarChar}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name">${_escapeHtml(item.display_name)}${isMe ? ' · Kamu' : ''}</div>
          <div class="sosial-list-sub">
            <span style="color:var(--dim2);">${gelar?.label || 'Pelajar'}</span>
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
    const xpPercentNext = rankAbove ? Math.min(100, ((_sosialMyRank.xp - (rankAbove.xp - 500)) / 500) * 100) : 0;

    html += `
      <div class="my-rank-banner">
        <div>
          <div class="my-rank-num">#${_sosialMyRank.rank}</div>
          <div class="my-rank-sub">peringkatmu</div>
        </div>
        <div style="flex:1; padding: 0 10px;">
          <div style="font-size:10px; color:var(--dim2); margin-bottom:4px;">
            ${rankAbove ? `Jarak ke #${rankAbove.rank} · ${_escapeHtml(rankAbove.display_name)}` : 'Pertahankan streakmu!'}
          </div>
          <div class="xp-mini-bar" style="width:100%; height:4px;">
            <div class="xp-mini-fill" style="width:${xpPercentNext}%;"></div>
          </div>
          <div style="font-size:10px; color:var(--dim2); margin-top:3px;">
            ${xpGap > 0 ? `${xpGap.toLocaleString()} XP lagi` : 'Selamat! Kamu naik peringkat!'}
          </div>
        </div>
        <div class="sosial-list-xp-num">${_sosialMyRank.xp.toLocaleString()} XP</div>
      </div>
    `;
  }

  container.innerHTML = html;
}

/* ══════════════════════════════════════════════════════════════
   STREAK LEADERBOARD
══════════════════════════════════════════════════════════════ */

let _streakLeaderboardCache = null;

async function _loadStreakLeaderboard(period) {
  if (!throttleOp('leaderboard_streak', 30000) && _streakLeaderboardCache) {
    return;
  }

  const container = document.getElementById('sosial-streak-content');
  if (container) {
    container.innerHTML = '<div class="sosial-loading"><span class="spinner"></span> Memuat streak...</div>';
  }

  try {
    // Hitung tanggal mulai berdasarkan period
    let startDate = null;
    const now = new Date();
    if (period === 'week') {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 7);
    } else if (period === 'month') {
      startDate = new Date(now);
      startDate.setDate(now.getDate() - 30);
    }

    // Query daily_streaks
    let query = supa.from('daily_streaks').select('user_id, date');

    if (startDate) {
      query = query.gte('date', startDate.toISOString().slice(0, 10));
    }

    const { data: streaks, error } = await query;

    if (error) throw error;

    // Group by user_id, count unique dates
    const userStreakMap = new Map();
    (streaks || []).forEach(s => {
      const current = userStreakMap.get(s.user_id) || new Set();
      current.add(s.date);
      userStreakMap.set(s.user_id, current);
    });

    // Convert to streak count
    const userStreakCounts = [];
    for (const [userId, datesSet] of userStreakMap.entries()) {
      userStreakCounts.push({
        user_id: userId,
        streak: datesSet.size
      });
    }

    // Sort by streak descending
    userStreakCounts.sort((a, b) => b.streak - a.streak);

    // Ambil user_ids
    const userIds = userStreakCounts.map(item => item.user_id);
    if (userIds.length === 0) {
      _streakLeaderboardCache = [];
      return;
    }

    // Fetch user profiles
    const { data: profiles } = await supa
      .from('user_profile')
      .select('user_id, display_name, selected_avatar')
      .in('user_id', userIds);

    const profileMap = new Map();
    (profiles || []).forEach(p => {
      profileMap.set(p.user_id, p);
    });

    // Build leaderboard
    const leaderboard = userStreakCounts.map((item, idx) => {
      const profile = profileMap.get(item.user_id);
      let displayName = profile?.display_name || 'Pelajar';
      return {
        user_id: item.user_id,
        streak: item.streak,
        display_name: displayName,
        selected_avatar: profile?.selected_avatar || null,
        rank: idx + 1,
        isMe: item.user_id === currentUser.id
      };
    });

    _streakLeaderboardCache = leaderboard;

    // Get current user's streak (total dari daily_streaks)
    const { data: userStreakData } = await supa
      .from('daily_streaks')
      .select('date')
      .eq('user_id', currentUser.id);

    const userStreakSet = new Set(userStreakData?.map(d => d.date) || []);
    const currentStreak = userStreakSet.size;

    // Get best streak ever (max consecutive)
    let bestStreak = currentStreak;
    // Simplified: bisa dihitung dari tanggal berurutan

    // Render streak banner di dalam container
    await _renderStreakBanner(currentStreak, bestStreak);

  } catch (err) {
    console.error('_loadStreakLeaderboard error:', err);
  }
}

async function _renderStreakBanner(currentStreak, bestStreak) {
  const bannerContainer = document.getElementById('sosial-streak-banner');
  if (!bannerContainer) return;

  // Get last 7 days activity
  const today = new Date().toLocaleDateString('en-CA');
  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7Days.push(d.toLocaleDateString('en-CA'));
  }

  const { data: userStreakData } = await supa
    .from('daily_streaks')
    .select('date')
    .eq('user_id', currentUser.id)
    .in('date', last7Days);

  const activeDates = new Set(userStreakData?.map(d => d.date) || []);
  const dayNames = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
  const todayIdx = new Date().getDay() === 0 ? 6 : new Date().getDay() - 1;

  let dotsHtml = '<div class="streak-dots-row">';
  last7Days.forEach((date, idx) => {
    const isActive = activeDates.has(date);
    const isToday = date === today;
    let statusClass = '';
    let mark = '';

    if (isToday) {
      statusClass = 'today';
      mark = '●';
    } else if (isActive) {
      statusClass = 'done';
      mark = '✓';
    } else {
      statusClass = 'miss';
      mark = '✗';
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
  dotsHtml += '</div>';

  const consistency = Math.round((activeDates.size / 7) * 100);

  bannerContainer.innerHTML = `
    <div class="streak-banner">
      <div class="streak-banner-inner">
        <div class="streak-banner-top">
          <div>
            <div class="streak-banner-label">Streak kamu</div>
            <div style="display:flex;align-items:baseline;gap:6px;margin-top:4px;">
              <div class="streak-days-big">${currentStreak}</div>
              <div class="streak-days-lbl">hari berturut-turut</div>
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
            <div class="streak-stat-l">Streak skrg</div>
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
  const container = document.getElementById('sosial-streak-content');
  if (!container) return;

  if (!_streakLeaderboardCache || _streakLeaderboardCache.length === 0) {
    container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">🔥</div><div>Belum ada data streak untuk periode ini</div></div>`;
    return;
  }

  // Ambil top 3 streak
  const top3 = _streakLeaderboardCache.slice(0, 3);
  const restList = _streakLeaderboardCache.slice(3, 13);

  let html = '';

  // Top 3 streak
  if (top3.length > 0) {
    html += `<div class="sosial-podium"><div class="podium-row">`;

    const rank2 = top3.find(item => item.rank === 2);
    const rank1 = top3.find(item => item.rank === 1);
    const rank3 = top3.find(item => item.rank === 3);

    const renderStreakPodium = (item, rankClass, medal) => {
      if (!item) return '';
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

    html += renderStreakPodium(rank2, 'r2', '🥈');
    html += renderStreakPodium(rank1, 'r1', '🥇');
    html += renderStreakPodium(rank3, 'r3', '🥉');

    html += `</div></div>`;
  }

  html += `<div class="sosial-divider">Selengkapnya</div>`;

  restList.forEach(item => {
    const avatarChar = _getAvatarChar(item.selected_avatar);
    const isMe = item.isMe;

    html += `
      <div class="sosial-list-item ${isMe ? 'is-me' : ''}">
        <div class="sosial-rank-num">${item.rank}</div>
        <div class="sosial-list-avatar">${avatarChar}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name">${_escapeHtml(item.display_name)}${isMe ? ' · Kamu' : ''}</div>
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
  const myStreakItem = _streakLeaderboardCache.find(item => item.isMe);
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
            ${rankAbove ? `Jarak ke #${rankAbove.rank} · ${_escapeHtml(rankAbove.display_name)}` : 'Pertahankan streakmu!'}
          </div>
          <div class="xp-mini-bar" style="width:100%; height:4px;">
            <div class="xp-mini-fill" style="width:${Math.min(100, (myStreakItem.streak / (rankAbove?.streak || 1)) * 100)}%;"></div>
          </div>
          <div style="font-size:10px; color:var(--dim2); margin-top:3px;">
            ${gap > 0 ? `${gap} hari lagi` : 'Selamat! Kamu naik peringkat!'}
          </div>
        </div>
        <div style="font-size:12px; color:var(--green); font-weight:600;">${myStreakItem.streak} hari</div>
      </div>
    `;
  }

  container.innerHTML = html;
}

/* ══════════════════════════════════════════════════════════════
   FRIENDS LIST
══════════════════════════════════════════════════════════════ */

let _friendsListCache = null;

async function _loadFriendsList() {
  if (!throttleOp('friends_list', 60000) && _friendsListCache) {
    _renderFriendsList();
    return;
  }

  const container = document.getElementById('sosial-friends-content');
  if (container) {
    container.innerHTML = '<div class="sosial-loading"><span class="spinner"></span> Memuat teman...</div>';
  }

  try {
    // Untuk MVP, tampilkan user dengan XP tertinggi sebagai "teman" (rekomendasi)
    // Fitur follow/friend akan ditambahkan di fase berikutnya
    const { data: topUsers, error } = await supa
      .from('user_scores')
      .select('user_id')
      .limit(20);

    if (error) throw error;

    const userIds = [...new Set((topUsers || []).map(u => u.user_id))];
    if (userIds.length === 0) {
      _friendsListCache = [];
      _renderFriendsList();
      return;
    }

    const { data: profiles } = await supa
      .from('user_profile')
      .select('user_id, display_name, selected_avatar')
      .in('user_id', userIds);

    const profileMap = new Map();
    (profiles || []).forEach(p => {
      profileMap.set(p.user_id, p);
    });

    _friendsListCache = userIds.slice(0, 20).map((uid, idx) => {
      const profile = profileMap.get(uid);
      return {
        user_id: uid,
        display_name: profile?.display_name || `Pengguna ${idx + 1}`,
        selected_avatar: profile?.selected_avatar || null,
        isMe: uid === currentUser.id
      };
    });

    _renderFriendsList();

  } catch (err) {
    console.error('_loadFriendsList error:', err);
  }
}

function _renderFriendsList() {
  const container = document.getElementById('sosial-friends-content');
  if (!container) return;

  if (!_friendsListCache || _friendsListCache.length === 0) {
    container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">👥</div><div>Belum ada teman. Ajak temanmu belajar Mandarin!</div></div>`;
    return;
  }

  let html = `<div class="sosial-divider">Teman Aktif</div>`;

  _friendsListCache.forEach(friend => {
    const avatarChar = _getAvatarChar(friend.selected_avatar);
    const isMe = friend.isMe;

    html += `
      <div class="sosial-list-item ${isMe ? 'is-me' : ''}">
        <div class="sosial-list-avatar">${avatarChar}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name">${_escapeHtml(friend.display_name)}${isMe ? ' · Kamu' : ''}</div>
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

/* ══════════════════════════════════════════════════════════════
   RENDER HELPERS
══════════════════════════════════════════════════════════════ */

function _renderSosialGuest() {
  const container = document.getElementById('sosial-scroll');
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
  const container = document.getElementById('sosial-scroll');
  if (!container) return;
  container.innerHTML = `
    <div class="sosial-loading">
      <span class="spinner"></span> Memuat...
    </div>
  `;
}

function _getAvatarChar(selectedAvatarId) {
  if (!selectedAvatarId) return '学';
  const avatar = AVATAR_COLLECTION?.find(a => a.id === selectedAvatarId);
  if (avatar && avatar.hanzi) return avatar.hanzi;
  return '学';
}

function _getGelarByXP(xp) {
  const level = typeof calcLevel === 'function' ? calcLevel(xp) : 1;
  const tier = typeof calcTier === 'function' ? calcTier(level) : null;
  if (tier) return { hanzi: tier.label.slice(0, 2), label: tier.label };
  return { hanzi: '学者', label: 'Pelajar' };
}

function _getXpPercent(xp) {
  const maxXP = typeof _calcMaxXP === 'function' ? _calcMaxXP() : 10000;
  return Math.min(100, Math.round((xp / maxXP) * 100));
}

function _escapeHtml(str) {
  if (!str) return '';
  return str.replace(/[&<>]/g, function(m) {
    if (m === '&') return '&amp;';
    if (m === '<') return '&lt;';
    if (m === '>') return '&gt;';
    return m;
  });
}