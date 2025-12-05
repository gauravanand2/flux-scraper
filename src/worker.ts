import { connectDB } from './config/database';
import { env } from './config/env';
import { logger } from './utils/logger';
import { pickNextJob, runJob } from './modules/job-runner';

let isRunning = true;
let activeJobs = 0;

async function startWorker() {
  try {
    // Connect to MongoDB
    await connectDB();
    logger.info('Worker: MongoDB connected successfully');

    logger.info('Worker started', {
      poll_interval_ms: env.JOB_POLL_INTERVAL_MS,
      max_concurrent_jobs: env.MAX_CONCURRENT_JOBS,
    });

    // Main worker loop
    while (isRunning) {
      try {
        // Check if we can take on more jobs
        if (activeJobs < env.MAX_CONCURRENT_JOBS) {
          const job = await pickNextJob();

          if (job) {
            activeJobs++;
            logger.info(`Picked job: ${job._id}`, {
              job_id: job._id.toString(),
              type: job.type,
              active_jobs: activeJobs,
            });

            // Run job asynchronously
            runJob(job)
              .then(() => {
                activeJobs--;
              })
              .catch((error) => {
                logger.error('Error running job:', error);
                activeJobs--;
              });
          } else {
            // No jobs available, wait before checking again
            await sleep(env.JOB_POLL_INTERVAL_MS);
          }
        } else {
          // Max concurrent jobs reached, wait before checking again
          await sleep(env.JOB_POLL_INTERVAL_MS);
        }
      } catch (error) {
        logger.error('Error in worker loop:', error);
        await sleep(5000); // Wait 5 seconds before retrying
      }
    }

    logger.info('Worker stopped');
  } catch (error) {
    logger.error('Failed to start worker:', error);
    process.exit(1);
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Graceful shutdown
process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down worker gracefully');
  isRunning = false;
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down worker gracefully');
  isRunning = false;
});

// Start the worker
startWorker();
