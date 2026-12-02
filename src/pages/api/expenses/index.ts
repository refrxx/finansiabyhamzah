import type { APIRoute } from 'astro';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody, str } from '../../../lib/api';
import { nowTimestamp, parseDate, todayISO } from '../../../lib/date';
import { parseAmount } from '../../../lib/money';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await readBody(request);
    const category = (['iklan', 'operasional_gudang', 'lainnya'].includes(str(body.category))
      ? str(body.category)
      : 'lainnya') as 'iklan';
    const created = await getDb().insert(schema.expenses).values({
      date: parseDate(str(body.date)) ?? todayISO(),
      category,
      description: str(body.description).slice(0, 500),
      amount: parseAmount(str(body.amount)),
      createdAt: nowTimestamp(),
    }).returning();
    return json({ ok: true, id: created[0].id });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menyimpan biaya.');
  }
};
