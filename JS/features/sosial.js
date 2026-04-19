/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   SOSIAL.JS — Leaderboard & Social Features (REDESIGN v2)
   XP user lain dihitung dengan _calcXPFromRows() yang logikanya
   IDENTIK dengan _calcUserXP() di dashboard.js — tidak ada
   penjumlahan skor mentah di sini.
   ============================================================ */

(function () {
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
    let _activeTab = "xp";
    let _activePeriod = "week";
    let _leaderboardCache = null;
    let _friendsCache = null;
    let _myRank = null;
    let _tierManuallySelected = false;
    let _rankList = [];
    let _lastLoadedPeriod = null;
    let _selectedTier = "all";

    // ========== XP HELPER ==========
    function _calcXPFromRows(rows) {
      const XP_HIGH = 36,
        XP_MID = 18,
        XP_LOW = 9,
        XP_FLAT = 36,
        XP_CAP = 36;
      const xpFromScore = (s) =>
        s >= 80 ? XP_HIGH : s >= 60 ? XP_MID : XP_LOW;
      let xp = 0;
      (rows || []).forEach(({ type, score }) => {
        if (type === "quiz" || type === "kal" || type === "grammar") {
          xp += xpFromScore(score);
        } else if (type === "hanzi") {
          if (score >= 100) xp += XP_FLAT;
        } else if (type === "cerita") {
          if (score >= 95) xp += XP_FLAT;
        } else if (
          type === "fc_session" ||
          type === "nada_session" ||
          type === "speaking_session"
        ) {
          xp += Math.min(score || 0, XP_CAP);
        } else if (type === "cerita_quiz") {
          xp += score >= 80 ? 20 : score >= 60 ? 12 : 6;
        }
      });
      return xp;
    }

    // ========== HELPERS ==========

    function _escapeHtml(str) {
      if (!str) return "";
      return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
    }

    function _getAvatarChar(selectedAvatarId, displayName, customAvatarUrl) {
      if (customAvatarUrl) {
        return `<img src="${_escapeHtml(customAvatarUrl)}" style="width:100%;height:100%;object-fit:cover;border-radius:50%;" alt="avatar">`;
      }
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
      if (displayName && displayName.length > 0) {
        return `<span style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;font-family:var(--font-hanzi);font-size:18px;">${_escapeHtml(displayName.charAt(0).toUpperCase())}</span>`;
      }
      return `<span style="display:flex;align-items:center;justify-content:center;width:100%;height:100%;">?</span>`;
    }

    function _getGelarByXP(xp) {
      if (
        typeof calcLevel === "function" &&
        typeof TITLES !== "undefined" &&
        TITLES
      ) {
        const level = calcLevel(xp);
        let gelar = TITLES[0];
        for (const t of TITLES) {
          if (level >= t.level) gelar = t;
        }
        return { hanzi: gelar.hanzi, label: gelar.label };
      }
      return { hanzi: "初学者", label: "Pemula" };
    }

    function _getTierByRank(rank) {
      if (rank <= 10) return { name: "miao", icon: "🌱", label: "苗 Miáo" };
      if (rank <= 30) return { name: "mo", icon: "✍️", label: "墨 Mò" };
      if (rank <= 60) return { name: "shi", icon: "🦁", label: "狮 Shī" };
      if (rank <= 100) return { name: "zhu", icon: "🎋", label: "竹 Zhú" };
      if (rank <= 150) return { name: "hua", icon: "🌸", label: "花 Huā" };
      if (rank <= 200) return { name: "shu", icon: "📜", label: "书 Shū" };
      if (rank <= 250) return { name: "long", icon: "🐉", label: "龙 Lóng" };
      return { name: "yuhuang", icon: "🐲", label: "玉皇 Yùhuáng" };
    }

    // ========== LIGA TIER ==========

    /* ── Warna liga dinamis dari emoji tier ──────────────────
       Mengembalikan { r, g, b } berdasarkan warna dominan emoji.
       Banner: rgba(r,g,b,0.08)  Border: rgba(r,g,b,0.22)
       Icon bg: rgba(r,g,b,0.14)  Icon border: rgba(r,g,b,0.32)
       Teks & btn: rgb(r+40,g+40,b+40) — lebih terang dari border
    ─────────────────────────────────────────────────────────── */
    const _tierColorMap = {
      "🌱": { r: 101, g: 223, b: 77 }, // hijau — var(--green) persis
      "✍️": { r: 96, g: 165, b: 250 }, // biru — var(--blue) persis
      "🦁": { r: 251, g: 191, b: 36 }, // kuning amber
      "🎋": { r: 74, g: 222, b: 128 }, // hijau mint
      "🌸": { r: 244, g: 114, b: 182 }, // pink
      "📜": { r: 167, g: 139, b: 250 }, // lavender — var(--purple)
      "🐉": { r: 249, g: 115, b: 22 }, // oranye
      "🐲": { r: 232, g: 201, b: 109 }, // emas — var(--gold) persis
    };

    function _getLigaColor(icon) {
      // Ambil emoji pertama dari string icon (bisa "🌱" atau "✍️")
      const key = [...icon][0];
      return _tierColorMap[key] || { r: 102, g: 102, b: 170 }; // fallback dim
    }

    /* Terapkan warna ke elemen liga banner via inline style */
    function _applyLigaColor(bannerEl, icon) {
      const { r, g, b } = _getLigaColor(icon);
      bannerEl.style.background = `rgba(${r},${g},${b},0.08)`;
      bannerEl.style.borderColor = `rgba(${r},${g},${b},0.22)`;

      const iconEl = bannerEl.querySelector(".liga-icon");
      if (iconEl) {
        iconEl.style.background = `rgba(${r},${g},${b},0.14)`;
        iconEl.style.borderColor = `rgba(${r},${g},${b},0.32)`;
      }

      const nameEl = bannerEl.querySelector(".liga-name");
      // Clamp agar tidak terlalu putih: max 220
      const cr = Math.min(r + 40, 220);
      const cg = Math.min(g + 40, 220);
      const cb = Math.min(b + 40, 220);
      const accent = `rgb(${cr},${cg},${cb})`;
      if (nameEl) nameEl.style.color = accent;

      const btnEl = bannerEl.querySelector(".liga-btn");
      if (btnEl) {
        btnEl.style.background = `rgba(${r},${g},${b},0.12)`;
        btnEl.style.borderColor = `rgba(${r},${g},${b},0.28)`;
        btnEl.style.color = accent;
      }
    }

    // ========== STREAK ==========

    // Hitung streak dari array tanggal (WIB)
    function _calcStreak(dateStrings) {
      if (!dateStrings || dateStrings.length === 0) return 0;
      const todayWIB = new Date(
        new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }),
      );
      todayWIB.setHours(0, 0, 0, 0);
      const sorted = [...new Set(dateStrings)].sort((a, b) =>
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
      return streak;
    }

    // ========== ENTRY POINT ==========
    async function initSosialScreen() {
      if (!currentUser) {
        _renderGuest();
        return;
      }

      _leaderboardCache = null;
      _myRank = null;
      _rankList = [];
      _lastLoadedPeriod = null;

      if (_activeTab === "xp") {
        _ensureXPDOM();
        _renderSkeleton();
        await _loadXPLeaderboard(_activePeriod);
      } else {
        sosialSwitchTab(_activeTab);
      }
    }

    // ========== DOM STRUCTURE ==========
    function _ensureXPDOM() {
      const scroll = document.getElementById("sosial-scroll");
      if (!scroll) return;

      // Hapus friends content jika ada
      const friendsContent = document.getElementById("sosial-friends-content");
      if (friendsContent) friendsContent.remove();

      // Pastikan banners ada di dalam scroll
      const bannersEl = document.getElementById("sosial-banners");
      if (bannersEl && !scroll.contains(bannersEl)) {
        scroll.insertBefore(bannersEl, scroll.firstChild);
      }

      // Inject .liga-banner ke dalam #sosial-banners jika belum ada
      if (bannersEl && !bannersEl.querySelector(".liga-banner")) {
        const ligaEl = document.createElement("div");
        ligaEl.className = "liga-banner";
        ligaEl.setAttribute("data-tier", "miao");
        bannersEl.insertBefore(ligaEl, bannersEl.firstChild);
      }

      // Inject .sosial-podium ke dalam #sosial-banners jika belum ada
      if (bannersEl && !bannersEl.querySelector(".sosial-podium")) {
        const podiumEl = document.createElement("div");
        podiumEl.className = "sosial-podium";
        bannersEl.appendChild(podiumEl);
      }

      if (document.getElementById("xp-leaderboard-list")) return;

      const listWrap = document.createElement("div");
      listWrap.id = "xp-list-wrap";
      listWrap.innerHTML = `
        <div class="sosial-leaderboard-header">
          <div class="lb-hd-title">🏆 LIGA SAAT INI</div>
          <div class="sosial-tier-selector">
            <button class="tier-selector-btn" onclick="toggleTierDropdown()">
              <span class="tier-dot"></span>
              <span id="selected-tier-name">🌱 苗 Miáo</span>
              <span class="tier-selector-arrow">▾</span>
            </button>
            <div id="tier-dropdown" class="tier-dropdown" style="display:none;">
              <div class="tier-dropdown-item" data-tier="miao" onclick="selectTier('miao')">🌱 苗 Miáo</div>
              <div class="tier-dropdown-item" data-tier="mo" onclick="selectTier('mo')">✍️ 墨 Mò</div>
              <div class="tier-dropdown-item" data-tier="shu" onclick="selectTier('shu')">📜 书 Shū</div>
              <div class="tier-dropdown-item" data-tier="hua" onclick="selectTier('hua')">🌸 花 Huā</div>
              <div class="tier-dropdown-item" data-tier="zhu" onclick="selectTier('zhu')">🎋 竹 Zhú</div>
              <div class="tier-dropdown-item" data-tier="shi" onclick="selectTier('shi')">🦁 狮 Shī</div>
              <div class="tier-dropdown-item" data-tier="long" onclick="selectTier('long')">🐉 龙 Lóng</div>
              <div class="tier-dropdown-item" data-tier="yuhuang" onclick="selectTier('yuhuang')">🐲 玉皇 Yùhuáng</div>
            </div>
          </div>
        </div>
        <div id="xp-leaderboard-list"></div>`;
      scroll.appendChild(listWrap);
    }

    function _ensureFriendsDOM() {
      const scroll = document.getElementById("sosial-scroll");
      if (!scroll) return;

      // Pindahkan banners keluar dari scroll kalau ada
      const bannersEl = document.getElementById("sosial-banners");
      if (bannersEl && scroll.contains(bannersEl)) {
        scroll.parentNode.insertBefore(bannersEl, scroll);
      }

      scroll.innerHTML = `<div id="sosial-friends-content"></div>`;
    }

    // ========== TAB SWITCHING ==========
    function sosialSwitchTab(tab) {
      _activeTab = tab;

      document.querySelectorAll(".sosial-tab-btn").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.tab === tab);
      });

      const bannersEl = document.getElementById("sosial-banners");
      if (bannersEl) bannersEl.style.display = tab === "friends" ? "none" : "";

      if (tab === "xp") {
        _ensureXPDOM();
        const needReload =
          !_leaderboardCache || _lastLoadedPeriod !== _activePeriod;
        if (needReload) {
          _renderSkeleton();
          _loadXPLeaderboard(_activePeriod);
        } else {
          _renderXPLeaderboard();
        }
      } else if (tab === "friends") {
        _ensureFriendsDOM();
        const container = document.getElementById("sosial-friends-content");
        if (container)
          container.innerHTML =
            '<div class="sosial-loading"><span class="spinner"></span> Memuat teman...</div>';
        if (!_friendsCache) {
          _loadFriendsList().then(() => _renderFriendsList());
        } else {
          _renderFriendsList();
        }
      }
    }

    function sosialSwitchPeriod(period, el) {
      _activePeriod = period;
      document.querySelectorAll(".period-tab").forEach((tab) => {
        tab.classList.toggle("active", tab.dataset.period === period);
      });
      if (_activeTab === "xp") {
        _ensureXPDOM();
        _renderSkeleton();
        _loadXPLeaderboard(period);
      }
    }

    // ========== TIER FILTER ==========
    function toggleTierDropdown() {
      const dropdown = document.getElementById("tier-dropdown");
      const btn = document.querySelector(".tier-selector-btn");
      if (!dropdown || !btn) return;
      const isOpen = dropdown.style.display === "block";
      dropdown.style.display = isOpen ? "none" : "block";
      btn.classList.toggle("open", !isOpen);
    }

    document.addEventListener("click", function (e) {
      const selector = document.querySelector(".sosial-tier-selector");
      if (!selector || selector.contains(e.target)) return;
      const dropdown = document.getElementById("tier-dropdown");
      const btn = document.querySelector(".tier-selector-btn");
      if (dropdown) dropdown.style.display = "none";
      if (btn) btn.classList.remove("open");
    });

    function selectTier(tier) {
      _selectedTier = tier;
      _tierManuallySelected = true;
      _updateTierSelectorUI({ name: tier });
      const dropdown = document.getElementById("tier-dropdown");
      const btn = document.querySelector(".tier-selector-btn");
      if (dropdown) dropdown.style.display = "none";
      if (btn) btn.classList.remove("open");
      _renderXPLeaderboard();
    }

    const _tierLabelMap = {
      yuhuang: "🐲 玉皇 Yùhuáng",
      long: "🐉 龙 Lóng",
      shi: "🦁 狮 Shī",
      zhu: "🎋 竹 Zhú",
      hua: "🌸 花 Huā",
      shu: "📜 书 Shū",
      mo: "✍️ 墨 Mò",
      miao: "🌱 苗 Miáo",
    };

    function _updateTierSelectorUI(tierObj) {
      const nameSpan = document.getElementById("selected-tier-name");
      if (nameSpan)
        nameSpan.textContent = _tierLabelMap[tierObj.name] || "🌱 苗 Miáo";
      document.querySelectorAll(".tier-dropdown-item").forEach((item) => {
        item.classList.toggle("active", item.dataset.tier === tierObj.name);
      });
    }

    function _getUsersInTier(tier) {
      if (!_leaderboardCache) return [];
      return _leaderboardCache.filter(
        (item) => _getTierByRank(item.rank).name === tier,
      );
    }

    function _getTop3ForTier(tier) {
      return _getUsersInTier(tier).slice(0, 3);
    }

    function _getFilteredList() {
      return _getUsersInTier(_selectedTier).slice(3);
    }

    // ========== LOAD XP LEADERBOARD ==========
    async function _loadXPLeaderboard(period) {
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
          _leaderboardCache = [];
          _myRank = null;
          _rankList = [];
          _lastLoadedPeriod = period;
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
          userXPMap.set(userId, _calcXPFromRows(userScores));
        }

        const userIds = Array.from(userXPMap.keys());
        if (userIds.length === 0) {
          _leaderboardCache = [];
          _myRank = null;
          _rankList = [];
          _lastLoadedPeriod = period;
          _renderXPLeaderboardEmpty();
          return;
        }

        // Fetch profil + streak paralel
        const [{ data: profiles }, streakData] = await Promise.all([
          supa
            .from("user_profile")
            .select("user_id, display_name, selected_avatar, custom_avatar_url")
            .in("user_id", userIds),
          supa
            .from("daily_streaks")
            .select("user_id, date")
            .in("user_id", userIds)
            .order("date", { ascending: false }),
        ]);

        const profileMap = new Map();
        (profiles || []).forEach((p) => profileMap.set(p.user_id, p));

        const streakMap = new Map();
        if (streakData.data && streakData.data.length > 0) {
          const datesByUser = new Map();
          streakData.data.forEach((r) => {
            if (!datesByUser.has(r.user_id)) datesByUser.set(r.user_id, []);
            datesByUser.get(r.user_id).push(r.date);
          });
          for (const [uid, dates] of datesByUser.entries()) {
            streakMap.set(uid, _calcStreak(dates));
          }
        }

        // Susun leaderboard
        const leaderboard = [];
        for (const [userId, totalXP] of userXPMap.entries()) {
          const profile = profileMap.get(userId);
          leaderboard.push({
            user_id: userId,
            xp: totalXP,
            display_name: profile?.display_name || "Pelajar",
            selected_avatar: profile?.selected_avatar || null,
            custom_avatar_url: profile?.custom_avatar_url || null,
            streak: streakMap.get(userId) || 0,
            isMe: userId === currentUser.id,
          });
        }

        leaderboard.sort((a, b) => b.xp - a.xp);
        leaderboard.forEach((item, idx) => (item.rank = idx + 1));

        _leaderboardCache = leaderboard;
        _lastLoadedPeriod = period;
        _myRank = leaderboard.find((item) => item.isMe) || null;
        _rankList = leaderboard;

        if (_myRank && !_tierManuallySelected) {
          const myTier = _getTierByRank(_myRank.rank);
          _selectedTier = myTier.name;
          _updateTierSelectorUI(myTier);
        }

        _renderXPLeaderboard();
      } catch (err) {
        console.error("_loadXPLeaderboard:", err);
        const listEl = document.getElementById("xp-leaderboard-list");
        if (listEl) {
          listEl.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">⚠️</div><div>Gagal memuat leaderboard.<br><small>${_escapeHtml(err.message)}</small></div></div>`;
        }
      }
    }

    // ========== RENDER XP LEADERBOARD ==========
    function _renderXPLeaderboard() {
      if (!_leaderboardCache || _leaderboardCache.length === 0) {
        _renderXPLeaderboardEmpty();
        return;
      }

      // ── LIGA BANNER ──
      const ligaEl = document.querySelector("#sosial-banners .liga-banner");
      if (ligaEl && _myRank) {
        const tier = _getTierByRank(_myRank.rank);
        const periodLabel =
          _activePeriod === "week" ? "minggu ini" : "bulan ini";

        // Hitung posisi dalam tier
        const tierUsers = _getUsersInTier(tier.name);
        const myTierPos =
          tierUsers.findIndex((u) => u.user_id === _myRank.user_id) + 1;
        const totalInTier = tierUsers.length;

        ligaEl.innerHTML = `
          <div class="liga-icon">${tier.icon}</div>
          <div class="liga-body">
            <div class="liga-name">Liga ${tier.label}</div>
            <div class="liga-sub">${periodLabel} · Rank #${_myRank.rank} · dari ${totalInTier} di tier ini</div>
          </div>
          `;

        // Terapkan warna dinamis dari emoji tier (bukan data-tier CSS class)
        _applyLigaColor(ligaEl, tier.icon);
      } else if (ligaEl) {
        ligaEl.innerHTML = "";
        // Reset inline style saat kosong
        ligaEl.removeAttribute("style");
        const iconEl =
          ligaEl.querySelector && ligaEl.querySelector(".liga-icon");
        if (iconEl) iconEl.removeAttribute("style");
      }

      // ── PODIUM (top 3 dalam tier yang dipilih) ──
      const podiumEl = document.querySelector("#sosial-banners .sosial-podium");
      if (podiumEl) {
        const tierTop3 = _getTop3ForTier(_selectedTier);
        const rank1 = tierTop3[0] || null;
        const rank2 = tierTop3[1] || null;
        const rank3 = tierTop3[2] || null;

        const renderPodiumItem = (item, rankClass, medal, ringClass) => {
          if (!item) {
            return `<div class="podium-item ${rankClass} empty">
              <div class="podium-medal">${medal}</div>
              <div class="podium-ring">
                <div class="podium-avatar"></div>
              </div>
              <div class="podium-name">—</div>
              <div class="podium-xp">—</div>
              <div class="podium-bar"></div>
            </div>`;
          }
          const avatarHtml = _getAvatarChar(
            item.selected_avatar,
            item.display_name,
            item.custom_avatar_url,
          );
          return `<div class="podium-item ${rankClass}" onclick="_openUserPopup('${item.user_id}')">
            <div class="podium-medal">${medal}</div>
            <div class="podium-ring">
              <div class="podium-avatar">${avatarHtml}</div>
            </div>
            <div class="podium-name">${_escapeHtml(item.display_name)}</div>
            <div class="podium-xp">${item.xp.toLocaleString()} XP</div>
            <div class="podium-bar"></div>
          </div>`;
        };

        podiumEl.innerHTML =
          renderPodiumItem(rank2, "r2", "", "silver") +
          renderPodiumItem(rank1, "r1", "", "gold") +
          renderPodiumItem(rank3, "r3", "", "bronze");
      }

      // ── LIST (rank 4+ dalam tier) ──
      const listEl = document.getElementById("xp-leaderboard-list");
      if (!listEl) return;

      const filtered = _getFilteredList();

      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">🔍</div><div>Tidak ada pengguna di tier ini.</div></div>`;
        return;
      }

      let html = "";
      filtered.forEach((item, idx) => {
        const localRank = idx + 4;
        const avatarHtml = _getAvatarChar(
          item.selected_avatar,
          item.display_name,
          item.custom_avatar_url,
        );
        const gelar = _getGelarByXP(item.xp);
        const streakHot = item.streak > 0;
        const streakPill = streakHot
          ? `<span class="streak-pill"><span class="streak-pill-dot"></span>${item.streak} hari streak</span>`
          : `<span class="streak-pill cold"><span class="streak-pill-dot"></span>Bergabung</span>`;

        // Delta — placeholder, bisa diisi dari rank history di masa depan
        const deltaHtml = ""; // kosong sampai ada rank history

        html += `
          <div class="sosial-list-item ${item.isMe ? "is-me" : ""}"
               onclick="${item.isMe ? "" : `_openUserPopup('${item.user_id}')`}">
            <div class="sosial-rank-num">${localRank}</div>
            <div class="sosial-av-wrap">
              <div class="sosial-list-avatar">${avatarHtml}</div>
              ${deltaHtml}
            </div>
            <div class="sosial-list-info">
              <div class="sosial-list-name-row">
                <span class="sosial-list-name">${_escapeHtml(item.display_name)}</span>
                <span class="sosial-list-gelar">${gelar?.hanzi || "初学者"}</span>
              </div>
              <div class="sosial-list-sub">${streakPill}</div>
            </div>
            <div class="sosial-list-right">
              <div class="sosial-list-xp-num">${item.xp.toLocaleString()}</div>
              <div class="sosial-list-xp-lbl">XP</div>
            </div>
          </div>`;
      });

      listEl.innerHTML = html;
    }

    function _renderXPLeaderboardEmpty() {
      const ligaEl = document.querySelector("#sosial-banners .liga-banner");
      const podiumEl = document.querySelector("#sosial-banners .sosial-podium");
      if (ligaEl) ligaEl.innerHTML = "";
      if (podiumEl) podiumEl.innerHTML = "";

      const listEl = document.getElementById("xp-leaderboard-list");
      if (listEl) {
        listEl.innerHTML = `<div class="sosial-empty">
          <div class="sosial-empty-icon">📊</div>
          <div>Belum ada data peringkat untuk periode ini.<br>Terus belajar untuk masuk leaderboard!</div>
        </div>`;
      }
    }

    function _renderSkeleton() {
      const listEl = document.getElementById("xp-leaderboard-list");
      if (!listEl) return;
      const items = Array(8)
        .fill(0)
        .map(
          () => `
        <div class="sosial-skeleton-item">
          <div style="width:16px;height:11px;border-radius:4px;background:var(--sur3)"></div>
          <div style="width:38px;height:38px;border-radius:50%;background:var(--sur3)"></div>
          <div style="flex:1">
            <div style="width:110px;height:11px;border-radius:4px;background:var(--sur3)"></div>
            <div style="width:70px;height:9px;border-radius:4px;background:var(--sur3);margin-top:5px"></div>
          </div>
          <div style="width:32px;height:13px;border-radius:4px;background:var(--sur3)"></div>
        </div>`,
        )
        .join("");
      listEl.innerHTML = items;
    }

    // ========== FRIENDS LIST ==========
    async function _loadFriendsList() {
      try {
        const { data: rows, error } = await supa
          .from("friendships")
          .select("id, requester_id, addressee_id, status, created_at")
          .or(
            `requester_id.eq.${currentUser.id},addressee_id.eq.${currentUser.id}`,
          );
        if (error) throw error;

        const otherIds = (rows || []).map((r) =>
          r.requester_id === currentUser.id ? r.addressee_id : r.requester_id,
        );

        let profileMap = new Map();
        let xpMap = new Map();
        let streakMap = new Map();

        if (otherIds.length > 0) {
          const [{ data: profiles }, { data: scores }, { data: streakRows }] =
            await Promise.all([
              supa
                .from("user_profile")
                .select(
                  "user_id, display_name, selected_avatar, custom_avatar_url",
                )
                .in("user_id", otherIds),
              supa
                .from("user_scores")
                .select("user_id, score, type")
                .in("user_id", otherIds),
              supa
                .from("daily_streaks")
                .select("user_id, date")
                .in("user_id", otherIds)
                .order("date", { ascending: false }),
            ]);

          (profiles || []).forEach((p) => profileMap.set(p.user_id, p));

          const rowsByUser = new Map();
          (scores || []).forEach((s) => {
            if (!rowsByUser.has(s.user_id)) rowsByUser.set(s.user_id, []);
            rowsByUser.get(s.user_id).push({ type: s.type, score: s.score });
          });
          for (const [uid, userRows] of rowsByUser.entries()) {
            xpMap.set(uid, _calcXPFromRows(userRows));
          }

          if (streakRows && streakRows.length > 0) {
            const datesByUser = new Map();
            streakRows.forEach((r) => {
              if (!datesByUser.has(r.user_id)) datesByUser.set(r.user_id, []);
              datesByUser.get(r.user_id).push(r.date);
            });
            for (const [uid, dates] of datesByUser.entries()) {
              streakMap.set(uid, _calcStreak(dates));
            }
          }
        }

        _friendsCache = (rows || []).map((r) => {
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
      } catch (err) {
        console.error("_loadFriendsList:", err);
        _friendsCache = [];
      }
    }

    function _renderFriendsList() {
      const container = document.getElementById("sosial-friends-content");
      if (!container) return;
      if (_friendsCache === null) return;

      if (_friendsCache.length === 0) {
        container.innerHTML = `
          <div class="sosial-empty">
            <div class="sosial-empty-icon">🤝</div>
            <div style="font-weight:600;color:var(--txt);margin-bottom:6px;">Belum ada teman</div>
            <div style="font-size:12px;color:var(--dim2)">
              Tap nama siapa saja di leaderboard<br>untuk menambah teman.
            </div>
          </div>`;
        return;
      }

      const incoming = _friendsCache.filter(
        (f) => f.status === "pending" && !f.iAmRequester,
      );
      const outgoing = _friendsCache.filter(
        (f) => f.status === "pending" && f.iAmRequester,
      );
      const accepted = _friendsCache
        .filter((f) => f.status === "accepted")
        .sort((a, b) => b.xp - a.xp);

      let html = `<div class="sosial-friends-section">`;

      if (incoming.length > 0) {
        html += `<div class="sosial-f-divider">Permintaan Masuk · ${incoming.length}</div>`;
        incoming.forEach((f) => {
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          const streakPill =
            f.streak > 0
              ? `<span class="streak-pill"><span class="streak-pill-dot"></span>${f.streak} hari streak</span>`
              : `<span class="streak-pill cold"><span class="streak-pill-dot"></span>Baru bergabung</span>`;
          html += `
            <div class="sosial-f-card" onclick="_openUserPopup('${f.user_id}')">
              <div class="sosial-f-avatar">${avatarHtml}</div>
              <div class="sosial-f-info">
                <div class="sosial-f-name">${_escapeHtml(f.display_name)}</div>
                <div class="sosial-f-sub">${streakPill}</div>
              </div>
              <div class="friend-req-actions">
                <button class="friend-btn accept" onclick="event.stopPropagation();_friendAccept('${f.friendship_id}')">Terima</button>
                <button class="friend-btn reject" onclick="event.stopPropagation();_friendReject('${f.friendship_id}')">Tolak</button>
              </div>
            </div>`;
        });
      }

      if (outgoing.length > 0) {
        html += `<div class="sosial-f-divider">Menunggu Konfirmasi · ${outgoing.length}</div>`;
        outgoing.forEach((f) => {
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          html += `
            <div class="sosial-f-card" onclick="_openUserPopup('${f.user_id}')">
              <div class="sosial-f-avatar">${avatarHtml}</div>
              <div class="sosial-f-info">
                <div class="sosial-f-name">${_escapeHtml(f.display_name)}</div>
                <div class="sosial-f-sub" style="color:var(--dim2)">Menunggu konfirmasi...</div>
              </div>
              <button class="friend-btn cancel" onclick="event.stopPropagation();_friendCancel('${f.friendship_id}')">Batalkan</button>
            </div>`;
        });
      }

      if (accepted.length > 0) {
        html += `<div class="sosial-f-divider">Teman · ${accepted.length}</div>`;
        accepted.forEach((f, idx) => {
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          const gelar = _getGelarByXP(f.xp);
          const streakPill =
            f.streak > 0
              ? `<span class="streak-pill"><span class="streak-pill-dot"></span>${f.streak} hari streak</span>`
              : `<span class="streak-pill cold"><span class="streak-pill-dot"></span>Baru bergabung</span>`;
          html += `
            <div class="sosial-f-card" onclick="_openUserPopup('${f.user_id}')">
              <div class="sosial-f-rank">${idx + 1}</div>
              <div class="sosial-f-avatar">${avatarHtml}</div>
              <div class="sosial-f-info">
                <div class="sosial-list-name-row">
                  <span class="sosial-f-name">${_escapeHtml(f.display_name)}</span>
                  <span class="sosial-list-gelar">${gelar?.hanzi || "初学者"}</span>
                </div>
                <div class="sosial-f-sub">${streakPill}</div>
              </div>
              <div class="sosial-f-xp">
                <div class="sosial-f-xp-n">${f.xp.toLocaleString()}</div>
                <div class="sosial-f-xp-l">XP</div>
              </div>
            </div>`;
        });
      }

      html += `</div>`;
      container.innerHTML = html;
    }

    // ========== USER POPUP ==========
    async function _openUserPopup(userId) {
      if (!userId || userId === currentUser.id) return;

      const old = document.getElementById("user-popup-sheet");
      if (old) old.remove();

      const sheet = document.createElement("div");
      sheet.id = "user-popup-sheet";
      sheet.innerHTML = `
        <div class="user-popup-backdrop" onclick="_closeUserPopup()"></div>
        <div class="user-popup-box">
          <div class="user-popup-drag-bar"></div>
          <div class="user-popup-loading"><span class="spinner"></span> Memuat profil...</div>
        </div>`;
      document.body.appendChild(sheet);
      requestAnimationFrame(() => sheet.classList.add("visible"));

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

      // Cari dari cache dulu
      let userData = null;
      const fromLB = _leaderboardCache?.find((u) => u.user_id === userId);
      const fromFr = _friendsCache?.find((f) => f.user_id === userId);

      if (fromLB) {
        userData = {
          user_id: fromLB.user_id,
          display_name: fromLB.display_name,
          selected_avatar: fromLB.selected_avatar,
          custom_avatar_url: fromLB.custom_avatar_url,
          xp: fromLB.xp,
          streak: fromLB.streak,
          rank: fromLB.rank,
        };
      } else if (fromFr) {
        userData = {
          user_id: fromFr.user_id,
          display_name: fromFr.display_name,
          selected_avatar: fromFr.selected_avatar,
          custom_avatar_url: fromFr.custom_avatar_url,
          xp: fromFr.xp,
          streak: fromFr.streak,
          rank: null,
        };
      }

      if (!userData) {
        try {
          const [{ data: prof }, { data: scores }, { data: streakRows }] =
            await Promise.all([
              supa
                .from("user_profile")
                .select("display_name, selected_avatar, custom_avatar_url")
                .eq("user_id", userId)
                .maybeSingle(),
              supa
                .from("user_scores")
                .select("score, type")
                .eq("user_id", userId),
              supa
                .from("daily_streaks")
                .select("date")
                .eq("user_id", userId)
                .order("date", { ascending: false }),
            ]);
          userData = {
            user_id: userId,
            display_name: prof?.display_name || "Pelajar",
            selected_avatar: prof?.selected_avatar || null,
            custom_avatar_url: prof?.custom_avatar_url || null,
            xp: _calcXPFromRows(scores || []),
            streak: _calcStreak((streakRows || []).map((r) => r.date)),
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

      let friendBtnHtml = "";
      if (!friendshipRow) {
        friendBtnHtml = `<button class="friend-action-btn add" onclick="_friendSendRequest('${userData.user_id}')">＋ Tambah Teman</button>`;
      } else if (friendshipRow.status === "accepted") {
        friendBtnHtml = `<button class="friend-action-btn remove" onclick="_friendRemove('${friendshipRow.id}')">Hapus Teman</button>`;
      } else if (
        friendshipRow.status === "pending" &&
        friendshipRow.requester_id === currentUser.id
      ) {
        friendBtnHtml = `<button class="friend-action-btn pending" onclick="_friendCancel('${friendshipRow.id}')">⏳ Batalkan Permintaan</button>`;
      } else if (
        friendshipRow.status === "pending" &&
        friendshipRow.addressee_id === currentUser.id
      ) {
        friendBtnHtml = `<div class="friend-action-row">
          <button class="friend-action-btn add" onclick="_friendAccept('${friendshipRow.id}')">Terima</button>
          <button class="friend-action-btn remove" onclick="_friendReject('${friendshipRow.id}')">Tolak</button>
        </div>`;
      }

      const userLevel =
        typeof calcLevel === "function" ? calcLevel(userData.xp) : 1;

      sheet.querySelector(".user-popup-box").innerHTML = `
        <div class="user-popup-drag-bar"></div>
        <div class="user-popup-avatar-wrap">
          <div class="user-popup-avatar">${avatarHtml}</div>
          <div class="user-popup-rank">Lv ${userLevel}</div>
        </div>
        <div class="user-popup-name">${_escapeHtml(userData.display_name)}</div>
        <div class="user-popup-gelar">${gelar?.hanzi || "初学者"} · ${gelar?.label || "Pemula"}</div>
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
        <div class="user-popup-actions">${friendBtnHtml}</div>`;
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
        _friendsCache = null;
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
        _friendsCache = null;
        if (_activeTab === "friends")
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
        _friendsCache = null;
        if (_activeTab === "friends")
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
        _friendsCache = null;
        if (_activeTab === "friends")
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
        _friendsCache = null;
        if (_activeTab === "friends")
          _loadFriendsList().then(() => _renderFriendsList());
      } catch (e) {
        console.error("_friendRemove:", e);
      }
    }

    // ========== GUEST ==========
    function _renderGuest() {
      const container = document.getElementById("sosial-scroll");
      if (!container) return;
      container.innerHTML = `
        <div class="sosial-guest-wrap">
          <div class="sosial-guest-icon">🏆</div>
          <div class="sosial-guest-title">Papan Peringkat</div>
          <div class="sosial-guest-sub">Login untuk melihat peringkatmu,<br>bergabung dengan komunitas, dan menambah teman.</div>
          <button class="sosial-guest-btn" onclick="openAuthModal()">Login / Daftar</button>
        </div>`;
    }

    // ========== EKSPOR KE GLOBAL ==========
    window.initSosialScreen = initSosialScreen;
    window.sosialSwitchTab = sosialSwitchTab;
    window.sosialSwitchPeriod = sosialSwitchPeriod;
    window.toggleTierDropdown = toggleTierDropdown;
    window.selectTier = selectTier;
    window._openUserPopup = _openUserPopup;
    window._closeUserPopup = _closeUserPopup;
    window._friendSendRequest = _friendSendRequest;
    window._friendAccept = _friendAccept;
    window._friendReject = _friendReject;
    window._friendCancel = _friendCancel;
    window._friendRemove = _friendRemove;
    window._getAvatarChar = _getAvatarChar;
    window._debugSosial = {
      getMyRank: () => _myRank,
      getRankList: () => _rankList,
      getLeaderboard: () => _leaderboardCache,
    };
  }
})();
