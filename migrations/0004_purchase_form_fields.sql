-- Form Catat Pembelian: field baru, hapus field lama.
DROP INDEX IF EXISTS idx_purchases_period;

-- Baris stok lama sudah tergantikan master HPP.
DELETE FROM purchases WHERE category = 'stok';

ALTER TABLE purchases ADD COLUMN qty INTEGER NOT NULL DEFAULT 1;
ALTER TABLE purchases ADD COLUMN purchase_via TEXT NOT NULL DEFAULT 'offline';
ALTER TABLE purchases ADD COLUMN payment_via TEXT NOT NULL DEFAULT 'qris';

ALTER TABLE purchases DROP COLUMN category;
ALTER TABLE purchases DROP COLUMN due_date;
ALTER TABLE purchases DROP COLUMN paid_at;

CREATE INDEX IF NOT EXISTS idx_purchases_period ON purchases(purchase_date);
