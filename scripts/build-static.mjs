// Build a static HTML version of all BAO CHINESE lessons into ./docs (no backend needed).
// Usage: node scripts/build-static.mjs
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, rmSync, copyFileSync, writeFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE, isFreeLesson } from './static-site/config.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'docs');
const STATIC_SRC = join(ROOT, 'scripts', 'static-site');
const DB_PATH = process.env.BAO_DB_PATH || join(ROOT, 'storage', 'bao.db');
// Public backend URL (Railway). Used only for public links and API calls from the static frontend.
const API_BASE = String(process.env.BAO_API_BASE || process.env.BAO_PUBLIC_URL || '').replace(/\/+$/, '');
const APP_LOGIN_URL = API_BASE ? `${API_BASE}/` : 'premium.html#status';
const APP_FORGOT_URL = API_BASE ? `${API_BASE}/?forgot=1` : 'premium.html#status';

const db = new DatabaseSync(DB_PATH, { readOnly: true });

function esc(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

const pad2 = (n) => String(n).padStart(2, '0');
const lessonKey = (level, lessonNo) => `hsk${level}-${pad2(lessonNo)}`;
const lessonFile = (level, lessonNo) => `lessons/${lessonKey(level, lessonNo)}.html`; // link from site root pages
const lessonRel = (level, lessonNo) => `${lessonKey(level, lessonNo)}.html`; // link from inside docs/lessons/
const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return `${n} ${one}`;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
};

/* ---------- output folders ---------- */
rmSync(OUT, { recursive: true, force: true });
mkdirSync(join(OUT, 'lessons'), { recursive: true });
mkdirSync(join(OUT, 'assets', 'fonts'), { recursive: true });
mkdirSync(join(OUT, 'assets', 'mascot'), { recursive: true });

copyFileSync(join(ROOT, 'favicon.svg'), join(OUT, 'favicon.svg'));
for (const f of readdirSync(join(ROOT, 'assets', 'fonts'))) copyFileSync(join(ROOT, 'assets', 'fonts', f), join(OUT, 'assets', 'fonts', f));
for (const f of readdirSync(join(ROOT, 'assets', 'mascot'))) copyFileSync(join(ROOT, 'assets', 'mascot', f), join(OUT, 'assets', 'mascot', f));
copyFileSync(join(STATIC_SRC, 'site.css'), join(OUT, 'assets', 'site.css'));
copyFileSync(join(STATIC_SRC, 'site.js'), join(OUT, 'assets', 'site.js'));

/* ---------- client config (contacts, socials, Premium, payment) ---------- */
const waDigits = String(SITE.contacts.whatsapp || '').replace(/\D/g, '');
const premiumDays = SITE.premium.durationDays || 30;
const premiumWaUrl = (email = '[EMAIL]') => waDigits
  ? `https://wa.me/${waDigits}?text=${encodeURIComponent(`Hello! I want to purchase Bao Chinese Premium for ${SITE.premium.price} (${premiumDays} days). My registered email is: ${email}.`)}`
  : '';
const clientConfig = {
  apiBase: API_BASE,
  social: {
    instagram: SITE.social.instagramUrl,
    telegram: SITE.social.telegramUrl,
    instagramUser: SITE.social.instagramUser,
    telegramUser: SITE.social.telegramUser,
  },
  contacts: {
    telegram: `https://t.me/${SITE.contacts.telegramUser}`,
    whatsapp: waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(SITE.contacts.whatsappMessage)}` : '',
  },
  premium: {
    name: 'BAO CHINESE PREMIUM',
    tagline: 'Unlock Your Full Chinese Learning Journey!',
    price: SITE.premium.price,
    currency: SITE.premium.currency,
    durationDays: premiumDays,
    freeMaxLesson: SITE.premium.freeMaxLesson,
    whatsappNumber: waDigits,
    benefits: ['All 540 Chinese lessons.', 'Complete HSK 1–HSK 6.', 'Vocabulary learning.', 'Chinese pronunciation.', 'Listening exercises.', 'Interactive quizzes.', 'Learning progress tracking.', 'Full access to Premium materials.'],
  },
  payment: {
    provider: SITE.payment.provider,
    checkoutUrl: SITE.payment.checkoutUrl,
    verifyUrl: SITE.payment.verifyUrl,
  },
};
writeFileSync(join(OUT, 'assets', 'site-config.js'), `window.BAO_CONFIG = ${JSON.stringify(clientConfig).replace(/</g, '\\u003c')};\n`, 'utf8');

/* ---------- data ---------- */
const lessons = db.prepare('SELECT * FROM lessons WHERE curriculum = ? AND is_published = 1 ORDER BY level, lesson_no').all('3.0');
const wordsStmt = db.prepare(`
  SELECT v.* FROM lesson_words lw JOIN vocabulary v ON v.id = lw.vocabulary_id
  WHERE lw.lesson_id = ? ORDER BY lw.position
`);
const wordCounts = db.prepare('SELECT level, COUNT(*) AS n FROM vocabulary WHERE curriculum = ? GROUP BY level').all('3.0');
const totalWords = db.prepare('SELECT COUNT(*) AS n FROM vocabulary WHERE curriculum = ?').get('3.0').n;

const FREE_LESSONS = lessons.filter((l) => isFreeLesson(l.level, l.lesson_no)).length;
const PREMIUM_LESSONS = lessons.length - FREE_LESSONS;

const CREDIT = 'Лексика HSK 3.0: <a href="https://www.hanzidrill.com/open-data" rel="noopener" target="_blank">hsk3-vocabulary by Yujay</a>, CC BY 4.0; учебный план CLEC 2025. Переводы на русский и таджикский — машинные, не проверены редактором.';

const MASCOT_BY_LEVEL = ['welcome', 'welcome', 'reading', 'thinking', 'listening', 'happy', 'celebrate'];

/* ---------- icons ---------- */
const ICON_IG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="5.5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.4" cy="6.6" r="1.2" fill="currentColor" stroke="none"/></svg>';
const ICON_TG = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><path d="M9.417 15.181l-.397 5.584c.568 0 .814-.244 1.109-.537l2.663-2.545 5.518 4.041c1.012.564 1.725.267 1.998-.931L23.93 3.821c.321-1.496-.541-2.081-1.527-1.714L1.11 10.474c-1.462.564-1.441 1.377-.249 1.746l5.421 1.696 12.57-7.926c.593-.4 1.138-.177.69.226L9.417 15.181z"/></svg>';
const ICON_WA = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg>';
const ICON_LOCK = '🔒';

/* ---------- shared blocks ---------- */
function contactButtons() {
  const tg = `https://t.me/${SITE.contacts.telegramUser}`;
  const wa = waDigits ? `https://wa.me/${waDigits}?text=${encodeURIComponent(SITE.contacts.whatsappMessage)}` : '';
  return `<a class="contact-btn tg" href="${tg}" target="_blank" rel="noopener">${ICON_TG}<span><b>Telegram</b><small>@${esc(SITE.contacts.telegramUser)}</small></span></a>`
    + (wa ? `<a class="contact-btn wa" href="${wa}" target="_blank" rel="noopener">${ICON_WA}<span><b>WhatsApp</b><small>Написать сообщение</small></span></a>` : '');
}

