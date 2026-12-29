import { UI, LEADERBOARD, COURSES } from './data.js';

/* ---------- helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const app = $('#app');
const overlay = $('#overlay');
const toastRoot = $('#toast-root');
const STORAGE_KEY = 'zabon_state_v2';
const DAILY_GOAL = 30;
const MAX_HEARTS = 4;
const PATH_X = [0, 48, 72, 32, -28, -64, -32, 24, 64, 36, 0, -48, -72, -36, 28, 64, 44, 0];

let state = loadState();
let session = null;
let summary = null;
let modal = null;
let toast = null;
let toastTimer = null;

function todayKey(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}
function dayDiff(from, to) {
  const [a, b, c] = from.split('-').map(Number);
  const [d, e, f] = to.split('-').map(Number);
  return Math.round((new Date(d, e - 1, f) - new Date(a, b - 1, c)) / 86400000);
}
function defaultState() {
  return {
    lang: 'tg', courseId: 'en', xp: 0, streak: 0, lastDay: null, dailyXp: 0, dailyDate: todayKey(),
    name: '', voiceURI: '', voiceRate: 0.9, completed: { en: [], zh: [], ru: [] }, perfect: [],
  };
}
function loadState() {
  const base = defaultState();
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!parsed || typeof parsed !== 'object') return base;
    const next = { ...base, ...parsed };
    next.view = 'learn';
    next.lang = parsed.lang === 'ru' ? 'ru' : 'tg';
    next.courseId = COURSES.some((c) => c.id === parsed.courseId) ? parsed.courseId : 'en';
    next.name = typeof parsed.name === 'string' ? parsed.name.slice(0, 24) : '';
    next.voiceURI = typeof parsed.voiceURI === 'string' ? parsed.voiceURI : '';
    next.voiceRate = Math.min(1.2, Math.max(0.6, Number(parsed.voiceRate) || 0.9));
    next.xp = Number(parsed.xp) || 0;
    next.streak = Number(parsed.streak) || 0;
    next.completed = { en: [], zh: [], ru: [] };
    for (const c of COURSES) {
      const list = parsed.completed && Array.isArray(parsed.completed[c.id]) ? parsed.completed[c.id] : [];
      next.completed[c.id] = list.filter((id) => allLessons(c).some((l) => l.id === id));
    }
    next.perfect = Array.isArray(parsed.perfect) ? parsed.perfect : [];
    if (next.lastDay && next.lastDay !== todayKey() && dayDiff(next.lastDay, todayKey()) > 1) next.streak = 0;
    if (next.dailyDate !== todayKey()) { next.dailyDate = todayKey(); next.dailyXp = 0; }
    next.dailyXp = Number(next.dailyXp) || 0;
    return next;
  } catch {
    return base;
  }
}
function saveState() {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* storage can be blocked */ }
}
function t(key, vars = {}) {
  let text = (UI[state.lang] && UI[state.lang][key]) ?? UI.tg[key] ?? key;
  for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, v);
  return text;
}
function pick(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  return value[state.lang] ?? value.tg ?? value.ru ?? '';
}
function pickSupport(value) {
  const c = course();
  return c && c.sourceMode === 'tg' ? (value.tg ?? pick(value)) : pick(value);
}
function esc(value = '') {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, (ch) => map[ch]);
}
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
function uid() { return Math.random().toString(36).slice(2, 10); }
function course() { return COURSES.find((c) => c.id === state.courseId) || COURSES[0]; }
function courseById(id) { return COURSES.find((c) => c.id === id) || COURSES[0]; }
function allLessons(c) { return c.units.flatMap((u) => u.lessons); }
function lessonById(c, id) { return allLessons(c).find((l) => l.id === id); }
function unitOfLesson(c, id) { return c.units.find((u) => u.lessons.some((l) => l.id === id)); }
function courseStats(c) {
  const lessons = allLessons(c);
  const doneIds = state.completed[c.id] || [];
  const doneLessons = lessons.filter((l) => doneIds.includes(l.id));
  const nextLesson = lessons.find((l) => !doneIds.includes(l.id)) || null;
  return { lessons, doneIds, doneLessons, total: lessons.length, done: doneLessons.length, nextLesson, pct: Math.round((doneLessons.length / lessons.length) * 100) };
}
function todayXp() { return state.dailyDate === todayKey() ? state.dailyXp : 0; }
function displayName() { return state.name.trim() || t('friend'); }
function statusOf(c, lessonId) {
  const lessons = allLessons(c);
  const idx = lessons.findIndex((l) => l.id === lessonId);
  const doneIds = state.completed[c.id] || [];
  if (doneIds.includes(lessonId)) return 'completed';
  if (idx === 0 || doneIds.includes(lessons[idx - 1].id)) return 'active';
  return 'locked';
}
function nextLessonAfter(courseId, lessonId) {
  const lessons = allLessons(courseById(courseId));
  const idx = lessons.findIndex((l) => l.id === lessonId);
  return idx >= 0 && lessons[idx + 1] ? lessons[idx + 1] : null;
}
function icon(name, size = 20, cls = '') {
  const body = ICONS[name] || '';
  return `<svg class="icon ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
}

const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/>',
  practice: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 14v4M8.5 21h7M9.5 18h5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4.5 21a7.5 7.5 0 0 1 15 0"/>',
  fire: '<path d="M12 22c3.9 0 7-3 7-6.8 0-2.8-1.7-4.7-3.3-6.2-.5 1.1-1.2 1.8-2.1 2.3.2-3.4-1.3-6.7-4.6-9.3.2 3-1 5.4-2.7 7.6C5 11.3 5 12.8 5 15.2 5 19 8.1 22 12 22Z" fill="currentColor" stroke="none"/>',
  bolt: '<path d="M13 2 4.5 13.5H11L10 22l8.5-11.5H12L13 2Z" fill="currentColor" stroke="none"/>',
  heart: '<path d="M12 20.5S3.5 15.2 3.5 9A4.7 4.7 0 0 1 12 6.2 4.7 4.7 0 0 1 20.5 9c0 6.2-8.5 11.5-8.5 11.5Z"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10.5" rx="2.5"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 6.5"/>',
  star: '<path d="m12 2.8 2.8 5.8 6.4.9-4.6 4.5 1.1 6.4L12 17.4l-5.7 3 1.1-6.4L2.8 9.5l6.4-.9L12 2.8Z"/>',
  play: '<path d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" stroke="none"/>',
  volume: '<path d="M4 9.5v5h4l5 4V5.5l-5 4H4Z"/><path d="M16.5 9a4.5 4.5 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 3.8 5.5 3.8 9s-1.3 6.5-3.8 9c-2.5-2.5-3.8-5.5-3.8-9S9.5 5.5 12 3Z"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5v-16Z"/><path d="M4 19a2.5 2.5 0 0 1 2.5-2.5H20"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/>',
  chat: '<path d="M4 5h16v11H9l-5 4V5Z"/><path d="M8 9h8M8 12.5h5"/>',
  refresh: '<path d="M20 7v5h-5"/><path d="M19 12a7.5 7.5 0 1 0-1.7 5.9"/>',
  sparkle: '<path d="M12 2.5c.7 5.3 2.7 7.3 8 8-5.3.7-7.3 2.7-8 8-.7-5.3-2.7-7.3-8-8 5.3-.7 7.3-2.7 8-8Z" fill="currentColor" stroke="none"/>',
  flag: '<path d="M6 21V4M6 5h11l-2 3.5L17 12H6"/>',
  graduation: '<path d="m2.5 9 9.5-5 9.5 5L12 14 2.5 9Z"/><path d="M6.5 11.5v4.5c1.5 2 3.3 3 5.5 3s4-1 5.5-3v-4.5M21.5 9v5.5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.5v.5"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20a6 6 0 0 1 12 0"/><path d="M16 5.2a3.2 3.2 0 0 1 0 5.8M17.5 14.5A6 6 0 0 1 21 20"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.5 0 2-.9 2-1.9 0-1.2-1-1.6-1-2.6 0-1 .8-1.5 1.8-1.5H17a4 4 0 0 0 4-4c0-4.2-4-8-9-8Z"/><circle cx="7.8" cy="11" r="1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1" fill="currentColor"/><circle cx="15" cy="8" r="1" fill="currentColor"/>',
  bowl: '<path d="M3.5 11.5h17a8.5 8.5 0 0 1-17 0Z"/><path d="M8.5 8.5c0-2 1-2.7 1-4M12.5 8.5c0-2 1-2.7 1-4M16 8.5c0-1.3.5-1.8.5-2.6"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
  map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20V6.5Z"/><path d="M9 4v13.5M15 6.5V20"/>',
  briefcase: '<rect x="3" y="7.5" width="18" height="12.5" rx="2.5"/><path d="M8.5 7.5V5.8A1.8 1.8 0 0 1 10.3 4h3.4a1.8 1.8 0 0 1 1.8 1.8v1.7M3 13h18M12 11.5V14"/>',
  plane: '<path d="M21 3 3.5 10.2l6 2.3L12 19l2.7-5.4L21 3Z"/><path d="m9.5 12.5 4.2-4.2"/>',
  bed: '<path d="M3 18V6M3 14h18v4M21 14v-2.5A2.5 2.5 0 0 0 18.5 9H11v5"/><circle cx="7.2" cy="11" r="1.7"/>',
  utensils: '<path d="M5 3v7a2.5 2.5 0 0 0 5 0V3M7.5 3v18M16 3c-1.8 1.5-2.5 4-2.5 7.5H17V3h-1ZM17 10.5V21"/>',
  hash: '<path d="M9 3 7 21M17 3l-2 18M4 8.5h16M3 15.5h16"/>',
  cart: '<path d="M3 4h2.2l2.2 10.2h10.8L20 7H6"/><circle cx="9.3" cy="19" r="1.4"/><circle cx="16.8" cy="19" r="1.4"/>',
};

const BRAND_MARK = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="18" fill="#17685a"/><path d="M19 21h26L19 43h26" fill="none" stroke="#fffaf0" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="47" cy="16" r="6" fill="#f6b94a"/></svg>`;

/* ---------- shared render helpers ---------- */
function brand() {
  return `<button class="brand" data-action="go-view" data-value="learn" aria-label="Zabon — ${esc(t('navLearn'))}"><span class="brand-mark">${BRAND_MARK}</span><span class="brand-text">zabon<span class="brand-dot">.</span></span></button>`;
}
function langSwitch() {
  return `<div class="lang-switch" role="group" aria-label="${esc(t('switchLangAria'))}">${icon('globe', 16)}
    <button class="lang-btn ${state.lang === 'tg' ? 'active' : ''}" data-action="set-lang" data-value="tg" aria-pressed="${state.lang === 'tg'}">Тоҷикӣ</button>
    <button class="lang-btn ${state.lang === 'ru' ? 'active' : ''}" data-action="set-lang" data-value="ru" aria-pressed="${state.lang === 'ru'}">Русский</button>
  </div>`;
}
function navItems() {
  return [
    { view: 'learn', icon: 'home', label: t('navLearn') },
    { view: 'practice', icon: 'practice', label: t('navPractice') },
    { view: 'leaderboard', icon: 'trophy', label: t('navLeaderboard') },
    { view: 'profile', icon: 'user', label: t('navProfile') },
  ];
}
function renderSidebar() {
  return `<aside class="sidebar">
    <div class="side-top">${brand()}<p class="brand-tagline">${esc(t('brandTagline'))}</p></div>
    <nav class="side-nav" aria-label="${esc(t('navAria'))}">
      ${navItems().map((item) => `<button class="nav-item ${state.view === item.view ? 'active' : ''}" data-action="go-view" data-value="${item.view}" ${state.view === item.view ? 'aria-current="page"' : ''}>${icon(item.icon, 20)}<span>${esc(item.label)}</span></button>`).join('')}
    </nav>
    <div class="side-courses">
      <p class="side-heading">${esc(t('myCourses'))}</p>
      ${COURSES.map((c) => {
        const s = courseStats(c);
        return `<button class="side-course ${c.id === state.courseId ? 'active' : ''}" data-action="set-course" data-value="${c.id}" ${c.id === state.courseId ? 'aria-current="true"' : ''}>
          <span class="course-badge tone-${c.tone}">${c.badge}</span>
          <span class="side-course-info"><b>${esc(pick(c.name))}</b><small>${esc(t('lessonsOf', { done: s.done, total: s.total }))}</small><span class="side-course-progress"><span style="width:${s.pct}%"></span></span></span>
        </button>`;
      }).join('')}
    </div>
    <div class="side-tip">${icon('sparkle', 20)}<div><b>${esc(t('tipTitle'))}</b><p>${esc(t('tipText'))}</p></div></div>
  </aside>`;
}
function renderTopbar() {
  return `<header class="topbar">
    <div class="brand-mobile">${brand()}</div>
    <div class="topbar-stats">
      <span class="stat-pill stat-streak" title="${esc(t('streakLabel'))}">${icon('fire', 17)}<b>${state.streak}</b></span>
      <span class="stat-pill stat-xp" title="${esc(t('totalXp'))}">${icon('bolt', 17)}<b>${state.xp}</b><small>XP</small></span>
      <span class="stat-pill stat-goal" title="${esc(t('dailyGoal'))}">${icon('target', 17)}<b>${todayXp()}</b><small>/${DAILY_GOAL}</small></span>
    </div>
    ${langSwitch()}
  </header>`;
}
function renderMobileNav() {
  return `<nav class="mobile-nav" aria-label="${esc(t('navAria'))}">
    ${navItems().map((item) => `<button class="mobile-nav-item ${state.view === item.view ? 'active' : ''}" data-action="go-view" data-value="${item.view}" ${state.view === item.view ? 'aria-current="page"' : ''}>${icon(item.icon, 21)}<span>${esc(item.label)}</span></button>`).join('')}
  </nav>`;
}

/* ---------- home ---------- */
function renderLearn() {
  const c = course();
  const stats = courseStats(c);
  const next = stats.nextLesson || stats.lessons[stats.lessons.length - 1];
  const currentUnit = unitOfLesson(c, next.id);
  const allDone = stats.done === stats.total;
  const cta = stats.nextLesson ? t('continue') : allDone ? t('replay') : t('startCourse');
  return `<section class="home">
    <div class="home-main">
      <div class="home-head">
        <div><h1>${esc(t('greeting', { name: displayName() }))}</h1><p>${esc(t('greetingSub'))}</p></div>
      </div>
      <div class="course-chips" aria-label="${esc(t('myCourses'))}">
        ${COURSES.map((x) => `<button class="course-chip ${x.id === state.courseId ? 'active' : ''}" data-action="set-course" data-value="${x.id}"><span class="course-badge tone-${x.tone}">${x.badge}</span>${esc(pick(x.name))}</button>`).join('')}
      </div>
      <div class="hero">
        <div class="hero-copy">
          <span class="hero-kicker">${icon('sparkle', 14)} ${esc(pick(c.name))} · ${esc(pick(currentUnit.title))}</span>
          <h2>${esc(pick(c.hero).title)}</h2>
          <p>${esc(pick(c.hero).text)}</p>
          <div class="hero-actions">
            <button class="btn btn-sun" data-action="continue">${icon('play', 18)} ${esc(cta)}</button>
            <span class="hero-meta"><b>${esc(pick(next.title))}</b><span>${icon('clock', 13)} ${t('min')}: 5</span></span>
          </div>
        </div>
        <div class="hero-art" aria-hidden="true">
          <span class="hero-blob"></span><span class="hero-ring ring-1"></span><span class="hero-ring ring-2"></span>
          <span class="speech-bubble bubble-1">${esc(c.greetings[0])}</span><span class="speech-bubble bubble-2">${esc(c.greetings[1])}</span>
          <span class="hero-spark s1">${icon('sparkle', 22)}</span><span class="hero-spark s2">${icon('sparkle', 16)}</span>
          <img src="assets/mascot.svg" alt="" class="hero-mascot" />
        </div>
      </div>
      <div class="section-head"><div><h2>${esc(t('pathTitle'))}</h2><p>${esc(t('pathSub'))}</p></div></div>
      ${c.units.map((unit, i) => renderUnit(c, unit, i)).join('')}
    </div>
    <aside class="rail">
      ${renderGoalCard()}
      ${renderLeagueCard()}
      <div class="rail-card rail-tip"><img src="assets/mascot.svg" alt="" /><div><h3>${esc(t('tipTitle'))}</h3><p>${esc(t('tipText'))}</p></div></div>
    </aside>
  </section>`;
}

function renderGoalCard() {
  const xp = todayXp();
  const pct = Math.min(100, Math.round((xp / DAILY_GOAL) * 100));
  const r = 34;
  const circ = 2 * Math.PI * r;
  const done = xp >= DAILY_GOAL;
  return `<div class="rail-card goal-card">
    <div class="goal-ring" role="img" aria-label="${esc(t('dailyGoal'))}: ${xp} / ${DAILY_GOAL} XP">
      <svg viewBox="0 0 84 84"><circle class="goal-ring-track" cx="42" cy="42" r="${r}"/><circle class="goal-ring-fill" cx="42" cy="42" r="${r}" stroke-dasharray="${circ}" stroke-dashoffset="${circ * (1 - pct / 100)}"/></svg>
      <span class="goal-ring-label">${pct}%</span>
    </div>
    <div class="goal-copy">
      <h3>${esc(t('dailyGoal'))}</h3>
      <p>${done ? esc(t('dailyGoalDone')) : esc(t('dailyGoalHint'))}</p>
      <b>${xp} / ${DAILY_GOAL} XP</b>
    </div>
  </div>`;
}

function leaderboardEntries() {
  const list = LEADERBOARD.map((u) => ({ name: pick(u.name), xp: u.xp, color: u.color, you: false }));
  list.push({ name: displayName(), xp: state.xp, color: '#17594f', you: true });
  return list.sort((a, b) => b.xp - a.xp);
}
function renderLeagueCard() {
  const entries = leaderboardEntries();
  const youIdx = entries.findIndex((e) => e.you);
  let shown = entries.slice(0, 4);
  if (youIdx >= 4) shown = [...entries.slice(0, 3), entries[youIdx]];
  return `<div class="rail-card">
    <div class="rail-head">${icon('trophy', 18)}<h3>${esc(t('league'))}</h3></div>
    ${shown.map((e) => {
      const rank = entries.indexOf(e) + 1;
      return `<div class="league-mini-row ${e.you ? 'is-you' : ''}"><span class="rank-num">${rank}</span><span class="avatar" style="--avatar:${e.color}">${esc(Array.from(e.name)[0] || 'Z')}</span><span class="league-mini-name">${esc(e.name)}</span><span class="league-mini-xp">${e.xp} XP</span></div>`;
    }).join('')}
    <button class="rail-link" data-action="go-view" data-value="leaderboard">${esc(t('seeAll'))} ${icon('arrowRight', 14)}</button>
  </div>`;
}

function renderUnit(c, unit, unitIndex) {
  const flat = allLessons(c);
  const doneIds = state.completed[c.id] || [];
  const unitDone = unit.lessons.filter((l) => doneIds.includes(l.id)).length;
  const pct = Math.round((unitDone / unit.lessons.length) * 100);
  return `<section class="unit unit-${unit.style}" aria-labelledby="unit-${unit.id}">
    <header class="unit-header">
      <div class="unit-head-copy">
        <span class="unit-kicker">${esc(t('unit', { n: unitIndex + 1 }))}</span>
        <h2 id="unit-${unit.id}">${esc(pick(unit.title))}</h2>
        <p>${esc(pick(unit.description))}</p>
      </div>
      <div class="unit-side">
        <div class="unit-count">${icon('book', 17)}<span>${esc(t('unitProgress', { done: unitDone, total: unit.lessons.length }))}</span></div>
        <div class="unit-bar"><span style="width:${pct}%"></span></div>
      </div>
      <span class="unit-ornament o1"></span><span class="unit-ornament o2"></span>
    </header>
    <div class="unit-path">
      ${unit.lessons.map((lesson) => {
        const i = flat.findIndex((l) => l.id === lesson.id);
        const within = unit.lessons.indexOf(lesson);
        const status = statusOf(c, lesson.id);
        const dx = PATH_X[i % PATH_X.length];
        const prevDx = PATH_X[(i - 1 + PATH_X.length) % PATH_X.length];
        const statusText = status === 'completed' ? t('statusDone') : status === 'locked' ? t('statusLocked') : t('startHere');
        const conn = within > 0 ? `<svg class="node-connector" viewBox="0 0 300 124" width="300" height="124" aria-hidden="true"><path d="M${150 + prevDx} 0 C ${150 + prevDx} 46, ${150 + dx} 78, ${150 + dx} 124"/></svg>` : '';
        return `<div class="path-step">
          ${conn}
          <div class="node-wrap" style="--dx:${dx}px">
            <button class="node node-${status}" data-action="open-lesson" data-value="${lesson.id}" aria-label="${esc(pick(lesson.title))} — ${esc(statusText)}" title="${esc(pick(lesson.title))} · ${esc(statusText)}" ${status === 'locked' ? 'aria-disabled="true"' : ''}>
              ${status === 'completed' ? icon('check', 34) : status === 'locked' ? icon('lock', 26) : icon(lesson.icon, 32)}
            </button>
            ${status === 'active' ? `<span class="node-bubble">${esc(t('startHere'))}</span>` : ''}
          </div>
        </div>`;
      }).join('')}
    </div>
  </section>`;
}

/* ---------- practice ---------- */
function renderPractice() {
  const c = course();
  const stats = courseStats(c);
  const done = stats.doneLessons;
  return `<section class="page">
    <header class="page-head">
      <span class="eyebrow">${icon('practice', 14)} ${esc(t('navPractice'))} · ${esc(pick(c.name))}</span>
      <h1>${esc(t('practiceTitle'))}</h1>
      <p>${esc(t('practiceSub'))}</p>
    </header>
    <div class="practice-grid">
      <article class="practice-feature">
        <div class="pf-copy">
          <span class="mini-tag">${icon('sparkle', 14)} ${esc(t('reviewTag'))}</span>
          <h2>${esc(t('mixedPractice'))}</h2>
          <p>${esc(t('mixedPracticeSub'))}</p>
          <button class="btn btn-primary" data-action="start-mixed" ${done.length ? '' : 'disabled'}>${icon('play', 17)} ${esc(t('startPractice'))}</button>
          ${done.length ? '' : `<p class="form-hint">${esc(t('needMore'))}</p>`}
        </div>
        <img src="assets/mascot.svg" alt="" />
      </article>
      <article class="practice-list-card">
        <h2>${esc(t('completedLessons'))}</h2>
        ${done.length ? `<ul class="review-list">${done.map((l, i) => `<li>
          <span class="review-num">${String(i + 1).padStart(2, '0')}</span>
          <div><b>${esc(pick(l.title))}</b><small>${esc(pick(unitOfLesson(c, l.id).title))}</small></div>
          <button class="btn btn-soft btn-sm" data-action="open-lesson" data-value="${l.id}">${icon('refresh', 15)} ${esc(t('replay'))}</button>
        </li>`).join('')}</ul>` : `<div class="empty-state">
          <div class="empty-icon">${icon('book', 32)}</div>
          <b>${esc(t('practiceEmptyTitle'))}</b>
          <p>${esc(t('practiceEmptyText'))}</p>
          <button class="btn btn-primary" data-action="open-first">${icon('play', 17)} ${esc(t('goToFirst'))}</button>
        </div>`}
      </article>
    </div>
  </section>`;
}

/* ---------- leaderboard ---------- */
function renderLeaderboard() {
  const entries = leaderboardEntries();
  return `<section class="page">
    <header class="page-head">
      <span class="eyebrow">${icon('trophy', 14)} ${esc(t('leagueName'))}</span>
      <h1>${esc(t('leaderboardTitle'))}</h1>
      <p>${esc(t('leaderboardSub'))}</p>
    </header>
    <div class="league-card">
      <div class="league-head">
        <div class="league-emblem">${icon('trophy', 28)}</div>
        <div><span class="eyebrow">${esc(t('league'))}</span><h2>${esc(t('leaderboardTitle'))}</h2></div>
        <span class="league-count">${icon('users', 15)} ${entries.length} ${esc(t('players'))}</span>
      </div>
      <div class="league-table">
        ${entries.map((e, i) => `<div class="league-row ${e.you ? 'is-you' : ''}">
          <span class="league-rank rank-${i + 1}">${i + 1}</span>
          <span class="avatar" style="--avatar:${e.color}">${esc(Array.from(e.name)[0] || 'Z')}</span>
          <span class="league-name">${esc(e.name)}${e.you ? ` <em>${esc(t('you'))}</em>` : ''}</span>
          <span class="league-xp">${icon('bolt', 15)} ${e.xp} XP</span>
        </div>`).join('')}
      </div>
    </div>
  </section>`;
}

/* ---------- profile ---------- */
function achievements() {
  const totalDone = COURSES.reduce((sum, c) => sum + courseStats(c).done, 0);
  const anyCourse = COURSES.some((c) => { const s = courseStats(c); return s.done === s.total; });
  const activeCourses = COURSES.filter((c) => state.completed[c.id] && state.completed[c.id].length > 0).length;
  return [
    { key: 'achFirst', icon: 'flag', unlocked: totalDone >= 1 },
    { key: 'achStreak', icon: 'fire', unlocked: state.streak >= 3 },
    { key: 'achXp', icon: 'bolt', unlocked: state.xp >= 100 },
    { key: 'achPerfect', icon: 'star', unlocked: state.perfect.length >= 1 },
    { key: 'achCourse', icon: 'graduation', unlocked: anyCourse },
    { key: 'achPolyglot', icon: 'globe', unlocked: activeCourses >= 2 },
  ];
}
function renderProfile() {
  const totalDone = COURSES.reduce((sum, c) => sum + courseStats(c).done, 0);
  const achs = achievements();
  const unlockedCount = achs.filter((a) => a.unlocked).length;
  return `<section class="page">
    <header class="page-head">
      <span class="eyebrow">${icon('user', 14)} ${esc(t('profileTitle'))}</span>
      <h1>${esc(t('profileTitle'))}</h1>
      <p>${esc(t('profileSub'))}</p>
    </header>
    <div class="profile-grid">
      <article class="profile-card profile-hero-card">
        <div class="profile-avatar-wrap"><img src="assets/mascot.svg" alt="" /></div>
        <div><span class="eyebrow">${esc(t('profileTitle'))}</span><h2>${esc(displayName())}</h2><p>${esc(t('profileMotto'))}</p></div>
      </article>
      <form class="profile-card name-card" data-form="name">
        <label for="name-input">${esc(t('editName'))}</label>
        <div class="name-row">
          <input id="name-input" name="name" type="text" maxlength="24" autocomplete="off" placeholder="${esc(t('namePlaceholder'))}" value="${esc(state.name)}" />
          <button class="btn btn-primary btn-sm" type="submit">${esc(t('save'))}</button>
        </div>
      </form>
    </div>
    <div class="stat-grid">
      <div class="stat-card"><span class="stat-icon">${icon('bolt', 19)}</span><b>${state.xp}</b><small>${esc(t('totalXp'))}</small></div>
      <div class="stat-card"><span class="stat-icon">${icon('fire', 19)}</span><b>${state.streak}</b><small>${esc(t('streakLabel'))}</small></div>
      <div class="stat-card"><span class="stat-icon">${icon('book', 19)}</span><b>${totalDone}</b><small>${esc(t('completedLessons'))}</small></div>
      <div class="stat-card"><span class="stat-icon">${icon('star', 19)}</span><b>${unlockedCount}/${achs.length}</b><small>${esc(t('achievements'))}</small></div>
    </div>
    <section class="ach-section">
      <h2>${esc(t('achievements'))}</h2>
      <div class="ach-grid">
        ${achs.map((a) => `<article class="ach-card ${a.unlocked ? 'is-unlocked' : ''}">
          <span class="ach-icon">${icon(a.unlocked ? a.icon : 'lock', 21)}</span>
          <div><b>${esc(t(a.key))}</b><small>${esc(t(`${a.key}D`))}</small>${a.unlocked ? `<span class="ach-state">${icon('check', 12)} ${esc(t('unlocked'))}</span>` : ''}</div>
        </article>`).join('')}
      </div>
    </section>
    <section class="course-progress-card">
      <h2>${esc(t('progressByCourse'))}</h2>
      ${COURSES.map((c) => { const s = courseStats(c); return `<div class="cp-row">
        <span class="course-badge tone-${c.tone}">${c.badge}</span>
        <div class="cp-info"><b>${esc(pick(c.name))}</b><div class="cp-bar"><span style="width:${s.pct}%"></span></div></div>
        <span class="cp-count">${s.done}/${s.total}</span>
      </div>`; }).join('')}
    </section>
    <section class="profile-card voice-settings-card">
      <div class="card-title"><h2>🔊 Танзимоти овоз / Настройки голоса</h2></div>
      <p class="muted" id="bao-voice-note">Загружаем доступные китайские голоса устройства…</p>
      <div class="field">
        <label for="bao-voice-select">Китайский голос (普通话)</label>
        <select id="bao-voice-select" class="voice-select">
          <option value="">Автоматически — системный голос</option>
        </select>
      </div>
      <div class="field">
        <label for="bao-voice-rate">Скорость: <output id="bao-voice-rate-value">${Number(state.voiceRate || 0.9).toFixed(1)}×</output></label>
        <input id="bao-voice-rate" class="voice-rate" type="range" min="0.6" max="1.2" step="0.1" value="${Number(state.voiceRate || 0.9)}" />
      </div>
      <button class="btn btn-secondary btn-sm" type="button" data-action="test-voice">▶ Прослушать пример</button>
    </section>
    <section class="danger-zone">
      <div><b>${esc(t('settings'))}</b><p>${esc(t('resetTextShort'))}</p></div>
      <button class="btn btn-danger-soft btn-sm" data-action="ask-reset">${icon('refresh', 15)} ${esc(t('resetProgress'))}</button>
    </section>
  </section>`;
}

/* ---------- app render ---------- */
function renderView() {
  if (state.view === 'practice') return renderPractice();
  if (state.view === 'leaderboard') return renderLeaderboard();
  if (state.view === 'profile') return renderProfile();
  return renderLearn();
}
function renderApp() {
  document.body.dataset.screen = 'app';
  app.innerHTML = `<div class="app-shell">
    ${renderSidebar()}
    <div class="main-shell">
      ${renderTopbar()}
      <main class="content" id="main-content">${renderView()}</main>
    </div>
  </div>${renderMobileNav()}`;
  refreshVoiceSettings();
}
function renderModalHtml() {
  if (!modal) return '';
  const isReset = modal.type === 'reset';
  return `<div class="modal-backdrop" data-action="modal-backdrop">
    <div class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <div class="modal-icon">${icon(isReset ? 'refresh' : 'flag', 26)}</div>
      <h2 id="modal-title">${esc(t(isReset ? 'resetTitle' : 'exitTitle'))}</h2>
      <p>${esc(t(isReset ? 'resetText' : 'exitText'))}</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-action="close-modal">${esc(t(isReset ? 'cancel' : 'stay'))}</button>
        <button class="btn ${isReset ? 'btn-danger' : 'btn-primary'}" data-action="${isReset ? 'confirm-reset' : 'confirm-exit'}">${esc(t(isReset ? 'confirmReset' : 'exit'))}</button>
      </div>
    </div>
  </div>`;
}
function syncModal() {
  overlay.innerHTML = renderModalHtml();
  if (modal) requestAnimationFrame(() => { const btn = overlay.querySelector('.modal .btn-ghost'); if (btn) btn.focus({ preventScroll: true }); });
}
function closeModal() { modal = null; syncModal(); }
function renderToast() {
  toastRoot.innerHTML = toast ? `<div class="toast toast-${toast.tone || 'info'}">${icon(toast.tone === 'error' ? 'info' : 'check', 17)}<span>${esc(toast.text)}</span></div>` : '';
}
function showToast(text, tone = 'info') {
  toast = { text, tone };
  renderToast();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast = null; renderToast(); }, 3200);
}
function render() {
  document.documentElement.lang = state.lang === 'tg' ? 'tg' : 'ru';
  if (session) { renderLesson(); return; }
  if (summary) { renderSummary(); syncModal(); renderToast(); return; }
  renderApp();
  syncModal();
  renderToast();
}

