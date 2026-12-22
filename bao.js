/* BAO CHINESE — front-end application */
const app = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

const state = {
  me: null, lang: localStorage.getItem('bao_lang') || 'tg',
  authMode: 'login', authError: '', authBusy: false,
  lesson: null, curriculum: null,
  vocab: { level: '', search: '', page: 1, limit: 10, rows: [], total: 0, pages: 1, loading: false, error: null },
  options: null, checkoutMethod: null, checkoutConsent: false, checkoutBusy: false, checkoutError: '',
  adminTab: 'overview', adminData: null, adminLoading: false, adminMsg: null,
  adminVocabFilter: { curriculum: '3.0', level: '', search: '', page: 1 },
  adminLessonFilter: { curriculum: '3.0', level: '1' },
  editWord: null, editWordDraft: null, importFile: null, importCurriculum: '3.0', importLevel: 1, importResult: null,
  payoutFile: null, payoutResult: null, providerBusy: false,
  adminStudentSearch: '', adminStudentView: null, adminPremiumFor: null, adminExpiryDraft: {},
  adminRequestFilter: '', proofFile: null, proofRequests: [],
  newLessonOpen: false, lessonEdit: null, lessonWords: [], lessonWordsFor: null, lessonWordSearch: '', lessonWordResults: [],
  newWordOpen: false,
};
let adminReqId = 0;

/* ---------- tiny utilities ---------- */
const L = (tg, ru) => (state.lang === 'tg' ? tg : ru);
const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/* ---------- BAO mascot (official reference character) ---------- */
const MASCOT = { welcome: '/assets/mascot/bao-welcome.webp', happy: '/assets/mascot/bao-happy.webp', encourage: '/assets/mascot/bao-encourage.webp', thinking: '/assets/mascot/bao-thinking.webp', listening: '/assets/mascot/bao-listening.webp', reading: '/assets/mascot/bao-reading.webp', celebrate: '/assets/mascot/bao-celebrate.webp' };
const MASCOT_REACTIONS = { 'react-happy': 2750, 'react-encourage': 1250, 'react-celebrate': 2700, 'mascot-poke': 560 };
const CONFETTI_COLORS = ['#6C151E', '#F5DABF', '#d9a441', '#1c7c54', '#295f9c', '#e0705e'];
const mascotPreload = new Map();
/* Preload all 7 states once. The decoded images stay in memory, so state switches never reload images. */
function preloadMascots() {
  if (typeof Image === 'undefined') return;
  Object.keys(MASCOT).forEach((name) => {
    const src = MASCOT[name];
    if (mascotPreload.has(src)) return;
    const img = new Image();
    img.decoding = 'async';
    img.src = src;
    if (img.decode) img.decode().catch(() => {});
    mascotPreload.set(src, img);
  });
}
/* Each frame has two stacked image layers for a smooth cross-fade. Static assets have no eyelid layer, so blinking is not added. */
function mascotImg(name, cls = '', key = '') {
  const st = MASCOT[name] ? name : 'welcome';
  return `<div class="mascot-frame mascot-float ${cls}"${key ? ` data-mascot-key="${key}"` : ''} data-mascot-state="${st}"><div class="mascot-inner"><img class="bao-mascot is-active" src="${MASCOT[st]}" alt="BAO" draggable="false" decoding="async"><img class="bao-mascot" alt="" aria-hidden="true" draggable="false" decoding="async"></div></div>`;
}
function mascotReactionOf(el) { return Object.keys(MASCOT_REACTIONS).find((c) => el.classList.contains(c)) || ''; }
function playMascotReaction(frame, reaction) {
  const inner = frame.querySelector('.mascot-inner'); if (!inner) return;
  clearTimeout(frame._mascotReactTimer);
  Object.keys(MASCOT_REACTIONS).forEach((c) => inner.classList.remove(c));
  if (!reaction) return;
  void inner.offsetWidth;
  inner.classList.add(reaction);
  frame._mascotReactTimer = setTimeout(() => inner.classList.remove(reaction), MASCOT_REACTIONS[reaction] || 600);
}
function crossFadeMascot(frame, name) {
  const inner = frame.querySelector('.mascot-inner'); if (!inner) return;
  const imgs = inner.querySelectorAll('.bao-mascot');
  const src = MASCOT[name];
  if (imgs.length < 2) { if (imgs[0]) imgs[0].src = src; return; }
  const active = inner.querySelector('.bao-mascot.is-active') || imgs[0];
  const next = active === imgs[0] ? imgs[1] : imgs[0];
  const token = (frame._mascotToken = (frame._mascotToken || 0) + 1);
  const swap = () => {
    if (frame._mascotToken !== token) return;
    next.classList.add('is-active');
    active.classList.remove('is-active');
  };
  const ready = () => {
    if (frame._mascotToken !== token) return;
    if (next.decode) next.decode().then(swap).catch(swap); else swap();
  };
  next.addEventListener('error', () => {
    if (frame._mascotToken === token) { frame._mascotToken += 1; next.classList.remove('is-active'); active.classList.add('is-active'); }
  }, { once: true });
  next.src = src;
  next.alt = 'BAO';
  if (next.complete && next.naturalWidth) ready(); else next.addEventListener('load', ready, { once: true });
}
function syncMascotFrame(frame, state, reaction, initial = false) {
  const inner = frame.querySelector('.mascot-inner'); if (!inner) return;
  const st = MASCOT[state] ? state : 'welcome';
  const prev = frame.dataset.mascotState || '';
  frame.dataset.mascotState = st;
  if (prev && prev !== st) crossFadeMascot(frame, st);
  if (reaction) {
    if (initial || prev !== st || inner.dataset.mascotReaction !== reaction) playMascotReaction(frame, reaction);
    inner.dataset.mascotReaction = reaction;
  } else {
    if (inner.dataset.mascotReaction) {
      clearTimeout(frame._mascotReactTimer);
      Object.keys(MASCOT_REACTIONS).forEach((c) => inner.classList.remove(c));
    }
    inner.dataset.mascotReaction = '';
  }
}
function initMascotFrame(frame) {
  syncMascotFrame(frame, frame.dataset.mascotState || 'welcome', mascotReactionOf(frame), true);
}
/* Replace HTML but keep keyed mascot frames alive, so lesson and auth transitions cross-fade in place. */
function applyHTML(el, html) {
  if (!el) return;
  const kept = new Map();
  el.querySelectorAll('.mascot-frame[data-mascot-key]').forEach((f) => kept.set(f.dataset.mascotKey, f));
  el.innerHTML = html;
  el.querySelectorAll('.mascot-frame[data-mascot-key]').forEach((fresh) => {
    const state = fresh.dataset.mascotState || 'welcome';
    const reaction = mascotReactionOf(fresh);
    const old = kept.get(fresh.dataset.mascotKey);
    if (!old) { initMascotFrame(fresh); return; }
    old.className = fresh.className;
    fresh.replaceWith(old);
    syncMascotFrame(old, state, reaction);
  });
}
function confettiHTML() { return `<div class="confetti" aria-hidden="true">${Array.from({ length: 16 }, (_, i) => `<i style="left:${(i * 6.4 + 3) % 100}%;background:${CONFETTI_COLORS[i % 6]};animation-delay:${(i % 8) * 0.22}s;animation-duration:${2.4 + (i % 5) * 0.3}s"></i>`).join('')}</div>`; }
function isFree() { return Boolean(state.me?.freeMode); }
function achievementsFor(stats, all) {
  const done = all.filter((l) => l.completed).length;
  return [
    { id: 'first', icon: '🌟', title: L('Аввалин қадам', 'Первый шаг'), desc: L('1 дарси анҷомшуда', '1 пройденный урок'), done: done >= 1 },
    { id: 'five', icon: '📚', title: L('5 дарс', '5 уроков'), desc: L('5 дарс анҷом шуд', 'Пройдено 5 уроков'), done: done >= 5 },
    { id: 'ten', icon: '🏆', title: L('10 дарс', '10 уроков'), desc: L('10 дарс анҷом шуд', 'Пройдено 10 уроков'), done: done >= 10 },
    { id: 'streak3', icon: '🔥', title: L('3 рӯз пайдарпай', '3 дня подряд'), desc: L('Серияи 3 рӯза', 'Серия 3 дня'), done: stats.streak >= 3 },
    { id: 'streak7', icon: '⚡', title: L('Ҳафтаи пурра', 'Неделя подряд'), desc: L('Серияи 7 рӯза', 'Серия 7 дней'), done: stats.streak >= 7 },
    { id: 'xp100', icon: '💎', title: '100 XP', desc: L('100 XP гирифта шуд', 'Набрано 100 XP'), done: stats.xp >= 100 },
    { id: 'perfect', icon: '🎯', title: L('Бе хато', 'Без ошибок'), desc: L('Дарс бо 100%', 'Урок на 100%'), done: all.some((l) => l.completed && l.bestScore >= 100) },
    { id: 'goal', icon: '✅', title: L('Ҳадафи рӯз', 'Цель дня'), desc: L('30 XP дар як рӯз', '30 XP за день'), done: stats.dailyXp >= 30 },
  ];
}
function achievementsHTML(stats, all) {
  const items = achievementsFor(stats, all);
  const unlocked = items.filter((i) => i.done).length;
  return `<div class="card mt-3"><div class="card-title"><h3>🏅 ${L('Дастовардҳо', 'Достижения')}</h3><span class="pill">${unlocked} / ${items.length}</span></div><div class="ach-grid">${items.map((a) => `<div class="ach ${a.done ? 'unlocked' : ''}"><div class="ach-ic">${a.done ? a.icon : '🔒'}</div><div><b>${esc(a.title)}</b><span>${esc(a.desc)}</span></div></div>`).join('')}</div></div>`;
}
const money = (cents, currency = 'USD') => {
  try { return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format((Number(cents) || 0) / 100); }
  catch { return `$${((Number(cents) || 0) / 100).toFixed(2)}`; }
};
const locale = () => (state.lang === 'tg' ? 'tg-TJ' : 'ru-RU');
function fmtDate(value, withTime = false) {
  if (!value) return '—';
  const d = new Date(value); if (Number.isNaN(d.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat(locale(), withTime ? { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  } catch { return d.toISOString().slice(0, 10); }
}
function timeAgo(value) {
  if (!value) return '';
  const diff = Date.now() - new Date(value).getTime();
  if (diff < 60000) return L('ҳозир', 'только что');
  if (diff < 3600000) return `${Math.round(diff / 60000)} ${L('дақиқа пеш', 'мин назад')}`;
  if (diff < 86400000) return `${Math.round(diff / 3600000)} ${L('соат пеш', 'ч назад')}`;
  if (diff < 7 * 86400000) return `${Math.round(diff / 86400000)} ${L('рӯз пеш', 'дн назад')}`;
  return fmtDate(value);
}
function pinyinLoose(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ü/g, 'v').replace(/[^a-z]/g, '');
}
function toast(message, type = '') {
  const el = document.createElement('div'); el.className = `toast ${type}`; el.textContent = message; toastRoot.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(() => el.remove(), 260); }, 3400);
}
function errMsg(error) {
  const code = error?.code || '';
  const map = {
    INVALID_CREDENTIALS: L('Почта ё рамз нодуруст аст.', 'Неверная почта или пароль.'),
    EMAIL_TAKEN: L('Ин почта аллакай ба қайд гирифта шудааст.', 'Эта почта уже зарегистрирована.'),
    WEAK_PASSWORD: L('Рамз бояд ҳадди ақал 8 аломат дошта бошад.', 'Пароль должен быть не короче 8 символов.'),
    INVALID_EMAIL: L('Почтаи электрониро дуруст нависед.', 'Введите корректный email.'),
    RATE_LIMITED: L('Хеле зиёд кӯшиш кардед. Каме баъдтар такрор кунед.', 'Слишком много попыток. Повторите позже.'),
    CONSENT_REQUIRED: L('Барои таҷдиди худкор розитӣ лозим аст.', 'Нужно согласие на автопродление.'),
    PROVIDER_NOT_CONFIGURED: L('Интегратсияи пардохт ҳоло танзим нашудааст.', 'Интеграция оплаты ещё не настроена.'),
    RECURRING_NOT_SUPPORTED: L('Ин провайдер барои обунаи худкор ҳоло дастрас нест.', 'Этот провайдер пока недоступен для автопродления.'),
    PAYMENT_REQUIRED: L('Ин дарс барои аъзои Premium дастрас аст.', 'Этот урок доступен только Premium.'),
    FREE_MODE: L('Пардохтҳо ҳоло хомӯшанд: давраи ройгон идома дорад.', 'Платежи сейчас отключены: идёт свободный период.'),
    BAD_CURRENT_PASSWORD: L('Рамзи кунунӣ нодуруст аст.', 'Текущий пароль неверный.'),
    NOT_SUPPORTED: L('Ин амал барои провайдери шумо дастрас нест.', 'Это действие недоступно для вашего провайдера.'),
    INCOMPLETE_CONFIG: L('Маълумоти провайдер нопурра аст.', 'Данные провайдера заполнены не полностью.'),
    EMPTY_IMPORT: L('Дар файл сатрҳои дуруст ёфт нашуд.', 'В файле не найдено корректных строк.'),
    PARSE_ERROR: L('Файлро хондан нашуд. CSV ё XLSX-ро санҷед.', 'Не удалось прочитать файл. Проверьте CSV или XLSX.'),
    INVALID_PAYOUT_FILE: L('Ҳеҷ як сатри пардохт қабул нашуд.', 'Ни одна строка выплаты не принята.'),
    BAD_CURRENT_PASSWORD: L('Рамзи кунунӣ нодуруст аст.', 'Текущий пароль неверный.'),
    FORBIDDEN: L('Дастрасӣ нест. Ин бахш танҳо барои соҳиби платформа аст.', 'Доступ запрещён. Этот раздел только для владельца платформы.'),
    UNAUTHENTICATED: L('Аввал ба ҳисоб дароед.', 'Сначала войдите в аккаунт.'),
    INVALID_AMOUNT: L('Маблағро дуруст нависед.', 'Укажите корректную сумму.'),
    SCREENSHOT_REQUIRED: L('Скриншоти пардохтро интихоб кунед.', 'Выберите скриншот платежа.'),
    INVALID_IMAGE: L('Танҳо расмҳои JPG, PNG, WEBP ё GIF қабул мешаванд.', 'Принимаются только изображения JPG, PNG, WEBP или GIF.'),
    IMAGE_TOO_LARGE: L('Расм хеле калон аст (ҳадди аксар 5 МБ).', 'Изображение слишком большое (максимум 5 МБ).'),
    BAD_IMAGE: L('Расмро хондан нашуд. Расми дигар интихоб кунед.', 'Не удалось прочитать изображение. Выберите другой файл.'),
    ALREADY_REVIEWED: L('Ин дархост аллакай санҷида шудааст.', 'Этот запрос уже обработан.'),
    NO_ACTIVE_SUBSCRIPTION: L('Донишҷӯ обунаи фаъол надорад. Аввал Premium-ро фаъол кунед.', 'У студента нет активной подписки. Сначала активируйте Premium.'),
    PROVIDER_MANAGED: L('Ин обунаро провайдер идора мекунад (Paddle). Вақти он аз панели провайдер идора мешавад.', 'Этой подпиской управляет провайдер (Paddle). Её срок меняется в панели провайдера.'),
    INVALID_DATE: L('Санаи дурустро интихоб кунед.', 'Выберите корректную дату.'),
    LESSON_NUMBER_TAKEN: L('Ин рақами дарс дар ин зина аллакай мавҷуд аст.', 'Этот номер урока уже занят на этом уровне.'),
    LESSON_NOT_FOUND: L('Дарс ёфт нашуд.', 'Урок не найден.'),
    UNKNOWN_WORD: L('Калимаи интихобшуда ёфт нашуд.', 'Выбранное слово не найдено.'),
    HANZI_PINYIN_REQUIRED: L('Иероглиф ва пиньин ҳатмианд.', 'Иероглиф и пиньинь обязательны.'),
  };
  if (map[code]) return map[code];
  const detail = error?.data?.message;
  return detail ? `${L('Хато', 'Ошибка')}: ${detail}` : L('Хатогии ногаҳонӣ. Такрор кунед.', 'Неожиданная ошибка. Попробуйте снова.');
}
async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, { method, credentials: 'same-origin', headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined, body: body !== undefined ? JSON.stringify(body) : undefined });
  } catch { const e = new Error('NETWORK'); e.code = 'NETWORK'; throw e; }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `HTTP_${res.status}`); e.status = res.status; e.code = data.error; e.data = data; throw e; }
  return data;
}
function speak(text, rate = 0.82) {
  if (!text) return;
  if (!('speechSynthesis' in window)) { toast(L('Овоз дар ин браузер дастрас нест.', 'Озвучивание недоступно в этом браузере.')); return; }
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text); u.lang = 'zh-CN'; u.rate = rate; u.pitch = 1;
    const voices = window.speechSynthesis.getVoices();
    const zh = voices.find((v) => /^zh(-|_)?(CN|Hans)?/i.test(v.lang) || /Chinese|中文|普通话/i.test(v.name));
    if (zh) u.voice = zh;
    window.speechSynthesis.speak(u);
  } catch { toast(L('Овоз пахш нашуд.', 'Не удалось воспроизвести звук.')); }
}
function statusLabel(status) {
  const m = {
    free: L('Ройгон', 'Бесплатно'), pending: L('Дар интизорӣ', 'Ожидает'), active: L('Фаъол', 'Активна'), trialing: L('Озмоишӣ', 'Пробный период'),
    past_due: L('Қарздор', 'Просрочена'), canceled: L('Бекоршуда', 'Отменена'), expired: L('Анҷомёфта', 'Истекла'), refunded: L('Баргардонидашуда', 'Возврат'),
  };
  return m[status] || status;
}
function statusClass(status) {
  return { free: '', pending: 'amber', active: 'green', trialing: 'blue', past_due: 'red', canceled: 'amber', expired: '', refunded: 'blue' }[status] ?? '';
}
function statusBadge(status) { return `<span class="badge ${statusClass(status)}">${esc(statusLabel(status))}</span>`; }
function paymentMethodName(m) { return typeof m.name === 'string' ? m.name : (m.name?.[state.lang] || m.name?.ru || m.id); }
function methodIcon(id) { return { visa: 'VISA', mastercard: 'MC', korti_milli: 'КМ', alipay: '支付宝', wechat_pay: '微信', amex: 'AMEX' }[id] || 'PAY'; }

/* ---------- auth ---------- */
function authHTML() {
  const isLogin = state.authMode === 'login';
  return `<div class="auth-wrap">
    <section class="auth-hero">
      <div class="auth-brand"><div class="brand-mark">宝</div><div><b>BAO CHINESE</b><span>HSK 1–6 · 汉语</span></div></div>
      <div class="auth-copy">
        <div class="eyebrow">宝 · BAO CHINESE</div>
        <h1>${L('Хитойро аз <em>HSK 1</em> то <em>HSK 6</em> омӯзед.', 'Учите китайский от <em>HSK 1</em> до <em>HSK 6</em>.')}</h1>
        <p>${L('Калимаҳо, пиньин, тарҷумаҳо ба тоҷикӣ, русӣ ва англисӣ, мисолҳо ва дарсҳои интерактивӣ — ҳама дар як ҷо. Ҳисоб, пешравӣ ва обуна дар базаи сервер нигоҳ дошта мешаванд.', 'Слова, пиньинь, переводы на таджикский, русский и английский, примеры и интерактивные уроки — всё в одном месте. Аккаунт, прогресс и подписка хранятся в базе данных сервера.')}</p>
      </div>
      <div class="auth-feats">
        <div class="auth-feat"><b>5 400</b><span>${L('калимаи HSK 3.0 (1–6)', 'слов HSK 3.0 (1–6)')}</span></div>
        <div class="auth-feat"><b>540</b><span>${L('дарси интерактивӣ', 'интерактивных уроков')}</span></div>
        <div class="auth-feat"><b>🎁 ${L('Ройгон', 'Бесплатно')}</b><span>${L('ҳама зинаҳои HSK 1–6 ҳоло кушодаанд', 'все уровни HSK 1–6 сейчас открыты')}</span></div>
      </div>
      <div class="row tiny" style="position:relative;z-index:1;opacity:.65">${L('Маълумоти корт дар сервери мо нигоҳ дошта намешавад.', 'Данные карты не хранятся на нашем сервере.')}</div>
    </section>
    <section class="auth-panel">
      <div class="auth-top">
        <button class="lang-btn ${state.lang === 'tg' ? 'active' : ''}" data-action="lang" data-lang="tg">Тоҷикӣ</button>
        <button class="lang-btn ${state.lang === 'ru' ? 'active' : ''}" data-action="lang" data-lang="ru">Русский</button>
      </div>
      <div class="auth-card">
        <div class="auth-mascot">${mascotImg('welcome', '', 'auth')}<div class="mascot-bubble">${L('Салом! Ман BAO ҳастам. Биё чиниро якҷоя омӯзем! 👋', 'Привет! Я BAO. Давай учить китайский вместе! 👋')}</div></div>
        <h2>${isLogin ? L('Хуш омадед!', 'С возвращением!') : L('Ҳисоб созед', 'Создайте аккаунт')}</h2>
        <p class="soft">${isLogin ? L('Ба ҳисоби худ дароед ва омӯзишро идома диҳед.', 'Войдите в аккаунт и продолжите обучение.') : L('Бақайдгирӣ ройгон аст: ҳама зинаҳои HSK 1–6 ҳоло кушодаанд.', 'Регистрация бесплатна: все уровни HSK 1–6 сейчас открыты.')}</p>
        <div class="auth-tabs" role="tablist">
          <button class="auth-tab ${isLogin ? 'active' : ''}" data-action="auth-tab" data-mode="login">${L('Даромад', 'Вход')}</button>
          <button class="auth-tab ${!isLogin ? 'active' : ''}" data-action="auth-tab" data-mode="register">${L('Бақайдгирӣ', 'Регистрация')}</button>
        </div>
        ${state.authError ? `<div class="notice red mb-2"><span>⚠️</span><div>${esc(state.authError)}</div></div>` : ''}
        <form id="login-form" class="stack ${isLogin ? '' : 'hidden'}" novalidate>
          <div class="field"><label for="login-email">${L('Почтаи электронӣ', 'Email')}</label><input class="input" id="login-email" name="email" type="email" autocomplete="email" placeholder="name@example.com" required></div>
          <div class="field"><label for="login-password">${L('Рамз', 'Пароль')}</label><input class="input" id="login-password" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" ${state.authBusy ? 'disabled' : ''}>${state.authBusy ? L('Ладем…', 'Входим…') : L('Даромад', 'Войти')}</button>
        </form>
        <form id="register-form" class="stack ${isLogin ? 'hidden' : ''}" novalidate>
          <div class="field"><label for="reg-name">${L('Ном', 'Имя')}</label><input class="input" id="reg-name" name="name" type="text" autocomplete="name" maxlength="60" placeholder="${L('Масалан: Меҳрӯз', 'Например: Мехруз')}"></div>
          <div class="field"><label for="reg-email">${L('Почтаи электронӣ', 'Email')}</label><input class="input" id="reg-email" name="email" type="email" autocomplete="email" placeholder="name@example.com" required></div>
          <div class="field"><label for="reg-password">${L('Рамз (ҳадди ақал 8 аломат)', 'Пароль (минимум 8 символов)')}</label><input class="input" id="reg-password" name="password" type="password" autocomplete="new-password" minlength="8" placeholder="••••••••" required></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" ${state.authBusy ? 'disabled' : ''}>${state.authBusy ? L('Сохта истодаем…', 'Создаём…') : L('Сохтани ҳисоб', 'Создать аккаунт')}</button>
        </form>
        <div class="notice auth-note"><span>🔐</span><div>${L('Рамз бо scrypt ҳаш карда мешавад. Сессия дар cookie-и HttpOnly нигоҳ дошта мешавад.', 'Пароль хешируется scrypt. Сессия хранится в HttpOnly-cookie.')}</div></div>
      </div>
    </section>
  </div>`;
}
function renderAuth() {
  applyHTML(app, authHTML());
  window.scrollTo(0, 0);
}

/* ---------- shell ---------- */
function shell(html, active) {
  const m = state.me;
  const admin = m.isAdmin;
  const initial = (m.user.name || 'B').trim().charAt(0).toUpperCase() || 'B';
  const items = [
    { id: 'home', href: '#/home', ic: '📚', label: L('Омӯзиш', 'Обучение') },
    { id: 'vocab', href: '#/vocab', ic: '🀄', label: L('Луғат', 'Словарь') },
    { id: 'premium', href: '#/premium', ic: '✦', label: 'Premium' },
    { id: 'profile', href: '#/profile', ic: '👤', label: L('Профил', 'Профиль') },
  ];
  if (admin) items.push({ id: 'admin', href: '#/admin', ic: '📊', label: L('Админ', 'Админ') });
  const nav = items.map((it) => `<a class="nav-item ${active === it.id ? 'active' : ''}" href="${it.href}"><span class="ic">${it.ic}</span><span>${it.label}</span>${it.id === 'premium' && !m.premium && !m.freeMode ? `<span class="nav-badge">$6.50</span>` : ''}${it.id === 'premium' && m.freeMode && !admin ? `<span class="nav-badge">🎁</span>` : ''}</a>`).join('');
  const bottom = items.slice(0, 5).map((it) => `<a class="bn-item ${active === it.id ? 'active' : ''}" href="${it.href}"><span class="ic">${it.ic}</span><span>${it.label}</span></a>`).join('');
  const langBtns = `<button class="lang-btn ${state.lang === 'tg' ? 'active' : ''}" data-action="lang" data-lang="tg">Тоҷикӣ</button><button class="lang-btn ${state.lang === 'ru' ? 'active' : ''}" data-action="lang" data-lang="ru">Русский</button>`;
  const mobileLang = `<button class="lang-btn ${state.lang === 'tg' ? 'active' : ''}" data-action="lang" data-lang="tg">TJ</button><button class="lang-btn ${state.lang === 'ru' ? 'active' : ''}" data-action="lang" data-lang="ru">RU</button>`;
  const brand = `<div class="brand-mark">宝</div><div class="brand-name">BAO CHINESE<small>HSK 1–6</small></div>`;
  return `<div class="shell">
    <aside class="side">
      <a class="side-brand" href="#/home">${brand}</a>
      <nav class="nav" aria-label="${L('Асосӣ', 'Главная')}">${nav}</nav>
      <div class="side-spacer"></div>
      <div class="side-card">
        <div class="side-user">
          <div class="avatar ${admin ? 'admin' : ''}">${esc(initial)}</div>
          <div class="grow"><b>${esc(m.user.name)}</b><span>${admin ? L('Администратор', 'Администратор') : (m.freeMode ? L('🎁 Давраи ройгон', '🎁 Свободный период') : (m.premium ? 'BAO PREMIUM' : L('Ҳисоби ройгон', 'Бесплатный аккаунт')))}</span></div>
        </div>
        <div class="divider mt-2 mb-2"></div>
        <div class="row" style="gap:6px">${langBtns}</div>
      </div>
      <div class="side-foot">
        <span class="tiny muted">宝 BAO CHINESE</span>
        <button class="icon-btn" data-action="logout" title="${L('Баромад', 'Выйти')}" aria-label="${L('Баромад', 'Выйти')}">⎋</button>
      </div>
    </aside>
    <main class="main">
      <div class="mobile-top">
        <a class="mobile-brand" href="#/home"><div class="brand-mark">宝</div><div><b>BAO CHINESE</b><span>HSK 1–6</span></div></a>
        <div class="row" style="gap:5px">${mobileLang}<button class="icon-btn" data-action="logout" title="${L('Баромад', 'Выйти')}">⎋</button></div>
      </div>
      <div class="view" id="view">${html}</div>
    </main>
    <nav class="bottom-nav" aria-label="${L('Асосӣ', 'Главная')}">${bottom}</nav>
  </div>`;
}
function paintView(html) {
  const view = document.getElementById('view');
  applyHTML(view || app, html);
  const active = routeName();
  document.querySelectorAll('.nav-item, .bn-item').forEach((el) => {
    const href = el.getAttribute('href') || '';
    const id = href.replace('#/', '').split('/')[0];
    el.classList.toggle('active', id === active);
  });
}
function loadingHTML() { return `<div class="loading"><div class="spinner"></div><div>${L('Боргирӣ…', 'Загрузка…')}</div></div>`; }
function errorHTML(message) { return `<div class="card"><div class="empty"><b>${L('Хато', 'Ошибка')}</b>${esc(message)}</div></div>`; }
async function refreshMe() {
  try { state.me = await api('/api/me'); return state.me; }
  catch (error) { if (error.code === 'UNAUTHENTICATED') state.me = null; return state.me; }
}

