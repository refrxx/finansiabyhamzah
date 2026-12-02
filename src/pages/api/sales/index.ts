import type { APIRoute } from 'astro';
import { eq, sql, type SQL } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { runBatch } from '../../../lib/db/batch';
import { json, fail, readBody, str } from '../../../lib/api';
import { nowTimestamp, todayISO } from '../../../lib/date';
import { parseAmount } from '../../../lib/money';
import { buildItemsDesc, parseItemsDesc, type ProductLine } from '../../../lib/products';
import { getProductHppMap, orderItemStatements, upsertProductHppStatements } from '../../../lib/products-db';

export const prerender = false;

type Row = Record<string, unknown>;

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await readBody(request);
    const channel = str(body.channel);
    if (channel !== 'web' && channel !== 'whatsapp') return fail('Input manual hanya Web/WhatsApp.');

    const date = str(body.orderDate) || todayISO();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return fail('Tanggal tidak valid.');
    const prefix = channel === 'whatsapp' ? 'INV-WA' : 'INV-WEB';
    const stamp = date.slice(2).replace(/-/g, '');
    const db = getDb();
    const sameDay = await db.select().from(schema.salesOrders)
      .where(eq(schema.salesOrders.channel, channel));
    const next = sameDay.filter((o) => o.orderNo.startsWith(`${prefix}-${stamp}-`)).length + 1;
    const orderNo = str(body.orderNo) || `${prefix}-${stamp}-${String(next).padStart(2, '0')}`;
    const gross = parseAmount(str(body.grossAmount));
    const adminFee = parseAmount(str(body.adminFee));
    const payout = str(body.payoutAmount);
    const qty = Math.max(1, Math.trunc(parseAmount(str(body.qty))) || 1);
    const hppUnit = Math.max(0, parseAmount(str(body.hppUnit)));
    const rawDesc = str(body.itemsDesc);
    const lines: ProductLine[] = parseItemsDesc(rawDesc);
    if (lines.length) {
      lines[0] = { ...lines[0], qty, lineTotal: qty * hppUnit, hpp: hppUnit > 0 ? hppUnit : undefined };
    } else if (rawDesc) {
      lines.push({ name: rawDesc, variation: '', qty, lineTotal: qty * hppUnit, hpp: hppUnit > 0 ? hppUnit : undefined });
    }
    const itemsDesc = buildItemsDesc(lines) || rawDesc;
    const requestedStatus = str(body.status);
    const status = (['selesai', 'dikirim', 'proses_cair', 'lunas', 'retur', 'batal'].includes(requestedStatus)
      ? requestedStatus
      : 'selesai') as 'selesai';

    const timestamp = nowTimestamp();
    const hppMap = await getProductHppMap();
    const idRow = await db.get<Row>(sql`SELECT COALESCE(MAX(id), 0) + 1 AS id FROM sales_orders`);
    const id = Number(idRow?.id ?? 1);
    const statements: SQL[] = [sql`
      INSERT INTO sales_orders
        (id, channel, order_no, order_date, customer_name, items_desc, status, order_status_raw,
         gross_amount, seller_voucher, refund_amount, admin_fee, tax_amount, payout_amount,
         fee_is_final, released_at, source, import_batch_id, created_at)
      VALUES
        (${id}, ${channel}, ${orderNo}, ${date}, ${str(body.customerName).slice(0, 200)}, ${itemsDesc.slice(0, 2000)},
         ${status}, NULL, ${gross}, 0, 0, ${adminFee}, 0, ${payout ? parseAmount(payout) : null},
         1, NULL, 'manual', NULL, ${timestamp})
    `];
    statements.push(...orderItemStatements(id, lines, timestamp, hppMap));
    if (hppUnit > 0 && lines.length) {
      statements.push(...upsertProductHppStatements(
        lines.map((line) => ({ name: line.name, variation: line.variation, hpp: hppUnit })),
        'manual', timestamp,
      ));
    }
    await runBatch(statements);
    return json({ ok: true, id, orderNo });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menyimpan.');
  }
};
