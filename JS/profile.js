/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   PROFILE.JS — Profile Screen
   Dipanggil dari navigation.js saat showScreen('profile-screen')
   ============================================================ */

/* ── State ── */
let _profLoaded = false;
let _profData   = null; // cache dari Supabase

/* ── Entry point ── */
async function initProfileScreen() {
  // Tampilkan guest view kalau belum login
  if (!currentUser) {
    _renderProfileGuest();
    return;
  }

  // Render skeleton dulu agar terasa cepat
  _renderProfileSkeleton();

  // Load data paralel
  await Promise.all([_loadProfileData(), _loadProfileStats()]);
  _renderProfileFull();
}

/* ══════════════════════════════════════════
   DATA LOADING
══════════════════════════════════════════ */

async function _loadProfileData() {
  if (!currentUser) return;
  try {
    const { data, error } = await supa
      .from('user_profile')
      .select('display_name, selected_avatar')
      .eq('user_id', currentUser.id)
      .maybeSingle();
    if (!error && data) {
      _profData = data;
    } else {
      _profData = {};
    }
  } catch (e) {
    console.error('_loadProfileData:', e);
    _profData = {};
  }
}

/* Kumpulkan stats dari data lokal + Supabase */
let _profStats = {};

async function _loadProfileStats() {
  if (!currentUser) return;
  try {
    // XP & level dari level.js
    const xp    = (typeof _calcUserXP === 'function') ? _calcUserXP() : 0;
    const level = (typeof calcLevel    === 'function') ? calcLevel(xp) : 1;

    // Ambil semua scores user — hanya kolom yang ada di tabel
    const { data: scores } = await supa
      .from('user_scores')
      .select('key, score, type')
      .eq('user_id', currentUser.id);

    const allScores = scores || [];

    // Hitung jumlah kosakata dari fc_session
    const fcDone = allScores
      .filter(r => r.type === 'fc_session' && r.score >= 1)
      .length;
    const kosakataCount = fcDone * 20;

    // Sesi belajar = total semua baris score
    const sesiCount = allScores.length;

    // Akurasi quiz = rata-rata score dari type quiz
    const quizRows = allScores.filter(r => r.type === 'quiz' && r.score != null);
    const akurasi = quizRows.length
      ? Math.round(quizRows.reduce((s, r) => s + (r.score || 0), 0) / quizRows.length)
      : 0;

    // Peringkat: hitung dari XP lokal (sudah ada di memori via _calcUserXP)
    // Tidak bisa ranking dari DB karena tidak ada kolom xp di user_scores
    let rank = '--';

    // Streak dari variable global dashboard.js
    const streak = (typeof _currentStreak !== 'undefined') ? _currentStreak : 0;

    _profStats = { xp, level, kosakataCount, sesiCount, akurasi, rank, streak, allScores };
  } catch (e) {
    console.error('_loadProfileStats:', e);
    _profStats = { xp: 0, level: 1, kosakataCount: 0, sesiCount: 0, akurasi: 0, rank: '--', streak: 0, allScores: [] };
  }
}

/* ══════════════════════════════════════════
   RENDER HELPERS
══════════════════════════════════════════ */

function _renderProfileGuest() {
  const scroll = document.getElementById('prof-scroll');
  if (!scroll) return;
  scroll.innerHTML = `
    <div class="prof-guest-wrap">
      <div class="prof-guest-icon">🌟</div>
      <div class="prof-guest-title">Belum Login</div>
      <div class="prof-guest-sub">Login untuk melihat profil, lencana,<br>dan progress belajarmu.</div>
      <button class="prof-guest-btn" onclick="openAuthModal()">Login / Daftar</button>
    </div>`;
}

