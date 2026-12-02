import { parseAmount } from '../money';
import { parseDate } from '../date';
import { cell, columnIndex, findHeaderRow, normalizeHeader } from './parse';
import { buildItemsDesc, type ProductLine } from '../products';
import { splitVariant } from '../variant';
import type { IncomeInput, Mapping, OrderInput, Table } from './types';

const ORDER_FIELDS: Record<string, string[]> = {
  orderNo: ['No. Pesanan'],
  status: ['Status Pesanan'],
  orderDate: ['Waktu Pesanan Dibuat'],
  completedAt: ['Waktu Pesanan Selesai'],
  itemName: ['Nama Produk'],
  variation: ['Nama Variasi'],
  qty: ['Jumlah'],
  subtotal: ['Subtotal Pesanan'],
  customer: ['Username (Pembeli)'],
};

const INCOME_FIELDS: Record<string, string[]> = {
  orderNo: ['No. Pesanan'],
  view: ['Lihat berdasarkan'],
  orderDate: ['Waktu Pesanan Dibuat'],
  releasedAt: ['Tanggal Dana Dilepas'],
  payout: ['Total Penghasilan'],
  productPrice: ['Harga Produk'],
  refund: ['Jumlah Pengembalian Dana ke Pembeli'],
  claimNo: ['No. Pengajuan'],
  voucher: ['Voucher disponsor oleh Penjual'],
};

export const SHOPEE_ORDER_HINTS = Object.values(ORDER_FIELDS).flat();
export const SHOPEE_INCOME_HINTS = [...Object.values(INCOME_FIELDS).flat(), 'Biaya Administrasi', 'PPh 22'];

const STATUS_MAP: Record<string, OrderInput['status']> = {
  selesai: 'selesai',
  batal: 'batal',
  dikirim: 'dikirim',
  'dalam pengiriman': 'dikirim',
  'menunggu konfirmasi': 'dikirim',
  'sedang dikemas': 'dikirim',
  'menunggu pembayaran': 'dikirim',
  'pengembalian dana': 'retur',
  retur: 'retur',
};

function pick(row: string[], headers: string[], mapping: Mapping, field: string, candidates: string[]): string {
  const index = columnIndex(headers, field, mapping);
  if (index >= 0) return cell(row, index);
  for (const candidate of candidates) {
    const found = headers.findIndex((h) => normalizeHeader(h) === normalizeHeader(candidate));
    if (found >= 0) return cell(row, found);
  }
  return '';
}

export function parseShopeeOrders(tables: Table[], mapping: Mapping): { rows: OrderInput[]; headers: string[]; sample: string[][]; warnings: string[] } {
  const table = tables.find((t) => t.name.toLowerCase() === 'orders') ?? tables[0];
  if (!table || table.rows.length < 2) throw new Error('File pesanan Shopee kosong.');
  const headerIndex = findHeaderRow(table.rows, SHOPEE_ORDER_HINTS);
  const headers = table.rows[headerIndex].map(normalizeHeader);
  const aggregated = new Map<string, OrderInput>();
  const warnings: string[] = [];

  for (const row of table.rows.slice(headerIndex + 1)) {
    const orderNo = pick(row, headers, mapping, 'orderNo', ORDER_FIELDS.orderNo);
    if (!orderNo) continue;
    const statusRaw = pick(row, headers, mapping, 'status', ORDER_FIELDS.status);
    const status = STATUS_MAP[statusRaw.toLowerCase()] ?? 'dikirim';
    if (!STATUS_MAP[statusRaw.toLowerCase()]) {
      warnings.push(`Status "${statusRaw}" pada ${orderNo} tidak dikenal; dibaca sebagai dikirim.`);
    }
    const qty = parseAmount(pick(row, headers, mapping, 'qty', ORDER_FIELDS.qty));
    const item = pick(row, headers, mapping, 'itemName', ORDER_FIELDS.itemName);
    const variation = pick(row, headers, mapping, 'variation', ORDER_FIELDS.variation);
    const parts = splitVariant(variation);
    const subtotal = parseAmount(pick(row, headers, mapping, 'subtotal', ORDER_FIELDS.subtotal));
    const line: ProductLine | null = item
      ? { name: item, variation: parts.raw, variant1: parts.variant1, variant2: parts.variant2, qty: Math.max(1, qty || 1), lineTotal: subtotal }
      : null;
    const existing = aggregated.get(orderNo);
    if (existing) {
      existing.grossAmount += subtotal;
      if (line) {
        existing.items.push(line);
        existing.itemsDesc = buildItemsDesc(existing.items);
      }
    } else {
      const items = line ? [line] : [];
      aggregated.set(orderNo, {
        orderNo,
        orderDate: parseDate(pick(row, headers, mapping, 'orderDate', ORDER_FIELDS.orderDate)) ?? '',
        customerName: pick(row, headers, mapping, 'customer', ORDER_FIELDS.customer),
        items,
        itemsDesc: buildItemsDesc(items),
        status,
        orderStatusRaw: statusRaw,
        grossAmount: subtotal,
        sellerVoucher: 0,
        refundAmount: 0,
        adminFee: 0,
        taxAmount: 0,
        payoutAmount: null,
        feeIsFinal: status === 'batal',
        releasedAt: null,
        fees: [],
      });
    }
  }

  return {
    rows: [...aggregated.values()],
    headers,
    sample: table.rows.slice(headerIndex + 1, headerIndex + 6),
    warnings,
  };
}

