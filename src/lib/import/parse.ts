import * as XLSX from 'xlsx';
import type { Mapping, Table } from './types';

const MAX_FILE_BYTES = 10 * 1024 * 1024;

export function assertFileSize(bytes: Uint8Array): void {
  if (bytes.byteLength > MAX_FILE_BYTES) throw new Error('File terlalu besar. Maksimal 10 MB.');
}

export function normalizeHeader(value: string): string {
  return String(value ?? '').replace(/[\uFEFF]/g, '').trim().replace(/\s+/g, ' ');
}

/** Baca .xlsx atau .csv jadi tabel baris mentah. */
export function readTables(bytes: Uint8Array, filename: string): Table[] {
  assertFileSize(bytes);
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.txt')) return [parseCsv(bytes)];
  if (lower.endsWith('.xlsx') || lower.endsWith('.xlsm')) return parseXlsx(bytes);
  throw new Error('Format tidak didukung. Gunakan .xlsx atau .csv.');
}

function parseCsv(bytes: Uint8Array): Table {
  const text = new TextDecoder('utf-8').decode(bytes).replace(/^\uFEFF/, '');
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = detectDelimiter(firstLine);
  return { name: 'csv', rows: parseDelimited(text, delimiter) };
}

export function detectDelimiter(firstLine: string): ',' | ';' | '\t' {
  const candidates = [',', ';', '\t'] as const;
  let best: ',' | ';' | '\t' = ',';
  let bestCount = -1;
  for (const candidate of candidates) {
    const count = firstLine.split(candidate).length - 1;
    if (count > bestCount) {
      best = candidate;
      bestCount = count;
    }
  }
  return best;
}

function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        quoted = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      quoted = true;
    } else if (ch === delimiter) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.replace(/\r$/, ''));
      if (row.some((x) => x !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.replace(/\r$/, ''));
  if (row.some((x) => x !== '')) rows.push(row);
  return rows;
}

/** Beberapa export XLSX punya !ref kependekan, misal A1:A59 padahal cell sampai S59. */
function expandSheetRange(sheet: XLSX.WorkSheet): void {
  const declared = sheet['!ref'] ? XLSX.utils.decode_range(sheet['!ref']) : null;
  let minRow = declared?.s.r ?? Number.MAX_SAFE_INTEGER;
  let minCol = declared?.s.c ?? Number.MAX_SAFE_INTEGER;
  let maxRow = declared?.e.r ?? -1;
  let maxCol = declared?.e.c ?? -1;
  for (const key of Object.keys(sheet)) {
    if (key.startsWith('!')) continue;
    const { r, c } = XLSX.utils.decode_cell(key);
    if (r < minRow) minRow = r;
    if (c < minCol) minCol = c;
    if (r > maxRow) maxRow = r;
    if (c > maxCol) maxCol = c;
  }
  if (maxRow >= 0 && maxCol >= 0) {
    sheet['!ref'] = XLSX.utils.encode_range({
      s: { r: Number.isFinite(minRow) ? minRow : 0, c: Number.isFinite(minCol) ? minCol : 0 },
      e: { r: maxRow, c: maxCol },
    });
  }
}

function parseXlsx(bytes: Uint8Array): Table[] {
  const book = XLSX.read(bytes, { type: 'array', cellDates: false });
  return book.SheetNames.map((name) => {
    const sheet = book.Sheets[name];
    expandSheetRange(sheet);
    return {
      name,
      rows: (XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        raw: false,
        defval: '',
        blankrows: false,
      }) as unknown[][]).map((r) => r.map((cell) => cell == null ? '' : String(cell))),
    };
  });
}

/** Cari baris header: baris dengan kecocokan nama kolom terbanyak. */
export function findHeaderRow(rows: string[][], candidates: string[], maxScan = 6): number {
  let best = 0;
  let bestScore = -1;
  const limit = Math.min(rows.length, maxScan);
  for (let i = 0; i < limit; i++) {
    const normalized = rows[i].map(normalizeHeader);
    const score = candidates.filter((candidate) => normalized.includes(normalizeHeader(candidate))).length;
    if (score > bestScore) {
      best = i;
      bestScore = score;
    }
  }
  return best;
}

export function columnIndex(headers: string[], field: string, mapping: Mapping): number {
  const mapped = mapping[field];
  if (mapped) {
    const exact = headers.findIndex((h) => normalizeHeader(h) === normalizeHeader(mapped));
    if (exact >= 0) return exact;
  }
  return -1;
}

export function cell(row: string[], index: number): string {
  return index >= 0 && index < row.length ? normalizeHeader(row[index]) : '';
}

/** Tebakan awal: cocokkan field internal ke header yang mirip. */
export function guessMapping(headers: string[], synonyms: Record<string, string[]>): Mapping {
  const mapping: Mapping = {};
  for (const [field, names] of Object.entries(synonyms)) {
    const found = names
      .map((name) => ({ name, index: headers.findIndex((h) => normalizeHeader(h) === normalizeHeader(name)) }))
      .find((x) => x.index >= 0);
    if (found) mapping[field] = headers[found.index];
  }
  return mapping;
}
