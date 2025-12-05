/**
 * Test script to explore Walmart Best Sellers/Trending page
 * Run with: npx tsx src/scripts/test-walmart-bestsellers.ts
 */

import { chromium } from 'playwright';

async function testWalmartBestsellers() {
  console.log('🚀 Starting Walmart Best Sellers scraper test...\n');

  const browser = await chromium.launch({
    headless: false,
    slowMo: 100
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });

  const page = await context.newPage();

  try {
    // Walmart doesn't have a direct "Best Sellers" page like Amazon
    // Instead, they have:
    // 1. Category bestsellers: /shop/{category}/bestsellers
    // 2. Trending: /shop/deals/flash-picks
    // 3. Top picks: /cp/top-picks

    // Test 1: Category bestsellers (Kitchen)
    const kitchenBestsellersUrl = 'https://www.walmart.com/cp/kitchen-dining/623318';

    console.log(`📍 Navigating to: ${kitchenBestsellersUrl}`);
    await page.goto(kitchenBestsellersUrl, { waitUntil: 'networkidle', timeout: 45000 });

    await page.waitForTimeout(5000); // Wait for dynamic content

    console.log('✅ Page loaded\n');

    // Check page structure
    const productCards = await page.$$('[data-item-id], [data-testid="list-view"]');
    console.log(`📦 Found ${productCards.length} potential product containers\n`);

    // Try to find product grid
    const productItems = await page.$$('[data-automation-id="product-title"], [data-testid="product-title"]');
    console.log(`📋 Found ${productItems.length} product titles\n`);

    // Test 2: Flash Picks (trending deals)
    const flashPicksUrl = 'https://www.walmart.com/shop/deals/flash-picks';

    console.log(`\n📍 Navigating to Flash Picks: ${flashPicksUrl}`);
    await page.goto(flashPicksUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    await page.waitForTimeout(3000);

    // Look for product cards
    const dealCards = await page.$$('[data-item-id]');
    console.log(`🔥 Found ${dealCards.length} flash pick items\n`);

    // Extract data from first 3 products
    for (let i = 0; i < Math.min(3, dealCards.length); i++) {
      const card = dealCards[i];

      console.log(`--- Product ${i + 1} ---`);

      // Item ID
      const itemId = await card.getAttribute('data-item-id');
      console.log(`Item ID: ${itemId}`);

      // Title
      const titleEl = await card.$('[data-automation-id="product-title"], [data-testid="product-title"], span[data-automation-id="product-title"]');
      const title = titleEl ? await titleEl.textContent() : null;
      console.log(`Title: ${title?.substring(0, 60)}...`);

      // Price
      const priceEl = await card.$('[data-automation-id="product-price"], [itemprop="price"]');
      const priceText = priceEl ? await priceEl.textContent() : null;
      const price = priceText?.replace(/[^0-9.]/g, '');
      console.log(`Price: $${price}`);

      // Rating
      const ratingEl = await card.$('[data-testid="rating-stars"], .stars-container');
      const ratingText = ratingEl ? await ratingEl.getAttribute('aria-label') : null;
      console.log(`Rating: ${ratingText}`);

      // Image
      const imgEl = await card.$('img[data-testid="productTileImage"], img');
      const imageUrl = imgEl ? await imgEl.getAttribute('src') : null;
      console.log(`Image: ${imageUrl?.substring(0, 60)}...`);

      // Product URL
      const linkEl = await card.$('a[link-identifier]');
      const relativeUrl = linkEl ? await linkEl.getAttribute('href') : null;
      const productUrl = relativeUrl
        ? relativeUrl.startsWith('http')
          ? relativeUrl
          : `https://www.walmart.com${relativeUrl}`
        : null;
      console.log(`URL: ${productUrl?.substring(0, 80)}...`);

      console.log('');
    }

    // Test 3: Search results sorted by bestselling
    const searchUrl = 'https://www.walmart.com/search?q=portable+blender&sort=best_seller';

    console.log(`\n📍 Navigating to search (best sellers): ${searchUrl}`);
    await page.goto(searchUrl, { waitUntil: 'networkidle', timeout: 45000 });

    await page.waitForTimeout(5000);

    const searchResults = await page.$$('[data-item-id]');
    console.log(`🔍 Found ${searchResults.length} search results (bestsellers)\n`);

    if (searchResults.length > 0) {
      console.log('--- First Search Result ---');
      const first = searchResults[0];

      const itemId = await first.getAttribute('data-item-id');
      console.log(`Item ID: ${itemId}`);

      const titleEl = await first.$('[data-automation-id="product-title"]');
      const title = titleEl ? await titleEl.textContent() : null;
      console.log(`Title: ${title}`);
    }

  } catch (error: any) {
    console.error('❌ Error:', error.message);
  } finally {
    await browser.close();
    console.log('\n✅ Test complete');
  }
}

testWalmartBestsellers();
