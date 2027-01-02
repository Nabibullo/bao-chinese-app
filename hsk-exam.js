/* HSK Exam Center runtime — HSK 2.0 / H10901 */
(function () {
  const KEY = 'bao_hsk_attempt_H10901';
  let examCache = null;
  let ticker = null;
  let activeExamId = 'H10901';
  let hsk2Ticker = null;
  const HSK2_KEY = 'bao_hsk_attempt_H20901';
  let hsk2ExamCache = null;
  function htmlEscape(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  async function loadExam() {
    if (examCache) return examCache;
    const response = await fetch('/api/exams/H10901', { credentials: 'same-origin', cache: 'no-cache' });
    if (!response.ok) throw new Error('HSK_DATA_NOT_FOUND');
    examCache = await response.json();
    return examCache;
  }
  function readAttempt() {
    try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) { return null; }
  }
  function saveAttempt(attempt) { localStorage.setItem(KEY, JSON.stringify(attempt)); }
  function timeText(seconds) {
    const n = Math.max(0, Math.floor(seconds || 0));
    return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
  }
  function stopTicker() { if (ticker) clearInterval(ticker); ticker = null; }
  async function finish(auto) {
    const attempt = readAttempt();
    if (!attempt || attempt.submittedAt) return;
    const response = await fetch('/api/exams/H10901/submit', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: attempt.answers || {}, startedAt: attempt.startedAt, autoSubmitted: Boolean(auto) })
    });
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error || 'HSK_SUBMIT_FAILED');
    attempt.submittedAt = Date.now();
    attempt.correct = result.correct;
    attempt.attemptId = result.attemptId || null;
    attempt.score = result.score;
    attempt.review = result.review;
    attempt.autoSubmitted = Boolean(auto);
    saveAttempt(attempt);
    stopTicker();
    location.hash = '#/exam-result/H10901';
  }
  function startTicker() {
    stopTicker();
    function tick() {
      const attempt = readAttempt();
      if (!attempt || attempt.submittedAt) { stopTicker(); return; }
      const left = Math.ceil((attempt.deadline - Date.now()) / 1000);
      const node = document.getElementById('hsk-time-left');
      if (node) node.textContent = timeText(left);
      if (left <= 0) finish(true).catch(function (error) { showExamError(error); });
    }
    tick();
    ticker = setInterval(tick, 1000);
  }
  function showExamError(error) {
    const message = error && (error.message || error.code) ? (error.message || error.code) : 'HSK_EXAM_ERROR';
    const node = document.querySelector('.hsk-submit-panel');
    if (node) {
      let alert = node.querySelector('.hsk-runtime-error');
      if (!alert) { alert = document.createElement('p'); alert.className = 'hsk-runtime-error'; node.appendChild(alert); }
      alert.textContent = 'Не удалось завершить действие: ' + message + '. Проверьте интернет и попробуйте ещё раз.';
    } else if (typeof window.toast === 'function') window.toast(message, 'error');
    console.error('[HSK exam]', error);
  }
  function playChinese(text, button) {
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      showExamError(new Error('CHINESE_TTS_NOT_SUPPORTED_ON_THIS_DEVICE'));
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(String(text || ''));
    utterance.lang = 'zh-CN';
    utterance.rate = 0.88;
    utterance.onstart = function () { if (button) button.textContent = '🔊 正在播放'; };
    utterance.onend = function () { if (button) button.textContent = '🔈 听一遍'; };
    utterance.onerror = function (event) { if (button) button.textContent = '🔈 听一遍'; showExamError(new Error(event.error || 'CHINESE_TTS_FAILED')); };
    window.speechSynthesis.speak(utterance);
  }
  function optionsFor(q, attempt, review) {
    const values = q.type === 'boolean' ? ['true', 'false'] : (q.options || []);
    const selected = attempt.answers[q.id] || '';
    return '<div class="hsk-answer-options ' + (q.type === 'boolean' ? 'is-binary' : '') + '">' +
      values.map(function (value) {
        let label = value;
        if (q.type === 'boolean') label = value === 'true' ? '✓ Верно / 对' : '✕ Неверно / 错';
        else if (q.visuals && q.visuals[value]) label = value + ' · ' + q.visuals[value];
        else if (q.optionText) {
          const found = q.optionText.split(';').map(function (v) { return v.trim(); }).find(function (v) { return v.indexOf(value + ' ') === 0; });
          if (found) label = found;
        }
        const isSelected = selected === value;
        const isCorrect = review && q.correct === value;
        const isWrong = review && isSelected && q.correct !== value;
        return '<button type="button" class="hsk-answer-option ' + (isSelected ? 'is-selected ' : '') + (isCorrect ? 'is-correct ' : '') + (isWrong ? 'is-wrong' : '') + '"' +
          (review ? ' disabled' : (activeExamId === 'H20901' ? ' data-hsk2-action="answer" data-question="' + q.id + '" data-answer="' + htmlEscape(value) + '"' : ' data-hsk-action="answer" data-question="' + q.id + '" data-answer="' + htmlEscape(value) + '"')) + '>' +
          '<span class="hsk-option-key">' + (q.type === 'boolean' ? (value === 'true' ? '✓' : '✕') : htmlEscape(value)) + '</span>' +
          '<span>' + htmlEscape(label) + '</span></button>';
      }).join('') + '</div>';
  }
  function questionCard(q, attempt, review) {
    const done = Boolean(attempt.answers[q.id]);
    let extra = '';
    if (q.visual) extra += '<div class="hsk-visual-note">🖼️ ' + htmlEscape(q.visual) + '</div>';
    if (q.page) { const pdfUrl = activeExamId === 'H20901' ? 'https://my-hsk.com/file/hsk-2/test/h20901/test.pdf' : 'https://my-hsk.com/file/hsk-1/test/h10901/test.pdf'; extra += '<details class="hsk-source-page"><summary>Открыть оригинальное изображение задания · стр. ' + Number(q.page) + '</summary><iframe loading="lazy" title="Оригинальная страница ' + activeExamId + '" src="' + pdfUrl + '#page=' + Number(q.page) + '&toolbar=0&navpanes=0"></iframe><a target="_blank" rel="noopener noreferrer" href="' + pdfUrl + '#page=' + Number(q.page) + '">Если страница не отображается — открыть PDF отдельно</a></details>'; }
    if (q.visuals) extra += '<div class="hsk-visual-options">' + Object.keys(q.visuals).map(function (k) {
      return '<span><b>' + k + '</b> ' + htmlEscape(q.visuals[k]) + '</span>';
    }).join('') + '</div>';
    if (q.optionText) extra += '<div class="hsk-visual-note">' + htmlEscape(q.optionText) + '</div>';
    return '<article class="hsk-question-card card" id="hsk-q-' + q.id + '">' +
      '<div class="hsk-question-top"><span>' + (q.section === 'listening' ? '听力' : '阅读') + ' · 第 ' + q.id + ' 题</span><span class="hsk-question-type">Part ' + q.part + '</span></div>' +
      '<p class="hsk-question-prompt">' + htmlEscape(q.prompt) + '</p>' +
      (q.section === 'listening' && q.transcript && !review ? '<button type="button" class="btn btn-ghost hsk-play-question" data-hsk-action="play-audio" data-audio-text="' + htmlEscape(q.transcript) + '">🔈 听一遍 · Прослушать</button>' : '') + extra +
      optionsFor(q, attempt, review) +
      (review ? '<div class="hsk-answer-summary">你的答案：<b>' + htmlEscape(attempt.answers[q.id] || '—') + '</b> · 正确答案：<b>' + htmlEscape(q.correct) + '</b></div>' : '') +
      '</article>';
  }
  function header(title, sub, back) {
    return '<div class="page-head hsk-page-head"><div><div class="eyebrow">BAO CHINESE · HSK EXAM CENTER</div><h1>' + title + '</h1><p class="soft">' + sub + '</p></div><a class="btn btn-ghost" href="' + back + '">← 返回</a></div>';
  }
  async function loadHsk2Exam() {
    if (hsk2ExamCache) return hsk2ExamCache;
    const response = await fetch('/api/exams/H20901', { credentials: 'same-origin', cache: 'no-cache' });
    if (!response.ok) throw new Error('HSK2_DATA_NOT_FOUND');
    hsk2ExamCache = await response.json();
    if (hsk2ExamCache.audio) {
      try {
        const audioResponse = await fetch('/api/hsk-audio/H20901', { credentials: 'same-origin', cache: 'no-store' });
        if (audioResponse.ok) {
          const audioData = await audioResponse.json();
          hsk2ExamCache.audio.src = audioData.url || '';
          hsk2ExamCache.audio.status = hsk2ExamCache.audio.src ? 'original_asset_connected' : 'original_asset_pending';
        }
      } catch (_) {}
    }
    return hsk2ExamCache;
  }
  function readHsk2Attempt() {
    try { return JSON.parse(localStorage.getItem(HSK2_KEY) || 'null'); } catch (_) { return null; }
  }
  function saveHsk2Attempt(attempt) { localStorage.setItem(HSK2_KEY, JSON.stringify(attempt)); }
  async function finishHsk2(auto) {
    const attempt = readHsk2Attempt();
    if (!attempt || attempt.submittedAt) return;
    const response = await fetch('/api/exams/H20901/submit', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: attempt.answers || {}, startedAt: attempt.startedAt, autoSubmitted: Boolean(auto) })
    });
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error || 'HSK2_SUBMIT_FAILED');
    attempt.submittedAt = Date.now();
    attempt.correct = result.correct;
    attempt.score = result.score;
    attempt.attemptId = result.attemptId || null;
    attempt.review = result.review || [];
    attempt.autoSubmitted = Boolean(auto);
    saveHsk2Attempt(attempt);
    if (hsk2Ticker) clearInterval(hsk2Ticker);
    hsk2Ticker = null;
    location.hash = '#/exam-result/H20901';
  }
  function startHsk2Ticker() {
    if (hsk2Ticker) clearInterval(hsk2Ticker);
    function tick() {
      const attempt = readHsk2Attempt();
      if (!attempt || attempt.submittedAt) { if (hsk2Ticker) clearInterval(hsk2Ticker); hsk2Ticker = null; return; }
      const left = Math.ceil((attempt.deadline - Date.now()) / 1000);
      const node = document.getElementById('hsk-time-left');
      if (node) node.textContent = timeText(left);
      if (left <= 0) finishHsk2(true).catch(showExamError);
    }
    tick();
    hsk2Ticker = setInterval(tick, 1000);
  }
  async function renderHsk2(route) {
    activeExamId = 'H20901';
    const exam = await loadHsk2Exam();
    if (route.name === 'exam') {
      return header('HSK 2 · Экзамены', 'Выберите пробный экзамен.', '#/exam') +
        '<div class="hsk-level-summary card"><div><span class="eyebrow">HSK 2.0</span><h2>HSK 2</h2><p class="soft">听力 · 阅读</p></div><div class="hsk-summary-time"><b>47</b><span>минут</span></div></div>' +
        '<div class="hsk-exam-list"><a class="hsk-exam-card card" href="#/exam-detail/H20901"><div class="hsk-exam-number">01</div><div class="grow"><b>HSK 2 模拟考试 01</b><span>H20901 · 60 вопросов · 47 мин.</span><small>HSK 2.0 · Listening + Reading</small></div><span class="hsk-card-arrow">›</span></a><a class="btn btn-ghost" href="#/exam-history">История экзаменов · Exam history</a></div>';
    }
    if (route.name === 'exam-detail') {
      return header('HSK 2 · 模拟考试', 'HSK 2.0 · H20901', '#/exam/2') +
        '<section class="hsk-exam-detail card"><div class="hsk-detail-icon">📝</div><div class="eyebrow">EXAM SAMPLE · H20901</div><h2>HSK 2 模拟考试 01</h2><div class="hsk-stats"><div><b>60</b><span>Вопросов</span></div><div><b>47 мин.</b><span>Время</span></div><div><b>200</b><span>Баллов</span></div></div><div class="hsk-detail-sections"><span>🎧 听力 · 35 вопросов · 25 min</span><span>📖 阅读 · 25 вопросов · 22 min</span></div><div class="notice blue hsk-notice"><span>ℹ️</span><div>Тексты заданий и ответы проверены по PDF. Оригинальная аудиозапись H20901 подключена.</div></div><button class="btn btn-primary btn-lg btn-block" data-hsk2-action="start">开始考试 · Начать экзамен</button></section>';
    }
    const attempt = readHsk2Attempt();
    if (!attempt) return '<section class="card hsk-exam-detail"><h2>Экзамен не найден</h2><a class="btn btn-primary" href="#/exam/2">К списку экзаменов</a></section>';
    if (route.name === 'exam-result' || attempt.submittedAt) {
      if (hsk2Ticker) clearInterval(hsk2Ticker);
      hsk2Ticker = null;
      const reviewById = {};
      (attempt.review || []).forEach(function (item) { reviewById[item.id] = item; });
      const reviewQuestions = exam.questions.map(function (q) { return Object.assign({}, q, { correct: reviewById[q.id] ? reviewById[q.id].correct : q.correct }); });
      const listening = reviewQuestions.filter(function (q) { return q.section === 'listening' && reviewById[q.id] && reviewById[q.id].isCorrect; }).length;
      const reading = reviewQuestions.filter(function (q) { return q.section === 'reading' && reviewById[q.id] && reviewById[q.id].isCorrect; }).length;
      const pct = Math.round(attempt.correct / 60 * 100);
      return header('HSK 2 · 成绩报告', 'H20901 · ' + new Date(attempt.submittedAt).toLocaleString(), '#/exam/2') +
        '<section class="hsk-result-hero card"><div class="hsk-result-score">' + attempt.score + '<small>/ 200</small></div><h2>' + (attempt.score >= 120 ? 'Экзамен сдан' : 'Нужно повторить материал') + '</h2><p class="soft">' + attempt.correct + ' / 60 правильных ответов · ' + pct + '%</p><div class="hsk-result-bar"><span style="width:' + pct + '%"></span></div><div class="hsk-result-meta"><span>听力: ' + listening + '/35</span><span>阅读: ' + reading + '/25</span></div></section>' +
        '<div class="hsk-review-head"><h2>Разбор ответов</h2><span>听力 + 阅读</span></div><div class="hsk-review-list">' + reviewQuestions.map(function (q) { return questionCard(q, attempt, true); }).join('') + '</div>' +
        '<button class="btn btn-primary btn-block" data-hsk2-action="retake">Пройти экзамен заново</button>';
    }
    startHsk2Ticker();
    const answered = Object.keys(attempt.answers || {}).length;
    const listeningQs = exam.questions.filter(function (q) { return q.section === 'listening'; });
    const readingQs = exam.questions.filter(function (q) { return q.section === 'reading'; });
    const audioPanel = exam.audio && exam.audio.src
      ? '<audio controls preload="metadata" src="' + htmlEscape(exam.audio.src) + '"></audio>'
      : '<p class="soft">Оригинальная запись H20901 доступна в плеере выше.</p>';
    return '<div class="hsk-run-top"><a class="btn btn-ghost" href="#/exam/2">← HSK 2</a><div class="hsk-run-title"><b>HSK 2 · H20901</b><span>模拟考试 · HSK 2.0</span></div><div class="hsk-timer"><small>⏱ Осталось</small><b id="hsk-time-left">' + timeText((attempt.deadline - Date.now()) / 1000) + '</b></div></div>' +
      '<div class="hsk-run-progress"><span style="width:' + Math.round(answered / 60 * 100) + '%"></span></div><div class="hsk-run-count" id="hsk-run-count">' + answered + '/60 ответов заполнено</div>' +
      '<section class="hsk-audio-panel card"><div><b>🎧 听力 · Listening</b><p class="soft">H20901 · 35 заданий</p></div>' + audioPanel + '</section>' +
      '<div class="hsk-section-divider"><span>听力 · LISTENING</span><span>1–35</span></div>' + listeningQs.map(function (q) { return questionCard(q, attempt, false); }).join('') +
      '<div class="hsk-section-divider"><span>阅读 · READING</span><span>36–60</span></div>' + readingQs.map(function (q) { return questionCard(q, attempt, false); }).join('') +
      '<section class="hsk-submit-panel card"><b>Готов завершить экзамен?</b><p class="soft">После отправки изменить ответы будет нельзя.</p><button class="btn btn-primary btn-lg btn-block" data-hsk2-action="submit">Завершить экзамен · 提交试卷</button></section>';
  }

  const HSK3_KEY = 'bao_hsk_attempt_H31001';
  let hsk3ExamCache = null;
  let hsk3Ticker = null;
  async function loadHsk3Exam() {
    if (hsk3ExamCache) return hsk3ExamCache;
    const response = await fetch('/api/exams/H31001', { credentials: 'same-origin', cache: 'no-cache' });
    if (!response.ok) throw new Error('HSK3_DATA_NOT_FOUND');
    hsk3ExamCache = await response.json();
    return hsk3ExamCache;
  }
  function readHsk3Attempt() {
    try { return JSON.parse(localStorage.getItem(HSK3_KEY) || 'null'); } catch (_) { return null; }
  }
  function saveHsk3Attempt(attempt) { localStorage.setItem(HSK3_KEY, JSON.stringify(attempt)); }
  async function finishHsk3(auto) {
    const attempt = readHsk3Attempt();
    if (!attempt || attempt.submittedAt) return;
    const response = await fetch('/api/exams/H31001/submit', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: attempt.answers || {}, startedAt: attempt.startedAt, autoSubmitted: Boolean(auto) })
    });
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error || 'HSK3_SUBMIT_FAILED');
    Object.assign(attempt, { submittedAt: Date.now(), correct: result.correct, score: result.score, review: result.review || [], attemptId: result.attemptId || null, autoSubmitted: Boolean(auto) });
    saveHsk3Attempt(attempt);
    if (hsk3Ticker) clearInterval(hsk3Ticker);
    hsk3Ticker = null;
    location.hash = '#/exam-result/H31001';
  }
  function startHsk3Ticker() {
    if (hsk3Ticker) clearInterval(hsk3Ticker);
    function tick() {
      const attempt = readHsk3Attempt();
      if (!attempt || attempt.submittedAt) { if (hsk3Ticker) clearInterval(hsk3Ticker); hsk3Ticker = null; return; }
      const left = Math.ceil((attempt.deadline - Date.now()) / 1000);
      const node = document.getElementById('hsk-time-left');
      if (node) node.textContent = timeText(left);
      if (left <= 0) finishHsk3(true).catch(showExamError);
    }
    tick(); hsk3Ticker = setInterval(tick, 1000);
  }
  function renderHsk3Question(q, attempt, review) {
    const selected = attempt.answers[q.id] || '';
    const writing = q.section === 'writing';
    let body = '';
    if (writing) {
      body = '<input class="hsk3-text-answer" type="text" maxlength="120" autocomplete="off" placeholder="Введите ответ на китайском" value="' + htmlEscape(selected) + '"' +
        (review ? ' disabled' : ' data-hsk3-input="' + q.id + '"') + ' />';
    } else {
      body = '<div class="hsk-answer-options ' + (q.type === 'boolean' ? 'is-binary' : '') + '">' + (q.options || []).map(function (value) {
        const key = q.type === 'boolean' ? value : value.split(' ')[0];
        const label = q.type === 'boolean' ? (value === 'true' ? '✓ Верно / 对' : '✕ Неверно / 错') : value;
        const chosen = selected === key;
        return '<button type="button" class="hsk-answer-option ' + (chosen ? 'is-selected ' : '') + (review && q.correct === key ? 'is-correct ' : '') + (review && chosen && q.correct !== key ? 'is-wrong' : '') + '"' +
          (review ? ' disabled' : ' data-hsk3-answer="' + q.id + '" data-answer="' + htmlEscape(key) + '"') + '><span class="hsk-option-key">' + htmlEscape(key) + '</span><span>' + htmlEscape(label) + '</span></button>';
      }).join('') + '</div>';
    }
    const audio = q.section === 'listening' && q.transcript && !review
      ? '<button type="button" class="btn btn-ghost hsk-play-question" data-hsk-action="play-audio" data-audio-text="' + htmlEscape(q.transcript) + '">🔈 听一遍 · Прослушать текст</button>' : '';
    const optionText = q.optionText ? '<div class="hsk-visual-note">' + htmlEscape(q.optionText).replace(/;\s*/g, '<br>') + '</div>' : '';
    return '<article class="hsk-question-card card"><div class="hsk-question-top"><span>' + (q.section === 'listening' ? '听力' : q.section === 'reading' ? '阅读' : '书写') + ' · 第 ' + q.id + ' 题</span><span class="hsk-question-type">Part ' + q.part + '</span></div><p class="hsk-question-prompt">' + htmlEscape(q.prompt) + '</p>' + audio + optionText + body +
      (review ? '<div class="hsk-answer-summary">你的答案：<b>' + htmlEscape(selected || '—') + '</b> · 正确答案：<b>' + htmlEscape(q.correct) + '</b></div>' : '') + '</article>';
  }
  async function renderHsk3(route) {
    activeExamId = 'H31001';
    const exam = await loadHsk3Exam();
    if (route.name === 'exam') {
      return header('HSK 3 · Экзамены', 'Официальный формат HSK 2.0 · H31001', '#/exam') +
        '<div class="hsk-level-summary card"><div><span class="eyebrow">HSK 2.0</span><h2>HSK 3</h2><p class="soft">听力 · 阅读 · 书写</p></div><div class="hsk-summary-time"><b>90</b><span>минут</span></div></div>' +
        '<div class="hsk-exam-list"><a class="hsk-exam-card card" href="#/exam-detail/H31001"><div class="hsk-exam-number">01</div><div class="grow"><b>HSK 3 模拟考试 01</b><span>H31001 · 80 вопросов · 90 мин.</span><small>Listening · Reading · Writing</small></div><span class="hsk-card-arrow">›</span></a></div>';
    }
    if (route.name === 'exam-detail') {
      return header('HSK 3 · 模拟考试', 'HSK 2.0 · H31001', '#/exam/3') +
        '<section class="hsk-exam-detail card"><div class="hsk-detail-icon">📝</div><div class="eyebrow">EXAM SAMPLE · H31001</div><h2>HSK 3 模拟考试 01</h2><div class="hsk-stats"><div><b>80</b><span>Вопросов</span></div><div><b>90 мин.</b><span>Время</span></div><div><b>300</b><span>Баллов</span></div></div><div class="hsk-detail-sections"><span>🎧 听力 · 40 · 35 min</span><span>📖 阅读 · 30 · 30 min</span><span>✍️ 书写 · 10 · 15 min</span></div><div class="notice blue hsk-notice"><span>ℹ️</span><div>Вопросы и ключи перенесены из H31001. Оригинальный MP3 и PDF пока не подключены. Для аудирования доступен текстовый режим с озвучиванием устройства; задания с картинками A–F пока требуют оригинальный PDF.</div></div><button class="btn btn-primary btn-lg btn-block" data-hsk3-action="start">开始考试 · Начать экзамен</button></section>';
    }
    const attempt = readHsk3Attempt();
    if (!attempt) return '<section class="card hsk-exam-detail"><h2>Экзамен не найден</h2><a class="btn btn-primary" href="#/exam/3">К списку экзаменов</a></section>';
    const reviewMode = route.name === 'exam-result' || Boolean(attempt.submittedAt);
    if (reviewMode) {
      if (hsk3Ticker) clearInterval(hsk3Ticker); hsk3Ticker = null;
      const reviews = {}; (attempt.review || []).forEach(function (r) { reviews[r.id] = r; });
      const qs = exam.questions.map(function (q) { return Object.assign({}, q, { correct: reviews[q.id] ? reviews[q.id].correct : q.correct }); });
      const pct = Math.round(attempt.correct / 80 * 100);
      const sectionCount = function (name) { return qs.filter(function (q) { return q.section === name && reviews[q.id] && reviews[q.id].isCorrect; }).length; };
      return header('HSK 3 · 成绩报告', 'H31001 · ' + new Date(attempt.submittedAt).toLocaleString(), '#/exam/3') +
        '<section class="hsk-result-hero card"><div class="hsk-result-score">' + attempt.score + '<small>/ 300</small></div><h2>' + (attempt.score >= 180 ? 'Экзамен сдан' : 'Нужно повторить материал') + '</h2><p class="soft">' + attempt.correct + ' / 80 правильных ответов · ' + pct + '%</p><div class="hsk-result-bar"><span style="width:' + pct + '%"></span></div><div class="hsk-result-meta"><span>听力: ' + sectionCount('listening') + '/40</span><span>阅读: ' + sectionCount('reading') + '/30</span><span>书写: ' + sectionCount('writing') + '/10</span></div></section>' +
        '<div class="hsk-review-list">' + qs.map(function (q) { return renderHsk3Question(q, attempt, true); }).join('') + '</div><button class="btn btn-primary btn-block" data-hsk3-action="retake">Пройти экзамен заново</button>';
    }
    startHsk3Ticker();
    const answered = Object.keys(attempt.answers || {}).length;
    const listening = exam.questions.filter(function (q) { return q.section === 'listening'; });
    const reading = exam.questions.filter(function (q) { return q.section === 'reading'; });
    const writing = exam.questions.filter(function (q) { return q.section === 'writing'; });
    const group = function (name, qs, range) { return '<div class="hsk-section-divider"><span>' + name + '</span><span>' + range + '</span></div>' + qs.map(function (q) { return renderHsk3Question(q, attempt, false); }).join(''); };
    return '<div class="hsk-run-top"><a class="btn btn-ghost" href="#/exam/3">← HSK 3</a><div class="hsk-run-title"><b>HSK 3 · H31001</b><span>模拟考试 · HSK 2.0</span></div><div class="hsk-timer"><small>⏱ Осталось</small><b id="hsk-time-left">' + timeText((attempt.deadline-Date.now())/1000) + '</b></div></div>' +
      '<div class="hsk-run-progress"><span style="width:' + Math.round(answered/80*100) + '%"></span></div><div class="hsk-run-count" id="hsk-run-count">' + answered + '/80 ответов заполнено</div>' +
      group('听力 · LISTENING',listening,'1–40') + group('阅读 · READING',reading,'41–70') + group('书写 · WRITING',writing,'71–80') +
      '<section class="hsk-submit-panel card"><b>Готов завершить экзамен?</b><p class="soft">После отправки изменить ответы будет нельзя.</p><button class="btn btn-primary btn-lg btn-block" data-hsk3-action="submit">Завершить экзамен · 提交试卷</button></section>';
  }
  const HSK4_KEY = 'bao_hsk_attempt_H41001';
  let hsk4ExamCache = null;
  let hsk4Ticker = null;
  async function loadHsk4Exam() {
    if (hsk4ExamCache) return hsk4ExamCache;
    const response = await fetch('/api/exams/H41001', { credentials: 'same-origin', cache: 'no-cache' });
    if (!response.ok) throw new Error('HSK4_DATA_NOT_FOUND');
    hsk4ExamCache = await response.json();
    if (hsk4ExamCache.audio) { try { const audioResponse = await fetch('/api/hsk-audio/H41001', { credentials: 'same-origin', cache: 'no-store' }); if (audioResponse.ok) { const audioData = await audioResponse.json(); hsk4ExamCache.audio.src = audioData.url || ''; } } catch (_) {} }
    return hsk4ExamCache;
  }
  function readHsk4Attempt() {
    try { return JSON.parse(localStorage.getItem(HSK4_KEY) || 'null'); } catch (_) { return null; }
  }
  function saveHsk4Attempt(attempt) { localStorage.setItem(HSK4_KEY, JSON.stringify(attempt)); }
  async function finishHsk4(auto) {
    const attempt = readHsk4Attempt();
    if (!attempt || attempt.submittedAt) return;
    const response = await fetch('/api/exams/H41001/submit', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: attempt.answers || {}, startedAt: attempt.startedAt, autoSubmitted: Boolean(auto) })
    });
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error || 'HSK4_SUBMIT_FAILED');
    Object.assign(attempt, { submittedAt: Date.now(), correct: result.correct, score: result.score, review: result.review || [], attemptId: result.attemptId || null, autoSubmitted: Boolean(auto) });
    saveHsk4Attempt(attempt);
    if (hsk4Ticker) clearInterval(hsk4Ticker);
    hsk4Ticker = null;
    location.hash = '#/exam-result/H41001';
  }
  function startHsk4Ticker() {
    if (hsk4Ticker) clearInterval(hsk4Ticker);
    function tick() {
      const attempt = readHsk4Attempt();
      if (!attempt || attempt.submittedAt) { if (hsk4Ticker) clearInterval(hsk4Ticker); hsk4Ticker = null; return; }
      const left = Math.ceil((attempt.deadline - Date.now()) / 1000);
      const node = document.getElementById('hsk-time-left');
      if (node) node.textContent = timeText(left);
      if (left <= 0) finishHsk4(true).catch(showExamError);
    }
    tick(); hsk4Ticker = setInterval(tick, 1000);
  }
  function renderHsk4Question(q, attempt, review) {
    const selected = attempt.answers[q.id] || '';
    const writing = q.section === 'writing';
    let body = '';
    if (writing) {
      body = '<input class="hsk4-text-answer" type="text" maxlength="120" autocomplete="off" placeholder="Введите ответ на китайском" value="' + htmlEscape(selected) + '"' +
        (review ? ' disabled' : ' data-hsk4-input="' + q.id + '"') + ' />';
    } else {
      body = '<div class="hsk-answer-options ' + (q.type === 'boolean' ? 'is-binary' : '') + '">' + (q.options || []).map(function (value) {
        const key = q.type === 'boolean' ? value : value.split(' ')[0];
        const label = q.type === 'boolean' ? (value === 'true' ? '✓ Верно / 对' : '✕ Неверно / 错') : value;
        const chosen = selected === key;
        return '<button type="button" class="hsk-answer-option ' + (chosen ? 'is-selected ' : '') + (review && q.correct === key ? 'is-correct ' : '') + (review && chosen && q.correct !== key ? 'is-wrong' : '') + '"' +
          (review ? ' disabled' : ' data-hsk4-answer="' + q.id + '" data-answer="' + htmlEscape(key) + '"') + '><span class="hsk-option-key">' + htmlEscape(key) + '</span><span>' + htmlEscape(label) + '</span></button>';
      }).join('') + '</div>';
    }
    const audio = q.section === 'listening' && q.transcript && !review
      ? '<button type="button" class="btn btn-ghost hsk-play-question" data-hsk-action="play-audio" data-audio-text="' + htmlEscape(q.transcript) + '">🔈 听一遍 · Прослушать текст</button>' : '';
    return '<article class="hsk-question-card card"><div class="hsk-question-top"><span>' + (q.section === 'listening' ? '听力' : q.section === 'reading' ? '阅读' : '书写') + ' · 第 ' + q.id + ' 题</span><span class="hsk-question-type">Part ' + q.part + '</span></div><p class="hsk-question-prompt">' + htmlEscape(q.prompt) + '</p>' + audio + body +
      (review ? '<div class="hsk-answer-summary">你的答案：<b>' + htmlEscape(selected || '—') + '</b> · 正确答案：<b>' + htmlEscape(q.correct) + '</b></div>' : '') + '</article>';
  }
  async function renderHsk4(route) {
    activeExamId = 'H41001';
    const exam = await loadHsk4Exam();
    if (route.name === 'exam') {
      return header('HSK 4 · Экзамены', 'Официальный формат HSK 2.0 · H41001', '#/exam') +
        '<div class="hsk-level-summary card"><div><span class="eyebrow">HSK 2.0</span><h2>HSK 4</h2><p class="soft">听力 · 阅读 · 书写</p></div><div class="hsk-summary-time"><b>105</b><span>минут</span></div></div>' +
        '<div class="hsk-exam-list"><a class="hsk-exam-card card" href="#/exam-detail/H41001"><div class="hsk-exam-number">01</div><div class="grow"><b>HSK 4 模拟考试 01</b><span>H41001 · 100 вопросов · 105 мин.</span><small>Listening · Reading · Writing</small></div><span class="hsk-card-arrow">›</span></a></div>';
    }
    if (route.name === 'exam-detail') {
      return header('HSK 4 · 模拟考试', 'HSK 2.0 · H41001', '#/exam/4') +
        '<section class="hsk-exam-detail card"><div class="hsk-detail-icon">📝</div><div class="eyebrow">EXAM SAMPLE · H41001</div><h2>HSK 4 模拟考试 01</h2><div class="hsk-stats"><div><b>100</b><span>Вопросов</span></div><div><b>105 мин.</b><span>Время</span></div><div><b>300</b><span>Баллов</span></div></div><div class="hsk-detail-sections"><span>🎧 听力 · 45 · 30 min</span><span>📖 阅读 · 40 · 40 min</span><span>✍️ 书写 · 15 · 25 min</span></div><div class="notice blue hsk-notice"><span>ℹ️</span><div>Вопросы и ключи перенесены из H41001. Оригинальное аудио H41001 подключено. Для аудирования доступен текстовый режим с озвучиванием устройства; задания с картинками A–F пока требуют оригинальный PDF.</div></div><button class="btn btn-primary btn-lg btn-block" data-hsk4-action="start">开始考试 · Начать экзамен</button></section>';
    }
    const attempt = readHsk4Attempt();
    if (!attempt) return '<section class="card hsk-exam-detail"><h2>Экзамен не найден</h2><a class="btn btn-primary" href="#/exam/4">К списку экзаменов</a></section>';
    const reviewMode = route.name === 'exam-result' || Boolean(attempt.submittedAt);
    if (reviewMode) {
      if (hsk4Ticker) clearInterval(hsk4Ticker); hsk4Ticker = null;
      const reviews = {}; (attempt.review || []).forEach(function (r) { reviews[r.id] = r; });
      const qs = exam.questions.map(function (q) { return Object.assign({}, q, { correct: reviews[q.id] ? reviews[q.id].correct : q.correct }); });
      const pct = Math.round(attempt.correct / 100 * 100);
      const sectionCount = function (name) { return qs.filter(function (q) { return q.section === name && reviews[q.id] && reviews[q.id].isCorrect; }).length; };
      return header('HSK 4 · 成绩报告', 'H41001 · ' + new Date(attempt.submittedAt).toLocaleString(), '#/exam/4') +
        '<section class="hsk-result-hero card"><div class="hsk-result-score">' + attempt.score + '<small>/ 300</small></div><h2>' + (attempt.score >= 180 ? 'Экзамен сдан' : 'Нужно повторить материал') + '</h2><p class="soft">' + attempt.correct + ' / 100 правильных ответов · ' + pct + '%</p><div class="hsk-result-bar"><span style="width:' + pct + '%"></span></div><div class="hsk-result-meta"><span>听力: ' + sectionCount('listening') + '/45</span><span>阅读: ' + sectionCount('reading') + '/40</span><span>书写: ' + sectionCount('writing') + '/15</span></div></section>' +
        '<div class="hsk-review-list">' + qs.map(function (q) { return renderHsk4Question(q, attempt, true); }).join('') + '</div><button class="btn btn-primary btn-block" data-hsk4-action="retake">Пройти экзамен заново</button>';
    }
    startHsk4Ticker();
    const answered = Object.keys(attempt.answers || {}).length;
    const listening = exam.questions.filter(function (q) { return q.section === 'listening'; });
    const reading = exam.questions.filter(function (q) { return q.section === 'reading'; });
    const writing = exam.questions.filter(function (q) { return q.section === 'writing'; });
    const audioPanel = exam.audio && exam.audio.src ? '<audio controls preload="metadata" src="' + htmlEscape(exam.audio.src) + '"></audio>' : '<p class="soft">Аудио H41001 загружается.</p>';
    const group = function (name, qs, range) { return '<div class="hsk-section-divider"><span>' + name + '</span><span>' + range + '</span></div>' + qs.map(function (q) { return renderHsk4Question(q, attempt, false); }).join(''); };
    return '<div class="hsk-run-top"><a class="btn btn-ghost" href="#/exam/4">← HSK 4</a><div class="hsk-run-title"><b>HSK 4 · H41001</b><span>模拟考试 · HSK 2.0</span></div><div class="hsk-timer"><small>⏱ Осталось</small><b id="hsk-time-left">' + timeText((attempt.deadline-Date.now())/1000) + '</b></div></div>' +
      '<div class="hsk-run-progress"><span style="width:' + Math.round(answered/100*100) + '%"></span></div><div class="hsk-run-count" id="hsk-run-count">' + answered + '/100 ответов заполнено</div>' +
      '<section class="hsk-audio-panel card"><div><b>🎧 听力 · Listening</b><p class="soft">H41001 · 45 заданий</p></div>' + audioPanel + '</section>' + group('听力 · LISTENING',listening,'1–45') + group('阅读 · READING',reading,'46–85') + group('书写 · WRITING',writing,'86–100') +
      '<section class="hsk-submit-panel card"><b>Готов завершить экзамен?</b><p class="soft">После отправки изменить ответы будет нельзя.</p><button class="btn btn-primary btn-lg btn-block" data-hsk4-action="submit">Завершить экзамен · 提交试卷</button></section>';
  }
  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-hsk3-action], [data-hsk3-answer]');
    if (!button) return;
    if (button.dataset.hsk3Action === 'start') {
      const old = readHsk3Attempt();
      if (old && !old.submittedAt && old.deadline > Date.now()) { location.hash = '#/exam-run/H31001'; return; }
      saveHsk3Attempt({ examId:'H31001', startedAt:Date.now(), deadline:Date.now()+90*60*1000, answers:{}, submittedAt:null });
      location.hash = '#/exam-run/H31001';
    } else if (button.dataset.hsk3Action === 'submit') {
      if (window.confirm('Завершить экзамен? После отправки ответы нельзя изменить.')) finishHsk3(false).catch(showExamError);
    } else if (button.dataset.hsk3Action === 'retake') {
      localStorage.removeItem(HSK3_KEY); location.hash = '#/exam-detail/H31001';
    } else if (button.hasAttribute('data-hsk3-answer')) {
      const a = readHsk3Attempt(); if (!a || a.submittedAt || a.deadline <= Date.now()) return;
      a.answers = a.answers || {}; a.answers[Number(button.dataset.hsk3Answer)] = button.dataset.answer; saveHsk3Attempt(a);
      const card = button.closest('.hsk-question-card'); if (card) card.querySelectorAll('.hsk-answer-option').forEach(function(n){n.classList.toggle('is-selected',n===button);});
      const count = Object.keys(a.answers).length; const bar = document.querySelector('.hsk-run-progress span'); if (bar) bar.style.width = Math.round(count/80*100)+'%';
      const label = document.getElementById('hsk-run-count'); if (label) label.textContent = count+'/80 ответов заполнено';
    }
  });
  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-hsk4-action], [data-hsk4-answer]');
    if (!button) return;
    if (button.dataset.hsk4Action === 'start') {
      const old = readHsk4Attempt();
      if (old && !old.submittedAt && old.deadline > Date.now()) { location.hash = '#/exam-run/H41001'; return; }
      saveHsk4Attempt({ examId:'H41001', startedAt:Date.now(), deadline:Date.now()+105*60*1000, answers:{}, submittedAt:null });
      location.hash = '#/exam-run/H41001';
    } else if (button.dataset.hsk4Action === 'submit') {
      if (window.confirm('Завершить экзамен? После отправки ответы нельзя изменить.')) finishHsk4(false).catch(showExamError);
    } else if (button.dataset.hsk4Action === 'retake') {
      localStorage.removeItem(HSK4_KEY); location.hash = '#/exam-detail/H41001';
    } else if (button.hasAttribute('data-hsk4-answer')) {
      const a = readHsk4Attempt(); if (!a || a.submittedAt || a.deadline <= Date.now()) return;
      a.answers = a.answers || {}; a.answers[Number(button.dataset.hsk4Answer)] = button.dataset.answer; saveHsk4Attempt(a);
      const card = button.closest('.hsk-question-card'); if (card) card.querySelectorAll('.hsk-answer-option').forEach(function(n){n.classList.toggle('is-selected',n===button);});
      const count = Object.keys(a.answers).length; const bar = document.querySelector('.hsk-run-progress span'); if (bar) bar.style.width = Math.round(count/100*100)+'%';
      const label = document.getElementById('hsk-run-count'); if (label) label.textContent = count+'/100 ответов заполнено';
    }
  });
  document.addEventListener('input', function (event) {
    const input = event.target.closest('[data-hsk4-input]'); if (!input) return;
    const a = readHsk4Attempt(); if (!a || a.submittedAt || a.deadline <= Date.now()) return;
    a.answers = a.answers || {}; a.answers[Number(input.dataset.hsk4Input)] = input.value.trim(); saveHsk4Attempt(a);
    const label = document.getElementById('hsk-run-count'); if (label) label.textContent = Object.keys(a.answers).filter(function(k){return a.answers[k];}).length+'/100 ответов заполнено';
  });

  const HSK5_KEY = 'bao_hsk_attempt_H51001';
  let hsk5ExamCache = null;
  let hsk5Ticker = null;
  async function loadHsk5Exam() {
    if (hsk5ExamCache) return hsk5ExamCache;
    const response = await fetch('/api/exams/H51001', { credentials: 'same-origin', cache: 'no-cache' });
    if (!response.ok) throw new Error('HSK5_DATA_NOT_FOUND');
    hsk5ExamCache = await response.json();
    if (hsk5ExamCache.audio) { try { const audioResponse = await fetch('/api/hsk-audio/H51001', { credentials: 'same-origin', cache: 'no-store' }); if (audioResponse.ok) { const audioData = await audioResponse.json(); hsk5ExamCache.audio.src = audioData.url || ''; } } catch (_) {} }
    return hsk5ExamCache;
  }
  function readHsk5Attempt() {
    try { return JSON.parse(localStorage.getItem(HSK5_KEY) || 'null'); } catch (_) { return null; }
  }
  function saveHsk5Attempt(attempt) { localStorage.setItem(HSK5_KEY, JSON.stringify(attempt)); }
  async function finishHsk5(auto) {
    const attempt = readHsk5Attempt();
    if (!attempt || attempt.submittedAt) return;
    const response = await fetch('/api/exams/H51001/submit', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ answers: attempt.answers || {}, startedAt: attempt.startedAt, autoSubmitted: Boolean(auto) })
    });
    const result = await response.json().catch(function () { return {}; });
    if (!response.ok) throw new Error(result.error || 'HSK5_SUBMIT_FAILED');
    Object.assign(attempt, { submittedAt: Date.now(), correct: result.correct, score: result.score, review: result.review || [], attemptId: result.attemptId || null, autoSubmitted: Boolean(auto) });
    saveHsk5Attempt(attempt);
    if (hsk5Ticker) clearInterval(hsk5Ticker);
    hsk5Ticker = null;
    location.hash = '#/exam-result/H51001';
  }
  function startHsk5Ticker() {
    if (hsk5Ticker) clearInterval(hsk5Ticker);
    function tick() {
      const attempt = readHsk5Attempt();
      if (!attempt || attempt.submittedAt) { if (hsk5Ticker) clearInterval(hsk5Ticker); hsk5Ticker = null; return; }
      const left = Math.ceil((attempt.deadline - Date.now()) / 1000);
      const node = document.getElementById('hsk-time-left');
      if (node) node.textContent = timeText(left);
      if (left <= 0) finishHsk5(true).catch(showExamError);
    }
    tick(); hsk5Ticker = setInterval(tick, 1000);
  }
  function renderHsk5Question(q, attempt, review) {
    const selected = attempt.answers[q.id] || '';
    const optionLabels = Object.fromEntries(String(q.optionText || '').split(';').map(function (item) { const i = item.indexOf(' '); return i > 0 ? [item.slice(0, i), item.slice(i + 1)] : ['', '']; }).filter(function (item) { return item[0]; }));
    const writing = q.section === 'writing';
    let body = '';
    if (writing) {
      body = q.type === 'essay' ? '<textarea class="hsk5-text-answer" rows="5" maxlength="1200" placeholder="请写一篇80字左右的短文"' + (review ? ' disabled' : ' data-hsk5-input="' + q.id + '"') + '>' + htmlEscape(selected) + '</textarea>' : '<input class="hsk5-text-answer" type="text" maxlength="120" autocomplete="off" placeholder="Введите ответ на китайском" value="' + htmlEscape(selected) + '"' + (review ? ' disabled' : ' data-hsk5-input="' + q.id + '"') + ' />';
    } else {
      body = '<div class="hsk-answer-options ' + (q.type === 'boolean' ? 'is-binary' : '') + '">' + (q.options || []).map(function (value) {
        const key = q.type === 'boolean' ? value : value.split(' ')[0];
        const label = q.type === 'boolean' ? (value === 'true' ? '✓ Верно / 对' : '✕ Неверно / 错') : (optionLabels[value] || value);
        const chosen = selected === key;
        return '<button type="button" class="hsk-answer-option ' + (chosen ? 'is-selected ' : '') + (review && q.correct === key ? 'is-correct ' : '') + (review && chosen && q.correct !== key ? 'is-wrong' : '') + '"' +
          (review ? ' disabled' : ' data-hsk5-answer="' + q.id + '" data-answer="' + htmlEscape(key) + '"') + '><span class="hsk-option-key">' + htmlEscape(key) + '</span><span>' + htmlEscape(label) + '</span></button>';
      }).join('') + '</div>';
    }
    const audio = q.section === 'listening' && q.transcript && !review
      ? '<button type="button" class="btn btn-ghost hsk-play-question" data-hsk-action="play-audio" data-audio-text="' + htmlEscape(q.transcript) + '">🔈 听一遍 · Прослушать текст</button>' : '';
    return '<article class="hsk-question-card card"><div class="hsk-question-top"><span>' + (q.section === 'listening' ? '听力' : q.section === 'reading' ? '阅读' : '书写') + ' · 第 ' + q.id + ' 题</span><span class="hsk-question-type">Part ' + q.part + '</span></div><p class="hsk-question-prompt">' + htmlEscape(q.prompt) + '</p>' + audio + body +
      (review ? '<div class="hsk-answer-summary">你的答案：<b>' + htmlEscape(selected || '—') + '</b> · ' + (q.manualReview ? '<b>Ожидает ручной проверки</b>' : '正确答案：<b>' + htmlEscape(q.correct) + '</b>') + '</div>' : '') + '</article>';
  }
  async function renderHsk5(route) {
    activeExamId = 'H51001';
    const exam = await loadHsk5Exam();
    if (route.name === 'exam') {
      return header('HSK 5 · Экзамены', 'Официальный формат HSK 2.0 · H51001', '#/exam') +
        '<div class="hsk-level-summary card"><div><span class="eyebrow">HSK 2.0</span><h2>HSK 5</h2><p class="soft">听力 · 阅读 · 书写</p></div><div class="hsk-summary-time"><b>125</b><span>минут</span></div></div>' +
        '<div class="hsk-exam-list"><a class="hsk-exam-card card" href="#/exam-detail/H51001"><div class="hsk-exam-number">01</div><div class="grow"><b>HSK 5 模拟考试 01</b><span>H51001 · 100 вопросов · 125 мин.</span><small>Listening · Reading · Writing</small></div><span class="hsk-card-arrow">›</span></a></div>';
    }
    if (route.name === 'exam-detail') {
      return header('HSK 5 · 模拟考试', 'HSK 2.0 · H51001', '#/exam/5') +
        '<section class="hsk-exam-detail card"><div class="hsk-detail-icon">📝</div><div class="eyebrow">EXAM SAMPLE · H51001</div><h2>HSK 5 模拟考试 01</h2><div class="hsk-stats"><div><b>100</b><span>Вопросов</span></div><div><b>125 мин.</b><span>Время</span></div><div><b>300</b><span>Баллов</span></div></div><div class="hsk-detail-sections"><span>🎧 听力 · 45 · 30 min</span><span>📖 阅读 · 45 · 45 min</span><span>✍️ 书写 · 10 · 40 min</span></div><div class="notice blue hsk-notice"><span>ℹ️</span><div>Вопросы и ключи перенесены из H51001. Оригинальное аудио H51001 подключено. Для аудирования доступен текстовый режим с озвучиванием устройства; задания с картинками A–F пока требуют оригинальный PDF.</div></div><button class="btn btn-primary btn-lg btn-block" data-hsk5-action="start">开始考试 · Начать экзамен</button></section>';
    }
    const attempt = readHsk5Attempt();
    if (!attempt) return '<section class="card hsk-exam-detail"><h2>Экзамен не найден</h2><a class="btn btn-primary" href="#/exam/5">К списку экзаменов</a></section>';
    const reviewMode = route.name === 'exam-result' || Boolean(attempt.submittedAt);
    if (reviewMode) {
      if (hsk5Ticker) clearInterval(hsk5Ticker); hsk5Ticker = null;
      const reviews = {}; (attempt.review || []).forEach(function (r) { reviews[r.id] = r; });
      const qs = exam.questions.map(function (q) { return Object.assign({}, q, { correct: reviews[q.id] ? reviews[q.id].correct : q.correct }); });
      const pct = Math.round(attempt.correct / 100 * 100);
      const sectionCount = function (name) { return qs.filter(function (q) { return q.section === name && reviews[q.id] && reviews[q.id].isCorrect; }).length; };
      return header('HSK 5 · 成绩报告', 'H51001 · ' + new Date(attempt.submittedAt).toLocaleString(), '#/exam/5') +
        '<section class="hsk-result-hero card"><div class="hsk-result-score">' + attempt.score + '<small>/ 300</small></div><h2>' + (attempt.score >= 180 ? 'Экзамен сдан' : 'Нужно повторить материал') + '</h2><p class="soft">' + attempt.correct + ' / 100 правильных ответов · ' + pct + '%</p><div class="hsk-result-bar"><span style="width:' + pct + '%"></span></div><div class="hsk-result-meta"><span>听力: ' + sectionCount('listening') + '/45</span><span>阅读: ' + sectionCount('reading') + '/40</span><span>书写: ' + sectionCount('writing') + '/15</span></div></section>' +
        '<div class="hsk-review-list">' + qs.map(function (q) { return renderHsk5Question(q, attempt, true); }).join('') + '</div><button class="btn btn-primary btn-block" data-hsk5-action="retake">Пройти экзамен заново</button>';
    }
    startHsk5Ticker();
    const answered = Object.keys(attempt.answers || {}).length;
    const listening = exam.questions.filter(function (q) { return q.section === 'listening'; });
    const reading = exam.questions.filter(function (q) { return q.section === 'reading'; });
    const writing = exam.questions.filter(function (q) { return q.section === 'writing'; });
    const audioPanel = exam.audio && exam.audio.src ? '<audio controls preload="metadata" src="' + htmlEscape(exam.audio.src) + '"></audio>' : '<p class="soft">Аудио H51001 загружается.</p>';
    const group = function (name, qs, range) { return '<div class="hsk-section-divider"><span>' + name + '</span><span>' + range + '</span></div>' + qs.map(function (q) { return renderHsk5Question(q, attempt, false); }).join(''); };
    return '<div class="hsk-run-top"><a class="btn btn-ghost" href="#/exam/5">← HSK 5</a><div class="hsk-run-title"><b>HSK 5 · H51001</b><span>模拟考试 · HSK 2.0</span></div><div class="hsk-timer"><small>⏱ Осталось</small><b id="hsk-time-left">' + timeText((attempt.deadline-Date.now())/1000) + '</b></div></div>' +
      '<div class="hsk-run-progress"><span style="width:' + Math.round(answered/100*100) + '%"></span></div><div class="hsk-run-count" id="hsk-run-count">' + answered + '/100 ответов заполнено</div>' +
      '<section class="hsk-audio-panel card"><div><b>🎧 听力 · Listening</b><p class="soft">H51001 · 45 заданий</p></div>' + audioPanel + '</section>' + group('听力 · LISTENING',listening,'1–45') + group('阅读 · READING',reading,'46–90') + group('书写 · WRITING',writing,'91–100') +
      '<section class="hsk-submit-panel card"><b>Готов завершить экзамен?</b><p class="soft">После отправки изменить ответы будет нельзя.</p><button class="btn btn-primary btn-lg btn-block" data-hsk5-action="submit">Завершить экзамен · 提交试卷</button></section>';
  }
  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-hsk3-action], [data-hsk3-answer]');
    if (!button) return;
    if (button.dataset.hsk3Action === 'start') {
      const old = readHsk3Attempt();
      if (old && !old.submittedAt && old.deadline > Date.now()) { location.hash = '#/exam-run/H31001'; return; }
      saveHsk3Attempt({ examId:'H31001', startedAt:Date.now(), deadline:Date.now()+90*60*1000, answers:{}, submittedAt:null });
      location.hash = '#/exam-run/H31001';
    } else if (button.dataset.hsk3Action === 'submit') {
      if (window.confirm('Завершить экзамен? После отправки ответы нельзя изменить.')) finishHsk3(false).catch(showExamError);
    } else if (button.dataset.hsk3Action === 'retake') {
      localStorage.removeItem(HSK3_KEY); location.hash = '#/exam-detail/H31001';
    } else if (button.hasAttribute('data-hsk3-answer')) {
      const a = readHsk3Attempt(); if (!a || a.submittedAt || a.deadline <= Date.now()) return;
      a.answers = a.answers || {}; a.answers[Number(button.dataset.hsk3Answer)] = button.dataset.answer; saveHsk3Attempt(a);
      const card = button.closest('.hsk-question-card'); if (card) card.querySelectorAll('.hsk-answer-option').forEach(function(n){n.classList.toggle('is-selected',n===button);});
      const count = Object.keys(a.answers).length; const bar = document.querySelector('.hsk-run-progress span'); if (bar) bar.style.width = Math.round(count/80*100)+'%';
      const label = document.getElementById('hsk-run-count'); if (label) label.textContent = count+'/80 ответов заполнено';
    }
  });
  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-hsk5-action], [data-hsk5-answer]');
    if (!button) return;
    if (button.dataset.hsk5Action === 'start') {
      const old = readHsk5Attempt();
      if (old && !old.submittedAt && old.deadline > Date.now()) { location.hash = '#/exam-run/H51001'; return; }
      saveHsk5Attempt({ examId:'H51001', startedAt:Date.now(), deadline:Date.now()+125*60*1000, answers:{}, submittedAt:null });
      location.hash = '#/exam-run/H51001';
    } else if (button.dataset.hsk5Action === 'submit') {
      if (window.confirm('Завершить экзамен? После отправки ответы нельзя изменить.')) finishHsk5(false).catch(showExamError);
    } else if (button.dataset.hsk5Action === 'retake') {
      localStorage.removeItem(HSK5_KEY); location.hash = '#/exam-detail/H51001';
    } else if (button.hasAttribute('data-hsk5-answer')) {
      const a = readHsk5Attempt(); if (!a || a.submittedAt || a.deadline <= Date.now()) return;
      a.answers = a.answers || {}; a.answers[Number(button.dataset.hsk5Answer)] = button.dataset.answer; saveHsk5Attempt(a);
      const card = button.closest('.hsk-question-card'); if (card) card.querySelectorAll('.hsk-answer-option').forEach(function(n){n.classList.toggle('is-selected',n===button);});
      const count = Object.keys(a.answers).length; const bar = document.querySelector('.hsk-run-progress span'); if (bar) bar.style.width = Math.round(count/100*100)+'%';
      const label = document.getElementById('hsk-run-count'); if (label) label.textContent = count+'/100 ответов заполнено';
    }
  });
  document.addEventListener('input', function (event) {
    const input = event.target.closest('[data-hsk5-input]'); if (!input) return;
    const a = readHsk5Attempt(); if (!a || a.submittedAt || a.deadline <= Date.now()) return;
    a.answers = a.answers || {}; a.answers[Number(input.dataset.hsk3Input)] = input.value.trim(); saveHsk5Attempt(a);
    const label = document.getElementById('hsk-run-count'); if (label) label.textContent = Object.keys(a.answers).filter(function(k){return a.answers[k];}).length+'/100 ответов заполнено';
  });  document.addEventListener('input', function (event) {
    const input = event.target.closest('[data-hsk5-input]'); if (!input) return;
    const a = readHsk5Attempt(); if (!a || a.submittedAt || a.deadline <= Date.now()) return;
    a.answers = a.answers || {}; a.answers[Number(input.dataset.hsk5Input)] = input.value.trim(); saveHsk5Attempt(a);
    const label = document.getElementById('hsk-run-count'); if (label) label.textContent = Object.keys(a.answers).filter(function(k){return a.answers[k];}).length+'/100 ответов заполнено';
  });


  async function render(route) {
    if (route.name === 'exam' && route.arg === '2') return renderHsk2(route);
    if (route.arg === '3' || route.arg === 'H31001') return renderHsk3(route);
    if (route.arg === '4' || route.arg === 'H41001') return renderHsk4(route);
    if (route.arg === '5' || route.arg === 'H51001') return renderHsk5(route);
    if ((route.name === 'exam-detail' && route.arg === 'H41001') || ((route.name === 'exam-run' || route.name === 'exam-result') && route.arg === 'H41001')) return renderHsk4(route);
    if ((route.name === 'exam-detail' && route.arg === 'H51001') || ((route.name === 'exam-run' || route.name === 'exam-result') && route.arg === 'H51001')) return renderHsk5(route);
    if (route.arg === '4' || route.arg === 'H41001') return renderHsk4(route);
    if ((route.name === 'exam-detail' && route.arg === 'H41001') || ((route.name === 'exam-run' || route.name === 'exam-result') && route.arg === 'H41001')) return renderHsk4(route);
    if ((route.name === 'exam-detail' && route.arg === 'H20901') || ((route.name === 'exam-run' || route.name === 'exam-result') && route.arg === 'H20901')) return renderHsk2(route);
    activeExamId = 'H10901';
    const isRun = route.name === 'exam-run';
    const isResult = route.name === 'exam-result';
    const isHistory = route.name === 'exam-history';
    if (isHistory) {
      const response = await fetch('/api/exam-attempts', { credentials: 'same-origin', cache: 'no-store' });
      if (!response.ok) throw new Error('HSK_HISTORY_NOT_FOUND');
      const data = await response.json();
      const rows = data.attempts || [];
      return header('HSK · История экзаменов', 'Все отправленные попытки сохраняются в аккаунте.', '#/exam/1') +
        (rows.length ? '<div class="hsk-history-list">' + rows.map(function (row) {
          const date = new Date(row.submittedAt).toLocaleString();
          const isHsk2 = String(row.examId).indexOf('H2') === 0;
          const total = Number(row.totalQuestions) || (isHsk2 ? 60 : 40);
          return '<article class="hsk-history-row card"><div><b>HSK ' + (isHsk2 ? '2' : '1') + ' · ' + htmlEscape(row.examId) + '</b><small>' + htmlEscape(date) + '</small></div><div class="hsk-history-score"><b>' + row.score + '/200</b><small>' + row.correct + '/' + total + ' · ' + (row.passed ? 'Сдан' : 'Не сдан') + '</small></div></article>';
        }).join('') + '</div>' : '<section class="card hsk-exam-detail"><h2>Пока нет завершённых экзаменов</h2><p class="soft">После первой отправки результат появится здесь.</p><a class="btn btn-primary" href="#/exam/1">Открыть HSK 1</a></section>');
    }
    if (isRun || isResult) {
      const exam = await loadExam();
      const attempt = readAttempt();
      if (!attempt) return '<section class="card hsk-exam-detail"><h2>Экзамен не найден</h2><a class="btn btn-primary" href="#/exam/1">К списку экзаменов</a></section>';
      if (isResult || attempt.submittedAt) {
        stopTicker();
        const pct = Math.round(attempt.correct / exam.totalQuestions * 100);
        const reviewById = {};
        (attempt.review || []).forEach(function (item) { reviewById[item.id] = item; });
        const reviewQuestions = exam.questions.map(function (q) { return Object.assign({}, q, { correct: reviewById[q.id] ? reviewById[q.id].correct : '' }); });
        const listening = reviewQuestions.filter(function (q) { return q.section === 'listening' && reviewById[q.id] && reviewById[q.id].isCorrect; }).length;
        const reading = reviewQuestions.filter(function (q) { return q.section === 'reading' && reviewById[q.id] && reviewById[q.id].isCorrect; }).length;
        return header('HSK 1 · 成绩报告', 'H10901 · ' + new Date(attempt.submittedAt).toLocaleString(), '#/exam/1') +
          '<section class="hsk-result-hero card"><div class="hsk-result-score">' + attempt.score + '<small>/ 200</small></div><h2>' + (attempt.score >= 120 ? 'Экзамен сдан' : 'Нужно повторить материал') + '</h2><p class="soft">' + attempt.correct + ' / 40 правильных ответов · ' + pct + '%</p><div class="hsk-result-bar"><span style="width:' + pct + '%"></span></div><div class="hsk-result-meta"><span>听力: ' + listening + '/20</span><span>阅读: ' + reading + '/20</span></div></section>' +
          '<div class="hsk-review-head"><h2>Разбор ответов</h2><span>5 баллов за вопрос</span></div>' +
          '<div class="hsk-review-list">' + reviewQuestions.map(function (q) { return questionCard(q, attempt, true); }).join('') + '</div>' +
          '<button class="btn btn-primary btn-block" data-hsk-action="retake">Пройти экзамен заново</button>';
      }
      startTicker();
      const answered = Object.keys(attempt.answers || {}).length;
      return '<div class="hsk-run-top"><a class="btn btn-ghost" href="#/exam/1">← HSK 1</a><div class="hsk-run-title"><b>HSK 1 · H10901</b><span>模拟考试 · HSK 2.0</span></div><div class="hsk-timer"><small>⏱ Осталось</small><b id="hsk-time-left">' + timeText((attempt.deadline - Date.now()) / 1000) + '</b></div></div>' +
        '<div class="hsk-run-progress"><span style="width:' + Math.round(answered / 40 * 100) + '%"></span></div><div class="hsk-run-count" id="hsk-run-count">' + answered + '/40 ответов заполнено</div>' +
        '<section class="hsk-audio-panel card"><div><b>🎧 听力 · Listening</b><p class="soft">Аудио H10901 · внешний источник skill-live.com</p></div><audio controls preload="metadata" src="' + htmlEscape(exam.audio.src) + '"></audio><small class="hsk-audio-status">Аудио загружается с внешнего источника; доступность зависит от его сервера. <a href="' + htmlEscape(exam.audio.src) + '" target="_blank" rel="noopener noreferrer">Открыть MP3 отдельно</a>.</small></section>' +
        '<div class="hsk-section-divider"><span>听力 · LISTENING</span><span>1–20</span></div>' +
        exam.questions.filter(function (q) { return q.section === 'listening'; }).map(function (q) { return questionCard(q, attempt, false); }).join('') +
        '<div class="hsk-section-divider"><span>阅读 · READING</span><span>21–40</span></div>' +
        exam.questions.filter(function (q) { return q.section === 'reading'; }).map(function (q) { return questionCard(q, attempt, false); }).join('') +
        '<section class="hsk-submit-panel card"><b>Готов завершить экзамен?</b><p class="soft">После отправки изменить ответы будет нельзя.</p><button class="btn btn-primary btn-lg btn-block" data-hsk-action="submit">Завершить экзамен · 提交试卷</button></section>';
    }
    const level = Number(route.arg || 0);
    if (route.name === 'exam-detail' && route.arg.indexOf('1-') === 0) {
      return header('HSK 1 · 模拟考试', 'HSK 2.0 · H10901', '#/exam/1') +
        '<section class="hsk-exam-detail card"><div class="hsk-detail-icon">📝</div><div class="eyebrow">EXAM SAMPLE · H10901</div><h2>HSK 1 模拟考试 01</h2><div class="hsk-stats"><div><b>40</b><span>Вопросов</span></div><div><b>32 мин.</b><span>Время</span></div><div><b>200</b><span>Баллов</span></div></div><div class="hsk-detail-sections"><span>🎧 听力 · 20 вопросов · 15 min</span><span>📖 阅读 · 20 вопросов · 17 min</span></div><div class="notice blue hsk-notice"><span>ℹ️</span><div>Оригинальные страницы с изображениями доступны внутри заданий. Плеер использует внешний MP3; его доступность зависит от хостинга.</div></div><button class="btn btn-primary btn-lg btn-block" data-hsk-action="start">开始考试 · Начать экзамен</button></section>';
    }
    if (level) {
      const examLink = level === 1 ? '<a class="hsk-exam-card card" href="#/exam-detail/1-01"><div class="hsk-exam-number">01</div><div class="grow"><b>HSK 1 模拟考试 01</b><span>H10901 · 40 вопросов · 32 min</span><small>HSK 2.0 · Listening + Reading</small></div><span class="hsk-card-arrow">›</span></a>' : '';
      return header('HSK ' + level + ' · Экзамены', 'Выберите пробный экзамен.', '#/exam') +
        '<div class="hsk-level-summary card"><div><span class="eyebrow">HSK 2.0</span><h2>HSK ' + level + '</h2><p class="soft">' + (level === 1 ? '听力 · 阅读' : 'Экзамены будут добавлены после HSK 1') + '</p></div></div>' +
        '<div class="hsk-exam-list">' + examLink + '<a class="btn btn-ghost" href="#/exam-history">История экзаменов · Exam history</a><div class="hsk-empty-note">Новые экзамены будем добавлять постепенно из присланных PDF и аудио.</div></div>';
    }
    return '<div class="page-head hsk-page-head"><div><div class="eyebrow">BAO CHINESE · EXAM PREPARATION</div><h1>HSK Exam Center</h1><p class="soft">Выбери уровень и открой список пробных экзаменов.</p></div><div class="hsk-head-mark">汉语水平考试</div></div>' +
      '<div class="hsk-intro card"><div class="hsk-intro-badge">宝</div><div><b>Готов проверить свой китайский?</b><p class="soft">Пробные экзамены HSK 1–5 доступны в каталоге.</p></div></div>' +
      '<div class="hsk-level-grid">' + [1,2,3,4,5,6].map(function (n) { return '<a class="hsk-level-card card" href="#/exam/' + n + '"><div class="hsk-level-top"><span class="hsk-level-number">0' + n + '</span><span class="hsk-level-arrow">↗</span></div><h2>HSK ' + n + '</h2><span class="hsk-level-band">HSK 2.0</span><div class="hsk-level-meta"><span>📝 ' + (n <= 5 ? '1 exam' : 'Coming soon') + '</span></div></a>'; }).join('') + '</div>';
  }
  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-hsk2-action]');
    if (!button) return;
    const action = button.dataset.hsk2Action;
    if (action === 'start') {
      const old = readHsk2Attempt();
      if (old && !old.submittedAt && old.deadline > Date.now()) { location.hash = '#/exam-run/H20901'; return; }
      saveHsk2Attempt({ examId: 'H20901', startedAt: Date.now(), deadline: Date.now() + 47 * 60 * 1000, answers: {}, submittedAt: null });
      location.hash = '#/exam-run/H20901';
    } else if (action === 'answer') {
      const attempt = readHsk2Attempt();
      if (!attempt || attempt.submittedAt || attempt.deadline <= Date.now()) return;
      attempt.answers = attempt.answers || {};
      attempt.answers[Number(button.dataset.question)] = button.dataset.answer;
      saveHsk2Attempt(attempt);
      const group = button.closest('.hsk-answer-options');
      if (group) group.querySelectorAll('.hsk-answer-option').forEach(function (node) { node.classList.toggle('is-selected', node === button); });
      const count = Object.keys(attempt.answers).length;
      const progress = document.querySelector('.hsk-run-progress span');
      if (progress) progress.style.width = Math.round(count / 60 * 100) + '%';
      const label = document.getElementById('hsk-run-count');
      if (label) label.textContent = count + '/60 ответов заполнено';
    } else if (action === 'submit') {
      if (window.confirm('Завершить экзамен? После отправки ответы нельзя изменить.')) finishHsk2(false).catch(showExamError);
    } else if (action === 'retake') {
      localStorage.removeItem(HSK2_KEY);
      location.hash = '#/exam-detail/H20901';
    }
  });
  document.addEventListener('click', function (event) {
    const button = event.target.closest('[data-hsk-action]');
    if (!button) return;
    const action = button.dataset.hskAction;
    if (action === 'start') {
      const old = readAttempt();
      if (old && !old.submittedAt && old.deadline > Date.now()) { location.hash = '#/exam-run/H10901'; return; }
      saveAttempt({ examId: 'H10901', startedAt: Date.now(), deadline: Date.now() + 32 * 60 * 1000, answers: {}, submittedAt: null });
      location.hash = '#/exam-run/H10901';
    } else if (action === 'answer') {
      const attempt = readAttempt();
      if (!attempt || attempt.submittedAt || attempt.deadline <= Date.now()) return;
      attempt.answers = attempt.answers || {};
      attempt.answers[Number(button.dataset.question)] = button.dataset.answer;
      saveAttempt(attempt);
      const group = button.closest('.hsk-answer-options');
      if (group) group.querySelectorAll('.hsk-answer-option').forEach(function (node) { node.classList.toggle('is-selected', node === button); });
      const count = Object.keys(attempt.answers).length;
      const progress = document.querySelector('.hsk-run-progress span');
      if (progress) progress.style.width = Math.round(count / 40 * 100) + '%';
      const label = document.getElementById('hsk-run-count');
      if (label) label.textContent = count + '/40 ответов заполнено';
    } else if (action === 'play-audio') {
      playChinese(button.dataset.audioText || '', button);
    } else if (action === 'submit') {
      if (window.confirm('Завершить экзамен? После отправки ответы нельзя изменить.')) finish(false).catch(showExamError);
    } else if (action === 'retake') {
      localStorage.removeItem(KEY);
      location.hash = '#/exam-detail/1-01';
    }
  });
  window.renderHskCenter = render;
})();