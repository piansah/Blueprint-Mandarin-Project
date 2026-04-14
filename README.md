Kamu adalah developer melanjutkan project Mandarin Journey (PWA, Supabase, vanilla JS).

PROJECT STRUCTURE SUDAH ADA:
- CSS/ → app-init.css, auth.css, avatar.css, base.css, cerita.css, dashboard.css,
         flashcard.css, grammar.css, hanzi.css, kalimat.css, layers.css, level.css,
         nada.css, onboarding.css, quiz.css, speaking.css, srs-dashboard.css, tour.css
- JS/  → auth.js, avatar.js, cerita.js, config.js, dashboard.js, flashcard.js,
         grammar.js, hanzi.js, kalimat.js, kosakata.js, level.js, nada.js,
         navigation.js, onboarding.js, quiz.js, speaking.js, tour.js, utils.js, app-init.js
- assets/avatars/ → 1.jpg s/d 15.jpg
- service-worker.js → sudah ada
- index.html → sudah ada

YANG PERLU DIBUAT (3 fitur baru dari mockup):

─────────────────────────────────────
1. BOTTOM NAVBAR (HTML + CSS + JS)
─────────────────────────────────────
Tambahkan navbar bottom permanen di index.html dengan 3 tab:
- Beranda (ikon grid 2x2)
- Sosial (ikon bar chart, aktif saat di sosial-screen)
- Profil (ikon user, aktif saat di profile-screen)

CSS: buat file CSS/navbar.css
- Posisi fixed bottom, height 56px + safe-area padding
- Background var(--sur), border-top 1px solid var(--bdr)
- Icon aktif warna var(--gold), tidak aktif #6666aa
- Label 9px di bawah icon

JS update di navigation.js:
- Tambahkan fungsi updateNavbar(screenId) yang update class active
- Panggil updateNavbar() setiap kali showScreen() dipanggil
- FAB auth-fab (avatar) tap sekarang → showScreen('profile-screen'), bukan buka modal

─────────────────────────────────────
2. PROFILE SCREEN (HTML + CSS + JS)
─────────────────────────────────────
Buat screen #profile-screen di index.html dan JS/profile.js

HTML structure (sesuai mockup):
- Header: judul "Profil" + subtitle 个人资料 + tombol edit (pencil icon)
- Hero: avatar (klik → openAvatarPicker()), level badge, nama, email, tagline hanzi
- XP bar: progress level saat ini → level berikutnya
- Stats grid 2 baris x 3 kolom: Hari Streak, Total XP, Kosakata, Sesi Belajar, Akurasi Quiz, Peringkat
- Lencana: earned + locked (opacity 0.45)
- Kursus aktif: per deck dengan mini progress bar
- Tombol Logout (merah, full width)

CSS: buat file CSS/profile.css, ikuti design system yang sama:
--bg:#0a0a0d --sur:#13131a --sur2:#1a1a24 --bdr:#2a2a3e --txt:#e8e8f4
--gold:#e8c96d --green:#4ade80 --blue:#60a5fa
Font: Poppins (UI), Georgia (serif), Noto Serif SC (hanzi)
Stats grid: card individual, background var(--sur), border 1px solid var(--bdr), 
border-radius 10px, gap 8px, padding 12px 14px — JANGAN pakai background gap 
sebagai garis pemisah

JS/profile.js — fungsi yang dibutuhkan:
- initProfileScreen() → load semua data saat screen dibuka
- _loadProfileData() → query Supabase:
    supa.from('user_profile').select('display_name, selected_avatar, streak_count')
    .eq('user_id', currentUser.id)
- _loadProfileStats() → hitung dari data lokal:
    XP: _calcUserXP() dari level.js
    Level: calcLevel(xp) dari level.js  
    Kosakata: hitung dari FC_KEYS + user_scores
    Sesi belajar: hitung total completed dari user_scores
    Akurasi quiz: rata-rata score dari user_scores
    Peringkat: query leaderboard (ambil rank user aktif)
- _renderProfileBadges() → tampilkan lencana berdasarkan pencapaian user
- _renderActiveCourses() → tampilkan deck yang sudah dimulai tapi belum 100%
- Avatar klik → openAvatarPicker() dari avatar.js
- Edit nama → inline edit, save ke user_profile
- Logout btn → doLogout() dari auth.js

Integrasi di navigation.js:
- Tambahkan: if (id === 'profile-screen') initProfileScreen();
  di dalam showScreen()

─────────────────────────────────────
3. SOSIAL / LEADERBOARD SCREEN (HTML + CSS + JS)
─────────────────────────────────────
Buat screen #sosial-screen di index.html dan JS/sosial.js

HTML structure (sesuai mockup):
- Header: judul "Peringkat" + subtitle 排行榜 + tab pills (Minggu ini / Bulan / Semua)
- Podium top 3: rank 2 kiri, rank 1 tengah (lebih tinggi), rank 3 kanan
  Tiap item: medal circle, avatar hanzi, nama, gelar hanzi, XP, podium bar
- Divider label "Peringkat 4–10"
- List item rank 4–10: rank num, avatar, nama, streak info + gelar, xp mini bar, XP
  Row milik user aktif: background gold tint, border-left 2.5px gold, nama warna gold
- My rank banner (fixed di bawah list): #rank, label, progress ke rank atas, XP

CSS: buat file CSS/sosial.css, design system sama seperti di atas

JS/sosial.js — fungsi yang dibutuhkan:
- initSosialScreen() → dipanggil saat screen dibuka, load tab aktif (default: minggu)
- _loadLeaderboard(period) → period: 'week' | 'month' | 'all'
  Query Supabase:
  - period 'week': filter created_at >= 7 hari lalu
  - period 'month': filter created_at >= 30 hari lalu  
  - period 'all': tanpa filter waktu
  Query: supa.from('user_scores').select('user_id, xp, created_at')
  Group by user_id, sum xp, sort desc, limit 10
  Join dengan user_profile untuk ambil display_name dan selected_avatar
- _renderPodium(top3) → render 3 besar dengan podium bar
- _renderList(rank4to10, myRank) → render list + highlight user aktif
- _renderMyRankBanner(myRank, rankAbove) → banner peringkat + progress bar XP
- Tab switch: Minggu ini / Bulan / Semua → panggil ulang _loadLeaderboard(period)
- Throttle query: gunakan throttleOp('leaderboard', 30000) dari config.js

Integrasi di navigation.js:
- Tambahkan: if (id === 'sosial-screen') initSosialScreen();
  di dalam showScreen()

─────────────────────────────────────
CATATAN PENTING:
─────────────────────────────────────
- Semua query Supabase pakai: supa (dari config.js), currentUser (dari auth.js)
- XP calculation pakai: _calcUserXP(), calcLevel() dari level.js
- Avatar system pakai: openAvatarPicker(), getActiveAvatarUrl() dari avatar.js
- Routing pakai: showScreen() dari navigation.js
- Toast pakai: showToast(), showXPToast() dari utils.js
- Logout pakai: doLogout() dari auth.js
- Semua file JS baru harus ditambahkan ke index.html dengan tag <script>
- Semua file CSS baru harus ditambahkan ke index.html dengan tag <link>
- Ikuti pola kode yang sudah ada: const + async/await + try/catch
- Jangan ubah file yang sudah ada kecuali navigation.js dan index.html

Mulai dari: JS/profile.js dulu, lalu CSS/profile.css, lalu HTML fragment untuk 
#profile-screen, kemudian lanjut ke sosial, terakhir navbar.