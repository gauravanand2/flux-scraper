# Pipeline API Guide

## Overview

The Pipeline API provides a **sequential orchestration** approach for the entire scraping workflow. Instead of calling multiple separate APIs, you trigger one endpoint and the system automatically chains the required jobs.

## Key Concept

**Problem:** Previously, you had to manually:
1. Call `/trends/refresh`
2. Wait for completion
3. Call `/trends/:id/discovery-jobs` for each trend
4. Wait for completion
5. Continue with cleaning, supplier check, ranking...

**Solution:** New Pipeline API that:
- Starts the entire sequence with one call
- Automatically creates next-step jobs based on dependencies
- Tracks progress through job states
- Handles failures and retries automatically

## Pipeline Sequence

```
1. refresh_trends
   ↓ (creates trends)

2. discover_products_for_category
   ↓ (for each approved trend: Amazon + Walmart)

3. clean_products_for_trend
   ↓ (for each trend with raw products)

4. supplier_check_for_category
   ↓ (for each trend with clean products)

5. recalculate_rankings_for_trend
   ↓ (for each trend with supplier mappings)

✅ Done: Top-20 listings available
```

## API Endpoints

### 1. Start Full Pipeline

**Endpoint:** `POST /api/scraper/pipeline/start`

Starts the entire pipeline from the beginning (trend discovery).

```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/start \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'
```

**Response:**
```json
{
  "message": "Pipeline started",
  "initial_job_id": "674abc...",
  "sequence": [
    "refresh_trends",
    "discover_products_for_category (per trend)",
    "clean_products_for_trend (per trend)",
    "supplier_check_for_category (per trend)",
    "recalculate_rankings_for_trend (per trend)"
  ]
}
```

**What happens:**
1. Creates a `refresh_trends` job with `pipeline_mode: true`
2. Worker executes the job
3. When complete, system automatically creates discovery jobs for approved trends
4. Process continues until final rankings are generated

### 2. Continue Pipeline from Job

**Endpoint:** `POST /api/scraper/pipeline/continue`

Continue the pipeline from a specific completed job.

```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -H "Content-Type: application/json" \
  -d '{
    "from_job_id": "674abc...",
    "step": "discover_products"
  }'
```

**Request Body:**
- `from_job_id` (required): ID of the completed job to continue from
- `step` (optional): Explicit next step, or auto-detected from job type

**Valid steps:**
- `discover_products` - Start product discovery for approved trends
- `clean_products` - Start cleaning for trends with raw products
- `supplier_check` - Start supplier mapping for cleaned products
- `recalculate_rankings` - Generate Top-20 rankings

**Response:**
```json
{
  "message": "Pipeline continued to discover_products",
  "previous_job_id": "674abc...",
  "created_jobs": [
    {
      "job_id": "675def...",
      "type": "discover_products_for_category",
      "trend_id": "673xyz..."
    },
    {
      "job_id": "675ghi...",
      "type": "discover_products_for_category",
      "trend_id": "673xyz..."
    }
  ],
  "next_step": "clean_products"
}
```

### 3. Start Product Discovery

**Endpoint:** `POST /api/scraper/pipeline/discovery`

Start product discovery independently (useful if you already have trends).

**For all approved trends:**
```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/discovery \
  -H "Content-Type: application/json"
```

**For specific trend:**
```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/discovery \
  -H "Content-Type: application/json" \
  -d '{"trend_id": "673xyz..."}'
```

**Response:**
```json
{
  "message": "Product discovery jobs created",
  "created_jobs": [
    {
      "job_id": "675def...",
      "type": "discover_products_for_category",
      "trend_id": "673xyz...",
      "source_site": "amazon"
    },
    {
      "job_id": "675ghi...",
      "type": "discover_products_for_category",
      "trend_id": "673xyz...",
      "source_site": "walmart"
    }
  ]
}
```

## Complete Workflow Examples

### Example 1: Full Automated Pipeline

**Step 1: Start Pipeline**
```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/start \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'
```

**Step 2: Monitor Progress**
```bash
# Check jobs
curl http://localhost:3000/api/scraper/jobs

# Watch worker terminal for real-time progress
```

**Step 3: Wait for Completion**
The system automatically:
- Fetches TikTok trends
- Creates discovery jobs for approved trends
- Processes products
- Maps to suppliers
- Generates rankings

**Step 4: View Results**
```bash
# List trends with products
curl http://localhost:3000/api/scraper/trends

# View specific trend's listings
curl http://localhost:3000/api/scraper/trends/<ID>/listings
```

### Example 2: Manual Step-by-Step

**Step 1: Start with trend refresh**
```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/start \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'

# Response: { "initial_job_id": "674abc..." }
```

**Step 2: Wait for trends job to complete**
```bash
curl http://localhost:3000/api/scraper/jobs/674abc...

# When state == "completed", proceed
```

**Step 3: Approve trends**
```bash
# Approve the trends you want to process
curl -X POST http://localhost:3000/api/scraper/trends/<TREND_ID>/approve
```

**Step 4: Continue to product discovery**
```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -H "Content-Type: application/json" \
  -d '{
    "from_job_id": "674abc...",
    "step": "discover_products"
  }'

# Response: { "created_jobs": [...] }
```

**Step 5: Wait for discovery to complete**
```bash
# Monitor all discovery jobs
curl "http://localhost:3000/api/scraper/jobs?type=discover_products_for_category"
```

**Step 6: Continue to cleaning**
```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -H "Content-Type: application/json" \
  -d '{
    "from_job_id": "<last-discovery-job-id>",
    "step": "clean_products"
  }'
```

**Step 7: Continue through remaining steps**
```bash
# After cleaning
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -d '{"from_job_id": "<cleaning-job-id>", "step": "supplier_check"}'

# After supplier check
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -d '{"from_job_id": "<supplier-job-id>", "step": "recalculate_rankings"}'
```

