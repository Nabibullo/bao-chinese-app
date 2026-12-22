import ExcelJS from 'exceljs';

export function parseCSV(text) {
  const input = String(text || '').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (inQuotes) {
      if (ch === '"') {
        if (input[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',' || ch === ';' || ch === '\t') { row.push(field); field = ''; }
    else if (ch === '\n') { row.push(field); field = ''; if (row.some((c) => c.trim() !== '')) rows.push(row); row = []; }
    else if (ch !== '\r') field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim() !== '')) rows.push(row);
  return rows;
}

function cellText(value) {
  if (value == null) return '';
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) return value.richText.map((r) => r.text || '').join('');
    if (value.text != null) return String(value.text);
    if (value.result != null) return String(value.result);
    if (value.hyperlink != null) return String(value.hyperlink);
    return '';
  }
  return String(value);
}

function normalizeRow(row) {
  const headers = (row[0] || []).map((h) => String(h).trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const out = [];
  for (let i = 1; i < row.length; i++) {
    const obj = {};
    let hasData = false;
    headers.forEach((h, j) => {
      if (!h) return;
      const v = row[i][j] == null ? '' : String(row[i][j]).trim();
      if (v) hasData = true;
      obj[h] = v;
    });
    if (hasData) out.push(obj);
  }
  return out;
}

export async function readTable(buffer, filename = '') {
  const lower = String(filename).toLowerCase();
  const isCsv = lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt');
  if (isCsv) {
    const rows = parseCSV(buffer.toString('utf8'));
    return { rows: normalizeRow(rows), columns: (rows[0] || []).map((h) => String(h).trim()) };
  }
  if (!lower.endsWith('.xlsx') && !lower.endsWith('.xls')) throw new Error('UNSUPPORTED_FILE: use .xlsx, .csv or .tsv');
  const workbook = new ExcelJS.Workbook();
  try { await workbook.xlsx.load(buffer); } catch { throw new Error('INVALID_XLSX'); }
  const sheet = workbook.worksheets[0];
  if (!sheet) throw new Error('EMPTY_WORKBOOK');
  const rows = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const values = Array.isArray(row.values) ? row.values.slice(1).map(cellText) : [];
    rows.push(values);
  });
  return { rows: normalizeRow(rows), columns: (rows[0] || []).map((h) => String(h).trim()) };
}

export function centsFromDecimal(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Math.round(value * 100);
  const cleaned = String(value).replace(/[^0-9.,-]/g, '').replace(/,/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
export function decimalFromCents(cents) {
  if (cents == null) return '';
  return (Number(cents) / 100).toFixed(2);
}
export function toCSV(headers, rows) {
  const esc = (v) => { const s = v == null ? '' : String(v); return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return '\uFEFF' + [headers.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\r\n') + '\r\n';
}

const ALIASES = {
  hanzi: 'hanzi', chinese: 'hanzi', word: 'hanzi', character: 'hanzi', '汉字': 'hanzi', '中文': 'hanzi', '单词': 'hanzi',
  pinyin: 'pinyin', '拼音': 'pinyin', pinyin_numbered: 'pinyin_numbered', numbered_pinyin: 'pinyin_numbered',
  ru: 'ru', russian: 'ru', 'русский': 'ru', '俄语': 'ru', translation_ru: 'ru',
  tg: 'tg', tajik: 'tg', 'тоҷикӣ': 'tg', 'таджикский': 'tg', translation_tg: 'tg',
  en: 'en', english: 'en', '英语': 'en', translation_en: 'en', definition: 'en',
  pos: 'pos', part_of_speech: 'pos', '词性': 'pos', pos_en: 'pos_en',
  category: 'category', topic: 'category', topic_tags: 'category', '分类': 'category', tags: 'category',
  level: 'level', hsk_level: 'level', hsk: 'level', '级别': 'level',
  word_no: 'word_no', no: 'word_no', number: 'word_no', order: 'word_no', '序号': 'word_no',
  example_zh: 'example_zh', example: 'example_zh', example_sentence: 'example_zh', sentence: 'example_zh', '例句': 'example_zh',
  example_pinyin: 'example_pinyin', sentence_pinyin: 'example_pinyin', example_sentence_pinyin: 'example_pinyin', '例句拼音': 'example_pinyin',
  example_ru: 'example_ru', example_russian: 'example_ru', example_translation_ru: 'example_ru', sentence_ru: 'example_ru',
  example_tg: 'example_tg', example_tajik: 'example_tg', example_translation_tg: 'example_tg', sentence_tg: 'example_tg',
  example_en: 'example_en', example_english: 'example_en', example_translation_en: 'example_en', sentence_en: 'example_en',
  audio: 'audio_url', audio_url: 'audio_url', '音频': 'audio_url',
  source: 'source', external_id: 'external_id', id: 'external_id', tone_pattern: 'tone_pattern',
};
export function canonicalVocabRows(rows) {
  return rows.map((raw) => {
    const out = {};
    for (const [k, v] of Object.entries(raw || {})) {
      const key = String(k).trim().toLowerCase().replace(/[\s-]+/g, '_');
      const canon = ALIASES[key];
      if (canon) out[canon] = v == null ? '' : String(v).trim();
    }
    return out;
  });
}

const PAYOUT_ALIASES = {
  provider: 'provider', payout_id: 'provider_payout_id', provider_payout_id: 'provider_payout_id', id: 'provider_payout_id',
  gross: 'gross', gross_amount: 'gross', gross_revenue: 'gross',
  fee: 'fee', fees: 'fee', provider_fee: 'fee', provider_fees: 'fee',
  net: 'net', net_amount: 'net', net_payout: 'net',
  currency: 'currency',
  status: 'status', payout_status: 'status',
  settlement_date: 'settlement_date', settlement: 'settlement_date', paid_at: 'settlement_date', date: 'settlement_date',
  period_start: 'period_start', period_end: 'period_end', reference: 'reference', bank_reference: 'reference',
};
export function payoutRows(rows) {
  return rows.map((raw) => {
    const out = {};
    for (const [k, v] of Object.entries(raw || {})) {
      const key = String(k).trim().toLowerCase().replace(/[\s-]+/g, '_');
      if (PAYOUT_ALIASES[key]) out[PAYOUT_ALIASES[key]] = v == null ? '' : String(v).trim();
    }
    return out;
  });
}
