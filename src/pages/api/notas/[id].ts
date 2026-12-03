import type { APIRoute } from 'astro';
import { and, eq, ne } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody } from '../../../lib/api';
import { nowTimestamp } from '../../../lib/date';
import { parseNotaInput, NotaInputError, computeNotaTotals } from '../../../lib/notas';
import { getNotaDetail } from '../../../lib/queries';

export const prerender = false;

function parseId(params: Record<string, string | undefined>): number | null {
  const id = Number(params.id);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export const GET: APIRoute = async ({ params }) => {
  try {
    const id = parseId(params);
    if (!id) return fail('ID nota tidak valid.');
    const detail = await getNotaDetail(id);
    if (!detail) return fail('Nota tidak ditemukan.', 404);
    const totals = computeNotaTotals({
      items: detail.items.map((it) => ({
        name: it.name,
        variant: it.variant,
        qty: it.qty,
        unit: it.unit,
        price: it.price,
        discount: it.discount,
      })),
      shipping: detail.nota.shipping,
      deposit: detail.nota.deposit,
    });
    return json({ ...detail, totals });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal memuat nota.', 500);
  }
};

export const PUT: APIRoute = async ({ params, request }) => {
  try {
    const id = parseId(params);
    if (!id) return fail('ID nota tidak valid.');
    const input = parseNotaInput(await readBody(request));
    const db = getDb();

    const [existing] = await db.select({ id: schema.notas.id }).from(schema.notas).where(eq(schema.notas.id, id)).limit(1);
    if (!existing) return fail('Nota tidak ditemukan.', 404);

    const [duplicate] = await db.select({ id: schema.notas.id })
      .from(schema.notas)
      .where(and(eq(schema.notas.notaNo, input.notaNo), ne(schema.notas.id, id)))
      .limit(1);
    if (duplicate) return fail('No. nota sudah tercatat.', 409);

    const ts = nowTimestamp();
    await db.update(schema.notas).set({
      notaNo: input.notaNo,
      customerName: input.customerName,
      whatsapp: input.whatsapp,
      address: input.address,
      orderDate: input.orderDate,
      issuedDate: input.issuedDate,
      courier: input.courier,
      paymentMethod: input.paymentMethod,
      bankName: input.bankName,
      bankAccount: input.bankAccount,
      shipping: input.shipping,
      deposit: input.deposit,
      note: input.note,
      updatedAt: ts,
    }).where(eq(schema.notas.id, id));

    await db.delete(schema.notaItems).where(eq(schema.notaItems.notaId, id));
    if (input.items.length) {
      await db.insert(schema.notaItems).values(input.items.map((it, idx) => ({
        notaId: id,
        sortOrder: idx,
        name: it.name,
        variant: it.variant,
        qty: it.qty,
        unit: it.unit,
        price: it.price,
        discount: it.discount,
      })));
    }

    const totals = computeNotaTotals(input);
    return json({ ok: true, id, notaNo: input.notaNo, totals });
  } catch (error) {
    return fail(
      error instanceof NotaInputError ? error.message : 'Gagal menyimpan nota.',
      error instanceof NotaInputError ? 400 : 500,
    );
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = parseId(params);
    if (!id) return fail('ID nota tidak valid.');
    const db = getDb();
    const [existing] = await db.select({ id: schema.notas.id }).from(schema.notas).where(eq(schema.notas.id, id)).limit(1);
    if (!existing) return fail('Nota tidak ditemukan.', 404);
    await db.delete(schema.notas).where(eq(schema.notas.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menghapus nota.', 500);
  }
};