function socialRow() {
  return `<a class="social-link ig" href="${SITE.social.instagramUrl}" target="_blank" rel="noopener" aria-label="Instagram @${esc(SITE.social.instagramUser)}">${ICON_IG}<span>@${esc(SITE.social.instagramUser)}</span></a>`
    + `<a class="social-link tg" href="${SITE.social.telegramUrl}" target="_blank" rel="noopener" aria-label="Telegram @${esc(SITE.social.telegramUser)}">${ICON_TG}<span>@${esc(SITE.social.telegramUser)}</span></a>`;
}

function followInline() {
  return `    <section class="follow-inline" aria-label="Соцсети NABIBULLO">
      <div class="grow">
        <b>Учите китайский каждый день?</b>
        <p class="small soft">Подписывайтесь на NABIBULLO в Instagram и Telegram — новые слова, разборы и советы по HSK.</p>
      </div>
      <div class="row wrap">${socialRow()}</div>
    </section>`;
}

function followCard() {
  return `    <section class="follow-card" id="community" aria-label="Follow NABIBULLO">
      <div class="follow-head">
        <span class="follow-kicker">Community</span>
        <h2>Follow NABIBULLO</h2>
        <p>Learn Chinese with us every day!</p>
      </div>
      <div class="follow-grid">
        <a class="follow-tile ig" href="${SITE.social.instagramUrl}" target="_blank" rel="noopener">
          <span class="follow-ico">${ICON_IG}</span>
          <span class="grow"><b>Instagram</b><small>@${esc(SITE.social.instagramUser)}</small></span>
          <span class="follow-go" aria-hidden="true">↗</span>
        </a>
        <a class="follow-tile tg" href="${SITE.social.telegramUrl}" target="_blank" rel="noopener">
          <span class="follow-ico">${ICON_TG}</span>
          <span class="grow"><b>Telegram</b><small>@${esc(SITE.social.telegramUser)}</small></span>
          <span class="follow-go" aria-hidden="true">↗</span>
        </a>
      </div>
    </section>`;
}

function siteFooter(base) {
  return `    <footer class="site-foot">
      <div class="foot-grid">
        <div class="foot-about">
          <a class="brand" href="${base}index.html"><span class="brand-mark">宝</span><span>BAO CHINESE<small>HSK 1–6</small></span></a>
          <p class="small soft mt-2">Китайский каждый день · уроки HSK 1–6 с переводом, примерами и тренажёром.</p>
          <p class="foot-credit">${CREDIT}</p>
        </div>
        <div class="foot-col">
          <b>Связь со мной</b>
          <div class="contact-btns">${contactButtons()}</div>
          <p class="tiny muted">Отвечу на вопросы по урокам и Premium.</p>
        </div>
        <div class="foot-col">
          <b>Разделы</b>
          <a href="${base}index.html">Главная</a>
          <a href="${base}premium.html">Premium Membership</a>
          <a data-login-link href="${API_BASE ? esc(APP_LOGIN_URL) : base + 'premium.html#status'}">Личный кабинет · Войти</a>
          <a data-forgot-link href="${API_BASE ? esc(APP_FORGOT_URL) : base + 'premium.html#status'}">Forgot Password?</a>
          <a href="${base}index.html#community">Community</a>
          <a href="${base}lessons/hsk1-01.html">Первый урок бесплатно</a>
        </div>
        <div class="foot-col">
          <b>Соцсети</b>
          <div class="social-row">${socialRow()}</div>
          <p class="tiny muted">Learn Chinese with us every day!</p>
        </div>
      </div>
    </footer>`;
}

