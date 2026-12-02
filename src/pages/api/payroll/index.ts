import type { APIRoute } from 'astro';
import { getDb, schema } from '../../../lib/db/client';
import { fail, json, readBody, str } from '../../../lib/api';
import { nowTimestamp, parseDate } from '../../../lib/date';
import { parseAmount } from '../../../lib/money';

export const prerender = false;

type ItemInput = { employeeId: number; base: number; allowance: number; deduction: number; net: number; headcount: number };

export const POST: APIRoute = async ({ request }) => {
  try {
    const body = await readBody(request);
    const period = str(body.period);
    if (!/^\d{4}-\d{2}$/.test(period)) return fail('Periode tidak valid.');
    const transferDate = parseDate(str(body.transferDate));
    if (!transferDate) return fail('Tanggal transfer wajib diisi.');

    const incoming = Array.isArray(body.items) ? body.items as Record<string, unknown>[] : [];
    const db = getDb();
    const items: ItemInput[] = incoming.map((item) => {
      const base = parseAmount(str(item.base));
      const allowance = parseAmount(str(item.allowance));
      const deduction = parseAmount(str(item.deduction));
      return {
        employeeId: Number(item.employeeId),
        base,
        allowance,
        deduction,
        net: Math.max(0, base + allowance - deduction),
        headcount: Math.max(1, Number(item.headcount) || 1),
      };
    }).filter((item) => Number.isInteger(item.employeeId) && item.employeeId > 0);
    if (!items.length) return fail('Pilih minimal satu karyawan.');
    const total = items.reduce((sum, item) => sum + item.net, 0);

    const created = await db.insert(schema.payrollRuns).values({
      period,
      transferDate,
      status: 'draft',
      total,
      paidAt: null,
      createdAt: nowTimestamp(),
    }).returning();
    const runId = created[0].id;
    await db.insert(schema.payrollItems).values(items.map((item) => ({ ...item, runId })));
    return json({ ok: true, id: runId, total });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Gagal membuat payroll.');
  }
};