/* ---------- lesson ---------- */
function startLesson(courseId, lessonId) {
  const c = courseById(courseId);
  const flat = allLessons(c);
  const idx = flat.findIndex((l) => l.id === lessonId);
  if (idx < 0) return;
  const status = statusOf(c, lessonId);
  if (status === 'locked') { showToast(t('lockedToast')); return; }
  const lesson = flat[idx];
  state.courseId = c.id;
  saveState();
  initSession({ courseId: c.id, lessonId: lesson.id, title: lesson.title, exercises: lesson.exercises, isReview: false });
}
function startMixedPractice() {
  const c = course();
  const done = courseStats(c).doneLessons;
  if (!done.length) { showToast(t('needMore')); return; }
  const pool = shuffle(done.flatMap((l) => l.exercises));
  initSession({
    courseId: c.id, lessonId: null, isReview: true,
    title: { tg: 'Машқи омехта', ru: 'Смешанная практика' },
    exercises: pool.slice(0, Math.min(6, pool.length)),
  });
}
function initSession(data) {
  session = {
    ...data, index: 0, hearts: MAX_HEARTS, correct: 0, wrong: 0, checked: false, isCorrect: false,
    selected: null, typed: '', showTranscript: false, tokens: [], bank: [], leftOrder: [], rightOrder: [],
    leftSel: null, matched: [], matchHint: false, wrongRight: null,
  };
  summary = null; modal = null;
  setupExercise();
  render();
  window.scrollTo(0, 0);
}
function setupExercise() {
  const ex = session.exercises[session.index];
  session.checked = false; session.isCorrect = false; session.selected = null; session.typed = '';
  session.showTranscript = false; session.tokens = []; session.bank = [];
  session.leftOrder = []; session.rightOrder = []; session.leftSel = null; session.matched = []; session.matchHint = false; session.wrongRight = null;
  if (ex.type === 'translate') {
    session.bank = shuffle(ex.tokens.map((text, id) => ({ id, text })));
  }
  if (ex.type === 'match') {
    session.leftOrder = shuffle(ex.pairs.map((_, i) => i));
    session.rightOrder = shuffle(ex.pairs.map((_, i) => i));
  }
}
function sessionCourse() { return courseById(session.courseId); }
function currentExercise() { return session ? session.exercises[session.index] : null; }
function optionLabel(opt) { return typeof opt === 'string' ? opt : pick(opt); }
function octx() { return sessionCourse(); }