/* ---------- shared layout ---------- */
function pageShell({ title, description, base, body, activeLevel = 0, activePage = '', extraHead = '' }) {
  const nav = [1, 2, 3, 4, 5, 6].map((lv) =>
    `<a href="${base}hsk-${lv}.html"${lv === activeLevel ? ' class="active" aria-current="page"' : ''}>HSK ${lv}</a>`
  ).join('');
  const premiumLink = `<a class="premium-link${activePage === 'premium' ? ' active' : ''}" href="${base}premium.html"${activePage === 'premium' ? ' aria-current="page"' : ''}>⭐ Premium</a>`;
  const accountLink = `<a class="account-link" data-login-link href="${esc(API_BASE ? APP_LOGIN_URL : base + 'premium.html#status')}">Войти</a>`;
  return `<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta name="theme-color" content="#6C151E">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <link rel="icon" href="${base}favicon.svg" type="image/svg+xml">
  <link rel="manifest" href="${base}manifest.webmanifest">
  <link rel="preload" href="${base}assets/fonts/manrope-cyrillic.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="${base}assets/fonts/unbounded-cyrillic.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="${base}assets/site.css">
  ${extraHead}
</head>
<body data-base="${base}"${activePage ? ` data-page="${esc(activePage)}"` : ''}>
  <header class="topbar">
    <a class="brand" href="${base}index.html"><span class="brand-mark">宝</span><span>BAO CHINESE<small>HSK 1–6</small></span></a>
    <nav class="level-nav" aria-label="Навигация"><a href="${base}index.html"${activeLevel === 0 && activePage !== 'premium' ? ' class="active"' : ''}>Все уровни</a>${nav}${premiumLink}${accountLink}</nav>
  </header>
  <main class="wrap">
${body}
${siteFooter(base)}
  </main>
  <script src="${base}assets/site-config.js"></script>
  <script src="${base}assets/site.js" defer></script>
</body>
</html>
`;
}

/* ---------- lesson page parts ---------- */
function wordCard(w) {
  const ex = [];
  if (w.example_zh) {
    ex.push(`<span class="zh">${esc(w.example_zh)}</span>`);
    if (w.example_pinyin) ex.push(`<span>${esc(w.example_pinyin)}</span>`);
    if (w.example_ru) ex.push(`<span><b>RU</b> ${esc(w.example_ru)}</span>`);
    if (w.example_tg) ex.push(`<span><b>TG</b> ${esc(w.example_tg)}</span>`);
  }
  return `<article class="word-card" id="w-${w.id}">
      <div class="word-head">
        <button class="speak-btn" data-speak="${esc(w.hanzi)}" aria-label="Прослушать ${esc(w.hanzi)}">🔊</button>
        <div class="grow">
          <div class="word-hanzi" lang="zh-Hans">${esc(w.hanzi)}</div>
          <div class="word-py">${esc(w.pinyin)}${w.pinyin_numbered ? ` <span class="muted small">· ${esc(w.pinyin_numbered)}</span>` : ''}</div>
        </div>
        ${w.pos ? `<span class="word-pos">${esc(w.pos)}</span>` : ''}
      </div>
      <div class="word-tr">
        <span><span class="lang">RU</span>${esc(w.ru || w.en || '')}</span>
        ${w.tg ? `<span><span class="lang">TG</span>${esc(w.tg)}</span>` : ''}
        ${w.en ? `<span><span class="lang">EN</span>${esc(w.en)}</span>` : ''}
      </div>
      ${ex.length ? `<div class="word-ex">${ex.join('')}</div>` : ''}
    </article>`;
}

function paywall(lesson, key, titleRu) {
  // Premium content is never written to docs/. This page only explains the lock and links to the protected app.
  const openUrl = API_BASE ? `${API_BASE}/#/lesson/${lesson.id}` : '../premium.html#upgrade';
  const loginUrl = API_BASE ? APP_LOGIN_URL : '../premium.html#status';
  const forgotUrl = API_BASE ? APP_FORGOT_URL : '../premium-success.html';
  return `    <section class="card premium-gate" id="premium-gate">
      <div class="gate-lock" aria-hidden="true">${ICON_LOCK}</div>
      <span class="badge gold">Premium</span>
      <h2>${esc(titleRu)} — урок открывается в Premium</h2>
      <p class="soft mt-2">Первые ${SITE.premium.freeMaxLesson} уроков HSK 1 открыты бесплатно. Этот урок и ещё ${PREMIUM_LESSONS - 1} ${plural(PREMIUM_LESSONS - 1, 'урок', 'урока', 'уроков')} HSK 1–6 входят в Premium Membership.</p>
      <ul class="gate-list">
        <li>Все ${lessons.length} уроков HSK 1–6</li>
        <li>Все тренажёры и упражнения</li>
        <li>Аудиопроизношение слов</li>
        <li>Примеры, переводы RU/TG и пиньинь</li>
      </ul>
      <div class="row wrap mt-3">
        <a class="btn btn-primary btn-lg" href="${esc(openUrl)}" data-premium-lesson="${lesson.id}">Открыть все уроки — ${esc(SITE.premium.price)} ${esc(SITE.premium.currency)} →</a>
        <a class="btn btn-ghost btn-lg" href="../hsk-${lesson.level}.html">← Все уроки HSK ${lesson.level}</a>
      </div>
      <p class="small muted mt-3">Уроки Premium открываются только в личном кабинете после входа и проверки подписки через защищённый API. <a class="link" data-login-link href="${esc(loginUrl)}">Войти в аккаунт</a> · <a class="link" data-forgot-link href="${esc(forgotUrl)}">Forgot Password?</a> · <a class="link" href="../premium-success.html">проверить оплату</a>.</p>
    </section>`;
}

