import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody, str } from '../../../lib/api';
import { parseAmount } from '../../../lib/money';

export const prerender = false;

export const GET: APIRoute = async ({ params }) => {
  const id = Number(params.id);
  if (!Number.isInteger(id)) return fail('ID tidak valid.');
  const [employee] = await getDb().select().from(schema.employees).where(eq(schema.employees.id, id)).limit(1);
  if (!employee) return fail('Karyawan tidak ditemukan.', 404);
  return json({ employee });
};

export const PATCH: APIRoute = async ({ request, params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    const db = getDb();
    const [existing] = await db.select().from(schema.employees).where(eq(schema.employees.id, id)).limit(1);
    if (!existing) return fail('Karyawan tidak ditemukan.', 404);
    const body = await readBody(request);
    await db.update(schema.employees).set({
      name: str(body.name || existing.name).slice(0, 200),
      role: str(body.role ?? existing.role).slice(0, 200),
      baseSalary: body.baseSalary === undefined ? existing.baseSalary : parseAmount(str(body.baseSalary)),
      allowance: body.allowance === undefined ? existing.allowance : parseAmount(str(body.allowance)),
      headcount: body.headcount === undefined ? existing.headcount : Math.max(1, Number(body.headcount) || 1),
      isActive: body.isActive === undefined
        ? existing.isActive
        : (body.isActive === true || body.isActive === 'true' || body.isActive === 'on'),
    }).where(eq(schema.employees.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal mengubah karyawan.');
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    await getDb().delete(schema.employees).where(eq(schema.employees.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menghapus karyawan.');
  }
};
