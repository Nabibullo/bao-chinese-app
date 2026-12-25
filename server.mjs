import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import {
  ROOT, db, audit, getSetting, setSetting, DEFAULT_SETTINGS, MASK, PAYMENT_METHODS, providerConfigured, paymentOptions, getPlan,
  createUser, findUserByEmail, verifyPassword, createSession, deleteSession, getUserBySession, getUserById, publicUser, updateUser,
  getSubscription, hasPremiumAccess, getCurriculumOverview, getLessonRow, getLessonInfo, buildLessonExercises, completeLesson,
  listVocabulary, getVocabularyById, updateVocabulary, importVocabularyRows, getNotifications, markNotificationsRead, getUserStats,
  adminOverview, adminPayments, adminSubscriptions, adminPayouts, upsertPayout, adminUsers, adminVocabularyCounts, adminListLessons, setLessonAccess,
  normalizeCurriculum, ensureNotification, OWNER_EMAIL, isOwner, PROOFS_DIR, isFreeMode, setFreeMode,
  adminStudents, adminStudentDetail, adminActivatePremium, adminDeactivatePremium, adminSetPremiumExpiry, adminExtendSubscription,
  createPaymentRequest, listPaymentRequestsForUser, getPaymentRequest, adminPaymentRequests, paymentRequestCounts, adminReviewPaymentRequest,
  adminGetLesson, adminCreateLesson, adminUpdateLesson, adminDeleteLesson, adminSetLessonWords, adminCreateVocabulary, adminDeleteVocabulary,
  adminSetStudentStatus, adminGrantPremiumByEmail, adminGrantAction, adminGetGrants, adminReturnToFree,
  adminLevels, adminSetLevelAccess, adminAnalytics, getOwnerTwoFactorState, startOwnerTwoFactorSetup, enableOwnerTwoFactor,
  disableOwnerTwoFactor, createLoginChallenge, verifyLoginChallenge,
  passwordResetRequestGate, createPasswordResetCode, verifyPasswordResetCode, completePasswordReset, isPasswordResetEligible,
  RESET_CODE_TTL_MS, RESET_TOKEN_TTL_MS,
} from './server/store.mjs';
import { mailerConfigured, sendPasswordResetCode, mailErrorCode } from './server/mailer.mjs';
import {
  startCheckout, verifyAndHandlePaddleWebhook, handleAlifCallback, cancelPremium, updatePaymentMethod,
  runRenewalScheduler, startScheduler, getRetryPolicy, providerRuntimeInfo, adminCancelSubscription,
} from './server/payments.mjs';
import { readTable, canonicalVocabRows, payoutRows, centsFromDecimal, decimalFromCents, toCSV } from './server/tabular.mjs';

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const COOKIE = 'bao_session';
// Comma-separated public frontend origins allowed to call the API with cookies (GitHub Pages / Netlify).
const CORS_ORIGINS = new Set(String(process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean));
function allowedCorsOrigin(req) {
  const raw = String(req.headers.origin || '').trim();
  if (!raw) return null;
  try { const origin = new URL(raw).origin; return CORS_ORIGINS.has(origin) ? origin : null; } catch { return null; }
}
function isCrossSite(req) {
  const origin = allowedCorsOrigin(req);
  return Boolean(origin && origin !== originOf(req));
}

class HttpError extends Error {
  constructor(status, code, extra = {}) { super(code); this.status = status; this.code = code; this.extra = extra; }
}
const nowIso = () => new Date().toISOString();

