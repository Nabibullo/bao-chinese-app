/* BAO CHINESE — static public frontend. Progress for free lessons stays in this browser. Auth, password recovery, Premium and subscription checks always use the protected backend API. */
(function () {
  'use strict';

  const CFG = window.BAO_CONFIG || {};
  const STORE_KEY = 'bao_static_progress_v1';
  const API_BASE = String(CFG.apiBase || '').replace(/\/+$/, '');
  const basePath = (document.body && document.body.dataset.base) || '';
  const MASCOT = {
    idle: 'assets/mascot/bao-thinking.webp',
    happy: 'assets/mascot/bao-happy.webp',
    encourage: 'assets/mascot/bao-encourage.webp',
    celebrate: 'assets/mascot/bao-celebrate.webp',
    listening: 'assets/mascot/bao-listening.webp',
    reading: 'assets/mascot/bao-reading.webp',
  };
  const ICON_IG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.2" fill="currentColor" stroke="none"/></svg>';
  const ICON_TG = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="currentColor"><path d="M9.417 15.181l-.397 5.584c.568 0 .814-.244 1.109-.537l2.663-2.545 5.518 4.041c1.012.564 1.725.267 1.998-.931L23.93 3.821c.321-1.496-.541-2.081-1.527-1.714L1.11 10.474c-1.462.564-1.441 1.377-.249 1.746l5.421 1.696 12.57-7.926c.593-.4 1.138-.177.69.226L9.417 15.181z"/></svg>';

  function mascotSrc(name) {
    const file = (MASCOT[name] || MASCOT.idle).split('/').pop();
    return basePath + 'assets/mascot/' + file;
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') || {}; } catch { return {}; }
  }
  function saveProgress(p) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(p)); } catch { /* private mode */ }
  }

  /* ---------- protected backend API (no Premium entitlement in localStorage) ---------- */
  function apiUrl(path) { return API_BASE ? API_BASE + path : ''; }
  function fetchMe() {
    const url = apiUrl('/api/me');
    if (!url) return Promise.resolve({ connected: false, me: null });
    return fetch(url, { credentials: 'include', headers: { Accept: 'application/json' } })
      .then(function (res) {
        if (!res.ok) return { connected: true, me: null, status: res.status };
        return res.json().then(function (data) { return { connected: true, me: data, status: res.status }; });
      })
      .catch(function () { return { connected: false, me: null }; });
  }
  function formatDate(iso) {
    try { return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }); } catch { return String(iso); }
  }
  function initAccountLinks() {
    if (!API_BASE) return;
    document.querySelectorAll('[data-login-link]').forEach(function (el) { el.href = API_BASE + '/'; });
    document.querySelectorAll('[data-forgot-link]').forEach(function (el) { el.href = API_BASE + '/?forgot=1'; });
    document.querySelectorAll('[data-premium-lesson]').forEach(function (el) {
      el.href = API_BASE + '/#/lesson/' + encodeURIComponent(el.getAttribute('data-premium-lesson') || '');
    });
  }
  initAccountLinks();

  /* ---------- shared helpers ---------- */
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function normalizePinyin(value) {
    return String(value || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/ü/g, 'v').replace(/[^a-z]/g, '');
  }
  function acceptPinyin(value) {
    const loose = normalizePinyin(value);
    return loose.replace(/v/g, 'u');
  }

  function speak(text) {
    try {
      if (!('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.85;
      const voices = window.speechSynthesis.getVoices();
      const zh = voices.find((v) => /^zh(-|_)?/i.test(v.lang));
      if (zh) u.voice = zh;
      window.speechSynthesis.speak(u);
    } catch { /* speech is optional */ }
  }

  /* Click on any [data-speak] button reads the text aloud. */
  document.addEventListener('click', function (event) {
    const btn = event.target.closest('[data-speak]');
    if (btn) speak(btn.getAttribute('data-speak'));
  });

  function socialButtons() {
    const s = CFG.social || {};
    const items = [];
    if (s.instagram) items.push('<a class="social-link ig" href="' + esc(s.instagram) + '" target="_blank" rel="noopener">' + ICON_IG + '<span>Instagram</span></a>');
    if (s.telegram) items.push('<a class="social-link tg" href="' + esc(s.telegram) + '" target="_blank" rel="noopener">' + ICON_TG + '<span>Telegram</span></a>');
    return items.join('');
  }

  /* ---------- lesson trainer ---------- */
  function initTrainer() {
    const dataEl = document.getElementById('lesson-data');
    const trainerEl = document.getElementById('trainer');
    if (!dataEl || !trainerEl) return;

    const data = JSON.parse(dataEl.textContent);
    const words = data.words || [];
    const key = data.key;
    let exercises = [];
    let idx = 0;
    let selected = null;
    let typed = '';
    let checked = null;
    let correctCount = 0;
    let finished = false;

    function buildExercises() {
      const types = ['choice', 'pinyin', 'listen', 'type'];
      return words.map(function (w, i) {
        const type = types[i % 4];
        const base = { type: type, word: w };
        if (type === 'type') return base;
        const field = type === 'choice' ? 'ru' : type === 'pinyin' ? 'pinyin' : 'hanzi';
        const correct = w[field];
        const opts = [correct];
        const seen = new Set([correct]);
        shuffle(words).forEach(function (o) {
          if (opts.length >= 4) return;
          const t = o[field];
          if (t && !seen.has(t)) { seen.add(t); opts.push(t); }
        });
        base.options = shuffle(opts);
        base.answerIndex = base.options.indexOf(correct);
        return base;
      });
    }

    function restart() {
      exercises = buildExercises();
      idx = 0; selected = null; typed = ''; checked = null; correctCount = 0; finished = false;
      render();
    }

    function typeLabel(t) {
      return ({
        choice: 'Выберите перевод · Тарҷумаро интихоб кунед',
        pinyin: 'Выберите пиньинь · Пиньинро интихоб кунед',
        listen: 'Прослушайте и выберите слово · Гӯш карда, калимаро интихоб кунед',
        type: 'Напишите пиньинь буквами · Пиньинро бо ҳарф нависед',
      })[t] || '';
    }

    function render() {
      if (finished) return renderResult();
      const ex = exercises[idx];
      const w = ex.word;
      const total = exercises.length;
      const pct = Math.round(((idx + (checked ? 1 : 0)) / total) * 100);
      const mood = checked ? (checked.correct ? 'happy' : 'encourage') : (ex.type === 'listen' ? 'listening' : ex.type === 'type' ? 'reading' : 'idle');
      const say = checked
        ? (checked.correct ? 'Офарин! Дуруст! 🎉 / Отлично! Верно! 🎉' : 'Ҳеҷ гап нест, боз кӯшиш кун! 💪 / Ничего страшного! 💪')
        : (ex.type === 'listen' ? 'Гӯш мекунам… 🎧 / Слушаю… 🎧' : ex.type === 'type' ? 'Мехонам… 📖 / Читаю… 📖' : 'Фикр мекунам… 🤔 / Думаю… 🤔');

      let prompt = '';
      if (ex.type === 'choice') {
        prompt = '<div class="q-hanzi">' + esc(w.hanzi) + '</div><div class="q-pinyin">' + esc(w.pinyin) + '</div><div class="mt-2"><button class="speak-btn" data-speak="' + esc(w.hanzi) + '" aria-label="Прослушать">🔊</button></div>';
      } else if (ex.type === 'pinyin') {
        prompt = '<div class="q-hanzi">' + esc(w.hanzi) + '</div><div class="mt-2"><button class="speak-btn" data-speak="' + esc(w.hanzi) + '" aria-label="Прослушать">🔊</button></div><div class="q-tr">' + esc(w.ru) + '</div>';
      } else if (ex.type === 'listen') {
        prompt = '<div class="prompt"><button class="speak-btn" data-speak="' + esc(w.hanzi) + '" aria-label="Прослушать">🔊</button><div class="q-pinyin mt-2">Нажмите кнопку и прослушайте слово</div></div>';
      } else {
        prompt = '<div class="q-hanzi">' + esc(w.hanzi) + '</div><div class="q-tr">' + esc(w.ru) + '</div><div class="q-pinyin">' + esc(w.tg || '') + '</div><div class="type-row"><input id="type-input" class="input" type="text" inputmode="latin" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="например: nihao" value="' + esc(typed) + '"' + (checked ? ' disabled' : '') + ' aria-label="Пиньинь"></div>';
      }

      let options = '';
      if (ex.type !== 'type') {
        const oneCol = ex.type === 'choice' && ex.options.some((o) => String(o).length > 18);
        options = '<div class="opts' + (oneCol ? ' one-col' : '') + '">' + ex.options.map(function (opt, i) {
          let cls = 'opt';
          if (checked) {
            if (i === ex.answerIndex) cls += ' correct';
            else if (i === selected) cls += ' wrong';
            cls += ' locked';
          } else if (i === selected) cls += ' selected';
          return '<button class="' + cls + '" data-opt="' + i + '"' + (checked ? ' aria-disabled="true"' : '') + '><span class="key">' + (i + 1) + '</span><span>' + esc(opt) + '</span></button>';
        }).join('') + '</div>';
      }

      let feedback = '';
      if (checked) {
        const correctAnswer = ex.type === 'type' ? w.pinyin : ex.options[ex.answerIndex];
        feedback = '<div class="feedback ' + (checked.correct ? 'good' : 'bad') + '">' +
          '<div class="feedback-title">' + (checked.correct ? '✓ Верно! · Дуруст!' : '✕ Неверно · Нодуруст') + '</div>' +
          (!checked.correct ? '<div class="small mb-2">Правильный ответ: <b>' + esc(correctAnswer) + '</b></div>' : '') +
          '<div class="fb-word"><button class="speak-btn sm" data-speak="' + esc(w.hanzi) + '" aria-label="Прослушать">🔊</button><b>' + esc(w.hanzi) + '</b><span>' + esc(w.pinyin) + '</span></div>' +
          '<div class="small soft">' + esc(w.ru) + (w.tg ? ' · ' + esc(w.tg) : '') + '</div>' +
          (w.ex && w.ex.zh ? '<div class="fb-ex"><b>' + esc(w.ex.zh) + '</b><br>' + esc(w.ex.pinyin || '') + '<br>' + esc(w.ex.ru || '') + (w.ex.tg ? ' · ' + esc(w.ex.tg) : '') + '</div>' : '') +
          '</div>';
      }

      const canCheck = ex.type === 'type' ? typed.trim().length > 0 : selected != null;
      let action;
      if (!checked) action = '<button class="btn btn-primary btn-lg" id="check-btn"' + (canCheck ? '' : ' disabled') + '>Проверить</button>';
      else action = '<button class="btn btn-primary btn-lg" id="next-btn">' + (idx + 1 >= total ? 'Завершить' : 'Продолжить') + ' →</button>';

      trainerEl.innerHTML =
        '<div class="trainer-top"><div class="progress"><i style="width:' + pct + '%"></i></div><span class="trainer-count">' + (idx + 1) + ' / ' + total + '</span></div>' +
        '<div class="trainer-mascot"><img src="' + mascotSrc(mood) + '" alt="BAO"><div><div class="qtype">' + esc(typeLabel(ex.type)) + '</div><div class="say">' + say + '</div></div></div>' +
        prompt + options + feedback +
        '<div class="lesson-actions">' + action + '</div>' +
        '<div class="center tiny muted mt-2">HSK ' + data.level + ' · Урок ' + data.lessonNo + ' · ответы проверяются в браузере</div>';

      const input = document.getElementById('type-input');
      if (input) {
        input.addEventListener('input', function () { typed = input.value; const b = document.getElementById('check-btn'); if (b) b.disabled = typed.trim().length === 0; });
        input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && typed.trim()) check(); });
        if (!checked) input.focus();
      }
    }

    function pick(i) {
      if (checked) return;
      selected = i;
      render();
    }

    function check() {
      if (checked) return;
      const ex = exercises[idx];
      let correct;
      if (ex.type === 'type') {
        correct = acceptPinyin(typed) === acceptPinyin(ex.word.pinyin);
      } else {
        correct = selected === ex.answerIndex;
      }
      checked = { correct: correct };
      if (correct) correctCount += 1;
      render();
    }

    function next() {
      if (idx + 1 < exercises.length) {
        idx += 1; selected = null; typed = ''; checked = null;
        render();
        try { trainerEl.scrollIntoView({ behavior: 'smooth', block: 'start' }); } catch { /* noop */ }
      } else {
        finished = true;
        const score = Math.round((correctCount / exercises.length) * 100);
        const progress = loadProgress();
        const prev = progress[key] || {};
        progress[key] = { best: Math.max(prev.best || 0, score), done: true, at: new Date().toISOString() };
        saveProgress(progress);
        renderResult(score);
      }
    }

    function renderResult(score) {
      score = score == null ? Math.round((correctCount / exercises.length) * 100) : score;
      const title = score >= 80 ? 'Аъло! Отлично!' : score >= 50 ? 'Хуб! Хорошо!' : 'Боз кӯшиш кунед! Попробуйте ещё!';
      const say = score >= 80 ? 'Дарс анҷом шуд! Ту аъло кор кардӣ! 🏆' : score >= 50 ? 'Хуб кор кардӣ! Идома деҳ! 👏' : 'Ҳар хато — қадами нав ба сӯи дониш! 💪';
      const review = words.map(function (w) {
        return '<div class="word-row row" style="padding:8px 0;border-bottom:1px dashed var(--line)"><button class="speak-btn sm" data-speak="' + esc(w.hanzi) + '" aria-label="Прослушать">🔊</button><b style="font-size:19px">' + esc(w.hanzi) + '</b><span class="grow"><span class="small" style="color:var(--red);font-weight:700">' + esc(w.pinyin) + '</span><br><span class="small soft">' + esc(w.ru) + '</span></span></div>';
      }).join('');
      const nextInfo = data.next;
      const continueBtn = nextInfo
        ? '<a class="btn btn-primary btn-lg" id="continue-btn" href="' + esc(nextInfo.href) + '">Continue Learning' + (nextInfo.locked ? ' 🔒' : '') + ' →</a>'
        : '';
      const nextNote = nextInfo
        ? '<div class="center small muted mt-2">Далее: ' + esc(nextInfo.label) + (nextInfo.locked ? ' · 🔒 Premium' : '') + '</div>'
        : '';
      trainerEl.innerHTML =
        '<div class="result-title"><div class="eyebrow">' + esc(data.title || '') + '</div><h2>' + title + '</h2></div>' +
        '<div class="center mt-2"><img src="' + mascotSrc('celebrate') + '" alt="BAO" style="width:96px;height:96px;object-fit:contain"></div>' +
        '<div class="result-score">' + score + '%</div>' +
        '<div class="result-sub">' + correctCount + ' из ' + exercises.length + ' верно · ' + say + '</div>' +
        '<div class="row wrap mt-3" style="justify-content:center">' + continueBtn + '<button class="btn btn-ghost btn-lg" id="retry-btn">Повторить урок</button><a class="btn btn-ghost btn-lg" href="#words">Слова урока ↓</a></div>' +
        nextNote +
        '<div class="result-social"><span class="small soft">Учите китайский каждый день — подписывайтесь:</span><div class="row wrap">' + socialButtons() + '</div></div>' +
        '<div class="mt-3"><h3 class="mb-2">Слова урока · Калимаҳои дарс</h3>' + review + '</div>';
      const retry = document.getElementById('retry-btn');
      if (retry) retry.addEventListener('click', restart);
    }

    trainerEl.addEventListener('click', function (event) {
      const opt = event.target.closest('[data-opt]');
      if (opt && trainerEl.contains(opt)) { pick(Number(opt.getAttribute('data-opt'))); return; }
      if (event.target.closest('#check-btn')) { check(); return; }
      if (event.target.closest('#next-btn')) { next(); }
    });

    restart();
  }

  /* ---------- lesson page: free static lessons only; Premium pages have no hidden content ---------- */
  initTrainer();

  /* ---------- "done" marks on level and lesson pages ---------- */
  const progress = loadProgress();
  document.querySelectorAll('[data-lesson-key]').forEach(function (el) {
    const rec = progress[el.getAttribute('data-lesson-key')];
    if (rec && rec.done) {
      el.classList.add('done');
      const tick = el.querySelector('.tick');
      if (tick) tick.textContent = '✓ пройден · ' + rec.best + '%';
    }
  });

  /* ---------- Premium page: manual WhatsApp purchase, status comes from the protected backend API ---------- */
  function premiumWaUrl(email) {
    const cfg = CFG.premium || {};
    const digits = String(cfg.whatsappNumber || '').replace(/\D/g, '');
    if (!digits) return '';
    const message = 'Hello! I want to purchase Bao Chinese Premium for ' + (cfg.price || '$6.50') + ' (' + (cfg.durationDays || 30) + ' days). My registered email is: ' + (email || '[EMAIL]') + '.';
    return 'https://wa.me/' + digits + '?text=' + encodeURIComponent(message);
  }
  function syncWhatsAppLinks(email) {
    document.querySelectorAll('[data-wa-premium]').forEach(function (a) {
      const url = premiumWaUrl(email);
      if (url) a.href = url;
    });
  }
  syncWhatsAppLinks('');

  function renderPremiumStatus() {
    const title = document.getElementById('status-title');
    if (!title) return;
    const badge = document.getElementById('status-badge');
    const text = document.getElementById('status-text');
    const expiry = document.getElementById('status-expiry');
    const cfg = CFG.premium || {};
    function show(titleText, badgeText, badgeClass, textText, expiryText) {
      title.textContent = titleText;
      if (badge) { badge.textContent = badgeText; badge.className = 'badge' + (badgeClass ? ' ' + badgeClass : ''); }
      if (text) text.textContent = textText;
      if (expiry) expiry.textContent = expiryText || '';
    }
    if (!API_BASE) {
      show('Subscription Status: FREE', 'FREE', '', 'Бесплатные уроки HSK 1 №1–' + (cfg.freeMaxLesson || 15) + ' открыты. Premium открывает все 540 уроков на 30 дней.', 'Войдите в личный кабинет Bao Chinese, чтобы проверить MY PREMIUM MEMBERSHIP.');
      return;
    }
    show('Проверяем статус…', '…', '', 'Запрашиваем статус в защищённом API…', '');
    fetchMe().then(function (res) {
      const me = res.me;
      if (!me || !me.user) {
        show('Subscription Status: FREE', 'FREE', '', 'Войдите в аккаунт Bao Chinese, чтобы проверить Premium. Бесплатные уроки HSK 1 №1–' + (cfg.freeMaxLesson || 15) + ' открыты без входа.', 'Вход и восстановление пароля работают через защищённый API.');
        syncWhatsAppLinks('');
        return;
      }
      syncWhatsAppLinks(me.user.email || '');
      const m = me.membership || { status: 'FREE', code: 'free' };
      const status = m.status || 'FREE';
      if (status === 'PREMIUM ACTIVE') {
        show('Subscription Status: PREMIUM ACTIVE', status, 'green', 'Открыты все 540 уроков HSK 1–6, тренажёры, примеры и озвучка в личном кабинете.', 'Активна до ' + (m.expirationDate ? formatDate(m.expirationDate) : '—') + ' · Осталось дней: ' + (m.daysRemaining == null ? '—' : m.daysRemaining) + '.');
      } else if (status === 'PREMIUM EXPIRED') {
        show('Subscription Status: PREMIUM EXPIRED', status, 'amber', 'Premium истёк. Бесплатные уроки HSK 1 №1–' + (cfg.freeMaxLesson || 15) + ' остаются доступны.', 'Была активна до ' + (m.expirationDate ? formatDate(m.expirationDate) : '—') + '. Нажмите RENEW PREMIUM — $6.50, чтобы продлить доступ.');
      } else {
        show('Subscription Status: FREE', status, '', 'Открыты HSK 1, уроки 1–' + (cfg.freeMaxLesson || 15) + '. Premium открывает все 540 уроков на 30 дней.', me.isAdmin ? 'Доступ администратора: все уроки открыты.' : 'Нажмите GET PREMIUM ACCESS, чтобы оформить Premium через WhatsApp.');
      }
    });
  }
  renderPremiumStatus();

  document.querySelectorAll('[data-upgrade]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      if (API_BASE) { window.location.href = API_BASE + '/#/premium'; return; }
      window.location.href = 'premium.html#payment-info';
    });
  });

  /* ---------- Payment success page: only the server confirms Premium ---------- */
  function initSuccessPage() {
    const pending = document.getElementById('success-pending');
    const activeEl = document.getElementById('success-active');
    if (!pending || !activeEl) return;

    function showActive(me) {
      pending.hidden = true;
      activeEl.hidden = false;
      const planText = document.getElementById('success-plan-text');
      const m = me && me.membership ? me.membership : null;
      if (planText) {
        planText.textContent = m && m.expirationDate
          ? 'Premium активен до ' + formatDate(m.expirationDate) + ' · Осталось дней: ' + (m.daysRemaining == null ? '—' : m.daysRemaining) + '.'
          : 'Premium активен на сервере.';
      }
    }
    function showPending(detail) {
      activeEl.hidden = true;
      pending.hidden = false;
      const d = document.getElementById('success-detail');
      if (detail && d) d.textContent = detail;
    }

    const params = new URLSearchParams(window.location.search);
    const failed = params.get('status') === 'failed' || params.get('status') === 'cancel' || params.get('canceled') === '1';
    if (failed) {
      showPending('Оплата не завершена. Вы можете вернуться на страницу Premium и попробовать снова.');
      return;
    }
    if (!API_BASE) {
      showPending('При сборке сайта не указан адрес backend API. Войдите в личный кабинет Bao Chinese, чтобы проверить подписку.');
      return;
    }
    showPending('Проверяем статус Premium через защищённый API…');
    fetchMe().then(function (res) {
      const me = res.me;
      if (me && me.user && me.premium === true) { showActive(me); return; }
      if (me && me.user) {
        showPending('Premium пока не активирован. Скриншот не активирует доступ автоматически: администратор проверяет оплату вручную. Если вы уже оплатили — отправьте подтверждение в WhatsApp.');
        return;
      }
      showPending('Войдите в личный кабинет, чтобы проверить статус оплаты. Если вы уже оплатили — отправьте подтверждение администратору в WhatsApp.');
    });
  }
  initSuccessPage();
})();
