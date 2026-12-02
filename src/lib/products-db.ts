import { sql, type SQL } from 'drizzle-orm';
import { runBatch } from './db/batch';
import { getDb } from './db/client';
import { nowTimestamp } from './date';
import { normalizeProductKey, uniqueProductLines, type ProductLine } from './products';
import { splitVariant } from './variant';

type Row = Record<string, unknown>;
const str = (value: unknown) => (value == null ? '' : String(value));
const num = (value: unknown) => Number(value ?? 0);

export type HppProduct = {
  productKey: string;
  productName: string;
  variation: string;
  variantRaw: string;
  variant1: string;
  variant2: string;
  hpp: number;
  unitsOverride: number | null;
  source: string;
};

type VariantInput = {
  variation?: string;
  variantRaw?: string;
  variant1?: string;
  variant2?: string;
};

type HppInput = VariantInput & {
  name: string;
  hpp: number;
};

function variantOf(input: VariantInput): { raw: string; v1: string; v2: string } {
  const parsed = splitVariant(input.variantRaw ?? input.variation ?? '');
  const v1 = input.variant1 === undefined ? parsed.variant1 : str(input.variant1).trim();
  const v2 = input.variant2 === undefined ? parsed.variant2 : str(input.variant2).trim();
  return { raw: parsed.raw, v1, v2 };
}

export async function getProductHppMap(): Promise<Map<string, HppProduct>> {
  const rows = await getDb().all<Row>(sql`SELECT * FROM product_hpp`);
  return new Map(rows.map((row) => [str(row.product_key), {
    productKey: str(row.product_key),
    productName: str(row.product_name),
    variation: str(row.variant_raw),
    variantRaw: str(row.variant_raw),
    variant1: str(row.variant_1),
    variant2: str(row.variant_2),
    hpp: num(row.hpp),
    unitsOverride: row.units_override == null ? null : num(row.units_override),
    source: str(row.source),
  }]));
}

/** Produk baru = belum ada master, atau master masih hpp 0. */
export async function missingProductLines(lines: ProductLine[]): Promise<ProductLine[]> {
  const unique = uniqueProductLines(lines);
  if (!unique.length) return [];
  const known = await getProductHppMap();
  return unique.filter((line) => {
    const key = normalizeProductKey(line.name, line.variation);
    return !known.has(key) || known.get(key)!.hpp <= 0;
  });
}

/** Master dibuat dengan hpp 0. Tidak menimpa HPP yang sudah diisi. */
export function masterStatements(
  lines: ProductLine[],
  source: 'import' | 'manual',
  timestamp = nowTimestamp(),
): SQL[] {
  return uniqueProductLines(lines).map((line) => {
    const key = normalizeProductKey(line.name, line.variation);
    const variant = variantOf(line);
    return sql`
      INSERT INTO product_hpp
        (product_key, product_name, variant_raw, variant_1, variant_2, hpp, source, created_at, updated_at)
      VALUES
        (${key}, ${line.name}, ${variant.raw}, ${variant.v1}, ${variant.v2}, 0, ${source}, ${timestamp}, ${timestamp})
      ON CONFLICT(product_key) DO NOTHING
    `;
  });
}

/** Item pesanan ditulis ulang agar edit/import tidak menyisakan baris lama. */
export function orderItemStatements(
  orderId: number,
  lines: ProductLine[],
  timestamp = nowTimestamp(),
  hppMap?: Map<string, HppProduct>,
): SQL[] {
  const statements: SQL[] = [sql`DELETE FROM sales_order_items WHERE order_id = ${orderId}`];
  for (const line of lines) {
    const key = normalizeProductKey(line.name, line.variation);
    const variant = variantOf(line);
    const hpp = Math.max(0, Math.trunc(line.hpp ?? hppMap?.get(key)?.hpp ?? 0));
    statements.push(sql`
      INSERT INTO sales_order_items
        (order_id, product_key, product_name, variant_raw, variant_1, variant_2, qty, line_total, hpp, created_at)
      VALUES
        (${orderId}, ${key}, ${line.name}, ${variant.raw}, ${variant.v1}, ${variant.v2},
         ${Math.max(1, Math.trunc(line.qty) || 1)}, ${Math.trunc(line.lineTotal) || 0}, ${hpp}, ${timestamp})
    `);
  }
  return statements;
}

export async function ensureProductMaster(
  lines: ProductLine[],
  source: 'import' | 'manual' = 'import',
): Promise<void> {
  const statements = masterStatements(lines, source);
  if (statements.length) await runBatch(statements);
}

export function upsertProductHppStatements(
  products: HppInput[],
  source: 'manual' | 'import' = 'manual',
  timestamp = nowTimestamp(),
  overwrite = false,
): SQL[] {
  const byKey = new Map<string, HppInput & { variant: { raw: string; v1: string; v2: string } }>();
  for (const product of products) {
    const name = str(product.name).trim();
    if (!name) continue;
    const variant = variantOf(product);
    const key = normalizeProductKey(name, variant.raw);
    const previous = byKey.get(key);
    const hpp = Math.max(0, Math.trunc(num(product.hpp)));
    const nextHpp = !overwrite && previous ? Math.max(previous.hpp, hpp) : hpp;
    byKey.set(key, { ...product, name, variant, hpp: nextHpp });
  }
  return [...byKey.entries()].map(([key, product]) => sql`
    INSERT INTO product_hpp
      (product_key, product_name, variant_raw, variant_1, variant_2, hpp, source, created_at, updated_at)
    VALUES
      (${key}, ${product.name}, ${product.variant.raw}, ${product.variant.v1}, ${product.variant.v2},
       ${product.hpp}, ${source}, ${timestamp}, ${timestamp})
    ON CONFLICT(product_key) DO UPDATE SET
      product_name = excluded.product_name,
      variant_raw = excluded.variant_raw,
      variant_1 = excluded.variant_1,
      variant_2 = excluded.variant_2,
      hpp = excluded.hpp,
      source = excluded.source,
      updated_at = excluded.updated_at
  `);
}

export async function upsertProductHpp(
  products: HppInput[],
  source: 'manual' | 'import' = 'manual',
  overwrite = false,
): Promise<void> {
  const statements = upsertProductHppStatements(products, source, nowTimestamp(), overwrite);
  if (statements.length) await runBatch(statements);
}
