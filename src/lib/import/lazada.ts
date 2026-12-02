import { parseAmount } from '../money';
import { parseDate } from '../date';
import { cell, columnIndex, findHeaderRow, normalizeHeader } from './parse';
import { buildItemsDesc, type ProductLine } from '../products';
import { splitVariant } from '../variant';
import type { IncomeInput, Mapping, OrderInput, Table } from './types';

const ORDER_FIELDS: Record<string, string[]> = {
  orderNo: ['orderNumber'],
  orderDate: ['createTime'],
  customer: ['customerName'],
  unitPrice: ['unitPrice'],
  sellerDiscount: ['sellerDiscountTotal'],
  platformDiscount: ['platformDiscountTotal'],
  shippingFee: ['shippingFee'],
  itemName: ['itemName'],
  variation: ['variation'],
  status: ['status'],
  refund: ['refundAmount'],
};

const INCOME_FIELDS: Record<string, string[]> = {
  orderNo: ['Nomor Pesanan'],
  sku: ['SKU Penjual'],
  feeName: ['Nama Biaya'],
  amount: ['Jumlah (Termasuk Pajak)'],
  releasedAt: ['Tanggal Dilepas'],
  orderDate: ['Tanggal Pesanan Dibuat'],
  status: ['Status Pesanan'],
  itemName: ['Nama Produk'],
};

export const LAZADA_ORDER_HINTS = Object.values(ORDER_FIELDS).flat();
export const LAZADA_INCOME_HINTS = Object.values(INCOME_FIELDS).flat();

