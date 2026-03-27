/* ============================================================
   KALIMAT.JS — Latihan Kalimat Engine
   ============================================================ */

let currentKalData = null;
let currentKalKey = null;
let kalQ = [];
let kalAnswered = {};
let kalCorrect = 0;
let kalAnsweredN = 0;
let activeFilter = "all";
let activeKalTab = "all";

const _kalCache = {};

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

/* ── Load Kalimat from Supabase ── */
async function loadKalimatFromDB(key) {
    if (_kalCache[key]) return _kalCache[key];

    const [metaRes, secRes, questRes] = await Promise.all([
        supa.from("kalimat_sets").select("title, sub").eq("key", key).single(),
        supa
            .from("kalimat_sections")
            .select("section_index, badge, title, filter")
            .eq("kal_key", key)
            .order("section_index"),
        supa
            .from("kalimat_questions")
            .select(
                "section_index, sort_order, question, question_type, options, answer_index, type"
            )
            .eq("kal_key", key)
            .order("section_index")
            .order("sort_order"),
    ]);

    if (metaRes.error)
        throw new Error(
            "Gagal load kalimat meta " + key + ": " + metaRes.error.message,
        );
    if (secRes.error)
        throw new Error(
            "Gagal load kalimat sections " + key + ": " + secRes.error.message,
        );
    if (questRes.error)
        throw new Error(
            "Gagal load kalimat soal " + key + ": " + questRes.error.message,
        );

    // Urutkan section berdasarkan section_index (1-4) → array 0-based index
    const sections = secRes.data
        .sort((a, b) => a.section_index - b.section_index)
        .map((sec) => ({
            badge: sec.badge,
            title: sec.title,
            filter: sec.filter,
            count: 25,
            items: [],
            _sectionIndex: sec.section_index,
        }));

    // Map section_index (1-based) → array index (0-based)
    const secIdxMap = {};
    sections.forEach((sec, arrayIdx) => {
        secIdxMap[sec._sectionIndex] = arrayIdx;
    });

    for (const row of questRes.data) {
        const arrayIdx = secIdxMap[row.section_index];
        if (arrayIdx === undefined) continue;
        
        // Simpan type dari database, fallback berdasarkan filter section
        const type = row.type || (() => {
            const filter = sections[arrayIdx].filter;
            switch(filter) {
                case 'hz-id-arti': return 1;
                case 'pinyin-id': return 2;
                case 'hz-pinyin': return 3;
                case 'kalimat-hz': return 4;
                default: return 1;
            }
        })();
        
        sections[arrayIdx].items.push({
            q: row.question,
            opts: row.options,
            ans: row.answer_index,
            type: type,
            question_type: row.question_type
        });
    }

    const result = { title: metaRes.data.title, sub: metaRes.data.sub, sections };
    _kalCache[key] = result;
    return result;
}

/* ── Start Kalimat ── */
async function startKalimat(key) {
    delete _kalCache[key];

    currentKalKey = key;
    closeLayer("layer-kalimat", true);
    showScreen("kalimat-screen");

    document.getElementById("kal-title").textContent = "Memuat soal...";
    document.getElementById("kal-sub").textContent = "";
    window.scrollTo(0, 0);

    try {
        currentKalData = await loadKalimatFromDB(key);
    } catch (err) {
        alert("Gagal memuat latihan kalimat.\n\n" + err.message);
        backToDash();
        return;
    }

    document.getElementById("kal-title").textContent = currentKalData.title;
    document.getElementById("kal-sub").textContent = "100 Soal · kalimat kumulatif";

    const saved = lsGet(LS_KAL_STATE);
    const VALID_FILTERS = new Set(["hz-id-arti", "pinyin-id", "hz-pinyin", "kalimat-hz"]);
    const savedState = saved[key];
    const isValidSave = savedState &&
        savedState.kalQ &&
        savedState.kalQ.length === 100 &&
        savedState.kalQ.every((q) => VALID_FILTERS.has(q.filter));

    if (isValidSave) {
        kalQ = savedState.kalQ;
        kalAnswered = savedState.kalAnswered || {};
        kalCorrect = Object.values(kalAnswered).filter((v) => v === true).length;
        kalAnsweredN = Object.keys(kalAnswered).length;
    } else {
        if (savedState) {
            delete saved[key];
            lsSet(LS_KAL_STATE, saved);
        }
        buildKalimat();
    }

    renderKalimatTabs();
    renderKalimat("all");
    updateKalLive();
}

