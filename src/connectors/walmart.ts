import { ProductDiscoveryConnector, RawProductData } from '../types/discovery';
import { logger } from '../utils/logger';
import { chromium, Browser, Page } from 'playwright';
import { env } from '../config/env';

/**
 * Walmart Product Discovery Connector
 *
 * Scrapes bestselling products from Walmart search results
 * Uses sort=best_seller parameter to get trending/popular products
 */
export class WalmartConnector implements ProductDiscoveryConnector {
  private browser: Browser | null = null;

  async discoverProducts(
    searchTerm: string,
    pageCursor?: string
  ): Promise<{
    products: RawProductData[];
    nextCursor?: string | null;
  }> {
    logger.info('Walmart connector: Discovering bestsellers', {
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

      // Build search URL with best_seller sort
      const currentPage = pageCursor ? parseInt(pageCursor, 10) : 1;
      const searchUrl = `https://www.walmart.com/search?q=${encodeURIComponent(searchTerm)}&sort=best_seller&page=${currentPage}`;

      logger.info(`Walmart: Navigating to ${searchUrl}`);

      await page.goto(searchUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

      // Wait for products to load (Walmart uses heavy client-side rendering)
      await page.waitForTimeout(3000);

      // Extract products
      const products = await this.extractProducts(page, searchTerm);

      logger.info(`Walmart connector: Found ${products.length} bestseller products`, {
        searchTerm,
        page: currentPage,
      });

      // Limit to 2 pages
      const nextCursor = currentPage < 2 ? String(currentPage + 1) : null;

      // Close context
      await context.close();

      return {
        products,
        nextCursor,
      };
    } catch (error: any) {
      logger.error('Walmart connector error:', {
        error: error.message,
        searchTerm,
        pageCursor,
      });
      throw error;
    }
  }

  /**
   * Extract product data from the page
   */
  private async extractProducts(page: Page, searchTerm: string): Promise<RawProductData[]> {
    // Try to find product containers using multiple selectors
    let productElements = await page.$$('[data-item-id]');

    // Fallback: look for product tiles
    if (productElements.length === 0) {
      productElements = await page.$$('[data-testid="list-view"] > div');
    }

    logger.info(`Walmart: Found ${productElements.length} product elements`);

    const products: RawProductData[] = [];

    for (const productEl of productElements) {
      try {
        // Item ID
        let itemId = await productEl.getAttribute('data-item-id');

        // Try to extract from link if not in attribute
        if (!itemId) {
          const linkEl = await productEl.$('a[link-identifier]');
          const href = linkEl ? await linkEl.getAttribute('href') : null;
          const match = href?.match(/\/ip\/[^/]+\/(\d+)/);
          itemId = match ? match[1] : null;
        }

        if (!itemId) {
          continue;
        }

        // Title
        let title: string | null = null;
        const titleSelectors = [
          '[data-automation-id="product-title"]',
          '[data-testid="product-title"]',
          'span[data-automation-id="product-title"]',
        ];
        for (const selector of titleSelectors) {
          const el = await productEl.$(selector);
          if (el) {
            const text = await el.textContent();
            if (text && text.trim().length > 10) {
              title = text.trim();
              break;
            }
          }
        }

        if (!title) {
          logger.warn(`Walmart: Skipping product ${itemId} - no title found`);
          continue;
        }

        // Price
        let price: string | null = null;
        const priceSelectors = [
          '[data-automation-id="product-price"]',
          '[itemprop="price"]',
          'div[data-automation-id="product-price"] span',
        ];
        for (const selector of priceSelectors) {
          const priceEl = await productEl.$(selector);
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

        if (!price) {
          logger.warn(`Walmart: Skipping product ${itemId} - no price found`);
          continue;
        }

        // Product URL
        let productUrl: string | null = null;
        const linkEl = await productEl.$('a[link-identifier]');
        const relativeUrl = linkEl ? await linkEl.getAttribute('href') : null;
        if (relativeUrl) {
          productUrl = relativeUrl.startsWith('http')
            ? relativeUrl
            : `https://www.walmart.com${relativeUrl}`;
        } else {
          productUrl = `https://www.walmart.com/ip/${itemId}`;
        }

        // Image
        const imgEl = await productEl.$('img[data-testid="productTileImage"], img');
        const imageUrl = imgEl ? await imgEl.getAttribute('src') : null;
        const images = imageUrl ? [imageUrl] : [];

        // Rating
        const ratingEl = await productEl.$('[data-testid="rating-stars"]');
        const ratingLabel = ratingEl ? await ratingEl.getAttribute('aria-label') : null;
        let rating: number | null = null;
        if (ratingLabel) {
          const ratingMatch = ratingLabel.match(/([\d.]+)\s+out\s+of\s+5/i);
          if (ratingMatch) {
            rating = parseFloat(ratingMatch[1]);
          }
        }

        // Review Count
        const reviewEl = await productEl.$('[data-testid="reviews-count"]');
        const reviewText = reviewEl ? await reviewEl.textContent() : null;
        const reviewCount = reviewText
          ? parseInt(reviewText.replace(/[^0-9]/g, ''), 10)
          : null;

        products.push({
          sourceUrl: productUrl,
          itemId, // Walmart item ID
          rawData: {
            title,
            price,
            currency: 'USD',
            rating: rating?.toString() || null,
            reviewCount: reviewCount || 0,
            inStock: true, // Assume in stock if listed
            images,
            seller: null, // Not shown on search results
            categories: [searchTerm],
            itemId,
          },
        });
      } catch (error: any) {
        logger.warn('Walmart: Error extracting product', {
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
      logger.info('Walmart connector: Browser closed');
    }
  }
}

// Export singleton instance
export const walmartConnector = new WalmartConnector();
