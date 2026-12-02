import type { APIRoute } from 'astro';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { fail, json, readBody } from '../../../lib/api';
import { runBatch } from '../../../lib/db/batch';
import { getDb } from '../../../lib/db/client';
import { normalizeProductKey } from '../../../lib/products';
import { getProductHppMap, upsertProductHpp } from '../../../lib/products-db';
import { splitVariant } from '../../../lib/variant';

export const prerender = false;

const productSchema = z.object({
  name: z.string().min(1).max(300),
  variation: z.string().max(200).default(''),
  variantRaw: z.string().max(200).optional(),
  variant1: z.string().max(200).optional(),
  variant2: z.string().max(200).optional(),
  hpp: z.number().int().nonnegative(),
});
const bodySchema = z.object({
  products: z.array(productSchema).min(1).max(500),
  overwrite: z.boolean().optional().default(false),
  batchId: z.number().int().positive().optional(),
});

type Row = Record<string, unknown>;

export const GET: APIRoute = async () => {
  const rows = await getDb().all<Row>(sql`
    SELECT p.*,
      CASE WHEN p.units_override IS NOT NULL THEN p.units_override
        ELSE COALESCE((SELECT SUM(i.qty) FROM sales_order_items i WHERE i.product_key = p.product_key), 0)
      END AS units
    FROM product_hpp p
    ORDER BY (hpp = 0) DESC, product_name ASC, variant_raw ASC
  `);
  return json({
    products: rows.map((row) => {
      const raw = String(row.variant_raw ?? '');
      return {
        id: Number(row.id),
        productKey: String(row.product_key),
        name: String(row.product_name),
        variation: raw,
        variantRaw: raw,
        variant1: String(row.variant_1 ?? ''),
        variant2: String(row.variant_2 ?? ''),
        hpp: Number(row.hpp ?? 0),
        units: Number(row.units ?? 0),
        source: String(row.source ?? ''),
        updatedAt: String(row.updated_at ?? ''),
      };
    }),
  });
};

export const POST: APIRoute = async (context) => {
  if (!context.locals.authenticated) return fail('Belum login.', 401);
  const parsed = bodySchema.safeParse(await readBody(context.request));
  if (!parsed.success) return fail('Data HPP tidak valid.');

  const products = parsed.data.products.map((product) => {
    const variant = splitVariant(product.variantRaw ?? product.variation);
    return {
      name: product.name.trim(),
      variation: variant.raw,
      variant1: product.variant1 ?? variant.variant1,
      variant2: product.variant2 ?? variant.variant2,
      hpp: product.hpp,
    };
  });
  await upsertProductHpp(products, 'manual', parsed.data.overwrite);

  if (parsed.data.batchId) {
    const master = await getProductHppMap();
    const statements = products.flatMap((product) => {
      const key = normalizeProductKey(product.name, product.variation);
      const hpp = Math.trunc(master.get(key)?.hpp ?? product.hpp);
      if (hpp <= 0) return [];
      return [sql`
        UPDATE sales_order_items
        SET hpp = ${hpp}
        WHERE product_key = ${key}
          AND hpp = 0
          AND order_id IN (SELECT id FROM sales_orders WHERE import_batch_id = ${parsed.data.batchId})
      `];
    });
    if (statements.length) await runBatch(statements);
  }

  return json({ ok: true, count: products.length });
};
