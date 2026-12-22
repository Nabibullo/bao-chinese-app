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

/* ---------- schema ---------- */
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'student',
  preferred_lang TEXT NOT NULL DEFAULT 'tg',
  created_at TEXT NOT NULL
);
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
CREATE TABLE IF NOT EXISTS user_stats (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  xp INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  last_active_day TEXT,
  daily_xp INTEGER NOT NULL DEFAULT 0,
  daily_date TEXT
);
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
  amount_cents INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  method TEXT,
  paid_at TEXT,
  note TEXT,
  screenshot_path TEXT,
  screenshot_mime TEXT,
  screenshot_name TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  reviewed_by INTEGER,
  reviewed_at TEXT,
  review_note TEXT,
  payment_id INTEGER,
  subscription_id INTEGER,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payment_requests_user ON payment_requests(user_id, id DESC);
CREATE INDEX IF NOT EXISTS idx_payment_requests_status ON payment_requests(status, id DESC);
`);
// Non-destructive migration: custom lessons created by the owner are not rebuilt by auto-generation.
if (!db.prepare('PRAGMA table_info(lessons)').all().some((c) => c.name === 'is_custom')) {
  db.exec('ALTER TABLE lessons ADD COLUMN is_custom INTEGER NOT NULL DEFAULT 0');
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
  // Development free mode: default ON. Set free_mode to false to restore paid Premium access.
  'platform.access': { free_mode: true },
};
const SECRET_FIELDS = { 'provider.alif': ['password'], 'provider.paddle': ['api_key', 'webhook_secret'] };
const ENCRYPTED_KEYS = new Set(['provider.alif', 'provider.paddle']);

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
  return { id: row.id, email: row.email, name: row.name, role: row.role, preferredLang: row.preferred_lang, createdAt: row.created_at };
}
export function createUser({ email, password, name, role = 'student', preferredLang = 'tg' }) {
  const normalized = String(email).trim().toLowerCase();
  const hash = hashPassword(password);
  const info = db.prepare('INSERT INTO users (email, password_hash, name, role, preferred_lang, created_at) VALUES (?,?,?,?,?,?)')
    .run(normalized, hash, String(name).trim().slice(0, 60) || 'Student', role, preferredLang === 'ru' ? 'ru' : 'tg', nowIso());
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
  return row || null;
}
export function deleteSession(token) {
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha256(token));
}
export function updateUser(userId, fields) {
  const user = getUserById(userId);
  if (!user) return null;
  const name = fields.name != null ? String(fields.name).trim().slice(0, 60) || user.name : user.name;
  const preferredLang = fields.preferredLang === 'ru' ? 'ru' : fields.preferredLang === 'tg' ? 'tg' : user.preferred_lang;
  let passwordHash = user.password_hash;
  if (fields.newPassword) {
    if (!fields.currentPassword || !verifyPassword(fields.currentPassword, user.password_hash)) return { error: 'BAD_CURRENT_PASSWORD' };
    if (String(fields.newPassword).length < 8) return { error: 'WEAK_PASSWORD' };
    passwordHash = hashPassword(String(fields.newPassword));
  }
  db.prepare('UPDATE users SET name = ?, preferred_lang = ?, password_hash = ? WHERE id = ?').run(name, preferredLang, passwordHash, userId);
  return { user: publicUser(getUserById(userId)) };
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
export function getSubscription(userId) {
  const row = getLatestSubscriptionRow(userId);
  if (!row) {
    const plan = getPlan();
    return {
      status: 'free', premiumActive: false,
      plan: { code: plan.code, name: plan.name, priceCents: plan.priceCents, currency: plan.currency, interval: plan.interval, intervalCount: plan.intervalCount },
      nextBillingAt: null, cancelAtPeriodEnd: false, paymentMethod: null,
    };
  }
  return mapSubscription(row);
}
export function hasPremiumAccess(user) {
  if (!user) return false;
  if (isOwner(user)) return true;
  // Free development mode opens every HSK level and learning feature to all students.
  if (isFreeMode()) return true;
  const row = getLatestSubscriptionRow(user.id);
  if (!row || !['active', 'trialing', 'past_due'].includes(row.status)) return false;
  // Owner-granted (manual) Premium ends exactly when the period ends, even before the scheduler tick.
  if (row.provider === 'manual' && row.current_period_end && Date.parse(row.current_period_end) <= Date.now()) {
    db.prepare("UPDATE subscriptions SET status = 'expired', next_billing_at = NULL, next_retry_at = NULL, updated_at = ? WHERE id = ?").run(nowIso(), row.id);
    return false;
  }
  return true;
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
  if (!premium) {
    if (lvl && lvl !== 1) { const err = new Error('PREMIUM_REQUIRED'); err.code = 'PREMIUM_REQUIRED'; throw err; }
  }
  const where = ['curriculum = ?'];
  const params = [cur];
  if (lvl) { where.push('level = ?'); params.push(lvl); }
  else if (!premium) { where.push('level = 1'); }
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
        const free = level === 1 || (level === 2 && no <= 5) || (level >= 3 && no === 1);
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
    const lessonRows = db.prepare(`SELECT l.*, lp.completed_at, lp.best_score FROM lessons l LEFT JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.user_id = ? WHERE l.curriculum = ? AND l.level = ? AND l.is_published = 1 ORDER BY l.lesson_no`).all(user ? user.id : -1, cur, level);
    const wordCount = db.prepare('SELECT COUNT(*) AS n FROM vocabulary WHERE curriculum = ? AND level = ?').get(cur, level).n;
    const done = lessonRows.filter((l) => l.completed_at).length;
    levels.push({
      level, title: `HSK ${level}`, wordCount, lessonCount: lessonRows.length, completedLessons: done,
      premiumOnly: lessonRows.length > 0 && lessonRows.every((l) => l.is_premium), locked: !premium && lessonRows.some((l) => l.is_premium),
      lessons: lessonRows.map((l) => ({
        id: l.id, lessonNo: l.lesson_no, unitNo: l.unit_no, title: { tg: l.title_tg, ru: l.title_ru }, isPremium: Boolean(l.is_premium),
        locked: Boolean(l.is_premium) && !premium, completed: Boolean(l.completed_at), bestScore: l.best_score || 0,
        wordCount: db.prepare('SELECT COUNT(*) AS n FROM lesson_words WHERE lesson_id = ?').get(l.id).n,
        firstWords: db.prepare('SELECT v.hanzi, v.pinyin FROM lesson_words lw JOIN vocabulary v ON v.id = lw.vocabulary_id WHERE lw.lesson_id = ? ORDER BY lw.position LIMIT 3').all(l.id),
      })),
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

export function completeLesson(user, lessonId, answers, lang = 'tg') {
  lessonId = Number(lessonId);
  const lesson = getLessonRow(lessonId);
  if (!lesson) { const e = new Error('LESSON_NOT_FOUND'); e.code = 'LESSON_NOT_FOUND'; throw e; }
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
  const rows = db.prepare("SELECT * FROM subscriptions WHERE provider = 'manual' AND status IN ('active','trialing','past_due') AND current_period_end IS NOT NULL AND current_period_end <= ?").all(now);
  for (const row of rows) {
    db.prepare("UPDATE subscriptions SET status = 'expired', next_billing_at = NULL, next_retry_at = NULL, updated_at = ? WHERE id = ?").run(now, row.id);
    ensureNotification(row.user_id, 'expired', 'Подписка завершена', 'Оплаченный период Premium закончился. Доступ к премиум-урокам закрыт.');
    audit(row.user_id, 'subscription.expired', 'subscription', row.id, { reason: 'period_end', provider: 'manual' }, ip);
  }
  return rows.length;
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
  const latestSubs = db.prepare('SELECT s.* FROM subscriptions s JOIN (SELECT user_id, MAX(id) AS mid FROM subscriptions GROUP BY user_id) m ON m.mid = s.id JOIN users u ON u.id = s.user_id WHERE lower(u.email) <> ?').all(OWNER_EMAIL);
  const premiumStudents = latestSubs.filter((s) => ['active', 'trialing', 'past_due'].includes(s.status)).length;
  const expiredSubscriptions = latestSubs.filter((s) => s.status === 'expired').length;
  const monthStart = new Date(); monthStart.setUTCDate(1); monthStart.setUTCHours(0, 0, 0, 0);
  const monthKey = monthStart.toISOString();
  const monthSucceeded = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE status = 'succeeded' AND COALESCE(paid_at, created_at) >= ?").get(monthKey).s;
  const monthRefunded = db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS s FROM payments WHERE status = 'refunded' AND COALESCE(refunded_at, created_at) >= ?").get(monthKey).s;
  const pendingRequestCount = db.prepare("SELECT COUNT(*) AS n FROM payment_requests WHERE status = 'pending'").get().n;
  const pendingPaymentCount = pending + pendingRequestCount;
  return {
    currency: plan.currency, plan,
    owner: {
      totalStudents, premiumStudents, freeStudents: Math.max(0, totalStudents - premiumStudents), expiredSubscriptions,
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
    currentPeriodEnd: s.current_period_end, nextBillingAt: s.next_billing_at, cancelAtPeriodEnd: Boolean(s.cancel_at_period_end), retryCount: s.retry_count, nextRetryAt: s.next_retry_at,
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
  return rows.map((l) => ({ ...getLessonInfo(l, null), title: { tg: l.title_tg, ru: l.title_ru } }));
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
export function adminStudents({ search = '' } = {}) {
  expireDueManualSubscriptions();
  const q = `%${String(search || '').trim().toLowerCase()}%`;
  const rows = db.prepare('SELECT u.id, u.email, u.name, u.created_at, u.preferred_lang FROM users u WHERE lower(u.email) <> ? AND lower(u.email) LIKE ? ORDER BY u.id DESC LIMIT 300').all(OWNER_EMAIL, q);
  const users = rows.map((u) => {
    const sub = getLatestSubscriptionRow(u.id);
    const premium = Boolean(sub && ['active', 'trialing', 'past_due'].includes(sub.status));
    const stats = getUserStats(u.id);
    const completed = db.prepare('SELECT COUNT(*) AS n FROM lesson_progress WHERE user_id = ? AND completed_at IS NOT NULL').get(u.id).n;
    return {
      id: u.id, email: u.email, name: u.name, preferredLang: u.preferred_lang, createdAt: u.created_at,
      subscriptionStatus: sub ? sub.status : 'free', premium, currentPeriodEnd: sub?.current_period_end || null,
      subscriptionProvider: sub?.provider || null, cancelAtPeriodEnd: Boolean(sub?.cancel_at_period_end),
      xp: stats.xp, streak: stats.streak, completedLessons: completed,
    };
  });
  const total = db.prepare('SELECT COUNT(*) AS n FROM users WHERE lower(email) <> ?').get(OWNER_EMAIL).n;
  return { total, users };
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
  const latestSub = subRows[0];
  const realPremium = isOwner(user) || Boolean(latestSub && ['active', 'trialing', 'past_due'].includes(latestSub.status) && !(latestSub.provider === 'manual' && latestSub.current_period_end && Date.parse(latestSub.current_period_end) <= Date.now()));
  return {
    student: { id: user.id, email: user.email, name: user.name, preferredLang: user.preferred_lang, createdAt: user.created_at, isOwner: isOwner(user) },
    subscription: getSubscription(userId), premium: realPremium, freeMode: isFreeMode(), subscriptionHistory: subRows.map(mapSubscription), stats,
    progress: {
      completedLessons: done.length, attempts: prog.reduce((s, p) => s + (p.attempts || 0), 0),
      averageBestScore: done.length ? Math.round(done.reduce((s, p) => s + (p.best_score || 0), 0) / done.length) : 0,
      recent: prog.map((p) => ({ lessonId: p.lesson_id, curriculum: p.curriculum, level: p.level, lessonNo: p.lesson_no, title: { ru: p.title_ru, tg: p.title_tg }, bestScore: p.best_score, lastScore: p.last_score, attempts: p.attempts, completed: Boolean(p.completed_at), completedAt: p.completed_at, updatedAt: p.updated_at })),
    },
    payments, requests: listPaymentRequestsForUser(userId),
  };
}
export function adminActivatePremium(userId, { days = 30, expiresAt = null, actorId = null, ip = null, notify = true } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const now = new Date();
  let end;
  if (expiresAt) { end = parseExpiresAt(expiresAt); if (!end) return { error: 'INVALID_DATE' }; }
  else { const d = Math.min(3650, Math.max(1, Math.trunc(Number(days) || 30))); end = new Date(now.getTime() + d * 86400000); }
  const plan = getPlan(); const nowS = now.toISOString();
  const latest = getLatestSubscriptionRow(userId);
  let subId;
  if (latest && latest.provider === 'manual') {
    db.prepare("UPDATE subscriptions SET status = 'active', current_period_start = ?, current_period_end = ?, next_billing_at = NULL, cancel_at_period_end = 0, canceled_at = NULL, retry_count = 0, next_retry_at = NULL, last_payment_error = NULL, payment_method_label = ?, updated_at = ? WHERE id = ?").run(nowS, end.toISOString(), 'Owner grant', nowS, latest.id);
    subId = latest.id;
  } else {
    const info = db.prepare("INSERT INTO subscriptions (user_id, plan_id, provider, status, payment_method_label, current_period_start, current_period_end, cancel_at_period_end, created_at, updated_at) VALUES (?,?,?,?,?,?,?,0,?,?)").run(userId, plan.id, 'manual', 'active', 'Owner grant', nowS, end.toISOString(), nowS, nowS);
    subId = Number(info.lastInsertRowid);
  }
  // The owner grant supersedes any other running subscription record.
  db.prepare("UPDATE subscriptions SET status = 'canceled', cancel_at_period_end = 0, next_billing_at = NULL, next_retry_at = NULL, updated_at = ? WHERE user_id = ? AND id <> ? AND status IN ('active','trialing','past_due','pending')").run(nowS, userId, subId);
  if (notify) ensureNotification(userId, 'payment_ok', 'BAO CHINESE PREMIUM активна', `Premium открыт до ${end.toISOString().slice(0, 10)} (решение владельца).`);
  audit(actorId, 'premium.activated_by_owner', 'subscription', subId, { userId, expiresAt: end.toISOString(), days: expiresAt ? null : Math.trunc(Number(days) || 30) }, ip);
  return { subscription: mapSubscription(db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subId)), expiresAt: end.toISOString() };
}
export function adminDeactivatePremium(userId, { actorId = null, ip = null } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const nowS = nowIso();
  const info = db.prepare("UPDATE subscriptions SET status = 'canceled', cancel_at_period_end = 0, next_billing_at = NULL, next_retry_at = NULL, canceled_at = ?, updated_at = ? WHERE user_id = ? AND status IN ('active','trialing','past_due','pending')").run(nowS, nowS, userId);
  const affected = Number(info.changes || 0);
  if (affected) {
    ensureNotification(userId, 'canceled', 'Подписка отменена', 'Доступ к премиум-урокам закрыт решением владельца.');
    audit(actorId, 'premium.deactivated_by_owner', 'user', userId, { affected }, ip);
  }
  return { ok: true, affected };
}
export function adminSetPremiumExpiry(userId, expiresAt, { actorId = null, ip = null } = {}) {
  const user = getUserById(userId);
  if (!user) return { error: 'STUDENT_NOT_FOUND' };
  if (isOwner(user)) return { error: 'OWNER_ACCOUNT' };
  const end = parseExpiresAt(expiresAt);
  if (!end) return { error: 'INVALID_DATE' };
  const row = getLatestSubscriptionRow(userId);
  if (!row || !['active', 'trialing', 'past_due'].includes(row.status)) return { error: 'NO_ACTIVE_SUBSCRIPTION' };
  const expired = end.getTime() <= Date.now();
  db.prepare("UPDATE subscriptions SET current_period_end = ?, status = ?, next_billing_at = NULL, next_retry_at = NULL, updated_at = ? WHERE id = ?").run(end.toISOString(), expired ? 'expired' : row.status, nowIso(), row.id);
  if (expired) ensureNotification(userId, 'expired', 'Подписка завершена', 'Срок Premium изменён владельцем. Доступ к премиум-урокам закрыт.');
  audit(actorId, 'subscription.expiry_set_by_owner', 'subscription', row.id, { userId, expiresAt: end.toISOString(), expired }, ip);
  return { subscription: mapSubscription(db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(row.id)), expired };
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

/* ---------- owner: payment requests (screenshots) ---------- */
function mapPaymentRequest(r) {
  return {
    id: r.id, userId: r.user_id, userEmail: r.user_email || null, userName: r.user_name || null,
    amountCents: r.amount_cents, currency: r.currency, method: r.method || '', paidAt: r.paid_at, note: r.note || '',
    status: r.status, reviewNote: r.review_note || '', reviewedAt: r.reviewed_at, createdAt: r.created_at,
    paymentId: r.payment_id, subscriptionId: r.subscription_id, hasScreenshot: Boolean(r.screenshot_path),
  };
}
export function createPaymentRequest(userId, data = {}, ip = null) {
  const now = nowIso();
  const info = db.prepare('INSERT INTO payment_requests (user_id, amount_cents, currency, method, paid_at, note, screenshot_path, screenshot_mime, screenshot_name, status, created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)')
    .run(userId, data.amountCents, data.currency || 'USD', String(data.method || '').slice(0, 60), data.paidAt || null, String(data.note || '').slice(0, 500), data.screenshotPath || null, data.screenshotMime || null, String(data.screenshotName || '').slice(0, 160) || null, 'pending', now);
  const id = Number(info.lastInsertRowid);
  audit(userId, 'payment_request.created', 'payment_request', id, { amountCents: data.amountCents, currency: data.currency || 'USD', method: data.method || '' }, ip);
  return mapPaymentRequest(db.prepare('SELECT * FROM payment_requests WHERE id = ?').get(id));
}
export function listPaymentRequestsForUser(userId) {
  return db.prepare('SELECT * FROM payment_requests WHERE user_id = ? ORDER BY id DESC LIMIT 30').all(userId).map(mapPaymentRequest);
}
export function getPaymentRequest(id) { return db.prepare('SELECT * FROM payment_requests WHERE id = ?').get(id) || null; }
export function adminPaymentRequests({ status = '', limit = 200 } = {}) {
  const where = []; const params = [];
  if (status) { where.push('r.status = ?'); params.push(status); }
  const rows = db.prepare(`SELECT r.*, u.email AS user_email, u.name AS user_name FROM payment_requests r JOIN users u ON u.id = r.user_id ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.id DESC LIMIT ?`).all(...params, Math.min(500, Number(limit) || 200));
  return rows.map(mapPaymentRequest);
}
export function paymentRequestCounts() {
  const out = { pending: 0, approved: 0, rejected: 0, total: 0 };
  for (const r of db.prepare('SELECT status, COUNT(*) AS n FROM payment_requests GROUP BY status').all()) { if (out[r.status] !== undefined) out[r.status] = r.n; out.total += r.n; }
  return out;
}
export function adminReviewPaymentRequest(id, { action = 'approve', days = 30, expiresAt = null, note = '', actorId = null, ip = null } = {}) {
  const req = getPaymentRequest(id);
  if (!req) return { error: 'REQUEST_NOT_FOUND' };
  if (req.status !== 'pending') return { error: 'ALREADY_REVIEWED' };
  const now = nowIso();
  const cleanNote = String(note || '').trim().slice(0, 500) || null;
  if (action === 'reject') {
    db.prepare("UPDATE payment_requests SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_note = ? WHERE id = ?").run(actorId, now, cleanNote, id);
    ensureNotification(req.user_id, 'payment_failed', 'Платёж отклонён', cleanNote ? `Заявка на оплату отклонена. Причина: ${cleanNote}` : 'Заявка на оплату отклонена. Проверьте данные и отправьте новую.');
    audit(actorId, 'payment_request.rejected', 'payment_request', id, { userId: req.user_id, amountCents: req.amount_cents, note: cleanNote }, ip);
    return { ok: true, status: 'rejected' };
  }
  const grant = adminActivatePremium(req.user_id, { days, expiresAt, actorId, ip, notify: false });
  if (grant.error) return grant;
  const paidAt = req.paid_at || now;
  const pay = recordPayment({
    userId: req.user_id, subscriptionId: grant.subscription.id, provider: 'manual', providerOrderId: `request-${req.id}`, providerTransactionId: null,
    amountCents: req.amount_cents, feeCents: null, currency: req.currency, status: 'succeeded', type: 'manual',
    description: `Payment request #${req.id} approved (${req.method || 'manual'})`, paymentMethod: req.method || 'manual', paidAt, rawJson: JSON.stringify({ requestId: req.id }),
  });
  db.prepare("UPDATE payment_requests SET status = 'approved', reviewed_by = ?, reviewed_at = ?, review_note = ?, payment_id = ?, subscription_id = ? WHERE id = ?").run(actorId, now, cleanNote, pay.payment.id, grant.subscription.id, id);
  ensureNotification(req.user_id, 'payment_ok', 'Оплата подтверждена', `Оплата подтверждена. Premium открыт до ${String(grant.expiresAt).slice(0, 10)}.`);
  audit(actorId, 'payment_request.approved', 'payment_request', id, { userId: req.user_id, amountCents: req.amount_cents, paymentId: pay.payment.id, subscriptionId: grant.subscription.id, expiresAt: grant.expiresAt }, ip);
  return { ok: true, status: 'approved', paymentId: pay.payment.id, subscriptionId: grant.subscription.id, expiresAt: grant.expiresAt };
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

export function initStore() {
  for (const key of Object.keys(DEFAULT_SETTINGS)) {
    if (!db.prepare('SELECT 1 AS x FROM settings WHERE key = ?').get(key)) setSetting(key, DEFAULT_SETTINGS[key]);
  }
  getPlan();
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
  const seed = seedVocabulary();
  return seed;
}

initStore();
