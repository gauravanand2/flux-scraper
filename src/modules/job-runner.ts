import { ScrapeJob } from '../models';
import { IScrapeJob, JobState } from '../types';
import { logger } from '../utils/logger';
import { fetchTiktokTrends } from './trend-intake';
import { runProductDiscovery } from './product-discovery';
import { cleanProductsJobHandler } from './product-cleaner';
import { Types } from 'mongoose';

export interface JobResult {
  success: boolean;
  message?: string;
  data?: any;
}

/**
 * Pick the next runnable job from the database
 */
export async function pickNextJob(): Promise<IScrapeJob | null> {
  const now = new Date();

  // Find a pending job that's scheduled to run
  const job = await ScrapeJob.findOneAndUpdate(
    {
      state: 'pending',
      scheduled_at: { $lte: now },
    },
    {
      state: 'running',
      started_at: now,
    },
    {
      new: true,
      sort: { scheduled_at: 1 }, // Oldest first
    }
  );

  return job;
}

/**
 * Run a job based on its type
 */
export async function runJob(job: IScrapeJob): Promise<JobResult> {
  logger.info(`Running job: ${job._id}`, {
    job_id: job._id.toString(),
    type: job.type,
    payload: job.payload,
  });

  try {
    let result: JobResult;

    switch (job.type) {
      case 'refresh_trends':
        result = await handleRefreshTrends(job);
        break;

      case 'discover_products_for_category':
        result = await handleDiscoverProducts(job);
        break;

      case 'clean_products_for_trend':
        result = await handleCleanProducts(job);
        break;

      case 'supplier_check_for_category':
        result = await handleSupplierCheck(job);
        break;

      case 'recalculate_rankings_for_trend':
        result = await handleRecalculateRankings(job);
        break;

      default:
        result = {
          success: false,
          message: `Unknown job type: ${job.type}`,
        };
    }

    // Update job based on result
    if (result.success) {
      await ScrapeJob.findByIdAndUpdate(job._id, {
        state: 'completed',
        finished_at: new Date(),
        last_error: null,
      });
      logger.info(`Job completed: ${job._id}`, { job_id: job._id.toString() });
    } else {
      await handleJobFailure(job, result.message || 'Job failed');
    }

    return result;
  } catch (error: any) {
    logger.error(`Job failed with exception: ${job._id}`, {
      job_id: job._id.toString(),
      error: error.message,
    });

    await handleJobFailure(job, error.message);

    return {
      success: false,
      message: error.message,
    };
  }
}

/**
 * Handle job failure and retry logic
 */
async function handleJobFailure(job: IScrapeJob, errorMessage: string): Promise<void> {
  const newAttempts = job.attempts + 1;
  const newState: JobState = newAttempts >= job.max_attempts ? 'failed' : 'pending';

  const update: any = {
    attempts: newAttempts,
    last_error: errorMessage,
    state: newState,
  };

  if (newState === 'failed') {
    update.finished_at = new Date();
  } else {
    // Exponential backoff: 2^attempts minutes
    const delayMinutes = Math.pow(2, newAttempts);
    update.scheduled_at = new Date(Date.now() + delayMinutes * 60 * 1000);
  }

  await ScrapeJob.findByIdAndUpdate(job._id, update);

  logger.warn(`Job failed, attempt ${newAttempts}/${job.max_attempts}`, {
    job_id: job._id.toString(),
    new_state: newState,
    error: errorMessage,
  });
}

// ==================== Job Handlers ====================

/**
 * Handle refresh_trends job
 */
async function handleRefreshTrends(job: IScrapeJob): Promise<JobResult> {
  const region = job.payload.region || 'US';
  const page_cursor = job.payload.page_cursor;

  const result = await fetchTiktokTrends(region, page_cursor);

  return {
    success: true,
    message: `Fetched ${result.new_trends} new and ${result.updated_trends} updated trends`,
    data: result,
  };
}

/**
 * Handle discover_products_for_category job
 */
async function handleDiscoverProducts(job: IScrapeJob): Promise<JobResult> {
  try {
    const result = await runProductDiscovery(job);

    // If there are more pages to fetch, update the job to continue
    if (result.hasMore && result.nextCursor) {
      await ScrapeJob.findByIdAndUpdate(job._id, {
        'payload.page_cursor': result.nextCursor,
        state: 'pending', // Re-queue for next page
        scheduled_at: new Date(), // Schedule immediately
      });

      logger.info(`Product discovery has more pages, re-queuing job`, {
        job_id: job._id.toString(),
        next_cursor: result.nextCursor,
        discovered_count: result.discoveredCount,
      });

      // Return success but don't mark as completed yet
      // The job will be picked up again for the next page
      return {
        success: true,
        message: `Discovered ${result.discoveredCount} products, more pages available`,
        data: result,
      };
    }

    // No more pages, job is complete
    return {
      success: true,
      message: `Discovered ${result.discoveredCount} products, all pages complete`,
      data: result,
    };
  } catch (error: any) {
    logger.error('Product discovery failed', {
      job_id: job._id.toString(),
      error: error.message,
    });

    throw error;
  }
}

/**
 * Handle clean_products_for_trend job
 */
async function handleCleanProducts(job: IScrapeJob): Promise<JobResult> {
  try {
    const result = await cleanProductsJobHandler(job);

    // If there are more products to clean, update the job to continue
    if (result.hasMore && result.lastProcessedRawId) {
      await ScrapeJob.findByIdAndUpdate(job._id, {
        'progress.last_processed_raw_id': result.lastProcessedRawId,
        'progress.processed_count': result.processedCount,
        'progress.cleaned_count': result.cleanedCount,
        'progress.skipped_count': result.skippedCount,
        state: 'pending', // Re-queue for next batch
        scheduled_at: new Date(), // Schedule immediately
      });

      logger.info(`Product cleaning has more batches, re-queuing job`, {
        job_id: job._id.toString(),
        last_processed_raw_id: result.lastProcessedRawId,
        cleaned_count: result.cleanedCount,
      });

      // Return success but don't mark as completed yet
      return {
        success: true,
        message: `Cleaned ${result.cleanedCount} products, more batches available`,
        data: result,
      };
    }

    // No more products, job is complete
    return {
      success: true,
      message: `Cleaned ${result.cleanedCount} products, all batches complete`,
      data: result,
    };
  } catch (error: any) {
    logger.error('Product cleaning failed', {
      job_id: job._id.toString(),
      error: error.message,
    });

    throw error;
  }
}

/**
 * Handle supplier_check_for_category job
 * TODO: Implement supplier check logic
 */
async function handleSupplierCheck(job: IScrapeJob): Promise<JobResult> {
  logger.info('Supplier check job - not yet implemented', {
    job_id: job._id.toString(),
  });

  // Placeholder
  return {
    success: true,
    message: 'Supplier check not yet implemented',
  };
}

/**
 * Handle recalculate_rankings_for_trend job
 * TODO: Implement ranking calculation logic
 */
async function handleRecalculateRankings(job: IScrapeJob): Promise<JobResult> {
  logger.info('Recalculate rankings job - not yet implemented', {
    job_id: job._id.toString(),
  });

  // Placeholder
  return {
    success: true,
    message: 'Ranking calculation not yet implemented',
  };
}
