-- ============================================================
-- UNIT 1 — Perkenalan (Perkenalan Diri)
-- Lesson 1 dari 4 | 20 soal | 3 vocab utama
-- Vocab utama: 你好 (nǐ hǎo), 我 (wǒ), 叫 (jiào)
-- ============================================================

-- ============================================================
-- STEP 1 — VOCAB INTRO
-- ============================================================

UPDATE adv_units
SET vocab_intro = $vi${
  "1": [
    {
      "hanzi": "你好",
      "pinyin": "nǐ hǎo",
      "meaning": "Halo / Selamat",
      "type": "Sapaan",
      "tone": "Nada 3 + Nada 3",
      "examples": [
        {
          "hanzi": "你好，我叫小明。",
          "pinyin": "Nǐ hǎo, wǒ jiào Xiǎomíng.",
          "meaning": "Halo, nama saya Xiaoming."
        }
      ],
      "tip": "Bayangkan dua ombak naik-turun: nǐ (turun-naik) + hǎo (turun-naik). Sapaan paling universal dalam bahasa Mandarin!"
    },
    {
      "hanzi": "我",
      "pinyin": "wǒ",
      "meaning": "Saya / Aku",
      "type": "Kata ganti orang",
      "tone": "Nada 3",
      "examples": [
        {
          "hanzi": "我是学生。",
          "pinyin": "Wǒ shì xuésheng.",
          "meaning": "Saya adalah pelajar."
        }
      ],
      "tip": "Ingat: 我 (wǒ) = Saya. Huruf ini punya 7 goresan, bayangkan saya memeluk diri sendiri."
    },
    {
      "hanzi": "叫",
      "pinyin": "jiào",
      "meaning": "Bernama / Dipanggil",
      "type": "Kata kerja",
      "tone": "Nada 4",
      "examples": [
        {
          "hanzi": "我叫李华。",
          "pinyin": "Wǒ jiào Lǐ Huá.",
          "meaning": "Nama saya Li Hua."
        }
      ],
      "tip": "叫 (jiào) turun tajam seperti nada tegas. Gunakan dalam kalimat 我叫... untuk memperkenalkan diri."
    }
  ]
}$vi$::jsonb
WHERE id = 1;


-- ============================================================
-- STEP 2 — INSERT 20 SOAL LESSON 1
-- ============================================================

INSERT INTO public.adv_lesson_questions
  (unit_id, lesson_order, question_order, type, data)
VALUES

-- ── SOAL 1 ── MC: hanzi → meaning (你好)
(1, 1, 1, 'mc', $j1${
  "question": { "hanzi": "你好", "pinyin": "nǐ hǎo" },
  "options": ["Halo / Selamat", "Terima kasih", "Maaf", "Selamat tinggal"],
  "answer": 0,
  "explanation": "你好 (nǐ hǎo) adalah sapaan paling umum dalam bahasa Mandarin, artinya Halo atau Selamat."
}$j1$),

-- ── SOAL 2 ── MC: hanzi → meaning (我)
(1, 1, 2, 'mc', $j2${
  "question": { "hanzi": "我", "pinyin": "wǒ" },
  "options": ["Kamu", "Dia", "Saya", "Kita"],
  "answer": 2,
  "explanation": "我 (wǒ) berarti Saya atau Aku, kata ganti orang pertama dalam bahasa Mandarin."
}$j2$),

-- ── SOAL 3 ── MC: meaning → hanzi (叫)
(1, 1, 3, 'mc', $j3${
  "mode": "meaning_to_hanzi",
  "question": { "meaning": "Pilih hanzi yang berarti bernama / dipanggil:" },
  "options": [
    { "hanzi": "好", "pinyin": "hǎo" },
    { "hanzi": "叫", "pinyin": "jiào" },
    { "hanzi": "是", "pinyin": "shì" },
    { "hanzi": "名", "pinyin": "míng" }
  ],
  "answer": 1,
  "explanation": "叫 (jiào) digunakan dalam kalimat perkenalan: 我叫... = Nama saya..."
}$j3$),

-- ── SOAL 4 ── MC: hanzi → meaning (名字)
(1, 1, 4, 'mc', $j4${
  "question": { "hanzi": "名字", "pinyin": "míngzi" },
  "options": ["Alamat", "Nama", "Umur", "Pekerjaan"],
  "answer": 1,
  "explanation": "名字 (míngzi) berarti nama. 你叫什么名字? = Siapa namamu?"
}$j4$),

-- ── SOAL 5 ── TF: 你好 = Selamat pagi? (SALAH)
(1, 1, 5, 'tf', $j5${
  "question": { "hanzi": "你好", "pinyin": "nǐ hǎo" },
  "statement": "Selamat pagi",
  "answer": false,
  "explanation": "你好 artinya Halo/Selamat (sapaan umum), bukan Selamat pagi. Selamat pagi = 早上好 (zǎoshang hǎo)."
}$j5$),

