# BAO CHINESE — Security and pre-publication checklist

This document describes the security controls visible in the application code and the deployment steps required before public launch. A code review is not a penetration test and does not prove that the live host is configured correctly.

## Current application controls

- Passwords are stored as scrypt hashes; session tokens are random and only token hashes are persisted.
- Administrative routes are checked on the server and are restricted to the configured owner account.
- Owner two-factor authentication and one-time password-reset codes are implemented.
- Payment provider secrets are encrypted at rest by the application; the encryption key must be backed up separately from the database.
- Premium lesson content is served through the authenticated backend. The static site generator is designed to emit locked placeholders for Premium lessons, not their vocabulary content.
- State-changing HTTP requests with an `Origin` header are accepted only from the API's own origin or an exact origin in `CORS_ORIGINS`. Cross-site Fetch Metadata requests are rejected.
- The server emits Content Security Policy, frame, MIME-sniffing, referrer and permissions headers. HSTS is emitted for requests marked HTTPS by the reverse proxy.
- Rate limiting is in-process and therefore is not shared across multiple server instances. The limiter removes expired keys and caps its map at 20,000 entries, but production multi-instance deployments should use a shared store such as Redis.
- Client IP forwarding is ignored unless `BAO_TRUST_PROXY=true`. Enable it only behind a trusted proxy that overwrites forwarded headers.

## Required production configuration

1. Use HTTPS for the public frontend and API.
2. Attach persistent storage for `BAO_STORAGE_DIR`; keep SQLite database files and `.app_key` out of Git.
3. Back up the database and encryption key securely and separately. Test a restore before launch.
4. Set `CORS_ORIGINS` to the exact HTTPS frontend origin(s), without paths or trailing slashes.
5. Set `BAO_PUBLIC_URL` to the exact HTTPS backend URL in the GitHub Actions repository variable used by the Pages workflow.
6. Set `BAO_TRUST_PROXY=true` only if the hosting proxy is trusted and sanitizes forwarded headers.
7. Configure email delivery and test password reset end-to-end.
8. Keep `freeMode=true` until provider sandbox tests, webhook verification, refunds/cancellations and reconciliation have been completed.
9. Use unique, strong owner credentials and enable owner two-factor authentication.
10. Restrict GitHub Actions permissions to the minimum required and review workflow changes before merging.

## Release verification

- [ ] Repository visibility is Private for the backend repository.
- [ ] Scan every reachable Git ref and commit history for leaked credentials, private keys, database files, backups and user uploads. Rotate any credential that was ever committed, even if later deleted.
- [ ] Confirm that the public `docs/` output contains no Premium vocabulary, answer keys, private user data, database content or internal admin files.
- [ ] Confirm that the live API health endpoint is reachable only as intended and does not expose sensitive configuration.
- [ ] Test registration, login, logout, session expiry, password reset and owner 2FA.
- [ ] Test that a normal student cannot call any admin endpoint.
- [ ] Test that a student without Premium receives a denial for Premium lesson and vocabulary API requests.
- [ ] Test that an untrusted browser origin cannot make state-changing cookie-authenticated requests.
- [ ] Test CORS preflight and credentialed requests from the exact production frontend origin.
- [ ] Test rate limits through the actual hosting proxy and verify that spoofed `X-Forwarded-For` does not bypass them.
- [ ] Test CSP in a real browser and resolve any legitimate blocked resource without broadly weakening the policy.
- [ ] Test Alif and Paddle in sandbox, including duplicate callbacks, invalid signatures, failed payments, cancellation and refund paths.
- [ ] Confirm persistent volume survives redeploy and restart; restore a backup into a staging instance.
- [ ] Verify mobile layout, lesson navigation, audio, language switching and HSK 1–6 lesson access.
- [ ] Review the latest dependency advisories and update vulnerable packages with regression tests.

## Important limitations

- The in-memory rate limiter is suitable only for a single application instance and is reset on restart.
- HSTS is only useful when the public service is consistently HTTPS. Do not enable `includeSubDomains` unless every relevant subdomain supports HTTPS.
- Cross-origin cookies can be blocked by browser third-party-cookie policies. Prefer serving the frontend and API on the same site (for example, sibling subdomains) and verify on supported browsers.
- A static frontend cannot protect content that has already been included in its published files. Inspect generated `docs/` output before every publication.
- Do not place secrets in GitHub repository variables when they are not needed by the frontend build. Use hosting secrets for backend credentials.
- This checklist must be completed against the actual production deployment. The repository alone cannot verify DNS, TLS, hosting variables, persistent volumes, email delivery or payment-provider settings.
