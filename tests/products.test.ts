import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildItemsDesc,
  collectOrderProducts,
  normalizeProductKey,
  parseItemsDesc,
  uniqueProductLines,
} from '../src/lib/products';
import type { OrderInput } from '../src/lib/import/types';

test('normalisasi key nama + varian', () => {
  assert.equal(normalizeProductKey('  IQRO  Custom ', ' Nama A5 '), 'iqro custom|nama a5');
  assert.equal(normalizeProductKey('Iqro Custom', 'Nama A5'), 'iqro custom|nama a5');
  assert.notEqual(normalizeProductKey('Iqro Custom', ''), normalizeProductKey('Iqro Custom', 'Nama A5'));
  assert.equal(
    normalizeProductKey('Iqro Custom', 'Unicorn,Hard Cover'),
    normalizeProductKey('Iqro Custom', 'Unicorn, Hard Cover'),
  );
});

test('parse items_desc lama menjadi baris produk', () => {
  const lines = parseItemsDesc('IQRO Custom Nama (A5) x2; Al-Quran Tajwid B5');
  assert.equal(lines.length, 2);
  assert.deepEqual(lines[0], { name: 'IQRO Custom Nama', variation: 'A5', qty: 2, lineTotal: 0 });
  assert.deepEqual(lines[1], { name: 'Al-Quran Tajwid B5', variation: '', qty: 1, lineTotal: 0 });
  assert.equal(buildItemsDesc(lines), 'IQRO Custom Nama (A5) x2; Al-Quran Tajwid B5');
});

test('uniqueProductLines menggabungkan key sama', () => {
  const lines = [
    { name: 'Iqro', variation: 'A5', qty: 2, lineTotal: 40000 },
    { name: ' IQRO ', variation: ' a5 ', qty: 3, lineTotal: 60000 },
    { name: 'Iqro', variation: 'B5', qty: 1, lineTotal: 20000 },
  ];
  const unique = uniqueProductLines(lines);
  assert.equal(unique.length, 2);
  assert.equal(unique[0].qty, 5);
  assert.equal(unique[0].lineTotal, 100000);
});

test('collectOrderProducts hanya mengambil order dengan items', () => {
  const order = (items: { name: string; variation: string; qty: number; lineTotal: number }[]) => ({
    orderNo: 'X', orderDate: '2026-10-01', customerName: '', itemsDesc: '',
    items, status: 'selesai', orderStatusRaw: '', grossAmount: 0,
    sellerVoucher: 0, refundAmount: 0, adminFee: 0, taxAmount: 0,
    payoutAmount: null, feeIsFinal: false, releasedAt: null, fees: [],
  }) as OrderInput;
  const products = collectOrderProducts([
    order([{ name: 'Iqro', variation: '', qty: 1, lineTotal: 10000 }]),
    order([{ name: 'Iqro', variation: '', qty: 2, lineTotal: 20000 }]),
  ]);
  assert.equal(products.length, 1);
  assert.equal(products[0].qty, 3);
});
