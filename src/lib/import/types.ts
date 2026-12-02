import type { ProductLine } from '../products';

export type Channel = 'shopee' | 'lazada' | 'web' | 'whatsapp';
export type ImportKind = 'orders' | 'income';

export type Table = {
  name: string;
  rows: string[][];
};

export type Mapping = Record<string, string>;

export type OrderInput = {
  orderNo: string;
  orderDate: string;
  customerName: string;
  itemsDesc: string;
  items: ProductLine[];
  status: 'selesai' | 'dikirim' | 'proses_cair' | 'lunas' | 'retur' | 'batal';
  orderStatusRaw: string;
  grossAmount: number;
  sellerVoucher: number;
  refundAmount: number;
  adminFee: number;
  taxAmount: number;
  payoutAmount: number | null;
  feeIsFinal: boolean;
  releasedAt: string | null;
  fees: { feeKey: string; amount: number }[];
};

export type IncomeInput = {
  orderNo: string;
  orderDate: string | null;
  releasedAt: string | null;
  grossAmount: number;
  sellerVoucher: number;
  refundAmount: number;
  payoutAmount: number;
  status: OrderInput['status'];
  fees: { feeKey: string; amount: number }[];
  note?: string;
};

export type ProblemRow = {
  row: number;
  orderNo: string;
  reason: string;
};

export type ImportPreview = {
  channel: Channel;
  kind: ImportKind;
  filename: string;
  headers: string[];
  sampleRows: string[][];
  mapping: Mapping;
  suggestedMapping: Mapping;
  rows: OrderInput[] | IncomeInput[];
  counts: { total: number; insert: number; update: number; skip: number; unmatched: number; error: number };
  problems: ProblemRow[];
  unmatched: IncomeInput[];
  missingProducts: ProductLine[];
  note: string;
};
