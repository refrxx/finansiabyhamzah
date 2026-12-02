-- Data contoh OPSIONAL untuk D1 lokal. Jalankan: npm run seed:demo
-- Tanggal contoh memakai November 2026; ubah sesuai periode yang ingin dilihat.
-- Aman dijalankan ulang: baris dengan kunci sama dilewati.

INSERT OR IGNORE INTO sales_orders
  (channel, order_no, order_date, customer_name, items_desc, status, order_status_raw, gross_amount, seller_voucher, refund_amount, admin_fee, tax_amount, payout_amount, fee_is_final, released_at, source, created_at)
VALUES
  ('whatsapp', 'INV-WA-261101-01', '2026-11-01', 'Rumah Quran Al-Fath', '15 IQRO Custom Nama A5', 'lunas', NULL, 750000, 0, 0, 0, 0, 750000, 1, NULL, 'manual', '2026-11-01T09:00:00'),
  ('whatsapp', 'INV-WA-261103-01', '2026-11-03', 'Bu Aisyah', '10 Al-Quran Anak Juz 30', 'selesai', NULL, 520000, 0, 0, 0, 0, 520000, 1, NULL, 'manual', '2026-11-03T10:30:00'),
  ('web', 'INV-WEB-261105-01', '2026-11-05', 'toko_online_id', 'IQRO A5 + Kemasan Kayu', 'lunas', NULL, 345000, 0, 0, 0, 0, 345000, 1, NULL, 'manual', '2026-11-05T14:00:00'),
  ('shopee', 'DEMO-SHOPEE-001', '2026-11-06', 'pembeli_shopee_01', 'IQRO A5 (Merah) x2', 'lunas', 'Pesanan Selesai', 180000, 0, 0, 27000, 0, 153000, 1, '2026-11-15', 'import', '2026-11-06T08:00:00'),
  ('shopee', 'DEMO-SHOPEE-002', '2026-11-18', 'pembeli_shopee_02', 'Al-Quran Anak (Hijau) x1', 'selesai', 'Pesanan Selesai', 120000, 0, 0, 18000, 0, NULL, 0, NULL, 'import', '2026-11-18T08:00:00'),
  ('lazada', 'DEMO-LAZADA-001', '2026-11-08', 'pembeli_lazada_01', 'IQRO A5', 'dikirim', 'confirmed', 150000, 0, 0, 21000, 0, 129000, 1, '2026-11-20', 'import', '2026-11-08T08:00:00');

INSERT OR IGNORE INTO sales_order_fees (order_id, fee_key, amount)
SELECT id, 'Biaya Administrasi', 27000 FROM sales_orders WHERE order_no = 'DEMO-SHOPEE-001';

INSERT OR IGNORE INTO sales_order_fees (order_id, fee_key, amount)
SELECT id, 'Biaya Komisi AMS', 21000 FROM sales_orders WHERE order_no = 'DEMO-LAZADA-001';

INSERT OR IGNORE INTO purchases
  (po_no, supplier, items_desc, category, purchase_date, due_date, total, paid_at, created_at)
VALUES
  ('PO-2611-01', 'CV Nur Ilmu', 'IQRO A5 isi 30 + Al-Quran Anak', 'stok', '2026-11-02', '2026-11-16', 1250000, '2026-11-14', '2026-11-02T09:00:00'),
  ('PO-2611-02', 'Packaging Jaya', 'Box custom nama + bubble wrap', 'kemasan', '2026-11-07', '2026-11-21', 375000, NULL, '2026-11-07T09:00:00'),
  ('PO-2611-03', 'CV Nur Ilmu', 'Restock IQRO A5', 'stok', '2026-11-20', '2026-12-04', 900000, NULL, '2026-11-20T09:00:00');

INSERT OR IGNORE INTO expenses (date, category, description, amount, created_at)
VALUES
  ('2026-11-04', 'iklan', 'Meta Ads IQRO November', 250000, '2026-11-04T09:00:00'),
  ('2026-11-12', 'operasional_gudang', 'Listrik & packing gudang', 180000, '2026-11-12T09:00:00');

INSERT OR IGNORE INTO employees (name, role, base_salary, allowance, headcount, is_active, created_at)
VALUES
  ('Siti Aisyah', 'Admin Shopee', 2500000, 300000, 1, 1, '2026-11-01T09:00:00'),
  ('Muhammad Hamzah', 'Packing & Kirim', 2200000, 250000, 2, 1, '2026-11-01T09:00:00');

INSERT OR IGNORE INTO payroll_runs (period, transfer_date, status, total, paid_at, created_at)
VALUES ('2026-11', '2026-11-25', 'draft', 5250000, NULL, '2026-11-20T09:00:00');

INSERT OR IGNORE INTO payroll_items (run_id, employee_id, base, allowance, deduction, net, headcount)
SELECT r.id, e.id, e.base_salary, e.allowance, 0, e.base_salary + e.allowance, e.headcount
FROM payroll_runs r CROSS JOIN employees e
WHERE r.period = '2026-11' AND r.status = 'draft' AND e.is_active = 1;
