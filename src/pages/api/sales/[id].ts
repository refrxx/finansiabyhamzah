import type { APIRoute } from 'astro';
import { eq, sql, type SQL } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { runBatch } from '../../../lib/db/batch';
import { json, fail, readBody, str } from '../../../lib/api';
import { nowTimestamp, parseDate } from '../../../lib/date';
import { parseAmount } from '../../../lib/money';
import { buildItemsDesc, parseItemsDesc, type ProductLine } from '../../../lib/products';
import { getProductHppMap, orderItemStatements, upsertProductHppStatements } from '../../../lib/products-db';
import type { Channel } from '../../../lib/import/types';

export const prerender = false;

type Body = Record<string, unknown>;

function salesValues(input: Body, channel: string) {
  const orderDate = parseDate(str(input.orderDate));
  if (!orderDate) throw new Error('Tanggal order wajib diisi.');
  const orderNo = str(input.orderNo);
  if (!orderNo) throw new Error('Nomor order wajib diisi.');
  const gross = parseAmount(str(input.grossAmount));
  const adminFee = parseAmount(str(input.adminFee));
  const refundAmount = parseAmount(str(input.refundAmount));
  const sellerVoucher = parseAmount(str(input.sellerVoucher));
  const taxAmount = parseAmount(str(input.taxAmount));
  const payout = str(input.payoutAmount);
  const automatic = input.automaticPayout === true || input.automaticPayout === 'on' || input.automaticPayout === 'true';
  const requestedStatus = str(input.status) || 'selesai';

  return {
    channel: channel as Channel,
    orderNo,
    orderDate,
    customerName: str(input.customerName).slice(0, 200),
    itemsDesc: str(input.itemsDesc).slice(0, 2000),
    status: (['selesai', 'dikirim', 'proses_cair', 'lunas', 'retur', 'batal'].includes(requestedStatus)
      ? requestedStatus
      : 'selesai') as 'selesai',
    orderStatusRaw: str(input.orderStatusRaw) || null,
    grossAmount: gross,
    sellerVoucher,
    refundAmount,
    adminFee: automatic ? Math.max(0, gross - sellerVoucher - refundAmount - parseAmount(payout)) : adminFee,
    taxAmount,
    payoutAmount: payout ? parseAmount(payout) : null,
    feeIsFinal: !automatic,
    releasedAt: parseDate(str(input.releasedAt)),
  };
}

export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return fail('ID tidak valid.');
  const db = getDb();
  const [order] = await db.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, id)).limit(1);
  if (!order) return fail('Order tidak ditemukan.', 404);
  const [fees, items] = await Promise.all([
    db.select().from(schema.salesOrderFees).where(eq(schema.salesOrderFees.orderId, id)),
    db.select().from(schema.salesOrderItems).where(eq(schema.salesOrderItems.orderId, id)),
  ]);
  return json({
    order,
    fees,
    items: items.map((item) => ({ ...item, variation: item.variantRaw })),
  });
};

export const PATCH: APIRoute = async ({ request, params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    const db = getDb();
    const [existing] = await db.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, id)).limit(1);
    if (!existing) return fail('Order tidak ditemukan.', 404);
    const body = await readBody(request);
    const values = salesValues({ ...existing, ...body }, str(body.channel) || existing.channel);
    const qty = Math.max(1, Math.trunc(parseAmount(str(body.qty))) || 1);
    const hppUnit = Math.max(0, parseAmount(str(body.hppUnit)));
    const lines: ProductLine[] = parseItemsDesc(values.itemsDesc);
    if (lines.length) lines[0] = { ...lines[0], qty, lineTotal: qty * hppUnit, hpp: hppUnit > 0 ? hppUnit : undefined };
    else if (values.itemsDesc) lines.push({ name: values.itemsDesc, variation: '', qty, lineTotal: qty * hppUnit, hpp: hppUnit > 0 ? hppUnit : undefined });
    values.itemsDesc = buildItemsDesc(lines);

    const timestamp = nowTimestamp();
    const hppMap = await getProductHppMap();
    const statements: SQL[] = [sql`
      UPDATE sales_orders SET
        channel = ${values.channel}, order_no = ${values.orderNo}, order_date = ${values.orderDate},
        customer_name = ${values.customerName}, items_desc = ${values.itemsDesc}, status = ${values.status},
        order_status_raw = ${values.orderStatusRaw}, gross_amount = ${values.grossAmount},
        seller_voucher = ${values.sellerVoucher}, refund_amount = ${values.refundAmount},
        admin_fee = ${values.adminFee}, tax_amount = ${values.taxAmount},
        payout_amount = ${values.payoutAmount}, fee_is_final = ${values.feeIsFinal ? 1 : 0},
        released_at = ${values.releasedAt}, import_batch_id = NULL
      WHERE id = ${id}
    `];
    statements.push(...orderItemStatements(id, lines, timestamp, hppMap));
    if (hppUnit > 0 && lines.length) {
      statements.push(...upsertProductHppStatements(
        lines.map((line) => ({ name: line.name, variation: line.variation, hpp: hppUnit })),
        'manual', timestamp,
      ));
    }
    await runBatch(statements);
    return json({ ok: true, id });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menyimpan.');
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    const db = getDb();
    const [existing] = await db.select().from(schema.salesOrders).where(eq(schema.salesOrders.id, id)).limit(1);
    if (!existing) return fail('Order tidak ditemukan.', 404);
    if (existing.source === 'manual') {
      await db.delete(schema.salesOrders).where(eq(schema.salesOrders.id, id));
    } else {
      await db.update(schema.salesOrders).set({ status: 'batal', importBatchId: null })
        .where(eq(schema.salesOrders.id, id));
    }
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menghapus order.');
  }
};
