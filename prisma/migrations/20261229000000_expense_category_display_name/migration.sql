-- Preserve uniqueness for English names. For Arabic-only categories the
-- Arabic name is the key, so different names can share a blank English field.
BEGIN;
SET LOCAL lock_timeout = '5s';

CREATE UNIQUE INDEX "expense_categories_display_name_key"
    ON "expense_categories" ((COALESCE(NULLIF("name", ''), "name_ar")));
DROP INDEX "expense_categories_name_key";

COMMIT;
