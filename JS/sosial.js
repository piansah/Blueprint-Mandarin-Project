/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   SOSIAL.JS — Leaderboard & Social Features (dengan Guard)
   ============================================================ */

(function () {
  // Tunggu hingga dependensi global siap
  function isReady() {
    return (
      typeof throttleOp !== "undefined" &&
      typeof supa !== "undefined" &&
      typeof currentUser !== "undefined" &&
      typeof TITLES !== "undefined" &&
      typeof AVATAR_COLLECTION !== "undefined" &&
      typeof calcLevel === "function"
    );
  }

  if (!isReady()) {
    console.log("Sosial.js: menunggu dependensi...");
    const interval = setInterval(() => {
      if (isReady()) {
        clearInterval(interval);
        initModule();
      }
    }, 100);
    return;
  }

  initModule();

  function initModule() {
    // ========== STATE ==========
    let _sosialActiveTab = "xp";
    let _sosialActivePeriod = "week";
    let _sosialLeaderboardCache = null;
    let _sosialStreakCache = null;
    let _sosialFriendsCache = null;
    let _sosialLastFetch = 0;
    let _sosialMyRank = null;
    let _sosialTop3 = [];
    let _sosialRankList = [];
    let _sosialLastPeriod = "week";

    // ========== ENTRY POINT ==========
    async function initSosialScreen() {
      const container = document.getElementById("sosial-scroll");
      if (!container) return;
      if (!currentUser) {
        _renderSosialGuest();
        return;
      }
      _sosialLeaderboardCache = null;
      _sosialStreakCache = null;
      _sosialFriendsCache = null;
      _sosialMyRank = null;
      _sosialTop3 = [];
      _sosialRankList = [];
      _renderSosialSkeleton();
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

    // ========== TAB SWITCHING ==========
    function sosialSwitchTab(tab) {
      _sosialActiveTab = tab;
      document.querySelectorAll(".sosial-tab-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tab === tab);
      });
      const xpContainer = document.getElementById("sosial-xp-content");
      const streakContainer = document.getElementById("sosial-streak-content");
      const friendsContainer = document.getElementById(
        "sosial-friends-content",
      );
      if (xpContainer)
        xpContainer.style.display = tab === "xp" ? "block" : "none";
      if (streakContainer)
        streakContainer.style.display = tab === "streak" ? "block" : "none";
      if (friendsContainer)
        friendsContainer.style.display = tab === "friends" ? "block" : "none";
      if (tab === "xp") {
        if (
          !_sosialLeaderboardCache ||
          _sosialActivePeriod !== _sosialLastPeriod
        ) {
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
      document.querySelectorAll(".period-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.period === period);
      });
      if (_sosialActiveTab === "xp") {
        _loadXPLeaderboard(period).then(() => _renderXPLeaderboard());
      } else if (_sosialActiveTab === "streak") {
        _loadStreakLeaderboard(period).then(() => _renderStreakLeaderboard());
      }
    }

    // ========== XP LEADERBOARD ==========
    async function _loadXPLeaderboard(period) {
      if (!throttleOp("leaderboard_xp", 30000) && _sosialLeaderboardCache)
        return;

      const container = document.getElementById("sosial-xp-content");
      if (container) {
        container.innerHTML =
          '<div class="sosial-loading"><span class="spinner"></span> Memuat peringkat...</div>';
        container.style.display = "block";
      }

      try {
        let startDate = null;
        const now = new Date();
        if (period === "week") {
          startDate = new Date(now);
          startDate.setDate(now.getDate() - 7);
        } else if (period === "month") {
          startDate = new Date(now);
          startDate.setDate(now.getDate() - 30);
        }

        let query = supa
          .from("user_scores")
          .select("user_id, score, updated_at, type");
        if (startDate) query = query.gte("updated_at", startDate.toISOString());

        const { data: scores, error } = await query;
        if (error) throw error;
        if (!scores || scores.length === 0) {
          _sosialLeaderboardCache = [];
          _sosialMyRank = null;
          _renderXPLeaderboardEmpty();
          return;
        }

        // Kelompokkan scores per user
        const userScoresMap = new Map();
        scores.forEach((s) => {
          if (!userScoresMap.has(s.user_id)) userScoresMap.set(s.user_id, []);
          userScoresMap.get(s.user_id).push({ type: s.type, score: s.score });
        });

        // Hitung XP per user
        const userXPMap = new Map();
        for (const [userId, userScores] of userScoresMap.entries()) {
          const totalXP = calculateXPFromScores(userScores);
          userXPMap.set(userId, totalXP);
        }

        const userIds = Array.from(userXPMap.keys());
        if (userIds.length === 0) {
          _sosialLeaderboardCache = [];
          _sosialMyRank = null;
          _renderXPLeaderboardEmpty();
          return;
        }

        // FIX: fetch custom_avatar_url tiap user agar foto profil masing-masing tampil benar
        const { data: profiles, error: profError } = await supa
          .from("user_profile")
          .select("user_id, display_name, selected_avatar, custom_avatar_url")
          .in("user_id", userIds);
        if (profError) console.error(profError);

        const profileMap = new Map();
        (profiles || []).forEach((p) => profileMap.set(p.user_id, p));

        // ── Batch fetch streak semua user (1 query) ──────────────
        const streakMap = new Map();
        try {
          const { data: streakRows } = await supa
            .from("daily_streaks")
            .select("user_id, date")
            .in("user_id", userIds)
            .order("date", { ascending: false });

          if (streakRows && streakRows.length > 0) {
            // Kelompokkan tanggal per user
            const datesByUser = new Map();
            streakRows.forEach((r) => {
              if (!datesByUser.has(r.user_id)) datesByUser.set(r.user_id, []);
              datesByUser.get(r.user_id).push(r.date);
            });

            // Hitung streak per user — hari berurutan mundur dari hari ini/kemarin (WIB)
            const todayWIB = new Date(
              new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" })
            );
            todayWIB.setHours(0, 0, 0, 0);

            for (const [uid, dates] of datesByUser.entries()) {
              const sorted = [...new Set(dates)].sort((a, b) => b.localeCompare(a));
              let streak = 0;
              let expected = new Date(todayWIB);
              for (const d of sorted) {
                const dd = new Date(d);
                dd.setHours(0, 0, 0, 0);
                const diff = Math.round((expected - dd) / (1000 * 60 * 60 * 24));
                if (diff === 0 || diff === 1) {
                  streak++;
                  expected = new Date(dd);
                  expected.setDate(expected.getDate() - 1);
                } else {
                  break;
                }
              }
              streakMap.set(uid, streak);
            }
          }
        } catch (e) {
          console.warn("Sosial: gagal fetch streak:", e);
        }

        const leaderboard = [];
        for (const [userId, totalXP] of userXPMap.entries()) {
          const profile = profileMap.get(userId);
          let displayName = profile?.display_name || "Pelajar";
          leaderboard.push({
            user_id: userId,
            xp: totalXP,
            display_name: displayName,
            selected_avatar: profile?.selected_avatar || null,
            custom_avatar_url: profile?.custom_avatar_url || null,
            streak: streakMap.get(userId) || 0,
            isMe: userId === currentUser.id,
          });
        }

        leaderboard.sort((a, b) => b.xp - a.xp);
        leaderboard.forEach((item, idx) => (item.rank = idx + 1));

        _sosialLeaderboardCache = leaderboard;
        _sosialLastPeriod = period;
        _sosialMyRank = leaderboard.find((item) => item.isMe) || null;
        _sosialTop3 = leaderboard.slice(0, 3);
        _sosialRankList = leaderboard.slice(3, 53);

        _renderXPLeaderboard();
      } catch (err) {
        console.error(err);
        const container = document.getElementById("sosial-xp-content");
        if (container) {
          container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">⚠️</div><div>Gagal memuat leaderboard: ${err.message}</div></div>`;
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

      // ========== PODIUM TOP 3 ==========
      html += `<div class="sosial-podium"><div class="podium-row">`;

      const rank1 = _sosialTop3.find((item) => item.rank === 1);
      const rank2 = _sosialTop3.find((item) => item.rank === 2);
      const rank3 = _sosialTop3.find((item) => item.rank === 3);

      const renderPodiumItem = (item, rankClass, medal) => {
        if (item) {
          // FIX: pass custom_avatar_url milik user ini, bukan ambil dari global
          const avatarHtml = _getAvatarChar(
            item.selected_avatar,
            item.display_name,
            item.custom_avatar_url,
          );
          const gelar = _getGelarByXP(item.xp);
          return `
            <div class="podium-item ${rankClass}">
                <div class="podium-medal">${medal}</div>
                <div class="podium-avatar">${avatarHtml}</div>
                <div class="podium-name">${_escapeHtml(item.display_name)}</div>
                <div class="podium-gelar">${gelar?.hanzi || "学者"}</div>
                <div class="podium-xp">${item.xp.toLocaleString()} XP</div>
                <div class="podium-bar"></div>
            </div>
    `;
        } else {
          return `
            <div class="podium-item ${rankClass} empty">
                <div class="podium-medal">${medal}</div>
                <div class="podium-avatar">?</div>
                <div class="podium-name">—</div>
                <div class="podium-gelar">—</div>
                <div class="podium-xp">—</div>
                <div class="podium-bar"></div>
            </div>
            `;
        }
      };

      // Urutan: rank2 (kiri), rank1 (tengah), rank3 (kanan)
      html += renderPodiumItem(rank2, "r2", "🥈");
      html += renderPodiumItem(rank1, "r1", "👑");
      html += renderPodiumItem(rank3, "r3", "🥉");

      html += `</div></div>`;

      // Divider
      const totalRank = _sosialRankList.length + 3;
      html += `<div class="sosial-divider">Peringkat 4–${totalRank}</div>`;

      _sosialRankList.forEach((item) => {
        const avatarHtml = _getAvatarChar(
          item.selected_avatar,
          item.display_name,
          item.custom_avatar_url,
        );
        const gelar = _getGelarByXP(item.xp);
        const xpPercent = _getXpPercent(item.xp);
        const isMe = item.isMe;
        const streakVal = item.streak || 0;
        const streakHot = streakVal > 0;
        const streakPillClass = streakHot ? "" : "cold";
        const streakPillDot = `<span class="streak-pill-dot"></span>`;
        const streakPill = streakHot
          ? `<span class="streak-pill">${streakPillDot}${streakVal} hari streak</span>`
          : `<span class="streak-pill cold">${streakPillDot}Baru bergabung</span>`;

        html += `
        <div class="sosial-list-item ${isMe ? "is-me" : ""}">
            <div class="sosial-rank-num">${item.rank}</div>
            <div class="sosial-list-avatar">${avatarHtml}</div>
            <div class="sosial-list-info">
            <div class="sosial-list-name-row">
                <span class="sosial-list-name">${_escapeHtml(item.display_name)}${isMe ? " · Kamu" : ""}</span>
                <div class="sosial-list-progress">
                <div class="xp-mini-bar"><div class="xp-mini-fill" style="width:${xpPercent}%"></div></div>
                </div>
            </div>
            <div class="sosial-list-sub">
                ${streakPill}
                <span style="color:var(--dim2);">· ${gelar?.hanzi || "初学"}</span>
            </div>
            </div>
            <div class="sosial-list-right">
            <div class="sosial-list-xp-num">${item.xp.toLocaleString()}</div>
            <div class="sosial-list-xp-lbl">XP</div>
            </div>
        </div>
        `;
      });

      // My rank banner (if not in top 13)
      // My rank banner (tampilkan untuk rank > 3)
      // My rank banner (tampilkan untuk rank > 3)
      if (_sosialMyRank && _sosialMyRank.rank > 3) {
        // Cari user dengan rank di atas (rank - 1)
        const rankAbove = _sosialLeaderboardCache.find(
          (item) => item.rank === _sosialMyRank.rank - 1,
        );

        let xpGap = 0;
        let xpPercentNext = 0;
        let gapText = "";

        if (rankAbove) {
          xpGap = rankAbove.xp - _sosialMyRank.xp;
          // Hitung persentase progress ke rank atas
          xpPercentNext = Math.min(
            100,
            Math.round((_sosialMyRank.xp / rankAbove.xp) * 100),
          );
          gapText = `${xpGap.toLocaleString()} XP lagi`;
        } else {
          gapText = "Pertahankan semangatmu!";
          xpPercentNext = 100;
        }

        html += `
            <div class="my-rank-banner">
            <div class="my-rank-left">
                <div class="my-rank-num">#${_sosialMyRank.rank}</div>
                <div class="my-rank-sub">Peringkatmu minggu ini</div>
            </div>
            <div class="my-rank-mid">
                <div class="my-rank-gap-row">
                <span class="my-rank-gap-label">Jarak ke #${rankAbove?.rank || "atas"}</span>
                <div class="my-rank-bar-wrap">
                    <div class="my-rank-bar-fill" style="width:${xpPercentNext}%;"></div>
                </div>
                </div>
                <div class="my-rank-gap-xp">${gapText}</div>
            </div>
            <div class="my-rank-right">
                <div class="my-rank-xp-num">${_sosialMyRank.xp.toLocaleString()}</div>
                <div class="my-rank-xp-lbl">XP</div>
            </div>
            </div>
        `;
      }

      container.innerHTML = html;
    }

    function _renderXPLeaderboardEmpty() {
      const container = document.getElementById("sosial-xp-content");
      if (container)
        container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">📊</div><div>Belum ada data peringkat untuk periode ini.<br>Terus belajar untuk masuk leaderboard!</div></div>`;
    }

    // ========== STREAK LEADERBOARD ==========
    async function _loadStreakLeaderboard(period) {
      /* ... */
    }
    function _renderStreakLeaderboard() {
      /* ... */
    }
    function _renderStreakLeaderboardEmpty() {
      /* ... */
    }
    async function _loadCurrentUserStreak() {
      /* ... */
    }
    async function _renderStreakBanner(currentStreak, bestStreak) {
      /* ... */
    }

    // ========== FRIENDS LIST ==========
    async function _loadFriendsList() {
      /* ... */
    }
    function _renderFriendsList() {
      /* ... */
    }
    function _renderFriendsListEmpty() {
      /* ... */
    }

    // ========== RENDER HELPERS ==========
    function _renderSosialGuest() {
      /* ... */
    }
    function _renderSosialSkeleton() {
      /* ... */
    }

    /**
     * Render avatar untuk satu user di leaderboard.
     *
     * FIX: Terima `customAvatarUrl` sebagai parameter eksplisit per-user,
     * TIDAK lagi baca dari _customAvatarUrl global (yang isinya avatar kamu sendiri).
     *
     * @param {string|null} selectedAvatarId  - id avatar koleksi (misal "av_1")
     * @param {string|null} displayName       - nama tampil user
     * @param {string|null} customAvatarUrl   - custom photo URL milik user ini
     */
    function _getAvatarChar(
      selectedAvatarId,
      displayName = null,
      customAvatarUrl = null,
    ) {
      // PRIORITAS 1: Custom foto milik user ini (per-user, bukan global)
      if (customAvatarUrl) {
        return `<img src="${customAvatarUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" alt="avatar">`;
      }

      // PRIORITAS 2: Avatar koleksi yang dipilih user ini
      if (
        selectedAvatarId &&
        typeof AVATAR_COLLECTION !== "undefined" &&
        AVATAR_COLLECTION
      ) {
        const avatar = AVATAR_COLLECTION.find((a) => a.id === selectedAvatarId);
        if (avatar && avatar.imageUrl) {
          return `<img src="${avatar.imageUrl}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" alt="avatar">`;
        }
      }

      // Fallback: huruf pertama display name
      if (displayName && displayName.length > 0) {
        return `<span style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-family:var(--font-hanzi);font-size:18px;">${displayName.charAt(0).toUpperCase()}</span>`;
      }

      return `<span style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;">?</span>`;
    }

    function _getGelarByXP(xp) {
      // Gunakan sistem level dari level.js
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
      return 0;
    }
    function _escapeHtml(str) {
      return str;
    }

    // EKSPOS KE GLOBAL
    window.initSosialScreen = initSosialScreen;
    window.sosialSwitchTab = sosialSwitchTab;
    window.sosialSwitchPeriod = sosialSwitchPeriod;
    window._getAvatarChar = _getAvatarChar;
    window._debugSosial = {
      getMyRank: () => _sosialMyRank,
      getRankList: () => _sosialRankList,
      getLeaderboard: () => _sosialLeaderboardCache,
    };
  }
})();