# Flux Scraper Service – Low Level Design (LLD) v1

> Scope: This LLD ONLY covers the **Scraper Service (****`flux-scraper`****)**. It defines data models, internal module contracts, background job design, and HTTP API contracts (admin/internal). Other backend parts (auth, orders, payments) are out of scope here.

---

## 1. Service Overview

**Service name:** `flux-scraper`

**Responsibilities:**

1. Pull trends from TikTok Top Products and store in `trends` collection.
2. Discover relevant products for each  trend from Amazon & Walmart.
3. Store raw scraped data (`products_raw`).
4. Clean & normalize products into `products_clean` + `flux_sku`.
5. Coordinate supplier mapping and availability checks (via Supplier Gateway client).
6. Compute ranking scores and maintain Top-20 `listings` per trend.
7. Manage `scrape_jobs` and ensure jobs are resumable and observable.

**Tech Stack (proposed):**

- Python 3.x
- FastAPI (HTTP layer)
- MongoDB (via Motor / PyMongo)
- Redis (for job queue, optional – or jobs can be DB-driven only)
- Uvicorn / Gunicorn (ASGI server)

---

## 2. Data Model (Mongo Collections)

### 2.1 `trends`

Stores TikTok-based trend categories.

```jsonc
{
  "_id": ObjectId,
  "source": "tiktok_top_products",        // string
  "name": "portable blender",            // string
  "region": "US",                        // string
  "metrics": {                             // optional metrics
    "views": 1234567,
    "ads_count": 43,
    "other": { /* raw metrics */ }
  },
  "raw_payload": { /* full scrape/API response */ },
  "status": "new" | "approved" | "ignored",
  "first_seen_at": ISODate,
  "last_seen_at": ISODate,
  "created_at": ISODate,
  "updated_at": ISODate
}
```

Indexes (initial):

- `{ status: 1, region: 1 }`
- `{ name: 1, region: 1 }` (for quick lookup / dedupe)

---

### 2.2 `scrape_jobs`

Generic job entity to track all background jobs and progress.

```jsonc
{
  "_id": ObjectId,
  "type": "refresh_trends" |
           "discover_products_for_category" |
           "clean_products_for_trend" |
           "supplier_check_for_category" |
           "recalculate_rankings_for_trend",
  "state": "pending" | "running" | "completed" | "failed" | "paused" | "partial",
  "payload": {         // job-specific input
    "trend_id": ObjectId,
    "source_site": "amazon" | "walmart",   // for discovery jobs
    "page_cursor": "...",                   // for pagination (optional)
    "region": "US"                          // for trends job (optional)
  },
  "progress": {       // updated periodically for resumability
    "last_page": 3,
    "processed_count": 150,
    "last_processed_flux_sku": "FLX-..."    // for supplier & ranking jobs
  },
  "attempts": 1,
  "max_attempts": 5,
  "last_error": "string or null",
  "scheduled_at": ISODate,
  "started_at": ISODate,
  "finished_at": ISODate
}
```

Indexes:

- `{ state: 1, type: 1, scheduled_at: 1 }` (job polling)

---

### 2.3 `products_raw`

Raw "as seen" product representation from marketplace pages.

```jsonc
{
  "_id": ObjectId,
  "trend_id": ObjectId,
  "source_site": "amazon" | "walmart",
  "source_url": "https://...",
  "scraped_at": ISODate,
  "raw_data": { /* parsed JSON/HTML subset */ },
  "parse_status": "success" | "failed",
  "parse_error": "string or null",
  "discovery_job_id": ObjectId
}
```

Indexes:

- `{ trend_id: 1, source_site: 1 }`
- `{ discovery_job_id: 1 }`

---

### 2.4 `products_clean`

Normalized product representation used for ranking & supplier mapping.

