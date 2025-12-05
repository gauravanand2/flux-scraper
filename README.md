# Flux Scraper Service

A Node.js/TypeScript service for discovering trending products from TikTok and mapping them to marketplace products (Amazon, Walmart) and suppliers (CJDropshipping, Wholesale2B).

## Architecture

This service implements the **Flux Scraper Service** as defined in the Low Level Design (LLD). It provides:

- **Trend Discovery**: Scrapes TikTok Creative Center for trending product categories
- **Product Discovery**: Finds matching products on Amazon and Walmart
- **Product Normalization**: Cleans and standardizes product data
- **Supplier Mapping**: Maps products to dropshipping suppliers
- **Ranking Engine**: Generates Top-20 product listings per trend
- **Job Queue System**: Manages background scraping jobs with retry logic

## Tech Stack

- **Runtime**: Node.js 20+ with TypeScript
- **Web Framework**: Express.js
- **Database**: MongoDB (via Mongoose)
- **Scraping**: Playwright (Chromium)
- **Logging**: Winston

## Project Structure

```
src/
├── config/           # Configuration files
│   ├── database.ts   # MongoDB connection
│   └── env.ts        # Environment variables
├── models/           # Mongoose models
│   ├── Trend.ts
│   ├── ScrapeJob.ts
│   ├── ProductRaw.ts
│   ├── ProductClean.ts
│   ├── SupplierMapping.ts
│   └── Listing.ts
├── modules/          # Core business logic
│   ├── trend-intake.ts      # TikTok scraping
│   └── job-runner.ts        # Job execution engine
├── routes/           # API routes
│   ├── trends.ts     # Trend endpoints
│   └── jobs.ts       # Job endpoints
├── types/            # TypeScript type definitions
├── utils/            # Utilities
│   └── logger.ts     # Winston logger
├── app.ts            # Express app setup
├── server.ts         # HTTP server
└── worker.ts         # Background job worker
```

## Getting Started

### Prerequisites

- Node.js 20+
- MongoDB (local or MongoDB Atlas)
- npm or yarn

### Installation

1. **Install dependencies**:
```bash
npm install
```

2. **Install Playwright browsers**:
```bash
npx playwright install chromium
```

3. **Configure environment**:
```bash
cp .env.example .env
# Edit .env with your MongoDB URI and other settings
```

4. **Set up MongoDB**:
   - Local: `mongodb://localhost:27017/flux-scraper`
   - Atlas: Update `MONGODB_URI` in `.env`

### Running the Service

**Development Mode** (with auto-reload):

```bash
# Start API server
npm run dev

# Start worker (in separate terminal)
npm run worker:dev
```

**Production Mode**:

```bash
# Build TypeScript
npm run build

# Start API server
npm start

# Start worker (in separate terminal)
npm run worker
```

## API Endpoints

Base URL: `http://localhost:3000/api/scraper`

### Health Check

```bash
GET /api/scraper/health
```

Response:
```json
{
  "status": "ok",
  "service": "flux-scraper",
  "time": "2025-11-20T10:00:00Z"
}
```

### Trends

#### Refresh Trends
```bash
POST /api/scraper/trends/refresh
Content-Type: application/json

{
  "region": "US"
}
```

Response:
```json
{
  "job_id": "653f...",
  "type": "refresh_trends",
  "state": "pending"
}
```

#### List Trends
```bash
GET /api/scraper/trends?status=approved&region=US&limit=20&offset=0
```

Response:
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

#### Approve Trend
```bash
POST /api/scraper/trends/:id/approve
```

#### Ignore Trend
```bash
POST /api/scraper/trends/:id/ignore
```

#### Create Discovery Jobs
```bash
POST /api/scraper/trends/:id/discovery-jobs
Content-Type: application/json

# Both Amazon and Walmart
{}

# Or specific marketplace
{"source_site": "amazon"}
```

### Jobs

#### List Jobs
```bash
GET /api/scraper/jobs?type=refresh_trends&state=completed&limit=20
```

#### Rebuild Full Pipeline
```bash
POST /api/scraper/jobs/rebuild-pipeline
Content-Type: application/json

{
  "trend_id": "652e..."
}
```

Creates jobs for: discovery → cleaning → supplier check → ranking

## Database Collections

Per the LLD, the service manages these MongoDB collections:

- **trends**: TikTok trending categories
- **scrape_jobs**: Background job queue
- **products_raw**: Raw scraped product data
- **products_clean**: Normalized products with flux_sku
- **supplier_mappings**: Product-to-supplier mappings
- **listings**: Top-20 ranked products per trend

## Job System

### Job Types

1. **refresh_trends**: Fetch TikTok trends
2. **discover_products_for_category**: Scrape Amazon/Walmart
3. **clean_products_for_trend**: Normalize product data
4. **supplier_check_for_category**: Map to suppliers
5. **recalculate_rankings_for_trend**: Generate Top-20