function _renderProfileSkeleton() {
  const scroll = document.getElementById('prof-scroll');
  if (!scroll) return;
  scroll.innerHTML = `
    <div class="prof-hero">
      <div style="width:76px;height:76px;border-radius:50%;" class="prof-skeleton"></div>
      <div style="width:120px;height:18px;margin-top:8px;" class="prof-skeleton"></div>
      <div style="width:160px;height:12px;" class="prof-skeleton"></div>
    </div>
    <div class="prof-xp-section">
      <div style="width:100%;height:6px;" class="prof-skeleton"></div>
    </div>
    <div class="prof-stats-grid">
      ${Array(6).fill('<div class="prof-stat-cell"><div style="width:40px;height:16px;" class="prof-skeleton"></div><div style="width:56px;height:10px;margin-top:4px;" class="prof-skeleton"></div></div>').join('')}
    </div>`;
}

function _renderProfileFull() {
  const scroll = document.getElementById('prof-scroll');
  if (!scroll) return;

  const { xp, level, kosakataCount, sesiCount, akurasi, rank, streak, allScores } = _profStats;
  const displayName    = _profData?.display_name || currentUser?.email?.split('@')[0] || 'Pelajar';
  const email          = currentUser?.email || '';
  const avatarUrl      = (typeof getActiveAvatarUrl === 'function') ? getActiveAvatarUrl() : '';

  // Gelar dari level.js
  const gelar = (typeof _getGelarByLevel === 'function') ? _getGelarByLevel(level) : { hz: '初心', pinyin: 'Chūxīn' };

  // XP progress ke level berikutnya
  const { xpForNext, xpPrev } = _xpProgressInfo(level, xp);
  const xpPct  = xpForNext > 0 ? Math.round(((xp - xpPrev) / xpForNext) * 100) : 100;
  const xpLeft = xpForNext > 0 ? (xpPrev + xpForNext - xp) : 0;

  scroll.innerHTML = `
    <!-- HERO -->
    <div class="prof-hero">
      <div class="prof-avatar-wrap" onclick="openAvatarPicker()">
        <div class="prof-avatar-ring">
          <div class="prof-avatar-inner" id="prof-avatar-inner">
            ${avatarUrl
              ? `<img src="${avatarUrl}" alt="Avatar">`
              : `<span>${gelar?.hz?.[0] || '初'}</span>`}
            <div class="prof-avatar-overlay">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/>
                <circle cx="12" cy="13" r="4"/>
              </svg>
            </div>
          </div>
        </div>
        <div class="prof-level-badge">Lv ${level}</div>
      </div>


      <div class="prof-name-wrap">
        <div class="prof-name" id="prof-name" onclick="_profStartEditName()">${_escHtml(displayName)}</div>
        <input type="text" class="prof-name-input" id="prof-name-input" value="${_escHtml(displayName)}"
          onkeydown="if(event.key==='Enter')_profSaveName()" maxlength="30">
        <button class="prof-name-save" id="prof-name-save" onclick="_profSaveName()">✓</button>
      </div>
      <div class="prof-email">${_escHtml(email)}</div>
      <div class="prof-gelar">${gelar?.hz || '初心者'}</div>
    </div>

    <!-- XP BAR -->
    <div class="prof-xp-section">
      <div class="prof-xp-label-row">
        <span class="prof-xp-label">XP Progress</span>
        <span class="prof-xp-val">${xp.toLocaleString()} XP</span>
      </div>
      <div class="prof-xp-bar">
        <div class="prof-xp-fill" id="prof-xp-fill" style="width:0%"></div>
      </div>
      <div class="prof-xp-next">
        ${xpLeft > 0 ? `${xpLeft.toLocaleString()} XP lagi ke Level ${level + 1}` : 'Level Maksimum 🎉'}
      </div>
    </div>

    <!-- STATS GRID -->
    <div class="prof-stats-grid">
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 2C9.5 5 8 7.5 8 10a4 4 0 008 0c0-2.5-1.5-5-4-8z" fill="#e05555" opacity="0.9"/>
            <path d="M8.5 14.5A2.5 2.5 0 0011 17c0 .83-.4 1.5-1 2 1 .33 2.5.33 3.5-.5.8-.67 1-1.5 1-2.5a2.5 2.5 0 00-2.5-2.5" fill="#e05555" opacity="0.5"/>
          </svg>
        </div>
        <div class="prof-stat-num">${streak}</div>
        <div class="prof-stat-lbl">Hari Streak</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" fill="#e8c96d" opacity="0.9"/>
            <polygon points="12 5 14.5 9.5 19.5 10.2 15.75 13.8 16.7 18.8 12 16.3 7.3 18.8 8.25 13.8 4.5 10.2 9.5 9.5 12 5" fill="#2a1a00" opacity="0.25"/>
          </svg>
        </div>
        <div class="prof-stat-num gold">${xp.toLocaleString()}</div>
        <div class="prof-stat-lbl">Total XP</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M4 19.5A2.5 2.5 0 016.5 17H20V2H6.5A2.5 2.5 0 004 4.5v15z" fill="#60a5fa" opacity="0.25"/>
            <path d="M4 19.5A2.5 2.5 0 016.5 17H20" stroke="#60a5fa" stroke-width="1.5" stroke-linecap="round" fill="none"/>
            <path d="M6.5 2H20v15H6.5A2.5 2.5 0 014 14.5V4.5A2.5 2.5 0 016.5 2z" stroke="#60a5fa" stroke-width="1.5" stroke-linecap="round" fill="none"/>
            <line x1="8" y1="7" x2="16" y2="7" stroke="#60a5fa" stroke-width="1.5" stroke-linecap="round" opacity="0.7"/>
            <line x1="8" y1="11" x2="13" y2="11" stroke="#60a5fa" stroke-width="1.5" stroke-linecap="round" opacity="0.7"/>
          </svg>
        </div>
        <div class="prof-stat-num blue">${kosakataCount}</div>
        <div class="prof-stat-lbl">Kosakata</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="10" fill="#4ade80" opacity="0.15"/>
            <circle cx="12" cy="12" r="10" stroke="#4ade80" stroke-width="1.5" fill="none"/>
            <polyline points="12 6 12 12 16 14" stroke="#4ade80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="prof-stat-num">${sesiCount}</div>
        <div class="prof-stat-lbl">Sesi Belajar</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <circle cx="12" cy="12" r="10" fill="#8b5cf6" opacity="0.15"/>
            <path d="M8 12l3 3 5-6" stroke="#8b5cf6" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
        </div>
        <div class="prof-stat-num">${akurasi > 0 ? akurasi + '%' : '--'}</div>
        <div class="prof-stat-lbl">Akurasi Quiz</div>
      </div>
      <div class="prof-stat-cell">
        <div class="prof-stat-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <rect x="3" y="12" width="4" height="9" rx="1.5" fill="#e8c96d" opacity="0.4"/>
            <rect x="10" y="7" width="4" height="14" rx="1.5" fill="#e8c96d" opacity="0.65"/>
            <rect x="17" y="3" width="4" height="18" rx="1.5" fill="#e8c96d" opacity="0.9"/>
          </svg>
        </div>
        <div class="prof-stat-num">${rank}</div>
        <div class="prof-stat-lbl">Peringkat</div>
      </div>
    </div>

    <!-- LENCANA -->
    <div class="prof-section">
      <div class="prof-section-header">
        <div class="prof-section-title">Lencana Diraih</div>
        ${_buildBadgeCountHTML()}
      </div>
      <div class="prof-badge-grid" id="prof-badge-grid">
        ${_buildBadgesHTML()}
      </div>
    </div>

    <!-- KURSUS AKTIF -->
    <div class="prof-section">
      <div class="prof-section-header">
        <div class="prof-section-title">Kursus Aktif</div>
      </div>
      <div id="prof-courses">
        ${_buildCoursesHTML(allScores)}
      </div>
    </div>

    <!-- LOGOUT -->
    <button class="prof-logout-btn" onclick="_profDoLogout()">
      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#e05555" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
      Logout
    </button>
    <div style="height:8px;"></div>
  `;

  // Animasi XP bar
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const fill = document.getElementById('prof-xp-fill');
    if (fill) fill.style.width = Math.min(xpPct, 100) + '%';
  }));
}

