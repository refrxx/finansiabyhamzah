-- Master HPP produk & item pesanan. Semua uang integer Rupiah.
CREATE TABLE IF NOT EXISTS product_hpp (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  product_key TEXT NOT NULL UNIQUE,
  product_name TEXT NOT NULL,
  variation TEXT NOT NULL DEFAULT '',
  hpp INTEGER NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'import' CHECK (source IN ('import', 'manual')),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_product_hpp_filled ON product_hpp(hpp);

CREATE TABLE IF NOT EXISTS sales_order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  product_key TEXT NOT NULL,
  product_name TEXT NOT NULL,
  variation TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL DEFAULT 1,
  line_total INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_sales_order_items_order ON sales_order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_sales_order_items_key ON sales_order_items(product_key);
