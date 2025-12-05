import { connectDB } from '../config/database';
import { fetchTiktokTrends } from '../modules/trend-intake';
import { logger } from '../utils/logger';
import { env } from '../config/env';
import { Trend, ProductRaw } from '../models';
import { AmazonConnector } from '../connectors/amazon';
import { WalmartConnector } from '../connectors/walmart';

/**
 * Main flux script - runs complete scraping pipeline directly
 * 1. TikTok trends
 * 2. Amazon bestsellers & movers for each trend
 * 3. Walmart products for each trend
 *
 * Usage: npm run flux
 */
async function main() {
  const amazonConnector = new AmazonConnector();
  const walmartConnector = new WalmartConnector();

  try {
    logger.info('🚀 Starting Flux Complete Scraper...');
    logger.info(`Region: ${env.TARGET_COUNTRY}`);
    logger.info(`Manual Captcha Wait: ${env.MANUAL_CAPTCHA_WAIT}ms (${env.MANUAL_CAPTCHA_WAIT / 1000}s)`);

    // Connect to MongoDB
    await connectDB();
    logger.info('✅ Connected to MongoDB');

    // ========== STEP 1: TikTok Trends ==========
    console.log('\n' + '='.repeat(60));
    console.log('📱 STEP 1: Scraping TikTok Trends');
    console.log('='.repeat(60));

    logger.info('🔍 Starting TikTok trends fetch...');
    const tiktokResult = await fetchTiktokTrends(env.TARGET_COUNTRY);

    console.log(`✨ New Trends Found:     ${tiktokResult.new_trends}`);
    console.log(`🔄 Updated Trends:       ${tiktokResult.updated_trends}`);
    console.log(`📊 Total Processed:      ${tiktokResult.new_trends + tiktokResult.updated_trends}`);

    // ========== STEP 2: Get Recent Trends for Product Discovery ==========
    console.log('\n' + '='.repeat(60));
    console.log('🎯 STEP 2: Product Discovery for Trends');
    console.log('='.repeat(60));

    // Get trends to scrape products for (recent trends, limit to 5 for demo)
    const trends = await Trend.find({ status: { $ne: 'ignored' } })
      .sort({ last_seen_at: -1 })
      .limit(5)
      .lean();

    if (trends.length === 0) {
      logger.warn('No trends found to scrape products for');
      console.log('\n⚠️  No trends found. Run again after TikTok scraper finds trends.\n');
      process.exit(0);
    }

    console.log(`Found ${trends.length} trends to discover products for:\n`);
    trends.forEach((t, i) => {
      console.log(`  ${i + 1}. ${t.name}`);
    });

    let totalAmazonProducts = 0;
    let totalWalmartProducts = 0;

    // ========== STEP 3: Scrape Amazon & Walmart for Each Trend ==========
    for (let i = 0; i < trends.length; i++) {
      const trend = trends[i];
      console.log(`\n${'─'.repeat(60)}`);
      console.log(`🛍️  [${i + 1}/${trends.length}] Processing: ${trend.name}`);
      console.log('─'.repeat(60));

      // Amazon - Bestsellers & Movers
      console.log('\n  🟠 Amazon: Scraping bestsellers & movers...');
      try {
        // Page 1: Bestsellers
        const amazonResult1 = await amazonConnector.discoverProducts(trend.name, '1');
        for (const product of amazonResult1.products) {
          await ProductRaw.create({
            trend_id: trend._id,
            source_site: 'amazon',
            source_url: product.sourceUrl,
            scraped_at: new Date(),
            raw_data: {
              ...product.rawData,
              asin: product.asin,
            },
            parse_status: 'success',
            parse_error: null,
          });
        }
        console.log(`  ✅ Amazon Bestsellers: ${amazonResult1.products.length} products`);
        totalAmazonProducts += amazonResult1.products.length;

        // Page 2: Movers & Shakers
        if (amazonResult1.nextCursor) {
          const amazonResult2 = await amazonConnector.discoverProducts(trend.name, '2');
          for (const product of amazonResult2.products) {
            await ProductRaw.create({
              trend_id: trend._id,
              source_site: 'amazon',
              source_url: product.sourceUrl,
              scraped_at: new Date(),
              raw_data: {
                ...product.rawData,
                asin: product.asin,
              },
              parse_status: 'success',
              parse_error: null,
            });
          }
          console.log(`  ✅ Amazon Movers & Shakers: ${amazonResult2.products.length} products`);
          totalAmazonProducts += amazonResult2.products.length;
        }
      } catch (error: any) {
        logger.error(`Amazon scraping failed for trend: ${trend.name}`, error);
        console.log(`  ❌ Amazon: Failed - ${error.message}`);
      }

      // Walmart
      console.log('\n  🔵 Walmart: Scraping products...');
      try {
        const walmartResult = await walmartConnector.discoverProducts(trend.name);
        for (const product of walmartResult.products) {
          await ProductRaw.create({
            trend_id: trend._id,
            source_site: 'walmart',
            source_url: product.sourceUrl,
            scraped_at: new Date(),
            raw_data: {
              ...product.rawData,
              itemId: product.itemId,
            },
            parse_status: 'success',
            parse_error: null,
          });
        }
        console.log(`  ✅ Walmart: ${walmartResult.products.length} products`);
        totalWalmartProducts += walmartResult.products.length;
      } catch (error: any) {
        logger.error(`Walmart scraping failed for trend: ${trend.name}`, error);
        console.log(`  ❌ Walmart: Failed - ${error.message}`);
      }

      // Small delay between trends to avoid rate limiting
      if (i < trends.length - 1) {
        await new Promise(resolve => setTimeout(resolve, 2000));
      }
    }

    // ========== FINAL SUMMARY ==========
    console.log('\n' + '='.repeat(60));
    console.log('🎉 FLUX SCRAPING COMPLETE');
    console.log('='.repeat(60));
    console.log(`📱 TikTok Trends:`);
    console.log(`   • New:     ${tiktokResult.new_trends}`);
    console.log(`   • Updated: ${tiktokResult.updated_trends}`);
    console.log(`\n🛒 Products Discovered:`);
    console.log(`   • Amazon:  ${totalAmazonProducts} products`);
    console.log(`   • Walmart: ${totalWalmartProducts} products`);
    console.log(`   • Total:   ${totalAmazonProducts + totalWalmartProducts} products`);
    console.log('='.repeat(60) + '\n');

    // Close browser connections
    await amazonConnector.close();
    await walmartConnector.close();

    process.exit(0);
  } catch (error) {
    logger.error('❌ Error running Flux scraper:', error);
    console.error('\n❌ Scraping failed. Check logs for details.\n');

    // Cleanup
    await amazonConnector.close();
    await walmartConnector.close();

    process.exit(1);
  }
}

// Run the script
main();
