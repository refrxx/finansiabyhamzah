import type { APIRoute } from 'astro';
import { computePl, getSalesRows } from '../../lib/queries';
import { salesStatusLabel } from '../../lib/ui';
import { formatDeltaSigned, formatRupiahSigned } from '../../lib/money';
import { periodOf, todayISO } from '../../lib/date';

export const prerender = false;

function csvCell(value: unknown): string {
  const s = value == null ? '' : String(value);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function csv(rows: (string | number | null)[][]): string {
  return '\uFEFF' + rows.map((row) => row.map(csvCell).join(',')).join('\r\n');
}

export const GET: APIRoute = async ({ url }) => {
  const period = /^\d{4}-\d{2}$/.test(url.searchParams.get('period') ?? '')
    ? url.searchParams.get('period')!
    : periodOf(todayISO());
  const kind = url.searchParams.get('kind') ?? 'sales';
  let filename = `hamzah-${kind}-${period}.csv`;
  let content: string;

  if (kind === 'pl') {
    const report = await computePl(period);
    content = csv([
      ['Pos Akun Keuangan', period, 'Selisih'],
      ...report.rows.map((r) => [
        r.label,
        formatRupiahSigned(r.current),
        formatDeltaSigned(r.current, r.previous),
      ]),
    ]);
  } else {
    const { rows } = await getSalesRows(period, 'all', '', 1, 10000);
    content = csv([
      ['No. Order', 'Tanggal', 'Kanal', 'Pelanggan', 'Produk', 'Bruto', 'Potongan', 'Refund', 'Voucher', 'Bersih', 'Status'],
      ...rows.map((r) => {
        const gross = Number(r.gross_amount ?? 0);
        const refund = Number(r.refund_amount ?? 0);
        const voucher = Number(r.seller_voucher ?? 0);
        const fee = Number(r.fee_is_final ?? 0) === 1 ? Number(r.admin_fee ?? 0) : 0;
        return [
          String(r.order_no ?? ''), String(r.order_date ?? ''), String(r.channel ?? ''),
          String(r.customer_name ?? ''), String(r.items_desc ?? ''),
          gross, fee, refund, voucher, gross - fee - refund - voucher,
          salesStatusLabel(String(r.status ?? ''), r.payout_amount),
        ];
      }),
    ]);
    filename = `hamzah-penjualan-${period}.csv`;
  }

  return new Response(content, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}"`,
    },
  });
};
