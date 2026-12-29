# Store Management System — Backend

A NestJS and PostgreSQL API for a bilingual retail storefront and its management console.

Purchases, sales, returns, and physical counts update a shared inventory ledger. Each sale captures the unit cost at the time of sale, so historical profit stays consistent when supplier prices change. Reports deduct operating expenses from gross profit to calculate net profit.

[Inventory](#stock) · [Accounting](#reporting-definitions) · [API reference](#api-reference) · [Architecture](#architecture) · [Local setup](#local-setup) · [Tests](#tests)

## How a transaction moves through the system

Consider a shop that receives a second shipment of circuit breakers, sells four units, and later accepts one return.

| Event | Stock movement | On hand | Financial effect |
| --- | ---: | ---: | --- |
| Open with 10 units at 4.00 each | +10 | 10 | Unit cost starts at 4.0000 |
| Receive 10 units at 6.00 each | +10 | 20 | Weighted average cost becomes 5.0000 |
| Sell 4 units at 7.50 each | −4 | 16 | Revenue of 30.00 and cost of goods sold of 20.00 |
| Accept 1 unit back | +1 | 17 | Customer credit of 7.50 and cost reversal of 5.00 |

For a period covering both the sale and the return, **net sales are 22.50**, **cost of goods sold is 15.00**, and **gross profit is 7.50**. The original invoice and the return remain separate records. Their movement history explains the balance of 17 units.

## Stock

The [stock ledger](src/inventory/stock-ledger.service.ts) records every quantity change as a signed movement. The sum of those movements must equal `products.stock_quantity` for each product, including inactive products.

| Operation | Inventory and document rules |
| --- | --- |
| Product creation | The product and any opening balance commit together |
| Purchase | Receipt lines increase stock and update weighted average cost |
| Sale | Each line captures the selling price, unit cost, and booked cost of goods sold |
| Customer return | The original sale determines the refund and cost reversal. Returned units re-enter stock. |
| Supplier return | The purchase determines the credit. The API checks the remaining returnable quantity and current stock. |
| Physical count | The operator submits a counted quantity and reason. The API records the difference from the locked balance. |

### Concurrent writes

The [transaction helper](src/inventory/stock-write.ts) coordinates sales, purchases, returns, and stock adjustments. Each operation commits its document, line items, cost changes, stock movements, and retry result together.

1. Reserve the administrator's request key when supplied.
2. For a return, lock the original document with `FOR UPDATE`. Read prior returns in a subsequent statement under Read Committed isolation. The remaining quantity reflects any return that completed while this request waited.
3. Lock the affected products in ascending ID order. Manual cost changes and product deletion use the same ordering.
4. Validate quantities, document totals, and stock capacity. Apply the stock change and append the movement. PostgreSQL also enforces `products_stock_nonnegative`.
5. Save the result for keyed requests and commit. A rollback releases the request key along with the business changes.

Product editors can supply `expectedCostPrice`. The API compares it with the locked product cost and returns HTTP 409 if another transaction changed the basis. This lets the operator review a recent purchase before applying a manual edit.

### Retrying stock writes

Send an `Idempotency-Key` header with each new sale, purchase, return, or stock adjustment. A key is case-sensitive, contains 1–128 characters matching `[A-Za-z0-9._:-]`, and belongs to the signed-in administrator.

| Request | Result |
| --- | --- |
| First submission | The operation and response commit in one transaction |
| Concurrent or later retry with the same key and payload | The caller receives the original successful data, including its localized names |
| Same key with another operation, parent document, or payload | HTTP 409 |
| Invalid key format | HTTP 400 |
| Rolled-back operation | The same key is available for a retry |

Preserve line order, dates, and decimal strings across retries. Object property order is immaterial. Replay protection applies to keyed requests. `stock_requests` retains the result for later retries and requires the same access controls as the source documents. Removing a stored key ends its replay protection.

### Audit and reconciliation

`GET /api/admin/inventory/movements` returns the movement type, signed quantity, quantities before and after, reference type and ID, reason, timestamp, and acting administrator when available. The administrator comes from the authenticated session. Historical and system-created entries can have a null actor.

`GET /api/admin/inventory/reconciliation` compares on-hand stock with the ledger in a single read-only query. A balanced ledger returns `data.meta.total` of zero. Each discrepancy includes `productId`, `sku`, `stockQuantity`, `ledgerQuantity`, and `difference`. The difference is on-hand units minus ledger units.

Review every result page against the source documents and physical count. Corrections use the adjustment workflow so the ledger retains the reason and operator.

Products with stock, movements, or document references retain their history through deactivation. The public catalogue includes active products and categories. A product can be deleted when its balance is zero and its history is empty. Foreign keys preserve references to products, suppliers, and expense categories.

## Reporting definitions

The dashboard and the [report service](src/reports/reports.service.ts) use the same sales and profit calculations. Amounts travel as decimal strings. [Money utilities](src/common/utils/money.util.ts) use decimal arithmetic and round half-up.

| Metric | Definition |
| --- | --- |
| Gross sales | Sum of original sales in the period |
| Sales returns | Sum of customer credits dated in the period |
| Net sales | Gross sales − sales returns |
| Cost of goods sold (COGS) | Sum of costs booked on sale lines − the original costs reversed by customer returns |
| Gross profit | Net sales − COGS |
| Operating expenses | Sum of expense entries in the period |
| Net profit | Gross profit − operating expenses |
| Gross and net margins | Corresponding profit divided by net sales, expressed as a percentage to one decimal place. Zero net sales yield zero margins and `hasSales: false`. |
| Net purchases | Gross purchase totals − supplier credits. Purchase counts, units, and supplier and product breakdowns use gross receipts. |
| Units sold | Original units sold − units returned |
| Average gross sale | Gross sales divided by original sale count, or zero for an empty period |
| Top products | Products with positive net units, ranked by net units and net revenue descending, then by ascending product ID |
| Inventory value | Current active quantities multiplied by current unit costs, summed and rounded to cents. Retail value uses selling prices. Potential gross profit is the difference. |

### Weighted average cost and credits

```text
new unit cost = (on-hand units × current cost + received units × receipt cost)
                / (on-hand units + received units)
```

Unit costs use `DECIMAL(12,4)`. A receipt into empty stock takes the incoming cost. Each sale captures `unit_cost_at_sale` and `cogs_line_total`. Returns change the quantity and reverse the original document values while retaining the current weighted average.

Selling prices, expenses, and booked line totals use `DECIMAL(12,2)`. The service sums rounded lines. Partial supplier credits and cost reversals use the rounded cumulative amount less previous credits. The last return receives the exact outstanding balance. For three units at `0.3350`, the credits are `0.34`, `0.33`, and `0.34`, matching the original `1.01`.

### Reporting periods

- `from` and `to` are inclusive ISO 8601 instants. Detailed reports with both bounds omitted cover the full history.
- Dashboard cards use `from` and `to`. Charts and the top five products use `chartFrom` and `chartTo`. For matching comparisons, use the same bounds and time zone.
- Daily buckets use an IANA `timeZone` when supplied. `utcOffsetMinutes` provides a fixed-offset fallback, defaulting to UTC.
- Returns belong to their own return date. A period containing only credits can produce negative net totals. Inventory valuation always reflects current stock. The movement summary uses the requested period.
- The dashboard exposes `netSales` and `netPurchases` alongside the gross `sales` and `purchases` fields. Separate reads can reflect transactions committed between requests.

## API reference

The API uses the `/api` prefix. The local Swagger interface at `/api/docs` describes request schemas and responses. Successful responses contain `success`, `message`, and `data`. Validation responses include field-level `errors`. Paginated results return `data.items` and `data.meta`.

### Public catalogue

Storefront queries expose price, availability, public store settings, and active catalogue content. The API derives availability from stock and keeps exact quantities, supplier terms, and cost data in the admin area.

| Method and route | Purpose |
| --- | --- |
| `GET /api/public/settings` | Contact information, opening hours, branding, and currency |
| `GET /api/public/categories` | Active categories and product counts |
| `GET /api/public/categories/:slug` | A category's details |
| `GET /api/public/products` | Search by name, description, brand, or SKU and filter by category |
| `GET /api/public/products/:slug` | Product details, images, selling price, and availability |
| `GET /api/public/products/sitemap` | Product slugs and update times for the sitemap |

A catalogue request can combine search, locale, sorting, and pagination.

```http
GET /api/public/products?search=cable&sort=price_asc&page=1&pageSize=12
Accept-Language: en
```

Supported sorts are `newest`, `name`, `price_asc`, and `price_desc`. The maximum page size is 48 for the public catalogue and 100 for admin lists.

### Management API

The following paths are relative to `/api/admin`.

| Resource | Endpoints and operations |
| --- | --- |
| Authentication | `POST /auth/login`, `GET /auth/me`, `PATCH /auth/profile`, `POST /auth/logout` |
| Catalogue | `/products` and `/categories` for list, options, detail, creation, updates, and deletion. Product routes also manage images. |
| Inventory | `GET /inventory`, `/inventory/summary`, `/inventory/movements`, `/inventory/reconciliation`, `/inventory/:productId` and `POST /inventory/adjustments` |
| Purchasing | `/suppliers`, `/purchases`, `/purchases/:id`, `POST /purchases/:id/returns`, `/purchases/returns` |
| Sales | `/sales`, `/sales/:id`, `POST /sales/:id/returns`, `/sales/returns` |
| Expenses | `/expenses` and `/expenses/categories` for expenses and their categories |
| Reports | `/reports/dashboard`, `/reports/profit`, `/reports/sales`, `/reports/purchases`, `/reports/inventory`, `/reports/expenses` |
| Store profile and media | `GET /settings`, `PATCH /settings`, and multipart `POST /uploads/image` |

A sale request to `POST /api/admin/sales` includes a transaction date and one line per product. The following example illustrates the JSON body. Use an existing product ID from a local fixture when testing.

```json
{
  "saleDate": "2026-03-12T10:00:00.000Z",
  "items": [
    {
      "productId": "9ffc01b7-660f-4b34-980a-e60b1b6a44f7",
      "quantity": 4,
      "unitPrice": "7.50"
    }
  ]
}
```

The service reads the cost from the locked product and calculates line totals. Sale and purchase detail responses include `returnedQuantity` and `returnedAmount`. For a return, submit the original product IDs, quantities, date, and reason. The service derives the credit from the source lines.

### English and Arabic

The [locale middleware](src/common/i18n/locale.middleware.ts) resolves a supported `lang` query value, weighted `Accept-Language`, `X-Locale`, and the `store_locale` cookie in that order. English is the default. Responses include `Content-Language`, and validation messages use the request locale.

Each bilingual field accepts Arabic, English, or both. Display values prefer the request language and fall back to the other translation. Editors receive the original values separately. Products require a name, unit and description. Categories require a name and description. Suppliers and expense categories require a name. Expenses require a description. Store settings pair the name, tagline, description, address and opening hours.

On a partial update, omitted values are preserved. Empty text clears one translation only if the other remains populated. Category responses and writes omit pictures. Product photo endpoints remain available.

## Architecture

The API is a NestJS 11 modular monolith written in TypeScript. Prisma 7 uses the PostgreSQL driver adapter and a shared connection pool. Feature services own transaction boundaries, while controllers handle HTTP input and responses.

| Area | Implementation |
| --- | --- |
| Request pipeline | [Application setup](src/app.setup.ts) installs headers, cookies, origin checks, localization, and validation for the API and its integration tests |
| Persistence | [Prisma service](src/prisma/prisma.service.ts) manages connectivity, startup schema checks, readiness, and shutdown |
| Catalogue | [Products](src/products), [categories](src/categories), and [public queries](src/public) separate management fields from customer-facing data |
| Stock and documents | [Inventory](src/inventory), [purchases](src/purchases), and [sales](src/sales) share a stock ledger |
| Business reporting | [Expenses](src/expenses) and [reports](src/reports) provide period totals and inventory valuation |
| Store configuration | [Settings](src/settings), [uploads](src/uploads), and [public cache notifications](src/public-cache) keep the catalogue current |

### Authentication and authorization

The global admin guard verifies protected requests. Routes marked `@Public()` explicitly allow storefront reads, health probes, or session entry and exit. The [JWT strategy](src/auth/strategies/admin-jwt.strategy.ts) validates the signed cookie and checks the active administrator against the database.

- Sign-in uses rate limiting, normalized usernames, bcrypt verification, and a consistent localized credential error.
- The browser sends the HttpOnly `admin_session` cookie. Its lifetime follows `JWT_EXPIRES_IN`.
- Browser writes require a trusted origin. Protected writes also echo the readable `admin_csrf` cookie in `X-CSRF-Token`.
- A valid session can refresh a missing CSRF cookie through `GET /api/admin/auth/me`. A profile change renews the session and CSRF token. Sign-out clears both cookies.

### Data model

The [Prisma schema](prisma/schema.prisma) defines 18 application tables. Prisma tracks migrations separately. Common lookups use product slugs and SKUs, document dates, and movement indexes by product, timestamp, and source reference.

| Area | Tables |
| --- | --- |
| Identity and configuration | `admins`, `settings` |
| Catalogue | `categories`, `products`, `product_images` |
| Purchasing | `suppliers`, `purchases`, `purchase_items`, `purchase_returns`, `purchase_return_items` |
| Sales | `sales`, `sale_items`, `sale_returns`, `sale_return_items` |
| Expenses | `expenses`, `expense_categories` |
| Inventory | `stock_movements`, `stock_requests` |

## Local setup

Use Node.js 22.12+ on the 22 line or Node.js 24, npm, and PostgreSQL 18 with ICU and UTF-8. The integration tests target PostgreSQL 18.7. PostgreSQL 18 supports `LIKE` with the case- and accent-insensitive ICU collation used by the catalogue.

Install the dependencies and generate the Prisma client in this repository.

```sh
npm ci
npm run db:generate
```

### Environment variables

Use [.env.example](.env.example) as a list of variable names. Supply private values in the local environment. [Startup validation](src/config/env.validation.ts) checks the configuration before accepting requests.

| Purpose | Variables | Configuration |
| --- | --- | --- |
| Required | `DATABASE_URL`, `JWT_SECRET`, `CORS_ORIGINS` | Dedicated PostgreSQL database, random signing secret of at least 32 characters, and an explicit list of trusted origins |
| Runtime | `NODE_ENV`, `HOST`, `PORT` | Application mode and listener settings |
| Sessions | `JWT_EXPIRES_IN`, `COOKIE_SECURE`, `COOKIE_SAME_SITE`, `COOKIE_DOMAIN` | Match the frontend's same-origin proxy and use secure cookies over HTTPS |
| Sign-in limits | `THROTTLE_LOGIN_TTL_SECONDS`, `THROTTLE_LOGIN_LIMIT` | Attempt window and threshold |
| Database pool | `DATABASE_POOL_SIZE`, `DATABASE_POOL_MIN_IDLE`, `DATABASE_CONNECT_TIMEOUT_MS` | Connection budget, minimum idle connections, and acquisition timeout |
| Database TLS | `DATABASE_SSL_CA_FILE`, `DATABASE_SSL_CA_PEM` | Use one trusted CA source with full hostname verification for remote connections. The Prisma CLI uses a CA file. |
| Image uploads | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Optional image storage integration. Configure all three together. |
| Catalogue refresh | `REVALIDATE_URL`, `REVALIDATE_SECRET` | Server-side cache invalidation endpoint and shared secret |
| Local seed | `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Credentials for the local development administrator |
| Tests | `TEST_DATABASE_URL`, `TEST_POSTGRES_VERSION_NUM` | Isolated loopback database and expected PostgreSQL version number |

### Migrations

Verify that `DATABASE_URL` points to the intended empty local database. Run `npm run db:deploy` to apply all pending migrations in order. The API checks connectivity and schema compatibility before listening. Migrations run separately from application startup.

1. [PostgreSQL baseline](prisma/migrations/20261117000000_postgresql_baseline/migration.sql) creates the tables, keys, indexes, and ICU collation.
2. [Bilingual catalogue](prisma/migrations/20261227000000_add_bilingual_catalog_fields/migration.sql) adds eight optional translations and copies the original text. Products support `nameAr`, `descriptionAr`, and `unitAr`. Categories support `nameAr` and `descriptionAr`. Suppliers and expense categories support `nameAr`. Expenses support `descriptionAr`.
3. [Inventory safeguards](prisma/migrations/20261228000000_protect_stock_writes/migration.sql) adds the stock constraint, movement actor, and request table.
4. The [expense category index](prisma/migrations/20261229000000_expense_category_display_name/migration.sql) enforces uniqueness on the English name or, when empty, the Arabic name. The API checks for this index before listening. Follow the [release checklist](docs/STORE-RELEASE.md) before publishing to `main`.

Prisma development migrations use `npm run db:migrate`. The active files are in `prisma/migrations`. SQL under `prisma/mysql-history` belongs to the historical importer.

### Sample data and startup

Run `npm run db:seed` only on a fresh, disposable local database with the migrations applied. The [seed](prisma/seed.ts) creates an administrator, 18 bilingual products, 6 categories, 3 suppliers, and 7 expense categories. It uses the application services to create sample purchases, sales, returns, expenses, and opening movements. Use a separate database for automated tests.

Use `npm run start:dev` during development. To run the compiled API, use `npm run build` followed by `npm run start:prod`. Check `/api/ready` for database readiness and `/api/health` for application health.

## Tests

[Backend CI](.github/workflows/ci.yml) runs unit and API tests against isolated fixtures. For local integration tests, configure `TEST_DATABASE_URL` with a plain loopback PostgreSQL URL and a database name ending in `_test`. The upgrade test creates a separate temporary database and requires a local role with database creation privileges.

```sh
npm run db:generate
npm run typecheck
npm run lint
npm test -- --runInBand
npm run db:test:setup
npm run test:upgrade
npm run test:e2e
npm run build
```

| Coverage | Test source |
| --- | --- |
| Existing records, UTF-8 round trips, stock checks, and schema compatibility | [Populated upgrade](scripts/catalog-upgrade.test.mjs) |
| Concurrent returns, replay, rollback, cost changes, and accounting identities | [Stock integrity](test/stock-integrity.e2e-spec.ts) |
| Purchases, sales, adjustments, expenses, and reports | [Business workflows](test/business-flow.e2e-spec.ts) |
| Language selection, independent translations, and validation messages | [Bilingual API](test/bilingual.e2e-spec.ts) |
| Session handling, authorization, and origin checks | [Access controls](test/security.e2e-spec.ts) |
| Provider-specific database behavior | [PostgreSQL](test/postgresql.e2e-spec.ts) |

The unit suite runs independently of PostgreSQL. The historical importer and backup suites use separate disposable fixtures through `npm run test:migration` and `npm run test:backup`.
