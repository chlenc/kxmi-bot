import { config } from '../config';

/**
 * Token Bucket Rate Limiter for global Telegram API limits
 */
export class TokenBucketRateLimiter {
  private tokens: number;
  private readonly maxTokens: number;
  private readonly refillRate: number; // tokens per second
  private lastRefill: number;

  constructor(maxTokens: number, refillRate: number) {
    this.tokens = maxTokens;
    this.maxTokens = maxTokens;
    this.refillRate = refillRate;
    this.lastRefill = Date.now();
  }

  /**
   * Refill tokens based on elapsed time
   */
  private refill() {
    const now = Date.now();
    const elapsed = (now - this.lastRefill) / 1000; // seconds
    const newTokens = elapsed * this.refillRate;

    this.tokens = Math.min(this.maxTokens, this.tokens + newTokens);
    this.lastRefill = now;
  }

  /**
   * Try to consume a token. Returns true if successful.
   */
  tryConsume(): boolean {
    this.refill();

    if (this.tokens >= 1) {
      this.tokens -= 1;
      return true;
    }

    return false;
  }

  /**
   * Get current number of available tokens
   */
  getAvailableTokens(): number {
    this.refill();
    return this.tokens;
  }
}

/**
 * Per-chat throttler to avoid spamming individual chats
 */
export class PerChatThrottler {
  private lastUpdate: Map<bigint, number> = new Map();
  private minInterval: number;

  constructor(minIntervalMs: number) {
    this.minInterval = minIntervalMs;
  }

  /**
   * Check if we can update this chat now
   */
  canUpdate(chatId: bigint): boolean {
    const lastTime = this.lastUpdate.get(chatId);
    if (!lastTime) return true;

    const elapsed = Date.now() - lastTime;
    return elapsed >= this.minInterval;
  }

  /**
   * Mark chat as updated now
   */
  markUpdated(chatId: bigint) {
    this.lastUpdate.set(chatId, Date.now());
  }

  /**
   * Adjust min interval based on active user count (graceful degradation)
   */
  adjustInterval(activeUserCount: number) {
    const baseInterval = config.rateLimit.perChatMinIntervalMs;
    const maxInterval = config.session.maxUpdateIntervalMs;

    if (activeUserCount < 1000) {
      this.minInterval = baseInterval;
    } else if (activeUserCount < 3000) {
      this.minInterval = baseInterval * 1.5;
    } else if (activeUserCount < 5000) {
      this.minInterval = baseInterval * 2;
    } else {
      this.minInterval = maxInterval;
    }
  }

  /**
   * Get current interval setting
   */
  getCurrentInterval(): number {
    return this.minInterval;
  }

  /**
   * Clean up old entries to prevent memory leak
   */
  cleanup(activeChatIds: Set<bigint>) {
    const toDelete: bigint[] = [];
    for (const chatId of this.lastUpdate.keys()) {
      if (!activeChatIds.has(chatId)) {
        toDelete.push(chatId);
      }
    }
    toDelete.forEach((id) => this.lastUpdate.delete(id));
  }
}

export const globalRateLimiter = new TokenBucketRateLimiter(
  30, // max 30 tokens
  config.rateLimit.globalMessagesPerSecond // 30 per second
);

export const chatThrottler = new PerChatThrottler(config.rateLimit.perChatMinIntervalMs);

