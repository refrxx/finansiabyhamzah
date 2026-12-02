const idNumber = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });

/** Format integer Rupiah: Rp 1.234.567 / - Rp 11.100 */
export function formatRupiah(value: number | null | undefined): string {
  const n = Math.trunc(value ?? 0);
  if (n < 0) return `- Rp ${idNumber.format(Math.abs(n))}`;
  return `Rp ${idNumber.format(n)}`;
}

/** Format Rupiah; nilai negatif pakai tanda kurung: (Rp 11.100). */
export function formatRupiahSigned(value: number | null | undefined): string {
  const n = Math.trunc(value ?? 0);
  if (n < 0) return `(${formatRupiah(Math.abs(n))})`;
  return formatRupiah(n);
}

export function formatRupiahShort(value: number | null | undefined): string {
  const n = Math.trunc(value ?? 0);
  const abs = Math.abs(n);
  const sign = n < 0 ? '- ' : '';
  if (abs >= 1_000_000_000) return `${sign}Rp ${trimDecimal(abs / 1_000_000_000)} M`;
  if (abs >= 1_000_000) return `${sign}Rp ${trimDecimal(abs / 1_000_000)} jt`;
  if (abs >= 1_000) return `${sign}Rp ${trimDecimal(abs / 1_000)} rb`;
  return formatRupiah(n);
}

function trimDecimal(value: number): string {
  return new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 }).format(value);
}

/** Persen dengan koma desimal Indonesia. */
export function formatPercent(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '–';
  return `${new Intl.NumberFormat('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value)}%`;
}

/** Persen perubahan. Kalau dasar 0 → em dash. */
export function formatDelta(current: number, previous: number): string {
  if (!previous) return '–';
  const delta = ((current - previous) / Math.abs(previous)) * 100;
  const sign = delta > 0 ? '+' : '';
  return `${sign}${formatPercent(delta)}`;
}

/** Persen perubahan; negatif pakai tanda kurung: (12,3%). */
export function formatDeltaSigned(current: number, previous: number): string {
  if (!previous) return '–';
  const delta = ((current - previous) / Math.abs(previous)) * 100;
  if (delta < 0) return `(${formatPercent(Math.abs(delta))})`;
  return `${delta > 0 ? '+' : ''}${formatPercent(delta)}`;
}

/**
 * Angka dari input form / export marketplace.
 * Terima "1.234.567", "1,234,567.00", "1.234,56", "Rp 99.000", "-79.000".
 */
export function parseAmount(input: string | number | null | undefined): number {
  if (typeof input === 'number') return Number.isFinite(input) ? Math.trunc(input) : 0;
  if (input === null || input === undefined) return 0;

  const raw = String(input).trim();
  const negative = /^-|^\(/.test(raw);
  let s = raw.replace(/[^\d.,]/g, '');
  if (!s) return 0;

  const lastDot = s.lastIndexOf('.');
  const lastComma = s.lastIndexOf(',');
  const lastSep = Math.max(lastDot, lastComma);
  const decimals = lastSep === -1 ? 0 : s.length - lastSep - 1;
  const sepCount = (s.match(/[.,]/g) ?? []).length;

  if (lastSep >= 0 && decimals === 2 && sepCount === 1) {
    s = s.replace(/[.,]/, '.');
  } else if (lastDot > -1 && lastComma > -1) {
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else if (decimals === 2) {
      s = s.replace(/,/g, '');
    } else {
      s = s.replace(/\./g, '').replace(/,/g, '');
    }
  } else if (sepCount > 0) {
    s = s.replace(/[.,]/g, '');
  }

  const n = Number.parseFloat(s);
  if (!Number.isFinite(n)) return 0;
  const result = Math.trunc(Math.abs(n));
  return negative ? -result : result;
}

export function amountOrZero(value: unknown): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}
