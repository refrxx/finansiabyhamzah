import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody } from '../../../lib/api';
import { parsePurchaseInput, PurchaseInputError, toPurchaseInput } from '../../../lib/purchases';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return fail('ID tidak valid.');
  const [purchase] = await getDb().select().from(schema.purchases).where(eq(schema.purchases.id, id)).limit(1);
  if (!purchase) return fail('Pembelian tidak ditemukan.', 404);
  return json({ purchase });
};

export const PATCH: APIRoute = async ({ request, params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    const db = getDb();
    const [existing] = await db.select().from(schema.purchases).where(eq(schema.purchases.id, id)).limit(1);
    if (!existing) return fail('Pembelian tidak ditemukan.', 404);

    const input = parsePurchaseInput(await readBody(request), toPurchaseInput(existing));
    const [duplicate] = await db.select({ id: schema.purchases.id })
      .from(schema.purchases)
      .where(eq(schema.purchases.poNo, input.orderNo))
      .limit(1);
    if (duplicate && duplicate.id !== id) return fail('No. order sudah tercatat.', 409);

    await db.update(schema.purchases).set({
      poNo: input.orderNo,
      supplier: input.supplier,
      itemsDesc: input.itemsDesc,
      qty: input.qty,
      purchaseVia: input.purchaseVia,
      paymentVia: input.paymentVia,
      purchaseDate: input.purchaseDate,
      total: input.total,
    }).where(eq(schema.purchases.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(
      error instanceof PurchaseInputError ? error.message : 'Gagal mengubah pembelian.',
      error instanceof PurchaseInputError ? 400 : 500,
    );
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    await getDb().delete(schema.purchases).where(eq(schema.purchases.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menghapus pembelian.');
  }
};
