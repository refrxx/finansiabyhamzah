import { sql, type SQL } from 'drizzle-orm';
import { runBatch } from '../db/batch';
import { getDb, schema } from '../db/client';
import { nowTimestamp } from '../date';
import { parseItemsDesc } from '../products';
import { getProductHppMap, masterStatements, orderItemStatements } from '../products-db';
import type { Channel, ImportKind, IncomeInput, Mapping, OrderInput } from './types';

type Row = Record<string, unknown>;
type ItemSnapshot = { name: string; variation: string; qty: number; lineTotal: number; hpp: number };
type Change =
  | { type: 'insert'; orderId: number }
  | {
      type: 'update';
      orderId: number;
      before: Record<string, unknown>;
      feesBefore: { feeKey: string; amount: number }[];
      itemsBefore: ItemSnapshot[];
    };

export type ApplyResult = {
  batchId: number;
  inserted: number;
  updated: number;
  skipped: number;
  unmatched: number;
};

const num = (value: unknown) => Number(value ?? 0);
const str = (value: unknown) => (value == null ? '' : String(value));
const itemLines = (order: OrderInput) => (order.items.length ? order.items : parseItemsDesc(order.itemsDesc));

function snapshot(row: Row): Record<string, unknown> {
  return {
    orderDate: str(row.order_date),
    customerName: str(row.customer_name),
    itemsDesc: str(row.items_desc),
    status: str(row.status),
    orderStatusRaw: row.order_status_raw == null ? null : str(row.order_status_raw),
    grossAmount: num(row.gross_amount),
    sellerVoucher: num(row.seller_voucher),
    refundAmount: num(row.refund_amount),
    adminFee: num(row.admin_fee),
    taxAmount: num(row.tax_amount),
    payoutAmount: row.payout_amount == null ? null : num(row.payout_amount),
    feeIsFinal: Boolean(row.fee_is_final),
    releasedAt: row.released_at == null ? null : str(row.released_at),
    importBatchId: row.import_batch_id == null ? null : num(row.import_batch_id),
  };
}

function chunks<T>(items: T[], size: number): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

