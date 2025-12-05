import { Router, Request, Response } from 'express';
import { ScrapeJob } from '../models';
import { logger } from '../utils/logger';

const router = Router();

/**
 * GET /api/scraper/jobs
 * List jobs with optional filters
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const {
      type,
      state,
      limit = '20',
      offset = '0',
    } = req.query;

    const query: any = {};
    if (type) query.type = type;
    if (state) query.state = state;

    const limitNum = parseInt(limit as string, 10);
    const offsetNum = parseInt(offset as string, 10);

    const [items, total] = await Promise.all([
      ScrapeJob.find(query)
        .sort({ scheduled_at: -1 })
        .limit(limitNum)
        .skip(offsetNum)
        .lean(),
      ScrapeJob.countDocuments(query),
    ]);

    const formattedItems = items.map((job) => ({
      id: job._id.toString(),
      type: job.type,
      state: job.state,
      payload: job.payload,
      progress: job.progress,
      attempts: job.attempts,
      last_error: job.last_error,
      scheduled_at: job.scheduled_at,
      started_at: job.started_at,
      finished_at: job.finished_at,
    }));

    res.status(200).json({
      items: formattedItems,
      total,
    });
  } catch (error) {
    logger.error('Error fetching jobs:', error);
    res.status(500).json({
      error: {
        code: 'FETCH_JOBS_FAILED',
        message: 'Failed to fetch jobs',
        details: {},
      },
    });
  }
});

/**
 * POST /api/scraper/jobs/rebuild-pipeline
 * For a given trend, enqueue the full pipeline
 */
router.post('/rebuild-pipeline', async (req: Request, res: Response) => {
  try {
    const { trend_id } = req.body;

    if (!trend_id) {
      return res.status(400).json({
        error: {
          code: 'MISSING_TREND_ID',
          message: 'trend_id is required',
          details: {},
        },
      });
    }

    const now = new Date();
    const createdJobs = [];

    // 1. Discovery jobs (Amazon & Walmart)
    for (const source_site of ['amazon', 'walmart']) {
      const discoveryJob = new ScrapeJob({
        type: 'discover_products_for_category',
        state: 'pending',
        payload: { trend_id, source_site },
        progress: {},
        attempts: 0,
        max_attempts: 5,
        scheduled_at: now,
      });
      await discoveryJob.save();
      createdJobs.push({
        job_id: discoveryJob._id.toString(),
        type: discoveryJob.type,
      });
    }

    // 2. Cleaning job
    const cleaningJob = new ScrapeJob({
      type: 'clean_products_for_trend',
      state: 'pending',
      payload: { trend_id },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(now.getTime() + 5000), // 5 seconds later
    });
    await cleaningJob.save();
    createdJobs.push({
      job_id: cleaningJob._id.toString(),
      type: cleaningJob.type,
    });

    // 3. Supplier check job
    const supplierJob = new ScrapeJob({
      type: 'supplier_check_for_category',
      state: 'pending',
      payload: { trend_id },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(now.getTime() + 10000), // 10 seconds later
    });
    await supplierJob.save();
    createdJobs.push({
      job_id: supplierJob._id.toString(),
      type: supplierJob.type,
    });

    // 4. Ranking job
    const rankingJob = new ScrapeJob({
      type: 'recalculate_rankings_for_trend',
      state: 'pending',
      payload: { trend_id },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(now.getTime() + 15000), // 15 seconds later
    });
    await rankingJob.save();
    createdJobs.push({
      job_id: rankingJob._id.toString(),
      type: rankingJob.type,
    });

    logger.info(`Created pipeline jobs for trend: ${trend_id}`, {
      trend_id,
      jobs_count: createdJobs.length,
    });

    res.status(201).json({
      trend_id,
      created_jobs: createdJobs,
    });
  } catch (error) {
    logger.error('Error creating pipeline jobs:', error);
    res.status(500).json({
      error: {
        code: 'PIPELINE_CREATION_FAILED',
        message: 'Failed to create pipeline jobs',
        details: {},
      },
    });
  }
});

export default router;
