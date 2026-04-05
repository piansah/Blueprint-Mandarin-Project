Oke, ini prompt lengkap yang bisa kamu paste di sesi baru:

---

**CONTEXT — Mandarin Journey PWA Push Notification**

Saya sedang membangun fitur push notification untuk PWA bernama Mandarin Journey (mandarin-journey.vercel.app). Stack: Vanilla JS + Supabase + Vercel (static).

**Yang sudah selesai:**
- Tabel `push_subscriptions` dan `notification_settings` sudah dibuat di Supabase (RLS ON)
- VAPID keys sudah digenerate dan disimpan sebagai Supabase Secrets:
  - `VAPID_PUBLIC_KEY` = BNEpDvclgVKmB-tXWDxfBS4WsGPTOTON7ucbJTP0i0B9yC84yZ0gOMY7KLwYZgI0_zeuZDGrxcfKCzFtopOdluI
  - `VAPID_PRIVATE_KEY` = (sudah disimpan di Supabase Secrets, tidak perlu ditulis ulang)
  - `VAPID_SUBJECT` = mailto:al.alpian17@gmail.com

**Skema tabel yang relevan:**
```sql
-- push_subscriptions
id, user_id, endpoint, p256dh, auth, timezone, created_at, updated_at

-- notification_settings  
user_id, srs_enabled, streak_enabled, daily_enabled, weekly_enabled,
srs_hour, streak_hour, daily_hour, weekly_hour

-- user_card_progress
user_id, card_id, last_reviewed (date), next_review (date)

-- user_scores
user_id, type, key, score, updated_at (timestamptz)
```

**4 jenis notifikasi yang mau diimplementasi:**
1. ⏰ SRS due reminder — jam `srs_hour` lokal user
2. 🔥 Streak reminder — jam `streak_hour` lokal user
3. 📅 Pengingat belajar harian — jam `daily_hour` lokal user
4. 📊 Weekly summary — Senin jam `weekly_hour` lokal user

Semua notif **mengikuti timezone masing-masing user** (disimpan di `push_subscriptions.timezone`).

**Yang perlu dibuat sekarang (lanjutan):**

1. **Supabase Edge Function** (`send-push-notifications`) — cron job jalan tiap jam, kirim notif ke user yang due di jam itu sesuai timezone mereka. Gunakan library `web-push` via npm.

2. **Frontend** (`notifications.js`) — file baru berisi:
   - `requestNotifPermission()` — minta izin + subscribe + simpan ke Supabase
   - `saveNotifSettings()` — simpan preferensi jam & toggle ke `notification_settings`
   - `loadNotifSettings()` — load settings user dari DB

3. **Update `service-worker.js`** — tambahkan:
   - Handler `push` event — tampilkan notif
   - Handler `notificationclick` — buka app saat notif diklik

4. **UI settings notifikasi** — panel sederhana di dalam auth modal atau screen tersendiri, user bisa toggle on/off dan set jam per tipe notif.

**Catatan penting:**
- App menggunakan `supa` (Supabase client) yang sudah diinisialisasi di `config.js`
- Auth via `currentUser` dari `auth.js`
- Toast notification pakai `showToast(msg, type)` dari `utils.js`
- Styling ikuti CSS variables yang sudah ada: `--bg`, `--sur`, `--bdr`, `--txt`, `--dim`, `--gold`
- Bahasa Indonesia untuk semua UI text

Tolong buatkan semua file/kode di atas secara lengkap dan siap pakai.

---
