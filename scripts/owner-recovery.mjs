#!/usr/bin/env node
/*
 * BAO CHINESE — safe owner access recovery.
 *
 * Use this only on the server (filesystem access to storage/bao.db is required):
 *   npm run owner:recover                 # new random password, unblock, role=admin, 2FA off, sessions revoked
 *   npm run owner:recover -- --keep-password   # keep password; only unblock, role=admin, 2FA off, sessions revoked
 *   npm run owner:recover -- --password "NewStrongPassword123"
 *
 * The owner email is hard-coded here and in server/store.mjs: qnabibullo@gmail.com.
 * The new password is printed once. Change it in Profile after login.
 */
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const OWNER_EMAIL = 'qnabibullo@gmail.com';
const ROOT = path.resolve(import.meta.dirname, '..');
const DB_PATH = process.env.BAO_DB_PATH || path.join(ROOT, 'storage', 'bao.db');
if (!fs.existsSync(DB_PATH)) { console.error(`Database not found: ${DB_PATH}`); process.exit(1); }

const args = process.argv.slice(2);
const keepPassword = args.includes('--keep-password');
const pwIndex = args.indexOf('--password');
const explicitPassword = pwIndex >= 0 ? args[pwIndex + 1] : null;
if (pwIndex >= 0 && (!explicitPassword || explicitPassword.length < 8)) { console.error('Password must be at least 8 characters.'); process.exit(1); }
if (pwIndex < 0 && args.includes('--password')) { console.error('Missing value for --password.'); process.exit(1); }

const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
const now = new Date().toISOString();
const newPassword = keepPassword ? null : (explicitPassword || crypto.randomBytes(15).toString('base64url'));

function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

let owner = db.prepare('SELECT * FROM users WHERE lower(email) = ?').get(OWNER_EMAIL);
if (!owner) {
  if (!newPassword) { console.error('Owner account does not exist yet; run without --keep-password.'); process.exit(1); }
  const info = db.prepare("INSERT INTO users (email, password_hash, name, role, preferred_lang, created_at, status) VALUES (?,?,?,?,?,?,'active')")
    .run(OWNER_EMAIL, hashPassword(newPassword), 'BAO Owner', 'admin', 'ru', now);
  owner = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(info.lastInsertRowid));
  db.prepare('INSERT OR IGNORE INTO user_stats (user_id, xp, streak, daily_xp, daily_date) VALUES (?,0,0,0,?)').run(owner.id, now.slice(0, 10));
} else if (newPassword) {
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), owner.id);
}
db.prepare("UPDATE users SET role = 'admin', status = 'active' WHERE id = ?").run(owner.id);
db.prepare('DELETE FROM sessions WHERE user_id = ?').run(owner.id);
db.prepare('DELETE FROM login_challenges WHERE user_id = ?').run(owner.id);
// Also cancel any pending owner password-reset records from older versions. Cancel pending reset links too.
const hasResetCodes = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'password_reset_codes'").get();
if (hasResetCodes) db.prepare('DELETE FROM password_reset_codes WHERE user_id = ?').run(owner.id);
const hasResetTokens = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'password_reset_tokens'").get();
if (hasResetTokens) db.prepare('DELETE FROM password_reset_tokens WHERE user_id = ?').run(owner.id);
const hasResetRequests = db.prepare("SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = 'password_reset_requests'").get();
if (hasResetRequests) {
  const emailHash = crypto.createHash('sha256').update(`bao-password-reset:${OWNER_EMAIL}`).digest('hex');
  db.prepare('DELETE FROM password_reset_requests WHERE email_hash = ?').run(emailHash);
}
db.prepare("DELETE FROM settings WHERE key = 'security.owner_2fa'").run();
db.prepare('INSERT INTO audit_logs (user_id, action, entity_type, entity_id, meta_json, ip, created_at) VALUES (?,?,?,?,?,?,?)')
  .run(owner.id, 'owner.recovery_cli', 'user', String(owner.id), JSON.stringify({ passwordReset: Boolean(newPassword), twoFactorDisabled: true, sessionsRevoked: true, resetCodesCleared: Boolean(hasResetCodes) }), 'local', now);

console.log('BAO CHINESE owner recovery complete.');
console.log(`Account: ${OWNER_EMAIL}`);
console.log('Role: admin (SUPER ADMIN). Status: active. 2FA: disabled. All sessions: revoked.');
if (newPassword) console.log(`New password (shown once): ${newPassword}`);
else console.log('Password was not changed (--keep-password).');
console.log('Log in and change the password in Profile if it was reset.');
