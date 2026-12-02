export type VariantParts = {
  /** String varian asli (rusak spasi di ujung dibuang, isi tetap dipertahankan). */
  raw: string;
  variant1: string;
  variant2: string;
};

/**
 * Pecah varian pada koma PERTAMA. Bagian setelah koma tetap utuh sebagai varian 2.
 * Dipakai untuk tampilan dan backfill; kunci produk tetap memakai `raw`.
 */
export function splitVariant(value: unknown): VariantParts {
  const raw = String(value ?? '').trim();
  const comma = raw.indexOf(',');
  if (comma < 0) return { raw, variant1: raw, variant2: '' };
  return {
    raw,
    variant1: raw.slice(0, comma).trim(),
    variant2: raw.slice(comma + 1).trim(),
  };
}

/** Gabungkan dua input varian jadi satu string varian mentah. */
export function joinVariant(variant1: unknown, variant2: unknown): string {
  const first = String(variant1 ?? '').trim();
  const second = String(variant2 ?? '').trim();
  return second ? `${first}, ${second}` : first;
}
