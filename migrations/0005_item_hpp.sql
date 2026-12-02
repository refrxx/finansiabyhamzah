-- Snapshot HPP per item pesanan supaya laporan lama tak berubah saat master diedit.
ALTER TABLE sales_order_items ADD COLUMN hpp INTEGER NOT NULL DEFAULT 0;

-- Backfill sementara: HPP historis memang tak tersimpan, pakai master sekarang.
UPDATE sales_order_items
SET hpp = COALESCE((SELECT p.hpp FROM product_hpp p WHERE p.product_key = sales_order_items.product_key), 0);
