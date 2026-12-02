import assert from 'node:assert/strict';
import test from 'node:test';
import { employeeFormValues, purchaseFormValues, salesFormValues } from '../src/lib/form-state';

test('form Pembelian terisi dari response API camelCase', () => {
  const values = purchaseFormValues({
    id: 12,
    poNo: 'PO-2610-01',
    purchaseDate: '2026-10-10',
    purchaseVia: 'shopee',
    paymentVia: 'seabank_bayar_instan',
    supplier: 'Toko A',
    itemsDesc: 'Bubble wrap',
    qty: 3,
    total: 125000,
    createdAt: '2026-10-10T09:00:00',
  });

  assert.equal(values.id, 12);
  assert.equal(values.orderNo, 'PO-2610-01');
  assert.equal(values.purchaseDate, '2026-10-10');
  assert.equal(values.purchaseVia, 'shopee');
  assert.equal(values.paymentVia, 'seabank_bayar_instan');
  assert.equal(values.supplier, 'Toko A');
  assert.equal(values.itemsDesc, 'Bubble wrap');
  assert.equal(values.qty, 3);
  assert.equal(values.total, 125000);
  assert.ok(!('po_no' in values));
  assert.ok(!('purchase_via' in values));
});

test('form Penjualan terisi dari order dan item camelCase', () => {
  const order = {
    id: 7,
    orderNo: 'INV-WA-261010-01',
    orderDate: '2026-10-10',
    channel: 'whatsapp',
    status: 'selesai',
    customerName: 'Budi',
    itemsDesc: 'Buku A',
    grossAmount: 100000,
    adminFee: 5000,
    payoutAmount: 95000,
  };
  const items = [{ productName: 'Buku A', variation: 'Hard Cover', qty: 2, lineTotal: 60000, hpp: 18000 }];
  const withoutHpp = items.map(({ hpp: _hpp, ...item }) => item);
  const master = [{ name: 'Buku A', variation: 'Hard Cover', hpp: 25000 }];

  const values = salesFormValues(order, items, master);
  assert.equal(values.orderNo, 'INV-WA-261010-01');
  assert.equal(values.orderDate, '2026-10-10');
  assert.equal(values.customerName, 'Budi');
  assert.equal(values.itemsDesc, 'Buku A');
  assert.equal(values.qty, 2);
  assert.equal(values.hppUnit, 18000);
  assert.equal(values.grossAmount, 100000);
  assert.equal(values.adminFee, 5000);
  assert.equal(values.payoutAmount, 95000);
  assert.ok(!('order_no' in values));
  assert.ok(!('gross_amount' in values));

  const fromMaster = salesFormValues(order, withoutHpp, master);
  assert.equal(fromMaster.hppUnit, 25000);
  const fallback = salesFormValues(order, withoutHpp, []);
  assert.equal(fallback.hppUnit, 30000);
});

test('form Karyawan terisi dari response API camelCase', () => {
  const values = employeeFormValues({
    id: 4,
    name: 'Siti',
    role: 'Operator',
    baseSalary: 3000000,
    allowance: 250000,
    headcount: 1,
    isActive: true,
    createdAt: '2026-10-10T09:00:00',
  });

  assert.equal(values.name, 'Siti');
  assert.equal(values.role, 'Operator');
  assert.equal(values.baseSalary, 3000000);
  assert.equal(values.allowance, 250000);
  assert.equal(values.headcount, 1);
  assert.equal(values.isActive, true);
  assert.ok(!('base_salary' in values));
  assert.ok(!('is_active' in values));
});
