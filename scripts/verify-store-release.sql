-- Store Management System, PostgreSQL 18. Run with a read-only account.
-- Works both before and after the inventory migration. No row contents or keys.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SET LOCAL statement_timeout = '30s';
SET LOCAL lock_timeout = '3s';

SELECT current_setting('server_version_num') AS version_num,
       current_setting('server_encoding') AS encoding,
       collversion AS stored_icu, pg_collation_actual_version(oid) AS installed_icu
FROM pg_collation
WHERE collname = 'mysql_unicode_ci' AND collnamespace = 'public'::regnamespace;

SELECT migration_name, checksum AS sql_sha256, finished_at IS NOT NULL AS completed,
       rolled_back_at IS NOT NULL AS rolled_back
FROM public._prisma_migrations
ORDER BY started_at;

-- Expect all eight nullable columns, no defaults and the existing ICU collation.
SELECT table_name, column_name, data_type, character_maximum_length,
       is_nullable, column_default IS NULL AS no_default, collation_name
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name, column_name) IN (
    ('categories', 'name_ar'), ('categories', 'description_ar'),
    ('products', 'name_ar'), ('products', 'description_ar'), ('products', 'unit_ar'),
    ('suppliers', 'name_ar'), ('expense_categories', 'name_ar'), ('expenses', 'description_ar')
  )
ORDER BY table_name, column_name;

SELECT count(*) AS products,
       count(*) FILTER (WHERE nullif(btrim(name), '') IS NOT NULL
                          AND nullif(btrim(name_ar), '') IS NOT NULL) AS paired_names,
       count(*) FILTER (WHERE stock_quantity < 0) AS negative_balances
FROM public.products;

-- Include inactive products and those with no opening movement.
WITH ledger AS (
  SELECT product_id, sum(quantity) AS units
  FROM public.stock_movements
  GROUP BY product_id
)
SELECT count(*) AS stock_discrepancies
FROM public.products p LEFT JOIN ledger l ON p.id = l.product_id
WHERE p.stock_quantity <> coalesce(l.units, 0);

-- Check for historical over-returns without modifying documents.
WITH credited AS (
  SELECT r.sale_id, i.product_id, sum(i.quantity) AS units
  FROM public.sale_returns r
  JOIN public.sale_return_items i ON i.sale_return_id = r.id
  WHERE r.sale_id IS NOT NULL
  GROUP BY r.sale_id, i.product_id
), sold AS (
  SELECT sale_id, product_id, sum(quantity) AS units
  FROM public.sale_items
  GROUP BY sale_id, product_id
)
SELECT count(*) AS over_returned_sale_lines
FROM credited c LEFT JOIN sold s USING (sale_id, product_id)
WHERE c.units > coalesce(s.units, 0);

WITH credited AS (
  SELECT r.purchase_id, i.product_id, sum(i.quantity) AS units
  FROM public.purchase_returns r
  JOIN public.purchase_return_items i ON i.purchase_return_id = r.id
  WHERE r.purchase_id IS NOT NULL
  GROUP BY r.purchase_id, i.product_id
), received AS (
  SELECT purchase_id, product_id, sum(quantity) AS units
  FROM public.purchase_items
  GROUP BY purchase_id, product_id
)
SELECT count(*) AS over_returned_purchase_lines
FROM credited c LEFT JOIN received p USING (purchase_id, product_id)
WHERE c.units > coalesce(p.units, 0);

-- Require zero duplicate names before replacing the English-only index.
SELECT count(*) AS duplicate_expense_category_names
FROM (
  SELECT coalesce(nullif(name, ''), name_ar) AS display_name
  FROM public.expense_categories
  GROUP BY 1
  HAVING count(*) > 1
) AS duplicates;

SELECT indexrelid::regclass AS index_name, indisunique, indisvalid,
       pg_get_indexdef(indexrelid) AS definition
FROM pg_index
WHERE indrelid = 'public.expense_categories'::regclass
  AND indexrelid IN (to_regclass('public.expense_categories_name_key'),
                     to_regclass('public.expense_categories_display_name_key'));

-- Both final result sets are empty before the stock migration.
-- Afterwards expect six columns and two validated constraints.
SELECT table_name, column_name, data_type, character_maximum_length,
       is_nullable, collation_name
FROM information_schema.columns
WHERE table_schema = 'public' AND (
  (table_name = 'stock_movements' AND column_name = 'actor_admin_id')
  OR table_name = 'stock_requests'
)
ORDER BY table_name, ordinal_position;

SELECT conname, convalidated, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE (conrelid = to_regclass('public.products') AND conname = 'products_stock_nonnegative')
   OR (conrelid = to_regclass('public.stock_requests') AND conname = 'stock_requests_pkey')
ORDER BY conname;
ROLLBACK;
