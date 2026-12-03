-- Nota pesanan tersimpan
CREATE TABLE IF NOT EXISTS notas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nota_no TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL DEFAULT '',
  whatsapp TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  order_date TEXT NOT NULL DEFAULT '',
  issued_date TEXT NOT NULL DEFAULT '',
  courier TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT '',
  bank_name TEXT NOT NULL DEFAULT '',
  bank_account TEXT NOT NULL DEFAULT '',
  shipping INTEGER NOT NULL DEFAULT 0,
  deposit INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notas_updated_at ON notas(updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_notas_nota_no ON notas(nota_no);

CREATE TABLE IF NOT EXISTS nota_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nota_id INTEGER NOT NULL REFERENCES notas(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL DEFAULT '',
  variant TEXT NOT NULL DEFAULT '',
  qty INTEGER NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'pcs',
  price INTEGER NOT NULL DEFAULT 0,
  discount INTEGER NOT NULL DEFAULT 0
);

CREATE INDEX IF NOT EXISTS idx_nota_items_nota_id ON nota_items(nota_id);
