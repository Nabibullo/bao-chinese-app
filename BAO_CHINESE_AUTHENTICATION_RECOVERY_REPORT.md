# BAO CHINESE: authentication recovery report (2026-12-26)

## Why the administrator cannot log in

Production runs commit `699edb5` with **no persistent volume** and **no variables**. The SQLite database lives inside the container, so every deploy starts an empty one. On an empty database the server creates `qnabibullo@gmail.com` with a random password (because `BAO_ADMIN_PASSWORD` is unset) and writes it to `storage/initial-admin.txt` inside that container. The deploy of 2026-12-23 therefore replaced the previous database and administrator password. Registering the same email again answers "already registered".

Basis: the server code, the Railway configuration and deployment history, and five `401` answers from `/api/auth/login` on 2026-12-26. The production database itself was not opened (no shell access to the container from the development machine), so this is not confirmed against its records. Email normalisation (trim, lowercase) and password hashing (scrypt) show no defect.

## Why the two newer commits failed to build

`package.json` had the key `engines` twice. `railway.json` selects Nixpacks, which rejects that (`duplicate field engines`). Reproduced locally; with one key the Nixpacks build succeeds on Node 24.

## Changes

| File | Change |
| --- | --- |
| `server.mjs` | `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`; they replace the three code-based `password-reset/*` routes, which were never deployed. Client IP is no longer taken from the spoofable first `X-Forwarded-For` entry. |
| `server/store.mjs` | Hashed one-time link tokens, one-time owner recovery code. |
| `server/mailer.mjs` | Resend instead of Gmail SMTP (`nodemailer` removed). |
| `bao.js`, `bao.css` | Forgot / reset screens, show-password button, strength meter, loading indicators. |
| `scripts/test-smtp.mjs`, `scripts/owner-recovery.mjs` | Email test for Resend; recovery also cancels reset links. |
| `package.json`, `package-lock.json`, `DEPLOYMENT.md` | Single `engines` key, dependency and documentation updates. |

**Behaviour change to approve:** the previous code blocked email reset for the owner account. It is now allowed, so whoever controls `qnabibullo@gmail.com` can reset the admin password. 2FA, if enabled, is still required.

**Languages:** the interface supports Tajik and Russian only. The email is English with short Russian and Tajik text. Chinese and English interfaces are not included.

## Database migration

Adds one table, `password_reset_tokens`. Reverse with `DROP TABLE password_reset_tokens;`. The newer main code also adds `manual_grants`, `login_challenges`, `password_reset_codes`, `password_reset_requests`, `users.status`, `users.last_login_at`, and moves old manual subscriptions into `manual_grants` on first start. These run on the first deploy, so back up first.

## Tests (throwaway database, fake email server)

23 of 23 passed: user and admin login; same answer for known and unknown email; rate limit; token stored hashed with 30-minute life; invalid, expired, reused and superseded links rejected; weak password rejected; password updated; old sessions ended; admin permissions kept; recovery code refused when unset or wrong and works once; users, roles, progress totals, subscriptions, vocabulary and lessons unchanged. The reset screen was checked at 390 px width.

**Not tested:** real email delivery (no Resend key yet), and anything against production data.

## Railway status

- Live: `699edb5`, at https://bao-chinese-app-production.up.railway.app (HTTPS; `/api/health` answered 200).
- The two newer commits: build failed, not live.
- **Nothing from this work is deployed. No production backup exists yet.**

## Remaining manual actions, in this order

1. **Back up production** with `bao-backup.mjs` and note the printed counts. Do not merge or change service variables before this.
2. Add a Railway volume mounted at `/app/storage` (no extra variable needed; `DEPLOYMENT.md` also describes `/data` with `BAO_STORAGE_DIR=/data`).
3. Restore the backup into the volume if the current data matters (needs the Railway CLI on a computer). Otherwise the app starts with an empty database.
4. Set `OWNER_RECOVERY_CODE` (32+ random characters) on the service.
5. Merge the pull request.
6. Open `/#owner-recovery`, enter the code and a new password, then remove the variable.
7. For email: create a Resend account, verify your own domain, set `RESEND_API_KEY`, `EMAIL_FROM`, `APP_BASE_URL`.

## Other findings, not changed

- `npm audit` reports 4 vulnerabilities (3 high, 1 moderate) in dependencies of `exceljs`.
- `.github/workflows/pages.yml` publishes `docs/` to GitHub Pages; it was not touched.
