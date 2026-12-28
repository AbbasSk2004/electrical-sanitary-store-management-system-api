# Store Management System on Render

## Current release gate

The API runs on Render, the storefront runs on Vercel and the verified database
is Aiven PostgreSQL 18.7 in Amsterdam. The approved stock migration passed
production verification at 22:02 UTC on 28 December 2026. All 67 product
name pairs remained intact. [Review the release record](STORE-RELEASE.md)
and publish the backend first. Verify the serving commit, readiness and
inventory reconciliation before publishing the frontend.

## November 2026 hosting migration record

Render Free and Vercel passed the November acceptance checks. Google Cloud
cleanup concluded on 18 November 2026, including the Store Cloud Run service,
Cloud Build trigger and both Developer Connect links. The observations and
identifiers below describe that cutover. Recheck live settings and release
identities for each new deployment.

Backend base commit: `5e9f0add10864b7b7a2c2c733fd2826d63faef40`. Frontend base commit: `402e49ac09864748953d78f9c7a218a28522037a`. The owner published backend release `210026c1b52d89416bc232889bfec961a11dd341`, whose GitHub CI succeeded. The final cache/frontend release is `d9806f1c034b665c3fd90147f8204c17d66ac3ca`, following the proxy repair in `af6a78f71d1f09494125a431c08519c56ae31379` and server-only URL change in `5d7ff56e0184b171902e41be419fb3f06a432c22`.

Render service `srv-dbusm28jo6nc73b1opeg` at `https://skaiki-store-backend.onrender.com` deployed backend release `210026c` successfully in deployment `dep-dbusm3gjo6nc73b1ot4g`. Free, Frankfurt, Docker, `/api/ready`, and **After CI Checks Pass** were verified in the live settings. Vercel final frontend deployment `AUWUBmdAUQ3hL4ddQT2eRyuQVTpF` is Ready. The cleanup ledger and sanitized production evidence are stored in ignored `backups/render-migration/`.

## Production evidence

These results describe the November cutover. Use the [current release record](STORE-RELEASE.md)
for the unpublished inventory build.

| Verification | Observed result |
| --- | --- |
| API smoke suite after proxy repair | **35 passed, 0 failed** on the recorded proxy release; this is separate from the final cache suite |
| Final frontend/cache acceptance suite | **12 passed, 0 failed** against final frontend release `d9806f1` |
| Focused post-retirement check | **4 passed, 0 failed**, November 18 at **18:49:04–18:49:09 UTC**: Render readiness/connected DB, Vercel home, public products proxy and valid sitemap XML all returned HTTP 200. Durations were **721 / 2922 / 923 / 1032 ms**, respectively |
| Local backend and cache wiring checks | **139 backend unit tests** and **61 isolated cache producer wiring checks** passed. These are separate from production checks |
| Preserved scheduled workflows | GitHub showed successful scheduled PostgreSQL backup **#71**, run `44280765208`, on November 18 at **11:57 AM GMT+2**, and successful database keepawake **#240**, run `44286700715`, at **12:34 PM GMT+2**. The existing PostgreSQL TCP monitor was Up |
| Direct Render requests under normal test traffic | 20 requests; minimum **117 ms**, median **245 ms**, maximum **1041 ms** |
| Render application startup log interval | `NestFactory` started the application at **2026-11-18 16:00:26 UTC**; `Bootstrap` logged the listening API at **16:00:30 UTC**, approximately **4 seconds** apart at second-resolution. This excludes build/deploy time and is not a full cold-start measurement |
| Real browser authentication | Password login, session persistence after reload, protected report access, logout and subsequent 401 all passed |
| Natural cold-session observation | Browser reload began at **2026-11-18 17:18:38.056 UTC**. New Render instance `8xz5d` started/listened at **17:18:54/17:18:56 UTC**; authenticated `/auth/me` returned 200 at **17:18:59 UTC**, and dashboard returned 200 at **17:19:00 UTC**. The logged backend responses were approximately **21–23 seconds** after reload; these are timestamp bounds, not precise request TTFB. A later warm public request took **759 ms** |
| Runtime stability | No unexpected crashes were observed during the recorded runtime and test window |
| Render application metrics | Free dashboard explicitly requires an upgrade to paid compute to view application metrics; memory/CPU charts are unavailable under Free. No upgrade was authorized |
| Render resource limits displayed | Memory **512 MB**. Creation displayed **0.1 CPU**, while the live metrics limit label displayed **0.15 CPU**; record this dashboard discrepancy rather than claiming measured CPU allocation or use |
| Local constrained benchmark | **PENDING VERIFICATION**: Docker Desktop Linux daemon was unavailable, so no 512 MB/0.1 CPU container benchmark or measured RSS was obtained |
| Sitemap invalidation on the final release | After safe authenticated invalidation, Render returned a fresh `/api/public/products/sitemap` response with HTTP 200 at **17:37:48 UTC**. An immediate subsequent fill read appeared at **17:37:50 UTC**. Settled ordinary XML requests at **17:45:21–17:45:23 UTC** caused no additional Render sitemap read |
| Sitemap output and steady caching | Dynamic XML contained **77 entries**. Deployed source retains 86400-second tagged data reads, and settled repeated XML requests reused them. No 24-hour wait was performed |
| Google Cloud retirement and expanded cleanup | **COMPLETED**, all ten confirmed top-level store resources and both Developer Connect repository links. Cloud Run absence was verified at **18:28:49 UTC**; final secret absence was verified at **18:54:11 UTC**. Unrelated services, triggers and shared registry/integration remain |

