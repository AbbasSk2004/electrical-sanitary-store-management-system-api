# Store database release checklist

**All four production migrations were verified on 29 December 2026 at
09:30 UTC.** The bilingual editor release needs no further database command.
Keep the applied SQL unchanged. Publish backend `main` first, confirm that
Render serves the new revision and passes readiness, then publish frontend
`main`. The two repositories deploy independently.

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
| [20261229000000_expense_category_display_name](../prisma/migrations/20261229000000_expense_category_display_name/migration.sql) | Applied on 29 December at 09:30 UTC. The replacement index is valid and unique. All four checksums matched. |

### Production checks after the expense category migration

Prisma identified one pending migration before the change and reported the
schema up to date afterwards. A new connection verified the expression on
`expense_categories_display_name_key` and the removal of the English-only
index. Both checks used read-only transactions with verified TLS.

Row counts and content fingerprints matched across all 18 business tables,
including 67 bilingual products, 67 product images and seven expense
categories. Both checks found zero duplicate or blank expense category
names, negative balances, stock discrepancies, over-returned lines or
incomplete stock requests. The owner chose to use an existing backup.
No new backup or restore was performed for this migration.

The existing Render readiness endpoint, Vercel homepage and public catalog
requests in both languages returned HTTP 200 after the database change.
Repeat those checks on the new application revisions after publishing.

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
default. Display values fall back to the populated language in either
direction. Admin forms edit the two values independently. Expense category
names are unique on `COALESCE(NULLIF(name, ''), name_ar)`.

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

1. **Check both repositories.** Include the new source files, the SQL file
   already applied in production and the frontend lockfile. Exclude private
   settings, archives, recordings and local test output. Keep the last
   serving revisions available for rollback. Run the
   [backend checks](../README.md#tests) and the frontend's unit, build and
   isolated browser checks.
2. **Confirm the schema.** The production state for this release is the
   final column of the verification table below. Investigate unexpected
   differences before publishing. Keep production migrations out of
   Render builds, application startup and ordinary CI.
3. **Publish backend `main` first.** Require a successful Backend CI run for
   the intended commit. Check the serving Render revision, `GET /api/ready`,
   existing public data in both languages, and read-only admin reports. Check
   `GET /api/admin/inventory/reconciliation` with an authorized session.
   Expect `data.meta.total` to be zero. Follow the
   [Render procedure](RENDER-DEPLOYMENT.md) for readiness and rollback.
4. **Publish frontend `main` second.** Check the Vercel revision, server API
   origins, proxy, existing session, language switch, text direction and
   dashboard totals for a matching report period. Use existing records only.
   Resume writes after the checks pass. Confirm the next scheduled backup
   includes the request table and actor column.

For future database changes, confirm the intended Aiven target, the
[recovery point](BACKUP-RECOVERY.md) and the exact pending migrations
with the owner. Schedule a quiet window and pause writes. Use an approved
migration role, verified TLS and private `DATABASE_URL` and
`DATABASE_SSL_CA_FILE` settings. Prisma's `npm run db:deploy` applies
**every pending migration**. Compare the checksums, schema and business
data before and after the operation.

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

| Check | Before the expense category migration | After the expense category migration |
| --- | --- | --- |
| PostgreSQL | Expected version number `180007`, UTF-8, stored and installed ICU versions match (verified `153.128`) | Same. Resolve any version change before relying on the rehearsal. |
| Prisma history | First three migrations completed, no unexplained failures, rollbacks or checksum changes | All four completed with matching checksums |
| Expense categories | Zero duplicate display names and a valid unique `expense_categories_name_key` | Zero duplicates and a valid unique `expense_categories_display_name_key` in place of the previous index |
| Catalog | Eight fields as listed above. Compare name pairs with the current catalog. | Identical fields, product count and paired-name count |
| Ledger and returns | Zero negative balances, stock discrepancies and over-returned sales or purchase lines | All four counts remain zero |
| Inventory columns | Nullable `stock_movements.actor_admin_id varchar(191)` plus five `stock_requests` columns | Unchanged |
| Constraints | Validated `products_stock_nonnegative` and `stock_requests_pkey (admin_id, key)` | Unchanged |

The request table holds `admin_id`, a case-sensitive `key` using collation
`C`, `payload_hash`, `response` and `created_at`. After the migration, this
additional read-only check must return zero.

```sql
SELECT count(*) AS incomplete_requests
FROM public.stock_requests
WHERE response IS NULL;
```

The expense category migration creates the replacement index before removing
the previous one in a single transaction with a five-second lock timeout.
Existing rows stay intact. Allow time for brief table locks. No seed, reset
or schema push belongs in this procedure.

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

## Local verification on 29 December 2026

| Check | Result |
| --- | --- |
| API | 143 unit tests and 128 PostgreSQL API tests passed |
| Database upgrade | A populated upgrade and fresh installation passed on PostgreSQL 18.7 |
| Browser and frontend | 13 unit tests and 11 Chromium tests passed, including English and Arabic translation and mobile navigation |
| Build checks | Both production builds, both TypeScript checks and both ESLint runs passed |
| Historical importer | 13 tests passed |

These are local results. Hosted CI, deployment and verification of the new
revisions take place after the owner publishes each commit.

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
