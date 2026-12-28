-- Stop for manual reconciliation if legacy stock is negative. Do not repair it here.
BEGIN;
SET LOCAL lock_timeout = '5s';

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM "products" WHERE "stock_quantity" < 0) THEN
        RAISE EXCEPTION 'Negative stock exists. Reconcile before continuing.';
    END IF;
END
$$;

ALTER TABLE "products" ADD CONSTRAINT "products_stock_nonnegative"
    CHECK ("stock_quantity" >= 0);
ALTER TABLE "stock_movements" ADD COLUMN "actor_admin_id" VARCHAR(191);

-- Idempotency tokens are opaque and case sensitive. Do not use the catalogue collation.
CREATE TABLE "stock_requests" (
    "admin_id" VARCHAR(191) NOT NULL,
    "key" VARCHAR(128) COLLATE "C" NOT NULL,
    "payload_hash" CHAR(64) NOT NULL,
    "response" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "stock_requests_pkey" PRIMARY KEY ("admin_id", "key")
);
COMMIT;