/* ---------- lesson pages ---------- */
let written = 0;
for (const lesson of lessons) {
  const free = isFreeLesson(lesson.level, lesson.lesson_no);
  // Premium lesson words and exercises are never read for docs/. Only free lessons embed content.
  const words = free ? wordsStmt.all(lesson.id) : [];
  const wordCount = free ? words.length : db.prepare('SELECT COUNT(*) AS n FROM lesson_words WHERE lesson_id = ?').get(lesson.id).n;
  const key = lessonKey(lesson.level, lesson.lesson_no);
  const titleRu = `HSK ${lesson.level} · Урок ${lesson.lesson_no}`;
  const titleTg = `HSK ${lesson.level} · Дарси ${lesson.lesson_no}`;

  const prev = lesson.lesson_no > 1 ? db.prepare('SELECT lesson_no FROM lessons WHERE curriculum = ? AND level = ? AND lesson_no < ? AND is_published = 1 ORDER BY lesson_no DESC LIMIT 1').get('3.0', lesson.level, lesson.lesson_no) : null;
  const next = db.prepare('SELECT lesson_no FROM lessons WHERE curriculum = ? AND level = ? AND lesson_no > ? AND is_published = 1 ORDER BY lesson_no LIMIT 1').get('3.0', lesson.level, lesson.lesson_no);

  const nextInfo = next
    ? { href: lessonRel(lesson.level, next.lesson_no), label: `HSK ${lesson.level} · Урок ${next.lesson_no}`, locked: !isFreeLesson(lesson.level, next.lesson_no) }
    : lesson.level < 6
      ? { href: `../hsk-${lesson.level + 1}.html`, label: `HSK ${lesson.level + 1}`, locked: true }
      : { href: '../index.html', label: 'Все уровни', locked: false };

  const data = free ? {
    key, id: lesson.id, level: lesson.level, lessonNo: lesson.lesson_no,
    title: `${titleRu} / ${titleTg}`,
    free,
    next: nextInfo,
    words: words.map((w) => ({
      hanzi: w.hanzi, pinyin: w.pinyin, pinyinNumbered: w.pinyin_numbered || '',
      ru: w.ru || w.en || '', tg: w.tg || '', en: w.en || '', pos: w.pos || '',
      ex: { zh: w.example_zh || '', pinyin: w.example_pinyin || '', ru: w.example_ru || '', tg: w.example_tg || '', en: w.example_en || '' },
    })),
  } : null;
  const json = data ? JSON.stringify(data).replace(/</g, '\\u003c') : '';

  const lessonContent = free ? `    <section class="card trainer" id="trainer" aria-label="Тренажёр урока">
      <noscript><p class="soft">Для тренажёра включите JavaScript. Слова урока доступны ниже без JavaScript.</p></noscript>
    </section>
    <section class="words" id="words">
      <h2>Слова урока <span class="muted" style="font-size:.65em;font-weight:700">· Калимаҳои дарс</span> <span class="badge">${words.length}</span></h2>
      ${words.map(wordCard).join('\n      ')}
    </section>
${followInline()}
    <nav class="pager" aria-label="Соседние уроки">
      ${prev ? `<a class="btn btn-ghost" href="${lessonRel(lesson.level, prev.lesson_no)}">← Урок ${prev.lesson_no}</a>` : '<span></span>'}
      <a class="btn btn-ghost" href="../hsk-${lesson.level}.html">Все уроки HSK ${lesson.level}</a>
      ${next ? `<a class="btn btn-primary" href="${lessonRel(lesson.level, next.lesson_no)}">Урок ${next.lesson_no}${isFreeLesson(lesson.level, next.lesson_no) ? '' : ` ${ICON_LOCK}`} →</a>` : '<span></span>'}
    </nav>
    <script type="application/json" id="lesson-data">${json}</script>` : '';

  const headBadge = free
    ? '<span class="badge green">Free</span>'
    : `<span class="badge gold">${ICON_LOCK} Premium</span>`;

  const body = `    <nav class="crumbs" aria-label="Навигация"><a href="../index.html">Главная</a><span>/</span><a href="../hsk-${lesson.level}.html">HSK ${lesson.level}</a><span>/</span><span>Урок ${lesson.lesson_no}</span></nav>
    <div class="lesson-head">
      <div class="eyebrow">HSK ${lesson.level} · HSK 3.0</div>
      <h1>${esc(titleRu)} <span class="muted" style="font-size:.55em;font-weight:700">· ${esc(titleTg)}</span> ${headBadge}</h1>
      <p>${free ? `${plural(words.length, 'слово', 'слова', 'слов')} · тренажёр из ${words.length} заданий · прогресс сохраняется в вашем браузере` : `${plural(wordCount, 'слово', 'слова', 'слов')} · доступ в личном кабинете с активным Premium`}</p>
    </div>
${free ? lessonContent : paywall(lesson, key, titleRu)}`;

  const desc = free
    ? `${titleRu} (${titleTg}): ${words.slice(0, 3).map((w) => `${w.hanzi} ${w.pinyin}`).join(', ')} и ещё ${Math.max(0, words.length - 3)} слов с переводом на русский и таджикский, примерами и тренажёром. Бесплатно.`
    : `${titleRu} (${titleTg}) — урок HSK в Premium Membership BAO CHINESE. Все ${lessons.length} уроков HSK 1–6 за ${SITE.premium.price} ${SITE.premium.currency}.`;

  writeFileSync(join(OUT, lessonFile(lesson.level, lesson.lesson_no)), pageShell({
    title: free ? `${titleRu} — BAO CHINESE HSK 3.0` : `${titleRu} — Premium | BAO CHINESE`,
    description: desc,
    base: '../',
    body,
    activeLevel: lesson.level,
    extraHead: `<meta name="robots" content="${free ? 'index,follow' : 'noindex,follow'}">`,
  }), 'utf8');
  written += 1;
  if (written % 60 === 0) console.log(`lessons: ${written}/${lessons.length}`);
}

