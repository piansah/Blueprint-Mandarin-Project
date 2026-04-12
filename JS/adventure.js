/* © 2026 Piansah — Mandarin Journey. All rights reserved. */
/* ============================================================
   ADVENTURE.JS — Map, Quiz, Progress
   ============================================================ */

/* ── State ── */
const ADV = {
  chapters: [],
  tasks: [],
  progress: {},        // { task_id: { stars, xp_earned, is_completed } }
  currentChapterId: null,
  currentTask: null,
  questions: [],
  qIndex: 0,
  score: 0,
  answers: [],         // { question_id, correct }
  matchSelected: null, // untuk match_pair
  arrangeAnswer: [],   // kata-kata yang sudah disusun
};

/* ── Helpers ── */
const $adv = id => document.getElementById(id);

/* ── Supabase query helper ── */
async function advFetch(table, query = '') {
  const client = window.supabase || window.sb;
  const { data, error } = await client
    .schema('adventure')
    .from(table)
    .select(query || '*');
  if (error) { console.error(table, error); return []; }
  return data || [];
}

/* ── Init Map ── */
async function initAdventureMap() {
  $adv('adv-loading').style.display = 'block';

  const client = window.supabase || window.sb;

  const { data: chapters } = await client
    .schema('adventure')
    .from('chapters')
    .select('*')
    .eq('is_active', true)
    .order('sort_order');

  const { data: tasks } = await client
    .schema('adventure')
    .from('tasks')
    .select('*')
    .eq('is_active', true)
    .order('sort_order');

  let progressMap = {};
  const user = (await client.auth.getUser())?.data?.user;
  if (user) {
    const { data: prog } = await client
      .schema('adventure')
      .from('progress')
      .select('*')
      .eq('user_id', user.id);
    (prog || []).forEach(p => { progressMap[p.task_id] = p; });
  }

  ADV.chapters = chapters || [];
  ADV.tasks    = tasks    || [];
  ADV.progress = progressMap;

  const totalXP = Object.values(progressMap).reduce((s, p) => s + (p.xp_earned || 0), 0);
  $adv('adv-total-xp').textContent = totalXP;

  $adv('adv-loading').style.display = 'none';
  renderAdventureMap();
}

/* ── Render Map ── */
function renderAdventureMap() {
  const body = $adv('adv-body');
  body.innerHTML = '';

  ADV.chapters.forEach(ch => {
    const chTasks = ADV.tasks.filter(t => t.chapter_id === ch.id);

    const banner = document.createElement('div');
    banner.className = 'adv-chapter-banner';
    banner.innerHTML = `
      <div class="adv-chapter-icon">${ch.icon || '📖'}</div>
      <div class="adv-chapter-info">
        <div class="adv-chapter-name">${ch.title}</div>
        <div class="adv-chapter-meta">${chTasks.length} task · ${ch.description || ''}</div>
      </div>
      <div class="adv-chapter-hsk">${ch.hsk_level}</div>
    `;
    body.appendChild(banner);

    const map = buildMapNodes(chTasks, ch);
    body.appendChild(map);

    const activeTask = getActiveTask(chTasks);
    if (activeTask) {
      const card = buildActiveCard(activeTask);
      body.appendChild(card);
    }
  });
}

