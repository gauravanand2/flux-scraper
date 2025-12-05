import dotenv from 'dotenv';

dotenv.config();

export const config = {
  mongodb: {
    uri: process.env.MONGODB_URI || '',
    dbName: process.env.DB_NAME || 'flux',
  },
  tiktok: {
    creativeCenterUrl: process.env.TIKTOK_CREATIVE_CENTER_URL || 'https://ads.tiktok.com/business/creativecenter/inspiration/popular/',
    targetCountry: process.env.TARGET_COUNTRY || 'US',
    timePeriod: process.env.TIME_PERIOD || '7d',
  },
  scraper: {
    headless: process.env.HEADLESS === 'true',
    userAgent: process.env.USER_AGENT || 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    manualCaptchaWait: parseInt(process.env.MANUAL_CAPTCHA_WAIT || '60000'),
  },
};
