import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_HPP_FILTER,
  filterHppProducts,
  hppChanged,
  normalizeHppFilter,
  normalizeHppSort,
  planBulkEdit,
  sortHppProducts,
  type HppRecord,
} from '../src/lib/hpp-bulk';

const rows: HppRecord[] = [
  { productKey: 'a|merah', name: 'Al Quran A', variantRaw: 'Merah', variant1: 'Merah', variant2: '', hpp: 0, units: 2, unitsOverride: null, source: 'import', updatedAt: '2026-11-01T10:00:00' },
  { productKey: 'a|merah,latin', name: 'Al Quran A', variantRaw: 'Merah,Latin', variant1: 'Merah', variant2: 'Latin', hpp: 45000, units: 1, unitsOverride: null, source: 'import', updatedAt: '2026-11-02T10:00:00' },
  { productKey: 'b|brown', name: 'Iqro B', variantRaw: 'Simply Brown', variant1: 'Simply Brown', variant2: '', hpp: 0, units: 3, unitsOverride: null, source: 'manual', updatedAt: '2026-11-03T10:00:00' },
];

test('hppChanged menolak kosong, negatif, dan nilai sama', () => {
  assert.equal(hppChanged(41000, 41000), false);
  assert.equal(hppChanged(41000, null), false);
  assert.equal(hppChanged(41000, -1), false);
  assert.equal(hppChanged(41000, 40000), true);
  assert.equal(hppChanged(0, 25000), true);
});

test('filter HPP memakai q, varian, status, dan sumber', () => {
  const all = filterHppProducts(rows, EMPTY_HPP_FILTER);
  assert.equal(all.length, 3);
  const byQuery = filterHppProducts(rows, normalizeHppFilter({ q: ' LATIN ', status: 'ok' }));
  assert.deepEqual(byQuery.map((row) => row.productKey), ['a|merah,latin']);
  const byVariant = filterHppProducts(rows, normalizeHppFilter({ v1: 'Merah', v2: 'Latin' }));
  assert.deepEqual(byVariant.map((row) => row.productKey), ['a|merah,latin']);
  const bySource = filterHppProducts(rows, normalizeHppFilter({ source: 'manual', status: 'no' }));
  assert.deepEqual(bySource.map((row) => row.productKey), ['b|brown']);
});

test('sorting HPP berdasarkan nama, angka, dan tanggal', () => {
  assert.deepEqual(sortHppProducts(rows, normalizeHppSort({ key: 'hpp', dir: 'desc' })).map((r) => r.hpp), [45000, 0, 0]);
  assert.equal(sortHppProducts(rows, normalizeHppSort({ key: 'name' }))[0].name, 'Al Quran A');
  assert.equal(sortHppProducts(rows, normalizeHppSort({ key: 'updatedAt', dir: 'desc' }))[0].productKey, 'b|brown');
});

test('planner default melewati HPP terisi', () => {
  const plan = planBulkEdit({
    products: rows, filtered: rows, keys: [], scope: 'filter',
    editHpp: true, editUnits: false, hppValue: 30000, unitsValue: null,
    allVariants: false, overwrite: false,
  });
  assert.equal(plan.base.length, 3);
  assert.equal(plan.changes.length, 2);
  assert.equal(plan.skipped, 1);
  assert.deepEqual(plan.changes.map((c) => c.productKey), ['a|merah', 'b|brown']);
  assert.equal(plan.preview.length, 2);
});

test('planner cakupan terpilih, opsi timpa, dan semua varian produk sama', () => {
  const plan = planBulkEdit({
    products: rows, filtered: rows, keys: ['a|merah'], scope: 'selected',
    editHpp: true, editUnits: false, hppValue: 30000, unitsValue: null,
    allVariants: false, overwrite: false,
  });
  assert.deepEqual(plan.changes.map((c) => c.productKey), ['a|merah']);

  const allVariants = planBulkEdit({
    products: rows, filtered: rows, keys: ['a|merah'], scope: 'selected',
    editHpp: true, editUnits: false, hppValue: 30000, unitsValue: null,
    allVariants: true, overwrite: true,
  });
  assert.equal(allVariants.extra, 1);
  assert.equal(allVariants.changes.length, 2);
  assert.deepEqual(allVariants.changes.map((c) => c.productKey), ['a|merah', 'a|merah,latin']);
});

test('planner edit unit tak terikat status HPP dan simpan override', () => {
  const plan = planBulkEdit({
    products: rows, filtered: rows, keys: [], scope: 'filter',
    editHpp: false, editUnits: true, hppValue: null, unitsValue: 5,
    allVariants: false, overwrite: false,
  });
  assert.equal(plan.changes.length, 3);
  assert.equal(plan.skipped, 0);
  assert.equal(plan.changes[0].unitsOverrideAfter, 5);
  assert.equal(plan.changes[0].hppAfter, plan.changes[0].hppBefore);
});

test('planner menolak nilai invalid dan kolom kosong', () => {
  const base = { products: rows, filtered: rows, keys: [], scope: 'filter' as const, allVariants: false, overwrite: false };
  assert.throws(() => planBulkEdit({ ...base, editHpp: false, editUnits: false, hppValue: null, unitsValue: null }), /Pilih minimal/);
  assert.throws(() => planBulkEdit({ ...base, editHpp: true, editUnits: false, hppValue: -1, unitsValue: null }), /HPP\/unit/);
  assert.throws(() => planBulkEdit({ ...base, editHpp: false, editUnits: true, hppValue: null, unitsValue: 1.5 }), /Unit/);
});