Normal, cold-session and post-retirement observations demonstrate availability within their recorded test windows. The measured cold-session delay is not a guarantee for future wakes; Render documents that waking can take around one minute. Keep measured RSS and CPU use unverified while Free telemetry is unavailable. The final sitemap repair is deployed and its fresh/settled data behavior was observed. Production checks and cleanup results are recorded separately; repeated runs are not added together.

## Service and cost constraints

| Setting | Required value |
| --- | --- |
| Name | `skaiki-store-backend` |
| Source | `AbbasSk2004/store-backend`, branch `main` |
| Runtime | Docker, existing `Dockerfile`, repository-root context |
| Region | Frankfurt (EU Central) |
| Compute | **Free**, $0/month, 512 MB RAM; CPU labels observed as 0.1 at creation and 0.15 in the metrics limit display |
| Instances | One; Free does not support scaling |
| Auto-Deploy | **After CI Checks Pass** (owner's updated instruction) |
| Health Check Path | `/api/ready` |
| Pre-deploy command | Empty. Migration execution is a separate approved operation. |
| Persistent disk / workers / paid products | None |

The creation form defaults to paid compute: explicitly select **Free** and verify the $0 total before submission. Do not add a card, start a trial, or upgrade to resolve performance issues.

The authenticated Render workspace billing page showed Hobby, no card on file, $0 accrued/projected charges, five existing services, **144.42/750 shared Free instance hours** used and **77 MB/5 GB shared bandwidth** used on November 18, 2026. Pipeline usage was 0/500 minutes. These are point-in-time observations, not reserved capacity. Recheck before deployment and periodically thereafter. Existing services compete for the same allowance. A continuously awake service consumes about 720 hours in a 30-day month and 744 hours in a 31-day month.

Free services sleep after approximately 15 minutes without inbound traffic. A request to a sleeping backend may take around one minute to wake it. This can affect uncached catalog reads, searches and sign-in; application/proxy deadlines can expire first. Do not add keepalive jobs or an HTTP monitor that keeps the backend awake. Preserve the existing PostgreSQL TCP monitor and database keepawake workflow. They have different targets and do not justify pinging Render. If Free resources or allowances cannot support this application, report the limitation and optimize within Free limits; do not authorize an upgrade. The retired Cloud Run service is no longer an available fallback.

## Runtime and private environment

Use the existing multi-stage Node 22 Dockerfile. It generates Prisma, builds Nest, installs production dependencies and runs as a non-root user. Nest already listens using `PORT` with host `0.0.0.0`; shutdown hooks disconnect Prisma. Uploaded images remain in Cloudinary.

Use the existing Render environment and the approved private configuration
store. Preserve the working JWT, cookie, Cloudinary and revalidation settings.
Local environment files can contain placeholders or an old database provider.
Do not copy values from them into Render.

| Variables | Check before a release |
| --- | --- |
| `NODE_ENV`, `PORT`, `HOST` | Production mode, Render-supplied port and a listener reachable by Render |
| `DATABASE_URL` | Existing Aiven PostgreSQL service with full TLS verification |
| `DATABASE_SSL_CA_PEM`, `DATABASE_SSL_CA_FILE` | One CA source only. Preserve real newlines for inline PEM. Use an approved file for Prisma migrations. |
| `DATABASE_POOL_SIZE`, `DATABASE_POOL_MIN_IDLE`, `DATABASE_CONNECT_TIMEOUT_MS` | Budget for cold starts and revision overlap. At most five connections per process. |
| `JWT_SECRET`, `JWT_EXPIRES_IN`, `COOKIE_SECURE`, `COOKIE_SAME_SITE`, `COOKIE_DOMAIN` | Retain working first-party proxy settings and secure cookies |
| `CORS_ORIGINS` | Exact storefront origins without wildcards |
| `REVALIDATE_URL`, `REVALIDATE_SECRET` | Storefront revalidation route and matching server-side secret |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Retain the configured image provider |

See [environment variables](../README.md#environment-variables) for all options.
Keep the Aiven service and network controls intact. Use the existing restricted
outbound allow-list where required. Never disable certificate or hostname
verification. Do not run seeders on the host.

The inventory release checks schema compatibility once before listening.
Connectivity alone cannot satisfy that check. The recurring probe below stays cheap.

`GET /api/ready` performs `SELECT 1` in a transaction containing no business writes. It returns 200 only when the query succeeds and 503 otherwise. Acquisition/execution budgets are 1/2 seconds with a 3-second outer response deadline. Overlapping probes share one pending query to avoid consuming the entire five-connection pool during an outage. `/api/health` keeps its previous response contract, including HTTP 200 with a degraded body.

## Publish and deploy future backend releases

1. Review the two repositories separately, including new source files, Prisma
   migrations, workflow changes and existing local work. Exclude credentials,
   backups, recordings and local test output. Confirm the intended deployment
   branches, automatic triggers, free allowances and rollback commits.
2. Run [the full local checks](../README.md#tests). Review code through a branch
   confirmed to have no production deployment or production database access.
   Check for automatic preview deployments before publishing a branch.
3. **Before changing backend `main`**, complete the
   [database checks](STORE-RELEASE.md#owner-release-sequence). All three
   migrations in this release are already applied on Aiven. Investigate
   drift before publishing. Obtain separate approval for future changes.
4. The owner can then publish the exact reviewed backend revision. Backend CI
   must pass for that SHA. It uses disposable PostgreSQL 18.7, generates Prisma,
   checks types and lint, runs unit tests, rehearses a populated upgrade, migrates
   a fresh test database, runs all API suites and builds Nest.
5. Monitor the Render deployment selected after CI. Check startup, resource
   limits, generated Prisma client and TLS connectivity. Record the deployed SHA,
   deployment ID and readiness time. Keep migrations out of Render startup.
6. Verify `GET /api/ready`, public reads in both languages, the session flow,
   read-only administrator reports and inventory reconciliation. Use existing
   data. Never create live sales or purchases for a smoke test.
7. Release the compatible frontend only after the API passes those checks. Verify
   its Vercel SHA, proxy, cookies, translations, both text directions, dashboard
   and report totals. Confirm the normal backup schedule is healthy.
8. On failure, keep writes paused while determining whether an uncertain operation
   committed. Roll the frontend back first if necessary, then use Render's
   last compatible revision. Verify readiness, the ledger and the serving SHA.
   Leave additive database objects intact. See [recovery](STORE-RELEASE.md#recovery)
   before resuming writes.

Render deploys only when at least one CI check exists and none fails. Its GitHub integration also treats `neutral` and `skipped` conclusions as passed. The release verification job therefore has no path filters or conditional job skip: all its verification steps must run for `main`. Inspect the actual `Backend CI` result rather than interpreting a skipped unrelated backup job as proof of release testing. Deploying a specific commit through the Render dashboard disables automatic deploys; after recovery, explicitly restore **After CI Checks Pass** and verify the intended `main` state.

Do not run `scripts/verify-api.mjs` against production: it creates products, categories, sales, purchases, returns, expenses and inventory adjustments.

## Frontend cutover

The Vercel project and domain remain in place. Keep `API_URL` and `BACKEND_URL`
server-only and pointed at the same verified Render origin, without an API
path. Leave `NEXT_PUBLIC_AUTH_API_URL` empty for first-party cookies. Preserve
`NEXT_PUBLIC_SITE_URL` and `REVALIDATE_SECRET` on Vercel.

The browser uses the storefront proxy. Public GET and HEAD requests exclude
session credentials. Server Components fetch tagged public data directly,
passing one resolved language per request. The admin proxy must preserve
Origin, the session cookies, the CSRF header and `Idempotency-Key`. After
a configuration change, rebuild and check the actual deployment. The
`/api/admin/auth/me` handler can replace a missing CSRF cookie during a valid
session. Reauthentication is required once the session expires.

The same-origin frontend proxy does not set an explicit upstream timeout. The recorded natural cold-session reload completed authenticated `/auth/me` and dashboard reads successfully, approximately 21–23 seconds after reload. This verifies that observed session flow within hosting limits; future cold wakes can take longer and must be reported honestly. Do not introduce keepalive traffic or a paid upgrade to hide the limitation.

## Public cache policy and invalidation

Next.js installed version at inspection: 16.3.5. Cache Components are disabled; the application uses existing tagged `fetch` caching. The original inventory had no route-level `revalidate` exports, `unstable_cache`, `cacheLife`, `revalidatePath` or `updateTag` calls. The final sitemap remedy adds only `export const revalidate = 0` to `src/app/sitemap.ts` so XML renders per request. Its product/category fetches keep their explicit 86400-second intervals and existing tags. The final revalidation endpoint remains tag-only; no `revalidatePath` or `updateTag` calls are used.

| Shared policy in frontend `src/lib/cache/public-cache.ts` | Before | After | Tags / routes |
| --- | ---: | ---: | --- |
| `settings` | 300 s | 86400 s | Settings reads use `settings`; category reads use `categories`. Public layout/home/settings/category index/details and sitemap categories |
| `catalogue` | 60 s | 86400 s | Product reads use `products`; listing, search/category/pagination data and product detail |
| `sitemap` | 3600 s | 86400 s | Sitemap product-entry fetch uses `products`; XML renders dynamically from cached product and category data |

The locale-aware layouts read cookies and headers per request. Public data
fetches retain the shared tags and timed expiry across the two languages.
Admin data, session checks and mutations do not use that public cache.
See the frontend README for the complete policy.

The existing flow is: successful admin mutation → backend interceptor → `PublicCacheService` → authenticated HTTP POST to `/api/revalidate` → `revalidateTag(tag, { expire: 0 })` → fresh data on the next relevant request. The endpoint checks `X-Revalidate-Secret` and rejects bad credentials. Expiry is immediate; it is not switched to stale-while-revalidate.

The final sitemap remedy retains this flow and all tag/authentication semantics. It removes the separate static metadata-response cache: each XML request renders from tagged cached public data. A `products` or `categories` invalidation therefore expires the corresponding sitemap data for the next request; `settings`-only invalidation does not expire product/category data. Dynamic XML does not mean an upstream backend read on every request: settled repeated production requests reused the 86400-second Data Cache.

| Successful backend mutation prefix (POST/PUT/PATCH/DELETE) | Existing tags |
| --- | --- |
| `settings` | `settings` |
| `products`, including image changes | `products`, `categories` |
| `categories` | `categories`, `products` |
| `inventory`, `sales`, `purchases`, including their return descendants | `products` |

Failed mutations and unrelated/authentication requests do not invalidate catalog data. Sitemap data shares `products` and `categories`, so those invalidations include its fetch dependencies. An earlier static metadata-response cache retained XML after tag invalidation; the final dynamic-XML remedy was deployed and fresh sitemap data was observed after authenticated invalidation. Backend delivery is fire-and-forget with the existing five-second timeout; preserve this behavior and report delivery failures honestly. Longer time-based cache lifetime makes operational verification of this path particularly important.

Time-based ISR is demand-driven: after 86400 seconds, a subsequent request triggers regeneration. It is not a guaranteed scheduled refresh. Real catalog mutations continue using on-demand expiry without waiting 24 hours. Safely test invalid/valid authentication and invalidation of existing non-sensitive tags; never create production products or financial records for testing. Do not claim to have waited 24 hours unless that actually happened.

## Hosting acceptance and historical retirement

For a current release, retain evidence of the following checks.

- Render Free resolved SHA, startup/readiness, strict DB TLS, resource stability and normal/cold response behavior.
- Vercel resolved deployment SHA and actual Render API/proxy origins; catalog/details/prices/availability/images/pagination/search/sitemap.
- Real authentication/session-cookie behavior, CSRF recovery, logout and protected report reads.
- Deployed 86400-second policy, preserved producer wiring/configuration, authenticated existing-data product/category/sitemap invalidation, and unaffected settings-cache checks. Use the requested safe tests; do not create a catalog or financial mutation to observe a producer event.
- Existing PostgreSQL TCP monitor, backup/restore workflow and latest successful scheduled encrypted backup remain operational.
- Search actual deployed environment/integrations for remaining dependencies on the old backend.

Collect hosted measurements separately from local results. A cold start needs
an actual Render instance. Preserve the Free plan and document unavailable metrics.

Producer wiring was verified through the exact deployed backend source/runtime destination and secret agreement, plus 61 isolated interceptor/service HTTP checks. Production consumer checks safely expired existing data and verified the final cache behavior. No production catalog or financial mutation was used, and no naturally occurring mutation-triggered HTTP delivery originating from Render was observed. This is verified wiring and deployed invalidation behavior; do not describe it as a directly observed producer event. Resource stability means no unexpected crashes in the observed test window; actual RSS/CPU measurements remain unavailable.

Before retirement, the old `store-backend-pg-5e9f0ad` revision served 100% in Cloud Run. Its private service/revision export, immutable image digest, previous traffic/resource settings, sanitized environment-variable names and secret references were preserved under ignored `backend/backups/render-migration/`. The deleted service and image are historical rollback evidence; restoring a Google deployment now requires rebuilding and recreating its resources. Use Render's known-good published commits for normal rollback. Never put raw private configuration in this runbook.

The owner expanded cleanup to remove Google Cloud resources belonging to the store backend and confirmed the exact action-time list with “Delete the listed store resources.” The following console inventory is **COMPLETED**: ten top-level objects (service, trigger, image package, first-generation repository link, two connections and four secrets), plus the associated Git repository links under the two connections. Each removal or disconnection was verified through the console. Exact verification timestamps, absence evidence and screenshots are recorded in ignored `backups/render-migration/gcp-cleanup-actions.safe.json`.

| Google Cloud resource | Verified identity / ownership | Verified outcome |
| --- | --- | --- |
| Cloud Run | `store-backend`, `us-central1`, project `data-frame-462208-h3`; the only store backend service | **Deleted** with its revisions; service list contains only the three unrelated services |
| Cloud Build manual trigger | `d0288be3-4bfd-4534-b827-31f56a9e02c6`, `global`; store backend repository/build configuration | **Deleted**; trigger list contains only the three unrelated triggers |
| Container image package | `github.com/abbassk2004/store-backend` inside shared `gcr.io` repository, location `us`; former digest `sha256:4445ca8c788463da64cc47ff93b13aa2e57f27a3159a5a40d77fb37e7886d69c` | **Package and all versions deleted**; shared repository and unrelated packages retained |
| Cloud Build first-generation linked repository | `AbbasSk2004/store-backend`; GitHub App is shared | **Disconnected**; console explicitly marks the store repository disconnected, with other links retained |
| Developer Connect connection | `store-api`, `europe-west1`; repository link `AbbasSk2004-store-backend` points only to `AbbasSk2004/store-backend` | **Repository link unlinked, connection deleted** |
| Developer Connect connection | `skaiki-store`, `us-central1`; repository link `AbbasSk2004-store-backend` points only to `AbbasSk2004/store-backend` | **Repository link unlinked, connection deleted**; final repository and connection inventories empty |
| Global Secret Manager token | `store-api-github-oauthtoken-de23c5`; belonged to the `store-api` connection | **Deleted** after the dependent connection; absence verified |
| Global Secret Manager token | `skaiki-store-github-oauthtoken-5d54a5`; belonged to the `skaiki-store` connection | **Deleted** after the dependent connection; final global secret inventory empty |
| Regional Secret Manager token | `projects/1075263690538/locations/europe-west1/secrets/store-api-github-oauthtoken-c71865`; prefix, creation timing and regional labels tied it to the confirmed `store-api` connection | **Deleted** after the dependent connection; absence verified |
| Regional Secret Manager token | `projects/1075263690538/locations/us-central1/secrets/skaiki-store-github-oauthtoken-76ab62`; prefix, creation timing and regional labels tied it to the confirmed `skaiki-store` connection | **Deleted** after the dependent connection; final regional secret inventory empty |
| Cloud Storage | Console inventory showed no buckets in this project | No bucket deletion |

The secret inventory records names only; no token values were opened or exposed during cleanup. All private service exports and safe audit evidence remain under ignored `backend/backups/render-migration/`. Project `data-frame-462208-h3`, default Compute service account `1075263690538-compute@developer.gserviceaccount.com`, shared service agents/IAM identities, shared registry/GitHub integrations, unrelated services/packages, build history and audit artifacts were preserved. GitHub, Vercel, Aiven, B2, UptimeRobot and Cloudinary resources were not deleted. The old Cloud Run release runbook is explicitly historical.

Historical Cloud Build and Cloud Logging records remain subject to Google's retention policies. The inspected product UI does not offer individual build deletion, and shared log buckets must not be deleted for this store cleanup. Removing the confirmed active store resources does not erase these historical audit records.

## References

- [Render Free services](https://render.com/docs/free)
- [Render deployments](https://render.com/docs/deploys)
- [Render health checks](https://render.com/docs/health-checks)
- [Next.js ISR](https://nextjs.org/docs/app/guides/incremental-static-regeneration)
