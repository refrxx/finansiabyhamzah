import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { formatDeltaSigned, formatRupiah, formatRupiahSigned, parseAmount } from '../src/lib/money';
import { buildDailySales } from '../src/lib/daily';
import { parseDate } from '../src/lib/date';
import { detectDelimiter, normalizeHeader, readTables } from '../src/lib/import/parse';
import { parseShopeeIncome, parseShopeeOrders } from '../src/lib/import/shopee';
import { parseLazadaIncome, parseLazadaOrders } from '../src/lib/import/lazada';
import { buildPreview } from '../src/lib/import/preview';
import type { IncomeInput, Table } from '../src/lib/import/types';

const table = (name: string, rows: string[][]): Table => ({ name, rows });

function sampleBytes(filename: string): Uint8Array | null {
  const file = path.join(process.cwd(), 'samples', filename);
  return fs.existsSync(file) ? new Uint8Array(fs.readFileSync(file)) : null;
}

test('format Rupiah dan parse jumlah marketplace', () => {
  assert.equal(formatRupiah(1234567), 'Rp 1.234.567');
  assert.equal(formatRupiah(-11100), '- Rp 11.100');
  assert.equal(formatRupiahSigned(-11100), '(Rp 11.100)');
  assert.equal(formatRupiahSigned(11100), 'Rp 11.100');
  assert.equal(formatDeltaSigned(90, 100), '(10,0%)');
  assert.equal(formatDeltaSigned(110, 100), '+10,0%');
  assert.equal(formatDeltaSigned(100, 0), '–');
  assert.equal(parseAmount('Rp 1.234.567'), 1234567);
  assert.equal(parseAmount('- Rp 79.000'), -79000);
  assert.equal(parseAmount('(11,100)'), -11100);
  assert.equal(parseAmount('1,234.56'), 1234);
  assert.equal(parseDate('01/11/2026'), '2026-11-01');
  assert.equal(parseDate('3 Nov 2026'), '2026-11-03');
});

test('deteksi delimiter CSV dengan BOM', () => {
  assert.equal(detectDelimiter('a;b;c'), ';');
  assert.equal(detectDelimiter('a,b,c'), ',');
  const parsed = readTables(new TextEncoder().encode('\uFEFFNo. Pesanan;Nama Biaya\nL1;Omset Penjualan'), 'laporan.csv');
  assert.equal(parsed[0].rows[0][0], 'No. Pesanan');
  assert.equal(parsed[0].rows[1][1], 'Omset Penjualan');
});

test('XLSX dengan !ref kependekan tetap baca semua kolom', { skip: !sampleBytes('Lazada-Pencairan.xlsx') || !sampleBytes('Lazada-Pencairan.csv') }, () => {
  const xlsx = readTables(sampleBytes('Lazada-Pencairan.xlsx')!, 'Lazada-Pencairan.xlsx');
  const csv = readTables(sampleBytes('Lazada-Pencairan.csv')!, 'Lazada-Pencairan.csv');
  const clean = (rows: string[][]) => rows.map((row) => row.map(normalizeHeader));
  assert.deepEqual(clean(xlsx[0].rows), clean(csv[0].rows));
  assert.equal(xlsx[0].rows[0][10], 'Nomor Pesanan');
  assert.equal(xlsx[0].rows[0].length, 19);
});

