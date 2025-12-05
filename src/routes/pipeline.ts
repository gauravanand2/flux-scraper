import { Router, Request, Response } from 'express';
import { ScrapeJob, Trend } from '../models';
import { logger } from '../utils/logger';
import { Types } from 'mongoose';

const router = Router();

/**
 * POST /api/scraper/pipeline/start
 * Start a new pipeline from the beginning
 *
 * Sequence:
 * 1. refresh_trends (fetch TikTok trends)
 * 2. discover_products_for_category (Amazon + Walmart for each trend)
 * 3. clean_products_for_trend
 * 4. supplier_check_for_category
 * 5. recalculate_rankings_for_trend
 */
router.post('/start', async (req: Request, res: Response) => {
  try {
    const { region = 'US' } = req.body;

    logger.info('Starting full pipeline from scratch', { region });

    // Create the initial trend refresh job
    const trendJob = new ScrapeJob({
      type: 'refresh_trends',
      state: 'pending',
      payload: {
        region,
        pipeline_mode: true, // Flag to trigger next step
      },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(),
    });

    await trendJob.save();

    logger.info(`Created pipeline starting job: ${trendJob._id}`, {
      job_id: trendJob._id.toString(),
      type: 'refresh_trends',
    });

    res.status(201).json({
      message: 'Pipeline started',
      initial_job_id: trendJob._id.toString(),
      sequence: [
        'refresh_trends',
        'discover_products_for_category (per trend)',
        'clean_products_for_trend (per trend)',
        'supplier_check_for_category (per trend)',
        'recalculate_rankings_for_trend (per trend)',
      ],
    });
  } catch (error) {
    logger.error('Error starting pipeline:', error);
    res.status(500).json({
      error: {
        code: 'PIPELINE_START_FAILED',
        message: 'Failed to start pipeline',
        details: {},
      },
    });
  }
});

/**
 * POST /api/scraper/pipeline/continue
 * Continue pipeline from a specific job
 *
 * Use cases:
 * - After trends are fetched, start product discovery
 * - After products discovered, start cleaning
 * - After cleaning, start supplier check
 * - After supplier check, start ranking
 */
router.post('/continue', async (req: Request, res: Response) => {
  try {
    const { from_job_id, step } = req.body;

    if (!from_job_id) {
      return res.status(400).json({
        error: {
          code: 'MISSING_JOB_ID',
          message: 'from_job_id is required',
          details: {},
        },
      });
    }

    if (!Types.ObjectId.isValid(from_job_id)) {
      return res.status(400).json({
        error: {
          code: 'INVALID_JOB_ID',
          message: 'Invalid job ID format',
          details: {},
        },
      });
    }

    const previousJob = await ScrapeJob.findById(from_job_id);

    if (!previousJob) {
      return res.status(404).json({
        error: {
          code: 'JOB_NOT_FOUND',
          message: `Job with id ${from_job_id} not found`,
          details: {},
        },
      });
    }

    logger.info(`Continuing pipeline from job: ${from_job_id}`, {
      from_job_id,
      previous_type: previousJob.type,
      requested_step: step,
    });

    let createdJobs: any[] = [];

    // Determine next step based on previous job type or explicit step
    const nextStep = step || getNextStep(previousJob.type);

    switch (nextStep) {
      case 'discover_products':
        createdJobs = await createDiscoveryJobsForAllApprovedTrends();
        break;

      case 'clean_products':
        createdJobs = await createCleaningJobsForAllTrends();
        break;

      case 'supplier_check':
        createdJobs = await createSupplierCheckJobsForAllTrends();
        break;

      case 'recalculate_rankings':
        createdJobs = await createRankingJobsForAllTrends();
        break;

      default:
        return res.status(400).json({
          error: {
            code: 'UNKNOWN_STEP',
            message: `Unknown pipeline step: ${nextStep}`,
            details: {},
          },
        });
    }

    res.status(201).json({
      message: `Pipeline continued to ${nextStep}`,
      previous_job_id: from_job_id,
      created_jobs: createdJobs.map((j) => ({
        job_id: j._id.toString(),
        type: j.type,
        trend_id: j.payload.trend_id?.toString(),
      })),
      next_step: getNextStep(nextStep),
    });
  } catch (error) {
    logger.error('Error continuing pipeline:', error);
    res.status(500).json({
      error: {
        code: 'PIPELINE_CONTINUE_FAILED',
        message: 'Failed to continue pipeline',
        details: {},
      },
    });
  }
});