function renderLesson() {
  const c = sessionCourse();
  const ex = currentExercise();
  const total = session.exercises.length;
  const step = session.index + (session.checked ? 1 : 0);
  const progress = Math.max(4, Math.round((step / total) * 100));
  document.body.dataset.screen = 'lesson';
  app.innerHTML = `<div class="lesson-screen">
    <header class="lesson-top">
      <button class="icon-btn lesson-close" data-action="ask-exit" aria-label="${esc(t('exit'))}" title="${esc(t('exit'))}">${icon('close', 22)}</button>
      <div class="lesson-progress-wrap">
        <div class="lesson-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${step}" aria-label="${session.index + 1} / ${total}"><span style="width:${progress}%"></span></div>
        <div class="lesson-top-meta"><span>${esc(pick(session.title))}</span><span>${session.index + 1} / ${total}</span></div>
      </div>
      <div class="hearts ${session.hearts <= 2 ? 'hearts-low' : ''}" title="${esc(t('hearts'))}" aria-label="${esc(t('hearts'))}: ${session.hearts}">${icon('heart', 21)}<b>${session.hearts}</b></div>
    </header>
    <main class="lesson-main">
      <div class="exercise" data-key="${session.index}-${session.checked ? 'c' : 'q'}">${renderExercise(ex, c)}</div>
    </main>
    ${renderLessonFooter(ex)}
  </div>`;
  syncModal();
  renderToast();
  if (ex.type === 'type' && !session.checked && !modal) {
    requestAnimationFrame(() => { const input = $('#type-input'); if (input) input.focus({ preventScroll: true }); });
  }
}

