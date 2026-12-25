import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const storage = fs.mkdtempSync(path.join(os.tmpdir(), 'bao-security-test-'));
process.env.BAO_STORAGE_DIR = storage;
process.env.BAO_NO_LISTEN = 'true';
process.env.CORS_ORIGINS = 'https://public.example';

const { server } = await import('../server.mjs');
let baseUrl;

before(async () => {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
});

after(async () => {
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  fs.rmSync(storage, { recursive: true, force: true });
});

test('health endpoint responds and emits browser security headers', async () => {
  const response = await fetch(`${baseUrl}/api/health`, {
    headers: { 'x-forwarded-proto': 'https' },
  });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
  assert.match(response.headers.get('content-security-policy') || '', /default-src 'self'/);
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.match(response.headers.get('strict-transport-security') || '', /max-age=31536000/);
});

test('state-changing requests from an untrusted Origin are rejected', async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { Origin: 'https://attacker.example', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'ORIGIN_NOT_ALLOWED');
});

test('cross-site Fetch Metadata requests without Origin are rejected', async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Sec-Fetch-Site': 'cross-site', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(response.status, 403);
  assert.equal((await response.json()).error, 'CROSS_SITE_REQUEST_BLOCKED');
});

test('configured frontend origin passes CORS and reaches authentication', async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { Origin: 'https://public.example', 'Content-Type': 'application/json' },
    body: '{}',
  });
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://public.example');
  assert.equal(response.headers.get('access-control-allow-credentials'), 'true');
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'INVALID_CREDENTIALS');
});

test('configured frontend preflight is accepted', async () => {
  const response = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'OPTIONS',
    headers: {
      Origin: 'https://public.example',
      'Access-Control-Request-Method': 'POST',
      'Access-Control-Request-Headers': 'content-type',
    },
  });
  assert.equal(response.status, 204);
  assert.match(response.headers.get('access-control-allow-methods') || '', /POST/);
});
