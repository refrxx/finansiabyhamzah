-- Varian dipecah jadi dua kolom untuk tampilan. String asli tetap jadi kunci.
ALTER TABLE product_hpp RENAME COLUMN variation TO variant_raw;
ALTER TABLE product_hpp ADD COLUMN variant_1 TEXT NOT NULL DEFAULT '';
ALTER TABLE product_hpp ADD COLUMN variant_2 TEXT NOT NULL DEFAULT '';
ALTER TABLE product_hpp ADD COLUMN units_override INTEGER;

ALTER TABLE sales_order_items RENAME COLUMN variation TO variant_raw;
ALTER TABLE sales_order_items ADD COLUMN variant_1 TEXT NOT NULL DEFAULT '';
ALTER TABLE sales_order_items ADD COLUMN variant_2 TEXT NOT NULL DEFAULT '';

-- Backfill: pecah pada koma pertama, spasi ganda dirapikan.
UPDATE product_hpp
SET
  variant_1 = TRIM(REPLACE(REPLACE(REPLACE(
    CASE WHEN instr(variant_raw, ',') > 0
      THEN substr(variant_raw, 1, instr(variant_raw, ',') - 1)
      ELSE variant_raw END, '  ', ' '), '  ', ' '), '  ', ' ')),
  variant_2 = TRIM(REPLACE(REPLACE(REPLACE(
    CASE WHEN instr(variant_raw, ',') > 0
      THEN substr(variant_raw, instr(variant_raw, ',') + 1)
      ELSE '' END, '  ', ' '), '  ', ' '), '  ', ' '));

UPDATE sales_order_items
SET
  variant_1 = TRIM(REPLACE(REPLACE(REPLACE(
    CASE WHEN instr(variant_raw, ',') > 0
      THEN substr(variant_raw, 1, instr(variant_raw, ',') - 1)
      ELSE variant_raw END, '  ', ' '), '  ', ' '), '  ', ' ')),
  variant_2 = TRIM(REPLACE(REPLACE(REPLACE(
    CASE WHEN instr(variant_raw, ',') > 0
      THEN substr(variant_raw, instr(variant_raw, ',') + 1)
      ELSE '' END, '  ', ' '), '  ', ' '), '  ', ' '));

-- Log edit massal satu batch supaya undo bisa mengembalikan nilai lama.
CREATE TABLE IF NOT EXISTS cost_edit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at TEXT NOT NULL,
  undone_at TEXT,
  scope TEXT NOT NULL,
  filter_json TEXT NOT NULL DEFAULT '{}',
  keys_json TEXT NOT NULL DEFAULT '[]',
  edit_hpp INTEGER NOT NULL DEFAULT 0,
  edit_units INTEGER NOT NULL DEFAULT 0,
  hpp_value INTEGER,
  units_value INTEGER,
  all_variants INTEGER NOT NULL DEFAULT 0,
  overwrite INTEGER NOT NULL DEFAULT 0,
  changed_count INTEGER NOT NULL DEFAULT 0,
  skipped_count INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS cost_edit_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  log_id INTEGER NOT NULL REFERENCES cost_edit_log(id) ON DELETE CASCADE,
  product_key TEXT NOT NULL,
  hpp_before INTEGER NOT NULL,
  hpp_after INTEGER NOT NULL,
  units_before INTEGER NOT NULL,
  units_after INTEGER NOT NULL,
  units_override_before INTEGER,
  units_override_after INTEGER,
  updated_at_before TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_cost_edit_items_log ON cost_edit_items(log_id);
