import { ScrapeJob, Trend, ProductRaw } from '../models';
import { IScrapeJob, SourceSite } from '../types';
import { DiscoveryResult } from '../types/discovery';
import { logger } from '../utils/logger';
import { AmazonConnector } from '../connectors/amazon';
import { WalmartConnector } from '../connectors/walmart';
import { Types } from 'mongoose';

// Initialize connectors
const amazonConnector = new AmazonConnector();
const walmartConnector = new WalmartConnector();

/**
 * Create discovery jobs for both Amazon and Walmart for a given trend
 */
export async function startDiscoveryJobsForTrend(
  trendId: string | Types.ObjectId
): Promise<string[]> {
  const trend = await Trend.findById(trendId);

  if (!trend) {
    throw new Error(`Trend with id ${trendId} not found`);
  }

  logger.info(`Creating discovery jobs for trend: ${trend.name}`, {
    trend_id: trendId.toString(),
    trend_name: trend.name,
  });

  const now = new Date();
  const createdJobIds: string[] = [];

  // Create Amazon discovery job
  const amazonJob = new ScrapeJob({
    type: 'discover_products_for_category',
    state: 'pending',
    payload: {
      trend_id: trendId,
      source_site: 'amazon',
    },
    progress: {},
    attempts: 0,
    max_attempts: 5,
    scheduled_at: now,
  });
  await amazonJob.save();
  createdJobIds.push(amazonJob._id.toString());

  logger.info(`Created Amazon discovery job: ${amazonJob._id}`, {
    job_id: amazonJob._id.toString(),
    trend_id: trendId.toString(),
  });

  // Create Walmart discovery job
  const walmartJob = new ScrapeJob({
    type: 'discover_products_for_category',
    state: 'pending',
    payload: {
      trend_id: trendId,
      source_site: 'walmart',
    },
    progress: {},
    attempts: 0,
    max_attempts: 5,
    scheduled_at: new Date(now.getTime() + 2000), // 2 seconds later
  });
  await walmartJob.save();
  createdJobIds.push(walmartJob._id.toString());

  logger.info(`Created Walmart discovery job: ${walmartJob._id}`, {
    job_id: walmartJob._id.toString(),
    trend_id: trendId.toString(),
  });

  return createdJobIds;
}

/**
 * Run product discovery for a specific job
 */
export async function runProductDiscovery(job: IScrapeJob): Promise<DiscoveryResult> {
  const { trend_id, source_site, page_cursor } = job.payload;

  if (!trend_id) {
    throw new Error('trend_id is required in job payload');
  }

  if (!source_site || (source_site !== 'amazon' && source_site !== 'walmart')) {
    throw new Error('source_site must be "amazon" or "walmart"');
  }

  logger.info(`Running product discovery`, {
    job_id: job._id.toString(),
    trend_id: trend_id.toString(),
    source_site,
    page_cursor,
  });

  // Fetch the trend
  const trend = await Trend.findById(trend_id);
  if (!trend) {
    throw new Error(`Trend with id ${trend_id} not found`);
  }

  logger.info(`Discovering products for trend: ${trend.name}`, {
    trend_name: trend.name,
    region: trend.region,
    source_site,
  });

  // Call the appropriate connector
  let result;
  if (source_site === 'amazon') {
    result = await amazonConnector.discoverProducts(trend.name, page_cursor);
  } else {
    result = await walmartConnector.discoverProducts(trend.name, page_cursor);
  }

  const { products, nextCursor } = result;

  logger.info(`Connector returned ${products.length} products`, {
    job_id: job._id.toString(),
    source_site,
    has_more: !!nextCursor,
  });

  // Insert products into products_raw collection
  let insertedCount = 0;
  const scrapedAt = new Date();

  for (const product of products) {
    try {
      await ProductRaw.create({
        trend_id: trend._id,
        source_site: source_site as SourceSite,
        source_url: product.sourceUrl,
        scraped_at: scrapedAt,
        raw_data: {
          ...product.rawData,
          asin: product.asin,
          itemId: product.itemId,
        },
        parse_status: 'success',
        parse_error: null,
        discovery_job_id: job._id,
      });

      insertedCount++;
    } catch (error: any) {
      logger.error(`Failed to insert product into products_raw`, {
        error: error.message,
        source_url: product.sourceUrl,
      });
    }
  }

  logger.info(`Inserted ${insertedCount} products into products_raw`, {
    job_id: job._id.toString(),
    trend_id: trend_id.toString(),
    source_site,
  });

  // Update job progress
  const currentProcessedCount = (job.progress.processed_count as number) || 0;
  const currentPage = page_cursor ? parseInt(page_cursor, 10) : 1;

  await ScrapeJob.findByIdAndUpdate(job._id, {
    'progress.processed_count': currentProcessedCount + insertedCount,
    'progress.last_page': currentPage,
  });

  return {
    discoveredCount: insertedCount,
    hasMore: !!nextCursor,
    nextCursor,
  };
}
