import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
const STORAGE = process.env.BAO_STORAGE_DIR || path.join(ROOT, 'storage');
fs.mkdirSync(STORAGE, { recursive: true });
export const DB_PATH = process.env.BAO_DB_PATH || path.join(STORAGE, 'bao.db');

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

const nowIso = () => new Date().toISOString();
export const MASK = '••••••••';
// The owner account is the only account with administrator access.
export const OWNER_EMAIL = 'qnabibullo@gmail.com';
export function isOwner(user) { return Boolean(user && String(user.email || '').trim().toLowerCase() === OWNER_EMAIL); }
export const STORAGE_DIR = STORAGE;
export const PROOFS_DIR = path.join(STORAGE, 'proofs');
fs.mkdirSync(PROOFS_DIR, { recursive: true });

// Temporary development mode: all HSK levels are free and real payment processing is paused.
// The setting is stored in the database so Premium and payment providers can be switched back on later.
export function isFreeMode() {
  const cfg = getSetting('platform.access');
  return cfg.free_mode !== false;
}
export function setFreeMode(enabled, { actorId = null, ip = null } = {}) {
  const next = { free_mode: Boolean(enabled) };
  setSetting('platform.access', next);
  audit(actorId, 'settings.free_mode.updated', 'settings', 'platform.access', next, ip);
  return { freeMode: next.free_mode };
}

export const PREMIUM_DURATION_DAYS = 30;
export const DEFAULT_WHATSAPP_NUMBER = '992908802800';
// Public configuration for the manual Premium purchase through WhatsApp.
export function manualPaymentConfig() {
  const plan = getPlan();
  const whatsappNumber = String(process.env.WHATSAPP_NUMBER || DEFAULT_WHATSAPP_NUMBER).replace(/\D/g, '');
  return {
    productName: 'Bao Chinese Premium',
    priceCents: plan.priceCents,
    priceLabel: `$${(plan.priceCents / 100).toFixed(2)}`,
    currency: plan.currency || 'USD',
    durationDays: PREMIUM_DURATION_DAYS,
    whatsappNumber,
    whatsappUrl: `https://wa.me/${whatsappNumber}`,
    messageTemplate: `Hello! I want to purchase Bao Chinese Premium for $${(plan.priceCents / 100).toFixed(2)} (${PREMIUM_DURATION_DAYS} days). My registered email is: {{email}}.`,
  };
}

/* ---------- schema ---------- */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  preferred_lang TEXT NOT NULL DEFAULT 'tg',
  learning_level TEXT NOT NULL DEFAULT 'beginner',
  onboarding_completed INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS google_accounts (
  google_sub TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_google_accounts_user ON google_accounts(user_id);
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  encrypted INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS plans (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  price_cents INTEGER NOT NULL,
  currency TEXT NOT NULL,
  interval TEXT NOT NULL,
  interval_count INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan_id INTEGER NOT NULL REFERENCES plans(id),
  provider TEXT NOT NULL,
  provider_customer_id TEXT,
  provider_subscription_id TEXT,
  provider_payment_method_id TEXT,
  payment_method_brand TEXT,
  payment_method_last4 TEXT,
  payment_method_label TEXT,
  status TEXT NOT NULL,
  current_period_start TEXT,
  current_period_end TEXT,
  next_billing_at TEXT,
  cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
  canceled_at TEXT,
  retry_count INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  last_payment_error TEXT,
  consent_recurring_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_user ON subscriptions(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_subscriptions_provider_sub ON subscriptions(provider, provider_subscription_id);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  subscription_id INTEGER REFERENCES subscriptions(id),
  provider TEXT NOT NULL,
  provider_transaction_id TEXT,
  provider_order_id TEXT,
  amount_cents INTEGER NOT NULL,
  fee_cents INTEGER,
  currency TEXT NOT NULL,
  status TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'initial',
  description TEXT,
  payment_method TEXT,
  created_at TEXT NOT NULL,
  paid_at TEXT,
  refunded_at TEXT,
  raw_json TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_txn ON payments(provider, provider_transaction_id) WHERE provider_transaction_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_order ON payments(provider, provider_order_id) WHERE provider_order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id, id DESC);
CREATE TABLE IF NOT EXISTS payment_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  event_id TEXT NOT NULL,
  event_type TEXT,
  payload_hash TEXT,
  status TEXT NOT NULL DEFAULT 'received',
  error TEXT,
  received_at TEXT NOT NULL,
  processed_at TEXT,
  UNIQUE(provider, event_id)
);
CREATE TABLE IF NOT EXISTS payouts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  provider TEXT NOT NULL,
  provider_payout_id TEXT NOT NULL,
  gross_cents INTEGER NOT NULL,
  fee_cents INTEGER NOT NULL DEFAULT 0,
  net_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  status TEXT NOT NULL DEFAULT 'pending',
  settlement_date TEXT,
  period_start TEXT,
  period_end TEXT,
  reference TEXT,
  raw_json TEXT,
  created_at TEXT NOT NULL,
  UNIQUE(provider, provider_payout_id)
);
CREATE TABLE IF NOT EXISTS vocabulary (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  curriculum TEXT NOT NULL DEFAULT '3.0',
  external_id TEXT,
  level INTEGER NOT NULL,
  word_no INTEGER NOT NULL,
  hanzi TEXT NOT NULL,
  pinyin TEXT NOT NULL,
  pinyin_numbered TEXT,
  tone_pattern TEXT,
  ru TEXT,
  tg TEXT,
  en TEXT,
  pos TEXT,
  pos_en TEXT,
  category TEXT,
  example_zh TEXT,
  example_pinyin TEXT,
  example_ru TEXT,
  example_tg TEXT,
  example_en TEXT,
  audio_url TEXT,
  source TEXT,
  translation_source TEXT,
  verified INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_vocab_curriculum_word ON vocabulary(curriculum, level, word_no);
CREATE INDEX IF NOT EXISTS idx_vocab_level ON vocabulary(curriculum, level, word_no);
CREATE TABLE IF NOT EXISTS flashcard_reviews (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  vocabulary_id INTEGER NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
  reps INTEGER NOT NULL DEFAULT 0,
  due_at INTEGER NOT NULL,
  last_rating TEXT NOT NULL,
  reviewed_at INTEGER NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, vocabulary_id)
);
CREATE INDEX IF NOT EXISTS idx_flashcard_reviews_due ON flashcard_reviews(user_id, due_at);
CREATE TABLE IF NOT EXISTS lessons (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  curriculum TEXT NOT NULL,
  level INTEGER NOT NULL,
  unit_no INTEGER NOT NULL,
  lesson_no INTEGER NOT NULL,
  title_tg TEXT NOT NULL,
  title_ru TEXT NOT NULL,
  is_premium INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  UNIQUE(curriculum, level, lesson_no)
);
CREATE TABLE IF NOT EXISTS lesson_words (
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  vocabulary_id INTEGER NOT NULL REFERENCES vocabulary(id) ON DELETE CASCADE,
  position INTEGER NOT NULL,
  PRIMARY KEY (lesson_id, vocabulary_id)
);
CREATE TABLE IF NOT EXISTS lesson_progress (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  best_score INTEGER NOT NULL DEFAULT 0,
  last_score INTEGER NOT NULL DEFAULT 0,
  attempts INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id)
);
CREATE TABLE IF NOT EXISTS lesson_drafts (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  draft_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (user_id, lesson_id)
);
CREATE TABLE IF NOT EXISTS user_stats (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  last_active_day TEXT,
  daily_xp INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT
);
CREATE TABLE IF NOT EXISTS push_subscriptions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL UNIQUE,
  subscription_json TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Dushanbe',
  reminder_time TEXT NOT NULL DEFAULT '20:00',
  last_sent_local_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payment_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email_snapshot TEXT,
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  method TEXT,
  paid_at TEXT,
  note TEXT,
  screenshot_path TEXT,
  screenshot_mime TEXT,
  screenshot_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_received_at TEXT,
  verified_at TEXT,
  activated_at TEXT,
  duration_days INTEGER,
  premium_expires_at TEXT,
  grant_id INTEGER,
  reviewed_by INTEGER,
  reviewed_at TEXT,
  review_note TEXT,
  payment_id INTEGER,
  subscription_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS schema_migrations (
  name TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_requests_user ON payment_requests(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_payment_requests_status ON payment_requests(status, id DESC);
CREATE TABLE IF NOT EXISTS manual_grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  plan TEXT NOT NULL DEFAULT 'Premium',
  status TEXT NOT NULL DEFAULT 'active',
  starts_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  paused_at TEXT,
  duration_days INTEGER,
  granted_by INTEGER,
  note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_manual_grants_user ON manual_grants(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_manual_grants_status ON manual_grants(status, expires_at);
CREATE TABLE IF NOT EXISTS login_challenges (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS password_reset_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 5,
  used_at TEXT,
  reset_token_hash TEXT,
  reset_expires_at TEXT,
  reset_used_at TEXT,
  request_ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_reset_user ON password_reset_codes(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_password_reset_token ON password_reset_codes(reset_token_hash);
-- Rollback: DROP TABLE password_reset_tokens;
CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  request_ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user ON password_reset_tokens(user_id);
CREATE TABLE IF NOT EXISTS hsk_exam_attempts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  exam_id TEXT NOT NULL,
  score INTEGER NOT NULL,
  correct_count INTEGER NOT NULL,
  total_questions INTEGER NOT NULL,
  started_at TEXT,
  submitted_at TEXT NOT NULL,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  auto_submitted INTEGER NOT NULL DEFAULT 0,
  answers_json TEXT NOT NULL,
  review_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_hsk_exam_attempts_user ON hsk_exam_attempts(user_id, submitted_at DESC);
CREATE TABLE IF NOT EXISTS password_reset_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email_hash TEXT NOT NULL,
  ip TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_reset_requests_email ON password_reset_requests(email_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_password_reset_requests_ip ON password_reset_requests(ip, created_at);
`);
// Non-destructive migration: owner manual Premium grants live separately from paid subscriptions.
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'status')) {
  db.exec("ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'active'");
}
if (!db.prepare('PRAGMA table_info(users)').all().some((c) => c.name === 'last_login_at')) {
  db.exec('ALTER TABLE users ADD COLUMN last_login_at TEXT');
}
const userColumns = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userColumns.includes('learning_level')) db.exec("ALTER TABLE users ADD COLUMN learning_level TEXT NOT NULL DEFAULT 'beginner'");
if (!userColumns.includes('onboarding_completed')) db.exec('ALTER TABLE users ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 1');
// Non-destructive migration: custom lessons created by the owner are not rebuilt by auto-generation.
if (!db.prepare('PRAGMA table_info(lessons)').all().some((c) => c.name === 'is_custom')) {
  db.exec('ALTER TABLE lessons ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 0');
}
// Non-destructive migration: manual payment lifecycle columns.
const paymentRequestCols = db.prepare('PRAGMA table_info(payment_requests)').all().map((c) => c.name);
for (const [column, ddl] of [
  ['email_snapshot', 'TEXT'], ['payment_received_at', 'TEXT'], ['verified_at', 'TEXT'], ['activated_at', 'TEXT'],
  ['duration_days', 'INTEGER'], ['premium_expires_at', 'TEXT'], ['grant_id', 'INTEGER'],
]) {
  if (!paymentRequestCols.includes(column)) db.exec(`ALTER TABLE payment_requests ADD COLUMN ${column} ${ddl}`);
}

export function saveHskExamAttempt(userId, attempt) {
  const now = nowIso();
  const info = db.prepare(`INSERT INTO hsk_exam_attempts
    (user_id, exam_id, score, correct_count, total_questions, started_at, submitted_at, duration_seconds, auto_submitted, answers_json, review_json, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    userId, String(attempt.examId), Number(attempt.score), Number(attempt.correctCount),
    Number(attempt.totalQuestions), attempt.startedAt || null, now,
    Math.max(0, Number(attempt.durationSeconds) || 0), attempt.autoSubmitted ? 1 : 0,
    JSON.stringify(attempt.answers || {}), JSON.stringify(attempt.review || []), now
  );
  return { id: Number(info.lastInsertRowid), submittedAt: now };
}
export function listHskExamAttempts(userId, limit = 50) {
  const rows = db.prepare(`SELECT id, exam_id, score, correct_count, total_questions, started_at,
    submitted_at, duration_seconds, auto_submitted FROM hsk_exam_attempts
    WHERE user_id = ? ORDER BY submitted_at DESC, id DESC LIMIT ?`).all(userId, Math.max(1, Math.min(100, Number(limit) || 50)));
  return rows.map((row) => ({
    id: row.id, examId: row.exam_id, score: row.score, correct: row.correct_count,
    totalQuestions: row.total_questions, startedAt: row.started_at, submittedAt: row.submitted_at,
    durationSeconds: row.duration_seconds, autoSubmitted: Boolean(row.auto_submitted),
    maxScore: row.total_questions * 5, passed: row.score >= 120,
  }));
}

export function savePushSubscription(userId, subscription, timezone = 'Asia/Dushanbe', reminderTime = '20:00') {
  const endpoint = String(subscription?.endpoint || '');
  if (!endpoint || endpoint.length > 2048) throw new Error('INVALID_PUSH_ENDPOINT');
  const safeTimezone = (() => { try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); return timezone; } catch { return 'Asia/Dushanbe'; } })();
  const safeTime = /^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime) ? reminderTime : '20:00';
  db.prepare(`INSERT INTO push_subscriptions (user_id, endpoint, subscription_json, timezone, reminder_time, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, subscription_json=excluded.subscription_json,
    timezone=excluded.timezone, reminder_time=excluded.reminder_time, updated_at=excluded.updated_at`)
    .run(userId, endpoint, JSON.stringify(subscription), safeTimezone, safeTime, nowIso(), nowIso());
  return { enabled: true, timezone: safeTimezone, reminderTime: safeTime };
}
export function getPushReminderSettings(userId, endpoint) {
  const row = db.prepare('SELECT timezone, reminder_time FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').get(userId, endpoint);
  return row ? { enabled: true, timezone: row.timezone, reminderTime: row.reminder_time } : { enabled: false, timezone: 'Asia/Dushanbe', reminderTime: '20:00' };
}
export function updatePushReminderSettings(userId, endpoint, timezone, reminderTime) {
  const safeTimezone = (() => { try { new Intl.DateTimeFormat('en-US', { timeZone: timezone }); return timezone; } catch { return 'Asia/Dushanbe'; } })();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(reminderTime)) throw new Error('INVALID_REMINDER_TIME');
  const result = db.prepare('UPDATE push_subscriptions SET timezone = ?, reminder_time = ?, last_sent_local_date = NULL, updated_at = ? WHERE user_id = ? AND endpoint = ?').run(safeTimezone, reminderTime, nowIso(), userId, endpoint);
  return { enabled: result.changes > 0, timezone: safeTimezone, reminderTime };
}
export function deletePushSubscriptions(userId, endpoint = null) {
  if (endpoint) db.prepare('DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?').run(userId, endpoint);
  else db.prepare('DELETE FROM push_subscriptions WHERE user_id = ?').run(userId);
}
export function getDuePushSubscriptions(now = new Date()) {
  const rows = db.prepare('SELECT * FROM push_subscriptions').all();
  return rows.filter((row) => {
    try {
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: row.timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
      const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
      const localDate = `${values.year}-${values.month}-${values.day}`;
      return `${values.hour}:${values.minute}` === row.reminder_time && row.last_sent_local_date !== localDate;
    } catch { return false; }
  }).map((row) => {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: row.timezone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const values = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    return { ...row, localDate: `${values.year}-${values.month}-${values.day}` };
  });
}
export function markPushReminderSent(id, localDate) {
  db.prepare('UPDATE push_subscriptions SET last_sent_local_date = ?, updated_at = ? WHERE id = ?').run(localDate, nowIso(), id);
}
export function removePushSubscriptionById(id) {
  db.prepare('DELETE FROM push_subscriptions WHERE id = ?').run(id);
}

export function audit(userId, action, entityType = null, entityId = null, meta = null, ip = null) {
  db.prepare('INSERT INTO audit_logs (user_id, action, entity_type, entity_id, meta_json, ip, created_at) VALUES (?,?,?,?,?,?,?)')
    .run(userId ?? null, action, entityType, entityId != null ? String(entityId) : null, meta ? JSON.stringify(meta) : null, ip, nowIso());
}

/* ---------- secrets / settings ---------- */
function appKey() {
  if (process.env.BAO_ENCRYPTION_KEY && /^[0-9a-f]{64}$/i.test(process.env.BAO_ENCRYPTION_KEY)) return Buffer.from(process.env.BAO_ENCRYPTION_KEY, 'hex');
  const file = path.join(STORAGE, '.app_key');
  if (fs.existsSync(file)) return Buffer.from(fs.readFileSync(file, 'utf8').trim(), 'hex');
  const key = crypto.randomBytes(32);
  fs.writeFileSync(file, key.toString('hex'), { mode: 0o600 });
  return key;
}
function encryptJson(obj) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', appKey(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(obj), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64')}:${tag.toString('base64')}:${data.toString('base64')}`;
}
function decryptJson(text) {
  const [v, iv, tag, data] = text.split(':');
  if (v !== 'v1') throw new Error('Unknown secret format');
  const decipher = crypto.createDecipheriv('aes-256-gcm', appKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8'));
}

export const DEFAULT_SETTINGS = {
  'provider.alif': {
    enabled: false, environment: 'test', terminal_id: '', password: '',
    recurring_enabled: false,
    methods: { korti_milli: true, visa: true, mastercard: true },
  },
  'provider.paddle': {
    enabled: false, environment: 'sandbox', api_key: '', client_token: '', webhook_secret: '',
    product_id: '', price_id: '',
    methods: { visa: true, mastercard: true, alipay: false, wechat_pay: false },
  },
  'billing.retry_policy': { max_attempts: 3, intervals_hours: [24, 72, 168] },
  'business.profile': { legal_name: '', bank_name: '', bank_account_last4: '', support_email: '' },
  // Owner two-factor authentication (TOTP, RFC 6238). Secret and backup codes are stored encrypted.
  'security.owner_2fa': { enabled: false, secret: '', pending_secret: '', backup_codes: [], enabled_at: null },
  // Paid Premium is the default. The owner can still enable the temporary free mode in admin settings.
  'platform.access': { free_mode: false },
};
const SECRET_FIELDS = { 'provider.alif': ['password'], 'provider.paddle': ['api_key', 'webhook_secret'] };
const ENCRYPTED_KEYS = new Set(['provider.alif', 'provider.paddle', 'security.owner_2fa', 'push.vapid']);

export function getSetting(key) {
  const row = db.prepare('SELECT value, encrypted FROM settings WHERE key = ?').get(key);
  if (!row) return structuredClone(DEFAULT_SETTINGS[key] ?? {});
  try { return row.encrypted ? decryptJson(row.value) : JSON.parse(row.value); }
  catch { return structuredClone(DEFAULT_SETTINGS[key] ?? {}); }
}
export function setSetting(key, value) {
  const encrypted = ENCRYPTED_KEYS.has(key) ? 1 : 0;
  const stored = encrypted ? encryptJson(value) : JSON.stringify(value);
  db.prepare(`INSERT INTO settings (key, value, encrypted, updated_at) VALUES (?,?,?,?)
    ON CONFLICT(key) DO UPDATE SET value=excluded.value, encrypted=excluded.encrypted, updated_at=excluded.updated_at`)
    .run(key, stored, encrypted, nowIso());
}

export function maskSettings() {
  const out = {};
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    const cfg = getSetting(key);
    for (const field of SECRET_FIELDS[key] || []) if (cfg[field]) cfg[field] = MASK;
    out[key.replace('.', '_')] = cfg;
  }
  return out;
}

export function providerConfigured(provider, cfg = null) {
  const c = cfg || getSetting(`provider.${provider}`);
  if (provider === 'alif') return Boolean(c.enabled && c.terminal_id && c.password);
  if (provider === 'paddle') return Boolean(c.enabled && c.api_key && c.webhook_secret && c.price_id);
  return false;
}

export const PAYMENT_METHODS = [
  { id: 'visa', name: 'Visa', providers: ['paddle', 'alif'] },
  { id: 'mastercard', name: 'Mastercard', providers: ['paddle', 'alif'] },
  { id: 'korti_milli', name: { tg: 'Корти Миллӣ', ru: 'Корти Милли' }, providers: ['alif'] },
  { id: 'alipay', name: 'Alipay', providers: ['paddle'] },
  { id: 'wechat_pay', name: 'WeChat Pay', providers: ['paddle'] },
];

export function paymentOptions() {
  const cfgs = { alif: getSetting('provider.alif'), paddle: getSetting('provider.paddle') };
  const providers = ['alif', 'paddle'].map((id) => ({
    id,
    configured: providerConfigured(id, cfgs[id]),
    enabled: Boolean(cfgs[id].enabled),
    environment: cfgs[id].environment,
    recurring: id === 'paddle' ? true : false,
    recurringNote: id === 'alif' ? 'Automatic Alif renewals stay disabled until Alif confirms the tokenization/subscription API specification for the merchant.' : null,
  }));
  const methods = PAYMENT_METHODS.map((m) => ({
    ...m,
    // Only providers with a verified recurring-billing API can sell the Premium subscription.
    availableProviders: m.providers.filter((p) => p === 'paddle' && providerConfigured(p, cfgs[p]) && cfgs[p].methods && cfgs[p].methods[m.id]),
  }));
  return { plan: getPlan(), methods, providers, anyConfigured: methods.some((m) => m.availableProviders.length > 0) };
}

/* ---------- auth ---------- */
const SESSION_DAYS = 30;
export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
export function verifyPassword(password, stored) {
  try {
    const [scheme, saltHex, hashHex] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
    return crypto.timingSafeEqual(expected, actual);
  } catch { return false; }
}
export function publicUser(row) {
  if (!row) return null;
  return { id: row.id, email: row.email, name: row.name, role: row.role, status: row.status || 'active', preferredLang: row.preferred_lang, learningLevel: row.learning_level || 'beginner', onboardingCompleted: row.onboarding_completed !== 0, createdAt: row.created_at, lastLoginAt: row.last_login_at || null };
}
export function createUser({ email, password, name, role = 'student', preferredLang = 'tg', onboardingCompleted = true, learningLevel = 'beginner' }) {
  const normalized = String(email).trim().toLowerCase();
  const hash = hashPassword(password);
  // Role is decided on the server only. The owner email always gets admin, every other account is a student.
  const safeRole = normalized === OWNER_EMAIL ? 'admin' : 'student';
  const info = db.prepare('INSERT INTO users (email, password_hash, name, role, preferred_lang, learning_level, onboarding_completed, created_at) VALUES (?,?,?,?,?,?,?,?)')
    .run(normalized, hash, String(name).trim().slice(0, 60) || 'Student', safeRole, preferredLang === 'ru' ? 'ru' : 'tg', ['beginner','hsk1','hsk2','hsk3','hsk4','hsk5','hsk6'].includes(learningLevel) ? learningLevel : 'beginner', onboardingCompleted ? 1 : 0, nowIso());
  const id = Number(info.lastInsertRowid);
  db.prepare('INSERT INTO user_stats (user_id, xp, streak, daily_xp, daily_date) VALUES (?,0,0,0,?)').run(id, todayKey());
  return publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}
export function findUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
}
export function getUserById(id) { return db.prepare('SELECT * FROM users WHERE id = ?').get(id); }
export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expires = new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?,?,?,?)').run(sha256(token), userId, expires, nowIso());
  return { token, expiresAt: expires, maxAge: SESSION_DAYS * 86400 };
}
export function sha256(text) { return crypto.createHash('sha256').update(text).digest('hex'); }
export function getUserBySession(token) {
  if (!token) return null;
  const row = db.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`).get(sha256(token), nowIso());
  if (!row || (row.status && row.status !== 'active')) return null;
  return row;
}
export function deleteUserSessions(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}
export function deleteSession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}
export function updateUser(userId, fields) {
  const user = getUserById(userId);
  if (!user) return null;
  const name = fields.name != null ? String(fields.name).trim().slice(0, 60) || user.name : user.name;
  const preferredLang = fields.preferredLang === 'ru' ? 'ru' : fields.preferredLang === 'tg' ? 'tg' : user.preferred_lang;
  const learningLevel = ['beginner','hsk1','hsk2','hsk3','hsk4','hsk5','hsk6'].includes(fields.learningLevel) ? fields.learningLevel : (user.learning_level || 'beginner');
  const onboardingCompleted = fields.completeOnboarding === true ? 1 : (user.onboarding_completed ?? 1);
  if (fields.completeOnboarding === true && (!String(fields.name ?? user.name).trim() || String(fields.name ?? user.name).trim().length > 60)) return { error: 'INVALID_NAME' };
  let passwordHash = user.password_hash;
  if (fields.newPassword) {
    if (!fields.currentPassword || !verifyPassword(fields.currentPassword, user.password_hash)) return { error: 'BAD_CURRENT_PASSWORD' };
    if (String(fields.newPassword).length < 8) return { error: 'WEAK_PASSWORD' };
    passwordHash = hashPassword(String(fields.newPassword));
  }
  db.prepare('UPDATE users SET name = ?, preferred_lang = ?, learning_level = ?, onboarding_completed = ?, password_hash = ? WHERE id = ?').run(name, preferredLang, learningLevel, onboardingCompleted, passwordHash, userId);
  return { user: publicUser(getUserById(userId)) };
}

