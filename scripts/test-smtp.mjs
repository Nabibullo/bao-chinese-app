#!/usr/bin/env node
/*
 * Check the Gmail SMTP connection used for password reset emails.
 *   npm run smtp:test            verify login and connection
 *   npm run smtp:test -- --send  also send a test email to GMAIL_USER
 */
import { mailerConfig, verifyMailer, sendPasswordResetCode } from '../server/mailer.mjs';

const cfg = mailerConfig();
if (!cfg.configured) {
  console.error('SMTP is not configured. Set GMAIL_USER and GMAIL_APP_PASSWORD on the server.');
  process.exit(2);
}

const result = await verifyMailer();
if (!result.ok) {
  console.error(`SMTP connection failed: ${result.error}`);
  process.exit(1);
}
console.log(`SMTP connection OK. Account: ${result.user}`);

if (process.argv.includes('--send')) {
  try {
    const info = await sendPasswordResetCode(cfg.user, '000000', { expiresMinutes: 10 });
    console.log(`Test email sent to ${cfg.user}. Message ID: ${info.messageId || 'unknown'}`);
  } catch (error) {
    console.error(`Test email failed: ${error.code || error.message}`);
    process.exit(1);
  }
}
