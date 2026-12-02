import { z } from 'zod';

const feeSchema = z.object({ feeKey: z.string().max(200), amount: z.number().int() });
const itemSchema = z.object({
  name: z.string().min(1).max(300),
  variation: z.string().max(200).default(''),
  variant1: z.string().max(200).optional(),
  variant2: z.string().max(200).optional(),
  qty: z.number().int().positive().default(1),
  lineTotal: z.number().int().nonnegative().default(0),
});

export const orderSchema = z.object({
  orderNo: z.string().min(1).max(100),
  orderDate: z.string().regex(/^\d{4}-\d{2}-\d{2}/),
  customerName: z.string().max(200).default(''),
  itemsDesc: z.string().max(2000).default(''),
  items: z.array(itemSchema).default([]),
  status: z.enum(['selesai', 'dikirim', 'proses_cair', 'lunas', 'retur', 'batal']),
  orderStatusRaw: z.string().max(200).default(''),
  grossAmount: z.number().int().nonnegative(),
  sellerVoucher: z.number().int().nonnegative().default(0),
  refundAmount: z.number().int().nonnegative().default(0),
  adminFee: z.number().int().nonnegative().default(0),
  taxAmount: z.number().int().nonnegative().default(0),
  payoutAmount: z.number().int().nullable().default(null),
  feeIsFinal: z.boolean().default(false),
  releasedAt: z.string().nullable().default(null),
  fees: z.array(feeSchema).default([]),
});

export const incomeSchema = z.object({
  orderNo: z.string().min(1).max(100),
  orderDate: z.string().nullable().default(null),
  releasedAt: z.string().nullable().default(null),
  grossAmount: z.number().int().nonnegative(),
  sellerVoucher: z.number().int().nonnegative().default(0),
  refundAmount: z.number().int().nonnegative().default(0),
  payoutAmount: z.number().int().nonnegative(),
  status: z.enum(['selesai', 'dikirim', 'proses_cair', 'lunas', 'retur', 'batal']),
  fees: z.array(feeSchema).default([]),
  note: z.string().max(500).optional(),
});

export const confirmSchema = z.object({
  channel: z.enum(['shopee', 'lazada', 'web', 'whatsapp']),
  kind: z.enum(['orders', 'income']),
  filename: z.string().min(1).max(300),
  mapping: z.record(z.string(), z.string()).default({}),
  note: z.string().max(500).default(''),
  rows: z.array(z.union([orderSchema, incomeSchema])).max(20000),
  unmatched: z.array(incomeSchema).max(20000).default([]),
});

export const undoSchema = z.object({ batchId: z.number().int().positive() });
