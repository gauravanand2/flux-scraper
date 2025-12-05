import { ProductRaw, ProductClean } from '../models';
import { IProductRaw } from '../types';
import { logger } from '../utils/logger';
import { generateFluxSku } from '../utils/flux-sku';
import { Types } from 'mongoose';

/**
 * Parsed product structure with normalized fields
 */
export interface ParsedProduct {
  sourceSite: 'amazon' | 'walmart';
  sourceUrl: string;
  asin?: string;
  walmartItemId?: string;
  title: string;
  price: number;
  currency: string;
  imageUrls: string[];
  stockText?: string;
  inStock: boolean;
  rating?: number;
  reviewCount?: number;
  sellerName?: string;
  categories?: string[];
}

/**
 * Result of cleaning operation
 */
export interface CleanResult {
  trendId: string;
  processedCount: number;
  cleanedCount: number;
  skippedCount: number;
  hasMore: boolean;
  lastProcessedRawId?: string;
}

/**
 * Options for cleaning operation
 */
export interface CleanOptions {
  batchSize?: number;
  lastProcessedRawId?: string;
}

/**
 * Parse Amazon raw product data into normalized structure
 */
export function parseAmazonRaw(raw: IProductRaw): ParsedProduct | null {
  try {
    const data = raw.raw_data;

    // Extract required fields
    const title = data.title as string;
    const price = parseFloat(data.price as string);
    const currency = (data.currency as string) || 'USD';
    const images = data.images as string[];

    // Validate required fields
    if (!title || isNaN(price) || !images || images.length === 0) {
      logger.warn('Missing required fields in Amazon product', {
        raw_id: raw._id.toString(),
        has_title: !!title,
        has_price: !isNaN(price),
        has_images: !!(images && images.length > 0),
      });
      return null;
    }

    return {
      sourceSite: 'amazon',
      sourceUrl: raw.source_url,
      asin: data.asin as string,
      title,
      price,
      currency,
      imageUrls: images,
      stockText: data.stock_text as string,
      inStock: !!(data.inStock ?? true), // Default to true if not specified
      rating: data.rating ? parseFloat(data.rating as string) : undefined,
      reviewCount: data.reviewCount as number,
      sellerName: data.seller as string,
      categories: (data.categories as string[]) || [],
    };
  } catch (error: any) {
    logger.error('Error parsing Amazon raw product', {
      raw_id: raw._id.toString(),
      error: error.message,
    });
    return null;
  }
}

/**
 * Parse Walmart raw product data into normalized structure
 */
export function parseWalmartRaw(raw: IProductRaw): ParsedProduct | null {
  try {
    const data = raw.raw_data;

    // Extract required fields
    const title = data.title as string;
    const price = parseFloat(data.price as string);
    const currency = (data.currency as string) || 'USD';
    const images = data.images as string[];

    // Validate required fields
    if (!title || isNaN(price) || !images || images.length === 0) {
      logger.warn('Missing required fields in Walmart product', {
        raw_id: raw._id.toString(),
        has_title: !!title,
        has_price: !isNaN(price),
        has_images: !!(images && images.length > 0),
      });
      return null;
    }

    return {
      sourceSite: 'walmart',
      sourceUrl: raw.source_url,
      walmartItemId: data.itemId as string,
      title,
      price,
      currency,
      imageUrls: images,
      stockText: data.stock_text as string,
      inStock: !!(data.inStock ?? true), // Default to true if not specified
      rating: data.rating ? parseFloat(data.rating as string) : undefined,
      reviewCount: data.reviewCount as number,
      sellerName: data.seller as string,
      categories: (data.categories as string[]) || [],
    };
  } catch (error: any) {
    logger.error('Error parsing Walmart raw product', {
      raw_id: raw._id.toString(),
      error: error.message,
    });
    return null;
  }
}

/**
 * Clean raw products for a specific trend
 *
 * This function:
 * 1. Queries products_raw for the trend (in batches)
 * 2. Parses each raw product into normalized structure
 * 3. Generates flux_sku for deduplication
 * 4. Upserts into products_clean collection
 */
