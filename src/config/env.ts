import dotenv from 'dotenv';

dotenv.config();

export const env = {
  // MongoDB
  MONGODB_URI: process.env.MONGODB_URI || 'mongodb://localhost:27017/flux-scraper',
  MONGODB_DB_NAME: process.env.MONGODB_DB_NAME || 'flux-scraper',

  // Server
  PORT: parseInt(process.env.PORT || '3000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',

  // TikTok Scraper
  TIKTOK_SCRAPER_HEADLESS: process.env.TIKTOK_SCRAPER_HEADLESS === 'true',
  TIKTOK_SCRAPER_TIMEOUT: parseInt(process.env.TIKTOK_SCRAPER_TIMEOUT || '30000', 10),
  TIKTOK_CREATIVE_CENTER_URL:
    process.env.TIKTOK_CREATIVE_CENTER_URL ||
    'https://ads.tiktok.com/business/creativecenter/inspiration/popular/',
  TARGET_COUNTRY: process.env.TARGET_COUNTRY || 'US',
  TIME_PERIOD: process.env.TIME_PERIOD || '7d',

  // Job Configuration
  JOB_POLL_INTERVAL_MS: parseInt(process.env.JOB_POLL_INTERVAL_MS || '5000', 10),
  MAX_CONCURRENT_JOBS: parseInt(process.env.MAX_CONCURRENT_JOBS || '3', 10),

  // Logging
  LOG_LEVEL: process.env.LOG_LEVEL || 'info',

  // Scraper Settings
  USER_AGENT:
    process.env.USER_AGENT ||
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  MANUAL_CAPTCHA_WAIT: parseInt(process.env.MANUAL_CAPTCHA_WAIT || '60000', 10),
};
