import nodemailer from 'nodemailer';

/*
 * BAO CHINESE transactional email through Google Gmail SMTP.
 * Credentials come only from server environment variables:
 *   GMAIL_USER          official Bao Chinese Gmail address
 *   GMAIL_APP_PASSWORD  Google App Password (16 characters), never the normal account password
 *
 * GMAIL_SMTP_HOST / GMAIL_SMTP_PORT / GMAIL_SMTP_SECURE are optional overrides for a local
 * test SMTP server. Production uses Gmail's official SMTP service.
 */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
let cachedTransport = null;
let cachedKey = '';

export function mailerConfig() {
  const user = String(process.env.GMAIL_USER || '').trim();
  const password = String(process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  const configured = EMAIL_RE.test(user) && password.length > 0;
  return { user, password, configured, from: configured ? `Bao Chinese <${user}>` : '' };
}

export function mailerConfigured() { return mailerConfig().configured; }

function transportOptions(cfg) {
  const host = String(process.env.GMAIL_SMTP_HOST || '').trim();
  const port = Number(process.env.GMAIL_SMTP_PORT || 0);
  const timeouts = { connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000 };
  if (host && port > 0) {
    return { host, port, secure: process.env.GMAIL_SMTP_SECURE === 'true', auth: { user: cfg.user, pass: cfg.password }, ...timeouts };
  }
  return { service: 'gmail', auth: { user: cfg.user, pass: cfg.password }, ...timeouts };
}

function getTransport(cfg) {
  const key = JSON.stringify(transportOptions(cfg));
  if (!cachedTransport || cachedKey !== key) {
    cachedTransport = nodemailer.createTransport(transportOptions(cfg));
    cachedKey = key;
  }
  return cachedTransport;
}

function safeError(error, cfg) {
  let text = String(error?.code || error?.message || 'SMTP_ERROR');
  if (cfg?.password) text = text.split(cfg.password).join('***');
  return text.slice(0, 180);
}

export async function verifyMailer() {
  const cfg = mailerConfig();
  if (!cfg.configured) return { ok: false, configured: false, error: 'GMAIL_NOT_CONFIGURED' };
  try {
    await getTransport(cfg).verify();
    return { ok: true, configured: true, user: cfg.user };
  } catch (error) {
    return { ok: false, configured: true, user: cfg.user, error: safeError(error, cfg) };
  }
}

export function passwordResetEmail(code, { expiresMinutes = 10 } = {}) {
  const subject = 'Bao Chinese — Password Reset Verification Code';
  const text = `Hello!

We received a request to reset your Bao Chinese account password.

Your verification code is:

${code}

This code expires in ${expiresMinutes} minutes.

If you did not request a password reset, please ignore this email.

Best regards,
Bao Chinese Team`;
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;padding:0;background:#fbf4ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#2b1d1a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your Bao Chinese verification code expires in ${expiresMinutes} minutes.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#fbf4ea;padding:28px 12px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#fffdf9;border-radius:22px;overflow:hidden;border:1px solid #eadbca;box-shadow:0 14px 36px rgba(68,22,18,.08);">
        <tr>
          <td style="background:#6C151E;padding:26px 30px;color:#fff3df;">
            <div style="font-size:13px;letter-spacing:.18em;text-transform:uppercase;color:#ffdca0;font-weight:700;">BAO CHINESE</div>
            <div style="font-size:25px;font-weight:800;margin-top:5px;letter-spacing:.02em;">宝 · Bao Chinese</div>
          </td>
        </tr>
        <tr>
          <td style="padding:30px;">
            <p style="margin:0 0 14px;font-size:16px;line-height:1.6;">Hello!</p>
            <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#5d4a42;">We received a request to reset your Bao Chinese account password.</p>
            <p style="margin:0 0 10px;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#8a6d5c;">Your verification code is:</p>
            <div style="margin:0 0 18px;padding:20px 14px;border-radius:16px;background:#fdf2df;border:1px solid #ecd6ae;text-align:center;">
              <span style="display:inline-block;font-family:'Courier New',Courier,monospace;font-size:38px;line-height:1;letter-spacing:10px;font-weight:800;color:#6C151E;">${code}</span>
            </div>
            <p style="margin:0 0 18px;font-size:15px;line-height:1.65;color:#5d4a42;">This code expires in <strong>${expiresMinutes} minutes</strong>.</p>
            <div style="margin:0 0 22px;padding:13px 15px;border-radius:12px;background:#f6f1ea;font-size:13px;line-height:1.55;color:#6b5a51;">
              If you did not request a password reset, please ignore this email. Do not share this code with anyone.
            </div>
            <p style="margin:0;font-size:15px;line-height:1.65;color:#2b1d1a;">Best regards,<br><strong>Bao Chinese Team</strong></p>
          </td>
        </tr>
        <tr>
          <td style="padding:16px 30px;background:#fbf4ea;border-top:1px solid #eadbca;font-size:12px;color:#8a766b;">
            BAO CHINESE · HSK 1–6 · This is an automated message, please do not reply.
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
  return { subject, text, html };
}

export async function sendPasswordResetCode(email, code, opts = {}) {
  const cfg = mailerConfig();
  if (!cfg.configured) {
    const error = new Error('GMAIL_NOT_CONFIGURED');
    error.code = 'GMAIL_NOT_CONFIGURED';
    throw error;
  }
  const { subject, text, html } = passwordResetEmail(code, opts);
  return getTransport(cfg).sendMail({ from: cfg.from, to: email, subject, text, html });
}

export function mailErrorCode(error) {
  const code = String(error?.code || '');
  if (code === 'EAUTH' || code === 'GMAIL_NOT_CONFIGURED') return code;
  return code && /^[A-Z0-9_]+$/.test(code) ? code : 'SMTP_SEND_FAILED';
}
