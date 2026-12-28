# Store database release checklist

**Release decision on 28 December 2026 — publish the backend first.**
The owner approved the inventory migration and Aiven verification passed
at 22:02 UTC. Prisma reported no pending migrations. The new API checks the
schema before listening. Wait for the intended Render revision to serve
healthy responses before publishing the Vercel frontend. Render was last
configured to deploy backend `main` after CI passes. Current host settings
and preview triggers could not be independently confirmed.

## Database and migration history

Production was verified on Aiven PostgreSQL **18.7** in Amsterdam with UTF-8.
The isolated PostgreSQL 18.7 tests use the same provider. The name
`public.mysql_unicode_ci` identifies a PostgreSQL ICU collation retained for
case and accent handling. The historical [MySQL conversion](MYSQL-POSTGRESQL-MIGRATION.md)
is complete. Use only `prisma/migrations` with the PostgreSQL client.

| Migration in application order | Last verified production state |
| --- | --- |
| [20261117000000_postgresql_baseline](../prisma/migrations/20261117000000_postgresql_baseline/migration.sql) | Applied. The baseline checksum matched. |
| [20261227000000_add_bilingual_catalog_fields](../prisma/migrations/20261227000000_add_bilingual_catalog_fields/migration.sql) | Applied with approval. All eight fields and all 67 product name pairs were verified on 28 December at 19:09 UTC. |
| [20261228000000_protect_stock_writes](../prisma/migrations/20261228000000_protect_stock_writes/migration.sql) | Applied with separate approval. This was the only pending migration. A new connection verified all three checksums and the inventory schema. |

### Production checks after the stock migration

The preflight and verification used read-only transactions with verified
TLS. All 17 pre-existing business tables matched by row count and content
across the change, excluding the newly added nullable actor column. The 67
product name pairs survived. Both checks found zero negative balances,
ledger discrepancies and over-returned sale or purchase lines. Both new
constraints were validated. The request table was empty and all historical
movements had a null actor.

The owner chose to rely on the existing Backblaze backups. The earlier local
archive checksum and restore evidence were checked. No new production backup
was created and the latest B2 archive was not independently restored. See
[recovery limitations](BACKUP-RECOVERY.md) before any data recovery.

The approved catalog operation added 64 English names and three Arabic names.
Each original name survived in one of the two fields. The verification found
no other changes to the protected business data. Keep the applied SQL and
existing name pairs intact. Do not rerun the backfill or translation operation.
Recheck current counts against legitimate product edits since that snapshot.

## Bilingual fields

Each field below is nullable, uses `public.mysql_unicode_ci` and has no
default or new index. The migration copied the original text into the new
fields. A copied value is not proof of translation. Arabic display falls back
to the base field when a translation is absent. Admin forms edit the two
values independently.

| Table | SQL column | Prisma field | Type |
| --- | --- | --- | --- |
| `categories` | `name_ar` | `nameAr` | `varchar(100)` |
| `categories` | `description_ar` | `descriptionAr` | `text` |
| `products` | `name_ar` | `nameAr` | `varchar(200)` |
| `products` | `description_ar` | `descriptionAr` | `text` |
| `products` | `unit_ar` | `unitAr` | `varchar(20)` |
| `suppliers` | `name_ar` | `nameAr` | `varchar(150)` |
| `expense_categories` | `name_ar` | `nameAr` | `varchar(100)` |
| `expenses` | `description_ar` | `descriptionAr` | `varchar(300)` |

The existing `settings` table holds `store.name_ar`, `store.tagline_ar`,
`store.description_ar`, `store.address_ar` and `store.opening_hours_ar`.
Their API fields are `storeNameAr`, `taglineAr`, `descriptionAr`, `addressAr`
and `openingHoursAr`. They require no DDL. Only product names received the
separate live translation pass. Other content and local trade terminology
remain subject to owner review.

## Owner release sequence

The production database steps are complete for this release. **Do not run
the migrations again.** If the revision and database state still match this
record, continue from the code review to the backend publication in step 6.
Steps 2–5 document the upgrade path for an environment still on the
bilingual schema.