/* ---------- router ---------- */
function routeParts() {
  const raw = location.hash.replace(/^#\/?/, '');
  const parts = raw.split('/').filter(Boolean);
  return { name: parts[0] || 'home', arg: parts[1] ? decodeURIComponent(parts[1]) : '' };
}
function routeName() {
  const n = routeParts().name;
  return { learn: 'home', lesson: 'home', admin: 'admin', premium: 'premium', profile: 'profile', vocab: 'vocab', home: 'home' }[n] || 'home';
}
function navigate(hash) { if (location.hash === hash) render(); else location.hash = hash; }
async function render(opts = {}) {
  if (!state.me) { renderAuth(); return; }
  const r = routeParts();
  app.innerHTML = shell(loadingHTML(), routeName());
  let html = '';
  try {
    if (r.name === 'home' || !['learn', 'lesson', 'vocab', 'premium', 'profile', 'admin'].includes(r.name)) html = await screenHome();
    else if (r.name === 'learn') html = await screenLearn(r.arg);
    else if (r.name === 'lesson') html = await screenLesson(r.arg);
    else if (r.name === 'vocab') html = await screenVocab();
    else if (r.name === 'premium') html = await screenPremium();
    else if (r.name === 'profile') html = await screenProfile();
    else if (r.name === 'admin') html = await screenAdmin();
  } catch (error) {
    if (error.code === 'UNAUTHENTICATED') { state.me = null; renderAuth(); return; }
    html = `<div class="page-head"><div><div class="eyebrow">BAO CHINESE</div><h1>${L('Хатогӣ', 'Ошибка')}</h1></div></div>${errorHTML(errMsg(error))}`;
  }
  app.innerHTML = shell(html, routeName());
  if (opts.keepScroll) window.scrollTo(0, window.scrollY); else window.scrollTo(0, 0);
}

/* ---------- home ---------- */
async function loadCurriculum() { state.curriculum = await api('/api/curriculum'); return state.curriculum; }
async function screenHome() {
  const [cur, me] = await Promise.all([loadCurriculum(), refreshMe()]);
  if (!state.me) throw Object.assign(new Error('UNAUTHENTICATED'), { code: 'UNAUTHENTICATED' });
  const stats = me.stats; const levels = cur.levels;
  const all = levels.flatMap((l) => l.lessons.map((x) => ({ ...x, level: l.level })));
  const next = all.find((l) => !l.locked && !l.completed) || all.find((l) => !l.locked) || null;
  const firstName = (me.user.name || '').split(' ')[0] || L('дӯст', 'друг');
  const free = isFree();
  const pct = Math.min(100, Math.round((stats.dailyXp / Math.max(1, stats.dailyGoal)) * 100));
  const cta = next
    ? `<button class="btn btn-gold btn-lg" data-action="resume-lesson" data-id="${next.id}">▶ ${L('Идома', 'Продолжить')} · HSK ${next.level} · ${L('Дарси', 'Урок')} ${next.lessonNo}</button>`
    : `<a class="btn btn-gold btn-lg" href="#/premium">${L('Кушодани HSK 2–6', 'Открыть HSK 2–6')} ✦</a>`;
  const levelCards = levels.map((lv) => {
    const done = lv.completedLessons; const total = lv.lessonCount; const p = total ? Math.round((done / total) * 100) : 0;
    const allDone = total > 0 && done === total;
    const badge = lv.locked ? `<span class="badge gold">🔒 Premium</span>` : allDone ? `<span class="badge green">✓ ${L('Анҷом', 'Пройден')}</span>` : done > 0 ? `<span class="badge blue">${p}%</span>` : `<span class="badge">${L('Кушода', 'Доступен')}</span>`;
    return `<button class="level-card ${lv.locked ? 'locked' : ''}" data-action="start-level" data-level="${lv.level}">
      <div class="level-top"><div class="level-num">HSK ${lv.level}</div>${badge}</div>
      <div><h3>${L('Зинаи', 'Уровень')} ${lv.level}</h3><div class="lvl-meta">${lv.wordCount} ${L('калима', 'слов')} · ${total} ${L('дарс', 'уроков')}</div></div>
      <div class="progress ${allDone ? 'green' : lv.locked ? '' : 'red'}"><i style="width:${p}%"></i></div>
      <div class="level-foot"><span>${done} ${L('аз', 'из')} ${total} ${L('дарс', 'уроков')}</span><span>${lv.locked ? '🔒' : '→'}</span></div>
    </button>`;
  }).join('');
  const upsell = free
    ? `<div class="notice green mt-3"><span>🎁</span><div><b>${L('Давраи ройгон фаъол аст.', 'Период свободного доступа активен.')}</b> ${L('Ҳама 6 зина, 540 дарс ва 5 400 калима ҳоло барои ҳама кушодаанд. Пардохтҳо муваққатан хомӯшанд.', 'Все 6 уровней, 540 уроков и 5 400 слов сейчас открыты для всех. Платежи временно отключены.')}</div></div>`
    : me.premium
    ? `<div class="notice green"><span>✦</span><div><b>${L('Дастрасии Premium фаъол аст.', 'Доступ Premium активен.')}</b> ${L('Ҳама 6 зина, 540 дарс ва 5 400 калима кушодаанд.', 'Все 6 уровней, 540 уроков и 5 400 слов открыты.')}</div></div>`
    : `<div class="card" style="margin-top:18px;background:linear-gradient(135deg,#fffaf1,#fdf2df);border-color:#ecd9b6">
        <div class="row between wrap">
          <div class="row top" style="gap:13px"><div class="avatar" style="background:#fff0d2;color:#7a5312">✦</div><div><h3 style="font-family:var(--display);font-size:17px">BAO CHINESE PREMIUM — $6.50 / ${L('моҳ', 'мес.')}</h3><p class="soft small" style="margin-top:4px">${L('HSK 2–6, ҳамаи 540 дарс, 5 400 калима ва мисолҳо. Таҷдиди худкор, бекор кардан ҳар вақт.', 'HSK 2–6, все 540 уроков, 5 400 слов и примеры. Автопродление, отмена в любой момент.')}</p></div></div>
          <a class="btn btn-primary" href="#/premium">${L('Кушодани Premium', 'Открыть Premium')} →</a>
        </div>
      </div>`;
  return `<div class="page-head">
      <div><div class="eyebrow">宝 · BAO CHINESE</div><h1>${L('Салом,', 'Привет,')} ${esc(firstName)}!</h1><p>${L('Ҳар рӯз 10 калима — роҳи боварӣ ба HSK 6.', '10 слов в день — уверенный путь к HSK 6.')}</p></div>
      <div class="row">${me.isAdmin ? `<span class="badge dark">${L('Администратор', 'Администратор')}</span>` : ''}${free ? `<span class="badge free-badge">🎁 ${L('Ройгон: HSK 1–6', 'Бесплатно: HSK 1–6')}</span>` : statusBadge(me.subscription.status)}</div>
    </div>
    <section class="hero">
      <div class="hero-copy">
        <div class="hero-kicker">${L('Нақшаи омӯзиши шумо', 'Ваш учебный план')} · HSK 3.0</div>
        <h1>${next ? `${L('Дарси навбатӣ', 'Следующий урок')}: HSK ${next.level} · ${next.lessonNo}` : L('Ҳама дарсҳои кушода анҷом шуданд!', 'Все доступные уроки пройдены!')}</h1>
        <p>${next ? L('10 калима, 10 машқ — тақрибан 5 дақиқа. Пешрафт дар базаи сервер сабт мешавад.', '10 слов, 10 заданий — около 5 минут. Прогресс сохраняется в базе данных сервера.') : L('Кушодани Premium ба шумо HSK 2–6 ва ҳамаи 5 400 калимаро мекушояд.', 'Premium открывает HSK 2–6 и все 5 400 слов.')}</p>
        <div class="hero-actions">${cta}${!me.premium ? `<a class="btn btn-ghost btn-lg" href="#/vocab">${L('Луғат', 'Словарь')} 🀄</a>` : `<a class="btn btn-ghost btn-lg" href="#/premium">${L('Обуна', 'Подписка')} ✦</a>`}</div>
      </div>
      <div class="hero-side">
        <div class="mascot-stage">${mascotImg('welcome', '', 'home')}<div class="mascot-bubble">${stats.streak > 0 ? L(`Серия: ${stats.streak} рӯз! Офарин! 👏`, `Серия: ${stats.streak} дн.! Отлично! 👏`) : L('Салом! Ман BAO ҳастам. Биё дарсро оғоз кунем!', 'Привет! Я BAO. Давай начнём урок!')}</div></div>
        <div class="ring-card">
          <div class="ring" style="--p:${pct}%"><div class="ring-inner"><div><b>${stats.dailyXp}</b><span>xp</span></div></div></div>
          <div><h4>${L('Ҳадафи ҳаррӯза', 'Цель на день')}</h4><p>${stats.dailyXp}/${stats.dailyGoal} XP — ${pct >= 100 ? L('ҳадаф иҷро шуд! 🎉', 'цель выполнена! 🎉') : L('каме монд', 'ещё немного')}</p></div>
        </div>
        <div class="hero-stats">
          <div class="hero-stat"><b>${stats.streak}</b><span>${L('рӯз пайдарпай', 'дней подряд')}</span></div>
          <div class="hero-stat"><b>${stats.xp}</b><span>${L('холи умумӣ', 'всего XP')}</span></div>
          <div class="hero-stat"><b>${free ? L('Ройгон', 'Бесплатно') : (me.premium ? 'Premium' : 'Free')}</b><span>${L('тариф', 'тариф')}</span></div>
        </div>
      </div>
    </section>
    <div class="card-title mt-4 mb-2"><h3 style="font-family:var(--display);font-size:19px">${L('Барномаи омӯзиш', 'Программа обучения')}</h3><span class="pill">HSK 3.0 · 2025</span></div>
    <div class="level-grid">${levelCards}</div>
    ${achievementsHTML(stats, all)}
    ${upsell}`;
}

/* ---------- learn ---------- */
async function screenLearn(arg) {
  const cur = await loadCurriculum();
  const lv = cur.levels.find((l) => String(l.level) === String(arg)) || cur.levels[0];
  const lessons = lv.lessons;
  const done = lv.completedLessons;
  const cards = lessons.map((ls) => {
    const badge = ls.completed ? `<span class="badge green">✓ ${ls.bestScore}%</span>` : ls.locked ? `<span class="badge gold">🔒 Premium</span>` : `<span class="badge red">▶ ${L('Оғоз', 'Старт')}</span>`;
    const preview = (ls.firstWords || []).map((w) => `<span><b>${esc(w.hanzi)}</b>${esc(w.pinyin)}</span>`).join('');
    return `<button class="lesson-card ${ls.completed ? 'done' : ''} ${ls.locked ? 'locked' : ''}" data-action="open-lesson" data-id="${ls.id}">
      <div class="lc-top"><span class="lesson-no">${L('Дарси', 'Урок')} ${ls.lessonNo} · ${L('Блок', 'Блок')} ${ls.unitNo}</span>${badge}</div>
      <h4>${esc(ls.title[state.lang] || ls.title.ru)}</h4>
      <div class="lesson-words-preview">${preview}</div>
      <div class="level-foot"><span>${ls.wordCount} ${L('калима', 'слов')} · 10 ${L('машқ', 'заданий')}</span><span>${ls.locked ? '🔒' : '→'}</span></div>
    </button>`;
  }).join('');
  return `<div class="page-head">
      <div><a class="btn btn-ghost btn-sm mb-2" href="#/home">← ${L('Барнома', 'Программа')}</a><div class="eyebrow">HSK ${lv.level} · HSK 3.0</div><h1>${L('Зинаи', 'Уровень')} HSK ${lv.level}</h1><p>${lv.wordCount} ${L('калима', 'слов')} · ${lv.lessonCount} ${L('дарс', 'уроков')} · ${done} ${L('анҷомшуда', 'пройдено')}</p></div>
      <div class="row"><div class="head-mascot">${mascotImg('reading')}</div>${lv.locked ? `<span class="badge gold">🔒 ${L('Дарсҳои Premium', 'Уроки Premium')}</span>` : `<span class="badge green">${L('Кушода', 'Доступно')}</span>`}</div>
    </div>
    ${lv.locked && !cur.premium ? `<div class="notice gold mb-3"><span>✦</span><div><b>${L('Кушодани зинаи пурра', 'Открыть уровень полностью')}.</b> ${L('Дарсҳои иловагӣ бо обунаи BAO CHINESE PREMIUM — $6.50 / моҳ кушода мешаванд.', 'Остальные уроки открываются с подпиской BAO CHINESE PREMIUM — $6.50 / мес.')} <a href="#/premium" style="text-decoration:underline;font-weight:800">${L('Ба Premium', 'К Premium')} →</a></div></div>` : ''}
    ${lessons.length ? `<div class="lessons-grid">${cards}</div>` : `<div class="card"><div class="empty"><b>${L('Дарсҳо ҳоло нестанд', 'Уроков пока нет')}</b>${L('Администратор бояд калимаҳои ин зинаро ворид кунад.', 'Администратор должен импортировать слова этого уровня.')}</div></div>`}`;
}

/* ---------- lesson player ---------- */
function lockedLessonHTML(lesson, id) {
  const level = lesson?.level || 1;
  const title = lesson?.title ? (lesson.title[state.lang] || lesson.title.ru) : `${L('Дарси', 'Урок')} #${id}`;
  return `<div class="page-head"><div><a class="btn btn-ghost btn-sm mb-2" href="#/learn/${level}">← HSK ${level}</a><div class="eyebrow">HSK ${level}</div><h1>${esc(title)}</h1></div></div>
    <div class="card"><div class="premium-gate">
      <div class="gate-icon">🔒</div>
      <h2>${L('Ин дарс барои аъзои Premium аст', 'Этот урок доступен в Premium')}</h2>
      <p>${L('Бо обунаи BAO CHINESE PREMIUM шумо ҳамаи дарсҳои HSK 1–6, 5 400 калима ва машқҳоро мекушоед. Нарх — $6.50 дар як моҳ, бекор кардан ҳар вақт мумкин.', 'С подпиской BAO CHINESE PREMIUM открываются все уроки HSK 1–6, 5 400 слов и упражнения. Цена — $6.50 в месяц, отмена в любой момент.')}</p>
      <a class="btn btn-primary btn-lg" href="#/premium">${L('Кушодани Premium — $6.50 / моҳ', 'Открыть Premium — $6.50 / мес.')} →</a>
    </div></div>`;
}
async function screenLesson(arg) {
  const id = Number(arg);
  try {
    const pack = await api(`/api/lessons/${id}?lang=${state.lang}`);
    state.lesson = { pack, index: 0, answers: [], selected: null, text: '', checked: null, result: null, submitting: false };
    return lessonHTML();
  } catch (error) {
    if (error.status === 402) { state.lesson = null; return lockedLessonHTML(error.data?.lesson || null, id); }
    if (error.status === 404) return `<div class="page-head"><div><a class="btn btn-ghost btn-sm mb-2" href="#/home">← ${L('Барнома', 'Программа')}</a><h1>${L('Дарс ёфт нашуд', 'Урок не найден')}</h1></div></div>`;
    throw error;
  }
}
function lessonTypeLabel(type) {
  return {
    choice: L('Интихоби тарҷума', 'Выберите перевод'), pinyin: L('Интихоби пиньин', 'Выберите пиньинь'),
    listen: L('Гӯш карда, калимаро интихоб кунед', 'Прослушайте и выберите слово'), type: L('Пиньинро бо ҳарф нависед', 'Напишите пиньинь буквами'),
  }[type] || '';
}
function lessonHTML() {
  const s = state.lesson; if (!s) return '';
  if (s.result) return lessonResultHTML(s);
  const pack = s.pack, l = pack.lesson, ex = pack.exercises[s.index], checked = s.checked, total = pack.exercises.length;
  const pct = Math.round(((s.index + (checked ? 1 : 0)) / total) * 100);
  const tr = ex.translation[state.lang] || ex.translation.ru || ex.translation.en || '';
  const mood = checked ? (checked.correct ? 'happy' : 'encourage') : (ex.type === 'listen' ? 'listening' : ex.type === 'type' ? 'reading' : 'thinking');
  const moodAnim = checked ? (checked.correct ? 'react-happy' : 'react-encourage') : '';
  const moodSay = checked ? (checked.correct ? L('Офарин! Дуруст! 🎉', 'Отлично! Верно! 🎉') : L('Ҳеҷ гап нест, боз кӯшиш кун! 💪', 'Ничего страшного, попробуй ещё! 💪')) : (ex.type === 'listen' ? L('Гӯш мекунам… 🎧', 'Слушаю… 🎧') : ex.type === 'type' ? L('Мехонам… 📖', 'Читаю… 📖') : L('Фикр мекунам… 🤔', 'Думаю… 🤔'));
  const speakBtn = (cls = 'sm') => `<button class="speak-btn ${cls}" data-action="speak" data-text="${esc(ex.hanzi)}" aria-label="${L('Гӯш кардан', 'Прослушать')}">🔊</button>`;
  let prompt = '';
  if (ex.type === 'choice') {
    prompt = `<div class="q-hanzi">${esc(ex.hanzi)}</div><div class="q-pinyin">${esc(ex.pinyin)}</div><div class="q-audio">${speakBtn()}</div>`;
  } else if (ex.type === 'pinyin') {
    prompt = `<div class="q-hanzi">${esc(ex.hanzi)}</div><div class="q-audio">${speakBtn()}</div><div class="small soft">${esc(tr)}</div>`;
  } else if (ex.type === 'listen') {
    prompt = `<div class="center" style="padding:10px 0 4px">${speakBtn()}<div class="q-pinyin mt-2">${L('Тугмаро зер кунед ва калимаро гӯш кунед', 'Нажмите кнопку и прослушайте слово')}</div></div>`;
  } else {
    prompt = `<div class="q-hanzi smaller">${esc(ex.hanzi)}</div><div class="q-pinyin">${esc(tr)}</div><div class="q-audio">${speakBtn()}</div><div class="type-row"><input id="type-input" class="input" type="text" inputmode="latin" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${L('масалан: nihao', 'например: nihao')}" value="${esc(s.text)}" ${checked ? 'disabled' : ''} aria-label="${L('Пиньин', 'Пиньинь')}"></div>`;
  }
  let options = '';
  if (ex.type !== 'type') {
    const oneCol = ex.type === 'choice' && ex.options.some((o) => String(o).length > 18);
    options = `<div class="opts ${oneCol ? 'one-col' : ''}">${ex.options.map((opt, i) => {
      let cls = 'opt';
      if (checked) { if (i === ex.answerIndex) cls += ' correct'; else if (i === s.selected) cls += ' wrong'; cls += ' locked'; }
      else if (i === s.selected) cls += ' selected';
      return `<button class="${cls}" data-action="select-option" data-index="${i}" ${checked ? 'aria-disabled="true"' : ''}><span class="key">${i + 1}</span><span>${esc(opt)}</span></button>`;
    }).join('')}</div>`;
  }
  let feedback = '';
  if (checked) {
    feedback = `<div class="feedback ${checked.correct ? 'good' : 'bad'}">
      <div class="feedback-title">${checked.correct ? `✓ ${L('Дуруст!', 'Верно!')}` : `✕ ${L('Нодуруст', 'Неверно')}`}</div>
      ${!checked.correct ? `<div class="small" style="margin-bottom:8px">${L('Ҷавоби дуруст', 'Правильный ответ')}: <b>${esc(checked.correctAnswer)}</b></div>` : ''}
      <div class="fb-word">${speakBtn()}<b>${esc(ex.hanzi)}</b><span>${esc(ex.pinyin)}${ex.pinyinNumbered ? ` · ${esc(ex.pinyinNumbered)}` : ''}</span></div>
      <div class="small soft">${esc(tr)}${ex.pos ? ` · ${esc(ex.pos)}` : ''}</div>
      ${ex.example?.zh ? `<div class="fb-ex"><b>${esc(ex.example.zh)}</b><br>${esc(ex.example.pinyin || '')}<br>${esc(ex.example[state.lang] || ex.example.ru || ex.example.en || '')}</div>` : ''}
    </div>`;
  }
  const canCheck = ex.type === 'type' ? s.text.trim().length > 0 : s.selected != null;
  let actionBtn;
  if (!checked) actionBtn = `<button class="btn btn-primary btn-lg" data-action="check-answer" id="check-btn" ${canCheck ? '' : 'disabled'}>${L('Санҷидан', 'Проверить')}</button>`;
  else if (s.submitting) actionBtn = `<button class="btn btn-primary btn-lg" disabled>${L('Санҷида истодаем…', 'Проверяем…')}</button>`;
  else actionBtn = `<button class="btn btn-primary btn-lg" data-action="next-exercise">${s.index + 1 >= total ? L('Анҷом додан', 'Завершить') : L('Идома', 'Продолжить')} →</button>`;
  return `<div class="lesson-shell">
    <div class="lesson-top"><a class="btn btn-ghost btn-icon" href="#/learn/${l.level}" data-action="go-learn" data-level="${l.level}" aria-label="${L('Бозгашт', 'Назад')}">←</a><div class="progress"><i style="width:${pct}%"></i></div><span class="lesson-count">${s.index + 1} / ${total}</span></div>
    <div class="lesson-card-main">
      <div class="lesson-mascot-row ${checked ? (checked.correct ? 'good' : 'bad') : ''}">${mascotImg(mood, moodAnim, 'lesson')}<div><div class="q-type">${lessonTypeLabel(ex.type)}</div><div class="mascot-say">${moodSay}</div></div></div>
      ${prompt}${options}${feedback}
      <div class="lesson-actions">${actionBtn}</div>
    </div>
    <div class="center tiny muted mt-2">HSK ${l.level} · ${L('Дарси', 'Урок')} ${l.lessonNo} · ${L('Ҳар ҷавоб дар база сабт мешавад', 'Ответы проверяются на сервере')}</div>
  </div>`;
}
function lessonResultHTML(s) {
  const res = s.result, pack = s.pack, l = pack.lesson;
  const title = res.score >= 80 ? L('Аъло!', 'Отлично!') : res.score >= 50 ? L('Хуб!', 'Хорошо!') : L('Боз кӯшиш кунед!', 'Попробуйте ещё!');
  const resultMood = 'celebrate';
  const resultAnim = 'react-celebrate';
  const resultSay = res.score >= 80 ? L('Дарс анҷом шуд! Ту аъло кор кардӣ! 🏆', 'Урок пройден! Ты отлично справился! 🏆') : res.score >= 50 ? L('Хуб кор кардӣ! Идома деҳ! 👏', 'Хорошая работа! Продолжай! 👏') : L('Ҳар хато — қадами нав ба сӯи дониш! 💪', 'Каждая ошибка — шаг к знаниям! 💪');
  const settle = `<div class="result-mascot">${mascotImg(resultMood, resultAnim, 'lesson')}</div><p class="mascot-say center" style="margin-bottom:10px">${resultSay}</p>`;
  const review = pack.exercises.map((ex) => `<div class="review-row"><button class="speak-btn sm" data-action="speak" data-text="${esc(ex.hanzi)}">🔊</button><span class="rw-hanzi">${esc(ex.hanzi)}</span><span class="grow"><span class="rw-py">${esc(ex.pinyin)}</span><span class="rw-tr" style="display:block">${esc(ex.translation[state.lang] || ex.translation.ru)}</span></span></div>`).join('');
  return `<div class="lesson-shell"><div class="card result-card">
    ${res.score >= 80 ? confettiHTML() : ''}
    ${settle}
    <h2>${title}</h2>
    <p class="soft">${L('Дарси', 'Урок')} ${l.lessonNo} · HSK ${l.level} · ${esc(l.title[state.lang] || l.title.ru)}</p>
    <div class="score-ring" style="--p:${res.score}"><div><b>${res.score}%</b><span>${res.correct}/${res.total}</span></div></div>
    <div class="result-stats"><span class="badge gold">+${res.xpAwarded} XP</span><span class="badge green">✓ ${res.correct} ${L('дуруст', 'верно')}</span><span class="badge ${res.score >= 50 ? 'blue' : 'red'}">${res.total - res.correct} ${L('хато', 'ошибок')}</span></div>
    <div class="row" style="justify-content:center;flex-wrap:wrap"><a class="btn btn-primary btn-lg" href="#/learn/${l.level}" data-action="go-learn" data-level="${l.level}">${L('Ба дарсҳои HSK', 'К урокам HSK')} ${l.level}</a><button class="btn btn-ghost btn-lg" data-action="retry-lesson">${L('Такрор', 'Повторить')}</button></div>
    <div class="result-review"><div class="card-title"><h3>${L('Калимаҳои дарс', 'Слова урока')}</h3><span class="pill">${pack.exercises.length} ${L('калима', 'слов')}</span></div>${review}</div>
  </div></div>`;
}

/* ---------- vocabulary ---------- */
async function screenVocab() {
  const v = state.vocab;
  const params = new URLSearchParams({ curriculum: '3.0', page: String(v.page), limit: String(v.limit) });
  if (v.level) params.set('level', v.level);
  if (v.search) params.set('search', v.search);
  try {
    const data = await api('/api/vocabulary?' + params.toString());
    v.rows = data.words; v.total = data.total; v.pages = data.pages; v.error = null;
    return vocabHTML();
  } catch (error) {
    if (error.status === 402) { v.rows = []; v.total = 0; v.pages = 1; v.error = 'PREMIUM_REQUIRED'; return vocabLockedHTML(); }
    throw error;
  }
}
function vocabHeaderHTML() {
  const free = isFree();
  const premium = Boolean(state.me?.premium || free);
  return `<div class="page-head">
    <div><div class="eyebrow">HSK 3.0 · 1–6</div><h1>${L('Луғати чинӣ', 'Словарь китайского')}</h1><p>${L('5 400 калима бо иероглиф, пиньин, овоз, тарҷума ба тоҷикӣ, русӣ ва англисӣ ва мисолҳо.', '5 400 слов с иероглифом, пиньинем, озвучкой, переводом на таджикский, русский и английский и примерами.')}</p></div>
    <div class="row wrap"><div class="head-mascot">${mascotImg('reading')}</div>${free ? `<span class="badge free-badge">🎁 ${L('Ройгон: HSK 1–6', 'Бесплатно: HSK 1–6')}</span>` : premium ? `<span class="badge gold">✦ Premium</span>` : `<span class="badge">${L('Ройгон: HSK 1', 'Бесплатно: HSK 1')}</span>`}</div>
  </div>`;
}
function vocabFiltersHTML() {
  const v = state.vocab; const premium = Boolean(state.me?.premium);
  const chips = ['', '1', '2', '3', '4', '5', '6'].map((lv) => {
    const locked = lv !== '' && lv !== '1' && !premium;
    const label = lv === '' ? L('Ҳама', 'Все') : `HSK ${lv}`;
    return `<button class="chip ${String(v.level) === lv ? 'active' : ''}" data-action="vocab-level" data-level="${lv}">${label}${locked ? ' <span class="lock">🔒</span>' : ''}</button>`;
  }).join('');
  return `<div class="vocab-filters">
    <form id="vocab-search-form" class="search-box" role="search"><input class="input" id="vocab-search" type="search" value="${esc(v.search)}" placeholder="${L('Иероглиф, пиньин ё тарҷума…', 'Иероглиф, пиньинь или перевод…')}" aria-label="${L('Ҷустуҷӯ', 'Поиск')}"><button class="btn btn-dark btn-sm" type="submit">${L('Ҷустуҷӯ', 'Найти')}</button></form>
    <div class="row wrap" style="gap:6px">${chips}</div>
  </div>`;
}
function vocabLockedHTML() {
  const lv = state.vocab.level;
  return `${vocabHeaderHTML()}<div class="card">${vocabFiltersHTML()}<div class="premium-gate">
    <div class="gate-icon">🔒</div>
    <h2>HSK ${esc(lv || '2–6')} — ${L('танҳо барои Premium', 'только для Premium')}</h2>
    <p>${L('Калимаҳои HSK 2–6 бо обунаи BAO CHINESE PREMIUM кушода мешаванд. Ҳама 5 400 калима, мисолҳо ва тарҷумаҳо.', 'Слова HSK 2–6 открываются с подпиской BAO CHINESE PREMIUM. Все 5 400 слов, примеры и переводы.')}</p>
    <a class="btn btn-primary btn-lg" href="#/premium">${L('Кушодани Premium — $6.50 / моҳ', 'Открыть Premium — $6.50 / мес.')} →</a>
    ${state.vocab.search ? `<div class="tiny muted mt-2">${L('Ҷустуҷӯ дар ҳисоби ройгон танҳо HSK 1-ро дар бар мегирад.', 'Поиск в бесплатном аккаунте охватывает только HSK 1.')}</div>` : ''}
  </div></div>`;
}
function vocabHTML() {
  const v = state.vocab;
  const cards = v.rows.map((w) => {
    const ex = w.example || {};
    const exTr = ex[state.lang] || ex.ru || ex.en || '';
    return `<article class="word-card">
      <div class="word-head">
        <div><div class="word-hanzi">${esc(w.hanzi)}</div><div class="word-pinyin">${esc(w.pinyin)}${w.pinyinNumbered ? ` <span class="muted" style="font-weight:600">· ${esc(w.pinyinNumbered)}</span>` : ''}</div></div>
        <div class="row top" style="gap:6px">
          <div class="word-meta"><span class="badge red">HSK ${w.level}</span>${w.pos ? `<span class="badge">${esc(w.pos)}</span>` : ''}${w.category ? `<span class="badge">${esc(String(w.category).replace(/\|/g, ', '))}</span>` : ''}${w.verified ? `<span class="badge green">✓ ${L('тасдиқшуда', 'проверено')}</span>` : `<span class="badge amber" title="${L('Тарҷумаи мошинӣ, аз ҷониби муаллим санҷида нашудааст', 'Машинный перевод, не проверен преподавателем')}">${L('мошинӣ', 'машинный')}</span>`}</div>
          <button class="speak-btn sm" data-action="speak" data-text="${esc(w.hanzi)}" aria-label="${L('Гӯш кардан', 'Прослушать')}">🔊</button>
        </div>
      </div>
      <div class="word-tr">
        <span class="k">RU</span><span class="v">${esc(w.ru || '—')}</span>
        <span class="k">TG</span><span class="v">${esc(w.tg || '—')}</span>
        <span class="k">EN</span><span class="v">${esc(w.en || '—')}</span>
      </div>
      ${ex.zh ? `<div class="word-ex"><div class="row between top"><div><span class="zh">${esc(ex.zh)}</span><br><span class="py">${esc(ex.pinyin || '')}</span></div><button class="speak-btn sm" data-action="speak" data-text="${esc(ex.zh)}" aria-label="${L('Гӯш кардани мисол', 'Прослушать пример')}">🔊</button></div>${exTr ? `<div class="mt-1">${esc(exTr)}</div>` : ''}</div>` : ''}
    </article>`;
  }).join('');
  const pager = v.pages > 1 ? `<div class="vocab-pager"><button class="btn btn-ghost btn-sm" data-action="vocab-page" data-page="${v.page - 1}" ${v.page <= 1 ? 'disabled' : ''}>← ${L('Қаблӣ', 'Назад')}</button><span class="small soft mono">${v.page} / ${v.pages}</span><button class="btn btn-ghost btn-sm" data-action="vocab-page" data-page="${v.page + 1}" ${v.page >= v.pages ? 'disabled' : ''}>${L('Оянда', 'Далее')} →</button></div>` : '';
  const body = v.rows.length ? `<div class="vocab-grid">${cards}</div>${pager}` : `<div class="card"><div class="empty"><b>${L('Ҳеҷ калима ёфт нашуд', 'Слова не найдены')}</b>${L('Ҷустуҷӯ ё зинаро тағйир диҳед.', 'Измените запрос или уровень.')}</div></div>`;
  return `${vocabHeaderHTML()}<div class="card" style="padding:16px 16px 20px">${vocabFiltersHTML()}${body}
    <div class="notice mt-3"><span>ℹ️</span><div>${L('Тарҷумаҳои тоҷикӣ ва русӣ ба таври мошинӣ тайёр шудаанд ва бо аломати «мошинӣ» ишора карда шудаанд. Тарҷумаҳои англисӣ, пиньин ва мисолҳо аз манбаи кушоди HSK 3.0 гирифта шудаанд. Администратор метавонад ҳар як калимаро дастӣ таҳрир ва тасдиқ кунад.', 'Таджикские и русские переводы подготовлены машинно и помечены значком «машинный». Английские переводы, пиньинь и примеры взяты из открытого источника HSK 3.0. Администратор может вручную отредактировать и подтвердить каждое слово.')}</div></div>
  </div>`;
}

/* ---------- billing UI ---------- */
function paymentMethodLabel(sub) {
  const pm = sub?.paymentMethod; if (!pm) return '—';
  return pm.label || [pm.brand, pm.last4 ? `•••• ${pm.last4}` : ''].filter(Boolean).join(' ') || '—';
}
function subscriptionRowsHTML(sub) {
  const rows = [
    [L('Нақша', 'Тариф'), 'BAO CHINESE PREMIUM · $6.50 / ' + L('моҳ', 'мес.')],
    [L('Провайдер', 'Провайдер'), sub.provider === 'paddle' ? 'Paddle Billing' : sub.provider === 'alif' ? 'Alif Acquiring' : (sub.provider || '—')],
    [L('Пардохти оянда', 'Следующее списание'), sub.cancelAtPeriodEnd ? L('Не — обуна бекор шудааст', 'Нет — подписка отменена') : (sub.nextBillingAt ? fmtDate(sub.nextBillingAt) : '—')],
    [L('Дастрасии Premium то', 'Доступ Premium до'), sub.currentPeriodEnd ? fmtDate(sub.currentPeriodEnd) : '—'],
    [L('Тарзи пардохт', 'Способ оплаты'), paymentMethodLabel(sub)],
  ];
  if (['past_due'].includes(sub.status)) rows.push([L('Кӯшишҳои такрорӣ', 'Попытки продления'), `${sub.retryCount || 0} · ${L('навбатӣ', 'следующая')}: ${sub.nextRetryAt ? fmtDate(sub.nextRetryAt, true) : '—'}`]);
  if (sub.lastPaymentError) rows.push([L('Хатои охирин', 'Последняя ошибка'), sub.lastPaymentError]);
  if (sub.canceledAt) rows.push([L('Бекор карда шуд', 'Отменена'), fmtDate(sub.canceledAt, true)]);
  return `<div class="status-list">${rows.map(([k, v]) => `<div class="status-row"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('')}</div>`;
}
function subscriptionActionsHTML(sub) {
  const active = ['active', 'trialing', 'past_due'].includes(sub.status);
  let html = '';
  if (active && !sub.cancelAtPeriodEnd) html += `<button class="btn btn-danger" data-action="cancel-sub">${L('Бекор кардани обуна', 'Отменить подписку')}</button>`;
  if (active && sub.provider === 'paddle' && sub.providerSubscriptionId) html += `<button class="btn btn-ghost" data-action="update-pm">${L('Иваз кардани тарзи пардохт', 'Обновить способ оплаты')}</button>`;
  return html ? `<div class="row wrap mt-3">${html}</div>` : '';
}
function statusCardHTML(sub, { forProfile = false } = {}) {
  const active = ['active', 'trialing', 'past_due'].includes(sub.status);
  if (state.me.isAdmin) return `<div class="status-card"><div class="status-head"><h3 style="font-family:var(--display);font-size:16px">${L('Обуна', 'Подписка')}</h3><span class="badge dark">${L('Администратор', 'Администратор')}</span></div><p class="soft small">${L('Ҳамчун администратор шумо дастрасии пурра ба HSK 1–6 доред. Обунаи шахсӣ лозим нест.', 'Как администратор вы имеете полный доступ к HSK 1–6. Личная подписка не требуется.')}</p></div>`;
  if (state.me.freeMode) {
    return `<div class="status-card">
      <div class="status-head"><h3 style="font-family:var(--display);font-size:16px">${L('Обуна', 'Подписка')}</h3><span class="badge free-badge">🎁 ${L('Давраи ройгон', 'Свободный период')}</span></div>
      <div class="notice green mb-2"><span>🎁</span><div><b>${L('Дастрасии ройгон ба HSK 1–6 фаъол аст.', 'Бесплатный доступ к HSK 1–6 активен.')}</b> ${L('Дар давраи озмоиш ҳама дарсҳо ва калимаҳо кушодаанд. Пардохтҳо муваққатан хомӯшанд.', 'Во время тестирования все уроки и слова открыты. Платежи временно отключены.')}</div></div>
      ${sub.id ? subscriptionRowsHTML(sub) : `<p class="small soft">${L('Обунаи пулакӣ лозим нест. Баъдтар Premium бо нархи $6.50 / моҳ дастрас мешавад.', 'Платная подписка не нужна. Позже Premium будет доступен по цене $6.50 / мес.')}</p>`}
    </div>`;
  }
  if (!active) {
    return `<div class="status-card">
      <div class="status-head"><h3 style="font-family:var(--display);font-size:16px">${L('Обуна', 'Подписка')}</h3>${statusBadge(sub.status)}</div>
      <p class="soft small mb-2">${sub.status === 'pending' ? L('Пардохт дар интизорӣ аст. Провайдер ҳоло тасдиқ накардааст — дастрасӣ фақат баъди тасдиқи сервер кушода мешавад.', 'Платёж ожидает подтверждения провайдера — доступ откроется только после серверной проверки.') : sub.status === 'refunded' ? L('Пардохт баргардонида шуд; дастрасии Premium ғайрифаъол аст.', 'Платёж возвращён; доступ Premium неактивен.') : sub.status === 'expired' ? L('Мӯҳлати обуна анҷом ёфт. Барои идома Premium-ро дубора фаъол кунед.', 'Срок подписки истёк. Чтобы продолжить, оформите Premium снова.') : sub.status === 'canceled' ? L('Обуна бекор шудааст. Дастрасии Premium ғайрифаъол аст.', 'Подписка отменена. Доступ Premium неактивен.') : L('Ҳисоби ройгон: HSK 1 ва дарсҳои намунавӣ кушодаанд.', 'Бесплатный аккаунт: доступны HSK 1 и пробные уроки.')}</p>
      <a class="btn btn-primary" href="#/premium">${L('Premium — $6.50 / моҳ', 'Premium — $6.50 / мес.')} →</a>
    </div>`;
  }
  let notice = '';
  if (sub.status === 'past_due') notice = `<div class="notice red mb-2"><span>⚠️</span><div><b>${L('Пардохти такрорӣ тасдиқ нашуд.', 'Платёж за продление не подтверждён.')}</b> ${L('Дастрасӣ ҳоло кушода аст. Тарзи пардохтро дар провайдер навсозӣ кунед — пас аз он кӯшишҳои такрорӣ идома меёбанд.', 'Доступ пока открыт. Обновите способ оплаты у провайдера — повторные попытки продолжатся.')}</div></div>`;
  else if (sub.cancelAtPeriodEnd) notice = `<div class="notice gold mb-2"><span>🗓</span><div><b>${L('Обуна бекор карда шуд.', 'Подписка отменена.')}</b> ${L('Premium то', 'Premium доступен до')} ${fmtDate(sub.currentPeriodEnd)}. ${L('Пас аз ин маблағ гирифта намешавад.', 'После этой даты списаний не будет.')}</div></div>`;
  else notice = `<div class="notice green mb-2"><span>✦</span><div><b>${L('Premium фаъол аст.', 'Premium активен.')}</b> ${L('Ҳамаи дарсҳо ва калимаҳои HSK 1–6 кушодаанд.', 'Все уроки и слова HSK 1–6 открыты.')}</div></div>`;
  return `<div class="status-card">
    <div class="status-head"><h3 style="font-family:var(--display);font-size:16px">${L('Обунаи шумо', 'Ваша подписка')}</h3>${statusBadge(sub.status)}</div>
    ${notice}${subscriptionRowsHTML(sub)}${subscriptionActionsHTML(sub)}
    ${!forProfile ? `<div class="tiny muted mt-2">${L('Бекор кардан дастрасиро то охири давраи пардохтшуда нигоҳ медорад.', 'Отмена сохраняет доступ до конца уже оплаченного периода.')}</div>` : ''}
  </div>`;
}
function runtimeLine(p) {
  if (p.freeModePaused) return `<span class="dot amber"></span>${p.id === 'paddle' ? 'Paddle' : 'Alif'}: ${L('муваққатан хомӯш (давраи ройгон)', 'временно отключён (свободный период)')}`;
  if (p.id === 'paddle') return p.configured ? `<span class="dot green"></span>${L('Paddle: тайёр', 'Paddle: готов')} (${p.environment === 'production' ? 'live' : 'sandbox'})` : `<span class="dot amber"></span>${L('Paddle: интизори танзим', 'Paddle: ожидает настройки')}`;
  return `<span class="dot amber"></span>${L('Alif Acquiring: интизори тасдиқи API-и такрорӣ', 'Alif Acquiring: ожидает подтверждения recurring API')}`;
}
function checkoutCardHTML(opts) {
  if (opts.freeMode) return `<div class="card"><div class="notice green"><span>🎁</span><div><b>${L('Пардохтҳо муваққатан хомӯшанд.', 'Платежи временно отключены.')}</b> ${L('Давраи ройгон: ҳама зинаҳо кушодаанд. Пардохтҳои Paddle ва Alif баъдтар фаъол карда мешаванд.', 'Свободный период: все уровни открыты. Платежи Paddle и Alif будут включены позже.')}</div></div></div>`;
  const available = opts.methods.filter((m) => m.availableProviders.length > 0);
  const unavailable = opts.methods.filter((m) => m.availableProviders.length === 0);
  const providerStatus = opts.providers.map((p) => `<div class="row small soft" style="gap:6px">${runtimeLine(p)}</div>`).join('');
  if (!available.length) {
    const disabled = opts.methods.map((m) => {
      const first = m.providers[0];
      const sub = first === 'alif' ? 'Alif Acquiring · ' + L('ҳолат: интизори тасдиқ', 'статус: ожидает подтверждения') : 'Paddle · ' + L('ҳолат: интизори танзим', 'статус: ожидает настройки');
      return `<div class="method disabled"><span class="m-ic">${methodIcon(m.id)}</span><span><span class="m-name">${esc(paymentMethodName(m))}</span><span class="m-sub">${esc(sub)}</span></span></div>`;
    }).join('');
    return `<div class="card"><div class="card-title"><h3>${L('Пардохти Premium', 'Оплата Premium')}</h3><span class="badge amber">${L('Интизори танзим', 'Ожидает настройки')}</span></div>
      <div class="notice gold mb-3"><span>⚙️</span><div><b>${L('Интегратсияи пардохт ҳоло танзим нашудааст.', 'Интеграция оплаты ещё не настроена.')}</b><br>${L('Барои фаъол кардани пардохтҳои воқеӣ администратор бояд маълумоти провайдерро дар танзимот ворид кунад. Пардохтҳои озмоишӣ ё сохтагӣ иҷро намешаванд.', 'Чтобы включить реальные платежи, администратор должен указать данные провайдера в настройках. Тестовые или фиктивные платежи не имитируются.')}</div></div>
      <div class="method-list mb-3">${disabled}</div>
      <div class="status-list">${opts.providers.map((p) => `<div class="status-row"><span class="k">${p.id === 'paddle' ? 'Paddle Billing' : 'Alif Acquiring'}</span><span class="v">${p.id === 'paddle' ? (p.configured ? L('Тайёр', 'Готов') : L('Интизори танзим', 'Ожидает настройки')) : L('Интизори тасдиқи API', 'Ожидает подтверждения API')}</span></div>`).join('')}</div>
      ${opts.business?.support_email ? `<div class="tiny muted mt-3">${L('Дастгирӣ', 'Поддержка')}: <a href="mailto:${esc(opts.business.support_email)}" style="text-decoration:underline">${esc(opts.business.support_email)}</a></div>` : ''}
    </div>`;
  }
  const availHtml = available.map((m) => `<label class="method"><input type="radio" name="method" value="${m.id}" data-change="checkout-method" ${state.checkoutMethod === m.id ? 'checked' : ''}><span class="radio"></span><span class="m-ic">${methodIcon(m.id)}</span><span class="grow"><span class="m-name">${esc(paymentMethodName(m))}</span><span class="m-sub">${m.availableProviders.map((p) => p === 'paddle' ? 'Paddle Billing · ' + L('таҷдиди худкор', 'автопродление') : 'Alif').join(' · ')}</span></span></label>`).join('');
  const otherHtml = unavailable.map((m) => {
    const first = m.providers[0];
    const sub = first === 'alif' ? 'Alif Acquiring · ' + L('интизори тасдиқи API', 'ожидает подтверждения API') : 'Paddle · ' + L('ғайрифаъол дар танзимот', 'отключён в настройках');
    return `<div class="method disabled"><span class="m-ic">${methodIcon(m.id)}</span><span class="grow"><span class="m-name">${esc(paymentMethodName(m))}</span><span class="m-sub">${esc(sub)}</span></span><span class="badge">${L('Белокуфта', 'Недоступно')}</span></div>`;
  }).join('');
  const canPay = Boolean(state.checkoutMethod) && state.checkoutConsent && !state.checkoutBusy;
  const btnLabel = state.checkoutBusy ? L('Гузариш ба саҳифаи пардохт…', 'Переход к оплате…') : `${L('Идома ба пардохти бехатар', 'Перейти к безопасной оплате')} · $6.50`;
  return `<div class="card">
    <div class="card-title"><h3>${L('Пардохти Premium', 'Оплата Premium')}</h3><span class="badge gold">$6.50 / ${L('моҳ', 'мес.')}</span></div>
    ${state.checkoutError ? `<div class="notice red mb-2"><span>⚠️</span><div>${esc(state.checkoutError)}</div></div>` : ''}
    <div class="checkout">
      <div><div class="label mb-2">${L('Тарзи пардохт', 'Способ оплаты')}</div><div class="method-list">${availHtml}${otherHtml}</div></div>
      <label class="consent"><input type="checkbox" id="checkout-consent" data-change="checkout-consent" ${state.checkoutConsent ? 'checked' : ''}><span>${L('Ман розӣ ҳастам, ки обунаи <b>BAO CHINESE PREMIUM</b> ($6.50 ҳар моҳ) ба таври худкор таҷдид карда шавад ва маблағ аз тарзи пардохти интихобшуда то вақти бекор кардан гирифта шавад. Ман метавонам ҳар вақт бекор кунам; дастрасӣ то охири давраи пардохтшуда нигоҳ дошта мешавад.', 'Я согласен(-на), что подписка <b>BAO CHINESE PREMIUM</b> ($6.50 в месяц) продлевается автоматически и стоимость списывается с выбранного способа оплаты до отмены. Я могу отменить её в любой момент; доступ сохраняется до конца оплаченного периода.')}</span></label>
      <button class="btn btn-primary btn-lg btn-block" id="checkout-btn" data-action="checkout" ${canPay ? '' : 'disabled'}>${btnLabel}</button>
      <div class="tiny muted">${L('Пардохт дар саҳифаи бехатари провайдер сурат мегирад. Маълумоти корт, CVV ё рамзҳои пинҳонӣ дар сервери мо нигоҳ дошта намешаванд. Фаъолсозии Premium танҳо пас аз тасдиқи имзошудаи webhook аз ҷониби сервер анҷом мешавад.', 'Оплата проходит на защищённой странице провайдера. Данные карты, CVV и секретные коды не хранятся на нашем сервере. Premium активируется только после проверки подписанного webhook на сервере.')}</div>
    </div>
  </div>`;
}
function updateCheckoutButton() {
  const btn = document.getElementById('checkout-btn'); if (!btn) return;
  const canPay = Boolean(state.checkoutMethod) && state.checkoutConsent && !state.checkoutBusy;
  btn.disabled = !canPay;
  btn.textContent = state.checkoutBusy ? L('Гузариш ба саҳифаи пардохт…', 'Переход к оплате…') : `${L('Идома ба пардохти бехатар', 'Перейти к безопасной оплате')} · $6.50`;
}

function proofStatusLabel(s) { return { pending: L('Дар интизорӣ', 'На проверке'), approved: L('Тасдиқшуда', 'Подтверждён'), rejected: L('Радшуда', 'Отклонён') }[s] || s; }
function paymentProofCardHTML(requests = []) {
  const today = new Date().toISOString().slice(0, 10);
  const list = requests.length ? `<div class="proof-list mt-2">${requests.map((r) => `<div class="proof-item"><div class="row between"><b>${money(r.amountCents, r.currency)}</b><span class="badge ${r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}">${esc(proofStatusLabel(r.status))}</span></div><span class="sub">${fmtDate(r.createdAt, true)} · ${esc(r.method || '—')}${r.paidAt ? ' · ' + L('санаи пардохт', 'дата оплаты') + ': ' + fmtDate(r.paidAt) : ''}</span>${r.reviewNote ? `<div class="tiny muted">${L('Шарҳ', 'Комментарий')}: ${esc(r.reviewNote)}</div>` : ''}</div>`).join('')}</div>` : '';
  return `<div class="card" id="payment-proof">
    <div class="card-title"><h3>${L('Исботи пардохт', 'Подтверждение оплаты')}</h3><span class="badge">${L('Скриншот', 'Скриншот')}</span></div>
    <p class="small soft mb-2">${L('Агар шумо пардохтро бо корти бонкӣ ё усули маҳаллӣ анҷом дода бошед, скриншоти пардохтро фиристед. Соҳиби платформа онро мебинад ва пас аз тасдиқ Premium-ро барои 30 рӯз фаъол мекунад.', 'Если вы оплатили банковской картой или локальным способом, отправьте скриншот платежа. Владелец платформы увидит его и после проверки активирует Premium на 30 дней.')}</p>
    <form id="payment-proof-form" class="stack">
      <div class="form-grid">
        <div class="field"><label for="proof-amount">${L('Маблағ (USD)', 'Сумма (USD)')}</label><input class="input" id="proof-amount" name="amount" type="number" step="0.01" min="0.01" value="6.50" required></div>
        <div class="field"><label for="proof-paid-at">${L('Санаи пардохт', 'Дата платежа')}</label><input class="input" id="proof-paid-at" name="paidAt" type="date" value="${today}" max="${today}" required></div>
        <div class="field"><label for="proof-method">${L('Тарзи пардохт', 'Способ оплаты')}</label><select class="input" id="proof-method" name="method">${['Visa', 'Mastercard', 'Korti Milli', 'Alipay', 'WeChat Pay', 'Bank transfer', 'Other'].map((m) => `<option value="${m}">${m}</option>`).join('')}</select></div>
        <div class="field"><label for="proof-note">${L('Шарҳ (ихтиёрӣ)', 'Комментарий (необязательно)')}</label><input class="input" id="proof-note" name="note" maxlength="300" placeholder="${L('Рақами амалиёт ё ном', 'Номер операции или имя')}"></div>
      </div>
      <div class="upload-box"><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" id="proof-file" data-file="proof"><span class="small muted" id="proof-file-name">${state.proofFile ? esc(state.proofFile.name) : L('Скриншот интихоб нашудааст (JPG, PNG, WEBP, GIF)', 'Скриншот не выбран (JPG, PNG, WEBP, GIF)')}</span></div>
      <div><button class="btn btn-dark" type="submit">${L('Фиристодани исботи пардохт', 'Отправить подтверждение')} →</button></div>
    </form>
    ${list}
  </div>`;
}

/* ---------- premium screen ---------- */
async function screenPremium() {
  const [opts, me, reqs] = await Promise.all([api('/api/subscription/payment-options'), api('/api/me'), api('/api/payment-requests').catch(() => ({ requests: [] }))]);
  state.me = me; state.options = opts; state.proofRequests = reqs.requests || [];
  if (!state.checkoutMethod) { const first = opts.methods.find((m) => m.availableProviders.length > 0); state.checkoutMethod = first ? first.id : null; }
  else if (!opts.methods.some((m) => m.id === state.checkoutMethod && m.availableProviders.length > 0)) { const first = opts.methods.find((m) => m.availableProviders.length > 0); state.checkoutMethod = first ? first.id : null; }
  return premiumHTML(opts, me, state.proofRequests);
}
function premiumHTML(opts, me, requests = []) {
  const sub = me.subscription; const active = ['active', 'trialing', 'past_due'].includes(sub.status);
  const free = Boolean(opts.freeMode);
  const showCheckout = !free && !me.isAdmin && ['free', 'expired', 'canceled', 'refunded', 'pending'].includes(sub.status);
  const freeNotice = free ? `<div class="notice green mb-3"><span>🎁</span><div><b>${L('Давраи ройгон фаъол аст — ҳамаи зинаҳои HSK 1–6 кушодаанд.', 'Свободный период активен — все уровни HSK 1–6 открыты.')}</b> ${L('Пардохтҳо муваққатан хомӯшанд. Обунаи Premium ва пардохтҳо барои оянда нигоҳ дошта шудаанд.', 'Платежи временно отключены. Подписка Premium и платежи сохранены для будущего.')}</div></div>` : '';
  const features = [
    L('Ҳама 6 зинаи HSK 1–6', 'Все 6 уровней HSK 1–6'), L('540 дарси интерактивӣ', '540 интерактивных уроков'),
    L('5 400 калима бо тарҷума ба TG/RU/EN', '5 400 слов с переводом TG/RU/EN'), L('Ҳама машқҳо ва мисолҳо', 'Все упражнения и примеры'),
    L('Таҷдиди худкор ва бекор кардан ҳар вақт', 'Автопродление и отмена в любой момент'), L('Дастрасӣ то охири давраи пардохтшуда', 'Доступ до конца оплаченного периода'),
  ];
  return `${freeNotice}<div class="page-head"><div><div class="eyebrow">BAO CHINESE · ${L('Обуна', 'Подписка')}</div><h1>Premium</h1><p>${L('Як нақша — ҳама имкониятҳо. Нархи шаффоф, бе маблағҳои пинҳонӣ.', 'Один тариф — все возможности. Прозрачная цена, без скрытых списаний.')}</p></div></div>
    <section class="plan-hero"><div class="plan-grid">
      <div><div class="plan-kicker">${L('Нақшаи ягона', 'Единый тариф')}</div><h1>BAO CHINESE PREMIUM<small>宝 · HSK 1–6 · ${L('Ҳама дарсҳо кушодаанд', 'Все уроки открыты')}</small></h1><p>${L('Обунаи моҳона бо таҷдиди худкор. Ҳама зинаҳо, калимаҳо, машқҳо ва мисолҳо — бе маҳдудият.', 'Ежемесячная подписка с автопродлением. Все уровни, слова, упражнения и примеры — без ограничений.')}</p>
        <ul class="plan-feats">${features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul></div>
      <div class="price-box"><div class="badge gold">${free ? L('Нархи оянда', 'Цена на будущее') : L('Ҳар моҳ', 'Ежемесячно')}</div><div class="price-main"><sup>$</sup>6.50<small>/ ${L('моҳ', 'мес.')}</small></div><div class="price-note">${free ? L('Ҳоло ройгон · Пардохтҳо муваққатан хомӯшанд', 'Сейчас бесплатно · Платежи временно отключены') : L('Таҷдиди худкор · Бекор кардан ҳар вақт', 'Автопродление · Отмена в любой момент')}</div></div>
    </div></section>
    <div class="split mt-3">
      <div class="stack gap-lg">
        ${me.isAdmin ? `<div class="notice blue"><span>🛡</span><div><b>${L('Дастрасии администратор.', 'Доступ администратора.')}</b> ${L('Шумо ҳамчун администратор ҳамаи дарсҳоро бе обуна мебинед.', 'Как администратор вы видите все уроки без подписки.')}</div></div>` : ''}
        ${showCheckout ? checkoutCardHTML(opts) : ''}
        ${me.isAdmin || free ? '' : paymentProofCardHTML(requests)}
        <div class="notice"><span>🔒</span><div><b>${L('Пардохти бехатар ва шаффоф.', 'Безопасная и прозрачная оплата.')}</b><br>${L('Провайдер пардохтро коркард мекунад ва ба ҳисоби бонкии ба қайд гирифташудаи тиҷоратӣ мефиристад. Маблағ ба корт фавран гузаронида намешавад: ҳолати воқеии пардохт ва санаи ҳисоббаробаркунӣ дар панели администратор нишон дода мешавад.', 'Провайдер обрабатывает платёж и перечисляет средства на зарегистрированный банковский счёт бизнеса. Средства не поступают на карту мгновенно: фактический статус выплаты и дата расчёта отображаются в панели администратора.')}</div></div>
      </div>
      <div class="stack gap-lg">
        ${me.isAdmin ? statusCardHTML(sub) : active ? statusCardHTML(sub) : statusCardHTML(sub)}
        <div class="card flat"><div class="card-title"><h3>${L('Чӣ тавр кор мекунад', 'Как это работает')}</h3></div><ol class="small-list">
          <li>${L('Шумо Premium-ро интихоб мекунед ва тарзи пардохтро мегиред.', 'Вы выбираете Premium и способ оплаты.')}</li>
          <li>${L('Пардохт дар саҳифаи бехатари провайдер анҷом мешавад.', 'Оплата проходит на защищённой странице провайдера.')}</li>
          <li>${L('Сервер webhook-и имзошударо месанҷад ва обунаро дар база фаъол мекунад.', 'Сервер проверяет подписанный webhook и активирует подписку в базе.')}</li>
          <li>${L('Санаи пардохти оянда нигоҳ дошта мешавад; дар вақти лозимӣ пардохти такрорӣ кӯшиш карда мешавад.', 'Сохраняется дата следующего списания; в срок выполняется попытка продления.')}</li>
          <li>${L('Агар пардохт ноком шавад, шумо огоҳ мешавед ва метавонед тарзи пардохтро бехатар навсозӣ кунед.', 'Если платёж не проходит, вы получаете уведомление и можете безопасно обновить способ оплаты.')}</li>
          <li>${L('Ҳама амалҳои пардохт ва тағйири обуна дар audit log сабт мешаванд.', 'Все платёжные операции и изменения подписки записываются в audit log.')}</li>
        </ol></div>
        <div class="card flat"><div class="card-title"><h3>${L('Ҳолати провайдерҳо', 'Статус провайдеров')}</h3></div><div class="status-list">${opts.providers.map((p) => `<div class="status-row"><span class="k">${p.id === 'paddle' ? 'Paddle Billing' : 'Alif Acquiring'}</span><span class="v">${p.id === 'paddle' ? (free ? L('Муваққатан хомӯш', 'Временно отключён') : (p.configured ? '✓ ' + L('тайёр', 'готов') : L('Интизори танзим', 'Ожидает настройки'))) : L('Интизори тасдиқи API', 'Ожидает подтверждения API')}</span></div>`).join('')}</div><div class="tiny muted mt-2">${L('Кортҳои Visa/Mastercard, Alipay, WeChat Pay ва усулҳои маҳаллии Тоҷикистон (масалан, Корти Миллӣ) танҳо вақте дастрасанд, ки провайдер онҳоро дастгирӣ ва администратор фаъол карда бошад.', 'Карты Visa/Mastercard, Alipay, WeChat Pay и локальные методы Таджикистана (например, Корти Милли) доступны только тогда, когда их поддерживает провайдер и они включены администратором.')}</div></div>
      </div>
    </div>`;
}

/* ---------- profile ---------- */
async function screenProfile() {
  const me = await refreshMe();
  if (!me) throw Object.assign(new Error('UNAUTHENTICATED'), { code: 'UNAUTHENTICATED' });
  const u = me.user; const initial = (u.name || 'B').trim().charAt(0).toUpperCase() || 'B';
  const icons = { payment_ok: '✅', payment_failed: '⚠️', canceled: '🗓', expired: '⌛', refunded: '↩️' };
  const notifs = (me.notifications || []).length
    ? me.notifications.map((n) => `<div class="notif"><div class="n-ic">${icons[n.type] || '🔔'}</div><div class="grow"><b>${esc(n.title)}</b><p>${esc(n.body)}</p><span class="n-time">${timeAgo(n.createdAt)}</span></div></div>`).join('')
    : `<div class="empty">${L('Огоҳиномаҳо ҳоло нестанд.', 'Уведомлений пока нет.')}</div>`;
  return `<div class="page-head"><div><div class="eyebrow">BAO CHINESE</div><h1>${L('Профил', 'Профиль')}</h1><p>${L('Ҳисоб, омӯзиш ва обунаи шумо.', 'Ваш аккаунт, обучение и подписка.')}</p></div></div>
    <div class="profile-grid">
      <div class="stack gap-lg">
        <div class="card">
          <div class="profile-head"><div class="avatar lg ${me.isAdmin ? 'admin' : ''}">${esc(initial)}</div><div class="grow"><h3 style="font-family:var(--display);font-size:17px">${esc(u.name)}</h3><div class="small muted">${esc(u.email)}</div>          <div class="row mt-1" style="gap:6px">${me.isAdmin ? `<span class="badge dark">${L('Администратор', 'Администратор')}</span>` : `<span class="badge">${L('Донишҷӯ', 'Студент')}</span>`}${me.freeMode ? `<span class="badge free-badge">🎁 ${L('Ройгон: HSK 1–6', 'Бесплатно: HSK 1–6')}</span>` : statusBadge(me.subscription.status)}</div></div></div>
          <div class="grid-3" style="gap:8px;margin-top:12px"><div class="kpi" style="box-shadow:none"><div class="k-label">XP</div><div class="k-value">${me.stats.xp}</div></div><div class="kpi" style="box-shadow:none"><div class="k-label">${L('Рӯзҳо', 'Серия')}</div><div class="k-value">${me.stats.streak}</div></div><div class="kpi" style="box-shadow:none"><div class="k-label">${L('Имрӯз', 'Сегодня')}</div><div class="k-value">${me.stats.dailyXp}</div></div></div>
          <div class="tiny muted mt-2">${L('Ба ҳисоб аз', 'В аккаунте с')} ${fmtDate(u.createdAt)}</div>
        </div>
        <div class="card"><div class="card-title"><h3>${L('Маълумоти шахсӣ', 'Личные данные')}</h3></div>
          <form id="profile-form" class="stack">
            <div class="field"><label for="profile-name">${L('Ном', 'Имя')}</label><input class="input" id="profile-name" name="name" value="${esc(u.name)}" maxlength="60" required></div>
            <div class="field"><label for="profile-email">${L('Почтаи электронӣ', 'Email')}</label><input class="input" id="profile-email" value="${esc(u.email)}" disabled></div>
            <div class="field"><label for="profile-lang">${L('Забони интерфейс', 'Язык интерфейса')}</label><select class="input" id="profile-lang" name="preferredLang"><option value="tg" ${u.preferredLang === 'tg' ? 'selected' : ''}>Тоҷикӣ</option><option value="ru" ${u.preferredLang === 'ru' ? 'selected' : ''}>Русский</option></select></div>
            <div><button class="btn btn-dark" type="submit">${L('Нигоҳ доштан', 'Сохранить')}</button></div>
          </form>
        </div>
        <div class="card"><div class="card-title"><h3>${L('Иваз кардани рамз', 'Смена пароля')}</h3></div>
          <form id="password-form" class="stack">
            <div class="field"><label for="pw-current">${L('Рамзи кунунӣ', 'Текущий пароль')}</label><input class="input" id="pw-current" name="currentPassword" type="password" autocomplete="current-password" required></div>
            <div class="field"><label for="pw-new">${L('Рамзи нав (ҳадди ақал 8 аломат)', 'Новый пароль (минимум 8 символов)')}</label><input class="input" id="pw-new" name="newPassword" type="password" autocomplete="new-password" minlength="8" required></div>
            <div><button class="btn btn-ghost" type="submit">${L('Иваз кардани рамз', 'Изменить пароль')}</button></div>
          </form>
        </div>
      </div>
      <div class="stack gap-lg">
        ${statusCardHTML(me.subscription, { forProfile: true })}
        ${me.isAdmin || me.freeMode ? '' : `<div class="card flat"><div class="row between wrap"><div><h3 style="font-family:var(--display);font-size:15px">BAO CHINESE PREMIUM</h3><p class="small soft">$6.50 / ${L('моҳ', 'мес.')} · HSK 1–6</p></div><a class="btn btn-primary btn-sm" href="#/premium">${me.premium ? L('Идора кардани обуна', 'Управление подпиской') : L('Кушодани Premium', 'Открыть Premium')}</a></div></div>`}
        <div class="card"><div class="card-title"><h3>${L('Огоҳиномаҳо', 'Уведомления')}</h3>${(me.notifications || []).some((n) => !n.readAt) ? `<button class="btn btn-ghost btn-sm" data-action="read-notifications">${L('Хондам', 'Прочитано')}</button>` : ''}</div>${notifs}</div>
        <button class="btn btn-danger btn-block" data-action="logout">${L('Баромад аз ҳисоб', 'Выйти из аккаунта')}</button>
      </div>
    </div>`;
}

/* ---------- admin ---------- */
function payStatusLabel(status) {
  return { succeeded: L('Бомуваффақият', 'Успешно'), failed: L('Ноком', 'Ошибка'), pending: L('Дар интизорӣ', 'Ожидает'), refunded: L('Баргардонидашуда', 'Возврат'), disputed: L('Баҳс', 'Спор') }[status] || status;
}
function payStatusClass(status) { return { succeeded: 'green', failed: 'red', pending: 'amber', refunded: 'blue', disputed: 'red' }[status] || ''; }
async function screenAdmin() {
  if (!state.me?.isAdmin) return `<div class="card"><div class="empty"><b>${L('Дастрасӣ нест', 'Доступ запрещён')}</b>${L('Ин бахш танҳо барои соҳиби платформа (qnabibullo@gmail.com) аст.', 'Этот раздел только для владельца платформы (qnabibullo@gmail.com).')}</div></div>`;
  const tab = state.adminTab; let data = null;
  if (tab === 'overview') { const [ov, req] = await Promise.all([api('/api/admin/overview'), api('/api/admin/payment-requests?status=pending')]); data = { ov, pendingRequests: req.requests || [], requestCounts: req.counts }; }
  else if (tab === 'students') {
    if (state.adminStudentView) data = await api('/api/admin/students/' + state.adminStudentView);
    else data = await api('/api/admin/students?search=' + encodeURIComponent(state.adminStudentSearch || ''));
  }
  else if (tab === 'payments') {
    const [pay, req] = await Promise.all([
      api('/api/admin/payments?status=' + encodeURIComponent(state.paymentFilter || '') + '&limit=300'),
      api('/api/admin/payment-requests?status=' + encodeURIComponent(state.adminRequestFilter || '')),
    ]);
    data = { payments: pay.payments || [], requests: req.requests || [], requestCounts: req.counts };
  }
  else if (tab === 'subscriptions') data = await api('/api/admin/subscriptions');
  else if (tab === 'payouts') data = await api('/api/admin/payouts');
  else if (tab === 'vocab') { const f = state.adminVocabFilter; const params = new URLSearchParams({ curriculum: f.curriculum, page: String(f.page), limit: '12' }); if (f.level) params.set('level', f.level); if (f.search) params.set('search', f.search); data = await api('/api/admin/vocabulary?' + params.toString()); }
  else if (tab === 'lessons') {
    const f = state.adminLessonFilter;
    data = await api('/api/admin/lessons?curriculum=' + encodeURIComponent(f.curriculum) + (f.level ? '&level=' + encodeURIComponent(f.level) : ''));
    data.lessonDetail = state.lessonEdit ? (await api('/api/admin/lessons/' + state.lessonEdit)).lesson : null;
    if (data.lessonDetail && state.lessonWordsFor !== state.lessonEdit) {
      state.lessonWords = data.lessonDetail.words.map((w) => ({ id: w.id, hanzi: w.hanzi, pinyin: w.pinyin, ru: w.ru || '', tg: w.tg || '', en: w.en || '' }));
      state.lessonWordsFor = state.lessonEdit;
      state.lessonWordSearch = ''; state.lessonWordResults = [];
    }
  }
  else if (tab === 'providers') data = await api('/api/admin/settings');
  else if (tab === 'audit') data = await api('/api/admin/audit');
  else if (tab === 'security') data = await api('/api/admin/audit');
  state.adminData = data;
  return adminHTML(tab, data);
}
const ADMIN_TABS = [
  ['overview', '📊', 'Умумӣ', 'Обзор'], ['students', '👥', 'Донишҷӯён', 'Студенты'], ['payments', '💳', 'Пардохтҳо', 'Платежи'], ['subscriptions', '🔁', 'Обунаҳо', 'Подписки'],
  ['lessons', '📚', 'Курс', 'Курс'], ['vocab', '🀄', 'Луғат', 'Словарь'], ['payouts', '🏦', 'Пардохтҳо ба бонк', 'Выплаты'], ['providers', '⚙️', 'Провайдерҳо', 'Провайдеры'],
  ['audit', '🧾', 'Аудит', 'Аудит'], ['security', '🔐', 'Амният', 'Безопасность'],
];
function adminHTML(tab, data) {
  const tabs = ADMIN_TABS.map(([id, ic, tg, ru]) => `<button class="admin-tab ${tab === id ? 'active' : ''}" data-action="admin-tab" data-tab="${id}">${ic} ${esc(L(tg, ru))}</button>`).join('');
  let body = '';
  if (tab === 'overview') body = adminOverviewOwnerHTML(data);
  else if (tab === 'students') body = adminStudentsHTML(data);
  else if (tab === 'payments') body = adminPaymentsOwnerHTML(data);
  else if (tab === 'subscriptions') body = adminSubscriptionsOwnerHTML(data);
  else if (tab === 'payouts') body = adminPayoutsHTML(data);
  else if (tab === 'vocab') body = adminVocabHTML(data);
  else if (tab === 'lessons') body = adminCourseHTML(data);
  else if (tab === 'providers') body = adminProvidersHTML(data);
  else if (tab === 'audit') body = adminAuditHTML(data);
  else if (tab === 'security') body = adminSecurityHTML(data);
  return `<div class="page-head owner-head"><div><div class="eyebrow">BAO CHINESE · OWNER DASHBOARD</div><h1>${L('Панели соҳиб', 'Панель владельца')}</h1><p>${L('Тамоми платформа аз як ҳисоб: донишҷӯён, Premium, пардохтҳо, обунаҳо, курс ва амният. Дастрасӣ танҳо барои qnabibullo@gmail.com.', 'Вся платформа из одного аккаунта: студенты, Premium, платежи, подписки, курс и безопасность. Доступ только для qnabibullo@gmail.com.')}</p></div><span class="badge dark owner-badge">🔐 ${L('Танҳо соҳиб', 'Только владелец')}</span></div>
    <div class="admin-tabs">${tabs}</div>
    <div>${body}</div>`;
}
function providerLabel(provider) { return provider === 'paddle' ? 'Paddle' : provider === 'alif' ? 'Alif' : provider === 'manual' ? L('Дастӣ (соҳиб)', 'Вручную (владелец)') : (provider || '—'); }
function adminOverviewOwnerHTML({ ov, pendingRequests = [], requestCounts = {} }) {
  const o = ov.owner || {};
  const max = Math.max(1, ...ov.daily.map((d) => d.amountCents));
  const bars = ov.daily.map((d) => `<div class="bar-col" title="${esc(d.date)} · ${money(d.amountCents)} · ${d.count}"><div class="bar ${d.amountCents ? '' : 'zero'}" style="height:${d.amountCents ? Math.max(4, Math.round((d.amountCents / max) * 100)) : 2}%"></div><span class="bar-label">${esc(d.date.slice(8, 10) + '.' + d.date.slice(5, 7))}</span></div>`).join('');
  const providers = ov.providers || {};
  const fm = Boolean(ov.freeMode);
  const freeCard = `<div class="card free-admin-card ${fm ? 'on' : ''} mb-3"><div><h3>🎁 ${L('Давраи ройгон (рушд ва санҷиш)', 'Свободный режим (разработка и тесты)')} · ${fm ? L('Фаъол', 'Включён') : L('Хомӯш', 'Выключен')}</h3><p>${fm ? L('Ҳама зинаҳои HSK 1–6 ва имкониятҳо барои ҳама ройгон кушодаанд. Paddle, Alif ва пардохтҳои воқеӣ муваққатан хомӯшанд; маълумоти обунаҳо ва танзимот нигоҳ дошта шудаанд.', 'Все уровни HSK 1–6 и функции открыты для всех бесплатно. Paddle, Alif и реальные платежи временно отключены; данные подписок и настройки сохранены.') : L('Дастрасӣ аз рӯи обуна кор мекунад. Premium ва пардохтҳои воқеӣ фаъоланд.', 'Доступ снова работает по подписке. Premium и реальные платежи активны.')}</p></div><button class="btn ${fm ? 'btn-danger' : 'btn-primary'} btn-sm" data-action="admin-toggle-free-mode" data-enabled="${fm ? 'false' : 'true'}">${fm ? L('Хомӯш кардани давраи ройгон', 'Выключить свободный режим') : L('Фаъол кардани давраи ройгон', 'Включить свободный режим')}</button></div>`;
  const pendingRows = pendingRequests.slice(0, 5).map((r) => `<div class="status-row"><span class="k">${esc(r.userEmail || '')}<span class="sub">${esc(r.method || '—')} · ${r.paidAt ? fmtDate(r.paidAt) : fmtDate(r.createdAt)}</span></span><span class="v">${money(r.amountCents, r.currency)}</span></div>`).join('');
  return `${freeCard}<div class="kpi-grid">
      <div class="kpi accent"><div class="k-label">${L('Ҳама донишҷӯён', 'Всего студентов')}</div><div class="k-value">${o.totalStudents ?? 0}</div><div class="k-sub">${L('ба қайд гирифташуда', 'зарегистрировано')}</div></div>
      <div class="kpi"><div class="k-label">${L('Premium фаъол', 'Активных Premium')}</div><div class="k-value">${o.premiumStudents ?? 0}</div><div class="k-sub">${L('доступ ба HSK 1–6', 'доступ к HSK 1–6')}</div></div>
      <div class="kpi"><div class="k-label">${L('Донишҷӯёни ройгон', 'Бесплатные студенты')}</div><div class="k-value">${o.freeStudents ?? 0}</div><div class="k-sub">${L('бе обунаи Premium', 'без подписки Premium')}</div></div>
      <div class="kpi dark"><div class="k-label">${L('Даромади умумӣ', 'Общая выручка')}</div><div class="k-value">${money(o.totalRevenueCents ?? 0)}</div><div class="k-sub">${L('пардохтҳои тасдиқшуда', 'подтверждённые платежи')}</div></div>
      <div class="kpi"><div class="k-label">${L('Даромади моҳ', 'Доход за месяц')}</div><div class="k-value">${money(o.monthRevenueCents ?? 0)}</div><div class="k-sub">${L('моҳи ҷорӣ, пас аз баргардонӣ', 'текущий месяц, после возвратов')}</div></div>
      <div class="kpi"><div class="k-label">${L('Пардохтҳои интизорӣ', 'Ожидающие платежи')}</div><div class="k-value">${o.pendingPayments ?? 0}</div><div class="k-sub">${L('дархостҳо', 'заявок')}: ${o.pendingRequestCount ?? 0} · ${L('провайдер', 'провайдер')}: ${o.pendingProviderCount ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Обунаҳои анҷомёфта', 'Истёкшие подписки')}</div><div class="k-value">${o.expiredSubscriptions ?? 0}</div><div class="k-sub">${L('муҳлати Premium гузашт', 'срок Premium истёк')}</div></div>
      <div class="kpi"><div class="k-label">MRR</div><div class="k-value">${money(ov.subscriptions.mrrCents)}</div><div class="k-sub">${ov.subscriptions.activeCount} × $6.50 / ${L('моҳ', 'мес.')}</div></div>
    </div>
    ${pendingRequests.length ? `<div class="card mt-3"><div class="card-title"><h3>${L('Дархостҳои пардохти интизорӣ', 'Заявки на оплату на проверке')} · ${requestCounts.pending ?? pendingRequests.length}</h3><button class="btn btn-primary btn-sm" data-action="admin-tab" data-tab="payments">${L('Санҷидан', 'Проверить')} →</button></div><div class="status-list">${pendingRows}</div></div>` : ''}
    <div class="split mt-3">
      <div class="card"><div class="card-title"><h3>${L('Пардохтҳои ҳаррӯза', 'Платежи по дням')} · 14 ${L('рӯз', 'дней')}</h3><span class="badge">${money(ov.daily.reduce((s, d) => s + d.amountCents, 0))}</span></div><div class="chart">${bars}</div></div>
      <div class="stack gap-lg">
        <div class="card"><div class="card-title"><h3>${L('Молия', 'Финансы')}</h3></div><div class="status-list">
          <div class="status-row"><span class="k">${L('Даромад пас аз баргардонӣ', 'Выручка после возвратов')}</span><span class="v">${money(ov.revenue.grossCents - ov.revenue.refundsCents)}</span></div>
          <div class="status-row"><span class="k">${L('Баргардонидаҳо', 'Возвраты')}</span><span class="v">${money(ov.revenue.refundsCents)} · ${ov.revenue.refundsCount}</span></div>
          <div class="status-row"><span class="k">${L('Комиссияи провайдер', 'Комиссии провайдера')}</span><span class="v">${money(ov.revenue.feesCents)}</span></div>
          <div class="status-row"><span class="k">${L('Даромади соф', 'Чистая выручка')}</span><span class="v"><b>${money(ov.revenue.netCents)}</b></span></div>
          <div class="status-row"><span class="k">ARPU</span><span class="v">${money(ov.subscriptions.arpuCents)}</span></div>
        </div></div>
        <div class="card"><div class="card-title"><h3>${L('Транзаксияҳо', 'Транзакции')}</h3></div><div class="status-list">
          <div class="status-row"><span class="k">${L('Бомуваффақият', 'Успешные')}</span><span class="v">${ov.transactions.succeededCount}</span></div>
          <div class="status-row"><span class="k">${L('Ноком', 'Неуспешные')}</span><span class="v">${ov.transactions.failedCount} · ${money(ov.transactions.failedAmountCents)}</span></div>
          <div class="status-row"><span class="k">${L('Дар интизорӣ', 'Ожидают')}</span><span class="v">${ov.transactions.pendingCount}</span></div>
          <div class="status-row"><span class="k">${L('Баҳсҳо', 'Споры')}</span><span class="v">${ov.transactions.disputedCount} · ${money(ov.transactions.disputedAmountCents)}</span></div>
        </div></div>
      </div>
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Ҳисоботҳо', 'Отчёты')}</h3><span class="tiny muted">CSV · UTF-8</span></div><div class="row wrap"><a class="btn btn-dark btn-sm" href="/api/admin/export/payments.csv" download>⬇ ${L('Ҳисоботи пардохтҳо', 'Отчёт по платежам')}</a><a class="btn btn-ghost btn-sm" href="/api/admin/export/subscriptions.csv" download>⬇ ${L('Ҳисоботи обунаҳо', 'Отчёт по подпискам')}</a><a class="btn btn-ghost btn-sm" href="/api/admin/export/payouts.csv" download>⬇ ${L('Ҳисоботи пардохтҳои бонкӣ', 'Отчёт по выплатам')}</a></div></div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Ҳолати интегратсияҳо', 'Статус интеграций')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="providers">${L('Танзимот', 'Настройки')} →</button></div><div class="status-list">
      <div class="status-row"><span class="k">Paddle Billing</span><span class="v">${providers.paddle?.configured ? `✓ ${L('Тайёр', 'Готов')} · ${providers.paddle.environment}` : L('Интизори танзим', 'Ожидает настройки')}</span></div>
      <div class="status-row"><span class="k">Alif Acquiring</span><span class="v">${providers.alif?.configured ? `${L('Калидҳо ворид шудаанд', 'Ключи указаны')} · ${providers.alif.environment}` : L('Интизори танзим', 'Ожидает настройки')} · ${L('такрорӣ ғайрифаъол', 'recurring выключен')}</span></div>
    </div></div>`;
}
function adminStudentsHTML(data) {
  if (state.adminStudentView) return adminStudentDetailHTML(data);
  const users = data.users || [];
  const rows = users.map((u) => {
    const open = state.adminPremiumFor === u.id;
    const defaultExpiry = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const expVal = state.adminExpiryDraft[u.id] ?? (u.currentPeriodEnd ? String(u.currentPeriodEnd).slice(0, 10) : defaultExpiry);
    const main = `<tr>
      <td>${esc(u.name)}<span class="sub">${esc(u.email)}</span></td>
      <td>${statusBadge(u.subscriptionStatus)}${u.currentPeriodEnd ? `<span class="sub">${L('То', 'До')}: ${fmtDate(u.currentPeriodEnd)}</span>` : ''}${u.subscriptionProvider ? `<span class="sub">${esc(providerLabel(u.subscriptionProvider))}</span>` : ''}</td>
      <td class="num">${u.xp}<span class="sub">${u.completedLessons} ${L('дарс', 'уроков')}</span></td>
      <td>${fmtDate(u.createdAt)}</td>
      <td><div class="row wrap" style="gap:6px"><button class="btn btn-ghost btn-sm" data-action="admin-student-view" data-id="${u.id}">📈 ${L('Пешравӣ', 'Прогресс')}</button><button class="btn ${open ? 'btn-primary' : 'btn-ghost'} btn-sm" data-action="admin-student-open" data-id="${u.id}">✦ Premium</button></div></td>
    </tr>`;
    if (!open) return main;
    return main + `<tr class="edit-row"><td colspan="5"><div class="panel-grid">
      <div><b>${L('Фаъол кардани Premium', 'Активировать Premium')}</b><p class="small soft">${L('30 рӯз аз ҳозир.', '30 дней с текущего момента.')}</p><button class="btn btn-primary btn-sm" data-action="admin-student-activate" data-id="${u.id}">${L('Фаъол кардани Premium — 30 рӯз', 'Активировать Premium — 30 дней')}</button></div>
      <div><b>${L('Санаи анҷоми обуна', 'Дата окончания подписки')}</b><div class="row mt-1" style="gap:6px"><input class="input" type="date" data-student-expiry="${u.id}" value="${esc(expVal)}" style="max-width:170px"><button class="btn btn-dark btn-sm" data-action="admin-student-set-expiry" data-id="${u.id}">${L('Нигоҳ доштани сана', 'Сохранить дату')}</button></div></div>
      <div><b>${L('Хомӯш кардани Premium', 'Отключить Premium')}</b><p class="small soft">${L('Дастрасиро фавран мебандад.', 'Закрывает доступ сразу.')}</p><button class="btn btn-danger btn-sm" data-action="admin-student-deactivate" data-id="${u.id}" ${u.premium ? '' : 'disabled'}>${L('Хомӯш кардани Premium', 'Отключить Premium')}</button></div>
    </div></td></tr>`;
  }).join('');
  return `<div class="card"><div class="card-title"><h3>${L('Донишҷӯён', 'Студенты')} · ${data.total ?? 0}</h3><form id="admin-student-search-form" class="search-box"><input class="input" id="admin-student-search" type="search" value="${esc(state.adminStudentSearch || '')}" placeholder="${L('Ҷустуҷӯ аз рӯи email…', 'Поиск по email…')}"><button class="btn btn-dark btn-sm" type="submit">${L('Ҷустуҷӯ', 'Найти')}</button></form></div>
    ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Донишҷӯ', 'Студент')}</th><th>${L('Обуна', 'Подписка')}</th><th class="num">XP / ${L('Дарсҳо', 'Уроки')}</th><th>${L('Бақайдгирӣ', 'Регистрация')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Донишҷӯён ёфт нашуданд', 'Студенты не найдены')}</b>${L('Ҷустуҷӯро тағйир диҳед.', 'Измените поисковый запрос.')}</div>`}
  </div>`;
}
function adminStudentDetailHTML(data) {
  const u = data.student || {}; const p = data.progress || {}; const sub = data.subscription || {};
  const recent = (p.recent || []).map((r) => `<tr><td>HSK ${r.level} · ${L('Дарс', 'Урок')} ${r.lessonNo}<span class="sub">${esc(r.title?.[state.lang] || r.title?.ru || '')}</span></td><td class="num">${r.bestScore}%<span class="sub">${L('Охирин', 'Последний')}: ${r.lastScore}%</span></td><td class="num">${r.attempts}</td><td>${r.completed ? `<span class="badge green">✓ ${fmtDate(r.completedAt)}</span>` : `<span class="badge amber">${L('Нопурра', 'Не завершён')}</span>`}</td><td>${fmtDate(r.updatedAt, true)}</td></tr>`).join('');
  const hist = (data.subscriptionHistory || []).map((s) => `<tr><td>${esc(providerLabel(s.provider))}</td><td><span class="badge ${statusClass(s.status)}">${esc(statusLabel(s.status))}</span></td><td>${s.currentPeriodStart ? fmtDate(s.currentPeriodStart) : '—'} — ${s.currentPeriodEnd ? fmtDate(s.currentPeriodEnd) : '—'}</td><td>${s.cancelAtPeriodEnd ? L('Бекор мешавад', 'Отменяется') : '—'}</td></tr>`).join('');
  const pays = (data.payments || []).map((x) => `<tr><td>${fmtDate(x.paidAt || x.createdAt, true)}<span class="sub">#${x.id}</span></td><td class="num">${money(x.amountCents, x.currency)}</td><td>${esc(providerLabel(x.provider))}</td><td><span class="badge ${payStatusClass(x.status)}">${esc(payStatusLabel(x.status))}</span></td></tr>`).join('');
  const reqs = (data.requests || []).map((r) => `<tr><td>${fmtDate(r.createdAt, true)}</td><td class="num">${money(r.amountCents, r.currency)}</td><td>${esc(r.method || '—')}</td><td><span class="badge ${r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}">${esc(proofStatusLabel(r.status))}</span>${r.reviewNote ? `<span class="sub">${esc(r.reviewNote)}</span>` : ''}</td></tr>`).join('');
  return `<div class="row between wrap mb-2"><button class="btn btn-ghost btn-sm" data-action="admin-student-back">← ${L('Бозгашт ба рӯйхат', 'Назад к списку')}</button><button class="btn btn-primary btn-sm" data-action="admin-student-premium-from-detail" data-id="${u.id}">✦ ${L('Идора кардани Premium', 'Управлять Premium')}</button></div>
  <div class="card"><div class="profile-head"><div class="avatar lg">${esc((u.name || 'S').trim().charAt(0).toUpperCase())}</div><div class="grow"><h3 style="font-family:var(--display);font-size:18px">${esc(u.name)}</h3><div class="small muted">${esc(u.email)}</div><div class="row mt-1" style="gap:6px">${statusBadge(sub.status || 'free')}${sub.currentPeriodEnd ? `<span class="badge">${L('То', 'До')}: ${fmtDate(sub.currentPeriodEnd)}</span>` : ''}${data.premium ? `<span class="badge gold">Premium</span>` : ''}</div></div><div class="tiny muted">${L('Бақайдгирӣ', 'Регистрация')}: ${fmtDate(u.createdAt)}</div></div>
    <div class="kpi-grid mt-3">
      <div class="kpi"><div class="k-label">XP</div><div class="k-value">${data.stats?.xp ?? 0}</div><div class="k-sub">${L('Серия', 'Серия')}: ${data.stats?.streak ?? 0} ${L('рӯз', 'дн')}</div></div>
      <div class="kpi"><div class="k-label">${L('Дарсҳои анҷомёфта', 'Пройдено уроков')}</div><div class="k-value">${p.completedLessons ?? 0}</div><div class="k-sub">${L('Кӯшишҳо', 'Попыток')}: ${p.attempts ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Миёнаи баҳо', 'Средний балл')}</div><div class="k-value">${p.averageBestScore ?? 0}%</div></div>
      <div class="kpi"><div class="k-label">${L('Обуна', 'Подписка')}</div><div class="k-value" style="font-size:18px">${esc(statusLabel(sub.status || 'free'))}</div><div class="k-sub">${esc(providerLabel(sub.provider))}</div></div>
    </div>
  </div>
  <div class="card mt-3"><div class="card-title"><h3>${L('Пешравии омӯзиш', 'Учебный прогресс')}</h3><span class="pill">${(p.recent || []).length} ${L('дарс', 'уроков')}</span></div>
    ${recent ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Дарс', 'Урок')}</th><th class="num">${L('Беҳтарин', 'Лучший')}</th><th class="num">${L('Кӯшишҳо', 'Попытки')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Навсозӣ', 'Обновлено')}</th></tr></thead><tbody>${recent}</tbody></table></div>` : `<div class="empty">${L('Донишҷӯ ҳоло дарс нагузаштааст.', 'Студент пока не проходил уроки.')}</div>`}
  </div>
  <div class="grid-2 mt-3">
    <div class="card"><div class="card-title"><h3>${L('Таърихи обунаҳо', 'История подписок')}</h3></div>${hist ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Провайдер', 'Провайдер')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Давра', 'Период')}</th><th></th></tr></thead><tbody>${hist}</tbody></table></div>` : `<div class="empty">${L('Обуна нест', 'Подписок нет')}</div>`}</div>
    <div class="card"><div class="card-title"><h3>${L('Пардохтҳо', 'Платежи')}</h3></div>${pays ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Сана', 'Дата')}</th><th class="num">${L('Маблағ', 'Сумма')}</th><th>${L('Провайдер', 'Провайдер')}</th><th>${L('Ҳолат', 'Статус')}</th></tr></thead><tbody>${pays}</tbody></table></div>` : `<div class="empty">${L('Пардохт нест', 'Платежей нет')}</div>`}</div>
  </div>
  ${(data.requests || []).length ? `<div class="card mt-3"><div class="card-title"><h3>${L('Дархостҳои пардохт', 'Заявки на оплату')}</h3></div><div class="table-wrap"><table class="data"><thead><tr><th>${L('Фиристод', 'Отправлено')}</th><th class="num">${L('Маблағ', 'Сумма')}</th><th>${L('Тарз', 'Способ')}</th><th>${L('Ҳолат', 'Статус')}</th></tr></thead><tbody>${reqs}</tbody></table></div></div>` : ''}`;
}
function adminPaymentsOwnerHTML({ payments = [], requests = [], requestCounts = {} }) {
  const cur = state.adminRequestFilter || '';
  const reqOpts = [['', L('Ҳама', 'Все')], ['pending', proofStatusLabel('pending')], ['approved', proofStatusLabel('approved')], ['rejected', proofStatusLabel('rejected')]];
  const reqRows = requests.map((r) => `<tr>
    <td>${r.hasScreenshot ? `<a href="/api/admin/payment-requests/${r.id}/screenshot" target="_blank" rel="noopener" title="${L('Кушодани скриншот', 'Открыть скриншот')}"><img class="proof-thumb" src="/api/admin/payment-requests/${r.id}/screenshot" alt="proof" loading="lazy"></a>` : '<span class="muted">—</span>'}</td>
    <td>${esc(r.userName || '')}<span class="sub">${esc(r.userEmail || '')}</span></td>
    <td class="num"><b>${money(r.amountCents, r.currency)}</b><span class="sub">${esc(r.method || '—')}</span></td>
    <td>${r.paidAt ? fmtDate(r.paidAt) : '—'}<span class="sub">${L('Фиристод', 'Отправлено')}: ${fmtDate(r.createdAt, true)}</span>${r.note ? `<span class="sub">${esc(r.note)}</span>` : ''}</td>
    <td><span class="badge ${r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}">${esc(proofStatusLabel(r.status))}</span>${r.reviewNote ? `<span class="sub">${esc(r.reviewNote)}</span>` : ''}${r.reviewedAt ? `<span class="sub">${fmtDate(r.reviewedAt, true)}</span>` : ''}</td>
    <td>${r.status === 'pending' ? `<div class="row wrap" style="gap:6px"><button class="btn btn-primary btn-sm" data-action="admin-request-approve" data-id="${r.id}">✓ ${L('Тасдиқ — 30 рӯз', 'Подтвердить — 30 дней')}</button><button class="btn btn-danger btn-sm" data-action="admin-request-reject" data-id="${r.id}">✕ ${L('Рад', 'Отклонить')}</button></div>` : '—'}</td>
  </tr>`).join('');
  const payCur = state.paymentFilter || '';
  const payOpts = [['', L('Ҳама', 'Все')], ['succeeded', payStatusLabel('succeeded')], ['failed', payStatusLabel('failed')], ['pending', payStatusLabel('pending')], ['refunded', payStatusLabel('refunded')], ['disputed', payStatusLabel('disputed')]];
  return `<div class="card"><div class="card-title"><h3>${L('Дархостҳои пардохт (скриншотҳо)', 'Заявки на оплату (скриншоты)')}</h3><div class="row wrap"><span class="pill">${L('Дар интизорӣ', 'На проверке')}: ${requestCounts.pending ?? 0}</span><select class="input" style="width:auto;padding:7px 10px;font-size:13px" data-change="admin-request-filter">${reqOpts.map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div></div>
    ${reqRows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Скриншот', 'Скриншот')}</th><th>${L('Донишҷӯ', 'Студент')}</th><th class="num">${L('Маблағ', 'Сумма')}</th><th>${L('Санаи пардохт', 'Дата платежа')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${reqRows}</tbody></table></div>` : `<div class="empty"><b>${L('Дархостҳо нестанд', 'Заявок нет')}</b>${L('Донишҷӯён скриншоти пардохтро дар саҳифаи Premium мефиристанд.', 'Студенты отправляют скриншот оплаты на странице Premium.')}</div>`}
    <div class="tiny muted mt-2">${L('Тасдиқ Premium-ро барои 30 рӯз фаъол мекунад, пардохтро бо санаи воридшуда дар таърих сабт мекунад ва ба донишҷӯ огоҳинома мефиристад.', 'Подтверждение активирует Premium на 30 дней, записывает платёж с указанной датой в историю и отправляет уведомление студенту.')}</div>
  </div>
  <div class="card mt-3"><div class="card-title"><h3>${L('Таърихи пардохтҳо', 'История платежей')} · ${payments.length}</h3><div class="row wrap"><select class="input" style="width:auto;padding:7px 10px;font-size:13px" data-change="payment-filter">${payOpts.map(([v, l]) => `<option value="${v}" ${payCur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><a class="btn btn-dark btn-sm" href="/api/admin/export/payments.csv${payCur ? '?status=' + encodeURIComponent(payCur) : ''}" download>⬇ CSV</a></div></div>${paymentsTableHTML(payments)}</div>`;
}
function adminSubscriptionsOwnerHTML({ subscriptions = [] }) {
  const rows = subscriptions.map((s) => {
    const activeLike = ['active', 'trialing', 'past_due'].includes(s.status);
    const paddle = s.provider === 'paddle';
    return `<tr>
      <td>${esc(s.userName)}<span class="sub">${esc(s.userEmail)}</span></td>
      <td>${esc(providerLabel(s.provider))}<span class="sub"><span class="code">${esc(s.providerSubscriptionId || '—')}</span></span></td>
      <td><span class="badge ${statusClass(s.status)}">${esc(statusLabel(s.status))}</span>${s.cancelAtPeriodEnd ? `<span class="sub">${L('бекоршавӣ дар охири давра', 'отмена в конце периода')}</span>` : ''}${s.retryCount ? `<span class="sub">${L('кӯшишҳо', 'попыток')}: ${s.retryCount}</span>` : ''}</td>
      <td>${esc(s.paymentMethod || '—')}</td>
      <td>${s.currentPeriodEnd ? fmtDate(s.currentPeriodEnd) : '—'}<span class="sub">${s.nextBillingAt ? L('Навбатӣ', 'Следующее') + ': ' + fmtDate(s.nextBillingAt) : ''}</span></td>
      <td><div class="row wrap" style="gap:6px">
        ${paddle ? `<span class="tiny muted" title="${L('Вақти обунаи Paddle дар панели Paddle идора мешавад', 'Срок подписки Paddle управляется в панели Paddle')}">Paddle</span>` : `<button class="btn btn-ghost btn-sm" data-action="admin-sub-extend" data-id="${s.id}">+30 ${L('рӯз', 'дн')}</button>`}
        ${activeLike && !s.cancelAtPeriodEnd ? `<button class="btn btn-ghost btn-sm" data-action="admin-sub-cancel-end" data-id="${s.id}">${L('Бекорӣ дар охири давра', 'Отмена в конце периода')}</button>` : ''}
        ${activeLike ? `<button class="btn btn-danger btn-sm" data-action="admin-sub-cancel-now" data-id="${s.id}" data-email="${esc(s.userEmail)}">${L('Бекор кардан', 'Отменить сейчас')}</button>` : ''}
      </div></td>
    </tr>`;
  }).join('');
  return `<div class="card"><div class="card-title"><h3>${L('Обунаҳо', 'Подписки')} · ${subscriptions.length}</h3><div class="row wrap"><button class="btn btn-dark btn-sm" data-action="admin-run-scheduler">⏱ ${L('Санҷиши анҷоми муҳлат', 'Проверить истечение сроков')}</button><a class="btn btn-ghost btn-sm" href="/api/admin/export/subscriptions.csv" download>⬇ CSV</a></div></div>
    <p class="small soft mb-2">${L('Premium-и дастӣ худкор дар санаи анҷом мебаста мешавад. Барои донишҷӯони нав ё +30 рӯз бахшдан аз бахши «Донишҷӯён» истифода баред.', 'Ручной Premium автоматически закрывается в дату окончания. Для новых студентов или продления на 30 дней используйте раздел «Студенты».')}</p>
    ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Донишҷӯ', 'Студент')}</th><th>${L('Провайдер / ID', 'Провайдер / ID')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Оплата', 'Оплата')}</th><th>${L('Давра', 'Период')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Обунаҳо ҳоло нестанд', 'Подписок пока нет')}</b>${L('Обунаҳо пас аз тасдиқи пардохт ё фаъолсозии дастӣ пайдо мешаванд.', 'Подписки появятся после подтверждения оплаты или ручной активации.')}</div>`}
  </div>`;
}
function courseEditorRow(l, detail) {
  const words = state.lessonWords || [];
  const wordChips = words.length ? words.map((w) => `<span class="word-chip">${esc(w.hanzi)} <small>${esc(w.pinyin)}</small><button type="button" data-action="admin-lesson-word-remove" data-id="${w.id}" aria-label="remove">×</button></span>`).join('') : `<span class="tiny muted">${L('Калимаҳо нестанд', 'Слов пока нет')}</span>`;
  const results = (state.lessonWordResults || []).map((w) => `<div class="row between word-result"><span><b>${esc(w.hanzi)}</b> <span class="small muted">${esc(w.pinyin)} · HSK ${w.level} · ${esc(w.ru || w.en || w.tg || '')}</span></span><button type="button" class="btn btn-ghost btn-sm" data-action="admin-lesson-word-add" data-id="${w.id}" data-hanzi="${esc(w.hanzi)}" data-pinyin="${esc(w.pinyin)}">+ ${L('Илова', 'Добавить')}</button></div>`).join('');
  return `<tr class="edit-row"><td colspan="6">
    <form id="edit-lesson-form" class="edit-grid">
      <div><label>${L('Номи (RU)', 'Название (RU)')}</label><input class="input" name="titleRu" value="${esc(l.title.ru || '')}" maxlength="120"></div>
      <div><label>${L('Номи (TG)', 'Название (TG)')}</label><input class="input" name="titleTg" value="${esc(l.title.tg || '')}" maxlength="120"></div>
      <div><label>${L('Блок', 'Блок')}</label><input class="input" name="unitNo" type="number" min="1" value="${l.unitNo}"></div>
      <div><label>${L('Рақами дарс', 'Номер урока')}</label><input class="input" name="lessonNo" type="number" min="1" value="${l.lessonNo}"></div>
      <div><label>${L('Зина', 'Уровень')}</label><select class="input" name="level">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${l.level === n ? 'selected' : ''}>HSK ${n}</option>`).join('')}</select></div>
      <div><label>${L('Дастрасӣ', 'Доступ')}</label><label class="check-chip"><input type="checkbox" name="isPremium" ${l.isPremium ? 'checked' : ''}> Premium</label></div>
      <div><label>${L('Нашр', 'Публикация')}</label><label class="check-chip"><input type="checkbox" name="isPublished" ${l.published ? 'checked' : ''}> ${L('Нашршуда', 'Опубликован')}</label></div>
      <div class="row" style="gap:6px;align-items:flex-end"><button class="btn btn-primary btn-sm" type="submit">${L('Нигоҳ доштани дарс', 'Сохранить урок')}</button><button class="btn btn-ghost btn-sm" type="button" data-action="admin-lesson-edit-cancel">${L('Бекор', 'Отмена')}</button></div>
    </form>
    <div class="lesson-words-box">
      <div class="row between wrap"><b>${L('Калимаҳои дарс', 'Слова урока')} · ${words.length}</b><button class="btn btn-primary btn-sm" type="button" data-action="admin-lesson-words-save" data-id="${l.id}">${L('Нигоҳ доштани калимаҳо', 'Сохранить слова')}</button></div>
      <div class="chip-wrap mt-2">${wordChips}</div>
      <form id="lesson-word-search-form" class="search-box mt-2"><input class="input" id="lesson-word-search" type="search" value="${esc(state.lessonWordSearch || '')}" placeholder="${L('Ҷустуҷӯи калима барои илова…', 'Поиск слова для добавления…')}"><button class="btn btn-dark btn-sm" type="submit">${L('Ҷустуҷӯ', 'Найти')}</button></form>
      ${results ? `<div class="word-results mt-2">${results}</div>` : ''}
      <div class="tiny muted mt-2">${L('Пас аз нигоҳдорӣ дарс ҳамчун дастии нигоҳ дошта мешавад ва худкор аз нав сохта намешавад.', 'После сохранения урок становится ручным и не пересобирается автоматически.')}</div>
    </div>
  </td></tr>`;
}
function adminCourseHTML(data) {
  const f = state.adminLessonFilter;
  const detail = data.lessonDetail;
  const rows = (data.lessons || []).map((l) => {
    const editing = state.lessonEdit === l.id;
    const main = `<tr>
      <td><b>HSK ${l.level}</b><span class="sub">${L('Блок', 'Блок')} ${l.unitNo} · ${L('Дарс', 'Урок')} ${l.lessonNo}</span></td>
      <td>${esc(l.title[state.lang] || l.title.ru)}<span class="sub">${(l.firstWords || []).map((w) => `${esc(w.hanzi)} ${esc(w.pinyin)}`).join(' · ')}</span></td>
      <td class="num">${l.wordCount}</td>
      <td>${l.isPremium ? `<span class="badge gold">🔒 Premium</span>` : `<span class="badge green">${L('Ройгон', 'Бесплатно')}</span>`}</td>
      <td><span class="badge ${l.published ? 'green' : ''}">${l.published ? L('Нашршуда', 'Опубликован') : L('Пинҳон', 'Скрыт')}</span></td>
      <td><div class="row wrap" style="gap:6px">
        <button class="btn btn-ghost btn-sm" data-action="admin-lesson-edit" data-id="${l.id}">✎ ${L('Таҳрир', 'Изменить')}</button>
        <button class="btn btn-ghost btn-sm" data-action="admin-lesson-toggle" data-id="${l.id}" data-field="isPremium" data-value="${l.isPremium ? 'false' : 'true'}">${l.isPremium ? L('Ройгон кардан', 'Сделать бесплатным') : 'Premium'}</button>
        <button class="btn btn-ghost btn-sm" data-action="admin-lesson-toggle" data-id="${l.id}" data-field="isPublished" data-value="${l.published ? 'false' : 'true'}">${l.published ? L('Пинҳон', 'Скрыть') : L('Нашр', 'Опубликовать')}</button>
        <button class="btn btn-danger btn-sm" data-action="admin-lesson-delete" data-id="${l.id}" data-title="${esc(l.title.ru || '')}">✕ ${L('Нест кардан', 'Удалить')}</button>
      </div></td></tr>`;
    if (!editing || !detail || Number(detail.id) !== Number(l.id)) return main;
    return main + courseEditorRow(l, detail);
  }).join('');
  const nl = state.newLessonOpen;
  return `<div class="card"><div class="card-title"><h3>${L('Курс: HSK 1–6', 'Курс: HSK 1–6')} · ${(data.lessons || []).length} ${L('дарс', 'уроков')}</h3><div class="row wrap">
      <select class="input" style="width:auto;padding:8px 10px;font-size:13px" data-change="admin-lessons-curriculum"><option value="3.0" ${f.curriculum === '3.0' ? 'selected' : ''}>HSK 3.0</option><option value="2.0" ${f.curriculum === '2.0' ? 'selected' : ''}>HSK 2.0</option></select>
      <select class="input" style="width:auto;padding:8px 10px;font-size:13px" data-change="admin-lessons-level">${['', '1', '2', '3', '4', '5', '6'].map((lv) => `<option value="${lv}" ${String(f.level) === lv ? 'selected' : ''}>${lv === '' ? L('Ҳама зинаҳо', 'Все уровни') : 'HSK ' + lv}</option>`).join('')}</select>
      <button class="btn btn-primary btn-sm" data-action="admin-lesson-new">+ ${L('Дарси нав', 'Новый урок')}</button>
    </div></div>
    ${nl ? `<form id="new-lesson-form" class="panel-grid mb-3">
      <div><label>${L('Куррикулум', 'Куррикулум')}</label><select class="input" name="curriculum"><option value="3.0" ${f.curriculum === '3.0' ? 'selected' : ''}>HSK 3.0</option><option value="2.0" ${f.curriculum === '2.0' ? 'selected' : ''}>HSK 2.0</option></select></div>
      <div><label>${L('Зина', 'Уровень')}</label><select class="input" name="level">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${Number(f.level) === n ? 'selected' : ''}>HSK ${n}</option>`).join('')}</select></div>
      <div><label>${L('Номи (RU)', 'Название (RU)')}</label><input class="input" name="titleRu" maxlength="120" placeholder="HSK 1 · Урок 31"></div>
      <div><label>${L('Номи (TG)', 'Название (TG)')}</label><input class="input" name="titleTg" maxlength="120" placeholder="HSK 1 · Дарси 31"></div>
      <div><label>${L('Дастрасӣ', 'Доступ')}</label><label class="check-chip"><input type="checkbox" name="isPremium" checked> Premium</label></div>
      <div><label>${L('Нашр', 'Публикация')}</label><label class="check-chip"><input type="checkbox" name="isPublished" checked> ${L('Нашршуда', 'Опубликован')}</label></div>
      <div class="row" style="gap:6px;align-items:flex-end"><button class="btn btn-primary btn-sm" type="submit">${L('Сохтани дарс', 'Создать урок')}</button><button class="btn btn-ghost btn-sm" type="button" data-action="admin-lesson-new-cancel">${L('Бекор', 'Отмена')}</button></div>
    </form>` : ''}
    <p class="small soft mb-2">${L('Дарсҳои худкор аз рӯи калимаҳо сохта мешаванд (10 калима = 1 дарс). Дарси нав рақами навбатиро мегирад; пас аз сохтан метавонед калимаҳоро илова ё нест кунед.', 'Автоуроки собираются из слов (10 слов = 1 урок). Новый урок получает следующий номер; после создания можно добавлять и удалять слова.')}</p>
    ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Дарс', 'Урок')}</th><th>${L('Мундариҷа', 'Содержание')}</th><th class="num">${L('Калимаҳо', 'Слов')}</th><th>${L('Дастрасӣ', 'Доступ')}</th><th>${L('Нашр', 'Публикация')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Дарсҳо нестанд', 'Уроков нет')}</b>${L('Барои HSK 2.0 аввал калимаҳоро ворид кунед ё дарси нав созед.', 'Для HSK 2.0 сначала импортируйте слова или создайте новый урок.')}</div>`}
  </div>`;
}
function adminSecurityHTML(data) {
  const important = (data.logs || []).filter((l) => /^admin\.|premium\.|payment_request\.|subscription\.(extended|canceled_by_owner|expiry|expired)|auth\.login_failed|settings\.|vocabulary\.(created|deleted)|lesson\.(created|updated|deleted|words)/.test(l.action)).slice(0, 25);
  const logRows = important.map((l) => `<tr><td>${fmtDate(l.createdAt, true)}</td><td>${esc(l.userEmail || 'system')}</td><td><span class="code">${esc(l.action)}</span></td><td>${esc(l.entityType || '')}${l.entityId ? ` #${esc(l.entityId)}` : ''}</td><td class="tiny muted">${l.meta ? esc(JSON.stringify(l.meta).slice(0, 160)) : '—'}</td></tr>`).join('');
  return `<div class="grid-2">
    <div class="card"><div class="card-title"><h3>🔐 ${L('Дастрасӣ танҳо барои соҳиб', 'Доступ только для владельца')}</h3><span class="badge green">${L('Фаъол', 'Активна')}</span></div><ul class="small-list">
      <li>${L('Панели маъмурӣ танҳо ба qnabibullo@gmail.com дастрас аст.', 'Панель администратора доступна только qnabibullo@gmail.com.')}</li>
      <li>${L('Ҳама дархостҳои /api/admin дар сервер тафтиш мешаванд: ҳисоби дигар ҷавоби 403 мегирад.', 'Все запросы /api/admin проверяются на сервере: другой аккаунт получает 403.')}</li>
      <li>${L('Корбар роль тағйир дода наметавонад: ҳангоми бақайдгирӣ ҳамеша student сохта мешавад, PATCH /api/me рольро қабул намекунад.', 'Пользователь не может менять роль: при регистрации всегда создаётся student, PATCH /api/me не принимает роль.')}</li>
      <li>${L('Донишҷӯён маълумоти молиявиро на дар интерфейс ва на дар API мебинанд.', 'Студенты не видят финансовые данные ни в интерфейсе, ни в API.')}</li>
    </ul></div>
    <div class="card"><div class="card-title"><h3>🛡 ${L('Ҳифзи амалҳои маъмурӣ', 'Защита административных операций')}</h3></div><ul class="small-list">
      <li>${L('Ҳама амалҳои соҳиб дар audit log бо корбар, вақт ва IP сабт мешаванд.', 'Все действия владельца записываются в audit log с пользователем, временем и IP.')}</li>
      <li>${L('Скриншотҳои пардохт танҳо тавассути API-и маъмурӣ ва пас аз тафтиши ҳувият дода мешаванд.', 'Скриншоты платежей выдаются только через админ-API после проверки личности.')}</li>
      <li>${L('Танҳо расмҳои JPG, PNG, WEBP ё GIF то 5 МБ қабул мешаванд; файлҳо берун аз папкаи статикӣ нигоҳ дошта мешаванд.', 'Принимаются только изображения JPG, PNG, WEBP или GIF до 5 МБ; файлы хранятся вне статической папки.')}</li>
      <li>${L('Паролҳо бо scrypt, сессияҳо дар cookie-и HttpOnly, маълумоти провайдер бо AES-256-GCM.', 'Пароли — scrypt, сессии в HttpOnly-cookie, данные провайдера — AES-256-GCM.')}</li>
    </ul></div>
  </div>
  <div class="card mt-3"><div class="card-title"><h3>${L('Рӯйдодҳои амниятӣ ва амалҳои соҳиб', 'События безопасности и действия владельца')}</h3><span class="pill">${important.length}</span></div>
    ${logRows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Вақт', 'Время')}</th><th>${L('Корбар', 'Пользователь')}</th><th>${L('Амал', 'Действие')}</th><th>${L('Объект', 'Объект')}</th><th>${L('Маълумот', 'Детали')}</th></tr></thead><tbody>${logRows}</tbody></table></div>` : `<div class="empty">${L('Сабтҳо нестанд', 'Записей нет')}</div>`}
    <div class="tiny muted mt-2">${L('Ҳисоби соҳиб:', 'Аккаунт владельца:')} <b>qnabibullo@gmail.com</b> · ${L('ҳисобҳои дигар нақши student доранд ва ба панел дастрасӣ надоранд.', 'остальные аккаунты имеют роль student и не имеют доступа к панели.')}</div>
  </div>`;
}
function paymentsTableHTML(payments) {
  if (!payments.length) return `<div class="empty"><b>${L('Пардохтҳо ҳоло нестанд', 'Платежей пока нет')}</b>${L('Пардохтҳои воқеӣ пас аз танзими провайдер ва пардохти донишҷӯ пайдо мешаванд.', 'Реальные платежи появятся после настройки провайдера и оплаты студентом.')}</div>`;
  const rows = payments.map((p) => `<tr>
    <td>${fmtDate(p.paidAt || p.createdAt, true)}<span class="sub">#${p.id}</span></td>
    <td>${esc(p.userName)}<span class="sub">${esc(p.userEmail)}</span></td>
    <td>${esc(providerLabel(p.provider))}${p.paymentMethod ? `<span class="sub">${esc((typeof p.paymentMethod === 'string' ? p.paymentMethod : ''))}</span>` : ''}<span class="sub"><span class="code">${esc(p.providerTransactionId || p.providerOrderId || '—')}</span></span></td>
    <td class="num">${money(p.amountCents, p.currency)}<span class="sub">${L('Комиссия', 'Комиссия')}: ${p.feeCents == null ? '—' : money(p.feeCents, p.currency)}</span></td>
    <td><span class="badge ${payStatusClass(p.status)}">${esc(payStatusLabel(p.status))}</span><span class="sub">${p.type === 'renewal' ? L('Таҷдид', 'Продление') : p.type === 'manual' ? L('Дастӣ / скриншот', 'Вручную / скриншот') : L('Аввал', 'Первая')}</span></td>
  </tr>`).join('');
  return `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Сана', 'Дата')}</th><th>${L('Донишҷӯ', 'Студент')}</th><th>${L('Провайдер / ID', 'Провайдер / ID')}</th><th class="num">${L('Маблағ', 'Сумма')}</th><th>${L('Ҳолат', 'Статус')}</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}
function adminOverviewHTML({ ov, payments }) {
  const max = Math.max(1, ...ov.daily.map((d) => d.amountCents));
  const bars = ov.daily.map((d) => `<div class="bar-col" title="${esc(d.date)} · ${money(d.amountCents)} · ${d.count}"><div class="bar ${d.amountCents ? '' : 'zero'}" style="height:${d.amountCents ? Math.max(4, Math.round((d.amountCents / max) * 100)) : 2}%"></div><span class="bar-label">${esc(d.date.slice(8, 10) + '.' + d.date.slice(5, 7))}</span></div>`).join('');
  const providers = ov.providers || {};
  return `<div class="kpi-grid">
      <div class="kpi dark"><div class="k-label">${L('Даромади умумӣ', 'Общая выручка')}</div><div class="k-value">${money(ov.revenue.grossCents)}</div><div class="k-sub">${L('Маблағи воридшуда пеш аз баргардонӣ ва комиссия', 'Собрано до возвратов и комиссий')}</div></div>
      <div class="kpi accent"><div class="k-label">MRR</div><div class="k-value">${money(ov.subscriptions.mrrCents)}</div><div class="k-sub">${ov.subscriptions.activeCount} × $6.50 / ${L('моҳ', 'мес.')}</div></div>
      <div class="kpi"><div class="k-label">${L('Даромади соф', 'Чистая выручка')}</div><div class="k-value">${money(ov.revenue.netCents)}</div><div class="k-sub">${L('даромад − баргардонӣ − комиссия', 'выручка − возвраты − комиссии')}</div></div>
      <div class="kpi"><div class="k-label">ARPU</div><div class="k-value">${money(ov.subscriptions.arpuCents)}</div><div class="k-sub">${L('даромади моҳона ба ҳар обуначӣ', 'месячная выручка на подписчика')}</div></div>
      <div class="kpi"><div class="k-label">${L('Баргардонидаҳо', 'Возвраты')}</div><div class="k-value">${money(ov.revenue.refundsCents)}</div><div class="k-sub">${ov.revenue.refundsCount} ${L('амали баргардонӣ', 'возвратов')}</div></div>
      <div class="kpi"><div class="k-label">${L('Комиссияи провайдер', 'Комиссии провайдера')}</div><div class="k-value">${money(ov.revenue.feesCents)}</div><div class="k-sub">${ov.revenue.feesPendingCount ? `${ov.revenue.feesPendingCount} ${L('пардохт бе маълумоти комиссия', 'платежей без данных о комиссии')}` : `${ov.revenue.feesKnownCount} ${L('пардохт бо комиссия', 'платежей с комиссией')}`}</div></div>
      <div class="kpi"><div class="k-label">${L('Обунаҳои фаъол', 'Активные подписки')}</div><div class="k-value">${ov.subscriptions.activeCount}</div><div class="k-sub">${L('Қарздор', 'Просрочено')}: ${ov.subscriptions.pastDueCount} · ${L('Бекоршаванда', 'Отменяются')}: ${ov.subscriptions.scheduledCancelCount}</div></div>
      <div class="kpi"><div class="k-label">${L('Обунаҳои бекоршуда', 'Отменённые подписки')}</div><div class="k-value">${ov.subscriptions.canceledCount}</div><div class="k-sub">${L('бекоршуда + анҷомёфта', 'отменённые + истёкшие')}</div></div>
    </div>
    <div class="split mt-3">
      <div class="card"><div class="card-title"><h3>${L('Пардохтҳои ҳаррӯза', 'Платежи по дням')} · 14 ${L('рӯз', 'дней')}</h3><span class="badge">${money(ov.daily.reduce((s, d) => s + d.amountCents, 0))}</span></div><div class="chart">${bars}</div></div>
      <div class="stack gap-lg">
        <div class="card"><div class="card-title"><h3>${L('Транзаксияҳо', 'Транзакции')}</h3></div><div class="status-list">
          <div class="status-row"><span class="k">${L('Бомуваффақият', 'Успешные')}</span><span class="v">${ov.transactions.succeededCount}</span></div>
          <div class="status-row"><span class="k">${L('Ноком', 'Неуспешные')}</span><span class="v">${ov.transactions.failedCount} · ${money(ov.transactions.failedAmountCents)}</span></div>
          <div class="status-row"><span class="k">${L('Дар интизорӣ', 'Ожидают')}</span><span class="v">${ov.transactions.pendingCount}</span></div>
          <div class="status-row"><span class="k">${L('Баргардонӣ', 'Возвраты')}</span><span class="v">${ov.transactions.refundsCount}</span></div>
          <div class="status-row"><span class="k">${L('Баҳсҳо', 'Споры')}</span><span class="v">${ov.transactions.disputedCount} · ${money(ov.transactions.disputedAmountCents)}</span></div>
        </div></div>
        <div class="card"><div class="card-title"><h3>${L('Пардохтҳо ба ҳисоби бонкӣ', 'Выплаты на банковский счёт')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="payouts">${L('Идора кардан', 'Управлять')} →</button></div><div class="status-list">
          <div class="status-row"><span class="k">${L('Маблағи умумӣ', 'Всего собрано')}</span><span class="v">${money(ov.payouts.totalGrossCents)}</span></div>
          <div class="status-row"><span class="k">${L('Комиссияҳо', 'Комиссии')}</span><span class="v">${money(ov.payouts.totalFeesCents)}</span></div>
          <div class="status-row"><span class="k">${L('Ба ҳисоб ворид шуд', 'Зачислено нетто')}</span><span class="v">${money(ov.payouts.totalNetCents)}</span></div>
          <div class="status-row"><span class="k">${L('Шумораи пардохтҳо', 'Количество выплат')}</span><span class="v">${ov.payouts.count}</span></div>
        </div></div>
      </div>
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Ҳисоботҳо', 'Отчёты')}</h3><span class="tiny muted">CSV · UTF-8</span></div><div class="row wrap"><a class="btn btn-dark btn-sm" href="/api/admin/export/payments.csv" download>⬇ ${L('Ҳисоботи пардохтҳо', 'Отчёт по платежам')}</a><a class="btn btn-ghost btn-sm" href="/api/admin/export/subscriptions.csv" download>⬇ ${L('Ҳисоботи обунаҳо', 'Отчёт по подпискам')}</a><a class="btn btn-ghost btn-sm" href="/api/admin/export/payouts.csv" download>⬇ ${L('Ҳисоботи пардохтҳои бонкӣ', 'Отчёт по выплатам')}</a></div></div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Пардохтҳои охирин', 'Последние платежи')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="payments">${L('Ҳама', 'Все')} →</button></div>${paymentsTableHTML(payments.slice(0, 8))}</div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Ҳолати интегратсияҳо', 'Статус интеграций')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="providers">${L('Танзимот', 'Настройки')} →</button></div><div class="status-list">
      <div class="status-row"><span class="k">Paddle Billing</span><span class="v">${providers.paddle?.configured ? `✓ ${L('Тайёр', 'Готов')} · ${providers.paddle.environment}` : L('Интизори танзим', 'Ожидает настройки')}</span></div>
      <div class="status-row"><span class="k">Alif Acquiring</span><span class="v">${providers.alif?.configured ? `${L('Калидҳо ворид шудаанд', 'Ключи указаны')} · ${providers.alif.environment}` : L('Интизори танзим', 'Ожидает настройки')} · ${L('такрорӣ ғайрифаъол', 'recurring выключен')}</span></div>
    </div></div>`;
}
function adminPaymentsHTML({ payments }) {
  const cur = state.paymentFilter || '';
  const opts = [['', L('Ҳама', 'Все')], ['succeeded', payStatusLabel('succeeded')], ['failed', payStatusLabel('failed')], ['pending', payStatusLabel('pending')], ['refunded', payStatusLabel('refunded')], ['disputed', payStatusLabel('disputed')]];
  return `<div class="card"><div class="card-title"><h3>${L('Пардохтҳо', 'Платежи')} · ${payments.length}</h3><div class="row wrap"><select class="input" style="width:auto;padding:7px 10px;font-size:13px" data-change="payment-filter">${opts.map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><a class="btn btn-dark btn-sm" href="/api/admin/export/payments.csv${cur ? '?status=' + encodeURIComponent(cur) : ''}" download>⬇ CSV</a></div></div>${paymentsTableHTML(payments)}</div>`;
}
function adminSubscriptionsHTML({ subscriptions }) {
  if (!subscriptions.length) return `<div class="card"><div class="empty"><b>${L('Обунаҳо ҳоло нестанд', 'Подписок пока нет')}</b>${L('Обунаҳо пас аз пардохти аввалини донишҷӯ дар база пайдо мешаванд.', 'Подписки появятся в базе после первой оплаты студента.')}</div></div>`;
  const rows = subscriptions.map((s) => `<tr>
    <td>${esc(s.userName)}<span class="sub">${esc(s.userEmail)}</span></td>
    <td>${esc(s.provider === 'paddle' ? 'Paddle' : s.provider === 'alif' ? 'Alif' : s.provider)}<span class="sub"><span class="code">${esc(s.providerSubscriptionId || '—')}</span></span></td>
    <td><span class="badge ${statusClass(s.status)}">${esc(statusLabel(s.status))}</span>${s.cancelAtPeriodEnd ? `<span class="sub">${L('бекоршавӣ дар охири давра', 'отмена в конце периода')}</span>` : ''}${s.retryCount ? `<span class="sub">${L('кӯшишҳо', 'попыток')}: ${s.retryCount}</span>` : ''}</td>
    <td>${esc(s.paymentMethod || '—')}</td>
    <td>${s.nextBillingAt ? fmtDate(s.nextBillingAt) : '—'}<span class="sub">${L('Давра то', 'Период до')}: ${s.currentPeriodEnd ? fmtDate(s.currentPeriodEnd) : '—'}</span></td>
    <td>${s.lastPaymentError ? `<span class="small" style="color:#8a231b">${esc(s.lastPaymentError)}</span>` : `<span class="muted">—</span>`}</td>
  </tr>`).join('');
  return `<div class="card"><div class="card-title"><h3>${L('Обунаҳо', 'Подписки')} · ${subscriptions.length}</h3><a class="btn btn-dark btn-sm" href="/api/admin/export/subscriptions.csv" download>⬇ CSV</a></div><div class="table-wrap"><table class="data"><thead><tr><th>${L('Донишҷӯ', 'Студент')}</th><th>${L('Провайдер / ID', 'Провайдер / ID')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Тарзи пардохт', 'Оплата')}</th><th>${L('Таърихҳо', 'Даты')}</th><th>${L('Хатои охирин', 'Ошибка')}</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

/* ---------- admin payouts ---------- */
function adminPayoutsHTML(data) {
  const rows = (data.payouts || []).map((p) => `<tr>
    <td>${esc(p.provider === 'paddle' ? 'Paddle' : p.provider === 'alif' ? 'Alif' : p.provider)}<span class="sub"><span class="code">${esc(p.providerPayoutId)}</span></span></td>
    <td class="num">${money(p.grossCents, p.currency)}</td><td class="num">${money(p.feeCents, p.currency)}</td><td class="num"><b>${money(p.netCents, p.currency)}</b></td>
    <td><span class="badge ${['paid','completed','settled'].includes(String(p.status)) ? 'green' : ['failed','canceled'].includes(String(p.status)) ? 'red' : 'amber'}">${esc(p.status)}</span></td>
    <td>${p.settlementDate ? fmtDate(p.settlementDate) : '—'}<span class="sub">${p.periodStart || p.periodEnd ? `${esc(p.periodStart || '')} — ${esc(p.periodEnd || '')}` : ''}</span></td>
    <td>${p.reference ? `<span class="code">${esc(p.reference)}</span>` : '—'}</td>
  </tr>`).join('');
  const result = state.payoutResult;
  return `<div class="kpi-grid">
      <div class="kpi dark"><div class="k-label">${L('Маблағи умумӣ', 'Всего собрано')}</div><div class="k-value">${money(data.totalGrossCents)}</div></div>
      <div class="kpi"><div class="k-label">${L('Комиссияҳои провайдер', 'Комиссии провайдера')}</div><div class="k-value">${money(data.totalFeesCents)}</div></div>
      <div class="kpi accent"><div class="k-label">${L('Ба ҳисоб ворид шуд (net)', 'Зачислено (net)')}</div><div class="k-value">${money(data.totalNetCents)}</div></div>
      <div class="kpi"><div class="k-label">${L('Шумораи пардохтҳо', 'Количество выплат')}</div><div class="k-value">${data.count}</div></div>
    </div>
    <div class="notice mt-3"><span>🏦</span><div><b>${L('Пардохтҳоро провайдери пардохт анҷом медиҳад.', 'Выплаты выполняет платёжный провайдер.')}</b> ${L('Маблағ ба ҳисоби бонкии ба қайд гирифташудаи тиҷорат дар провайдер меояд, на ба корти шахсӣ ва на фавран. Ин ҷадвал маблағи умумӣ, комиссия ва маблағи софи ҳар як пардохтро алоҳида нишон медиҳад; санаи ҳисоббаробаркунӣ ва ҳолати воқеӣ аз ҳисоботи провайдер гирифта мешавад.', 'Средства поступают на зарегистрированный банковский счёт бизнеса у провайдера, а не на личную карту и не мгновенно. Таблица показывает валовую сумму, комиссию и нетто каждой выплаты; дата расчёта и фактический статус берутся из отчёта провайдера.')}</div></div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Ворид кардани ҳисоботи пардохтҳо', 'Импорт отчёта о выплатах')}</h3><a class="btn btn-dark btn-sm" href="/api/admin/export/payouts.csv" download>⬇ CSV</a></div>
      <p class="small soft mb-2">${L('Ҳисоботи пардохтҳоро аз панели Paddle (Payout reconciliation) ё Alif боргирӣ кунед ва ин ҷо ворид намоед. Сутунҳои лозимӣ:', 'Скачайте отчёт о выплатах из панели Paddle (Payout reconciliation) или Alif и импортируйте сюда. Нужные колонки:')} <span class="code">provider, payout_id, gross, fee, net, currency, status, settlement_date, period_start, period_end, reference</span></p>
      <div class="upload-box"><input type="file" accept=".csv,.tsv,.xlsx" data-file="payout" id="payout-file"><span class="small muted" id="payout-file-name">${state.payoutFile ? esc(state.payoutFile.name) : L('Файл интихоб нашудааст', 'Файл не выбран')}</span><button class="btn btn-primary btn-sm" data-action="admin-payout-import">${L('Ворид кардан', 'Импортировать')} →</button></div>
      ${result ? `<div class="notice ${result.skipped ? 'gold' : 'green'} mt-2"><span>${result.skipped ? '⚠️' : '✓'}</span><div>${L('Қабул шуд', 'Принято')}: <b>${result.imported}</b> · ${L('Рад шуд', 'Пропущено')}: ${result.skipped}. ${result.errors?.length ? esc(result.errors.map((e) => `#${e.row}: ${e.error}`).join('; ')) : ''}</div></div>` : ''}
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Таърихи пардохтҳо', 'История выплат')}</h3><span class="pill">${data.count} ${L('пардохт', 'выплат')}</span></div>
      ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Провайдер / ID', 'Провайдер / ID')}</th><th class="num">Gross</th><th class="num">${L('Комиссия', 'Комиссия')}</th><th class="num">Net</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Санаи ҳисоббаробаркунӣ', 'Дата расчёта')}</th><th>${L('Маълумот', 'Референс')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Пардохтҳо ҳоло нестанд', 'Выплат пока нет')}</b>${L('Пардохтҳои воқеӣ аз ҳисоботи провайдер ворид карда мешаванд.', 'Реальные выплаты импортируются из отчёта провайдера.')}</div>`}
    </div>`;
}

/* ---------- admin vocabulary ---------- */
function adminVocabEditRow(w, cols = 8) {
  const d = state.editWordDraft || {};
  const field = (key, label, full = false) => `<div class="${full ? 'full' : ''}"><label>${esc(label)}</label><input class="input" data-edit-field="${key}" value="${esc(d[key] ?? '')}"></div>`;
  return `<tr class="edit-row"><td colspan="${cols}"><div class="edit-grid">
    ${field('hanzi', L('Иероглиф', 'Иероглиф'))}${field('pinyin', 'Pinyin')}${field('pinyin_numbered', 'Pinyin (number)')}${field('pos', L('Намуди нутқ', 'Часть речи'))}
    ${field('category', L('Категория', 'Категория'))}${field('audio_url', 'Audio URL')}${field('ru', 'RU', false)}${field('tg', 'TG', false)}${field('en', 'EN', true)}
    ${field('example_zh', L('Мисол (чинӣ)', 'Пример (кит.)'), true)}${field('example_pinyin', L('Пиньини мисол', 'Пиньинь примера'), true)}${field('example_ru', L('Тарҷумаи мисол — RU', 'Перевод примера — RU'))}${field('example_tg', L('Тарҷумаи мисол — TG', 'Перевод примера — TG'))}${field('example_en', L('Тарҷумаи мисол — EN', 'Перевод примера — EN'))}
    </div><div class="row mt-2"><button class="btn btn-primary btn-sm" data-action="admin-save-word" data-id="${w.id}">${L('Нигоҳ доштан', 'Сохранить')}</button><button class="btn btn-ghost btn-sm" data-action="admin-cancel-word">${L('Бекор кардан', 'Отмена')}</button><button class="btn btn-danger btn-sm" data-action="admin-delete-word" data-id="${w.id}">✕ ${L('Нест кардан', 'Удалить')}</button><span class="tiny muted">${L('Пас аз нигоҳдорӣ калима тасдиқшуда ҳисобида мешавад.', 'После сохранения слово считается проверенным.')}</span></div></td></tr>`;
}
function adminVocabHTML(data) {
  const f = state.adminVocabFilter;
  const imp = state.importResult;
  const rows = (data.words || []).map((w) => {
    const id = Number(w.id); const editing = state.editWord === id;
    const main = `<tr>
      <td class="mono">${w.level}.${w.wordNo}</td>
      <td><b style="font-size:18px">${esc(w.hanzi)}</b><span class="sub">${esc(w.pinyin)}${w.pinyinNumbered ? ` · ${esc(w.pinyinNumbered)}` : ''}</span></td>
      <td>${esc(w.ru || '—')}</td><td>${esc(w.tg || '—')}</td><td>${esc(w.en || '—')}</td>
      <td>${esc(w.pos || '—')}<span class="sub">${esc(String(w.category || '').replace(/\|/g, ', '))}</span></td>
      <td>${w.verified ? `<span class="badge green">✓ ${L('тасдиқшуда', 'проверено')}</span>` : `<span class="badge amber">${L('мошинӣ', 'машинный')}</span>`}</td>
      <td><button class="btn btn-ghost btn-sm" data-action="admin-edit-word" data-id="${w.id}">✎ ${L('Таҳрир', 'Изменить')}</button></td>
    </tr>`;
    return editing ? main + adminVocabEditRow(w) : main;
  }).join('');
  const levelOpts = ['', '1', '2', '3', '4', '5', '6'].map((lv) => `<option value="${lv}" ${String(f.level) === lv ? 'selected' : ''}>${lv === '' ? L('Ҳама зинаҳо', 'Все уровни') : 'HSK ' + lv}</option>`).join('');
  const pager = data.pages > 1 ? `<div class="vocab-pager"><button class="btn btn-ghost btn-sm" data-action="admin-vocab-page" data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}>← ${L('Қаблӣ', 'Назад')}</button><span class="small soft mono">${data.page} / ${data.pages}</span><button class="btn btn-ghost btn-sm" data-action="admin-vocab-page" data-page="${data.page + 1}" ${data.page >= data.pages ? 'disabled' : ''}>${L('Оянда', 'Далее')} →</button></div>` : '';
  const newForm = state.newWordOpen ? `<form id="new-word-form" class="edit-grid mb-3">
      <div><label>${L('Куррикулум', 'Куррикулум')}</label><select class="input" name="curriculum"><option value="3.0" ${f.curriculum === '3.0' ? 'selected' : ''}>HSK 3.0</option><option value="2.0" ${f.curriculum === '2.0' ? 'selected' : ''}>HSK 2.0</option></select></div>
      <div><label>${L('Зина', 'Уровень')}</label><select class="input" name="level">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}" ${Number(f.level || 1) === n ? 'selected' : ''}>HSK ${n}</option>`).join('')}</select></div>
      <div><label>${L('Иероглиф', 'Иероглиф')} *</label><input class="input" name="hanzi" required></div>
      <div><label>Pinyin *</label><input class="input" name="pinyin" required></div>
      <div><label>Pinyin (number)</label><input class="input" name="pinyin_numbered"></div>
      <div><label>${L('Намуди нутқ', 'Часть речи')}</label><input class="input" name="pos"></div>
      <div><label>${L('Категория', 'Категория')}</label><input class="input" name="category"></div>
      <div><label>Audio URL</label><input class="input" name="audio_url"></div>
      <div><label>RU</label><input class="input" name="ru"></div>
      <div><label>TG</label><input class="input" name="tg"></div>
      <div class="full"><label>EN</label><input class="input" name="en"></div>
      <div class="full"><label>${L('Мисол (чинӣ)', 'Пример (кит.)')}</label><input class="input" name="example_zh"></div>
      <div><label>${L('Пиньини мисол', 'Пиньинь примера')}</label><input class="input" name="example_pinyin"></div>
      <div><label>${L('Мисол RU', 'Пример RU')}</label><input class="input" name="example_ru"></div>
      <div><label>${L('Мисол TG', 'Пример TG')}</label><input class="input" name="example_tg"></div>
      <div><label>${L('Мисол EN', 'Пример EN')}</label><input class="input" name="example_en"></div>
      <div class="full row" style="gap:6px"><button class="btn btn-primary btn-sm" type="submit">${L('Сохтани калима', 'Создать слово')}</button><button class="btn btn-ghost btn-sm" type="button" data-action="admin-new-word-cancel">${L('Бекор', 'Отмена')}</button></div>
    </form>` : '';
  return `<div class="card"><div class="card-title"><h3>${L('Луғати HSK', 'Словарь HSK')} · ${data.total} ${L('калима', 'слов')}</h3><div class="row wrap"><span class="pill">${L('Куррикулум', 'Куррикулум')} ${esc(data.curriculum)}</span><button class="btn btn-primary btn-sm" data-action="admin-new-word">+ ${L('Калимаи нав', 'Новое слово')}</button></div></div>
      ${newForm}
      <div class="vocab-filters">
        <select class="input" style="width:auto;padding:8px 10px;font-size:13px" data-change="admin-vocab-curriculum"><option value="3.0" ${f.curriculum === '3.0' ? 'selected' : ''}>HSK 3.0</option><option value="2.0" ${f.curriculum === '2.0' ? 'selected' : ''}>HSK 2.0</option></select>
        <select class="input" style="width:auto;padding:8px 10px;font-size:13px" data-change="admin-vocab-level">${levelOpts}</select>
        <form id="admin-vocab-search-form" class="search-box"><input class="input" id="admin-vocab-search" type="search" value="${esc(f.search)}" placeholder="${L('Иероглиф, пиньин, тарҷума…', 'Иероглиф, пиньинь, перевод…')}"><button class="btn btn-dark btn-sm" type="submit">${L('Ҷустуҷӯ', 'Найти')}</button></form>
      </div>
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Воридот аз CSV / Excel', 'Импорт из CSV / Excel')}</h3><span class="pill">.csv · .tsv · .xlsx</span></div>
      <p class="small soft mb-2">${L('Сутунҳо: level, no (рақами калима), hanzi, pinyin, pinyin_numbered, ru, tg, en, pos, category, example_zh, example_pinyin, example_ru, example_tg, example_en, audio_url. Номҳои сутунҳо метавонанд тоҷикӣ/русӣ/англисӣ бошанд (масалан, «汉字», «拼音», «俄语», «塔吉克语»). Калимаҳои такрорӣ аз рӯи level+no ё hanzi+pinyin навсозӣ мешаванд; дарсҳо худкор аз нав сохта мешаванд.', 'Колонки: level, no (номер слова), hanzi, pinyin, pinyin_numbered, ru, tg, en, pos, category, example_zh, example_pinyin, example_ru, example_tg, example_en, audio_url. Заголовки могут быть на английском, русском или китайском (например, «汉字», «拼音», «俄语», «塔吉克语»). Дубликаты обновляются по level+no или hanzi+pinyin; уроки пересобираются автоматически.')}</p>
      <div class="upload-box">
        <input type="file" accept=".csv,.tsv,.txt,.xlsx" data-file="vocab" id="vocab-file"><span class="small muted" id="vocab-file-name">${state.importFile ? esc(state.importFile.name) : L('Файл интихоб нашудааст', 'Файл не выбран')}</span>
        <select class="input" style="width:auto;padding:8px 10px;font-size:13px" id="import-curriculum" data-change="import-curriculum"><option value="3.0" ${state.importCurriculum === '3.0' ? 'selected' : ''}>HSK 3.0</option><option value="2.0" ${state.importCurriculum === '2.0' ? 'selected' : ''}>HSK 2.0</option></select>
        <select class="input" style="width:auto;padding:8px 10px;font-size:13px" id="import-level" data-change="import-level">${[1,2,3,4,5,6].map((n) => `<option value="${n}" ${Number(state.importLevel) === n ? 'selected' : ''}>${L('Зинаи пешфарз', 'Уровень по умолчанию')}: HSK ${n}</option>`).join('')}</select>
        <button class="btn btn-primary btn-sm" data-action="admin-import">${L('Ворид кардан', 'Импортировать')} →</button>
      </div>
      ${imp ? `<div class="notice ${imp.skipped || imp.errors?.length ? 'gold' : 'green'} mt-2"><span>${imp.skipped || imp.errors?.length ? '⚠️' : '✓'}</span><div><b>${L('Ворид шуд', 'Импортировано')}: ${imp.imported}</b> · ${L('Рад шуд', 'Пропущено')}: ${imp.skipped} · HSK ${esc(imp.curriculum)} · ${L('зинаҳо', 'уровни')}: ${esc((imp.levels || []).join(', ') || '—')}. ${imp.errors?.length ? esc(imp.errors.map((e) => `#${e.row}: ${e.error}`).join('; ')) : ''}</div></div>` : ''}
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Калимаҳо', 'Слова')}</h3><span class="tiny muted">${L('Таҳрири инфиродӣ', 'Индивидуальное редактирование')}</span></div>
      ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>HSK</th><th>${L('Калима / пиньин', 'Слово / пиньинь')}</th><th>RU</th><th>TG</th><th>EN</th><th>${L('Намуди нутқ', 'Часть речи')}</th><th>${L('Ҳолат', 'Статус')}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>${pager}` : `<div class="empty"><b>${L('Калимаҳо ёфт нашуданд', 'Слова не найдены')}</b>${L('Барои куррикулуми HSK 2.0 аввал файлро ворид кунед.', 'Для HSK 2.0 сначала импортируйте файл.')}</div>`}
    </div>`;
}

