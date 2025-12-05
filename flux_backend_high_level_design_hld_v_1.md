# Flux Backend – High Level Design (HLD) v1

## 1. Scope & Goals

Flux is a trending-products ecommerce platform. Backend responsibilities:

1. Discover trends from **TikTok Top Products** (signal only).
2. Discover and normalize products from **Amazon** and **Walmart**.
3. Map products to suppliers **CJdropshipping** and **Wholesale2B**.
4. Rank and publish **Top 20 products per trend category**.
5. Power a standard ecommerce flow: browse → PDP → cart → checkout → order → tracking → returns.
6. Keep prices, stock, and supplier status **fresh and reliable**.

This HLD covers the **overall backend architecture**, including modules and service boundaries. A separate LLD focuses on the **Scraper Service**.

---

## 2. High-Level Architecture Overview

### 2.1 Service Layout

We use a **modular, service-oriented backend** with clear responsibilities:

1. **Scraper Service (********`flux-scraper`********\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*)**

   - Language: Python
   - Responsibilities:
     - TikTok trend intake
     - Amazon/Walmart product discovery
     - Product cleaning/normalization
     - Supplier pre-check (availability & price)
     - Ranking & Top-20 listing generation
     - Scheduled background jobs & resilience

2. **Core API Service (********`flux-core-api`********\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*)**

   - Language: TypeScript (NestJS or similar)
   - Responsibilities:
     - Public APIs for storefront (categories, listings, product details)
     - User auth & profile
     - Cart & checkout
     - Orders & order history
     - Payment integration (Stripe)
     - Basic RMA (returns/cancellations)
     - Admin APIs (orders, users, basic metrics)

3. **Supplier Integration Service (********`flux-supplier-gateway`********\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*)**

   - Language: TypeScript (can be a module inside `flux-core-api` initially)
   - Responsibilities:
     - Connect to CJdropshipping & Wholesale2B APIs
     - Maintain product mappings
     - Create supplier orders from Flux orders
     - Sync supplier order status & tracking
     - Handle supplier-side failures and fallbacks

4. **Notification Service (********`flux-notify`********\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*\*)**

   - Can start as a module inside `flux-core-api`.
   - Responsibilities:
     - Send transactional emails/SMS (order placed, shipped, delivered, refund, etc.)
     - Admin alerts (scrape failures, supplier failures, OOS spikes)

5. **Background Workers & Scheduler**

   - Worker processes for:
     - Scraper jobs (within `flux-scraper`)
     - Order → supplier order orchestration (within `flux-core-api`)
     - Notification dispatch
   - Scheduler (cron-like) to trigger recurring jobs (trend refresh, listing refresh, status sync).

### 2.2 Data Stores & Infrastructure

- **Primary Database:** MongoDB Atlas
  - Shared across services with strict collection ownership per service.
- **Cache & Queues:** Redis
  - Caching hot data (e.g., Top-20 listings per category).
  - Job queues for background workers.
- **Payment Gateway:** Stripe
- **Email Provider:** Resend– abstracted behind Notification Service.
- **Hosting:** AWS (e.g., EC2 or container-based).

---

## 3. Core Domain Modules

### 3.1 Scraper Service (`flux-scraper`)

**Main responsibilities:**

1. **Trend Intake (TikTok)**

   - Fetch TikTok Top Products categories.
   - Store trend categories, region, and metrics.

2. **Product Discovery (Amazon & Walmart)**

   - For each  trend, discover relevant products via:
     - Bestsellers
     - Movers & Shakers
   - Store raw snapshots for debugging.

3. **Product Cleaning & Normalization**

   - Parse raw product data into normalized structure:
     - title, price, images, stock text, rating, seller, category, IDs.
   - Map to internal `flux_sku`.

4. **Supplier Pre-Check (Mapping + Availability)**

   - For each cleaned product:
     - Attempt to find matching items in CJdropshipping and Wholesale2B.
     - Query current price, stock, shipping, and ETA.
     - Select a preferred supplier per `flux_sku`.

