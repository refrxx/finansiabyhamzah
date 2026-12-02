-- Hamzah Finance initial schema. Semua uang integer Rupiah. Tanggal ISO YYYY-MM-DD.
CREATE TABLE IF NOT EXISTS sales_orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL CHECK (channel IN ('shopee','lazada','web','whatsapp')),
  order_no TEXT NOT NULL,
  order_date TEXT NOT NULL,
  customer_name TEXT NOT NULL DEFAULT '',
  items_desc TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('selesai','dikirim','proses_cair','lunas','retur','batal')),
  order_status_raw TEXT,
  gross_amount INTEGER NOT NULL DEFAULT 0,
  seller_voucher INTEGER NOT NULL DEFAULT 0,
  refund_amount INTEGER NOT NULL DEFAULT 0,
  admin_fee INTEGER NOT NULL DEFAULT 0,
  tax_amount INTEGER NOT NULL DEFAULT 0,
  payout_amount INTEGER,
  fee_is_final INTEGER NOT NULL DEFAULT 0,
  released_at TEXT,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','import')),
  import_batch_id INTEGER,
  created_at TEXT NOT NULL,
  UNIQUE (channel, order_no)
);

CREATE INDEX IF NOT EXISTS idx_sales_orders_period ON sales_orders(order_date, channel);
CREATE INDEX IF NOT EXISTS idx_sales_orders_release ON sales_orders(released_at);

CREATE TABLE IF NOT EXISTS sales_order_fees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES sales_orders(id) ON DELETE CASCADE,
  fee_key TEXT NOT NULL,
  amount INTEGER NOT NULL,
  UNIQUE (order_id, fee_key)
);

CREATE TABLE IF NOT EXISTS import_batches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  channel TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('orders','income')),
  filename TEXT NOT NULL,
  row_total INTEGER NOT NULL DEFAULT 0,
  row_inserted INTEGER NOT NULL DEFAULT 0,
  row_updated INTEGER NOT NULL DEFAULT 0,
  row_skipped INTEGER NOT NULL DEFAULT 0,
  row_unmatched INTEGER NOT NULL DEFAULT 0,
  changes_json TEXT NOT NULL DEFAULT '[]',
  undone_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS unmatched_income (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id INTEGER NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  channel TEXT NOT NULL,
  order_no TEXT NOT NULL,
  raw_json TEXT NOT NULL,
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_unmatched_order ON unmatched_income(channel, order_no, resolved_at);

CREATE TABLE IF NOT EXISTS import_mappings (
  channel TEXT NOT NULL,
  kind TEXT NOT NULL,
  mapping_json TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (channel, kind)
);

CREATE TABLE IF NOT EXISTS purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  po_no TEXT NOT NULL UNIQUE,
  supplier TEXT NOT NULL DEFAULT '',
  items_desc TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL CHECK (category IN ('stok','kemasan','lainnya')),
  purchase_date TEXT NOT NULL,
  due_date TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_purchases_period ON purchases(purchase_date, category);

CREATE TABLE IF NOT EXISTS expenses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('iklan','operasional_gudang','lainnya')),
  description TEXT NOT NULL DEFAULT '',
  amount INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_expenses_period ON expenses(date);

CREATE TABLE IF NOT EXISTS employees (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT '',
  base_salary INTEGER NOT NULL DEFAULT 0,
  allowance INTEGER NOT NULL DEFAULT 0,
  headcount INTEGER NOT NULL DEFAULT 1,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payroll_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  period TEXT NOT NULL,
  transfer_date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('draft','dicairkan')),
  total INTEGER NOT NULL DEFAULT 0,
  paid_at TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_payroll_runs_period ON payroll_runs(period, status);

CREATE TABLE IF NOT EXISTS payroll_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  run_id INTEGER NOT NULL REFERENCES payroll_runs(id) ON DELETE CASCADE,
  employee_id INTEGER NOT NULL REFERENCES employees(id),
  base INTEGER NOT NULL DEFAULT 0,
  allowance INTEGER NOT NULL DEFAULT 0,
  deduction INTEGER NOT NULL DEFAULT 0,
  net INTEGER NOT NULL DEFAULT 0,
  headcount INTEGER NOT NULL DEFAULT 1,
  UNIQUE (run_id, employee_id)
);
