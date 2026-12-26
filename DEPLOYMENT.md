# BAO CHINESE — Deployment Guide (Railway + GitHub Pages / Netlify + Resend email)

This guide prepares the existing Bao Chinese project for production. It does not deploy anything by itself.

## Architecture

| Part | Where | Notes |
| --- | --- | --- |
| Public static frontend | GitHub Pages (folder `docs/`) or Netlify | Only public pages and free lessons. Premium lesson content is not in `docs/`. |
| Full web app + protected API | Railway (`node server.mjs`) | Login, password recovery, admin panel, Premium checks and lesson content. |
| Database | SQLite on a Railway persistent volume | Mount the volume at `/data`; set `BAO_STORAGE_DIR=/data`. |
| Email | Resend | `RESEND_API_KEY`, `EMAIL_FROM`, `APP_BASE_URL`. |

## 1. Email setup (Resend)

1. Create an account at resend.com.
2. Add your own domain in Resend and create the DNS records it shows. A `*.up.railway.app` address cannot be verified as a sender. For a first test, `onboarding@resend.dev` delivers only to the Resend account's own email address.
3. Create an API key and set `RESEND_API_KEY`, `EMAIL_FROM` and `APP_BASE_URL`. Email stays off until all three are set.
4. Check on the server with `npm run email:test -- --send you@example.com`.

## 2. Railway backend environment variables

Set these in Railway → Service → Variables:

| Variable | Required | Example / notes |
| --- | --- | --- |
| `BAO_PUBLIC_URL` | Yes | Public backend URL, e.g. `https://bao-chinese-production.up.railway.app`. No trailing slash. Used for Paddle return URLs and for docs build links. |
| `BAO_STORAGE_DIR` | Yes | `/data` — mount a Railway volume at `/data` so SQLite and `storage/.app_key` survive restarts and redeploys. |
| `BAO_ENCRYPTION_KEY` | Recommended | 64 hex characters (32 bytes). Encrypts payment provider secrets and owner 2FA settings. Generate with `openssl rand -hex 32`. If unset, a key is generated in `storage/.app_key`; keep the volume persistent so it is not lost. |
| `RESEND_API_KEY` | For email | Secret. |
| `EMAIL_FROM` | For email | Sender on a domain verified in Resend, e.g. `BAO CHINESE <no-reply@your-domain>`. |
| `APP_BASE_URL` | For email | Public https address of this app; reset links point here. |
| `OWNER_RECOVERY_CODE` | Only during owner recovery | Secret, 32+ random characters. Works once. Remove it afterwards. |
| `CORS_ORIGINS` | Yes for GitHub Pages / Netlify | Comma-separated allowed frontend origins, e.g. `https://nabibullo.github.io,https://baochinese.netlify.app`. No trailing slash. Cookies become `SameSite=None; Secure` only for these origins. |
| `WHATSAPP_NUMBER` | Optional | WhatsApp number for manual Bao Chinese Premium purchases, digits only. Default `992908802800`. Also used by `npm run build:site` for the public site. |
| `BAO_PREMIUM_DAYS` | Optional | Premium duration in days for the public static build. Default `30`. The backend uses 30 days. |
| `BAO_SCHEDULER_MINUTES` | Optional | Default `15`. Subscription renewal scheduler interval. |
| `PORT` | Railway sets it | The server binds to `0.0.0.0` and uses `PORT` automatically. |
| `BAO_ADMIN_PASSWORD` | Optional, first start only | Initial owner password when the database has no users. Leave unset in production after the owner exists. |

Do not set Paddle/Alif keys as Railway variables: payment provider settings are configured in the admin panel and stored encrypted in the database. Do not add `BAO_PADDLE_API_BASE` in production.