/* ---------- level pages ---------- */
for (let level = 1; level <= 6; level++) {
  const list = lessons.filter((l) => l.level === level);
  const wc = (wordCounts.find((r) => r.level === level) || { n: 0 }).n;
  const locks = list.filter((l) => !isFreeLesson(level, l.lesson_no)).length;
  const sampleStmt = db.prepare('SELECT v.hanzi, v.pinyin FROM lesson_words lw JOIN vocabulary v ON v.id = lw.vocabulary_id WHERE lw.lesson_id = ? ORDER BY lw.position LIMIT 3');
  const rows = list.map((l) => {
    const free = isFreeLesson(level, l.lesson_no);
    // Only free lessons show sample words in the public level page. Premium words stay on the protected server.
    const words = free ? sampleStmt.all(l.id) : [];
    const key = lessonKey(level, l.lesson_no);
    const wordPreview = free ? words.map((w) => `<b lang="zh-Hans">${esc(w.hanzi)}</b>${esc(w.pinyin)}`).join(' ') : `${ICON_LOCK} Premium · слова урока доступны в личном кабинете`;
    return `      <a class="lesson-row${free ? '' : ' locked'}" href="${lessonFile(level, l.lesson_no)}" data-lesson-key="${key}">
        <span class="num">${pad2(l.lesson_no)}</span>
        <span class="grow"><span style="font-weight:800;font-size:14.5px">Урок ${l.lesson_no}</span> <span class="muted tiny">· Дарси ${l.lesson_no}</span><br><span class="lw">${wordPreview}</span></span>
        ${free ? `<span class="tick" aria-hidden="true"></span>` : `<span class="badge gold lock-badge" aria-label="Только Premium">${ICON_LOCK} Premium</span>`}
      </a>`;
  }).join('\n');

  const accessNote = level === 1
    ? `      <div class="access-note"><b>HSK 1:</b> уроки 1–${SITE.premium.freeMaxLesson} открыты бесплатно, уроки ${SITE.premium.freeMaxLesson + 1}–${list.length} — ${ICON_LOCK} Premium.</div>`
    : `      <div class="access-note premium"><b>${ICON_LOCK} HSK ${level} — Premium.</b> Все ${plural(list.length, 'урок', 'урока', 'уроков')} открываются в Premium за ${esc(SITE.premium.price)} ${esc(SITE.premium.currency)}. <a class="link" href="premium.html">Подробнее →</a></div>`;

  const premiumCta = locks > 0 && level !== 1
    ? `    <section class="card premium-cta">
      <div class="grow">
        <span class="badge gold">${ICON_LOCK} Premium</span>
        <h2 class="mt-2">Откройте все уроки HSK ${level}</h2>
        <p class="soft small mt-1">Все ${lessons.length} уроков HSK 1–6, тренажёры и озвучка — ${esc(SITE.premium.price)} ${esc(SITE.premium.currency)}.</p>
      </div>
      <a class="btn btn-primary btn-lg" href="premium.html">Upgrade to Premium →</a>
    </section>`
    : locks > 0 && level === 1
      ? `    <section class="card premium-cta">
      <div class="grow">
        <span class="badge gold">${ICON_LOCK} Premium</span>
        <h2 class="mt-2">Уроки 16–30 и все уровни HSK 2–6</h2>
        <p class="soft small mt-1">Все ${lessons.length} уроков HSK 1–6, тренажёры и озвучка — ${esc(SITE.premium.price)} ${esc(SITE.premium.currency)}.</p>
      </div>
      <a class="btn btn-primary btn-lg" href="premium.html">Upgrade to Premium →</a>
    </section>`
      : '';

  const body = `    <nav class="crumbs" aria-label="Навигация"><a href="index.html">Главная</a><span>/</span><span>HSK ${level}</span></nav>
    <div class="lesson-head">
      <div class="eyebrow">HSK 3.0 · Уровень ${level} из 6</div>
      <h1>HSK ${level} <span class="muted" style="font-size:.55em;font-weight:700">· ${plural(list.length, 'урок', 'урока', 'уроков')}</span></h1>
      <p>${plural(wc, 'слово', 'слова', 'слов')} · ${plural(list.length, 'урок', 'урока', 'уроков')} по 10 слов · перевод на русский и таджикский, примеры и тренажёр</p>
    </div>
${accessNote}
    <div class="lessons-list">
${rows}
    </div>
${premiumCta}
    <nav class="pager" aria-label="Уровни">
      ${level > 1 ? `<a class="btn btn-ghost" href="hsk-${level - 1}.html">← HSK ${level - 1}</a>` : '<span></span>'}
      <a class="btn btn-ghost" href="index.html">Все уровни</a>
      ${level < 6 ? `<a class="btn btn-primary" href="hsk-${level + 1}.html">HSK ${level + 1} →</a>` : '<span></span>'}
    </nav>`;
  writeFileSync(join(OUT, `hsk-${level}.html`), pageShell({
    title: `HSK ${level} — уроки китайского языка с переводом | BAO CHINESE`,
    description: `Уроки HSK ${level} (HSK 3.0): ${list.length} уроков и ${wc} слов с пиньинем, переводом на русский и таджикский, примерами и тренажёром. ${level === 1 ? `Первые ${SITE.premium.freeMaxLesson} уроков бесплатно, остальные — Premium.` : `Доступно в Premium за ${SITE.premium.price} ${SITE.premium.currency}.`}`,
    base: '',
    body,
    activeLevel: level,
  }), 'utf8');
}