/** D1 tidak punya BEGIN/COMMIT; satu db.batch() adalah satu transaksi atomik. */
export async function applyImport(
  channel: Channel,
  kind: ImportKind,
  filename: string,
  rows: (OrderInput | IncomeInput)[],
  mapping: Mapping,
  note = '',
): Promise<ApplyResult> {
  const db = getDb();
  const timestamp = nowTimestamp();
  const since = new Date(Date.now() - 90 * 86400000).toISOString().slice(0, 10);

  // Semua pembacaan terjadi sebelum batch; di dalam batch hanya ada penulisan.
  const [idRow, orderIdRow, existingRows, feeRows, itemRows, ratioRows, hppMap] = await Promise.all([
    db.get<Row>(sql`SELECT COALESCE(MAX(id), 0) + 1 AS id FROM import_batches`),
    db.get<Row>(sql`SELECT COALESCE(MAX(id), 0) + 1 AS id FROM sales_orders`),
    db.all<Row>(sql`SELECT * FROM sales_orders WHERE channel = ${channel}`),
    db.all<Row>(sql`
      SELECT f.order_id AS order_id, f.fee_key AS fee_key, f.amount AS amount
      FROM sales_order_fees f JOIN sales_orders o ON o.id = f.order_id
      WHERE o.channel = ${channel}
    `),
    db.all<Row>(sql`SELECT * FROM sales_order_items`),
    db.all<Row>(sql`
      SELECT channel, COALESCE(SUM(admin_fee), 0) AS fee, COALESCE(SUM(gross_amount), 0) AS base
      FROM sales_orders
      WHERE channel IN ('shopee', 'lazada') AND fee_is_final = 1 AND status <> 'batal'
        AND order_date >= ${since}
      GROUP BY channel
    `),
    getProductHppMap(),
  ]);

  const batchId = num(idRow?.id);
  let nextOrderId = num(orderIdRow?.id);
  const existing = new Map(existingRows.map((r) => [str(r.order_no), r]));
  const feesByOrder = new Map<number, { feeKey: string; amount: number }[]>();
  for (const row of feeRows) {
    const list = feesByOrder.get(num(row.order_id)) ?? [];
    list.push({ feeKey: str(row.fee_key), amount: num(row.amount) });
    feesByOrder.set(num(row.order_id), list);
  }
  const itemsByOrder = new Map<number, ItemSnapshot[]>();
  for (const row of itemRows) {
    const id = num(row.order_id);
    const list = itemsByOrder.get(id) ?? [];
    list.push({
      name: str(row.product_name),
      variation: str(row.variant_raw),
      qty: num(row.qty),
      lineTotal: num(row.line_total),
      hpp: num(row.hpp),
    });
    itemsByOrder.set(id, list);
  }
  const ratios = new Map(ratioRows.map((r) => [str(r.channel), num(r.base) ? num(r.fee) / num(r.base) : 0]));
  const estimate = (gross: number) => Math.round((ratios.get(channel) ?? 0) * gross);

  const statements: SQL[] = [sql`
    INSERT INTO import_batches (id, channel, kind, filename, created_at)
    VALUES (${batchId}, ${channel}, ${kind}, ${filename}, ${timestamp})
  `];
  if (Object.keys(mapping).length) {
    const json = JSON.stringify(mapping);
    statements.push(sql`
      INSERT INTO import_mappings (channel, kind, mapping_json, updated_at)
      VALUES (${channel}, ${kind}, ${json}, ${timestamp})
      ON CONFLICT(channel, kind) DO UPDATE SET mapping_json = excluded.mapping_json, updated_at = excluded.updated_at
    `);
  }

  const changes: Change[] = [];
  const unmatchedInserts: { orderNo: string; raw: string }[] = [];
  const resolveNos: string[] = [];
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let unmatched = 0;

  for (const item of rows) {
    if (!item.orderNo) {
      skipped++;
      continue;
    }
    const prior = existing.get(item.orderNo);

    if (kind === 'orders') {
      const order = item as OrderInput;
      if (order.status === 'batal') order.feeIsFinal = true;
      const fee = order.feeIsFinal ? order.adminFee : estimate(order.grossAmount);
      if (prior) {
        const id = num(prior.id);
        changes.push({
          type: 'update', orderId: id, before: snapshot(prior),
          feesBefore: feesByOrder.get(id) ?? [], itemsBefore: itemsByOrder.get(id) ?? [],
        });
        statements.push(sql`
          UPDATE sales_orders SET
            order_date = ${order.orderDate || str(prior.order_date)},
            customer_name = ${order.customerName || str(prior.customer_name)},
            items_desc = ${order.itemsDesc || str(prior.items_desc)},
            status = ${order.status},
            order_status_raw = ${order.orderStatusRaw || (prior.order_status_raw == null ? null : str(prior.order_status_raw))},
            gross_amount = ${order.grossAmount},
            seller_voucher = ${order.sellerVoucher},
            refund_amount = ${order.refundAmount},
            admin_fee = ${fee},
            fee_is_final = ${order.feeIsFinal ? 1 : 0},
            source = 'import', import_batch_id = ${batchId}
          WHERE id = ${id}
        `);
        const lines = itemLines(order);
        statements.push(...orderItemStatements(id, lines, timestamp, hppMap), ...masterStatements(lines, 'import', timestamp));
        updated++;
      } else {
        const id = nextOrderId++;
        statements.push(sql`
          INSERT INTO sales_orders
            (id, channel, order_no, order_date, customer_name, items_desc, status, order_status_raw,
             gross_amount, seller_voucher, refund_amount, admin_fee, tax_amount, payout_amount,
             fee_is_final, released_at, source, import_batch_id, created_at)
          VALUES
            (${id}, ${channel}, ${item.orderNo}, ${order.orderDate}, ${order.customerName}, ${order.itemsDesc},
             ${order.status}, ${order.orderStatusRaw || null}, ${order.grossAmount}, ${order.sellerVoucher},
             ${order.refundAmount}, ${fee}, ${order.taxAmount}, ${order.payoutAmount},
             ${order.feeIsFinal ? 1 : 0}, ${order.releasedAt}, 'import', ${batchId}, ${timestamp})
        `);
        changes.push({ type: 'insert', orderId: id });
        const lines = itemLines(order);
        statements.push(...orderItemStatements(id, lines, timestamp, hppMap), ...masterStatements(lines, 'import', timestamp));
        inserted++;
      }
      continue;
    }

    const income = item as IncomeInput;
    if (!prior) {
      unmatchedInserts.push({ orderNo: item.orderNo, raw: JSON.stringify(income) });
      unmatched++;
      continue;
    }
    const id = num(prior.id);
    changes.push({
      type: 'update', orderId: id, before: snapshot(prior),
      feesBefore: feesByOrder.get(id) ?? [], itemsBefore: itemsByOrder.get(id) ?? [],
    });
    const adminFee = Math.max(0, income.grossAmount - income.refundAmount - income.sellerVoucher - income.payoutAmount);
    const taxAmount = income.fees.filter((f) => /pph|pajak/i.test(f.feeKey)).reduce((sum, f) => sum + f.amount, 0);
    statements.push(sql`
      UPDATE sales_orders SET
        gross_amount = ${income.grossAmount || num(prior.gross_amount)},
        refund_amount = ${income.refundAmount}, seller_voucher = ${income.sellerVoucher},
        payout_amount = ${income.payoutAmount}, admin_fee = ${adminFee}, tax_amount = ${taxAmount},
        fee_is_final = 1, released_at = ${income.releasedAt}, status = ${income.status},
        order_date = ${income.orderDate || str(prior.order_date)}, import_batch_id = ${batchId}
      WHERE id = ${id}
    `);
    statements.push(sql`DELETE FROM sales_order_fees WHERE order_id = ${id}`);
    const aggregated = new Map<string, number>();
    for (const fee of income.fees) aggregated.set(fee.feeKey, (aggregated.get(fee.feeKey) ?? 0) + fee.amount);
    for (const [feeKey, amount] of aggregated) {
      statements.push(sql`INSERT INTO sales_order_fees (order_id, fee_key, amount) VALUES (${id}, ${feeKey}, ${amount})`);
    }
    resolveNos.push(item.orderNo);
    updated++;
  }

  for (const item of unmatchedInserts) {
    statements.push(sql`
      INSERT INTO unmatched_income (batch_id, channel, order_no, raw_json, resolved_at)
      VALUES (${batchId}, ${channel}, ${item.orderNo}, ${item.raw}, NULL)
    `);
  }
  for (const group of chunks(resolveNos, 90)) {
    const list = sql.join(group.map((no) => sql`${no}`), sql`, `);
    statements.push(sql`
      UPDATE unmatched_income SET resolved_at = ${timestamp}
      WHERE channel = ${channel} AND order_no IN (${list})
    `);
  }
  const changesJson = JSON.stringify({ note, changes });
  statements.push(sql`
    UPDATE import_batches SET
      row_total = ${rows.length}, row_inserted = ${inserted}, row_updated = ${updated},
      row_skipped = ${skipped}, row_unmatched = ${unmatched}, changes_json = ${changesJson}
    WHERE id = ${batchId}
  `);

  await runBatch(statements);
  return { batchId, inserted, updated, skipped, unmatched };
}