function adminError(code, message) {
  const status = {
    STUDENT_NOT_FOUND: 404, SUBSCRIPTION_NOT_FOUND: 404, REQUEST_NOT_FOUND: 404, LESSON_NOT_FOUND: 404, WORD_NOT_FOUND: 404, GRANT_NOT_FOUND: 404,
    NO_ACTIVE_SUBSCRIPTION: 400, ALREADY_REVIEWED: 409, INVALID_DATE: 400, INVALID_LEVEL: 400, INVALID_LESSON_NO: 400,
    LESSON_NUMBER_TAKEN: 409, OWNER_ACCOUNT: 400, PROVIDER_MANAGED: 400, UNKNOWN_WORD: 400, HANZI_PINYIN_REQUIRED: 400, BAD_ACTION: 400,
    GRANT_NOT_ACTIVE: 400, GRANT_NOT_PAUSED: 400, NO_ACTIVE_GRANT: 400, INVALID_PLAN: 400, INVALID_STATUS: 400, INVALID_EMAIL: 400,
    ALREADY_ENABLED: 409, NO_PENDING_SETUP: 400, INVALID_2FA_CODE: 400, NOT_ENABLED: 400, BAD_CURRENT_PASSWORD: 400,
  }[code] || 400;
  return new HttpError(status, code, message ? { message } : {});
}
function detectImage(buffer) {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return { ext: 'png', mime: 'image/png' };
  if (buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP') return { ext: 'webp', mime: 'image/webp' };
  if (buffer.length >= 6 && ['GIF87a', 'GIF89a'].includes(buffer.subarray(0, 6).toString('ascii'))) return { ext: 'gif', mime: 'image/gif' };
  return null;
}

/* ---------- helpers ---------- */
// decodeURIComponent throws on malformed input such as "%"; return null instead.
function safeDecode(value) {
  try { return decodeURIComponent(value); } catch { return null; }
}
function parseCookies(req) {
  const out = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('='); if (i <= 0) continue;
    const value = safeDecode(part.slice(i + 1).trim());
    if (value !== null) out[part.slice(0, i).trim()] = value;
  }
  return out;
}
function sessionToken(req) {
  const auth = req.headers.authorization;
  if (auth && auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return parseCookies(req)[COOKIE] || null;
}
// Only trust X-Forwarded-For when the deployment explicitly confirms that requests
// arrive through a trusted reverse proxy which overwrites/appends this header.
const TRUST_PROXY = process.env.BAO_TRUST_PROXY === 'true';
function clientIp(req) {
  if (TRUST_PROXY) {
    const forwarded = String(req.headers['x-forwarded-for'] || '').split(',').map((v) => v.trim()).filter(Boolean);
    if (forwarded.length) return forwarded[0].slice(0, 128);
  }
  return String(req.socket.remoteAddress || 'unknown').slice(0, 128);
}
function originOf(req) {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() || 'http';
  return `${proto}://${req.headers.host || `localhost:${PORT}`}`;
}
function setSessionCookie(req, res, token, maxAge) {
  // Cross-site frontends (GitHub Pages -> Railway API) need SameSite=None; Secure. Same-origin keeps Lax.
  const crossSite = isCrossSite(req);
  const https = String(req.headers['x-forwarded-proto'] || '').includes('https');
  const secure = crossSite || https ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=${crossSite ? 'None' : 'Lax'}; Max-Age=${maxAge}${secure}`);
}
function clearSessionCookie(req, res) { setSessionCookie(req, res, '', 0); }
async function readRawBody(req, limit = 30 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'PAYLOAD_TOO_LARGE');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(body), 'Cache-Control': 'no-store' });
  res.end(body);
}
function sendRaw(res, status, body, headers = {}) { res.writeHead(status, { 'Cache-Control': 'no-store', ...headers }); res.end(body); }

const buckets = new Map();
let rateLimitCalls = 0;
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || now > entry.reset) {
    // Bound attacker-controlled key growth even during a burst of unique requests.
    if (!entry && buckets.size >= 20000) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) buckets.delete(oldestKey);
    }
    entry = { count: 1, reset: now + windowMs };
    buckets.set(key, entry);
  } else {
    entry.count += 1;
    if (entry.count > max) throw new HttpError(429, 'RATE_LIMITED');
  }
  // Remove expired entries periodically; the map remains capped above.
  rateLimitCalls += 1;
  if (rateLimitCalls % 256 === 0) {
    for (const [bucketKey, bucket] of buckets) {
      if (now > bucket.reset) buckets.delete(bucketKey);
    }
  }
}

function mePayload(user) {
  const sub = getSubscription(user.id);
  return {
    user: publicUser(user), subscription: sub, premium: hasPremiumAccess(user), isAdmin: isOwner(user), freeMode: isFreeMode(),
    stats: getUserStats(user.id), notifications: getNotifications(user.id), plan: getPlan(),
  };
}

const SIGNATURES = ['ai', 'company', 'lesson', 'payment', 'subscription'];

/* ---------- routes ---------- */
const routes = [];
function route(method, pattern, handler, opts = {}) {
  const keys = [];
  const regex = new RegExp('^' + pattern.replace(/:[a-zA-Z]+/g, (m) => { keys.push(m.slice(1)); return '([^/]+)'; }) + '$');
  routes.push({ method, regex, keys, handler, ...opts });
}

route('GET', '/api/health', async () => ({ ok: true, database: 'sqlite', time: nowIso(), freeMode: isFreeMode(), providers: providerRuntimeInfo(), email: { configured: mailerConfigured() } }));

/* --- auth --- */
route('POST', '/api/auth/register', async (ctx) => {
  rateLimit(`register:${ctx.ip}`, 20, 10 * 60 * 1000);
  const { email, password, name, preferredLang } = ctx.body || {};
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 254) throw new HttpError(400, 'INVALID_EMAIL');
  if (String(password || '').length < 8) throw new HttpError(400, 'WEAK_PASSWORD');
  if (findUserByEmail(cleanEmail)) throw new HttpError(409, 'EMAIL_TAKEN');
  const user = createUser({ email: cleanEmail, password: String(password), name: String(name || '').trim() || cleanEmail.split('@')[0], role: 'student', preferredLang });
  const sess = createSession(user.id);
  setSessionCookie(ctx.req, ctx.res, sess.token, sess.maxAge);
  audit(user.id, 'auth.register', 'user', user.id, null, ctx.ip);
  return [201, mePayload(getUserById(user.id))];
});

route('POST', '/api/auth/login', async (ctx) => {
  rateLimit(`login:${ctx.ip}`, 30, 10 * 60 * 1000);
  const { email, password } = ctx.body || {};
  const row = findUserByEmail(String(email || ''));
  if (!row || !verifyPassword(String(password || ''), row.password_hash)) { audit(row?.id ?? null, 'auth.login_failed', 'user', row?.id ?? null, { email: String(email || '').slice(0, 80) }, ctx.ip); throw new HttpError(401, 'INVALID_CREDENTIALS'); }
  if (row.status && row.status !== 'active') { audit(row.id, 'auth.login_blocked', 'user', row.id, null, ctx.ip); throw new HttpError(403, 'ACCOUNT_BLOCKED'); }
  // The owner account can require a second factor (TOTP or backup code) after the password check.
  if (isOwner(row) && getOwnerTwoFactorState().enabled) {
    const challenge = createLoginChallenge(row.id);
    return { twoFactorRequired: true, challengeToken: challenge.token, expiresAt: challenge.expiresAt };
  }
  const sess = createSession(row.id);
  setSessionCookie(ctx.req, ctx.res, sess.token, sess.maxAge);
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), row.id);
  audit(row.id, 'auth.login', 'user', row.id, null, ctx.ip);
  return mePayload(row);
});

route('POST', '/api/auth/2fa', async (ctx) => {
  rateLimit(`2fa:${ctx.ip}`, 20, 10 * 60 * 1000);
  const { challengeToken, code } = ctx.body || {};
  const result = verifyLoginChallenge(String(challengeToken || ''), String(code || ''));
  if (result.error === 'CHALLENGE_EXPIRED' || result.error === 'INVALID_2FA_CODE') { audit(null, 'auth.2fa_failed', 'user', null, { error: result.error }, ctx.ip); throw new HttpError(401, result.error, result.attemptsLeft !== undefined ? { attemptsLeft: result.attemptsLeft } : {}); }
  if (result.error === 'CHALLENGE_LOCKED') throw new HttpError(429, 'CHALLENGE_LOCKED');
  if (result.error === 'ACCOUNT_BLOCKED') throw new HttpError(403, 'ACCOUNT_BLOCKED');
  if (result.error) throw new HttpError(401, result.error);
  const row = getUserById(result.userId);
  if (!isOwner(row) || (row.status && row.status !== 'active')) throw new HttpError(403, 'FORBIDDEN');
  const sess = createSession(row.id);
  setSessionCookie(ctx.req, ctx.res, sess.token, sess.maxAge);
  db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?').run(nowIso(), row.id);
  audit(row.id, 'auth.login_2fa', 'user', row.id, { method: result.method, backupCodesLeft: result.backupCodesLeft }, ctx.ip);
  return mePayload(row);
});

route('POST', '/api/auth/logout', async (ctx) => {
  const token = sessionToken(ctx.req);
  if (token) deleteSession(token);
  clearSessionCookie(ctx.req, ctx.res);
  return { ok: true };
});

/* --- password reset (email one-time code) --- */
const RESET_GENERIC = {
  ok: true,
  message: 'If this email is registered, a verification code has been sent. It expires in 10 minutes.',
  expiresIn: RESET_CODE_TTL_MS / 1000,
  resendAfter: 60,
};
route('POST', '/api/auth/password-reset/request', async (ctx) => {
  const cleanEmail = String(ctx.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 254) throw new HttpError(400, 'INVALID_EMAIL');
  // The same persistent throttle is used for known, unknown, blocked and owner emails.
  const gate = passwordResetRequestGate(cleanEmail, ctx.ip);
  if (!gate.ok) throw new HttpError(429, 'RATE_LIMITED', { retryAfter: gate.retryAfter });
  const user = findUserByEmail(cleanEmail);
  if (isOwner(user)) {
    // The owner has a separate recovery process on the server (npm run owner:recover). Never email a web reset code for it.
    audit(user.id, 'auth.password_reset_owner_blocked', 'user', user.id, { email: cleanEmail }, ctx.ip);
    return RESET_GENERIC;
  }
  if (!isPasswordResetEligible(user)) return RESET_GENERIC;
  const created = createPasswordResetCode(user.id, { ip: ctx.ip });
  if (created.error) return RESET_GENERIC;
  audit(user.id, 'auth.password_reset_requested', 'user', user.id, { email: cleanEmail, expiresAt: created.expiresAt }, ctx.ip);
  // Send asynchronously so response timing does not reveal whether the email exists.
  sendPasswordResetCode(cleanEmail, created.code).catch((error) => {
    console.error('[bao] password reset email failed:', mailErrorCode(error));
    audit(user.id, 'auth.password_reset_mail_failed', 'user', user.id, { error: mailErrorCode(error) }, ctx.ip);
  });
  return RESET_GENERIC;
});
route('POST', '/api/auth/password-reset/verify', async (ctx) => {
  rateLimit(`reset-verify:${ctx.ip}`, 40, 15 * 60 * 1000);
  const cleanEmail = String(ctx.body?.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail) || cleanEmail.length > 254) throw new HttpError(400, 'INVALID_EMAIL');
  const result = verifyPasswordResetCode(cleanEmail, ctx.body?.code);
  if (result.error) {
    audit(null, 'auth.password_reset_failed', 'user', null, { email: cleanEmail.slice(0, 80) }, ctx.ip);
    throw new HttpError(400, result.error);
  }
  audit(result.userId, 'auth.password_reset_verified', 'user', result.userId, { email: cleanEmail }, ctx.ip);
  return { ok: true, resetToken: result.resetToken, expiresAt: result.expiresAt, expiresIn: result.ttlSeconds };
});
route('POST', '/api/auth/password-reset/confirm', async (ctx) => {
  const result = completePasswordReset(String(ctx.body?.resetToken || ''), String(ctx.body?.password || ''), { ip: ctx.ip });
  if (result.error === 'INVALID_RESET_TOKEN') throw new HttpError(400, 'INVALID_RESET_TOKEN');
  if (result.error === 'WEAK_PASSWORD') throw new HttpError(400, 'WEAK_PASSWORD');
  if (result.error === 'PASSWORD_TOO_LONG') throw new HttpError(400, 'PASSWORD_TOO_LONG');
  if (result.error) throw new HttpError(400, result.error);
  clearSessionCookie(ctx.req, ctx.res);
  return { ok: true, message: 'Password changed. Please log in with your new password.' };
});

route('GET', '/api/me', async (ctx) => mePayload(ctx.user), { auth: true });
route('PATCH', '/api/me', async (ctx) => {
  const result = updateUser(ctx.user.id, ctx.body || {});
  if (result?.error === 'BAD_CURRENT_PASSWORD') throw new HttpError(400, 'BAD_CURRENT_PASSWORD');
  if (result?.error === 'WEAK_PASSWORD') throw new HttpError(400, 'WEAK_PASSWORD');
  audit(ctx.user.id, 'profile.updated', 'user', ctx.user.id, null, ctx.ip);
  return mePayload(getUserById(ctx.user.id));
}, { auth: true });

route('GET', '/api/notifications', async (ctx) => ({ notifications: getNotifications(ctx.user.id) }), { auth: true });
route('POST', '/api/notifications/read', async (ctx) => { markNotificationsRead(ctx.user.id); return { ok: true }; }, { auth: true });

/* --- learning --- */
route('GET', '/api/curriculum', async (ctx) => getCurriculumOverview(ctx.user), { auth: true });
route('GET', '/api/lessons/:id', async (ctx) => {
  const lessonId = Number(ctx.params.id);
  const lesson = getLessonRow(lessonId);
  if (!lesson) throw new HttpError(404, 'LESSON_NOT_FOUND');
  if (lesson.is_premium && !hasPremiumAccess(ctx.user)) throw new HttpError(402, 'PREMIUM_REQUIRED', { lesson: getLessonInfo(lesson, ctx.user.id) });
  const lang = ctx.query.lang === 'ru' ? 'ru' : ctx.query.lang === 'tg' ? 'tg' : ctx.user.preferred_lang;
  return buildLessonExercises(lessonId, lang);
}, { auth: true });
route('POST', '/api/lessons/:id/complete', async (ctx) => {
  const lang = ctx.body?.lang === 'ru' ? 'ru' : ctx.body?.lang === 'tg' ? 'tg' : ctx.user.preferred_lang;
  try { return completeLesson(ctx.user, Number(ctx.params.id), ctx.body?.answers, lang); }
  catch (error) {
    if (error.code === 'PREMIUM_REQUIRED') throw new HttpError(402, 'PREMIUM_REQUIRED');
    if (error.code === 'LESSON_NOT_FOUND') throw new HttpError(404, 'LESSON_NOT_FOUND');
    throw error;
  }
}, { auth: true });

route('GET', '/api/vocabulary', async (ctx) => {
  try {
    return listVocabulary({
      curriculum: ctx.query.curriculum, level: ctx.query.level || null, search: ctx.query.search || '',
      page: ctx.query.page, limit: ctx.query.limit, premium: hasPremiumAccess(ctx.user),
    });
  } catch (error) { if (error.code === 'PREMIUM_REQUIRED') throw new HttpError(402, 'PREMIUM_REQUIRED'); throw error; }
}, { auth: true });

/* --- billing (student) --- */
route('GET', '/api/subscription/payment-options', async (ctx) => {
  const options = paymentOptions();
  const business = getSetting('business.profile');
  return { ...options, business, retryPolicy: getRetryPolicy(), subscription: getSubscription(ctx.user.id), premium: hasPremiumAccess(ctx.user), freeMode: isFreeMode() };
}, { auth: true });

route('POST', '/api/subscription/checkout', async (ctx) => {
  const body = ctx.body || {};
  if (isFreeMode()) throw new HttpError(403, 'FREE_MODE', { message: 'Payments are paused during the free development period.' });
  const result = await startCheckout(ctx.user, { provider: body.provider, method: body.method, consent: body.consent === true, origin: originOf(ctx.req) });
  if (result.error === 'FREE_MODE') throw new HttpError(403, 'FREE_MODE', { message: result.message });
  if (result.error === 'PROVIDER_NOT_CONFIGURED') throw new HttpError(503, 'PROVIDER_NOT_CONFIGURED', { message: 'Интеграция оплаты ещё не настроена администратором.' });
  if (result.error === 'CONSENT_REQUIRED') throw new HttpError(400, 'CONSENT_REQUIRED', { message: 'Нужно явное согласие на автоматическое продление.' });
  if (result.error === 'RECURRING_NOT_SUPPORTED') throw new HttpError(400, 'RECURRING_NOT_SUPPORTED', { message: result.message });
  if (result.error === 'PROVIDER_ERROR') throw new HttpError(502, 'PROVIDER_ERROR', { message: result.message });
  if (result.error) throw new HttpError(400, result.error, { message: result.message || result.error });
  return result;
}, { auth: true });

route('POST', '/api/subscription/cancel', async (ctx) => {
  // Students cancel at period end: the paid period stays accessible.
  if (isFreeMode()) throw new HttpError(403, 'FREE_MODE', { message: 'Payments are paused during the free development period.' });
  const result = await cancelPremium(ctx.user, { immediate: false });
  if (result.error === 'NO_ACTIVE_SUBSCRIPTION') throw new HttpError(400, 'NO_ACTIVE_SUBSCRIPTION');
  if (result.error === 'PROVIDER_NOT_CONFIGURED') throw new HttpError(503, 'PROVIDER_NOT_CONFIGURED');
  if (result.error === 'PROVIDER_ERROR') throw new HttpError(502, 'PROVIDER_ERROR', { message: result.message });
  return result;
}, { auth: true });

route('POST', '/api/subscription/update-payment-method', async (ctx) => {
  if (isFreeMode()) throw new HttpError(403, 'FREE_MODE', { message: 'Payments are paused during the free development period.' });
  const result = await updatePaymentMethod(ctx.user);
  if (result.error === 'NOT_SUPPORTED') throw new HttpError(400, 'NOT_SUPPORTED', { message: 'Обновление способа оплаты доступно для подписок Paddle.' });
  if (result.error === 'PROVIDER_NOT_CONFIGURED') throw new HttpError(503, 'PROVIDER_NOT_CONFIGURED');
  if (result.error) throw new HttpError(502, 'PROVIDER_ERROR', { message: result.message || result.error });
  return result;
}, { auth: true });

/* --- student: payment proof requests --- */
route('GET', '/api/payment-requests', async (ctx) => ({ requests: listPaymentRequestsForUser(ctx.user.id) }), { auth: true });
route('POST', '/api/payment-requests', async (ctx) => {
  if (isFreeMode()) throw new HttpError(403, 'FREE_MODE', { message: 'Payments are paused during the free development period.' });
  rateLimit(`proof:${ctx.user.id}`, 10, 10 * 60 * 1000);
  const b = ctx.body || {};
  const amountCents = centsFromDecimal(b.amount);
  if (!(amountCents > 0) || amountCents > 100000000) throw new HttpError(400, 'INVALID_AMOUNT');
  if (!b.screenshotBase64) throw new HttpError(400, 'SCREENSHOT_REQUIRED');
  let buffer;
  try { buffer = Buffer.from(String(b.screenshotBase64).replace(/^data:[^,]*,/, ''), 'base64'); } catch { throw new HttpError(400, 'BAD_IMAGE'); }
  if (!buffer.length) throw new HttpError(400, 'BAD_IMAGE');
  if (buffer.length > 5 * 1024 * 1024) throw new HttpError(413, 'IMAGE_TOO_LARGE');
  const img = detectImage(buffer);
  if (!img) throw new HttpError(400, 'INVALID_IMAGE', { message: 'Only JPG, PNG, WEBP or GIF images are accepted.' });
  const paidRaw = String(b.paidAt || '').trim();
  let paidAt = null;
  if (paidRaw) { const d = /^\d{4}-\d{2}-\d{2}$/.test(paidRaw) ? new Date(`${paidRaw}T12:00:00.000Z`) : new Date(paidRaw); if (!Number.isNaN(d.getTime())) paidAt = d.toISOString(); }
  const filename = `proof-${ctx.user.id}-${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${img.ext}`;
  fs.writeFileSync(path.join(PROOFS_DIR, filename), buffer, { mode: 0o600 });
  const request = createPaymentRequest(ctx.user.id, {
    amountCents, currency: 'USD', method: String(b.method || '').trim(), paidAt, note: String(b.note || '').trim(),
    screenshotPath: filename, screenshotMime: img.mime, screenshotName: String(b.filename || '').slice(0, 160),
  }, ctx.ip);
  return [201, { ok: true, request }];
}, { auth: true });

/* --- webhooks --- */
route('POST', '/api/webhooks/paddle', async (ctx) => {
  const result = await verifyAndHandlePaddleWebhook(ctx.req.headers['paddle-signature'], ctx.rawBody, ctx.ip);
  sendJson(ctx.res, result.ok ? 200 : (result.status || 400), { received: Boolean(result.ok), duplicate: Boolean(result.duplicate), error: result.error });
  return null;
}, { rawBody: true });

route('POST', '/api/webhooks/alif', async (ctx) => {
  let payload;
  try { payload = JSON.parse(ctx.rawBody.toString('utf8')); } catch { return [400, { received: false, error: 'BAD_JSON' }]; }
  const result = await handleAlifCallback(payload, ctx.ip);
  // Alif documents HTTP 200 as the acknowledgement; unknown orders are acknowledged and ignored.
  if (result.ok) return { received: true, ignored: Boolean(result.ignored), duplicate: Boolean(result.duplicate) };
  if (result.error === 'NOT_CONFIGURED') return [503, { received: false, error: result.error }];
  return [result.status || 500, { received: false, error: result.error }];
}, { rawBody: true });

/* --- admin --- */
const admin = { auth: true, admin: true };
route('GET', '/api/admin/overview', async () => ({ ...adminOverview(), vocabulary: adminVocabularyCounts(), providers: providerRuntimeInfo(), freeMode: isFreeMode() }), admin);
route('GET', '/api/admin/payments', async (ctx) => ({ payments: adminPayments({ status: ctx.query.status || '', limit: ctx.query.limit || 200 }) }), admin);
route('GET', '/api/admin/subscriptions', async () => ({ subscriptions: adminSubscriptions() }), admin);
route('GET', '/api/admin/users', async () => ({ users: adminUsers() }), admin);
route('GET', '/api/admin/students', async (ctx) => adminStudents({ search: ctx.query.search || '', filter: ctx.query.filter || 'all' }), admin);
route('POST', '/api/admin/students/:id/status', async (ctx) => {
  const result = adminSetStudentStatus(Number(ctx.params.id), ctx.body?.status, { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('POST', '/api/admin/students/:id/return-to-free', async (ctx) => {
  const id = Number(ctx.params.id);
  const user = getUserById(id);
  if (!user) throw adminError('STUDENT_NOT_FOUND');
  if (isOwner(user)) throw adminError('OWNER_ACCOUNT');
  // Provider-managed subscriptions are canceled through the provider first; then local rows and manual grants are closed.
  const activePaddle = db.prepare("SELECT * FROM subscriptions WHERE user_id = ? AND provider = 'paddle' AND status IN ('active','trialing','past_due','pending')").all(id);
  for (const s of activePaddle) {
    const r = await adminCancelSubscription(s.id, { immediate: true, actorId: ctx.user.id, ip: ctx.ip });
    if (r.error) throw adminError(r.error, r.message);
  }
  const result = adminReturnToFree(id, { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return { ok: true, ...result };
}, admin);
route('GET', '/api/admin/grants', async (ctx) => adminGetGrants({ status: ctx.query.status || '', search: ctx.query.search || '' }), admin);
route('POST', '/api/admin/grants', async (ctx) => {
  const b = ctx.body || {};
  const result = adminGrantPremiumByEmail({ email: b.email, plan: b.plan || 'Premium', days: b.days ?? 30, expiresAt: b.expiresAt || null, note: b.note || '', actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return [201, { ok: true, ...result }];
}, admin);
route('POST', '/api/admin/grants/:id/action', async (ctx) => {
  const b = ctx.body || {};
  const result = adminGrantAction(Number(ctx.params.id), { action: String(b.action || ''), days: b.days ?? 30, expiresAt: b.expiresAt || null, actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return { ok: true, ...result };
}, admin);
route('GET', '/api/admin/levels', async (ctx) => adminLevels({ curriculum: ctx.query.curriculum || '3.0' }), admin);
route('PUT', '/api/admin/levels/:level/access', async (ctx) => {
  const b = ctx.body || {};
  const result = adminSetLevelAccess(Number(ctx.params.level), { curriculum: b.curriculum || '3.0', isPremium: b.isPremium, isPublished: b.isPublished }, { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('GET', '/api/admin/analytics', async (ctx) => adminAnalytics({ curriculum: ctx.query.curriculum || '3.0' }), admin);
route('GET', '/api/admin/security/2fa', async () => getOwnerTwoFactorState(), admin);
route('POST', '/api/admin/security/2fa/setup', async (ctx) => {
  const result = startOwnerTwoFactorSetup({ actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('POST', '/api/admin/security/2fa/enable', async (ctx) => {
  const result = enableOwnerTwoFactor(String(ctx.body?.code || ''), { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('POST', '/api/admin/security/2fa/disable', async (ctx) => {
  const b = ctx.body || {};
  const result = disableOwnerTwoFactor({ password: b.password, code: b.code }, { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('GET', '/api/admin/students/:id', async (ctx) => {
  const detail = adminStudentDetail(Number(ctx.params.id));
  if (!detail) throw adminError('STUDENT_NOT_FOUND');
  return detail;
}, admin);
route('POST', '/api/admin/students/:id/premium', async (ctx) => {
  const id = Number(ctx.params.id); const b = ctx.body || {};
  const action = String(b.action || '');
  let result;
  if (action === 'activate') result = adminActivatePremium(id, { days: b.days ?? 30, expiresAt: b.expiresAt || null, actorId: ctx.user.id, ip: ctx.ip });
  else if (action === 'deactivate') result = adminDeactivatePremium(id, { actorId: ctx.user.id, ip: ctx.ip });
  else if (action === 'set-expiry') result = adminSetPremiumExpiry(id, b.expiresAt, { actorId: ctx.user.id, ip: ctx.ip });
  else throw adminError('BAD_ACTION');
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('GET', '/api/admin/payment-requests', async (ctx) => ({ requests: adminPaymentRequests({ status: ctx.query.status || '', limit: 250 }), counts: paymentRequestCounts() }), admin);
route('GET', '/api/admin/payment-requests/:id/screenshot', async (ctx) => {
  const req = getPaymentRequest(Number(ctx.params.id));
  if (!req || !req.screenshot_path) throw new HttpError(404, 'SCREENSHOT_NOT_FOUND');
  const file = path.join(PROOFS_DIR, path.basename(req.screenshot_path));
  if (!fs.existsSync(file)) throw new HttpError(404, 'SCREENSHOT_NOT_FOUND');
  const data = fs.readFileSync(file);
  const ext = path.extname(file).slice(1) || 'img';
  ctx.res.writeHead(200, { 'Content-Type': req.screenshot_mime || 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': 'no-store', 'Content-Disposition': `inline; filename="proof-${req.id}.${ext}"` });
  ctx.res.end(data);
  return null;
}, admin);
route('POST', '/api/admin/payment-requests/:id/approve', async (ctx) => {
  const b = ctx.body || {};
  const result = adminReviewPaymentRequest(Number(ctx.params.id), { action: 'approve', days: b.days ?? 30, expiresAt: b.expiresAt || null, note: b.note || '', actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('POST', '/api/admin/payment-requests/:id/reject', async (ctx) => {
  const b = ctx.body || {};
  const result = adminReviewPaymentRequest(Number(ctx.params.id), { action: 'reject', note: b.note || '', actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('POST', '/api/admin/subscriptions/:id/cancel', async (ctx) => {
  const b = ctx.body || {};
  const result = await adminCancelSubscription(Number(ctx.params.id), { immediate: b.immediate === true, actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error, result.message);
  return result;
}, admin);
route('POST', '/api/admin/subscriptions/:id/extend', async (ctx) => {
  const b = ctx.body || {};
  const result = adminExtendSubscription(Number(ctx.params.id), { days: b.days ?? 30, actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return result;
}, admin);
route('GET', '/api/admin/payouts', async () => ({ ...adminOverview().payouts, payouts: adminPayouts() }), admin);
route('GET', '/api/admin/audit', async () => ({
  logs: db.prepare('SELECT a.*, u.email AS user_email FROM audit_logs a LEFT JOIN users u ON u.id = a.user_id ORDER BY a.id DESC LIMIT 100').all().map((a) => ({ id: a.id, userId: a.user_id, userEmail: a.user_email, action: a.action, entityType: a.entity_type, entityId: a.entity_id, meta: a.meta_json ? JSON.parse(a.meta_json) : null, ip: a.ip, createdAt: a.created_at })),
  events: db.prepare('SELECT * FROM payment_events ORDER BY id DESC LIMIT 50').all().map((e) => ({ id: e.id, provider: e.provider, eventId: e.event_id, eventType: e.event_type, status: e.status, error: e.error, receivedAt: e.received_at, processedAt: e.processed_at })),
}), admin);

route('GET', '/api/admin/settings', async () => ({
  alif: { ...getSetting('provider.alif'), password: getSetting('provider.alif').password ? MASK : '' },
  paddle: { ...getSetting('provider.paddle'), api_key: getSetting('provider.paddle').api_key ? MASK : '', webhook_secret: getSetting('provider.paddle').webhook_secret ? MASK : '' },
  retryPolicy: getSetting('billing.retry_policy'), business: getSetting('business.profile'),
  runtime: providerRuntimeInfo(), methods: PAYMENT_METHODS, defaults: DEFAULT_SETTINGS, access: getSetting('platform.access'), freeMode: isFreeMode(),
}), admin);

// Owner switch for the temporary development free mode. Payment providers and Premium data are kept intact.
route('PUT', '/api/admin/settings/free-mode', async (ctx) => {
  const enabled = ctx.body?.enabled === true;
  const result = setFreeMode(enabled, { actorId: ctx.user.id, ip: ctx.ip });
  return { ok: true, ...result };
}, admin);

route('PUT', '/api/admin/settings/providers/:provider', async (ctx) => {
  const id = ctx.params.provider;
  if (id !== 'alif' && id !== 'paddle') throw new HttpError(404, 'UNKNOWN_PROVIDER');
  const body = ctx.body || {};
  const cur = getSetting(`provider.${id}`);
  const next = structuredClone(cur);
  const bool = (v) => v === true || v === 'true' || v === 1 || v === '1';
  if (body.enabled !== undefined) next.enabled = bool(body.enabled);
  if (id === 'alif') {
    next.environment = body.environment === 'production' ? 'production' : 'test';
    if (body.terminal_id !== undefined) next.terminal_id = String(body.terminal_id).trim().slice(0, 128);
    if (body.password && body.password !== MASK) next.password = String(body.password).slice(0, 512);
    next.recurring_enabled = false;
    next.methods = { korti_milli: body.methods?.korti_milli !== undefined ? bool(body.methods.korti_milli) : Boolean(cur.methods?.korti_milli), visa: body.methods?.visa !== undefined ? bool(body.methods.visa) : Boolean(cur.methods?.visa), mastercard: body.methods?.mastercard !== undefined ? bool(body.methods.mastercard) : Boolean(cur.methods?.mastercard) };
    if (next.enabled && (!next.terminal_id || !next.password)) throw new HttpError(400, 'INCOMPLETE_CONFIG', { missing: ['terminal_id', 'password'].filter((f) => !next[f]) });
  } else {
    next.environment = body.environment === 'production' ? 'production' : 'sandbox';
    for (const field of ['api_key', 'webhook_secret', 'client_token', 'product_id', 'price_id']) {
      if (body[field] !== undefined && body[field] !== MASK) next[field] = String(body[field]).trim().slice(0, 512);
    }
    next.methods = { visa: body.methods?.visa !== undefined ? bool(body.methods.visa) : Boolean(cur.methods?.visa), mastercard: body.methods?.mastercard !== undefined ? bool(body.methods.mastercard) : Boolean(cur.methods?.mastercard), alipay: body.methods?.alipay !== undefined ? bool(body.methods.alipay) : Boolean(cur.methods?.alipay), wechat_pay: body.methods?.wechat_pay !== undefined ? bool(body.methods.wechat_pay) : Boolean(cur.methods?.wechat_pay) };
    if (next.enabled) {
      const missing = ['api_key', 'webhook_secret', 'price_id'].filter((f) => !next[f]);
      if (missing.length) throw new HttpError(400, 'INCOMPLETE_CONFIG', { missing });
    }
  }
  setSetting(`provider.${id}`, next);
  audit(ctx.user.id, 'settings.provider.updated', 'settings', `provider.${id}`, { enabled: next.enabled, environment: next.environment, methods: next.methods, configured: providerConfigured(id, next) }, ctx.ip);
  const masked = structuredClone(next);
  if (id === 'alif' && masked.password) masked.password = MASK;
  if (id === 'paddle') { if (masked.api_key) masked.api_key = MASK; if (masked.webhook_secret) masked.webhook_secret = MASK; }
  return { ok: true, provider: id, settings: masked, runtime: providerRuntimeInfo()[id] };
}, admin);

route('PUT', '/api/admin/settings/retry-policy', async (ctx) => {
  const body = ctx.body || {};
  const max = Math.min(10, Math.max(1, Math.trunc(Number(body.max_attempts) || 0)));
  const intervals = Array.isArray(body.intervals_hours) ? body.intervals_hours.map(Number).filter((n) => Number.isFinite(n) && n >= 1 && n <= 720).map((n) => Math.round(n)).slice(0, 5) : [];
  if (!max || !intervals.length) throw new HttpError(400, 'INVALID_RETRY_POLICY');
  const policy = { max_attempts: max, intervals_hours: intervals };
  setSetting('billing.retry_policy', policy);
  audit(ctx.user.id, 'settings.retry_policy.updated', 'settings', 'billing.retry_policy', policy, ctx.ip);
  return { ok: true, retryPolicy: policy };
}, admin);

route('PUT', '/api/admin/settings/business', async (ctx) => {
  const b = ctx.body || {};
  const business = {
    legal_name: String(b.legal_name || '').trim().slice(0, 160), bank_name: String(b.bank_name || '').trim().slice(0, 160),
    bank_account_last4: String(b.bank_account_last4 || '').replace(/\D/g, '').slice(0, 4), support_email: String(b.support_email || '').trim().slice(0, 160),
  };
  setSetting('business.profile', business);
  audit(ctx.user.id, 'settings.business.updated', 'settings', 'business.profile', { legal_name: business.legal_name, bank_name: business.bank_name }, ctx.ip);
  return { ok: true, business };
}, admin);

/* --- admin vocabulary --- */
route('GET', '/api/admin/vocabulary', async (ctx) => listVocabulary({ curriculum: ctx.query.curriculum, level: ctx.query.level || null, search: ctx.query.search || '', page: ctx.query.page, limit: ctx.query.limit || 20, premium: true }), admin);

route('PUT', '/api/admin/vocabulary/:id', async (ctx) => {
  const id = Number(ctx.params.id);
  const existing = getVocabularyById(id);
  if (!existing) throw new HttpError(404, 'WORD_NOT_FOUND');
  const body = ctx.body || {};
  const allowed = ['hanzi', 'pinyin', 'pinyin_numbered', 'ru', 'tg', 'en', 'pos', 'category', 'example_zh', 'example_pinyin', 'example_ru', 'example_tg', 'example_en', 'audio_url'];
  const fields = {};
  for (const key of allowed) if (body[key] !== undefined) fields[key] = body[key];
  if (fields.hanzi !== undefined && !String(fields.hanzi).trim()) throw new HttpError(400, 'HANZI_REQUIRED');
  if (fields.pinyin !== undefined && !String(fields.pinyin).trim()) throw new HttpError(400, 'PINYIN_REQUIRED');
  if (!Object.keys(fields).length) throw new HttpError(400, 'NO_FIELDS');
  const updated = updateVocabulary(id, fields);
  audit(ctx.user.id, 'vocabulary.updated', 'vocabulary', id, { fields: Object.keys(fields), hanzi: updated.hanzi }, ctx.ip);
  return { ok: true, word: updated };
}, admin);

route('POST', '/api/admin/vocabulary', async (ctx) => {
  const result = adminCreateVocabulary(ctx.body || {}, { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return [201, { ok: true, ...result }];
}, admin);
route('DELETE', '/api/admin/vocabulary/:id', async (ctx) => {
  const result = adminDeleteVocabulary(Number(ctx.params.id), { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return { ok: true, ...result };
}, admin);
route('POST', '/api/admin/vocabulary/import', async (ctx) => {
  const body = ctx.body || {};
  if (!body.filename || !body.dataBase64) throw new HttpError(400, 'FILE_REQUIRED');
  let buffer;
  try { buffer = Buffer.from(String(body.dataBase64).replace(/^data:[^,]*,/, ''), 'base64'); } catch { throw new HttpError(400, 'BAD_BASE64'); }
  if (buffer.length > 25 * 1024 * 1024) throw new HttpError(413, 'PAYLOAD_TOO_LARGE');
  let table;
  try { table = await readTable(buffer, body.filename); } catch (error) { throw new HttpError(400, 'PARSE_ERROR', { message: error.message }); }
  const rows = canonicalVocabRows(table.rows);
  let result;
  try { result = importVocabularyRows(rows, { curriculum: body.curriculum, defaultLevel: Number(body.defaultLevel) || 1 }); }
  catch (error) { if (error.code === 'EMPTY_IMPORT') throw new HttpError(400, 'EMPTY_IMPORT', { columns: table.columns }); throw error; }
  audit(ctx.user.id, 'vocabulary.imported', 'vocabulary', result.curriculum, { filename: body.filename, imported: result.imported, skipped: result.skipped, levels: result.levels }, ctx.ip);
  return { ok: true, ...result, columns: table.columns };
}, admin);

/* --- admin lessons --- */
route('GET', '/api/admin/lessons', async (ctx) => ({ lessons: adminListLessons({ curriculum: ctx.query.curriculum, level: ctx.query.level || null }) }), admin);
route('POST', '/api/admin/lessons', async (ctx) => {
  const b = ctx.body || {};
  const result = adminCreateLesson({ curriculum: b.curriculum, level: b.level, titleTg: b.titleTg, titleRu: b.titleRu, isPremium: b.isPremium !== false, isPublished: b.isPublished !== false, actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return [201, { ok: true, ...result }];
}, admin);
route('GET', '/api/admin/lessons/:id', async (ctx) => {
  const lesson = adminGetLesson(Number(ctx.params.id));
  if (!lesson) throw new HttpError(404, 'LESSON_NOT_FOUND');
  return { lesson };
}, admin);
route('PUT', '/api/admin/lessons/:id', async (ctx) => {
  const result = adminUpdateLesson(Number(ctx.params.id), ctx.body || {}, { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return { ok: true, ...result };
}, admin);
route('DELETE', '/api/admin/lessons/:id', async (ctx) => {
  const result = adminDeleteLesson(Number(ctx.params.id), { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return { ok: true, ...result };
}, admin);
route('PUT', '/api/admin/lessons/:id/words', async (ctx) => {
  const result = adminSetLessonWords(Number(ctx.params.id), ctx.body?.vocabularyIds, { actorId: ctx.user.id, ip: ctx.ip });
  if (result.error) throw adminError(result.error);
  return { ok: true, ...result };
}, admin);
route('PUT', '/api/admin/lessons/:id/access', async (ctx) => {
  const updated = setLessonAccess(Number(ctx.params.id), ctx.body || {});
  if (!updated) throw new HttpError(404, 'LESSON_NOT_FOUND');
  audit(ctx.user.id, 'lesson.access.updated', 'lesson', Number(ctx.params.id), { isPremium: updated.isPremium, published: updated.published }, ctx.ip);
  return { ok: true, lesson: updated };
}, admin);

/* --- admin payouts --- */
route('POST', '/api/admin/payouts/import', async (ctx) => {
  const body = ctx.body || {};
  if (!body.filename || !body.dataBase64) throw new HttpError(400, 'FILE_REQUIRED');
  const buffer = Buffer.from(String(body.dataBase64).replace(/^data:[^,]*,/, ''), 'base64');
  let table;
  try { table = await readTable(buffer, body.filename); } catch (error) { throw new HttpError(400, 'PARSE_ERROR', { message: error.message }); }
  const rows = payoutRows(table.rows);
  const errors = []; let imported = 0;
  rows.forEach((r, idx) => {
    const provider = (r.provider || '').toLowerCase();
    const payoutId = r.provider_payout_id;
    const gross = centsFromDecimal(r.gross); const fee = centsFromDecimal(r.fee || 0); const net = r.net !== '' && r.net !== undefined ? centsFromDecimal(r.net) : gross - fee;
    if (!/^[a-z0-9_-]{2,30}$/.test(provider) || !payoutId || !gross || net < 0) { errors.push({ row: idx + 2, error: 'provider, payout_id, positive gross are required' }); return; }
    upsertPayout({
      provider, providerPayoutId: String(payoutId).trim(), grossCents: gross, feeCents: fee, netCents: net, currency: String(r.currency || 'USD').toUpperCase().slice(0, 3),
      status: String(r.status || 'pending').toLowerCase().slice(0, 30), settlementDate: r.settlement_date || null, periodStart: r.period_start || null, periodEnd: r.period_end || null,
      reference: r.reference || null, rawJson: JSON.stringify(r),
    });
    imported += 1;
  });
  if (!imported && errors.length) throw new HttpError(400, 'INVALID_PAYOUT_FILE', { errors: errors.slice(0, 20), columns: table.columns });
  audit(ctx.user.id, 'payouts.imported', 'payout', null, { filename: body.filename, imported, skipped: errors.length }, ctx.ip);
  return { ok: true, imported, skipped: errors.length, errors: errors.slice(0, 20), columns: table.columns };
}, admin);

route('POST', '/api/admin/scheduler/run', async (ctx) => {
  const summary = await runRenewalScheduler({ ip: ctx.ip });
  return { ok: true, summary };
}, admin);

/* --- admin reports (CSV) --- */
function download(res, filename, csv) {
  sendRaw(res, 200, csv, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${filename}"` });
}
route('GET', '/api/admin/export/payments.csv', async (ctx) => {
  const where = []; const params = [];
  if (ctx.query.status) { where.push('p.status = ?'); params.push(ctx.query.status); }
  if (ctx.query.from) { where.push('COALESCE(p.paid_at, p.created_at) >= ?'); params.push(ctx.query.from); }
  if (ctx.query.to) { where.push('COALESCE(p.paid_at, p.created_at) <= ?'); params.push(ctx.query.to + 'T23:59:59.999Z'); }
  const rows = db.prepare(`SELECT p.*, u.email, u.name FROM payments p JOIN users u ON u.id = p.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.id DESC`).all(...params);
  const csv = toCSV(['payment_id', 'created_at', 'paid_at', 'refunded_at', 'student_email', 'student_name', 'provider', 'provider_transaction_id', 'provider_order_id', 'amount', 'currency', 'provider_fee', 'net_after_fee', 'status', 'type', 'payment_method', 'description'],
    rows.map((p) => [p.id, p.created_at, p.paid_at || '', p.refunded_at || '', p.email, p.name, p.provider, p.provider_transaction_id || '', p.provider_order_id || '', decimalFromCents(p.amount_cents), p.currency, p.fee_cents == null ? '' : decimalFromCents(p.fee_cents), p.fee_cents == null ? '' : decimalFromCents(p.amount_cents - p.fee_cents), p.status, p.type, p.payment_method || '', p.description || '']));
  audit(ctx.user.id, 'report.downloaded', 'report', 'payments.csv', { status: ctx.query.status || '', from: ctx.query.from || '', to: ctx.query.to || '', rows: rows.length }, ctx.ip);
  download(ctx.res, `bao-payments-${new Date().toISOString().slice(0, 10)}.csv`, csv); return null;
}, admin);
route('GET', '/api/admin/export/subscriptions.csv', async (ctx) => {
  const rows = db.prepare('SELECT s.*, u.email, u.name FROM subscriptions s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC').all();
  const csv = toCSV(['subscription_id', 'student_email', 'student_name', 'provider', 'status', 'provider_subscription_id', 'payment_method', 'current_period_start', 'current_period_end', 'next_billing_at', 'cancel_at_period_end', 'canceled_at', 'retry_count', 'next_retry_at', 'created_at'],
    rows.map((s) => [s.id, s.email, s.name, s.provider, s.status, s.provider_subscription_id || '', s.payment_method_label || '', s.current_period_start || '', s.current_period_end || '', s.next_billing_at || '', s.cancel_at_period_end ? 'yes' : 'no', s.canceled_at || '', s.retry_count, s.next_retry_at || '', s.created_at]));
  audit(ctx.user.id, 'report.downloaded', 'report', 'subscriptions.csv', { rows: rows.length }, ctx.ip);
  download(ctx.res, `bao-subscriptions-${new Date().toISOString().slice(0, 10)}.csv`, csv); return null;
}, admin);
route('GET', '/api/admin/export/payouts.csv', async (ctx) => {
  const rows = adminPayouts();
  const csv = toCSV(['provider', 'payout_id', 'gross', 'fee', 'net', 'currency', 'status', 'settlement_date', 'period_start', 'period_end', 'reference'],
    rows.map((p) => [p.provider, p.providerPayoutId, decimalFromCents(p.grossCents), decimalFromCents(p.feeCents), decimalFromCents(p.netCents), p.currency, p.status, p.settlementDate || '', p.periodStart || '', p.periodEnd || '', p.reference || '']));
  audit(ctx.user.id, 'report.downloaded', 'report', 'payouts.csv', { rows: rows.length }, ctx.ip);
  download(ctx.res, `bao-payouts-${new Date().toISOString().slice(0, 10)}.csv`, csv); return null;
}, admin);