Manual Premium payments (`$6.50 / 30 days`) work through WhatsApp without Paddle or Alif. The owner checks the payment and grants Premium in Admin → Payments → MANUAL PAYMENTS. The first server start applies migration `2026-12-manual-premium-v1`: only HSK 1 lessons 1–15 are free; HSK 1 lessons 16–30 and HSK 2–6 become Premium; `freeMode` is set to `false`. See `PREMIUM_MEMBERSHIP_SPEC.md`.

### Database on the volume

`storage/bao.db` is ignored by Git and is not uploaded to GitHub. To keep the existing production data:

1. In Railway, add a volume mounted at `/data`.
2. Copy the existing `storage/bao.db` (and `storage/.app_key` if it exists) into that volume at `/data/bao.db` and `/data/.app_key` before the first start, or start with an empty volume and register a new database (owner is bootstrapped from `qnabibullo@gmail.com`).
3. Keep `storage/` backups outside Git. The schema migration runs automatically on start and adds the password-reset tables without deleting existing data.

Health check: `GET /api/health` returns `email.configured` (`true` only when the three email variables are set).

## 3. Build and deploy the static frontend (GitHub Pages)

`docs/` is generated from the database and contains only public pages, free lessons (HSK 1 lessons 1–15) and paywall pages without Premium content.

```bash
BAO_PUBLIC_URL="https://YOUR-RAILWAY-DOMAIN" npm run build:site
```

- `BAO_PUBLIC_URL` becomes `apiBase` in `docs/assets/site-config.js`. It is public, not a secret.
- `WHATSAPP_NUMBER` sets the public WhatsApp number in `docs/assets/site-config.js` (default `992908802800`).
- Commit the regenerated `docs/` folder.
- GitHub → repository → Settings → Pages → Source: **GitHub Actions**.
- GitHub → repository → Settings → Secrets and variables → Actions → Variables: add `BAO_PUBLIC_URL` = `https://YOUR-RAILWAY-DOMAIN`. The workflow template is `deploy/github-pages.yml`; copy it to `.github/workflows/pages.yml` in GitHub (web UI: Actions → New workflow, or a token with `workflow` scope). It injects `BAO_PUBLIC_URL` into `docs/assets/site-config.js` before publishing `docs/` on push to `main`, so login, password recovery, Premium links and `/api/me` checks point to Railway.
- If you use Netlify instead, set the publish directory to `docs` and no build command is needed; rebuild `docs/` locally with `BAO_PUBLIC_URL` or set `apiBase` in `docs/assets/site-config.js` before publishing.
- Rebuild `docs/` again whenever lessons or free-lesson access change. Rebuild (or re-run the Pages workflow) when the backend URL or `WHATSAPP_NUMBER` changes.

## 4. Password recovery

- "Forgot password" emails a link (`APP_BASE_URL/#reset=…`). The token is 32 random bytes, stored only as SHA-256, valid 30 minutes, usable once; a newer link cancels older ones.
- Request limits: 60 seconds between requests per email, 5 per 15 minutes per email, 20 per 15 minutes per IP.
- Known, unknown and blocked emails get the same response.
- A reset changes only `password_hash` and signs the account out everywhere. Role and Premium access stay unchanged.
- The owner account can reset by email too. Owner 2FA, if enabled, is still required at login.
- Owner recovery without email: set `OWNER_RECOVERY_CODE`, open `APP_BASE_URL/#owner-recovery`, enter the code and a new password, then remove the variable.
- Owner recovery on the server (also turns 2FA off): `npm run owner:recover` or `npm run owner:recover -- --keep-password`.
- Rollback of the new table: `DROP TABLE password_reset_tokens;`.

## 5. Production HTTPS checks

Behind Railway's HTTPS proxy:

- Session cookies get `Secure` when `x-forwarded-proto: https`.
- Cross-origin docs requests use `SameSite=None; Secure` with credentials only for origins in `CORS_ORIGINS`.
- `BAO_PUBLIC_URL` must be `https://...` so reset links (`APP_BASE_URL`), API calls and Paddle return URLs use HTTPS.