-- ── SOAL 6 ── TF: 我 = Saya? (BENAR)
(1, 1, 6, 'tf', $j6${
  "question": { "hanzi": "我", "pinyin": "wǒ" },
  "statement": "Saya / Aku",
  "answer": true,
  "explanation": "Benar! 我 (wǒ) memang berarti Saya atau Aku, kata ganti orang pertama."
}$j6$),

-- ── SOAL 7 ── TF: 我叫小明 = Nama saya Xiaoming? (BENAR)
(1, 1, 7, 'tf', $j7${
  "question": { "hanzi": "我叫小明", "pinyin": "Wǒ jiào Xiǎomíng" },
  "statement": "Nama saya Xiaoming",
  "answer": true,
  "explanation": "Benar! 我叫... digunakan untuk memperkenalkan nama diri. 叫 = bernama/dipanggil."
}$j7$),

-- ── SOAL 8 ── FILL: 你___，我叫小红。→ 好
(1, 1, 8, 'fill', $j8${
  "question": {
    "full_hanzi": "你好，我叫小红。",
    "full_pinyin": "Nǐ hǎo, wǒ jiào Xiǎohóng.",
    "full_meaning": "Halo, nama saya Xiaohong."
  },
  "before": "你",
  "after": "，我叫小红。",
  "options": [
    { "hanzi": "好", "meaning": "baik" },
    { "hanzi": "名", "meaning": "nama" },
    { "hanzi": "是", "meaning": "adalah" },
    { "hanzi": "叫", "meaning": "bernama" }
  ],
  "answer": 0,
  "explanation": "你好 adalah satu kesatuan sapaan: kamu (你) + baik (好) = Halo!"
}$j8$),

-- ── SOAL 9 ── FILL: 我___小李。→ 叫
(1, 1, 9, 'fill', $j9${
  "question": {
    "full_hanzi": "我叫小李。",
    "full_pinyin": "Wǒ jiào Xiǎo Lǐ.",
    "full_meaning": "Nama saya Xiao Li."
  },
  "before": "我",
  "after": "小李。",
  "options": [
    { "hanzi": "好", "meaning": "baik" },
    { "hanzi": "你", "meaning": "kamu" },
    { "hanzi": "叫", "meaning": "bernama" },
    { "hanzi": "是", "meaning": "adalah" }
  ],
  "answer": 2,
  "explanation": "Pola perkenalan: 我叫 + nama. 叫 (jiào) = bernama/dipanggil."
}$j9$),

-- ── SOAL 10 ── FILL: ___好！→ 你
(1, 1, 10, 'fill', $j10${
  "question": {
    "full_hanzi": "你好！",
    "full_pinyin": "Nǐ hǎo!",
    "full_meaning": "Halo!"
  },
  "before": "",
  "after": "好！",
  "options": [
    { "hanzi": "我", "meaning": "saya" },
    { "hanzi": "你", "meaning": "kamu" },
    { "hanzi": "他", "meaning": "dia (laki)" },
    { "hanzi": "名", "meaning": "nama" }
  ],
  "answer": 1,
  "explanation": "你好 = Halo. 你 (nǐ) = kamu, disapa dengan 好 (hǎo) = baik."
}$j10$),

-- ── SOAL 11 ── ARRANGE: susun hanzi (Halo, nama saya Xiao Ming.)
(1, 1, 11, 'arrange', $j11${
  "question": { "target_meaning": "Susun menjadi: Halo, nama saya Xiao Ming." },
  "words": [
    { "hanzi": "你好", "pinyin": "nǐ hǎo", "meaning": "halo" },
    { "hanzi": "我", "pinyin": "wǒ", "meaning": "saya" },
    { "hanzi": "叫", "pinyin": "jiào", "meaning": "bernama" },
    { "hanzi": "小明", "pinyin": "Xiǎomíng", "meaning": "Xiaoming" }
  ],
  "answer": ["你好", "我", "叫", "小明"],
  "explanation": "Urutan benar: 你好，我叫小明。— Halo, nama saya Xiaoming."
}$j11$),

-- ── SOAL 12 ── ARRANGE: susun hanzi (Nama saya Li Hua.)
(1, 1, 12, 'arrange', $j12${
  "question": { "target_meaning": "Susun menjadi: Nama saya Li Hua." },
  "words": [
    { "hanzi": "我", "pinyin": "wǒ", "meaning": "saya" },
    { "hanzi": "叫", "pinyin": "jiào", "meaning": "bernama" },
    { "hanzi": "李华", "pinyin": "Lǐ Huá", "meaning": "Li Hua" }
  ],
  "answer": ["我", "叫", "李华"],
  "explanation": "Pola dasar perkenalan: 我叫 + nama. Sederhana dan langsung dipakai!"
}$j12$),

