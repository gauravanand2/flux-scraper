# Product Discovery Pipeline Guide

This guide explains how to use the newly implemented product discovery pipeline.

## Overview

The product discovery pipeline discovers products from Amazon and Walmart based on trending categories from TikTok. It follows the LLD specification and includes:

1. **Mock Connectors** (Amazon & Walmart) - Generate realistic test data
2. **Product Discovery Module** - Orchestrates the discovery process
3. **Job Worker Integration** - Handles multi-page pagination automatically
4. **Admin API Endpoint** - Easy trigger for discovery jobs

## Architecture

```
Trend → Discovery Jobs → Connectors → ProductRaw Collection
  ↓           ↓              ↓
  └──────────┴──────────────┴──→ Pagination handling
```

## How It Works

### 1. Job Creation

When you create discovery jobs for a trend, two jobs are created:
- One for Amazon
- One for Walmart

Each job independently fetches products from its marketplace.

### 2. Pagination

The mock connectors return data in pages:
- **Amazon**: 3 pages, 8 products per page (24 total)
- **Walmart**: 2 pages, 6 products per page (12 total)

The job worker automatically handles pagination:
1. Job starts on page 1
2. Products are inserted into `products_raw`
3. If `nextCursor` exists, job is re-queued with new cursor
4. Process repeats until all pages are fetched

### 3. Data Storage

Products are stored in the `products_raw` collection with:
- `trend_id` - Reference to the trend
- `source_site` - "amazon" or "walmart"
- `source_url` - Product URL
- `raw_data` - All product fields
- `discovery_job_id` - Reference to the job

## API Usage

### Create Discovery Jobs for a Trend

**Both Amazon and Walmart:**
```bash
curl -X POST http://localhost:3000/api/scraper/trends/<TREND_ID>/discovery-jobs \
  -H "Content-Type: application/json"
```

**Amazon only:**
```bash
curl -X POST http://localhost:3000/api/scraper/trends/<TREND_ID>/discovery-jobs \
  -H "Content-Type: application/json" \
  -d '{"source_site": "amazon"}'
```

**Walmart only:**
```bash
curl -X POST http://localhost:3000/api/scraper/trends/<TREND_ID>/discovery-jobs \
  -H "Content-Type: application/json" \
  -d '{"source_site": "walmart"}'
```

**Response:**
```json
{
  "trend_id": "674...",
  "trend_name": "portable blender",
  "created_job_ids": ["675...", "676..."],
  "source_sites": ["amazon", "walmart"]
}
```

## Complete Workflow Example

### Step 1: Create a Trend
```bash
# This would normally come from TikTok scraping
# For testing, insert manually or use the trends/refresh endpoint
```

### Step 2: List Trends and Get ID
```bash
curl http://localhost:3000/api/scraper/trends
```

Copy a trend ID from the response.

### Step 3: Trigger Product Discovery
```bash
TREND_ID="<your-trend-id>"

curl -X POST http://localhost:3000/api/scraper/trends/$TREND_ID/discovery-jobs \
  -H "Content-Type: application/json"
```

### Step 4: Monitor Jobs
Watch the worker terminal to see:
```
[info]: Picked job: 675...
[info]: Running job: 675...
[info]: Amazon connector: Discovering products...
[info]: Connector returned 8 products
[info]: Inserted 8 products into products_raw
[info]: Product discovery has more pages, re-queuing job
```

### Step 5: Check Progress
```bash
# List all discovery jobs
curl "http://localhost:3000/api/scraper/jobs?type=discover_products_for_category"

# You'll see jobs transitioning through states:
# - pending → running → pending (for next page) → completed
```

### Step 6: Verify Products in MongoDB

```javascript
// Using mongosh or MongoDB Compass
db.productraws.find({ trend_id: ObjectId("...") }).count()
// Should show ~36 products (24 Amazon + 12 Walmart)

db.productraws.find({
  trend_id: ObjectId("..."),
  source_site: "amazon"
}).limit(2).pretty()
```

## Mock Data Structure

### Amazon Products
```json
{
  "sourceUrl": "https://www.amazon.com/dp/B123456789",
  "asin": "B123456789",
  "rawData": {
    "title": "portable blender - Product 1",
    "price": "29.99",
    "currency": "USD",
    "rating": "4.5",
    "reviewCount": 1234,
    "inStock": true,
    "images": ["https://..."],
    "seller": "Amazon.com",
    "categories": ["Electronics", "portable blender"],
    "bestseller_rank": 5432,
    "prime_eligible": true,
    "deal_badge": null
  }
}
```