```jsonc
{
  "_id": ObjectId,
  "flux_sku": "FLX-<short-id>",
  "trend_id": ObjectId,
  "source_site": "amazon" | "walmart",
  "source_url": "https://...",
  "asin": "B0...",                // Amazon only, optional
  "walmart_item_id": "12345",     // Walmart only, optional
  "title": "Portable Blender ...",
  "price": 29.99,
  "currency": "USD",
  "image_urls": ["https://..."],
  "stock_text": "In stock",
  "in_stock": true,
  "rating": 4.5,                    // optional
  "review_count": 1024,             // optional
  "seller_name": "Some Store",     // optional
  "categories": ["Kitchen", "Blenders"],
  "created_at": ISODate,
  "updated_at": ISODate,
  "raw_product_id": ObjectId        // ref to products_raw._id
}
```

Indexes:

- `{ trend_id: 1 }`
- `{ flux_sku: 1 }` (unique)
- `{ source_site: 1, asin: 1 }` (for dedupe)

---

### 2.5 `supplier_mappings`

Mapping between normalized products and supplier products (CJ / Wholesale2B).

```jsonc
{
  "_id": ObjectId,
  "flux_sku": "FLX-...",            // unique per SKU
  "trend_id": ObjectId,

  "cj_mapping": {                     // null if no match
    "product_id": "CJ12345",
    "variant_id": "CJ12345-RED",
    "last_price": 15.20,
    "currency": "USD",
    "in_stock": true,
    "estimated_delivery_days": 7,
    "shipping_cost": 4.99,
    "last_checked_at": ISODate
  },

  "w2b_mapping": {                    // Wholesale2B
    "product_id": "W2B-67890",
    "variant_id": "W2B-67890-RED",
    "last_price": 16.00,
    "currency": "USD",
    "in_stock": true,
    "estimated_delivery_days": 5,
    "shipping_cost": 5.50,
    "last_checked_at": ISODate
  },

  "preferred_supplier": "cj" | "w2b" | null,
  "mapping_status": "mapped" | "unmapped" | "partial",  // based on cj/w2b presence
  "last_checked_at": ISODate
}
```

Indexes:

- `{ flux_sku: 1 }` (unique)
- `{ trend_id: 1 }`

---

### 2.6 `listings`

Top-20 per trend category.

```jsonc
{
  "_id": ObjectId,
  "trend_id": ObjectId,
  "flux_sku": "FLX-...",
  "rank": 1,                           // 1–20
  "pinned": false,
  "banned": false,
  "default_supplier": "cj" | "w2b",
  "current_price": 34.99,
  "estimated_delivery_days": 5,
  "availability_status": "in_stock" | "oos" | "temp_unavailable",
  "ranking_meta": {
    "trend_fit_score": 0.88,
    "price_score": 0.75,
    "availability_score": 1.0,
    "shipping_score": 0.92,
    "final_score": 0.89
  },
  "created_at": ISODate,
  "updated_at": ISODate
}
```

Indexes:

- `{ trend_id: 1, rank: 1 }`
- `{ trend_id: 1, flux_sku: 1 }`

---

## 3. Internal Modules & Function Contracts

### 3.1 Module: `trend_intake`

#### 3.1.1 `fetch_tiktok_trends(region: str, page_cursor: Optional[str])`

- **Purpose:** Fetch TikTok Top Products for a region and upsert into `trends`.

- **Called from:** Job handler for `refresh_trends`.

- **Input:**

  - `region`: e.g., `"US"`
  - `page_cursor`: optional pagination token

- **Output:**

  - `FetchResult` object:
    - `new_trends: int`
    - `updated_trends: int`
    - `next_cursor: Optional[str]`

- **Side effects:**

  - Upserts documents in `trends`.
  - Updates `first_seen_at` and `last_seen_at`.

#### 3.1.2 `approve_trend(trend_id: ObjectId)`

- **Purpose:** Mark a trend as `approved`.
- **Called from:** Admin API.
- **Output:**
  - Returns updated trend document or raises `TrendNotFoundError`.

---

### 3.2 Module: `product_discovery`

#### 3.2.1 `start_discovery_jobs_for_trend(trend_id: ObjectId)`

- **Purpose:** Create `discover_products_for_category` jobs for multiple marketplaces for a trend.
- **Called from:** Orchestrator / admin actions.
- **Input:**
  - `trend_id`
- **Output:**
  - List of created `scrape_job` IDs.

