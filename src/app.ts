import express, { Express, Request, Response, NextFunction } from 'express';
import { logger } from './utils/logger';

export function createApp(): Express {
  const app = express();

  // Middleware
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Request logging
  app.use((req: Request, res: Response, next: NextFunction) => {
    logger.info(`${req.method} ${req.path}`, {
      method: req.method,
      path: req.path,
      query: req.query,
    });
    next();
  });

  // Health check
  app.get('/api/scraper/health', (req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'flux-scraper',
      time: new Date().toISOString(),
    });
  });

  // Import routes
  const trendsRouter = require('./routes/trends').default;
  const jobsRouter = require('./routes/jobs').default;
  const pipelineRouter = require('./routes/pipeline').default;
  app.use('/api/scraper/trends', trendsRouter);
  app.use('/api/scraper/jobs', jobsRouter);
  app.use('/api/scraper/pipeline', pipelineRouter);

  // 404 handler
  app.use((req: Request, res: Response) => {
    res.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: `Route ${req.method} ${req.path} not found`,
        details: {},
      },
    });
  });

  // Error handler
  app.use((err: Error, req: Request, res: Response, next: NextFunction) => {
    logger.error('Unhandled error:', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_SERVER_ERROR',
        message: 'An unexpected error occurred',
        details: process.env.NODE_ENV === 'development' ? { message: err.message } : {},
      },
    });
  });

  return app;
}
