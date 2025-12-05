import { ProductDiscoveryConnector, RawProductData } from '../types/discovery';
import { logger } from '../utils/logger';
import { chromium, Browser, Page } from 'playwright';
import { env } from '../config/env';

/**
 * Amazon Product Discovery Connector
 *
 * Scrapes Best Sellers and Movers & Shakers (trending) products
 * NOT regular search results - we want bestsellers related to the trend category
 */
export class AmazonConnector implements ProductDiscoveryConnector {
  private browser: Browser | null = null;

  // Map common search terms to Amazon departments
  private readonly CATEGORY_MAP: Record<string, string> = {
    'portable blender': 'kitchen',
    'blender': 'kitchen',
    'kitchen': 'kitchen',
    'home': 'home-garden',
    'electronics': 'electronics',
    'beauty': 'beauty',
    'toys': 'toys-and-games',
    'sports': 'sporting-goods',
    'clothing': 'apparel',
    'books': 'books',
  };

  async discoverProducts(
    searchTerm: string,
    pageCursor?: string
  ): Promise<{
    products: RawProductData[];
    nextCursor?: string | null;
  }> {
    logger.info('Amazon connector: Discovering bestsellers', {
      searchTerm,
      pageCursor,
    });

    try {
      // Initialize browser if not already running
      if (!this.browser) {
        this.browser = await chromium.launch({
          headless: env.TIKTOK_SCRAPER_HEADLESS !== false,
          args: ['--no-sandbox', '--disable-setuid-sandbox'],
          timeout: 30000,
        });
      }

      const context = await this.browser.newContext({
        userAgent:
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        viewport: { width: 1920, height: 1080 },
      });

      const page = await context.newPage();

      // Determine category from search term
      const category = this.mapToCategory(searchTerm);
      const currentPage = pageCursor ? parseInt(pageCursor, 10) : 1;

      // Build URL - alternating between Best Sellers and Movers & Shakers
      const pageType = currentPage % 2 === 1 ? 'bestsellers' : 'movers';
      const url = this.buildUrl(category, pageType, currentPage);

      logger.info(`Amazon: Navigating to ${url}`);

      await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });

      // Wait for products to load
      await page.waitForSelector('#gridItemRoot, .zg-grid-general-faceout', {
        timeout: 15000,
      });

      // Extract products
      const products = await this.extractBestSellers(page, searchTerm, pageType);

      logger.info(`Amazon connector: Found ${products.length} ${pageType} products`, {
        searchTerm,
        page: currentPage,
        category,
      });

      // Limit to 2 pages total (1 bestsellers + 1 movers)
      const nextCursor = currentPage < 2 ? String(currentPage + 1) : null;

      // Close context
      await context.close();

