import { chromium, Browser, Page } from 'playwright';
import { Trend } from '../models';
import { env } from '../config/env';
import { logger } from '../utils/logger';
import { Types } from 'mongoose';

export interface FetchResult {
  new_trends: number;
  updated_trends: number;
  next_cursor?: string | null;
}

interface TrendData {
  name: string;
  views?: number;
  ads_count?: number;
  [key: string]: any;
}

/**
 * Fetch TikTok trends and upsert into database
 */
export async function fetchTiktokTrends(
  region: string = 'US',
  page_cursor?: string
): Promise<FetchResult> {
  let browser: Browser | null = null;
  let page: Page | null = null;

  try {
    logger.info('Starting TikTok trends fetch', { region, page_cursor });

    // Launch browser
    browser = await chromium.launch({
      headless: env.TIKTOK_SCRAPER_HEADLESS,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    });

    page = await browser.newPage({
      userAgent: env.USER_AGENT,
    });

    // Navigate to TikTok Creative Center
    const url = `${env.TIKTOK_CREATIVE_CENTER_URL}?region=${region}`;
    await page.goto(url, {
      waitUntil: 'networkidle',
      timeout: env.TIKTOK_SCRAPER_TIMEOUT,
    });

    logger.info('Page loaded, waiting for content');

    // Wait for products to load
    // Note: You'll need to adjust these selectors based on actual TikTok page structure
    await page.waitForSelector('[class*="product"]', {
      timeout: env.TIKTOK_SCRAPER_TIMEOUT,
    }).catch(() => {
      logger.warn('Product selector not found, attempting alternative approach');
    });

    // Extract trend data
    const trends = await page.evaluate(() => {
      const results: any[] = [];

      // This is a placeholder - you'll need to update with actual selectors
      // based on TikTok's current page structure
      const productElements = document.querySelectorAll('[class*="product-item"], [class*="trend-item"]');

      productElements.forEach((el: any) => {
        try {
          const nameEl = el.querySelector('[class*="name"], [class*="title"], h3, h4');
          const viewsEl = el.querySelector('[class*="view"], [class*="engagement"]');

          if (nameEl?.textContent) {
            const trend: TrendData = {
              name: nameEl.textContent.trim(),
            };

            if (viewsEl?.textContent) {
              const viewText = viewsEl.textContent.replace(/[^0-9.KMB]/g, '');
              trend.views = parseViewCount(viewText);
            }

            results.push(trend);
          }
        } catch (err) {
          console.error('Error extracting trend data:', err);
        }
      });

      return results;
    });

    logger.info(`Extracted ${trends.length} trends from page`);

    // Upsert trends into database
    let new_trends = 0;
    let updated_trends = 0;
    const now = new Date();

    for (const trendData of trends) {
      try {
        const existing = await Trend.findOne({
          name: trendData.name,
          region,
        });

        if (existing) {
          // Update existing trend
          existing.last_seen_at = now;
          existing.metrics = {
            views: trendData.views,
            ads_count: trendData.ads_count,
            other: trendData,
          };
          existing.raw_payload = trendData;
          await existing.save();
          updated_trends++;
        } else {
          // Create new trend
          await Trend.create({
            source: 'tiktok_top_products',
            name: trendData.name,
            region,
            metrics: {
              views: trendData.views,
              ads_count: trendData.ads_count,
              other: trendData,
            },
            raw_payload: trendData,
            status: 'new',
            first_seen_at: now,
            last_seen_at: now,
          });
          new_trends++;
        }
      } catch (error) {
        logger.error(`Error upserting trend: ${trendData.name}`, error);
      }
    }

    logger.info('Trend fetch completed', {
      new_trends,
      updated_trends,
      total: trends.length,
    });

    return {
      new_trends,
      updated_trends,
      next_cursor: null, // Implement pagination logic if needed
    };
  } catch (error) {
    logger.error('Error fetching TikTok trends:', error);
    throw error;
  } finally {
    if (page) await page.close();
    if (browser) await browser.close();
  }
}

/**
 * Parse view count strings like "1.2M", "500K", "1234" into numbers
 */
function parseViewCount(viewText: string): number {
  const num = parseFloat(viewText);
  if (viewText.includes('M')) return num * 1000000;
  if (viewText.includes('K')) return num * 1000;
  if (viewText.includes('B')) return num * 1000000000;
  return num;
}

/**
 * Approve a trend
 */
export async function approveTrend(trend_id: Types.ObjectId | string): Promise<any> {
  const trend = await Trend.findByIdAndUpdate(
    trend_id,
    { status: 'approved' },
    { new: true }
  );

  if (!trend) {
    throw new Error(`Trend with id ${trend_id} not found`);
  }

  return trend;
}