/* ── XP progress info (butuh xpPerLevel dari level.js kalau ada) ── */
function _xpProgressInfo(level, xp) {
  // Pakai fungsi level.js kalau tersedia
  if (typeof XP_PER_LEVEL !== 'undefined') {
    const xpPrev   = XP_PER_LEVEL[level - 1] || 0;
    const xpNext   = XP_PER_LEVEL[level]     || 0;
    return { xpForNext: xpNext - xpPrev, xpPrev };
  }
  // Fallback linear 500 XP per level
  const xpPrev = (level - 1) * 500;
  return { xpForNext: 500, xpPrev };
}

/* ── Hitung badge count untuk label pill ── */
function _buildBadgeCountHTML() {
  if (typeof BADGES === 'undefined' || !Array.isArray(BADGES)) return '';
  const unlockedIds = new Set((_profileCache && _profileCache.badges) ? _profileCache.badges : []);
  const earned = BADGES.filter(b => unlockedIds.has(b.id)).length;
  if (earned === 0) return '';
  return `<span class="prof-badge-count">${earned} / ${BADGES.length}</span>`;
}

/* ── Bangun HTML lencana dari BADGES (level.js) + _profileCache ── */
function _buildBadgesHTML() {
  if (typeof BADGES === 'undefined' || !Array.isArray(BADGES)) {
    return '<div class="prof-empty">Data lencana tidak tersedia.</div>';
  }

  const unlockedIds = new Set((_profileCache && _profileCache.badges) ? _profileCache.badges : []);
  const earnedCount = BADGES.filter(b => unlockedIds.has(b.id)).length;

  // Placeholder jika belum ada satu pun
  if (earnedCount === 0) {
    return `
      <div class="prof-badge-placeholder">
        <div class="prof-badge-placeholder-icon">🏅</div>
        <div class="prof-badge-placeholder-text">Belum ada lencana diraih</div>
        <div class="prof-badge-placeholder-sub">Terus belajar untuk membuka lencana pertamamu!</div>
      </div>`;
  }

  // Kelompokkan per kategori
  const CAT_LABELS = {
    streak:   '🔥 Streak',
    kosakata: '📖 Kosakata',
    sesi:     '⏱ Sesi Belajar',
    xp:       '⭐ XP',
  };

  const groups = {};
  for (const b of BADGES) {
    if (!groups[b.cat]) groups[b.cat] = [];
    groups[b.cat].push(b);
  }

  let html = '';
  for (const [cat, badges] of Object.entries(groups)) {
    // Cek apakah ada yang earned di kategori ini — skip kategori yang semua locked
    const hasEarned = badges.some(b => unlockedIds.has(b.id));
    if (!hasEarned) continue;

    html += `<div class="prof-badge-cat-label">${CAT_LABELS[cat] || cat}</div>`;
    html += '<div class="prof-badge-row">';
    for (const b of badges) {
      const earned = unlockedIds.has(b.id);
      html += `
        <div class="prof-badge ${earned ? 'earned' : 'locked'}" title="${b.label}: ${b.desc}">
          <div class="prof-badge-icon">${b.hanzi}</div>
          <div class="prof-badge-info">
            <div class="prof-badge-name">${b.label}</div>
            <div class="prof-badge-desc">${b.desc}</div>
          </div>
          ${earned ? '<div class="prof-badge-dot"></div>' : ''}
        </div>`;
    }
    html += '</div>';
  }

  return html;
}