export async function cleanRawProductsForTrend(
  trendId: string | Types.ObjectId,
  options: CleanOptions = {}
): Promise<CleanResult> {
  const batchSize = options.batchSize || 200;
  const lastProcessedRawId = options.lastProcessedRawId;

  logger.info('Starting product cleaning for trend', {
    trend_id: trendId.toString(),
    batch_size: batchSize,
    last_processed_raw_id: lastProcessedRawId,
  });

  // Build query
  const query: any = { trend_id: trendId };
  if (lastProcessedRawId) {
    query._id = { $gt: new Types.ObjectId(lastProcessedRawId) };
  }

  // Fetch raw products in order
  const rawProducts = await ProductRaw.find(query)
    .sort({ _id: 1 })
    .limit(batchSize)
    .lean();

  logger.info(`Fetched ${rawProducts.length} raw products to clean`, {
    trend_id: trendId.toString(),
  });

  let processedCount = 0;
  let cleanedCount = 0;
  let skippedCount = 0;
  let lastProcessedId: string | undefined;

  for (const raw of rawProducts) {
    processedCount++;
    lastProcessedId = raw._id.toString();

    try {
      // Parse based on source site
      let parsed: ParsedProduct | null = null;

      if (raw.source_site === 'amazon') {
        parsed = parseAmazonRaw(raw as IProductRaw);
      } else if (raw.source_site === 'walmart') {
        parsed = parseWalmartRaw(raw as IProductRaw);
      } else {
        logger.warn('Unknown source site', {
          raw_id: raw._id.toString(),
          source_site: raw.source_site,
        });
        skippedCount++;
        continue;
      }

      // Skip if parsing failed
      if (!parsed) {
        skippedCount++;
        continue;
      }

      // Generate flux_sku
      const fluxSku = generateFluxSku(parsed.sourceSite, {
        asin: parsed.asin,
        walmartItemId: parsed.walmartItemId,
        sourceUrl: parsed.sourceUrl,
      });

      // Upsert into products_clean
      await ProductClean.findOneAndUpdate(
        { flux_sku: fluxSku },
        {
          $set: {
            flux_sku: fluxSku,
            trend_id: trendId,
            source_site: parsed.sourceSite,
            source_url: parsed.sourceUrl,
            asin: parsed.asin,
            walmart_item_id: parsed.walmartItemId,
            title: parsed.title,
            price: parsed.price,
            currency: parsed.currency,
            image_urls: parsed.imageUrls,
            stock_text: parsed.stockText,
            in_stock: parsed.inStock,
            rating: parsed.rating,
            review_count: parsed.reviewCount,
            seller_name: parsed.sellerName,
            categories: parsed.categories || [],
            raw_product_id: raw._id,
            updated_at: new Date(),
          },
          $setOnInsert: {
            created_at: new Date(),
          },
        },
        {
          upsert: true,
          new: true,
        }
      );

      cleanedCount++;

      if (cleanedCount % 50 === 0) {
        logger.info(`Cleaning progress: ${cleanedCount}/${processedCount}`, {
          trend_id: trendId.toString(),
        });
      }
    } catch (error: any) {
      logger.error('Error cleaning product', {
        raw_id: raw._id.toString(),
        error: error.message,
      });
      skippedCount++;
    }
  }

  const hasMore = rawProducts.length === batchSize;

  logger.info('Product cleaning batch complete', {
    trend_id: trendId.toString(),
    processed_count: processedCount,
    cleaned_count: cleanedCount,
    skipped_count: skippedCount,
    has_more: hasMore,
  });

  return {
    trendId: trendId.toString(),
    processedCount,
    cleanedCount,
    skippedCount,
    hasMore,
    lastProcessedRawId: lastProcessedId,
  };
}

/**
 * Job handler for clean_products_for_trend jobs
 *
 * This is called by the job runner when processing cleaning jobs.
 * It handles reading job state and updating progress.
 */
export async function cleanProductsJobHandler(job: any): Promise<CleanResult> {
  const trendId = job.payload.trend_id;

  if (!trendId) {
    throw new Error('trend_id is required in job payload');
  }

  // Read progress from job
  const lastProcessedRawId = job.progress?.last_processed_raw_id;

  logger.info('Executing product cleaning job', {
    job_id: job._id.toString(),
    trend_id: trendId.toString(),
    last_processed_raw_id: lastProcessedRawId,
  });

  // Run cleaning
  const result = await cleanRawProductsForTrend(trendId, {
    lastProcessedRawId,
  });

  return result;
}
