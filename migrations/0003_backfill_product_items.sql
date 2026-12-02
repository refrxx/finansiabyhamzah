-- Backfill sekali pakai: items_desc lama → sales_order_items + master HPP.
-- Hanya order yang belum punya item; HPP master yang sudah ada tidak disentuh.
WITH RECURSIVE split(order_id, rest, part) AS (
  SELECT id, items_desc || ';', ''
  FROM sales_orders
  WHERE items_desc <> ''
    AND NOT EXISTS (SELECT 1 FROM sales_order_items i WHERE i.order_id = sales_orders.id)
  UNION ALL
  SELECT
    order_id,
    substr(rest, instr(rest, ';') + 1),
    trim(substr(rest, 1, instr(rest, ';') - 1))
  FROM split
  WHERE instr(rest, ';') > 0
),
parsed AS (
  SELECT
    order_id,
    trim(part) AS raw,
    CASE WHEN instr(lower(trim(part)), ' x') > 0
      THEN trim(substr(trim(part), 1, instr(lower(trim(part)), ' x') - 1))
      ELSE trim(part) END AS base
  FROM split
  WHERE trim(part) <> ''
),
lines AS (
  SELECT
    order_id,
    CASE WHEN instr(base, ' (') > 0 AND instr(base, ')') > instr(base, ' (')
      THEN trim(substr(base, 1, instr(base, ' (') - 1))
      ELSE base END AS name,
    CASE WHEN instr(base, ' (') > 0 AND instr(base, ')') > instr(base, ' (')
      THEN trim(substr(base, instr(base, ' (') + 2, instr(base, ')') - instr(base, ' (') - 2))
      ELSE '' END AS variation,
    CASE WHEN instr(lower(raw), ' x') > 0
      THEN CAST(substr(raw, instr(lower(raw), ' x') + 2) AS INTEGER)
      ELSE 1 END AS qty
  FROM parsed
)
INSERT INTO sales_order_items (order_id, product_key, product_name, variation, qty, line_total, created_at)
SELECT
  order_id,
  lower(replace(replace(trim(name), '  ', ' '), '  ', ' ')) || '|' ||
    lower(replace(replace(variation, '  ', ' '), '  ', ' ')),
  name,
  variation,
  CASE WHEN qty > 0 THEN qty ELSE 1 END,
  0,
  strftime('%Y-%m-%dT%H:%M:%S', 'now')
FROM lines
WHERE name <> '';

INSERT INTO product_hpp (product_key, product_name, variation, hpp, source, created_at, updated_at)
SELECT DISTINCT
  i.product_key, i.product_name, i.variation, 0, 'import',
  strftime('%Y-%m-%dT%H:%M:%S', 'now'), strftime('%Y-%m-%dT%H:%M:%S', 'now')
FROM sales_order_items i
WHERE NOT EXISTS (SELECT 1 FROM product_hpp p WHERE p.product_key = i.product_key);
