import crypto from 'node:crypto';
import {
  getSetting, providerConfigured, getPlan, audit, getLatestSubscriptionRow, upsertProviderSubscription, createPendingSubscription,
  recordPayment, db, ensureNotification, addMonths, getSubscription, publicUser, mapSubscription, isFreeMode,
} from './store.mjs';

const nowIso = () => new Date().toISOString();
const sign = (key, msg) => crypto.createHmac('sha256', key).update(msg).digest('hex');
const safeEqual = (a, b) => {
  const ba = Buffer.from(String(a)); const bb = Buffer.from(String(b));
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
};
const getRawBody = (rawBody) => rawBody == null ? '' : (Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody));

/* ================= Alif Acquiring adapter ================= */
const alif = {
  id: 'alif',
  supportsRecurring: false,
  base(cfg) { return cfg.environment === 'production' ? 'https://web.alif.tj' : 'https://test-web.alif.tj'; },
  prehash(cfg) { return sign(cfg.terminal_id, cfg.password); },
  // Documented: token = HMAC_SHA256(key=prehash, msg=key + order_id + amount + callback_url)
  checkoutToken(cfg, orderId, amount, callbackUrl) { return sign(this.prehash(cfg), `${cfg.terminal_id}${orderId}${amount}${callbackUrl}`); },
  // Documented: /checktxn token = HMAC_SHA256(key=prehash, msg=key + orderId)
  checkToken(cfg, orderId) { return sign(this.prehash(cfg), `${cfg.terminal_id}${orderId}`); },
  // Documented response verification: token = HMAC_SHA256(key=prehash, msg=orderId + status + transactionId)
  verifyCheckResponse(cfg, orderId, status, transactionId, token) {
    return safeEqual(token, sign(this.prehash(cfg), `${orderId}${status}${transactionId}`));
  },
  async checkTransaction(cfg, orderId) {
    const res = await fetch(`${this.base(cfg)}/checktxn`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ orderId, key: cfg.terminal_id, token: this.checkToken(cfg, orderId) }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.code != null && String(data.code) !== '0' && data.status == null) throw new Error(data.message || `Alif /checktxn HTTP ${res.status}`);
    if (!data.orderId || !data.status || !data.transactionId || !data.token) throw new Error('Alif /checktxn: incomplete response');
    if (String(data.orderId) !== String(orderId)) throw new Error('Alif /checktxn: orderId mismatch');
    if (!this.verifyCheckResponse(cfg, data.orderId, data.status, data.transactionId, data.token)) throw new Error('Alif /checktxn: invalid response token');
    return data;
  },
  async cancel(cfg, transactionId, amount, reason = 'subscription canceled') {
    const token = sign(this.prehash(cfg), `${cfg.terminal_id}${transactionId}${amount}`);
    const res = await fetch(`${this.base(cfg)}/cancel/standard`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ key: cfg.terminal_id, transaction_id: transactionId, token, amount, reason }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || (data.code != null && String(data.code) !== '0')) throw new Error(data.message || `Alif cancel HTTP ${res.status}`);
    return data;
  },
};