### Walmart Products
```json
{
  "sourceUrl": "https://www.walmart.com/ip/987654321",
  "itemId": "987654321",
  "rawData": {
    "title": "portable blender - Walmart Product 1",
    "price": "24.99",
    "currency": "USD",
    "rating": "4.2",
    "reviewCount": 876,
    "inStock": true,
    "images": ["https://..."],
    "seller": "Walmart",
    "categories": ["Home", "portable blender"],
    "shipping_type": "Free shipping",
    "pickup_available": true,
    "rollback": false
  }
}
```

## Job States Flow

```
pending → running → [has more pages?]
                    ├─ Yes → pending (next page)
                    └─ No  → completed
```

If a job fails:
```
pending → running → failed (attempts < 5) → pending (retry with backoff)
                 → failed (attempts >= 5) [final state]
```

## Testing the Implementation

### 1. Start Services
```bash
# Terminal 1
npm run dev

# Terminal 2
npm run worker:dev
```

### 2. Create Test Trend
```bash
curl -X POST http://localhost:3000/api/scraper/trends/refresh \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'

# Wait for job to complete, then list trends
curl http://localhost:3000/api/scraper/trends
```

### 3. Trigger Discovery
```bash
TREND_ID="<from-step-2>"

curl -X POST http://localhost:3000/api/scraper/trends/$TREND_ID/discovery-jobs \
  -H "Content-Type: application/json"
```

### 4. Watch Worker Terminal
You'll see:
- Jobs being picked up
- Connectors being called
- Products being inserted
- Pagination happening automatically

### 5. Check Results
```bash
# List all jobs
curl http://localhost:3000/api/scraper/jobs

# Query MongoDB directly
mongosh "mongodb://localhost:27017/flux-scraper" \
  --eval "db.productraws.countDocuments()"
```

## Integration with Full Pipeline

The discovery jobs are part of the rebuild pipeline:

```bash
curl -X POST http://localhost:3000/api/scraper/jobs/rebuild-pipeline \
  -H "Content-Type: application/json" \
  -d '{"trend_id": "<TREND_ID>"}'
```

This creates jobs in sequence:
1. **discover_products_for_category** (Amazon) ← NEW!
2. **discover_products_for_category** (Walmart) ← NEW!
3. clean_products_for_trend (placeholder)
4. supplier_check_for_category (placeholder)
5. recalculate_rankings_for_trend (placeholder)

## Next Steps

The connectors are currently using mock data. To implement real scraping:

### 1. Update Amazon Connector (`src/connectors/amazon.ts`)
```typescript
// Replace mock implementation with:
- Playwright navigation to Amazon search
- Parse search results HTML
- Extract product data
- Handle pagination links
- Manage rate limiting
```

### 2. Update Walmart Connector (`src/connectors/walmart.ts`)
```typescript
// Replace mock implementation with:
- Playwright navigation to Walmart search
- Parse search results HTML/API
- Extract product data
- Handle pagination
- Manage rate limiting
```

### 3. Add Error Handling
- Captcha detection and handling
- Rate limit backoff
- Proxy rotation (if needed)
- Screenshot capture on errors

## Files Created

- `src/types/discovery.ts` - TypeScript types
- `src/connectors/amazon.ts` - Amazon connector (mock)
- `src/connectors/walmart.ts` - Walmart connector (mock)
- `src/modules/product-discovery.ts` - Discovery orchestration
- Updated: `src/modules/job-runner.ts` - Wired discovery handler
- Updated: `src/routes/trends.ts` - Added discovery endpoint

## Troubleshooting

### Jobs Not Running
- Check worker is running: `npm run worker:dev`
- Check job state: Jobs should be `pending` and `scheduled_at` should be in past

### No Products in Database
- Check worker logs for errors
- Verify trend_id is valid
- Check MongoDB connection

### Jobs Stuck in Running
- Job may have crashed - check logs
- Restart worker to reset stuck jobs

### Want to Clear Test Data
```javascript
// In mongosh
db.productraws.deleteMany({})
db.scrapejobs.deleteMany({ type: "discover_products_for_category" })
```

## Summary

The product discovery pipeline is now fully functional with:
✅ Amazon connector (mock)
✅ Walmart connector (mock)
✅ Automatic pagination
✅ Job queue integration
✅ Admin API endpoint
✅ Progress tracking
✅ Error handling and retries

Ready to discover products! 🚀
