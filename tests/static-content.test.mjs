import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lessonDir = path.join(root, 'docs', 'lessons');

test('all static lesson pages exist and Premium vocabulary is not published', () => {
  const files = fs.readdirSync(lessonDir).filter((name) => /^hsk[1-6]-\d{2,3}\.html$/.test(name));
  assert.equal(files.length, 540, 'expected all 540 generated lesson pages');

  for (const name of files) {
    const match = name.match(/^hsk([1-6])-(\d{2,3})\.html$/);
    const level = Number(match[1]);
    const lessonNo = Number(match[2]);
    const html = fs.readFileSync(path.join(lessonDir, name), 'utf8');
    const isFree = level === 1 && lessonNo >= 1 && lessonNo <= 15;

    if (isFree) {
      assert.match(html, /class="word-card"/, `${name} should contain free lesson vocabulary`);
      assert.doesNotMatch(html, /class="[^"]*\bpremium-gate\b/, `${name} should not be paywalled`);
    } else {
      assert.match(html, /class="[^"]*\bpremium-gate\b/, `${name} should contain a Premium gate`);
      assert.doesNotMatch(html, /class="word-card"/, `${name} must not publish Premium vocabulary`);
    }
  }
});
