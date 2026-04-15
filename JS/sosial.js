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
      _sosialMyRank = null;
      _sosialTop3 = [];
      _sosialRankList = [];
      // Hanya load dan render XP leaderboard jika tab aktif memang "xp"
      if (_sosialActiveTab === "xp") {
        _renderSosialSkeleton();
        await _loadXPLeaderboard(_sosialActivePeriod);
        _renderXPLeaderboard();
      } else {
        sosialSwitchTab(_sosialActiveTab);
      }
    }

    // ========== TAB SWITCHING ==========
    function sosialSwitchTab(tab) {
      _sosialActiveTab = tab;
      document.querySelectorAll(".sosial-tab-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tab === tab);
      });

      const bannersContainer = document.getElementById("sosial-banners");
      const scrollContainer = document.getElementById("sosial-scroll");
      const periodRow = document.querySelector(".sosial-period-row");
      const isFriends = tab === "friends";

      if (bannersContainer)
        bannersContainer.style.display = isFriends ? "none" : "";
      if (periodRow) periodRow.style.display = isFriends ? "none" : "";

      if (tab === "xp") {
        _ensureXPScrollStructure();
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
        _ensureXPScrollStructure();
        if (!_sosialStreakCache) {
          _loadStreakLeaderboard(_sosialActivePeriod).then(() =>
            _renderStreakLeaderboard(),
          );
        } else {
          _renderStreakLeaderboard();
        }
      } else if (tab === "friends") {
        // Ganti seluruh isi sosial-scroll dengan loading dulu
        if (scrollContainer) {
          scrollContainer.innerHTML =
            '<div class="sosial-loading"><span class="spinner"></span> Memuat teman...</div>';
        }
        if (!_sosialFriendsCache) {
          _loadFriendsList().then(() => _renderFriendsList());
        } else {
          _renderFriendsList();
        }
      }
    }

    // Pastikan sosial-scroll punya struktur elemen XP yang dibutuhkan
    function _ensureXPScrollStructure() {
      const scroll = document.getElementById("sosial-scroll");
      if (!scroll) return;
      if (!document.getElementById("xp-leaderboard-list")) {
        scroll.innerHTML = `
          <div id="sosial-xp-content"></div>
          <div id="sosial-streak-content" style="display:none"></div>
          <div id="xp-leaderboard-list"></div>
          <div id="sosial-friends-content" style="display:none"></div>
        `;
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

      const listContainer = document.getElementById("xp-leaderboard-list");
      if (listContainer) {
        listContainer.innerHTML =
          '<div class="sosial-loading"><span class="spinner"></span> Memuat peringkat...</div>';
      }

      const container = document.getElementById("sosial-xp-content");
      if (container) {
        container.innerHTML =
          '<div class="sosial-loading"><span class="spinner"></span> Memuat peringkat...</div>';
        // Jangan paksa display:block — biarkan tab switcher yang mengontrol visibility
        // agar tidak "bocor" ke tab lain (misal tab Teman)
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
              new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
            );
            todayWIB.setHours(0, 0, 0, 0);

            for (const [uid, dates] of datesByUser.entries()) {
              const sorted = [...new Set(dates)].sort((a, b) =>
                b.localeCompare(a),
              );
              let streak = 0;
              let expected = new Date(todayWIB);
              for (const d of sorted) {
                const dd = new Date(d);
                dd.setHours(0, 0, 0, 0);
                const diff = Math.round(
                  (expected - dd) / (1000 * 60 * 60 * 24),
                );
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
      if (!_sosialLeaderboardCache || _sosialLeaderboardCache.length === 0) {
        _renderXPLeaderboardEmpty();
        return;
      }

      // ========== RENDER PODIUM ==========
      const podiumContainer = document.querySelector(
        "#sosial-banners .sosial-podium",
      );
      if (podiumContainer) {
        let podiumHtml = `<div class="podium-row">`;

        const rank1 = _sosialTop3.find((item) => item.rank === 1);
        const rank2 = _sosialTop3.find((item) => item.rank === 2);
        const rank3 = _sosialTop3.find((item) => item.rank === 3);

        const renderPodiumItem = (item, rankClass, medal) => {
          if (item) {
            const avatarHtml = _getAvatarChar(
              item.selected_avatar,
              item.display_name,
              item.custom_avatar_url,
            );
            const gelar = _getGelarByXP(item.xp);
            return `
          <div class="podium-item ${rankClass}" onclick="_openUserPopup('${item.user_id}')">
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

        podiumHtml += renderPodiumItem(rank2, "r2", "🥈");
        podiumHtml += renderPodiumItem(rank1, "r1", "🥇");
        podiumHtml += renderPodiumItem(rank3, "r3", "🥉");
        podiumHtml += `</div>`;

        podiumContainer.innerHTML = podiumHtml;
      }

      // ========== RENDER STREAK BANNER (sementara kosong, nanti bisa diisi) ==========
      const streakContainer = document.querySelector(
        "#sosial-banners .streak-banner",
      );
      if (streakContainer) {
        // Sementara kosongkan atau isi dengan data streak user sendiri
        streakContainer.innerHTML = `<div class="streak-banner-inner">...</div>`;
      }

      // ========== RENDER MY RANK BANNER ==========

      // ========== RENDER MY RANK BANNER ==========
      const myRankContainer = document.querySelector(
        "#sosial-banners .my-rank-banner",
      );
      if (myRankContainer) {
        if (_sosialMyRank && _sosialMyRank.rank > 3) {
          const rankAbove = _sosialLeaderboardCache.find(
            (item) => item.rank === _sosialMyRank.rank - 1,
          );

          // TIER UNTUK MY RANK
          const myTier = _getTierByRank(_sosialMyRank.rank);

          let xpGap = 0;
          let xpPercentNext = 0;
          let gapText = "";

          if (rankAbove) {
            xpGap = rankAbove.xp - _sosialMyRank.xp;
            xpPercentNext = Math.min(
              100,
              Math.round((_sosialMyRank.xp / rankAbove.xp) * 100),
            );
            gapText =
              xpGap <= 0
                ? "Sejajar atau lebih tinggi!"
                : `${xpGap.toLocaleString()} XP lagi`;
          } else {
            gapText = "Pertahankan semangatmu!";
            xpPercentNext = 100;
          }

          const periodLabel =
            _sosialActivePeriod === "week"
              ? "Peringkatmu minggu ini"
              : _sosialActivePeriod === "month"
                ? "Peringkatmu bulan ini"
                : "Peringkat globalmu";

          const showGap = _sosialActivePeriod !== "all";

          myRankContainer.innerHTML = `
        <div class="my-rank-left">
          <div class="my-rank-tier ${myTier.tierClass}">${myTier.icon} ${myTier.name}</div>
          <div class="my-rank-num">#${_sosialMyRank.rank}</div>
          <div class="my-rank-sub">${periodLabel}</div>
        </div>
        ${
          showGap
            ? `
        <div class="my-rank-mid">
          <div class="my-rank-gap-row">
            <span class="my-rank-gap-label">Jarak ke #${rankAbove?.rank || "atas"}</span>
            <div class="my-rank-bar-wrap">
              <div class="my-rank-bar-fill" style="width:${xpPercentNext}%;"></div>
            </div>
          </div>
          <div class="my-rank-gap-xp">${gapText}</div>
        </div>
        `
            : ""
        }
        <div class="my-rank-right">
          <div class="my-rank-xp-num">${_sosialMyRank.xp.toLocaleString()}</div>
          <div class="my-rank-xp-lbl">XP</div>
        </div>
      `;
        } else {
          myRankContainer.innerHTML = ""; // kosongkan jika rank <= 3
        }
      }

      // ========== RENDER LEADERBOARD LIST ==========
      const listContainer = document.getElementById("xp-leaderboard-list");
      if (listContainer) {
        const totalRank = _sosialRankList.length + 3;
        let listHtml = `<div class="sosial-divider">Peringkat 4–${totalRank}</div>`;

        // Untuk tracking tier sebelumnya
        let lastTierName = null;

        _sosialRankList.forEach((item, idx) => {
          const avatarHtml = _getAvatarChar(
            item.selected_avatar,
            item.display_name,
            item.custom_avatar_url,
          );
          const gelar = _getGelarByXP(item.xp);
          const isMe = item.isMe;
          const streakVal = item.streak || 0;
          const streakHot = streakVal > 0;
          const streakPillDot = `<span class="streak-pill-dot"></span>`;
          const streakPill = streakHot
            ? `<span class="streak-pill">${streakPillDot}${streakVal} hari streak</span>`
            : `<span class="streak-pill cold">${streakPillDot}Baru bergabung</span>`;

          // ========== TIER BADGE ==========
          const tier = _getTierByRank(item.rank);

          // ========== TIER DIVIDER ==========
          if (lastTierName !== null && tier.name !== lastTierName) {
            listHtml += `<div class="sosial-tier-divider ${tier.tierClass}">${tier.icon} ${tier.name}</div>`;
          }
          lastTierName = tier.name;

          listHtml += `
        <div class="sosial-list-item ${isMe ? "is-me" : ""}" 
             onclick="${isMe ? "" : `_openUserPopup('${item.user_id}')`}">
          <div class="sosial-rank-num">${item.rank}</div>
          <div class="sosial-list-avatar">${avatarHtml}</div>
          <div class="sosial-list-info">
            <div class="sosial-list-name-row">
              <span class="sosial-list-name">${_escapeHtml(item.display_name)}</span>
              <span class="sosial-tier-badge ${tier.tierClass}">${tier.icon} ${tier.name}</span>
              <span class="sosial-list-gelar" style="color:var(--dim2);font-size:11px;margin-left:4px;">${gelar?.hanzi || "初学"}</span>
            </div>
            <div class="sosial-list-sub">
              ${streakPill}
            </div>
          </div>
          <div class="sosial-list-right">
            <div class="sosial-list-xp-num">${item.xp.toLocaleString()}</div>
            <div class="sosial-list-xp-lbl">XP</div>
          </div>
        </div>
      `;
        });

        listContainer.innerHTML = listHtml;
      }
    }

    function _renderXPLeaderboardEmpty() {
      // Kosongkan banner
      const podiumContainer = document.querySelector(
        "#sosial-banners .sosial-podium",
      );
      const myRankContainer = document.querySelector(
        "#sosial-banners .my-rank-banner",
      );
      if (podiumContainer)
        podiumContainer.innerHTML = `<div class="podium-row"></div>`;
      if (myRankContainer) myRankContainer.innerHTML = "";

      // Tampilkan empty state di list
      const listContainer = document.getElementById("xp-leaderboard-list");
      if (listContainer) {
        listContainer.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">📊</div><div>Belum ada data peringkat untuk periode ini.<br>Terus belajar untuk masuk leaderboard!</div></div>`;
      }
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

    // ========== RANK TIER SYSTEM ==========
    function _getTierByRank(rank) {
      if (rank <= 50) {
        return { name: "Master", icon: "👑", tierClass: "tier-master" };
      }
      if (rank <= 100) {
        return { name: "Diamond", icon: "💎", tierClass: "tier-diamond" };
      }
      if (rank <= 150) {
        return { name: "Platinum", icon: "🥇", tierClass: "tier-platinum" };
      }
      if (rank <= 200) {
        return { name: "Gold", icon: "🥈", tierClass: "tier-gold" };
      }
      if (rank <= 250) {
        return { name: "Silver", icon: "🥉", tierClass: "tier-silver" };
      }
      return { name: "Bronze", icon: "⚙️", tierClass: "tier-bronze" };
    }

    function _shouldShowTierDivider(currentRank, prevRank) {
      if (!prevRank) return false;
      const currentTier = _getTierByRank(currentRank).name;
      const prevTier = _getTierByRank(prevRank).name;
      return currentTier !== prevTier;
    }

    function _getXpPercent(xp) {
      return 0;
    }

    function _escapeHtml(str) {
      return str;
    }

    /* © 2026 Piansah — Mandarin Journey. All rights reserved. */
    /* ============================================================
   SOSIAL.JS — PATCH: Friends List + Popup + Guest + Skeleton
   Tempel semua fungsi ini ke dalam initModule() di sosial.js,
   menggantikan placeholder /* ... *\/
   ============================================================ */

    // ========== FRIENDS LIST ==========

    async function _loadFriendsList() {
      const container = document.getElementById("sosial-friends-content");
      if (container) {
        container.innerHTML =
          '<div class="sosial-loading"><span class="spinner"></span> Memuat teman...</div>';
        // JANGAN paksa display:block di sini — biarkan sosialSwitchTab yang kontrol visibility
      }

      try {
        // 1. Ambil semua baris friendships yang melibatkan user ini
        const { data: rows, error } = await supa
          .from("friendships")
          .select("id, requester_id, addressee_id, status, created_at")
          .or(
            `requester_id.eq.${currentUser.id},addressee_id.eq.${currentUser.id}`,
          );

        if (error) throw error;

        // 2. Kumpulkan semua user_id pihak lain
        const otherIds = (rows || []).map((r) =>
          r.requester_id === currentUser.id ? r.addressee_id : r.requester_id,
        );

        // 3. Fetch profil + XP + streak mereka
        let profileMap = new Map();
        let xpMap = new Map();
        let streakMap = new Map();

        if (otherIds.length > 0) {
          const { data: profiles } = await supa
            .from("user_profile")
            .select("user_id, display_name, selected_avatar, custom_avatar_url")
            .in("user_id", otherIds);
          (profiles || []).forEach((p) => profileMap.set(p.user_id, p));

          const { data: scores } = await supa
            .from("user_scores")
            .select("user_id, score")
            .in("user_id", otherIds);
          (scores || []).forEach((s) => {
            xpMap.set(s.user_id, (xpMap.get(s.user_id) || 0) + (s.score || 0));
          });

          const { data: streakRows } = await supa
            .from("daily_streaks")
            .select("user_id, date")
            .in("user_id", otherIds)
            .order("date", { ascending: false });

          if (streakRows && streakRows.length > 0) {
            const datesByUser = new Map();
            streakRows.forEach((r) => {
              if (!datesByUser.has(r.user_id)) datesByUser.set(r.user_id, []);
              datesByUser.get(r.user_id).push(r.date);
            });
            const todayWIB = new Date(
              new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
            );
            todayWIB.setHours(0, 0, 0, 0);
            for (const [uid, dates] of datesByUser.entries()) {
              const sorted = [...new Set(dates)].sort((a, b) =>
                b.localeCompare(a),
              );
              let streak = 0;
              let expected = new Date(todayWIB);
              for (const d of sorted) {
                const dd = new Date(d);
                dd.setHours(0, 0, 0, 0);
                const diff = Math.round((expected - dd) / 86400000);
                if (diff === 0 || diff === 1) {
                  streak++;
                  expected = new Date(dd);
                  expected.setDate(expected.getDate() - 1);
                } else break;
              }
              streakMap.set(uid, streak);
            }
          }
        }

        // 4. Susun cache
        _sosialFriendsCache = (rows || []).map((r) => {
          const otherId =
            r.requester_id === currentUser.id ? r.addressee_id : r.requester_id;
          const profile = profileMap.get(otherId) || {};
          return {
            friendship_id: r.id,
            user_id: otherId,
            status: r.status,
            iAmRequester: r.requester_id === currentUser.id,
            display_name: profile.display_name || "Pelajar",
            selected_avatar: profile.selected_avatar || null,
            custom_avatar_url: profile.custom_avatar_url || null,
            xp: xpMap.get(otherId) || 0,
            streak: streakMap.get(otherId) || 0,
          };
        });
        // TIDAK memanggil _renderFriendsList() di sini —
        // caller (sosialSwitchTab atau _friendAccept dll) yang bertanggung jawab render.
      } catch (err) {
        console.error("_loadFriendsList:", err);
        const container = document.getElementById("sosial-scroll");
        if (container)
          container.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">⚠️</div><div>Gagal memuat daftar teman.</div></div>`;
      }
    }

    function _renderFriendsList() {
      // Render ke sosial-scroll langsung (tab friends mengganti seluruh scroll content)
      const container = document.getElementById("sosial-scroll");
      if (!container) return;

      // Jika cache belum di-load (null), jangan render apa-apa — tunggu _loadFriendsList selesai
      if (_sosialFriendsCache === null) return;
      // Cache sudah di-load tapi memang kosong
      if (_sosialFriendsCache.length === 0) {
        _renderFriendsListEmpty();
        return;
      }

      // Pisahkan: permintaan masuk, pending keluar, teman accepted
      const incoming = _sosialFriendsCache.filter(
        (f) => f.status === "pending" && !f.iAmRequester,
      );
      const outgoing = _sosialFriendsCache.filter(
        (f) => f.status === "pending" && f.iAmRequester,
      );
      const accepted = _sosialFriendsCache
        .filter((f) => f.status === "accepted")
        .sort((a, b) => b.xp - a.xp);

      let html = "";

      // ── Permintaan masuk ──────────────────────────────────────
      if (incoming.length > 0) {
        html += `<div class="sosial-divider">Permintaan Masuk</div>`;
        incoming.forEach((f, idx) => {
          // ← tambahkan idx sebagai parameter
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          const gelar = _getGelarByXP(f.xp);
          html += `
            <div class="sosial-list-item" onclick="_openUserPopup('${f.user_id}')">
            <div class="sosial-rank-num">${idx + 1}</div>
            <div class="sosial-list-avatar">${avatarHtml}</div>
            <div class="sosial-list-info">
                <div class="sosial-list-name-row">
                <span class="sosial-list-name">${_escapeHtml(f.display_name)}</span>
                <span class="sosial-list-gelar" style="color:var(--dim2);font-size:11px;margin-left:4px;">${gelar?.hanzi || "初学"}</span>
                </div>
                <div class="sosial-list-sub">
                <span class="streak-pill ${f.streak > 0 ? "" : "cold"}">
                    <span class="streak-pill-dot"></span>
                    ${f.streak > 0 ? f.streak + " hari streak" : "Baru bergabung"}
                </span>
                </div>
            </div>
            <div class="sosial-list-right">
                <div class="sosial-list-xp-num">${f.xp.toLocaleString()}</div>
                <div class="sosial-list-xp-lbl">XP</div>
            </div>
            </div>
        `;
        });
      }

      // ── Permintaan keluar (pending) ───────────────────────────
      if (outgoing.length > 0) {
        html += `<div class="sosial-divider">Menunggu Konfirmasi</div>`;
        outgoing.forEach((f) => {
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          html += `
      <div class="sosial-list-item"
           onclick="_openUserPopup('${f.user_id}')">
        <div class="sosial-list-avatar">${avatarHtml}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name">${_escapeHtml(f.display_name)}</div>
          <div class="sosial-list-sub" style="color:var(--dim2)">Menunggu konfirmasi...</div>
        </div>
        <button class="friend-btn cancel"
          onclick="event.stopPropagation();_friendCancel('${f.friendship_id}')">Batalkan</button>
      </div>`;
        });
      }

      // ── Daftar teman (accepted) ───────────────────────────────
      if (accepted.length > 0) {
        html += `<div class="sosial-divider">Teman · ${accepted.length}</div>`;
        accepted.forEach((f, idx) => {
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          const gelar = _getGelarByXP(f.xp);
          html += `
      <div class="sosial-list-item"
           onclick="_openUserPopup('${f.user_id}')">
        <div class="sosial-rank-num">${idx + 1}</div>
        <div class="sosial-list-avatar">${avatarHtml}</div>
        <div class="sosial-list-info">
          <div class="sosial-list-name-row">
            <span class="sosial-list-name">${_escapeHtml(f.display_name)}</span>
            <div class="sosial-list-progress">
              <div class="xp-mini-bar">
                <div class="xp-mini-fill" style="width:${_getXpPercent(f.xp)}%"></div>
              </div>
            </div>
          </div>
          <div class="sosial-list-sub">
            <span class="streak-pill ${f.streak > 0 ? "" : "cold"}">
              <span class="streak-pill-dot"></span>
              ${f.streak > 0 ? f.streak + " hari streak" : "Baru bergabung"}
            </span>
            <span style="color:var(--dim2)">· ${gelar?.hanzi || "初学"}</span>
          </div>
        </div>
        <div class="sosial-list-right">
          <div class="sosial-list-xp-num">${f.xp.toLocaleString()}</div>
          <div class="sosial-list-xp-lbl">XP</div>
        </div>
      </div>`;
        });
      }

      container.innerHTML = html;
    }

    function _renderFriendsListEmpty() {
      const container = document.getElementById("sosial-scroll");
      if (!container) return;
      container.innerHTML = `
    <div class="sosial-empty">
      <div class="sosial-empty-icon">🤝</div>
      <div style="font-weight:600;color:var(--txt);margin-bottom:6px;">Belum ada teman</div>
      <div style="font-size:12px;color:var(--dim2)">
        Tap nama siapa saja di leaderboard<br>untuk menambah teman.
      </div>
    </div>`;
    }

    // ========== USER POPUP (bottom sheet) ==========

    async function _openUserPopup(userId) {
      // Hapus popup lama
      const old = document.getElementById("user-popup-sheet");
      if (old) old.remove();

      // Cari data dari cache dulu
      let userData = null;
      const fromLeaderboard = _sosialLeaderboardCache?.find(
        (u) => u.user_id === userId,
      );
      const fromFriends = _sosialFriendsCache?.find(
        (f) => f.user_id === userId,
      );

      if (fromLeaderboard) {
        userData = {
          user_id: fromLeaderboard.user_id,
          display_name: fromLeaderboard.display_name,
          selected_avatar: fromLeaderboard.selected_avatar,
          custom_avatar_url: fromLeaderboard.custom_avatar_url,
          xp: fromLeaderboard.xp,
          streak: fromLeaderboard.streak,
          rank: fromLeaderboard.rank,
        };
      } else if (fromFriends) {
        userData = {
          user_id: fromFriends.user_id,
          display_name: fromFriends.display_name,
          selected_avatar: fromFriends.selected_avatar,
          custom_avatar_url: fromFriends.custom_avatar_url,
          xp: fromFriends.xp,
          streak: fromFriends.streak,
          rank: null,
        };
      }

      // Jangan tampilkan popup diri sendiri
      if (userId === currentUser.id) return;

      // Buat sheet kosong dulu (loading state)
      const sheet = document.createElement("div");
      sheet.id = "user-popup-sheet";
      sheet.innerHTML = `
    <div class="user-popup-backdrop" onclick="_closeUserPopup()"></div>
    <div class="user-popup-box">
      <div class="user-popup-drag-bar"></div>
      <div class="user-popup-loading">
        <span class="spinner"></span> Memuat profil...
      </div>
    </div>`;
      document.body.appendChild(sheet);
      requestAnimationFrame(() => sheet.classList.add("visible"));

      // Cek status friendship
      let friendshipRow = null;
      try {
        const { data } = await supa
          .from("friendships")
          .select("id, requester_id, addressee_id, status")
          .or(
            `and(requester_id.eq.${currentUser.id},addressee_id.eq.${userId}),` +
              `and(requester_id.eq.${userId},addressee_id.eq.${currentUser.id})`,
          )
          .maybeSingle();
        friendshipRow = data;
      } catch (e) {
        console.warn("_openUserPopup friendship check:", e);
      }

      // Kalau userData belum ada, fetch dari supabase
      if (!userData) {
        try {
          const [{ data: prof }, { data: scores }, { data: streakRows }] =
            await Promise.all([
              supa
                .from("user_profile")
                .select("display_name, selected_avatar, custom_avatar_url")
                .eq("user_id", userId)
                .maybeSingle(),
              supa.from("user_scores").select("score").eq("user_id", userId),
              supa
                .from("daily_streaks")
                .select("date")
                .eq("user_id", userId)
                .order("date", { ascending: false }),
            ]);

          const xp = (scores || []).reduce((s, r) => s + (r.score || 0), 0);

          let streak = 0;
          if (streakRows && streakRows.length > 0) {
            const todayWIB = new Date(
              new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
            );
            todayWIB.setHours(0, 0, 0, 0);
            let expected = new Date(todayWIB);
            for (const { date: d } of streakRows) {
              const dd = new Date(d);
              dd.setHours(0, 0, 0, 0);
              const diff = Math.round((expected - dd) / 86400000);
              if (diff === 0 || diff === 1) {
                streak++;
                expected = new Date(dd);
                expected.setDate(expected.getDate() - 1);
              } else break;
            }
          }

          userData = {
            user_id: userId,
            display_name: prof?.display_name || "Pelajar",
            selected_avatar: prof?.selected_avatar || null,
            custom_avatar_url: prof?.custom_avatar_url || null,
            xp,
            streak,
            rank: null,
          };
        } catch (e) {
          userData = {
            user_id: userId,
            display_name: "Pelajar",
            selected_avatar: null,
            custom_avatar_url: null,
            xp: 0,
            streak: 0,
            rank: null,
          };
        }
      }

      _renderUserPopupContent(sheet, userData, friendshipRow);
    }

    function _renderUserPopupContent(sheet, userData, friendshipRow) {
      const gelar = _getGelarByXP(userData.xp);
      const avatarHtml = _getAvatarChar(
        userData.selected_avatar,
        userData.display_name,
        userData.custom_avatar_url,
      );

      // Tentukan status & tombol
      let friendBtnHtml = "";
      if (!friendshipRow) {
        friendBtnHtml = `
      <button class="friend-action-btn add"
        onclick="_friendSendRequest('${userData.user_id}')">
        ＋ Tambah Teman
      </button>`;
      } else if (friendshipRow.status === "accepted") {
        friendBtnHtml = `
      <button class="friend-action-btn remove"
        onclick="_friendRemove('${friendshipRow.id}')">
        Hapus Teman
      </button>`;
      } else if (
        friendshipRow.status === "pending" &&
        friendshipRow.requester_id === currentUser.id
      ) {
        friendBtnHtml = `
      <button class="friend-action-btn pending"
        onclick="_friendCancel('${friendshipRow.id}')">
        ⏳ Batalkan Permintaan
      </button>`;
      } else if (
        friendshipRow.status === "pending" &&
        friendshipRow.addressee_id === currentUser.id
      ) {
        friendBtnHtml = `
      <div class="friend-action-row">
        <button class="friend-action-btn add"
          onclick="_friendAccept('${friendshipRow.id}')">Terima</button>
        <button class="friend-action-btn remove"
          onclick="_friendReject('${friendshipRow.id}')">Tolak</button>
      </div>`;
      }

      const rankBadge = userData.rank
        ? `<div class="user-popup-rank">#${userData.rank}</div>`
        : "";

      sheet.querySelector(".user-popup-box").innerHTML = `
    <div class="user-popup-drag-bar"></div>
    <div class="user-popup-avatar-wrap">
      <div class="user-popup-avatar">${avatarHtml}</div>
      ${rankBadge}
    </div>
    <div class="user-popup-name">${_escapeHtml(userData.display_name)}</div>
    <div class="user-popup-gelar">${gelar?.hanzi || "初学"} · ${gelar?.label || "Pemula"}</div>
    <div class="user-popup-stats">
      <div class="user-popup-stat">
        <div class="user-popup-stat-n">${userData.xp.toLocaleString()}</div>
        <div class="user-popup-stat-l">XP</div>
      </div>
      <div class="user-popup-stat-divider"></div>
      <div class="user-popup-stat">
        <div class="user-popup-stat-n">${userData.streak}</div>
        <div class="user-popup-stat-l">Hari Streak</div>
      </div>
    </div>
    <div class="user-popup-actions">${friendBtnHtml}</div>
  `;
    }

    function _closeUserPopup() {
      const sheet = document.getElementById("user-popup-sheet");
      if (!sheet) return;
      sheet.classList.remove("visible");
      setTimeout(() => sheet.remove(), 280);
    }

    // ========== FRIENDSHIP ACTIONS ==========

    async function _friendSendRequest(addresseeId) {
      try {
        const { error } = await supa.from("friendships").insert({
          requester_id: currentUser.id,
          addressee_id: addresseeId,
          status: "pending",
        });
        if (error) throw error;
        if (typeof showToast === "function")
          showToast("Permintaan pertemanan dikirim!", "ok");
        _closeUserPopup();
        _sosialFriendsCache = null; // reset cache
      } catch (e) {
        console.error("_friendSendRequest:", e);
        if (typeof showToast === "function")
          showToast("Gagal mengirim permintaan.", "err");
      }
    }

    async function _friendAccept(friendshipId) {
      try {
        const { error } = await supa
          .from("friendships")
          .update({ status: "accepted" })
          .eq("id", friendshipId);
        if (error) throw error;
        if (typeof showToast === "function")
          showToast("Teman ditambahkan! 🎉", "ok");
        _closeUserPopup();
        _sosialFriendsCache = null;
        if (_sosialActiveTab === "friends")
          _loadFriendsList().then(() => _renderFriendsList());
      } catch (e) {
        console.error("_friendAccept:", e);
        if (typeof showToast === "function")
          showToast("Gagal menerima permintaan.", "err");
      }
    }

    async function _friendReject(friendshipId) {
      try {
        const { error } = await supa
          .from("friendships")
          .delete()
          .eq("id", friendshipId);
        if (error) throw error;
        if (typeof showToast === "function")
          showToast("Permintaan ditolak.", "ok");
        _closeUserPopup();
        _sosialFriendsCache = null;
        if (_sosialActiveTab === "friends")
          _loadFriendsList().then(() => _renderFriendsList());
      } catch (e) {
        console.error("_friendReject:", e);
      }
    }

    async function _friendCancel(friendshipId) {
      try {
        const { error } = await supa
          .from("friendships")
          .delete()
          .eq("id", friendshipId);
        if (error) throw error;
        if (typeof showToast === "function")
          showToast("Permintaan dibatalkan.", "ok");
        _closeUserPopup();
        _sosialFriendsCache = null;
        if (_sosialActiveTab === "friends")
          _loadFriendsList().then(() => _renderFriendsList());
      } catch (e) {
        console.error("_friendCancel:", e);
      }
    }

    async function _friendRemove(friendshipId) {
      try {
        const { error } = await supa
          .from("friendships")
          .delete()
          .eq("id", friendshipId);
        if (error) throw error;
        if (typeof showToast === "function") showToast("Teman dihapus.", "ok");
        _closeUserPopup();
        _sosialFriendsCache = null;
        if (_sosialActiveTab === "friends")
          _loadFriendsList().then(() => _renderFriendsList());
      } catch (e) {
        console.error("_friendRemove:", e);
      }
    }

    // ========== RENDER HELPERS ==========

    function _renderSosialGuest() {
      const container = document.getElementById("sosial-scroll");
      if (!container) return;
      container.innerHTML = `
    <div class="sosial-guest-wrap">
      <div class="sosial-guest-icon">🏆</div>
      <div class="sosial-guest-title">Papan Peringkat</div>
      <div class="sosial-guest-sub">
        Login untuk melihat peringkatmu,<br>
        bergabung dengan komunitas, dan menambah teman.
      </div>
      <button class="sosial-guest-btn" onclick="openAuthModal()">
        Login / Daftar
      </button>
    </div>`;
    }

    function _renderSosialSkeleton() {
      // Skeleton untuk list saja
      const listContainer = document.getElementById("xp-leaderboard-list");
      if (!listContainer) return;

      const listItems = Array(10)
        .fill(0)
        .map(
          () => `
                <div class="sosial-list-item" style="opacity:0.4">
                <div class="sosial-rank-num">·</div>
                <div class="sosial-list-avatar" style="background:var(--sur3);border-color:var(--bdr)"></div>
                <div class="sosial-list-info">
                    <div class="skel-bar" style="width:110px;height:11px;border-radius:4px;background:var(--sur3)"></div>
                    <div class="skel-bar" style="width:70px;height:9px;border-radius:4px;background:var(--sur3);margin-top:5px"></div>
                </div>
                <div class="sosial-list-right">
                    <div class="skel-bar" style="width:38px;height:13px;border-radius:4px;background:var(--sur3)"></div>
                </div>
                </div>
            `,
        )
        .join("");

      listContainer.innerHTML = `
        <div class="sosial-divider">Peringkat 4–13</div>${listItems}`;
    }

    // ========== TIER FILTER STATE ==========
    let _sosialSelectedTier = "all"; // all, master, diamond, platinum, gold, silver, bronze

    // ========== TOGGLE DROPDOWN ==========
    function toggleTierDropdown() {
      const dropdown = document.getElementById("tier-dropdown");
      const btn = document.querySelector(".tier-selector-btn");
      if (!dropdown || !btn) return;

      const isOpen = dropdown.style.display === "block";
      dropdown.style.display = isOpen ? "none" : "block";
      btn.classList.toggle("open", !isOpen);
    }

    // Tutup dropdown saat klik di luar
    document.addEventListener("click", function (event) {
      const selector = document.querySelector(".sosial-tier-selector");
      if (!selector) return;
      if (!selector.contains(event.target)) {
        const dropdown = document.getElementById("tier-dropdown");
        const btn = document.querySelector(".tier-selector-btn");
        if (dropdown) dropdown.style.display = "none";
        if (btn) btn.classList.remove("open");
      }
    });

    // ========== SELECT TIER ==========
    function selectTier(tier) {
      _sosialSelectedTier = tier;

      // Update tampilan tombol
      const selectedNameSpan = document.getElementById("selected-tier-name");
      const tierNames = {
        all: "🌟 Semua Tier",
        master: "👑 Master",
        diamond: "💎 Diamond",
        platinum: "🥇 Platinum",
        gold: "🥈 Gold",
        silver: "🥉 Silver",
        bronze: "⚙️ Bronze",
      };
      if (selectedNameSpan) {
        selectedNameSpan.innerHTML = tierNames[tier] || "Semua Tier";
      }

      // Update active class di dropdown
      document.querySelectorAll(".tier-dropdown-item").forEach((item) => {
        item.classList.toggle("active", item.dataset.tier === tier);
      });

      // Tutup dropdown
      const dropdown = document.getElementById("tier-dropdown");
      const btn = document.querySelector(".tier-selector-btn");
      if (dropdown) dropdown.style.display = "none";
      if (btn) btn.classList.remove("open");

      // Render ulang leaderboard dengan filter tier
      _renderXPLeaderboard();
    }

    // ========== MODIFIKASI _renderXPLeaderboard() ==========
    // Di bagian render leaderboard list, tambahkan filter:

    function _getFilteredLeaderboard() {
      if (!_sosialLeaderboardCache) return [];

      if (_sosialSelectedTier === "all") {
        return _sosialRankList;
      }

      // Filter berdasarkan tier
      return _sosialRankList.filter((item) => {
        const tier = _getTierByRank(item.rank);
        return tier.name.toLowerCase() === _sosialSelectedTier;
      });
    }

    // Di dalam _renderXPLeaderboard(), ganti:
    // const filteredList = _getFilteredLeaderboard();
    // lalu gunakan filteredList untuk render, bukan _sosialRankList

    // EKSPOS KE GLOBAL
    window._openUserPopup = _openUserPopup;
    window._closeUserPopup = _closeUserPopup;
    window._friendAccept = _friendAccept;
    window._friendReject = _friendReject;
    window._friendCancel = _friendCancel;
    window._friendRemove = _friendRemove;
    window.toggleTierDropdown = toggleTierDropdown;
    window.selectTier = selectTier;
    window._friendSendRequest = _friendSendRequest;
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
