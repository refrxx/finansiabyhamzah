export type DailyChannelPoint = {
  key: string;
  gross: number;
  orders: number;
};

export type DailySalesPoint = {
  day: number;
  gross: number;
  orders: number;
  channels: DailyChannelPoint[];
};

type DailyRow = {
  day: number;
  channel: string;
  gross: number;
  orders: number;
};

/** Jumlah hari dalam periode `YYYY-MM`; fallback 30 kalau periode invalid. */
export function daysInMonth(period: string): number {
  const [year, month] = period.split('-').map(Number);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) return 30;
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** Satu entri per tanggal 1..akhir bulan; hari tanpa transaksi dikosongkan (null). */
export function buildDailySales(period: string, rows: DailyRow[]): (DailySalesPoint | null)[] {
  const total = daysInMonth(period);
  const byDay = new Map<number, { gross: number; orders: number; channels: Map<string, DailyChannelPoint> }>();

  for (const row of rows) {
    const day = Math.trunc(Number(row.day));
    if (!Number.isFinite(day) || day < 1 || day > total) continue;

    const entry = byDay.get(day) ?? { gross: 0, orders: 0, channels: new Map<string, DailyChannelPoint>() };
    const gross = Number(row.gross) || 0;
    const orders = Math.trunc(Number(row.orders)) || 0;
    entry.gross += gross;
    entry.orders += orders;

    const key = String(row.channel ?? '');
    if (key) {
      const channel = entry.channels.get(key) ?? { key, gross: 0, orders: 0 };
      channel.gross += gross;
      channel.orders += orders;
      entry.channels.set(key, channel);
    }
    byDay.set(day, entry);
  }

  return Array.from({ length: total }, (_, index) => {
    const entry = byDay.get(index + 1);
    if (!entry) return null;
    return {
      day: index + 1,
      gross: entry.gross,
      orders: entry.orders,
      channels: [...entry.channels.values()],
    };
  });
}