/* ---------- landing ---------- */
const levelCards = [1, 2, 3, 4, 5, 6].map((lv) => {
  const list = lessons.filter((l) => l.level === lv);
  const wc = (wordCounts.find((r) => r.level === lv) || { n: 0 }).n;
  const freeN = list.filter((l) => isFreeLesson(lv, l.lesson_no)).length;
  return `      <a class="level-card" href="hsk-${lv}.html">
        <div class="lv"><b>HSK ${lv}</b><img class="mascot-mini" src="assets/mascot/bao-${MASCOT_BY_LEVEL[lv]}.webp" alt="" loading="lazy"></div>
        <p>${plural(wc, 'слово', 'слова', 'слов')} · ${plural(list.length, 'урок', 'урока', 'уроков')} по 10 слов с переводом на русский и таджикский, примерами и тренажёром.</p>
        <div class="lv-foot">
          <span class="badge ${freeN > 0 ? 'green' : 'gold'}">${freeN > 0 ? `${freeN} уроков бесплатно · остальные ${ICON_LOCK} Premium` : `${ICON_LOCK} Premium`}</span>
          <span class="go">Открыть →</span>
        </div>
      </a>`;
}).join('\n');

const landingBody = `    <section class="hero">
      <div>
        <div class="eyebrow">HSK 3.0 · 1–6 уровни</div>
        <h1>Китайский с BAO CHINESE</h1>
        <p>${plural(lessons.length, 'урок', 'урока', 'уроков')} и ${totalWords.toLocaleString('ru-RU')} слов HSK 1–6: иероглифы, пиньинь, перевод на русский и таджикский, живые примеры и тренажёр в каждом уроке. Первые ${SITE.premium.freeMaxLesson} уроков HSK 1 — бесплатно, все ${lessons.length} уроков открывает Premium за ${esc(SITE.premium.price)} ${esc(SITE.premium.currency)}.</p>
        <div class="hero-cta">
          <a class="btn btn-primary btn-lg" href="lessons/hsk1-01.html">Начать бесплатно · HSK 1 Урок 1 →</a>
          <a class="btn btn-ghost btn-lg" href="premium.html">⭐ Premium — ${esc(SITE.premium.price)}</a>
        </div>
      </div>
      <div class="hero-mascot"><img src="assets/mascot/bao-welcome.webp" alt="BAO — талисман BAO CHINESE" width="220" height="220"></div>
    </section>
    <div class="stats">
      <div class="stat"><b>${FREE_LESSONS}</b><span>уроков бесплатно</span></div>
      <div class="stat"><b>${lessons.length}</b><span>уроков в Premium</span></div>
      <div class="stat"><b>${totalWords.toLocaleString('ru-RU')}</b><span>слов с переводом</span></div>
    </div>
    <section id="levels">
      <div class="section-title"><h2>Уроки по уровням</h2><span class="badge green">HSK 1 №1–${SITE.premium.freeMaxLesson} бесплатно · без регистрации</span></div>
      <div class="levels-grid">
${levelCards}
      </div>
    </section>
${followCard()}
    <section class="card contact-card" id="contact" aria-label="Связь со мной">
      <div class="row between wrap">
        <div class="grow">
          <div class="eyebrow">Связь со мной</div>
          <h2>Есть вопрос? Напишите мне</h2>
          <p class="soft small mt-2">Помогу выбрать уровень, расскажу про Premium и отвечу на вопросы по урокам. Пишите в Telegram или WhatsApp.</p>
        </div>
        <div class="contact-btns">${contactButtons()}</div>
      </div>
    </section>
    <section class="card mt-3" style="margin-top:26px">
      <h2>Как устроен урок</h2>
      <p class="soft mt-2">В каждом уроке 10 слов и 4 типа заданий: выбрать перевод, выбрать пиньинь, выбрать слово на слух и написать пиньинь буквами. После ответа вы сразу видите разбор с примером. Внизу страницы — список слов урока с озвучкой (кнопка 🔊), переводом на русский и таджикский и примерами. Прогресс хранится только в вашем браузере.</p>
      <div class="row wrap mt-3"><a class="btn btn-primary" href="lessons/hsk1-01.html">Попробовать первый урок →</a><a class="btn btn-ghost" href="premium.html">Сравнить Free и Premium</a></div>
    </section>`;

writeFileSync(join(OUT, 'index.html'), pageShell({
  title: 'BAO CHINESE — уроки китайского языка HSK 1–6 онлайн',
  description: `${lessons.length} уроков и ${totalWords} слов HSK 1–6 с пиньинем, переводом на русский и таджикский, примерами и тренажёром. Первые ${SITE.premium.freeMaxLesson} уроков HSK 1 бесплатно, все ${lessons.length} уроков — в Premium за ${SITE.premium.price} ${SITE.premium.currency}.`,
  base: '',
  body: landingBody,
}), 'utf8');

