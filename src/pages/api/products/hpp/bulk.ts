import type { APIRoute } from 'astro';
import { sql, type SQL } from 'drizzle-orm';
import { z } from 'zod';
import { fail, json, readBody } from '../../../../lib/api';
import { nowTimestamp } from '../../../../lib/date';
import { runBatch } from '../../../../lib/db/batch';
import { getDb } from '../../../../lib/db/client';
import {
  filterHppProducts,
  normalizeHppFilter,
  planBulkEdit,
  type BulkScope,
} from '../../../../lib/hpp-bulk';
import { getHppProducts } from '../../../../lib/queries';

export const prerender = false;

const bodySchema = z.object({
  scope: z.enum(['selected', 'filter']).default('filter'),
  keys: z.array(z.string().max(500)).max(5000).default([]),
  filter: z.record(z.string(), z.unknown()).default({}),
  editHpp: z.boolean().default(true),
  editUnits: z.boolean().default(false),
  hppValue: z.number().int().nonnegative().nullable().default(null),
  unitsValue: z.number().int().nonnegative().nullable().default(null),
  allVariants: z.boolean().default(false),
  overwrite: z.boolean().default(false),
});

type Row = Record<string, unknown>;

export const POST: APIRoute = async (context) => {
  if (!context.locals.authenticated) return fail('Belum login.', 401);
  const parsed = bodySchema.safeParse(await readBody(context.request));
  if (!parsed.success) return fail('Data edit massal tidak valid.');

  const body = parsed.data;
  let plan;
  try {
    const products = await getHppProducts();
    const filter = normalizeHppFilter(body.filter);
    const filtered = filterHppProducts(products, filter);
    plan = planBulkEdit({
      products,
      filtered,
      keys: body.keys,
      scope: body.scope as BulkScope,
      editHpp: body.editHpp,
      editUnits: body.editUnits,
      hppValue: body.hppValue,
      unitsValue: body.unitsValue,
      allVariants: body.allVariants,
      overwrite: body.overwrite,
    });
  } catch (error) {
    return fail(error instanceof Error ? error.message : 'Cakupan edit tidak valid.');
  }

  if (!plan.changes.length) return fail('Tidak ada baris yang diubah. Periksa cakupan dan nilai baru.');

  const timestamp = nowTimestamp();
  const idRow = await getDb().get<Row>(sql`SELECT COALESCE(MAX(id), 0) + 1 AS id FROM cost_edit_log`);
  const logId = Number(idRow?.id ?? 0);
  const statements: SQL[] = [sql`
    INSERT INTO cost_edit_log
      (id, created_at, scope, filter_json, keys_json, edit_hpp, edit_units, hpp_value, units_value,
       all_variants, overwrite, changed_count, skipped_count)
    VALUES
      (${logId}, ${timestamp}, ${body.scope}, ${JSON.stringify(normalizeHppFilter(body.filter))},
       ${JSON.stringify(body.keys)}, ${body.editHpp ? 1 : 0}, ${body.editUnits ? 1 : 0},
       ${body.hppValue}, ${body.unitsValue}, ${body.allVariants ? 1 : 0}, ${body.overwrite ? 1 : 0},
       ${plan.changes.length}, ${plan.skipped})
  `];

  for (const change of plan.changes) {
    statements.push(sql`
      INSERT INTO cost_edit_items
        (log_id, product_key, hpp_before, hpp_after, units_before, units_after,
         units_override_before, units_override_after, updated_at_before)
      VALUES
        (${logId}, ${change.productKey}, ${change.hppBefore}, ${change.hppAfter},
         ${change.unitsBefore}, ${change.unitsAfter}, ${change.unitsOverrideBefore},
         ${change.unitsOverrideAfter}, ${change.updatedAtBefore})
    `);
    statements.push(body.editUnits
      ? sql`
          UPDATE product_hpp
          SET hpp = ${change.hppAfter}, units_override = ${change.unitsOverrideAfter}, updated_at = ${timestamp}
          WHERE product_key = ${change.productKey}
        `
      : sql`
          UPDATE product_hpp
          SET hpp = ${change.hppAfter}, updated_at = ${timestamp}
          WHERE product_key = ${change.productKey}
        `);
  }

  await runBatch(statements);
  return json({
    ok: true,
    logId,
    updatedAt: timestamp,
    changed: plan.changes.length,
    skipped: plan.skipped,
    extra: plan.extra,
    changes: plan.changes,
  });
};
