# BAO CHINESE PREMIUM — Manual WhatsApp Membership

## Product

- **Name:** Bao Chinese Premium
- **Price:** `$6.50 USD / 30 days`
- **Public title:** `BAO CHINESE PREMIUM`
- **Tagline:** `Unlock Your Full Chinese Learning Journey!`
- **CTA:** `GET PREMIUM ACCESS`
- **Renewal CTA:** `RENEW PREMIUM — $6.50`
- **WhatsApp number:** `+992908802800` (override with `WHATSAPP_NUMBER`, digits only)
- **Prefilled WhatsApp message:** `Hello! I want to purchase Bao Chinese Premium for $6.50 (30 days). My registered email is: [EMAIL].`

Premium benefits: all 540 Chinese lessons, complete HSK 1–HSK 6, vocabulary learning, Chinese pronunciation, listening exercises, interactive quizzes, learning progress tracking, full access to Premium materials.

No real payment gateway is used. Paddle/Alif checkout is not part of the Premium presentation.

## Access Rules

- Free: HSK 1 lessons 1–15 only. Free accounts also see only vocabulary linked to those lessons.
- Premium: all 540 lessons (HSK 1–6) and full vocabulary while membership is active.
- Every protected request checks entitlement on the server. Frontend state and `localStorage` are never trusted.
- When Premium expires, access returns to the free HSK 1 lessons 1–15. Paid history stays in the database.
- Only the owner (`qnabibullo@gmail.com`) can change Premium. Student accounts get `403`.
- Migration `2026-12-manual-premium-v1` (once, recorded in `schema_migrations`) sets HSK 1 №1–15 free, all other standard lessons Premium, maps legacy `approved` requests to `premium_activated`, and sets `platform.access.free_mode=false`.

## Manual Payment Lifecycle

Admin section: **Payments → MANUAL PAYMENTS**.

Statuses:

1. `Pending` — student uploaded a screenshot or submitted proof. **Does not activate Premium.**
2. `Payment Received` — admin confirmed the money was received (or recorded a WhatsApp payment by email).
3. `Verified` — admin checked the payment details.
4. `Premium Activated` — admin granted or renewed Premium on the server.
5. `Rejected` — payment request rejected; no access granted.

Only the owner actions change state. The server enforces the order `Pending → Payment Received → Verified → Premium Activated`; activation from an earlier status returns `INVALID_PAYMENT_STATUS`.

### Admin API

- `GET /api/admin/payment-requests?status=` — list + counts
- `GET /api/admin/payment-requests/:id/screenshot` — proof image
- `POST /api/admin/payment-requests/:id/received`
- `POST /api/admin/payment-requests/:id/verify`
- `POST /api/admin/payment-requests/:id/activate` — body `{ days?: 30, expiresAt?: null, note?: '' }`
- `POST /api/admin/payment-requests/:id/approve` — legacy chain received → verify → activate
- `POST /api/admin/payment-requests/:id/reject`
- `POST /api/admin/manual-payments` — record a WhatsApp/offline payment: `{ email, method, paidAt, proofNote }`; creates a `Payment Received` request

### Student API

- `GET /api/me` — includes `membership` and `manualPayment` config
- `GET /api/subscription/payment-options` — includes `manualPayment` and `membership`
- `GET /api/payment-requests` — own request history
- `POST /api/payment-requests` — upload screenshot proof. Amount must equal `$6.50`; status starts as `Pending`; no automatic activation.

## Activation, Expiry, Renewal

- Activation saves: student email snapshot, amount `$6.50 USD`, payment date, activation date, 30-day expiry.
- Each completed payment creates a `payments` row with provider `manual`, amount `650` cents USD, and status `succeeded`.
- Each action writes an `audit_logs` entry and a student notification.
- First activation: `starts_at = now`, `expires_at = now + 30 days`.
- Renewal while active: the existing `starts_at` stays; `duration_days` increases by the added days; `expires_at` increases by 30 days from the current future expiry. Existing payment/request history is preserved.
- Expiry is checked on each protected request (not only by a scheduler): expired Premium is inactive, Premium lessons return `402`, and free lessons stay available.

## User Dashboard Block: MY PREMIUM MEMBERSHIP

Shown in Profile and on the Premium page:

- Subscription Status: `FREE` / `PREMIUM ACTIVE` / `PREMIUM EXPIRED`
- Registered Email
- Activation Date
- Expiration Date
- Days Remaining
- Premium Benefits
- Button `RENEW PREMIUM — $6.50` → opens WhatsApp with the prefilled message and registered email

## Public Static Site (`docs/`)

- `premium.html` shows the exact Premium presentation, benefits, price, `GET PREMIUM ACCESS` and `RENEW PREMIUM — $6.50` WhatsApp links, status block, Free vs Premium comparison, and the 10-step manual purchase instructions.
- `premium-success.html` explains that activation is manual and shows `PREMIUM ACTIVE` only after the server reports active Premium.
- `docs/assets/site-config.js` includes the WhatsApp number and Premium config; rebuild with `npm run build:site`.
