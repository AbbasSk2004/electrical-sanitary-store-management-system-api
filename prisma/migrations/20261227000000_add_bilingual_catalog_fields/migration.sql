-- Adds an Arabic translation column beside every human-readable catalogue /
-- expense field.  The base column remains the default-display value (English in
-- the demo catalogue); the `*_ar` column is used when the request locale is
-- Arabic and falls back to the base column when it is NULL.
--
-- Existing rows are back-filled so an Arabic-only dataset keeps its Arabic text
-- available in Arabic mode; the base column is left untouched.
BEGIN;
SET LOCAL TIME ZONE 'UTC';

ALTER TABLE "categories"
    ADD COLUMN "name_ar" VARCHAR(100) COLLATE "public"."mysql_unicode_ci",
    ADD COLUMN "description_ar" TEXT COLLATE "public"."mysql_unicode_ci";

ALTER TABLE "products"
    ADD COLUMN "name_ar" VARCHAR(200) COLLATE "public"."mysql_unicode_ci",
    ADD COLUMN "description_ar" TEXT COLLATE "public"."mysql_unicode_ci",
    ADD COLUMN "unit_ar" VARCHAR(20) COLLATE "public"."mysql_unicode_ci";

ALTER TABLE "suppliers"
    ADD COLUMN "name_ar" VARCHAR(150) COLLATE "public"."mysql_unicode_ci";

ALTER TABLE "expense_categories"
    ADD COLUMN "name_ar" VARCHAR(100) COLLATE "public"."mysql_unicode_ci";

ALTER TABLE "expenses"
    ADD COLUMN "description_ar" VARCHAR(300) COLLATE "public"."mysql_unicode_ci";

-- Back-fill: an existing row's base value is its Arabic text, so copy it into
-- the translation column.  The fallback logic would also work, but copying makes
-- the record explicit and lets the base value be edited later without losing
-- the original Arabic wording.
UPDATE "categories"        SET "name_ar" = "name", "description_ar" = "description" WHERE "name_ar" IS NULL;
UPDATE "products"          SET "name_ar" = "name", "description_ar" = "description", "unit_ar" = "unit" WHERE "name_ar" IS NULL;
UPDATE "suppliers"         SET "name_ar" = "name" WHERE "name_ar" IS NULL;
UPDATE "expense_categories" SET "name_ar" = "name" WHERE "name_ar" IS NULL;
UPDATE "expenses"          SET "description_ar" = "description" WHERE "description_ar" IS NULL;

COMMIT;
