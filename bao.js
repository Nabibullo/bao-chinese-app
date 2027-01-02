/* BAO CHINESE — front-end application */
const app = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

const state = {
  me: null, guest: false, guestDone: (() => { try { const v = JSON.parse(localStorage.getItem('bao_guest_done') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } })(), lang: localStorage.getItem('bao_lang') || 'tg',
  authMode: 'login', authError: '', authBusy: false, loginEmail: '', reset: null,
  lesson: null, curriculum: null,
  vocab: { level: '', search: '', page: 1, limit: 10, rows: [], total: 0, pages: 1, loading: false, error: null },
  flashcards: { words: [], loaded: false, loading: false, error: '', level: '', lesson: '', lessonWordIds: {}, lessonOptions: [], index: 0, flipped: false, mode: 'all', hard: [], schedule: {}, reviewed: 0, known: 0, showPinyin: true },
  options: null, checkoutMethod: null, checkoutConsent: false, checkoutBusy: false, checkoutError: '',
  adminTab: 'overview', adminData: null, adminLoading: false, adminMsg: null,
  adminVocabFilter: { curriculum: '3.0', level: '', search: '', page: 1 },
  adminLessonFilter: { curriculum: '3.0', level: '1' },
  editWord: null, editWordDraft: null, importFile: null, importCurriculum: '3.0', importLevel: 1, importResult: null,
  payoutFile: null, payoutResult: null, providerBusy: false,
  adminStudentSearch: '', adminStudentFilter: 'all', adminStudentView: null, adminPremiumFor: null, adminExpiryDraft: {},
  adminSub: { lessons: 'lessons', payments: 'history', settings: 'providers' }, adminGrantStatus: '',
  adminLevelsCurriculum: '3.0', adminAnalyticsCurriculum: '3.0', admin2fa: { setup: null, backupCodes: null, disableOpen: false },
  twoFactor: null,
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
  return `<div class="mascot-frame mascot-float ${cls}"${key ? ` data-mascot-key="${key}"` : ''} data-mascot-state="${st}"><div class="mascot-inner"><img class="bao-mascot is-active" src="${MASCOT[st]}" alt="BAO" draggable="false" decoding="async"><img class="bao-mascot" alt="" aria-hidden="true" draggable="false" decoding="async"><video class="bao-mascot-video" muted playsinline loop preload="none" aria-hidden="true" poster="${MASCOT[st]}"></video></div></div>`;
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
const MASCOT_VIDEO = {
  welcome: '/assets/mascot/bao-welcome.mp4',
  happy: '/assets/mascot/bao-happy.mp4',
  celebrate: '/assets/mascot/bao-celebrate.mp4',
  reading: '/assets/mascot/bao-idle.mp4',
  encourage: '/assets/mascot/bao-encourage.mp4',
};
/* Videos are optional enhancements: WebP remains the reliable fallback. */
function syncMascotVideo(frame, name) {
  const video = frame.querySelector('.bao-mascot-video');
  if (!video) return;
  const src = MASCOT_VIDEO[name];
  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (!src || reduceMotion) {
    video.pause();
    video.classList.remove('is-playing');
    return;
  }
  if (video.dataset.src !== src) {
    video.pause();
    video.classList.remove('is-playing');
    video.dataset.src = src;
    video.poster = MASCOT[name] || MASCOT.welcome;
    video.src = src;
    video.load();
  }
  const play = () => {
    const result = video.play();
    if (result && result.then) result.then(() => video.classList.add('is-playing')).catch(() => video.classList.remove('is-playing'));
  };
  if (video.readyState >= 2) play();
  else video.addEventListener('canplay', play, { once: true });
  video.addEventListener('error', () => video.classList.remove('is-playing'), { once: true });
}
function syncMascotFrame(frame, state, reaction, initial = false) {
  const inner = frame.querySelector('.mascot-inner'); if (!inner) return;
  const st = MASCOT[state] ? state : 'welcome';
  const prev = frame.dataset.mascotState || '';
  frame.dataset.mascotState = st;
  if (prev && prev !== st) crossFadeMascot(frame, st);
  syncMascotVideo(frame, st);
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
    INVALID_RESET_TOKEN: L('Ин пайванд нодуруст, истифодашуда ё кӯҳна шудааст. Пайванди нав дархост кунед.', 'Ссылка недействительна, уже использована или устарела. Запросите новую.'),
    INVALID_RECOVERY_CODE: L('Рамзи барқарорсозӣ нодуруст аст ё аллакай истифода шудааст.', 'Код восстановления неверный или уже использован.'),
    EMAIL_NOT_CONFIGURED: L('Фиристодани нома ҳоло танзим нашудааст. Ба маъмури сайт муроҷиат кунед.', 'Отправка писем пока не настроена. Обратитесь к администратору сайта.'),
    PASSWORD_TOO_LONG: L('Рамз хеле дароз аст (ҳадди аксар 200 аломат).', 'Пароль слишком длинный (максимум 200 символов).'),
    ACCOUNT_BLOCKED: L('Ин ҳисоб аз ҷониби соҳиб баста шудааст.', 'Этот аккаунт заблокирован владельцем.'),
    INVALID_2FA_CODE: L('Рамзи 2FA нодуруст аст. Рамзи 6-рақама ё рамзи эҳтиётиро ворид кунед.', 'Неверный код 2FA. Введите 6-значный код или резервный код.'),
    CHALLENGE_EXPIRED: L('Вақти тасдиқи 2FA тамом шуд. Аз нав ворид шавед.', 'Время подтверждения 2FA истекло. Войдите заново.'),
    CHALLENGE_LOCKED: L('Хеле зиёд кӯшишҳо. Аз нав ворид шавед.', 'Слишком много попыток. Войдите заново.'),
    STUDENT_NOT_FOUND: L('Донишҷӯ бо ин email ёфт нашуд.', 'Студент с таким email не найден.'),
    GRANT_NOT_FOUND: L('Гранти Premium ёфт нашуд.', 'Ручной Premium не найден.'),
    GRANT_NOT_ACTIVE: L('Гранти Premium фаъол нест.', 'Ручной Premium не активен.'),
    GRANT_NOT_PAUSED: L('Гранти Premium боздошт нашудааст.', 'Ручной Premium не приостановлен.'),
    NO_ACTIVE_GRANT: L('Донишҷӯ гранти дастии Premium надорад.', 'У студента нет активного ручного Premium.'),
    INVALID_PLAN: L('Танҳо нақшаи Premium дастрас аст.', 'Доступен только план Premium.'),
    INVALID_STATUS: L('Ҳолати нодурусти ҳисоб.', 'Некорректный статус аккаунта.'),
    INVALID_EMAIL: L('Почтаи электрониро ворид кунед.', 'Введите email.'),
    ALREADY_ENABLED: L('2FA аллакай фаъол аст.', '2FA уже включена.'),
    NO_PENDING_SETUP: L('Аввал танзими 2FA-ро оғоз кунед.', 'Сначала начните настройку 2FA.'),
    NOT_ENABLED: L('2FA ҳоло фаъол нест.', '2FA сейчас не включена.'),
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
  if (code === 'RATE_LIMITED') { const wait = Number(error?.data?.retryAfter); return wait > 0 ? L(`Хеле зиёд кӯшишҳо. Такрор кунед баъд аз ${wait} сония.`, `Слишком много запросов. Повторите через ${wait} с.`) : map.RATE_LIMITED; }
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
const VOICE_SETTINGS_KEY = 'bao_voice_settings';
function getVoiceSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(VOICE_SETTINGS_KEY) || '{}');
    return {
      voiceId: typeof saved.voiceId === 'string' ? saved.voiceId : '',
      rate: Math.min(1.2, Math.max(0.6, Number(saved.rate) || 0.82)),
      pitch: Math.min(1.4, Math.max(0.7, Number(saved.pitch) || 1)),
    };
  } catch { return { voiceId: '', rate: 0.82, pitch: 1 }; }
}
function saveVoiceSettings(patch) {
  const next = { ...getVoiceSettings(), ...patch };
  localStorage.setItem(VOICE_SETTINGS_KEY, JSON.stringify(next));
  return next;
}
function voiceKey(voice) { return [voice.voiceURI || '', voice.lang || '', voice.name || ''].join('|'); }
const VOICE_STYLES = {
  natural: { rate: 0.9, pitch: 1 },
  teacher: { rate: 0.7, pitch: 1 },
  bright: { rate: 1.0, pitch: 1.2 },
  calm: { rate: 0.8, pitch: 0.85 },
};
function voiceStyleId(settings = getVoiceSettings()) {
  return Object.keys(VOICE_STYLES).find((id) => Math.abs(settings.rate - VOICE_STYLES[id].rate) < 0.015 && Math.abs(settings.pitch - VOICE_STYLES[id].pitch) < 0.015) || 'custom';
}
function chineseVoices() {
  if (!('speechSynthesis' in window)) return [];
  const normalize = (value) => String(value || '').replace(/_/g, '-').toLowerCase();
  return window.speechSynthesis.getVoices().filter((voice) => {
    const lang = normalize(voice.lang);
    const name = String(voice.name || '');
    return /^(zh|cmn|yue)(-|$)/i.test(lang)
      || /Chinese|Mandarin|普通话|粤语|中文/i.test(name);
  });
}
function bestChineseVoice(voices) {
  const settings = getVoiceSettings();
  const selected = voices.find((voice) => voiceKey(voice) === settings.voiceId);
  if (selected) return selected;
  return [...voices].sort((a, b) => {
    const score = (v) => (/^zh-CN$/i.test(v.lang) ? 8 : /^zh-Hans/i.test(v.lang) ? 6 : /^zh/i.test(v.lang) ? 3 : 0)
      + (/Mandarin|普通话|Chinese/i.test(v.name) ? 2 : 0) + (v.default ? 1 : 0);
    return score(b) - score(a);
  })[0] || null;
}
function refreshVoiceControls() {
  const select = document.getElementById('bao-voice-select');
  const note = document.getElementById('bao-voice-note');
  if (!select) return;
  const saved = getVoiceSettings();
  const current = select.value;
  if (azureSpeechReady && azureVoices.length) {
    select.innerHTML = '<option value="">Автоматически · Bao Neural</option>' + azureVoices.map((voice) =>
      `<option value="azure:${esc(voice.id)}">${esc(voice.name)} · ${esc(voice.locale)} · ${esc(voice.gender)}</option>`
    ).join('');
    const valid = azureVoices.some((voice) => `azure:${voice.id}` === saved.voiceId);
    select.value = valid ? saved.voiceId : (azureVoices.some((voice) => `azure:${voice.id}` === current) ? current : '');
    if (note) note.textContent = L(`Microsoft Azure: ${azureVoices.length} овози чинӣ дастрас.`, `Microsoft Azure: доступно китайских голосов — ${azureVoices.length}.`);
    return;
  }
  const voices = chineseVoices();
  select.innerHTML = '<option value="">Автоматически · лучший доступный Mandarin</option>' + voices.map((voice) => {
    const key = voiceKey(voice);
    const label = `${voice.name} (${voice.lang})${voice.localService ? ' · offline' : ''}`;
    return `<option value="${esc(key)}">${esc(label)}</option>`;
  }).join('');
  select.value = voices.some((voice) => voiceKey(voice) === saved.voiceId) ? saved.voiceId : (voices.some((voice) => voiceKey(voice) === current) ? current : '');
  if (note) note.textContent = voices.length
    ? L(`Дастрас: ${voices.length} овози чинӣ дар ин дастгоҳ.`, `Доступно китайских голосов на устройстве: ${voices.length}.`)
    : L('Microsoft Azure ҳоло танзим нашудааст, браузер низ рӯйхати овозҳои чиниро надод.', 'Microsoft Azure пока не настроен, а браузер не предоставил список китайских голосов.');
}
async function loadAzureVoices() {
  try {
    const response = await fetch('/api/tts/voices', { credentials: 'same-origin' });
    if (!response.ok) throw new Error('TTS_NOT_READY');
    const data = await response.json();
    azureVoices = Array.isArray(data.voices) ? data.voices : [];
    azureSpeechReady = Boolean(data.enabled && azureVoices.length);
  } catch {
    azureVoices = [];
    azureSpeechReady = false;
  }
  refreshVoiceControls();
}
function refreshVoiceControlsWhenReady() {
  refreshVoiceControls();
  if (!('speechSynthesis' in window)) return;
  [250, 700, 1400, 2600].forEach((delay) => setTimeout(() => {
    if (document.getElementById('bao-voice-select')) {
      window.speechSynthesis.getVoices();
      refreshVoiceControls();
    }
  }, delay));
}
let baoAudio = null;
let azureVoices = [];
let azureSpeechReady = false;
let baoVoiceBusy = false;
let baoVoiceNoticeShown = false;
let baoVoiceLastTap = 0;

function voiceNotice(message) {
  if (baoVoiceNoticeShown) return;
  baoVoiceNoticeShown = true;
  toast(message);
}
function stopVoicePlayback() {
  if (baoAudio) {
    baoAudio.pause();
    baoAudio.currentTime = 0;
    baoAudio = null;
  }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  baoVoiceBusy = false;
  document.querySelectorAll('.speak-btn').forEach((button) => { button.disabled = false; button.classList.remove('is-speaking'); });
}
function waitForChineseVoices(timeout = 1200) {
  const current = chineseVoices();
  if (current.length || !('speechSynthesis' in window)) return Promise.resolve(current);
  return new Promise((resolve) => {
    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      window.speechSynthesis.removeEventListener?.('voiceschanged', changed);
      resolve(chineseVoices());
    };
    const changed = () => { if (chineseVoices().length) done(); };
    const timer = setTimeout(done, timeout);
    window.speechSynthesis.addEventListener?.('voiceschanged', changed);
    // Some WebViews populate voices only after another getVoices() call.
    window.speechSynthesis.getVoices();
  });
}
async function playVoice(text, audioUrl = '', button = null, rate = null) {
  if (!text && !audioUrl) return false;
  const now = Date.now();
  if (baoVoiceBusy || now - baoVoiceLastTap < 350) return false;
  baoVoiceLastTap = now;
  baoVoiceBusy = true;
  if (button) { button.disabled = true; button.classList.add('is-speaking'); }
  try {
    if (audioUrl) {
      try {
        const audio = new Audio(audioUrl);
        audio.preload = 'auto';
        baoAudio = audio;
        await new Promise((resolve, reject) => {
          audio.addEventListener('ended', resolve, { once: true });
          audio.addEventListener('error', () => reject(new Error('AUDIO_LOAD_FAILED')), { once: true });
          const result = audio.play();
          if (result && typeof result.catch === 'function') result.catch(reject);
        });
        return true;
      } catch {
        if (baoAudio) { baoAudio.pause(); baoAudio = null; }
        // If a supplied recording fails, try the device's Mandarin speech engine.
      }
    }
    if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      voiceNotice(L(
        'Дар Instagram овоз дастрас нест. Менюи ⋮-ро кушоед ва «Open in browser» ё «Открыть в Chrome»-ро интихоб кунед.',
        'В Instagram озвучивание недоступно. Нажмите ⋮ и выберите «Открыть в браузере» или «Открыть в Chrome».'
      ));
      return false;
    }
    const settings = getVoiceSettings();
    if (azureSpeechReady) {
      try {
        const requested = settings.voiceId.startsWith('azure:') ? settings.voiceId.slice(6) : '';
        const selected = azureVoices.find((voice) => voice.id === requested)
          || azureVoices.find((voice) => voice.id === 'zh-CN-XiaoxiaoNeural')
          || azureVoices[0];
        if (selected) {
          const response = await fetch('/api/tts/synthesize', {
            method: 'POST', credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ text, voice: selected.id, rate: Number(rate) || settings.rate, pitch: settings.pitch }),
          });
          if (!response.ok) throw new Error('AZURE_TTS_FAILED');
          const blob = await response.blob();
          const objectUrl = URL.createObjectURL(blob);
          const audio = new Audio(objectUrl);
          baoAudio = audio;
          try {
            await new Promise((resolve, reject) => {
              audio.addEventListener('ended', resolve, { once: true });
              audio.addEventListener('error', () => reject(new Error('AUDIO_PLAY_FAILED')), { once: true });
              const result = audio.play();
              if (result && typeof result.catch === 'function') result.catch(reject);
            });
            return true;
          } finally {
            URL.revokeObjectURL(objectUrl);
            baoAudio = null;
          }
        }
      } catch (error) {
        if (error?.message === 'AZURE_TTS_FAILED') throw error;
        // Network or provider unavailable: continue with the device voice as a fallback.
      }
    }
    const voices = await waitForChineseVoices();
    const voice = bestChineseVoice(voices);
    await new Promise((resolve, reject) => {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = voice?.lang || 'zh-CN';
      u.rate = Math.min(1.2, Math.max(0.6, Number(rate) || settings.rate));
      u.pitch = settings.pitch;
      if (voice) u.voice = voice;
      u.onend = resolve;
      u.onerror = (event) => reject(new Error(event?.error || 'SPEECH_FAILED'));
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    });
    return true;
  } catch {
    voiceNotice(L(
      'Овоз пахш нашуд. Саҳифаро дар Chrome ё Safari кушоед ва бори дигар санҷед.',
      'Не удалось воспроизвести звук. Откройте сайт в Chrome или Safari и попробуйте ещё раз.'
    ));
    return false;
  } finally {
    baoAudio = null;
    baoVoiceBusy = false;
    if (button) { button.disabled = false; button.classList.remove('is-speaking'); }
  }
}
function speak(text, rate = null) {
  return playVoice(text, '', null, rate);
}
function statusLabel(status) {
  const m = {
    free: L('Ройгон', 'Бесплатно'), pending: L('Дар интизорӣ', 'Ожидает'), active: L('Фаъол', 'Активна'), trialing: L('Озмоишӣ', 'Пробный период'),
    past_due: L('Қарздор', 'Просрочена'), canceled: L('Бекоршуда', 'Отменена'), expired: L('Анҷомёфта', 'Истекла'), refunded: L('Баргардонидашуда', 'Возврат'),
    paused: L('Боздоштшуда', 'Приостановлена'), revoked: L('Бекоршуда (соҳиб)', 'Отозвана (владелец)'), blocked: L('Баста', 'Заблокирован'),
  };
  return m[status] || status;
}
function statusClass(status) {
  return { free: '', pending: 'amber', active: 'green', trialing: 'blue', past_due: 'red', canceled: 'amber', expired: '', refunded: 'blue', paused: 'amber', revoked: 'red', blocked: 'red' }[status] ?? '';
}
function statusBadge(status) { return `<span class="badge ${statusClass(status)}">${esc(statusLabel(status))}</span>`; }
function paymentMethodName(m) { return typeof m.name === 'string' ? m.name : (m.name?.[state.lang] || m.name?.ru || m.id); }
function methodIcon(id) { return { visa: 'VISA', mastercard: 'MC', korti_milli: 'КМ', alipay: '支付宝', wechat_pay: '微信', amex: 'AMEX' }[id] || 'PAY'; }

