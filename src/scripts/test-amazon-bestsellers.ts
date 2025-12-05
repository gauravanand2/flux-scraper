/**
 * Test script to explore Amazon Best Sellers page
 * Run with: npx tsx src/scripts/test-amazon-bestsellers.ts
 */

import { chromium } from 'playwright';

async function testAmazonBestSellers() {
  console.log('🚀 Starting Amazon Best Sellers scraper test...\n');

  const browser = await chromium.launch({
    headless: false,
    slowMo: 100
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });

  const page = await context.newPage();

  try {
    // Amazon Best Sellers URL
    // Can be filtered by category, e.g.:
    // - Electronics: /Best-Sellers-Electronics/zgbs/electronics
    // - Home & Kitchen: /Best-Sellers-Home-Kitchen/zgbs/home-garden
    // - Search term based: We'll use the category name from TikTok trend

    const category = 'portable blender'; // From TikTok trend

    // Strategy 1: Try Best Sellers in specific department
    const bestSellersUrl = `https://www.amazon.com/Best-Sellers/zgbs`;

    console.log(`📍 Navigating to: ${bestSellersUrl}`);
    await page.goto(bestSellersUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Wait for the page to load
    await page.waitForTimeout(2000);

    console.log('\n📋 Page structure:');

    // Check if we have category links
    const categories = await page.$$('[data-csa-c-type="link"]');
    console.log(`Found ${categories.length} category links`);

    // Strategy 2: Better approach - use department-specific bestsellers
    // For a search term like "portable blender", we want Kitchen & Dining bestsellers
    const kitchenUrl = 'https://www.amazon.com/Best-Sellers-Kitchen-Dining/zgbs/kitchen';

    console.log(`\n📍 Navigating to Kitchen Best Sellers: ${kitchenUrl}`);
    await page.goto(kitchenUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Wait for products
    await page.waitForSelector('#gridItemRoot, .zg-grid-general-faceout', { timeout: 10000 });

    console.log('✅ Best Sellers page loaded\n');

    // Find product cards
    const productCards = await page.$$('#gridItemRoot, .zg-grid-general-faceout');
    console.log(`📦 Found ${productCards.length} bestseller products\n`);

    // Extract first 5 products
    for (let i = 0; i < Math.min(5, productCards.length); i++) {
      const card = productCards[i];

      console.log(`--- Bestseller #${i + 1} ---`);

      // Rank
      const rankEl = await card.$('.zg-bdg-text, .zg-badge-text');
      const rank = rankEl ? await rankEl.textContent() : null;
      console.log(`Rank: ${rank}`);

      // Title/Product Link
      const linkEl = await card.$('a[href*="/dp/"]');
      const productUrl = linkEl ? await linkEl.getAttribute('href') : null;
      const fullUrl = productUrl?.startsWith('http')
        ? productUrl
        : `https://www.amazon.com${productUrl}`;
      console.log(`URL: ${fullUrl?.substring(0, 80)}...`);

      // Extract ASIN from URL
      const asinMatch = fullUrl?.match(/\/dp\/([A-Z0-9]{10})/);
      const asin = asinMatch ? asinMatch[1] : null;
      console.log(`ASIN: ${asin}`);

      // Title
      const titleEl = await card.$('._cDEzb_p13n-sc-css-line-clamp-3_g3dy1, div[class*="p13n-sc-truncate"]');
      const title = titleEl ? (await titleEl.textContent())?.trim() : null;
      console.log(`Title: ${title?.substring(0, 60)}...`);

      // Price
      const priceEl = await card.$('.a-price .a-offscreen, ._cDEzb_p13n-sc-price_3mJ9Z');
      const priceText = priceEl ? await priceEl.textContent() : null;
      const price = priceText?.replace(/[^0-9.]/g, '');
      console.log(`Price: $${price}`);

      // Rating
      const ratingEl = await card.$('.a-icon-alt');
      const ratingText = ratingEl ? await ratingEl.textContent() : null;
      const rating = ratingText ? parseFloat(ratingText.split(' ')[0]) : null;
      console.log(`Rating: ${rating}`);

      // Reviews
      const reviewEl = await card.$('[aria-label*="stars"]');
      const reviewText = reviewEl ? await reviewEl.getAttribute('aria-label') : null;
      console.log(`Review info: ${reviewText}`);

      // Image
      const imgEl = await card.$('img');
      const imageUrl = imgEl ? await imgEl.getAttribute('src') : null;
      console.log(`Image: ${imageUrl?.substring(0, 60)}...`);

      console.log('');
    }

    // Check pagination
    const nextButton = await page.$('.a-pagination .a-last:not(.a-disabled)');
    console.log(`\n🔄 Next page available: ${nextButton !== null}`);

    // Strategy 3: Amazon Movers & Shakers (trending products)
    const moversUrl = 'https://www.amazon.com/gp/movers-and-shakers/kitchen';
    console.log(`\n📍 Checking Movers & Shakers: ${moversUrl}`);
    await page.goto(moversUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForSelector('#gridItemRoot, .zg-grid-general-faceout', { timeout: 10000 });

    const moversCards = await page.$$('#gridItemRoot, .zg-grid-general-faceout');
    console.log(`📈 Found ${moversCards.length} movers & shakers products`);

  } catch (error: any) {
    console.error('❌ Error:', error.message);
  } finally {
    await browser.close();
    console.log('\n✅ Test complete');
  }
}

testAmazonBestSellers();
