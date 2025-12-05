# TikTok Creative Center Authentication Guide

## Current Situation

The scraper successfully navigates to TikTok Creative Center, but **requires authentication** to view trending data.

### Screenshot Analysis ✅
- ✅ Browser opened successfully
- ✅ Page loaded (no CAPTCHA appeared)
- ❌ Content blocked behind login popup
- ❌ Shows "No search results found" + "Log in or sign up" button

### Page Requirements
1. **TikTok for Business Account** (free)
2. **Country Selection** - Must select region (US, UK, etc.)
3. **Login** - Email verification code or OAuth

---

## Solution Options

### Option 1: Manual Login (Quick Test) ⭐ Recommended

**Steps:**
1. Run the scraper:
   ```bash
   npm run scrape
   ```

2. When browser opens:
   - Click "Log in" button in top right
   - Sign in with your TikTok for Business account
   - Select country (United States)
   - Complete the login flow

3. Once logged in:
   - The scraper will continue after the 60-second wait
   - Categories should be visible and extracted

**Create TikTok for Business Account:**
https://ads.tiktok.com/business/signup

---

### Option 2: Use Browser Cookies/Session

Save your login session and reuse it:

**Update `.env`:**
```env
HEADLESS=false
MANUAL_CAPTCHA_WAIT=120000  # 2 minutes for manual login
```

**Process:**
1. First run: Log in manually
2. Playwright saves cookies automatically
3. Future runs: Already authenticated

**Code to add** (in `tiktokScraper.ts`):

```typescript
// Save cookies after manual login
await context.storageState({ path: 'auth.json' });

// Reuse cookies on next run
const context = await this.browser.newContext({
  storageState: 'auth.json',  // Load saved session
  userAgent: config.scraper.userAgent,
  viewport: { width: 1920, height: 1080 },
  locale: 'en-US',
});
```

---

### Option 3: API Alternative (Better Long-term)

TikTok Creative Center might have an unofficial API we can use instead of scraping.

**Check Network Tab:**
1. Open DevTools (F12)
2. Go to Network tab
3. Log in and select country
4. Look for API calls like:
   - `/api/v1/trending/categories`
   - `/api/inspiration/popular`

If API exists:
- Extract the endpoint
- Use authentication headers
- Make direct HTTP requests (faster than Playwright)

---

### Option 4: Alternative Data Source

**Public TikTok Trending** (no login required):
- URL: `https://www.tiktok.com/trending`
- Shows trending hashtags, songs, creators
- Less structured but publicly accessible

**Update `.env` to try this:**
```env
TIKTOK_CREATIVE_CENTER_URL=https://www.tiktok.com/trending
```

---

## Next Steps

### Immediate Action (Test Authentication)

1. **Create TikTok for Business Account**
   ```
   https://ads.tiktok.com/business/signup
   ```

2. **Run scraper with extended wait time**
   ```bash
   # Update .env first
   MANUAL_CAPTCHA_WAIT=180000  # 3 minutes

   # Run scraper
   npm run scrape
   ```

3. **Manual login steps:**
   - Wait for browser to open
   - Click "Log in" button
   - Complete email verification
   - Select "United States" from country dropdown
   - Navigate to TikTok Videos tab if needed
   - Wait for scraper to continue

4. **Check logs:**
   ```bash
   cat logs/tiktok_categories.log
   ```

### After Successful Login

Update selectors based on actual HTML structure:

**Expected selectors** (need to verify):
```typescript
// Video cards
const videoCards = await this.page.$$('.video-card, .trend-item');

// Or category tabs
const categories = await this.page.$$('[data-testid*="category"]');
```

---

## Current Page Structure

From the screenshot and HTML:

**Navigation:**
- Hashtags (`/hashtag/pc/en`)
- Songs (`/music/pc/en`)
- Creators (`/creator/pc/en`)
- **TikTok Videos** (current page)

**Filters:**
- Time Period: Last 7 days
- Sort By: hot
- Country: Needs selection

**Authentication Flow:**
- Shows popup: "For security reasons, a verification code has been sent to: [email]"
- User must enter code to proceed

---

## Troubleshooting

### "No search results found"
**Cause:** Not logged in OR no country selected
**Fix:** Complete login + select country

### Verification code required
**Cause:** TikTok security
**Fix:** Check email, enter code manually

### Page shows different content
**Cause:** Geo-location or login state
**Fix:** Use VPN for US region, ensure logged in

---

## Recommended Workflow

```bash
# 1. Test with manual login
npm run scrape
# → Log in manually when browser opens
# → Check if categories are extracted

# 2. If successful, save session
# → Add storageState code to reuse cookies

# 3. If fails, try API approach
# → Inspect Network tab for API endpoints
# → Use direct HTTP requests instead
```

---

## Contact & Support

If you encounter issues:
1. Check `logs/tiktok-screenshot-{timestamp}.png`
2. Review `logs/tiktok_categories.log`
3. Look for API endpoints in browser DevTools

**Goal:** Get past login to access trending categories data ✅