/**
 * POST /api/scraper/pipeline/discovery
 * Start product discovery for approved trends
 * (Can be called independently if you already have trends)
 */
router.post('/discovery', async (req: Request, res: Response) => {
  try {
    const { trend_id } = req.body;

    let createdJobs: any[];

    if (trend_id) {
      // Discovery for specific trend
      if (!Types.ObjectId.isValid(trend_id)) {
        return res.status(400).json({
          error: {
            code: 'INVALID_TREND_ID',
            message: 'Invalid trend ID format',
            details: {},
          },
        });
      }

      const trend = await Trend.findById(trend_id);
      if (!trend) {
        return res.status(404).json({
          error: {
            code: 'TREND_NOT_FOUND',
            message: `Trend with id ${trend_id} not found`,
            details: {},
          },
        });
      }

      createdJobs = await createDiscoveryJobsForTrend(trend._id);
    } else {
      // Discovery for all approved trends
      createdJobs = await createDiscoveryJobsForAllApprovedTrends();
    }

    res.status(201).json({
      message: 'Product discovery jobs created',
      created_jobs: createdJobs.map((j) => ({
        job_id: j._id.toString(),
        type: j.type,
        trend_id: j.payload.trend_id?.toString(),
        source_site: j.payload.source_site,
      })),
    });
  } catch (error) {
    logger.error('Error creating discovery jobs:', error);
    res.status(500).json({
      error: {
        code: 'DISCOVERY_CREATION_FAILED',
        message: 'Failed to create discovery jobs',
        details: {},
      },
    });
  }
});

/**
 * POST /api/scraper/pipeline/clean
 * Start product cleaning for trends with raw products
 */
router.post('/clean', async (req: Request, res: Response) => {
  try {
    const { trend_id } = req.body;

    let createdJobs: any[];

    if (trend_id) {
      // Cleaning for specific trend
      if (!Types.ObjectId.isValid(trend_id)) {
        return res.status(400).json({
          error: {
            code: 'INVALID_TREND_ID',
            message: 'Invalid trend ID format',
            details: {},
          },
        });
      }

      const trend = await Trend.findById(trend_id);
      if (!trend) {
        return res.status(404).json({
          error: {
            code: 'TREND_NOT_FOUND',
            message: `Trend with id ${trend_id} not found`,
            details: {},
          },
        });
      }

      const job = new ScrapeJob({
        type: 'clean_products_for_trend',
        state: 'pending',
        payload: {
          trend_id,
          pipeline_mode: true,
        },
        progress: {},
        attempts: 0,
        max_attempts: 5,
        scheduled_at: new Date(),
      });

      await job.save();
      createdJobs = [job];
    } else {
      // Cleaning for all trends with raw products
      createdJobs = await createCleaningJobsForAllTrends();
    }

    res.status(201).json({
      message: 'Product cleaning jobs created',
      created_jobs: createdJobs.map((j) => ({
        job_id: j._id.toString(),
        type: j.type,
        trend_id: j.payload.trend_id?.toString(),
      })),
    });
  } catch (error) {
    logger.error('Error creating cleaning jobs:', error);
    res.status(500).json({
      error: {
        code: 'CLEANING_CREATION_FAILED',
        message: 'Failed to create cleaning jobs',
        details: {},
      },
    });
  }
});

// ==================== Helper Functions ====================

function getNextStep(currentStep: string): string | null {
  const sequence: Record<string, string> = {
    refresh_trends: 'discover_products',
    discover_products_for_category: 'clean_products',
    clean_products_for_trend: 'supplier_check',
    supplier_check_for_category: 'recalculate_rankings',
    recalculate_rankings_for_trend: null as any,
  };

  return sequence[currentStep] || null;
}

