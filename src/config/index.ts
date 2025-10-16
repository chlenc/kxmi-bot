import dotenv from 'dotenv';

dotenv.config();

export const config = {
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    webAppUrl: process.env.WEB_APP_URL || 'https://your-domain.com',
  },
  database: {
    url: process.env.DATABASE_URL || '',
  },
  server: {
    port: parseInt(process.env.PORT || '3000', 10),
    host: process.env.HOST || '0.0.0.0',
  },
  session: {
    activeDurationMs: 30 * 1000, // 30 seconds
    minUpdateIntervalMs: 2000, // 2 seconds minimum between updates
    maxUpdateIntervalMs: 10000, // 10 seconds max when under load
    cleanupIntervalMs: 15000, // 15 seconds between cleanup runs (more frequent)
  },
  rateLimit: {
    globalMessagesPerSecond: 30, // Telegram limit
    perChatMinIntervalMs: 2000, // 2 seconds min between edits per chat
  },
};
