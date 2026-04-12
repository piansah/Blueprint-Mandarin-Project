Vanilla JS aman banget untuk ini! Tidak perlu framework.

Ini prompt untuk sesi baru:

---

**CONTEXT — Mandarin Journey Adventure Feature**

Saya sedang membangun fitur **Petualangan** (adventure map) untuk web app belajar Mandarin bernama **Mandarin Journey** (mandarin-journey.vercel.app). Web ini menggunakan **Vanilla JS** dan **Supabase** sebagai database.

**Yang sudah selesai:**
- Schema `Adventure` di Supabase dengan 5 tabel: `chapters`, `tasks`, `questions`, `progress`, `sessions`
- RLS + grant anon/authenticated sudah diset
- Data Task 1 (beginner) sudah diinsert: 1 chapter, 1 task, 20 soal (6 tipe: multiple_choice, match_pair, listen_pick, fill_blank, arrange, type_answer)
- UI mockup sudah ada: map bergaya Duolingo dengan node bulat zig-zag, state: done/active/locked
- Web sudah punya `base.css` dengan design system sendiri (dark theme, warna utama kuning emas + ungu gelap)
- TTS sudah tersedia di project

**Struktur `question_data` JSONB per tipe:**
```js
multiple_choice: { question, options[], correct }
match_pair:      { instruction, pairs[{left, right}] }
listen_pick:     { instruction, audio_text, options[], correct }
fill_blank:      { instruction, sentence_parts[], blank_position, answer, options[], translation }
arrange:         { instruction, words[], correct_order[], translation }
type_answer:     { instruction, hanzi, accept[] }
```

**Sistem bintang:** 1–5 bintang, <40%=1★, 40-59%=2★, 60-79%=3★, 80-99%=4★, 100%=5★. XP: 10/40/60/80/100.

**Yang perlu dibangun selanjutnya:**
1. Halaman map petualangan (`adventure.html` / section di `index.html`) — node bulat zig-zag, fetch dari `Adventure.chapters` + `Adventure.tasks` + `Adventure.progress`
2. Engine soal (`adventure-quiz.html`) — render 20 soal satu per satu, handle 6 tipe soal, progress bar, animasi benar/salah, layar hasil dengan bintang
3. Simpan hasil ke `Adventure.progress` (upsert best score) dan `Adventure.sessions`

**Prioritas sekarang:** Mulai dari halaman map dulu, lalu engine soal.

---

Tinggal paste prompt ini di sesi baru, langsung lanjut tanpa perlu jelaskan dari awal lagi! 🚀![alt text](image.png)