/* ---------- premium page ---------- */
const premiumSteps = [
  'Откройте страницу Premium и проверьте цену $6.50 / 30 Days.',
  'Нажмите GET PREMIUM ACCESS — откроется WhatsApp администратора.',
  'Отправьте сообщение о покупке Premium (ваш email уже подставлен).',
  'Администратор сообщит способы оплаты.',
  'Переведите $6.50 (30 дней).',
  'Отправьте подтверждение оплаты (скриншот или чек) в WhatsApp.',
  'При желании загрузите скриншот в личном кабинете — заявка получит статус Pending.',
  'Администратор самостоятельно проверит поступление денег.',
  'После проверки администратор нажмёт Grant Premium или Renew Premium в разделе MANUAL PAYMENTS.',
  'Premium активируется на 30 дней; при продлении следующий период начнётся после текущей даты окончания.',
];
const premiumBody = `    <nav class="crumbs" aria-label="Навигация"><a href="index.html">Главная</a><span>/</span><span>Premium Membership</span></nav>
    <section class="premium-membership-card">
      <div class="premium-membership-copy">
        <div class="eyebrow">Premium Membership</div>
        <h1>BAO CHINESE PREMIUM</h1>
        <p class="premium-tagline">Unlock Your Full Chinese Learning Journey!</p>
        <div class="premium-price">$6.50 <span>/ 30 Days</span></div>
        <ul class="premium-benefits">
          <li>All 540 Chinese lessons.</li><li>Complete HSK 1–HSK 6.</li><li>Vocabulary learning.</li><li>Chinese pronunciation.</li><li>Listening exercises.</li><li>Interactive quizzes.</li><li>Learning progress tracking.</li><li>Full access to Premium materials.</li>
        </ul>
        <div class="row wrap mt-3">
          <a class="btn btn-primary btn-lg" data-wa-premium href="${esc(premiumWaUrl())}" target="_blank" rel="noopener">GET PREMIUM ACCESS</a>
          <a class="btn btn-ghost btn-lg" href="#compare">Free и Premium</a>
        </div>
        <p class="tiny muted mt-2">Ручная оплата через WhatsApp. Платёжные шлюзы не подключены. Premium открывает только главный администратор после проверки оплаты.</p>
      </div>
      <div class="premium-membership-mascot"><img src="assets/mascot/bao-celebrate.webp" alt="BAO — талисман BAO CHINESE" width="220" height="220"></div>
    </section>
    <section class="card status-card" id="status" aria-label="Статус подписки">
      <div class="row between wrap">
        <div class="grow">
          <div class="eyebrow">MY PREMIUM MEMBERSHIP</div>
          <h2 id="status-title">Subscription Status: FREE</h2>
          <p class="soft small mt-1" id="status-text">Открыты HSK 1, уроки 1–${SITE.premium.freeMaxLesson}. Premium открывает все ${lessons.length} уроков на 30 дней.</p>
          <p class="tiny muted mt-1" id="status-expiry">Войдите в аккаунт, чтобы увидеть дату активации, окончания и остаток дней.</p>
        </div>
        <span class="badge" id="status-badge">FREE</span>
      </div>
      <div class="row wrap mt-3">
        <a class="btn btn-primary" data-login-link href="${esc(APP_LOGIN_URL)}">Войти в аккаунт</a>
        <a class="btn btn-ghost" data-forgot-link href="${esc(APP_FORGOT_URL)}">Forgot Password?</a>
        <a class="btn btn-ghost" href="lessons/hsk1-01.html">Учить бесплатные уроки</a>
        <a class="btn btn-ghost" href="premium-success.html">Проверить оплату</a>
      </div>
      <div class="row wrap mt-3">
        <a class="btn btn-gold" data-wa-premium href="${esc(premiumWaUrl())}" target="_blank" rel="noopener">RENEW PREMIUM — $6.50</a>
      </div>
    </section>
    <section id="compare">
      <div class="section-title"><h2>Free и Premium</h2><span class="badge gold">$6.50 / 30 Days</span></div>
      <div class="plan-grid">
        <article class="plan-card">
          <header><span class="badge green">Free</span><h3>Бесплатный доступ</h3><div class="plan-price">$0</div></header>
          <ul class="plan-list">
            <li class="yes">HSK 1: уроки 1–${SITE.premium.freeMaxLesson}</li>
            <li class="yes">Карточки слов, примеры, пиньинь, переводы RU/TG</li>
            <li class="yes">Озвучка слов в браузере</li>
            <li class="yes">Тренажёр и проверка ответов</li>
            <li class="yes">Прогресс в вашем браузере</li>
            <li class="no">Уроки HSK 1 №${SITE.premium.freeMaxLesson + 1}–30 (${ICON_LOCK} Premium)</li>
            <li class="no">Уроки HSK 2–6 (${ICON_LOCK} Premium)</li>
          </ul>
          <a class="btn btn-ghost btn-lg" href="lessons/hsk1-01.html">Начать бесплатно</a>
        </article>
        <article class="plan-card premium">
          <header><span class="badge gold">${ICON_LOCK} Premium</span><h3>BAO CHINESE PREMIUM</h3><div class="plan-price">$6.50 <small>/ 30 Days</small></div></header>
          <ul class="plan-list">
            <li class="yes">All 540 Chinese lessons.</li>
            <li class="yes">Complete HSK 1–HSK 6.</li>
            <li class="yes">Vocabulary learning.</li>
            <li class="yes">Chinese pronunciation.</li>
            <li class="yes">Listening exercises.</li>
            <li class="yes">Interactive quizzes.</li>
            <li class="yes">Learning progress tracking.</li>
            <li class="yes">Full access to Premium materials.</li>
          </ul>
          <a class="btn btn-primary btn-lg" data-wa-premium href="${esc(premiumWaUrl())}" target="_blank" rel="noopener">GET PREMIUM ACCESS</a>
        </article>
      </div>
    </section>
    <section class="card" id="payment-info">
      <h2>How to buy Premium</h2>
      <ol class="steps mt-2">${premiumSteps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      <p class="small soft mt-3">Скриншот клиента не активирует Premium автоматически. Только главный администратор проверяет поступление денег и выдаёт доступ на 30 дней. При повторной оплате нажмите Renew Premium — новый срок начнётся после текущей даты окончания.</p>
      <div class="contact-btns mt-3">${contactButtons()}</div>
    </section>
${followCard()}`;