const STATUS_MAP: Record<string, OrderInput['status']> = {
  confirmed: 'dikirim',
  dikonfirmasi: 'dikirim',
  delivered: 'selesai',
  delivered_complete: 'selesai',
  'selesai': 'selesai',
  cancelled: 'batal',
  'batal': 'batal',
  returned: 'retur',
  retur: 'retur',
  pending: 'dikirim',
  'to ship': 'dikirim',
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

function mapStatus(raw: string): OrderInput['status'] {
  return STATUS_MAP[raw.trim().toLowerCase().replace(/\s+/g, '_')] ?? 'dikirim';
}

export function parseLazadaOrders(tables: Table[], mapping: Mapping): { rows: OrderInput[]; headers: string[]; sample: string[][]; warnings: string[] } {
  const table = tables[0];
  if (!table || table.rows.length < 2) throw new Error('File pesanan Lazada kosong.');
  const headerIndex = findHeaderRow(table.rows, LAZADA_ORDER_HINTS);
  const headers = table.rows[headerIndex].map(normalizeHeader);
  const aggregated = new Map<string, OrderInput>();
  const warnings: string[] = [];

  for (const row of table.rows.slice(headerIndex + 1)) {
    const orderNo = pick(row, headers, mapping, 'orderNo', ORDER_FIELDS.orderNo);
    if (!orderNo) continue;
    const statusRaw = pick(row, headers, mapping, 'status', ORDER_FIELDS.status);
    const status = mapStatus(statusRaw);
    if (!STATUS_MAP[statusRaw.trim().toLowerCase().replace(/\s+/g, '_')]) {
      warnings.push(`Status "${statusRaw}" pada ${orderNo} dibaca sebagai dikirim.`);
    }
    const unit = Math.abs(parseAmount(pick(row, headers, mapping, 'unitPrice', ORDER_FIELDS.unitPrice)));
    const refund = Math.abs(parseAmount(pick(row, headers, mapping, 'refund', ORDER_FIELDS.refund)));
    const item = pick(row, headers, mapping, 'itemName', ORDER_FIELDS.itemName);
    const variation = pick(row, headers, mapping, 'variation', ORDER_FIELDS.variation);
    const parts = splitVariant(variation);
    const productLine: ProductLine | null = item
      ? { name: item, variation: parts.raw, variant1: parts.variant1, variant2: parts.variant2, qty: 1, lineTotal: unit }
      : null;
    const existing = aggregated.get(orderNo);
    if (existing) {
      existing.grossAmount += unit;
      existing.refundAmount += refund;
      if (productLine) {
        existing.items.push(productLine);
        existing.itemsDesc = buildItemsDesc(existing.items);
      }
    } else {
      const items = productLine ? [productLine] : [];
      aggregated.set(orderNo, {
        orderNo,
        orderDate: parseDate(pick(row, headers, mapping, 'orderDate', ORDER_FIELDS.orderDate)) ?? '',
        customerName: pick(row, headers, mapping, 'customer', ORDER_FIELDS.customer),
        items,
        itemsDesc: buildItemsDesc(items),
        status,
        orderStatusRaw: statusRaw,
        grossAmount: unit,
        sellerVoucher: 0,
        refundAmount: refund,
        adminFee: 0,
        taxAmount: 0,
        payoutAmount: null,
        feeIsFinal: false,
        releasedAt: null,
        fees: [],
      });
    }
  }

  return { rows: [...aggregated.values()], headers, sample: table.rows.slice(headerIndex + 1, headerIndex + 6), warnings };
}

export function parseLazadaIncome(
  tables: Table[],
  mapping: Mapping,
  existingOrders: Map<string, { grossAmount: number }>,
): { rows: IncomeInput[]; unmatched: IncomeInput[]; headers: string[]; sample: string[][]; warnings: string[] } {
  const table = tables[0];
  if (!table || table.rows.length < 2) throw new Error('File pencairan Lazada kosong.');
  const headerIndex = findHeaderRow(table.rows, LAZADA_INCOME_HINTS);
  const headers = table.rows[headerIndex].map(normalizeHeader);
  const groups = new Map<string, { gross: number; fees: Map<string, number>; releasedAt: string | null; orderDate: string | null; status: string; item: string; feeRows: number }>();
  const warnings: string[] = [];

  for (const row of table.rows.slice(headerIndex + 1)) {
    const orderNo = pick(row, headers, mapping, 'orderNo', INCOME_FIELDS.orderNo);
    if (!orderNo) continue;
    const feeName = normalizeHeader(pick(row, headers, mapping, 'feeName', INCOME_FIELDS.feeName));
    const amount = Math.abs(parseAmount(pick(row, headers, mapping, 'amount', INCOME_FIELDS.amount)));
    if (!feeName) continue;

    const group = groups.get(orderNo) ?? {
      gross: 0,
      fees: new Map<string, number>(),
      releasedAt: null,
      orderDate: null,
      status: 'Dikonfirmasi',
      item: '',
      feeRows: 0,
    };
    const released = parseDate(pick(row, headers, mapping, 'releasedAt', INCOME_FIELDS.releasedAt));
    if (feeName === 'Omset Penjualan') {
      group.gross += amount;
      if (!group.releasedAt) group.releasedAt = released;
    } else {
      group.fees.set(feeName, (group.fees.get(feeName) ?? 0) + amount);
      group.feeRows++;
    }
    group.orderDate = group.orderDate ?? parseDate(pick(row, headers, mapping, 'orderDate', INCOME_FIELDS.orderDate));
    group.status = pick(row, headers, mapping, 'status', INCOME_FIELDS.status) || group.status;
    group.item = group.item || pick(row, headers, mapping, 'itemName', INCOME_FIELDS.itemName);
    groups.set(orderNo, group);
  }

  const rows: IncomeInput[] = [];
  const unmatched: IncomeInput[] = [];
  for (const [orderNo, group] of groups) {
    const existing = existingOrders.get(orderNo);
    const gross = group.gross || existing?.grossAmount || 0;
    if (!group.gross && !existing) {
      warnings.push(`Order ${orderNo} hanya punya baris biaya tanpa Omset Penjualan.`);
    }
    const fees = [...group.fees.entries()].map(([feeKey, feeAmount]) => ({ feeKey, amount: feeAmount }));
    const feeTotal = fees.reduce((sum, fee) => sum + fee.amount, 0);
    const item: IncomeInput = {
      orderNo,
      orderDate: group.orderDate,
      releasedAt: group.releasedAt,
      grossAmount: gross,
      sellerVoucher: 0,
      refundAmount: 0,
      payoutAmount: gross - feeTotal,
      status: 'lunas',
      fees,
      note: `${group.feeRows} baris biaya`,
    };
    if (existing) rows.push(item);
    else unmatched.push(item);
  }

  return { rows, unmatched, headers, sample: table.rows.slice(headerIndex + 1, headerIndex + 6), warnings };
}