/* ── Bangun HTML kursus aktif dari scores ── */
function _buildCoursesHTML(allScores) {
  if (!allScores || !allScores.length) {
    return '<div class="prof-empty">Belum ada kursus dimulai.</div>';
  }

  // Kelompokkan per kategori (quiz, fc, hanzi, kalimat, grammar)
  const cats = [
    { icon: '📝', key: 'quiz',    label: 'Kosakata Quiz',   total: QUIZ_KEYS?.length   || 30 },
    { icon: '🃏', key: 'fc',      label: 'Flashcard',       total: FC_KEYS?.length     || 20 },
    { icon: '👁', key: 'hanzi',   label: 'Baca Hanzi',      total: HANZI_KEYS?.length  || 20 },
    { icon: '💬', key: 'kalimat', label: 'Kalimat',         total: KALIMAT_KEYS?.length|| 20 },
    { icon: '🚀', key: 'gram',    label: 'Grammar',         total: 20 },
  ];

  const HANZI_ICONS = { quiz: '题', fc: '字', hanzi: '汉', kalimat: '话', gram: '法' };

  const items = cats.map(cat => {
    const done = allScores.filter(r => (r.key || '').startsWith(cat.key)).length;
    if (!done) return null;
    const pct = Math.min(Math.round((done / cat.total) * 100), 100);
    if (pct >= 100) return null; // skip yang sudah selesai
    return `
      <div class="prof-course-item">
        <div class="prof-course-icon">${HANZI_ICONS[cat.key]}</div>
        <div class="prof-course-info">
          <div class="prof-course-name">${cat.label}</div>
          <div class="prof-course-prog">${done} dari ${cat.total} sesi</div>
          <div class="prof-course-mini-bar">
            <div class="prof-course-mini-fill" style="width:${pct}%"></div>
          </div>
        </div>
        <div class="prof-course-pct">${pct}%</div>
      </div>`;
  }).filter(Boolean);

  return items.length
    ? items.join('')
    : '<div class="prof-empty">Semua kursus telah selesai! 🎉</div>';
}