#### 3.2.2 `run_product_discovery(job: ScrapeJob)`

- **Purpose:** Execute discovery for one trend + source\_site.

- **Input:**

  - `job.payload.trend_id`
  - `job.payload.source_site` ("amazon" | "walmart")
  - `job.payload.page_cursor` (optional)

- **Steps:**

  1. Load trend (name, region).
  2. Call connector based on `source_site`:
     - `AmazonConnector.discover_products(trend_name, page_cursor)`
     - `WalmartConnector.discover_products(trend_name, page_cursor)`
  3. For each discovered product:
     - Insert into `products_raw`.
  4. Update `job.progress` (e.g. last\_page, processed\_count).

- **Output:**

  - `DiscoveryResult`:
    - `discovered_count: int`
    - `has_more: bool`
    - `next_cursor: Optional[str]`

- **Job resume rules:**

  - If `has_more` is true, update `job.payload.page_cursor` and keep `state = "pending"` for next run.
  - Else set `state = "completed"`.

---

### 3.3 Module: `product_cleaner`

#### 3.3.1 `clean_raw_products_for_trend(trend_id: ObjectId, batch_size: int = 100)`

- **Purpose:** Convert `products_raw` to `products_clean` in batches.

- **Called from:**

  - `clean_products_for_trend` job handler
  - Or manual trigger via admin.

- **Input:**

  - `trend_id`
  - Optional `batch_size`.

- **Algorithm:**

  1. Query `products_raw` where `trend_id` and no corresponding `products_clean` exists (by raw `_id`).
  2. For each raw product:
     - Extract fields via marketplace-specific parsers:
       - `parse_amazon_raw(raw_data)` or `parse_walmart_raw(raw_data)`.
     - If essential fields (price, image, title) are missing → skip or log as `parse_status = "failed"`.
     - Create or upsert `products_clean` with a generated `flux_sku`:
       - `flux_sku` pattern: `"FLX-" + short_hash(source_site + product_id)`.
  3. Return stats.

- **Output:**

  - `CleanResult`:
    - `cleaned_count: int`
    - `skipped_count: int`

---

### 3.4 Module: `supplier_checker`

> Note: actual communication with CJ/Wholesale2B is done via a `SupplierClient` abstraction that calls another service or remote API. The scraper only coordinates mapping and persistence.

#### 3.4.1 `start_supplier_check_job_for_trend(trend_id: ObjectId)`

- **Purpose:** Create `supplier_check_for_category` job.
- **Input:**
  - `trend_id`
- **Output:**
  - `scrape_job` ID.

#### 3.4.2 `run_supplier_check(job: ScrapeJob, batch_size: int = 50)`

- **Purpose:** Map cleaned products under a trend to supplier items and compute preferred supplier.

- **Inputs:**

  - From `job.payload`:
    - `trend_id`
  - From `job.progress`:
    - `last_processed_flux_sku` (optional)

- **Algorithm:**

  1. Query `products_clean` for `trend_id`, ordered by `flux_sku` > `last_processed_flux_sku` (if set), limit `batch_size`.
  2. For each product:
     - `cj_candidates = SupplierClient.search_in_cj(clean_product)`
     - `w2b_candidates = SupplierClient.search_in_w2b(clean_product)`
     - Choose best candidate for each supplier based on score, price, and ETA.
     - Determine `preferred_supplier` among CJ / W2B with:
       - must be `in_stock`
       - prefer lower `total_cost` (product + shipping)
       - tiebreaker on lower `estimated_delivery_days`.
     - Upsert `supplier_mappings` for this `flux_sku`.
  3. Update `job.progress.last_processed_flux_sku` to last processed SKU.

- **Output:**

  - `SupplierCheckResult`:
    - `mapped_count: int`
    - `unmapped_count: int`

- **Job resume rules:**

  - If fewer than `batch_size` records were processed → mark `job.state = "completed"`.
  - Else re-queue job as `pending` with updated `last_processed_flux_sku`.

#### 3.4.3 `SupplierClient` Interface (abstract)

