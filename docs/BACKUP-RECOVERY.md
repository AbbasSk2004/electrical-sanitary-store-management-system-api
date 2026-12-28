# PostgreSQL backup and recovery

The Store uses Aiven PostgreSQL 18.7. The owner confirms that GitHub Actions
already backs it up to Backblaze B2. Preserve the current workflow, secrets
and retention. Confirm the latest successful run and restore evidence before
a release. This document records the process without certifying a new remote run.

For the [inventory release](STORE-RELEASE.md), the owner elected to rely on
existing Backblaze backups. The earlier local archive and restore evidence
were checked. No fresh production backup or independent B2 restore was made
for the stock migration. Keep the pre-bilingual archive and reports private.
Restoring that older archive alone would lose the name updates and later writes.
Future recovery checks must include the new `stock_requests` table and
`stock_movements.actor_admin_id` in restore comparisons. Replay responses
can contain sensitive document details.

The MySQL source and all historical MySQL backups must remain intact until the owner approves retirement. The old `scripts/migrate-to-aiven.mjs` importer is disabled because it dropped nonempty targets. Old MySQL `.sql.gz.gpg` files require MySQL/MariaDB restore tools; PostgreSQL cannot restore them.

## What the tooling verifies

`scripts/postgres-backup.mjs` calls `pg_dump --format=custom --no-owner --no-privileges` to capture the complete PostgreSQL database. It exports a `REPEATABLE READ, READ ONLY` snapshot and uses the same snapshot to fingerprint every table and create the dump. Values are serialized by PostgreSQL into deterministic JSONB text and hashed with SHA-256; financial numbers never pass through JavaScript floating-point conversion. Counts and fingerprints include the PostgreSQL `_prisma_migrations` ledger and any extra non-system tables.

Each timestamped archive has:

- `.dump`: native custom-format PostgreSQL archive.
- `.dump.sha256`: SHA-256 checksum and archive filename.
- `.dump.json`: creation status, timestamps, size, PostgreSQL version, schema metadata, every table's count and full-row fingerprint, indexes, constraints, foreign-key orphan counts, sequence definitions/state, enums, collations, functions, and triggers. It contains no URLs, passwords, or record values; treat it as private operational information.
- `.dump.restore-verified.json`: evidence created only after a successful complete test restore and matching reconciliation. Each verification also creates a separate timestamped report.

Archive creation and `pg_restore --list` alone leave the backup in **Needs Restore Verification** status. Restore verification compares every row via fingerprints, checks table/schema/index/constraint metadata, verifies zero orphaned foreign keys, and compares sequence state and safe next values. A failed tool command or warning rejects certification. No failed rows are ignored.

Sequences are not MVCC transactional. Concurrent writes can advance a sequence between fingerprinting and dumping; such a backup will fail the exact restore comparison and must be retried during a quiet period or maintenance window. The process does not certify a mismatched backup. Matching PostgreSQL major versions and compatible ICU collation versions are required; collation/version differences surface for review rather than being silently accepted.

The checked Aiven source and local Windows recovery server both report `153.128` for the custom `mysql_unicode_ci` collation, including the source's actual library version. ICU package numbers differ from PostgreSQL collation version strings: Debian Trixie's ICU 76.1 and the local ICU 77.1 both use UCA 16 root data, which yields `153.128`. The explicit `postgres:18-trixie` recovery image is therefore retained. Ubuntu 26.04 and Alpine 3.24 package ICU 78 with UCA 17 data; upgrading to those would change the root collation version. Check the actual runtime collation after image updates and require a successful exact restore.

Use this read-only query on the source and restored database when reviewing collation compatibility:

```sql
SELECT collname, collversion AS stored_version,
       pg_collation_actual_version(oid) AS actual_version
FROM pg_collation
WHERE collname = 'mysql_unicode_ci';
```

`pg_dump` normally omits an explicit collation `VERSION`, so a restore can recompute a different version without warning. The verifier compares the stored source and recovery versions and rejects that mismatch. Do not override a version or run `REFRESH VERSION` merely to make verification pass.