/** Kembalikan state sebelum batch. Baris baru dihapus, baris lama dikembalikan. */
export async function undoImport(batchId: number): Promise<void> {
  const db = getDb();
  const [batch] = await db.select().from(schema.importBatches).where(sql`id = ${batchId}`);
  if (!batch) throw new Error('Batch tidak ditemukan.');
  if (batch.undoneAt) throw new Error('Batch sudah pernah di-undo.');

  const parsed = JSON.parse(batch.changesJson || '[]') as Change[] | { changes?: Change[] };
  const changes: Change[] = Array.isArray(parsed) ? parsed : (parsed.changes ?? []);
  const timestamp = nowTimestamp();
  const statements: SQL[] = [];
  const insertedIds = changes.filter((c) => c.type === 'insert').map((c) => c.orderId);
  for (const group of chunks(insertedIds, 90)) {
    const list = sql.join(group.map((id) => sql`${id}`), sql`, `);
    statements.push(sql`DELETE FROM sales_orders WHERE id IN (${list})`);
  }

  for (const change of [...changes].reverse()) {
    if (change.type === 'insert') continue;
    const before = change.before;
    statements.push(sql`
      UPDATE sales_orders SET
        order_date = ${str(before.orderDate)}, customer_name = ${str(before.customerName)},
        items_desc = ${str(before.itemsDesc)}, status = ${before.status},
        order_status_raw = ${before.orderStatusRaw == null ? null : str(before.orderStatusRaw)},
        gross_amount = ${num(before.grossAmount)}, seller_voucher = ${num(before.sellerVoucher)},
        refund_amount = ${num(before.refundAmount)}, admin_fee = ${num(before.adminFee)},
        tax_amount = ${num(before.taxAmount)},
        payout_amount = ${before.payoutAmount == null ? null : num(before.payoutAmount)},
        fee_is_final = ${before.feeIsFinal ? 1 : 0},
        released_at = ${before.releasedAt == null ? null : str(before.releasedAt)},
        import_batch_id = ${before.importBatchId == null ? null : num(before.importBatchId)}
      WHERE id = ${change.orderId}
    `);
    statements.push(sql`DELETE FROM sales_order_fees WHERE order_id = ${change.orderId}`);
    for (const fee of change.feesBefore) {
      statements.push(sql`
        INSERT INTO sales_order_fees (order_id, fee_key, amount)
        VALUES (${change.orderId}, ${fee.feeKey}, ${fee.amount})
      `);
    }
    statements.push(...orderItemStatements(
      change.orderId,
      (change.itemsBefore ?? []).map((item) => ({
        name: str(item.name), variation: str(item.variation),
        qty: num(item.qty), lineTotal: num(item.lineTotal), hpp: num(item.hpp),
      })),
      timestamp,
    ));
  }

  statements.push(sql`DELETE FROM unmatched_income WHERE batch_id = ${batchId}`);
  statements.push(sql`UPDATE import_batches SET undone_at = ${timestamp} WHERE id = ${batchId}`);
  await runBatch(statements);
}