/* ── Build Map Nodes ── */
function buildMapNodes(tasks, chapter) {
  const positions = ['center', 'right', 'left', 'center'];
  const mapDiv = document.createElement('div');
  mapDiv.className = 'adv-map';

  const rowH = 110;
  const totalRows = tasks.length + 1;
  const svgH = totalRows * rowH + 40;

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'adv-path-svg');
  svg.setAttribute('viewBox', `0 0 300 ${svgH}`);
  svg.setAttribute('preserveAspectRatio', 'none');
  mapDiv.appendChild(svg);

  const cx = [150, 220, 80, 150];
  const nodePoints = [];

  tasks.forEach((task, i) => {
    const prog = ADV.progress[task.id];
    const isCompleted = !!prog?.is_completed;
    const stars = prog?.stars || 0;
    const pos = positions[i % positions.length];
    const nx = cx[i % cx.length];
    const ny = i * rowH + rowH / 2 + 20;
    nodePoints.push({ x: nx, y: ny });

    let prevDone = i === 0;
    if (i > 0) {
      const prevProg = ADV.progress[tasks[i-1].id];
      prevDone = !!prevProg?.is_completed;
    }
    const isActive = !isCompleted && prevDone;
    const isLocked = !isCompleted && !prevDone && i > 0;

    const stateClass = isCompleted ? 'done' : isActive ? 'active' : 'locked';
    const icon = isCompleted ? '⭐' : isLocked ? '🔒' : getLevelIcon(task.level);

    const row = document.createElement('div');
    row.className = `adv-node-row ${pos}`;

    const starsHtml = Array.from({length: 5}, (_, si) =>
      `<span class="adv-star ${si < stars ? 'on' : ''}">★</span>`
    ).join('');

    const label = { beginner: 'Mudah', intermediate: 'Sedang', advanced: 'Sulit' }[task.level] || task.level;

    row.innerHTML = `
      <div class="adv-node-wrap ${isLocked ? 'locked' : ''}"
           onclick="${!isLocked ? `advStartTask('${task.id}')` : ''}">
        <div class="adv-node ${stateClass}">
          <span class="adv-node-icon">${icon}</span>
          <span class="adv-node-num">${label}</span>
        </div>
        <div class="adv-stars">${starsHtml}</div>
        <div class="adv-node-name">${task.title}</div>
      </div>
    `;
    mapDiv.appendChild(row);
  });

  // Chest node
  const allDone = tasks.every(t => ADV.progress[t.id]?.is_completed);
  const chestRow = document.createElement('div');
  chestRow.className = 'adv-node-row center';
  chestRow.innerHTML = `
    <div class="adv-node-wrap ${allDone ? '' : 'locked'}">
      <div class="adv-chest ${allDone ? 'unlocked' : ''}">🎁</div>
      <div class="adv-stars" style="opacity:0">★★★★★</div>
      <div class="adv-node-name ${allDone ? '' : 'locked'}">Hadiah Bab</div>
    </div>
  `;
  mapDiv.appendChild(chestRow);
  const lastIdx = tasks.length;
  nodePoints.push({ x: 150, y: lastIdx * rowH + rowH / 2 + 20 });

  // Draw SVG paths
  for (let i = 0; i < nodePoints.length - 1; i++) {
    const a = nodePoints[i], b = nodePoints[i+1];
    const isDone = ADV.progress[tasks[i]?.id]?.is_completed;
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    const mx = (a.x + b.x) / 2;
    path.setAttribute('d', `M ${a.x} ${a.y} Q ${mx} ${(a.y + b.y)/2} ${b.x} ${b.y}`);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', isDone ? '#e8c96d' : '#2a2a3e');
    path.setAttribute('stroke-width', '5');
    path.setAttribute('stroke-linecap', 'round');
    if (!isDone) path.setAttribute('stroke-dasharray', '8 6');
    svg.appendChild(path);
  }

  return mapDiv;
}

/* ── Helpers ── */
function getLevelIcon(level) {
  return { beginner: '📝', intermediate: '💬', advanced: '🎯' }[level] || '📖';
}

function getActiveTask(tasks) {
  for (let i = 0; i < tasks.length; i++) {
    const prog = ADV.progress[tasks[i].id];
    if (!prog?.is_completed) {
      if (i === 0 || ADV.progress[tasks[i-1].id]?.is_completed) {
        return tasks[i];
      }
    }
  }
  return null;
}

function buildActiveCard(task) {
  const label = { beginner: 'Mudah', intermediate: 'Sedang', advanced: 'Sulit' }[task.level] || task.level;
  const icon = getLevelIcon(task.level);
  const card = document.createElement('div');
  card.className = 'adv-active-card';
  card.innerHTML = `
    <div class="adv-active-icon">${icon}</div>
    <div class="adv-active-info">
      <div class="adv-active-title">${task.title}</div>
      <div class="adv-active-sub">${label} · ${task.total_questions} soal · semua tipe</div>
    </div>
    <button class="adv-btn-start" onclick="advStartTask('${task.id}')">Mulai</button>
  `;
  return card;
}