/* ---------- static files ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json' };
const PUBLIC_FILES = new Set(['/index.html', '/bao.js', '/bao.css', '/favicon.svg', '/manifest.webmanifest']);
function serveStatic(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') { sendJson(res, 405, { error: 'METHOD_NOT_ALLOWED' }); return; }
  let rel = pathname === '/' ? '/index.html' : pathname;
  let file;
  if (PUBLIC_FILES.has(rel)) { file = rel; }
  else if (rel.startsWith('/assets/') && /^\/assets\/[A-Za-z0-9_./-]+$/.test(rel) && !rel.includes('..')) { file = rel; }
  else { sendRaw(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' }); return; }
  const full = path.join(ROOT, file);
  if (!full.startsWith(ROOT) || !fs.existsSync(full) || !fs.statSync(full).isFile()) { sendRaw(res, 404, 'Not found', { 'Content-Type': 'text/plain; charset=utf-8' }); return; }
  const ext = path.extname(full).toLowerCase();
  const data = fs.readFileSync(full);
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': data.length, 'Cache-Control': ext === '.html' || ext === '.js' || ext === '.css' ? 'no-cache' : 'public, max-age=86400' });
  res.end(req.method === 'HEAD' ? undefined : data);
}

/* ---------- dispatcher ---------- */
function enforceRequestOrigin(req) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return;
  const rawOrigin = String(req.headers.origin || '').trim();
  if (rawOrigin) {
    let requestOrigin;
    try { requestOrigin = new URL(rawOrigin).origin; } catch { throw new HttpError(403, 'ORIGIN_NOT_ALLOWED'); }
    if (requestOrigin !== originOf(req) && !CORS_ORIGINS.has(requestOrigin)) {
      throw new HttpError(403, 'ORIGIN_NOT_ALLOWED');
    }
    return;
  }
  // Modern browsers send Fetch Metadata even when Origin is omitted in some contexts.
  if (String(req.headers['sec-fetch-site'] || '').toLowerCase() === 'cross-site') {
    throw new HttpError(403, 'CROSS_SITE_REQUEST_BLOCKED');
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self' https:; media-src 'self' blob: https:; object-src 'none'; base-uri 'self'; form-action 'self' https:; frame-ancestors 'none'");
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (forwardedProto === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  const corsOrigin = allowedCorsOrigin(req);
  if (corsOrigin) {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Vary', 'Origin');
  }
  try {
    if (req.method !== 'OPTIONS') enforceRequestOrigin(req);
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    const pathname = safeDecode(url.pathname);
    if (pathname === null) { sendJson(res, 400, { error: 'BAD_REQUEST' }); return; }
    if (!url.pathname.startsWith('/api/')) { serveStatic(req, res, pathname); return; }
    if (req.method === 'OPTIONS') {
      if (corsOrigin) {
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Access-Control-Max-Age', '600');
      }
      res.writeHead(204); res.end(); return;
    }
    let match = null; let m;
    for (const r of routes) { if (r.method !== req.method) continue; m = r.regex.exec(url.pathname); if (m) { match = { r, m }; break; } }
    if (!match) { sendJson(res, 404, { error: 'NOT_FOUND' }); return; }
    const { r, m: matched } = match;
    const params = {}; r.keys.forEach((k, i) => { params[k] = safeDecode(matched[i + 1]); });
    const ctx = { req, res, params, query: Object.fromEntries(url.searchParams.entries()), ip: clientIp(req) };
    const raw = await readRawBody(req);
    if (r.rawBody) ctx.rawBody = raw;
    else if (raw.length) { try { ctx.body = JSON.parse(raw.toString('utf8')); } catch { throw new HttpError(400, 'BAD_JSON'); } }
    else ctx.body = {};
    const user = getUserBySession(sessionToken(req));
    ctx.user = user;
    if (r.auth && !user) throw new HttpError(401, 'UNAUTHENTICATED');
    // Every administrator route is protected on the server and only the owner account can pass.
    if (r.admin && !isOwner(user)) throw new HttpError(403, 'FORBIDDEN');
    const result = await r.handler(ctx);
    if (result === null || res.writableEnded) return;
    if (Array.isArray(result) && result.length === 2 && typeof result[0] === 'number') sendJson(res, result[0], result[1]);
    else sendJson(res, 200, result);
  } catch (error) {
    if (res.writableEnded) return;
    if (error instanceof HttpError) { sendJson(res, error.status, { error: error.code, ...error.extra }); return; }
    console.error('[bao] unhandled error:', error);
    sendJson(res, 500, { error: 'INTERNAL_ERROR' });
  }
});

if (!process.env.BAO_NO_LISTEN) {
  server.listen(PORT, HOST, () => {
    console.log(`[bao] BAO CHINESE server on http://${HOST}:${PORT}`);
    startScheduler(Number(process.env.BAO_SCHEDULER_MINUTES) || 15);
  });
}
export { server, HttpError };

// SIGUSR2/SIGINT used by tests and shutdown in development (not an exported API).
process.on('SIGTERM', () => server.close(() => process.exit(0)));
process.on('SIGINT', () => server.close(() => process.exit(0)));
