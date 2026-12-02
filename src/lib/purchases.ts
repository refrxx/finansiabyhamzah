import { str } from './api';
import { parseDate } from './date';
import { parseAmount } from './money';

export const PURCHASE_VIA = ['shopee', 'offline'] as const;
export type PurchaseVia = (typeof PURCHASE_VIA)[number];

export const PAYMENT_VIA = ['qris', 'transfer_bca', 'seabank_bayar_instan', 'shopeepay'] as const;
export type PaymentVia = (typeof PAYMENT_VIA)[number];

export type PurchaseInput = {
  orderNo: string;
  purchaseDate: string;
  supplier: string;
  itemsDesc: string;
  qty: number;
  purchaseVia: PurchaseVia;
  paymentVia: PaymentVia;
  total: number;
};

export class PurchaseInputError extends Error {}

function pick<T extends string>(value: unknown, allowed: readonly T[], label: string): T {
  const text = str(value);
  if (!allowed.includes(text as T)) throw new PurchaseInputError(`${label} tidak valid.`);
  return text as T;
}

function field(body: Record<string, unknown>, key: string, existing: string | undefined): string {
  return body[key] === undefined ? (existing ?? '') : str(body[key]);
}

/** Validasi bersama POST/PATCH Catat Pembelian. Semua uang integer Rupiah. */
export function parsePurchaseInput(
  body: Record<string, unknown>,
  existing?: PurchaseInput,
): PurchaseInput {
  const orderNo = field(body, 'orderNo', existing?.orderNo) || str(body.poNo);
  const purchaseDate = body.purchaseDate === undefined
    ? (existing?.purchaseDate ?? '')
    : (parseDate(str(body.purchaseDate)) ?? '');
  const qtyRaw = body.qty === undefined ? (existing?.qty ?? 1) : Number(body.qty);
  const totalRaw = body.total === undefined ? (existing?.total ?? 0) : body.total;

  if (!orderNo) throw new PurchaseInputError('No. order wajib diisi.');
  if (!purchaseDate) throw new PurchaseInputError('Tanggal order tidak valid.');
  if (!Number.isFinite(qtyRaw) || qtyRaw < 1) throw new PurchaseInputError('Qty minimal 1.');

  return {
    orderNo: orderNo.slice(0, 120),
    purchaseDate,
    supplier: field(body, 'supplier', existing?.supplier).slice(0, 200),
    itemsDesc: field(body, 'itemsDesc', existing?.itemsDesc).slice(0, 2000),
    qty: Math.floor(qtyRaw),
    purchaseVia: pick(
      body.purchaseVia === undefined ? (existing?.purchaseVia ?? 'offline') : body.purchaseVia,
      PURCHASE_VIA,
      'Pembelian via',
    ),
    paymentVia: pick(
      body.paymentVia === undefined ? (existing?.paymentVia ?? 'qris') : body.paymentVia,
      PAYMENT_VIA,
      'Payment via',
    ),
    total: Math.max(0, parseAmount(totalRaw as string | number)),
  };
}

export function toPurchaseInput(row: {
  poNo: string;
  purchaseDate: string;
  supplier: string;
  itemsDesc: string;
  qty: number;
  purchaseVia: string;
  paymentVia: string;
  total: number;
}): PurchaseInput {
  return {
    orderNo: row.poNo,
    purchaseDate: row.purchaseDate,
    supplier: row.supplier,
    itemsDesc: row.itemsDesc,
    qty: row.qty,
    purchaseVia: pick(row.purchaseVia, PURCHASE_VIA, 'Pembelian via'),
    paymentVia: pick(row.paymentVia, PAYMENT_VIA, 'Payment via'),
    total: row.total,
  };
}
