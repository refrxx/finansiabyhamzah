import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody } from '../../../lib/api';
import { nowTimestamp } from '../../../lib/date';
import { parseNotaInput, NotaInputError, computeNotaTotals } from '../../../lib/notas';
import { getNotasList } from '../../../lib/queries';

export const prerender = false;

export const GET: APIRoute = async () => {
  try {
    const rows = await getNotasList();
    return json({ rows });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal memuat nota.', 500);
  }
};

export const POST: APIRoute = async ({ request }) => {
  try {
    const input = parseNotaInput(await readBody(request));
    const db = getDb();

    const [duplicate] = await db.select({ id: schema.notas.id })
      .from(schema.notas)
      .where(eq(schema.notas.notaNo, input.notaNo))
      .limit(1);
    if (duplicate) return fail('No. nota sudah tercatat.', 409);

    const ts = nowTimestamp();
    const [created] = await db.insert(schema.notas).values({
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
      createdAt: ts,
      updatedAt: ts,
    }).returning({ id: schema.notas.id });

    if (input.items.length) {
      await db.insert(schema.notaItems).values(input.items.map((it, idx) => ({
        notaId: created.id,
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
    return json({ ok: true, id: created.id, notaNo: input.notaNo, totals }, 201);
  } catch (error) {
    return fail(
      error instanceof NotaInputError ? error.message : 'Gagal menyimpan nota.',
      error instanceof NotaInputError ? 400 : 500,
    );
  }
};
