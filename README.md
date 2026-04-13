Berikut temuan-temuan yang layak dioptimalkan, dari yang paling impactful:

---

**1. `loadGrammarScores()` di grammar.js — REDUNDANT**

Fungsi ini fetch `user_scores` tipe `grammar` sendiri ke Supabase, padahal `loadScores()` di `dashboard.js` **sudah melakukan hal yang sama** dan mengisi `gramScores` yang sama. `loadGrammarScores` tidak dipanggil dari mana pun (grep tidak menemukan caller selain deklarasinya sendiri), jadi fungsi ini bisa dihapus sepenuhnya — ini **1 network request yang sia-sia** kalau pernah dipanggil.

**2. `renderHeatmap()` dipanggil 3 kali di `loadStreak()`**

Di dalam `loadStreak()` ada 3 branch yang masing-masing memanggil `renderHeatmap()`. Masalahnya, `renderHeatmap()` sendiri juga fetch ke Supabase (`daily_streaks` lagi untuk total days). Artinya data `daily_streaks` di-fetch **dua kali dalam satu flow** — sekali di `loadStreak()`, sekali lagi di `renderHeatmap()`. Solusinya: pass `activeDates` dari `loadStreak()` ke `renderHeatmap()` agar tidak fetch ulang.

**3. `loadGrammarCounts()` dipanggil berlebihan di `auth.js`**

`auth.js` memanggil `loadGrammarCounts()` di 4 tempat berbeda (SIGNED_IN, TOKEN_REFRESHED, setelah getSession, dan `_pendingSignedIn`). Sedangkan `loadScores()` juga memanggil ini jika `_gramTotalCount === null`. Throttle-nya sudah ada tapi tidak konsisten dipakai di semua path.

**4. `document.addEventListener` di flashcard.js tidak pernah di-remove**

Listener `mousedown`, `mousemove`, `mouseup`, dan `keydown` didaftarkan ke `document` (bukan ke element FC), dan tidak ada `removeEventListener` saat user keluar dari flashcard screen. Ini tidak crash, tapi listener tetap aktif di semua screen — diproteksi dengan `if (!isFC()) return` di dalam handler, yang artinya tetap ada overhead kecil di setiap event.

**5. `_levenshtein` di speaking.js (yang baru kita buat) — sudah optimal**

Tidak ada masalah.

---

Yang paling worth dikerjakan sekarang adalah **poin 1 (hapus `loadGrammarScores`)** dan **poin 2 (eliminasi double fetch heatmap)**.