      return {
        products,
        nextCursor,
      };
    } catch (error: any) {
      logger.error('Amazon connector error:', {
        error: error.message,
        searchTerm,
        pageCursor,
      });
      throw error;
    }
  }

  /**
   * Map search term to Amazon category/department
   */
  private mapToCategory(searchTerm: string): string {
    const term = searchTerm.toLowerCase();

    // Check for exact matches first
    for (const [key, value] of Object.entries(this.CATEGORY_MAP)) {
      if (term.includes(key)) {
        return value;
      }
    }

    // Default to kitchen (most TikTok trends are kitchen/home products)
    return 'kitchen';
  }

  /**
   * Build Amazon URL for bestsellers or movers
   */
  private buildUrl(category: string, pageType: 'bestsellers' | 'movers', page: number): string {
    if (pageType === 'bestsellers') {
      // Best Sellers page
      return page === 1
        ? `https://www.amazon.com/Best-Sellers-${this.categoryToTitle(category)}/zgbs/${category}`
        : `https://www.amazon.com/Best-Sellers-${this.categoryToTitle(category)}/zgbs/${category}/ref=zg_bs_pg_${page}?pg=${page}`;
    } else {
      // Movers & Shakers (trending)
      return `https://www.amazon.com/gp/movers-and-shakers/${category}`;
    }
  }

  /**
   * Convert category slug to title case for URL
   */
  private categoryToTitle(category: string): string {
    return category
      .split('-')
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join('-');
  }

  /**
   * Extract bestseller product data from the page
   */
  private async extractBestSellers(
    page: Page,
    searchTerm: string,
    pageType: string
  ): Promise<RawProductData[]> {
    const productCards = await page.$$('#gridItemRoot, .zg-grid-general-faceout');
    const products: RawProductData[] = [];

    for (const card of productCards) {
      try {
        // Product URL and ASIN
        const linkEl = await card.$('a[href*="/dp/"]');
        const productUrl = linkEl ? await linkEl.getAttribute('href') : null;
        if (!productUrl) continue;

        const fullUrl = productUrl.startsWith('http')
          ? productUrl
          : `https://www.amazon.com${productUrl}`;

        // Extract ASIN from URL
        const asinMatch = fullUrl.match(/\/dp\/([A-Z0-9]{10})/);
        const asin = asinMatch ? asinMatch[1] : null;
        if (!asin) continue;

        // Title - try multiple selectors
        let title: string | null = null;
        const titleSelectors = [
          '._cDEzb_p13n-sc-css-line-clamp-3_g3dy1',
          'div[class*="p13n-sc-truncate"]',
          '.p13n-sc-truncate',
          'a[href*="/dp/"] > div',
        ];
        for (const selector of titleSelectors) {
          const el = await card.$(selector);
          if (el) {
            const text = await el.textContent();
            if (text && text.trim().length > 10) {
              title = text.trim();
              break;
            }
          }
        }

        if (!title) {
          logger.warn(`Amazon: Skipping product ${asin} - no title found`);
          continue;
        }

        // Price - multiple selectors
        let price: string | null = null;
        const priceSelectors = [
          '.a-price .a-offscreen',
          '._cDEzb_p13n-sc-price_3mJ9Z',
          '.p13n-sc-price',
          'span.a-price span.a-offscreen',
        ];
        for (const selector of priceSelectors) {
          const priceEl = await card.$(selector);
          if (priceEl) {
            const priceText = await priceEl.textContent();
            if (priceText) {
              price = priceText.replace(/[^0-9.]/g, '');
              if (price && parseFloat(price) > 0) {
                break;
              }
            }
          }
        }

        if (!price || parseFloat(price) === 0) {
          logger.warn(`Amazon: Skipping product ${asin} - no valid price found`);
          continue;
        }

        // Rank (bestseller rank)
        const rankEl = await card.$('.zg-bdg-text, .zg-badge-text');
        const rankText = rankEl ? await rankEl.textContent() : null;
        const rank = rankText ? parseInt(rankText.replace(/[^0-9]/g, ''), 10) : null;

        // Rating
        const ratingEl = await card.$('.a-icon-alt');
        const ratingText = ratingEl ? await ratingEl.textContent() : null;
        const rating = ratingText ? parseFloat(ratingText.split(' ')[0]) : null;

        // Review Count
        const reviewEl = await card.$('[aria-label*="stars"]');
        const reviewLabel = reviewEl ? await reviewEl.getAttribute('aria-label') : null;
        let reviewCount = 0;
        if (reviewLabel) {
          const reviewMatch = reviewLabel.match(/([\d,]+)\s+(rating|review)/i);
          if (reviewMatch) {
            reviewCount = parseInt(reviewMatch[1].replace(/,/g, ''), 10);
          }
        }

        // Image
        const imgEl = await card.$('img');
        const imageUrl = imgEl ? await imgEl.getAttribute('src') : null;
        const images = imageUrl ? [imageUrl] : [];

        products.push({
          sourceUrl: fullUrl,
          asin,
          rawData: {
            title,
            price,
            currency: 'USD',
            rating: rating?.toString() || null,
            reviewCount,
            inStock: true, // Assume in stock if on bestsellers
            images,
            seller: null, // Not shown on bestsellers page
            categories: [searchTerm],
            bestseller_rank: rank,
            page_type: pageType, // 'bestsellers' or 'movers'
            prime_eligible: null, // Not shown on bestsellers page
          },
        });
      } catch (error: any) {
        logger.warn('Amazon: Error extracting bestseller product', {
          error: error.message,
        });
        continue;
      }
    }

    return products;
  }

  /**
   * Close the browser instance
   */
  async close(): Promise<void> {
    if (this.browser) {
      await this.browser.close();
      this.browser = null;
      logger.info('Amazon connector: Browser closed');
    }
  }
}

// Export singleton instance
export const amazonConnector = new AmazonConnector();
