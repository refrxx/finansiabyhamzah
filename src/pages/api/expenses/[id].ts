import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody, str } from '../../../lib/api';
import { parseDate } from '../../../lib/date';
import { parseAmount } from '../../../lib/money';

export const prerender = false;

const CATEGORIES = ['iklan', 'operasional_gudang', 'lainnya'] as const;
type Category = (typeof CATEGORIES)[number];

export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return fail('ID tidak valid.');
  const [expense] = await getDb().select().from(schema.expenses).where(eq(schema.expenses.id, id)).limit(1);
  if (!expense) return fail('Biaya tidak ditemukan.', 404);
  return json({ expense });
};

export const PATCH: APIRoute = async ({ request, params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    const db = getDb();
    const [existing] = await db.select().from(schema.expenses).where(eq(schema.expenses.id, id)).limit(1);
    if (!existing) return fail('Biaya tidak ditemukan.', 404);

    const body = await readBody(request);
    const categoryInput = str(body.category);
    const category = (CATEGORIES.includes(categoryInput as Category)
      ? categoryInput
      : existing.category) as Category;

    await db.update(schema.expenses).set({
      date: parseDate(str(body.date)) ?? existing.date,
      category,
      description: str(body.description).slice(0, 500),
      amount: parseAmount(str(body.amount)),
    }).where(eq(schema.expenses.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal mengubah biaya.');
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    await getDb().delete(schema.expenses).where(eq(schema.expenses.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menghapus biaya.');
  }
};