async function createDiscoveryJobsForTrend(trendId: Types.ObjectId): Promise<any[]> {
  const now = new Date();
  const jobs = [];

  // Amazon job
  const amazonJob = new ScrapeJob({
    type: 'discover_products_for_category',
    state: 'pending',
    payload: {
      trend_id: trendId,
      source_site: 'amazon',
      pipeline_mode: true,
    },
    progress: {},
    attempts: 0,
    max_attempts: 5,
    scheduled_at: now,
  });
  await amazonJob.save();
  jobs.push(amazonJob);

  // Walmart job
  const walmartJob = new ScrapeJob({
    type: 'discover_products_for_category',
    state: 'pending',
    payload: {
      trend_id: trendId,
      source_site: 'walmart',
      pipeline_mode: true,
    },
    progress: {},
    attempts: 0,
    max_attempts: 5,
    scheduled_at: new Date(now.getTime() + 2000),
  });
  await walmartJob.save();
  jobs.push(walmartJob);

  return jobs;
}

async function createDiscoveryJobsForAllApprovedTrends(): Promise<any[]> {
  const approvedTrends = await Trend.find({ status: 'approved' });

  logger.info(`Creating discovery jobs for ${approvedTrends.length} approved trends`);

  const allJobs = [];

  for (const trend of approvedTrends) {
    const jobs = await createDiscoveryJobsForTrend(trend._id);
    allJobs.push(...jobs);
  }

  return allJobs;
}

async function createCleaningJobsForAllTrends(): Promise<any[]> {
  // Get all trends that have products_raw
  const trendsWithProducts = await Trend.aggregate([
    {
      $lookup: {
        from: 'productraws',
        localField: '_id',
        foreignField: 'trend_id',
        as: 'products',
      },
    },
    {
      $match: {
        'products.0': { $exists: true },
      },
    },
  ]);

  logger.info(`Creating cleaning jobs for ${trendsWithProducts.length} trends`);

  const jobs = [];

  for (const trend of trendsWithProducts) {
    const job = new ScrapeJob({
      type: 'clean_products_for_trend',
      state: 'pending',
      payload: {
        trend_id: trend._id,
        pipeline_mode: true,
      },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(),
    });
    await job.save();
    jobs.push(job);
  }

  return jobs;
}

async function createSupplierCheckJobsForAllTrends(): Promise<any[]> {
  // Get all trends that have products_clean
  const trendsWithCleanProducts = await Trend.aggregate([
    {
      $lookup: {
        from: 'productcleans',
        localField: '_id',
        foreignField: 'trend_id',
        as: 'clean_products',
      },
    },
    {
      $match: {
        'clean_products.0': { $exists: true },
      },
    },
  ]);

  logger.info(`Creating supplier check jobs for ${trendsWithCleanProducts.length} trends`);

  const jobs = [];

  for (const trend of trendsWithCleanProducts) {
    const job = new ScrapeJob({
      type: 'supplier_check_for_category',
      state: 'pending',
      payload: {
        trend_id: trend._id,
        pipeline_mode: true,
      },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(),
    });
    await job.save();
    jobs.push(job);
  }

  return jobs;
}

async function createRankingJobsForAllTrends(): Promise<any[]> {
  // Get all trends that have supplier mappings
  const trendsWithMappings = await Trend.aggregate([
    {
      $lookup: {
        from: 'suppliermappings',
        localField: '_id',
        foreignField: 'trend_id',
        as: 'mappings',
      },
    },
    {
      $match: {
        'mappings.0': { $exists: true },
      },
    },
  ]);

  logger.info(`Creating ranking jobs for ${trendsWithMappings.length} trends`);

  const jobs = [];

  for (const trend of trendsWithMappings) {
    const job = new ScrapeJob({
      type: 'recalculate_rankings_for_trend',
      state: 'pending',
      payload: {
        trend_id: trend._id,
        pipeline_mode: true,
      },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(),
    });
    await job.save();
    jobs.push(job);
  }

  return jobs;
}

export default router;
