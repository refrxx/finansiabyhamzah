import type { APIRoute } from 'astro';
import { eq } from 'drizzle-orm';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody, str } from '../../../lib/api';
import { parseDate, todayISO } from '../../../lib/date';
import { parseAmount } from '../../../lib/money';

export const prerender = false;

export const PATCH: APIRoute = async ({ request, params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    const db = getDb();
    const [run] = await db.select().from(schema.payrollRuns).where(eq(schema.payrollRuns.id, id)).limit(1);
    if (!run) return fail('Payroll tidak ditemukan.', 404);
    const body = await readBody(request);

    if (str(body.action) === 'cairkan') {
      if (run.status === 'dicairkan') return fail('Payroll sudah dicairkan.');
      await db.update(schema.payrollRuns).set({
        status: 'dicairkan',
        paidAt: parseDate(str(body.paidAt)) ?? todayISO(),
      }).where(eq(schema.payrollRuns.id, id));
      return json({ ok: true, status: 'dicairkan' });
    }

    const items = await db.select().from(schema.payrollItems).where(eq(schema.payrollItems.runId, id));
    const incoming = Array.isArray(body.items) ? body.items as Record<string, unknown>[] : [];
    let total = 0;
    for (const item of items) {
      const update = incoming.find((x) => Number(x.employeeId) === item.employeeId);
      if (!update) {
        total += item.net;
        continue;
      }
      const base = update.base === undefined ? item.base : parseAmount(str(update.base));
      const allowance = update.allowance === undefined ? item.allowance : parseAmount(str(update.allowance));
      const deduction = update.deduction === undefined ? item.deduction : parseAmount(str(update.deduction));
      const net = Math.max(0, base + allowance - deduction);
      total += net;
      await db.update(schema.payrollItems).set({
        base, allowance, deduction, net,
        headcount: update.headcount === undefined ? item.headcount : Math.max(1, Number(update.headcount) || 1),
      }).where(eq(schema.payrollItems.id, item.id));
    }
    await db.update(schema.payrollRuns).set({
      total,
      transferDate: parseDate(str(body.transferDate)) ?? run.transferDate,
    }).where(eq(schema.payrollRuns.id, id));
    return json({ ok: true, total });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal mengubah payroll.');
  }
};

export const DELETE: APIRoute = async ({ params }) => {
  try {
    const id = Number(params.id);
    if (!Number.isInteger(id)) return fail('ID tidak valid.');
    await getDb().delete(schema.payrollRuns).where(eq(schema.payrollRuns.id, id));
    return json({ ok: true });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal menghapus payroll.');
  }
};