/* ── Start Task → Load Questions ── */
async function advStartTask(taskId) {
  const task = ADV.tasks.find(t => t.id === taskId);
  if (!task) return;

  ADV.currentTask = task;
  ADV.qIndex      = 0;
  ADV.score       = 0;
  ADV.answers     = [];

  const client = window.supabase || window.sb;
  const { data: questions, error } = await client
    .schema('adventure')
    .from('questions')
    .select('*')
    .eq('task_id', taskId)
    .order('sort_order');

  if (error || !questions?.length) {
    alert('Soal belum tersedia.'); return;
  }

  ADV.questions = shuffleArray([...questions]);

  const label = { beginner: 'Mudah', intermediate: 'Sedang', advanced: 'Sulit' }[task.level] || task.level;
  $adv('adv-quiz-title').textContent = task.title;
  $adv('adv-quiz-sub').textContent   = `${label} · ${task.total_questions} soal`;
  $adv('adv-q-total').textContent    = ADV.questions.length;

  showScreen('adv-quiz-screen');
  renderQuestion();
}

/* ── Render Soal ── */
function renderQuestion() {
  const wrap   = $adv('adv-quiz-wrap');
  const result = $adv('adv-result');
  const footer = $adv('adv-quiz-footer');

  if (ADV.qIndex >= ADV.questions.length) {
    showResult(); return;
  }

  result.classList.remove('show');
  footer.style.display = 'flex';
  wrap.style.display   = 'block';

  const q = ADV.questions[ADV.qIndex];
  const d = q.question_data;

  $adv('adv-q-current').textContent = ADV.qIndex + 1;
  const pct = ((ADV.qIndex) / ADV.questions.length * 100).toFixed(0);
  $adv('adv-quiz-prog-fill').style.width = pct + '%';

  $adv('adv-btn-check').style.display = 'flex';
  $adv('adv-btn-check').disabled      = true;
  $adv('adv-btn-next').classList.remove('show');

  ADV.matchSelected = null;
  ADV.arrangeAnswer = [];

  const typeLabels = {
    multiple_choice: 'Pilihan Ganda',
    match_pair:      'Cocokkan Pasangan',
    listen_pick:     'Dengarkan & Pilih',
    fill_blank:      'Isi Bagian Kosong',
    arrange:         'Susun Kalimat',
    type_answer:     'Tulis Jawaban',
  };

  let html = `
    <div class="adv-soal-card">
      <div class="adv-soal-type-badge">${typeLabels[q.type] || q.type}</div>
  `;

  switch (q.type) {
    case 'multiple_choice': html += renderMC(q, d); break;
    case 'listen_pick':     html += renderListen(q, d); break;
    case 'fill_blank':      html += renderFillBlank(q, d); break;
    case 'arrange':         html += renderArrange(q, d); break;
    case 'match_pair':      html += renderMatch(q, d); break;
    case 'type_answer':     html += renderTypeAnswer(q, d); break;
  }

  html += `<div class="adv-feedback" id="adv-feedback"></div></div>`;
  wrap.innerHTML = html;

  if (q.type === 'arrange')    initArrange(d);
  if (q.type === 'match_pair') initMatch(d);
  if (q.type === 'type_answer') {
    const inp = document.querySelector('.adv-type-input');
    if (inp) {
      inp.addEventListener('input', () => {
        $adv('adv-btn-check').disabled = inp.value.trim().length === 0;
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !$adv('adv-btn-check').disabled) advCheckAnswer();
      });
    }
  }
}

/* ── Tipe Soal Renderers ── */

function renderMC(q, d) {
  const labels = ['A','B','C','D'];
  return `
    <div class="adv-soal-instr">${d.question}</div>
    ${q.hanzi ? `<div class="adv-soal-hz">${q.hanzi}</div>` : ''}
    <div class="adv-opts">
      ${d.options.map((opt, i) => `
        <button class="adv-opt" data-index="${i}" onclick="advSelectMC(this,${i},${d.correct})">
          <span class="adv-opt-lbl">${labels[i]}</span>
          ${opt}
        </button>
      `).join('')}
    </div>
  `;
}