/* ---------- password recovery (emailed one-time link) ---------- */
export const RESET_TOKEN_TTL_MS = 30 * 60 * 1000;
const RESET_RESEND_COOLDOWN_MS = 60 * 1000;
const RESET_EMAIL_LIMIT = 5;
const RESET_EMAIL_WINDOW_MS = 15 * 60 * 1000;
const RESET_IP_LIMIT = 20;
const RESET_REQUEST_RETENTION_MS = 24 * 60 * 60 * 1000;
export const OWNER_RECOVERY_MIN_LENGTH = 32;

function resetEmailHash(email) {
  return sha256(`bao-password-reset:${String(email || '').trim().toLowerCase()}`);
}
export function isPasswordResetEligible(user) {
  return Boolean(user && (user.status || 'active') === 'active');
}

/* Persistent throttle for every email (registered or not), so responses cannot reveal an account. */
export function passwordResetRequestGate(email, ip = null) {
  const clean = String(email || '').trim().toLowerCase();
  const emailHash = resetEmailHash(clean);
  const now = Date.now();
  const nowS = new Date(now).toISOString();
  db.prepare('DELETE FROM password_reset_requests WHERE created_at < ?').run(new Date(now - RESET_REQUEST_RETENTION_MS).toISOString());
  const last = db.prepare('SELECT created_at FROM password_reset_requests WHERE email_hash = ? ORDER BY id DESC LIMIT 1').get(emailHash);
  if (last) {
    const remaining = RESET_RESEND_COOLDOWN_MS - (now - new Date(last.created_at).getTime());
    if (remaining > 0) return { ok: false, retryAfter: Math.ceil(remaining / 1000) };
  }
  const emailWindowStart = new Date(now - RESET_EMAIL_WINDOW_MS).toISOString();
  const emailCount = db.prepare('SELECT COUNT(*) AS n FROM password_reset_requests WHERE email_hash = ? AND created_at >= ?').get(emailHash, emailWindowStart).n;
  if (emailCount >= RESET_EMAIL_LIMIT) return { ok: false, retryAfter: Math.ceil(RESET_EMAIL_WINDOW_MS / 1000) };
  if (ip) {
    const ipCount = db.prepare('SELECT COUNT(*) AS n FROM password_reset_requests WHERE ip = ? AND created_at >= ?').get(ip, emailWindowStart).n;
    if (ipCount >= RESET_IP_LIMIT) return { ok: false, retryAfter: Math.ceil(RESET_EMAIL_WINDOW_MS / 1000) };
  }
  db.prepare('INSERT INTO password_reset_requests (email_hash, ip, created_at) VALUES (?,?,?)').run(emailHash, ip, nowS);
  return { ok: true };
}

export function createPasswordResetToken(userId, { ip = null } = {}) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = nowIso();
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS).toISOString();
  // A new link cancels every older link of this user.
  db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, userId);
  db.prepare('INSERT INTO password_reset_tokens (token_hash, user_id, expires_at, request_ip, created_at) VALUES (?,?,?,?,?)')
    .run(sha256(token), userId, expiresAt, ip, now);
  return { token, expiresAt };
}

function passwordProblem(password) {
  if (password.length < 8) return 'WEAK_PASSWORD';
  if (password.length > 200) return 'PASSWORD_TOO_LONG';
  return null;
}
// Changes only password_hash and signs the account out everywhere. Role, status and Premium stay untouched.
function replacePassword(userId, password, extra = null) {
  const passwordHash = hashPassword(password);
  const now = nowIso();
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(passwordHash, userId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    db.prepare('DELETE FROM login_challenges WHERE user_id = ?').run(userId);
    db.prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL').run(now, userId);
    extra?.();
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}

export function completePasswordReset(token, newPassword, { ip = null } = {}) {
  const row = db.prepare('SELECT user_id FROM password_reset_tokens WHERE token_hash = ? AND used_at IS NULL AND expires_at > ?')
    .get(sha256(String(token || '')), nowIso());
  if (!row) return { error: 'INVALID_RESET_TOKEN' };
  const user = getUserById(row.user_id);
  if (!isPasswordResetEligible(user)) return { error: 'INVALID_RESET_TOKEN' };
  const password = String(newPassword || '');
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  replacePassword(user.id, password);
  audit(user.id, 'auth.password_reset_completed', 'user', user.id, { sessionsRevoked: true, roleUnchanged: true }, ip);
  return { ok: true };
}

/*
 * One-time owner recovery without email or a shell: whoever controls the Railway project sets
 * OWNER_RECOVERY_CODE (32+ random characters) and uses it once. It only changes the password of the
 * existing owner account; it never creates an account and never turns off 2FA.
 */
export function completeOwnerRecovery(code, newPassword, { ip = null } = {}) {
  const secret = String(process.env.OWNER_RECOVERY_CODE || '').trim();
  if (secret.length < OWNER_RECOVERY_MIN_LENGTH) return { error: 'INVALID_RECOVERY_CODE' };
  const digest = sha256(secret);
  const matches = crypto.timingSafeEqual(Buffer.from(sha256(String(code || '').trim())), Buffer.from(digest));
  const owner = findUserByEmail(OWNER_EMAIL);
  if (!matches || !owner || getSetting('security.owner_recovery_used')?.digest === digest) return { error: 'INVALID_RECOVERY_CODE' };
  const password = String(newPassword || '');
  const problem = passwordProblem(password);
  if (problem) return { error: problem };
  replacePassword(owner.id, password, () => setSetting('security.owner_recovery_used', { digest, usedAt: nowIso() }));
  audit(owner.id, 'owner.recovery_code_used', 'user', owner.id, { sessionsRevoked: true }, ip);
  return { ok: true };
}

/* ---------- billing core ---------- */
export function getPlan() {
  let plan = db.prepare(`SELECT * FROM plans WHERE code = 'premium_monthly'`).get();
  if (!plan) {
    db.prepare(`INSERT INTO plans (code, name, price_cents, currency, interval, interval_count, active) VALUES ('premium_monthly','BAO CHINESE PREMIUM',650,'USD','month',1,1)`).run();
    plan = db.prepare(`SELECT * FROM plans WHERE code = 'premium_monthly'`).get();
  }
  return { id: plan.id, code: plan.code, name: plan.name, priceCents: plan.price_cents, currency: plan.currency, interval: plan.interval, intervalCount: plan.interval_count, active: Boolean(plan.active) };
}
export function addMonths(date, months = 1) {
  const d = new Date(date);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + months);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d;
}
export function mapSubscription(row) {
  if (!row) return null;
  const plan = getPlan();
  const premiumActive = ['active', 'trialing', 'past_due'].includes(row.status);
  return {
    id: row.id, userId: row.user_id, provider: row.provider, status: row.status, premiumActive,
    plan: { code: plan.code, name: plan.name, priceCents: plan.priceCents, currency: plan.currency, interval: plan.interval, intervalCount: plan.intervalCount },
    providerCustomerId: row.provider_customer_id,
    providerSubscriptionId: row.provider_subscription_id,
    paymentMethod: row.provider_payment_method_id || row.payment_method_label ? {
      brand: row.payment_method_brand, last4: row.payment_method_last4, label: row.payment_method_label,
    } : null,
    currentPeriodStart: row.current_period_start,
    currentPeriodEnd: row.current_period_end,
    nextBillingAt: row.next_billing_at,
    cancelAtPeriodEnd: Boolean(row.cancel_at_period_end),
    canceledAt: row.canceled_at,
    retryCount: row.retry_count,
    nextRetryAt: row.next_retry_at,
    lastPaymentError: row.last_payment_error,
    consentRecurringAt: row.consent_recurring_at,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
export function getLatestSubscriptionRow(userId) {
  return db.prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId) || null;
}
// Paid/provider subscriptions only. Owner manual grants live in manual_grants and never affect billing checks.
export function getLatestPaidSubscriptionRow(userId) {
  return db.prepare("SELECT * FROM subscriptions WHERE user_id = ? AND provider <> 'manual' ORDER BY id DESC LIMIT 1").get(userId) || null;
}
export function mapGrant(row) {
  if (!row) return null;
  const expired = row.expires_at && Date.parse(row.expires_at) <= Date.now();
  const status = row.status === 'active' && expired ? 'expired' : row.status;
  return {
    id: row.id, userId: row.user_id, plan: row.plan || 'Premium', status,
    startsAt: row.starts_at, expiresAt: row.expires_at, pausedAt: row.paused_at,
    durationDays: row.duration_days, grantedBy: row.granted_by, note: row.note || '',
    createdAt: row.created_at, updatedAt: row.updated_at,
    active: status === 'active' && !expired,
  };
}
function expireGrantIfDue(row) {
  if (!row) return row;
  if (row.status === 'active' && row.expires_at && Date.parse(row.expires_at) <= Date.now()) {
    db.prepare("UPDATE manual_grants SET status = 'expired', updated_at = ? WHERE id = ?").run(nowIso(), row.id);
    return db.prepare('SELECT * FROM manual_grants WHERE id = ?').get(row.id);
  }
  return row;
}
export function getLatestGrantRow(userId) {
  const row = db.prepare('SELECT * FROM manual_grants WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId) || null;
  return expireGrantIfDue(row);
}
export function getActiveGrantRow(userId) {
  const row = getLatestGrantRow(userId);
  return row && row.status === 'active' ? row : null;
}
function grantAsSubscription(row, premiumActive) {
  if (!row) return null;
  const plan = getPlan();
  return {
    id: null, grantId: row.id, userId: row.user_id, provider: 'manual', source: 'manual', status: row.status, premiumActive,
    plan: { code: 'manual_premium', name: 'BAO CHINESE PREMIUM (owner grant)', priceCents: 0, currency: plan.currency, interval: 'manual', intervalCount: 1 },
    providerCustomerId: null, providerSubscriptionId: null, paymentMethod: { brand: null, last4: null, label: row.note || 'Owner grant' },
    currentPeriodStart: row.starts_at, currentPeriodEnd: row.expires_at, nextBillingAt: null,
    cancelAtPeriodEnd: false, canceledAt: null, retryCount: 0, nextRetryAt: null, lastPaymentError: null, consentRecurringAt: null,
    createdAt: row.created_at, updatedAt: row.updated_at,
  };
}
export function getEffectiveAccess(user) {
  if (!user) return { premium: false, source: 'none', paid: null, grant: null };
  const paid = user.id ? getLatestPaidSubscriptionRow(user.id) : null;
  const grantRow = user.id ? getLatestGrantRow(user.id) : null;
  const paidActive = Boolean(paid && ['active', 'trialing', 'past_due'].includes(paid.status));
  const grantActive = Boolean(grantRow && grantRow.status === 'active');
  const source = paidActive ? 'paid' : grantActive ? 'manual' : 'none';
  if (isOwner(user)) return { premium: true, source: 'owner', paid, grant: grantRow };
  // Free development mode opens every HSK level and learning feature to all students.
  if (isFreeMode()) return { premium: true, source: paidActive ? 'paid' : grantActive ? 'manual' : 'free_mode', paid, grant: grantRow };
  return { premium: paidActive || grantActive, source, paid, grant: grantRow };
}
export function getSubscription(userId) {
  const paid = getLatestPaidSubscriptionRow(userId);
  const grant = getLatestGrantRow(userId);
  if (paid && ['active', 'trialing', 'past_due'].includes(paid.status)) return mapSubscription(paid);
  if (grant && grant.status === 'active') return grantAsSubscription(grant, true);
  if (grant && grant.status === 'paused') return grantAsSubscription(grant, false);
  if (paid) return mapSubscription(paid);
  if (grant) return grantAsSubscription(grant, false);
  const plan = getPlan();
  return {
    status: 'free', premiumActive: false,
    plan: { code: plan.code, name: plan.name, priceCents: plan.priceCents, currency: plan.currency, interval: plan.interval, intervalCount: plan.intervalCount },
    nextBillingAt: null, cancelAtPeriodEnd: false, paymentMethod: null,
  };
}
export function hasPremiumAccess(user) {
  return Boolean(getEffectiveAccess(user).premium);
}
// Membership card for the student dashboard. Status is calculated on the server and never taken from localStorage.
export function getMembership(user) {
  if (!user) return null;
  const nowMs = Date.now();
  const paid = user.id ? getLatestPaidSubscriptionRow(user.id) : null;
  const grant = user.id ? getLatestGrantRow(user.id) : null; // also expires a due manual grant lazily
  const paidActive = Boolean(paid && ['active', 'trialing', 'past_due'].includes(paid.status));
  const grantActive = Boolean(grant && grant.status === 'active');
  const daysLeft = (iso) => {
    if (!iso) return 0;
    const diff = Date.parse(iso) - nowMs;
    return diff > 0 ? Math.ceil(diff / 86400000) : 0;
  };
  if (isOwner(user)) {
    return { status: 'PREMIUM ACTIVE', code: 'premium_active', registeredEmail: user.email, activationDate: user.created_at || null, expirationDate: null, daysRemaining: null, source: 'owner', premium: true };
  }
  if (grantActive) {
    return { status: 'PREMIUM ACTIVE', code: 'premium_active', registeredEmail: user.email, activationDate: grant.starts_at || null, expirationDate: grant.expires_at || null, daysRemaining: daysLeft(grant.expires_at), source: 'manual', premium: true };
  }
  if (paidActive) {
    return { status: 'PREMIUM ACTIVE', code: 'premium_active', registeredEmail: user.email, activationDate: paid.current_period_start || paid.created_at || null, expirationDate: paid.current_period_end || null, daysRemaining: daysLeft(paid.current_period_end), source: 'paid', premium: true };
  }
  const grantExpired = Boolean(grant && grant.status === 'expired');
  const paidExpired = Boolean(paid && paid.status === 'expired');
  if (grantExpired || paidExpired) {
    return {
      status: 'PREMIUM EXPIRED', code: 'premium_expired', registeredEmail: user.email,
      activationDate: grantExpired ? grant.starts_at : (paid?.current_period_start || paid?.created_at || null),
      expirationDate: grantExpired ? grant.expires_at : (paid?.current_period_end || null),
      daysRemaining: 0, source: grantExpired ? 'manual' : 'paid', premium: false,
    };
  }
  return { status: 'FREE', code: 'free', registeredEmail: user.email, activationDate: null, expirationDate: null, daysRemaining: 0, source: 'none', premium: false };
}
export function createPendingSubscription(userId, provider, extra = {}) {
  const plan = getPlan();
  const existing = getLatestSubscriptionRow(userId);
  if (existing && existing.provider === provider && ['pending', 'active', 'trialing', 'past_due'].includes(existing.status)) {
    db.prepare('UPDATE subscriptions SET updated_at = ? WHERE id = ?').run(nowIso(), existing.id);
    return existing.id;
  }
  const info = db.prepare(`INSERT INTO subscriptions (user_id, plan_id, provider, status, provider_customer_id, consent_recurring_at, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?)`).run(userId, plan.id, provider, 'pending', extra.providerCustomerId || null, extra.consent ? nowIso() : null, nowIso(), nowIso());
  return Number(info.lastInsertRowid);
}
export function upsertProviderSubscription(userId, provider, patch = {}) {
  // Accept both camelCase and snake_case keys from the payment adapters.
  const aliases = { providerSubscriptionId: 'provider_subscription_id', providerCustomerId: 'provider_customer_id', providerPaymentMethodId: 'provider_payment_method_id', paymentMethodBrand: 'payment_method_brand', paymentMethodLast4: 'payment_method_last4', paymentMethodLabel: 'payment_method_label', currentPeriodStart: 'current_period_start', currentPeriodEnd: 'current_period_end', nextBillingAt: 'next_billing_at', cancelAtPeriodEnd: 'cancel_at_period_end', canceledAt: 'canceled_at', retryCount: 'retry_count', nextRetryAt: 'next_retry_at', lastPaymentError: 'last_payment_error', consentRecurringAt: 'consent_recurring_at' };
  const normalized = {};
  for (const [k, v] of Object.entries(patch)) normalized[aliases[k] || k] = v;
  patch = normalized;
  let row = patch.provider_subscription_id
    ? db.prepare('SELECT * FROM subscriptions WHERE provider = ? AND provider_subscription_id = ? ORDER BY id DESC LIMIT 1').get(provider, patch.provider_subscription_id)
    : null;
  if (!row) row = getLatestSubscriptionRow(userId);
  if (!row || (row.provider !== provider && !patch.provider_subscription_id)) {
    const plan = getPlan();
    const info = db.prepare(`INSERT INTO subscriptions (user_id, plan_id, provider, status, created_at, updated_at) VALUES (?,?,?,?,?,?)`)
      .run(userId, plan.id, provider, patch.status || 'pending', nowIso(), nowIso());
    row = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(Number(info.lastInsertRowid));
  } else if (row.provider !== provider) {
    // A verified payment via another provider replaces the current billing relation.
    const plan = getPlan();
    const info = db.prepare(`INSERT INTO subscriptions (user_id, plan_id, provider, status, created_at, updated_at) VALUES (?,?,?,?,?,?)`)
      .run(userId, plan.id, provider, patch.status || 'pending', nowIso(), nowIso());
    row = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(Number(info.lastInsertRowid));
  }
  const allowed = ['provider_customer_id', 'provider_subscription_id', 'provider_payment_method_id', 'payment_method_brand', 'payment_method_last4', 'payment_method_label', 'status', 'current_period_start', 'current_period_end', 'next_billing_at', 'cancel_at_period_end', 'canceled_at', 'retry_count', 'next_retry_at', 'last_payment_error', 'consent_recurring_at'];
  const cols = [];
  const vals = [];
  for (const [k, v] of Object.entries(patch)) {
    if (allowed.includes(k) && v !== undefined) { cols.push(`${k} = ?`); vals.push(v); }
  }
  cols.push('updated_at = ?'); vals.push(nowIso());
  vals.push(row.id);
  db.prepare(`UPDATE subscriptions SET ${cols.join(', ')} WHERE id = ?`).run(...vals);
  return db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(row.id);
}
export function cancelSubscriptionLocal(row, { immediate = false } = {}) {
  const patch = immediate
    ? { status: 'canceled', cancel_at_period_end: 0, canceled_at: nowIso(), next_billing_at: null }
    : { cancel_at_period_end: 1, canceled_at: nowIso() };
  return upsertProviderSubscription(row.user_id, row.provider, { ...patch, providerSubscriptionId: row.provider_subscription_id || undefined });
}
export function ensureNotification(userId, type, title, body) {
  db.prepare('INSERT INTO notifications (user_id, type, title, body, created_at) VALUES (?,?,?,?,?)').run(userId, type, title, body, nowIso());
}
export function getNotifications(userId) {
  return db.prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(userId).map((n) => ({ id: n.id, type: n.type, title: n.title, body: n.body, readAt: n.read_at, createdAt: n.created_at }));
}
export function markNotificationsRead(userId) {
  db.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL').run(nowIso(), userId);
}

/* ---------- stats ---------- */
export function todayKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}
export function getUserStats(userId) {
  let row = db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId);
  if (!row) {
    db.prepare('INSERT INTO user_stats (user_id, xp, streak, daily_xp, daily_date) VALUES (?,0,0,0,?)').run(userId, todayKey());
    row = db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId);
  }
  const today = todayKey();
  return { xp: row.xp, streak: row.streak, lastActiveDay: row.last_active_day, dailyXp: row.daily_date === today ? row.daily_xp : 0, dailyGoal: 30 };
}
export function awardXp(userId, xp) {
  const row = db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId);
  if (!row) db.prepare('INSERT INTO user_stats (user_id, xp, streak, daily_xp, daily_date) VALUES (?,0,0,0,?)').run(userId, todayKey());
  const s = db.prepare('SELECT * FROM user_stats WHERE user_id = ?').get(userId);
  const today = todayKey();
  const yesterday = todayKey(new Date(Date.now() - 86400000));
  let streak = s.streak;
  if (s.last_active_day !== today) streak = s.last_active_day === yesterday ? s.streak + 1 : 1;
  const dailyXp = (s.daily_date === today ? s.daily_xp : 0) + xp;
  db.prepare('UPDATE user_stats SET xp = xp + ?, streak = ?, last_active_day = ?, daily_xp = ?, daily_date = ? WHERE user_id = ?').run(xp, streak, today, dailyXp, today, userId);
  return getUserStats(userId);
}

