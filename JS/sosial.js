/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   SOSIAL.JS — Leaderboard & Social Features (REBUILD)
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
    let _leaderboardCache = null; // full sorted array
    let _friendsCache = null;
    let _myRank = null;
    let _top3 = [];
    let _tierManuallySelected = false;
    let _rankList = []; // rank 4+
    let _lastLoadedPeriod = null; // period yang sudah di-load ke cache
    let _selectedTier = "all"; // FIX: deklarasi di dalam initModule

    // ── Untuk animasi rank naik/turun ──
    // Menyimpan rank terakhir per user_id agar bisa dibandingkan saat re-render
    let _prevRankMap = new Map(); // user_id → rank sebelumnya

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
      return { hanzi: "初学", label: "Pemula" };
    }

    function _getTierByRank(rank) {
      if (rank <= 10)
        return { name: "miao", icon: "🌱", tierClass: "tier-miao" };
      if (rank <= 30) return { name: "mo", icon: "✍️", tierClass: "tier-mo" };
      if (rank <= 60) return { name: "shi", icon: "🦁", tierClass: "tier-shi" };
      if (rank <= 100)
        return { name: "zhu", icon: "🎋", tierClass: "tier-zhu" };
      if (rank <= 150)
        return { name: "hua", icon: "🌸", tierClass: "tier-hua" };
      if (rank <= 200)
        return { name: "shu", icon: "📜", tierClass: "tier-shu" };
      if (rank <= 250)
        return { name: "long", icon: "🐉", tierClass: "tier-long" };
      return { name: "yuhuang", icon: "🐲", tierClass: "tier-yuhuang" };
    }

    // Urutan tier dari terendah ke tertinggi (untuk perbandingan naik/turun)
    const _TIER_ORDER = ["yuhuang", "long", "shu", "hua", "zhu", "shi", "mo", "miao"];

    function _getTierRank(tierName) {
      // makin kecil index → makin tinggi tier (miao = index 7 = terendah)
      return _TIER_ORDER.indexOf(tierName);
    }

    // FIX: XP percent dihitung dengan benar berdasarkan total XP level
    function _getXpPercent(xp) {
      if (typeof calcLevel !== "function") return 0;
      const level = calcLevel(xp);
      // Estimasi sederhana: progress dalam level ini
      // Gunakan sqrt scale yang sama seperti calcLevel jika ada
      const xpForLevel = Math.pow(level, 2) * 100;
      const xpForNext = Math.pow(level + 1, 2) * 100;
      if (xpForNext <= xpForLevel) return 100;
      return Math.round(((xp - xpForLevel) / (xpForNext - xpForLevel)) * 100);
    }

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

    // ========== ANIMASI PODIUM ==========
    // Dipanggil setelah podiumEl.innerHTML di-set.
    // Bar tumbuh dari 0 ke tinggi target; avatar + teks fade+scale-in.
    function _animatePodium(podiumEl) {
      if (!podiumEl) return;

      const items = podiumEl.querySelectorAll(".podium-item");
      // Urutan animasi: r2 (kiri) → r3 (kanan) → r1 (tengah, terakhir & paling dramatis)
      const ORDER = ["r2", "r3", "r1"];

      // Reset semua ke state awal dulu (tanpa transisi)
      items.forEach((item) => {
        const bar = item.querySelector(".podium-bar");
        if (bar) {
          bar.style.transition = "none";
          bar.style.height = "0px";
        }
        item.style.transition = "none";
        item.style.opacity = "0";
        item.style.transform = "translateY(12px) scale(0.92)";
      });

      // Tunggu satu frame agar browser menerapkan reset
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          ORDER.forEach((cls, idx) => {
            const item = podiumEl.querySelector(`.podium-item.${cls}`);
            if (!item) return;

            const delay = idx * 120; // ms antar item

            setTimeout(() => {
              // Tinggi target sesuai CSS: r1=48, r2=36, r3=28, empty=20
              const targetH = item.classList.contains("r1")
                ? 48
                : item.classList.contains("r2")
                ? 36
                : item.classList.contains("r3")
                ? 28
                : 20;

              const bar = item.querySelector(".podium-bar");
              if (bar) {
                bar.style.transition = `height 0.45s cubic-bezier(0.34, 1.56, 0.64, 1)`;
                bar.style.height = `${targetH}px`;
              }

              // Avatar + teks fade-in sedikit terlambat setelah bar mulai naik
              setTimeout(() => {
                item.style.transition =
                  "opacity 0.35s ease, transform 0.35s cubic-bezier(0.34,1.56,0.64,1)";
                item.style.opacity = "1";
                item.style.transform = "translateY(0) scale(1)";
              }, 80);
            }, delay);
          });
        });
      });
    }

    // ========== TOAST KENAIKAN TIER ==========
    // Menyimpan tier user sesi ini di sessionStorage agar bisa dibandingkan
    // saat leaderboard di-reload (misal ganti period atau re-init).
    function _checkAndShowTierToast(currentTierName) {
      if (!currentUser) return;
      const storageKey = `mj_last_tier_${currentUser.id}`;
      const prevTier = sessionStorage.getItem(storageKey);

      if (prevTier && prevTier !== currentTierName) {
        const prevIdx = _getTierRank(prevTier);
        const currIdx = _getTierRank(currentTierName);

        // Index lebih kecil = tier lebih tinggi (miao=7 paling rendah, yuhuang=0 paling tinggi)
        if (currIdx < prevIdx) {
          // Naik tier!
          _showTierUpToast(currentTierName);
        }
      }

      sessionStorage.setItem(storageKey, currentTierName);
    }

    const _TIER_DISPLAY = {
      miao:    { icon: "🌱", hanzi: "苗", pinyin: "Miáo" },
      mo:      { icon: "✍️", hanzi: "墨", pinyin: "Mò" },
      shu:     { icon: "📜", hanzi: "书", pinyin: "Shū" },
      hua:     { icon: "🌸", hanzi: "花", pinyin: "Huā" },
      zhu:     { icon: "🎋", hanzi: "竹", pinyin: "Zhú" },
      shi:     { icon: "🦁", hanzi: "狮", pinyin: "Shī" },
      long:    { icon: "🐉", hanzi: "龙", pinyin: "Lóng" },
      yuhuang: { icon: "🐲", hanzi: "玉皇", pinyin: "Yùhuáng" },
    };

    let _tierToastTimer = null;
    function _showTierUpToast(tierName) {
      const info = _TIER_DISPLAY[tierName] || { icon: "🏆", hanzi: tierName, pinyin: "" };

      const existing = document.getElementById("tier-up-toast");
      if (existing) existing.remove();
      if (_tierToastTimer) clearTimeout(_tierToastTimer);

      const toast = document.createElement("div");
      toast.id = "tier-up-toast";
      toast.innerHTML = `
        <div class="tier-up-shine"></div>
        <div class="tier-up-icon">${info.icon}</div>
        <div class="tier-up-body">
          <div class="tier-up-label">Naik Tier!</div>
          <div class="tier-up-name">${info.hanzi} <span class="tier-up-pinyin">${info.pinyin}</span></div>
        </div>`;
      document.body.appendChild(toast);

      requestAnimationFrame(() => {
        requestAnimationFrame(() => toast.classList.add("show"));
      });

      _tierToastTimer = setTimeout(() => {
        toast.classList.remove("show");
        toast.addEventListener("transitionend", () => toast.remove(), { once: true });
      }, 3500);
    }

    // ========== ANIMASI RANK NAIK / TURUN ==========
    // Setelah list item di-render, bandingkan rank baru vs _prevRankMap.
    // Tambahkan class .rank-up / .rank-down dan badge ▲/▼ ke item yang berubah.
    function _applyRankChangeAnimations(listEl) {
      if (!listEl) return;

      const items = listEl.querySelectorAll(".sosial-list-item[data-user-id]");
      const newMap = new Map();

      items.forEach((item) => {
        const uid = item.dataset.userId;
        const rank = parseInt(item.dataset.rank, 10);
        if (!uid || isNaN(rank)) return;
        newMap.set(uid, rank);

        const prevRank = _prevRankMap.get(uid);
        if (prevRank === undefined) return;

        const delta = prevRank - rank; // positif = naik rank
        if (delta === 0) return;

        const isUp = delta > 0;
        const cls = isUp ? "rank-up" : "rank-down";
        const arrow = isUp ? "▲" : "▼";
        const diff = Math.abs(delta);
        const tooltipText = isUp
          ? `Naik ${diff} peringkat`
          : `Turun ${diff} peringkat`;

        if (!item.querySelector(".rank-change-badge")) {
          const badge = document.createElement("span");
          badge.className = `rank-change-badge ${cls}`;
          badge.textContent = `${arrow}${diff}`;
          badge.title = tooltipText;

          // Klik badge → tampilkan tooltip
          badge.addEventListener("click", (e) => {
            e.stopPropagation();
            _showRankTooltip(badge, tooltipText);
          });

          const rankNum = item.querySelector(".sosial-rank-num");
          if (rankNum) rankNum.appendChild(badge);
        }

        item.classList.add(cls);
        setTimeout(() => item.classList.remove(cls), 1800);
      });

      _prevRankMap = newMap;
    }

    function _showRankTooltip(anchorEl, text) {
      const old = document.getElementById("rank-change-tooltip");
      if (old) old.remove();

      const tip = document.createElement("div");
      tip.id = "rank-change-tooltip";
      tip.className = "rank-change-tooltip";
      tip.textContent = text;
      document.body.appendChild(tip);

      const rect = anchorEl.getBoundingClientRect();
      tip.style.left = `${rect.left + rect.width / 2}px`;
      tip.style.top = `${rect.top - 8}px`;

      requestAnimationFrame(() => tip.classList.add("visible"));

      setTimeout(() => {
        tip.classList.remove("visible");
        tip.addEventListener("transitionend", () => tip.remove(), { once: true });
      }, 2500);
    }

    // ========== ENTRY POINT ==========
    async function initSosialScreen() {
      if (!currentUser) {
        _renderGuest();
        return;
      }

      // Reset cache saat screen di-init ulang
      _leaderboardCache = null;
      _myRank = null;
      _top3 = [];
      _rankList = [];
      _lastLoadedPeriod = null;
      // Jangan reset _prevRankMap agar animasi naik/turun tetap bekerja
      // antar kunjungan dalam satu sesi

      if (_activeTab === "xp") {
        _ensureXPDOM();
        _renderSkeleton();
        await _loadXPLeaderboard(_activePeriod);
      } else {
        sosialSwitchTab(_activeTab);
      }
    }

    // ========== DOM STRUCTURE ==========
    // FIX: Hanya rebuild DOM struktur XP jika belum ada, jangan hapus header
    function _ensureXPDOM() {
      const scroll = document.getElementById("sosial-scroll");
      if (!scroll) return;

      // Hapus friends content kalau masih ada
      const friendsContent = document.getElementById("sosial-friends-content");
      if (friendsContent) friendsContent.remove();

      // Selalu pastikan banners ada di dalam scroll
      const bannersEl = document.getElementById("sosial-banners");
      if (bannersEl && !scroll.contains(bannersEl)) {
        scroll.insertBefore(bannersEl, scroll.firstChild);
      }

      if (document.getElementById("xp-leaderboard-list")) return;

      // Buat leaderboard header + list setelah banners
      const listWrap = document.createElement("div");
      listWrap.innerHTML = `
        <div class="sosial-leaderboard-header">
            <div class="sosial-divider">🏆 Leaderboard</div>
            <div class="sosial-tier-selector">
            <button class="tier-selector-btn" onclick="toggleTierDropdown()">
                <span id="selected-tier-name">🌱 苗 Miáo</span>
                <span class="tier-selector-arrow">▼</span>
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

      // Kembalikan banners ke luar scroll (sebelum scroll) saat tab friends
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
      const isFriends = tab === "friends";
      if (bannersEl) bannersEl.style.display = isFriends ? "none" : "";

      if (tab === "xp") {
        _ensureXPDOM();
        // FIX: Cek apakah cache masih valid untuk period yang sama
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

      // FIX: Sekarang fungsi ini bisa mengakses _selectedTier dengan benar
      _renderXPLeaderboard();
    }

    const _tierHanziMap = {
      yuhuang: "🐲 玉皇",
      long: "🐉 龙",
      shi: "🦁 狮",
      zhu: "🎋 竹",
      hua: "🌸 花",
      shu: "📜 书",
      mo: "✍️ 墨",
      miao: "🌱 苗",
    };

    function _updateTierSelectorUI(tierObj) {
      const nameSpan = document.getElementById("selected-tier-name");
      if (nameSpan) nameSpan.innerHTML = _tierHanziMap[tierObj.name] || "🌱 苗";
      document.querySelectorAll(".tier-dropdown-item").forEach((item) => {
        item.classList.toggle("active", item.dataset.tier === tierObj.name);
      });
    }

    // Ambil semua user dalam tier, diurutkan XP desc
    function _getUsersInTier(tier) {
      if (!_leaderboardCache) return [];
      return _leaderboardCache.filter(
        (item) => _getTierByRank(item.rank).name === tier,
      );
    }

    // 3 teratas dalam tier yang dipilih (podium per-tier)
    function _getTop3ForTier(tier) {
      return _getUsersInTier(tier).slice(0, 3);
    }

    // List (rank 4+ dalam tier yang dipilih, bukan podium tier)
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
          _top3 = [];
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
          const totalXP = calculateXPFromScores(userScores);
          userXPMap.set(userId, totalXP);
        }

        const userIds = Array.from(userXPMap.keys());
        if (userIds.length === 0) {
          _leaderboardCache = [];
          _myRank = null;
          _top3 = [];
          _rankList = [];
          _lastLoadedPeriod = period;
          _renderXPLeaderboardEmpty();
          return;
        }

        // Fetch profil + streak sekaligus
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

        // Hitung streak per user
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

        if (_myRank && !_tierManuallySelected) {
          const myTier = _getTierByRank(_myRank.rank);
          _selectedTier = myTier.name;
          _updateTierSelectorUI(myTier);

          // Cek apakah tier user naik, tampilkan toast jika iya
          _checkAndShowTierToast(myTier.name);
        }

        // Semua user masuk _rankList, _top3 dihitung per-tier saat render
        _rankList = leaderboard;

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

      // ── PODIUM (per-tier, bukan global) ──
      const podiumEl = document.querySelector("#sosial-banners .sosial-podium");
      if (podiumEl) {
        const tierTop3 = _getTop3ForTier(_selectedTier);
        const rank1 = tierTop3[0] || null;
        const rank2 = tierTop3[1] || null;
        const rank3 = tierTop3[2] || null;

        const renderItem = (item, rankClass, medal, localRank) => {
          if (!item) {
            return `<div class="podium-item ${rankClass} empty">
              <div class="podium-medal">${medal}</div>
              <div class="podium-avatar">?</div>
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
            <div class="podium-avatar">${avatarHtml}</div>
            <div class="podium-name">${_escapeHtml(item.display_name)}</div>
            <div class="podium-xp">${item.xp.toLocaleString()} XP</div>
            <div class="podium-bar"></div>
          </div>`;
        };

        podiumEl.innerHTML = `<div class="podium-row">
          ${renderItem(rank2, "r2", "🥈")}
          ${renderItem(rank1, "r1", "🥇")}
          ${renderItem(rank3, "r3", "🥉")}
        </div>`;

        // Jalankan animasi podium setiap kali podium di-render
        _animatePodium(podiumEl);
      }

      // ── MY RANK BANNER ──
      const myRankEl = document.querySelector(
        "#sosial-banners .my-rank-banner",
      );
      if (myRankEl) {
        if (_myRank && _myRank.rank > 3) {
          const myTier = _getTierByRank(_myRank.rank);
          const rankAbove = _leaderboardCache.find(
            (item) => item.rank === _myRank.rank - 1,
          );
          let gapText = "Pertahankan semangatmu!";
          let xpPercent = 100;

          if (rankAbove && rankAbove.xp > 0) {
            const xpGap = rankAbove.xp - _myRank.xp;
            xpPercent = Math.min(
              100,
              Math.round((_myRank.xp / rankAbove.xp) * 100),
            );
            gapText =
              xpGap <= 0
                ? "Sejajar atau lebih tinggi!"
                : `${xpGap.toLocaleString()} XP lagi`;
          }

          const periodLabel =
            _activePeriod === "week" ? "minggu ini" : "bulan ini";

          myRankEl.innerHTML = `
            <div class="my-rank-left">
              <div class="my-rank-num">#${_myRank.rank}</div>
              <div class="my-rank-sub">${periodLabel}</div>
            </div>
            <div class="my-rank-mid">
              <div class="my-rank-gap-row">
                <span class="my-rank-gap-label">Jarak ke #${rankAbove?.rank || "atas"}</span>
                <div class="my-rank-bar-wrap">
                  <div class="my-rank-bar-fill" style="width:${xpPercent}%"></div>
                </div>
              </div>
              <div class="my-rank-gap-xp">${gapText}</div>
            </div>
            <div class="my-rank-right">
              <div class="my-rank-xp-num">${_myRank.xp.toLocaleString()}</div>
              <div class="my-rank-xp-lbl">XP</div>
            </div>`;
        } else {
          myRankEl.innerHTML = "";
        }
      }

      // ── LIST ──
      const listEl = document.getElementById("xp-leaderboard-list");
      if (!listEl) return;

      const filtered = _getFilteredList();

      if (filtered.length === 0) {
        listEl.innerHTML = `<div class="sosial-empty"><div class="sosial-empty-icon">🔍</div><div>Tidak ada pengguna di tier ini.</div></div>`;
        return;
      }

      let html = "";

      filtered.forEach((item, idx) => {
        const localRank = idx + 4; // 1-3 sudah di podium, list mulai dari #4
        const avatarHtml = _getAvatarChar(
          item.selected_avatar,
          item.display_name,
          item.custom_avatar_url,
        );
        const gelar = _getGelarByXP(item.xp);
        const streakHot = item.streak > 0;
        const streakPill = streakHot
          ? `<span class="streak-pill"><span class="streak-pill-dot"></span>${item.streak} hari streak</span>`
          : `<span class="streak-pill cold"><span class="streak-pill-dot"></span>Baru bergabung</span>`;

        html += `
          <div class="sosial-list-item ${item.isMe ? "is-me" : ""}"
               data-user-id="${_escapeHtml(item.user_id)}"
               data-rank="${item.rank}"
               onclick="${item.isMe ? "" : `_openUserPopup('${item.user_id}')`}">
            <div class="sosial-rank-num">${localRank}</div>
            <div class="sosial-list-avatar">${avatarHtml}</div>
            <div class="sosial-list-info">
                <div class="sosial-list-name-row">
                    <span class="sosial-list-name">${_escapeHtml(item.display_name)}</span>
                    <span class="sosial-list-gelar" style="margin-left: 8px;">${gelar?.hanzi || "初学"}</span>
                </div>
                <div class="sosial-list-sub">
                    ${streakPill}
                </div>
                </div>
            <div class="sosial-list-right">
              <div class="sosial-list-xp-num">${item.xp.toLocaleString()}</div>
              <div class="sosial-list-xp-lbl">XP</div>
            </div>
          </div>`;
      });

      listEl.innerHTML = html;

      // Jalankan animasi rank naik/turun setelah list di-render
      _applyRankChangeAnimations(listEl);
    }

    function _renderXPLeaderboardEmpty() {
      const podiumEl = document.querySelector("#sosial-banners .sosial-podium");
      const myRankEl = document.querySelector(
        "#sosial-banners .my-rank-banner",
      );
      if (podiumEl) podiumEl.innerHTML = `<div class="podium-row"></div>`;
      if (myRankEl) myRankEl.innerHTML = "";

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
      const items = Array(10)
        .fill(0)
        .map(
          () => `
        <div class="sosial-list-item" style="opacity:0.4">
          <div class="sosial-rank-num">·</div>
          <div class="sosial-list-avatar" style="background:var(--sur3);border-color:var(--bdr)"></div>
          <div class="sosial-list-info">
            <div style="width:110px;height:11px;border-radius:4px;background:var(--sur3)"></div>
            <div style="width:70px;height:9px;border-radius:4px;background:var(--sur3);margin-top:5px"></div>
          </div>
          <div class="sosial-list-right">
            <div style="width:38px;height:13px;border-radius:4px;background:var(--sur3)"></div>
          </div>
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
                .select("user_id, score")
                .in("user_id", otherIds),
              supa
                .from("daily_streaks")
                .select("user_id, date")
                .in("user_id", otherIds)
                .order("date", { ascending: false }),
            ]);

          (profiles || []).forEach((p) => profileMap.set(p.user_id, p));
          (scores || []).forEach((s) => {
            xpMap.set(s.user_id, (xpMap.get(s.user_id) || 0) + (s.score || 0));
          });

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
      // FIX: Render ke sosial-friends-content (bukan sosial-scroll langsung)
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

      let html = "";

      if (incoming.length > 0) {
        html += `<div class="sosial-divider">Permintaan Masuk · ${incoming.length}</div>`;
        incoming.forEach((f) => {
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          const gelar = _getGelarByXP(f.xp);
          html += `
            <div class="sosial-list-item" onclick="_openUserPopup('${f.user_id}')">
              <div class="sosial-list-avatar">${avatarHtml}</div>
              <div class="sosial-list-info">
                <div class="sosial-list-name-row">
                  <span class="sosial-list-name">${_escapeHtml(f.display_name)}</span>
                  <span class="sosial-list-gelar">${gelar?.hanzi || "初学"}</span>
                </div>
                <div class="sosial-list-sub">
                  <span class="streak-pill ${f.streak > 0 ? "" : "cold"}">
                    <span class="streak-pill-dot"></span>
                    ${f.streak > 0 ? f.streak + " hari streak" : "Baru bergabung"}
                  </span>
                </div>
              </div>
              <div class="friend-req-actions">
                <button class="friend-btn accept" onclick="event.stopPropagation();_friendAccept('${f.friendship_id}')">Terima</button>
                <button class="friend-btn reject" onclick="event.stopPropagation();_friendReject('${f.friendship_id}')">Tolak</button>
              </div>
            </div>`;
        });
      }

      if (outgoing.length > 0) {
        html += `<div class="sosial-divider">Menunggu Konfirmasi · ${outgoing.length}</div>`;
        outgoing.forEach((f) => {
          const avatarHtml = _getAvatarChar(
            f.selected_avatar,
            f.display_name,
            f.custom_avatar_url,
          );
          html += `
            <div class="sosial-list-item" onclick="_openUserPopup('${f.user_id}')">
              <div class="sosial-list-avatar">${avatarHtml}</div>
              <div class="sosial-list-info">
                <div class="sosial-list-name">${_escapeHtml(f.display_name)}</div>
                <div class="sosial-list-sub" style="color:var(--dim2)">Menunggu konfirmasi...</div>
              </div>
              <button class="friend-btn cancel" onclick="event.stopPropagation();_friendCancel('${f.friendship_id}')">Batalkan</button>
            </div>`;
        });
      }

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
            <div class="sosial-list-item" onclick="_openUserPopup('${f.user_id}')">
              <div class="sosial-rank-num">${idx + 1}</div>
              <div class="sosial-list-avatar">${avatarHtml}</div>
              <div class="sosial-list-info">
                <div class="sosial-list-name-row">
                  <span class="sosial-list-name">${_escapeHtml(f.display_name)}</span>
                  <span class="sosial-list-gelar">${gelar?.hanzi || "初学"}</span>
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
            </div>`;
        });
      }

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

      // Cek friendship status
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

      // Cari data dari cache, atau fetch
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
              supa.from("user_scores").select("score").eq("user_id", userId),
              supa
                .from("daily_streaks")
                .select("date")
                .eq("user_id", userId)
                .order("date", { ascending: false }),
            ]);
          const xp = (scores || []).reduce((s, r) => s + (r.score || 0), 0);
          userData = {
            user_id: userId,
            display_name: prof?.display_name || "Pelajar",
            selected_avatar: prof?.selected_avatar || null,
            custom_avatar_url: prof?.custom_avatar_url || null,
            xp,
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
      const userLevel =
        typeof calcLevel === "function" ? calcLevel(userData.xp) : 1;

      /* ── Modul Favorit ── */
      let favModuleHtml = "";
      const fromLB = _leaderboardCache?.find((u) => u.user_id === userData.user_id);
      if (fromLB && fromLB._scoresByType) {
        const entries = Object.entries(fromLB._scoresByType).sort((a, b) => b[1] - a[1]);
        if (entries.length > 0) {
          const MODULE_LABELS = {
            flashcard: "🃏 Flashcard",
            quiz: "📝 Quiz",
            grammar: "🧩 Tata Bahasa",
            hanzi: "🀄 Baca Hanzi",
            story: "📖 Baca Cerita",
            fc_session: "🃏 Flashcard",
          };
          const [topType] = entries[0];
          favModuleHtml = `
            <div class="user-popup-fav-module">
              <span class="user-popup-fav-label">Modul favorit</span>
              <span class="user-popup-fav-name">${MODULE_LABELS[topType] || topType}</span>
            </div>`;
        }
      }

      /* ── Recent Activity: streak ── */
      let activityHtml = "";
      if (userData.streak >= 3) {
        activityHtml = `<div class="user-popup-activity">🔥 Belajar ${userData.streak} hari berturut-turut</div>`;
      } else if (userData.streak > 0) {
        activityHtml = `<div class="user-popup-activity">📅 Aktif ${userData.streak} hari ini</div>`;
      }

      /* ── Lencana ── */
      let badgesHtml = "";
      const userBadgeIds = userData.badges || [];
      if (typeof BADGES !== "undefined" && Array.isArray(BADGES) && userBadgeIds.length > 0) {
        const earned = BADGES.filter((b) => userBadgeIds.includes(b.id)).slice(0, 4);
        if (earned.length > 0) {
          badgesHtml = `
            <div class="user-popup-badges-label">Lencana</div>
            <div class="user-popup-badges-row">
              ${earned.map((b) => `
                <div class="user-popup-badge-chip" title="${b.label}">
                  <span class="user-popup-badge-hanzi">${b.hanzi}</span>
                  <span class="user-popup-badge-name">${b.label}</span>
                </div>`).join("")}
            </div>`;
        }
      }

      /* ── Rank pill ── */
      const rankHtml = userData.rank
        ? `<div class="user-popup-rank-pill">#${userData.rank} <span>Peringkat</span></div>`
        : "";

      /* ── Friend button ── */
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

      sheet.querySelector(".user-popup-box").innerHTML = `
        <div class="user-popup-drag-bar"></div>

        <div class="user-popup-avatar-wrap">
          <div class="user-popup-avatar">${avatarHtml}</div>
          <div class="user-popup-rank">Lv ${userLevel}</div>
        </div>

        <div class="user-popup-name">${_escapeHtml(userData.display_name)}</div>
        <div class="user-popup-gelar">${gelar?.hanzi || "初学"} · ${gelar?.label || "Pemula"}</div>

        ${rankHtml}
        ${activityHtml}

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

        ${favModuleHtml}
        ${badgesHtml}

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