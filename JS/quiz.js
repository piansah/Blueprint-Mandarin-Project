/* ============================================================
   QUIZ.JS — Quiz Engine (load, build, render, submit, retry)
   ============================================================ */

let currentQuizData = null;
let currentQuizKey  = null;
let allQ            = [];
let answered        = {};
let totalCorrect    = 0;
let totalAnswered   = 0;
let activeQuizTab   = "all";

const _quizCache = {};

/* ── Helper: Warna Pinyin ── */
function colorPinyin(text) {
    // Warna pinyin dengan gradasi warna untuk nada
    const tones = {
        'ā': '#FF5252', 'á': '#FF8A52', 'ǎ': '#FFD152', 'à': '#52FF52',
        'ē': '#FF5252', 'é': '#FF8A52', 'ě': '#FFD152', 'è': '#52FF52',
        'ī': '#FF5252', 'í': '#FF8A52', 'ǐ': '#FFD152', 'ì': '#52FF52',
        'ō': '#FF5252', 'ó': '#FF8A52', 'ǒ': '#FFD152', 'ò': '#52FF52',
        'ū': '#FF5252', 'ú': '#FF8A52', 'ǔ': '#FFD152', 'ù': '#52FF52',
        'ǖ': '#FF5252', 'ǘ': '#FF8A52', 'ǚ': '#FFD152', 'ǜ': '#52FF52'
    };
    
    let result = '';
    for (let i = 0; i < text.length; i++) {
        const char = text[i];
        if (tones[char]) {
            result += `<span style="color: ${tones[char]}">${char}</span>`;
        } else {
            result += char;
        }
    }
    return result;
}

/* ── Helper: Warna Opsi Pinyin ── */
function colorOptionsIfNeeded(options, isPinyinOption) {
    if (!isPinyinOption) return options;
    return options.map(opt => colorPinyin(opt));
}

/* ── Load Quiz from Supabase ── */
async function loadQuizFromDB(key) {
    if (_quizCache[key]) return _quizCache[key];

    const [metaRes, questRes] = await Promise.all([
        supa.from("quiz_sets").select("title, sub").eq("key", key).single(),
        supa.from("quiz_questions")
            .select("section, sort_order, question, options, answer_index, type")
            .eq("quiz_key", key)
            .order("section")
            .order("sort_order"),
    ]);

    if (metaRes.error) throw new Error("Gagal load quiz meta " + key + ": " + metaRes.error.message);
    if (questRes.error) throw new Error("Gagal load quiz soal " + key + ": " + questRes.error.message);

    const result = { title: metaRes.data.title, sub: metaRes.data.sub, A: [], B: [], C: [], D: [] };
    for (const row of questRes.data) {
        result[row.section].push({ 
            q: row.question, 
            opts: row.options, 
            ans: row.answer_index,
            type: row.type || 1 // Default tipe 1 jika tidak ada
        });
    }
    _quizCache[key] = result;
    return result;
}

/* ── Start Quiz ── */
async function startQuiz(key) {
    currentQuizKey = key;
    closeLayer("layer-quiz", true);
    showScreen("quiz-screen");

    document.getElementById("quiz-title").textContent = "Memuat soal...";
    document.getElementById("quiz-sub").textContent = "";
    window.scrollTo(0, 0);

    try {
        currentQuizData = await loadQuizFromDB(key);
    } catch (err) {
        alert("Gagal memuat soal. Periksa koneksi internet kamu.\n\n" + err.message);
        backToDash();
        return;
    }

    document.getElementById("quiz-title").textContent = currentQuizData.title;
    document.getElementById("quiz-sub").textContent = currentQuizData.sub;
    document.getElementById("r-title").textContent = "Hasil " + currentQuizData.title.split("—")[0].trim();

    const saved = lsGet(LS_QUIZ_STATE);
    if (saved[key] && saved[key].allQ && saved[key].allQ.length === 100) {
        allQ = saved[key].allQ;
        answered = saved[key].answered || {};
        totalCorrect = Object.values(answered).filter((v) => v === true).length;
        totalAnswered = Object.keys(answered).length;
        renderQuiz();
    } else {
        buildQuiz();
        renderQuiz();
    }
    updateLive();
}

