import { parseAmount } from '../money';
import { parseDate } from '../date';
import { cell, columnIndex, findHeaderRow, guessMapping, normalizeHeader } from './parse';
import { buildItemsDesc, type ProductLine } from '../products';
import { splitVariant } from '../variant';
import type { IncomeInput, Mapping, OrderInput, Table } from './types';

export const GENERIC_ORDER_SYNONYMS: Record<string, string[]> = {
  orderNo: ['No. Pesanan', 'Order Number', 'Order ID', 'No Order', 'Invoice', 'Order No'],
  orderDate: ['Waktu Pesanan Dibuat', 'Tanggal Pesanan', 'Order Date', 'Created At', 'Tanggal Order'],
  customer: ['Username (Pembeli)', 'Nama Pelanggan', 'Customer Name', 'Buyer', 'Pelanggan'],
  itemName: ['Nama Produk', 'Product Name', 'Item Name', 'Produk'],
  variation: ['Nama Variasi', 'Variation', 'Varian'],
  qty: ['Jumlah', 'Quantity', 'Qty'],
  subtotal: ['Subtotal Pesanan', 'Subtotal', 'Harga Produk', 'Amount', 'Total'],
  fee: ['Biaya Administrasi', 'Admin Fee', 'Fee', 'Potongan'],
  status: ['Status Pesanan', 'Status', 'Order Status'],
};

export const GENERIC_INCOME_SYNONYMS: Record<string, string[]> = {
  orderNo: ['No. Pesanan', 'Order Number', 'Order ID', 'No Order', 'Invoice'],
  orderDate: ['Waktu Pesanan Dibuat', 'Tanggal Pesanan', 'Order Date'],
  releasedAt: ['Tanggal Dana Dilepas', 'Tanggal Cair', 'Release Date', 'Payout Date'],
  gross: ['Harga Produk', 'Omset Penjualan', 'Subtotal Pesanan', 'Gross Amount'],
  refund: ['Jumlah Pengembalian Dana ke Pembeli', 'Refund Amount', 'Refund'],
  voucher: ['Voucher disponsor oleh Penjual', 'Seller Voucher', 'Diskon Penjual'],
  payout: ['Total Penghasilan', 'Payout Amount', 'Net Amount', 'Dana Diterima'],
};

function pick(row: string[], headers: string[], mapping: Mapping, field: string, names: string[]): string {
  const index = columnIndex(headers, field, mapping);
  if (index >= 0) return cell(row, index);
  for (const name of names) {
    const found = headers.findIndex((h) => normalizeHeader(h) === normalizeHeader(name));
    if (found >= 0) return cell(row, found);
  }
  return '';
}

