const MONTHS = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Waktu Asia/Jakarta dalam ISO. */
export function nowWib(): Date {
  return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Jakarta' }));
}

export function todayISO(): string {
  return toISODate(nowWib());
}

export function nowTimestamp(): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit',
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}:${get('second')}`;
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Terima banyak format export marketplace → YYYY-MM-DD. */
export function parseDate(input: string | number | null | undefined): string | null {
  if (input === null || input === undefined || input === '') return null;
  if (typeof input === 'number') {
    // Serial tanggal Excel
    if (input > 1000 && input < 100000) {
      const epoch = Date.UTC(1899, 11, 30) + Math.trunc(input) * 86400000;
      return toISODate(new Date(epoch));
    }
    return null;
  }
  const s = String(input).trim().replace(/\s+/g, ' ');
  if (!s) return null;

  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;

  m = s.match(/^(\d{1,2})[\/](\d{1,2})[\/](\d{4})$/);
  if (m) return `${m[3]}-${pad(m[2])}-${pad(m[1])}`;

  m = s.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})/);
  if (m) {
    const month = monthIndex(m[2]);
    if (month >= 0) return `${m[3]}-${pad(String(month + 1))}-${pad(m[1])}`;
  }

  m = s.match(/^([A-Za-z]+)\s+(\d{1,2}),?\s+(\d{4})/);
  if (m) {
    const month = monthIndex(m[1]);
    if (month >= 0) return `${m[3]}-${pad(String(month + 1))}-${pad(m[2])}`;
  }

  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) return toISODate(parsed);
  return null;
}

function pad(value: string | number): string {
  return String(value).padStart(2, '0');
}

function monthIndex(value: string): number {
  const key = value.slice(0, 3).toLowerCase();
  return MONTHS_SHORT.findIndex((x) => x.toLowerCase() === key);
}

export function formatDate(iso: string | null | undefined, short = true): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return '–';
  const y = Number(iso.slice(0, 4));
  const m = Number(iso.slice(5, 7)) - 1;
  const d = Number(iso.slice(8, 10));
  return short ? `${d} ${MONTHS_SHORT[m]} ${y}` : `${d} ${MONTHS[m]} ${y}`;
}

export function periodOf(iso: string): string {
  return iso.slice(0, 7);
}

export function periodLabel(period: string): string {
  const [year, month] = period.split('-');
  return `${MONTHS[Number(month) - 1] ?? month} ${year}`;
}

export function shiftPeriod(period: string, delta: number): string {
  const [year, month] = period.split('-').map(Number);
  const d = new Date(Date.UTC(year, month - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`;
}

export function periodRange(period: string): { from: string; to: string } {
  const [year, month] = period.split('-').map(Number);
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { from: `${period}-01`, to: `${period}-${pad(last)}` };
}

export function monthDay(iso: string | null | undefined): string {
  if (!iso) return '–';
  const m = iso.match(/^\d{4}-(\d{2})-(\d{2})/);
  if (!m) return '–';
  return `${m[2]} ${MONTHS_SHORT[Number(m[1]) - 1]}`;
}