function exTagName(ex) {
  return { choice: t('tagChoice'), listen: t('tagListen'), translate: t('tagTranslate'), match: t('tagMatch'), type: t('tagType') }[ex.type] || '';
}
function exPrompt(ex) {
  if (ex.type === 'listen') return t('listenPrompt');
  if (ex.type === 'translate') return t('translatePrompt');
  if (ex.type === 'match') return t('matchPrompt');
  return pick(ex.prompt);
}
function sourceLabel(c) {
  if (c.sourceMode === 'tg') return t('tajikLabel');
  return state.lang === 'tg' ? t('tajikLabel') : t('russianLabel');
}
function matchRight(pair) {
  const c = octx();
  return c.sourceMode === 'tg' ? (pair.right.tg ?? pick(pair.right)) : pick(pair.right);
}

function renderExercise(ex, c) {
  let body = '';
  if (ex.type === 'choice') {
    body = `<div class="question-card">
      <div class="question-meta">${icon('sparkle', 13)} ${esc(t('tagChoice'))}</div>
      <div class="question-main">${esc(pick(ex.question))}</div>
      ${ex.questionSub ? `<div class="question-sub">${esc(ex.questionSub)}</div>` : ''}
    </div>${renderOptions(ex)}`;
  } else if (ex.type === 'listen') {
    const showText = session.showTranscript || session.checked;
    body = `<div class="listen-card">
        <button class="audio-btn" data-action="play-audio" aria-label="${esc(t('audioPlay'))}">${icon('volume', 36)}</button>
        <div class="audio-side"><span class="audio-caption">${esc(t('audioCaption'))}</span><button class="audio-slow" data-action="play-audio" data-slow="1">${icon('volume', 15)} ${esc(t('listenSlow'))}</button></div>
      </div>
      ${showText ? `<div class="transcript"><span>${icon('volume', 13)} ${esc(t('audioHeard'))}</span><b>${esc(ex.audio)}</b>${ex.roman ? `<small>${esc(ex.roman)}</small>` : ''}</div>` : `<button class="link-btn" data-action="show-transcript">${esc(t('showTranscript'))}</button>`}
      ${renderOptions(ex)}`;
  } else if (ex.type === 'translate') {
    const sep = ex.join ?? ' ';
    const zoneClass = session.checked ? (session.isCorrect ? 'is-correct' : 'is-wrong') : '';
    body = `<div class="translate-card">
      <div class="translate-source">
        <div class="bubble-meta"><span>${esc(sourceLabel(c))}</span>${icon('arrowRight', 14)}<span class="target-chip">${esc(pick(c.targetLabel))}</span></div>
        <p class="source-sentence">${esc(pick(ex.source))}</p>
      </div>
      <div class="answer-zone ${zoneClass}">
        <div class="answer-tokens ${session.tokens.length ? '' : 'is-empty'}">${session.tokens.length ? session.tokens.map((id) => { const item = session.bank.find((b) => b.id === id); return `<button class="token" data-action="remove-token" data-value="${id}" ${session.checked ? 'disabled' : ''}>${esc(item.text)}</button>`; }).join('') : `<span class="answer-placeholder">${esc(t('bankHint'))}</span>`}</div>
        <div class="bank">${session.bank.map((item) => { const used = session.tokens.includes(item.id); return `<button class="token" data-action="add-token" data-value="${item.id}" ${used || session.checked ? 'disabled' : ''}>${esc(item.text)}</button>`; }).join('')}</div>
      </div>
    </div>`;
  } else if (ex.type === 'match') {
    body = `<div class="match-board">
        <div class="match-col"><div class="match-col-head">${esc(pick(c.targetLabel))}</div>${session.leftOrder.map((pi) => { const p = ex.pairs[pi]; const matched = session.matched.includes(pi); const selected = session.leftSel === pi; return `<button class="match-item ${selected ? 'is-selected' : ''} ${matched ? 'is-matched' : ''}" data-action="match-left" data-value="${pi}" ${matched || session.checked ? 'disabled' : ''}>${esc(p.left)}${p.leftSub ? `<small>${esc(p.leftSub)}</small>` : ''}</button>`; }).join('')}</div>
        <div class="match-col"><div class="match-col-head">${esc(c.sourceMode === 'tg' ? t('tajikLabel') : sourceLabel(c))}</div>${session.rightOrder.map((pi) => { const p = ex.pairs[pi]; const matched = session.matched.includes(pi); return `<button class="match-item ${matched ? 'is-matched' : ''} ${session.wrongRight === pi ? 'is-wrong' : ''}" data-action="match-right" data-value="${pi}" ${matched || session.checked ? 'disabled' : ''}>${esc(matchRight(p))}</button>`; }).join('')}</div>
      </div>
      ${session.matchHint ? `<div class="match-hint">${icon('info', 16)}<span>${esc(t('matchHint'))}</span></div>` : ''}
      ${session.matched.length === ex.pairs.length && !session.checked ? `<div class="match-done">${icon('check', 15)} ${esc(t('matchDone'))}</div>` : ''}`;
  } else if (ex.type === 'type') {
    body = `<div class="type-zone">
      <div class="translate-source">
        <div class="bubble-meta"><span>${esc(sourceLabel(c))}</span>${icon('arrowRight', 14)}<span class="target-chip">${esc(pick(c.targetLabel))}</span></div>
        <p class="source-sentence">${esc(pick(ex.question))}</p>
        ${ex.questionSub ? `<div class="question-sub">${esc(ex.questionSub)}</div>` : ''}
      </div>
      <form class="type-form" data-form="type" autocomplete="off">
        <input class="type-input" id="type-input" name="answer" type="text" lang="${c.speech}" value="${esc(session.typed)}" placeholder="${esc(pick(ex.placeholder) || t('answerPlaceholder'))}" autocomplete="off" autocapitalize="off" spellcheck="false" ${session.checked ? 'disabled' : ''} aria-label="${esc(t('typePrompt'))}" />
        ${ex.roman && !session.checked ? `<p class="type-hint">${icon('sparkle', 15)}<span>${esc(t('hintLabel'))}: <b>${esc(ex.roman)}</b></span></p>` : ''}
      </form>
    </div>`;
  }
  return `<div class="exercise-head"><span class="ex-tag">${icon('sparkle', 12)} ${esc(exTagName(ex))}</span><h1 class="ex-prompt">${esc(exPrompt(ex))}</h1></div>${body}`;
}