test('Shopee orders: agregasi per order, status, dan baris item', () => {
  const orders = parseShopeeOrders([table('orders', [
    ['No. Pesanan', 'Waktu Pesanan Dibuat', 'Status Pesanan', 'Nama Produk', 'Nama Variasi', 'Jumlah', 'Subtotal Pesanan', 'Username (Pembeli)'],
    ['INV-1', '2026-10-01 10:00', 'Selesai', 'IQRO', 'A5', '2', 'Rp 100.000', 'pembeli_satu'],
    ['INV-1', '2026-10-01 10:00', 'Selesai', 'Al-Quran', 'B5', '1', 'Rp 50.000', 'pembeli_satu'],
    ['INV-2', '2026-10-02 11:00', 'Batal', 'IQRO', 'A5', '1', 'Rp 20.000', 'pembeli_dua'],
    ['INV-3', '2026-10-03 12:00', 'Status Baru', 'IQRO', 'A5', '1', 'Rp 30.000', 'pembeli_tiga'],
  ])], {});

  assert.equal(orders.rows.length, 3);
  const first = orders.rows.find((r) => r.orderNo === 'INV-1')!;
  assert.equal(first.grossAmount, 150000);
  assert.equal(first.customerName, 'pembeli_satu');
  assert.match(first.itemsDesc, /IQRO.*Al-Quran/);
  const cancelled = orders.rows.find((r) => r.orderNo === 'INV-2')!;
  assert.equal(cancelled.status, 'batal');
  assert.equal(cancelled.feeIsFinal, true);
  const unknown = orders.rows.find((r) => r.orderNo === 'INV-3')!;
  assert.equal(unknown.status, 'dikirim');
  assert.equal(unknown.orderStatusRaw, 'Status Baru');
  assert.equal(orders.warnings.length, 1);
});

test('Shopee income: abaikan baris Sku, normalisasi negatif, dan order belum cocok', () => {
  const income = parseShopeeIncome([table('Penghasilan', [
    ['Lihat berdasarkan', 'No. Pesanan', 'Waktu Pesanan Dibuat', 'Tanggal Dana Dilepas', 'Total Penghasilan', 'Harga Produk', 'Jumlah Pengembalian Dana ke Pembeli', 'Voucher disponsor oleh Penjual', 'No. Pengajuan', 'Biaya Administrasi', 'PPh 22'],
    ['Order', 'INV-1', '2026-10-01', '2026-10-05', '- Rp 70.000', 'Rp 100.000', 'Rp 10.000', 'Rp 5.000', '', '- Rp 14.000', '- Rp 1.000'],
    ['Sku', 'INV-1', '2026-10-01', '2026-10-05', '- Rp 70.000', 'Rp 100.000', 'Rp 10.000', 'Rp 5.000', '', '- Rp 14.000', '- Rp 1.000'],
    ['Order', 'INV-2', '2026-10-02', '2026-10-06', 'Rp 90.000', 'Rp 120.000', 'Rp 0', 'Rp 0', 'PENG-1', '- Rp 30.000', 'Rp 0'],
  ])], {}, new Set(['INV-1']));

  assert.equal(income.rows.length, 1);
  assert.equal(income.unmatched.length, 1);
  const matched = income.rows[0];
  assert.equal(matched.orderNo, 'INV-1');
  assert.equal(matched.payoutAmount, 70000);
  assert.equal(matched.grossAmount, 100000);
  assert.equal(matched.refundAmount, 10000);
  assert.equal(matched.sellerVoucher, 5000);
  assert.equal(matched.status, 'retur');
  assert.equal(matched.fees.find((f) => f.feeKey === 'Biaya Administrasi')?.amount, 14000);
  assert.equal(matched.fees.find((f) => f.feeKey === 'PPh 22')?.amount, 1000);
  // Shopee fee final = bruto − refund − voucher − payout.
  assert.equal(matched.grossAmount - matched.refundAmount - matched.sellerVoucher - matched.payoutAmount, 15000);
  assert.equal(income.unmatched[0].status, 'retur');
});

