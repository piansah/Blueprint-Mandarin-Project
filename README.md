Terima kasih sudah share semua file! Saya baca semuanya untuk memahami keseluruhan project sebelum mencari temuan baru.Sudah cukup data. Berikut temuan-temuannya:

---

**1. `_recordDailyStreak()` tidak ada throttle — dipanggil terlalu sering**

Setiap kali dipanggil, fungsi ini melakukan: upsert ke `daily_streaks` → `loadStreak()` → fetch `daily_streaks` → `renderHeatmap()`. Dipanggil dari 5 tempat berbeda: `cerita.js` (setiap save score, setiap 5% scroll), `flashcard.js` (done screen), `hanzi.js`, `nada.js`, `dashboard.js`. Dalam satu sesi baca cerita saja bisa terpanggil 20× karena `_ceritaUpsertScore` → `_recordDailyStreak` tiap 5% progress. Solusinya: tambahkan guard "sudah tercatat hari ini" — kalau tanggal belum berubah, skip upsert dan `loadStreak()`.

**2. `loadGrammarCounts()` tidak ada guard "sudah ada data"**

Setiap kali dipanggil (4× di `auth.js` saja), langsung fetch ke Supabase tanpa cek apakah `_gramTotalCount` sudah terisi. Padahal hasilnya statis — jumlah grammar pattern tidak berubah antar sesi. Solusi: tambah `if (_gramTotalCount !== null) { updateGrammarDashboard(); return; }` di awal fungsi.

**3. `updateCeritaDashboard()` fetch `cerita_sets` jika `_ceritaSetsCache` null**

Dipanggil dari banyak tempat (`_saveCeritaScore`, `_doCeritaReset`, `SIGNED_OUT`). Kalau `_ceritaSetsCache` belum terisi (sebelum user buka layer cerita), tiap panggilan fetch `count` ke Supabase. Tidak besar tapi mudah dihindari dengan cache sederhana seperti `_ceritaTotalCount` (persis pola `_gramTotalCount`).

**4. `speaking.js` mempatch `renderFCCard` via monkey-patch global**

`_patchRenderFCCard()` menyimpan referensi `renderFCCard` lama dan menggantinya di `window`. Ini rapuh — kalau `speaking.js` load sebelum `flashcard.js`, patch gagal dan fallback ke `DOMContentLoaded` yang sudah terlambat jika script `defer`. Solusi lebih bersih: panggil `_spkReset()` langsung dari dalam `renderFCCard()` di `flashcard.js` dengan guard `typeof _spkReset === "function"`.

**5. `_cqSaveResult()` di cerita — upsert ke DB tiap jawaban soal, tidak perlu**

Setiap soal dijawab langsung upsert ke `user_scores`. Padahal `_cqShowDone()` sudah ada dan lebih tepat untuk simpan skor final. Upsert per-soal ini artinya 1–3 network request per quiz yang bisa di-batch menjadi 1 di done screen.