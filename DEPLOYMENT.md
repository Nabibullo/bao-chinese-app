# BAO CHINESE — Deployment Guide (Railway + GitHub Pages / Netlify + Gmail SMTP)

This guide prepares the existing Bao Chinese project for production. It does not deploy anything by itself.

## Architecture

| Part | Where | Notes |
| --- | --- | --- |
| Public static frontend | GitHub Pages (folder `docs/`) or Netlify | Only public pages and free lessons. Premium lesson content is not in `docs/`. |
| Full web app + protected API | Railway (`node server.mjs`) | Login, password recovery, admin panel, Premium checks and lesson content. |
| Database | SQLite on a Railway persistent volume | Mount the volume at `/data`; set `BAO_STORAGE_DIR=/data`. |
| Email | Google Gmail SMTP | `GMAIL_USER` + Google App Password (`GMAIL_APP_PASSWORD`). |

## 1. Google Gmail SMTP setup

1. Use the official Bao Chinese Google account as `GMAIL_USER`.
2. Enable 2-Step Verification on that Google account.
3. Create a Google App Password: Google Account → Security → 2-Step Verification → App passwords.
4. Use the 16-character App Password as `GMAIL_APP_PASSWORD`. Do not use the normal Gmail password.
5. Never put these values in a file committed to GitHub or in frontend code.
6. On the server, verify the connection:

```bash
npm run smtp:test
npm run smtp:test -- --send   # sends a test code message to GMAIL_USER
```

## 2. Railway backend environment variables

Set these in Railway → Service → Variables:

| Variable | Required | Example / notes |
| --- | --- | --- |
| `BAO_PUBLIC_URL` | Yes | Public backend URL, e.g. `https://bao-chinese-production.up.railway.app`. No trailing slash. Used for Paddle return URLs and for docs build links. |
| `BAO_STORAGE_DIR` | Yes | `/data` — mount a Railway volume at `/data` so SQLite and `storage/.app_key` survive restarts and redeploys. |
| `BAO_ENCRYPTION_KEY` | Recommended | 64 hex characters (32 bytes). Encrypts payment provider secrets and owner 2FA settings. Generate with `openssl rand -hex 32`. If unset, a key is generated in `storage/.app_key`; keep the volume persistent so it is not lost. |
| `GMAIL_USER` | Yes | Official Bao Chinese Gmail address. |
| `GMAIL_APP_PASSWORD` | Yes | Google App Password, 16 characters (spaces are removed automatically). |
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

Health check: `GET /api/health` returns `email.configured` (`true` only when `GMAIL_USER` and `GMAIL_APP_PASSWORD` are set).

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

## 4. Password recovery security summary

- 6-digit one-time code, valid for 10 minutes, stored only as a salted scrypt hash.
- New code invalidates old codes and old verified reset tokens; a used code cannot be reused.
- Codes and reset tokens are never stored in `localStorage` or backend logs.
- Persistent request throttle: 60 seconds between requests per email, 5 requests per 15 minutes per email, 20 requests per 15 minutes per IP.
- Verification: 5 wrong attempts invalidate the code; IP rate limit on the verify endpoint.
- Responses for existing, unknown, blocked and owner emails are identical; the owner email never receives a web reset code. Use the server-side owner recovery instead.
- Successful reset changes only `password_hash`, revokes all sessions and all reset codes/tokens; role and Premium access stay unchanged.
- Owner recovery on the server: `npm run owner:recover` (new password) or `npm run owner:recover -- --keep-password`.

## 5. Production HTTPS checks

Behind Railway's HTTPS proxy:

- Session cookies get `Secure` when `x-forwarded-proto: https`.
- Cross-origin docs requests use `SameSite=None; Secure` with credentials only for origins in `CORS_ORIGINS`.
- `BAO_PUBLIC_URL` must be `https://...` so reset links, API calls and Paddle return URLs use HTTPS.
