export interface UserState {
  state: "awaiting_username" | "awaiting_new_username";
  data?: any;
  formMessageId?: number;
  inviteMessageId?: number;
  errorMessageId?: number;
}

export interface RateLimitConfig {
  globalMessagesPerSecond: number;
  perChatMinIntervalMs: number;
}

export interface SessionConfig {
  activeDurationMs: number;
  minUpdateIntervalMs: number;
  maxUpdateIntervalMs: number;
  cleanupIntervalMs: number;
}