test('Lazada orders: bruto dari unitPrice, bukan paidPrice/diskon', () => {
  const orders = parseLazadaOrders([table('Sheet1', [
    ['orderNumber', 'createTime', 'customerName', 'unitPrice', 'paidPrice', 'sellerDiscountTotal', 'itemName', 'variation', 'status', 'refundAmount'],
    ['L-1', '2026-10-01', 'pembeli_a', 'Rp 100.000', 'Rp 1', 'Rp 99.000', 'IQRO', 'A5', 'confirmed', 'Rp 0'],
    ['L-1', '2026-10-01', 'pembeli_a', 'Rp 50.000', 'Rp 1', 'Rp 0', 'Al-Quran', 'B5', 'confirmed', 'Rp 0'],
    ['L-2', '2026-10-02', 'pembeli_b', 'Rp 25.000', 'Rp 1', 'Rp 0', 'IQRO', 'A5', 'delivered', 'Rp 5.000'],
    ['L-3', '2026-10-03', 'pembeli_c', 'Rp 10.000', 'Rp 1', 'Rp 0', 'IQRO', 'A5', 'cancelled', 'Rp 0'],
  ])], {});

  assert.equal(orders.rows.length, 3);
  assert.equal(orders.rows[0].grossAmount, 150000);
  assert.equal(orders.rows[0].status, 'dikirim');
  assert.equal(orders.rows[1].grossAmount, 25000);
  assert.equal(orders.rows[1].status, 'selesai');
  assert.equal(orders.rows[1].refundAmount, 5000);
  assert.equal(orders.rows[2].status, 'batal');
});

test('Lazada income: group per order, semua biaya jadi fee, payout = bruto − fee', () => {
  const income = parseLazadaIncome([table('Income Overview', [
    ['Nomor Pesanan', 'SKU Penjual', 'Nama Biaya', 'Jumlah (Termasuk Pajak)', 'Tanggal Dilepas', 'Tanggal Pesanan Dibuat', 'Status Pesanan', 'Nama Produk'],
    ['L-1', 'SKU1', 'Omset Penjualan', 'Rp 300.000', '2026-10-06', '2026-10-01', 'Dikonfirmasi', 'IQRO'],
    ['L-1', 'SKU1', 'Biaya Afiliasi Bersponsor', 'Rp 30.000', '2026-10-06', '2026-10-01', 'Dikonfirmasi', 'IQRO'],
    ['L-1', 'SKU1', 'Biaya Admin', '- Rp 20.000', '2026-10-06', '2026-10-01', 'Dikonfirmasi', 'IQRO'],
    ['L-2', 'SKU2', 'Omset Penjualan', 'Rp 200.000', '2026-10-07', '2026-10-02', 'Dikonfirmasi', 'Al-Quran'],
    ['L-2', 'SKU2', 'Biaya Kirim', 'Rp 10.000', '2026-10-07', '2026-10-02', 'Dikonfirmasi', 'Al-Quran'],
    ['L-3', 'SKU3', 'Biaya Admin', 'Rp 5.000', '2026-10-08', '2026-10-03', 'Dikonfirmasi', 'IQRO'],
  ])], {}, new Map([['L-1', { grossAmount: 300000 }], ['L-2', { grossAmount: 200000 }]]));

  assert.equal(income.rows.length, 2);
  assert.equal(income.unmatched.length, 1);
  const first = income.rows[0];
  assert.equal(first.grossAmount, 300000);
  assert.equal(first.payoutAmount, 250000);
  assert.equal(first.sellerVoucher, 0);
  assert.equal(first.status, 'lunas');
  assert.equal(first.releasedAt, '2026-10-06');
  assert.equal(first.fees.length, 2);
  assert.equal(income.rows[1].payoutAmount, 190000);
  assert.equal(income.unmatched[0].orderNo, 'L-3');
  assert.equal(income.warnings.length, 1);
});

test('Lazada income: baris biaya tanpa omset pakai bruto order existing', () => {
  const preview = buildPreview(
    'lazada',
    'income',
    'biaya.csv',
    [table('Penghasilan', [
      ['Nomor Pesanan', 'Nama Biaya', 'Jumlah (Termasuk Pajak)', 'Tanggal Dilepas'],
      ['L-1', 'Biaya Afiliasi Bersponsor', '- Rp 5.000', '2026-10-08'],
    ])],
    {},
    new Map([['L-1', { grossAmount: 100000 }]]),
  );
  const row = preview.rows[0] as IncomeInput;

  assert.equal(preview.counts.error, 0);
  assert.equal(preview.rows.length, 1);
  assert.equal(row.fees[0].amount, 5000);
  assert.equal(row.payoutAmount, 95000);
  assert.equal(row.grossAmount - row.payoutAmount, 5000);
});