/* ── Escape HTML ── */
function _escHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ══════════════════════════════════════════
   EDIT NAMA INLINE
══════════════════════════════════════════ */

function _profStartEditName() {
  const nameEl  = document.getElementById('prof-name');
  const inputEl = document.getElementById('prof-name-input');
  const saveEl  = document.getElementById('prof-name-save');
  if (!nameEl || !inputEl) return;
  nameEl.style.display  = 'none';
  inputEl.style.display = 'block';
  saveEl.style.display  = 'block';
  inputEl.value = nameEl.textContent.trim();
  inputEl.focus();
  inputEl.select();
}

async function _profSaveName() {
  const nameEl  = document.getElementById('prof-name');
  const inputEl = document.getElementById('prof-name-input');
  const saveEl  = document.getElementById('prof-name-save');
  if (!inputEl || !currentUser) return;

  const newName = inputEl.value.trim();
  if (!newName) return;

  if (nameEl) nameEl.textContent = newName;
  inputEl.style.display = 'none';
  saveEl.style.display  = 'none';
  if (nameEl) nameEl.style.display = 'block';

  try {
    await supa.from('user_profile').upsert(
      { user_id: currentUser.id, display_name: newName, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
    if (typeof showToast === 'function') showToast('Nama disimpan!', 'ok');
  } catch (e) {
    console.error('_profSaveName:', e);
    if (typeof showToast === 'function') showToast('Gagal menyimpan nama.', 'err');
  }
}

/* ══════════════════════════════════════════
   LOGOUT
══════════════════════════════════════════ */

function _profDoLogout() {
  if (typeof doLogout === 'function') {
    doLogout();
  }
}

/* ══════════════════════════════════════════
   RESET SAAT LOGOUT
══════════════════════════════════════════ */

function resetProfileCache() {
  _profLoaded = false;
  _profData   = null;
  _profStats  = {};
}