/* ---------- auth ---------- */
function pwStrength(pw) {
  const p = String(pw || '');
  if (!p) return { score: 0, cls: '', label: L('Ҳадди ақал 8 аломат', 'Минимум 8 символов') };
  let points = 0;
  if (p.length >= 8) points += 1;
  if (p.length >= 12) points += 1;
  if (/[a-z]/.test(p) && /[A-Z]/.test(p)) points += 1;
  if (/\d/.test(p)) points += 1;
  if (/[^A-Za-z0-9]/.test(p)) points += 1;
  if (p.length < 8) return { score: 1, cls: 'weak', label: L('Хеле заиф — ҳадди ақал 8 аломат', 'Слишком слабый — минимум 8 символов') };
  if (points <= 1) return { score: 1, cls: 'weak', label: L('Заиф', 'Слабый') };
  if (points === 2) return { score: 2, cls: 'fair', label: L('Миёна', 'Средний') };
  if (points === 3) return { score: 3, cls: 'good', label: L('Хуб', 'Хороший') };
  return { score: 4, cls: 'strong', label: L('Қавӣ', 'Надёжный') };
}
function pwStrengthHTML(pw) {
  const s = pwStrength(pw);
  return `<div class="pw-strength ${s.cls}" data-pw-strength><div class="pw-bars">${[1, 2, 3, 4].map((n) => `<i class="${n <= s.score ? 'on' : ''}"></i>`).join('')}</div><span class="pw-label">${esc(s.label)}</span></div>`;
}
function pwField(id, name, autocomplete) {
  return `<div class="pw-field"><input class="input" id="${id}" name="${name}" type="password" autocomplete="${autocomplete}" ${autocomplete === 'new-password' ? 'minlength="8"' : ''} maxlength="200" placeholder="••••••••" required><button type="button" class="pw-toggle" data-action="pw-toggle" data-target="${id}" aria-pressed="false" aria-label="${L('Нишон додани рамз', 'Показать пароль')}">👁</button></div>`;
}
function resetStepMeta() {
  const step = state.reset ? state.reset.step : 1;
  const meta = {
    1: { title: L('Барқарорсозии рамз', 'Восстановление пароля'), sub: L('Почтаи худро ворид кунед — мо пайванди ивази рамзро мефиристем.', 'Введите email, указанный при регистрации, — мы отправим ссылку для смены пароля.') },
    2: { title: L('Почтаро санҷед', 'Проверьте почту'), sub: L('Пайванд 30 дақиқа амал мекунад.', 'Ссылка действует 30 минут.') },
    3: { title: L('Рамзи нав', 'Новый пароль'), sub: L('Рамзи нави боэътимод созед ва такрор кунед.', 'Создайте надёжный новый пароль и подтвердите его.') },
    4: { title: L('Рамз иваз шуд!', 'Пароль изменён!'), sub: L('Ҳоло бо рамзи нав ба ҳисоб дароед.', 'Теперь войдите в аккаунт с новым паролем.') },
  };
  return meta[step] || meta[1];
}
function resetBodyHTML() {
  const r = state.reset; const disabled = state.authBusy ? 'disabled' : '';
  const backBtn = `<button type="button" class="btn btn-ghost btn-block" data-action="reset-back-login">← ${L('Бозгашт ба даромад', 'Назад ко входу')}</button>`;
  if (r.step === 1) {
    return `<form id="reset-email-form" class="stack" novalidate>
      <div class="field"><label for="reset-email">${L('Почтаи электронӣ', 'Email')}</label><input class="input" id="reset-email" name="email" type="email" autocomplete="email" placeholder="name@example.com" value="${esc(r.email || '')}" required></div>
      <button class="btn btn-primary btn-lg btn-block" type="submit" ${disabled}>${state.authBusy ? `<span class="btn-spin"></span>${L('Фиристода истодаем…', 'Отправляем…')}` : L('Фиристодани пайванд', 'Отправить ссылку')}</button>
      ${backBtn}
    </form>`;
  }
  if (r.step === 2) {
    return `<div class="stack">
      <div class="notice blue" role="status"><span>✉️</span><div>${L('Агар ин почта сабт шуда бошад, мо пайванд фиристодем. Папкаи Spam-ро низ тафтиш кунед.', 'Если этот email зарегистрирован, мы отправили ссылку. Проверьте также папку «Спам».')}</div></div>
      <div class="reset-email-chip">${esc(r.email)}</div>
      <button type="button" class="btn btn-ghost btn-block" data-action="reset-change-email">${L('Аз нав фиристодан ё иваз кардани почта', 'Отправить ещё раз или изменить email')}</button>
      ${backBtn}
    </div>`;
  }
  if (r.step === 3) {
    return `<form id="reset-password-form" class="stack" novalidate>
      ${r.owner ? `<div class="field"><label for="reset-recovery-code">${L('Рамзи барқарорсозӣ', 'Код восстановления')}</label>${pwField('reset-recovery-code', 'recoveryCode', 'off')}</div>` : ''}
      <div class="field"><label for="reset-new-password">${L('Рамзи нав', 'Новый пароль')}</label>${pwField('reset-new-password', 'password', 'new-password')}${pwStrengthHTML('')}</div>
      <div class="field"><label for="reset-confirm-password">${L('Тасдиқи рамз', 'Повторите пароль')}</label>${pwField('reset-confirm-password', 'confirmPassword', 'new-password')}</div>
      <button class="btn btn-primary btn-lg btn-block" type="submit" ${disabled}>${state.authBusy ? `<span class="btn-spin"></span>${L('Нигоҳ медорем…', 'Сохраняем…')}` : L('Нигоҳ доштани рамзи нав', 'Сохранить новый пароль')}</button>
      ${r.owner ? backBtn : `<button type="button" class="btn btn-ghost btn-block" data-action="reset-change-email">${L('Дархости пайванди нав', 'Запросить новую ссылку')}</button>${backBtn}`}
    </form>`;
  }
  return `<div class="reset-success">
      <div class="reset-success-icon" aria-hidden="true">✓</div>
      <div class="notice green" role="status"><span>🔐</span><div>${L('Рамзи нав нигоҳ дошта шуд. Ҳама сессияҳои қаблӣ бекор шуданд.', 'Новый пароль сохранён. Все предыдущие сессии завершены.')}</div></div>
    </div>
    <button class="btn btn-primary btn-lg btn-block" type="button" data-action="reset-to-login">${L('Даромад', 'Войти')}</button>`;
}
function authHTML() {
  const isLogin = state.authMode === 'login';
  const reset = state.reset;
  const meta = resetStepMeta();
  const heading = reset ? meta.title : state.twoFactor ? L('Тасдиқи 2FA', 'Подтверждение 2FA') : isLogin ? L('Хуш омадед!', 'С возвращением!') : L('Ҳисоб созед', 'Создайте аккаунт');
  const subtitle = reset ? meta.sub : state.twoFactor ? L('Рамзи 6-рақама аз барномаи аутентификатсия ё рамзи эҳтиётиро ворид кунед.', 'Введите 6-значный код из приложения-аутентификатора или резервный код.') : isLogin ? L('Ба ҳисоби худ дароед ва омӯзишро идома диҳед.', 'Войдите в аккаунт и продолжите обучение.') : L('Бақайдгирӣ ройгон аст: ҳама зинаҳои HSK 1–6 ҳоло кушодаанд.', 'Регистрация бесплатна: все уровни HSK 1–6 сейчас открыты.');
  const authBody = reset
    ? resetBodyHTML()
    : `${!state.twoFactor ? '<div class="google-auth-wrap"><div id="google-signin-button"></div></div>' : ''}
        ${state.twoFactor ? `<form id="twofa-form" class="stack" novalidate>
          <div class="field"><label for="twofa-code">${L('Рамзи 2FA', 'Код 2FA')}</label><input class="input" id="twofa-code" name="code" type="text" inputmode="text" autocomplete="one-time-code" maxlength="12" placeholder="123456" required></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" ${state.authBusy ? 'disabled' : ''}>${state.authBusy ? L('Санҷем…', 'Проверяем…') : L('Тасдиқ кардан', 'Подтвердить')}</button>
          <button class="btn btn-ghost btn-block" type="button" data-action="twofa-cancel">${L('Бекор кардан', 'Отмена')}</button>
        </form>` : ''}
        <form id="login-form" class="stack ${isLogin && !state.twoFactor ? '' : 'hidden'}" novalidate>
          <div class="field"><label for="login-email">${L('Почтаи электронӣ', 'Email')}</label><input class="input" id="login-email" name="email" type="email" autocomplete="email" placeholder="name@example.com" value="${esc(state.loginEmail || '')}" required></div>
          <div class="field"><label for="login-password">${L('Рамз', 'Пароль')}</label>${pwField('login-password', 'password', 'current-password')}</div>
          <div style="text-align:right;margin-top:-4px"><button type="button" class="auth-link" data-action="forgot-open">${L('Рамзро фаромӯш кардед?', 'Забыли пароль?')}</button></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" ${state.authBusy ? 'disabled' : ''}>${state.authBusy ? L('Ладем…', 'Входим…') : L('Даромад', 'Войти')}</button>
        </form>
        <form id="register-form" class="stack ${!isLogin && !state.twoFactor ? '' : 'hidden'}" novalidate>
          <div class="field"><label for="reg-name">${L('Ном', 'Имя')}</label><input class="input" id="reg-name" name="name" type="text" autocomplete="name" maxlength="60" placeholder="${L('Масалан: Меҳрӯз', 'Например: Мехруз')}"></div>
          <div class="field"><label for="reg-email">${L('Почтаи электронӣ', 'Email')}</label><input class="input" id="reg-email" name="email" type="email" autocomplete="email" placeholder="name@example.com" required></div>
          <div class="field"><label for="reg-password">${L('Рамз (ҳадди ақал 8 аломат)', 'Пароль (минимум 8 символов)')}</label>${pwField('reg-password', 'password', 'new-password')}${pwStrengthHTML('')}</div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" ${state.authBusy ? 'disabled' : ''}>${state.authBusy ? L('Сохта истодаем…', 'Создаём…') : L('Сохтани ҳисоб', 'Создать аккаунт')}</button>
        </form>
        <button type="button" class="btn btn-ghost btn-lg btn-block" data-action="guest-start" style="margin-top:12px">${L('Идома ҳамчун меҳмон', 'Продолжить как гость')} →</button>
        <div class="tiny muted center mt-2">${L('Се дарси HSK 1 бе бақайдгирӣ', 'Три урока HSK 1 без регистрации')}</div>
        <div class="notice auth-note"><span>🔐</span><div>${L('Рамз бо scrypt ҳаш карда мешавад. Сессия дар cookie-и HttpOnly нигоҳ дошта мешавад.', 'Пароль хешируется scrypt. Сессия хранится в HttpOnly-cookie.')}</div></div>`;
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
        <h2>${heading}</h2>
        <p class="soft">${subtitle}</p>
        ${reset ? '' : `<div class="auth-tabs ${state.twoFactor ? 'hidden' : ''}" role="tablist">
          <button class="auth-tab ${isLogin ? 'active' : ''}" data-action="auth-tab" data-mode="login">${L('Даромад', 'Вход')}</button>
          <button class="auth-tab ${!isLogin ? 'active' : ''}" data-action="auth-tab" data-mode="register">${L('Бақайдгирӣ', 'Регистрация')}</button>
        </div>`}
        ${state.authError ? `<div class="notice red mb-2" role="alert"><span>⚠️</span><div>${esc(state.authError)}</div></div>` : ''}
        ${authBody}
      </div>
    </section>
  </div>`;
}
let googleAuthConfigPromise = null;
let googleIdentityScriptPromise = null;
function loadGoogleIdentityServices() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleIdentityScriptPromise) return googleIdentityScriptPromise;
  googleIdentityScriptPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => window.google?.accounts?.id
      ? resolve()
      : reject(new Error('Google Identity Services loaded without accounts.id'));
    script.onerror = () => reject(new Error('Google Identity Services could not be loaded'));
    document.head.appendChild(script);
    window.setTimeout(() => {
      if (!window.google?.accounts?.id) reject(new Error('Google Identity Services load timed out'));
    }, 15000);
  }).catch((error) => {
    googleIdentityScriptPromise = null;
    throw error;
  });
  return googleIdentityScriptPromise;
}
async function setupGoogleSignIn() {
  const mount = document.getElementById('google-signin-button');
  if (!mount || state.reset || state.twoFactor) return;
  mount.textContent = L('Google боргирӣ шуда истодааст…', 'Загружаем Google…');
  try {
    await loadGoogleIdentityServices();
    if (!document.getElementById('google-signin-button')) return;
    googleAuthConfigPromise ||= api('/api/auth/google/config');
    const config = await googleAuthConfigPromise;
    if (!config.enabled || !config.clientId) { mount.closest('.google-auth-wrap')?.remove(); return; }
    if (!document.getElementById('google-signin-button')) return;
    window.google.accounts.id.initialize({
      client_id: config.clientId,
      callback: async (response) => {
        if (!response?.credential || state.authBusy) return;
        state.authBusy = true; state.authError = '';
        const target = document.getElementById('google-signin-button');
        if (target) target.textContent = L('Санҷиши Google…', 'Проверяем Google…');
        try {
          const data = await api('/api/auth/google', { method: 'POST', body: { credential: response.credential, preferredLang: state.lang } });
          if (data?.twoFactorRequired) {
            state.twoFactor = { token: data.challengeToken }; state.authBusy = false; renderAuth(); return;
          }
          state.me = data; state.authBusy = false; state.authError = ''; state.reset = null; state.loginEmail = '';
          if (!localStorage.getItem('bao_lang')) { state.lang = data.user.preferredLang || 'tg'; localStorage.setItem('bao_lang', state.lang); }
          toast(L('Воридшавӣ бо Google муваффақ шуд!', 'Вход через Google выполнен!') + ' 🎉', 'success');
          if (location.hash && location.hash !== '#/' && location.hash !== '#/login') await render(); else navigate('#/home');
        } catch (error) {
          state.authBusy = false;
          state.authError = error.code === 'GOOGLE_LOGIN_NOT_CONFIGURED'
            ? L('Воридшавӣ бо Google ҳоло танзим нашудааст.', 'Вход через Google ещё не настроен.')
            : errMsg(error);
          renderAuth();
        }
      },
    });
    window.google.accounts.id.renderButton(mount, { theme: 'outline', size: 'large', shape: 'rectangular', text: 'continue_with', width: Math.min(320, Math.max(220, mount.parentElement?.clientWidth || 300)), locale: state.lang === 'ru' ? 'ru' : 'tg' });
  } catch {
    mount.textContent = L('Google sign-in временно дастрас нест.', 'Вход через Google временно недоступен.');
  }
}
function renderAuth() {
  applyHTML(app, authHTML());
  setupGoogleSignIn();
  window.scrollTo(0, 0);
}
function onboardingHTML() {
  const user = state.me.user;
  const level = user.learningLevel || 'beginner';
  const levels = [
    ['beginner', L('Навкор ҳастам', 'Я новичок')],
    ['hsk1', 'HSK 1'], ['hsk2', 'HSK 2'], ['hsk3', 'HSK 3'],
    ['hsk4', 'HSK 4'], ['hsk5', 'HSK 5'], ['hsk6', 'HSK 6'],
  ];
  return `<div class="auth-wrap" style="grid-template-columns:1fr;min-height:100vh">
    <section class="auth-panel" style="align-items:center">
      <div class="auth-card" style="max-width:520px">
        <div class="auth-brand" style="margin-bottom:28px"><div class="brand-mark">宝</div><div><b>BAO CHINESE</b><span>HSK 1–6 · 汉语</span></div></div>
        <div class="eyebrow">WELCOME · 欢迎</div>
        <h2 style="font-family:var(--display);font-size:28px;margin:10px 0">${L('Биё шинос шавем!', 'Давайте познакомимся!')}</h2>
        <p class="soft" style="margin-bottom:24px">${L('Якчанд маълумотро пур кунед, то BAO омӯзишро барои шумо мутобиқ кунад.', 'Заполните пару данных, чтобы BAO мог адаптировать обучение под вас.')}</p>
        <form id="onboarding-form" class="stack" novalidate>
          <div class="field"><label for="onboarding-name">${L('Ном ва насаб', 'Имя и фамилия')}</label><input class="input" id="onboarding-name" name="name" type="text" autocomplete="name" maxlength="60" value="${esc(user.name || '')}" required></div>
          <div class="field"><label for="onboarding-lang">${L('Забони интерфейс', 'Язык интерфейса')}</label><select class="input" id="onboarding-lang" name="preferredLang"><option value="tg" ${state.lang === 'tg' ? 'selected' : ''}>Тоҷикӣ</option><option value="ru" ${state.lang === 'ru' ? 'selected' : ''}>Русский</option></select></div>
          <div class="field"><label for="onboarding-level">${L('Сатҳи забони чинӣ', 'Ваш уровень китайского')}</label><select class="input" id="onboarding-level" name="learningLevel">${levels.map(([value,label]) => `<option value="${value}" ${level === value ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" ${state.authBusy ? 'disabled' : ''}>${state.authBusy ? L('Нигоҳ дошта истодаем…', 'Сохраняем…') : L('Оғози омӯзиш', 'Начать обучение')}</button>
        </form>
        <p class="tiny muted" style="margin-top:16px;text-align:center">${esc(user.email || '')}</p>
      </div>
    </section>
  </div>`;
}
function renderOnboarding() {
  applyHTML(app, onboardingHTML());
  window.scrollTo(0, 0);
}


/* ---------- shell ---------- */
/* ---------- owner contacts (user screens only, never the admin panel) ---------- */
const ICON_WA = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';
const ICON_IG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.2" fill="currentColor" stroke="none"/></svg>';
function contactsFooterHTML() {
  return `<footer class="contacts-footer">
    <p>${L('Бо мо дар тамос шавед', 'Свяжитесь с нами')}</p>
    <div class="contacts-links">
      <a class="contacts-link wa" href="https://wa.me/992908802800" target="_blank" rel="noopener noreferrer">${ICON_WA}<span>WhatsApp</span></a>
      <a class="contacts-link ig" href="https://www.instagram.com/nabibullo_china?jplx=MTh6cDN4dnlvcDM2eg==" target="_blank" rel="noopener noreferrer">${ICON_IG}<span>Instagram</span></a>
    </div>
  </footer>`;
}
function shell(html, active) {
  const m = state.me;
  const admin = m.isAdmin;
  const initial = (m.user.name || 'B').trim().charAt(0).toUpperCase() || 'B';
  const items = [
    { id: 'home', href: '#/home', ic: '📚', label: L('Омӯзиш', 'Обучение') },
    { id: 'vocab', href: '#/vocab', ic: '🀄', label: L('Луғат', 'Словарь') },
    { id: 'exam', href: '#/exam', ic: '📝', label: 'HSK Exam' },
    { id: 'cards', href: '#/cards', ic: '🗂️', label: L('Кортҳо', 'Карточки') },
    { id: 'premium', href: '#/premium', ic: '✦', label: 'Premium' },
    { id: 'profile', href: '#/profile', ic: '👤', label: L('Профил', 'Профиль') },
  ];
  if (admin) items.push({ id: 'admin', href: '#/admin', ic: '📊', label: L('Админ', 'Админ') });
  const nav = items.map((it) => `<a class="nav-item ${active === it.id ? 'active' : ''}" href="${it.href}"><span class="ic">${it.ic}</span><span>${it.label}</span>${it.id === 'premium' && !m.premium && !m.freeMode ? `<span class="nav-badge">$6.50</span>` : ''}${it.id === 'premium' && m.freeMode && !admin ? `<span class="nav-badge">🎁</span>` : ''}</a>`).join('');
  const bottomItems = admin ? items : items.slice(0, 6);
  const bottom = bottomItems.map((it) => `<a class="bn-item ${active === it.id ? 'active' : ''}" href="${it.href}"><span class="ic">${it.ic}</span><span>${it.label}</span></a>`).join('');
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
      ${active === 'admin' ? '' : contactsFooterHTML()}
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
  return { learn: 'home', lesson: 'home', admin: 'admin', premium: 'premium', profile: 'profile', vocab: 'vocab', cards: 'cards', exam: 'exam', 'exam-detail': 'exam', 'exam-run': 'exam', 'exam-result': 'exam', 'exam-history': 'exam', home: 'home' }[n] || 'home';
}
function navigate(hash) { if (location.hash === hash) render(); else location.hash = hash; }
async function renderHskExamRoute(route) {
  if (typeof window.renderHskCenter !== 'function') {
    throw new Error('HSK_EXAM_SCRIPT_NOT_LOADED: reload the app and check /hsk-exam.js');
  }
  return window.renderHskCenter(route);
}
async function render(opts = {}) {
  if (!state.me && !state.guest) { renderAuth(); return; }
  if (state.guest) {
    const r = routeParts();
    app.innerHTML = r.name === 'lesson' ? await screenGuestLesson(r.arg) : await screenGuestHome();
    if (!opts.keepScroll) window.scrollTo(0, 0);
    return;
  }
  if (state.me.user && state.me.user.onboardingCompleted === false) { renderOnboarding(); return; }
  const r = routeParts();
  app.innerHTML = shell(loadingHTML(), routeName());
  let html = '';
  try {
    if (r.name === 'home' || !['learn', 'lesson', 'vocab', 'cards', 'exam', 'exam-detail', 'exam-run', 'exam-result', 'exam-history', 'premium', 'profile', 'admin'].includes(r.name)) html = await screenHome();
    else if (r.name === 'exam' || r.name === 'exam-detail' || r.name === 'exam-run' || r.name === 'exam-result' || r.name === 'exam-history') html = await renderHskExamRoute(r);
    else if (r.name === 'learn') html = await screenLearn(r.arg);
    else if (r.name === 'lesson') html = await screenLesson(r.arg);
    else if (r.name === 'vocab') html = await screenVocab();
    else if (r.name === 'cards') html = await screenFlashcards();
    else if (r.name === 'premium') html = await screenPremium();
    else if (r.name === 'profile') html = await screenProfile();
    else if (r.name === 'admin') html = await screenAdmin();
  } catch (error) {
    console.error('[Bao render error]', r.name, error);
    if (error.code === 'UNAUTHENTICATED') { state.me = null; renderAuth(); return; }
    const message = ['exam', 'exam-detail', 'exam-run', 'exam-result', 'exam-history'].includes(r.name)
      ? (error?.message || error?.code || 'HSK_EXAM_LOAD_FAILED')
      : errMsg(error);
    html = `<div class="page-head"><div><div class="eyebrow">BAO CHINESE</div><h1>${L('Хатогӣ', 'Ошибка')}</h1></div></div>${errorHTML(message)}`;
  }
  app.innerHTML = shell(html, routeName());
  if (r.name === 'profile') { refreshVoiceControlsWhenReady(); loadAzureVoices(); }
  if (opts.keepScroll) window.scrollTo(0, window.scrollY); else window.scrollTo(0, 0);
}

/* ---------- HSK exam center ---------- */
const HSK_EXAM_LEVELS = [
  { level: 1, name: 'HSK 1', band: 'Beginner', questions: 40, duration: 40, sections: '听力 · 阅读' },
  { level: 2, name: 'HSK 2', band: 'Beginner', questions: 60, duration: 55, sections: '听力 · 阅读' },
  { level: 3, name: 'HSK 3', band: 'Intermediate', questions: 80, duration: 90, sections: '听力 · 阅读 · 书写' },
  { level: 4, name: 'HSK 4', band: 'Intermediate', questions: 100, duration: 105, sections: '听力 · 阅读 · 书写' },
  { level: 5, name: 'HSK 5', band: 'Advanced', questions: 100, duration: 125, sections: '听力 · 阅读 · 书写' },
  { level: 6, name: 'HSK 6', band: 'Advanced', questions: 101, duration: 140, sections: '听力 · 阅读 · 书写' },
];
function screenExamCenter(route) {
  const detail = route.name === 'exam-detail';
  const level = Number(detail ? (route.arg.split('-')[0] || 1) : route.arg || 0);
  const item = HSK_EXAM_LEVELS.find((x) => x.level === level);
  if (detail && item) return '<div class="page-head hsk-page-head"><div><div class="eyebrow">BAO CHINESE · HSK EXAM CENTER</div><h1>' + item.name + ' · 模拟考试</h1><p class="soft">' + L('Экзаменационный режим по структуре выбранного уровня.', 'Экзаменационный режим по структуре выбранного уровня.') + '</p></div><a class="btn btn-ghost" href="#/exam/' + level + '">← ' + L('Бозгашт', 'Назад') + '</a></div><section class="hsk-exam-detail card"><div class="hsk-detail-icon">📝</div><div class="eyebrow">SAMPLE EXAM · 01</div><h2>' + item.name + ' 模拟考试 01</h2><div class="hsk-stats"><div><b>' + item.questions + '</b><span>' + L('Вопросов', 'Вопросов') + '</span></div><div><b>' + item.duration + ' ' + L('мин.', 'мин.') + '</b><span>' + L('Время', 'Время') + '</span></div><div><b>' + item.sections.split(' · ').length + '</b><span>' + L('Разделов', 'Разделов') + '</span></div></div><div class="notice blue hsk-notice"><span>ℹ️</span><div>' + L('Интерфейс готовится. Вопросы и аудио появятся после импорта и проверки оригинальных материалов HSK.', 'Интерфейс готовится. Вопросы и аудио появятся после импорта и проверки оригинальных материалов HSK.') + '</div></div><button class="btn btn-primary btn-lg btn-block" disabled>开始考试 · ' + L('Скоро', 'Скоро') + '</button></section>';
  if (item) return '<div class="page-head hsk-page-head"><div><div class="eyebrow">BAO CHINESE · HSK EXAM CENTER</div><h1>' + item.name + ' · ' + L('Экзамены', 'Экзамены') + '</h1><p class="soft">' + L('Выберите пробный экзамен для подготовки.', 'Выберите пробный экзамен для подготовки.') + '</p></div><a class="btn btn-ghost" href="#/exam">← ' + L('Все уровни', 'Все уровни') + '</a></div><div class="hsk-level-summary card"><div><span class="eyebrow">' + item.band.toUpperCase() + '</span><h2>' + item.name + '</h2><p class="soft">' + item.sections + '</p></div><div class="hsk-summary-time"><b>' + item.duration + '</b><span>' + L('минут', 'минут') + '</span></div></div><div class="hsk-exam-list"><a class="hsk-exam-card card" href="#/exam-detail/' + level + '-01"><div class="hsk-exam-number">01</div><div class="grow"><b>' + item.name + ' 模拟考试 01</b><span>' + item.questions + ' ' + L('вопросов', 'вопросов') + ' · ' + item.duration + ' ' + L('минут', 'минут') + '</span><small>' + L('Образец · ожидает импорта заданий', 'Образец · ожидает импорта заданий') + '</small></div><span class="hsk-card-arrow">›</span></a><div class="hsk-empty-note">' + L('Новые варианты появятся здесь после проверки PDF, ответов и аудио.', 'Новые варианты появятся здесь после проверки PDF, ответов и аудио.') + '</div></div>';
  return '<div class="page-head hsk-page-head"><div><div class="eyebrow">BAO CHINESE · EXAM PREPARATION</div><h1>HSK Exam Center</h1><p class="soft">' + L('Подготовка к HSK с пробными экзаменами в формате настоящего теста.', 'Подготовка к HSK с пробными экзаменами в формате настоящего теста.') + '</p></div><div class="hsk-head-mark">汉语水平考试</div></div><div class="hsk-intro card"><div class="hsk-intro-badge">宝</div><div><b>' + L('Готов проверить свой китайский?', 'Готов проверить свой китайский?') + '</b><p class="soft">' + L('Выбери уровень HSK, чтобы открыть список экзаменов.', 'Выбери уровень HSK, чтобы открыть список экзаменов.') + '</p></div></div><div class="hsk-level-grid">' + HSK_EXAM_LEVELS.map((x) => '<a class="hsk-level-card card" href="#/exam/' + x.level + '"><div class="hsk-level-top"><span class="hsk-level-number">' + String(x.level).padStart(2, '0') + '</span><span class="hsk-level-arrow">↗</span></div><h2>' + x.name + '</h2><span class="hsk-level-band">' + x.band + '</span><div class="hsk-level-meta"><span>⏱ ' + x.duration + ' ' + L('мин.', 'мин.') + '</span><span>📝 ' + x.questions + '</span></div></a>').join('') + '</div><div class="hsk-footnote">' + L('Материалы HSK 2.0 и HSK 3.0 будут храниться отдельно: их структуры нельзя смешивать.', 'Материалы HSK 2.0 и HSK 3.0 будут храниться отдельно: их структуры нельзя смешивать.') + '</div>';
}
/* ---------- flashcards ---------- */
function flashcardKey() { return 'bao_flashcards_hard_' + String(state.me?.user?.id || 'guest'); }
function loadFlashcardHard() { try { const a = JSON.parse(localStorage.getItem(flashcardKey()) || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } }
function saveFlashcardHard() { try { localStorage.setItem(flashcardKey(), JSON.stringify(state.flashcards.hard)); } catch { /* storage unavailable */ } }
function flashcardScheduleKey() { return 'bao_flashcards_schedule_' + String(state.me?.user?.id || 'guest'); }
function loadFlashcardSchedule() { try { const value = JSON.parse(localStorage.getItem(flashcardScheduleKey()) || '{}'); return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; } catch { return {}; } }
function saveFlashcardSchedule() { try { localStorage.setItem(flashcardScheduleKey(), JSON.stringify(state.flashcards.schedule)); } catch { /* storage unavailable */ } }
function flashcardDueAt(id) { return Number(state.flashcards.schedule[id]?.dueAt) || 0; }
function flashcardDueCount() { const now = Date.now(); return state.flashcards.words.filter((w) => !flashcardDueAt(w.id) || flashcardDueAt(w.id) <= now).length; }
async function loadFlashcardWords() {
  const f = state.flashcards; if (f.loaded || f.loading) return; f.loading = true; f.error = '';
  const localSchedule = loadFlashcardSchedule();
  try { const first = await api('/api/vocabulary?' + new URLSearchParams({ curriculum: '3.0', page: '1', limit: '100' })); const rows = [...(first.words || [])], pages = Math.min(Number(first.pages) || 1, 100);
    for (let start = 2; start <= pages; start += 8) { const jobs = []; for (let page = start; page < Math.min(start + 8, pages + 1); page++) jobs.push(api('/api/vocabulary?' + new URLSearchParams({ curriculum: '3.0', page: String(page), limit: '100' }))); const results = await Promise.all(jobs); results.forEach((r) => rows.push(...(r.words || []))); }
    const unique = new Map(); rows.forEach((w) => unique.set(String(w.id), w)); f.words = [...unique.values()].sort((a,b) => Number(a.level)-Number(b.level) || Number(a.wordNo)-Number(b.wordNo)); f.hard = loadFlashcardHard();
    try {
      const remote = await api('/api/flashcards/reviews');
      const remoteSchedule = Object.fromEntries((remote.reviews || []).map((r) => [String(r.vocabularyId), { reps: r.reps, dueAt: r.dueAt, lastRating: r.lastRating, reviewedAt: r.reviewedAt }]));
      const localChanges = Object.entries(localSchedule)
        .filter(([id, local]) => !remoteSchedule[id] || Number(local.reviewedAt || 0) > Number(remoteSchedule[id].reviewedAt || 0))
        .map(([id, r]) => ({ vocabularyId: Number(id), reps: Number(r.reps) || 0, dueAt: Number(r.dueAt) || 0, lastRating: r.lastRating, reviewedAt: Number(r.reviewedAt) || 0 }))
        .filter((r) => Number.isSafeInteger(r.vocabularyId) && ['again','hard','good','easy'].includes(r.lastRating));
      for (let start = 0; start < localChanges.length; start += 500) await api('/api/flashcards/reviews', { method: 'PUT', body: { reviews: localChanges.slice(start, start + 500) } });
      f.schedule = { ...remoteSchedule, ...localSchedule };
    } catch {
      f.schedule = localSchedule;
      f.syncError = true;
    }
    try { const curriculum = await api('/api/curriculum'); f.lessonOptions = (curriculum.levels || []).flatMap((level) => (level.lessons || []).map((lesson) => ({ level: String(level.level), lessonNo: String(lesson.lessonNo), title: lesson.title?.ru || lesson.title?.tg || '', wordIds: Array.isArray(lesson.wordIds) ? lesson.wordIds.map(Number) : [] }))); f.lessonWordIds = Object.fromEntries(f.lessonOptions.map((lesson) => [lesson.level + ':' + lesson.lessonNo, lesson.wordIds])); } catch { f.lessonOptions = []; f.lessonWordIds = {}; }
    saveFlashcardSchedule(); f.loaded = true;
  } catch (e) { f.error = e.status === 402 ? 'PREMIUM_REQUIRED' : errMsg(e); } finally { f.loading = false; }
}
function currentFlashcardList() { const f = state.flashcards, now = Date.now(), ids = f.lesson && f.level ? new Set(f.lessonWordIds[f.level + ':' + f.lesson] || []) : null; return f.words.filter((w) => (!f.level || String(w.level) === f.level) && (!ids || ids.has(Number(w.id))) && (f.mode !== 'hard' || f.hard.includes(Number(w.id))) && (f.mode !== 'due' || !flashcardDueAt(w.id) || flashcardDueAt(w.id) <= now)); }
function currentFlashcard() { const a = currentFlashcardList(); if (!a.length) return null; if (state.flashcards.index >= a.length) state.flashcards.index = 0; return a[state.flashcards.index]; }
function moveFlashcard(d) { const f = state.flashcards, a = currentFlashcardList(); if (!a.length) return; f.index = (f.index + d + a.length) % a.length; f.flipped = false; paintView(flashcardsHTML()); }
function rateFlashcard(rating) { const f = state.flashcards, w = currentFlashcard(); if (!w) return; const id = Number(w.id), old = f.schedule[id] || { reps: 0, dueAt: 0 }; const intervals = { again: 10 * 60 * 1000, hard: 24 * 60 * 60 * 1000, good: 3 * 24 * 60 * 60 * 1000, easy: 7 * 24 * 60 * 60 * 1000 }; if (!intervals[rating]) return; const reps = rating === 'again' ? 0 : old.reps + 1; const base = intervals[rating]; const multiplier = rating === 'good' ? Math.min(8, Math.max(1, reps)) : rating === 'easy' ? Math.min(12, Math.max(1, reps)) : 1; const review = { vocabularyId: id, reps, dueAt: Date.now() + base * multiplier, lastRating: rating, reviewedAt: Date.now() }; f.schedule[id] = { reps: review.reps, dueAt: review.dueAt, lastRating: rating, reviewedAt: review.reviewedAt }; if (rating === 'again' && !f.hard.includes(id)) f.hard.push(id); if (rating !== 'again') f.hard = f.hard.filter((x) => x !== id); saveFlashcardHard(); saveFlashcardSchedule(); f.reviewed++; if (rating === 'good' || rating === 'easy') f.known++; f.flipped = false; f.index = 0; paintView(flashcardsHTML()); api('/api/flashcards/reviews', { method: 'PUT', body: { reviews: [review] } }).catch(() => { f.syncError = true; }); }
async function screenFlashcards() { await loadFlashcardWords(); return flashcardsHTML(); }
function flashcardsHTML() {
  const f = state.flashcards, a = currentFlashcardList(), w = currentFlashcard(), total = a.length;
  if (f.level && Number(f.level) > 1 && !state.me?.premium && !isFree()) return '<div class="card premium-gate"><div class="gate-icon">🔒</div><h2>' + L('HSK 2–6 бо Premium дастрас мешаванд','HSK 2–6 доступны с Premium') + '</h2><a class="btn btn-primary" href="#/premium">' + L('Кушодани Premium','Открыть Premium') + ' →</a></div>';
  if (f.loading) return '<div class="card"><div class="loading"><div class="spinner"></div><div>' + L('Боргирии кортҳо…','Загрузка карточек…') + '</div></div></div>';
  if (f.error === 'PREMIUM_REQUIRED') return '<div class="card premium-gate"><div class="gate-icon">🔒</div><h2>' + L('Кортҳои HSK 2–6 бо Premium дастрас мешаванд','Карточки HSK 2–6 доступны с Premium') + '</h2><a class="btn btn-primary" href="#/premium">' + L('Кушодани Premium','Открыть Premium') + ' →</a></div>';
  if (f.error) return errorHTML(f.error);
  const chips = ['', '1','2','3','4','5','6'].map((lv) => '<button class="chip ' + (f.level === lv ? 'active' : '') + '" data-action="flashcard-level" data-level="' + lv + '">' + (lv ? 'HSK ' + lv : L('Ҳама','Все')) + '</button>').join('');
  const lessons = f.level ? f.lessonOptions.filter((x) => x.level === f.level) : [];
  const lessonSelect = f.level ? '<label class="flashcard-select-label">' + L('Дарс','Урок') + ' <select class="input flashcard-select" data-change="flashcard-lesson-select"><option value="">' + L('Ҳамаи дарсҳо','Все уроки') + '</option>' + lessons.map((lesson) => '<option value="' + esc(lesson.lessonNo) + '" ' + (f.lesson === lesson.lessonNo ? 'selected' : '') + '>' + L('Дарс','Урок') + ' ' + esc(lesson.lessonNo) + (lesson.title ? ' — ' + esc(lesson.title) : '') + '</option>').join('') + '</select></label>' : '';
  const ex = w?.example || {}, fallback = L('Мисол дастрас нест','Пример пока недоступен');
  const face = !w ? '<div class="flashcard-empty"><b>' + L('Кортҳо ёфт нашуданд','Карточки не найдены') + '</b><p>' + L('Филтрро тағйир диҳед.','Измените фильтр.') + '</p></div>' :
    '<button class="flashcard-face ' + (f.flipped ? 'is-flipped' : '') + '" data-action="flashcard-flip" type="button"><span class="flashcard-top"><span class="badge red">HSK ' + esc(w.level) + (f.lesson ? ' · ' + L('Дарс','Урок') + ' ' + esc(f.lesson) : '') + '</span><span>' + L('Гардондан','Перевернуть') + '</span></span><span class="flashcard-hanzi">' + esc(w.hanzi) + '</span>' + (f.showPinyin ? '<span class="flashcard-pinyin">' + esc(w.pinyin || '') + '</span>' : '') +
    (f.flipped ? '<span class="flashcard-answer"><b>' + L('Тарҷума','Перевод') + '</b><span>🇹🇯 ' + esc(w.tg || '—') + '</span><span>🇷🇺 ' + esc(w.ru || '—') + '</span><span>🇬🇧 ' + esc(w.en || '—') + '</span><b>' + L('Мисол','Пример') + '</b><span class="flashcard-example-zh">' + esc(ex.zh || fallback) + '</span><span>' + esc(ex.pinyin || '') + '</span><span>' + esc(ex.tg || ex.ru || ex.en || '') + '</span></span>' : '<span class="flashcard-hint">' + L('Барои дидани тарҷума пахш кунед','Нажмите, чтобы увидеть перевод') + '</span>') + '</button>';
  return '<div class="page-head"><div><div class="eyebrow">BAO CHINESE · HSK 1–6</div><h1>' + L('Кортҳои омӯзишӣ','Карточки') + '</h1><p>' + L('Калимаҳои дарсҳо ва луғатро бо кортҳо такрор кунед.','Повторяйте слова из уроков и словаря с помощью карточек.') + '</p></div><button class="btn btn-ghost" data-action="flashcard-pinyin">Pinyin ' + (f.showPinyin ? 'ON' : 'OFF') + '</button></div>' +
    '<section class="card flashcards-panel"><div class="row wrap between"><div class="row wrap">' + chips + '</div><div class="flashcard-filters">' + lessonSelect + '<button class="chip ' + (f.mode === 'due' ? 'active' : '') + '" data-action="flashcard-mode" data-mode="due">⏰ ' + L('Барои такрор','К повторению') + ' · ' + flashcardDueCount() + '</button><button class="chip ' + (f.mode === 'hard' ? 'active' : '') + '" data-action="flashcard-mode" data-mode="hard">⚑ ' + L('Мураккаб','Сложные') + '</button></div></div>' +
    '<div class="flashcard-stats"><span>' + L('Кортҳо','Карточек') + ': <b>' + total + '</b></span><span>' + L('Такрор','Повторено') + ': <b>' + f.reviewed + '</b></span><span>' + L('Медонам','Знаю') + ': <b>' + f.known + '</b></span></div><div class="flashcard-stage">' + face + '</div>' +
    (w ? '<div class="flashcard-controls"><button class="btn btn-ghost" data-action="flashcard-next" data-direction="-1">←</button><button class="btn btn-ghost" data-action="flashcard-speak">🔊 ' + L('Гӯш кардан','Слушать') + '</button><button class="btn btn-ghost" data-action="flashcard-next" data-direction="1">→</button></div><div class="flashcard-ratings"><button class="btn flashcard-repeat" data-action="flashcard-rate" data-rating="again">↻ ' + L('Аз нав','Снова · 10 дақ.') + '</button><button class="btn flashcard-repeat" data-action="flashcard-rate" data-rating="hard">Трудно · 1д</button><button class="btn flashcard-known" data-action="flashcard-rate" data-rating="good">✓ ' + L('Хуб','Хорошо · 3д') + '</button><button class="btn flashcard-known" data-action="flashcard-rate" data-rating="easy">★ ' + L('Осон','Легко · 7д') + '</button></div>' : '') +
    '<p class="tiny muted mt-2">' + L('Ҷадвали такрор дар ҳамин браузер ва барои ҳамин ҳисоб нигоҳ дошта мешавад.','Расписание повторения хранится в этом браузере отдельно для каждого аккаунта.') + '</p></section>';
}

/* ---------- home ---------- */
async function loadCurriculum() { state.curriculum = await api('/api/curriculum'); return state.curriculum; }
function newLearnerGuideHTML(lessons) {
  const lessonCards = lessons.map((ls, index) => `
    <button class="lesson-card" data-action="open-lesson" data-id="${ls.id}" style="text-align:left">
      <div class="lc-top"><span class="lesson-no">${L('Қадами', 'Шаг')} ${index + 1}</span><span class="badge red">${L('5 дақиқа', '5 минут')}</span></div>
      <h4>${esc(ls.title?.[state.lang] || ls.title?.ru || `${L('Дарси', 'Урок')} ${ls.lessonNo}`)}</h4>
      <div class="lesson-words-preview">${(ls.firstWords || []).slice(0, 3).map((w) => `<span><b>${esc(w.hanzi)}</b>${esc(w.pinyin)}</span>`).join('')}</div>
      <div class="level-foot"><span>HSK ${ls.level} · ${L('Дарси', 'Урок')} ${ls.lessonNo}</span><span>▶</span></div>
    </button>`).join('');
  return `
    <section class="card mt-3" style="padding:20px;border:1px solid #ead7c8;background:linear-gradient(135deg,#fffaf4,#fff)">
      <div class="row top wrap" style="gap:14px"><div style="font-size:34px">🐼</div><div class="grow">
        <div class="eyebrow">${L('ОҒОЗИ ОСОН', 'БЫСТРЫЙ СТАРТ')}</div>
        <h2 style="font-family:var(--display);font-size:22px;margin:4px 0">${L('Биё, се қадами аввалро якҷоя гузарем!', 'Давайте пройдём первые три шага!')}</h2>
        <p class="soft small">${L('Ҳар дарс тақрибан 5 дақиқа мегирад. Аз қадами 1 сар кунед — пешрафти шумо худкор нигоҳ дошта мешавад.', 'Каждый урок занимает около 5 минут. Начните с шага 1 — прогресс сохранится автоматически.')}</p>
      </div></div>
      ${lessonCards ? `<div class="lessons-grid mt-3">${lessonCards}</div>` : `<div class="notice mt-3"><span>📚</span><div>${L('Дарсҳои дастрасро дар барномаи омӯзиш интихоб кунед.', 'Выберите доступные уроки в программе обучения.')}</div></div>`}
      <div class="row between wrap mt-3" style="gap:12px"><div class="small soft"><b>${L('Луғат куҷост?', 'Где словарь?')}</b> ${L('Дар ин бахш ҳамаи калимаҳо, пиньин ва талаффуз ҳастанд.', 'Здесь собраны слова, пиньинь, переводы и произношение.')}</div>
        <a class="btn btn-ghost btn-sm" href="#/vocab">${L('Кушодани луғат', 'Открыть словарь')} 🀄</a></div>
    </section>`;
}
async function screenHome() {
  const [cur, me, draftData] = await Promise.all([loadCurriculum(), refreshMe(), api('/api/lesson-drafts/active').catch(() => ({ draft: null }))]);
  if (!state.me) throw Object.assign(new Error('UNAUTHENTICATED'), { code: 'UNAUTHENTICATED' });
  const stats = me.stats; const levels = cur.levels;
  const all = levels.flatMap((l) => l.lessons.map((x) => ({ ...x, level: l.level })));
  const draftLesson = draftData.draft ? all.find((l) => Number(l.id) === Number(draftData.draft.lessonId)) : null;
  const next = draftLesson || all.find((l) => !l.locked && !l.completed) || all.find((l) => !l.locked) || null;
  const firstName = (me.user.name || '').split(' ')[0] || L('дӯст', 'друг');
  const free = isFree();
  const pct = Math.min(100, Math.round((stats.dailyXp / Math.max(1, stats.dailyGoal)) * 100));
  const cta = next
    ? `<button class="btn btn-gold btn-lg" data-action="resume-lesson" data-id="${next.id}">▶ ${draftLesson ? L('Идомаи дарс', 'Продолжить урок') : L('Идома', 'Продолжить')} · HSK ${next.level} · ${L('Дарси', 'Урок')} ${next.lessonNo}</button>`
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
          <div class="row top" style="gap:13px"><div class="avatar" style="background:#fff0d2;color:#7a5312">✦</div><div><h3 style="font-family:var(--display);font-size:17px">BAO CHINESE PREMIUM — $6.50 / 30 Days</h3><p class="soft small" style="margin-top:4px">${L('HSK 2–6, ҳамаи 540 дарс, 5 400 калима ва мисолҳо. Пардохти дастӣ тавассути WhatsApp; дастрасӣ 30 рӯз.', 'HSK 2–6, все 540 уроков, 5 400 слов и примеры. Ручная оплата через WhatsApp; доступ на 30 дней.')}</p></div></div>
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
    ${all.some((l) => l.completed) ? '' : newLearnerGuideHTML(all.filter((l) => !l.locked && !l.completed).slice(0, 3))}
    <div class="card-title mt-4 mb-2"><h3 style="font-family:var(--display);font-size:19px">${L('Барномаи омӯзиш', 'Программа обучения')}</h3><span class="pill">HSK 3.0 · 2025</span></div>
    <div class="level-grid">${levelCards}</div>
    ${achievementsHTML(stats, all)}
    ${upsell}
    <div class="notice mt-3" style="background:linear-gradient(135deg,#fff8f1,#f5e8d8);border:1px solid #e7cdb8;color:#442a25">
      <span style="font-size:24px">📱</span>
      <div class="grow">
        <b>${L('BAO CHINESE барои Android', 'BAO CHINESE для Android')}</b>
        <p class="small" style="margin:4px 0 10px">${L('Барномаи Android-ро зеркашӣ кунед ва омӯзиши забони чиниро идома диҳед.', 'Скачайте Android-приложение и продолжайте изучать китайский язык.')}</p>
        <a class="btn btn-primary btn-sm" href="https://github.com/Nabibullo/bao-chinese-app/releases/tag/v1.0" target="_blank" rel="noopener noreferrer">${L('Зеркашии APK', 'Скачать APK')} ↓</a>
      </div>
    </div>
    ${ceoContactHTML(me.manualPayment, me.user?.email)}`;
}

/* ---------- learn ---------- */
async function screenLearn(arg) {
  const cur = await loadCurriculum();
  const lv = cur.levels.find((l) => String(l.level) === String(arg)) || cur.levels[0];
  const lessons = lv.lessons;
  const done = lv.completedLessons;
  const cards = lessons.map((ls) => {
    const badge = ls.completed ? `<span class="badge green">✓ ${ls.bestScore}%</span>` : ls.locked ? `<span class="badge gold">🔒 Premium</span>` : ls.inProgress ? `<span class="badge amber">◷ ${L('Дар ҷараён', 'В процессе')}</span>` : `<span class="badge red">▶ ${L('Оғоз', 'Старт')}</span>`;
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
    ${lv.locked && !cur.premium ? `<div class="notice gold mb-3"><span>✦</span><div><b>${L('Кушодани зинаи пурра', 'Открыть уровень полностью')}.</b> ${L('Дарсҳои иловагӣ бо BAO CHINESE PREMIUM — $6.50 / 30 рӯз кушода мешаванд.', 'Остальные уроки открываются с BAO CHINESE PREMIUM — $6.50 / 30 дней.')} <a href="#/premium" style="text-decoration:underline;font-weight:800">${L('Ба Premium', 'К Premium')} →</a></div></div>` : ''}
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
      <p>${L('Бо BAO CHINESE PREMIUM шумо ҳамаи дарсҳои HSK 1–6, 5 400 калима ва машқҳоро мекушоед. Нарх — $6.50 барои 30 рӯз; пардохт дастӣ тавассути WhatsApp.', 'С BAO CHINESE PREMIUM открываются все уроки HSK 1–6, 5 400 слов и упражнения. Цена — $6.50 за 30 дней; оплата вручную через WhatsApp.')}</p>
      <a class="btn btn-primary btn-lg" href="#/premium">${L('Кушодани Premium — $6.50 / 30 рӯз', 'Открыть Premium — $6.50 / 30 дней')} →</a>
    </div></div>`;
}
async function screenGuestHome() {
  const data = await api('/api/guest/lessons');
  const lessons = data.lessons || [];
  const done = new Set((state.guestDone || []).map(Number));
  const cards = lessons.map((ls, index) => `
    <button class="lesson-card" data-action="open-lesson" data-id="${ls.id}" style="text-align:left">
      <div class="lc-top"><span class="lesson-no">${L('Қадами', 'Шаг')} ${index + 1}</span><span class="badge ${done.has(Number(ls.id)) ? 'green' : 'red'}">${done.has(Number(ls.id)) ? L('Анҷом шуд', 'Пройдено') : L('Ройгон', 'Бесплатно')}</span></div>
      <h4>${esc(ls.title?.[state.lang] || ls.title?.ru || `${L('Дарси', 'Урок')} ${ls.lessonNo}`)}</h4>
      <div class="lesson-words-preview">${(ls.firstWords || []).slice(0, 3).map((w) => `<span><b>${esc(w.hanzi)}</b>${esc(w.pinyin)}</span>`).join('')}</div>
      <div class="level-foot"><span>HSK 1 · ${L('Дарси', 'Урок')} ${ls.lessonNo}</span><span>▶</span></div>
    </button>`).join('');
  return `<div class="auth-wrap" style="grid-template-columns:1fr;min-height:100vh"><section class="auth-panel"><div class="auth-card" style="max-width:760px">
    <div class="auth-brand"><div class="brand-mark">宝</div><div><b>BAO CHINESE</b><span>HSK 1 · ${L('Режими меҳмон', 'Гостевой режим')}</span></div></div>
    <div class="row" style="justify-content:flex-end;gap:8px;margin:12px 0"><button class="lang-btn ${state.lang === 'tg' ? 'active' : ''}" data-action="lang" data-lang="tg">Тоҷикӣ</button><button class="lang-btn ${state.lang === 'ru' ? 'active' : ''}" data-action="lang" data-lang="ru">Русский</button></div>
    <div class="eyebrow mt-3">${L('ОЗМОИШИ РОЙГОН', 'БЕСПЛАТНЫЙ ПРОБНЫЙ ДОСТУП')}</div>
    <h1 style="font-family:var(--display);font-size:30px;margin:8px 0">${L('Се дарси аввалро санҷед', 'Попробуйте первые три урока')}</h1>
    <p class="soft">${L('Бе бақайдгирӣ омӯзед. Пешрафт танҳо дар ин браузер нигоҳ дошта мешавад; барои нигоҳдории доимӣ ҳисоб созед.', 'Учитесь без регистрации. Прогресс хранится только в этом браузере; для постоянного сохранения создайте аккаунт.')}</p>
    <div class="lessons-grid mt-3">${cards || `<div class="notice">${L('Дарсҳои санҷишӣ ҳоло дастрас нестанд.', 'Пробные уроки пока недоступны.')}</div>`}</div>
    <div class="row wrap mt-3" style="gap:10px"><button class="btn btn-primary" data-action="guest-register">${L('Сохтани ҳисоб', 'Создать аккаунт')}</button><button class="btn btn-ghost" data-action="guest-exit">${L('Ба саҳифаи воридшавӣ', 'Ко входу')}</button></div>
    <p class="tiny muted mt-3">${done.size}/3 ${L('дарс анҷом шуд', 'урока пройдено')} · ${L('Premium ва дарсҳои боқимонда бастаанд', 'Premium и остальные уроки закрыты')}</p>
  </div></section></div>`;
}
async function screenGuestLesson(arg) {
  const pack = await api(`/api/guest/lessons/${Number(arg)}?lang=${state.lang}`);
  state.lesson = { pack, index: 0, answers: [], selected: null, text: '', checked: null, result: null, submitting: false, guest: true };
  return lessonHTML();
}
async function screenLesson(arg) {
  const id = Number(arg);
  try {
    const [pack, saved] = await Promise.all([
      api(`/api/lessons/${id}?lang=${state.lang}`),
      api(`/api/lessons/${id}/draft`).catch(() => ({ draft: null })),
    ]);
    const draft = saved.draft || {};
    state.lesson = { pack, index: Math.min(Number(draft.index) || 0, pack.exercises.length - 1), answers: Array.isArray(draft.answers) ? draft.answers : [], selected: draft.selected ?? null, text: draft.text || '', checked: draft.checked || null, result: null, submitting: false };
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
    ${s.guest
      ? `<div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn btn-primary btn-lg" data-action="guest-home">${L('Ба дарсҳои санҷишӣ', 'К пробным урокам')}</button><button class="btn btn-ghost btn-lg" data-action="guest-register">${L('Сохтани ҳисоб', 'Создать аккаунт')} →</button></div><p class="tiny muted center mt-2">${L('Статуси анҷоми дарс дар ин браузер нигоҳ дошта мешавад.', 'В этом браузере сохраняется только отметка о прохождении урока.')}</p>`
      : `<div class="row" style="justify-content:center;flex-wrap:wrap"><a class="btn btn-primary btn-lg" href="#/learn/${l.level}" data-action="go-learn" data-level="${l.level}">${L('Ба дарсҳои HSK', 'К урокам HSK')} ${l.level}</a><button class="btn btn-ghost btn-lg" data-action="retry-lesson">${L('Такрор', 'Повторить')}</button></div>`}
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
    <p>${L('Калимаҳои HSK 2–6 бо BAO CHINESE PREMIUM кушода мешаванд. Ҳама 5 400 калима, мисолҳо ва тарҷумаҳо.', 'Слова HSK 2–6 открываются с BAO CHINESE PREMIUM. Все 5 400 слов, примеры и переводы.')}</p>
    <a class="btn btn-primary btn-lg" href="#/premium">${L('Кушодани Premium — $6.50 / 30 рӯз', 'Открыть Premium — $6.50 / 30 дней')} →</a>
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
          <button class="speak-btn sm" data-action="speak" data-text="${esc(w.hanzi)}" data-audio-url="${esc(w.audioUrl || '')}" aria-label="${L('Гӯш кардан', 'Прослушать')}">🔊</button>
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
    [L('Нақша', 'Тариф'), 'BAO CHINESE PREMIUM · $6.50 / 30 ' + L('рӯз', 'дней')],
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

function proofStatusLabel(s) {
  return { pending: 'Pending', payment_received: 'Payment Received', verified: 'Verified', rejected: 'Rejected', premium_activated: 'Premium Activated', approved: 'Premium Activated' }[s] || s;
}
function proofStatusClass(s) {
  return { pending: 'amber', payment_received: 'blue', verified: 'gold', rejected: 'red', premium_activated: 'green', approved: 'green' }[s] || '';
}
function whatsappPremiumLink(manual, email) {
  const digits = String(manual?.whatsappNumber || '').replace(/\D/g, '');
  if (!digits) return '';
  const price = manual?.priceLabel || '$6.50';
  const days = manual?.durationDays || 30;
  const message = `Hello! I want to purchase Bao Chinese Premium for ${price} (${days} days). My registered email is: ${email || '[EMAIL]'}.`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}
function ceoContactHTML(manual, email, premiumHelp = false) {
  const wa = whatsappPremiumLink(manual, email);
  const message = L(
    'Агар шумо мустақилона пардохт карда натавонед ё хоҳед, ки обунаро дастӣ фаъол кунед, ба CEO-и Bao Chinese дар WhatsApp ё Instagram нависед. Email-и дар Bao Chinese сабтшудаи худро фиристед. Пас аз мувофиқаи пардохт, Premium дастӣ барои 30 рӯз фаъол карда мешавад.',
    'Если вы не можете оплатить подписку самостоятельно или хотите оформить её вручную, напишите CEO Bao Chinese в WhatsApp или Instagram. Отправьте email, с которым вы зарегистрированы в Bao Chinese. После согласования оплаты Premium будет вручную активирован на 30 дней.'
  );
  return `<section class="card ceo-contact-card">
    <h3>${premiumHelp ? L('Нужна помощь с оплатой?', 'Кӯмак барои пардохт лозим аст?') : 'CONTACT CEO · BAO CHINESE'}</h3>
    <p class="small soft">${message}</p>
    <div class="row wrap ceo-contact-actions">
      ${wa ? `<a class="btn btn-primary" href="${esc(wa)}" target="_blank" rel="noopener">WhatsApp</a>` : ''}
      <a class="btn btn-ghost" href="https://www.instagram.com/nabibullo_china/" target="_blank" rel="noopener">Instagram</a>
    </div>
  </section>`;
}
const PREMIUM_BENEFITS = [
  'All 540 Chinese lessons.', 'Complete HSK 1–HSK 6.', 'Vocabulary learning.', 'Chinese pronunciation.',
  'Listening exercises.', 'Interactive quizzes.', 'Learning progress tracking.', 'Full access to Premium materials.',
];
function paymentProofCardHTML(requests = []) {
  const today = new Date().toISOString().slice(0, 10);
  const list = requests.length ? `<div class="proof-list mt-2">${requests.map((r) => `<div class="proof-item"><div class="row between"><b>${money(r.amountCents, r.currency)}</b><span class="badge ${proofStatusClass(r.status)}">${esc(proofStatusLabel(r.status))}</span></div><span class="sub">${fmtDate(r.createdAt, true)} · ${esc(r.method || '—')}${r.paidAt ? ' · ' + L('санаи пардохт', 'дата оплаты') + ': ' + fmtDate(r.paidAt) : ''}</span>${r.reviewNote ? `<div class="tiny muted">${L('Примечание', 'Примечание')}: ${esc(r.reviewNote)}</div>` : ''}</div>`).join('')}</div>` : '';
  return `<div class="card" id="payment-proof">
    <div class="card-title"><h3>${L('Подтверждение оплаты', 'Подтверждение оплаты')}</h3><span class="badge">$6.50 · 30 Days</span></div>
    <p class="small soft mb-2">${L('Оплатите $6.50 через WhatsApp и отправьте скриншот администратору. Можно также загрузить скриншот здесь: заявка получит статус Pending. Скриншот не активирует Premium автоматически — только главный администратор проверяет оплату и выдаёт доступ.', 'Оплатите $6.50 через WhatsApp и отправьте скриншот администратору. Можно также загрузить скриншот здесь: заявка получит статус Pending. Скриншот не активирует Premium автоматически — только главный администратор проверяет оплату и выдаёт доступ.')}</p>
    <form id="payment-proof-form" class="stack">
      <div class="form-grid">
        <div class="field"><label for="proof-amount">${L('Сумма (USD)', 'Сумма (USD)')}</label><input class="input" id="proof-amount" name="amount" type="text" value="6.50" readonly></div>
        <div class="field"><label for="proof-paid-at">${L('Дата платежа', 'Дата платежа')}</label><input class="input" id="proof-paid-at" name="paidAt" type="date" value="${today}" max="${today}" required></div>
        <div class="field"><label for="proof-method">${L('Способ оплаты', 'Способ оплаты')}</label><select class="input" id="proof-method" name="method">${['WhatsApp / банковский перевод', 'Korti Milli', 'Alif', 'Visa', 'Mastercard', 'Bank transfer', 'Cash', 'Other'].map((m) => `<option value="${m}">${m}</option>`).join('')}</select></div>
        <div class="field"><label for="proof-note">${L('Комментарий (необязательно)', 'Комментарий (необязательно)')}</label><input class="input" id="proof-note" name="note" maxlength="300" placeholder="${L('Номер операции или имя отправителя', 'Номер операции или имя отправителя')}"></div>
      </div>
      <div class="upload-box"><input type="file" accept="image/png,image/jpeg,image/webp,image/gif" id="proof-file" data-file="proof"><span class="small muted" id="proof-file-name">${state.proofFile ? esc(state.proofFile.name) : L('Скриншот не выбран (JPG, PNG, WEBP, GIF)', 'Скриншот не выбран (JPG, PNG, WEBP, GIF)')}</span></div>
      <div><button class="btn btn-dark" type="submit">${L('Отправить подтверждение', 'Отправить подтверждение')} →</button></div>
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
function membershipCardHTML(me) {
  const m = me.membership || { status: 'FREE', code: 'free' };
  const badge = m.code === 'premium_active' ? 'green' : m.code === 'premium_expired' ? 'amber' : '';
  const manual = me.manualPayment || {};
  const wa = whatsappPremiumLink(manual, me.user?.email);
  const sub = me.subscription || {};
  const rows = [
    ['Subscription Status', m.status || 'FREE'],
    ['Registered Email', me.user?.email || '—'],
    ['Activation Date', m.activationDate ? fmtDate(m.activationDate) : '—'],
    ['Expiration Date', m.expirationDate ? fmtDate(m.expirationDate) : '—'],
    ['Days Remaining', m.daysRemaining == null ? '—' : String(m.daysRemaining)],
  ];
  const active = m.code === 'premium_active';
  return `<div class="card membership-card" id="my-premium-membership">
    <div class="status-head"><h3 style="font-family:var(--display);font-size:16px">MY PREMIUM MEMBERSHIP</h3><span class="badge ${badge}">${esc(m.status || 'FREE')}</span></div>
    <div class="status-list mt-2">${rows.map(([k, v]) => `<div class="status-row"><span class="k">${esc(k)}</span><span class="v">${esc(v)}</span></div>`).join('')}</div>
    <div class="mt-2"><b class="small">Premium Benefits</b><ul class="premium-benefits small">${PREMIUM_BENEFITS.map((b) => `<li>${esc(b)}</li>`).join('')}</ul></div>
    ${me.isAdmin ? `<div class="notice blue mt-2"><span>🛡</span><div>${L('Доступ администратора: все уроки открыты без подписки.', 'Доступ администратора: все уроки открыты без подписки.')}</div></div>` : `<div class="row wrap mt-3"><a class="btn btn-primary" href="${esc(wa)}" target="_blank" rel="noopener">RENEW PREMIUM — $6.50</a><a class="btn btn-ghost" href="#/premium">Premium</a></div>`}
    ${sub.id && active ? subscriptionActionsHTML(sub) : ''}
    ${m.code === 'premium_expired' ? `<div class="notice gold mt-2"><span>⌛</span><div>${L('Premium истёк. Бесплатные уроки HSK 1 №1–15 остаются доступны. Продлите Premium, чтобы снова открыть все 540 уроков.', 'Premium истёк. Бесплатные уроки HSK 1 №1–15 остаются доступны. Продлите Premium, чтобы снова открыть все 540 уроков.')}</div></div>` : ''}
  </div>`;
}
function premiumHTML(opts, me, requests = []) {
  const manual = opts.manualPayment || me.manualPayment || {};
  const email = me.user?.email || '';
  const wa = whatsappPremiumLink(manual, email);
  const steps = [
    'Откройте страницу Premium и проверьте цену $6.50 / 30 Days.',
    'Нажмите GET PREMIUM ACCESS — откроется WhatsApp администратора.',
    'Отправьте сообщение о покупке Premium (ваш email уже подставлен).',
    'Администратор сообщит способы оплаты.',
    'Переведите $6.50 (30 дней).',
    'Отправьте подтверждение оплаты (скриншот или чек) в WhatsApp.',
    'Можете также загрузить скриншот в форме ниже — статус будет Pending.',
    'Администратор самостоятельно проверит поступление денег.',
    'После проверки он нажмёт Grant Premium или Renew Premium в разделе MANUAL PAYMENTS.',
    'Premium активируется ровно на 30 дней; при продлении новый срок начнётся после текущей даты окончания.',
  ];
  return `<div class="page-head"><div><div class="eyebrow">Premium Membership</div><h1>BAO CHINESE PREMIUM</h1><p>Unlock Your Full Chinese Learning Journey!</p></div></div>
    <section class="premium-membership-card">
      <div class="premium-membership-copy">
        <div class="eyebrow">Bao Chinese Premium</div>
        <h1>BAO CHINESE PREMIUM</h1>
        <p class="premium-tagline">Unlock Your Full Chinese Learning Journey!</p>
        <div class="premium-price">$6.50 <span>/ 30 Days</span></div>
        <ul class="premium-benefits">${PREMIUM_BENEFITS.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
        <div class="row wrap mt-3">
          <a class="btn btn-primary btn-lg" data-wa-premium href="${esc(wa)}" target="_blank" rel="noopener">GET PREMIUM ACCESS</a>
        </div>
        <p class="tiny muted mt-2">Ручная оплата через WhatsApp. Платёжные шлюзы не подключены. Premium открывает только главный администратор после проверки оплаты.</p>
        ${ceoContactHTML(manual, email, true)}
      </div>
      <div class="premium-membership-mascot">${mascotImg('celebrate')}</div>
    </section>
    <div class="split mt-3">
      <div class="stack gap-lg">
        ${me.isAdmin ? `<div class="notice blue"><span>🛡</span><div><b>Доступ администратора.</b> Все уроки HSK 1–6 уже открыты без подписки.</div></div>` : ''}
        ${me.isAdmin ? '' : paymentProofCardHTML(requests)}
        <div class="card"><div class="card-title"><h3>How to buy Premium</h3><span class="pill">WhatsApp</span></div><ol class="small-list manual-steps">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol></div>
      </div>
      <div class="stack gap-lg">
        ${membershipCardHTML(me)}
        <div class="card flat"><div class="card-title"><h3>Free vs Premium</h3></div><ul class="premium-benefits small"><li>Free: HSK 1, уроки 1–15</li><li>Premium: все 540 уроков, HSK 1–6, 30 дней</li><li>Цена: $6.50 / 30 Days</li><li>Продление: +30 дней после текущей даты окончания</li></ul></div>
      </div>
    </div>`;
}

/* ---------- profile ---------- */
async function screenProfile() {
  const me = await refreshMe();
  if (!me) throw Object.assign(new Error('UNAUTHENTICATED'), { code: 'UNAUTHENTICATED' });
  const progress = await api('/api/profile/progress');
  let pushSubscription = null;
  let pushSettings = { reminderTime: '20:00', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dushanbe' };
  try {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      pushSubscription = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (pushSubscription) pushSettings = await api('/api/push/settings?endpoint=' + encodeURIComponent(pushSubscription.endpoint));
    }
  } catch { /* notifications are optional */ }
  const pushSubscribed = Boolean(pushSubscription);
  const u = me.user; const initial = (u.name || 'B').trim().charAt(0).toUpperCase() || 'B';
  const icons = { payment_ok: '✅', payment_failed: '⚠️', canceled: '🗓', expired: '⌛', refunded: '↩️' };
  const notifs = (me.notifications || []).length
    ? me.notifications.map((n) => `<div class="notif"><div class="n-ic">${icons[n.type] || '🔔'}</div><div class="grow"><b>${esc(n.title)}</b><p>${esc(n.body)}</p><span class="n-time">${timeAgo(n.createdAt)}</span></div></div>`).join('')
    : `<div class="empty">${L('Огоҳиномаҳо ҳоло нестанд.', 'Уведомлений пока нет.')}</div>`;
  const percent = progress.totalLessons ? Math.round(progress.completedLessons / progress.totalLessons * 100) : 0;
  const recent = (progress.recent || []).map((item) => `<div class="row between wrap" style="gap:8px;padding:10px 0;border-bottom:1px solid var(--line)"><div class="grow"><b>${esc(item.title?.[state.lang] || item.title?.ru || item.title?.tg || L('Дарс', 'Урок'))}</b><div class="tiny muted">HSK ${esc(item.level)} · ${L('Урок', 'Урок')} ${esc(item.lessonNo)}</div></div><span class="badge ${item.completed ? 'green' : 'amber'}">${item.completed ? L('Завершён', 'Завершён') : L('В процессе', 'В процессе')}</span></div>`).join('');
  const drafts = (progress.inProgress || []).map((item) => `<div class="row between wrap" style="gap:8px;padding:10px 0;border-bottom:1px solid var(--line)"><div class="grow"><b>${esc(item.title?.[state.lang] || item.title?.ru || item.title?.tg || L('Дарс', 'Урок'))}</b><div class="tiny muted">HSK ${esc(item.level)} · ${L('Урок', 'Урок')} ${esc(item.lessonNo)}</div></div><a class="btn btn-primary btn-sm" href="#/lesson/${encodeURIComponent(item.lessonId)}">${L('Идома додан', 'Продолжить')}</a></div>`).join('');
  return `<div class="page-head"><div><div class="eyebrow">BAO CHINESE</div><h1>${L('Профил', 'Профиль')}</h1><p>${L('Ҳисоб, омӯзиш ва обунаи шумо.', 'Ваш аккаунт, обучение и подписка.')}</p></div></div>
    <div class="profile-grid">
      <div class="stack gap-lg">
        <div class="card">
          <div class="profile-head"><div class="avatar lg ${me.isAdmin ? 'admin' : ''}">${esc(initial)}</div><div class="grow"><h3 style="font-family:var(--display);font-size:17px">${esc(u.name)}</h3><div class="small muted">${esc(u.email)}</div><div class="row mt-1" style="gap:6px">${me.isAdmin ? `<span class="badge dark">${L('Администратор', 'Администратор')}</span>` : `<span class="badge">${L('Донишҷӯ', 'Студент')}</span>`}${me.freeMode ? `<span class="badge free-badge">🎁 ${L('Ройгон: HSK 1–6', 'Бесплатно: HSK 1–6')}</span>` : statusBadge(me.subscription.status)}</div></div></div>
          <div class="grid-3" style="gap:8px;margin-top:12px"><div class="kpi" style="box-shadow:none"><div class="k-label">XP</div><div class="k-value">${me.stats.xp}</div></div><div class="kpi" style="box-shadow:none"><div class="k-label">${L('Рӯзҳо', 'Серия')}</div><div class="k-value">${me.stats.streak}</div></div><div class="kpi" style="box-shadow:none"><div class="k-label">${L('Имрӯз', 'Сегодня')}</div><div class="k-value">${me.stats.dailyXp}</div></div></div>
          <div class="tiny muted mt-2">${L('Ба ҳисоб аз', 'В аккаунте с')} ${fmtDate(u.createdAt)}</div>
        </div>
        <div class="card"><div class="card-title"><h3>📈 ${L('Прогресс обучения', 'Прогресс обучения')}</h3><b>${percent}%</b></div>
          <div style="height:10px;border-radius:99px;background:var(--line);overflow:hidden;margin:12px 0"><div style="height:100%;width:${percent}%;background:var(--primary);border-radius:99px"></div></div>
          <div class="grid-3" style="gap:8px"><div class="kpi" style="box-shadow:none"><div class="k-label">${L('Всего уроков', 'Всего уроков')}</div><div class="k-value">${progress.totalLessons}</div></div><div class="kpi" style="box-shadow:none"><div class="k-label">${L('Завершено', 'Завершено')}</div><div class="k-value">${progress.completedLessons}</div></div><div class="kpi" style="box-shadow:none"><div class="k-label">${L('В процессе', 'В процессе')}</div><div class="k-value">${progress.inProgressCount}</div></div></div>
        </div>
        <div class="card"><div class="card-title"><h3>📖 ${L('Незавершённые уроки', 'Незавершённые уроки')}</h3></div>${drafts || `<div class="empty">${L('Шумо ҳоло дарси нотамом надоред.', 'У вас пока нет незавершённых уроков.')}</div>`}</div>
        <div class="card"><div class="card-title"><h3>${L('Маълумоти шахсӣ', 'Личные данные')}</h3></div>
          <form id="profile-form" class="stack">
            <div class="field"><label for="profile-name">${L('Ном', 'Имя')}</label><input class="input" id="profile-name" name="name" value="${esc(u.name)}" maxlength="60" required></div>
            <div class="field"><label for="profile-email">Email</label><input class="input" id="profile-email" value="${esc(u.email)}" disabled></div>
            <div class="field"><label for="profile-lang">${L('Забони интерфейс', 'Язык интерфейса')}</label><select class="input" id="profile-lang" name="preferredLang"><option value="tg" ${u.preferredLang === 'tg' ? 'selected' : ''}>Тоҷикӣ</option><option value="ru" ${u.preferredLang === 'ru' ? 'selected' : ''}>Русский</option></select></div>
            <div><button class="btn btn-dark" type="submit">${L('Нигоҳ доштан', 'Сохранить')}</button></div>
          </form>
        </div>
        <div class="card"><div class="card-title"><h3>🔔 ${L('Ёдрасонии ҳаррӯза', 'Ежедневные напоминания')}</h3><span class="pill">Bao Reminder</span></div>
          <p class="small soft mb-2">${L('Бао ҳар рӯз дар вақти интихобшуда ба шумо хотиррасон мекунад, ки омӯзиши забони чиниро идома диҳед.', 'Bao будет каждый день напоминать продолжить изучение китайского языка.')}</p>
          <div class="field"><label for="bao-reminder-time">${L('Вақти ёдрасонӣ', 'Время напоминания')}</label><input class="input" id="bao-reminder-time" type="time" value="${esc(pushSettings.reminderTime || '20:00')}"></div>
          <div class="row wrap"><button class="btn btn-primary" type="button" data-action="toggle-push-reminders">${pushSubscribed ? L('Хомӯш кардани огоҳиномаҳо', 'Отключить уведомления') : L('Фаъол кардани огоҳиномаҳо', 'Включить уведомления')}</button>${pushSubscribed ? `<button class="btn btn-ghost" type="button" data-action="save-push-time">${L('Сохранить время', 'Сохранить время')}</button>` : ''}</div>
          <p class="tiny muted mt-2">${L('Вақт аз рӯи минтақаи вақти дастгоҳи шумо ҳисоб мешавад.', 'Время рассчитывается по часовому поясу вашего устройства.')}</p>
        </div>
        <div class="card voice-settings-card"><div class="card-title"><h3>🔊 ${L('Танзимоти овоз', 'Настройки голоса')}</h3><span class="pill">Chinese · Mandarin</span></div>
          <p class="small soft mb-2">${L('Овози мувофиқро аз овозҳои дар телефон ё браузери шумо мавҷудбуда интихоб кунед.', 'Выберите подходящий голос из голосов, доступных на телефоне или в браузере.')}</p>
          <div class="field"><label for="bao-voice-select">${L('Овози чинӣ', 'Китайский голос')}</label><select class="input" id="bao-voice-select" data-change="bao-voice-select"><option value="">Автоматӣ</option></select></div>
          <div class="field mt-2"><label for="bao-voice-style">${L('Услуби овоз', 'Стиль голоса')}</label><select class="input" id="bao-voice-style" data-change="bao-voice-style">
            <option value="natural" ${voiceStyleId() === 'natural' ? 'selected' : ''}>${L('Табиӣ', 'Естественный')}</option>
            <option value="teacher" ${voiceStyleId() === 'teacher' ? 'selected' : ''}>${L('Омӯзгор — оҳиста ва равшан', 'Учитель — медленно и чётко')}</option>
            <option value="bright" ${voiceStyleId() === 'bright' ? 'selected' : ''}>${L('Шод ва зинда', 'Бодрый и выразительный')}</option>
            <option value="calm" ${voiceStyleId() === 'calm' ? 'selected' : ''}>${L('Ором ва нарм', 'Спокойный и мягкий')}</option>
            <option value="custom" ${voiceStyleId() === 'custom' ? 'selected' : ''}>${L('Фармоишӣ', 'Пользовательский')}</option>
          </select></div>
          <div class="field mt-2"><label for="bao-voice-rate">${L('Суръати талаффуз', 'Скорость произношения')} <b id="bao-voice-rate-value">${getVoiceSettings().rate.toFixed(2)}×</b></label><input class="voice-rate" id="bao-voice-rate" data-change="bao-voice-rate" type="range" min="0.6" max="1.2" step="0.05" value="${getVoiceSettings().rate}"></div>
          <div class="row wrap mt-3"><button class="btn btn-primary" type="button" data-action="voice-test">▶ ${L('Санҷидани овоз', 'Проверить голос')}</button><button class="btn btn-ghost" type="button" data-action="voice-stop">■ ${L('Қатъ кардан', 'Остановить')}</button></div>
          <p class="tiny muted mt-2" id="bao-voice-note">${L('Рӯйхати овозҳо бор карда мешавад…', 'Загружаем доступные голоса…')}</p>
        </div>
        <div class="card"><div class="card-title"><h3>${L('Иваз кардани рамз', 'Смена пароля')}</h3></div><form id="password-form" class="stack">
          <div class="field"><label for="pw-current">${L('Рамзи кунунӣ', 'Текущий пароль')}</label><input class="input" id="pw-current" name="currentPassword" type="password" autocomplete="current-password" required></div>
          <div class="field"><label for="pw-new">${L('Рамзи нав (ҳадди ақал 8 аломат)', 'Новый пароль (минимум 8 символов)')}</label><input class="input" id="pw-new" name="newPassword" type="password" autocomplete="new-password" minlength="8" required></div>
          <div><button class="btn btn-ghost" type="submit">${L('Иваз кардани рамз', 'Изменить пароль')}</button></div></form></div>
      </div>
      <div class="stack gap-lg">${membershipCardHTML(me)}
        <div class="card"><div class="card-title"><h3>${L('Последняя учебная активность', 'Последняя учебная активность')}</h3></div>${recent || `<div class="empty">${L('Фаъолияти омӯзишӣ ҳоло нест.', 'Учебной активности пока нет.')}</div>`}</div>
        <div class="card"><div class="card-title"><h3>${L('Огоҳиномаҳо', 'Уведомления')}</h3>${(me.notifications || []).some((n) => !n.readAt) ? `<button class="btn btn-ghost btn-sm" data-action="read-notifications">${L('Хондам', 'Прочитано')}</button>` : ''}</div>${notifs}</div>
        <button class="btn btn-danger btn-block" data-action="logout">${L('Баромад аз ҳисоб', 'Выйти из аккаунта')}</button>
      </div>
    </div>${ceoContactHTML(me.manualPayment, u.email)}`;
}

/* ---------- admin ---------- */
function payStatusLabel(status) {
  return { succeeded: L('Бомуваффақият', 'Успешно'), failed: L('Ноком', 'Ошибка'), pending: L('Дар интизорӣ', 'Ожидает'), refunded: L('Баргардонидашуда', 'Возврат'), disputed: L('Баҳс', 'Спор') }[status] || status;
}
function payStatusClass(status) { return { succeeded: 'green', failed: 'red', pending: 'amber', refunded: 'blue', disputed: 'red' }[status] || ''; }
async function screenAdmin() {
  if (!state.me?.isAdmin) return `<div class="card"><div class="empty"><b>${L('Дастрасӣ нест', 'Доступ запрещён')}</b>${L('Ин бахш танҳо барои соҳиби платформа (qnabibullo@gmail.com) аст.', 'Этот раздел только для владельца платформы (qnabibullo@gmail.com).')}</div></div>`;
  const tab = ADMIN_TABS.some((t) => t[0] === state.adminTab) ? state.adminTab : 'overview';
  let data = null;
  if (tab === 'overview') { const [ov, req] = await Promise.all([api('/api/admin/overview'), api('/api/admin/payment-requests?status=pending')]); data = { ov, pendingRequests: req.requests || [], requestCounts: req.counts }; }
  else if (tab === 'students') {
    if (state.adminStudentView) data = await api('/api/admin/students/' + state.adminStudentView);
    else data = await api('/api/admin/students?search=' + encodeURIComponent(state.adminStudentSearch || '') + '&filter=' + encodeURIComponent(state.adminStudentFilter || 'all'));
  }
  else if (tab === 'subscriptions') {
    const [subs, grants] = await Promise.all([api('/api/admin/subscriptions'), api('/api/admin/grants?status=' + encodeURIComponent(state.adminGrantStatus || ''))]);
    data = { subscriptions: subs.subscriptions || [], grants: grants.grants || [], summary: grants.summary || {} };
  }
  else if (tab === 'payments') {
    const [pay, req, po] = await Promise.all([
      api('/api/admin/payments?status=' + encodeURIComponent(state.paymentFilter || '') + '&limit=300'),
      api('/api/admin/payment-requests?status=' + encodeURIComponent(state.adminRequestFilter || '')),
      api('/api/admin/payouts'),
    ]);
    data = { payments: pay.payments || [], requests: req.requests || [], requestCounts: req.counts, payouts: po };
  }
  else if (tab === 'lessons') {
    if (state.adminSub.lessons === 'vocab') {
      const f = state.adminVocabFilter; const params = new URLSearchParams({ curriculum: f.curriculum, page: String(f.page), limit: '12' });
      if (f.level) params.set('level', f.level); if (f.search) params.set('search', f.search);
      data = await api('/api/admin/vocabulary?' + params.toString());
    } else {
      const f = state.adminLessonFilter;
      data = await api('/api/admin/lessons?curriculum=' + encodeURIComponent(f.curriculum) + (f.level ? '&level=' + encodeURIComponent(f.level) : ''));
      data.lessonDetail = state.lessonEdit ? (await api('/api/admin/lessons/' + state.lessonEdit)).lesson : null;
      if (data.lessonDetail && state.lessonWordsFor !== state.lessonEdit) {
        state.lessonWords = data.lessonDetail.words.map((w) => ({ id: w.id, hanzi: w.hanzi, pinyin: w.pinyin, ru: w.ru || '', tg: w.tg || '', en: w.en || '' }));
        state.lessonWordsFor = state.lessonEdit;
        state.lessonWordSearch = ''; state.lessonWordResults = [];
      }
    }
  }
  else if (tab === 'levels') data = await api('/api/admin/levels?curriculum=' + encodeURIComponent(state.adminLevelsCurriculum));
  else if (tab === 'analytics') data = await api('/api/admin/analytics?curriculum=' + encodeURIComponent(state.adminAnalyticsCurriculum));
  else if (tab === 'audit') data = await api('/api/admin/audit');
  else if (tab === 'settings') {
    const [settings, twoFa, audit] = await Promise.all([api('/api/admin/settings'), api('/api/admin/security/2fa'), api('/api/admin/audit')]);
    data = { ...settings, twoFactor: twoFa, audit };
  }
  state.adminData = data;
  return adminHTML(tab, data);
}
const ADMIN_TABS = [
  ['overview', '📊', 'Умумӣ', 'Обзор'], ['students', '👥', 'Донишҷӯён', 'Студенты'], ['subscriptions', '✦', 'Обунаҳо', 'Подписки'], ['payments', '💳', 'Пардохтҳо', 'Платежи'],
  ['lessons', '📚', 'Дарсҳо', 'Уроки'], ['levels', '🎓', 'Зинаҳои HSK', 'Уровни HSK'], ['analytics', '📈', 'Аналитика', 'Аналитика'], ['audit', '🧾', 'Audit Logs', 'Журнал аудита'], ['settings', '⚙️', 'Танзимот', 'Настройки'],
];
function adminHTML(tab, data) {
  const tabs = ADMIN_TABS.map(([id, ic, tg, ru]) => `<button class="admin-tab ${tab === id ? 'active' : ''}" data-action="admin-tab" data-tab="${id}">${ic} ${esc(L(tg, ru))}</button>`).join('');
  let body = '';
  if (tab === 'overview') body = adminOverviewOwnerHTML(data);
  else if (tab === 'students') body = adminStudentsHTML(data);
  else if (tab === 'subscriptions') body = adminSubscriptionsTabHTML(data);
  else if (tab === 'payments') body = adminPaymentsTabHTML(data);
  else if (tab === 'lessons') body = adminLessonsTabHTML(data);
  else if (tab === 'levels') body = adminLevelsHTML(data);
  else if (tab === 'analytics') body = adminAnalyticsHTML(data);
  else if (tab === 'audit') body = adminAuditHTML(data);
  else if (tab === 'settings') body = adminSettingsTabHTML(data);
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
      <div class="kpi"><div class="k-label">${L('Premium фаъол', 'Активных Premium')}</div><div class="k-value">${o.premiumStudents ?? 0}</div><div class="k-sub">${L('пардохт', 'платных')}: ${o.paidPremiumStudents ?? 0} · ${L('дастӣ', 'вручную')}: ${o.manualPremiumStudents ?? 0}</div></div>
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
    <div class="card mt-3"><div class="card-title"><h3>${L('Ҳолати интегратсияҳо', 'Статус интеграций')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="settings" data-sub="providers">${L('Танзимот', 'Настройки')} →</button></div><div class="status-list">
      <div class="status-row"><span class="k">Paddle Billing</span><span class="v">${providers.paddle?.configured ? `✓ ${L('Тайёр', 'Готов')} · ${providers.paddle.environment}` : L('Интизори танзим', 'Ожидает настройки')}</span></div>
      <div class="status-row"><span class="k">Alif Acquiring</span><span class="v">${providers.alif?.configured ? `${L('Калидҳо ворид шудаанд', 'Ключи указаны')} · ${providers.alif.environment}` : L('Интизори танзим', 'Ожидает настройки')} · ${L('такрорӣ ғайрифаъол', 'recurring выключен')}</span></div>
    </div></div>`;
}
function planLabel(type) {
  return { 'paid': L('Пардохтӣ', 'Платный'), 'manual': L('Дастӣ', 'Вручную'), 'paid+manual': L('Пардохтӣ + дастӣ', 'Платный + вручную'), 'free': 'Free' }[type] || type || 'Free';
}
function adminStudentsHTML(data) {
  if (state.adminStudentView) return adminStudentDetailHTML(data);
  const users = data.users || []; const c = data.counts || {};
  const filterOpts = [['all', `${L('Ҳама', 'Все')} (${c.all ?? data.total ?? 0})`], ['premium', `Premium (${c.premium ?? 0})`], ['free', `Free (${c.free ?? 0})`], ['manual', `${L('Дастӣ', 'Вручную')} (${c.manual ?? 0})`], ['paid', `${L('Пардохтӣ', 'Платные')} (${c.paid ?? 0})`], ['blocked', `${L('Баста', 'Заблокированные')} (${c.blocked ?? 0})`]];
  const rows = users.map((u) => {
    const open = state.adminPremiumFor === u.id;
    const defaultExpiry = new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10);
    const expVal = state.adminExpiryDraft[u.id] ?? (u.currentPeriodEnd ? String(u.currentPeriodEnd).slice(0, 10) : defaultExpiry);
    const blocked = u.accountStatus === 'blocked';
    const hasManual = u.manualStatus === 'active' || u.manualStatus === 'paused';
    const main = `<tr>
      <td>${esc(u.name)}<span class="sub">${esc(u.email)}</span></td>
      <td>${blocked ? `<span class="badge red">${L('Баста', 'Заблокирован')}</span>` : `<span class="badge green">${L('Фаъол', 'Активен')}</span>`}<div class="mt-1"><button class="btn btn-ghost btn-sm" data-action="${blocked ? 'admin-student-unblock' : 'admin-student-block'}" data-id="${u.id}" data-email="${esc(u.email)}">${blocked ? L('Кушодан', 'Разблокировать') : L('Бастан', 'Заблокировать')}</button></div></td>
      <td><span class="badge ${u.planType === 'free' ? '' : 'gold'}">${esc(planLabel(u.planType))}</span> ${statusBadge(u.subscriptionStatus)}${u.premiumStart ? `<span class="sub">${L('Оғоз', 'Начало')}: ${fmtDate(u.premiumStart)}</span>` : ''}${u.premiumEnd ? `<span class="sub">${L('Анҷом', 'Окончание')}: ${fmtDate(u.premiumEnd)}</span>` : ''}${u.manualStatus === 'paused' ? `<span class="sub">${L('Дастӣ боздошт шудааст', 'Ручной приостановлен')}</span>` : ''}</td>
      <td class="num">${u.xp}<span class="sub">${u.completedLessons} ${L('дарс', 'уроков')}</span></td>
      <td>${fmtDate(u.createdAt)}</td>
      <td><div class="row wrap" style="gap:6px"><button class="btn btn-ghost btn-sm" data-action="admin-student-view" data-id="${u.id}">📈 ${L('Пешравӣ', 'Прогресс')}</button><button class="btn ${open ? 'btn-primary' : 'btn-ghost'} btn-sm" data-action="admin-student-open" data-id="${u.id}">✦ Premium</button></div></td>
    </tr>`;
    if (!open) return main;
    return main + `<tr class="edit-row"><td colspan="6"><div class="panel-grid">
      <div><b>${L('Додани Premium аз ҳозир', 'Выдать Premium с текущего момента')}</b><div class="row mt-1" style="gap:6px"><input class="input" type="number" min="1" max="3650" value="30" data-student-days="${u.id}" style="max-width:100px" aria-label="days"><button class="btn btn-primary btn-sm" data-action="admin-student-activate" data-id="${u.id}">${L('Додан', 'Выдать')}</button></div><span class="tiny muted">${L('Рӯзҳо аз ҳозир', 'Дней с текущего момента')}</span></div>
      <div><b>${L('Санаи анҷоми гранти дастӣ', 'Дата окончания ручного Premium')}</b><div class="row mt-1" style="gap:6px"><input class="input" type="date" data-student-expiry="${u.id}" value="${esc(expVal)}" style="max-width:170px"><button class="btn btn-dark btn-sm" data-action="admin-student-set-expiry" data-id="${u.id}">${L('Нигоҳ доштани сана', 'Сохранить дату')}</button></div></div>
      <div><b>${L('Бозхонди гранти дастӣ', 'Отозвать ручной Premium')}</b><p class="small soft">${L('Обунаи пардохтӣ тағйир намеёбад.', 'Платная подписка не изменится.')}</p><button class="btn btn-danger btn-sm" data-action="admin-student-deactivate" data-id="${u.id}" ${hasManual ? '' : 'disabled'}>${L('Бозхондан', 'Отозвать')}</button></div>
      <div><b>${L('Бозгашт ба Free', 'Вернуть на Free')}</b><p class="small soft">${L('Ҳама грантҳо ва обунаҳои фаъолро мебандад.', 'Закрывает все гранты и активные подписки.')}</p><button class="btn btn-danger btn-sm" data-action="admin-student-return-free" data-id="${u.id}" data-email="${esc(u.email)}" ${u.premium || u.subscriptionStatus !== 'free' ? '' : 'disabled'}>${L('Бозгашт ба Free', 'Вернуть на Free')}</button></div>
    </div></td></tr>`;
  }).join('');
  return `<div class="card"><div class="card-title"><h3>${L('Донишҷӯён', 'Студенты')} · ${data.total ?? 0}</h3><div class="row wrap"><select class="input" style="width:auto;padding:7px 10px;font-size:13px" data-change="admin-student-filter">${filterOpts.map(([v, l]) => `<option value="${v}" ${state.adminStudentFilter === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><form id="admin-student-search-form" class="search-box"><input class="input" id="admin-student-search" type="search" value="${esc(state.adminStudentSearch || '')}" placeholder="${L('Ҷустуҷӯ аз рӯи email ё ном…', 'Поиск по email или имени…')}"><button class="btn btn-dark btn-sm" type="submit">${L('Ҷустуҷӯ', 'Найти')}</button></form></div></div>
    ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Донишҷӯ', 'Студент')}</th><th>${L('Ҳисоб', 'Аккаунт')}</th><th>${L('Обуна', 'Подписка')}</th><th class="num">XP / ${L('Дарсҳо', 'Уроки')}</th><th>${L('Бақайдгирӣ', 'Регистрация')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Донишҷӯён ёфт нашуданд', 'Студенты не найдены')}</b>${L('Ҷустуҷӯ ё филтрро тағйир диҳед.', 'Измените поиск или фильтр.')}</div>`}
  </div>`;
}
function adminStudentDetailHTML(data) {
  const u = data.student || {}; const p = data.progress || {}; const sub = data.subscription || {};
  const recent = (p.recent || []).map((r) => `<tr><td>HSK ${r.level} · ${L('Дарс', 'Урок')} ${r.lessonNo}<span class="sub">${esc(r.title?.[state.lang] || r.title?.ru || '')}</span></td><td class="num">${r.bestScore}%<span class="sub">${L('Охирин', 'Последний')}: ${r.lastScore}%</span></td><td class="num">${r.attempts}</td><td>${r.completed ? `<span class="badge green">✓ ${fmtDate(r.completedAt)}</span>` : `<span class="badge amber">${L('Нопурра', 'Не завершён')}</span>`}</td><td>${fmtDate(r.updatedAt, true)}</td></tr>`).join('');
  const hist = (data.subscriptionHistory || []).map((s) => `<tr><td>${esc(providerLabel(s.provider))}</td><td><span class="badge ${statusClass(s.status)}">${esc(statusLabel(s.status))}</span></td><td>${s.currentPeriodStart ? fmtDate(s.currentPeriodStart) : '—'} — ${s.currentPeriodEnd ? fmtDate(s.currentPeriodEnd) : '—'}</td><td>${s.cancelAtPeriodEnd ? L('Бекор мешавад', 'Отменяется') : '—'}</td></tr>`).join('');
  const pays = (data.payments || []).map((x) => `<tr><td>${fmtDate(x.paidAt || x.createdAt, true)}<span class="sub">#${x.id}</span></td><td class="num">${money(x.amountCents, x.currency)}</td><td>${esc(providerLabel(x.provider))}</td><td><span class="badge ${payStatusClass(x.status)}">${esc(payStatusLabel(x.status))}</span></td></tr>`).join('');
  const reqs = (data.requests || []).map((r) => `<tr><td>${fmtDate(r.createdAt, true)}</td><td class="num">${money(r.amountCents, r.currency)}</td><td>${esc(r.method || '—')}</td><td><span class="badge ${r.status === 'approved' ? 'green' : r.status === 'rejected' ? 'red' : 'amber'}">${esc(proofStatusLabel(r.status))}</span>${r.reviewNote ? `<span class="sub">${esc(r.reviewNote)}</span>` : ''}</td></tr>`).join('');
  const grantRows = (data.grantHistory || []).map((g) => `<tr><td><span class="badge ${statusClass(g.status)}">${esc(statusLabel(g.status))}</span></td><td>${esc(g.plan)}</td><td>${g.startsAt ? fmtDate(g.startsAt) : '—'} — ${g.expiresAt ? fmtDate(g.expiresAt) : '—'}</td><td class="num">${g.durationDays ?? '—'}</td><td>${g.note ? esc(g.note) : '—'}<span class="sub">${fmtDate(g.createdAt, true)}</span></td></tr>`).join('');
  const accessLabels = { owner: L('Соҳиб', 'Владелец'), paid: L('Обунаи пардохтӣ', 'Платная подписка'), manual: L('Гранти дастӣ', 'Ручной грант'), free_mode: L('Давраи ройгон', 'Свободный режим'), none: 'Free' };
  return `<div class="row between wrap mb-2"><button class="btn btn-ghost btn-sm" data-action="admin-student-back">← ${L('Бозгашт ба рӯйхат', 'Назад к списку')}</button><div class="row wrap" style="gap:6px"><button class="btn ${u.status === 'blocked' ? 'btn-primary' : 'btn-ghost'} btn-sm" data-action="${u.status === 'blocked' ? 'admin-student-unblock' : 'admin-student-block'}" data-id="${u.id}" data-email="${esc(u.email)}">${u.status === 'blocked' ? '🔓 ' + L('Кушодан', 'Разблокировать') : '🚫 ' + L('Бастан', 'Заблокировать')}</button><button class="btn btn-danger btn-sm" data-action="admin-student-return-free" data-id="${u.id}" data-email="${esc(u.email)}" ${data.premium ? '' : 'disabled'}>${L('Бозгашт ба Free', 'Вернуть на Free')}</button><button class="btn btn-primary btn-sm" data-action="admin-student-premium-from-detail" data-id="${u.id}">✦ ${L('Идора кардани Premium', 'Управлять Premium')}</button></div></div>
  <div class="card"><div class="profile-head"><div class="avatar lg">${esc((u.name || 'S').trim().charAt(0).toUpperCase())}</div><div class="grow"><h3 style="font-family:var(--display);font-size:18px">${esc(u.name)}</h3><div class="small muted">${esc(u.email)}</div><div class="row mt-1" style="gap:6px"><span class="badge ${u.status === 'blocked' ? 'red' : 'green'}">${u.status === 'blocked' ? L('Ҳисоб баста', 'Аккаунт заблокирован') : L('Ҳисоб фаъол', 'Аккаунт активен')}</span>${statusBadge(sub.status || 'free')}${sub.currentPeriodEnd ? `<span class="badge">${L('То', 'До')}: ${fmtDate(sub.currentPeriodEnd)}</span>` : ''}${data.premium ? `<span class="badge gold">Premium · ${esc(accessLabels[data.accessSource] || data.accessSource || '')}</span>` : ''}</div></div><div class="tiny muted">${L('Бақайдгирӣ', 'Регистрация')}: ${fmtDate(u.createdAt)}${u.lastLoginAt ? `<br>${L('Охирин вуруд', 'Последний вход')}: ${fmtDate(u.lastLoginAt, true)}` : ''}</div></div>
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
  <div class="card mt-3"><div class="card-title"><h3>${L('Таърихи грантҳои дастӣ', 'История ручных грантов')}</h3><span class="pill">${(data.grantHistory || []).length}</span></div>
    ${grantRows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Ҳолат', 'Статус')}</th><th>${L('Нақша', 'План')}</th><th>${L('Давра', 'Период')}</th><th class="num">${L('Рӯзҳо', 'Дней')}</th><th>${L('Комментарий', 'Комментарий')}</th></tr></thead><tbody>${grantRows}</tbody></table></div>` : `<div class="empty">${L('Грантҳои дастӣ нестанд', 'Ручных грантов нет')}</div>`}
  </div>
  <div class="grid-2 mt-3">
    <div class="card"><div class="card-title"><h3>${L('Таърихи обунаҳо', 'История подписок')}</h3></div>${hist ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Провайдер', 'Провайдер')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Давра', 'Период')}</th><th></th></tr></thead><tbody>${hist}</tbody></table></div>` : `<div class="empty">${L('Обуна нест', 'Подписок нет')}</div>`}</div>
    <div class="card"><div class="card-title"><h3>${L('Пардохтҳо', 'Платежи')}</h3></div>${pays ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Сана', 'Дата')}</th><th class="num">${L('Маблағ', 'Сумма')}</th><th>${L('Провайдер', 'Провайдер')}</th><th>${L('Ҳолат', 'Статус')}</th></tr></thead><tbody>${pays}</tbody></table></div>` : `<div class="empty">${L('Пардохт нест', 'Платежей нет')}</div>`}</div>
  </div>
  ${(data.requests || []).length ? `<div class="card mt-3"><div class="card-title"><h3>${L('Дархостҳои пардохт', 'Заявки на оплату')}</h3></div><div class="table-wrap"><table class="data"><thead><tr><th>${L('Фиристод', 'Отправлено')}</th><th class="num">${L('Маблағ', 'Сумма')}</th><th>${L('Тарз', 'Способ')}</th><th>${L('Ҳолат', 'Статус')}</th></tr></thead><tbody>${reqs}</tbody></table></div></div>` : ''}`;
}
function adminManualPaymentFormHTML() {
  const today = new Date().toISOString().slice(0, 10);
  return `<form id="admin-manual-payment-form" class="card mt-3">
    <div class="card-title"><h3>MANUAL PAYMENTS · ${L('Записать оплату из WhatsApp', 'Записать оплату из WhatsApp')}</h3><span class="pill">$6.50 · 30 Days</span></div>
    <p class="small soft mb-2">${L('Если клиент прислал подтверждение в WhatsApp, запишите платёж по email ученика. Статус станет Payment Received; затем проверьте и выдайте Premium.', 'Если клиент прислал подтверждение в WhatsApp, запишите платёж по email ученика. Статус станет Payment Received; затем проверьте и выдайте Premium.')}</p>
    <div class="form-grid">
      <div class="field"><label for="manual-email">Email ${L('клиента', 'клиента')} *</label><input class="input" id="manual-email" name="email" type="email" required placeholder="student@example.com" autocomplete="off"></div>
      <div class="field"><label for="manual-paid-at">${L('Дата получения платежа', 'Дата получения платежа')} *</label><input class="input" id="manual-paid-at" name="paidAt" type="date" value="${today}" max="${today}" required></div>
      <div class="field"><label for="manual-method">${L('Способ оплаты', 'Способ оплаты')} *</label><select class="input" id="manual-method" name="method"><option value="WhatsApp / банковский перевод">WhatsApp / банковский перевод</option><option value="Korti Milli">Korti Milli</option><option value="Alif">Alif</option><option value="Visa">Visa</option><option value="Mastercard">Mastercard</option><option value="Bank transfer">Bank transfer</option><option value="Cash">Cash</option><option value="Other">Other</option></select></div>
      <div class="field full"><label for="manual-proof">${L('Подтверждение (ссылка/текст из WhatsApp)', 'Подтверждение (ссылка/текст из WhatsApp)')}</label><input class="input" id="manual-proof" name="proofNote" maxlength="500" placeholder="${L('Например: чек №…, скриншот отправлен в WhatsApp', 'Например: чек №…, скриншот отправлен в WhatsApp')}"></div>
    </div>
    <div class="row mt-3"><button class="btn btn-dark" type="submit">+ ${L('Записать платёж', 'Записать платёж')}</button><span class="tiny muted">${L('Сумма фиксированная: $6.50 USD. Premium не активируется автоматически.', 'Сумма фиксированная: $6.50 USD. Premium не активируется автоматически.')}</span></div>
  </form>`;
}
function adminPaymentsOwnerHTML({ payments = [], requests = [], requestCounts = {} }) {
  const cur = state.adminRequestFilter || '';
  const reqOpts = [['', 'Все'], ['pending', 'Pending'], ['payment_received', 'Payment Received'], ['verified', 'Verified'], ['premium_activated', 'Premium Activated'], ['rejected', 'Rejected']];
  const reqRows = requests.map((r) => {
    let actions = '—';
    if (r.status === 'pending') actions = `<div class="row wrap" style="gap:6px"><button class="btn btn-primary btn-sm" data-action="admin-request-received" data-id="${r.id}">💵 Payment Received</button><button class="btn btn-danger btn-sm" data-action="admin-request-reject" data-id="${r.id}">Reject</button></div>`;
    else if (r.status === 'payment_received') actions = `<div class="row wrap" style="gap:6px"><button class="btn btn-primary btn-sm" data-action="admin-request-verify" data-id="${r.id}">✓ Verified</button><button class="btn btn-danger btn-sm" data-action="admin-request-reject" data-id="${r.id}">Reject</button></div>`;
    else if (r.status === 'verified') actions = `<div class="row wrap" style="gap:6px;align-items:center"><input class="input" type="number" min="1" max="3650" value="${r.durationDays || 30}" id="req-days-${r.id}" style="max-width:78px" aria-label="days"><button class="btn btn-primary btn-sm" data-action="admin-request-activate" data-id="${r.id}" data-renew="${r.premiumActive ? 'true' : 'false'}">${r.premiumActive ? '↻ Renew Premium' : '✦ Grant Premium'}</button><button class="btn btn-danger btn-sm" data-action="admin-request-reject" data-id="${r.id}">Reject</button></div>`;
    return `<tr>
      <td>${r.hasScreenshot ? `<a href="/api/admin/payment-requests/${r.id}/screenshot" target="_blank" rel="noopener" title="Открыть скриншот"><img class="proof-thumb" src="/api/admin/payment-requests/${r.id}/screenshot" alt="proof" loading="lazy"></a>` : '<span class="muted">—</span>'}</td>
      <td>${esc(r.userName || '')}<span class="sub">${esc(r.userEmail || r.email || '')}</span></td>
      <td class="num"><b>${money(r.amountCents, r.currency)}</b><span class="sub">${esc(r.currency || 'USD')} · ${esc(r.method || '—')}</span></td>
      <td>${r.paidAt ? fmtDate(r.paidAt) : '—'}<span class="sub">Получено: ${r.paymentReceivedAt ? fmtDate(r.paymentReceivedAt, true) : '—'}</span>${r.activatedAt ? `<span class="sub">Активация: ${fmtDate(r.activatedAt, true)}</span>` : ''}</td>
      <td>${r.note ? esc(r.note) : '—'}<span class="sub">Отправлено: ${fmtDate(r.createdAt, true)}</span>${r.note ? `<span class="sub">Подтверждение: ${esc(r.note)}</span>` : ''}</td>
      <td><span class="badge ${proofStatusClass(r.status)}">${esc(proofStatusLabel(r.status))}</span>${r.reviewNote ? `<span class="sub">${esc(r.reviewNote)}</span>` : ''}${r.premiumExpiresAt ? `<span class="sub">Premium до: ${fmtDate(r.premiumExpiresAt)}</span>` : ''}</td>
      <td><span class="badge ${r.premiumActive ? 'green' : (r.premiumStatus === 'PREMIUM EXPIRED' ? 'amber' : '')}">${esc(r.premiumStatus || 'FREE')}</span></td>
      <td>${actions}</td>
    </tr>`;
  }).join('');
  const payCur = state.paymentFilter || '';
  const payOpts = [['', L('Ҳама', 'Все')], ['succeeded', payStatusLabel('succeeded')], ['failed', payStatusLabel('failed')], ['pending', payStatusLabel('pending')], ['refunded', payStatusLabel('refunded')], ['disputed', payStatusLabel('disputed')]];
  return `<div class="card"><div class="card-title"><h3>MANUAL PAYMENTS · ${L('Ручные платежи', 'Ручные платежи')} · ${requestCounts.total ?? requests.length}</h3><div class="row wrap"><span class="pill">Pending: ${requestCounts.pending ?? 0}</span><span class="pill">Payment Received: ${requestCounts.payment_received ?? 0}</span><span class="pill">Verified: ${requestCounts.verified ?? 0}</span><span class="pill">Activated: ${requestCounts.premium_activated ?? 0}</span><select class="input" style="width:auto;padding:7px 10px;font-size:13px" data-change="admin-request-filter">${reqOpts.map(([v, l]) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div></div>
    ${reqRows ? `<div class="table-wrap"><table class="data"><thead><tr><th>Подтверждение</th><th>Клиент</th><th>Сумма / способ</th><th>Дата оплаты</th><th>Подтверждение оплаты</th><th>Статус платежа</th><th>Статус Premium</th><th>Действия</th></tr></thead><tbody>${reqRows}</tbody></table></div>` : `<div class="empty"><b>Заявок пока нет</b>Запишите оплату из WhatsApp или дождитесь загрузки скриншота учеником.</div>`}
    <div class="tiny muted mt-2">Скриншот клиента не активирует Premium автоматически. Только главный администратор подтверждает оплату: Pending → Payment Received → Verified → Grant Premium / Renew Premium. При активном Premium продление добавляет 30 дней после текущей даты окончания.</div>
  </div>
  ${adminManualPaymentFormHTML()}
  <div class="card mt-3"><div class="card-title"><h3>${L('Таърихи пардохтҳо', 'История платежей')} · ${payments.length}</h3><div class="row wrap"><select class="input" style="width:auto;padding:7px 10px;font-size:13px" data-change="payment-filter">${payOpts.map(([v, l]) => `<option value="${v}" ${payCur === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><a class="btn btn-dark btn-sm" href="/api/admin/export/payments.csv${payCur ? '?status=' + encodeURIComponent(payCur) : ''}" download>⬇ CSV</a></div></div>${paymentsTableHTML(payments)}</div>`;
}
function adminSubtabsHTML(tab, items) {
  const cur = state.adminSub[tab] || items[0][0];
  return `<div class="row wrap mb-2" style="gap:6px">${items.map(([id, label]) => `<button class="btn ${cur === id ? 'btn-dark' : 'btn-ghost'} btn-sm" data-action="admin-subtab" data-tab="${tab}" data-sub="${id}">${esc(label)}</button>`).join('')}</div>`;
}
function grantPremiumFormHTML() {
  return `<form id="grant-premium-form" class="card">
    <div class="card-title"><h3>${L('Додани Premium аз рӯи email', 'Выдать Premium по email')}</h3><span class="pill">${L('Дастӣ', 'Вручную')}</span></div>
    <div class="form-grid">
      <div class="field"><label for="grant-email">Email ${L('донишҷӯ', 'ученика')} *</label><input class="input" id="grant-email" name="email" type="email" required placeholder="student@example.com" autocomplete="off"></div>
      <div class="field"><label for="grant-plan">${L('Нақша', 'План')}</label><select class="input" id="grant-plan" name="plan"><option value="Premium">Premium · HSK 1–6</option></select></div>
      <div class="field"><label for="grant-preset">${L('Суръати интихоб', 'Быстрый срок')}</label><select class="input" id="grant-preset" data-change="grant-preset"><option value="30">1 ${L('моҳ', 'месяц')} (30 ${L('рӯз', 'дней')})</option><option value="90">3 ${L('моҳ', 'месяца')} (90)</option><option value="180">6 ${L('моҳ', 'месяцев')} (180)</option><option value="365">12 ${L('моҳ', 'месяцев')} (365)</option><option value="custom">${L('Суръати дилхоҳ', 'Свой срок')}</option></select></div>
      <div class="field"><label for="grant-days">${L('Суръат, рӯзҳо', 'Срок, дней')} *</label><input class="input" id="grant-days" name="days" type="number" min="1" max="3650" value="30" required></div>
      <div class="field full"><label for="grant-note">${L('Комментарий (ихтиёрӣ)', 'Комментарий (необязательно)')}</label><input class="input" id="grant-note" name="note" maxlength="300" placeholder="${L('Масалан: пардохти нақдӣ, шартнома №…', 'Например: оплата наличными, договор №…')}"></div>
    </div>
    <div class="row between wrap mt-3"><button class="btn btn-primary" type="submit">✦ ${L('Додани Premium', 'Выдать Premium')}</button><span class="tiny muted" style="max-width:560px">${L('Premium-и дастӣ алоҳида аз обунаҳои пардохтӣ нигоҳ дошта мешавад. Санҷиши пардохтҳо ва webhook онро хомӯш намекунанд.', 'Ручной Premium хранится отдельно от платных подписок. Проверки платежей и webhook его не отключают.')}</span></div>
  </form>`;
}
function adminSubscriptionsTabHTML(data) {
  const grants = data.grants || []; const sum = data.summary || {};
  const statusOpts = [['', L('Ҳама', 'Все')], ['active', statusLabel('active')], ['paused', statusLabel('paused')], ['expired', statusLabel('expired')], ['revoked', statusLabel('revoked')]];
  const rows = grants.map((g) => {
    const active = g.status === 'active'; const paused = g.status === 'paused';
    const actions = active ? `<div class="row wrap" style="gap:6px"><button class="btn btn-ghost btn-sm" data-action="admin-grant-action" data-id="${g.id}" data-op="pause">⏸ ${L('Боздоштан', 'Приостановить')}</button><button class="btn btn-ghost btn-sm" data-action="admin-grant-action" data-id="${g.id}" data-op="extend" data-days="30">+30 ${L('рӯз', 'дн')}</button><button class="btn btn-danger btn-sm" data-action="admin-grant-action" data-id="${g.id}" data-op="revoke" data-email="${esc(g.userEmail || '')}">✕ ${L('Бекор кардан', 'Отозвать')}</button><div class="row" style="gap:4px"><input class="input" type="date" data-grant-expiry="${g.id}" value="${esc(String(g.expiresAt || '').slice(0, 10))}" style="max-width:150px;padding:6px 8px;font-size:12px"><button class="btn btn-dark btn-sm" data-action="admin-grant-expiry" data-id="${g.id}">${L('Сана', 'Дата')}</button></div></div>`
      : paused ? `<div class="row wrap" style="gap:6px"><button class="btn btn-primary btn-sm" data-action="admin-grant-action" data-id="${g.id}" data-op="resume">▶ ${L('Идома', 'Возобновить')}</button><button class="btn btn-ghost btn-sm" data-action="admin-grant-action" data-id="${g.id}" data-op="extend" data-days="30">+30 ${L('рӯз', 'дн')}</button><button class="btn btn-danger btn-sm" data-action="admin-grant-action" data-id="${g.id}" data-op="revoke" data-email="${esc(g.userEmail || '')}">✕ ${L('Бекор кардан', 'Отозвать')}</button></div>` : '—';
    return `<tr>
      <td>${esc(g.userName || '')}<span class="sub">${esc(g.userEmail || '')}</span></td>
      <td>${esc(g.plan || 'Premium')}</td>
      <td><span class="badge ${statusClass(g.status)}">${esc(statusLabel(g.status))}</span>${g.pausedAt ? `<span class="sub">${L('Боздошт', 'Пауза')}: ${fmtDate(g.pausedAt, true)}</span>` : ''}</td>
      <td>${g.startsAt ? fmtDate(g.startsAt) : '—'}<span class="sub">${L('Оғоз', 'Начало')}</span></td>
      <td>${g.expiresAt ? fmtDate(g.expiresAt) : '—'}<span class="sub">${L('Анҷом', 'Окончание')} · ${g.durationDays ?? '—'} ${L('рӯз', 'дн')}</span></td>
      <td>${g.note ? esc(g.note) : '—'}<span class="sub">${fmtDate(g.createdAt, true)}</span></td>
      <td>${actions}</td>
    </tr>`;
  }).join('');
  return `<div class="kpi-grid">
      <div class="kpi accent"><div class="k-label">${L('Дастии фаъол', 'Активных вручную')}</div><div class="k-value">${sum.active ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Боздоштшуда', 'Приостановлено')}</div><div class="k-value">${sum.paused ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Анҷомёфта', 'Истекло')}</div><div class="k-value">${sum.expired ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Бозхондашуда', 'Отозвано')}</div><div class="k-value">${sum.revoked ?? 0}</div></div>
    </div>
    <div class="mt-3">${grantPremiumFormHTML()}</div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Грантҳои дастии Premium', 'Ручные гранты Premium')} · ${grants.length}</h3><select class="input" style="width:auto;padding:7px 10px;font-size:13px" data-change="admin-grant-status">${statusOpts.map(([v, l]) => `<option value="${v}" ${state.adminGrantStatus === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>
      ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Донишҷӯ', 'Студент')}</th><th>${L('Нақша', 'План')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Оғоз', 'Начало')}</th><th>${L('Анҷом', 'Окончание')}</th><th>${L('Комментарий', 'Комментарий')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty">${L('Грантҳо нестанд', 'Грантов нет')}</div>`}
    </div>
    ${adminSubscriptionsOwnerHTML({ subscriptions: data.subscriptions || [] })}`;
}
function adminPaymentsTabHTML(data) {
  const sub = state.adminSub.payments || 'history';
  const tabs = adminSubtabsHTML('payments', [['history', 'MANUAL PAYMENTS'], ['payouts', L('Пардохтҳо ба ҳисоб', 'Выплаты на счёт')]]);
  return tabs + (sub === 'payouts' ? adminPayoutsHTML(data.payouts || {}) : adminPaymentsOwnerHTML(data));
}
function adminLessonsTabHTML(data) {
  const sub = state.adminSub.lessons || 'lessons';
  const tabs = adminSubtabsHTML('lessons', [['lessons', L('Идоракунии дарсҳо', 'Управление уроками')], ['vocab', L('Луғат', 'Словарь')]]);
  return tabs + (sub === 'vocab' ? adminVocabHTML(data) : adminCourseHTML(data));
}
function adminLevelsHTML(data) {
  const cur = data.curriculum || state.adminLevelsCurriculum;
  const levels = data.levels || []; const t = data.totals || {};
  const cards = levels.map((l) => `<div class="card mt-3"><div class="card-title"><h3>HSK ${l.level}</h3><span class="pill">${l.lessons} ${L('дарс', 'уроков')} · ${l.words} ${L('калима', 'слов')}</span></div>
    <div class="kpi-grid">
      <div class="kpi accent"><div class="k-label">Free / Premium</div><div class="k-value" style="font-size:20px">${l.free} / ${l.premium}</div><div class="k-sub">${L('кушода / пӯшида', 'открыто / закрыто')}</div></div>
      <div class="kpi"><div class="k-label">${L('Нашр', 'Публикация')}</div><div class="k-value" style="font-size:20px">${l.published} / ${l.hidden}</div><div class="k-sub">${L('нашршуда / пинҳон', 'опубликовано / скрыто')}</div></div>
      <div class="kpi"><div class="k-label">${L('Донишҷӯёни гузашта', 'Прошли ученики')}</div><div class="k-value">${l.studentsCompleted}</div><div class="k-sub">${l.completions} ${L('дарсҳои анҷомёфта', 'пройденных уроков')}</div></div>
      <div class="kpi"><div class="k-label">${L('Миёнаи баҳо', 'Средний балл')}</div><div class="k-value">${l.avgScore}%</div></div>
    </div>
    <div class="row wrap mt-3" style="gap:6px">
      <button class="btn btn-ghost btn-sm" data-action="admin-level-access" data-level="${l.level}" data-field="isPremium" data-value="false">🔓 ${L('Ҳамаро ройгон', 'Все бесплатно')}</button>
      <button class="btn btn-ghost btn-sm" data-action="admin-level-access" data-level="${l.level}" data-field="isPremium" data-value="true">🔒 ${L('Ҳамаро Premium', 'Все Premium')}</button>
      <button class="btn btn-ghost btn-sm" data-action="admin-level-access" data-level="${l.level}" data-field="isPublished" data-value="true">👁 ${L('Ҳамаро нашр', 'Опубликовать все')}</button>
      <button class="btn btn-danger btn-sm" data-action="admin-level-access" data-level="${l.level}" data-field="isPublished" data-value="false">🙈 ${L('Ҳамаро пинҳон', 'Скрыть все')}</button>
    </div></div>`).join('');
  return `<div class="card"><div class="card-title"><h3>${L('Зинаҳои HSK 1–6', 'Уровни HSK 1–6')}</h3><select class="input" style="width:auto;padding:8px 10px;font-size:13px" data-change="admin-levels-curriculum"><option value="3.0" ${cur === '3.0' ? 'selected' : ''}>HSK 3.0</option><option value="2.0" ${cur === '2.0' ? 'selected' : ''}>HSK 2.0</option></select></div>
    <p class="small soft">${L('Дастрасиро аз рӯи зина ба таври гурӯҳӣ идора кунед: ройгон/Premium ва нашр/пинҳон. Тағйирот дар ҳамон лаҳза ба база сабт мешаванд ва дар audit log сабт мегарданд.', 'Управляйте доступом по уровню целиком: бесплатно/Premium и опубликован/скрыт. Изменения сразу сохраняются в базе и записываются в audit log.')}</p>
    <div class="status-list"><div class="status-row"><span class="k">${L('Ҳамагӣ', 'Всего')}</span><span class="v">${t.lessons ?? 0} ${L('дарс', 'уроков')} · ${t.free ?? 0} Free · ${t.premium ?? 0} Premium · ${t.published ?? 0} ${L('нашршуда', 'опубликовано')} · ${t.hidden ?? 0} ${L('пинҳон', 'скрыто')}</span></div></div>
    <div class="tiny muted mt-2">${L('Статикии docs/ алоҳида аз нав сохта мешавад (npm run build:site).', 'Статическая сборка docs/ пересобирается отдельно (npm run build:site).')}</div></div>${cards}`;
}
function analyticsBarsHTML(daily) {
  const max = Math.max(1, ...daily.map((d) => d.count));
  return `<div class="chart">${daily.map((d) => `<div class="bar-col" title="${esc(d.date)} · ${d.count}"><div class="bar ${d.count ? '' : 'zero'}" style="height:${d.count ? Math.max(4, Math.round((d.count / max) * 100)) : 2}%"></div><span class="bar-label">${esc(d.date.slice(8, 10) + '.' + d.date.slice(5, 7))}</span></div>`).join('')}</div>`;
}
function adminAnalyticsHTML(data) {
  const s = data.students || {}; const l = data.learning || {}; const f = data.finance || {}; const daily = data.daily || {};
  const byLevel = (l.byLevel || []).map((x) => `<tr><td><b>HSK ${x.level}</b></td><td class="num">${x.lessons}</td><td class="num">${x.free} / ${x.premium}</td><td class="num">${x.studentsCompleted}</td><td class="num">${x.completions}</td><td class="num">${x.avgScore}%</td></tr>`).join('');
  const top = (l.topLessons || []).map((x) => `<tr><td><b>HSK ${x.level}</b><span class="sub">${L('Дарси', 'Урок')} ${x.lessonNo}</span></td><td>${esc(x.title?.[state.lang] || x.title?.ru || '')}</td><td class="num">${x.students}</td><td class="num">${x.avgScore}%</td></tr>`).join('');
  return `<div class="kpi-grid">
      <div class="kpi accent"><div class="k-label">${L('Ҳама донишҷӯён', 'Всего студентов')}</div><div class="k-value">${s.total ?? 0}</div><div class="k-sub">${L('баста', 'заблокировано')}: ${s.blocked ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Нав дар 30 рӯз', 'Новых за 30 дней')}</div><div class="k-value">${s.new30 ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Фаъол дар 7 рӯз', 'Активных за 7 дней')}</div><div class="k-value">${s.active7 ?? 0}</div><div class="k-sub">${L('бо прогресс дар дарсҳо', 'с прогрессом в уроках')}</div></div>
      <div class="kpi"><div class="k-label">Premium</div><div class="k-value">${s.premium ?? 0}</div><div class="k-sub">${L('пардохтӣ', 'платных')}: ${s.paidPremium ?? 0} · ${L('дастӣ', 'вручную')}: ${s.manualPremium ?? 0}</div></div>
      <div class="kpi"><div class="k-label">Free</div><div class="k-value">${s.free ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Табдил ба Premium', 'Конверсия в Premium')}</div><div class="k-value">${s.conversionRate ?? 0}%</div></div>
      <div class="kpi dark"><div class="k-label">${L('Даромад, ҳама', 'Выручка, всего')}</div><div class="k-value">${money(f.revenueAllCents ?? 0)}</div><div class="k-sub">${f.paymentsAll ?? 0} ${L('пардохт', 'платежей')}</div></div>
      <div class="kpi"><div class="k-label">${L('Даромад, 30 рӯз', 'Выручка, 30 дней')}</div><div class="k-value">${money(f.revenue30Cents ?? 0)}</div><div class="k-sub">${f.payments30 ?? 0} ${L('пардохт', 'платежей')}</div></div>
    </div>
    <div class="kpi-grid mt-3">
      <div class="kpi"><div class="k-label">${L('Дарсҳои нашршуда', 'Опубликовано уроков')}</div><div class="k-value">${l.publishedLessons ?? 0} / ${l.totalLessons ?? 0}</div></div>
      <div class="kpi"><div class="k-label">${L('Омӯзандагони фаъол', 'Активных учеников')}</div><div class="k-value">${l.activeLearners ?? 0}</div><div class="k-sub">${l.completedRecords ?? 0} ${L('дарсҳои анҷомёфта', 'пройденных уроков')}</div></div>
      <div class="kpi"><div class="k-label">${L('Миёнаи баҳо', 'Средний балл')}</div><div class="k-value">${l.averageScore ?? 0}%</div></div>
    </div>
    <div class="split mt-3">
      <div class="card"><div class="card-title"><h3>${L('Бақайдгирӣ · 14 рӯз', 'Регистрации · 14 дней')}</h3><span class="badge">${(daily.registrations || []).reduce((a, d) => a + d.count, 0)}</span></div>${analyticsBarsHTML(daily.registrations || [])}</div>
      <div class="card"><div class="card-title"><h3>${L('Дарсҳои анҷомшуда · 14 рӯз', 'Пройдено уроков · 14 дней')}</h3><span class="badge">${(daily.completions || []).reduce((a, d) => a + d.count, 0)}</span></div>${analyticsBarsHTML(daily.completions || [])}</div>
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Омӯзиш аз рӯи зинаҳо', 'Обучение по уровням')}</h3><span class="pill">HSK ${esc(data.curriculum || '3.0')}</span></div>
      ${byLevel ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Зина', 'Уровень')}</th><th class="num">${L('Дарсҳо', 'Уроки')}</th><th class="num">Free / Premium</th><th class="num">${L('Донишҷӯён', 'Студенты')}</th><th class="num">${L('Анҷомшуда', 'Пройдено')}</th><th class="num">${L('Миёнаи баҳо', 'Средний балл')}</th></tr></thead><tbody>${byLevel}</tbody></table></div>` : `<div class="empty">${L('Маълумот нест', 'Данных нет')}</div>`}
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Машҳуртарин дарсҳо', 'Самые проходимые уроки')}</h3><span class="pill">Top 10</span></div>
      ${top ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Дарс', 'Урок')}</th><th>${L('Ном', 'Название')}</th><th class="num">${L('Донишҷӯён', 'Студенты')}</th><th class="num">${L('Миёнаи баҳо', 'Средний балл')}</th></tr></thead><tbody>${top}</tbody></table></div>` : `<div class="empty">${L('Ҳоло дарсҳо анҷом нашудаанд', 'Пока нет пройденных уроков')}</div>`}
    </div>`;
}
function adminSettingsTabHTML(data) {
  const sub = state.adminSub.settings || 'providers';
  const tabs = adminSubtabsHTML('settings', [['providers', L('Провайдерҳо ва система', 'Провайдеры и система')], ['security', L('Амният ва 2FA', 'Безопасность и 2FA')]]);
  return tabs + (sub === 'security' ? adminSecurityHTML({ ...data, ...(data.audit || {}) }) : adminProvidersHTML(data));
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
  return `<div class="card"><div class="card-title"><h3>${L('Обунаҳои пардохтӣ', 'Платные подписки')} · ${subscriptions.length}</h3><div class="row wrap"><button class="btn btn-dark btn-sm" data-action="admin-run-scheduler">⏱ ${L('Санҷиши анҷоми муҳлат', 'Проверить истечение сроков')}</button><a class="btn btn-ghost btn-sm" href="/api/admin/export/subscriptions.csv" download>⬇ CSV</a></div></div>
    <p class="small soft mb-2">${L('Ин ҷадвал обунаҳои пардохтиро (Paddle/Alif/кӯҳна) нишон медиҳад. Грантҳои дастии Premium дар ҷадвали боло идора мешаванд ва санҷиши муҳлат онҳоро тағйир намедиҳад.', 'Здесь показаны платные подписки (Paddle/Alif/старые). Ручные гранты Premium управляются в таблице выше, проверка сроков их не меняет.')}</p>
    ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Донишҷӯ', 'Студент')}</th><th>${L('Провайдер / ID', 'Провайдер / ID')}</th><th>${L('Ҳолат', 'Статус')}</th><th>${L('Оплата', 'Оплата')}</th><th>${L('Давра', 'Период')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Обунаҳои пардохтӣ ҳоло нестанд', 'Платных подписок пока нет')}</b>${L('Обунаи пардохтӣ пас аз тасдиқи пардохт пайдо мешавад. Грантҳои дастӣ дар ҷадвали боло нишон дода мешаванд.', 'Платная подписка появится после подтверждения оплаты. Ручные гранты показаны в таблице выше.')}</div>`}
  </div>`;
}
function courseEditorRow(l, detail) {
  const words = state.lessonWords || [];
  const wordChips = words.length ? words.map((w) => `<span class="word-chip">${esc(w.hanzi)} <small>${esc(w.pinyin)}</small><button type="button" data-action="admin-lesson-word-remove" data-id="${w.id}" aria-label="remove">×</button></span>`).join('') : `<span class="tiny muted">${L('Калимаҳо нестанд', 'Слов пока нет')}</span>`;
  const results = (state.lessonWordResults || []).map((w) => `<div class="row between word-result"><span><b>${esc(w.hanzi)}</b> <span class="small muted">${esc(w.pinyin)} · HSK ${w.level} · ${esc(w.ru || w.en || w.tg || '')}</span></span><button type="button" class="btn btn-ghost btn-sm" data-action="admin-lesson-word-add" data-id="${w.id}" data-hanzi="${esc(w.hanzi)}" data-pinyin="${esc(w.pinyin)}">+ ${L('Илова', 'Добавить')}</button></div>`).join('');
  return `<tr class="edit-row"><td colspan="7">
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
      <td class="num">${l.studentsCompleted ?? 0}</td>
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
    ${rows ? `<div class="table-wrap"><table class="data"><thead><tr><th>${L('Дарс', 'Урок')}</th><th>${L('Мундариҷа', 'Содержание')}</th><th class="num">${L('Калимаҳо', 'Слов')}</th><th class="num">${L('Гузаштанд', 'Прошли')}</th><th>${L('Дастрасӣ', 'Доступ')}</th><th>${L('Нашр', 'Публикация')}</th><th>${L('Амалҳо', 'Действия')}</th></tr></thead><tbody>${rows}</tbody></table></div>` : `<div class="empty"><b>${L('Дарсҳо нестанд', 'Уроков нет')}</b>${L('Барои HSK 2.0 аввал калимаҳоро ворид кунед ё дарси нав созед.', 'Для HSK 2.0 сначала импортируйте слова или создайте новый урок.')}</div>`}
  </div>`;
}
function adminTwoFactorHTML(tf = {}) {
  const a = state.admin2fa || {};
  const backupCard = a.backupCodes ? `<div class="card mt-3" style="border-color:#d9b88c;background:linear-gradient(135deg,#fffaf1,#fdf2df)"><div class="card-title"><h3>🔑 ${L('Рамзҳои эҳтиётии 2FA', 'Резервные коды 2FA')}</h3><span class="pill">${L('Танҳо як бор нишон дода мешаванд', 'Показываются один раз')}</span></div>
    <p class="small soft mb-2">${L('Ин рамзҳоро дар ҷои бехатар нигоҳ доред. Ҳар як рамз як бор кор мекунад, агар барномаи аутентификатсия дастрас набошад.', 'Сохраните эти коды в надёжном месте. Каждый код одноразовый и нужен, если нет доступа к приложению-аутентификатору.')}</p>
    <div class="row wrap" style="gap:8px">${a.backupCodes.map((c) => `<span class="code" style="font-size:14px;padding:5px 9px">${esc(c)}</span>`).join('')}</div>
    <div class="mt-3"><button class="btn btn-dark btn-sm" data-action="admin-2fa-backup-close">${L('Ман навиштаам', 'Я сохранил коды')}</button></div></div>` : '';
  let panel;
  if (tf.enabled) {
    panel = `<div class="card"><div class="card-title"><h3>🔐 ${L('Дуфакторӣ (2FA)', 'Двухфакторная аутентификация (2FA)')}</h3><span class="badge green">${L('Фаъол', 'Включена')}</span></div>
      <p class="small soft">${L('Ҳангоми вуруд ба ҳисоби соҳиб пас аз парол рамзи 6-рақама аз барномаи аутентификатсия талаб карда мешавад.', 'При входе в аккаунт владельца после пароля запрашивается 6-значный код из приложения-аутентификатора.')}</p>
      <div class="status-list mt-2"><div class="status-row"><span class="k">${L('Рамзҳои эҳтиётии боқимонда', 'Резервных кодов осталось')}</span><span class="v">${tf.backupCodesLeft ?? 0}</span></div><div class="status-row"><span class="k">${L('Фаъол шуд', 'Включена')}</span><span class="v">${tf.enabledAt ? fmtDate(tf.enabledAt, true) : '—'}</span></div></div>
      <div class="mt-3"><button class="btn btn-ghost btn-sm" data-action="admin-2fa-disable-toggle">${a.disableOpen ? L('Пинҳон кардани хомӯшсозӣ', 'Скрыть отключение') : L('Хомӯш кардани 2FA', 'Отключить 2FA')}</button></div>
      ${a.disableOpen ? `<form id="twofa-disable-form" class="form-grid mt-3"><div class="field"><label for="twofa-disable-password">${L('Рамзи ҳисоб', 'Пароль аккаунта')}</label><input class="input" id="twofa-disable-password" name="password" type="password" autocomplete="current-password" required></div><div class="field"><label for="twofa-disable-code">${L('Рамзи 2FA ё эҳтиётӣ', 'Код 2FA или резервный код')}</label><input class="input" id="twofa-disable-code" name="code" autocomplete="one-time-code" required></div><div class="full"><button class="btn btn-danger" type="submit">${L('Хомӯш кардани 2FA', 'Отключить 2FA')}</button></div></form>` : ''}
    </div>`;
  } else if (a.setup) {
    panel = `<div class="card"><div class="card-title"><h3>🔐 ${L('Танзими 2FA', 'Настройка 2FA')}</h3><span class="badge amber">${L('Интизорӣ', 'Ожидает подтверждения')}</span></div>
      <p class="small soft">${L('1) Дар барномаи аутентификатсия (Google Authenticator, Authy, 1Password ва ғ.) калиди зеринро ворид кунед. 2) Рамзи 6-рақамаро ворид кунед.', '1) Добавьте ключ ниже в приложение-аутентификатор (Google Authenticator, Authy, 1Password и др.). 2) Введите 6-значный код.')}</p>
      <div class="field mt-2"><label>${L('Калиди махфӣ (base32)', 'Секретный ключ (base32)')}</label><div class="code" style="font-size:16px;padding:10px;word-break:break-all">${esc(a.setup.secret)}</div></div>
      <div class="tiny muted mt-2">otpauth: <span class="code">${esc(a.setup.otpauthUrl)}</span></div>
      <form id="twofa-enable-form" class="row wrap mt-3" style="gap:8px;align-items:flex-end"><div class="field" style="flex:1;min-width:180px"><label for="twofa-enable-code">${L('Рамзи 6-рақама', '6-значный код')}</label><input class="input" id="twofa-enable-code" name="code" inputmode="numeric" maxlength="6" placeholder="123456" required></div><button class="btn btn-primary" type="submit">${L('Фаъол кардан', 'Включить')}</button><button class="btn btn-ghost" type="button" data-action="admin-2fa-setup-cancel">${L('Бекор', 'Отмена')}</button></form>
    </div>`;
  } else {
    panel = `<div class="card"><div class="card-title"><h3>🔐 ${L('Дуфакторӣ (2FA)', 'Двухфакторная аутентификация (2FA)')}</h3><span class="badge amber">${L('Хомӯш', 'Выключена')}</span></div>
      <p class="small soft">${L('Ҳимояи иловагии ҳисоби соҳиб: рамзи 6-рақама аз барномаи аутентификатсия ҳангоми вуруд. Тавсия дода мешавад.', 'Дополнительная защита аккаунта владельца: 6-значный код из приложения-аутентификатора при входе. Рекомендуется.')}</p>
      <div class="mt-3"><button class="btn btn-primary" data-action="admin-2fa-setup">🔐 ${L('Танзими 2FA', 'Настроить 2FA')}</button></div>
    </div>`;
  }
  return backupCard + panel;
}
function adminSecurityHTML(data) {
  const important = (data.logs || []).filter((l) => /^admin\.|premium\.|payment_request\.|subscription\.(extended|canceled_by_owner|expiry|expired)|auth\.login_failed|settings\.|vocabulary\.(created|deleted)|lesson\.(created|updated|deleted|words)/.test(l.action)).slice(0, 25);
  const logRows = important.map((l) => `<tr><td>${fmtDate(l.createdAt, true)}</td><td>${esc(l.userEmail || 'system')}</td><td><span class="code">${esc(l.action)}</span></td><td>${esc(l.entityType || '')}${l.entityId ? ` #${esc(l.entityId)}` : ''}</td><td class="tiny muted">${l.meta ? esc(JSON.stringify(l.meta).slice(0, 160)) : '—'}</td></tr>`).join('');
  return `${adminTwoFactorHTML(data.twoFactor || {})}<div class="grid-2">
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
        <div class="card"><div class="card-title"><h3>${L('Пардохтҳо ба ҳисоби бонкӣ', 'Выплаты на банковский счёт')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="payments" data-sub="payouts">${L('Идора кардан', 'Управлять')} →</button></div><div class="status-list">
          <div class="status-row"><span class="k">${L('Маблағи умумӣ', 'Всего собрано')}</span><span class="v">${money(ov.payouts.totalGrossCents)}</span></div>
          <div class="status-row"><span class="k">${L('Комиссияҳо', 'Комиссии')}</span><span class="v">${money(ov.payouts.totalFeesCents)}</span></div>
          <div class="status-row"><span class="k">${L('Ба ҳисоб ворид шуд', 'Зачислено нетто')}</span><span class="v">${money(ov.payouts.totalNetCents)}</span></div>
          <div class="status-row"><span class="k">${L('Шумораи пардохтҳо', 'Количество выплат')}</span><span class="v">${ov.payouts.count}</span></div>
        </div></div>
      </div>
    </div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Ҳисоботҳо', 'Отчёты')}</h3><span class="tiny muted">CSV · UTF-8</span></div><div class="row wrap"><a class="btn btn-dark btn-sm" href="/api/admin/export/payments.csv" download>⬇ ${L('Ҳисоботи пардохтҳо', 'Отчёт по платежам')}</a><a class="btn btn-ghost btn-sm" href="/api/admin/export/subscriptions.csv" download>⬇ ${L('Ҳисоботи обунаҳо', 'Отчёт по подпискам')}</a><a class="btn btn-ghost btn-sm" href="/api/admin/export/payouts.csv" download>⬇ ${L('Ҳисоботи пардохтҳои бонкӣ', 'Отчёт по выплатам')}</a></div></div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Пардохтҳои охирин', 'Последние платежи')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="payments">${L('Ҳама', 'Все')} →</button></div>${paymentsTableHTML(payments.slice(0, 8))}</div>
    <div class="card mt-3"><div class="card-title"><h3>${L('Ҳолати интегратсияҳо', 'Статус интеграций')}</h3><button class="btn btn-ghost btn-sm" data-action="admin-tab" data-tab="settings" data-sub="providers">${L('Танзимот', 'Настройки')} →</button></div><div class="status-list">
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
let lessonDraftSaveTimer = null;
function saveCurrentLessonDraft() {
  const s = state.lesson;
  if (!s || s.guest || !s.pack?.lesson?.id) return Promise.resolve();
  return api(`/api/lessons/${s.pack.lesson.id}/draft`, { method: 'PUT', body: { index: s.index, answers: s.answers, selected: s.selected, text: s.text, checked: s.checked } }).catch(() => {});
}
function queueLessonDraftSave() {
  if (lessonDraftSaveTimer) clearTimeout(lessonDraftSaveTimer);
  lessonDraftSaveTimer = setTimeout(() => { lessonDraftSaveTimer = null; saveCurrentLessonDraft(); }, 450);
}
function handleOptionSelect(el) {
  const s = state.lesson; if (!s || s.checked || s.result) return;
  s.selected = Number(el.dataset.index); paintView(lessonHTML()); saveCurrentLessonDraft();
}
function handleCheckAnswer() {
  const s = state.lesson; if (!s || s.checked || s.submitting) return;
  const ex = s.pack.exercises[s.index]; if (!ex) return;
  let correct; let value;
  if (ex.type === 'type') { value = s.text.trim(); if (!value) return; correct = (ex.acceptedLoose || []).includes(pinyinLoose(value)); }
  else { if (s.selected == null) return; value = s.selected; correct = Number(s.selected) === ex.answerIndex; }
  s.answers[s.index] = { value };
  s.checked = { correct, correctAnswer: ex.type === 'type' ? ex.answerText : ex.options[ex.answerIndex] };
  paintView(lessonHTML()); saveCurrentLessonDraft();
  document.querySelector('.feedback')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
async function submitLesson() {
  const s = state.lesson; if (!s || s.submitting || s.result) return;
  s.submitting = true; paintView(lessonHTML());
  try {
    const res = s.guest
      ? await api(`/api/guest/lessons/${s.pack.lesson.id}/complete`, { method: 'POST', body: { answers: s.answers, lang: state.lang } })
      : await api(`/api/lessons/${s.pack.lesson.id}/complete`, { method: 'POST', body: { answers: s.answers, lang: state.lang } });
    if (s.guest) {
      state.guestDone = [...new Set([...(state.guestDone || []), Number(s.pack.lesson.id)])];
      localStorage.setItem('bao_guest_done', JSON.stringify(state.guestDone));
    }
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
  if (s.index + 1 < s.pack.exercises.length) { s.index += 1; s.selected = null; s.text = ''; s.checked = null; paintView(lessonHTML()); await saveCurrentLessonDraft(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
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
  if (action === 'admin-tab') {
    state.adminTab = el.dataset.tab;
    if (el.dataset.sub) state.adminSub[el.dataset.tab] = el.dataset.sub;
    state.editWord = null; state.editWordDraft = null; state.adminMsg = null; state.adminStudentView = null; state.adminPremiumFor = null; state.lessonEdit = null; state.lessonWordsFor = null; state.lessonWordResults = []; state.newLessonOpen = false; state.newWordOpen = false;
    state.admin2fa = state.admin2fa || { setup: null, backupCodes: null, disableOpen: false }; state.admin2fa.disableOpen = false;
    await render(); return true;
  }
  if (action === 'admin-subtab') {
    state.adminSub[el.dataset.tab] = el.dataset.sub;
    state.editWord = null; state.editWordDraft = null; state.lessonEdit = null; state.lessonWordsFor = null; state.lessonWordResults = []; state.newLessonOpen = false; state.newWordOpen = false;
    if (el.dataset.tab === 'settings') { state.admin2fa.setup = null; state.admin2fa.backupCodes = null; state.admin2fa.disableOpen = false; }
    await render(); return true;
  }
  if (action === 'admin-student-open') { const id = Number(el.dataset.id); state.adminPremiumFor = state.adminPremiumFor === id ? null : id; await render({ keepScroll: true }); return true; }
  if (action === 'admin-student-view') { state.adminStudentView = Number(el.dataset.id); state.adminPremiumFor = null; await render(); return true; }
  if (action === 'admin-student-back') { state.adminStudentView = null; await render(); return true; }
  if (action === 'admin-student-premium-from-detail') { state.adminPremiumFor = Number(el.dataset.id); state.adminStudentView = null; await render({ keepScroll: true }); return true; }
  if (action === 'admin-student-activate' || action === 'admin-student-deactivate' || action === 'admin-student-set-expiry') {
    const id = Number(el.dataset.id);
    let body;
    if (action === 'admin-student-activate') {
      const daysInput = document.querySelector(`[data-student-days="${id}"]`);
      body = { action: 'activate', days: Math.max(1, Math.min(3650, Number(daysInput?.value) || 30)) };
    } else if (action === 'admin-student-deactivate') {
      if (!window.confirm(L('Гранти дастии Premium-ро бозхонед? Обунаи пардохтӣ тағйир намеёбад.', 'Отозвать ручной Premium? Платная подписка не изменится.'))) return true;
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
  if (action === 'admin-student-block' || action === 'admin-student-unblock') {
    const id = Number(el.dataset.id); const block = action === 'admin-student-block';
    if (block && !window.confirm(L('Ҳисобро баст кунед? Донишҷӯ фавран аз ҳама дастгоҳҳо баромада мешавад ва ворид шуда наметавонад.', 'Заблокировать аккаунт? Студент сразу выйдет со всех устройств и не сможет войти.'))) return true;
    el.disabled = true;
    try { await api('/api/admin/students/' + id + '/status', { method: 'POST', body: { status: block ? 'blocked' : 'active' } }); toast(block ? L('Ҳисоб баста шуд.', 'Аккаунт заблокирован.') : L('Ҳисоб кушода шуд.', 'Аккаунт разблокирован.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-student-return-free') {
    const id = Number(el.dataset.id); const email = el.dataset.email || '';
    if (!window.confirm(`${L('Ҳисобро ба Free баргардонед?', 'Вернуть аккаунт на Free?')} ${email}\n${L('Ҳама грантҳои дастӣ бозхонда мешаванд ва обунаҳои фаъол (аз ҷумла Paddle) бекор мешаванд.', 'Все ручные гранты будут отозваны, а активные подписки (включая Paddle) отменены.')}`)) return true;
    el.disabled = true;
    try { const res = await api('/api/admin/students/' + id + '/return-to-free', { method: 'POST' }); toast(`${L('Бозгашт ба Free иҷро шуд', 'Возврат на Free выполнен')}: ${L('грантҳо', 'грантов')} ${res.revokedGrants ?? 0}, ${L('обунаҳо', 'подписок')} ${res.canceledSubscriptions ?? 0}`, 'success'); state.adminStudentView = null; await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-grant-action') {
    const id = Number(el.dataset.id); const op = el.dataset.op || '';
    if (op === 'revoke' && !window.confirm(`${L('Гранти дастии Premium-ро бозхонед?', 'Отозвать ручной Premium?')} ${el.dataset.email || ''}`)) return true;
    el.disabled = true;
    try { await api('/api/admin/grants/' + id + '/action', { method: 'POST', body: { action: op, days: Number(el.dataset.days) || 30 } }); toast(op === 'pause' ? L('Premium боздошт шуд.', 'Premium приостановлен.') : op === 'resume' ? L('Premium идома ёфт.', 'Premium возобновлён.') : op === 'extend' ? L('Суръати Premium дароз карда шуд.', 'Срок Premium продлён.') : L('Грант бозхонда шуд.', 'Грант отозван.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-grant-expiry') {
    const id = Number(el.dataset.id); const input = document.querySelector(`[data-grant-expiry="${id}"]`); const value = input?.value || '';
    if (!value) { toast(L('Санаро интихоб кунед.', 'Выберите дату.'), 'error'); return true; }
    el.disabled = true;
    try { await api('/api/admin/grants/' + id + '/action', { method: 'POST', body: { action: 'set-expiry', expiresAt: value } }); toast(L('Санаи анҷоми Premium навсозӣ шуд.', 'Дата окончания Premium обновлена.'), 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-level-access') {
    const level = Number(el.dataset.level); const field = el.dataset.field; const value = el.dataset.value === 'true';
    if (field === 'isPublished' && !value && !window.confirm(`${L('Ҳама дарсҳои HSK', 'Все уроки HSK')} ${level} ${L('пинҳон карда шаванд?', 'будут скрыты?')}`)) return true;
    if (field === 'isPremium' && value && !window.confirm(`${L('Ҳама дарсҳои HSK', 'Все уроки HSK')} ${level} ${L('Premium карда шаванд?', 'станут Premium?')}`)) return true;
    el.disabled = true;
    try {
      const body = { curriculum: state.adminLevelsCurriculum, [field]: value };
      const res = await api('/api/admin/levels/' + level + '/access', { method: 'PUT', body });
      toast(`${L('HSK', 'HSK')} ${level}: ${L('навсозӣ шуд', 'обновлено')} ${res.updated} ${L('дарс', 'уроков')}`, 'success'); await render({ keepScroll: true });
    } catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-2fa-setup') {
    el.disabled = true;
    try { const res = await api('/api/admin/security/2fa/setup', { method: 'POST', body: {} }); state.admin2fa = { setup: res, backupCodes: null, disableOpen: false }; await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-2fa-setup-cancel') { state.admin2fa.setup = null; await render({ keepScroll: true }); return true; }
  if (action === 'admin-2fa-backup-close') { state.admin2fa.backupCodes = null; await render({ keepScroll: true }); return true; }
  if (action === 'admin-2fa-disable-toggle') { state.admin2fa.disableOpen = !state.admin2fa.disableOpen; await render({ keepScroll: true }); return true; }
  if (action === 'admin-request-received') {
    const id = Number(el.dataset.id);
    if (!window.confirm('Подтвердить получение денег? Статус станет Payment Received.')) return true;
    el.disabled = true;
    try { await api('/api/admin/payment-requests/' + id + '/received', { method: 'POST', body: {} }); toast('Статус: Payment Received', 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-request-verify') {
    const id = Number(el.dataset.id);
    if (!window.confirm('Подтвердить проверку платежа? Статус станет Verified.')) return true;
    el.disabled = true;
    try { await api('/api/admin/payment-requests/' + id + '/verify', { method: 'POST', body: {} }); toast('Статус: Verified', 'success'); await render({ keepScroll: true }); }
    catch (error) { toast(errMsg(error), 'error'); el.disabled = false; }
    return true;
  }
  if (action === 'admin-request-activate') {
    const id = Number(el.dataset.id); const renew = el.dataset.renew === 'true';
    const days = Math.max(1, Math.min(3650, Number(document.getElementById('req-days-' + id)?.value) || 30));
    const text = renew
      ? `Продлить Premium на ${days} дней? Новый период начнётся после текущей даты окончания и не сократит оплаченный период.`
      : `Выдать Premium на ${days} дней? Доступ откроется сразу после подтверждения.`;
    if (!window.confirm(text)) return true;
    el.disabled = true;
    try { const res = await api('/api/admin/payment-requests/' + id + '/activate', { method: 'POST', body: { days } }); toast(`${res.renewal ? 'Premium продлён до' : 'Premium активирован до'} ${fmtDate(res.expiresAt)}`, 'success'); await render({ keepScroll: true }); }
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

/* ---------- password reset actions ---------- */
async function requestResetLink(email) {
  if (state.authBusy) return;
  const clean = String(email || '').trim().toLowerCase();
  state.reset = { step: 1, email: clean };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) { state.authError = errMsg({ code: 'INVALID_EMAIL' }); renderAuth(); return; }
  state.authBusy = true; state.authError = ''; renderAuth();
  try {
    await api('/api/auth/forgot-password', { method: 'POST', body: { email: clean } });
    state.reset = { step: 2, email: clean };
  } catch (error) { state.authError = errMsg(error); }
  state.authBusy = false; renderAuth();
}
// "#reset=<token>" comes from the email; "#owner-recovery" opens the one-time owner procedure.
function openResetFromHash() {
  const match = /^#(?:reset=([A-Za-z0-9_-]{20,200})|owner-recovery)$/.exec(location.hash);
  if (!match) return false;
  history.replaceState(null, '', location.pathname); // keep the token out of history
  state.me = null; state.twoFactor = null; state.authError = ''; state.authBusy = false;
  state.reset = match[1] ? { step: 3, token: match[1] } : { step: 3, owner: true };
  return true;
}

/* ---------- event listeners ---------- */
function pushApplicationServerKey(base64String) {
  const padding = '='.repeat((4 - base64String.length % 4) % 4);
  const raw = atob((base64String + padding).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}
async function togglePushReminders(button) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    toast(L('Ин браузер огоҳиномаҳои push-ро дастгирӣ намекунад.', 'Этот браузер не поддерживает push-уведомления.'), 'error'); return;
  }
  button.disabled = true;
  try {
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    if (existing) {
      await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: existing.endpoint } });
      await existing.unsubscribe();
      toast(L('Ёдраскуниҳо хомӯш карда шуданд.', 'Напоминания отключены.'), 'success');
      button.textContent = L('Фаъол кардани огоҳиномаҳо', 'Включить уведомления');
      await render({ keepScroll: true });
      return;
    }
    const config = await api('/api/push/config');
    if (!config.enabled || !config.publicKey) throw Object.assign(new Error('PUSH_NOT_CONFIGURED'), { code: 'PUSH_NOT_CONFIGURED' });
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') { toast(L('Иҷозати огоҳинома дода нашуд.', 'Разрешение на уведомления не предоставлено.'), 'error'); return; }
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushApplicationServerKey(config.publicKey) });
    const reminderTime = document.getElementById('bao-reminder-time')?.value || '20:00';
    await api('/api/push/subscribe', { method: 'POST', body: { subscription: subscription.toJSON(), timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dushanbe', reminderTime } });
    toast(L('Ёдраскуниҳои ҳаррӯза фаъол шуданд!', 'Ежедневные напоминания включены!'), 'success');
    button.textContent = L('Хомӯш кардани огоҳиномаҳо', 'Отключить уведомления');
    await render({ keepScroll: true });
  } catch (error) {
    if (error.code === 'PUSH_NOT_CONFIGURED') toast(L('Push ҳоло дар сервер танзим нашудааст.', 'Push ещё не настроен на сервере.'), 'error');
    else toast(errMsg(error), 'error');
  } finally { button.disabled = false; }
}
async function onClick(e) {
  const el = e.target.closest('[data-action]'); if (!el || el.disabled) return;
  const action = el.dataset.action; e.preventDefault();
  try {
    if (await handleAdminAction(action, el)) return;
    if (action === 'guest-start') { state.guest = true; state.me = null; state.lesson = null; history.replaceState(null, '', location.pathname + location.search + '#/home'); await render(); return; }
    if (action === 'guest-register') { state.guest = false; state.lesson = null; state.authMode = 'register'; state.authError = ''; history.replaceState(null, '', location.pathname + location.search); renderAuth(); return; }
    if (action === 'guest-exit') { state.guest = false; state.lesson = null; history.replaceState(null, '', location.pathname + location.search); renderAuth(); return; }
    if (action === 'guest-home') { state.lesson = null; navigate('#/home'); return; }
    if (action === 'lang') { await setLang(el.dataset.lang); return; }
    if (action === 'auth-tab') { state.authMode = el.dataset.mode === 'register' ? 'register' : 'login'; state.authError = ''; state.twoFactor = null; state.reset = null; await render(); return; }
    if (action === 'twofa-cancel') { state.twoFactor = null; state.authError = ''; state.authBusy = false; renderAuth(); return; }
    if (action === 'forgot-open') { state.reset = { step: 1, email: state.loginEmail || '' }; state.authError = ''; state.authBusy = false; state.twoFactor = null; renderAuth(); return; }
    if (action === 'reset-back-login' || action === 'reset-to-login') { state.reset = null; state.authMode = 'login'; state.authError = ''; state.authBusy = false; renderAuth(); return; }
    if (action === 'reset-change-email') { const email = state.reset?.email || ''; state.reset = { step: 1, email }; state.authError = ''; state.authBusy = false; renderAuth(); return; }
    if (action === 'pw-toggle') {
      const input = document.getElementById(el.dataset.target); if (!input) return;
      const show = input.type === 'password'; input.type = show ? 'text' : 'password'; el.setAttribute('aria-pressed', String(show)); return;
    }
    if (action === 'logout') {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
      state.me = null; state.lesson = null; state.options = null; state.checkoutConsent = false; state.checkoutMethod = null; state.checkoutError = ''; state.checkoutBusy = false;
      state.vocab = { level: '', search: '', page: 1, limit: 10, rows: [], total: 0, pages: 1, loading: false, error: null };
      state.adminTab = 'overview'; state.adminData = null; state.adminSub = { lessons: 'lessons', payments: 'history', settings: 'providers' }; state.admin2fa = { setup: null, backupCodes: null, disableOpen: false }; state.twoFactor = null; state.reset = null; state.loginEmail = ''; state.authBusy = false; state.editWord = null; state.editWordDraft = null; state.importResult = null; state.payoutResult = null;
      history.replaceState(null, '', location.pathname); state.authMode = 'login'; renderAuth(); toast(L('Шумо аз ҳисоб баромадед.', 'Вы вышли из аккаунта.')); return;
    }
    if (action === 'start-level') { state.lesson = null; navigate('#/learn/' + el.dataset.level); return; }
    if (action === 'resume-lesson' || action === 'open-lesson') { navigate('#/lesson/' + el.dataset.id); return; }
    if (action === 'go-learn') { state.lesson = null; navigate('#/learn/' + el.dataset.level); return; }
    if (action === 'save-push-time') {
      const time = document.getElementById('bao-reminder-time')?.value || '';
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) { toast(L('Вақти дурустро интихоб кунед.', 'Укажите корректное время.'), 'error'); return; }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (!subscription) throw new Error('PUSH_SUBSCRIPTION_NOT_FOUND');
      await api('/api/push/settings', { method: 'POST', body: { endpoint: subscription.endpoint, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Dushanbe', reminderTime: time } });
      toast(L('Вақти ёдрасонӣ нигоҳ дошта шуд.', 'Время напоминания сохранено.'), 'success'); return;
    }
    if (action === 'toggle-push-reminders') { await togglePushReminders(el); return; }
    if (action === 'voice-test') { speak('你好！欢迎来到 Bao Chinese。我们一起学习中文吧。'); return; }
    if (action === 'voice-stop') { stopVoicePlayback(); return; }
    if (action === 'speak') { playVoice(el.dataset.text || '', el.dataset.audioUrl || '', el); return; }
    if (action === 'select-option') { handleOptionSelect(el); return; }
    if (action === 'check-answer') { handleCheckAnswer(); return; }
    if (action === 'next-exercise') { await handleNextExercise(); return; }
    if (action === 'retry-lesson') { const s = state.lesson; if (s) { s.index = 0; s.answers = []; s.selected = null; s.text = ''; s.checked = null; s.result = null; s.submitting = false; await api(`/api/lessons/${s.pack.lesson.id}/draft`, { method: 'DELETE' }).catch(() => {}); paintView(lessonHTML()); window.scrollTo(0, 0); } return; }
    if (action === 'flashcard-level') { state.flashcards.level = el.dataset.level || ''; state.flashcards.lesson = ''; state.flashcards.index = 0; state.flashcards.flipped = false; await render({ keepScroll: true }); return; }
    if (action === 'flashcard-lesson') { state.flashcards.lesson = el.dataset.lesson || ''; state.flashcards.index = 0; state.flashcards.flipped = false; await render({ keepScroll: true }); return; }
    if (action === 'flashcard-mode') { state.flashcards.mode = el.dataset.mode || 'all'; state.flashcards.index = 0; state.flashcards.flipped = false; paintView(flashcardsHTML()); return; }
    if (action === 'flashcard-flip') { state.flashcards.flipped = !state.flashcards.flipped; paintView(flashcardsHTML()); return; }
    if (action === 'flashcard-pinyin') { state.flashcards.showPinyin = !state.flashcards.showPinyin; paintView(flashcardsHTML()); return; }
    if (action === 'flashcard-speak') { const w = currentFlashcard(); if (w) playVoice(w.hanzi, w.audioUrl || '', el); return; }
    if (action === 'flashcard-rate') { rateFlashcard(el.dataset.rating); return; }
    if (action === 'flashcard-next') { moveFlashcard(Number(el.dataset.direction) || 1); return; }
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
    if (ch === 'flashcard-lesson-select') { state.flashcards.lesson = el.value; state.flashcards.index = 0; state.flashcards.flipped = false; await render({ keepScroll: true }); }
    else if (ch === 'bao-voice-select') { saveVoiceSettings({ voiceId: el.value }); toast(L('Овоз нигоҳ дошта шуд.', 'Голос сохранён.'), 'success'); }
    else if (ch === 'bao-voice-style') {
      const preset = VOICE_STYLES[el.value];
      if (preset) {
        saveVoiceSettings(preset);
        const slider = document.getElementById('bao-voice-rate');
        const label = document.getElementById('bao-voice-rate-value');
        if (slider) slider.value = preset.rate;
        if (label) label.textContent = preset.rate.toFixed(2) + '×';
      }
    }
    else if (ch === 'bao-voice-rate') {
      saveVoiceSettings({ rate: Number(el.value) });
      const label = document.getElementById('bao-voice-rate-value');
      if (label) label.textContent = Number(el.value).toFixed(2) + '×';
      const style = document.getElementById('bao-voice-style');
      if (style) style.value = 'custom';
    }
    else if (ch === 'admin-free-mode') { try { await api('/api/admin/settings/free-mode', { method: 'PUT', body: { enabled: el.checked } }); toast(el.checked ? L('Давраи ройгон фаъол шуд.', 'Свободный режим включён.') : L('Давраи ройгон выключен.', 'Свободный режим выключен.'), 'success'); await refreshMeQuiet(); await render({ keepScroll: true }); } catch (error) { el.checked = !el.checked; throw error; } }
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
    else if (ch === 'admin-student-filter') { state.adminStudentFilter = el.value || 'all'; state.adminPremiumFor = null; await render({ keepScroll: true }); }
    else if (ch === 'admin-grant-status') { state.adminGrantStatus = el.value || ''; await render({ keepScroll: true }); }
    else if (ch === 'grant-preset') { if (el.value !== 'custom') { const d = document.getElementById('grant-days'); if (d) d.value = el.value; } }
    else if (ch === 'admin-levels-curriculum') { state.adminLevelsCurriculum = el.value === '2.0' ? '2.0' : '3.0'; await render({ keepScroll: true }); }
    else if (ch === 'admin-analytics-curriculum') { state.adminAnalyticsCurriculum = el.value === '2.0' ? '2.0' : '3.0'; await render({ keepScroll: true }); }
  } catch (error) { toast(errMsg(error), 'error'); }
}
function onInput(e) {
  const el = e.target; if (!el || !el.dataset) return;
  if (el.id === 'type-input') {
    const s = state.lesson; if (!s) return; s.text = el.value;
    const btn = document.getElementById('check-btn'); if (btn) btn.disabled = !el.value.trim();
    queueLessonDraftSave();
  } else if (el.dataset.editField) {
    if (!state.editWordDraft) state.editWordDraft = {}; state.editWordDraft[el.dataset.editField] = el.value;
  } else if (el.dataset.studentExpiry) {
    state.adminExpiryDraft[el.dataset.studentExpiry] = el.value;
  } else if (el.id === 'reset-new-password' || el.id === 'reg-password') {
    const box = el.closest('.field')?.querySelector('[data-pw-strength]'); if (box) box.outerHTML = pwStrengthHTML(el.value);
  } else if (el.id === 'lesson-word-search') {
    state.lessonWordSearch = el.value;
  }
}
async function onSubmit(e) {
  const form = e.target; if (!form || !form.id) return;
  const id = form.id;
  if (id === 'reset-email-form') {
    e.preventDefault(); if (state.authBusy) return;
    await requestResetLink(String(new FormData(form).get('email') || '')); return;
  }
  if (id === 'reset-password-form') {
    e.preventDefault(); if (state.authBusy) return;
    const r = state.reset; if (!r || r.step !== 3) return;
    const fd = new FormData(form); const password = String(fd.get('password') || ''); const confirm = String(fd.get('confirmPassword') || '');
    const recoveryCode = r.owner ? String(fd.get('recoveryCode') || '').trim() : undefined;
    // Show errors without re-rendering, so the typed values stay in the form.
    const fail = (message) => {
      let box = form.querySelector('[data-reset-error]');
      if (!box) { box = document.createElement('div'); box.className = 'notice red'; box.setAttribute('role', 'alert'); box.setAttribute('data-reset-error', ''); form.prepend(box); }
      box.textContent = message;
    };
    if (password.length < 8) { fail(errMsg({ code: 'WEAK_PASSWORD' })); return; }
    if (password !== confirm) { fail(L('Рамзҳо мувофиқат намекунанд.', 'Пароли не совпадают.')); return; }
    state.authBusy = true;
    const btn = form.querySelector('button[type=submit]'); const label = btn.innerHTML; btn.disabled = true; btn.innerHTML = `<span class="btn-spin"></span>${L('Нигоҳ медорем…', 'Сохраняем…')}`;
    try {
      await api('/api/auth/reset-password', { method: 'POST', body: r.owner ? { recoveryCode, password } : { token: r.token, password } });
      state.authBusy = false; state.authError = ''; state.reset = { step: 4 }; renderAuth();
    } catch (error) { state.authBusy = false; btn.disabled = false; btn.innerHTML = label; fail(errMsg(error)); }
    return;
  }
  if (id === 'twofa-form') {
    e.preventDefault(); if (state.authBusy || !state.twoFactor) return;
    const code = String(new FormData(form).get('code') || '').trim();
    if (!code) { state.authError = L('Рамзи 2FA-ро ворид кунед.', 'Введите код 2FA.'); renderAuth(); return; }
    state.authBusy = true; state.authError = '';
    const btn = form.querySelector('button[type=submit]'); if (btn) { btn.disabled = true; btn.textContent = L('Санҷем…', 'Проверяем…'); }
    try {
      const data = await api('/api/auth/2fa', { method: 'POST', body: { challengeToken: state.twoFactor.token, code } });
      state.me = data; state.twoFactor = null; state.reset = null; state.loginEmail = ''; state.authBusy = false; state.authError = '';
      if (!localStorage.getItem('bao_lang')) { state.lang = data.user.preferredLang || 'tg'; localStorage.setItem('bao_lang', state.lang); }
      toast(L('Хуш омадед!', 'С возвращением!') + ' 🎉', 'success');
      if (location.hash && location.hash !== '#/' && location.hash !== '#/login') await render(); else navigate('#/home');
    } catch (error) { state.authBusy = false; state.authError = errMsg(error); renderAuth(); }
    return;
  }
  if (id === 'login-form' || id === 'register-form') {
    e.preventDefault(); if (state.authBusy) return;
    const fd = new FormData(form); const email = String(fd.get('email') || '').trim(); const password = String(fd.get('password') || '');
    if (!email || !password) { state.authError = L('Почта ва рамзро ворид кунед.', 'Введите почту и пароль.'); renderAuth(); return; }
    state.authBusy = true; state.authError = ''; if (id === 'login-form') state.loginEmail = email;
    const btn = form.querySelector('button[type=submit]'); if (btn) { btn.disabled = true; btn.textContent = L('Ладем…', 'Загрузка…'); }
    try {
      const data = id === 'login-form'
        ? await api('/api/auth/login', { method: 'POST', body: { email, password } })
        : await api('/api/auth/register', { method: 'POST', body: { email, password, name: String(fd.get('name') || ''), preferredLang: state.lang } });
      if (data && data.twoFactorRequired) {
        state.twoFactor = { token: data.challengeToken }; state.authBusy = false; state.authError = '';
        renderAuth(); return;
      }
      state.me = data; state.authBusy = false; state.authError = ''; state.reset = null; state.loginEmail = '';
      if (!localStorage.getItem('bao_lang')) { state.lang = data.user.preferredLang || 'tg'; localStorage.setItem('bao_lang', state.lang); }
      toast((id === 'login-form' ? L('Хуш омадед!', 'С возвращением!') : L('Ҳисоб сохта шуд.', 'Аккаунт создан.')) + ' 🎉', 'success');
      if (location.hash && location.hash !== '#/' && location.hash !== '#/login') await render(); else navigate('#/home');
    } catch (error) { state.authBusy = false; state.authError = errMsg(error); renderAuth(); }
    return;
  }
  try {
    if (id === 'onboarding-form') {
      e.preventDefault();
      const fd = new FormData(form);
      const name = String(fd.get('name') || '').trim();
      const preferredLang = String(fd.get('preferredLang') || 'tg');
      const learningLevel = String(fd.get('learningLevel') || 'beginner');
      if (!name || name.length > 60) { toast(L('Номро дуруст ворид кунед.', 'Введите корректное имя.'), 'error'); return; }
      state.authBusy = true;
      const btn = form.querySelector('button[type=submit]'); if (btn) { btn.disabled = true; btn.textContent = L('Нигоҳ дошта истодаем…', 'Сохраняем…'); }
      try {
        const data = await api('/api/me', { method: 'PATCH', body: { name, preferredLang, learningLevel, completeOnboarding: true } });
        state.me = data;
        state.lang = data.user.preferredLang || preferredLang;
        localStorage.setItem('bao_lang', state.lang);
        state.authBusy = false;
        toast(L('Профил омода аст. Хуш омадед ба BAO!', 'Профиль готов. Добро пожаловать в BAO!') + ' 🎉', 'success');
        navigate('#/home');
      } catch (error) {
        state.authBusy = false;
        toast(errMsg(error), 'error');
        renderOnboarding();
      }
      return;
    }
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
    if (id === 'admin-manual-payment-form') {
      e.preventDefault(); const fd = new FormData(form);
      const body = { email: String(fd.get('email') || '').trim(), paidAt: String(fd.get('paidAt') || ''), method: String(fd.get('method') || ''), proofNote: String(fd.get('proofNote') || '') };
      if (!body.email) { toast(L('Введите email ученика.', 'Введите email ученика.'), 'error'); return; }
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        await api('/api/admin/manual-payments', { method: 'POST', body });
        toast(L('Платёж записан. Статус: Payment Received.', 'Платёж записан. Статус: Payment Received.'), 'success');
        await render({ keepScroll: true });
      } catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'grant-premium-form') {
      e.preventDefault(); const fd = new FormData(form);
      const body = { email: String(fd.get('email') || '').trim(), plan: String(fd.get('plan') || 'Premium'), days: Number(fd.get('days')) || 30, note: String(fd.get('note') || '') };
      if (!body.email) { toast(L('Почтаи донишҷӯро ворид кунед.', 'Введите email ученика.'), 'error'); return; }
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try {
        const res = await api('/api/admin/grants', { method: 'POST', body });
        toast(`${L('Premium дода шуд', 'Premium выдан')}: ${body.email} · ${L('то', 'до')} ${fmtDate(res.expiresAt)}`, 'success');
        await render({ keepScroll: true });
      } catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'twofa-enable-form') {
      e.preventDefault(); const code = String(new FormData(form).get('code') || '').replace(/\s+/g, '');
      const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try { const res = await api('/api/admin/security/2fa/enable', { method: 'POST', body: { code } }); state.admin2fa = { setup: null, backupCodes: res.backupCodes || [], disableOpen: false }; toast(L('2FA фаъол шуд. Рамзҳои эҳтиётиро нигоҳ доред.', '2FA включена. Сохраните резервные коды.'), 'success'); await render({ keepScroll: true }); }
      catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
    if (id === 'twofa-disable-form') {
      e.preventDefault(); const fd = new FormData(form); const btn = form.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
      try { await api('/api/admin/security/2fa/disable', { method: 'POST', body: { password: String(fd.get('password') || ''), code: String(fd.get('code') || '') } }); state.admin2fa = { setup: null, backupCodes: null, disableOpen: false }; toast(L('2FA хомӯш карда шуд.', '2FA отключена.'), 'success'); await render({ keepScroll: true }); }
      catch (error) { toast(errMsg(error), 'error'); if (btn) btn.disabled = false; }
      return;
    }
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
  window.addEventListener('hashchange', () => { openResetFromHash(); render().catch((error) => console.error(error)); });
}

/* ---------- init ---------- */
async function init() {
  bindGlobal();
  loadAzureVoices();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.getVoices();
    window.speechSynthesis.addEventListener?.('voiceschanged', refreshVoiceControls);
  }
  preloadMascots();
  try { state.me = await api('/api/me'); state.guest = false; } catch { state.me = null; }
  let afterCheckout = false;
  if (openResetFromHash()) { /* show the reset form */ } else if (state.me) {
    if (!localStorage.getItem('bao_lang')) { state.lang = state.me.user.preferredLang || 'tg'; localStorage.setItem('bao_lang', state.lang); }
    const params = new URLSearchParams(location.search);
    if (params.get('checkout') === 'return') { history.replaceState(null, '', '/#/premium'); afterCheckout = true; }
  } else if (new URLSearchParams(location.search).get('forgot') === '1') {
    state.reset = { step: 1, email: '' }; state.authError = '';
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