5. **Ranking & Listing Generation**

   - For each trend category:
     - Compute ranking scores (trend fit, price, availability, shipping).
     - Build Top-20 list of products.
     - Apply manual `pin`/`ban` overrides.
     - Persist `listings` used by Core API.

6. **Job Orchestration & Resilience**

   - Maintain generic `scrape_jobs` collection.
   - Ensure each job can be resumed from a saved progress state.
   - Chain jobs: trends → product discovery → cleaning → supplier check → ranking.

**Key Collections Owned:**

- `trends`
- `scrape_jobs`
- `products_raw`
- `products_clean`
- `supplier_mappings`
- `listings`

### 3.2 Core API Service (`flux-core-api`)

**Main responsibilities:**

1. **User & Auth Module**

   - Sign-up, login, logout, password reset.
   - Email verification.
   - Profile management (basic info, saved addresses).

2. **Catalog & Listing Module**

   - Read `listings` (Top-20 per trend) from Mongo.
   - Serve APIs for:
     - list categories/trends
     - list Top-20 products per trend
     - product detail for a `flux_sku` (enriched with latest supplier info if needed).
   - Basic filtering (price, ETA) and sorting.

3. **Cart & Checkout Module**

   - Cart creation and management (guest & authenticated).
   - Checkout flow:
     - Price & stock re-check.
     - Shipping estimation.
     - Stripe payment intent creation.

4. **Order & RMA Module**

   - Order creation after Stripe success.
   - Maintain order lifecycle states (pending → paid → supplier\_created → shipped → delivered → refunded).
   - Expose customer order history and order details.
   - Handle cancellation requests and returns (RMA) in coordination with suppliers.

5. **Admin & Ops Module**

   - Read-only views on trends, listings, and products via scraper-owned collections.
   - Full views on orders, users, RMAs.
   - Actions:
     - force rebuild listings for a trend (via scraper API)
     - change supplier preference for a SKU (persisted via scraper’s `supplier_mappings`)
     - view metrics (OOS rate, failure rate, refund rate).

**Key Collections Owned:**

- `users`
- `sessions` (or stored in Redis)
- `carts`
- `orders`
- `order_items`
- `supplier_orders`
- `rma_requests`
- `notifications`

Scraper collections (`trends`, `listings`, etc.) are **read-only** for this service.

### 3.3 Supplier Gateway (`flux-supplier-gateway`)

Can be implemented as a module in `flux-core-api` with internal adapters.

**Main responsibilities:**

1. **Supplier Credential & Config Management**

   - Secure storage and rotation of CJ & Wholesale2B credentials.
   - Per-supplier configuration (shipping methods, retry policies).

2. **Supplier Product Mapping Support**

   - Provide search/match functions used by `flux-scraper` to build `supplier_mappings` (e.g., HTTP/RPC endpoints or shared library).

3. **Order Integration**

   - Given a Flux order and `flux_sku` mappings:
     - Build supplier-specific payloads.
     - Call CJ / Wholesale2B order creation APIs.
     - Store supplier order IDs.
     - Ensure idempotency.

4. **Supplier Status & Tracking Sync**

   - Receive webhooks or poll supplier APIs.
   - Update `supplier_orders` and propagate status to `orders`.

5. **Fallback & OOS Handling**

   - On supplier failure/OOS at order time:
     - Try alternative supplier mapping.
     - If no supplier can fulfill → mark order as unfulfillable and trigger refund.

### 3.4 Notification Module (`flux-notify`)

**Main responsibilities:**

- Consume events from orders and scrapers.
- Render and send email/SMS templates:
  - Order placed
  - Order shipped (with tracking)
  - Order delivered
  - Refund processed
  - RMA updates
- Send admin alerts:
  - Scraper error spikes
  - Supplier API outages
  - High OOS rate.

Implementation can be:

- Internal module in `flux-core-api` initially.
- Evolved later to a separate service if needed.

---

## 4. Key Data Flows

### 4.1 Daily Trend-to-Listing Pipeline

