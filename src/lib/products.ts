import type { IncomeInput, OrderInput } from './import/types';

export type ProductLine = {
  name: string;
  variation: string;
  variant1?: string;
  variant2?: string;
  qty: number;
  lineTotal: number;
  hpp?: number;
};

const clean = (value: unknown): string => String(value ?? '').replace(/\s+/g, ' ').trim();
const canonical = (value: unknown): string => clean(value).replace(/\s*,\s*/g, ',').toLowerCase();

/** Key master HPP: nama + varian, case-insensitive, spasi dan spasi setelah koma dirapikan. */
export function normalizeProductKey(name: unknown, variation: unknown = ''): string {
  return `${canonical(name)}|${canonical(variation)}`;
}

/** Baca lagi string items_desc lama menjadi baris produk. */
export function parseItemsDesc(value: unknown): ProductLine[] {
  return clean(value)
    .split(';')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const qtyMatch = part.match(/\s+x(\d+)\s*$/i);
      const qty = qtyMatch ? Math.max(1, Number(qtyMatch[1]) || 1) : 1;
      const base = qtyMatch ? part.slice(0, qtyMatch.index).trim() : part;
      const variationMatch = base.match(/^(.*?)\s+\(([^()]*)\)\s*$/);
      const name = (variationMatch ? variationMatch[1] : base).trim();
      const variation = variationMatch ? variationMatch[2].trim() : '';
      return { name, variation, qty, lineTotal: 0 };
    })
    .filter((line) => line.name.length > 0);
}

export function buildItemsDesc(lines: ProductLine[]): string {
  return lines
    .map((line) => {
      const suffix = line.qty > 1 ? ` x${line.qty}` : '';
      return `${line.name}${line.variation ? ` (${line.variation})` : ''}${suffix}`;
    })
    .join('; ');
}

/** Satu produk unik per key; qty dan subtotal dijumlahkan. */
export function uniqueProductLines(lines: ProductLine[]): ProductLine[] {
  const grouped = new Map<string, ProductLine>();
  for (const line of lines) {
    const key = normalizeProductKey(line.name, line.variation);
    const previous = grouped.get(key);
    if (previous) {
      previous.qty += line.qty;
      previous.lineTotal += line.lineTotal;
    } else {
      grouped.set(key, { ...line });
    }
  }
  return [...grouped.values()];
}

export function collectOrderProducts(rows: (OrderInput | IncomeInput)[]): ProductLine[] {
  const lines: ProductLine[] = [];
  for (const row of rows) {
    if (!('items' in row)) continue;
    lines.push(...row.items);
  }
  return uniqueProductLines(lines);
}
