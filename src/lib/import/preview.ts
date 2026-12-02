import { guessMapping } from './parse';
import { GENERIC_INCOME_SYNONYMS, GENERIC_ORDER_SYNONYMS, parseGenericOrders } from './generic';
import { parseLazadaIncome, parseLazadaOrders } from './lazada';
import { parseShopeeIncome, parseShopeeOrders } from './shopee';
import type { Channel, ImportKind, ImportPreview, IncomeInput, Mapping, OrderInput, ProblemRow, Table } from './types';

const VERIFIED_NOTE: Record<string, string> = {
  'shopee:orders': 'Sample asli terverifikasi: 193 baris → 178 pesanan.',
  'shopee:income': 'Sample asli terverifikasi: 245 baris Order, Σ payout 24.135.779. Baris Sku diabaikan.',
  'lazada:orders': 'Sample asli terverifikasi: 6 baris → 5 pesanan. Bruto = Σ unitPrice.',
  'lazada:income': 'Sample asli terverifikasi: Σ omset 1.024.000, Σ payout 829.711.',
  'web:orders': 'Impor generik Website (belum ada sample asli).',
  'whatsapp:orders': 'Impor generik WhatsApp (biasanya cukup input manual).',
};

export function buildPreview(
  channel: Channel,
  kind: ImportKind,
  filename: string,
  tables: Table[],
  mapping: Mapping,
  existing: Set<string> | Map<string, { grossAmount: number }>,
): ImportPreview {
  const existingSet = existing instanceof Map ? new Set(existing.keys()) : existing;
  const lazadaExisting = existing instanceof Map
    ? existing
    : new Map([...existing].map((orderNo) => [orderNo, { grossAmount: 0 }]));
  let headers: string[] = [];
  let sample: string[][] = [];
  let rows: (OrderInput | IncomeInput)[] = [];
  let unmatched: IncomeInput[] = [];
  const warnings: string[] = [];

  if (kind === 'orders') {
    if (channel === 'shopee') {
      const parsed = parseShopeeOrders(tables, mapping);
      headers = parsed.headers; sample = parsed.sample; rows = parsed.rows;
      warnings.push(...parsed.warnings);
    } else if (channel === 'lazada') {
      const parsed = parseLazadaOrders(tables, mapping);
      headers = parsed.headers; sample = parsed.sample; rows = parsed.rows;
      warnings.push(...parsed.warnings);
    } else {
      const parsed = parseGenericOrders(tables[0], mapping);
      headers = parsed.headers; sample = parsed.sample; rows = parsed.rows;
    }
  } else {
    if (channel === 'whatsapp' || channel === 'web') {
      throw new Error('Website & WhatsApp tidak punya laporan income. Gunakan input manual.');
    }
    if (channel === 'shopee') {
      const parsed = parseShopeeIncome(tables, mapping, existingSet);
      headers = parsed.headers; sample = parsed.sample; rows = parsed.rows; unmatched = parsed.unmatched;
      warnings.push(...parsed.warnings);
    } else {
      const parsed = parseLazadaIncome(tables, mapping, lazadaExisting);
      headers = parsed.headers; sample = parsed.sample; rows = parsed.rows; unmatched = parsed.unmatched;
      warnings.push(...parsed.warnings);
    }
  }

  const suggestedMapping = guessMapping(headers, kind === 'orders' ? GENERIC_ORDER_SYNONYMS : GENERIC_INCOME_SYNONYMS);
  const problems: ProblemRow[] = [];
  const clean: (OrderInput | IncomeInput)[] = [];
  let insert = 0;
  let update = 0;

  for (const [index, item] of rows.entries()) {
    const reason = validate(item, kind);
    if (reason) {
      problems.push({ row: index + 1, orderNo: item.orderNo, reason });
      continue;
    }
    clean.push(item);
    if (existingSet.has(item.orderNo)) update++;
    else if (kind === 'orders') insert++;
    else if (!unmatched.some((u) => u.orderNo === item.orderNo)) unmatched.push(item as IncomeInput);
  }

  const typedRows: OrderInput[] | IncomeInput[] = kind === 'orders'
    ? clean as OrderInput[]
    : clean as IncomeInput[];

  return {
    channel, kind, filename, headers, sampleRows: sample,
    mapping: { ...suggestedMapping, ...mapping },
    suggestedMapping,
    rows: typedRows,
    counts: {
      total: rows.length + unmatched.length,
      insert,
      update,
      skip: problems.length,
      unmatched: unmatched.length,
      error: problems.length,
    },
    problems,
    unmatched,
    missingProducts: [],
    note: [VERIFIED_NOTE[`${channel}:${kind}`], ...warnings].filter(Boolean).join(' '),
  };
}

function validate(item: OrderInput | IncomeInput, kind: ImportKind): string | null {
  if (!item.orderNo) return 'No. pesanan kosong';
  if (kind === 'orders') {
    const order = item as OrderInput;
    if (!/^\d{4}-\d{2}-\d{2}/.test(order.orderDate || '')) return 'Tanggal pesanan tidak dikenal';
    if (order.grossAmount <= 0) return 'Bruto tidak valid';
    if (order.adminFee < 0 || order.adminFee > order.grossAmount) return 'Potongan di luar rentang';
  } else {
    const income = item as IncomeInput;
    if (income.payoutAmount < 0) return 'Payout negatif';
    if (income.grossAmount < 0) return 'Bruto negatif';
    if (income.fees.some((f) => !Number.isFinite(f.amount))) return 'Rincian biaya tidak valid';
  }
  return null;
}
