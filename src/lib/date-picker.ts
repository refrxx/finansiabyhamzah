import { formatDate, todayISO } from './date';

export type DateParts = { year: number; month: number; day: number };
export type DateCell = {
  iso: string;
  day: number;
  muted: boolean;
  sunday: boolean;
};
export type DatePreset = 'today' | 'yesterday' | 'endOfMonth';

const pad = (value: number): string => String(value).padStart(2, '0');

export function parseISO(iso: string): DateParts {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) {
    const fallback = parseISO(todayISO());
    return fallback;
  }
  return { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
}

export function toISO(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

export function shiftMonth(year: number, month: number, delta: number): Pick<DateParts, 'year' | 'month'> {
  const date = new Date(year, month - 1 + delta, 1);
  return { year: date.getFullYear(), month: date.getMonth() + 1 };
}

export function lastDayOfMonth(year: number, month: number): number {
  return new Date(year, month, 0).getDate();
}

/** Grid Senin–Minggu, 6 baris, tanggal di luar bulan ditandai muted. */
export function monthCells(year: number, month: number): DateCell[] {
  const firstWeekday = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  return Array.from({ length: 42 }, (_, index) => {
    const date = new Date(year, month - 1, 1 - firstWeekday + index);
    return {
      iso: toISO(date.getFullYear(), date.getMonth() + 1, date.getDate()),
      day: date.getDate(),
      muted: date.getMonth() !== month - 1,
      sunday: date.getDay() === 0,
    };
  });
}

export function presetISO(preset: DatePreset, view: Pick<DateParts, 'year' | 'month'>, today = todayISO()): string {
  if (preset === 'today') return today;
  const parts = parseISO(today);
  if (preset === 'yesterday') {
    const date = new Date(parts.year, parts.month - 1, parts.day - 1);
    return toISO(date.getFullYear(), date.getMonth() + 1, date.getDate());
  }
  return toISO(view.year, view.month, lastDayOfMonth(view.year, view.month));
}

export function displayDate(iso: string): string {
  return formatDate(iso || todayISO(), true);
}

type QueryRoot = {
  querySelectorAll<E extends Element = Element>(selectors: string): NodeListOf<E>;
};

/** sinkron tampilan setelah script lain mengubah `.value` input hidden atau `form.reset()`. */
export function syncDatePickers(root: QueryRoot = document): void {
  root.querySelectorAll<HTMLInputElement>('[data-date-input]').forEach((input) => {
    input.dispatchEvent(new CustomEvent('datepicker:sync'));
  });
}