test('sample Shopee asli: 178 order dan angka pencairan acuan', { skip: !sampleBytes('Pesanan261001-261031.xlsx') }, () => {
  const orders = parseShopeeOrders(readTables(sampleBytes('Pesanan261001-261031.xlsx')!, 'Pesanan.xlsx'), {});
  assert.equal(orders.rows.length, 178);
  assert.equal(orders.rows.filter((r) => r.status === 'selesai').length, 158);
  assert.equal(orders.rows.filter((r) => r.status === 'batal').length, 20);
});

test('sample Shopee asli: payout, refund, voucher, dan PPh sesuai laporan', { skip: !sampleBytes('Pencairan261001-261114.xlsx') }, () => {
  const parsed = parseShopeeIncome(readTables(sampleBytes('Pencairan261001-261114.xlsx')!, 'Pencairan.xlsx'), {}, new Set());
  const rows = [...parsed.rows, ...parsed.unmatched];
  const sum = (pick: (r: typeof rows[number]) => number) => rows.reduce((total, r) => total + pick(r), 0);
  assert.equal(rows.length, 245);
  assert.equal(rows.filter((r) => r.status === 'lunas').length, 244);
  assert.equal(sum((r) => r.payoutAmount), 24135779);
  assert.equal(sum((r) => r.grossAmount), 31517750);
  assert.equal(sum((r) => r.refundAmount), 79000);
  assert.equal(sum((r) => r.sellerVoucher), 99000);
  assert.equal(sum((r) => r.fees.filter((f) => f.feeKey === 'PPh 22').reduce((a, f) => a + f.amount, 0)), 117220);
  assert.equal(sum((r) => r.fees.reduce((a, f) => a + f.amount, 0)), 7203771);
});

test('grafik harian: bulan dinamis, hari kosong null, breakdown kanal', () => {
  const october = buildDailySales('2026-10', [
    { day: 1, channel: 'shopee', gross: 150000, orders: 10 },
    { day: 1, channel: 'lazada', gross: 50000, orders: 2 },
    { day: 31, channel: 'web', gross: 25000, orders: 1 },
    { day: 32, channel: 'web', gross: 999999, orders: 9 },
  ]);

  assert.equal(october.length, 31);
  assert.deepEqual(october[0], {
    day: 1,
    gross: 200000,
    orders: 12,
    channels: [
      { key: 'shopee', gross: 150000, orders: 10 },
      { key: 'lazada', gross: 50000, orders: 2 },
    ],
  });
  assert.equal(october[1], null);
  assert.deepEqual(october[30]?.channels, [{ key: 'web', gross: 25000, orders: 1 }]);

  assert.equal(buildDailySales('2026-02', []).length, 28);
  assert.equal(buildDailySales('2024-02', []).length, 29);
});

test('sample Lazada asli: 5 order, omset/fee/payout acuan', { skip: !sampleBytes('Lazada-Order.xlsx') || !sampleBytes('Lazada-Pencairan.csv') }, () => {
  const orders = parseLazadaOrders(readTables(sampleBytes('Lazada-Order.xlsx')!, 'Lazada-Order.xlsx'), {});
  assert.equal(orders.rows.length, 5);
  assert.equal(orders.rows.reduce((total, r) => total + r.grossAmount, 0), 768000);

  const existing = new Map(orders.rows.map((r) => [r.orderNo, { grossAmount: r.grossAmount }]));
  const income = parseLazadaIncome(readTables(sampleBytes('Lazada-Pencairan.csv')!, 'Lazada-Pencairan.csv'), {}, existing);
  const rows = [...income.rows, ...income.unmatched];
  const sumFees = (r: typeof rows[number]) => r.fees.reduce((a, f) => a + f.amount, 0);
  assert.equal(rows.length, 7);
  assert.equal(rows.reduce((total, r) => total + r.grossAmount, 0), 1024000);
  assert.equal(rows.reduce((total, r) => total + sumFees(r), 0), 194289);
  assert.equal(rows.reduce((total, r) => total + r.payoutAmount, 0), 829711);
  assert.equal(income.unmatched.length, 2);
});