-- ── SOAL 13 ── ARRANGE: arrange_meaning (susun terjemahan)
(1, 1, 13, 'arrange', $j13${
  "mode": "arrange_meaning",
  "question": {
    "hanzi": "你好，我叫小红。",
    "pinyin": "Nǐ hǎo, wǒ jiào Xiǎohóng."
  },
  "words": [
    { "hanzi": "你好", "pinyin": "nǐ hǎo", "meaning": "halo" },
    { "hanzi": "我", "pinyin": "wǒ", "meaning": "saya" },
    { "hanzi": "叫", "pinyin": "jiào", "meaning": "bernama" },
    { "hanzi": "小红", "pinyin": "Xiǎohóng", "meaning": "Xiaohong" }
  ],
  "answer": ["halo", "saya", "bernama", "Xiaohong"],
  "explanation": "Kalimat ini berarti: Halo, nama saya Xiaohong."
}$j13$),

-- ── SOAL 14 ── ARRANGE: susun hanzi (Siapa namamu?)
(1, 1, 14, 'arrange', $j14${
  "question": { "target_meaning": "Susun menjadi: Siapa namamu?" },
  "words": [
    { "hanzi": "你", "pinyin": "nǐ", "meaning": "kamu" },
    { "hanzi": "叫", "pinyin": "jiào", "meaning": "bernama" },
    { "hanzi": "什么", "pinyin": "shénme", "meaning": "apa" },
    { "hanzi": "名字", "pinyin": "míngzi", "meaning": "nama" }
  ],
  "answer": ["你", "叫", "什么", "名字"],
  "explanation": "你叫什么名字？= Siapa namamu? — Kalimat tanya perkenalan."
}$j14$),

-- ── SOAL 15 ── MATCH: 4 vocab inti perkenalan
(1, 1, 15, 'match', $j15${
  "instruction": "Pasangkan hanzi dengan artinya!",
  "pairs": [
    { "hanzi": "你好", "pinyin": "nǐ hǎo", "meaning": "Halo" },
    { "hanzi": "我", "pinyin": "wǒ", "meaning": "Saya" },
    { "hanzi": "叫", "pinyin": "jiào", "meaning": "Bernama" },
    { "hanzi": "名字", "pinyin": "míngzi", "meaning": "Nama" }
  ],
  "explanation": "Empat kosakata dasar perkenalan diri dalam bahasa Mandarin."
}$j15$),

-- ── SOAL 16 ── MATCH: 4 vocab pendukung
(1, 1, 16, 'match', $j16${
  "instruction": "Pasangkan hanzi dengan artinya!",
  "pairs": [
    { "hanzi": "你", "pinyin": "nǐ", "meaning": "Kamu" },
    { "hanzi": "好", "pinyin": "hǎo", "meaning": "Baik" },
    { "hanzi": "什么", "pinyin": "shénme", "meaning": "Apa" },
    { "hanzi": "是", "pinyin": "shì", "meaning": "Adalah" }
  ],
  "explanation": "Kata-kata pendukung percakapan perkenalan."
}$j16$),

-- ── SOAL 17 ── DICTATION: dengar → pilih 你好
(1, 1, 17, 'dictation', $j17${
  "question": { "hanzi": "你好" },
  "options": [
    { "hanzi": "你好", "pinyin": "nǐ hǎo" },
    { "hanzi": "你名", "pinyin": "nǐ míng" },
    { "hanzi": "好你", "pinyin": "hǎo nǐ" },
    { "hanzi": "你叫", "pinyin": "nǐ jiào" }
  ],
  "answer": 0,
  "explanation": "Audio membunyikan 你好 (nǐ hǎo) = Halo. Perhatikan urutan: 你 dulu, baru 好."
}$j17$),

-- ── SOAL 18 ── DICTATION: dengar → pilih 我叫
(1, 1, 18, 'dictation', $j18${
  "question": { "hanzi": "我叫" },
  "options": [
    { "hanzi": "你叫", "pinyin": "nǐ jiào" },
    { "hanzi": "叫我", "pinyin": "jiào wǒ" },
    { "hanzi": "我好", "pinyin": "wǒ hǎo" },
    { "hanzi": "我叫", "pinyin": "wǒ jiào" }
  ],
  "answer": 3,
  "explanation": "Audio membunyikan 我叫 (wǒ jiào) = Nama saya... / Saya bernama..."
}$j18$),

-- ── SOAL 19 ── SPEAKING: ucapkan 你好
(1, 1, 19, 'speaking', $j19${
  "question": {
    "hanzi": "你好",
    "pinyin": "nǐ hǎo",
    "meaning": "Halo / Selamat"
  },
  "pass_threshold": 55,
  "explanation": "Ucapkan dengan nada 3 + nada 3. Dalam percakapan nyata, 你 kadang berubah jadi nada 2 sebelum nada 3 lain."
}$j19$),

-- ── SOAL 20 ── SPEAKING: ucapkan 我叫小明
(1, 1, 20, 'speaking', $j20${
  "question": {
    "hanzi": "我叫小明",
    "pinyin": "Wǒ jiào Xiǎomíng",
    "meaning": "Nama saya Xiaoming"
  },
  "pass_threshold": 55,
  "explanation": "Ucapkan dengan percaya diri! wǒ (nada 3) - jiào (nada 4) - Xiǎomíng (nada 3 + nada 2)."
}$j20$);