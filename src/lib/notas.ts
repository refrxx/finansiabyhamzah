import { str } from './api';
import { parseAmount } from './money';

export type NotaItemInput = {
  name: string;
  variant: string;
  qty: number;
  unit: string;
  price: number;
  discount: number;
};

export type NotaInput = {
  notaNo: string;
  customerName: string;
  whatsapp: string;
  address: string;
  orderDate: string;
  issuedDate: string;
  courier: string;
  paymentMethod: string;
  bankName: string;
  bankAccount: string;
  shipping: number;
  deposit: number;
  note: string;
  items: NotaItemInput[];
};

export class NotaInputError extends Error {}

function asText(value: unknown, max = 500): string {
  return str(value).slice(0, max);
}

function asMoney(value: unknown): number {
  return Math.max(0, parseAmount((value as string | number) ?? 0));
}

function asInt(value: unknown, fallback = 0): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(0, Math.trunc(n));
}

export function parseNotaInput(body: Record<string, unknown>): NotaInput {
  const notaNo = asText(body.notaNo, 80);
  if (!notaNo) throw new NotaInputError('No. nota wajib diisi.');

  const rawItems = Array.isArray(body.items) ? body.items : [];
  if (rawItems.length === 0) throw new NotaInputError('Minimal 1 item nota wajib diisi.');

  const items: NotaItemInput[] = rawItems.map((raw, idx) => {
    const item = (raw && typeof raw === 'object') ? raw as Record<string, unknown> : {};
    const name = asText(item.name, 300);
    if (!name) throw new NotaInputError(`Nama produk item #${idx + 1} wajib diisi.`);
    const qty = Math.max(1, asInt(item.qty, 1) || 1);
    const price = asMoney(item.price);
    const gross = qty * price;
    const discount = Math.min(gross, asMoney(item.discount));
    const unit = asText(item.unit, 40) || 'pcs';
    return {
      name,
      variant: asText(item.variant, 300),
      qty,
      unit,
      price,
      discount,
    };
  });

  return {
    notaNo,
    customerName: asText(body.customerName, 200),
    whatsapp: asText(body.whatsapp, 60),
    address: asText(body.address, 1000),
    orderDate: asText(body.orderDate, 60),
    issuedDate: asText(body.issuedDate, 60),
    courier: asText(body.courier, 120),
    paymentMethod: asText(body.paymentMethod, 120),
    bankName: asText(body.bankName, 200),
    bankAccount: asText(body.bankAccount, 120),
    shipping: asMoney(body.shipping),
    deposit: asMoney(body.deposit),
    note: asText(body.note, 2000),
    items,
  };
}

export function computeNotaTotals(input: Pick<NotaInput, 'items' | 'shipping' | 'deposit'>) {
  const subtotal = input.items.reduce((sum, it) => sum + it.qty * it.price, 0);
  const discount = input.items.reduce((sum, it) => sum + Math.min(it.qty * it.price, it.discount), 0);
  const total = Math.max(0, subtotal - discount + input.shipping);
  const deposit = Math.min(total, input.deposit);
  const balance = Math.max(0, total - deposit);
  return { subtotal, discount, shipping: input.shipping, total, deposit, balance };
}