/* ── Filter Quiz Tab ── */
function filterQuizTab(tab, doScroll) {
    activeQuizTab = tab;
    ["all", 0, 1, 2, 3].forEach((t) => {
        const el = document.getElementById("qtab-" + t);
        if (el) el.classList.toggle("active", t === tab);
    });
    const sections = document.querySelectorAll("#quiz-main .section");
    const labels = ["1", "2", "3", "4"];
    sections.forEach((sec, idx) => {
        const visible = tab === "all" || tab === idx;
        sec.style.display = visible ? "" : "none";
        if (visible) {
            const secNum = sec.querySelector(".sec-num");
            if (secNum) secNum.textContent = labels[idx];
            const secCnt = sec.querySelector(".sec-cnt");
            if (secCnt) secCnt.textContent = tab === "all" ? `${idx * 25 + 1}–${idx * 25 + 25}` : `1–25`;
            sec.querySelectorAll(".q-card").forEach((card, ci) => {
                const qNum = card.querySelector(".q-num");
                if (qNum) qNum.textContent = tab === "all" ? idx * 25 + ci + 1 : ci + 1;
            });
        }
    });
    if (doScroll) window.scrollTo({ top: 0, behavior: "smooth" });
}

/* ── Build Quiz ── */
function buildQuiz() {
    allQ = [];
    let gi = 0;
    const secs = [
        { label: "1", title: "Hanzi → Arti Indonesia", sub: "Hanzi → pilih arti Indonesia", raw: currentQuizData.A, type: 1 },
        { label: "2", title: "Pinyin → Arti Indonesia", sub: "Pinyin berwarna → pilih arti", raw: currentQuizData.B, type: 2 },
        { label: "3", title: "Hanzi → Pilih Pinyin", sub: "Hanzi → pilih Pinyin yang tepat", raw: currentQuizData.C, type: 3 },
        { label: "4", title: "Lengkapi Kalimat", sub: "Lengkapi kalimat rumpang", raw: currentQuizData.D, type: 4 },
    ];
    
    secs.forEach((sec, si) => {
        shuffle(sec.raw).forEach((q) => {
            const idx = [0, 1, 2, 3].slice(0, q.opts.length);
            const si2 = shuffle(idx);
            allQ.push({ 
                si, 
                label: sec.label, 
                title: sec.title, 
                sub: sec.sub, 
                q: q.q, 
                opts: si2.map((i) => q.opts[i]), 
                ans: si2.indexOf(q.ans), 
                gi: gi++,
                type: q.type || sec.type
            });
        });
    });
    answered = {};
    totalCorrect = 0;
    totalAnswered = 0;
    activeQuizTab = "all";
}

/* ── Render Question Text ── */
function renderQuestionText(q) {
    switch(q.type) {
        case 1: // Hanzi → Arti (tanpa warna)
            return q.q;
        case 2: // Pinyin → Arti (pinyin berwarna)
            return colorPinyin(q.q);
        case 3: // Hanzi → Pilih Pinyin (tanpa warna untuk soal)
            return q.q;
        case 4: // Lengkapi kalimat
            return q.q;
        default:
            return q.q;
    }
}

/* ── Render Option Text ── */
function renderOptionText(option, type) {
    // Tipe 3: opsi pinyin harus berwarna
    if (type === 3) {
        return colorPinyin(option);
    }
    return option;
}