```python
class SupplierClient(Protocol):
    def search_in_cj(self, product: CleanProduct) -> list[SupplierCandidate]:
        ...

    def search_in_w2b(self, product: CleanProduct) -> list[SupplierCandidate]:
        ...

    def get_latest_status(self, flux_sku: str, supplier: Literal["cj", "w2b"]) -> SupplierStatus:
        ...
```

- `SupplierCandidate` includes:
  - `product_id`, `variant_id`, `price`, `currency`, `in_stock`, `estimated_delivery_days`, `shipping_cost`.
- `SupplierStatus` includes:
  - `in_stock`, `price`, `currency`, `estimated_delivery_days`, `shipping_cost`.

---

### 3.5 Module: `ranking_engine`

#### 3.5.1 `recalculate_rankings_for_trend(trend_id: ObjectId)`

- **Purpose:** Compute ranking scores and generate Top-20 `listings` for a trend.

- **Input:**

  - `trend_id`

- **Algorithm:**

  1. Fetch `products_clean` for `trend_id`.
  2. Join with `supplier_mappings` where `mapping_status="mapped"` and at least one supplier is `in_stock`.
  3. For each candidate product:
     - Compute `trend_fit_score` (e.g., cosine similarity between trend name and title/categories – implementation detail).
     - Compute `price_score` (normalized inverse of price within trend).
     - Compute `availability_score` (binary or weighted by both supplier statuses).
     - Compute `shipping_score` (normalized inverse of ETA).
     - Combine into `final_score` by configured weights.
  4. Apply manual overrides:
     - Filter out banned SKUs (`listings.banned = true`).
     - Ensure pinned SKUs always appear (if they have valid supplier mapping and in stock).
  5. Sort products by `final_score` (pinned first) and select Top-20.
  6. Upsert `listings` documents with updated ranks and `ranking_meta`.

- **Output:**

  - `RankingResult`:
    - `published_count: int`
    - `total_candidates: int`

#### 3.5.2 `refresh_price_and_stock_for_active_listings(batch_size: int = 100)`

- **Purpose:** Update `current_price`, `availability_status`, and `estimated_delivery_days` for active `listings`.

- **Algorithm:**

  1. Fetch a batch of `listings` (e.g., sorted by `updated_at` ascending).
  2. For each listing:
     - Call `SupplierClient.get_latest_status(flux_sku, default_supplier)`.
     - Update `current_price`, `availability_status`, `estimated_delivery_days`.
  3. Optionally: mark listing as `temp_unavailable` if no suppliers are in stock.

---

### 3.6 Module: `job_runner` & `scheduler`

#### 3.6.1 `pick_next_job() -> Optional[ScrapeJob]`

- **Purpose:** Fetch next runnable job from `scrape_jobs`.
- **Logic:**
  - Query for `{ state: "pending", scheduled_at <= now }`, sorted by `scheduled_at` ascending.
  - Lock job by setting `state = "running"` and `started_at = now`.

#### 3.6.2 `run_job(job: ScrapeJob)`

- **Purpose:** Dispatch job to the correct handler.

- **Pseudocode:**

```python
if job.type == "refresh_trends":
    result = trend_intake.fetch_tiktok_trends(region=job.payload.get("region", "US"),
                                              page_cursor=job.payload.get("page_cursor"))
    # update job.progress, payload.page_cursor, state

elif job.type == "discover_products_for_category":
    result = product_discovery.run_product_discovery(job)

elif job.type == "clean_products_for_trend":
    result = product_cleaner.clean_raw_products_for_trend(job.payload["trend_id"])

elif job.type == "supplier_check_for_category":
    result = supplier_checker.run_supplier_check(job)

elif job.type == "recalculate_rankings_for_trend":
    result = ranking_engine.recalculate_rankings_for_trend(job.payload["trend_id"])
```

- **Error handling:**
  - On exception: increment `attempts`, update `last_error`, set `state = "failed"` if `attempts >= max_attempts`, else back to `pending`.

#### 3.6.3 Scheduler responsibilities

