export interface TokenUsage {
  inputTokens: number;
  cachedInputTokens: number;
  outputTokens: number;
  reasoningOutputTokens: number;
  totalTokens: number;
}

export interface RateLimitWindow {
  usedPercent: number;
  windowMinutes: number;
  resetsAt: number;
}

export interface CreditsSnapshot {
  hasCredits: boolean;
  unlimited: boolean;
  balance: string;
}

export interface RateLimitsSnapshot {
  limitId: string | null;
  limitName: string | null;
  primary: RateLimitWindow | null;
  secondary: RateLimitWindow | null;
  credits: CreditsSnapshot | null;
  planType: string | null;
  rateLimitReachedType: string | null;
}

export interface SessionUsageSnapshot {
  sessionId: string;
  sessionFile: string;
  updatedAt: number;
  eventTimestamp: string | null;
  totalTokenUsage: TokenUsage | null;
  lastTokenUsage: TokenUsage | null;
  rateLimits: RateLimitsSnapshot | null;
}

export interface AccountRateLimitSnapshot {
  limitSourceSessionFile: string;
  limitSourceUpdatedAt: number;
  rateLimits: RateLimitsSnapshot;
  credits: CreditsSnapshot | null;
  creditsSourceSessionFile: string | null;
  creditsSourceUpdatedAt: number | null;
  creditsAreFallback: boolean;
}

export interface TelemetryScanResult {
  activeSession: SessionUsageSnapshot | null;
  accountSnapshot: AccountRateLimitSnapshot | null;
  sessions: SessionUsageSnapshot[];
  discoveredFileCount: number;
  scannedFileCount: number;
  lifetimeTotalTokens: number;
}

export type DashboardState = "ready" | "missingRoot" | "empty" | "error";

export interface DashboardViewModel {
  state: DashboardState;
  telemetryRoot: string;
  refreshedAt: number;
  discoveredFileCount: number;
  scannedFileCount: number;
  lifetimeTotalTokens: number;
  activeSession: SessionUsageSnapshot | null;
  accountSnapshot: AccountRateLimitSnapshot | null;
  rateLimitsSourceLabel: string;
  message: string | null;
}
