import { periodOf, todayISO } from './date';

export const PERIOD_COOKIE = 'hf_period';

const PERIOD_PATTERN = /^\d{4}-\d{2}$/;

type PeriodValue = string | null | undefined;

export function isPeriod(value: PeriodValue): value is string {
  return typeof value === 'string' && PERIOD_PATTERN.test(value);
}

/**
 * Prioritas: query yang valid → cookie yang valid → periode terbaru.
 * Periode harus ada di daftar getPeriods() supaya tidak memilih bulan kosong.
 */
export function resolvePeriod(
  requested: PeriodValue,
  stored: PeriodValue,
  periods: readonly string[],
): string {
  const available = periods.filter(isPeriod);
  if (isPeriod(requested) && available.includes(requested)) return requested;
  if (isPeriod(stored) && available.includes(stored)) return stored;
  return available[0] ?? periodOf(todayISO());
}

export function periodCookieOptions(url: URL) {
  return {
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    sameSite: 'lax' as const,
    secure: url.protocol === 'https:',
    httpOnly: true,
  };
}