1. **Trend Refresh**

   - Scheduler triggers `refresh_trends` job in `flux-scraper`.
   - TikTok categories are fetched and stored/updated in `trends`.
   - Ops approves trends in Admin UI (write to `trends.status`).

2. **Product Discovery**

   - For each approved trend, `discover_products_for_category` jobs are queued.
   - Scraper uses Amazon/Walmart connectors to discover candidate products.
   - Raw data stored in `products_raw`.

3. **Product Cleaning**

   - Cleaning jobs parse `products_raw` into `products_clean`.

4. **Supplier Pre-Check**

   - Supplier check jobs map `products_clean` to CJ & Wholesale2B IDs.
   - Supplier availability, price and shipping are stored in `supplier_mappings`.

5. **Ranking & Top-20 Generation**

   - Ranking job builds Top-20 `listings` per trend.
   - Listings are now live for frontend via `flux-core-api`.

### 4.2 Buyer Checkout & Fulfillment Flow

1. Buyer browses categories and products via `flux-core-api` (reading `listings`).
2. Adds product to cart; proceeds to checkout.
3. At checkout, `flux-core-api` re-validates:
   - Price, stock, and supplier via `supplier_mappings`.
4. Stripe payment intent is created and confirmed.
5. On successful payment:
   - `orders` + `order_items` are created in Mongo.
   - Supplier gateway module creates supplier orders (CJ/W2B).
6. Supplier reports shipping/tracking via API/webhook.
7. `supplier_orders` and `orders` statuses are updated.
8. Notifications are sent at major state changes (placed, shipped, delivered, refunded).

### 4.3 Return & RMA Flow

1. Customer submits return/refund request via Core API.
2. `rma_requests` entry is created and linked to `orders` + `supplier_orders`.
3. Ops uses supplier platform/API to open a dispute/return.
4. When supplier confirms refund/return:
   - RMA status updated.
   - Stripe refund executed.
   - Order state updated.
5. Customer is notified.

---

## 5. Non-Functional Design

### 5.1 Resilience & Retry

- Scraper jobs are idempotent and resume from `scrape_jobs.progress`.
- Supplier API calls use idempotency keys per Flux order.
- Retry policies with exponential backoff for:
  - Scraper HTTP calls to Amazon/Walmart.
  - Supplier APIs.
  - Stripe calls.

### 5.2 Observability

- Centralized logging for all services (structured logs).
- Metrics per service:
  - Scraper: scrape success %, blocked pages %, job latencies.
  - Supplier: API error rate, average order creation latency.
  - Orders: refund rate, OOS events after payment.
- Dashboards for key metrics and alerts.

### 5.3 Security

- Secrets (API keys, Stripe keys) stored in secure config (e.g., AWS SSM or Secrets Manager).
- JWT or session-based auth for user-facing APIs.
- Role-based access for admin APIs.
- Basic IP/rate limiting for sensitive endpoints.

### 5.4 Scalability

- Scraper and Core API services can scale horizontally.
- Background workers scaled separately from web nodes.
- MongoDB cluster sized with separate collections and indexes for high-read data (listings, orders).

---

## 6. Incremental Build Plan (High Level)

1. **Phase 1 – Scraper Service MVP**

   - Implement `flux-scraper` with:
     - `trends`, `scrape_jobs` collections.
     - TikTok trend intake.
     - Minimal Amazon/Walmart discovery.
     - Basic cleaning & Top-20 ranking (without suppliers).

2. **Phase 2 – Supplier Gateway & Mapping**

   - Implement supplier integration module and `supplier_mappings`.
   - Incorporate supplier availability and pricing into rankings.

3. **Phase 3 – Core API & Storefront Backend**

   - User auth, listings read APIs, cart, checkout (Stripe), order creation.

4. **Phase 4 – Full Fulfillment & RMA**

   - Supplier order creation, status sync, tracking, returns.

5. **Phase 5 – Hardening & Observability**

   - Metrics, alerts, admin dashboards, advanced ranking tweaks.

