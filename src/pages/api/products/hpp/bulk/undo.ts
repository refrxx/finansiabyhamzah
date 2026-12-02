import type { APIRoute } from 'astro';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { fail, json, readBody } from '../../../../../lib/api';
import { nowTimestamp } from '../../../../../lib/date';
import { runBatch } from '../../../../../lib/db/batch';
import { getDb } from '../../../../../lib/db/client';

export const prerender = false;

const bodySchema = z.object({ logId: z.number().int().positive() });
type Row = Record<string, unknown>;

export const POST: APIRoute = async (context) => {
  if (!context.locals.authenticated) return fail('Belum login.', 401);
  const parsed = bodySchema.safeParse(await readBody(context.request));
  if (!parsed.success) return fail('ID log edit tidak valid.');

  const db = getDb();
  const [log, items] = await Promise.all([
    db.get<Row>(sql`SELECT id, undone_at FROM cost_edit_log WHERE id = ${parsed.data.logId}`),
    db.all<Row>(sql`SELECT * FROM cost_edit_items WHERE log_id = ${parsed.data.logId}`),
  ]);
  if (!log) return fail('Log edit tidak ditemukan.', 404);
  if (log.undone_at) return fail('Perubahan ini sudah diurungkan.');
  if (!items.length) return fail('Tidak ada perubahan dalam log ini.');

  const timestamp = nowTimestamp();
  const statements: SQL[] = items.map((item) => sql`
    UPDATE product_hpp
    SET hpp = ${Number(item.hpp_before)},
        units_override = ${item.units_override_before == null ? null : Number(item.units_override_before)},
        updated_at = ${String(item.updated_at_before)}
    WHERE product_key = ${String(item.product_key)}
  `);
  statements.push(sql`UPDATE cost_edit_log SET undone_at = ${timestamp} WHERE id = ${parsed.data.logId}`);
  await runBatch(statements);
  return json({ ok: true, logId: parsed.data.logId, restored: items.length });
};