### Job States

- `pending`: Ready to run
- `running`: Currently executing
- `completed`: Successfully finished
- `failed`: Max attempts reached
- `paused`: Manually paused
- `partial`: Partially completed

### Retry Logic

- Max attempts: 5
- Exponential backoff: 2^attempts minutes
- Failed jobs auto-retry with increasing delays

## Configuration

Key environment variables in `.env`:

```bash
# MongoDB
MONGODB_URI=mongodb://localhost:27017/flux-scraper
MONGODB_DB_NAME=flux-scraper

# Server
PORT=3000
NODE_ENV=development

# TikTok Scraper
TIKTOK_SCRAPER_HEADLESS=true
TIKTOK_SCRAPER_TIMEOUT=30000

# Job System
JOB_POLL_INTERVAL_MS=5000
MAX_CONCURRENT_JOBS=3

# Logging
LOG_LEVEL=info
```

## Development Workflow

### Testing the Flow

1. **Start services**:
```bash
npm run dev          # Terminal 1: API server
npm run worker:dev   # Terminal 2: Job worker
```

2. **Trigger trend refresh**:
```bash
curl -X POST http://localhost:3000/api/scraper/trends/refresh \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'
```

3. **Check job status**:
```bash
curl http://localhost:3000/api/scraper/jobs
```

4. **View trends**:
```bash
curl http://localhost:3000/api/scraper/trends
```

5. **Approve a trend**:
```bash
curl -X POST http://localhost:3000/api/scraper/trends/<TREND_ID>/approve
```

6. **Trigger product discovery**:
```bash
curl -X POST http://localhost:3000/api/scraper/trends/<TREND_ID>/discovery-jobs \
  -H "Content-Type: application/json"
```

7. **Rebuild pipeline for trend**:
```bash
curl -X POST http://localhost:3000/api/scraper/jobs/rebuild-pipeline \
  -H "Content-Type: application/json" \
  -d '{"trend_id": "<TREND_ID>"}'
```

## Next Steps

### Immediate TODOs

- [x] **Implement product discovery for Amazon/Walmart** ✅ DONE (with real Playwright scrapers)
  - See `PRODUCT_DISCOVERY_GUIDE.md` for usage
  - See `REAL_SCRAPERS_IMPLEMENTATION.md` for scraper details ⭐ NEW!
  - Files: `src/modules/product-discovery.ts`, `src/connectors/amazon.ts`, `src/connectors/walmart.ts`
  - Amazon: Scrapes Best Sellers + Movers & Shakers
  - Walmart: Scrapes bestselling search results
- [x] **Implement product cleaning/normalization** ✅ DONE
  - See `PRODUCT_CLEANING_GUIDE.md` for usage
  - Files: `src/modules/product-cleaner.ts`, `src/utils/flux-sku.ts`
  - Features: Parsing, validation, flux_sku generation, batch processing
- [ ] Implement supplier integration client (src/modules/supplier-checker.ts)
- [ ] Implement ranking engine (src/modules/ranking-engine.ts)
- [ ] Update TikTok scraper selectors based on actual page structure
- [ ] Add pagination support for TikTok trends

### Future Enhancements

- [ ] Add Redis for job queue (currently DB-based)
- [ ] Implement rate limiting per source
- [ ] Add proxy rotation for scraping
- [ ] Create admin dashboard
- [ ] Add metrics/monitoring (Prometheus)
- [ ] Implement webhook notifications
- [ ] Add tests (Jest)

## Troubleshooting

### MongoDB Connection Issues
```bash
# Check MongoDB is running
mongosh

# Update MONGODB_URI in .env
```

### Playwright Issues
```bash
# Reinstall browsers
npx playwright install chromium --force
```

### Port Already in Use
```bash
# Change PORT in .env
# Or kill process using port 3000
lsof -ti:3000 | xargs kill -9
```

## Documentation

- **High Level Design**: `flux_backend_high_level_design_hld_v_1.md`
- **Low Level Design**: `flux_scraper_service_low_level_design_lld_v_1.md`
- **Quick Start**: `QUICKSTART.md`
- **Pipeline API Guide**: `PIPELINE_API_GUIDE.md` ⭐
- **Product Discovery Guide**: `PRODUCT_DISCOVERY_GUIDE.md`
- **Product Cleaning Guide**: `PRODUCT_CLEANING_GUIDE.md` ⭐
- **Real Scrapers Implementation**: `REAL_SCRAPERS_IMPLEMENTATION.md` ⭐ NEW!
- **Setup Guide**: `SETUP.md`
- **MongoDB Queries**: `MONGODB_QUERIES.md`

## License

ISC