/* ── Build Kalimat ── */
function buildKalimat() {
    kalQ = [];
    let gi = 0;
    currentKalData.sections.forEach((sec, si) => {
        shuffle(sec.items).forEach((q) => {
            const idx = [0, 1, 2, 3].slice(0, q.opts.length);
            const si2 = shuffle(idx);
            kalQ.push({
                si,
                filter: sec.filter,
                badge: sec.badge,
                title: sec.title,
                q: q.q,
                opts: si2.map((i) => q.opts[i]),
                ans: si2.indexOf(q.ans),
                gi: gi++,
                type: q.type,
                question_type: q.question_type
            });
        });
    });
    kalAnswered = {};
    kalCorrect = 0;
    kalAnsweredN = 0;
}

/* ── Render Question Text ── */
function renderKalimatQuestionText(q) {
    switch(q.type) {
        case 1: // Hanzi → Arti (tanpa warna)
            return q.q;
        case 2: // Pinyin → Arti (pinyin berwarna)
            return colorPinyin(q.q);
        case 3: // Hanzi → Pilih Pinyin (tanpa warna untuk soal)
            return q.q;
        case 4: // Lengkapi kalimat (hanzi mungkin perlu class khusus)
            return q.question_type === "hanzi" ? `<span class="hz">${q.q}</span>` : q.q;
        default:
            return q.q;
    }
}

/* ── Render Option Text ── */
function renderKalimatOptionText(option, type) {
    // Tipe 3: opsi pinyin harus berwarna
    if (type === 3) {
        return colorPinyin(option);
    }
    return option;
}

/* ── Render Kalimat Tabs ── */
function renderKalimatTabs() {
    const tabs = document.getElementById("kal-tabs");
    if (tabs) tabs.style.display = "flex";
    activeKalTab = "all";
    ["all", 0, 1, 2, 3].forEach((t) => {
        const el = document.getElementById("ktab-" + t);
        if (el) el.classList.toggle("active", t === "all");
    });
}

/* ── Filter Kalimat Tab ── */
function filterKalTab(tab, doScroll) {
    activeKalTab = tab;
    ["all", 0, 1, 2, 3].forEach((t) => {
        const el = document.getElementById("ktab-" + t);
        if (el) el.classList.toggle("active", t === tab);
    });
    
    const filterMap = {
        0: "hz-id-arti",
        1: "pinyin-id",
        2: "hz-pinyin",
        3: "kalimat-hz",
    };
    const f = tab === "all" ? "all" : (filterMap[tab] ?? "all");
    activeFilter = f;
    renderKalimat(f);
    if (doScroll) window.scrollTo({ top: 0, behavior: "smooth" });
}

function setFilter(f, el) {
    activeFilter = f;
    document
        .querySelectorAll("#kal-tabs .tab")
        .forEach((t) => t.classList.remove("active"));
    el.classList.add("active");
    renderKalimat(f);
}