/* ── Render Quiz ── */
function renderQuiz() {
    const main = document.getElementById("quiz-main");
    main.innerHTML = "";
    ["1", "2", "3", "4"].forEach((lbl, si) => {
        const sq = allQ.filter((q) => q.si === si);
        if (!sq.length) return;
        const secDiv = document.createElement("div");
        secDiv.className = "section";
        const start = si * 25 + 1, end = si * 25 + 25;
        secDiv.innerHTML = `<div class="sec-hd"><div class="sec-num">${lbl}</div><div><div class="sec-title-txt">${sq[0].title}</div><div class="sec-sub-txt">${sq[0].sub}</div></div><div class="sec-cnt">Soal ${start}–${end}</div></div>`;
        
        sq.forEach((q, li) => {
            const card = document.createElement("div");
            card.className = "q-card";
            card.id = `card-${q.gi}`;
            
            const questionText = renderQuestionText(q);
            const opts = q.opts.map((o, i) => {
                const labs = ["A", "B", "C", "D"];
                const optionText = renderOptionText(o, q.type);
                return `<button class="opt" id="opt-${q.gi}-${i}" onclick="selectAns(${q.gi},${i},${q.ans})" data-c="${i === q.ans}"><span class="opt-lbl">${labs[i]}</span><span>${optionText}</span></button>`;
            }).join("");
            
            card.innerHTML = `<div class="q-top"><span class="q-num">${si * 25 + li + 1}</span><div class="q-text">${questionText}</div></div><div class="options">${opts}</div><div class="fb" id="fb-${q.gi}"></div>`;
            secDiv.appendChild(card);
        });
        main.appendChild(secDiv);
    });
    
    // Render ulang jawaban yang sudah ada
    Object.keys(answered).forEach((gi) => {
        gi = parseInt(gi);
        const q = allQ[gi];
        if (!q) return;
        const card = document.getElementById("card-" + gi);
        if (!card) return;
        card.classList.add(answered[gi] ? "answered-correct" : "answered-wrong");
        
        for (let i = 0; i < q.opts.length; i++) {
            const b = document.getElementById(`opt-${gi}-${i}`);
            if (b) {
                b.disabled = true;
                if (i === q.ans) {
                    b.classList.add(answered[gi] ? "correct" : "show-correct");
                } else if (i === q.selectedIdx && !answered[gi]) {
                    b.classList.add("wrong");
                }
            }
        }
        
        const fb = document.getElementById("fb-" + gi);
        if (fb) {
            fb.className = "fb " + (answered[gi] ? "correct" : "wrong");
            fb.textContent = answered[gi] ? "✓ Benar!" : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][q.ans]}`;
        }
    });
    filterQuizTab(activeQuizTab);
}

/* ── Select Answer ── */
function selectAns(gi, sel, cor) {
    if (answered[gi] !== undefined) return;
    
    answered[gi] = sel === cor;
    allQ[gi].selectedIdx = sel;
    
    if (answered[gi]) totalCorrect++;
    totalAnswered++;
    
    // Disable semua tombol opsi
    for (let i = 0; i < allQ[gi].opts.length; i++) {
        const b = document.getElementById(`opt-${gi}-${i}`);
        if (b) b.disabled = true;
    }
    
    // Tandai jawaban yang dipilih
    const sb = document.getElementById(`opt-${gi}-${sel}`);
    if (sb) sb.classList.add(answered[gi] ? "correct" : "wrong");
    
    // Tampilkan jawaban benar jika salah
    if (!answered[gi]) {
        const cb = document.getElementById(`opt-${gi}-${cor}`);
        if (cb) cb.classList.add("show-correct");
    }
    
    const card = document.getElementById(`card-${gi}`);
    if (card) card.classList.add(answered[gi] ? "answered-correct" : "answered-wrong");
    
    const fb = document.getElementById(`fb-${gi}`);
    if (fb) {
        fb.className = "fb " + (answered[gi] ? "correct" : "wrong");
        fb.textContent = answered[gi] ? "✓ Benar!" : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][cor]}`;
    }
    
    updateLive();
    
    const saved = lsGet(LS_QUIZ_STATE);
    saved[currentQuizKey] = { allQ, answered };
    lsSet(LS_QUIZ_STATE, saved);
}

/* ── Update Live Score ── */
function updateLive() {
    document.getElementById("live-score").textContent = totalCorrect;
    document.getElementById("ans-count").textContent = totalAnswered;
    document.getElementById("sticky-txt").textContent = `${totalAnswered} / 100 dijawab`;
    document.getElementById("prog").style.width = (totalAnswered / 100) * 100 + "%";
}

