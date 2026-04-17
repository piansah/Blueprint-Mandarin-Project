# PROMPT AI — KURIKULUM MANDARIN "Mandarin Journey"

## PEDAGOGI 4 PELAJARAN DENGAN TIPE SOAL

### Prinsip Dasar

1. **Scaffolding** — Beban kognitif bertahap. Pemula tidak langsung diberi semua tipe soal.
2. **3 soal pertama setiap pelajaran** = pengenalan 3 kosakata baru (1 soal per kata).
3. **Kumulatif** — Soal selanjutnya menggabungkan kosakata baru + semua kosakata sebelumnya.
4. **Tidak semua tipe masuk di awal** — Minimal 5 tipe, bertambah setiap pelajaran.

---

### ATURAN JUMLAH SOAL

| Pelajaran | Jumlah Soal |
|-----------|-------------|
| Pelajaran 1 | 15 soal |
| Pelajaran 2 | 15 soal |
| Pelajaran 3 | 20 soal |
| Pelajaran 4 | 20 soal |

**Total 1 unit = 70 soal**

---

### DISTRIBUSI TIPE & JUMLAH PER PELAJARAN

#### Pelajaran 1 (15 soal) — 7 tipe

| Tipe | Jumlah |
|------|--------|
| mc (hanzi→arti) | 2 |
| mc (arti→hanzi) | 2 |
| dictation | 2 |
| fill | 2 |
| arrange (default) | 3 |
| speaking | 1 |
| tf | 1 |
| **Total** | **15** |

#### Pelajaran 2 (15 soal) — 8 tipe

| Tipe | Jumlah |
|------|--------|
| mc (hanzi→arti) | 2 |
| mc (arti→hanzi) | 2 |
| dictation | 2 |
| fill | 2 |
| arrange (default) | 2 |
| match | 2 |
| speaking | 1 |
| tf | 1 |
| **Total** | **15** |

#### Pelajaran 3 (20 soal) — 9 tipe

| Tipe | Jumlah |
|------|--------|
| mc (hanzi→arti) | 2 |
| mc (arti→hanzi) | 2 |
| dictation | 3 |
| fill | 3 |
| arrange (default) | 2 |
| match | 2 |
| speaking | 2 |
| arrange_meaning | 2 |
| tf | 2 |
| **Total** | **20** |

#### Pelajaran 4 (20 soal) — 9 tipe

| Tipe | Jumlah |
|------|--------|
| mc (hanzi→arti) | 2 |
| mc (arti→hanzi) | 2 |
| dictation | 3 |
| fill | 3 |
| arrange (default) | 2 |
| match | 2 |
| speaking | 2 |
| arrange_meaning | 2 |
| tf | 2 |
| **Total** | **20** |

---

### ATURAN WAJIB

1. **3 soal pertama** = pengenalan 3 kosakata baru (1 soal per kata). Untuk Pelajaran 1 Unit 1 yang punya 4 kata, maka 4 soal pertama.
2. **Soal ke-4 sampai selesai** = kumulatif (mengulang semua kosakata sebelumnya + kosakata baru).
3. **Antar unit kumulatif** — Unit 2 wajib mengulang kosakata Unit 1, dst.
4. **match** tidak boleh di P1.
5. **arrange_meaning** tidak boleh di P1 & P2.
6. **speaking** di P1 hanya 1 soal.
7. **tf** mulai P1 tapi hanya 1 soal.

---

### DAFTAR 9 TIPE SOAL & PENJELASAN

| No | Tipe | Penjelasan | Mode |
|----|------|------------|------|
| 1 | mc (hanzi→arti) | Lihat hanzi, pilih arti yang benar | default |
| 2 | mc (arti→hanzi) | Lihat arti, pilih hanzi yang benar | meaning_to_hanzi |
| 3 | dictation | Dengar audio, pilih hanzi yang benar | - |
| 4 | fill | Isi kata yang hilang dalam kalimat | - |
| 5 | arrange (default) | Susun kata acak menjadi kalimat yang benar | default |
| 6 | arrange_meaning | Susun kata terjemahan dari hanzi yang diberikan | arrange_meaning |
| 7 | match | Cocokkan hanzi dengan artinya (pairs) | - |
| 8 | speaking | Ucapkan kalimat/hanzi yang ditampilkan | - |
| 9 | tf | Tentukan apakah pernyataan benar atau salah | - |

---

### FORMAT JSON SETIAP TIPE

**1. mc (hanzi→arti)**
```json
{
  "type": "mc",
  "mode": "default",
  "question": {"hanzi": "你", "pinyin": "nǐ", "meaning": "kamu"},
  "options": ["saya", "kamu", "baik", "bernama"],
  "answer": 1
}


INSERT INTO adv_lesson_questions (unit_id, lesson_order, question_order, type, data) VALUES
(1, 1, 1, 'mc', '{"mode":"default","question":{"hanzi":"你","pinyin":"nǐ","meaning":"kamu"},"options":["saya","kamu","baik","bernama"],"answer":1}'),
(1, 1, 2, 'mc', '{"mode":"meaning_to_hanzi","question":{"meaning":"saya"},"options":[{"hanzi":"你","pinyin":"nǐ","meaning":"kamu"},{"hanzi":"我","pinyin":"wǒ","meaning":"saya"}],"answer":1}');