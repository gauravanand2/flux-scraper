# Flux TikTok Scraper - Setup Guide

## Prerequisites

- Node.js 20+ installed
- MongoDB Atlas account (or local MongoDB)
- VPN/Proxy recommended for US region access

## Installation

1. **Install dependencies**
```bash
npm install
```

2. **Install Playwright browsers**
```bash
npx playwright install chromium
```

3. **Configure environment variables**

The `.env` file is already configured with your MongoDB credentials:
- Database: `flux`
- Collection: `trending_categories`

## Configuration Options

Edit `.env` to customize:

```env
# MongoDB
MONGODB_URI=your_connection_string
DB_NAME=flux

# TikTok Scraper
TIKTOK_CREATIVE_CENTER_URL=https://ads.tiktok.com/business/creativecenter/inspiration/popular/
TARGET_COUNTRY=US
TIME_PERIOD=7d

# Scraper Settings
HEADLESS=false                # Set to false to see browser and solve CAPTCHA
USER_AGENT=Mozilla/5.0...    # Browser user agent
MANUAL_CAPTCHA_WAIT=60000    # Wait time for CAPTCHA solving (ms)
```

## Running the Scraper

### Option 1: Test Database Connection First

```bash
npm run test:db
```

This will:
- Connect to MongoDB
- Insert 3 test categories
- Verify data retrieval
- Confirm everything is working

### Option 2: Run Full TikTok Scraper

```bash
npm run scrape
```

**Important:** TikTok uses CAPTCHA protection

When you run the scraper:
1. A browser window will open (non-headless mode)
2. The page will load TikTok Creative Center
3. **If CAPTCHA appears, solve it manually within 60 seconds**
4. The scraper will then extract trending categories
5. Data will be saved to MongoDB

### Development Mode

Watch for file changes and auto-reload:
```bash
npm run dev
```

## Understanding the Output

### Logs

All logs are saved to the `logs/` directory:
- `tiktok_categories.log` - Main scraper activity
- `error.log` - Errors only
- `exceptions.log` - Unhandled exceptions
- `rejections.log` - Promise rejections

### Screenshots

During scraping, screenshots are saved to `logs/`:
- `tiktok-screenshot-{timestamp}.png` - Full page capture
- `tiktok-page-{timestamp}.html` - Raw HTML for debugging

### Database Records

Each scraped category contains:
```json
{
  "category_name": "Beauty & Personal Care",
  "rank": 1,
  "rank_change": "+2",
  "country": "US",
  "time_period": "7d",
  "url": "https://ads.tiktok.com/...",
  "captured_at": "2025-11-07T10:00:00Z",
  "metadata": {
    "scraper_version": "1.0.0",
    "scrape_duration_ms": 1234
  },
  "createdAt": "2025-11-07T10:00:00Z",
  "updatedAt": "2025-11-07T10:00:00Z"
}
```

## Troubleshooting

### CAPTCHA Issues

If CAPTCHA times out:
1. Increase `MANUAL_CAPTCHA_WAIT` in `.env` (e.g., 120000 for 2 minutes)
2. Ensure `HEADLESS=false` so you can see the browser
3. Solve the CAPTCHA quickly when it appears

### MongoDB Connection Errors

```bash
# Test connection separately
npm run test:db
```

If this fails:
- Check your MongoDB URI is correct
- Verify network access in MongoDB Atlas
- Ensure database name is `flux`

### Page Structure Changed

TikTok may update their HTML structure. If no categories are found:
1. Check `logs/tiktok-screenshot-{timestamp}.png` to see what loaded
2. Inspect `logs/tiktok-page-{timestamp}.html` for actual HTML structure
3. Update selectors in `src/scrapers/tiktokScraper.ts`

### Timeout Errors

Increase timeouts in `src/scrapers/tiktokScraper.ts`:
```typescript
await this.page.goto(url, {
  waitUntil: 'domcontentloaded',
  timeout: 120000, // 2 minutes
});
```

## Next Steps

After Phase 1 is working:
- **Phase 2**: Scrape product details from TikTok
- **Phase 3**: Search products on e-commerce sites
- **Phase 4**: Verify stock on CJ Dropshipping
- **Phase 5**: Build REST API to serve data

## Project Structure

```
flux-scrapper/
├── src/
│   ├── config/          # Database and env configuration
│   ├── models/          # Mongoose schemas
│   ├── scrapers/        # Scraper implementations
│   ├── utils/           # Logger and utilities
│   ├── index.ts         # Main entry point
│   └── test-db.ts       # Database testing script
├── logs/                # Log files and debugging artifacts
├── .env                 # Environment configuration
├── package.json         # Dependencies
└── tsconfig.json        # TypeScript config
```

## Support

For issues:
1. Check logs in `logs/` directory
2. Review screenshots for visual debugging
3. Verify database connectivity with `npm run test:db`