export function parseGenericOrders(table: Table, mapping: Mapping): { rows: OrderInput[]; headers: string[]; sample: string[][]; suggested: Mapping } {
  if (!table || table.rows.length < 2) throw new Error('File tidak punya baris data.');
  const headerIndex = findHeaderRow(table.rows, Object.values(GENERIC_ORDER_SYNONYMS).flat());
  const headers = table.rows[headerIndex].map(normalizeHeader);
  const suggested = guessMapping(headers, GENERIC_ORDER_SYNONYMS);
  const rows: OrderInput[] = [];

  for (const row of table.rows.slice(headerIndex + 1)) {
    const orderNo = pick(row, headers, mapping, 'orderNo', GENERIC_ORDER_SYNONYMS.orderNo);
    if (!orderNo) continue;
    const fee = Math.abs(parseAmount(pick(row, headers, mapping, 'fee', GENERIC_ORDER_SYNONYMS.fee)));
    const gross = Math.abs(parseAmount(pick(row, headers, mapping, 'subtotal', GENERIC_ORDER_SYNONYMS.subtotal)));
    const statusRaw = pick(row, headers, mapping, 'status', GENERIC_ORDER_SYNONYMS.status);
    const status = /batal|cancel/i.test(statusRaw) ? 'batal' : /selesai|complete|success/i.test(statusRaw) ? 'selesai' : 'dikirim';
    const item = pick(row, headers, mapping, 'itemName', GENERIC_ORDER_SYNONYMS.itemName);
    const variation = pick(row, headers, mapping, 'variation', GENERIC_ORDER_SYNONYMS.variation);
    const parts = splitVariant(variation);
    const qty = Math.abs(parseAmount(pick(row, headers, mapping, 'qty', GENERIC_ORDER_SYNONYMS.qty)));
    const line: ProductLine | null = item
      ? { name: item, variation: parts.raw, variant1: parts.variant1, variant2: parts.variant2, qty: Math.max(1, qty || 1), lineTotal: gross }
      : null;
    const items = line ? [line] : [];
    rows.push({
      orderNo,
      orderDate: parseDate(pick(row, headers, mapping, 'orderDate', GENERIC_ORDER_SYNONYMS.orderDate)) ?? '',
      customerName: pick(row, headers, mapping, 'customer', GENERIC_ORDER_SYNONYMS.customer),
      items,
      itemsDesc: buildItemsDesc(items),
      status,
      orderStatusRaw: statusRaw,
      grossAmount: gross,
      sellerVoucher: 0,
      refundAmount: 0,
      adminFee: fee,
      taxAmount: 0,
      payoutAmount: null,
      feeIsFinal: fee > 0,
      releasedAt: null,
      fees: fee ? [{ feeKey: 'Biaya Administrasi', amount: fee }] : [],
    });
  }
  return { rows, headers, sample: table.rows.slice(headerIndex + 1, headerIndex + 6), suggested };
}

export function parseGenericIncome(table: Table, mapping: Mapping, existingOrderNos: Set<string>): { rows: IncomeInput[]; unmatched: IncomeInput[]; headers: string[]; sample: string[][]; suggested: Mapping } {
  if (!table || table.rows.length < 2) throw new Error('File tidak punya baris data.');
  const headerIndex = findHeaderRow(table.rows, Object.values(GENERIC_INCOME_SYNONYMS).flat());
  const headers = table.rows[headerIndex].map(normalizeHeader);
  const suggested = guessMapping(headers, GENERIC_INCOME_SYNONYMS);
  const rows: IncomeInput[] = [];
  const unmatched: IncomeInput[] = [];

  for (const row of table.rows.slice(headerIndex + 1)) {
    const orderNo = pick(row, headers, mapping, 'orderNo', GENERIC_INCOME_SYNONYMS.orderNo);
    if (!orderNo) continue;
    const payout = Math.abs(parseAmount(pick(row, headers, mapping, 'payout', GENERIC_INCOME_SYNONYMS.payout)));
    const gross = Math.abs(parseAmount(pick(row, headers, mapping, 'gross', GENERIC_INCOME_SYNONYMS.gross)));
    const item: IncomeInput = {
      orderNo,
      orderDate: parseDate(pick(row, headers, mapping, 'orderDate', GENERIC_INCOME_SYNONYMS.orderDate)),
      releasedAt: parseDate(pick(row, headers, mapping, 'releasedAt', GENERIC_INCOME_SYNONYMS.releasedAt)),
      grossAmount: gross,
      sellerVoucher: Math.abs(parseAmount(pick(row, headers, mapping, 'voucher', GENERIC_INCOME_SYNONYMS.voucher))),
      refundAmount: Math.abs(parseAmount(pick(row, headers, mapping, 'refund', GENERIC_INCOME_SYNONYMS.refund))),
      payoutAmount: payout,
      status: 'lunas',
      fees: [],
      note: 'Mapping generik',
    };
    (existingOrderNos.has(orderNo) ? rows : unmatched).push(item);
  }
  return { rows, unmatched, headers, sample: table.rows.slice(headerIndex + 1, headerIndex + 6), suggested };
}