function renderOptions(ex) {
  return `<div class="options-grid">${ex.options.map((opt, i) => {
    let cls = '';
    if (session.checked) cls = i === ex.answer ? 'option-correct' : i === session.selected ? 'option-wrong' : 'option-dim';
    else if (session.selected === i) cls = 'option-selected';
    const sub = ex.sub && ex.sub[i] ? `<small>${esc(ex.sub[i])}</small>` : '';
    return `<button class="option ${cls}" data-action="select-option" data-value="${i}" ${session.checked ? 'disabled' : ''}><span class="option-key">${String.fromCharCode(65 + i)}</span><span class="option-label">${esc(optionLabel(opt))}${sub}</span>${session.checked && i === ex.answer ? `<span class="option-mark">${icon('check', 18)}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

function canCheckCurrent(ex) {
  if (!ex || session.checked) return false;
  if (ex.type === 'choice' || ex.type === 'listen') return session.selected !== null;
  if (ex.type === 'translate') return session.tokens.length > 0;
  if (ex.type === 'type') return session.typed.trim().length > 0;
  if (ex.type === 'match') return session.matched.length === ex.pairs.length;
  return false;
}
function correctAnswerText(ex) {
  if (ex.type === 'choice' || ex.type === 'listen') return optionLabel(ex.options[ex.answer]);
  if (ex.type === 'translate') return ex.answer.join(ex.join ?? ' ');
  if (ex.type === 'type') return ex.accepted[0];
  if (ex.type === 'match') return ex.pairs.map((p) => `${p.left} — ${matchRight(p)}`).join(', ');
  return '';
}
function renderFeedback(ex) {
  const title = session.isCorrect ? t('correctTitle') : session.hearts === 0 ? t('noHeartsTitle') : t('wrongTitle');
  const explain = ex.explain ? pick(ex.explain) : '';
  const answer = session.isCorrect ? '' : `<p class="feedback-answer">${esc(t('correctAnswer'))}: <b>${esc(correctAnswerText(ex))}</b>${ex.roman ? ` <span>(${esc(ex.roman)})</span>` : ''}</p>`;
  return `<div class="feedback-copy">
    <div class="feedback-icon">${icon(session.isCorrect ? 'check' : 'close', 22)}</div>
    <div><h3>${esc(title)}</h3>${answer}${explain ? `<p>${esc(explain)}</p>` : ''}</div>
  </div>`;
}
function renderLessonFooter(ex) {
  const checked = session.checked;
  const failedNow = checked && !session.isCorrect && session.hearts === 0;
  const action = checked
    ? `<button class="btn btn-primary btn-wide" data-action="next-exercise">${esc(failedNow ? t('showResult') : t('continueBtn'))} ${icon('arrowRight', 19)}</button>`
    : `<button class="btn btn-primary btn-wide" data-action="check-answer" ${canCheckCurrent(ex) ? '' : 'disabled'}>${esc(t('check'))}</button>`;
  return `<footer class="lesson-footer ${checked ? (session.isCorrect ? 'footer-correct' : 'footer-wrong') : ''}">
    <div class="lesson-footer-inner">
      ${checked ? renderFeedback(ex) : `<div class="footer-hint">${icon('sparkle', 17)}<span>${esc(t('footerHint'))}</span></div>`}
      <div class="footer-action">${action}</div>
    </div>
  </footer>`;
}

function foldText(value) {
  return String(value).toLowerCase().replace(/[.,!?;:’'"«»]/g, '').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}
function checkTyped(ex, value) {
  const val = foldText(value);
  const compact = val.replace(/\s+/g, '');
  return ex.accepted.some((a) => {
    const norm = foldText(a);
    if (norm === val) return true;
    return ex.join === '' && norm.replace(/\s+/g, '') === compact;
  });
}
function checkAnswer() {
  if (!session || session.checked) return;
  const ex = currentExercise();
  if (!canCheckCurrent(ex)) return;
  let correct = false;
  if (ex.type === 'choice' || ex.type === 'listen') correct = session.selected === ex.answer;
  else if (ex.type === 'translate') {
    const sep = ex.join ?? ' ';
    const built = session.tokens.map((id) => session.bank.find((b) => b.id === id).text).join(sep);
    correct = built === ex.answer.join(sep);
  } else if (ex.type === 'type') correct = checkTyped(ex, session.typed);
  else if (ex.type === 'match') correct = session.matched.length === ex.pairs.length;
  session.checked = true;
  session.isCorrect = correct;
  if (correct) session.correct += 1;
  else { session.wrong += 1; session.hearts = Math.max(0, session.hearts - 1); }
  renderLesson();
}
function nextExercise() {
  if (!session || !session.checked) return;
  const failedNow = session.hearts === 0 && !session.isCorrect;
  if (failedNow || session.index + 1 >= session.exercises.length) { finishLesson(!failedNow); return; }
  session.index += 1;
  setupExercise();
  renderLesson();
  window.scrollTo(0, 0);
}
function finishLesson(success) {
  const s = session;
  const total = s.exercises.length;
  let xpGain = 0;
  if (success) {
    xpGain = s.correct * 2 + 5;
    state.xp += xpGain;
    state.dailyXp = todayXp() + xpGain;
    state.dailyDate = todayKey();
    const today = todayKey();
    if (state.lastDay !== today) {
      state.streak = state.lastDay && dayDiff(state.lastDay, today) === 1 ? state.streak + 1 : 1;
      state.lastDay = today;
    }
    if (!s.isReview && s.lessonId) {
      const list = state.completed[s.courseId] || (state.completed[s.courseId] = []);
      if (!list.includes(s.lessonId)) list.push(s.lessonId);
      if (s.correct === total && !state.perfect.includes(s.lessonId)) state.perfect.push(s.lessonId);
    }
    saveState();
  }
  const next = success && !s.isReview ? nextLessonAfter(s.courseId, s.lessonId) : null;
  summary = {
    success, xpGain, correct: s.correct, total, accuracy: Math.round((s.correct / total) * 100),
    title: s.title, isReview: s.isReview, lessonId: s.lessonId, courseId: s.courseId,
    nextLessonId: next ? next.id : null, dailyXp: todayXp(), dailyGoal: DAILY_GOAL, streak: state.streak,
  };
  session = null;
  modal = null;
  render();
  window.scrollTo(0, 0);
}

function renderSummary() {
  const s = summary;
  const confetti = s.success ? Array.from({ length: 26 }, (_, i) => `<span class="confetti c${i % 6}" style="--x:${(i * 37) % 100}%;--d:${2.8 + (i % 5) * 0.45}s;--delay:${(i % 7) * 0.18}s;--r:${(i * 53) % 360}deg"></span>`).join('') : '';
  const title = s.success ? (s.isReview ? t('summaryReview') : t('summarySuccess')) : t('summaryFail');
  const sub = s.success ? (s.isReview ? t('summaryReviewSub') : t('summarySuccessSub')) : t('summaryFailSub');
  const goalPct = Math.min(100, Math.round((s.dailyXp / s.dailyGoal) * 100));
  const goalDone = s.dailyXp >= s.dailyGoal;
  let primaryAction;
  let primaryLabel;
  let secondaryAction;
  let secondaryLabel;
  if (!s.success) {
    primaryAction = 'retry-lesson'; primaryLabel = t('tryAgain');
    secondaryAction = 'go-home'; secondaryLabel = t('backHome');
  } else if (s.nextLessonId) {
    primaryAction = 'start-next'; primaryLabel = `${t('nextLesson')} ${icon('arrowRight', 18)}`;
    secondaryAction = 'go-home'; secondaryLabel = t('backHome');
  } else if (s.isReview) {
    primaryAction = 'go-home'; primaryLabel = t('backHome');
    secondaryAction = 'go-practice'; secondaryLabel = t('navPractice');
  } else {
    primaryAction = 'go-home'; primaryLabel = t('backHome');
    secondaryAction = 'go-practice'; secondaryLabel = t('navPractice');
  }
  document.body.dataset.screen = 'summary';
  app.innerHTML = `<div class="summary-screen ${s.success ? 'is-success' : 'is-fail'}">
    ${confetti}
    <div class="summary-card">
      <div class="summary-art"><span class="summary-halo"></span><img src="assets/mascot.svg" alt="" class="summary-mascot" /></div>
      <span class="summary-eyebrow">${esc(s.success ? (s.isReview ? t('reviewTag') : t('lessonDone')) : t('hearts'))}</span>
      <h1>${esc(title)}</h1>
      <p class="summary-sub">${esc(sub)}</p>
      ${s.success ? `
      <div class="summary-stats">
        <div class="summary-stat stat-highlight"><span class="stat-icon">${icon('bolt', 19)}</span><b>+${s.xpGain}</b><small>${esc(t('xpEarned'))}</small></div>
        <div class="summary-stat"><span class="stat-icon">${icon('target', 19)}</span><b>${s.accuracy}%</b><small>${esc(t('accuracy'))}</small></div>
        <div class="summary-stat"><span class="stat-icon">${icon('check', 19)}</span><b>${s.correct}/${s.total}</b><small>${esc(t('correctOf'))}</small></div>
      </div>
      <div class="summary-goal">
        <div class="goal-row"><span>${esc(t('dailyGoalSummary'))}</span><b>${s.dailyXp} / ${s.dailyGoal} XP</b></div>
        <div class="goal-bar"><span style="width:${goalPct}%"></span></div>
        ${goalDone ? `<span class="goal-done">${icon('sparkle', 15)} ${esc(t('dailyGoalDone'))}</span>` : ''}
      </div>` : `<div class="summary-fail-box">${icon('heart', 21)}<span>${esc(t('summaryFailBox'))}</span></div>`}
      <div class="summary-actions">
        <button class="btn btn-primary btn-wide" data-action="${primaryAction}">${primaryLabel}</button>
        <button class="btn btn-ghost btn-wide" data-action="${secondaryAction}">${esc(secondaryLabel)}</button>
      </div>
    </div>
  </div>`;
}

/* ---------- audio ---------- */
function chineseVoices() {
  if (!('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices().filter((v) => /^zh([_-]|$)/i.test(v.lang || ''));
}
function selectedVoice() {
  const voices = chineseVoices();
  return voices.find((v) => v.voiceURI === state.voiceURI) || null;
}
function refreshVoiceSettings() {
  const select = $('#bao-voice-select');
  const note = $('#bao-voice-note');
  if (!select) return;
  const voices = chineseVoices();
  const current = state.voiceURI;
  select.innerHTML = '<option value="">自动选择系统中文语音</option>' + voices.map((v) =>
    `<option value="${esc(v.voiceURI)}">${esc(v.name)} — ${esc(v.lang)}${v.default ? ' · 默认' : ''}</option>`
  ).join('');
  select.value = voices.some((v) => v.voiceURI === current) ? current : '';
  if (!voices.length) {
    note.textContent = '中文语音未找到。请在 Android 设置 → 文字转语音输出中安装中文语音数据，然后重新打开 Bao Chinese。';
  } else {
    note.textContent = `Доступно китайских голосов: ${voices.length}. Список зависит от голосов, установленных на устройстве.`;
  }
}
function speak(text, lang, rate = state.voiceRate || 0.9) {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') return false;
  try {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    u.rate = rate;
    const voice = selectedVoice() || chineseVoices().find((v) => v.lang.toLowerCase() === lang.toLowerCase()) ||
      chineseVoices().find((v) => v.lang.toLowerCase().startsWith(lang.split('-')[0].toLowerCase()));
    if (voice) { u.voice = voice; u.lang = voice.lang; }
    synth.speak(u);
    return true;
  } catch { return false; }
}
function playCurrentAudio(slow) {
  if (!session) return;
  const ex = currentExercise();
  if (!ex || !ex.audio) return;
  const ok = speak(ex.audio, sessionCourse().speech, slow ? Math.max(0.6, (state.voiceRate || 0.9) - 0.2) : (state.voiceRate || 0.9));
  if (!ok) {
    session.showTranscript = true;
    renderLesson();
    showToast(t('audioUnsupported'));
    return;
  }
  const btn = $('.audio-btn');
  if (btn) { btn.classList.add('is-playing'); setTimeout(() => btn.classList.remove('is-playing'), 1200); }
}

/* ---------- actions ---------- */
function handleOpenLesson(id) {
  startLesson(state.courseId, id);
}
function goView(view) {
  state.view = view;
  modal = null;
  render();
  window.scrollTo(0, 0);
}
function resetProgress() {
  const keep = { lang: state.lang, courseId: state.courseId, name: state.name, view: state.view || 'learn' };
  state = { ...defaultState(), ...keep };
  saveState();
}
function openExitModal() {
  if (!session) return;
  modal = { type: 'exit' };
  syncModal();
}
function confirmExit() {
  session = null;
  modal = null;
  state.view = 'learn';
  render();
  window.scrollTo(0, 0);
}

const actions = {
  'set-lang': (val) => {
    if (val !== 'tg' && val !== 'ru') return;
    if (state.lang === val) return;
    state.lang = val;
    saveState();
    render();
  },
  'set-course': (val) => {
    if (!COURSES.some((c) => c.id === val) || state.courseId === val) return;
    state.courseId = val;
    saveState();
    render();
    window.scrollTo(0, 0);
  },
  'go-view': (val) => { if (['learn', 'practice', 'leaderboard', 'profile'].includes(val)) goView(val); },
  'open-lesson': (val) => handleOpenLesson(val),
  'open-first': () => { const c = course(); const first = allLessons(c)[0]; if (first) startLesson(c.id, first.id); },
  'continue': () => {
    const c = course();
    const s = courseStats(c);
    const target = s.nextLesson || s.lessons[s.lessons.length - 1];
    if (target) startLesson(c.id, target.id);
  },
  'start-mixed': () => startMixedPractice(),
  'start-next': () => { if (summary && summary.nextLessonId) startLesson(summary.courseId, summary.nextLessonId); },
  'retry-lesson': () => {
    if (!summary) return;
    if (summary.isReview) startMixedPractice();
    else startLesson(summary.courseId, summary.lessonId);
  },
  'go-home': () => { summary = null; state.view = 'learn'; render(); window.scrollTo(0, 0); },
  'go-practice': () => { summary = null; state.view = 'practice'; render(); window.scrollTo(0, 0); },
  'ask-reset': () => { modal = { type: 'reset' }; syncModal(); },
  'confirm-reset': () => {
    resetProgress(); modal = null; saveState(); render(); showToast(t('resetDone'), 'success');
  },
  'close-modal': () => closeModal(),
  'modal-backdrop': (val, el, event) => { if (event.target === el) closeModal(); },
  'ask-exit': () => openExitModal(),
  'confirm-exit': () => confirmExit(),
  'select-option': (val) => {
    if (!session || session.checked) return;
    session.selected = Number(val);
    renderLesson();
  },
  'play-audio': (val, el) => playCurrentAudio(el.dataset.slow === '1'),
  'test-voice': () => speak('你好！欢迎来到 Bao Chinese。我们一起学习中文吧！', 'zh-CN', state.voiceRate || 0.9),
  'show-transcript': () => { if (session) { session.showTranscript = true; renderLesson(); } },
  'add-token': (val) => {
    if (!session || session.checked) return;
    const id = Number(val);
    if (!session.tokens.includes(id)) session.tokens.push(id);
    renderLesson();
  },
  'remove-token': (val) => {
    if (!session || session.checked) return;
    const id = Number(val);
    session.tokens = session.tokens.filter((x) => x !== id);
    renderLesson();
  },
  'match-left': (val) => {
    if (!session || session.checked) return;
    const pi = Number(val);
    if (session.matched.includes(pi)) return;
    session.leftSel = session.leftSel === pi ? null : pi;
    session.matchHint = false;
    session.wrongRight = null;
    renderLesson();
  },
  'match-right': (val) => {
    if (!session || session.checked || session.leftSel === null) return;
    const pi = Number(val);
    if (session.matched.includes(pi)) return;
    if (session.leftSel === pi) {
      session.matched.push(pi); session.leftSel = null; session.matchHint = false; session.wrongRight = null;
    } else {
      session.leftSel = null; session.matchHint = true; session.wrongRight = pi;
    }
    renderLesson();
  },
  'check-answer': () => checkAnswer(),
  'next-exercise': () => nextExercise(),
};

document.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const action = el.dataset.action;
  if (actions[action]) {
    actions[action](el.dataset.value, el, event);
  }
});

document.addEventListener('input', (event) => {
  if (event.target && event.target.id === 'bao-voice-rate') {
    state.voiceRate = Math.min(1.2, Math.max(0.6, Number(event.target.value) || 0.9));
    const output = $('#bao-voice-rate-value');
    if (output) output.textContent = state.voiceRate.toFixed(1) + '×';
    saveState();
  }
  if (event.target && event.target.id === 'type-input' && session && !session.checked) {
    session.typed = event.target.value;
    const btn = $('[data-action="check-answer"]');
    if (btn) btn.disabled = !canCheckCurrent(currentExercise());
  }
});

document.addEventListener('change', (event) => {
  if (event.target && event.target.id === 'bao-voice-select') {
    state.voiceURI = event.target.value || '';
    saveState();
    showToast('Голос сохранён', 'success');
  }
});

document.addEventListener('submit', (event) => {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.dataset.form === 'type') {
    event.preventDefault();
    if (session && !session.checked && session.typed.trim()) checkAnswer();
  }
  if (form.dataset.form === 'name') {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim().slice(0, 24);
    if (!name) { showToast(t('nameEmpty'), 'error'); return; }
    state.name = name;
    saveState();
    render();
    showToast(t('saved'), 'success');
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && session && session.checked && !modal) {
    const active = document.activeElement;
    if (!active || active.tagName !== 'BUTTON') { event.preventDefault(); nextExercise(); }
    return;
  }
  if (event.key !== 'Escape') return;
  if (modal) { closeModal(); return; }
  if (session) { openExitModal(); return; }
  if (summary) { summary = null; state.view = 'learn'; render(); }
});

/* ---------- init ---------- */
function init() {
  document.documentElement.lang = state.lang === 'tg' ? 'tg' : 'ru';
  if (!['learn', 'practice', 'leaderboard', 'profile'].includes(state.view)) state.view = 'learn';
  render();
  if ('speechSynthesis' in window) {
    refreshVoiceSettings();
    window.speechSynthesis.addEventListener('voiceschanged', refreshVoiceSettings);
    setTimeout(refreshVoiceSettings, 300);
  }
}
init();