- Periodically create jobs for:
  - `refresh_trends` (e.g., every 24 hours).
  - `discover_products_for_category` for newly approved trends.
  - `clean_products_for_trend` for trends with new `products_raw`.
  - `supplier_check_for_category` after cleaning.
  - `recalculate_rankings_for_trend` daily or after supplier checks.
  - `refresh_price_and_stock_for_active_listings` multiple times per day.

---

## 4. HTTP API Contracts (Scraper Service)

These endpoints are mainly for **admin/ops** and for **core backend** to orchestrate things. They are not public storefront APIs.

Base URL: `/api/scraper` (example)

### 4.1 Health & Info

#### 4.1.1 `GET /api/scraper/health`

- **Description:** Health check.
- **Request:**
  - No body.
- **Response 200:**

```json
{
  "status": "ok",
  "service": "flux-scraper",
  "time": "2025-11-20T10:00:00Z"
}
```

---

### 4.2 Trends

#### 4.2.1 `POST /api/scraper/trends/refresh`

- **Description:** Trigger a `refresh_trends` job manually.
- **Request body (optional):**

```json
{
  "region": "US"
}
```

- **Responses:**
  - `201 Created`:

```json
{
  "job_id": "653f...",
  "type": "refresh_trends",
  "state": "pending"
}
```

#### 4.2.2 `GET /api/scraper/trends`

- **Description:** List trends with filters.

- **Query params:**

  - `status` (optional): `new|approved|ignored`
  - `region` (optional)
  - `limit`, `offset` (optional)

- **Response 200:**

```json
{
  "items": [
    {
      "id": "652e...",
      "name": "portable blender",
      "region": "US",
      "status": "approved",
      "metrics": {
        "views": 1234567,
        "ads_count": 42
      },
      "first_seen_at": "2025-11-18T...",
      "last_seen_at": "2025-11-20T..."
    }
  ],
  "total": 120
}
```

#### 4.2.3 `POST /api/scraper/trends/{id}/approve`

- **Description:** Mark a trend as approved.
- **Response 200:**

```json
{
  "id": "652e...",
  "status": "approved"
}
```

- **Errors:**
  - `404` if trend not found.

#### 4.2.4 `POST /api/scraper/trends/{id}/ignore`

- Similar to approve, but sets `status = "ignored"`.

---

### 4.3 Jobs

#### 4.3.1 `GET /api/scraper/jobs`

- **Description:** List jobs with optional filters.

- **Query params:**

  - `type` (optional)
  - `state` (optional)
  - `limit`, `offset`

- **Response 200:**

```json
{
  "items": [
    {
      "id": "653f...",
      "type": "discover_products_for_category",
      "state": "running",
      "payload": {
        "trend_id": "652e...",
        "source_site": "amazon"
      },
      "progress": {
        "last_page": 2,
        "processed_count": 120
      },
      "attempts": 1,
      "last_error": null,
      "scheduled_at": "2025-11-20T09:00:00Z",
      "started_at": "2025-11-20T09:01:00Z",
      "finished_at": null
    }
  ],
  "total": 5
}
```

#### 4.3.2 `POST /api/scraper/jobs/rebuild-pipeline`

- **Description:** For a given trend, enqueue the full pipeline (discovery → cleaning → supplier check → ranking).
- **Request body:**

```json
{
  "trend_id": "652e..."
}
```

- **Response 201:**

```json
{
  "trend_id": "652e...",
  "created_jobs": [
    {
      "job_id": "653f...",
      "type": "discover_products_for_category"
    },
    {
      "job_id": "653f...",
      "type": "clean_products_for_trend"
    },
    {
      "job_id": "653f...",
      "type": "supplier_check_for_category"
    },
    {
      "job_id": "653f...",
      "type": "recalculate_rankings_for_trend"
    }
  ]
}
```

---

### 4.4 Trend Products & Listings (Read APIs)

#### 4.4.1 `GET /api/scraper/trends/{id}/products/raw`

- **Description:** Paginated raw products for a trend (for debugging/admin).

- **Query params:**

  - `source_site` (optional)
  - `limit`, `offset`

- **Response 200:**

