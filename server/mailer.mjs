/*
 * BAO CHINESE transactional email through Resend (https://resend.com).
 * Email stays off until all three server environment variables are set:
 *   RESEND_API_KEY  Resend API key
 *   EMAIL_FROM      sender on a domain verified in Resend, e.g. "BAO CHINESE <no-reply@example.com>"
 *   APP_BASE_URL    public https address of this app; reset links point here
 * RESEND_API_URL is an optional override for local tests only.
 */
function baseUrlFrom(raw) {
  try {
    const url = new URL(String(raw || '').trim());
    const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
    if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) return '';
    return (url.origin + url.pathname).replace(/\/+$/, '');
  } catch { return ''; }
}

export function mailerConfig() {
  const apiKey = String(process.env.RESEND_API_KEY || '').trim();
  const from = String(process.env.EMAIL_FROM || '').trim();
  const baseUrl = baseUrlFrom(process.env.APP_BASE_URL);
  return { apiKey, from, baseUrl, configured: Boolean(apiKey && from.includes('@') && baseUrl) };
}

export function mailerConfigured() { return mailerConfig().configured; }

export function passwordResetEmail(link, { expiresMinutes = 30 } = {}) {
  const subject = 'Reset Your BAO CHINESE Password';
  const text = `BAO CHINESE

We received a request to reset your password. Open this link to choose a new one:

${link}

The link works once and expires in ${expiresMinutes} minutes.

If you did not request this, ignore this email. Your password has not changed. Do not forward this link to anyone.

Вы запросили смену пароля. Ссылка действует ${expiresMinutes} минут. Если это были не вы, просто проигнорируйте письмо.
Шумо ивази рамзро дархост кардед. Пайванд ${expiresMinutes} дақиқа амал мекунад. Агар ин шумо набошед, номаро нодида гиред.`;
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;padding:24px 12px;background:#fbf4ea;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;color:#2b1d1a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;margin:0 auto;background:#fffdf9;border:1px solid #eadbca;border-radius:22px;overflow:hidden;">
    <tr><td style="background:#6C151E;padding:24px 28px;color:#fff3df;font-size:23px;font-weight:800;">宝 · BAO CHINESE</td></tr>
    <tr><td style="padding:28px;font-size:15px;line-height:1.65;">
      <p style="margin:0 0 18px;">We received a request to reset your BAO CHINESE password.</p>
      <p style="margin:0 0 20px;text-align:center;"><a href="${link}" style="display:inline-block;background:#6C151E;color:#fff6e7;text-decoration:none;font-weight:800;padding:14px 28px;border-radius:14px;">Reset Password</a></p>
      <p style="margin:0 0 18px;">The link works once and <strong>expires in ${expiresMinutes} minutes</strong>.</p>
      <p style="margin:0 0 18px;padding:13px 15px;border-radius:12px;background:#f6f1ea;font-size:13px;">If you did not request this, ignore this email. Your password has not changed. Do not forward this link to anyone.</p>
      <p style="margin:0;font-size:13px;color:#6b5a51;">Вы запросили смену пароля. Если это были не вы, проигнорируйте письмо.<br>Шумо ивази рамзро дархост кардед. Агар ин шумо набошед, номаро нодида гиред.</p>
    </td></tr>
  </table>
</body>
</html>`;
  return { subject, text, html };
}

export async function sendPasswordResetLink(email, link, opts = {}) {
  const cfg = mailerConfig();
  if (!cfg.configured) throw Object.assign(new Error('EMAIL_NOT_CONFIGURED'), { code: 'EMAIL_NOT_CONFIGURED' });
  const { subject, text, html } = passwordResetEmail(link, opts);
  const api = String(process.env.RESEND_API_URL || 'https://api.resend.com').replace(/\/+$/, '');
  const res = await fetch(`${api}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${cfg.apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: cfg.from, to: [email], subject, text, html }),
    signal: AbortSignal.timeout(15000),
  });
  // Only the status code is kept: provider error bodies can echo addresses.
  if (!res.ok) throw Object.assign(new Error('EMAIL_SEND_FAILED'), { code: `RESEND_HTTP_${res.status}` });
  return res.json();
}

export function mailErrorCode(error) {
  const code = String(error?.code || '');
  return /^[A-Z0-9_]+$/.test(code) ? code : 'EMAIL_SEND_FAILED';
}
