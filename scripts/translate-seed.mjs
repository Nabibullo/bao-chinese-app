import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const SEED = path.join(ROOT, 'seed');

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const header = rows.shift();
  return rows.filter((r) => r.length === header.length).map((r) => Object.fromEntries(header.map((h, i) => [h, r[i]])));
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SEP = ' ||| ';
async function translateBatch(lines, tl) {
  const q = lines.join(SEP);
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=${tl}&dt=t&q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(25000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const text = (data[0] || []).map((x) => x[0] || '').join('');
      const out = text.split('|||').map((s) => s.trim());
      if (out.length === lines.length) return out;
      throw new Error(`line count ${out.length} != ${lines.length}`);
    } catch (error) {
      if (attempt === 3) throw error;
      await sleep(800 * (attempt + 1));
    }
  }
  return lines;
}

async function translateAll(lines, tl, label) {
  const unique = [...new Set(lines.filter(Boolean))];
  const result = new Map();
  let cursor = 0;
  let done = 0;
  const worker = async () => {
    while (cursor < unique.length) {
      const start = cursor;
      cursor += 35;
      const batch = unique.slice(start, start + 35);
      let out;
      try { out = await translateBatch(batch, tl); }
      catch (error) {
        console.error(`  ${label} ${tl}: batch fallback (${error.message})`);
        out = [];
        for (const line of batch) {
          try { out.push((await translateBatch([line], tl))[0] || line); } catch { out.push(line); }
          await sleep(80);
        }
      }
      batch.forEach((line, i) => result.set(line, out[i] ?? line));
      done += batch.length;
      if (done % 200 < 35) console.log(`  ${label} ${tl}: ${done}/${unique.length}`);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return result;
}

async function main() {
  fs.mkdirSync(SEED, { recursive: true });
  for (let level = 1; level <= 6; level++) {
    const outFile = path.join(SEED, `hsk3_level_${level}.seed.json`);
    if (fs.existsSync(outFile)) { console.log(`level ${level}: already exists`); continue; }
    console.log(`level ${level}: reading`);
    const rows = parseCsv(fs.readFileSync(path.join(SEED, `hsk3_level_${level}.csv`), 'utf8'));
    console.log(`level ${level}: ${rows.length} rows; translating`);
    const enDefs = rows.map((r) => r.en || '');
    const enExamples = rows.map((r) => r.example_en || '');
    const [ruDefs, ruEx, tgDefs, tgEx] = await Promise.all([
      translateAll(enDefs, 'ru', `L${level} def`),
      translateAll(enExamples, 'ru', `L${level} ex`),
      translateAll(enDefs, 'tg', `L${level} def`),
      translateAll(enExamples, 'tg', `L${level} ex`),
    ]);
    const words = rows.map((r, i) => ({
      external_id: r.id, word_no: Number(r.no), hanzi: r.hanzi, pinyin: r.pinyin, pinyin_numbered: r.pinyin_numbered,
      level, pos: r.pos || '', pos_en: r.pos_en || '', en: r.en || '',
      ru: ruDefs.get(enDefs[i]) || '', tg: tgDefs.get(enDefs[i]) || '',
      example_zh: r.example_zh || '', example_pinyin: r.example_pinyin || '', example_en: r.example_en || '',
      example_ru: ruEx.get(enExamples[i]) || '', example_tg: tgEx.get(enExamples[i]) || '',
      topic_tags: r.topic_tags || '', tone_pattern: r.tone_pattern || '',
      source: 'hsk3-vocabulary by Yujay (hanzidrill.com/open-data), CC BY 4.0; syllabus CLEC 2025',
      translation_source: 'machine-assisted (Google Translate, EN -> RU/TG), not verified by a human editor',
      verified: 0,
    }));
    fs.writeFileSync(outFile, JSON.stringify(words));
    console.log(`level ${level}: wrote ${words.length} words`);
  }
}
main().catch((error) => { console.error(error); process.exit(1); });
