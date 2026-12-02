import type { APIRoute } from 'astro';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody, str } from '../../../lib/api';
import { nowTimestamp } from '../../../lib/date';
import { parseAmount } from '../../../lib/money';

export const prerender = false;

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await readBody(request);
    const name = str(body.name);
    if (!name) return fail('Nama karyawan wajib diisi.');
    const created = await getDb().insert(schema.employees).values({
      name: name.slice(0, 200),
      role: str(body.role).slice(0, 200),
      baseSalary: parseAmount(str(body.baseSalary)),
      allowance: parseAmount(str(body.allowance)),
      headcount: Math.max(1, Number(body.headcount) || 1),
      isActive: !(body.isActive === false || body.isActive === 'false'),
      createdAt: nowTimestamp(),
    }).returning();
    return json({ ok: true, id: created[0].id });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menyimpan karyawan.');
  }
};