/* ── Render Kalimat Questions ── */
function renderKalimat(filter) {
    const main = document.getElementById("kal-main");
    main.innerHTML = "";
    
    const filtered = filter === "all" ? kalQ : kalQ.filter((q) => q.filter === filter);
    let lastSi = -1;
    let displayNum = 0;
    
    filtered.forEach((q, li) => {
        if (q.si !== lastSi) {
            lastSi = q.si;
            const sec = currentKalData.sections[q.si];
            main.innerHTML += `<div class="kal-sec-hd"><div class="kal-sec-badge">${sec.badge}</div><div class="kal-sec-title">${sec.title}</div><div class="kal-sec-cnt">${sec.count} soal</div></div>`;
            displayNum = 0;
        }
        
        displayNum++;
        const card = document.createElement("div");
        card.className = "qcard";
        card.id = `kc-${q.gi}`;
        if (kalAnswered[q.gi] !== undefined)
            card.classList.add(kalAnswered[q.gi] ? "ok" : "bad");
        
        const questionText = renderKalimatQuestionText(q);
        const opts = q.opts.map((o, i) => {
            const labs = ["A", "B", "C", "D"];
            const isAnswered = kalAnswered[q.gi] !== undefined;
            const optionText = renderKalimatOptionText(o, q.type);
            let cls = "opt2";
            if (isAnswered) {
                if (i === q.ans) cls += " corr";
                else if (i === kalQ[q.gi].selectedIdx && !kalAnswered[q.gi])
                    cls += " wrng";
            }
            return `<button class="${cls}" id="ko-${q.gi}-${i}" onclick="selectKal(${q.gi},${i},${q.ans})" ${isAnswered ? "disabled" : ""}><span class="opt2-lbl">${labs[i]}</span><span>${optionText}</span></button>`;
        }).join("");
        
        card.innerHTML = `<div class="qtop"><span class="qno">${displayNum}</span><div class="qbody"><div class="qtext">${questionText}</div></div></div><div class="opts2">${opts}</div><div class="fb2" id="kfb-${q.gi}"></div>`;
        main.appendChild(card);
    });
    
    // Render ulang feedback untuk jawaban yang sudah ada
    Object.keys(kalAnswered).forEach((gi) => {
        gi = parseInt(gi);
        const q = kalQ[gi];
        if (!q) return;
        
        const card = document.getElementById("kc-" + gi);
        if (!card) return;
        card.classList.add(kalAnswered[gi] ? "ok" : "bad");
        
        for (let i = 0; i < q.opts.length; i++) {
            const b = document.getElementById(`ko-${gi}-${i}`);
            if (!b) continue;
            b.disabled = true;
            if (i === q.ans) b.classList.add("corr");
            else if (i === q.selectedIdx && !kalAnswered[gi]) b.classList.add("wrng");
        }
        
        const fb = document.getElementById("kfb-" + gi);
        if (fb && !fb.className.includes("corr") && !fb.className.includes("wrng")) {
            fb.className = "fb2 " + (kalAnswered[gi] ? "corr" : "wrng");
            fb.textContent = kalAnswered[gi] ? "✓ Benar!" : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][q.ans]}`;
        }
    });
}

/* ── Select Kalimat Answer ── */
function selectKal(gi, sel, cor) {
    if (kalAnswered[gi] !== undefined) return;
    
    kalAnswered[gi] = sel === cor;
    kalQ[gi].selectedIdx = sel;
    
    if (kalAnswered[gi]) kalCorrect++;
    kalAnsweredN++;
    
    for (let i = 0; i < kalQ[gi].opts.length; i++) {
        const b = document.getElementById(`ko-${gi}-${i}`);
        if (b) b.disabled = true;
    }
    
    const sb = document.getElementById(`ko-${gi}-${sel}`);
    if (sb) sb.classList.add(kalAnswered[gi] ? "corr" : "wrng");
    
    if (!kalAnswered[gi]) {
        const cb = document.getElementById(`ko-${gi}-${cor}`);
        if (cb) cb.classList.add("corr");
    }
    
    const card = document.getElementById(`kc-${gi}`);
    if (card) card.classList.add(kalAnswered[gi] ? "ok" : "bad");
    
    const fb = document.getElementById(`kfb-${gi}`);
    if (fb) {
        fb.className = "fb2 " + (kalAnswered[gi] ? "corr" : "wrng");
        fb.textContent = kalAnswered[gi] ? "✓ Benar!" : `✗ Salah. Jawaban: ${["A", "B", "C", "D"][cor]}`;
    }
    
    updateKalLive();
    
    const saved = lsGet(LS_KAL_STATE);
    saved[currentKalKey] = { kalQ, kalAnswered };
    lsSet(LS_KAL_STATE, saved);
}

/* ── Update Live Score ── */
function updateKalLive() {
    const total = kalQ.length;
    document.getElementById("kal-live").textContent = kalCorrect;
    document.getElementById("kal-ans").textContent = kalAnsweredN;
    document.getElementById("kal-sticky-txt").textContent = `${kalAnsweredN} / ${total} dijawab`;
    document.getElementById("kal-prog").style.width = (total > 0 ? (kalAnsweredN / total) * 100 : 0) + "%";
}

/* ── Submit Kalimat ── */
function submitKalimat() {
    const total = kalQ.length;
    const skip = total - kalAnsweredN;
    const warn = document.getElementById("kal-warn");
    
    if (skip > 0) {
        warn.style.display = "block";
        warn.className = "warn show";
        warn.textContent = `⚠️ ${skip} soal belum dijawab — dihitung salah.`;
    }
    
    const pct = Math.round((kalCorrect / total) * 100);
    const rs = document.getElementById("kr-score");
    rs.textContent = `${kalCorrect} / ${total}`;
    rs.style.color = pct >= 80 ? "#4ade80" : pct >= 60 ? "#f0c040" : "#f87171";
    
    document.getElementById("kr-correct").textContent = kalCorrect;
    document.getElementById("kr-wrong").textContent = total - kalCorrect - skip;
    document.getElementById("kr-skip").textContent = skip;
    document.getElementById("kr-pct").textContent = pct + "%";
    
    let grade, msg;
    if (pct >= 90) {
        grade = `⭐ Luar Biasa! ${currentKalData.title} dikuasai!`;
        msg = "Penguasaan kalimat sangat baik. Siap lanjut ke level berikutnya!";
    } else if (pct >= 80) {
        grade = "✅ Bagus! Pemahaman kalimat kuat.";
        msg = "Hampir sempurna! Review kalimat yang salah lalu lanjut.";
    } else if (pct >= 70) {
        grade = "📘 Cukup Baik — Perlu Sedikit Review";
        msg = "Review Baca Hanzi untuk set ini dulu, lalu coba lagi.";
    } else {
        grade = "🔄 Review Lebih Banyak Dulu";
        msg = "Kembali ke Quiz dan Baca Hanzi, lalu coba lagi. Pasti bisa!";
    }
    
    document.getElementById("kr-grade").textContent = grade;
    document.getElementById("kr-msg").textContent = msg;
    
    const res = document.getElementById("kal-res");
    res.classList.add("show");
    res.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("kal-prog").style.width = "100%";
    
    if (currentKalKey) saveKalScore(currentKalKey, kalCorrect);
    
    const kb = document.getElementById("ks-" + currentKalKey);
    if (kb) {
        kb.textContent = `${kalCorrect}/${total}`;
        kb.className = "status " + (kalCorrect >= 80 ? "done" : "new");
    }
}

/* ── Confirm Retry Kalimat ── */
function confirmRetryKalimat() {
    document.getElementById("retry-confirm-desc").textContent = "Soal akan diacak ulang dan skor latihan ini akan direset.";
    document.getElementById("retry-confirm-btn").onclick = () => {
        closeRetryConfirm();
        retryKalimat();
    };
    document.getElementById("retry-confirm-modal").classList.add("active");
}

/* ── Retry Kalimat ── */
function retryKalimat() {
    document.getElementById("kal-res").classList.remove("show");
    const w = document.getElementById("kal-warn");
    w.style.display = "none";
    w.classList.remove("show");
    
    const saved = lsGet(LS_KAL_STATE);
    delete saved[currentKalKey];
    lsSet(LS_KAL_STATE, saved);
    delete kalScores[currentKalKey];
    deleteScore("kal", currentKalKey);
    
    const kb = document.getElementById("ks-" + currentKalKey);
    if (kb) {
        kb.textContent = "Belum";
        kb.className = "status new";
    }
    
    buildKalimat();
    renderKalimat(activeFilter);
    updateKalLive();
    setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 50);
}

function closeKalimat() {
    backToLayer("layer-kalimat");
}

/* ── Render Kalimat List (layer) ── */
async function renderKalList() {
    const grid = document.getElementById("kal-list-grid");
    if (!grid) return;
    
    if (!_kalSetsCache) {
        grid.innerHTML = '<div style="text-align:center;padding:40px;color:var(--dim);font-size:13px;"><span class="spinner"></span>Memuat...</div>';
        const { data, error } = await supa
            .from("kalimat_sets")
            .select("key, title, sub, hsk_level")
            .order("hsk_level", { ascending: true })
            .order("sort_order", { ascending: true });
        if (error || !data) {
            grid.innerHTML = '<div style="text-align:center;padding:40px;color:var(--dim);">Gagal memuat — cek koneksi</div>';
            return;
        }
        _kalSetsCache = data;
    }
    
    grid.innerHTML = _kalSetsCache
        .map((s) => {
            const hsk = `hsk${s.hsk_level}`;
            const scoreVal = kalScores[s.key];
            const statusTxt = scoreVal !== undefined ? `${scoreVal}/100` : "Belum";
            const statusCls = scoreVal !== undefined ? (scoreVal >= 80 ? "done" : "new") : "new";
            return `<div class="item-card" data-hsk="${hsk}" onclick="startKalimat('${s.key}')">
                <div class="item-card-top"><span class="day-badge">HSK ${s.hsk_level}</span><span class="status ${statusCls}" id="ks-${s.key}">${statusTxt}</span></div>
                <div class="item-title">${s.title}</div><div class="item-desc">${s.sub}</div>
                <div class="item-meta"><span class="item-date">100 soal · 4 tipe</span><button class="btn-open" onclick="event.stopPropagation();startKalimat('${s.key}')">Mulai →</button></div>
            </div>`;
        })
        .join("");
    
    const activePill = document.querySelector("#hsk-filter-kalimat .hsk-pill.active");
    if (activePill) {
        const txt = activePill.textContent.trim().toLowerCase().replace(/\s+/g, "");
        filterHSK("kalimat", txt === "semua" ? "all" : txt, activePill);
    }
}