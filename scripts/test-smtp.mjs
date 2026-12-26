#!/usr/bin/env node
/*
 * Check the email settings used for password reset links.
 *   npm run email:test                      show whether email is configured
 *   npm run email:test -- --send you@x.com  send a sample message (the link in it does not work)
 */
import { mailerConfig, sendPasswordResetLink } from '../server/mailer.mjs';

const cfg = mailerConfig();
if (!cfg.configured) {
  console.error('Email is not configured. Set RESEND_API_KEY, EMAIL_FROM and APP_BASE_URL (https) on the server.');
  process.exit(2);
}
console.log(`Email configured. Sender: ${cfg.from}. Links point to: ${cfg.baseUrl}`);

const i = process.argv.indexOf('--send');
if (i >= 0) {
  const to = process.argv[i + 1];
  if (!to) { console.error('Give the recipient: --send you@example.com'); process.exit(1); }
  try {
    const info = await sendPasswordResetLink(to, `${cfg.baseUrl}/#reset=sample-link-that-does-not-work`);
    console.log(`Sample email accepted by Resend. Message ID: ${info.id || 'unknown'}`);
  } catch (error) {
    console.error(`Sending failed: ${error.code || error.message}`);
    process.exit(1);
  }
}