/* ── Submit Quiz ── */
function submitQuiz() {
    const skip = 100 - totalAnswered;
    const warn = document.getElementById("warn-box");
    if (skip > 0) {
        warn.textContent = `⚠️ ${skip} soal belum dijawab — dihitung salah.`;
        warn.classList.add("show");
    }
    
    const pct = Math.round((totalCorrect / 100) * 100);
    const rs = document.getElementById("r-score");
    rs.textContent = `${totalCorrect} / 100`;
    rs.style.color = pct >= 80 ? "#4ade80" : pct >= 60 ? "var(--gold)" : "#f87171";
    
    document.getElementById("r-correct").textContent = totalCorrect;
    document.getElementById("r-wrong").textContent = 100 - totalCorrect - skip;
    document.getElementById("r-skip").textContent = skip;
    document.getElementById("r-pct").textContent = pct + "%";
    
    let grade, msg;
    if (pct >= 90) {
        grade = `⭐ Luar Biasa! ${currentQuizData.title.split("—")[0].trim()} dikuasai!`;
        msg = "Penguasaan hari ini sangat baik. Gas lanjut!";
    } else if (pct >= 80) {
        grade = "✅ Bagus! Fondasi kuat.";
        msg = "Hampir sempurna! Review soal yang salah, lalu lanjut.";
    } else if (pct >= 70) {
        grade = "📘 Cukup Baik — Perlu Sedikit Review";
        msg = "Sudah cukup! Review Pleco dulu lalu coba lagi. Target 80%+.";
    } else if (pct >= 60) {
        grade = "⚠️ Perlu Review Lebih Banyak";
        msg = "Review modul dan Pleco 15 menit dulu. Coba lagi!";
    } else {
        grade = "🔄 Review Dulu Sebelum Lanjut";
        msg = "Kembali ke modul, review Pleco, lalu coba lagi. Pelan-pelan pasti bisa!";
    }
    
    document.getElementById("r-grade").textContent = grade;
    document.getElementById("r-msg").textContent = msg;
    
    const panel = document.getElementById("result-panel");
    panel.classList.add("show");
    panel.scrollIntoView({ behavior: "smooth", block: "center" });
    
    document.getElementById("prog").style.width = "100%";
    
    if (currentQuizKey) saveScore(currentQuizKey, totalCorrect);
    
    const badge = document.getElementById("qs-" + currentQuizKey);
    if (badge) {
        badge.textContent = totalCorrect + "/100";
        badge.className = "status " + (totalCorrect >= 80 ? "done" : "new");
    }
}

/* ── Confirm Retry ── */
function confirmRetryQuiz() {
    document.getElementById("retry-confirm-desc").textContent = "Soal akan diacak ulang dan skor quiz ini akan direset.";
    document.getElementById("retry-confirm-btn").onclick = () => {
        closeRetryConfirm();
        retryQuiz();
    };
    document.getElementById("retry-confirm-modal").classList.add("active");
}

function closeRetryConfirm() {
    document.getElementById("retry-confirm-modal").classList.remove("active");
}

/* ── Retry Quiz ── */
function retryQuiz() {
    document.getElementById("result-panel").classList.remove("show");
    document.getElementById("warn-box").classList.remove("show");
    
    if (currentQuizKey) {
        delete quizScores[currentQuizKey];
        deleteScore("quiz", currentQuizKey);
        const savedState = lsGet(LS_QUIZ_STATE);
        delete savedState[currentQuizKey];
        lsSet(LS_QUIZ_STATE, savedState);
        
        const badge = document.getElementById("qs-" + currentQuizKey);
        if (badge) {
            badge.textContent = "Belum";
            badge.className = "status new";
        }
        
        updateDailyProgress();
        void renderActList();
    }
    
    buildQuiz();
    renderQuiz();
    updateLive();
    window.scrollTo(0, 0);
}

function closeQuiz() {
    backToLayer("layer-quiz");
}

/* ── Render Quiz List (layer) ── */
async function renderQuizList() {
    const grid = document.getElementById("quiz-list-grid");
    if (!grid) return;
    
    if (!_quizSetsCache) {
        grid.innerHTML = '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
        const { data, error } = await supa.from("quiz_sets").select("key, title, sub, badge, hsk_level").order("sort_order", { ascending: true });
        if (error || !data) {
            grid.innerHTML = '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat — cek koneksi</div>';
            return;
        }
        _quizSetsCache = data;
    }
    
    grid.innerHTML = _quizSetsCache.map((s) => {
        const hsk = `hsk${s.hsk_level}`;
        const scoreVal = quizScores[s.key];
        const statusTxt = scoreVal !== undefined ? `${scoreVal}/100` : "Belum";
        const statusCls = scoreVal !== undefined ? (scoreVal >= 80 ? "done" : "new") : "new";
        return `<div class="item-card" data-hsk="${hsk}" onclick="startQuiz('${s.key}')">
            <div class="item-card-top"><span class="day-badge">${s.badge}</span><span class="status ${statusCls}" id="qs-${s.key}">${statusTxt}</span></div>
            <div class="item-title">${s.title}</div><div class="item-desc">${s.sub}</div>
            <div class="item-meta"><span class="item-date">100 soal · 4 bagian</span><button class="btn-open" onclick="event.stopPropagation();startQuiz('${s.key}')">Mulai →</button></div>
        </div>`;
    }).join("");
    
    const activePill = document.querySelector("#hsk-filter-quiz .hsk-pill.active");
    if (activePill) {
        const level = activePill.textContent.trim().toLowerCase().replace(/\s+/g, "");
        filterHSK("quiz", level === "semua" ? "all" : level, activePill);
    }
}