import dotenv from "dotenv";
import { SessionConfig, RateLimitConfig } from "./types";

dotenv.config();

// Validate required environment variables
const requiredEnvVars = ["TELEGRAM_BOT_TOKEN", "WEB_APP_URL", "DATABASE_URL"];
for (const envVar of requiredEnvVars) {
  if (!process.env[envVar]) {
    throw new Error(`Missing required environment variable: ${envVar}`);
  }
}

export const config = {
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN!,
    webAppUrl: process.env.WEB_APP_URL!,
  },
  database: {
    url: process.env.DATABASE_URL!,
  },
  server: {
    port: parseInt(process.env.PORT || "3000", 10),
    host: process.env.HOST || "0.0.0.0",
  },
  session: {
    activeDurationMs: 30 * 1000, // 30 seconds
    minUpdateIntervalMs: 2000, // 2 seconds minimum between updates
    maxUpdateIntervalMs: 10000, // 10 seconds max when under load
    cleanupIntervalMs: 15000, // 15 seconds between cleanup runs
  } as SessionConfig,
  rateLimit: {
    globalMessagesPerSecond: 30, // Telegram limit
    perChatMinIntervalMs: 2000, // 2 seconds min between edits per chat
  } as RateLimitConfig,
};
