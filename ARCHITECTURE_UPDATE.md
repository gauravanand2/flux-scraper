# Architecture Update: Pipeline-First Design

## What Changed

Refactored the API from **individual job endpoints** to a **pipeline-orchestrated approach** based on user feedback.

## Problem with Previous Design

**Before:**
```
User → /trends/refresh → wait → /trends/:id/discovery-jobs → wait → ...
       (manual)              (manual)                      (manual)
```

Issues:
- Required multiple API calls
- Manual coordination needed
- Hard to track overall progress
- No automatic progression

## New Pipeline-First Design

**After:**
```
User → /pipeline/start → automatic progression through all stages
       (single call)
```

Or with control points:
```
User → /pipeline/start → /pipeline/continue → /pipeline/continue → ...
       (trend refresh)    (discovery)         (cleaning)
```

## Architecture Overview

### Pipeline Router (`src/routes/pipeline.ts`)

**Main Endpoints:**

1. `POST /api/scraper/pipeline/start`
   - Kicks off entire sequence from trend discovery
   - One call does everything

2. `POST /api/scraper/pipeline/continue`
   - Continue from a completed job
   - Auto-detects next step or accepts explicit step
   - Creates jobs for all eligible trends

3. `POST /api/scraper/pipeline/discovery`
   - Standalone product discovery
   - Works on all approved trends or specific trend
   - Useful when you already have trends

### Job Sequencing

```
refresh_trends
↓
discover_products_for_category (per trend × 2 marketplaces)
↓
clean_products_for_trend (per trend)
↓
supplier_check_for_category (per trend)
↓
recalculate_rankings_for_trend (per trend)
```

### Helper Functions

- `getNextStep()` - Determines next pipeline stage
- `createDiscoveryJobsForTrend()` - Amazon + Walmart jobs
- `createDiscoveryJobsForAllApprovedTrends()` - Batch creation
- `createCleaningJobsForAllTrends()` - Finds trends with raw products
- `createSupplierCheckJobsForAllTrends()` - Finds trends with clean products
- `createRankingJobsForAllTrends()` - Finds trends with mappings

## Data Dependencies

Each stage waits for previous stage's data:

```
Trends (approved) → Products Raw → Products Clean → Supplier Mappings → Listings
```

The helper functions use MongoDB aggregations to find trends ready for each stage:

```javascript
// Example: Find trends ready for cleaning
const trendsWithProducts = await Trend.aggregate([
  {
    $lookup: {
      from: 'productraws',
      localField: '_id',
      foreignField: 'trend_id',
      as: 'products',
    },
  },
  {
    $match: {
      'products.0': { $exists: true }, // Has at least one product
    },
  },
]);
```

## Pipeline Mode Flag

Jobs created via pipeline API have:
```javascript
{
  payload: {
    trend_id: "...",
    pipeline_mode: true  // ← Indicates automated sequence
  }
}
```

This enables:
- Future automatic progression
- Distinguishing manual vs automated jobs
- Custom logging/monitoring

## Backward Compatibility

**Old endpoints still work:**
- `POST /api/scraper/trends/refresh` ✅
- `POST /api/scraper/trends/:id/discovery-jobs` ✅
- `POST /api/scraper/jobs/rebuild-pipeline` ✅

**But recommended to use:**
- `POST /api/scraper/pipeline/start`
- `POST /api/scraper/pipeline/continue`
- `POST /api/scraper/pipeline/discovery`

## Routing Structure

```
app.ts
├── /api/scraper/trends → trends.ts (individual trend actions)
├── /api/scraper/jobs → jobs.ts (job queries)
└── /api/scraper/pipeline → pipeline.ts (orchestration) ⭐ NEW
```

## Workflow Comparison

### Manual Approach (Still Valid)
```bash
# Step 1: Refresh trends
curl -X POST /api/scraper/trends/refresh

# Step 2: List and approve trends
curl /api/scraper/trends
curl -X POST /api/scraper/trends/TREND_ID/approve

# Step 3: Trigger discovery per trend
curl -X POST /api/scraper/trends/TREND_ID/discovery-jobs

# Step 4-7: No endpoints for cleaning, supplier, ranking yet
# (would need to create them manually)
```

### Pipeline Approach (Recommended)
```bash
# Single call
curl -X POST /api/scraper/pipeline/start

# Everything happens automatically
# Monitor with: curl /api/scraper/jobs
```

### Controlled Pipeline Approach
```bash
# Start
curl -X POST /api/scraper/pipeline/start

# Approve specific trends in UI/manually
curl -X POST /api/scraper/trends/TREND_ID/approve

# Continue when ready
curl -X POST /api/scraper/pipeline/continue \
  -d '{"from_job_id": "JOB_ID", "step": "discover_products"}'
```

## Benefits

1. **Single Entry Point**
   - One API call to start everything
   - Reduces integration complexity

2. **Automatic Sequencing**
   - System handles job dependencies
   - No manual coordination needed

3. **Batch Processing**
   - All approved trends processed together
   - Efficient resource utilization

4. **Clear Progress Tracking**
   - Pipeline stages are explicit
   - Easy to see where you are

5. **Flexible Control**
   - Fully automatic mode
   - Manual control points available
   - Mix both approaches

## Example: Full Automated Run

```bash
# 1. Start pipeline
curl -X POST http://localhost:3000/api/scraper/pipeline/start \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'

# Response:
{
  "message": "Pipeline started",
  "initial_job_id": "674abc123...",
  "sequence": [...]
}

# 2. Worker automatically:
- Fetches TikTok trends
- Marks them as "new"

# 3. Admin approves trends (or auto-approve)
curl -X POST http://localhost:3000/api/scraper/trends/TREND_ID/approve

# 4. Continue pipeline
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -H "Content-Type: application/json" \
  -d '{"from_job_id": "674abc123..."}'

# Response:
{
  "message": "Pipeline continued to discover_products",
  "created_jobs": [
    {"job_id": "675def456...", "trend_id": "...", "source_site": "amazon"},
    {"job_id": "675ghi789...", "trend_id": "...", "source_site": "walmart"}
  ]
}

# 5. Worker processes all discovery jobs
# 6. Continue to next stage
curl -X POST http://localhost:3000/api/scraper/pipeline/continue \
  -d '{"from_job_id": "675def456...", "step": "clean_products"}'

# 7. Repeat until complete
```

## Files Created/Modified

**New:**
- `src/routes/pipeline.ts` - Pipeline orchestration API
- `PIPELINE_API_GUIDE.md` - Complete documentation
- `ARCHITECTURE_UPDATE.md` - This file

**Modified:**
- `src/app.ts` - Added pipeline router
- `README.md` - Updated with pipeline endpoints

## Summary

✅ Pipeline-first design implemented
✅ Single API for complete workflow
✅ Automatic job sequencing
✅ Batch processing for all trends
✅ Backward compatible with old endpoints
✅ Comprehensive documentation

**Result:** Users can now trigger the entire scraping pipeline with a single API call, or control progression manually at each stage.