## Local commands

Install PostgreSQL 18 client tools and the backend dependencies. The CLI reads
`PG_BACKUP_DATABASE_URL` from a private process environment. Specify
`PG_BIN_DIR` if the tools are outside the search path. For an authorized
backup, use `node scripts/postgres-backup.mjs backup`. The CLI does not
automatically load the application environment.

The default directory is `backend/backups/`, excluded from Git. A custom destination can be selected with `--file`; the filename must be new. Partial files and a credential-free failure report are preserved if a backup fails. Local archives are plaintext: restrict directory access to the owner and encrypt them before external storage. On Windows, confirm the directory's NTFS ACL permits only intended users; POSIX file modes alone do not establish Windows ACL protection.

Inspect the checksum and archive before recovery:

```powershell
node scripts/postgres-backup.mjs inspect --file 'backups\postgres_TIMESTAMP.dump'
```

For remote Aiven connections, require full TLS certificate and hostname
verification and supply the approved CA through `DATABASE_SSL_CA_FILE`.
The CLI accepts only the TLS mode URL option. Reserve one verification
connection and another for the native dump.

The API runtime additionally supports `DATABASE_SSL_CA_PEM` as a multiline environment value. Native backup/restore and Prisma migration commands remain file-based; they do not consume this inline runtime setting.

## Safe recovery drill

1. Select a known archive with its checksum and manifest. Keep the original files intact.
2. Start a disposable local PostgreSQL 18 instance. Create a fresh empty database whose name ends in `_restore_test`, such as `accounting_restore_test`.
3. Set `RESTORE_TEST_DATABASE_URL` privately to that loopback instance (`127.0.0.1`, `localhost`, or `::1`). Local testing may use `sslmode=disable`.
4. Run the verifier:

```powershell
node scripts/postgres-backup.mjs verify-restore --file 'backups\postgres_TIMESTAMP.dump'
```

5. Require `status: Completed`, matching full-row fingerprints, valid foreign keys, and matching sequences in the report. A failed checksum stops before any database writes. Remote hosts, unsuffixed database names, the backup's source endpoint, and nonempty targets are refused. Restore uses `pg_restore --single-transaction --exit-on-error --no-owner --no-privileges`; it never requests `--clean`, drops objects, or modifies the production database.
6. If verification fails, preserve the report and target for investigation. Use a newly created disposable database for a retry. This command deliberately does not delete or clear used test databases.
7. For an actual disaster, restore to a replacement service and verify it first. Routing traffic to that replacement is a separately approved production change. Reconfigure role ownership/grants explicitly; `--no-owner --no-privileges` avoids replaying Aiven managed-role ownership.

Only restore archives from trusted sources. A PostgreSQL archive may contain executable database functions.

## Existing scheduled destination and retention

The existing [GitHub Actions workflow](../.github/workflows/db-backup.yml)
is scheduled daily at **02:00 UTC**. It uses the PostgreSQL 18 client and an
isolated `postgres:18-trixie` recovery service. It restores the complete archive,
packages the dump, checksum, manifest and recovery evidence, encrypts the bundle
with GPG AES-256 and uploads it and an outer checksum to Backblaze B2. Retention
keeps the two newest PostgreSQL bundles and checksums in `backups/postgresql/`.
The historical MySQL archive prefix is excluded from that pruning.

Preserve the following existing GitHub configuration.

| Setting | Purpose |
| --- | --- |
| Secret `POSTGRES_BACKUP_DATABASE_URL` | PostgreSQL URL with `sslmode=verify-full`; use a suitable approved backup role |
| Secret `POSTGRES_CA_PEM` | Aiven CA certificate contents |
| Secret `BACKUP_ENCRYPTION_PASSPHRASE` | Existing GPG encryption passphrase; keep a recoverable copy outside the database |
| Secrets `B2_APPLICATION_KEY_ID`, `B2_APPLICATION_KEY`, `B2_BUCKET_NAME` | Existing B2 destination credentials; key must cover the PostgreSQL prefix and authorized retention deletion |
| Repository variable `POSTGRES_BACKUPS_ENABLED` | Controls the scheduled PostgreSQL job. A skipped job does not produce a backup. |