function renderListen(q, d) {
  return `
    <div class="adv-soal-instr">${d.instruction}</div>
    <button class="adv-listen-btn" id="adv-listen-btn" onclick="advPlayAudio('${d.audio_text}')">
      <span class="adv-listen-icon">🔊</span>
      Tekan untuk dengarkan
    </button>
    <div class="adv-opts">
      ${d.options.map((opt, i) => `
        <button class="adv-opt" data-index="${i}" onclick="advSelectMC(this,${i},${d.correct})">
          <span class="adv-opt-lbl">${['A','B','C','D'][i]}</span>
          ${opt}
        </button>
      `).join('')}
    </div>
  `;
}

function renderFillBlank(q, d) {
  let sentenceHtml = '';
  d.sentence_parts.forEach((part, i) => {
    sentenceHtml += `<span class="adv-blank-sentence-part">${part}</span>`;
    if (i === d.blank_position - 1) {
      sentenceHtml += `<span class="adv-blank-slot" id="adv-blank-slot">___</span>`;
    }
  });
  if (d.blank_position >= d.sentence_parts.length) {
    sentenceHtml += `<span class="adv-blank-slot" id="adv-blank-slot">___</span>`;
  }
  return `
    <div class="adv-soal-instr">${d.instruction}</div>
    <div class="adv-blank-sentence">${sentenceHtml}</div>
    <div class="adv-translation">${d.translation}</div>
    <div class="adv-opts" style="margin-top:14px">
      ${d.options.map((opt, i) => `
        <button class="adv-opt" onclick="advSelectFill(this,'${opt}','${d.answer}')">
          <span class="adv-opt-lbl">${['A','B','C','D'][i]}</span>
          <span style="font-family:var(--font-hanzi);font-size:18px">${opt}</span>
        </button>
      `).join('')}
    </div>
  `;
}

function renderArrange(q, d) {
  return `
    <div class="adv-soal-instr">${d.instruction}</div>
    <div class="adv-translation">${d.translation}</div>
    <div class="adv-arrange-zone" id="adv-arrange-zone">
      <span class="adv-arrange-placeholder" id="adv-arrange-ph">Ketuk kata di bawah untuk menyusun...</span>
    </div>
    <div class="adv-word-bank" id="adv-word-bank"></div>
  `;
}

