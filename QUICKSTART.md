# Quick Start Guide

This guide will get you up and running with the Flux Scraper Service in under 5 minutes.

## Prerequisites Installed ✅

- Node.js 20+ ✅
- npm packages ✅
- Playwright browsers ✅

## Step 1: Configure Environment

Create your `.env` file:

```bash
cp .env.example .env
```

Edit `.env` and update your MongoDB URI:

```bash
# Required: Update this line with your MongoDB connection string
MONGODB_URI=mongodb://localhost:27017/flux-scraper
# Or for MongoDB Atlas:
# MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/flux-scraper

# Optional: Adjust these as needed
PORT=3000
NODE_ENV=development
TIKTOK_SCRAPER_HEADLESS=false
LOG_LEVEL=info
```

## Step 2: Start the Services

Open **two terminal windows**:

### Terminal 1: API Server
```bash
npm run dev
```

You should see:
```
[info]: Flux Scraper Service listening on port 3000
[info]: Health check: http://localhost:3000/api/scraper/health
```

### Terminal 2: Job Worker
```bash
npm run worker:dev
```

You should see:
```
[info]: Worker: MongoDB connected successfully
[info]: Worker started
```

## Step 3: Test the API

In a third terminal, test the health endpoint:

```bash
curl http://localhost:3000/api/scraper/health
```

Expected response:
```json
{
  "status": "ok",
  "service": "flux-scraper",
  "time": "2025-11-20T..."
}
```

## Step 4: Trigger Your First Job

Create a job to fetch TikTok trends:

```bash
curl -X POST http://localhost:3000/api/scraper/trends/refresh \
  -H "Content-Type: application/json" \
  -d '{"region": "US"}'
```

Response:
```json
{
  "job_id": "674...",
  "type": "refresh_trends",
  "state": "pending"
}
```

## Step 5: Monitor Job Execution

Watch the worker terminal - you'll see the job being picked up and executed:

```
[info]: Picked job: 674...
[info]: Running job: 674...
[info]: Starting TikTok trends fetch...
```

A browser window will open. **Important:**
- The scraper needs to navigate TikTok's site
- You may need to solve a CAPTCHA manually
- Wait for the scraper to complete

## Step 6: Check the Results

List all jobs:
```bash
curl http://localhost:3000/api/scraper/jobs
```

List discovered trends:
```bash
curl http://localhost:3000/api/scraper/trends
```

## What's Next?

### Approve a Trend
```bash
curl -X POST http://localhost:3000/api/scraper/trends/<TREND_ID>/approve
```

### Build Full Pipeline for a Trend
```bash
curl -X POST http://localhost:3000/api/scraper/jobs/rebuild-pipeline \
  -H "Content-Type: application/json" \
  -d '{"trend_id": "<TREND_ID>"}'
```

This creates jobs for:
1. Product discovery (Amazon + Walmart)
2. Product cleaning/normalization
3. Supplier mapping (CJ + Wholesale2B)
4. Ranking calculation (Top-20)

## Common Issues

### Port 3000 already in use
```bash
# Kill the process
lsof -ti:3000 | xargs kill -9

# Or change PORT in .env
PORT=3001
```

### MongoDB connection failed
```bash
# Check MongoDB is running
mongosh

# Or update MONGODB_URI in .env
```

### Browser doesn't open
```bash
# Set headless to false in .env
TIKTOK_SCRAPER_HEADLESS=false
```

## Architecture Overview

```
┌─────────────────┐         ┌──────────────────┐
│   API Server    │         │   Job Worker     │
│   (port 3000)   │         │  (background)    │
│                 │         │                  │
│  Express REST   │         │  Job Poller      │
│  Routes/        │         │  Job Executor    │
│  Controllers    │         │  Scraper Modules │
└────────┬────────┘         └────────┬─────────┘
         │                           │
         └───────────┬───────────────┘
                     ▼
              ┌─────────────┐
              │   MongoDB   │
              │  (Database) │
              └─────────────┘
```

## API Endpoints Summary

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/scraper/health` | GET | Health check |
| `/api/scraper/trends/refresh` | POST | Create trend scrape job |
| `/api/scraper/trends` | GET | List trends |
| `/api/scraper/trends/:id/approve` | POST | Approve trend |
| `/api/scraper/trends/:id/ignore` | POST | Ignore trend |
| `/api/scraper/jobs` | GET | List jobs |
| `/api/scraper/jobs/rebuild-pipeline` | POST | Create full pipeline |

See [README.md](./README.md) for full documentation.

## Development Tips

1. **Watch logs**: Both terminals show real-time logs
2. **Check MongoDB**: Use MongoDB Compass or mongosh to inspect data
3. **Adjust selectors**: TikTok's page structure changes - update selectors in `src/modules/trend-intake.ts`
4. **Enable debugging**: Set `LOG_LEVEL=debug` in `.env`

Happy scraping! 🚀
