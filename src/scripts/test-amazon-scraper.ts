/**
 * Test script to explore Amazon search page structure
 * Run with: npx tsx src/scripts/test-amazon-scraper.ts
 */

import { chromium } from 'playwright';

async function testAmazonScraper() {
  console.log('🚀 Starting Amazon scraper test...\n');

  const browser = await chromium.launch({
    headless: false, // Set to true for production
    slowMo: 100 // Slow down for debugging
  });

  const context = await browser.newContext({
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
  });

  const page = await context.newPage();

  try {
    const searchTerm = 'portable blender';
    const searchUrl = `https://www.amazon.com/s?k=${encodeURIComponent(searchTerm)}`;

    console.log(`📍 Navigating to: ${searchUrl}`);
    await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Wait for search results
    await page.waitForSelector('[data-component-type="s-search-result"]', { timeout: 10000 });

    console.log('✅ Page loaded successfully\n');

    // Get all product cards
    const products = await page.$$('[data-component-type="s-search-result"]');
    console.log(`📦 Found ${products.length} product cards\n`);

    // Extract data from first 3 products
    for (let i = 0; i < Math.min(3, products.length); i++) {
      const product = products[i];

      console.log(`--- Product ${i + 1} ---`);

      // ASIN
      const asin = await product.getAttribute('data-asin');
      console.log(`ASIN: ${asin}`);

      // Title - try multiple selectors
      let title = null;
      const titleSelectors = [
        'h2 a span',
        'h2 span',
        'h2.a-size-mini span',
        '.a-size-base-plus',
        '.a-size-medium'
      ];
      for (const selector of titleSelectors) {
        const el = await product.$(selector);
        if (el) {
          const text = await el.textContent();
          if (text && text.trim().length > 10) {
            title = text.trim();
            break;
          }
        }
      }
      console.log(`Title: ${title?.substring(0, 60)}...`);

      // Price - try multiple selectors
      let price = null;
      const priceWhole = await product.$('span.a-price-whole');
      const priceFraction = await product.$('span.a-price-fraction');
      if (priceWhole) {
        const wholeText = await priceWhole.textContent();
        const fractionText = priceFraction ? await priceFraction.textContent() : '00';
        price = `${wholeText}${fractionText}`.replace(/[^0-9.]/g, '');
      }
      // Fallback to any price element
      if (!price) {
        const priceEl = await product.$('.a-price .a-offscreen');
        if (priceEl) {
          const priceText = await priceEl.textContent();
          price = priceText?.replace(/[^0-9.]/g, '') || null;
        }
      }
      console.log(`Price: $${price}`);

      // Image
      const imgEl = await product.$('img.s-image');
      const imageUrl = imgEl ? await imgEl.getAttribute('src') : null;
      console.log(`Image: ${imageUrl?.substring(0, 60)}...`);

      // Rating
      const ratingEl = await product.$('span.a-icon-alt');
      const ratingText = ratingEl ? await ratingEl.textContent() : null;
      const rating = ratingText ? parseFloat(ratingText.split(' ')[0]) : null;
      console.log(`Rating: ${rating}`);

      // Review Count
      const reviewEl = await product.$('span.a-size-base.s-underline-text');
      const reviewCount = reviewEl ? await reviewEl.textContent() : null;
      console.log(`Reviews: ${reviewCount}`);

      // Product URL
      let productUrl = null;
      const linkEl = await product.$('h2 a, .a-link-normal[href*="/dp/"]');
      const relativeUrl = linkEl ? await linkEl.getAttribute('href') : null;
      if (relativeUrl) {
        productUrl = relativeUrl.startsWith('http')
          ? relativeUrl
          : `https://www.amazon.com${relativeUrl}`;
      }
      console.log(`URL: ${productUrl?.substring(0, 80)}...`);

      console.log('');
    }

    // Check for pagination
    const nextButton = await page.$('a.s-pagination-next');
    console.log(`\n🔄 Next page available: ${nextButton !== null}`);

    if (nextButton) {
      const nextUrl = await nextButton.getAttribute('href');
      console.log(`Next URL: https://www.amazon.com${nextUrl?.substring(0, 60)}...`);
    }

  } catch (error: any) {
    console.error('❌ Error:', error.message);
  } finally {
    await browser.close();
    console.log('\n✅ Test complete');
  }
}

testAmazonScraper();