GitHub scheduling is best effort. Verify run timestamps and off-site objects
regularly, including after upgrades. Two archives provide a short recovery
window. Protect a separate recovery point for each approved schema change.
The database keepawake workflow is independent of archive verification.

### Powered-off Aiven Free service

Aiven Free services can be powered off after inactivity. A powered-off service has no DNS record, so the PostgreSQL hostname returns `NXDOMAIN`. Database pings from GitHub Actions do not prevent this, and a GitHub schedule can run hours apart or be disabled after 60 days without repository activity. This failure is unrelated to repository renames or GitHub secrets: the backup URL and CA remain valid, but both workflows fail quickly because the host cannot resolve. The Render API also loses database connectivity.

Recovery requires the service owner:

1. Open the Aiven Console for project `abbasskaiki404-2f0c` and service `store-postgresql`.
2. Check the service event log and state. If it is `POWEROFF`, choose **Actions → Power on service** and wait for `RUNNING` (power-on can take several minutes while Aiven restores the service).
3. Confirm the hostname resolves again and `https://skaiki-store-backend.onrender.com/api/ready` returns HTTP 200.
4. Re-run **Keep Aiven PostgreSQL Awake** and **Automated PostgreSQL Backup** with `workflow_dispatch` and confirm both succeed.

Check service state and DNS before considering credential changes. A paid
service change or new automation requires a separate decision. For a recovery
drill, use an approved encrypted bundle and keep verification material private.

To recover an encrypted remote bundle, download its `.sha256`, verify the outer checksum, decrypt privately with GPG, inspect tar contents before extraction, and extract into a new private directory. Then use the native archive verifier above to verify its inner checksum and restore it into a fresh disposable database. Never decrypt customer/accounting backups into a public directory.

## Aiven managed backups

The Aiven Console inspection showed managed disaster-recovery snapshots on the current Free service. Preserve those as additional recovery protection and confirm the target PostgreSQL service's snapshot/restore options in its Console. The exact user-accessible restore options on Free still need confirmation; do not assume the paid plans' restore features are available. Independent, verified native archives remain necessary, and managed snapshots do not replace off-site restore drills.

## Test execution

Run `npm run test:backup` with an isolated loopback administrator connection
in `BACKUP_TEST_ADMIN_URL`, the PostgreSQL client directory in `PG_BIN_DIR`
and a GPG executable in `GPG_BINARY` for encryption coverage. Use synthetic
fixtures. The 28 December 2026 PostgreSQL 18.7 run passed 10 tests with
zero failures or skips, including local encryption and recovery. It did not
exercise an off-site download or a live production restore.

### Earlier drill evidence

Local execution on 2026-11-17 with PostgreSQL 18 and the available GPG client: **9 tests passed, 0 failed, 0 skipped**. The fixture verified 1,005 financial records across two tables, exact `NUMERIC(18,4)` extremes/negative/zero values, microsecond timestamps, Arabic/JSON/ENUM values, indexes, a view, trigger/function, ICU collation, relationships and sequences. It also verified checksum corruption rejection, existing-output and nonempty-target preservation, remote/production target guards, and SHA-256-identical decryption of an AES-256 encrypted archive bundle. Isolated fixture evidence was retained privately; no production database was used.

A separate full application archive/recovery drill on the same date also **Completed**: all 18 tables (17 application tables plus `_prisma_migrations`) and all 80 local test records matched their source counts and complete row fingerprints. Indexes, constraints, foreign keys, custom collation and sequence definitions/state matched; next sequence values remained safe. This verifies the actual PostgreSQL application baseline rather than only the synthetic backup fixture. The successful archive, checksum, manifest and complete recovery report are retained in the ignored `backups/` directory. This local result does not certify a production data migration or an off-site recovery.
