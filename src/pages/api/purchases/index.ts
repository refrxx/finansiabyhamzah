import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody } from '../../../lib/api';
import { nowTimestamp } from '../../../lib/date';
import { parsePurchaseInput, PurchaseInputError } from '../../../lib/purchases';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const input = parsePurchaseInput(await readBody(request));
    const db = getDb();
    const [duplicate] = await db.select({ id: schema.purchases.id })
      .from(schema.purchases)
      .where(eq(schema.purchases.poNo, input.orderNo))
      .limit(1);
    if (duplicate) return fail('No. order sudah tercatat.', 409);

    const created = await db.insert(schema.purchases).values({
      poNo: input.orderNo,
      supplier: input.supplier,
      itemsDesc: input.itemsDesc,
      qty: input.qty,
      purchaseVia: input.purchaseVia,
      paymentVia: input.paymentVia,
      purchaseDate: input.purchaseDate,
      total: input.total,
      createdAt: nowTimestamp(),
    }).returning();
    return json({ ok: true, id: created[0].id, poNo: created[0].poNo });
  } catch (error) {
    return fail(
      error instanceof PurchaseInputError ? error.message : 'Gagal menyimpan pembelian.',
      error instanceof PurchaseInputError ? 400 : 500,
    );
  }
};