/* ================= Paddle Billing adapter ================= */
const paddle = {
  id: 'paddle',
  supportsRecurring: true,
  base(cfg) {
    // Optional override is for automated tests with a local mock; production uses the official hosts.
    if (process.env.BAO_PADDLE_API_BASE) return process.env.BAO_PADDLE_API_BASE.replace(/\/$/, '');
    return cfg.environment === 'production' ? 'https://api.paddle.com' : 'https://sandbox-api.paddle.com';
  },
  async api(cfg, apiPath, { method = 'GET', body } = {}) {
    const res = await fetch(`${this.base(cfg)}${apiPath}`, {
      method, signal: AbortSignal.timeout(20000),
      headers: { Authorization: `Bearer ${cfg.api_key}`, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = data?.error?.detail || data?.error?.message || data?.message || `HTTP ${res.status}`;
      const err = new Error(detail); err.status = res.status; err.code = data?.error?.code; throw err;
    }
    return data;
  },
  verifyWebhook(cfg, header, rawBody) {
    const body = getRawBody(rawBody);
    if (!header) return { ok: false, error: 'MISSING_SIGNATURE' };
    if (!cfg.webhook_secret) return { ok: false, error: 'NOT_CONFIGURED' };
    const parts = {};
    for (const part of String(header).split(';')) { const i = part.indexOf('='); if (i > 0) parts[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
    const ts = Number(parts.ts); const h1 = parts.h1;
    if (!ts || !h1) return { ok: false, error: 'BAD_SIGNATURE_HEADER' };
    const nowSec = Math.floor(Date.now() / 1000);
    // Paddle signs `ts:raw_body`; reject stale timestamps against replay (5 minute window).
    if (Math.abs(nowSec - ts) > 300) return { ok: false, error: 'STALE_TIMESTAMP' };
    const expected = sign(cfg.webhook_secret, `${parts.ts}:${body}`);
    const provided = String(h1).split(',').map((v) => v.trim());
    if (!provided.some((v) => safeEqual(v, expected))) return { ok: false, error: 'INVALID_SIGNATURE' };
    let event;
    try { event = JSON.parse(body); } catch { return { ok: false, error: 'BAD_JSON' }; }
    if (!event || !event.event_id || !event.event_type) return { ok: false, error: 'BAD_EVENT' };
    return { ok: true, event };
  },
  // Create a hosted checkout transaction. Card data never touches our server.
  async createCheckout(cfg, user, { method, origin }) {
    const plan = getPlan();
    const publicUrl = process.env.BAO_PUBLIC_URL || (origin && origin.startsWith('https://') ? origin : '');
    const body = {
      items: [{ price_id: cfg.price_id, quantity: 1 }],
      collection_mode: 'automatic',
      currency_code: plan.currency,
      custom_data: { user_id: String(user.id), product: 'bao_chinese_premium', method: String(method) },
    };
    if (publicUrl) body.checkout = { url: `${publicUrl.replace(/\/$/, '')}/?checkout=return` };
    const existing = getLatestSubscriptionRow(user.id);
    if (existing && existing.provider === 'paddle' && existing.provider_customer_id) body.customer_id = existing.provider_customer_id;
    const data = await this.api(cfg, '/transactions', { method: 'POST', body });
    const txn = data.data;
    if (!txn?.id || !txn?.checkout?.url) throw new Error('Paddle did not return a checkout URL');
    return { transactionId: txn.id, url: txn.checkout.url, customerId: txn.customer_id || null };
  },
};

const ADAPTERS = { alif, paddle };
const METHOD_PROVIDERS = {
  visa: ['paddle', 'alif'], mastercard: ['paddle', 'alif'], korti_milli: ['alif'], alipay: ['paddle'], wechat_pay: ['paddle'],
};

/* ================= checkout ================= */
export async function startCheckout(user, { provider, method, consent, origin } = {}) {
  // Development free mode: Paddle and Alif processing are paused; the adapters stay in place for later activation.
  if (isFreeMode()) return { error: 'FREE_MODE', message: 'Payments are paused during the free development period.' };
  const adapter = ADAPTERS[provider];
  if (!adapter) return { error: 'UNKNOWN_PROVIDER' };
  const cfg = getSetting(`provider.${provider}`);
  if (!providerConfigured(provider, cfg)) return { error: 'PROVIDER_NOT_CONFIGURED' };
  if (!METHOD_PROVIDERS[method]?.includes(provider) || !cfg.methods?.[method]) return { error: 'METHOD_NOT_AVAILABLE' };
  if (consent !== true) return { error: 'CONSENT_REQUIRED' };
  if (!adapter.supportsRecurring) {
    return { error: 'RECURRING_NOT_SUPPORTED', message: 'Alif tokenization / recurring API is not confirmed in the public specification. Alif checkout stays disabled until the merchant agreement and API specification are verified.' };
  }
  const plan = getPlan();
  try {
    if (provider === 'paddle') {
      const result = await adapter.createCheckout(cfg, user, { method, origin });
      const subId = createPendingSubscription(user.id, 'paddle', { consent: true, providerCustomerId: result.customerId });
      recordPayment({
        userId: user.id, subscriptionId: subId, provider: 'paddle', providerOrderId: result.transactionId, providerTransactionId: null,
        amountCents: plan.priceCents, currency: plan.currency, status: 'pending', type: 'initial', paymentMethod: method,
        description: 'BAO CHINESE PREMIUM — first payment (awaiting provider confirmation)',
      });
      audit(user.id, 'checkout.created', 'payment', result.transactionId, { provider, method });
      return { ok: true, provider, method, url: result.url, transactionId: result.transactionId };
    }
  } catch (error) {
    audit(user.id, 'checkout.failed', 'payment', null, { provider, method, error: error.message });
    return { error: 'PROVIDER_ERROR', message: error.message };
  }
  return { error: 'UNKNOWN_PROVIDER' };
}

/* ================= Paddle webhook processing ================= */
function eventBegin(provider, event, rawBody) {
  const hash = crypto.createHash('sha256').update(getRawBody(rawBody)).digest('hex');
  const existing = db.prepare('SELECT * FROM payment_events WHERE provider = ? AND event_id = ?').get(provider, event.event_id);
  if (existing && existing.status === 'processed') return { duplicate: true };
  if (existing) db.prepare("UPDATE payment_events SET status = 'received', error = NULL WHERE id = ?").run(existing.id);
  else db.prepare('INSERT INTO payment_events (provider, event_id, event_type, payload_hash, status, received_at) VALUES (?,?,?,?,?,?)').run(provider, event.event_id, event.event_type, hash, 'received', nowIso());
  return { duplicate: false };
}
function eventFinish(provider, eventId, status, error = null) {
  db.prepare('UPDATE payment_events SET status = ?, error = ?, processed_at = ? WHERE provider = ? AND event_id = ?').run(status, error ? String(error).slice(0, 500) : null, status === 'processed' ? nowIso() : null, provider, eventId);
}

function moneyToCents(value) {
  if (value == null) return null;
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  // Paddle Billing money strings are integer amounts in the lowest currency unit ("650" = 650 cents).
  return Math.round(n);
}

function periodFrom(sub) {
  const p = sub.current_billing_period || {};
  return { start: p.starts_at || null, end: p.ends_at || null, next: sub.next_billed_at || p.ends_at || null };
}

function syncPaddleSubscriptionFromData(sub, { userId = null } = {}) {
  const existing = sub.id ? db.prepare("SELECT * FROM subscriptions WHERE provider = 'paddle' AND provider_subscription_id = ? ORDER BY id DESC LIMIT 1").get(sub.id) : null;
  const uid = userId || existing?.user_id || Number(sub.custom_data?.user_id) || null;
  if (!uid) return null;
  const period = periodFrom(sub);
  const statusMap = { active: 'active', trialing: 'trialing', past_due: 'past_due', canceled: 'canceled', paused: 'canceled' };
  const status = statusMap[sub.status] || 'pending';
  const scheduledCancel = sub.scheduled_change?.action === 'cancel';
  const patch = {
    providerSubscriptionId: sub.id, providerCustomerId: sub.customer_id, status,
    current_period_start: period.start, current_period_end: period.end,
    next_billing_at: ['active', 'trialing', 'past_due'].includes(status) ? period.next : null,
    cancel_at_period_end: scheduledCancel && status !== 'canceled' ? 1 : 0,
    payment_method_label: 'Paddle · provider-managed payment method',
  };
  if (status === 'canceled') patch.canceled_at = sub.canceled_at || nowIso();
  if (status === 'active' || status === 'trialing') { patch.retry_count = 0; patch.next_retry_at = null; patch.last_payment_error = null; }
  const row = upsertProviderSubscription(uid, 'paddle', patch);
  if (existing) db.prepare("UPDATE subscriptions SET status = 'canceled', cancel_at_period_end = 0, next_billing_at = NULL, updated_at = ? WHERE user_id = ? AND provider = 'paddle' AND id <> ? AND status IN ('pending','active','trialing','past_due')").run(nowIso(), uid, row.id);
  return row;
}

async function syncPaddleSubscriptionById(cfg, subscriptionId, userId = null) {
  const data = await paddle.api(cfg, `/subscriptions/${encodeURIComponent(subscriptionId)}`);
  return syncPaddleSubscriptionFromData(data.data, { userId });
}

async function handlePaddleEvent(event, rawBody, ip) {
  const cfg = getSetting('provider.paddle');
  if (!providerConfigured('paddle', cfg)) return { ok: false, status: 503, error: 'NOT_CONFIGURED' };
  const begin = eventBegin('paddle', event, rawBody);
  if (begin.duplicate) return { ok: true, duplicate: true };
  const data = event.data || {};
  const type = event.event_type;
  try {
    if (type.startsWith('subscription.')) {
      const existing = db.prepare("SELECT * FROM subscriptions WHERE provider = 'paddle' AND provider_subscription_id = ? ORDER BY id DESC LIMIT 1").get(data.id);
      const uid = existing?.user_id || Number(data.custom_data?.user_id) || null;
      const row = await syncPaddleSubscriptionById(cfg, data.id, uid);
      if (!row) throw new Error('Subscription is not linked to a BAO student');
      audit(row.user_id, `webhook.${type}`, 'subscription', row.id, { eventId: event.event_id, status: row.status }, ip);
      if (row.status === 'past_due') {
        ensureNotification(row.user_id, 'payment_failed', 'Платёж не прошёл', 'Не удалось продлить BAO CHINESE PREMIUM. Обновите способ оплаты в профиле.');
      } else if (row.status === 'active' && existing && existing.status === 'past_due') {
        ensureNotification(row.user_id, 'payment_ok', 'Подписка продлена', 'Оплата получена. BAO CHINESE PREMIUM снова активна.');
      }
    } else if (type === 'transaction.completed' || type === 'transaction.paid' || type === 'transaction.payment_failed') {
      const txnId = data.id;
      if (!txnId) throw new Error('Missing transaction id');
      const txnData = await paddle.api(cfg, `/transactions/${encodeURIComponent(txnId)}`);
      const txn = txnData.data;
      const uid = Number(txn.custom_data?.user_id) || null;
      if (!uid) throw new Error('Transaction is not linked to a BAO student');
      if (!db.prepare('SELECT 1 AS x FROM users WHERE id = ?').get(uid)) throw new Error('Unknown user');
      const cents = moneyToCents(txn.details?.totals?.total ?? txn.details?.totals?.grand_total ?? getPlan().priceCents) ?? getPlan().priceCents;
      const fee = moneyToCents(txn.details?.totals?.fee);
      const isPaid = ['paid', 'completed'].includes(txn.status);
      const subId = txn.subscription_id || null;
      const row = isPaid ? { duplicate: false, payment: null } : null;
      const existingPayment = db.prepare("SELECT * FROM payments WHERE provider = 'paddle' AND provider_order_id = ?").get(txnId);
      const subRow = subId ? db.prepare("SELECT * FROM subscriptions WHERE provider = 'paddle' AND provider_subscription_id = ? ORDER BY id DESC LIMIT 1").get(subId) : null;
      const paymentRes = recordPayment({
        userId: uid, subscriptionId: subRow?.id ?? existingPayment?.subscription_id ?? null, provider: 'paddle',
        providerTransactionId: txn.id, providerOrderId: txn.id, amountCents: cents, feeCents: fee, currency: txn.currency_code || 'USD',
        status: isPaid ? 'succeeded' : 'failed', type: existingPayment?.type || (subRow ? 'renewal' : 'initial'),
        paymentMethod: txn.custom_data?.method || existingPayment?.payment_method || null,
        description: subRow ? 'BAO CHINESE PREMIUM — renewal' : 'BAO CHINESE PREMIUM',
        paidAt: isPaid ? (txn.created_at || nowIso()) : null, rawJson: JSON.stringify({ id: txn.id, status: txn.status }),
        createdAt: existingPayment?.created_at || nowIso(),
      });
      if (isPaid && subId) {
        // Verified payment + provider subscription state: activate on the server only.
        const srow = await syncPaddleSubscriptionById(cfg, subId, uid);
        if (srow && subRow && (['pending', 'past_due'].includes(subRow.status) || (existingPayment && existingPayment.status !== 'succeeded')) && ['active', 'trialing'].includes(srow.status)) {
          ensureNotification(uid, 'payment_ok', 'BAO CHINESE PREMIUM активна', 'Оплата подтверждена. Подписка активна, доступ к HSK 1–6 открыт.');
        }
        audit(uid, 'payment.succeeded', 'payment', paymentRes.payment?.id, { provider: 'paddle', transactionId: txn.id, duplicate: paymentRes.duplicate }, ip);
      } else if (!isPaid) {
        ensureNotification(uid, 'payment_failed', 'Платёж не прошёл', 'Провайдер не подтвердил оплату. Проверьте способ оплаты в профиле.');
        audit(uid, `webhook.${type}`, 'payment', existingPayment?.id ?? null, { provider: 'paddle', transactionId: txn.id, status: txn.status }, ip);
      }
    } else if (type.startsWith('adjustment.')) {
      const adj = data;
      if (adj.action === 'refund' && adj.status === 'approved' && adj.transaction_id) {
        const payment = db.prepare("SELECT * FROM payments WHERE provider = 'paddle' AND provider_order_id = ?").get(adj.transaction_id) || db.prepare("SELECT * FROM payments WHERE provider = 'paddle' AND provider_transaction_id = ?").get(adj.transaction_id);
        if (payment) {
          recordPayment({ provider: 'paddle', providerTransactionId: payment.provider_transaction_id || payment.provider_order_id, userId: payment.user_id, amountCents: payment.amount_cents, currency: payment.currency, status: 'refunded', refundedAt: adj.created_at || nowIso(), rawJson: JSON.stringify({ adjustment_id: adj.id, action: adj.action }) });
          const row = getLatestSubscriptionRow(payment.user_id);
          if (row && row.provider === 'paddle' && row.provider_subscription_id) {
            if (adj.subscription_id) { try { await paddle.api(cfg, `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}/cancel`, { method: 'POST', body: { effective_from: 'immediately' } }); } catch (error) { audit(payment.user_id, 'refund.cancel_failed', 'subscription', row.id, { error: error.message }, ip); } }
            upsertProviderSubscription(payment.user_id, 'paddle', { providerSubscriptionId: row.provider_subscription_id, status: 'refunded', cancel_at_period_end: 0, next_billing_at: null, canceled_at: nowIso() });
          }
          ensureNotification(payment.user_id, 'refunded', 'Возврат оформлен', 'Платёж возвращён. Доступ к BAO CHINESE PREMIUM закрыт.');
          audit(payment.user_id, 'payment.refunded', 'payment', payment.id, { adjustmentId: adj.id }, ip);
        }
      }
    }
    eventFinish('paddle', event.event_id, 'processed');
    return { ok: true };
  } catch (error) {
    eventFinish('paddle', event.event_id, 'failed', error.message);
    audit(null, 'webhook.failed', 'payment_event', event.event_id, { provider: 'paddle', type, error: error.message }, ip);
    return { ok: false, status: 500, error: error.message };
  }
}

export async function verifyAndHandlePaddleWebhook(signatureHeader, rawBody, ip = null) {
  if (isFreeMode()) { audit(null, 'webhook.blocked_free_mode', 'webhook', null, { provider: 'paddle', ip }, ip); return { ok: false, status: 503, error: 'PAYMENTS_DISABLED' }; }
  const cfg = getSetting('provider.paddle');
  if (!cfg.webhook_secret) return { ok: false, status: 503, error: 'WEBHOOK_NOT_CONFIGURED' };
  const verified = paddle.verifyWebhook(cfg, signatureHeader, rawBody);
  if (!verified.ok) {
    audit(null, 'webhook.signature_rejected', 'webhook', null, { provider: 'paddle', reason: verified.error, ip }, ip);
    return { ok: false, status: 401, error: verified.error };
  }
  return handlePaddleEvent(verified.event, rawBody, ip);
}

/* ================= Alif callback processing ================= */
export async function handleAlifCallback(payload, ip = null) {
  if (isFreeMode()) { audit(null, 'webhook.blocked_free_mode', 'webhook', null, { provider: 'alif', ip }, ip); return { ok: false, status: 503, error: 'PAYMENTS_DISABLED' }; }
  const cfg = getSetting('provider.alif');
  if (!providerConfigured('alif', cfg)) return { ok: false, status: 503, error: 'NOT_CONFIGURED' };
  if (!payload || !payload.orderId) return { ok: false, status: 400, error: 'BAD_CALLBACK' };
  if (payload.event && payload.event !== 'payment') return { ok: true, ignored: true };
  const payment = db.prepare("SELECT * FROM payments WHERE provider = 'alif' AND provider_order_id = ?").get(String(payload.orderId));
  if (!payment) return { ok: true, ignored: true };
  const eventId = `${payload.orderId}:${payload.transactionId || 'na'}:${payload.status || 'na'}`;
  const begin = eventBegin('alif', { event_id: eventId, event_type: 'alif.payment_callback' }, JSON.stringify(payload));
  if (begin.duplicate) return { ok: true, duplicate: true };
  try {
    // Alif's ordinary callback signature formula is not documented; verify server-to-server via /checktxn.
    const result = await alif.checkTransaction(cfg, String(payload.orderId));
    if (result.transactionId && payload.transactionId && String(result.transactionId) !== String(payload.transactionId)) throw new Error('transactionId mismatch');
    const expectedCents = payment.amount_cents;
    if (result.amount != null && Math.round(Number(result.amount) * 100) !== expectedCents) throw new Error('Amount mismatch');
    const now = nowIso();
    if (result.status === 'ok') {
      recordPayment({ provider: 'alif', providerOrderId: String(payload.orderId), providerTransactionId: String(result.transactionId), userId: payment.user_id, subscriptionId: payment.subscription_id, amountCents: expectedCents, currency: payment.currency, status: 'succeeded', type: payment.type, description: payment.description, paymentMethod: payment.payment_method, paidAt: now, rawJson: JSON.stringify({ status: result.status, transactionId: result.transactionId }) });
      if (payment.subscription_id) {
        const row = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(payment.subscription_id);
        if (row) {
          const start = new Date(); const end = addMonths(start, 1);
          // No verified Alif recurring API: access is granted for the paid period only and does not auto-renew.
          upsertProviderSubscription(payment.user_id, 'alif', { status: 'active', current_period_start: start.toISOString(), current_period_end: end.toISOString(), next_billing_at: null, cancel_at_period_end: 1, provider_payment_method_id: null, payment_method_label: payment.payment_method ? `Alif · ${payment.payment_method}` : 'Alif' });
        }
      }
      ensureNotification(payment.user_id, 'payment_ok', 'Оплата подтверждена', 'Alif подтвердил платёж. Доступ к BAO CHINESE PREMIUM открыт на оплаченный период.');
      audit(payment.user_id, 'payment.succeeded', 'payment', payment.id, { provider: 'alif', transactionId: result.transactionId }, ip);
    } else if (['failed', 'canceled'].includes(result.status)) {
      recordPayment({ provider: 'alif', providerOrderId: String(payload.orderId), userId: payment.user_id, amountCents: expectedCents, currency: payment.currency, status: 'failed', rawJson: JSON.stringify({ status: result.status, transactionId: result.transactionId }) });
      ensureNotification(payment.user_id, 'payment_failed', 'Платёж не прошёл', 'Alif не подтвердил оплату. Попробуйте снова или выберите другой способ.');
      audit(payment.user_id, 'payment.failed', 'payment', payment.id, { provider: 'alif', transactionId: result.transactionId, status: result.status }, ip);
    }
    eventFinish('alif', eventId, 'processed');
    return { ok: true };
  } catch (error) {
    eventFinish('alif', eventId, 'failed', error.message);
    audit(payment.user_id, 'webhook.failed', 'payment_event', eventId, { provider: 'alif', error: error.message }, ip);
    return { ok: false, status: 500, error: error.message };
  }
}

/* ================= student billing actions ================= */
export async function cancelPremium(user, { immediate = false } = {}) {
  const row = getLatestSubscriptionRow(user.id);
  if (!row || !['active', 'trialing', 'past_due'].includes(row.status)) return { error: 'NO_ACTIVE_SUBSCRIPTION' };
  if (row.cancel_at_period_end) return { ok: true, subscription: mapSubscription(row), alreadyScheduled: true };
  if (row.provider === 'paddle' && row.provider_subscription_id) {
    const cfg = getSetting('provider.paddle');
    if (!providerConfigured('paddle', cfg)) return { error: 'PROVIDER_NOT_CONFIGURED' };
    try {
      await paddle.api(cfg, `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}/cancel`, { method: 'POST', body: { effective_from: immediate ? 'immediately' : 'next_billing_period' } });
      const updated = immediate
        ? upsertProviderSubscription(user.id, 'paddle', { providerSubscriptionId: row.provider_subscription_id, status: 'canceled', cancel_at_period_end: 0, next_billing_at: null, canceled_at: nowIso() })
        : upsertProviderSubscription(user.id, 'paddle', { providerSubscriptionId: row.provider_subscription_id, cancel_at_period_end: 1, canceled_at: nowIso() });
      await syncPaddleSubscriptionById(cfg, row.provider_subscription_id, user.id).catch(() => null);
      const fresh = getLatestSubscriptionRow(user.id);
      ensureNotification(user.id, 'canceled', immediate ? 'Подписка отменена' : 'Подписка отменена', immediate ? 'Доступ к премиум-урокам закрыт.' : 'Премиум остаётся активным до конца оплаченного периода.');
      audit(user.id, 'subscription.canceled', 'subscription', row.id, { provider: 'paddle', immediate });
      return { ok: true, subscription: mapSubscription(fresh || updated) };
    } catch (error) { return { error: 'PROVIDER_ERROR', message: error.message }; }
  }
  // Providers without a verified remote cancellation API (Alif) are canceled locally at period end.
  const updated = cancelLocal(row, { immediate });
  audit(user.id, 'subscription.canceled', 'subscription', row.id, { provider: row.provider, immediate });
  ensureNotification(user.id, 'canceled', 'Подписка отменена', immediate ? 'Доступ к премиум-урокам закрыт.' : 'Премиум остаётся активным до конца оплаченного периода.');
  return { ok: true, subscription: mapSubscription(updated) };
}
function cancelLocal(row, { immediate = false } = {}) {
  return immediate
    ? upsertProviderSubscription(row.user_id, row.provider, { status: 'canceled', cancel_at_period_end: 0, canceled_at: nowIso(), next_billing_at: null })
    : upsertProviderSubscription(row.user_id, row.provider, { cancel_at_period_end: 1, canceled_at: nowIso() });
}

export async function updatePaymentMethod(user) {
  const row = getLatestSubscriptionRow(user.id);
  if (!row || row.provider !== 'paddle' || !row.provider_subscription_id) return { error: 'NOT_SUPPORTED' };
  const cfg = getSetting('provider.paddle');
  if (!providerConfigured('paddle', cfg)) return { error: 'PROVIDER_NOT_CONFIGURED' };
  try {
    const data = await paddle.api(cfg, `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}/update-payment-method-transaction`);
    const url = data.data?.checkout?.url;
    if (!url) return { error: 'NO_CHECKOUT_URL' };
    audit(user.id, 'payment_method.update_requested', 'subscription', row.id);
    return { ok: true, url };
  } catch (error) { return { error: 'PROVIDER_ERROR', message: error.message }; }
}

/* ================= renewal scheduler ================= */
export function getRetryPolicy() {
  const p = getSetting('billing.retry_policy');
  const intervals = Array.isArray(p.intervals_hours) && p.intervals_hours.length ? p.intervals_hours.map(Number).filter((n) => n > 0) : [24, 72, 168];
  return { max_attempts: Math.min(10, Math.max(1, Number(p.max_attempts) || 3)), intervals_hours: intervals };
}

export async function runRenewalScheduler({ ip = null } = {}) {
  const now = new Date(); const nowMs = now.getTime();
  const policy = getRetryPolicy();
  const summary = { expired: 0, pastDue: 0, recovered: 0, reminded: 0, paddleSynced: 0, failed: [] };
  const patch = (id, fields) => { const cols = Object.keys(fields).map((k) => `${k} = ?`); db.prepare(`UPDATE subscriptions SET ${cols.join(', ')}, updated_at = ? WHERE id = ?`).run(...Object.values(fields), nowIso(), id); };
  const rows = db.prepare("SELECT * FROM subscriptions WHERE status IN ('pending','active','trialing','past_due')").all();
  const cfg = getSetting('provider.paddle');
  const freeMode = isFreeMode();
  for (const row of rows) {
    try {
      // 0) Owner-granted (manual) Premium ends when the paid period ends; it never auto-renews.
      if (row.provider === 'manual' && row.current_period_end && Date.parse(row.current_period_end) <= nowMs) {
        patch(row.id, { status: 'expired', next_billing_at: null, next_retry_at: null });
        ensureNotification(row.user_id, 'expired', 'Подписка завершена', 'Оплаченный период Premium закончился. Доступ к премиум-урокам закрыт.');
        audit(row.user_id, 'subscription.expired', 'subscription', row.id, { reason: 'period_end', provider: 'manual' }, ip);
        summary.expired += 1; continue;
      }
      // 1) Cancellation at period end: access ends when the paid period ends.
      if (row.cancel_at_period_end && row.current_period_end && Date.parse(row.current_period_end) <= nowMs && (row.status !== 'past_due' || row.provider !== 'paddle')) {
        patch(row.id, { status: 'expired', next_billing_at: null, next_retry_at: null });
        ensureNotification(row.user_id, 'expired', 'Подписка завершена', 'Оплаченный период закончился. Доступ к премиум-урокам закрыт.');
        audit(row.user_id, 'subscription.expired', 'subscription', row.id, { reason: 'period_end' }, ip);
        summary.expired += 1; continue;
      }
      // 2) Pending checkout abandoned.
      if (row.status === 'pending' && nowMs - Date.parse(row.created_at) > 24 * 3600000) {
        patch(row.id, { status: 'expired', next_billing_at: null, next_retry_at: null });
        audit(row.user_id, 'subscription.expired', 'subscription', row.id, { reason: 'checkout_abandoned' }, ip);
        summary.expired += 1; continue;
      }
      if (row.status === 'pending') continue;
      // 3) Paddle: synchronize from the provider (authoritative renewal state).
      if (row.provider === 'paddle' && row.provider_subscription_id) {
        if (freeMode || !providerConfigured('paddle', cfg)) continue;
        const before = row.status;
        const srow = await syncPaddleSubscriptionById(cfg, row.provider_subscription_id, row.user_id).catch((error) => { summary.failed.push({ id: row.id, error: error.message }); return null; });
        if (!srow) continue;
        summary.paddleSynced += 1;
        if (before === 'past_due' && ['active', 'trialing'].includes(srow.status)) {
          ensureNotification(row.user_id, 'payment_ok', 'Подписка продлена', 'Оплата получена. BAO CHINESE PREMIUM снова активна.');
          audit(row.user_id, 'subscription.recovered', 'subscription', row.id, {}, ip);
          summary.recovered += 1;
        }
        if (srow.status === 'past_due') {
          const attempts = srow.retry_count || 0;
          if (attempts === 0) {
            ensureNotification(row.user_id, 'payment_failed', 'Платёж не прошёл', 'Не удалось продлить BAO CHINESE PREMIUM. Обновите способ оплаты в профиле.');
            audit(row.user_id, 'subscription.past_due', 'subscription', row.id, { provider: 'paddle' }, ip);
            summary.pastDue += 1;
          }
          if (attempts < policy.max_attempts) {
            const hours = policy.intervals_hours[Math.min(attempts, policy.intervals_hours.length - 1)];
            patch(row.id, { retry_count: attempts + 1, next_retry_at: new Date(nowMs + hours * 3600000).toISOString(), last_payment_error: 'Renewal payment not confirmed by Paddle yet' });
          } else if (nowMs >= Date.parse(srow.current_period_end || 0) + 24 * 3600000) {
            // Retry policy exhausted: stop provider retries and expire access.
            try { await paddle.api(cfg, `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}/cancel`, { method: 'POST', body: { effective_from: 'immediately' } }); } catch { /* provider may already be canceled */ }
            patch(row.id, { status: 'expired', next_billing_at: null, next_retry_at: null });
            ensureNotification(row.user_id, 'expired', 'Подписка приостановлена', 'Все попытки продления исчерпаны. Обновите способ оплаты и оформите подписку снова.');
            audit(row.user_id, 'subscription.expired', 'subscription', row.id, { reason: 'retry_exhausted' }, ip);
            summary.expired += 1;
          }
        }
        continue;
      }
      // 4) Alif / providers without recurring API: no silent auto-charge is possible.
      if (row.current_period_end && Date.parse(row.current_period_end) <= nowMs) {
        if (row.status === 'past_due') {
          const attempts = (row.retry_count || 0);
          if (attempts >= policy.max_attempts) {
            patch(row.id, { status: 'expired', next_billing_at: null, next_retry_at: null });
            ensureNotification(row.user_id, 'expired', 'Подписка завершена', 'Продление не подтверждено. Доступ к премиум-урокам закрыт.');
            audit(row.user_id, 'subscription.expired', 'subscription', row.id, { reason: 'renewal_not_confirmed' }, ip);
            summary.expired += 1;
          } else {
            const hours = policy.intervals_hours[Math.min(attempts, policy.intervals_hours.length - 1)];
            patch(row.id, { retry_count: attempts + 1, next_retry_at: new Date(nowMs + hours * 3600000).toISOString() });
            ensureNotification(row.user_id, 'payment_failed', 'Продление не подтверждено', 'Автоматическое продление через этого провайдера требует подтверждения. Обновите способ оплаты в профиле.');
            summary.reminded += 1;
          }
        } else {
          patch(row.id, { status: 'past_due', next_billing_at: null, next_retry_at: new Date(nowMs + policy.intervals_hours[0] * 3600000).toISOString(), last_payment_error: 'Renewal requires provider confirmation' });
          ensureNotification(row.user_id, 'payment_failed', 'Продление не подтверждено', 'Срок подписки истёк. Оплатите продление или обновите способ оплаты в профиле.');
          audit(row.user_id, 'subscription.past_due', 'subscription', row.id, { provider: row.provider }, ip);
          summary.pastDue += 1;
        }
      }
    } catch (error) { summary.failed.push({ id: row.id, error: error.message }); }
  }
  if (summary.expired || summary.pastDue || summary.recovered || summary.reminded || summary.paddleSynced) audit(null, 'scheduler.run', 'subscription', null, summary, ip);
  return summary;
}

let schedulerTimer = null;
export function startScheduler(intervalMinutes = 15) {
  if (schedulerTimer) return;
  const tick = () => runRenewalScheduler().catch((error) => audit(null, 'scheduler.error', 'subscription', null, { error: error.message }));
  schedulerTimer = setInterval(tick, Math.max(1, Number(intervalMinutes) || 15) * 60000);
  schedulerTimer.unref?.();
}

/* ================= owner cancellation ================= */
export async function adminCancelSubscription(subscriptionId, { immediate = false, actorId = null, ip = null } = {}) {
  const row = db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(subscriptionId);
  if (!row) return { error: 'SUBSCRIPTION_NOT_FOUND' };
  const now = nowIso();
  if (row.provider === 'paddle' && row.provider_subscription_id) {
    const cfg = getSetting('provider.paddle');
    if (!isFreeMode() && providerConfigured('paddle', cfg)) {
      try {
        await paddle.api(cfg, `/subscriptions/${encodeURIComponent(row.provider_subscription_id)}/cancel`, { method: 'POST', body: { effective_from: immediate ? 'immediately' : 'next_billing_period' } });
      } catch (error) { return { error: 'PROVIDER_ERROR', message: error.message }; }
    }
  }
  const endFuture = row.current_period_end && Date.parse(row.current_period_end) > Date.now();
  const fields = (immediate || !endFuture)
    ? { status: immediate ? 'canceled' : 'expired', cancel_at_period_end: 0, canceled_at: now, next_billing_at: null, next_retry_at: null }
    : { cancel_at_period_end: 1, canceled_at: now };
  const cols = Object.keys(fields).map((k) => `${k} = ?`);
  db.prepare(`UPDATE subscriptions SET ${cols.join(', ')}, updated_at = ? WHERE id = ?`).run(...Object.values(fields), now, row.id);
  const scheduled = !immediate && endFuture;
  ensureNotification(row.user_id, scheduled ? 'canceled' : 'expired', scheduled ? 'Подписка отменена' : 'Подписка завершена', scheduled
    ? 'Premium остаётся активным до конца оплаченного периода. Автопродления не будет.'
    : 'Доступ к премиум-урокам закрыт.');
  audit(actorId, 'subscription.canceled_by_owner', 'subscription', row.id, { userId: row.user_id, immediate, scheduled }, ip);
  return { ok: true, scheduled, subscription: mapSubscription(db.prepare('SELECT * FROM subscriptions WHERE id = ?').get(row.id)) };
}

/* ================= provider status for admin ================= */
export function providerRuntimeInfo() {
  const out = {};
  for (const id of ['alif', 'paddle']) {
    const cfg = getSetting(`provider.${id}`);
    out[id] = {
      id, enabled: Boolean(cfg.enabled), configured: providerConfigured(id, cfg), environment: cfg.environment,
      supportsRecurring: id === 'paddle',
      note: id === 'alif'
        ? 'Alif /checktxn and callback verification are implemented. Tokenization, recurring charges and payout/settlement API are not in the public docs; recurring Alif checkout stays disabled until Alif confirms them for this merchant.'
        : 'Paddle Billing handles saved payment methods, recurring charges, retries, customer portal and payout reports. Webhooks are verified with Paddle-Signature (HMAC-SHA256 over ts:raw_body).',
    };
  }
  for (const id of Object.keys(out)) out[id].freeModePaused = isFreeMode();
  return out;
}

export { publicUser };
