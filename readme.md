Nama CSS-nya sudah betul — di `index.html` saya tambahkan:

```html
<link rel="stylesheet" href="CSS/progress.css" />
```

Jadi tinggal simpan file CSS-nya dengan nama `progress.css` di folder `CSS/`. ✅

---

Ini prompt rangkuman untuk sesi baru:

---

> **Konteks Project:**
> Web app belajar Mandarin (HSK) — Stack: Vanilla JS + HTML, Supabase JS client (variabel global `supa`). Dark theme, mobile-first.
>
> **Tabel Supabase:**
>
> ```
> flashcard_sets        : id, title, day_number (1-68), hsk_level, badge, is_default, created_by
> flashcard_cards       : id (uuid), set_id, hanzi, pinyin, arti, added_by, created_at
> user_card_progress    : id, user_id (uuid), card_id (uuid), srs_level, interval_days,
>                         ease_factor, last_reviewed (date), next_review (date)
> user_day_progress     : user_id (uuid), day_number (int), flashcard_done (bool),
>                         flashcard_done_at, quiz_done (bool), quiz_done_at, hafal_count (int)
>                         PK: (user_id, day_number), RLS aktif, Realtime enabled
> quiz_sets             : id, day_number, ...
> kalimat_sets          : id, unlock_after (day_number misal 3/6/9)
> hanzi_sets            : id, unlock_after (day_number)
> daily_streaks         : user_id, date
> user_scores           : user_id, type, key, score, meta
> ```
>
> **Alur belajar (sudah dikerjakan):**
>
> - Hafal flashcard Day N (≥10 swipe hafal) → `flashcard_done = true` → unlock Quiz Harian Day N
> - Selesai Quiz Harian Day N → `quiz_done = true` → unlock flashcard Day N+1
> - Milestone kumulatif → unlock `kalimat_sets` & `hanzi_sets` berdasarkan `unlock_after`
> - SRS berjalan di background: hanya kartu `next_review <= today` yang muncul
>
> ---
>
> **✅ SUDAH SELESAI:**
>
> **1. `flashcard.js` (direvisi):**
>
> - Tambah variabel `currentFCDayNumber` dan `_fcHafalCount`
> - `startFC()` ambil `day_number` dari `flashcard_sets` saat fetch metadata
> - Queue SRS murni: hanya kartu due, tidak fallback ke semua kartu
> - Jika tidak ada kartu due → tampilkan pesan "kembali besok" + tanggal next review
> - Kartu lupa tidak di-recycle dalam sesi, langsung lanjut (SRS reschedule di background)
> - `dismissCard()` → saat swipe hafal (quality=5) panggil `recordFlashcardHafal(currentFCDayNumber)`
> - Done screen: tampilkan status unlock quiz (`✓ Quiz Day N terbuka!` atau `X/10 hafal`) + tanggal next review SRS
> - Fix bug line 102: `currentFCSetId = setId ?? (parseInt(...) || null)`
>
> **2. `progress.js` (file baru di `JS/`):**
>
> - `loadDayProgress()` — ambil & cache semua `user_day_progress` user
> - `getCurrentFlashcardDay()` / `getCurrentQuizDay()` — day tertinggi yang selesai
> - `isFlashcardUnlocked()` / `isQuizUnlocked()` / `isKumulatifUnlocked()` — logika unlock
> - `recordFlashcardHafal(dayNum)` — increment `hafal_count`, set `flashcard_done` saat ≥10
> - `recordQuizDone(dayNum)` — tandai quiz selesai, trigger refresh banner & cards
> - `renderOnboardingBanner()` — render banner 3 langkah di atas dashboard
> - `renderDashboardCardStatus()` — update badge & lock/unlock menu cards
> - `initProgressSystem()` — entry point, dipanggil setelah user login
>
> **3. `CSS/progress.css` (file baru):**
>
> - Style untuk `#onboarding-day-banner` (banner 3 langkah)
> - Style untuk `.mc-status-badge` (badge done/open/lock di menu card)
> - Responsive mobile
>
> **4. `index.html` (dimodifikasi):**
>
> - Tambah `<link rel="stylesheet" href="CSS/progress.css" />`
> - Tambah `<div id="onboarding-day-banner" style="display:none"></div>` sebelum `.menu-sec`
> - Tambah `id="menu-card-quiz"` + `<div class="mc-status-badge" id="mc-quiz-badge"></div>` di card Quiz Harian
> - Tambah `id="menu-card-hanzi"` + `id="mc-hanzi-badge"` di card Flashcard Kalimat
> - Tambah `id="menu-card-kal"` + `id="mc-kal-badge"` di card Quiz Kumulatif
> - Tambah `<script src="JS/progress.js"></script>` setelah `flashcard.js`
>
> **5. `dashboard.js` (dimodifikasi):**
>
> - Tambah `initProgressSystem()` di akhir `loadScores()`
>
> ---
>
> **❌ BELUM DIKERJAKAN:**
>
> **1. Integrasi `recordQuizDone(dayNum)` ke quiz engine (`quiz.js`):**
>
> - Saat user menyelesaikan Quiz Harian Day N (layar done quiz), panggil `recordQuizDone(dayNum)`
> - Perlu tahu: bagaimana quiz engine tahu sesi selesai? Fungsi apa yang dipanggil saat quiz done?
> - Perlu tahu: apakah `quiz_sets` punya kolom `day_number`?
>
> **2. Kolom `day_number` di `quiz_sets` (perlu dicek):**
>
> - `_startQuizDay(dayNum)` di `progress.js` query `quiz_sets` dengan `.eq("day_number", dayNum)`
> - Jika kolom belum ada, perlu ditambah: `alter table quiz_sets add column day_number integer;`
>
> **3. Lock/unlock menu card "Daftar Kata" untuk day berikutnya:**
>
> - Saat ini `isFlashcardUnlocked()` sudah ada di `progress.js`
> - Tapi belum ada visual lock di card Daftar Kata di `index.html` (tidak ada `id="menu-card-kos"`)
> - Perlu tambah `id="menu-card-kos"` dan `id="mc-kos-badge"` ke card tersebut
>
> **4. Progress bar Daftar Kata berbasis `user_day_progress`:**
>
> - Saat ini progress bar di card Daftar Kata masih statis
> - Perlu update `hafal_count / 20` sebagai progress bar sesi hari ini
>
> **5. Testing end-to-end:**
>
> - User baru login → banner muncul di Day 1
> - Swipe hafal 10 kartu → badge quiz berubah jadi "siap"
> - Selesai quiz → Day 2 terbuka
> - Milestone Day 3 → Quiz Kumulatif & Flashcard Kalimat terbuka