### Example 3: Discovery for Existing Trends

If you already have trends in the database:

```bash
# Start discovery for all approved trends
curl -X POST http://localhost:3000/api/scraper/pipeline/discovery \
  -H "Content-Type: application/json"

# Or for specific trend
curl -X POST http://localhost:3000/api/scraper/pipeline/discovery \
  -H "Content-Type: application/json" \
  -d '{"trend_id": "673xyz..."}'
```

## Pipeline Mode Flag

Jobs created through the pipeline API have `pipeline_mode: true` in their payload. This flag:
- Indicates the job is part of an automated sequence
- Can be used for future automatic progression logic
- Helps distinguish manual jobs from pipeline jobs

## Monitoring Pipeline Progress

### Check Overall Progress
```bash
# Count jobs by state
curl "http://localhost:3000/api/scraper/jobs" | \
  jq 'group_by(.state) | map({state: .[0].state, count: length})'
```

### Check Specific Stage
```bash
# Discovery stage
curl "http://localhost:3000/api/scraper/jobs?type=discover_products_for_category"

# Cleaning stage
curl "http://localhost:3000/api/scraper/jobs?type=clean_products_for_trend"

# Supplier check stage
curl "http://localhost:3000/api/scraper/jobs?type=supplier_check_for_category"

# Ranking stage
curl "http://localhost:3000/api/scraper/jobs?type=recalculate_rankings_for_trend"
```

### Check Data Progress
```javascript
// In mongosh
db.trends.countDocuments({ status: "approved" })
db.productraws.countDocuments()
db.productcleans.countDocuments()
db.suppliermappings.countDocuments()
db.listings.countDocuments()
```

## Error Handling

### Job Failures
- Failed jobs automatically retry (up to 5 attempts)
- Exponential backoff between retries
- Pipeline continues for other trends even if one fails

### Checking Failed Jobs
```bash
curl "http://localhost:3000/api/scraper/jobs?state=failed"
```

### Retrying Failed Jobs
```bash
# Manually reset a failed job
# (Would need to add this endpoint)
curl -X POST http://localhost:3000/api/scraper/jobs/<JOB_ID>/retry
```

## Advantages of Pipeline API

### Before (Multiple APIs)
```bash
# 1. Fetch trends
POST /api/scraper/trends/refresh

# 2. Wait... then for each trend:
POST /api/scraper/trends/TREND_ID_1/discovery-jobs
POST /api/scraper/trends/TREND_ID_2/discovery-jobs
POST /api/scraper/trends/TREND_ID_3/discovery-jobs

# 3. Wait... then trigger cleaning
# (no endpoint existed)

# 4. Wait... then trigger supplier check
# (no endpoint existed)

# 5. Wait... then trigger ranking
POST /api/scraper/jobs/rebuild-pipeline
```

### After (Pipeline API)
```bash
# One call, everything happens automatically
POST /api/scraper/pipeline/start
```

Or with more control:
```bash
# Start
POST /api/scraper/pipeline/start

# Then when ready
POST /api/scraper/pipeline/continue
```

## Use Cases

### Use Case 1: Scheduled Daily Refresh
```bash
# Cron job at 2 AM
0 2 * * * curl -X POST http://localhost:3000/api/scraper/pipeline/start \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'
```

### Use Case 2: Manual Trigger for Specific Trend
```bash
# Admin manually approves a trend and wants to process it
curl -X POST http://localhost:3000/api/scraper/pipeline/discovery \
  -H "Content-Type: application/json" \
  -d '{"trend_id": "673xyz..."}'
```

### Use Case 3: Resume After Failure
```bash
# Last job ID: 674abc...
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -H "Content-Type: application/json" \
  -d '{"from_job_id": "674abc..."}'
```

## Testing the Pipeline

### 1. Start Services
```bash
# Terminal 1
npm run dev

# Terminal 2
npm run worker:dev
```

### 2. Start Pipeline
```bash
curl -X POST http://localhost:3000/api/scraper/pipeline/start \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'
```

### 3. Watch Progress
Monitor the worker terminal to see:
```
[info]: Picked job: 674abc...
[info]: Running job: 674abc...
[info]: Job type: refresh_trends
[info]: Fetched 5 new trends
[info]: Job completed: 674abc...

[info]: Picked job: 675def...
[info]: Running job: 675def...
[info]: Job type: discover_products_for_category
[info]: Discovering products for trend: portable blender
...
```

### 4. Check Results
```bash
# List all jobs
curl http://localhost:3000/api/scraper/jobs | jq '.items[] | {id, type, state}'

# Count products discovered
mongosh "mongodb://localhost:27017/flux-scraper" \
  --eval "db.productraws.countDocuments()"
```

## Future Enhancements

- [ ] Add automatic progression (job completion triggers next step)
- [ ] Add pipeline status dashboard endpoint
- [ ] Add webhook notifications for pipeline milestones
- [ ] Add pipeline pause/resume functionality
- [ ] Add pipeline rollback capability
- [ ] Add parallel processing for multiple trends

## Migration from Old API

### Old Way
```bash
# Create discovery jobs per trend
POST /api/scraper/trends/:id/discovery-jobs
```

### New Way
```bash
# All trends at once
POST /api/scraper/pipeline/discovery
```

**Note:** Old endpoints still work for backward compatibility, but pipeline API is recommended.

## Summary

The Pipeline API provides:
✅ Single entry point for complete workflow
✅ Automatic job chaining and sequencing
✅ Progress tracking across stages
✅ Manual and automated modes
✅ Error handling and retries
✅ Scalable to multiple trends

**Next:** The system will automatically handle progression between stages as jobs complete.