/* ---------- vocabulary / lessons ---------- */
export function mapVocab(row) {
  if (!row) return null;
  return {
    id: row.id, curriculum: row.curriculum, externalId: row.external_id, level: row.level, wordNo: row.word_no,
    hanzi: row.hanzi, pinyin: row.pinyin, pinyinNumbered: row.pinyin_numbered, tonePattern: row.tone_pattern,
    ru: row.ru || '', tg: row.tg || '', en: row.en || '', pos: row.pos || '', posEn: row.pos_en || '',
    category: row.category || '',
    example: { zh: row.example_zh || '', pinyin: row.example_pinyin || '', ru: row.example_ru || '', tg: row.example_tg || '', en: row.example_en || '' },
    audioUrl: row.audio_url || '', source: row.source || '', translationSource: row.translation_source || '',
    verified: Boolean(row.verified), updatedAt: row.updated_at,
  };
}
export function normalizeCurriculum(value) { return String(value || '').trim() === '2.0' ? '2.0' : '3.0'; }
export function pinyinLoose(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/ü/g, 'v').replace(/[^a-z]/g, '');
}
function pinyinAccepted(word) {
  const list = new Set();
  for (const source of [word.pinyin, word.pinyinNumbered]) {
    for (const part of String(source || '').split('/')) {
      const loose = pinyinLoose(part);
      if (loose) list.add(loose);
    }
  }
  return [...list];
}
function seededRandom(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffleWith(list, rnd) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

export function listVocabulary({ curriculum = '3.0', level = null, search = '', page = 1, limit = 24, premium = false }) {
  const cur = normalizeCurriculum(curriculum);
  const lvl = Number(level) || null;
  if (!premium && lvl && lvl !== 1) { const err = new Error('PREMIUM_REQUIRED'); err.code = 'PREMIUM_REQUIRED'; throw err; }
  const where = ['curriculum = ?'];
  const params = [cur];
  if (!premium) {
    // Free accounts only see words attached to the first 15 free HSK 1 lessons.
    where.push('id IN (SELECT lw.vocabulary_id FROM lesson_words lw JOIN lessons l ON l.id = lw.lesson_id WHERE l.curriculum = ? AND l.level = 1 AND l.lesson_no BETWEEN 1 AND 15 AND l.is_premium = 0 AND l.is_published = 1)');
    params.push(cur);
  } else if (lvl) { where.push('level = ?'); params.push(lvl); }
  const q = String(search || '').trim();
  if (q) {
    where.push('(hanzi LIKE ? OR pinyin LIKE ? OR pinyin_numbered LIKE ? OR en LIKE ? OR ru LIKE ? OR tg LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like, like, like, like);
  }
  const total = db.prepare(`SELECT COUNT(*) AS n FROM vocabulary WHERE ${where.join(' AND ')}`).get(...params).n;
  const lim = Math.min(100, Math.max(1, Number(limit) || 24));
  const pg = Math.max(1, Number(page) || 1);
  const rows = db.prepare(`SELECT * FROM vocabulary WHERE ${where.join(' AND ')} ORDER BY level, word_no LIMIT ? OFFSET ?`).all(...params, lim, (pg - 1) * lim);
  return { total, page: pg, limit: lim, pages: Math.max(1, Math.ceil(total / lim)), curriculum: cur, words: rows.map(mapVocab) };
}
export function getVocabularyById(id) { return db.prepare('SELECT * FROM vocabulary WHERE id = ?').get(id); }
export function listFlashcardReviews(userId) {
  return db.prepare('SELECT vocabulary_id, reps, due_at, last_rating, reviewed_at FROM flashcard_reviews WHERE user_id = ? ORDER BY vocabulary_id').all(userId).map((row) => ({
    vocabularyId: row.vocabulary_id, reps: row.reps, dueAt: row.due_at, lastRating: row.last_rating, reviewedAt: row.reviewed_at,
  }));
}
export function saveFlashcardReview(userId, review) {
  const vocabularyId = Number(review?.vocabularyId);
  const reps = Number(review?.reps);
  const dueAt = Number(review?.dueAt);
  const reviewedAt = Number(review?.reviewedAt);
  const lastRating = String(review?.lastRating || '');
  if (!Number.isSafeInteger(vocabularyId) || vocabularyId < 1 || !Number.isInteger(reps) || reps < 0 || reps > 10000 ||
      !Number.isSafeInteger(dueAt) || dueAt < 0 || !Number.isSafeInteger(reviewedAt) || reviewedAt < 0 ||
      !['again', 'hard', 'good', 'easy'].includes(lastRating)) {
    const error = new Error('INVALID_FLASHCARD_REVIEW'); error.code = 'INVALID_FLASHCARD_REVIEW'; throw error;
  }
  const exists = db.prepare('SELECT id FROM vocabulary WHERE id = ?').get(vocabularyId);
  if (!exists) { const error = new Error('WORD_NOT_FOUND'); error.code = 'WORD_NOT_FOUND'; throw error; }
  db.prepare(`INSERT INTO flashcard_reviews (user_id, vocabulary_id, reps, due_at, last_rating, reviewed_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, vocabulary_id) DO UPDATE SET reps=excluded.reps, due_at=excluded.due_at,
    last_rating=excluded.last_rating, reviewed_at=excluded.reviewed_at, updated_at=excluded.updated_at`)
    .run(userId, vocabularyId, reps, dueAt, lastRating, reviewedAt, nowIso());
  return { vocabularyId, reps, dueAt, lastRating, reviewedAt };
}
export function updateVocabulary(id, fields) {
  const row = getVocabularyById(id);
  if (!row) return null;
  const map = { hanzi: 'hanzi', pinyin: 'pinyin', pinyin_numbered: 'pinyin_numbered', ru: 'ru', tg: 'tg', en: 'en', pos: 'pos', category: 'category', example_zh: 'example_zh', example_pinyin: 'example_pinyin', example_ru: 'example_ru', example_tg: 'example_tg', example_en: 'example_en', audio_url: 'audio_url' };
  const cols = []; const vals = [];
  for (const [inKey, col] of Object.entries(map)) {
    if (fields[inKey] !== undefined) { cols.push(`${col} = ?`); vals.push(String(fields[inKey] ?? '').trim()); }
  }
  if (fields.curriculum !== undefined) { cols.push('curriculum = ?'); vals.push(normalizeCurriculum(fields.curriculum)); }
  if (fields.level !== undefined) { const lvl = Number(fields.level); if (lvl >= 1 && lvl <= 6) { cols.push('level = ?'); vals.push(lvl); } }
  if (!cols.length) return mapVocab(row);
  cols.push('verified = 1', "translation_source = 'admin edited / verified'", 'updated_at = ?'); vals.push(nowIso());
  vals.push(id);
  db.prepare(`UPDATE vocabulary SET ${cols.join(', ')} WHERE id = ?`).run(...vals);
  return mapVocab(getVocabularyById(id));
}

export function ensureLessons(curriculum, level) {
  const cur = normalizeCurriculum(curriculum);
  const words = db.prepare('SELECT id, hanzi FROM vocabulary WHERE curriculum = ? AND level = ? ORDER BY word_no, id').all(cur, level);
  if (!words.length) return 0;
  const count = Math.ceil(words.length / 10);
  db.exec('BEGIN');
  try {
    for (let no = 1; no <= count; no++) {
      let row = db.prepare('SELECT * FROM lessons WHERE curriculum = ? AND level = ? AND lesson_no = ?').get(cur, level, no);
      // Custom lessons (created or edited by the owner) keep their own titles and word list.
      if (row && row.is_custom) continue;
      if (!row) {
        const free = level === 1 && no <= 15;
        const info = db.prepare('INSERT INTO lessons (curriculum, level, unit_no, lesson_no, title_tg, title_ru, is_premium, is_published, created_at) VALUES (?,?,?,?,?,?,?,1,?)')
          .run(cur, level, Math.ceil(no / 10), no, `HSK ${level} · Дарси ${no}`, `HSK ${level} · Урок ${no}`, free ? 0 : 1, nowIso());
        row = { id: Number(info.lastInsertRowid) };
      }
      const slice = words.slice((no - 1) * 10, no * 10);
      const currentCount = db.prepare('SELECT COUNT(*) AS n FROM lesson_words WHERE lesson_id = ?').get(row.id).n;
      if (currentCount === slice.length) continue;
      db.prepare('DELETE FROM lesson_words WHERE lesson_id = ?').run(row.id);
      const ins = db.prepare('INSERT INTO lesson_words (lesson_id, vocabulary_id, position) VALUES (?,?,?)');
      slice.forEach((w, i) => ins.run(row.id, w.id, i + 1));
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  return count;
}

export function getLessonRow(lessonId) {
  return db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId) || null;
}
export function getGuestLessons() {
  const rows = db.prepare("SELECT * FROM lessons WHERE curriculum = '3.0' AND level = 1 AND is_published = 1 ORDER BY lesson_no LIMIT 3").all();
  return rows.map((lesson) => getLessonInfo(lesson, null));
}
function isGuestLesson(lessonId) {
  return Boolean(db.prepare("SELECT 1 AS ok FROM (SELECT id FROM lessons WHERE curriculum = '3.0' AND level = 1 AND is_published = 1 ORDER BY lesson_no LIMIT 3) WHERE id = ?").get(Number(lessonId)));
}
export function buildGuestLessonExercises(lessonId, lang = 'tg') {
  if (!isGuestLesson(lessonId)) return null;
  return buildLessonExercises(lessonId, lang);
}
export function completeGuestLesson(lessonId, answers, lang = 'tg') {
  const pack = buildGuestLessonExercises(lessonId, lang);
  if (!pack) { const e = new Error('LESSON_NOT_FOUND'); e.code = 'LESSON_NOT_FOUND'; throw e; }
  const submitted = Array.isArray(answers) ? answers : [];
  const results = pack.exercises.map((ex, i) => {
    const a = submitted[i];
    const correct = ex.type === 'type'
      ? Boolean(a && typeof a.value === 'string' && ex.acceptedLoose.includes(pinyinLoose(a.value)))
      : Boolean(a && Number(a.value) === ex.answerIndex);
    return { wordId: ex.wordId, type: ex.type, correct, correctAnswer: ex.type === 'type' ? ex.answerText : ex.options[ex.answerIndex] };
  });
  const correct = results.filter((r) => r.correct).length;
  const total = results.length;
  return { success: true, score: total ? Math.round((correct / total) * 100) : 0, correct, total, xpAwarded: 0, results, lessonId: Number(lessonId), guest: true };
}

export function getLessonInfo(lesson, userId) {
  const words = db.prepare('SELECT v.id, v.hanzi, v.pinyin, v.pinyin_numbered, v.ru, v.tg, v.en FROM lesson_words lw JOIN vocabulary v ON v.id = lw.vocabulary_id WHERE lw.lesson_id = ? ORDER BY lw.position').all(lesson.id);
  const progress = userId ? db.prepare('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?').get(userId, lesson.id) : null;
  return {
    id: lesson.id, curriculum: lesson.curriculum, level: lesson.level, unitNo: lesson.unit_no, lessonNo: lesson.lesson_no,
    title: { tg: lesson.title_tg, ru: lesson.title_ru }, isPremium: Boolean(lesson.is_premium), published: Boolean(lesson.is_published),
    wordCount: words.length, firstWords: words.slice(0, 3).map((w) => ({ hanzi: w.hanzi, pinyin: w.pinyin })),
    completed: Boolean(progress && progress.completed_at), bestScore: progress ? progress.best_score : 0,
  };
}
export function getCurriculumOverview(user) {
  const premium = hasPremiumAccess(user);
  const freeMode = isFreeMode();
  const cur = '3.0';
  const levels = [];
  for (let level = 1; level <= 6; level++) {
    const lessonRows = db.prepare(`SELECT l.*, lp.completed_at, lp.best_score, ld.updated_at AS draft_updated_at FROM lessons l LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = ? LEFT JOIN lesson_drafts ld ON ld.lesson_id = l.id AND ld.user_id = ? WHERE l.curriculum = ? AND l.level = ? AND l.is_published = 1 ORDER BY l.lesson_no`).all(user ? user.id : -1, user ? user.id : -1, cur, level);
    const wordCount = db.prepare('SELECT COUNT(*) AS n FROM vocabulary WHERE curriculum = ? AND level = ?').get(cur, level).n;
    const done = lessonRows.filter((l) => l.completed_at).length;
    levels.push({
      level, title: `HSK ${level}`, wordCount, lessonCount: lessonRows.length, completedLessons: done,
      premiumOnly: lessonRows.length > 0 && lessonRows.every((l) => l.is_premium), locked: !premium && lessonRows.some((l) => l.is_premium),
      lessons: lessonRows.map((l) => {
        const locked = Boolean(l.is_premium) && !premium;
        return {
          id: l.id, lessonNo: l.lesson_no, unitNo: l.unit_no, title: { tg: l.title_tg, ru: l.title_ru }, isPremium: Boolean(l.is_premium),
          locked, completed: Boolean(l.completed_at), inProgress: Boolean(l.draft_updated_at) && !l.completed_at, bestScore: l.best_score || 0,
          wordCount: db.prepare('SELECT COUNT(*) AS n FROM lesson_words WHERE lesson_id = ?').get(l.id).n,
          wordIds: locked ? [] : db.prepare('SELECT vocabulary_id FROM lesson_words WHERE lesson_id = ? ORDER BY position').all(l.id).map((row) => row.vocabulary_id),
          firstWords: locked ? [] : db.prepare('SELECT v.hanzi, v.pinyin FROM lesson_words lw JOIN vocabulary v ON v.id = lw.vocabulary_id WHERE lw.lesson_id = ? ORDER BY lw.position LIMIT 3').all(l.id),
        };
      }),
    });
  }
  return { curriculum: cur, premium, freeMode, levels };
}

export function buildLessonExercises(lessonId, lang = 'tg') {
  lessonId = Number(lessonId);
  const langKey = lang === 'ru' ? 'ru' : 'tg';
  const lesson = getLessonRow(lessonId);
  if (!lesson) return null;
  const words = db.prepare('SELECT v.* FROM lesson_words lw JOIN vocabulary v ON v.id = lw.vocabulary_id WHERE lw.lesson_id = ? ORDER BY lw.position').all(lessonId);
  const poolRows = db.prepare('SELECT * FROM vocabulary WHERE curriculum = ? AND level = ? AND id NOT IN (SELECT vocabulary_id FROM lesson_words WHERE lesson_id = ?) ORDER BY word_no').all(lesson.curriculum, lesson.level, lessonId);
  const textOf = (w, field) => w[field] || w.en || w.ru || w.tg || w.hanzi;
  const exercises = words.map((w, i) => {
    const type = ['choice', 'pinyin', 'listen', 'type'][i % 4];
    const rnd = seededRandom((lessonId * 7919 + w.id * 104729 + i * 31) >>> 0);
    const base = { wordId: w.id, hanzi: w.hanzi, pinyin: w.pinyin, pinyinNumbered: w.pinyin_numbered, translation: { ru: textOf(w, 'ru'), tg: textOf(w, 'tg'), en: textOf(w, 'en') }, pos: w.pos, example: { zh: w.example_zh, pinyin: w.example_pinyin, ru: w.example_ru, tg: w.example_tg, en: w.example_en } };
    if (type === 'type') {
      return { ...base, type, acceptedLoose: pinyinAccepted(w), answerText: w.pinyin };
    }
    let correctText; let valueOf;
    if (type === 'choice') { correctText = textOf(w, langKey); valueOf = (x) => textOf(x, langKey); }
    else if (type === 'pinyin') { correctText = w.pinyin; valueOf = (x) => x.pinyin; }
    else { correctText = w.hanzi; valueOf = (x) => x.hanzi; }
    const optionTexts = [correctText];
    const seen = new Set([correctText]);
    const candidates = shuffleWith(poolRows.length >= 12 ? poolRows : [...poolRows, ...words.filter((x) => x.id !== w.id)], rnd);
    for (const c of candidates) {
      if (optionTexts.length >= 4) break;
      const t = valueOf(c);
      if (t && !seen.has(t)) { seen.add(t); optionTexts.push(t); }
    }
    for (const w2 of words) {
      if (optionTexts.length >= 4) break;
      if (w2.id === w.id) continue;
      const t = valueOf(w2);
      if (t && !seen.has(t)) { seen.add(t); optionTexts.push(t); }
    }
    const options = shuffleWith(optionTexts, rnd);
    return { ...base, type, options, answerIndex: options.indexOf(correctText), answerText: correctText };
  });
  return { lesson: getLessonInfo(lesson, null), exercises, exerciseCount: exercises.length };
}

export function getLessonDraft(userId, lessonId) {
  const row = db.prepare('SELECT draft_json, updated_at FROM lesson_drafts WHERE user_id = ? AND lesson_id = ?').get(Number(userId), Number(lessonId));
  if (!row) return null;
  try { return { ...JSON.parse(row.draft_json), updatedAt: row.updated_at }; } catch { return null; }
}
export function saveLessonDraft(userId, lessonId, draft) {
  const lesson = getLessonRow(Number(lessonId));
  if (!lesson || !lesson.is_published) { const e = new Error('LESSON_NOT_FOUND'); e.code = 'LESSON_NOT_FOUND'; throw e; }
  const safe = {
    index: Math.max(0, Math.min(99, Number(draft?.index) || 0)),
    answers: Array.isArray(draft?.answers) ? draft.answers.slice(0, 100).map((a) => ({ value: typeof a?.value === 'string' ? a.value.slice(0, 120) : Number(a?.value) })) : [],
    selected: draft?.selected == null ? null : Math.max(0, Math.min(20, Number(draft.selected) || 0)),
    text: typeof draft?.text === 'string' ? draft.text.slice(0, 120) : '',
    checked: draft?.checked && typeof draft.checked === 'object' ? { correct: Boolean(draft.checked.correct), correctAnswer: String(draft.checked.correctAnswer || '').slice(0, 120) } : null,
  };
  const stamp = nowIso();
  db.prepare('INSERT INTO lesson_drafts (user_id, lesson_id, draft_json, updated_at) VALUES (?,?,?,?) ON CONFLICT(user_id, lesson_id) DO UPDATE SET draft_json=excluded.draft_json, updated_at=excluded.updated_at')
    .run(Number(userId), Number(lessonId), JSON.stringify(safe), stamp);
  return { ok: true, updatedAt: stamp };
}
export function deleteLessonDraft(userId, lessonId) {
  db.prepare('DELETE FROM lesson_drafts WHERE user_id = ? AND lesson_id = ?').run(Number(userId), Number(lessonId));
  return { ok: true };
}
export function getActiveLessonDraft(userId) {
  const row = db.prepare(`SELECT d.lesson_id, d.draft_json, d.updated_at, l.level, l.lesson_no, l.title_ru, l.title_tg
    FROM lesson_drafts d JOIN lessons l ON l.id = d.lesson_id
    WHERE d.user_id = ? AND l.is_published = 1 ORDER BY d.updated_at DESC LIMIT 1`).get(Number(userId));
  if (!row) return null;
  let draft = {}; try { draft = JSON.parse(row.draft_json); } catch { return null; }
  return { lessonId: row.lesson_id, level: row.level, lessonNo: row.lesson_no, title: { ru: row.title_ru, tg: row.title_tg }, index: Number(draft.index) || 0, updatedAt: row.updated_at };
}

export function completeLesson(user, lessonId, answers, lang = 'tg') {
  lessonId = Number(lessonId);
  const lesson = getLessonRow(lessonId);
  if (!lesson || !lesson.is_published) { const e = new Error('LESSON_NOT_FOUND'); e.code = 'LESSON_NOT_FOUND'; throw e; }
  if (lesson.is_premium && !hasPremiumAccess(user)) { const e = new Error('PREMIUM_REQUIRED'); e.code = 'PREMIUM_REQUIRED'; throw e; }
  const pack = buildLessonExercises(lessonId, lang);
  if (!pack) { const e = new Error('LESSON_NOT_FOUND'); e.code = 'LESSON_NOT_FOUND'; throw e; }
  const submitted = Array.isArray(answers) ? answers : [];
  const results = pack.exercises.map((ex, i) => {
    const a = submitted[i];
    let correct = false;
    if (ex.type === 'type') correct = a && typeof a.value === 'string' && ex.acceptedLoose.includes(pinyinLoose(a.value));
    else correct = a && Number(a.value) === ex.answerIndex;
    return { wordId: ex.wordId, type: ex.type, correct: Boolean(correct), correctAnswer: ex.type === 'type' ? ex.answerText : ex.options[ex.answerIndex] };
  });
  const correct = results.filter((r) => r.correct).length;
  const total = results.length;
  const score = total ? Math.round((correct / total) * 100) : 0;
  const existing = db.prepare('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?').get(user.id, lessonId);
  const firstTime = !existing || !existing.completed_at;
  const xp = firstTime ? 10 + correct * 2 : Math.max(2, Math.round(correct / 2));
  db.prepare(`INSERT INTO lesson_progress (user_id, lesson_id, best_score, last_score, attempts, completed_at, updated_at) VALUES (?,?,?,?,1,?,?)
    ON CONFLICT(user_id, lesson_id) DO UPDATE SET best_score = MAX(best_score, excluded.best_score), last_score = excluded.last_score, attempts = attempts + 1, completed_at = COALESCE(completed_at, excluded.completed_at), updated_at = excluded.updated_at`)
    .run(user.id, lessonId, score, score, nowIso(), nowIso());
  const stats = awardXp(user.id, xp);
  deleteLessonDraft(user.id, lessonId);
  return { success: true, score, correct, total, xpAwarded: xp, firstTime, results, stats, lessonId };
}

/* ---------- admin finance ---------- */
export function recordPayment(data) {
  const existingTxn = data.providerTransactionId ? db.prepare('SELECT * FROM payments WHERE provider = ? AND provider_transaction_id = ?').get(data.provider, data.providerTransactionId) : null;
  const existingOrder = !existingTxn && data.providerOrderId ? db.prepare('SELECT * FROM payments WHERE provider = ? AND provider_order_id = ?').get(data.provider, data.providerOrderId) : null;
  const existing = existingTxn || existingOrder || null;
  if (existing) {
    const fieldMap = { userId: 'user_id', subscriptionId: 'subscription_id', providerTransactionId: 'provider_transaction_id', providerOrderId: 'provider_order_id', amountCents: 'amount_cents', feeCents: 'fee_cents', currency: 'currency', status: 'status', type: 'type', description: 'description', paymentMethod: 'payment_method', createdAt: 'created_at', paidAt: 'paid_at', refundedAt: 'refunded_at', rawJson: 'raw_json' };
    const patch = {};
    for (const [k, v] of Object.entries(data)) if (v !== undefined && fieldMap[k]) patch[fieldMap[k]] = v;
    const cols = Object.keys(patch).map((k) => `${k} = ?`);
    if (cols.length) db.prepare(`UPDATE payments SET ${cols.join(', ')} WHERE id = ?`).run(...Object.values(patch), existing.id);
    return { duplicate: Boolean(existingTxn && data.status === 'succeeded' && existing.status === 'succeeded'), payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(existing.id) };
  }
  const info = db.prepare(`INSERT INTO payments (user_id, subscription_id, provider, provider_transaction_id, provider_order_id, amount_cents, fee_cents, currency, status, type, description, payment_method, created_at, paid_at, refunded_at, raw_json)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    data.userId, data.subscriptionId ?? null, data.provider, data.providerTransactionId ?? null, data.providerOrderId ?? null,
    data.amountCents, data.feeCents ?? null, data.currency || 'USD', data.status || 'pending', data.type || 'initial',
    data.description || 'BAO CHINESE PREMIUM', data.paymentMethod || null, data.createdAt || nowIso(), data.paidAt || null, data.refundedAt || null, data.rawJson || null,
  );
  return { duplicate: false, payment: db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(info.lastInsertRowid)) };
}

export function expireDueManualSubscriptions(ip = null) {
  const now = nowIso();
  // Owner manual grants are a separate table, so subscription/payment checks never modify them except by their own expiry date.
  const grants = db.prepare("SELECT * FROM manual_grants WHERE status = 'active' AND expires_at <= ?").all(now);
  for (const row of grants) {
    db.prepare("UPDATE manual_grants SET status = 'expired', updated_at = ? WHERE id = ?").run(now, row.id);
    ensureNotification(row.user_id, 'expired', 'Подписка завершена', 'Срок ручного Premium от владельца закончился. Доступ к премиум-урокам закрыт.');
    audit(row.user_id, 'premium.grant_expired', 'manual_grant', row.id, { expiresAt: row.expires_at }, ip);
  }
  // Legacy manual subscription rows (created before manual_grants existed).
  const rows = db.prepare("SELECT * FROM subscriptions WHERE provider = 'manual' AND status IN ('active','trialing','past_due') AND current_period_end IS NOT NULL AND current_period_end <= ?").all(now);
  for (const row of rows) {
    db.prepare("UPDATE subscriptions SET status = 'expired', next_billing_at = NULL, next_retry_at = NULL, updated_at = ? WHERE id = ?").run(now, row.id);
    ensureNotification(row.user_id, 'expired', 'Подписка завершена', 'Оплаченный период Premium закончился. Доступ к премиум-урокам закрыт.');
    audit(row.user_id, 'subscription.expired', 'subscription', row.id, { reason: 'period_end', provider: 'manual' }, ip);
  }
  return grants.length + rows.length;
}

export function adminOverview() {
  expireDueManualSubscriptions();
  const succeeded = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS sum, COUNT(*) AS n FROM payments WHERE status = 'succeeded'").get();
  const refunded = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS sum, COUNT(*) AS n FROM payments WHERE status = 'refunded'").get();
  const fees = db.prepare("SELECT COALESCE(SUM(fee_cents),0) AS sum, COUNT(*) AS n FROM payments WHERE status IN ('succeeded','refunded') AND fee_cents IS NOT NULL").get();
  const feesPending = db.prepare("SELECT COUNT(*) AS n FROM payments WHERE status IN ('succeeded','refunded') AND fee_cents IS NULL").get().n;
  const failed = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS sum FROM payments WHERE status = 'failed'").get();
  const pending = db.prepare("SELECT COUNT(*) AS n FROM payments WHERE status = 'pending'").get().n;
  const disputed = db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(amount_cents),0) AS sum FROM payments WHERE status = 'disputed'").get();
  const gross = succeeded.sum + refunded.sum;
  const netAfterRefunds = gross - refunded.sum;
  const net = netAfterRefunds - fees.sum;
  const active = db.prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE status IN ('active','trialing')").get().n;
  const pastDue = db.prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE status = 'past_due'").get().n;
  const canceled = db.prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE status IN ('canceled','expired')").get().n;
  const scheduledCancel = db.prepare("SELECT COUNT(*) AS n FROM subscriptions WHERE status IN ('active','trialing','past_due') AND cancel_at_period_end = 1").get().n;
  const plan = getPlan();
  const mrr = active * plan.priceCents;
  const arpu = active ? Math.round(mrr / active) : 0;
  const payoutRow = db.prepare("SELECT COALESCE(SUM(gross_cents),0) AS gross, COALESCE(SUM(fee_cents),0) AS fees, COALESCE(SUM(net_cents),0) AS net, COUNT(*) AS n FROM payouts").get();
  const dailyRows = db.prepare("SELECT substr(COALESCE(paid_at, created_at),1,10) AS day, SUM(amount_cents) AS amount, COUNT(*) AS count FROM payments WHERE status IN ('succeeded','refunded') AND COALESCE(paid_at, created_at) >= ? GROUP BY day ORDER BY day").all(new Date(Date.now() - 13 * 86400000).toISOString().slice(0, 10));
  const dailyMap = new Map(dailyRows.map((r) => [r.day, r]));
  const daily = [];
  for (let i = 13; i >= 0; i--) { const d = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10); daily.push({ date: d, amountCents: dailyMap.get(d)?.amount || 0, count: dailyMap.get(d)?.count || 0 }); }
  // Owner dashboard: student counts, monthly revenue, pending payment requests, expired subscriptions.
  const totalStudents = db.prepare('SELECT COUNT(*) AS n FROM users WHERE lower(email) <> ?').get(OWNER_EMAIL).n;
  const paidPremiumStudents = db.prepare("SELECT COUNT(DISTINCT s.user_id) AS n FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE lower(u.email) <> ? AND s.provider <> 'manual' AND s.status IN ('active','trialing','past_due')").get(OWNER_EMAIL).n;
  const manualPremiumStudents = db.prepare("SELECT COUNT(DISTINCT g.user_id) AS n FROM manual_grants g JOIN users u ON u.id = g.user_id WHERE lower(u.email) <> ? AND g.status = 'active' AND g.expires_at > ?").get(OWNER_EMAIL, nowIso()).n;
  const premiumStudents = db.prepare("SELECT COUNT(*) AS n FROM users u WHERE lower(u.email) <> ? AND (EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.provider <> 'manual' AND s.status IN ('active','trialing','past_due')) OR EXISTS (SELECT 1 FROM manual_grants g WHERE g.user_id = u.id AND g.status = 'active' AND g.expires_at > ?))").get(OWNER_EMAIL, nowIso()).n;
  const freeMode = isFreeMode();
  const expiredSubscriptions = db.prepare("SELECT COUNT(*) AS n FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE lower(u.email) <> ? AND s.status = 'expired' AND s.id = (SELECT MAX(id) FROM subscriptions x WHERE x.user_id = s.user_id AND x.provider <> 'manual')").get(OWNER_EMAIL).n;
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const monthKey = monthStart.toISOString();
  const monthSucceeded = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE status = 'succeeded' AND COALESCE(paid_at, created_at) >= ?").get(monthKey).s;
  const monthRefunded = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE status = 'refunded' AND COALESCE(refunded_at, created_at) >= ?").get(monthKey).s;
  const pendingRequestCount = db.prepare("SELECT COUNT(*) AS n FROM payment_requests WHERE status IN ('pending','payment_received','verified')").get().n;
  const pendingPaymentCount = pending + pendingRequestCount;
  return {
    currency: plan.currency, plan,
    owner: {
      totalStudents, premiumStudents, paidPremiumStudents, manualPremiumStudents, freeStudents: Math.max(0, totalStudents - premiumStudents), expiredSubscriptions, freeMode,
      totalRevenueCents: succeeded.sum, monthRevenueCents: monthSucceeded - monthRefunded,
      monthSucceededCents: monthSucceeded, monthRefundsCents: monthRefunded,
      pendingPayments: pendingPaymentCount, pendingRequestCount, pendingProviderCount: pending,
    },
    revenue: { grossCents: gross, refundsCents: refunded.sum, refundsCount: refunded.n, feesCents: fees.sum, feesKnownCount: fees.n, feesPendingCount: feesPending, netCents: net, monthCents: monthSucceeded - monthRefunded }, 
    transactions: { succeededCount: succeeded.n, failedCount: failed.n, failedAmountCents: failed.sum, pendingCount: pending, refundsCount: refunded.n, disputedCount: disputed.n, disputedAmountCents: disputed.sum },
    subscriptions: { activeCount: active, pastDueCount: pastDue, canceledCount: canceled, scheduledCancelCount: scheduledCancel, mrrCents: mrr, arpuCents: arpu },
    payouts: { totalGrossCents: payoutRow.gross, totalFeesCents: payoutRow.fees, totalNetCents: payoutRow.net, count: payoutRow.n },
    daily,
  };
}
export function adminPayments({ status = '', limit = 100 } = {}) {
  const where = []; const params = [];
  if (status) { where.push('p.status = ?'); params.push(status); }
  const sql = `SELECT p.*, u.email AS user_email, u.name AS user_name FROM payments p JOIN users u ON u.id = p.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY p.id DESC LIMIT ?`;
  return db.prepare(sql).all(...params, Math.min(500, Number(limit) || 100)).map((p) => ({
    id: p.id, userId: p.user_id, userEmail: p.user_email, userName: p.user_name, provider: p.provider, providerTransactionId: p.provider_transaction_id,
    providerOrderId: p.provider_order_id, amountCents: p.amount_cents, feeCents: p.fee_cents, currency: p.currency, status: p.status, type: p.type,
    description: p.description, paymentMethod: p.payment_method, createdAt: p.created_at, paidAt: p.paid_at, refundedAt: p.refunded_at,
  }));
}
export function adminSubscriptions() {
  return db.prepare(`SELECT s.*, u.email AS user_email, u.name AS user_name FROM subscriptions s JOIN users u ON u.id = s.user_id ORDER BY s.id DESC LIMIT 500`).all().map((s) => ({
    id: s.id, userId: s.user_id, userEmail: s.user_email, userName: s.user_name, provider: s.provider, status: s.status, providerSubscriptionId: s.provider_subscription_id,
    paymentMethod: s.payment_method_label || [s.payment_method_brand, s.payment_method_last4 ? '•••• ' + s.payment_method_last4 : ''].filter(Boolean).join(' '),
    currentPeriodStart: s.current_period_start, currentPeriodEnd: s.current_period_end, nextBillingAt: s.next_billing_at, cancelAtPeriodEnd: Boolean(s.cancel_at_period_end), retryCount: s.retry_count, nextRetryAt: s.next_retry_at,
    lastPaymentError: s.last_payment_error, createdAt: s.created_at,
  }));
}
export function adminPayouts() {
  return db.prepare('SELECT * FROM payouts ORDER BY COALESCE(settlement_date, created_at) DESC, id DESC LIMIT 500').all().map((p) => ({
    id: p.id, provider: p.provider, providerPayoutId: p.provider_payout_id, grossCents: p.gross_cents, feeCents: p.fee_cents, netCents: p.net_cents,
    currency: p.currency, status: p.status, settlementDate: p.settlement_date, periodStart: p.period_start, periodEnd: p.period_end, reference: p.reference, createdAt: p.created_at,
  }));
}
export function upsertPayout(data) {
  db.prepare(`INSERT INTO payouts (provider, provider_payout_id, gross_cents, fee_cents, net_cents, currency, status, settlement_date, period_start, period_end, reference, raw_json, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(provider, provider_payout_id) DO UPDATE SET gross_cents=excluded.gross_cents, fee_cents=excluded.fee_cents, net_cents=excluded.net_cents, currency=excluded.currency, status=excluded.status, settlement_date=excluded.settlement_date, period_start=excluded.period_start, period_end=excluded.period_end, reference=excluded.reference, raw_json=excluded.raw_json`)
    .run(data.provider, data.providerPayoutId, data.grossCents, data.feeCents, data.netCents, data.currency || 'USD', data.status || 'pending', data.settlementDate || null, data.periodStart || null, data.periodEnd || null, data.reference || null, data.rawJson || null, nowIso());
}
export function adminUsers() {
  return db.prepare(`SELECT u.id, u.email, u.name, u.role, u.preferred_lang, u.created_at, (SELECT status FROM subscriptions s WHERE s.user_id=u.id ORDER BY s.id DESC LIMIT 1) AS sub_status FROM users u ORDER BY u.id DESC LIMIT 300`).all().map((u) => ({ id: u.id, email: u.email, name: u.name, role: u.role, preferredLang: u.preferred_lang, createdAt: u.created_at, subscriptionStatus: u.sub_status || 'free' }));
}
export function adminVocabularyCounts() {
  return db.prepare('SELECT curriculum, level, COUNT(*) AS words, SUM(verified) AS verified FROM vocabulary GROUP BY curriculum, level ORDER BY curriculum, level').all();
}
export function adminListLessons({ curriculum = '3.0', level = null } = {}) {
  const cur = normalizeCurriculum(curriculum);
  const rows = level ? db.prepare('SELECT * FROM lessons WHERE curriculum = ? AND level = ? ORDER BY level, lesson_no').all(cur, Number(level)) : db.prepare('SELECT * FROM lessons WHERE curriculum = ? ORDER BY level, lesson_no').all(cur);
  return rows.map((l) => ({
    ...getLessonInfo(l, null), title: { tg: l.title_tg, ru: l.title_ru },
    studentsCompleted: db.prepare('SELECT COUNT(*) AS n FROM lesson_progress WHERE lesson_id = ? AND completed_at IS NOT NULL').get(l.id).n,
  }));
}
export function setLessonAccess(lessonId, { isPremium, isPublished }) {
  const row = getLessonRow(lessonId);
  if (!row) return null;
  if (isPremium !== undefined) db.prepare('UPDATE lessons SET is_premium = ? WHERE id = ?').run(isPremium ? 1 : 0, lessonId);
  if (isPublished !== undefined) db.prepare('UPDATE lessons SET is_published = ? WHERE id = ?').run(isPublished ? 1 : 0, lessonId);
  return getLessonInfo(getLessonRow(lessonId), null);
}

/* ---------- owner: students & manual premium ---------- */
function parseExpiresAt(value) {
  if (!value) return null;
  const text = String(value).trim();
  const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T23:59:59.999Z`) : new Date(text);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function adminStudents({ search = '', filter = 'all' } = {}) {
  expireDueManualSubscriptions();
  const q = `%${String(search || '').trim().toLowerCase()}%`;
  const rows = db.prepare('SELECT u.* FROM users u WHERE lower(u.email) <> ? AND (lower(u.email) LIKE ? OR lower(u.name) LIKE ?) ORDER BY u.id DESC LIMIT 500').all(OWNER_EMAIL, q, q);
  const all = rows.map((u) => {
    const access = getEffectiveAccess(u);
    const paid = access.paid;
    const grant = access.grant;
    const paidActive = Boolean(paid && ['active', 'trialing', 'past_due'].includes(paid.status));
    const grantActive = Boolean(grant && grant.status === 'active');
    const premium = paidActive || grantActive;
    const starts = [paidActive ? paid.current_period_start : null, grantActive ? grant.starts_at : null].filter(Boolean).sort();
    const ends = [paidActive ? paid.current_period_end : null, grantActive ? grant.expires_at : null].filter(Boolean).sort();
    const stats = getUserStats(u.id);
    const completed = db.prepare('SELECT COUNT(*) AS n FROM lesson_progress WHERE user_id = ? AND completed_at IS NOT NULL').get(u.id).n;
    return {
      id: u.id, email: u.email, name: u.name, preferredLang: u.preferred_lang, createdAt: u.created_at,
      accountStatus: u.status || 'active', subscriptionStatus: paidActive ? paid.status : grantActive ? 'active' : (grant ? grant.status : (paid ? paid.status : 'free')),
      premium, planType: paidActive && grantActive ? 'paid+manual' : paidActive ? 'paid' : grantActive ? 'manual' : 'free',
      premiumStart: starts[0] || null, premiumEnd: ends.length ? ends[ends.length - 1] : null, currentPeriodEnd: ends.length ? ends[ends.length - 1] : null,
      subscriptionProvider: paidActive ? paid.provider : grantActive ? 'manual' : (paid?.provider || null), cancelAtPeriodEnd: Boolean(paid?.cancel_at_period_end),
      manualStatus: grant ? (grant.status === 'active' && Date.parse(grant.expires_at) <= Date.now() ? 'expired' : grant.status) : null,
      xp: stats.xp, streak: stats.streak, completedLessons: completed,
    };
  });
  const counts = { all: all.length, premium: all.filter((u) => u.premium).length, free: all.filter((u) => !u.premium).length, manual: all.filter((u) => String(u.planType).includes('manual')).length, paid: all.filter((u) => String(u.planType).includes('paid')).length, blocked: all.filter((u) => u.accountStatus === 'blocked').length };
  const f = String(filter || 'all');
  const users = f === 'premium' ? all.filter((u) => u.premium) : f === 'free' ? all.filter((u) => !u.premium) : f === 'manual' ? all.filter((u) => String(u.planType).includes('manual')) : f === 'paid' ? all.filter((u) => String(u.planType).includes('paid')) : f === 'blocked' ? all.filter((u) => u.accountStatus === 'blocked') : all;
  const total = db.prepare('SELECT COUNT(*) AS n FROM users WHERE lower(email) <> ?').get(OWNER_EMAIL).n;
  return { total, counts, filter: f, users };
}
export function adminStudentDetail(userId) {
  expireDueManualSubscriptions();
  const user = getUserById(userId);
  if (!user) return null;
  const subRows = db.prepare('SELECT * FROM subscriptions WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(userId);
  const stats = getUserStats(userId);
  const prog = db.prepare('SELECT lp.*, l.curriculum, l.level, l.lesson_no, l.title_ru, l.title_tg FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id WHERE lp.user_id = ? ORDER BY lp.updated_at DESC LIMIT 200').all(userId);
  const done = prog.filter((p) => p.completed_at);
  const payments = db.prepare('SELECT * FROM payments WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(userId).map((p) => ({ id: p.id, amountCents: p.amount_cents, currency: p.currency, status: p.status, type: p.type, provider: p.provider, paymentMethod: p.payment_method, description: p.description, createdAt: p.created_at, paidAt: p.paid_at }));
  const access = getEffectiveAccess(user);
  const grantRows = db.prepare('SELECT * FROM manual_grants WHERE user_id = ? ORDER BY id DESC LIMIT 20').all(userId);
  return {
    student: { id: user.id, email: user.email, name: user.name, preferredLang: user.preferred_lang, createdAt: user.created_at, status: user.status || 'active', lastLoginAt: user.last_login_at || null, isOwner: isOwner(user) },
    subscription: getSubscription(userId), premium: access.premium, accessSource: access.source, freeMode: isFreeMode(),
    grant: access.grant ? mapGrant(access.grant) : null, grantHistory: grantRows.map(mapGrant),
    subscriptionHistory: subRows.map(mapSubscription), stats,
    progress: {
      completedLessons: done.length, attempts: prog.reduce((s, p) => s + (p.attempts || 0), 0),
      averageBestScore: done.length ? Math.round(done.reduce((s, p) => s + (p.best_score || 0), 0) / done.length) : 0,
      recent: prog.map((p) => ({ lessonId: p.lesson_id, curriculum: p.curriculum, level: p.level, lessonNo: p.lesson_no, title: { ru: p.title_ru, tg: p.title_tg }, bestScore: p.best_score, lastScore: p.last_score, attempts: p.attempts, completed: Boolean(p.completed_at), completedAt: p.completed_at, updatedAt: p.updated_at })),
    },
    payments, requests: listPaymentRequestsForUser(userId),
  };
}
function grantDays(days) { return Math.min(3650, Math.max(1, Math.trunc(Number(days) || 30))); }
function currentGrant(userId) { return db.prepare('SELECT * FROM manual_grants WHERE user_id = ? ORDER BY id DESC LIMIT 1').get(userId) || null; }
// Grants owner Premium to a student. Stored in manual_grants, separate from paid subscriptions and payment checks.
// If Premium is already active, a new grant is a renewal: the new period starts after the current expiry date.
export function adminGrantPremium(userId, { days = 30, expiresAt = null, plan = 'Premium', note = '', actorId = null, ip = null, notify = true } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const planName = String(plan || 'Premium').trim() || 'Premium';
  if (planName.toLowerCase() !== 'premium') return { error: 'INVALID_PLAN' };
  const now = new Date(); const nowS = now.toISOString();
  const latest = currentGrant(userId);
  const latestExpiresMs = latest?.expires_at ? Date.parse(latest.expires_at) : NaN;
  const activeUnexpired = Boolean(latest && latest.status === 'active' && Number.isFinite(latestExpiresMs) && latestExpiresMs > now.getTime());
  let end; let usedDays; let renewal = false; let previousExpiresAt = null;
  if (expiresAt) {
    end = parseExpiresAt(expiresAt); if (!end) return { error: 'INVALID_DATE' };
    usedDays = Math.ceil((end.getTime() - now.getTime()) / 86400000);
  } else {
    usedDays = grantDays(days);
    if (activeUnexpired) {
      renewal = true;
      previousExpiresAt = latest.expires_at;
      end = new Date(latestExpiresMs + usedDays * 86400000);
    } else {
      end = new Date(now.getTime() + usedDays * 86400000);
    }
  }
  if (end.getTime() <= now.getTime()) return { error: 'INVALID_DATE' };
  let grantId;
  const cleanNote = String(note || '').trim().slice(0, 300) || null;
  if (renewal) {
    db.prepare("UPDATE manual_grants SET plan = ?, expires_at = ?, duration_days = COALESCE(duration_days, 0) + ?, granted_by = ?, note = ?, updated_at = ? WHERE id = ?")
      .run(planName, end.toISOString(), usedDays, actorId, cleanNote || latest.note, nowS, latest.id);
    grantId = latest.id;
  } else if (latest && ['active', 'paused'].includes(latest.status)) {
    db.prepare("UPDATE manual_grants SET plan = ?, status = 'active', starts_at = ?, expires_at = ?, paused_at = NULL, duration_days = ?, granted_by = ?, note = ?, updated_at = ? WHERE id = ?")
      .run(planName, nowS, end.toISOString(), usedDays, actorId, cleanNote || latest.note, nowS, latest.id);
    grantId = latest.id;
  } else {
    const info = db.prepare("INSERT INTO manual_grants (user_id, plan, status, starts_at, expires_at, duration_days, granted_by, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .run(userId, planName, 'active', nowS, end.toISOString(), usedDays, actorId, cleanNote, nowS, nowS);
    grantId = Number(info.lastInsertRowid);
  }
  if (notify) {
    if (renewal) ensureNotification(userId, 'payment_ok', 'BAO CHINESE PREMIUM продлён', `Premium продлён до ${end.toISOString().slice(0, 10)}. Новый период начинается после текущей даты окончания.`);
    else ensureNotification(userId, 'payment_ok', 'BAO CHINESE PREMIUM активна', `Premium открыт до ${end.toISOString().slice(0, 10)} (решение владельца).`);
  }
  audit(actorId, 'premium.granted_by_owner', 'manual_grant', grantId, { userId, email: user.email, plan: planName, days: expiresAt ? null : usedDays, expiresAt: end.toISOString(), note: cleanNote, renewal, previousExpiresAt }, ip);
  const row = db.prepare('SELECT * FROM manual_grants WHERE id = ?').get(grantId);
  return { grant: mapGrant(row), subscription: grantAsSubscription(row, true), expiresAt: end.toISOString(), renewal };
}
export function adminGrantPremiumByEmail({ email, plan = 'Premium', days = 30, expiresAt = null, note = '', actorId = null, ip = null } = {}) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return { error: 'INVALID_EMAIL' };
  const user = findUserByEmail(clean);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  return adminGrantPremium(user.id, { plan, days, expiresAt, note, actorId, ip });
}
// Backward-compatible wrapper (used by payment request approval and old admin actions).
export function adminActivatePremium(userId, opts = {}) { return adminGrantPremium(userId, opts); }
export function adminSetStudentStatus(userId, status, { actorId = null, ip = null } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const next = status === 'blocked' ? 'blocked' : status === 'active' ? 'active' : null;
  if (!next) return { error: 'INVALID_STATUS' };
  db.prepare('UPDATE users SET status = ? WHERE id = ?').run(next, userId);
  if (next === 'blocked') deleteUserSessions(userId);
  audit(actorId, next === 'blocked' ? 'student.blocked' : 'student.unblocked', 'user', userId, { email: user.email, status: next }, ip);
  return { ok: true, accountStatus: next };
}
export function adminGetGrants({ status = '', search = '' } = {}) {
  expireDueManualSubscriptions();
  const q = `%${String(search || '').trim().toLowerCase()}%`;
  const where = ["lower(u.email) <> ?"]; const params = [OWNER_EMAIL];
  if (status) { where.push('g.status = ?'); params.push(status); }
  where.push('(lower(u.email) LIKE ? OR lower(u.name) LIKE ?)'); params.push(q, q);
  const rows = db.prepare(`SELECT g.*, u.email AS user_email, u.name AS user_name FROM manual_grants g JOIN users u ON u.id = g.user_id WHERE ${where.join(' AND ')} ORDER BY CASE WHEN g.status = 'active' THEN 0 WHEN g.status = 'paused' THEN 1 ELSE 2 END, g.id DESC LIMIT 500`).all(...params);
  const grants = rows.map((r) => ({ ...mapGrant(r), userEmail: r.user_email, userName: r.user_name }));
  const summary = { active: 0, paused: 0, expired: 0, revoked: 0, total: 0 };
  for (const g of grants) { summary[g.status] = (summary[g.status] || 0) + 1; summary.total += 1; }
  return { grants, summary };
}
export function adminGrantAction(grantId, { action = '', days = 30, expiresAt = null, actorId = null, ip = null } = {}) {
  let row = db.prepare('SELECT * FROM manual_grants WHERE id = ?').get(grantId);
  if (!row) return { error: 'GRANT_NOT_FOUND' };
  row = expireGrantIfDue(row);
  const now = new Date(); const nowS = now.toISOString();
  const user = getUserById(row.user_id);
  if (action === 'pause') {
    if (row.status !== 'active') return { error: 'GRANT_NOT_ACTIVE' };
    db.prepare("UPDATE manual_grants SET status = 'paused', paused_at = ?, updated_at = ? WHERE id = ?").run(nowS, nowS, row.id);
    audit(actorId, 'premium.grant.paused', 'manual_grant', row.id, { userId: row.user_id, email: user?.email }, ip);
    if (user) ensureNotification(row.user_id, 'canceled', 'Premium приостановлен', 'Доступ к премиум-урокам приостановлен владельцем.');
  } else if (action === 'resume') {
    if (row.status !== 'paused') return { error: 'GRANT_NOT_PAUSED' };
    const pausedMs = row.paused_at ? Math.max(0, now.getTime() - Date.parse(row.paused_at)) : 0;
    const end = new Date(Date.parse(row.expires_at) + pausedMs).toISOString();
    db.prepare("UPDATE manual_grants SET status = 'active', paused_at = NULL, expires_at = ?, updated_at = ? WHERE id = ?").run(end, nowS, row.id);
    audit(actorId, 'premium.grant.resumed', 'manual_grant', row.id, { userId: row.user_id, email: user?.email, expiresAt: end, pausedMs }, ip);
    if (user) ensureNotification(row.user_id, 'payment_ok', 'BAO CHINESE PREMIUM активна', `Premium снова активен до ${end.slice(0, 10)}.`);
  } else if (action === 'extend') {
    if (!['active', 'paused'].includes(row.status)) return { error: 'GRANT_NOT_ACTIVE' };
    const add = grantDays(days);
    const base = Math.max(Date.parse(row.expires_at), now.getTime());
    const end = new Date(base + add * 86400000).toISOString();
    db.prepare('UPDATE manual_grants SET expires_at = ?, duration_days = COALESCE(duration_days, 0) + ?, updated_at = ? WHERE id = ?').run(end, add, nowS, row.id);
    audit(actorId, 'premium.grant.extended', 'manual_grant', row.id, { userId: row.user_id, email: user?.email, days: add, expiresAt: end }, ip);
    if (user) ensureNotification(row.user_id, 'payment_ok', 'BAO CHINESE PREMIUM продлён', `Premium продлён до ${end.slice(0, 10)} (решение владельца).`);
  } else if (action === 'set-expiry') {
    const end = parseExpiresAt(expiresAt);
    if (!end) return { error: 'INVALID_DATE' };
    const expired = end.getTime() <= now.getTime();
    const status = expired ? 'expired' : (row.status === 'paused' ? 'paused' : 'active');
    db.prepare('UPDATE manual_grants SET expires_at = ?, status = ?, paused_at = ?, updated_at = ? WHERE id = ?').run(end.toISOString(), status, expired ? null : row.paused_at, nowS, row.id);
    audit(actorId, 'premium.grant.expiry_set_by_owner', 'manual_grant', row.id, { userId: row.user_id, email: user?.email, expiresAt: end.toISOString(), expired }, ip);
    if (expired && user) ensureNotification(row.user_id, 'expired', 'Подписка завершена', 'Срок Premium изменён владельцем. Доступ к премиум-урокам закрыт.');
  } else if (action === 'revoke') {
    if (!['active', 'paused'].includes(row.status)) return { error: 'GRANT_NOT_ACTIVE' };
    db.prepare("UPDATE manual_grants SET status = 'revoked', paused_at = NULL, updated_at = ? WHERE id = ?").run(nowS, row.id);
    audit(actorId, 'premium.grant.revoked_by_owner', 'manual_grant', row.id, { userId: row.user_id, email: user?.email }, ip);
    if (user) ensureNotification(row.user_id, 'canceled', 'Подписка отменена', 'Ручной Premium отменён владельцем. Доступ к премиум-урокам закрыт.');
  } else return { error: 'BAD_ACTION' };
  return { grant: mapGrant(db.prepare('SELECT * FROM manual_grants WHERE id = ?').get(row.id)) };
}
// Revokes only owner-granted Premium. Paid subscriptions and their billing state stay untouched.
export function adminDeactivatePremium(userId, { actorId = null, ip = null } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const nowS = nowIso();
  const rows = db.prepare("SELECT * FROM manual_grants WHERE user_id = ? AND status IN ('active','paused')").all(userId);
  for (const row of rows) {
    db.prepare("UPDATE manual_grants SET status = 'revoked', paused_at = NULL, updated_at = ? WHERE id = ?").run(nowS, row.id);
    audit(actorId, 'premium.grant.revoked_by_owner', 'manual_grant', row.id, { userId, email: user.email }, ip);
  }
  if (rows.length) ensureNotification(userId, 'canceled', 'Подписка отменена', 'Ручной Premium отменён владельцем. Доступ к премиум-урокам закрыт.');
  return { ok: true, affected: rows.length };
}
export function adminSetPremiumExpiry(userId, expiresAt, { actorId = null, ip = null } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const row = currentGrant(userId);
  if (!row || !['active', 'paused'].includes(row.status)) return { error: 'NO_ACTIVE_GRANT' };
  const result = adminGrantAction(row.id, { action: 'set-expiry', expiresAt, actorId, ip });
  if (result.error) return result;
  return { grant: result.grant, subscription: grantAsSubscription(db.prepare('SELECT * FROM manual_grants WHERE id = ?').get(row.id), result.grant.status === 'active'), expired: result.grant.status === 'expired' };
}
// Full "return to Free": revokes manual grants and cancels every active paid subscription row.
export function adminReturnToFree(userId, { actorId = null, ip = null } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const nowS = nowIso();
  const grants = db.prepare("SELECT * FROM manual_grants WHERE user_id = ? AND status IN ('active','paused')").all(userId);
  for (const g of grants) {
    db.prepare("UPDATE manual_grants SET status = 'revoked', paused_at = NULL, updated_at = ? WHERE id = ?").run(nowS, g.id);
    audit(actorId, 'premium.grant.revoked_by_owner', 'manual_grant', g.id, { userId, email: user.email, returnToFree: true }, ip);
  }
  const subs = db.prepare("SELECT * FROM subscriptions WHERE user_id = ? AND status IN ('active','trialing','past_due','pending')").all(userId);
  for (const s of subs) {
    db.prepare("UPDATE subscriptions SET status = 'canceled', cancel_at_period_end = 0, canceled_at = ?, next_billing_at = NULL, next_retry_at = NULL, updated_at = ? WHERE id = ?").run(nowS, nowS, s.id);
    audit(actorId, 'subscription.canceled_by_owner', 'subscription', s.id, { userId, email: user.email, immediate: true, returnToFree: true }, ip);
  }
  if (grants.length || subs.length) ensureNotification(userId, 'canceled', 'Доступ Premium закрыт', 'Владелец вернул аккаунт на бесплатный план.');
  audit(actorId, 'student.returned_to_free', 'user', userId, { email: user.email, grants: grants.length, subscriptions: subs.length }, ip);
  return { ok: true, revokedGrants: grants.length, canceledSubscriptions: subs.length };
}
export function adminExtendSubscription(subscriptionId, { days = 30, actorId = null, ip = null } = {}) {
  const row = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subscriptionId);
  if (!row) return { error: 'SUBSCRIPTION_NOT_FOUND' };
  if (row.provider === 'paddle') return { error: 'PROVIDER_MANAGED' };
  const add = Math.min(3650, Math.max(1, Math.trunc(Number(days) || 30)));
  const now = Date.now(); const nowS = nowIso();
  const running = row.current_period_end && Date.parse(row.current_period_end) > now && ['active', 'trialing', 'past_due'].includes(row.status);
  const base = running ? Date.parse(row.current_period_end) : now;
  const end = new Date(base + add * 86400000).toISOString();
  db.prepare("UPDATE subscriptions SET status = 'active', current_period_start = ?, current_period_end = ?, next_billing_at = NULL, cancel_at_period_end = 0, canceled_at = NULL, retry_count = 0, next_retry_at = NULL, last_payment_error = NULL, updated_at = ? WHERE id = ?").run(running ? (row.current_period_start || nowS) : nowS, end, nowS, row.id);
  ensureNotification(row.user_id, 'payment_ok', 'BAO CHINESE PREMIUM продлён', `Premium продлён до ${end.slice(0, 10)}.`);
  audit(actorId, 'subscription.extended_by_owner', 'subscription', row.id, { userId: row.user_id, days: add, expiresAt: end }, ip);
  return { subscription: mapSubscription(db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(row.id)) };
}

/* ---------- owner: manual payments (WhatsApp / screenshot) ---------- */
const PAYMENT_REQUEST_STATUSES = ['pending', 'payment_received', 'verified', 'rejected', 'premium_activated'];
function normalizeRequestStatus(status) { return status === 'approved' ? 'premium_activated' : status; }
function parsePaidAt(value) {
  const text = String(value || '').trim();
  if (!text) return null;
  const d = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T12:00:00.000Z`) : new Date(text);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
function mapPaymentRequest(r) {
  return {
    id: r.id, userId: r.user_id, userEmail: r.user_email || r.email_snapshot || null, userName: r.user_name || null,
    email: r.email_snapshot || r.user_email || null,
    amountCents: r.amount_cents, currency: r.currency, method: r.method || '', paidAt: r.paid_at, note: r.note || '',
    status: normalizeRequestStatus(r.status), reviewNote: r.review_note || '', reviewedAt: r.reviewed_at, createdAt: r.created_at,
    paymentReceivedAt: r.payment_received_at || null, verifiedAt: r.verified_at || null, activatedAt: r.activated_at || null,
    grantId: r.grant_id || null, premiumExpiresAt: r.premium_expires_at || null, durationDays: r.duration_days || null,
    paymentId: r.payment_id, subscriptionId: r.subscription_id, hasScreenshot: Boolean(r.screenshot_path),
  };
}
function decoratePaymentRequest(r) {
  const mapped = mapPaymentRequest(r);
  const membership = getMembership(getUserById(r.user_id));
  mapped.premiumStatus = membership?.status || 'FREE';
  mapped.premiumActive = Boolean(membership?.premium);
  mapped.premiumCurrentExpiresAt = membership?.expirationDate || null;
  return mapped;
}
export function createPaymentRequest(userId, data = {}, ip = null) {
  const user = getUserById(userId);
  const now = nowIso();
  const status = ['pending', 'payment_received'].includes(data.status) ? data.status : 'pending';
  const info = db.prepare(`INSERT INTO payment_requests
    (user_id, email_snapshot, amount_cents, currency, method, paid_at, note, screenshot_path, screenshot_mime, screenshot_name, status, payment_received_at, duration_days, reviewed_by, reviewed_at, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(
    userId, user?.email || null, data.amountCents, data.currency || 'USD', String(data.method || '').slice(0, 60), data.paidAt || null,
    String(data.note || '').slice(0, 500), data.screenshotPath || null, data.screenshotMime || null, String(data.screenshotName || '').slice(0, 160) || null,
    status, status === 'payment_received' ? (data.paymentReceivedAt || now) : null, data.durationDays || PREMIUM_DURATION_DAYS,
    data.actorId || null, status === 'payment_received' ? now : null, now,
  );
  const id = Number(info.lastInsertRowid);
  audit(data.actorId || userId, data.actorId ? 'payment_request.created_by_owner' : 'payment_request.created', 'payment_request', id, { userId, email: user?.email || null, amountCents: data.amountCents, currency: data.currency || 'USD', method: data.method || '', status }, ip);
  return mapPaymentRequest(db.prepare('SELECT * FROM payment_requests WHERE id = ?').get(id));
}
export function listPaymentRequestsForUser(userId) {
  return db.prepare('SELECT * FROM payment_requests WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(userId).map(decoratePaymentRequest);
}
export function getPaymentRequest(id) { return db.prepare('SELECT * FROM payment_requests WHERE id = ?').get(id) || null; }
export function adminPaymentRequests({ status = '', limit = 200 } = {}) {
  const where = []; const params = [];
  const wanted = normalizeRequestStatus(status);
  if (wanted) {
    if (wanted === 'premium_activated') { where.push("r.status IN ('premium_activated','approved')"); }
    else { where.push('r.status = ?'); params.push(wanted); }
  }
  const rows = db.prepare(`SELECT r.*, u.email AS user_email, u.name AS user_name FROM payment_requests r JOIN users u ON u.id = r.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE r.status WHEN 'pending' THEN 0 WHEN 'payment_received' THEN 1 WHEN 'verified' THEN 2 ELSE 3 END, r.id DESC LIMIT ?`).all(...params, Math.min(500, Number(limit) || 200));
  return rows.map(decoratePaymentRequest);
}
export function paymentRequestCounts() {
  const out = { pending: 0, payment_received: 0, verified: 0, premium_activated: 0, rejected: 0, approved: 0, total: 0 };
  for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM payment_requests GROUP BY status').all()) {
    const key = normalizeRequestStatus(r.status);
    if (out[key] !== undefined) out[key] += r.n;
    out.total += r.n;
  }
  out.approved = out.premium_activated;
  return out;
}
export function adminCreateManualPayment({ email, method = '', paidAt = '', proofNote = '', actorId = null, ip = null } = {}) {
  const clean = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return { error: 'INVALID_EMAIL' };
  const user = findUserByEmail(clean);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const plan = getPlan();
  const paid = paidAt ? parsePaidAt(paidAt) : new Date().toISOString();
  if (!paid) return { error: 'INVALID_DATE' };
  const request = createPaymentRequest(user.id, {
    amountCents: plan.priceCents, currency: plan.currency || 'USD', method: String(method || '').trim().slice(0, 60) || 'WhatsApp / manual',
    paidAt: paid, note: String(proofNote || '').trim().slice(0, 500), status: 'payment_received', paymentReceivedAt: nowIso(),
    durationDays: PREMIUM_DURATION_DAYS, actorId,
  }, ip);
  return { ok: true, request: decoratePaymentRequest({ ...getPaymentRequest(request.id), user_email: user.email, user_name: user.name }) };
}
export function markPaymentRequestReceived(id, { note = '', actorId = null, ip = null } = {}) {
  const req = getPaymentRequest(id);
  if (!req) return { error: 'REQUEST_NOT_FOUND' };
  const status = normalizeRequestStatus(req.status);
  if (status !== 'pending') return { error: status === 'premium_activated' || status === 'rejected' ? 'ALREADY_REVIEWED' : 'INVALID_PAYMENT_STATUS' };
  const now = nowIso(); const cleanNote = String(note || '').trim().slice(0, 500) || null;
  db.prepare("UPDATE payment_requests SET status = 'payment_received', payment_received_at = ?, reviewed_by = ?, reviewed_at = ?, review_note = COALESCE(?, review_note), email_snapshot = COALESCE(email_snapshot, (SELECT email FROM users WHERE id = payment_requests.user_id)) WHERE id = ?").run(now, actorId, now, cleanNote, id);
  ensureNotification(req.user_id, 'payment_ok', 'Платёж получен', 'Администратор подтвердил получение оплаты. Ожидается проверка и активация Premium.');
  audit(actorId, 'payment_request.payment_received', 'payment_request', id, { userId: req.user_id, email: req.email_snapshot, amountCents: req.amount_cents, currency: req.currency, note: cleanNote }, ip);
  return { ok: true, status: 'payment_received' };
}
export function verifyPaymentRequest(id, { note = '', actorId = null, ip = null } = {}) {
  const req = getPaymentRequest(id);
  if (!req) return { error: 'REQUEST_NOT_FOUND' };
  const status = normalizeRequestStatus(req.status);
  if (status !== 'payment_received') return { error: status === 'premium_activated' || status === 'rejected' ? 'ALREADY_REVIEWED' : 'INVALID_PAYMENT_STATUS' };
  const now = nowIso(); const cleanNote = String(note || '').trim().slice(0, 500) || null;
  db.prepare("UPDATE payment_requests SET status = 'verified', verified_at = ?, reviewed_by = ?, reviewed_at = ?, review_note = COALESCE(?, review_note) WHERE id = ?").run(now, actorId, now, cleanNote, id);
  ensureNotification(req.user_id, 'payment_ok', 'Оплата проверена', 'Оплата проверена. Ожидается активация Premium администратором.');
  audit(actorId, 'payment_request.verified', 'payment_request', id, { userId: req.user_id, email: req.email_snapshot, amountCents: req.amount_cents, currency: req.currency, note: cleanNote }, ip);
  return { ok: true, status: 'verified' };
}
export function activateManualPayment(id, { days = 30, expiresAt = null, note = '', actorId = null, ip = null } = {}) {
  const req = getPaymentRequest(id);
  if (!req) return { error: 'REQUEST_NOT_FOUND' };
  const status = normalizeRequestStatus(req.status);
  if (status === 'premium_activated') return { error: 'ALREADY_REVIEWED' };
  if (status !== 'verified') return { error: 'INVALID_PAYMENT_STATUS' };
  const user = getUserById(req.user_id);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const now = new Date(); const nowS = now.toISOString();
  const requestedDays = expiresAt ? null : grantDays(days ?? req.duration_days ?? PREMIUM_DURATION_DAYS);
  const cleanNote = String(note || '').trim().slice(0, 300) || `Manual payment #${req.id} (${req.method || 'WhatsApp'})`;
  const grant = adminGrantPremium(req.user_id, { days: requestedDays || PREMIUM_DURATION_DAYS, expiresAt, plan: 'Premium', note: cleanNote, actorId, ip, notify: false });
  if (grant.error) return grant;
  const paidAt = req.paid_at || nowS;
  const pay = recordPayment({
    userId: req.user_id, subscriptionId: null, provider: 'manual', providerOrderId: `manual-request-${req.id}`, providerTransactionId: null,
    amountCents: req.amount_cents, feeCents: null, currency: req.currency, status: 'succeeded', type: 'manual',
    description: `Manual payment #${req.id} via ${req.method || 'WhatsApp'} (${grant.renewal ? 'renewal' : 'activation'})`, paymentMethod: req.method || 'manual',
    paidAt, rawJson: JSON.stringify({ requestId: req.id, grantId: grant.grant.id, email: user.email, paidAt, activatedAt: nowS, expiresAt: grant.expiresAt, renewal: grant.renewal }),
  });
  db.prepare(`UPDATE payment_requests SET status = 'premium_activated', activated_at = ?, verified_at = COALESCE(verified_at, ?), payment_received_at = COALESCE(payment_received_at, ?),
    duration_days = ?, premium_expires_at = ?, grant_id = ?, payment_id = ?, subscription_id = NULL, email_snapshot = ?, reviewed_by = ?, reviewed_at = ?, review_note = COALESCE(?, review_note) WHERE id = ?`)
    .run(nowS, nowS, nowS, requestedDays || PREMIUM_DURATION_DAYS, grant.expiresAt, grant.grant.id, pay.payment.id, user.email, actorId, nowS, String(note || '').trim().slice(0, 500) || null, id);
  ensureNotification(req.user_id, 'payment_ok', grant.renewal ? 'BAO CHINESE PREMIUM продлён' : 'BAO CHINESE PREMIUM активна', grant.renewal ? `Оплата подтверждена. Premium продлён до ${String(grant.expiresAt).slice(0, 10)}; новый период начинается после текущей даты окончания.` : `Оплата подтверждена. Premium открыт до ${String(grant.expiresAt).slice(0, 10)} (30 дней).`);
  audit(actorId, 'payment_request.premium_activated', 'payment_request', id, { userId: req.user_id, email: user.email, amountCents: req.amount_cents, currency: req.currency, paymentId: pay.payment.id, grantId: grant.grant.id, expiresAt: grant.expiresAt, days: requestedDays, renewal: grant.renewal, previousExpiresAt: grant.renewal ? undefined : null }, ip);
  return { ok: true, status: 'premium_activated', paymentId: pay.payment.id, grantId: grant.grant.id, expiresAt: grant.expiresAt, renewal: grant.renewal };
}
export function rejectPaymentRequest(id, { note = '', actorId = null, ip = null } = {}) {
  const req = getPaymentRequest(id);
  if (!req) return { error: 'REQUEST_NOT_FOUND' };
  const status = normalizeRequestStatus(req.status);
  if (status === 'premium_activated' || status === 'rejected') return { error: 'ALREADY_REVIEWED' };
  const now = nowIso(); const cleanNote = String(note || '').trim().slice(0, 500) || null;
  db.prepare("UPDATE payment_requests SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?").run(actorId, now, cleanNote, id);
  ensureNotification(req.user_id, 'payment_failed', 'Платёж отклонён', cleanNote ? `Заявка на оплату отклонена. Причина: ${cleanNote}` : 'Заявка на оплату отклонена. Проверьте данные и отправьте новую.');
  audit(actorId, 'payment_request.rejected', 'payment_request', id, { userId: req.user_id, email: req.email_snapshot, amountCents: req.amount_cents, currency: req.currency, note: cleanNote }, ip);
  return { ok: true, status: 'rejected' };
}
// Legacy endpoint compatibility: an admin approval still performs explicit steps; screenshots never activate Premium automatically.
export function adminReviewPaymentRequest(id, { action = 'approve', days = 30, expiresAt = null, note = '', actorId = null, ip = null } = {}) {
  if (action === 'reject') return rejectPaymentRequest(id, { note, actorId, ip });
  if (action !== 'approve') return { error: 'BAD_ACTION' };
  const req = getPaymentRequest(id);
  if (!req) return { error: 'REQUEST_NOT_FOUND' };
  const status = normalizeRequestStatus(req.status);
  if (status === 'premium_activated') return { error: 'ALREADY_REVIEWED' };
  if (status === 'rejected') return { error: 'INVALID_PAYMENT_STATUS' };
  if (status === 'pending') { const r = markPaymentRequestReceived(id, { note, actorId, ip }); if (r.error) return r; }
  if (status === 'pending' || status === 'payment_received') { const r = verifyPaymentRequest(id, { note, actorId, ip }); if (r.error) return r; }
  return activateManualPayment(id, { days, expiresAt, note, actorId, ip });
}

/* ---------- owner: course management ---------- */
export function adminGetLesson(lessonId) {
  const row = getLessonRow(lessonId);
  if (!row) return null;
  const words = db.prepare('SELECT v.* FROM lesson_words lw JOIN vocabulary v ON v.id = lw.vocabulary_id WHERE lw.lesson_id = ? ORDER BY lw.position').all(lessonId)
    .map((w) => ({ id: w.id, hanzi: w.hanzi, pinyin: w.pinyin, ru: w.ru || '', tg: w.tg || '', en: w.en || '', level: w.level }));
  return { ...getLessonInfo(row, null), isCustom: Boolean(row.is_custom), words };
}
export function adminCreateLesson({ curriculum = '3.0', level, titleTg = '', titleRu = '', isPremium = true, isPublished = true, actorId = null, ip = null } = {}) {
  const cur = normalizeCurriculum(curriculum); const lvl = Number(level);
  if (!(lvl >= 1 && lvl <= 6)) return { error: 'INVALID_LEVEL' };
  const maxNo = db.prepare('SELECT COALESCE(MAX(lesson_no),0) AS n FROM lessons WHERE curriculum = ? AND level = ?').get(cur, lvl).n;
  const lessonNo = maxNo + 1; const unitNo = Math.ceil(lessonNo / 10);
  const tg = String(titleTg || '').trim().slice(0, 120) || `HSK ${lvl} · Дарси ${lessonNo}`;
  const ru = String(titleRu || '').trim().slice(0, 120) || `HSK ${lvl} · Урок ${lessonNo}`;
  const info = db.prepare('INSERT INTO lessons (curriculum, level, unit_no, lesson_no, title_tg, title_ru, is_premium, is_published, is_custom, created_at) VALUES (?,?,?,?,?,?,?,?,1,?)').run(cur, lvl, unitNo, lessonNo, tg, ru, isPremium ? 1 : 0, isPublished ? 1 : 0, nowIso());
  const id = Number(info.lastInsertRowid);
  audit(actorId, 'lesson.created', 'lesson', id, { curriculum: cur, level: lvl, lessonNo, isPremium: Boolean(isPremium), isPublished: Boolean(isPublished) }, ip);
  return { lesson: getLessonInfo(getLessonRow(id), null) };
}
export function adminUpdateLesson(lessonId, fields = {}, { actorId = null, ip = null } = {}) {
  const row = getLessonRow(lessonId);
  if (!row) return { error: 'LESSON_NOT_FOUND' };
  const cur = normalizeCurriculum(fields.curriculum ?? row.curriculum);
  const lvl = fields.level !== undefined ? Number(fields.level) : row.level;
  if (!(lvl >= 1 && lvl <= 6)) return { error: 'INVALID_LEVEL' };
  const lessonNo = fields.lessonNo !== undefined ? Number(fields.lessonNo) : row.lesson_no;
  if (!(lessonNo >= 1)) return { error: 'INVALID_LESSON_NO' };
  const unitNo = fields.unitNo !== undefined ? Math.max(1, Math.trunc(Number(fields.unitNo) || 1)) : row.unit_no;
  const titleTg = fields.titleTg !== undefined ? String(fields.titleTg).trim().slice(0, 120) || row.title_tg : row.title_tg;
  const titleRu = fields.titleRu !== undefined ? String(fields.titleRu).trim().slice(0, 120) || row.title_ru : row.title_ru;
  const isPremium = fields.isPremium !== undefined ? (fields.isPremium ? 1 : 0) : row.is_premium;
  const isPublished = fields.isPublished !== undefined ? (fields.isPublished ? 1 : 0) : row.is_published;
  try { db.prepare('UPDATE lessons SET curriculum = ?, level = ?, unit_no = ?, lesson_no = ?, title_tg = ?, title_ru = ?, is_premium = ?, is_published = ?, is_custom = 1 WHERE id = ?').run(cur, lvl, unitNo, lessonNo, titleTg, titleRu, isPremium, isPublished, lessonId); }
  catch { return { error: 'LESSON_NUMBER_TAKEN' }; }
  audit(actorId, 'lesson.updated', 'lesson', lessonId, { curriculum: cur, level: lvl, lessonNo, isPremium: Boolean(isPremium), isPublished: Boolean(isPublished) }, ip);
  return { lesson: getLessonInfo(getLessonRow(lessonId), null) };
}
export function adminDeleteLesson(lessonId, { actorId = null, ip = null } = {}) {
  const row = getLessonRow(lessonId);
  if (!row) return { error: 'LESSON_NOT_FOUND' };
  db.prepare('DELETE FROM lessons WHERE id = ?').run(lessonId);
  audit(actorId, 'lesson.deleted', 'lesson', lessonId, { curriculum: row.curriculum, level: row.level, lessonNo: row.lesson_no, title: row.title_ru }, ip);
  return { ok: true, id: lessonId };
}
export function adminSetLessonWords(lessonId, vocabularyIds, { actorId = null, ip = null } = {}) {
  const row = getLessonRow(lessonId);
  if (!row) return { error: 'LESSON_NOT_FOUND' };
  const ids = [...new Set((Array.isArray(vocabularyIds) ? vocabularyIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
  if (ids.length) {
    const found = db.prepare(`SELECT id FROM vocabulary WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => r.id);
    if (found.length !== ids.length) return { error: 'UNKNOWN_WORD' };
  }
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM lesson_words WHERE lesson_id = ?').run(lessonId);
    const ins = db.prepare('INSERT INTO lesson_words (lesson_id, vocabulary_id, position) VALUES (?,?,?)');
    ids.forEach((vid, i) => ins.run(lessonId, vid, i + 1));
    db.prepare('UPDATE lessons SET is_custom = 1 WHERE id = ?').run(lessonId);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  audit(actorId, 'lesson.words.updated', 'lesson', lessonId, { words: ids.length }, ip);
  return { lesson: getLessonInfo(getLessonRow(lessonId), null), wordCount: ids.length };
}
export function adminCreateVocabulary(fields = {}, { actorId = null, ip = null } = {}) {
  const cur = normalizeCurriculum(fields.curriculum); const lvl = Number(fields.level);
  const hanzi = String(fields.hanzi || '').trim(); const pinyin = String(fields.pinyin || '').trim();
  if (!hanzi || !pinyin) return { error: 'HANZI_PINYIN_REQUIRED' };
  if (!(lvl >= 1 && lvl <= 6)) return { error: 'INVALID_LEVEL' };
  const wordNo = db.prepare('SELECT COALESCE(MAX(word_no),0) AS n FROM vocabulary WHERE curriculum = ? AND level = ?').get(cur, lvl).n + 1;
  const now = nowIso();
  const info = db.prepare(`INSERT INTO vocabulary (curriculum, level, word_no, hanzi, pinyin, pinyin_numbered, ru, tg, en, pos, category, example_zh, example_pinyin, example_ru, example_tg, example_en, audio_url, source, translation_source, verified, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,?,?)`).run(cur, lvl, wordNo, hanzi, pinyin, String(fields.pinyin_numbered || fields.pinyinNumbered || '').trim(), String(fields.ru || '').trim(), String(fields.tg || '').trim(), String(fields.en || '').trim(), String(fields.pos || '').trim(), String(fields.category || '').trim(), String(fields.example_zh || fields.example?.zh || '').trim(), String(fields.example_pinyin || fields.example?.pinyin || '').trim(), String(fields.example_ru || fields.example?.ru || '').trim(), String(fields.example_tg || fields.example?.tg || '').trim(), String(fields.example_en || fields.example?.en || '').trim(), String(fields.audio_url || fields.audioUrl || '').trim(), 'admin created', 'admin created', now, now);
  const id = Number(info.lastInsertRowid);
  ensureLessons(cur, lvl);
  audit(actorId, 'vocabulary.created', 'vocabulary', id, { curriculum: cur, level: lvl, hanzi }, ip);
  return { word: mapVocab(getVocabularyById(id)) };
}
export function adminDeleteVocabulary(id, { actorId = null, ip = null } = {}) {
  const row = getVocabularyById(id);
  if (!row) return { error: 'WORD_NOT_FOUND' };
  db.prepare('DELETE FROM vocabulary WHERE id = ?').run(id);
  ensureLessons(row.curriculum, row.level);
  audit(actorId, 'vocabulary.deleted', 'vocabulary', id, { curriculum: row.curriculum, level: row.level, hanzi: row.hanzi }, ip);
  return { ok: true, id };
}

/* ---------- owner: HSK levels & analytics ---------- */
export function adminLevels({ curriculum = '3.0' } = {}) {
  const cur = normalizeCurriculum(curriculum);
  const levels = [];
  for (let level = 1; level <= 6; level++) {
    const lessons = db.prepare('SELECT * FROM lessons WHERE curriculum = ? AND level = ?').all(cur, level);
    const words = db.prepare('SELECT COUNT(*) AS n FROM vocabulary WHERE curriculum = ? AND level = ?').get(cur, level).n;
    const done = db.prepare("SELECT COUNT(DISTINCT lp.user_id) AS students, COUNT(*) AS records, COALESCE(AVG(lp.best_score),0) AS avg FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id WHERE l.curriculum = ? AND l.level = ? AND lp.completed_at IS NOT NULL").get(cur, level);
    const premium = lessons.filter((l) => l.is_premium).length;
    const published = lessons.filter((l) => l.is_published).length;
    levels.push({
      level, lessons: lessons.length, premium, free: lessons.length - premium, published, hidden: lessons.length - published, words,
      allPremium: lessons.length > 0 && premium === lessons.length, anyPremium: premium > 0, allPublished: lessons.length > 0 && published === lessons.length,
      studentsCompleted: done.students, completions: done.records, avgScore: Math.round(done.avg || 0),
    });
  }
  return {
    curriculum: cur, levels,
    totals: {
      lessons: levels.reduce((s, l) => s + l.lessons, 0), premium: levels.reduce((s, l) => s + l.premium, 0), free: levels.reduce((s, l) => s + l.free, 0),
      published: levels.reduce((s, l) => s + l.published, 0), hidden: levels.reduce((s, l) => s + l.hidden, 0), words: levels.reduce((s, l) => s + l.words, 0),
    },
  };
}
export function adminSetLevelAccess(level, { curriculum = '3.0', isPremium, isPublished } = {}, { actorId = null, ip = null } = {}) {
  const cur = normalizeCurriculum(curriculum); const lvl = Number(level);
  if (!(lvl >= 1 && lvl <= 6)) return { error: 'INVALID_LEVEL' };
  if (isPremium === undefined && isPublished === undefined) return { error: 'BAD_ACTION' };
  const cols = []; const vals = [];
  if (isPremium !== undefined) { cols.push('is_premium = ?'); vals.push(isPremium ? 1 : 0); }
  if (isPublished !== undefined) { cols.push('is_published = ?'); vals.push(isPublished ? 1 : 0); }
  const info = db.prepare(`UPDATE lessons SET ${cols.join(', ')} WHERE curriculum = ? AND level = ?`).run(...vals, cur, lvl);
  const updated = Number(info.changes || 0);
  audit(actorId, 'level.access.updated', 'level', `${cur}:${lvl}`, { level: lvl, curriculum: cur, isPremium, isPublished, updated }, ip);
  return { ok: true, level: lvl, curriculum: cur, updated, ...(isPremium !== undefined ? { isPremium: Boolean(isPremium) } : {}), ...(isPublished !== undefined ? { isPublished: Boolean(isPublished) } : {}) };
}
export function adminAnalytics({ curriculum = '3.0' } = {}) {
  expireDueManualSubscriptions();
  const cur = normalizeCurriculum(curriculum);
  const now = Date.now(); const nowS = new Date(now).toISOString();
  const ago30 = new Date(now - 30 * 86400000).toISOString(); const ago7 = new Date(now - 7 * 86400000).toISOString();
  const totalStudents = db.prepare('SELECT COUNT(*) AS n FROM users WHERE lower(email) <> ?').get(OWNER_EMAIL).n;
  const blocked = db.prepare("SELECT COUNT(*) AS n FROM users WHERE lower(email) <> ? AND status = 'blocked'").get(OWNER_EMAIL).n;
  const new30 = db.prepare('SELECT COUNT(*) AS n FROM users WHERE lower(email) <> ? AND created_at >= ?').get(OWNER_EMAIL, ago30).n;
  const active7 = db.prepare('SELECT COUNT(DISTINCT lp.user_id) AS n FROM lesson_progress lp JOIN users u ON u.id = lp.user_id WHERE lower(u.email) <> ? AND lp.updated_at >= ?').get(OWNER_EMAIL, ago7).n;
  const paidPremium = db.prepare("SELECT COUNT(DISTINCT s.user_id) AS n FROM subscriptions s JOIN users u ON u.id = s.user_id WHERE lower(u.email) <> ? AND s.provider <> 'manual' AND s.status IN ('active','trialing','past_due')").get(OWNER_EMAIL).n;
  const manualPremium = db.prepare("SELECT COUNT(DISTINCT g.user_id) AS n FROM manual_grants g JOIN users u ON u.id = g.user_id WHERE lower(u.email) <> ? AND g.status = 'active' AND g.expires_at > ?").get(OWNER_EMAIL, nowS).n;
  const premiumStudents = db.prepare("SELECT COUNT(*) AS n FROM users u WHERE lower(u.email) <> ? AND (EXISTS (SELECT 1 FROM subscriptions s WHERE s.user_id = u.id AND s.provider <> 'manual' AND s.status IN ('active','trialing','past_due')) OR EXISTS (SELECT 1 FROM manual_grants g WHERE g.user_id = u.id AND g.status = 'active' AND g.expires_at > ?))").get(OWNER_EMAIL, nowS).n;
  const levelData = adminLevels({ curriculum: cur });
  const completed = db.prepare("SELECT COUNT(*) AS records, COUNT(DISTINCT lp.user_id) AS learners, COALESCE(AVG(lp.best_score),0) AS avg FROM lesson_progress lp JOIN users u ON u.id = lp.user_id WHERE lower(u.email) <> ? AND lp.completed_at IS NOT NULL").get(OWNER_EMAIL);
  const topRows = db.prepare(`SELECT l.id, l.curriculum, l.level, l.lesson_no, l.title_ru, l.title_tg, COUNT(*) AS students, COALESCE(AVG(lp.best_score),0) AS avg
    FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id JOIN users u ON u.id = lp.user_id
    WHERE lower(u.email) <> ? AND lp.completed_at IS NOT NULL AND l.curriculum = ? GROUP BY l.id ORDER BY students DESC, l.level, l.lesson_no LIMIT 10`).all(OWNER_EMAIL, cur);
  const revenue30 = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS s, COUNT(*) AS n FROM payments WHERE status IN ('succeeded') AND COALESCE(paid_at, created_at) >= ?").get(ago30);
  const revenueAll = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS s, COUNT(*) AS n FROM payments WHERE status = 'succeeded'").get();
  const daily = (sql, params) => {
    const rows = db.prepare(sql).all(...params);
    const map = new Map(rows.map((r) => [r.day, r.n])); const out = [];
    for (let i = 13; i >= 0; i--) { const d = new Date(now - i * 86400000).toISOString().slice(0, 10); out.push({ date: d, count: map.get(d) || 0 }); }
    return out;
  };
  const startDay = new Date(now - 13 * 86400000).toISOString();
  return {
    curriculum: cur, generatedAt: nowS,
    students: { total: totalStudents, blocked, new30, active7, premium: premiumStudents, paidPremium, manualPremium, free: Math.max(0, totalStudents - premiumStudents), conversionRate: totalStudents ? Math.round((premiumStudents / totalStudents) * 100) : 0 },
    learning: {
      totalLessons: levelData.totals.lessons, publishedLessons: levelData.totals.published, completedRecords: completed.records, activeLearners: completed.learners,
      averageScore: Math.round(completed.avg || 0), byLevel: levelData.levels,
      topLessons: topRows.map((r) => ({ id: r.id, level: r.level, lessonNo: r.lesson_no, title: { ru: r.title_ru, tg: r.title_tg }, students: r.students, avgScore: Math.round(r.avg || 0) })),
    },
    finance: { revenueAllCents: revenueAll.s, paymentsAll: revenueAll.n, revenue30Cents: revenue30.s, payments30: revenue30.n },
    daily: {
      registrations: daily("SELECT substr(created_at,1,10) AS day, COUNT(*) AS n FROM users WHERE lower(email) <> ? AND created_at >= ? GROUP BY day ORDER BY day", [OWNER_EMAIL, startDay]),
      completions: daily("SELECT substr(lp.completed_at,1,10) AS day, COUNT(*) AS n FROM lesson_progress lp JOIN users u ON u.id = lp.user_id WHERE lower(u.email) <> ? AND lp.completed_at IS NOT NULL AND lp.completed_at >= ? GROUP BY day ORDER BY day", [OWNER_EMAIL, startDay]),
    },
  };
}

/* ---------- owner: two-factor authentication (TOTP RFC 6238, no external dependency) ---------- */
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
  let bits = 0; let value = 0; let out = '';
  for (const byte of buf) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]; bits -= 5; } }
  if (bits > 0) out += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
function base32Decode(text) {
  const clean = String(text || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0; let value = 0; const out = [];
  for (const ch of clean) { const idx = BASE32_ALPHABET.indexOf(ch); if (idx < 0) continue; value = (value << 5) | idx; bits += 5; if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; } }
  return Buffer.from(out);
}
function totpForCounter(secret, counter) {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = h[h.length - 1] & 0x0f;
  const bin = ((h[offset] & 0x7f) << 24) | (h[offset + 1] << 16) | (h[offset + 2] << 8) | h[offset + 3];
  return String(bin % 1000000).padStart(6, '0');
}
export function verifyTotp(secret, token, window = 1) {
  const clean = String(token || '').replace(/\s+/g, '');
  if (!secret || !/^\d{6}$/.test(clean)) return false;
  const counter = Math.floor(Date.now() / 30000);
  const given = Buffer.from(clean);
  for (let i = -window; i <= window; i++) {
    const expected = Buffer.from(totpForCounter(secret, counter + i));
    if (expected.length === given.length && crypto.timingSafeEqual(expected, given)) return true;
  }
  return false;
}
function hashBackupCode(code) { return sha256(String(code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')); }
function twoFaCfg() { return { enabled: false, secret: '', pending_secret: '', backup_codes: [], enabled_at: null, ...getSetting('security.owner_2fa') }; }
export function getOwnerTwoFactorState() { const c = twoFaCfg(); return { enabled: Boolean(c.enabled && c.secret), backupCodesLeft: (c.backup_codes || []).length, enabledAt: c.enabled_at || null }; }
export function startOwnerTwoFactorSetup({ actorId = null, ip = null } = {}) {
  const c = twoFaCfg();
  if (c.enabled && c.secret) return { error: 'ALREADY_ENABLED' };
  const secret = base32Encode(crypto.randomBytes(20));
  setSetting('security.owner_2fa', { enabled: false, secret: '', pending_secret: secret, backup_codes: [], enabled_at: null });
  audit(actorId, 'security.2fa_setup_started', 'user', actorId, null, ip);
  const issuer = 'BAO CHINESE'; const label = `${issuer}:${OWNER_EMAIL}`;
  return { secret, otpauthUrl: `otpauth://totp/${encodeURIComponent(label)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30` };
}
export function enableOwnerTwoFactor(code, { actorId = null, ip = null } = {}) {
  const c = twoFaCfg();
  if (c.enabled && c.secret) return { error: 'ALREADY_ENABLED' };
  if (!c.pending_secret) return { error: 'NO_PENDING_SETUP' };
  if (!verifyTotp(c.pending_secret, code)) return { error: 'INVALID_2FA_CODE' };
  const backupCodes = Array.from({ length: 8 }, () => crypto.randomBytes(5).toString('hex').toUpperCase().match(/.{1,5}/g).join('-'));
  setSetting('security.owner_2fa', { enabled: true, secret: c.pending_secret, pending_secret: '', backup_codes: backupCodes.map(hashBackupCode), enabled_at: nowIso() });
  audit(actorId, 'security.2fa_enabled', 'user', actorId, { backupCodes: backupCodes.length }, ip);
  return { ok: true, backupCodes };
}
export function verifyOwnerTwoFactorCode(code, { consumeBackup = true } = {}) {
  const c = twoFaCfg();
  if (!c.enabled || !c.secret) return { ok: false, error: 'NOT_ENABLED' };
  const clean = String(code || '').trim();
  if (/^\d{6}$/.test(clean.replace(/\s+/g, '')) && verifyTotp(c.secret, clean)) return { ok: true, method: 'totp' };
  const hash = hashBackupCode(clean);
  const codes = c.backup_codes || []; const idx = codes.indexOf(hash);
  if (idx >= 0) {
    if (consumeBackup) { codes.splice(idx, 1); c.backup_codes = codes; setSetting('security.owner_2fa', c); }
    return { ok: true, method: 'backup', backupCodesLeft: codes.length };
  }
  return { ok: false, error: 'INVALID_2FA_CODE' };
}
export function disableOwnerTwoFactor({ password, code } = {}, { actorId = null, ip = null } = {}) {
  const c = twoFaCfg();
  if (!c.enabled || !c.secret) return { error: 'NOT_ENABLED' };
  const user = getUserById(actorId);
  if (!user || !verifyPassword(String(password || ''), user.password_hash)) return { error: 'BAD_CURRENT_PASSWORD' };
  const check = verifyOwnerTwoFactorCode(code, { consumeBackup: false });
  if (!check.ok) return { error: 'INVALID_2FA_CODE' };
  setSetting('security.owner_2fa', { enabled: false, secret: '', pending_secret: '', backup_codes: [], enabled_at: null });
  audit(actorId, 'security.2fa_disabled', 'user', actorId, null, ip);
  return { ok: true, enabled: false };
}
export function createLoginChallenge(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 10 * 60000).toISOString();
  db.prepare('DELETE FROM login_challenges WHERE expires_at <= ?').run(nowIso());
  db.prepare('INSERT INTO login_challenges (token_hash, user_id, expires_at, attempts, created_at) VALUES (?,?,?,0,?)').run(sha256(token), userId, expiresAt, nowIso());
  return { token, expiresAt };
}
export function verifyLoginChallenge(token, code) {
  if (!token) return { error: 'CHALLENGE_EXPIRED' };
  const hash = sha256(String(token));
  const row = db.prepare('SELECT * FROM login_challenges WHERE token_hash = ?').get(hash);
  if (!row || row.expires_at <= nowIso()) { if (row) db.prepare('DELETE FROM login_challenges WHERE token_hash = ?').run(hash); return { error: 'CHALLENGE_EXPIRED' }; }
  if (row.attempts >= 5) { db.prepare('DELETE FROM login_challenges WHERE token_hash = ?').run(hash); return { error: 'CHALLENGE_LOCKED' }; }
  const user = getUserById(row.user_id);
  if (!isOwner(user) || !getOwnerTwoFactorState().enabled) { db.prepare('DELETE FROM login_challenges WHERE token_hash = ?').run(hash); return { error: 'CHALLENGE_EXPIRED' }; }
  if (user.status && user.status !== 'active') { db.prepare('DELETE FROM login_challenges WHERE token_hash = ?').run(hash); return { error: 'ACCOUNT_BLOCKED' }; }
  const check = verifyOwnerTwoFactorCode(code);
  if (!check.ok) {
    db.prepare('UPDATE login_challenges SET attempts = attempts + 1 WHERE token_hash = ?').run(hash);
    return { error: 'INVALID_2FA_CODE', attemptsLeft: Math.max(0, 5 - (row.attempts + 1)) };
  }
  db.prepare('DELETE FROM login_challenges WHERE token_hash = ?').run(hash);
  return { ok: true, userId: row.user_id, method: check.method };
}

/* ---------- import ---------- */
export function importVocabularyRows(rows, { curriculum = '3.0', defaultLevel = 1 } = {}) {
  if (!Array.isArray(rows) || !rows.length) { const e = new Error('EMPTY_IMPORT'); e.code = 'EMPTY_IMPORT'; throw e; }
  const cur = normalizeCurriculum(curriculum);
  const now = nowIso();
  const getByNo = db.prepare('SELECT * FROM vocabulary WHERE curriculum = ? AND level = ? AND word_no = ?');
  const getByWord = db.prepare('SELECT * FROM vocabulary WHERE curriculum = ? AND level = ? AND hanzi = ? AND pinyin = ?');
  const nextNo = db.prepare('SELECT COALESCE(MAX(word_no),0) AS n FROM vocabulary WHERE curriculum = ? AND level = ?');
  const ins = db.prepare(`INSERT INTO vocabulary (curriculum, external_id, level, word_no, hanzi, pinyin, pinyin_numbered, tone_pattern, ru, tg, en, pos, pos_en, category, example_zh, example_pinyin, example_ru, example_tg, example_en, audio_url, source, translation_source, verified, created_at, updated_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const upd = db.prepare(`UPDATE vocabulary SET hanzi=?, pinyin=?, pinyin_numbered=?, ru=?, tg=?, en=?, pos=?, category=?, example_zh=?, example_pinyin=?, example_ru=?, example_tg=?, example_en=?, audio_url=?, source=?, translation_source=?, verified=?, updated_at=? WHERE id=?`);
  let imported = 0; const errors = []; const levels = new Set();
  db.exec('BEGIN');
  try {
    rows.forEach((raw, idx) => {
      const r = {}; for (const [k, v] of Object.entries(raw || {})) r[String(k).trim().toLowerCase().replace(/[\s-]+/g, '_')] = v == null ? '' : String(v).trim();
      const level = Number(r.level || defaultLevel);
      const hanzi = r.hanzi || r.chinese || r.word || '';
      const pinyin = r.pinyin || '';
      if (!hanzi || !pinyin || !(level >= 1 && level <= 6)) { errors.push({ row: idx + 2, error: 'hanzi, pinyin and level 1-6 are required' }); return; }
      const no = Number(r.word_no || r.no) || null;
      const existing = no ? getByNo.get(cur, level, no) : getByWord.get(cur, level, hanzi, pinyin);
      const pinyinNum = r.pinyin_numbered || '';
      const fields = [pinyinNum, r.ru || '', r.tg || '', r.en || '', r.pos || '', r.category || r.topic_tags || '', r.example_zh || '', r.example_pinyin || '', r.example_ru || '', r.example_tg || '', r.example_en || '', r.audio_url || ''];
      if (existing) {
        upd.run(hanzi, pinyin, ...fields, r.source || 'admin import', 'admin import', 1, now, existing.id);
      } else {
        const wordNo = no || (nextNo.get(cur, level).n + 1);
        ins.run(cur, r.external_id || r.id || null, level, wordNo, hanzi, pinyin, pinyinNum, '', r.ru || '', r.tg || '', r.en || '', r.pos || '', r.pos_en || '', r.category || r.topic_tags || '', r.example_zh || '', r.example_pinyin || '', r.example_ru || '', r.example_tg || '', r.example_en || '', r.audio_url || '', r.source || 'admin import', 'admin import', 1, now, now);
      }
      levels.add(level); imported += 1;
    });
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  for (const lvl of levels) ensureLessons(cur, lvl);
  return { imported, skipped: errors.length, errors: errors.slice(0, 20), levels: [...levels], curriculum: cur };
}

export function seedVocabulary() {
  const existing = db.prepare("SELECT COUNT(*) AS n FROM vocabulary WHERE curriculum = '3.0'").get().n;
  if (existing > 0) return { seeded: false, existing };
  const ins = db.prepare(`INSERT OR IGNORE INTO vocabulary (curriculum, external_id, level, word_no, hanzi, pinyin, pinyin_numbered, tone_pattern, ru, tg, en, pos, pos_en, category, example_zh, example_pinyin, example_ru, example_tg, example_en, audio_url, source, translation_source, verified, created_at, updated_at)
    VALUES ('3.0',?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`);
  const now = nowIso(); let total = 0;
  db.exec('BEGIN');
  try {
    for (let level = 1; level <= 6; level++) {
      const file = path.join(ROOT, 'seed', `hsk3_level_${level}.seed.json`);
      if (!fs.existsSync(file)) continue;
      const words = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const w of words) {
        ins.run(w.external_id, level, w.word_no, w.hanzi, w.pinyin, w.pinyin_numbered || '', w.tone_pattern || '', w.ru || '', w.tg || '', w.en || '', w.pos || '', w.pos_en || '', w.topic_tags || '', w.example_zh || '', w.example_pinyin || '', w.example_ru || '', w.example_tg || '', w.example_en || '', '', w.source || '', w.translation_source || '', 0, now, now);
        total += 1;
      }
    }
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  for (let level = 1; level <= 6; level++) ensureLessons('3.0', level);
  return { seeded: true, words: total };
}

function applyMigrations() {
  const has = (name) => Boolean(db.prepare('SELECT 1 AS x FROM schema_migrations WHERE name = ?').get(name));
  const apply = (name, fn) => {
    if (has(name)) return;
    db.exec('BEGIN');
    try {
      fn();
      db.prepare('INSERT INTO schema_migrations (name, applied_at) VALUES (?,?)').run(name, nowIso());
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  };
  apply('2026-12-manual-premium-v1', () => {
    // Align HSK 3.0 lessons with the product rule: only HSK 1 lessons 1..15 are free.
    const lessonsUpdated = db.prepare("UPDATE lessons SET is_premium = CASE WHEN level = 1 AND lesson_no BETWEEN 1 AND 15 THEN 0 ELSE 1 END WHERE curriculum = '3.0' AND is_custom = 0").run().changes || 0;
    const requestsUpdated = db.prepare("UPDATE payment_requests SET status = 'premium_activated' WHERE status = 'approved'").run().changes || 0;
    // Existing installations start in paid mode; the owner can still enable free mode explicitly later.
    setSetting('platform.access', { free_mode: false });
    audit(null, 'migration.manual_premium_v1', 'settings', 'manual_premium', { lessonsUpdated, requestsUpdated, freeMode: false });
  });
}

export function initStore() {
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (!db.prepare('SELECT 1 AS x FROM settings WHERE key = ?').get(key)) setSetting(key, DEFAULT_SETTINGS[key]);
  }
  getPlan();
  applyMigrations();
  if (db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0) {
    const email = OWNER_EMAIL;
    const password = process.env.BAO_ADMIN_PASSWORD || crypto.randomBytes(12).toString('base64url');
    const owner = createUser({ email, password, name: 'BAO Owner', role: 'admin' });
    audit(owner.id, 'admin.bootstrap', 'user', owner.id);
    if (!process.env.BAO_ADMIN_PASSWORD) {
      fs.writeFileSync(path.join(STORAGE, 'initial-admin.txt'), `BAO CHINESE owner administrator\nEmail: ${email}\nPassword: ${password}\nChange this password after first login.\n`, { mode: 0o600 });
    }
  }
  // Owner-only rule: qnabibullo@gmail.com is the administrator; every other account is a student.
  const ownerRow = findUserByEmail(OWNER_EMAIL);
  if (ownerRow && ownerRow.role !== 'admin') {
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(ownerRow.id);
    audit(ownerRow.id, 'admin.owner_role_granted', 'user', ownerRow.id);
  }
  db.prepare("UPDATE users SET role = 'student' WHERE lower(email) <> ? AND role <> 'student'").run(OWNER_EMAIL);
  // One-time migration: old owner-granted Premium lived in subscriptions(provider='manual').
  // Move it to manual_grants so payment/subscription jobs can never disable owner-granted access.
  const legacy = db.prepare("SELECT * FROM subscriptions WHERE provider = 'manual' AND status IN ('active','trialing','past_due')").all();
  for (const row of legacy) {
    if (!db.prepare("SELECT 1 AS x FROM manual_grants WHERE user_id = ? AND status IN ('active','paused')").get(row.user_id)) {
      const end = row.current_period_end || new Date(Date.now() + 30 * 86400000).toISOString();
      const starts = row.current_period_start || row.created_at || nowIso();
      const info = db.prepare("INSERT INTO manual_grants (user_id, plan, status, starts_at, expires_at, duration_days, granted_by, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .run(row.user_id, 'Premium', end <= nowIso() ? 'expired' : 'active', starts, end, null, null, 'Migrated owner grant', row.created_at || nowIso(), nowIso());
      audit(null, 'premium.legacy_grant_migrated', 'manual_grant', Number(info.lastInsertRowid), { userId: row.user_id, subscriptionId: row.id, expiresAt: end });
    }
    db.prepare("UPDATE subscriptions SET status = CASE WHEN current_period_end IS NOT NULL AND current_period_end <= ? THEN 'expired' ELSE 'canceled' END, cancel_at_period_end = 0, updated_at = ? WHERE id = ?").run(nowIso(), nowIso(), row.id);
  }
  const seed = seedVocabulary();
  return seed;
}

initStore();