```json
{
  "items": [
    {
      "id": "6540...",
      "source_site": "amazon",
      "source_url": "https://...",
      "scraped_at": "2025-11-20T...",
      "parse_status": "success"
    }
  ],
  "total": 240
}
```

#### 4.4.2 `GET /api/scraper/trends/{id}/products/clean`

- **Description:** Paginated cleaned products for a trend.

- **Response 200 (simplified):**

```json
{
  "items": [
    {
      "flux_sku": "FLX-12345",
      "title": "Portable Blender ...",
      "price": 29.99,
      "currency": "USD",
      "in_stock": true,
      "source_site": "amazon"
    }
  ],
  "total": 180
}
```

#### 4.4.3 `GET /api/scraper/trends/{id}/listings`

- **Description:** View Top-20 listings for a trend.

- **Response 200:**

```json
{
  "trend_id": "652e...",
  "items": [
    {
      "flux_sku": "FLX-12345",
      "rank": 1,
      "title": "Portable Blender ...",
      "current_price": 34.99,
      "default_supplier": "cj",
      "availability_status": "in_stock",
      "pinned": false,
      "banned": false
    }
  ]
}
```

---

### 4.5 Listings Overrides (Pin / Ban / Supplier Override)

#### 4.5.1 `POST /api/scraper/listings/{listing_id}/pin`

- **Description:** Pin a listing so it always appears in Top-20 for that trend.
- **Request body (optional):**

```json
{
  "rank": 1    // optional explicit rank to force
}
```

- **Response 200:**

```json
{
  "id": "6541...",
  "pinned": true,
  "rank": 1
}
```

#### 4.5.2 `POST /api/scraper/listings/{listing_id}/unpin`

- Sets `pinned = false`.

#### 4.5.3 `POST /api/scraper/listings/{listing_id}/ban`

- Sets `banned = true` (listing excluded from Top-20).

#### 4.5.4 `POST /api/scraper/listings/{listing_id}/unban`

- Sets `banned = false`.

#### 4.5.5 `POST /api/scraper/listings/{listing_id}/supplier`

- **Description:** Override default supplier for a listing.
- **Request body:**

```json
{
  "default_supplier": "cj"  // or "w2b"
}
```

- **Response 200:**

```json
{
  "id": "6541...",
  "default_supplier": "cj"
}
```

---

## 5. Error Handling & Status Codes

- `200 OK` – successful read/modify.
- `201 Created` – job creation, pipeline trigger.
- `400 Bad Request` – invalid payload/parameters.
- `401 Unauthorized` – (future) when protected by auth.
- `404 Not Found` – trend/job/listing not found.
- `409 Conflict` – e.g., concurrent job already running for same trend/type.
- `500 Internal Server Error` – unhandled exception (with structured logging).

Error response shape (standardized):

```json
{
  "error": {
    "code": "TREND_NOT_FOUND",
    "message": "Trend with id 652e... not found",
    "details": {}
  }
}
```

---

## 6. Logging & Metrics (Scraper-specific)

**Logging:**

- Each job run logs:
  - job\_id, type, state, duration, processed\_count, error (if any).
- Each external call (TikTok, Amazon/Walmart, SupplierClient) logs:
  - endpoint, latency, status code, error snippet.

**Metrics (to be exported later):**

- Trends per region.
- Products discovered per trend & per source.
- Clean success rate (`cleaned_count / raw_count`).
- Supplier mapping rate (`mapped_count / total_clean`).
- Percentage of Top-20 listings with both suppliers mapped.

---

## 7. Extensibility Notes

- New marketplaces:
  - Add new `source_site` types (e.g., `"target"`).
  - Implement new connector and parser modules.
- Ranking tweaks:
  - Ranking weights stored in config collection or environment.
  - `ranking_engine` reads weights per trend or globally.
- Advanced resiliency:
  - Introduce rate-limiters per source\_site.
  - Use proxy pools for heavy scraping if needed later.

---

This LLD defines the **contracts and boundaries** for `flux-scraper`. Implementation in Cursor should follow:

- The same collection names and key fields.
- The same endpoint paths and shapes for all admin/internal APIs.
- The same job types and progress/resume model.