writeFileSync(join(OUT, 'premium.html'), pageShell({
  title: `Premium Membership — все ${lessons.length} уроков HSK 1–6 за ${SITE.premium.price} ${SITE.premium.currency} | BAO CHINESE`,
  description: `Premium Membership BAO CHINESE: все ${lessons.length} уроков HSK 1–6, тренажёры, примеры и озвучка за ${SITE.premium.price} ${SITE.premium.currency}. Первые ${SITE.premium.freeMaxLesson} уроков HSK 1 бесплатно.`,
  base: '',
  body: premiumBody,
  activePage: 'premium',
}), 'utf8');

/* ---------- payment success page ---------- */
const successBody = `    <nav class="crumbs" aria-label="Навигация"><a href="index.html">Главная</a><span>/</span><a href="premium.html">Premium</a><span>/</span><span>Оплата</span></nav>
    <section class="card premium-gate" id="success-pending">
      <div class="gate-lock" aria-hidden="true">⏳</div>
      <span class="badge gold">Premium Membership · Manual Payment</span>
      <h2>Ожидаем подтверждение оплаты</h2>
      <p class="soft mt-2">Оплата Premium проходит вручную через WhatsApp. Скриншот не активирует Premium автоматически: администратор проверяет поступление денег и включает доступ на 30 дней.</p>
      <p class="small muted mt-2" id="success-detail">Войдите в личный кабинет — там видно статус MY PREMIUM MEMBERSHIP. Если вы оплатили, но статус ещё не изменился, отправьте подтверждение администратору в WhatsApp.</p>
      <div class="contact-btns mt-3">${contactButtons()}</div>
      <div class="row wrap mt-3">
        <a class="btn btn-primary btn-lg" data-login-link href="${esc(APP_LOGIN_URL)}">Войти в личный кабинет</a>
        <a class="btn btn-ghost btn-lg" data-forgot-link href="${esc(APP_FORGOT_URL)}">Forgot Password?</a>
        <a class="btn btn-ghost btn-lg" href="premium.html#status">← К Premium Membership</a>
        <a class="btn btn-ghost btn-lg" href="lessons/hsk1-01.html">Бесплатные уроки</a>
      </div>
    </section>
    <section class="card premium-gate" id="success-active" hidden>
      <div class="gate-lock success" aria-hidden="true">✓</div>
      <span class="badge green">PREMIUM ACTIVE</span>
      <h2>Premium активирован администратором</h2>
      <p class="soft mt-2">Вам доступны все ${lessons.length} уроков HSK 1–6, тренажёры, примеры и озвучка в личном кабинете. <span id="success-plan-text"></span></p>
      <div class="row wrap mt-3">
        <a class="btn btn-primary btn-lg" data-login-link href="${esc(APP_LOGIN_URL)}">Открыть уроки в личном кабинете →</a>
        <a class="btn btn-ghost btn-lg" href="index.html">Все уровни</a>
        <a class="btn btn-ghost btn-lg" href="hsk-2.html">HSK 2</a>
      </div>
    </section>
${followCard()}`;

writeFileSync(join(OUT, 'premium-success.html'), pageShell({
  title: 'Оплата Premium — BAO CHINESE',
  description: 'Страница подтверждения оплаты Premium Membership BAO CHINESE: открывает все 540 уроков HSK 1–6 после подтверждения платежа.',
  base: '',
  body: successBody,
  activePage: 'premium',
  extraHead: '<meta name="robots" content="noindex,nofollow">',
}), 'utf8');

writeFileSync(join(OUT, 'manifest.webmanifest'), JSON.stringify({
  name: 'BAO CHINESE — HSK 1–6',
  short_name: 'BAO',
  description: 'Уроки китайского языка HSK 1–6 с переводом, примерами и тренажёром.',
  lang: 'ru',
  display: 'standalone',
  theme_color: '#6C151E',
  background_color: '#fbf4ea',
  icons: [{ src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  start_url: './index.html',
  scope: './',
}, null, 2) + '\n', 'utf8');

writeFileSync(join(OUT, 'robots.txt'), 'User-agent: *\nAllow: /\n', 'utf8');

console.log(`Готово: ${written} страниц уроков (${FREE_LESSONS} бесплатных, ${PREMIUM_LESSONS} Premium), 6 страниц уровней, index.html, premium.html, premium-success.html → docs/`);
db.close();