/* ---------- admin lessons ---------- */
function adminLessonsHTML(data) {
  const f = state.adminLessonFilter;
  const rows = (data.lessons || []).map((l) => `<tr>
    <td><b>HSK ${l.level}</b><span class="sub">${L('Блок', 'Блок')} ${l.unitNo} · ${L('Дарси', 'Урок')} ${l.lessonNo}</span></td>
    <td>${esc(l.title[state.lang] || l.title.ru)}<span class="sub">${l.firstWords.map((w) => `${esc(w.hanzi)} ${esc(w.pinyin)}`).join(' · ')}</span></td>
    <td class="num">${l.wordCount}</td>
    <td>${l.isPremium ? `<span class="badge gold">🔒 Premium</span>` : `<span class="badge green">${L('Ройгон', 'Бесплатно')}</span>`}</td>
    <td><span class="badge ${l.published ? 'green' : ''}">${l.published ? L('Нашршуда', 'Опубликован') : L('Пинҳон', 'Скрыт')}</span></td>
    <td><div class="row wrap" style="gap:6px"><button class="btn btn-ghost btn-sm" data-action="admin-lesson-toggle" data-id="${l.id}" data-field="isPremium" data-value="${l.isPremium ? 'false' : 'true'}">${l.isPremium ? L('Кушодани ройгон', 'Сделать бесплатным') : L('Premium кардан', 'Сделать Premium')}</button><button class="btn btn-ghost btn-sm" data-action="admin-lesson-toggle" data-id="${l.id}" data-field="isPublished" data-value="${l.published ? 'false' : 'true'}">${l.published ? L('Пинҳон кардан', 'Скрыть') : L('Нашр кардан', 'Опубликовать')}</button></div></td>
  </tr>`).join('');
  return `<div class="card"><div class="card-title"><h3>${L('Дарсҳо', 'Уроки')} · ${(data.lessons || []).length}</h3><div class="row wrap"><select class="input" style="width:auto;padding:8px 10px;font-size:13px" data-change="admin-lessons-curriculum"><option value="3.0" ${f.curriculum === '3.0' ? 'selected' : ''}>HSK 3.0</option><option value="2.0" ${f.curriculum === '2.0' ? 'selected' : ''}>HSK 2.0</option></select><select class="input" style="width:auto;padding:8px 10px;font-size:13px" data-change="admin-lessons-level">${['', '1', '2', '3', '4', '5', '6'].map((lv) => `<option value="${lv}" ${String(f.level) === lv ? 'selected' : ''}>${lv === '' ? L('Ҳама зинаҳо', 'Все уровни') : 'HSK ' + lv}</option>`).join('')}</select></div></div>
    <p class="small soft mb-2">${L('Дарсҳо аз рӯи калимаҳо худкор сохта мешаванд (10 калима = 1 дарс). Шумо метавонед ҳар дарсро ройгон ё Premium эълон кунед ё пинҳон намоед. Маҳдудияти ҷавоб ба нақшаи обуна дар сервер тасдиқ карда мешавад.', 'Уроки собираются из словаря автоматически (10 слов = 1 урок). Вы можете объявить любой урок бесплатным или Premium либо скрыть его. Проверка доступа выполняется на сервере.')}</p>
    ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Дарс', 'Урок')}</th><th>${L('Мундариҷа', 'Содержание')}</th><th class="num">${L('Калимаҳо', 'Слов')}</th><th>${L('Дастрасӣ', 'Доступ')}</th><th>${L('Нашр', 'Публикация')}</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Дарсҳо нестанд', 'Уроков нет')}</b>${L('Барои куррикулуми HSK 2.0 аввал калимаҳоро ворид кунед.', 'Для HSK 2.0 сначала импортируйте слова.')}</div>`}
  </div>`;
}

/* ---------- admin providers ---------- */
function sw(id, checked, label, sub = '') {
  return `<div class="switch-row"><div><div class="sw-label">${esc(label)}</div>${sub ? `<div class="sw-sub">${esc(sub)}</div>` : ''}</div><label class="switch"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}><i></i></label></div>`;
}
function chk(id, checked, label) {
  return `<label class="check-chip"><input type="checkbox" id="${id}" ${checked ? 'checked' : ''}>${esc(label)}</label>`;
}
function adminProvidersHTML(s) {
  const rt = s.runtime || {};
  const alif = s.alif, paddle = s.paddle, rp = s.retryPolicy || {};
  const biz = s.business || {};
  const methodName = (id) => { const m = (s.methods || []).find((x) => x.id === id); return m ? paymentMethodName(m) : id; };
  const fm = Boolean(s.freeMode);
  const freeCard = `<div class="card free-admin-card ${fm ? 'on' : ''} mb-3"><div><h3>🎁 ${L('Давраи ройгон', 'Свободный режим')} · ${fm ? L('Фаъол', 'Включён') : L('Хомӯш', 'Выключен')}</h3><p>${L('Муваққатан ҳама зинаҳои HSK 1–6 ройгон кушодаанд ва пардохтҳои Paddle/Alif хомӯшанд. Танзимоти провайдерҳо ва обунаҳо нигоҳ дошта мешаванд — барои фаъол кардани фурӯш инро хомӯш кунед.', 'Временно все уровни HSK 1–6 бесплатны, а платежи Paddle/Alif отключены. Настройки провайдеров и подписки сохранены — выключите режим, чтобы вернуть продажи.')}</p></div><label class="switch"><input type="checkbox" data-change="admin-free-mode" ${fm ? 'checked' : ''} aria-label="free mode"><i></i></label></div>`;
  return `${freeCard}<div class="grid-2">
    <div class="provider-card">
      <div class="provider-head"><div class="row top"><div class="provider-logo paddle">PD</div><div><h3>Paddle Billing</h3><div class="tiny muted">${L('Байналмилалӣ · обунаи худкор', 'Международный · автопродление')} · ${esc(rt.paddle?.environment || paddle.environment)}</div></div></div><span class="badge ${rt.paddle?.configured ? 'green' : 'amber'}">${rt.paddle?.configured ? '✓ ' + L('Тайёр', 'Готов') : L('Интизори танзим', 'Ожидает настройки')}</span></div>
      <div class="notice small"><span>ℹ️</span><div>${L('Paddle коркарди корт, ҳисобҳои такрорӣ, кӯшишҳои дубора ва ҳисоботҳои пардохтро идора мекунед. API key, webhook secret ва price ID-ро аз панели Paddle ворид кунед. Webhook URL:', 'Paddle обрабатывает карты, повторные списания, ретраи и отчёты о выплатах. Укажите API key, webhook secret и price ID из панели Paddle. Webhook URL:')} <span class="code">${esc(location.origin)}/api/webhooks/paddle</span></div></div>
      ${sw('paddle-enabled', paddle.enabled, L('Фаъол кардани Paddle', 'Включить Paddle'), L('Пардохтҳои воқеӣ аз ҳисоби тиҷорат', 'Реальные платежи через аккаунт бизнеса'))}
      <div class="form-grid">
        <div class="field"><label for="paddle-environment">${L('Муҳит', 'Среда')}</label><select class="input" id="paddle-environment"><option value="sandbox" ${paddle.environment === 'sandbox' ? 'selected' : ''}>Sandbox</option><option value="production" ${paddle.environment === 'production' ? 'selected' : ''}>Production</option></select></div>
        <div class="field"><label for="paddle-price_id">Price ID *</label><input class="input" id="paddle-price_id" value="${esc(paddle.price_id || '')}" placeholder="pri_01..."></div>
        <div class="field"><label for="paddle-api_key">API key *</label><input class="input" id="paddle-api_key" type="password" autocomplete="off" value="${esc(paddle.api_key || '')}" placeholder="pdl_live_apikey_..."></div>
        <div class="field"><label for="paddle-webhook_secret">Webhook secret *</label><input class="input" id="paddle-webhook_secret" type="password" autocomplete="off" value="${esc(paddle.webhook_secret || '')}" placeholder="pdl_ntfset_..."></div>
        <div class="field"><label for="paddle-client_token">Client token</label><input class="input" id="paddle-client_token" value="${esc(paddle.client_token || '')}" placeholder="${L('ихтиёрӣ', 'необязательно')}"></div>
        <div class="field"><label for="paddle-product_id">Product ID</label><input class="input" id="paddle-product_id" value="${esc(paddle.product_id || '')}" placeholder="pro_01..."></div>
      </div>
      <div><div class="label mb-2">${L('Усулҳои фаъол (танҳо дастгирии Paddle)', 'Активные методы (только поддержка Paddle)')}</div><div class="check-grid">${['visa', 'mastercard', 'alipay', 'wechat_pay'].map((m) => chk(`paddle-method-${m}`, paddle.methods?.[m], methodName(m))).join('')}</div></div>
      <div><button class="btn btn-primary" data-action="admin-save-provider" data-provider="paddle">${L('Нигоҳ доштани Paddle', 'Сохранить Paddle')}</button></div>
      <div class="tiny muted">${L('Ҳолати обуна ва пардохтҳо аз Paddle тавассути webhook-и имзошуда (Paddle-Signature) ва дархостҳои серверӣ тасдиқ карда мешаванд. Паролҳо дар база бо AES-256-GCM рамзгузорӣ мешаванд.', 'Статус подписки и платежи подтверждаются от Paddle через подписанный webhook (Paddle-Signature) и серверные запросы. Секреты шифруются в базе AES-256-GCM.')}</div>
    </div>
    <div class="provider-card">
      <div class="provider-head"><div class="row top"><div class="provider-logo alif">AL</div><div><h3>Alif Acquiring</h3><div class="tiny muted">${L('Тоҷикистон · банкҳои маҳаллӣ', 'Таджикистан · локальные методы')} · ${esc(rt.alif?.environment || alif.environment)}</div></div></div><span class="badge ${rt.alif?.configured ? 'green' : 'amber'}">${rt.alif?.configured ? '✓ ' + L('Калидҳо ворид шудаанд', 'Ключи указаны') : L('Интизори танзим', 'Ожидает настройки')}</span></div>
      <div class="notice gold small"><span>⚠️</span><div><b>${L('Таҷдиди худкор ҳоло фаъол нест.', 'Автопродление пока не включено.')}</b> ${esc(rt.alif?.note || '')}<br>Webhook URL: <span class="code">${esc(location.origin)}/api/webhooks/alif</span></div></div>
      ${sw('alif-enabled', alif.enabled, L('Фаъол кардани Alif', 'Включить Alif'), L('Калидҳо барои санҷиш ва омодагӣ; пардохти такрорӣ кор намекунад', 'Ключи для проверки и подготовки; автопродление не работает'))}
      <div class="form-grid">
        <div class="field"><label for="alif-environment">${L('Муҳит', 'Среда')}</label><select class="input" id="alif-environment"><option value="test" ${alif.environment === 'test' ? 'selected' : ''}>Test</option><option value="production" ${alif.environment === 'production' ? 'selected' : ''}>Production</option></select></div>
        <div class="field"><label for="alif-terminal_id">${L('Terminal ID (key) *', 'Terminal ID (key) *')}</label><input class="input" id="alif-terminal_id" value="${esc(alif.terminal_id || '')}"></div>
        <div class="field full"><label for="alif-password">${L('Рамзи терминал *', 'Пароль терминала *')}</label><input class="input" id="alif-password" type="password" autocomplete="off" value="${esc(alif.password || '')}" placeholder="••••••••"></div>
      </div>
      <div><div class="label mb-2">${L('Усулҳои фаъол (танҳо дастгирии Alif)', 'Активные методы (только поддержка Alif)')}</div><div class="check-grid">${['korti_milli', 'visa', 'mastercard'].map((m) => chk(`alif-method-${m}`, alif.methods?.[m], methodName(m))).join('')}</div></div>
      <div><button class="btn btn-primary" data-action="admin-save-provider" data-provider="alif">${L('Нигоҳ доштани Alif', 'Сохранить Alif')}</button></div>
      <div class="tiny muted">${L('Тасдиқи callback тавассути /checktxn аз ҷониби сервер анҷом мешавад. Токенизатсия, пардохтҳои такрорӣ ва API-и ҳисоботҳои пардохт дар ҳуҷҷатҳои ҷамъиятии Alif тасдиқ нашудаанд — то равшан шудан checkout-и Alif хомӯш аст.', 'Проверка callback выполняется сервером через /checktxn. Токенизация, автоплатежи и API отчётов о выплатах не подтверждены в публичной документации Alif — до выяснения checkout Alif отключён.')}</div>
    </div>
  </div>
  <div class="grid-2 mt-3">
    <div class="card"><div class="card-title"><h3>${L('Сиёсати кӯшишҳои такрорӣ', 'Политика повторных попыток')}</h3><span class="pill">${L('Танзимшаванда', 'Настраивается')}</span></div>
      <p class="small soft mb-2">${L('Ҳадди аксар кӯшишҳо ва фосилаҳо байни кӯшишҳо (соат). Барои Paddle ин ҳам огоҳиномаҳо ва ҳам қатъ кардани обуна пас аз истифодаи ҳама кӯшишҳоро идора мекунад.', 'Максимум попыток и интервалы между ними (часы). Для Paddle это управляет уведомлениями и прекращением подписки после исчерпания попыток.')}</p>
      <div class="form-grid"><div class="field"><label for="retry-max">${L('Ҳадди аксар кӯшишҳо', 'Максимум попыток')}</label><input class="input" id="retry-max" type="number" min="1" max="10" value="${esc(rp.max_attempts ?? 3)}"></div><div class="field"><label for="retry-intervals">${L('Фосилаҳо (соат, бо вергул)', 'Интервалы (часы, через запятую)')}</label><input class="input" id="retry-intervals" value="${esc((rp.intervals_hours || [24, 72, 168]).join(', '))}" placeholder="24, 72, 168"></div></div>
      <div class="mt-3"><button class="btn btn-dark" data-action="admin-save-retry">${L('Нигоҳ доштан', 'Сохранить')}</button></div>
    </div>
    <div class="card"><div class="card-title"><h3>${L('Маълумоти тиҷоратӣ', 'Данные бизнеса')}</h3><span class="pill">${L('Барои ҳисоботҳо', 'Для отчётов')}</span></div>
      <p class="small soft mb-2">${L('Ҳисоби бонкии тиҷорат бояд дар провайдери пардохт ба қайд гирифта шуда бошад. Ин майдонҳо барои шинохти тиҷорат ва ҳисоботҳо истифода мешаванд; рақами пурраи ҳисоб нигоҳ дошта намешавад.', 'Банковский счёт бизнеса должен быть зарегистрирован у платёжного провайдера. Эти поля используются для идентификации бизнеса и отчётов; полный номер счёта не хранится.')}</p>
      <div class="form-grid"><div class="field full"><label for="biz-legal_name">${L('Номи ҳуқуқии тиҷорат', 'Юридическое название бизнеса')}</label><input class="input" id="biz-legal_name" value="${esc(biz.legal_name || '')}"></div><div class="field"><label for="biz-bank_name">${L('Бонк', 'Банк')}</label><input class="input" id="biz-bank_name" value="${esc(biz.bank_name || '')}"></div><div class="field"><label for="biz-bank_account_last4">${L('4 рақами охири ҳисоб', 'Последние 4 цифры счёта')}</label><input class="input" id="biz-bank_account_last4" maxlength="4" inputmode="numeric" value="${esc(biz.bank_account_last4 || '')}"></div><div class="field full"><label for="biz-support_email">${L('Почтаи дастгирӣ', 'Email поддержки')}</label><input class="input" id="biz-support_email" type="email" value="${esc(biz.support_email || '')}"></div></div>
      <div class="mt-3"><button class="btn btn-dark" data-action="admin-save-business">${L('Нигоҳ доштан', 'Сохранить')}</button></div>
    </div>
  </div>`;
}

/* ---------- admin audit ---------- */
function adminAuditHTML(data) {
  const ev = (data.events || []).map((e) => `<tr><td>${fmtDate(e.receivedAt, true)}</td><td>${esc(e.provider)}</td><td><span class="code">${esc(e.eventId)}</span><span class="sub">${esc(e.eventType || '')}</span></td><td><span class="badge ${e.status === 'processed' ? 'green' : e.status === 'failed' ? 'red' : 'amber'}">${esc(e.status)}</span>${e.error ? `<span class="sub" style="color:#8a231b">${esc(e.error)}</span>` : ''}</td><td>${e.processedAt ? fmtDate(e.processedAt, true) : '—'}</td></tr>`).join('');
  const logs = (data.logs || []).map((l) => `<tr><td>${fmtDate(l.createdAt, true)}</td><td>${esc(l.userEmail || (l.userId ? '#' + l.userId : 'system'))}</td><td><span class="code">${esc(l.action)}</span></td><td>${esc(l.entityType || '')}${l.entityId ? ` <span class="mono">#${esc(l.entityId)}</span>` : ''}</td><td>${l.meta ? `<span class="tiny muted">${esc(JSON.stringify(l.meta).slice(0, 180))}</span>` : '—'}</td><td class="tiny muted">${esc(l.ip || '')}</td></tr>`).join('');
  return `<div class="card"><div class="card-title"><h3>${L('Рӯйдодҳои webhook', 'События webhook')}</h3><span class="pill">${(data.events || []).length}</span></div>
    ${ev ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Қабул шуд', 'Получено')}</th><th>${L('Провайдер', 'Провайдер')}</th><th>Event ID</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Коркард шуд', 'Обработано')}</th></tr></thead><tbody>${ev}</tbody></table></div>` : `<div class="empty"><b>${L('Рӯйдодҳо ҳоло нестанд', 'Событий пока нет')}</b>${L('Пас аз танзими webhook дар провайдер, рӯйдодҳои имзошуда ин ҷо пайдо мешаванд.', 'После настройки webhook у провайдера здесь появятся подписанные события.')}</div>`}
  </div>
  <div class="card mt-3"><div class="card-title"><h3>Audit log</h3><span class="pill">${(data.logs || []).length} ${L('сабт', 'записей')}</span></div>
    ${logs ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Вақт', 'Время')}</th><th>${L('Корбар', 'Пользователь')}</th><th>${L('Амал', 'Действие')}</th><th>${L('Объект', 'Объект')}</th><th>${L('Маълумот', 'Детали')}</th><th>IP</th></tr></thead><tbody>${logs}</tbody></table></div>` : `<div class="empty">${L('Сабтҳо нестанд', 'Записей нет')}</div>`}
  </div>`;
}

/* ---------- actions ---------- */
async function setLang(lang) {
  state.lang = lang === 'ru' ? 'ru' : 'tg';
  localStorage.setItem('bao_lang', state.lang);
  if (state.me) { try { const data = await api('/api/me', { method: 'PATCH', body: { preferredLang: state.lang } }); state.me = data; } catch { /* keep local language even if sync fails */ } }
  if (state.options) state.options = await api('/api/subscription/payment-options').catch(() => state.options);
  await render();
}
async function refreshMeQuiet() { try { state.me = await api('/api/me'); } catch { /* ignore */ } }
function handleOptionSelect(el) {
  const s = state.lesson; if (!s || s.checked || s.result) return;
  s.selected = Number(el.dataset.index); paintView(lessonHTML());
}
function handleCheckAnswer() {
  const s = state.lesson; if (!s || s.checked || s.submitting) return;
  const ex = s.pack.exercises[s.index]; if (!ex) return;
  let correct; let value;
  if (ex.type === 'type') { value = s.text.trim(); if (!value) return; correct = (ex.acceptedLoose || []).includes(pinyinLoose(value)); }
  else { if (s.selected == null) return; value = s.selected; correct = Number(s.selected) === ex.answerIndex; }
  s.answers[s.index] = { value };
  s.checked = { correct, correctAnswer: ex.type === 'type' ? ex.answerText : ex.options[ex.answerIndex] };
  paintView(lessonHTML());
  document.querySelector('.feedback')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
async function submitLesson() {
  const s = state.lesson; if (!s || s.submitting || s.result) return;
  s.submitting = true; paintView(lessonHTML());
  try {
    const res = await api(`/api/lessons/${s.pack.lesson.id}/complete`, { method: 'POST', body: { answers: s.answers, lang: state.lang } });
    if (state.lesson !== s) return;
    s.submitting = false; s.result = res; await refreshMeQuiet(); paintView(lessonHTML()); window.scrollTo(0, 0);
  } catch (error) {
    if (state.lesson !== s) return;
    s.submitting = false;
    if (error.code === 'PREMIUM_REQUIRED') { toast(errMsg(error), 'error'); state.lesson = null; navigate('#/premium'); return; }
    toast(errMsg(error), 'error'); paintView(lessonHTML());
  }
}
async function handleNextExercise() {
  const s = state.lesson; if (!s || !s.checked || s.submitting || s.result) return;
  if (s.index + 1 < s.pack.exercises.length) { s.index += 1; s.selected = null; s.text = ''; s.checked = null; paintView(lessonHTML()); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  else await submitLesson();
}
async function doCheckout() {
  if (state.checkoutBusy) return;
  if (!state.checkoutMethod) { toast(L('Тарзи пардохтро интихоб кунед.', 'Выберите способ оплаты.'), 'error'); return; }
  if (!state.checkoutConsent) { toast(L('Барои таҷдиди худкор розитӣ лозим аст.', 'Нужно согласие на автопродление.'), 'error'); return; }
  const method = state.options?.methods.find((m) => m.id === state.checkoutMethod);
  const provider = method?.availableProviders?.[0]; if (!provider) { toast(L('Ин тарзи пардохт ҳоло дастрас нест.', 'Этот способ оплаты пока недоступен.'), 'error'); return; }
  state.checkoutBusy = true; state.checkoutError = ''; updateCheckoutButton();
  try {
    const res = await api('/api/subscription/checkout', { method: 'POST', body: { provider, method: state.checkoutMethod, consent: true } });
    if (res.url) {
      toast(L('Гузариш ба саҳифаи бехатари пардохт…', 'Переход на защищённую страницу оплаты…'));
      setTimeout(() => { if (state.checkoutBusy) { state.checkoutBusy = false; updateCheckoutButton(); } }, 8000);
      window.location.href = res.url; return;
    }
    state.checkoutBusy = false; await render({ keepScroll: true });
  } catch (error) {
    state.checkoutBusy = false; state.checkoutError = errMsg(error); await render({ keepScroll: true }); toast(errMsg(error), 'error');
  }
}
async function doCancel() {
  const ok = window.confirm(L('Обунаро бекор мекунед? Дастрасӣ ба Premium то охири давраи пардохтшуда нигоҳ дошта мешавад. Пас аз ин маблағ гирифта намешавад.', 'Отменить подписку? Доступ к Premium сохранится до конца оплаченного периода. После этого списаний не будет.'));
  if (!ok) return;
  try {
    await api('/api/subscription/cancel', { method: 'POST', body: { immediate: false } });
    toast(L('Обуна бекор карда шуд. Premium то охири давраи пардохтшуда дастрас аст.', 'Подписка отменена. Premium доступен до конца оплаченного периода.'), 'success');
    await refreshMeQuiet(); await render({ keepScroll: true });
  } catch (error) { toast(errMsg(error), 'error'); }
}
async function doUpdatePm() {
  try {
    const res = await api('/api/subscription/update-payment-method', { method: 'POST' });
    if (res.url) { toast(L('Гузариш ба саҳифаи навсозии корт…', 'Переход к обновлению способа оплаты…')); window.location.href = res.url; }
    else toast(errMsg({ code: 'NOT_SUPPORTED' }), 'error');
  } catch (error) { toast(errMsg(error), 'error'); }
}

/* ---------- admin actions ---------- */
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] || '');
    reader.onerror = () => reject(new Error('READ_ERROR'));
    reader.readAsDataURL(file);
  });
}
async function doImportVocab(el) {
  const file = state.importFile; if (!file) { toast(L('Аввал файли CSV ё Excel-ро интихоб кунед.', 'Сначала выберите файл CSV или Excel.'), 'error'); return; }
  if (file.size > 20 * 1024 * 1024) { toast(L('Файл хеле калон аст (ҳадди аксар 20 МБ).', 'Файл слишком большой (максимум 20 МБ).'), 'error'); return; }
  const old = el.textContent; el.disabled = true; el.textContent = L('Воридот…', 'Импорт…');
  try {
    const dataBase64 = await fileToBase64(file);
    const res = await api('/api/admin/vocabulary/import', { method: 'POST', body: { filename: file.name, dataBase64, curriculum: state.importCurriculum, defaultLevel: Number(state.importLevel) || 1 } });
    state.importResult = res; state.adminVocabFilter.curriculum = res.curriculum; state.adminVocabFilter.page = 1; state.importFile = null; state.editWord = null; state.editWordDraft = null;
    toast(`${L('Ворид шуд', 'Импортировано')}: ${res.imported}`, 'success'); await refreshMeQuiet(); await render();
  } catch (error) {
    state.importResult = { imported: 0, skipped: 0, errors: error.data?.errors || [{ row: '—', error: errMsg(error) }], curriculum: state.importCurriculum, levels: [] };
    toast(errMsg(error), 'error'); await render({ keepScroll: true });
  } finally { el.disabled = false; el.textContent = old; }
}
async function doImportPayouts(el) {
  const file = state.payoutFile; if (!file) { toast(L('Аввал файли ҳисоботи пардохтҳоро интихоб кунед.', 'Сначала выберите файл отчёта о выплатах.'), 'error'); return; }
  const old = el.textContent; el.disabled = true; el.textContent = L('Воридот…', 'Импорт…');
  try {
    const dataBase64 = await fileToBase64(file);
    const res = await api('/api/admin/payouts/import', { method: 'POST', body: { filename: file.name, dataBase64 } });
    state.payoutResult = res; state.payoutFile = null; toast(`${L('Пардохтҳо ворид шуданд', 'Выплаты импортированы')}: ${res.imported}`, 'success'); await render({ keepScroll: true });
  } catch (error) {
    state.payoutResult = { imported: 0, skipped: 0, errors: error.data?.errors || [{ row: '—', error: errMsg(error) }] }; toast(errMsg(error), 'error'); await render({ keepScroll: true });
  } finally { el.disabled = false; el.textContent = old; }
}
async function saveWord(el) {
  const id = Number(el.dataset.id); const d = state.editWordDraft || {};
  if (!String(d.hanzi || '').trim() || !String(d.pinyin || '').trim()) { toast(L('Иероглиф ва пиньин ҳатмианд.', 'Иероглиф и пиньинь обязательны.'), 'error'); return; }
  el.disabled = true;
  try {
    await api('/api/admin/vocabulary/' + id, { method: 'PUT', body: d });
    toast(L('Калима нигоҳ дошта ва тасдиқ карда шуд.', 'Слово сохранено и подтверждено.'), 'success');
    state.editWord = null; state.editWordDraft = null; await render({ keepScroll: true });
  } catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
}
async function saveProvider(provider, el) {
  const val = (id) => document.getElementById(id)?.value?.trim() ?? '';
  const checked = (id) => Boolean(document.getElementById(id)?.checked);
  let body;
  if (provider === 'paddle') body = { enabled: checked('paddle-enabled'), environment: val('paddle-environment'), api_key: val('paddle-api_key'), webhook_secret: val('paddle-webhook_secret'), client_token: val('paddle-client_token'), product_id: val('paddle-product_id'), price_id: val('paddle-price_id'), methods: { visa: checked('paddle-method-visa'), mastercard: checked('paddle-method-mastercard'), alipay: checked('paddle-method-alipay'), wechat_pay: checked('paddle-method-wechat_pay') } };
  else body = { enabled: checked('alif-enabled'), environment: val('alif-environment'), terminal_id: val('alif-terminal_id'), password: val('alif-password'), methods: { korti_milli: checked('alif-method-korti_milli'), visa: checked('alif-method-visa'), mastercard: checked('alif-method-mastercard') } };
  const old = el.textContent; el.disabled = true; el.textContent = L('Нигоҳ дошта истодаем…', 'Сохраняем…');
  try {
    await api('/api/admin/settings/providers/' + provider, { method: 'PUT', body });
    toast(L('Танзимоти провайдер нигоҳ дошта шуд.', 'Настройки провайдера сохранены.'), 'success'); await render({ keepScroll: true });
  } catch (error) {
    el.disabled = false; el.textContent = old;
    if (error.code === 'INCOMPLETE_CONFIG' && error.data?.missing?.length) toast(`${L('Маълумоти нопурра', 'Не заполнено')}: ${error.data.missing.join(', ')}`, 'error');
    else toast(errMsg(error), 'error');
  }
}
async function saveRetry(el) {
  const max = Number(document.getElementById('retry-max')?.value);
  const intervals = String(document.getElementById('retry-intervals')?.value || '').split(/[^0-9]+/).filter(Boolean).map(Number);
  el.disabled = true;
  try { await api('/api/admin/settings/retry-policy', { method: 'PUT', body: { max_attempts: max, intervals_hours: intervals } }); toast(L('Сиёсати кӯшишҳо нигоҳ дошта шуд.', 'Политика попыток сохранена.'), 'success'); await render({ keepScroll: true }); }
  catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
}
async function saveBusiness(el) {
  const val = (id) => document.getElementById(id)?.value?.trim() ?? '';
  el.disabled = true;
  try { await api('/api/admin/settings/business', { method: 'PUT', body: { legal_name: val('biz-legal_name'), bank_name: val('biz-bank_name'), bank_account_last4: val('biz-bank_account_last4'), support_email: val('biz-support_email') } }); toast(L('Маълумоти тиҷоратӣ нигоҳ дошта шуд.', 'Данные бизнеса сохранены.'), 'success'); await render({ keepScroll: true }); }
  catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
}
async function handleAdminAction(action, el) {
  if (action === 'admin-toggle-free-mode') {
    const enabled = el.dataset.enabled === 'true';
    const text = enabled ? L('Давраи ройгонро фаъол кунем? Ҳама зинаҳо ройгон мешаванд, пардохтҳо хомӯш мешаванд.', 'Включить свободный режим? Все уровни станут бесплатными, платежи отключатся.') : L('Давраи ройгонро хомӯш кунем? Дастрасӣ аз рӯи обуна бармегардад, пардохтҳо фаъол мешаванд.', 'Выключить свободный режим? Доступ вернётся к подписке, платежи включатся.');
    if (!window.confirm(text)) return true;
    el.disabled = true;
    try { await api('/api/admin/settings/free-mode', { method: 'PUT', body: { enabled } }); toast(enabled ? L('Давраи ройгон фаъол шуд.', 'Свободный режим включён.') : L('Давраи ройгон хомӯш шуд.', 'Свободный режим выключен.'), 'success'); await refreshMeQuiet(); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-tab') { state.adminTab = el.dataset.tab; state.editWord = null; state.editWordDraft = null; state.adminMsg = null; state.adminStudentView = null; state.adminPremiumFor = null; state.lessonEdit = null; state.lessonWordsFor = null; state.lessonWordResults = []; state.newLessonOpen = false; state.newWordOpen = false; await render(); return true; }
  if (action === 'admin-student-open') { const id = Number(el.dataset.id); state.adminPremiumFor = state.adminPremiumFor === id ? null : id; await render({ keepScroll: true }); return true; }
  if (action === 'admin-student-view') { state.adminStudentView = Number(el.dataset.id); state.adminPremiumFor = null; await render(); return true; }
  if (action === 'admin-student-back') { state.adminStudentView = null; await render(); return true; }
  if (action === 'admin-student-premium-from-detail') { state.adminPremiumFor = Number(el.dataset.id); state.adminStudentView = null; await render({ keepScroll: true }); return true; }
  if (action === 'admin-student-activate' || action === 'admin-student-deactivate' || action === 'admin-student-set-expiry') {
    const id = Number(el.dataset.id);
    let body;
    if (action === 'admin-student-activate') body = { action: 'activate', days: 30 };
    else if (action === 'admin-student-deactivate') {
      if (!window.confirm(L('Premium-ро фавран хомӯш кунед? Дастрасӣ ба донишҷӯ фавран баста мешавад.', 'Отключить Premium сейчас? Доступ студента закроется сразу.'))) return true;
      body = { action: 'deactivate' };
    } else {
      const input = document.querySelector(`[data-student-expiry="${id}"]`);
      const value = state.adminExpiryDraft[id] || (input ? input.value : '');
      if (!value) { toast(L('Санаи анҷомро интихоб кунед.', 'Выберите дату окончания.'), 'error'); return true; }
      body = { action: 'set-expiry', expiresAt: value };
    }
    el.disabled = true;
    try {
      await api('/api/admin/students/' + id + '/premium', { method: 'POST', body });
      state.adminExpiryDraft[id] = undefined; state.adminPremiumFor = null;
      toast(action === 'admin-student-deactivate' ? L('Premium хомӯш карда шуд.', 'Premium отключён.') : L('Premium навсозӣ шуд.', 'Premium обновлён.'), 'success');
      await render({ keepScroll: true });
    } catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-request-approve') {
    const id = Number(el.dataset.id);
    if (!window.confirm(L('Пардохтро тасдиқ кунед? Premium барои 30 рӯз фаъол мешавад ва пардохт дар таърих сабт мегардад.', 'Подтвердить платёж? Premium активируется на 30 дней, платёж запишется в историю.'))) return true;
    el.disabled = true;
    try { const res = await api('/api/admin/payment-requests/' + id + '/approve', { method: 'POST', body: { days: 30 } }); toast(`${L('Тасдиқ шуд. Premium то', 'Подтверждено. Premium до')} ${fmtDate(res.expiresAt)}`, 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-request-reject') {
    const id = Number(el.dataset.id);
    const note = window.prompt(L('Сабаби рад кардан (ихтиёрӣ):', 'Причина отклонения (необязательно):'), '');
    if (note === null) return true;
    el.disabled = true;
    try { await api('/api/admin/payment-requests/' + id + '/reject', { method: 'POST', body: { note } }); toast(L('Дархост рад шуд.', 'Заявка отклонена.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-sub-extend') {
    const id = Number(el.dataset.id); el.disabled = true;
    try { await api('/api/admin/subscriptions/' + id + '/extend', { method: 'POST', body: { days: 30 } }); toast(L('Обуна 30 рӯз дароз карда шуд.', 'Подписка продлена на 30 дней.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-sub-cancel-now' || action === 'admin-sub-cancel-end') {
    const id = Number(el.dataset.id); const immediate = action === 'admin-sub-cancel-now';
    const text = immediate ? L('Обунаро фавран бекор кунед? Дастрасӣ фавран баста мешавад.', 'Отменить подписку сейчас? Доступ закроется сразу.') : L('Обуна дар охири давраи пардохтшуда бекор карда шавад?', 'Отменить подписку в конце оплаченного периода?');
    if (!window.confirm(text)) return true;
    el.disabled = true;
    try { await api('/api/admin/subscriptions/' + id + '/cancel', { method: 'POST', body: { immediate } }); toast(immediate ? L('Обуна фавран бекор шуд.', 'Подписка отменена сразу.') : L('Обуна дар охири давра бекор мешавад.', 'Подписка будет отменена в конце периода.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-vocab-page') { state.adminVocabFilter.page = Math.max(1, Number(el.dataset.page) || 1); state.editWord = null; state.editWordDraft = null; await render(); return true; }
  if (action === 'admin-edit-word') {
    const id = Number(el.dataset.id); const w = (state.adminData?.words || []).find((x) => Number(x.id) === id); if (!w) return true;
    state.editWord = id; state.editWordDraft = { hanzi: w.hanzi, pinyin: w.pinyin, pinyin_numbered: w.pinyinNumbered || '', ru: w.ru || '', tg: w.tg || '', en: w.en || '', pos: w.pos || '', category: w.category || '', example_zh: w.example?.zh || '', example_pinyin: w.example?.pinyin || '', example_ru: w.example?.ru || '', example_tg: w.example?.tg || '', example_en: w.example?.en || '', audio_url: w.audioUrl || '' };
    await render({ keepScroll: true }); return true;
  }
  if (action === 'admin-cancel-word') { state.editWord = null; state.editWordDraft = null; await render({ keepScroll: true }); return true; }
  if (action === 'admin-save-word') { await saveWord(el); return true; }
  if (action === 'admin-import') { await doImportVocab(el); return true; }
  if (action === 'admin-payout-import') { await doImportPayouts(el); return true; }
  if (action === 'admin-save-provider') { await saveProvider(el.dataset.provider, el); return true; }
  if (action === 'admin-save-retry') { await saveRetry(el); return true; }
  if (action === 'admin-save-business') { await saveBusiness(el); return true; }
  if (action === 'admin-lesson-new') { state.newLessonOpen = !state.newLessonOpen; await render({ keepScroll: true }); return true; }
  if (action === 'admin-lesson-new-cancel') { state.newLessonOpen = false; await render({ keepScroll: true }); return true; }
  if (action === 'admin-lesson-edit') {
    const id = Number(el.dataset.id); const next = state.lessonEdit === id ? null : id;
    state.lessonEdit = next; state.lessonWordsFor = null; state.lessonWordResults = []; state.lessonWordSearch = '';
    await render({ keepScroll: true }); return true;
  }
  if (action === 'admin-lesson-edit-cancel') { state.lessonEdit = null; state.lessonWordsFor = null; state.lessonWordResults = []; state.lessonWordSearch = ''; await render({ keepScroll: true }); return true; }
  if (action === 'admin-lesson-delete') {
    const id = Number(el.dataset.id);
    if (!window.confirm(L('Дарсро нест кунед? Калимаҳои дарс ва пешравии донишҷӯён барои ин дарс нест мешаванд. Ин амал баргардонида намешавад.', 'Удалить урок? Слова урока и прогресс студентов по этому уроку будут удалены. Действие необратимо.'))) return true;
    el.disabled = true;
    try { await api('/api/admin/lessons/' + id, { method: 'DELETE' }); if (state.lessonEdit === id) { state.lessonEdit = null; state.lessonWordsFor = null; } toast(L('Дарс нест карда шуд.', 'Урок удалён.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-lesson-word-remove') { const id = Number(el.dataset.id); state.lessonWords = (state.lessonWords || []).filter((w) => Number(w.id) !== id); await render({ keepScroll: true }); return true; }
  if (action === 'admin-lesson-word-add') {
    const id = Number(el.dataset.id); state.lessonWords = state.lessonWords || [];
    if (!state.lessonWords.some((w) => Number(w.id) === id)) state.lessonWords.push({ id, hanzi: el.dataset.hanzi || '', pinyin: el.dataset.pinyin || '' });
    state.lessonWordResults = []; await render({ keepScroll: true }); return true;
  }
  if (action === 'admin-lesson-words-save') {
    const id = Number(el.dataset.id); el.disabled = true;
    try {
      await api('/api/admin/lessons/' + id + '/words', { method: 'PUT', body: { vocabularyIds: (state.lessonWords || []).map((w) => Number(w.id)) } });
      state.lessonEdit = null; state.lessonWordsFor = null; state.lessonWordResults = []; state.lessonWordSearch = '';
      toast(L('Калимаҳои дарс нигоҳ дошта шуданд.', 'Слова урока сохранены.'), 'success'); await render({ keepScroll: true });
    } catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-new-word') { state.newWordOpen = !state.newWordOpen; await render({ keepScroll: true }); return true; }
  if (action === 'admin-new-word-cancel') { state.newWordOpen = false; await render({ keepScroll: true }); return true; }
  if (action === 'admin-delete-word') {
    const id = Number(el.dataset.id);
    if (!window.confirm(L('Калимаро нест кунед? Ин калима аз луғат ва дарсҳо хориҷ мешавад.', 'Удалить слово? Оно будет удалено из словаря и уроков.'))) return true;
    el.disabled = true;
    try { await api('/api/admin/vocabulary/' + id, { method: 'DELETE' }); if (state.editWord === id) { state.editWord = null; state.editWordDraft = null; } toast(L('Калима нест карда шуд.', 'Слово удалено.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-lesson-toggle') {
    const id = Number(el.dataset.id); const body = { [el.dataset.field]: el.dataset.value === 'true' };
    el.disabled = true;
    try { await api('/api/admin/lessons/' + id + '/access', { method: 'PUT', body }); toast(L('Дастрасии дарс навсозӣ шуд.', 'Доступ к уроку обновлён.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-run-scheduler') {
    el.disabled = true;
    try { const res = await api('/api/admin/scheduler/run', { method: 'POST' }); const s = res.summary || {}; toast(`${L('Санҷиш иҷро шуд', 'Проверка выполнена')}: ${L('анҷомёфта', 'истекло')} ${s.expired || 0}, ${L('қарздор', 'просрочено')} ${s.pastDue || 0}, ${L('барқароршуда', 'восстановлено')} ${s.recovered || 0}, Paddle ${s.paddleSynced || 0}`, 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  return false;
}

/* ---------- event listeners ---------- */
async function onClick(e) {
  const el = e.target.closest('[data-action]'); if (!el || el.disabled) return;
  const action = el.dataset.action; e.preventDefault();
  try {
    if (await handleAdminAction(action, el)) return;
    if (action === 'lang') { await setLang(el.dataset.lang); return; }
    if (action === 'auth-tab') { state.authMode = el.dataset.mode === 'register' ? 'register' : 'login'; state.authError = ''; await render(); return; }
    if (action === 'logout') {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
      state.me = null; state.lesson = null; state.options = null; state.checkoutConsent = false; state.checkoutMethod = null; state.checkoutError = ''; state.checkoutBusy = false;
      state.vocab = { level: '', search: '', page: 1, limit: 10, rows: [], total: 0, pages: 1, loading: false, error: null };
      state.adminTab = 'overview'; state.adminData = null; state.editWord = null; state.editWordDraft = null; state.importResult = null; state.payoutResult = null;
      history.replaceState(null, '', location.pathname); state.authMode = 'login'; renderAuth(); toast(L('Шумо аз ҳисоб баромадед.', 'Вы вышли из аккаунта.')); return;
    }
    if (action === 'start-level') { state.lesson = null; navigate('#/learn/' + el.dataset.level); return; }
    if (action === 'resume-lesson' || action === 'open-lesson') { navigate('#/lesson/' + el.dataset.id); return; }
    if (action === 'go-learn') { state.lesson = null; navigate('#/learn/' + el.dataset.level); return; }
    if (action === 'speak') { speak(el.dataset.text); return; }
    if (action === 'select-option') { handleOptionSelect(el); return; }
    if (action === 'check-answer') { handleCheckAnswer(); return; }
    if (action === 'next-exercise') { await handleNextExercise(); return; }
    if (action === 'retry-lesson') { const s = state.lesson; if (s) { s.index = 0; s.answers = []; s.selected = null; s.text = ''; s.checked = null; s.result = null; s.submitting = false; paintView(lessonHTML()); window.scrollTo(0, 0); } return; }
    if (action === 'vocab-level') { state.vocab.level = el.dataset.level || ''; state.vocab.page = 1; await render(); return; }
    if (action === 'vocab-page') { state.vocab.page = Math.max(1, Math.min(state.vocab.pages, Number(el.dataset.page) || 1)); await render(); return; }
    if (action === 'checkout') { await doCheckout(); return; }
    if (action === 'cancel-sub') { await doCancel(); return; }
    if (action === 'update-pm') { await doUpdatePm(); return; }
    if (action === 'read-notifications') { await api('/api/notifications/read', { method: 'POST' }); await refreshMeQuiet(); await render({ keepScroll: true }); return; }
  } catch (error) {
    if (error.code === 'UNAUTHENTICATED') { state.me = null; renderAuth(); return; }
    toast(errMsg(error), 'error');
  }
}
async function onChange(e) {
  const el = e.target; if (!el || !el.dataset) return;
  const ch = el.dataset.change;
  if (el.dataset.file) {
    const file = el.files && el.files[0] ? el.files[0] : null;
    if (el.dataset.file === 'vocab') { state.importFile = file; const n = document.getElementById('vocab-file-name'); if (n) n.textContent = file ? file.name : L('Файл интихоб нашудааст', 'Файл не выбран'); }
    if (el.dataset.file === 'payout') { state.payoutFile = file; const n = document.getElementById('payout-file-name'); if (n) n.textContent = file ? file.name : L('Файл интихоб нашудааст', 'Файл не выбран'); }
    if (el.dataset.file === 'proof') { state.proofFile = file; const n = document.getElementById('proof-file-name'); if (n) n.textContent = file ? file.name : L('Скриншот интихоб нашудааст (JPG, PNG, WEBP, GIF)', 'Скриншот не выбран (JPG, PNG, WEBP, GIF)'); }
    return;
  }
  try {
    if (ch === 'admin-free-mode') { try { await api('/api/admin/settings/free-mode', { method: 'PUT', body: { enabled: el.checked } }); toast(el.checked ? L('Давраи ройгон фаъол шуд.', 'Свободный режим включён.') : L('Давраи ройгон хомӯш шуд.', 'Свободный режим выключен.'), 'success'); await refreshMeQuiet(); await render({ keepScroll: true }); } catch (error) { el.checked = !el.checked; throw error; } }
    else if (ch === 'checkout-method') { state.checkoutMethod = el.value; updateCheckoutButton(); }
    else if (ch === 'checkout-consent') { state.checkoutConsent = el.checked; updateCheckoutButton(); }
    else if (ch === 'payment-filter') { state.paymentFilter = el.value; await render(); }
    else if (ch === 'admin-request-filter') { state.adminRequestFilter = el.value; await render(); }
    else if (ch === 'admin-vocab-curriculum') { state.adminVocabFilter.curriculum = el.value === '2.0' ? '2.0' : '3.0'; state.adminVocabFilter.page = 1; state.editWord = null; await render(); }
    else if (ch === 'admin-vocab-level') { state.adminVocabFilter.level = el.value; state.adminVocabFilter.page = 1; state.editWord = null; await render(); }
    else if (ch === 'import-curriculum') { state.importCurriculum = el.value === '2.0' ? '2.0' : '3.0'; }
    else if (ch === 'import-level') { state.importLevel = Number(el.value) || 1; }
    else if (ch === 'admin-lessons-curriculum') { state.adminLessonFilter.curriculum = el.value === '2.0' ? '2.0' : '3.0'; await render(); }
    else if (ch === 'admin-lessons-level') { state.adminLessonFilter.level = el.value; await render(); }
  } catch (error) { toast(errMsg(error), 'error'); }
}
function onInput(e) {
  const el = e.target; if (!el || !el.dataset) return;
  if (el.id === 'type-input') {
    const s = state.lesson; if (!s) return; s.text = el.value;
    const btn = document.getElementById('check-btn'); if (btn) btn.disabled = !el.value.trim();
  } else if (el.dataset.editField) {
    if (!state.editWordDraft) state.editWordDraft = {}; state.editWordDraft[el.dataset.editField] = el.value;
  } else if (el.dataset.studentExpiry) {
    state.adminExpiryDraft[el.dataset.studentExpiry] = el.value;
  } else if (el.id === 'lesson-word-search') {
    state.lessonWordSearch = el.value;
  }
}
async function onSubmit(e) {
  const form = e.target; if (!form || !form.id) return;
  const id = form.id;
  if (id === 'login-form' || id === 'register-form') {
    e.preventDefault(); if (state.authBusy) return;
    const fd = new FormData(form); const email = String(fd.get('email') || '').trim(); const password = String(fd.get('password') || '');
    if (!email || !password) { state.authError = L('Почта ва рамзро ворид кунед.', 'Введите почту и пароль.'); renderAuth(); return; }
    state.authBusy = true; state.authError = '';
    const btn = form.querySelector('button[type=submit]'); if (btn) { btn.disabled = true; btn.textContent = L('Ладем…', 'Загрузка…'); }
    try {
      const data = id === 'login-form'
        ? await api('/api/auth/login', { method: 'POST', body: { email, password } })
        : await api('/api/auth/register', { method: 'POST', body: { email, password, name: String(fd.get('name') || ''), preferredLang: state.lang } });
      state.me = data; state.authBusy = false; state.authError = '';
      if (!localStorage.getItem('bao_lang')) { state.lang = data.user.preferredLang || 'tg'; localStorage.setItem('bao_lang', state.lang); }
      toast((id === 'login-form' ? L('Хуш омадед!', 'С возвращением!') : L('Ҳисоб сохта шуд.', 'Аккаунт создан.')) + ' 🎉', 'success');
      if (location.hash && location.hash !== '#/' && location.hash !== '#/login') await render(); else navigate('#/home');
    } catch (error) { state.authBusy = false; state.authError = errMsg(error); renderAuth(); }
    return;
  }
  try {
    if (id === 'profile-form') {
      e.preventDefault(); const fd = new FormData(form); const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        const data = await api('/api/me', { method: 'PATCH', body: { name: String(fd.get('name') || ''), preferredLang: String(fd.get('preferredLang') || state.lang) } });
        state.me = data; state.lang = data.user.preferredLang;
        localStorage.setItem('bao_lang', state.lang); toast(L('Профил нигоҳ дошта шуд.', 'Профиль сохранён.'), 'success'); await render({ keepScroll: true });
      } finally { if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'password-form') {
      e.preventDefault(); const fd = new FormData(form); const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        const data = await api('/api/me', { method: 'PATCH', body: { currentPassword: String(fd.get('currentPassword') || ''), newPassword: String(fd.get('newPassword') || '') } });
        state.me = data; toast(L('Рамз иваз карда шуд.', 'Пароль изменён.'), 'success'); await render({ keepScroll: true });
      } finally { if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'payment-proof-form') {
      e.preventDefault();
      if (!state.proofFile) { toast(L('Скриншотро интихоб кунед.', 'Выберите скриншот.'), 'error'); return; }
      if (state.proofFile.size > 5 * 1024 * 1024) { toast(L('Расм хеле калон аст (ҳадди аксар 5 МБ).', 'Изображение слишком большое (максимум 5 МБ).'), 'error'); return; }
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        const fd = new FormData(form);
        const screenshotBase64 = await fileToBase64(state.proofFile);
        await api('/api/payment-requests', { method: 'POST', body: { amount: String(fd.get('amount') || ''), paidAt: String(fd.get('paidAt') || ''), method: String(fd.get('method') || ''), note: String(fd.get('note') || ''), filename: state.proofFile.name, screenshotBase64 } });
        state.proofFile = null;
        toast(L('Исботи пардохт фиристода шуд. Соҳиб онро месанҷад.', 'Подтверждение отправлено. Владелец проверит его.'), 'success');
        await render({ keepScroll: true });
      } catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'admin-student-search-form') { e.preventDefault(); state.adminStudentSearch = String(document.getElementById('admin-student-search')?.value || '').trim(); state.adminStudentView = null; state.adminPremiumFor = null; await render(); return; }
    if (id === 'new-word-form') {
      e.preventDefault(); const fd = new FormData(form); const body = {};
      for (const key of ['curriculum', 'level', 'hanzi', 'pinyin', 'pinyin_numbered', 'ru', 'tg', 'en', 'pos', 'category', 'audio_url', 'example_zh', 'example_pinyin', 'example_ru', 'example_tg', 'example_en']) body[key] = String(fd.get(key) || '');
      body.level = Number(body.level) || 1;
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        await api('/api/admin/vocabulary', { method: 'POST', body });
        state.newWordOpen = false; state.adminVocabFilter.curriculum = body.curriculum; state.adminVocabFilter.level = String(body.level); state.adminVocabFilter.page = 1; state.editWord = null;
        toast(L('Калимаи нав сохта шуд.', 'Новое слово создано.'), 'success'); await render({ keepScroll: true });
      } catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'new-lesson-form') {
      e.preventDefault(); const fd = new FormData(form);
      const body = { curriculum: String(fd.get('curriculum') || '3.0'), level: Number(fd.get('level')) || 1, titleRu: String(fd.get('titleRu') || ''), titleTg: String(fd.get('titleTg') || ''), isPremium: fd.get('isPremium') === 'on', isPublished: fd.get('isPublished') === 'on' };
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        const res = await api('/api/admin/lessons', { method: 'POST', body });
        state.newLessonOpen = false; state.adminLessonFilter.curriculum = body.curriculum; state.adminLessonFilter.level = String(body.level);
        toast(`${L('Дарс сохта шуд', 'Урок создан')}: HSK ${body.level} · ${L('Дарси', 'Урок')} ${res.lesson.lessonNo}`, 'success'); await render({ keepScroll: true });
      } catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'edit-lesson-form') {
      e.preventDefault(); const lessonId = state.lessonEdit; if (!lessonId) return;
      const fd = new FormData(form);
      const body = { titleRu: String(fd.get('titleRu') || ''), titleTg: String(fd.get('titleTg') || ''), unitNo: Number(fd.get('unitNo')) || 1, lessonNo: Number(fd.get('lessonNo')) || 1, level: Number(fd.get('level')) || 1, isPremium: fd.get('isPremium') === 'on', isPublished: fd.get('isPublished') === 'on' };
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        await api('/api/admin/lessons/' + lessonId, { method: 'PUT', body });
        toast(L('Дарс навсозӣ шуд.', 'Урок обновлён.'), 'success'); await render({ keepScroll: true });
      } catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'lesson-word-search-form') {
      e.preventDefault(); const d = state.adminData?.lessonDetail; if (!d) return;
      const q = String(document.getElementById('lesson-word-search')?.value || '').trim();
      state.lessonWordSearch = q;
      if (!q) { state.lessonWordResults = []; await render({ keepScroll: true }); return; }
      const params = new URLSearchParams({ curriculum: d.curriculum, level: String(d.level), search: q, limit: '8' });
      const res = await api('/api/admin/vocabulary?' + params.toString());
      state.lessonWordResults = res.words || []; await render({ keepScroll: true }); return;
    }
    if (id === 'vocab-search-form') { e.preventDefault(); state.vocab.search = String(document.getElementById('vocab-search')?.value || '').trim(); state.vocab.page = 1; await render(); return; }
    if (id === 'admin-vocab-search-form') { e.preventDefault(); state.adminVocabFilter.search = String(document.getElementById('admin-vocab-search')?.value || '').trim(); state.adminVocabFilter.page = 1; state.editWord = null; await render(); return; }
  } catch (error) { if (error.code === 'UNAUTHENTICATED') { state.me = null; renderAuth(); return; } toast(errMsg(error), 'error'); }
}
async function onKeydown(e) {
  if (e.key !== 'Enter') return;
  const r = routeParts(); if (r.name !== 'lesson' || !state.lesson || state.lesson.result) return;
  if (e.target.closest('button, a, select, textarea')) return;
  if (e.target.id === 'type-input') { e.preventDefault(); if (!state.lesson.checked) handleCheckAnswer(); else await handleNextExercise(); return; }
  if (state.lesson.checked) { e.preventDefault(); await handleNextExercise(); }
}
function bindGlobal() {
  document.addEventListener('click', onClick);
  document.addEventListener('pointerdown', (e) => {
    const frame = e.target && e.target.closest ? e.target.closest('.mascot-frame') : null;
    if (frame) playMascotReaction(frame, 'mascot-poke');
  });
  document.addEventListener('change', onChange);
  document.addEventListener('input', onInput);
  document.addEventListener('submit', onSubmit);
  document.addEventListener('keydown', onKeydown);
  window.addEventListener('hashchange', () => { render().catch((error) => console.error(error)); });
}

/* ---------- init ---------- */
async function init() {
  bindGlobal();
  preloadMascots();
  try { state.me = await api('/api/me'); } catch { state.me = null; }
  let afterCheckout = false;
  if (state.me) {
    if (!localStorage.getItem('bao_lang')) { state.lang = state.me.user.preferredLang || 'tg'; localStorage.setItem('bao_lang', state.lang); }
    const params = new URLSearchParams(location.search);
    if (params.get('checkout') === 'return') { history.replaceState(null, '', '/#/premium'); afterCheckout = true; }
  }
  await render();
  if (afterCheckout) {
    toast(L('Статус пардохт аз провайдер тафтиш мешавад…', 'Проверяем статус оплаты у провайдера…'));
    setTimeout(async () => {
      if (routeParts().name === 'premium') {
        await render({ keepScroll: true });
        if (state.me?.premium) toast(L('Оплата тасдиқ шуд — Premium фаъол аст!', 'Оплата подтверждена — Premium активен!'), 'success');
      }
    }, 4000);
  }
}
init();