1. **Review the release.** Confirm the source and rollback revisions for both
   services. Review new files alongside tracked edits. Keep private settings,
   recordings, archives and local test artifacts out of the change. Use a
   non-deploying review branch with no production access if available.
   Run the [backend gates](../README.md#tests) and the frontend's unit, build
   and isolated browser checks.
2. **Establish the target and recovery point.** Obtain specific approval for
   the stock migration. Schedule a quiet window and pause stock, catalog and
   financial writes. Keep the previous revisions available. Confirm the actual
   Render database destination against the intended Aiven service privately.
   Check a fresh [verified recovery point](BACKUP-RECOVERY.md) taken after the
   product translations. Check the backup and restore evidence and allow for
   later writes. The pre-translation archive alone cannot recover the current
   catalog. Keep certificate and hostname verification enabled throughout.
3. **Run the read-only checks below.** Stop on an unexpected result. Compare
   the database migration checksums with the exact reviewed SQL files. Confirm
   that only the stock migration remains pending. If it already completed,
   verify the resulting schema and investigate any drift before proceeding.
4. **Apply the approved change once.** From the reviewed backend release with
   locked dependencies installed, use the approved migration role and private
   `DATABASE_URL` and `DATABASE_SSL_CA_FILE` settings. Keep secrets out of
   arguments and output. Confirm the migration directory contains exactly the
   three entries above. Only then run `npm run db:deploy`. Prisma applies
   **every pending migration**. Keep this command out of Render builds,
   startup and ordinary CI against production.
5. **Verify the result before publishing backend `main`.** Repeat the checks
   below and confirm the data counts are unchanged. Record the completed
   migration, timestamp and reviewed revision. Keep the write pause until
   compatible revisions are serving.
6. **Release the backend first.** Require a successful Backend CI run for
   the intended commit. Check the serving Render revision, `GET /api/ready`,
   existing public data in both languages, and read-only admin reports. Check
   `GET /api/admin/inventory/reconciliation` with an authorized session.
   Expect `data.meta.total` to be zero. Follow the
   [Render procedure](RENDER-DEPLOYMENT.md) for readiness and rollback.
7. **Release the frontend second.** Check the Vercel revision, server API
   origins, proxy, existing session, language switch, text direction and
   dashboard totals for a matching report period. Use existing records only.
   Resume writes after the checks pass. Confirm the next scheduled backup
   includes the request table and actor column.

## Read-only verification

Use an approved read-only connection, a trusted CA and full TLS hostname
verification. From the backend directory, with the connection supplied
privately to the PostgreSQL client, run

```sh
psql -X -v ON_ERROR_STOP=1 -P pager=off -f scripts/verify-store-release.sql
```

[The script](../scripts/verify-store-release.sql) takes a read-only snapshot,
reports aggregate counts and schema metadata, and rolls back. Inspect the
results even if the command succeeds. A zero exit status only confirms that
the statements ran.

| Check | Before the stock migration | After the stock migration |
| --- | --- | --- |
| PostgreSQL | Expected version number `180007`, UTF-8, stored and installed ICU versions match (verified `153.128`) | Same. Resolve any version change before relying on the rehearsal. |
| Prisma history | First two migrations completed, no unexplained failures, rollbacks or checksum changes | All three completed with matching checksums |
| Catalog | Eight fields as listed above. Compare name pairs with the current catalog. | Identical fields, product count and paired-name count |
| Ledger and returns | Zero negative balances, stock discrepancies and over-returned sales or purchase lines | All four counts remain zero |
| Inventory columns | Both inventory result sets empty | Nullable `stock_movements.actor_admin_id varchar(191)` plus five `stock_requests` columns |
| Constraints | Neither new constraint present | Validated `products_stock_nonnegative` and `stock_requests_pkey (admin_id, key)` |

The request table holds `admin_id`, a case-sensitive `key` using collation
`C`, `payload_hash`, `response` and `created_at`. After the migration, this
additional read-only check must return zero.

```sql
SELECT count(*) AS incomplete_requests
FROM public.stock_requests
WHERE response IS NULL;
```

The stock migration uses a single transaction with a five-second lock timeout.
It refuses existing negative balances and makes no automatic corrections.
Historical actors remain null. Allow time for the product constraint scan and
brief table locks. No seed, reset or schema push belongs in this procedure.

## Recovery

- **Before publication**, keep the previous application serving. If a lock
  times out or the transaction fails, inspect the actual schema and Prisma
  history before retrying. A failed migration can leave a history entry even
  when the DDL rolled back. Resolve it through the reviewed Prisma recovery
  process only after confirming the exact database state.
- **After publication**, pause writes. Return the frontend to the last
  compatible deployment before reverting the backend. Leave additive columns,
  constraints and request records in place. Earlier clients cannot guarantee
  replay protection. Confirm the outcome of any uncertain transaction from
  its document and ledger before retrying.
- **If data recovery is needed**, restore a verified archive to an isolated
  compatible PostgreSQL instance first. Compare all tables, row fingerprints,
  sequences, constraints, request records and later activity. Reconcile any
  gap before an explicitly approved cutover. Never overwrite the live service
  as a routine application rollback.

## Local verification on 28 December 2026

| Check | Result |
| --- | --- |
| API | 143 unit tests across 12 suites and 125 PostgreSQL API tests across 5 suites passed |
| Database upgrade | 1 populated upgrade test passed. Fresh install and the separate two-to-three migration rehearsal passed on PostgreSQL 18.7. |
| Browser and frontend | 13 unit tests and 10 Chromium tests passed. Final test data had no negative balances, ledger differences, over-returns or incomplete requests. |
| Build checks | Both production builds, both TypeScript checks and both ESLint runs passed |
| Recovery tools | 13 historical importer tests and 10 backup tests passed. A separate synthetic recovery verified all 19 tables, including Prisma history. |

All counted suites finished with zero failures and zero skips. These are local
results. Hosted CI, image deployment, live release verification and the latest
off-site restore evidence remain separate checks.

## Changelog

- Serialized returns and product cost edits, added retry protection and
  administrator attribution, preserved movement history and added a
  [read-only reconciliation endpoint](../README.md#stock).
- Aligned the dashboard and reports on net figures, historical cost,
  partial credits and reporting periods. See the
  [accounting definitions](../README.md#reporting-definitions).
- Added bilingual editing, browser-language defaults, decimal input handling
  and [stock retry rules](../README.md#retrying-stock-writes).
- Added isolated PostgreSQL CI, populated upgrade coverage, a startup schema
  check and release verification SQL. Future database changes require
  separate owner approval.
