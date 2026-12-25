import fs from 'node:fs';
import path from 'node:path';

const lessonsDir = path.resolve('docs', 'lessons');
if (!fs.existsSync(lessonsDir) || !fs.statSync(lessonsDir).isDirectory()) {
  throw new Error('Static lesson directory docs/lessons is missing.');
}

let patched = 0;
for (const name of fs.readdirSync(lessonsDir)) {
  if (!/^hsk[1-6]-\d{2,3}\.html$/.test(name)) continue;
  const file = path.join(lessonsDir, name);
  const html = fs.readFileSync(file, 'utf8');
  const next = html.replace(/Этот урок и ещё (\d+) \1 (урок|урока|уроков)/g, 'Этот урок и ещё $1 $2');
  if (next !== html) {
    fs.writeFileSync(file, next, 'utf8');
    patched += 1;
  }
}
console.log(`Static Premium copy checked; corrected ${patched} lesson pages.`);