export function parseShopeeIncome(
  tables: Table[],
  mapping: Mapping,
  existingOrderNos: Set<string>,
): { rows: IncomeInput[]; unmatched: IncomeInput[]; headers: string[]; sample: string[][]; warnings: string[] } {
  const table = tables.find((t) => t.name.toLowerCase().includes('penghasilan')) ?? tables[0];
  if (!table || table.rows.length < 4) throw new Error('File penghasilan Shopee kosong.');
  const headerIndex = findHeaderRow(table.rows, SHOPEE_INCOME_HINTS);
  const headers = table.rows[headerIndex].map(normalizeHeader);
  const rows: IncomeInput[] = [];
  const unmatched: IncomeInput[] = [];
  const warnings: string[] = [];

  for (const row of table.rows.slice(headerIndex + 1)) {
    const view = pick(row, headers, mapping, 'view', INCOME_FIELDS.view);
    if (view.toLowerCase() !== 'order') continue; // baris Sku = duplikat
    const orderNo = pick(row, headers, mapping, 'orderNo', INCOME_FIELDS.orderNo);
    if (!orderNo) continue;

    const payout = Math.abs(parseAmount(pick(row, headers, mapping, 'payout', INCOME_FIELDS.payout)));
    const gross = Math.abs(parseAmount(pick(row, headers, mapping, 'productPrice', INCOME_FIELDS.productPrice)));
    const refund = Math.abs(parseAmount(pick(row, headers, mapping, 'refund', INCOME_FIELDS.refund)));
    const voucher = Math.abs(parseAmount(pick(row, headers, mapping, 'voucher', INCOME_FIELDS.voucher)));
    const claimNo = pick(row, headers, mapping, 'claimNo', INCOME_FIELDS.claimNo);
    const fees = collectFees(row, headers);
    const tax = fees.filter((f) => f.feeKey === 'PPh 22').reduce((sum, f) => sum + f.amount, 0);
    const status: IncomeInput['status'] = refund > 0 || claimNo ? 'retur' : 'lunas';

    const item: IncomeInput = {
      orderNo,
      orderDate: parseDate(pick(row, headers, mapping, 'orderDate', INCOME_FIELDS.orderDate)),
      releasedAt: parseDate(pick(row, headers, mapping, 'releasedAt', INCOME_FIELDS.releasedAt)),
      grossAmount: gross,
      sellerVoucher: voucher,
      refundAmount: refund,
      payoutAmount: payout,
      status,
      fees,
      note: tax ? `PPh 22 ${tax}` : undefined,
    };
    if (!existingOrderNos.has(orderNo)) {
      unmatched.push(item);
    } else {
      rows.push(item);
    }
  }

  return {
    rows,
    unmatched,
    headers,
    sample: table.rows.slice(headerIndex + 1, headerIndex + 6),
    warnings,
  };
}

/** Rincian biaya: kolom Biaya*, PPh 22, dan selisih ongkir negatif. */
function collectFees(row: string[], headers: string[]): { feeKey: string; amount: number }[] {
  const fees: { feeKey: string; amount: number }[] = [];
  for (let i = 0; i < headers.length; i++) {
    const key = headers[i];
    const value = parseAmount(cell(row, i));
    if (value === 0) continue;
    if (key.startsWith('Biaya ') || key === 'PPh 22') {
      fees.push({ feeKey: key, amount: Math.abs(value) });
    } else if (/ongkir|ongkos kirim/i.test(key)) {
      fees.push({ feeKey: key, amount: value });
    }
  }
  return fees;
}
