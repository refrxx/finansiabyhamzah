/** HPP baru boleh naik atau turun; input kosong dianggap tak diubah. */
export function hppChanged(original: number, value: number | null): boolean {
  return value !== null && Number.isFinite(value) && value >= 0 && Math.trunc(value) !== original;
}

export type HppFilter = {
  q: string;
  v1: string;
  v2: string;
  status: '' | 'no' | 'ok';
  source: '' | 'import' | 'manual';
};

export const EMPTY_HPP_FILTER: HppFilter = { q: '', v1: '', v2: '', status: '', source: '' };

export type HppSortKey = 'name' | 'hpp' | 'updatedAt';
export type HppSort = { key: HppSortKey; dir: 'asc' | 'desc' };

export type HppRecord = {
  productKey: string;
  name: string;
  variantRaw: string;
  variant1: string;
  variant2: string;
  hpp: number;
  units: number;
  unitsOverride: number | null;
  source: string;
  updatedAt: string;
};

const text = (value: unknown): string => (value == null ? '' : String(value).trim());

export function normalizeHppFilter(input: Record<string, unknown> | null | undefined): HppFilter {
  const source = text(input?.source);
  const status = text(input?.status);
  return {
    q: text(input?.q),
    v1: text(input?.v1),
    v2: text(input?.v2),
    status: status === 'no' || status === 'ok' ? status : '',
    source: source === 'import' || source === 'manual' ? source : '',
  };
}

export function normalizeHppSort(input: Record<string, unknown> | null | undefined): HppSort {
  const key = text(input?.key);
  const dir = text(input?.dir);
  return {
    key: key === 'hpp' || key === 'updatedAt' ? key : 'name',
    dir: dir === 'desc' ? 'desc' : 'asc',
  };
}

export function filterHppProducts(products: HppRecord[], filter: HppFilter): HppRecord[] {
  const q = filter.q.toLocaleLowerCase('id-ID');
  return products.filter((product) => {
    if (q) {
      const haystack = `${product.name} ${product.variantRaw} ${product.variant1} ${product.variant2}`.toLocaleLowerCase('id-ID');
      if (!haystack.includes(q)) return false;
    }
    if (filter.v1 && product.variant1 !== filter.v1) return false;
    if (filter.v2 && product.variant2 !== filter.v2) return false;
    if (filter.status === 'no' && product.hpp > 0) return false;
    if (filter.status === 'ok' && product.hpp <= 0) return false;
    if (filter.source && product.source !== filter.source) return false;
    return true;
  });
}

const collator = new Intl.Collator('id-ID', { numeric: true, sensitivity: 'base' });

export function sortHppProducts(products: HppRecord[], sort: HppSort): HppRecord[] {
  const factor = sort.dir === 'desc' ? -1 : 1;
  return [...products].sort((a, b) => {
    let result = 0;
    if (sort.key === 'hpp') result = a.hpp - b.hpp;
    else if (sort.key === 'updatedAt') result = collator.compare(a.updatedAt, b.updatedAt);
    else result = collator.compare(a.name, b.name);
    return (result || collator.compare(a.productKey, b.productKey)) * factor;
  });
}

export type BulkScope = 'selected' | 'filter';

export type BulkPlanInput = {
  products: HppRecord[];
  filtered: HppRecord[];
  keys: string[];
  scope: BulkScope;
  editHpp: boolean;
  editUnits: boolean;
  hppValue: number | null;
  unitsValue: number | null;
  allVariants: boolean;
  overwrite: boolean;
};

export type BulkChange = {
  productKey: string;
  name: string;
  variant1: string;
  variant2: string;
  hppBefore: number;
  hppAfter: number;
  unitsBefore: number;
  unitsAfter: number;
  unitsOverrideBefore: number | null;
  unitsOverrideAfter: number | null;
  updatedAtBefore: string;
};

export type BulkPlan = {
  base: HppRecord[];
  changes: BulkChange[];
  skipped: number;
  extra: number;
  preview: BulkChange[];
};

function validInteger(value: number | null): value is number {
  return value !== null && Number.isFinite(value) && value >= 0 && Number.isInteger(value);
}

/**
 * Cakupan dan aturan skip mengikuti mockup: selected/filter → opsional semua varian
 * dari produk bernama sama → lewati HPP terisi kecuali `overwrite`.
 */
export function planBulkEdit(input: BulkPlanInput): BulkPlan {
  if (!input.editHpp && !input.editUnits) throw new Error('Pilih minimal satu kolom yang diedit.');
  if (input.editHpp && !validInteger(input.hppValue)) throw new Error('HPP/unit harus angka bulat ≥ 0.');
  if (input.editUnits && !validInteger(input.unitsValue)) throw new Error('Unit harus angka bulat ≥ 0.');

  const allowed = new Set(input.filtered.map((product) => product.productKey));
  const keys = new Set((input.keys ?? []).filter((key) => allowed.has(key)));
  let base = input.scope === 'selected'
    ? input.filtered.filter((product) => keys.has(product.productKey))
    : input.filtered;

  const beforeExpand = base.length;
  if (input.allVariants && base.length) {
    const names = new Set(base.map((product) => product.name));
    base = input.products.filter((product) => names.has(product.name));
  }
  const extra = Math.max(0, base.length - beforeExpand);

  const changes: BulkChange[] = [];
  let skipped = 0;
  for (const product of base) {
    if (input.editHpp && !input.overwrite && product.hpp > 0) {
      skipped++;
      continue;
    }
    const hppAfter = input.editHpp ? (input.hppValue as number) : product.hpp;
    const unitsAfter = input.editUnits ? (input.unitsValue as number) : product.units;
    changes.push({
      productKey: product.productKey,
      name: product.name,
      variant1: product.variant1,
      variant2: product.variant2,
      hppBefore: product.hpp,
      hppAfter,
      unitsBefore: product.units,
      unitsAfter,
      unitsOverrideBefore: product.unitsOverride,
      unitsOverrideAfter: input.editUnits ? (input.unitsValue as number) : product.unitsOverride,
      updatedAtBefore: product.updatedAt,
    });
  }
  return { base, changes, skipped, extra, preview: changes.slice(0, 5) };
}
