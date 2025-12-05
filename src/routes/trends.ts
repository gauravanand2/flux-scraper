import { Router, Request, Response } from 'express';
import { Trend, ScrapeJob } from '../models';
import { logger } from '../utils/logger';
import { startDiscoveryJobsForTrend } from '../modules/product-discovery';
import { Types } from 'mongoose';

const router = Router();

/**
 * POST /api/scraper/trends/refresh
 * Trigger a refresh_trends job manually
 */
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const { region = 'US' } = req.body;

    // Create a new scrape job for refreshing trends
    const job = new ScrapeJob({
      type: 'refresh_trends',
      state: 'pending',
      payload: {
        region,
      },
      progress: {},
      attempts: 0,
      max_attempts: 5,
      scheduled_at: new Date(),
    });

    await job.save();

    logger.info(`Created refresh_trends job: ${job._id}`, {
      job_id: job._id.toString(),
      region,
    });

    res.status(201).json({
      job_id: job._id.toString(),
      type: job.type,
      state: job.state,
    });
  } catch (error) {
    logger.error('Error creating refresh_trends job:', error);
    res.status(500).json({
      error: {
        code: 'JOB_CREATION_FAILED',
        message: 'Failed to create refresh_trends job',
        details: {},
      },
    });
  }
});

/**
 * GET /api/scraper/trends
 * List trends with filters
 */
router.get('/', async (req: Request, res: Response) => {
  try {
    const {
      status,
      region,
      limit = '20',
      offset = '0',
    } = req.query;

    const query: any = {};
    if (status) query.status = status;
    if (region) query.region = region;

    const limitNum = parseInt(limit as string, 10);
    const offsetNum = parseInt(offset as string, 10);

    const [items, total] = await Promise.all([
      Trend.find(query)
        .sort({ last_seen_at: -1 })
        .limit(limitNum)
        .skip(offsetNum)
        .lean(),
      Trend.countDocuments(query),
    ]);

    const formattedItems = items.map((trend) => ({
      id: trend._id.toString(),
      name: trend.name,
      region: trend.region,
      status: trend.status,
      metrics: trend.metrics,
      first_seen_at: trend.first_seen_at,
      last_seen_at: trend.last_seen_at,
    }));

    res.status(200).json({
      items: formattedItems,
      total,
    });
  } catch (error) {
    logger.error('Error fetching trends:', error);
    res.status(500).json({
      error: {
        code: 'FETCH_TRENDS_FAILED',
        message: 'Failed to fetch trends',
        details: {},
      },
    });
  }
});

/**
 * POST /api/scraper/trends/:id/approve
 * Mark a trend as approved
 */
router.post('/:id/approve', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: {
          code: 'INVALID_TREND_ID',
          message: 'Invalid trend ID format',
          details: {},
        },
      });
    }

    const trend = await Trend.findByIdAndUpdate(
      id,
      { status: 'approved' },
      { new: true }
    );

    if (!trend) {
      return res.status(404).json({
        error: {
          code: 'TREND_NOT_FOUND',
          message: `Trend with id ${id} not found`,
          details: {},
        },
      });
    }

    logger.info(`Trend approved: ${id}`, {
      trend_id: id,
      trend_name: trend.name,
    });

    res.status(200).json({
      id: trend._id.toString(),
      status: trend.status,
    });
  } catch (error) {
    logger.error('Error approving trend:', error);
    res.status(500).json({
      error: {
        code: 'APPROVE_TREND_FAILED',
        message: 'Failed to approve trend',
        details: {},
      },
    });
  }
});

/**
 * POST /api/scraper/trends/:id/ignore
 * Mark a trend as ignored
 */
router.post('/:id/ignore', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: {
          code: 'INVALID_TREND_ID',
          message: 'Invalid trend ID format',
          details: {},
        },
      });
    }

    const trend = await Trend.findByIdAndUpdate(
      id,
      { status: 'ignored' },
      { new: true }
    );

    if (!trend) {
      return res.status(404).json({
        error: {
          code: 'TREND_NOT_FOUND',
          message: `Trend with id ${id} not found`,
          details: {},
        },
      });
    }

    logger.info(`Trend ignored: ${id}`, {
      trend_id: id,
      trend_name: trend.name,
    });

    res.status(200).json({
      id: trend._id.toString(),
      status: trend.status,
    });
  } catch (error) {
    logger.error('Error ignoring trend:', error);
    res.status(500).json({
      error: {
        code: 'IGNORE_TREND_FAILED',
        message: 'Failed to ignore trend',
        details: {},
      },
    });
  }
});

/**
 * POST /api/scraper/trends/:id/discovery-jobs
 * Create product discovery jobs for a trend
 */
router.post('/:id/discovery-jobs', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    const { source_site } = req.body;

    if (!Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        error: {
          code: 'INVALID_TREND_ID',
          message: 'Invalid trend ID format',
          details: {},
        },
      });
    }

    // Verify trend exists
    const trend = await Trend.findById(id);
    if (!trend) {
      return res.status(404).json({
        error: {
          code: 'TREND_NOT_FOUND',
          message: `Trend with id ${id} not found`,
          details: {},
        },
      });
    }

    let createdJobIds: string[];

    if (source_site) {
      // Create job for specific source site
      if (source_site !== 'amazon' && source_site !== 'walmart') {
        return res.status(400).json({
          error: {
            code: 'INVALID_SOURCE_SITE',
            message: 'source_site must be "amazon" or "walmart"',
            details: {},
          },
        });
      }

      const job = new ScrapeJob({
        type: 'discover_products_for_category',
        state: 'pending',
        payload: {
          trend_id: id,
          source_site,
        },
        progress: {},
        attempts: 0,
        max_attempts: 5,
        scheduled_at: new Date(),
      });

      await job.save();
      createdJobIds = [job._id.toString()];

      logger.info(`Created discovery job for ${source_site}`, {
        job_id: job._id.toString(),
        trend_id: id,
        source_site,
      });
    } else {
      // Create jobs for both Amazon and Walmart
      createdJobIds = await startDiscoveryJobsForTrend(id);
    }

    res.status(201).json({
      trend_id: id,
      trend_name: trend.name,
      created_job_ids: createdJobIds,
      source_sites: source_site ? [source_site] : ['amazon', 'walmart'],
    });
  } catch (error) {
    logger.error('Error creating discovery jobs:', error);
    res.status(500).json({
      error: {
        code: 'DISCOVERY_JOBS_CREATION_FAILED',
        message: 'Failed to create discovery jobs',
        details: {},
      },
    });
  }
});

export default router;