function renderMatch(q, d) {
  const shuffledRight = shuffleArray([...d.pairs.map(p => p.right)]);
  return `
    <div class="adv-soal-instr">${d.instruction}</div>
    <div class="adv-match-grid">
      <div class="adv-match-col" id="adv-match-left">
        ${d.pairs.map((p, i) => `
          <div class="adv-match-item hanzi" data-index="${i}" data-val="${p.left}" data-side="left" onclick="advSelectMatch(this)">
            ${p.left}
          </div>
        `).join('')}
      </div>
      <div class="adv-match-col" id="adv-match-right">
        ${shuffledRight.map((right, i) => `
          <div class="adv-match-item" data-val="${right}" data-side="right" onclick="advSelectMatch(this)">
            ${right}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

function renderTypeAnswer(q, d) {
  return `
    <div class="adv-soal-instr">${d.instruction}</div>
    <div class="adv-soal-hz">${d.hanzi}</div>
    <div class="adv-type-hint">Tulis dalam pinyin (boleh tanpa nada, contoh: wo, ni)</div>
    <input type="text" class="adv-type-input" id="adv-type-input"
           placeholder="Ketik pinyin di sini..." autocomplete="off" autocorrect="off">
  `;
}

/* ── Arrange Init ── */
function initArrange(d) {
  const bank = $adv('adv-word-bank');
  const shuffled = shuffleArray(d.words.map((w, i) => ({ w, i })));

  shuffled.forEach(({ w, i }) => {
    const chip = document.createElement('div');
    chip.className = 'adv-chip';
    chip.dataset.index = i;
    chip.innerHTML = `<span class="adv-chip-hanzi">${w}</span>`;
    chip.onclick = () => advArrangeAdd(chip, w, i);
    bank.appendChild(chip);
  });
}

function advArrangeAdd(chip, word, origIndex) {
  if (chip.classList.contains('used')) return;

  const zone = $adv('adv-arrange-zone');
  const ph   = $adv('adv-arrange-ph');
  if (ph) ph.style.display = 'none';
  zone.classList.add('has-words');

  const zoneChip = document.createElement('div');
  zoneChip.className = 'adv-chip in-zone';
  zoneChip.dataset.index = origIndex;
  zoneChip.innerHTML = `<span class="adv-chip-hanzi">${word}</span>`;
  zoneChip.onclick = () => {
    zone.removeChild(zoneChip);
    chip.classList.remove('used');
    ADV.arrangeAnswer = ADV.arrangeAnswer.filter(a => a.origIndex !== origIndex);
    if (zone.querySelectorAll('.adv-chip').length === 0) {
      if (ph) ph.style.display = '';
      zone.classList.remove('has-words');
    }
    $adv('adv-btn-check').disabled = ADV.arrangeAnswer.length === 0;
  };
  zone.appendChild(zoneChip);

  chip.classList.add('used');
  ADV.arrangeAnswer.push({ word, origIndex });
  $adv('adv-btn-check').disabled = false;
}

/* ── Match Pair Init ── */
function initMatch(d) {
  ADV.matchData    = d;
  ADV.matchedCount = 0;
  ADV.matchTotal   = d.pairs.length;
}

function advSelectMatch(el) {
  if (el.classList.contains('matched')) return;

  const side = el.dataset.side;

  if (!ADV.matchSelected) {
    document.querySelectorAll(`.adv-match-item[data-side="${side}"].selected`)
      .forEach(e => e.classList.remove('selected'));
    el.classList.add('selected');
    ADV.matchSelected = el;
    return;
  }

  if (ADV.matchSelected.dataset.side === side) {
    ADV.matchSelected.classList.remove('selected');
    el.classList.add('selected');
    ADV.matchSelected = el;
    return;
  }

  const left  = side === 'left'  ? el : ADV.matchSelected;
  const right = side === 'right' ? el : ADV.matchSelected;
  const pair  = ADV.matchData.pairs.find(p => p.left === left.dataset.val);
  const isCorrect = pair && pair.right === right.dataset.val;

  if (isCorrect) {
    left.classList.add('matched');
    right.classList.add('matched');
    left.classList.remove('selected');
    right.classList.remove('selected');
    ADV.matchedCount++;
    ADV.matchSelected = null;
    if (ADV.matchedCount === ADV.matchTotal) {
      $adv('adv-btn-check').disabled = false;
      $adv('adv-btn-check').click();
    }
  } else {
    [left, right].forEach(e => {
      e.classList.add('wrong-flash');
      e.classList.remove('selected');
      setTimeout(() => e.classList.remove('wrong-flash'), 600);
    });
    ADV.matchSelected = null;
  }
}

/* ── MC Select ── */
function advSelectMC(btn, chosen, correct) {
  const btns = document.querySelectorAll('.adv-opt');
  btns.forEach(b => { b.disabled = true; b.onclick = null; });

  if (chosen === correct) {
    btn.classList.add('correct');
    advShowFeedback(true);
    ADV.score++;
  } else {
    btn.classList.add('wrong');
    btns[correct].classList.add('show-c');
    advShowFeedback(false);
  }
  advMarkAnswer(chosen === correct);
}

/* ── Fill Blank Select ── */
function advSelectFill(btn, chosen, answer) {
  const btns = document.querySelectorAll('.adv-opt');
  btns.forEach(b => { b.disabled = true; b.onclick = null; });
  const slot = $adv('adv-blank-slot');

  if (chosen === answer) {
    btn.classList.add('correct');
    if (slot) { slot.textContent = chosen; slot.style.color = '#4ade80'; slot.style.borderColor = '#4ade80'; }
    advShowFeedback(true);
    ADV.score++;
  } else {
    btn.classList.add('wrong');
    if (slot) { slot.textContent = answer; slot.style.color = '#4ade80'; slot.style.borderColor = '#4ade80'; }
    btns.forEach(b => {
      if (b.querySelector('span:last-child')?.textContent?.trim() === answer) b.classList.add('show-c');
    });
    advShowFeedback(false);
  }
  advMarkAnswer(chosen === answer);
}

/* ── Check Answer (Arrange & Type) ── */
function advCheckAnswer() {
  const q = ADV.questions[ADV.qIndex];
  const d = q.question_data;

  if (q.type === 'arrange') {
    const userOrder = ADV.arrangeAnswer.map(a => a.origIndex);
    const correct   = d.correct_order;
    const isCorrect = JSON.stringify(userOrder) === JSON.stringify(correct);

    document.querySelectorAll('.adv-chip.in-zone').forEach(c => {
      c.style.borderColor = isCorrect ? 'var(--ok)' : 'var(--bad)';
    });

    if (!isCorrect) {
      const correctSentence = d.correct_order.map(i => d.words[i]).join(' ');
      advShowFeedback(false, `Susunan benar: ${correctSentence}`);
    } else {
      advShowFeedback(true);
      ADV.score++;
    }
    advMarkAnswer(isCorrect);

  } else if (q.type === 'type_answer') {
    const inp = $adv('adv-type-input');
    const val = inp.value.trim().toLowerCase().replace(/[āáǎàēéěèīíǐìōóǒòūúǔùǖǘǚǜ]/g, m =>
      m.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    );
    const accepted = d.accept.map(a => a.toLowerCase());
    const isCorrect = accepted.some(a => {
      const bare = a.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      return bare === val || a === inp.value.trim().toLowerCase();
    });

    inp.classList.add(isCorrect ? 'correct' : 'wrong');
    inp.disabled = true;

    if (isCorrect) {
      advShowFeedback(true);
      ADV.score++;
    } else {
      advShowFeedback(false, `Jawaban: ${d.accept[0]}`);
    }
    advMarkAnswer(isCorrect);

  } else if (q.type === 'match_pair') {
    advShowFeedback(true);
    ADV.score++;
    advMarkAnswer(true);
  }
}

/* ── Show Feedback ── */
function advShowFeedback(correct, extraMsg = '') {
  const fb = $adv('adv-feedback');
  fb.className = `adv-feedback ${correct ? 'correct' : 'wrong'}`;
  fb.innerHTML = `
    <span class="adv-feedback-title">${correct ? '✓ Benar!' : '✗ Kurang tepat'}</span>
    ${extraMsg ? `<span class="adv-feedback-ans">${extraMsg}</span>` : ''}
  `;
  $adv('adv-btn-check').style.display = 'none';
  $adv('adv-btn-next').classList.add('show');
}

/* ── Mark Answer ── */
function advMarkAnswer(correct) {
  ADV.answers.push({ question_id: ADV.questions[ADV.qIndex].id, correct });
}

/* ── Audio ── */
function advPlayAudio(text) {
  const btn = $adv('adv-listen-btn');
  if (btn) btn.classList.add('playing');

  if (window.speakChinese) {
    window.speakChinese(text, () => { if (btn) btn.classList.remove('playing'); });
  } else if (window.tts) {
    window.tts.speak(text, 'zh-CN');
    setTimeout(() => { if (btn) btn.classList.remove('playing'); }, 2000);
  } else {
    const utt = new SpeechSynthesisUtterance(text);
    utt.lang = 'zh-CN';
    utt.onend = () => { if (btn) btn.classList.remove('playing'); };
    speechSynthesis.speak(utt);
  }
}

/* ── Next Question ── */
function advNextQuestion() {
  ADV.qIndex++;
  renderQuestion();
}

/* ── Show Result ── */
function showResult() {
  const wrap   = $adv('adv-quiz-wrap');
  const result = $adv('adv-result');
  const footer = $adv('adv-quiz-footer');

  wrap.style.display   = 'none';
  footer.style.display = 'none';
  result.classList.add('show');

  const total   = ADV.questions.length;
  const correct = ADV.score;
  const pct     = Math.round((correct / total) * 100);

  let stars = 1;
  if (pct === 100)    stars = 5;
  else if (pct >= 80) stars = 4;
  else if (pct >= 60) stars = 3;
  else if (pct >= 40) stars = 2;

  const xpMap = { 1: 10, 2: 40, 3: 60, 4: 80, 5: 100 };
  const xp    = xpMap[stars];

  const titles = ['', 'Ayo terus berlatih!', 'Lumayan!', 'Bagus!', 'Hebat!', 'Sempurna! 🎉'];
  $adv('adv-result-title').textContent = titles[stars];
  $adv('adv-result-sub').textContent   = `${pct}% jawaban benar dari ${total} soal`;
  $adv('adv-result-emoji').textContent = pct === 100 ? '🎉' : pct >= 60 ? '😊' : '😅';

  const starsDiv = $adv('adv-result-stars');
  starsDiv.innerHTML = Array.from({length: 5}, (_, i) =>
    `<span class="adv-result-star ${i < stars ? 'on' : ''}"
           style="animation-delay:${i * 0.1}s">${i < stars ? '★' : '☆'}</span>`
  ).join('');

  $adv('adv-result-xp').textContent   = `+${xp} XP`;
  $adv('adv-res-correct').textContent = correct;
  $adv('adv-res-wrong').textContent   = total - correct;
  $adv('adv-res-pct').textContent     = pct + '%';

  $adv('adv-quiz-prog-fill').style.width = '100%';

  saveProgress(stars, xp, pct, correct, total);
}

/* ── Save Progress ── */
async function saveProgress(stars, xp, pct, correct, total) {
  const client = window.supabase || window.sb;
  const user   = (await client.auth.getUser())?.data?.user;
  if (!user || !ADV.currentTask) return;

  const taskId   = ADV.currentTask.id;
  const existing = ADV.progress[taskId];
  const isBetter = !existing || stars > (existing.stars || 0);

  if (isBetter) {
    await client.schema('adventure').from('progress').upsert({
      user_id:       user.id,
      task_id:       taskId,
      stars,
      xp_earned:     xp,
      best_score:    pct,
      is_completed:  true,
      attempt_count: (existing?.attempt_count || 0) + 1,
      completed_at:  new Date().toISOString(),
      updated_at:    new Date().toISOString(),
    }, { onConflict: 'user_id,task_id' });

    ADV.progress[taskId] = { ...existing, stars, xp_earned: xp, best_score: pct, is_completed: true };
  } else {
    await client.schema('adventure').from('progress').upsert({
      user_id:       user.id,
      task_id:       taskId,
      attempt_count: (existing?.attempt_count || 0) + 1,
      updated_at:    new Date().toISOString(),
    }, { onConflict: 'user_id,task_id' });
  }

  await client.schema('adventure').from('sessions').insert({
    user_id:     user.id,
    task_id:     taskId,
    answers:     ADV.answers,
    score:       correct,
    total,
    stars,
    xp_earned:   xp,
    started_at:  new Date(Date.now() - total * 15000).toISOString(),
    finished_at: new Date().toISOString(),
  });

  const totalXP = Object.values(ADV.progress).reduce((s, p) => s + (p.xp_earned || 0), 0) + xp;
  $adv('adv-total-xp').textContent = totalXP;
}

/* ── Retry ── */
function advRetry() {
  advStartTask(ADV.currentTask.id);
}

/* ── Back to Map ── */
function advBackToMap() {
  showScreen('adventure-screen');
  initAdventureMap();
}

/* ── Exit Quiz ── */
function advExitQuiz() {
  if (ADV.qIndex > 0 && !confirm('Keluar dari quiz? Progress soal ini tidak tersimpan.')) return;
  showScreen('adventure-screen');
}

/* ── Utility ── */
function shuffleArray(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/* ── Expose showAdventure ── */
window.showAdventure = function() {
  showScreen('adventure-screen');
  initAdventureMap();
};
