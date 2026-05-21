import path from "node:path";

import {
  AccountRateLimitSnapshot,
  CreditsSnapshot,
  RateLimitsSnapshot,
  RateLimitWindow,
  SessionUsageSnapshot,
  TelemetryScanResult,
  TokenUsage
} from "./types";

interface TokenCountPayload {
  info: {
    total_token_usage?: RawTokenUsage | null;
    last_token_usage?: RawTokenUsage | null;
  } | null;
  rate_limits: RawRateLimits | null;
}

interface RawTokenUsage {
  input_tokens?: number;
  cached_input_tokens?: number;
  output_tokens?: number;
  reasoning_output_tokens?: number;
  total_tokens?: number;
}

interface RawRateLimits {
  limit_id?: string | null;
  limit_name?: string | null;
  primary?: RawRateLimitWindow | null;
  secondary?: RawRateLimitWindow | null;
  credits?: RawCreditsSnapshot | null;
  plan_type?: string | null;
  rate_limit_reached_type?: string | null;
}

interface RawRateLimitWindow {
  used_percent?: number;
  window_minutes?: number;
  resets_at?: number;
}

interface RawCreditsSnapshot {
  has_credits?: boolean;
  unlimited?: boolean;
  balance?: string | number;
}

interface JsonLineRecord {
  timestamp?: string;
  type?: string;
  payload?: {
    id?: string;
    type?: string;
    info?: TokenCountPayload["info"];
    rate_limits?: TokenCountPayload["rate_limits"];
  };
}

function coerceNumber(value: number | undefined): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function normalizeTokenUsage(raw: RawTokenUsage | null | undefined): TokenUsage | null {
  if (!raw) {
    return null;
  }

  return {
    inputTokens: coerceNumber(raw.input_tokens),
    cachedInputTokens: coerceNumber(raw.cached_input_tokens),
    outputTokens: coerceNumber(raw.output_tokens),
    reasoningOutputTokens: coerceNumber(raw.reasoning_output_tokens),
    totalTokens: coerceNumber(raw.total_tokens)
  };
}

function normalizeRateLimitWindow(raw: RawRateLimitWindow | null | undefined): RateLimitWindow | null {
  if (!raw) {
    return null;
  }

  return {
    usedPercent: coerceNumber(raw.used_percent),
    windowMinutes: coerceNumber(raw.window_minutes),
    resetsAt: coerceNumber(raw.resets_at)
  };
}

function normalizeCredits(raw: RawCreditsSnapshot | null | undefined): CreditsSnapshot | null {
  if (!raw) {
    return null;
  }

  return {
    hasCredits: Boolean(raw.has_credits),
    unlimited: Boolean(raw.unlimited),
    balance: typeof raw.balance === "number" ? String(raw.balance) : String(raw.balance ?? "0")
  };
}

function normalizeRateLimits(raw: RawRateLimits | null | undefined): RateLimitsSnapshot | null {
  if (!raw) {
    return null;
  }

  return {
    limitId: raw.limit_id ?? null,
    limitName: raw.limit_name ?? null,
    primary: normalizeRateLimitWindow(raw.primary),
    secondary: normalizeRateLimitWindow(raw.secondary),
    credits: normalizeCredits(raw.credits),
    planType: raw.plan_type ?? null,
    rateLimitReachedType: raw.rate_limit_reached_type ?? null
  };
}

export function parseSessionSnapshot(
  content: string,
  sessionFile: string,
  updatedAt: number
): SessionUsageSnapshot | null {
  const lines = content.split(/\r?\n/);
  const fallbackSessionId = path.basename(sessionFile, path.extname(sessionFile));

  let sessionId = fallbackSessionId;
  let lastTokenPayload: TokenCountPayload | null = null;
  let lastEventTimestamp: string | null = null;

  for (const line of lines) {
    if (!line.trim()) {
      continue;
    }

    try {
      const record = JSON.parse(line) as JsonLineRecord;

      if (record.type === "session_meta" && record.payload?.id) {
        sessionId = record.payload.id;
      }

      if (record.payload?.type === "token_count") {
        lastTokenPayload = {
          info: record.payload.info ?? null,
          rate_limits: record.payload.rate_limits ?? null
        };
        lastEventTimestamp = record.timestamp ?? null;
      }
    } catch {
      continue;
    }
  }

  if (!lastTokenPayload) {
    return null;
  }

  return {
    sessionId,
    sessionFile,
    updatedAt,
    eventTimestamp: lastEventTimestamp,
    totalTokenUsage: normalizeTokenUsage(lastTokenPayload.info?.total_token_usage),
    lastTokenUsage: normalizeTokenUsage(lastTokenPayload.info?.last_token_usage),
    rateLimits: normalizeRateLimits(lastTokenPayload.rate_limits)
  };
}

function buildAccountSnapshot(sortedSessions: SessionUsageSnapshot[]): AccountRateLimitSnapshot | null {
  const limitSource = sortedSessions.find((session) => session.rateLimits !== null);
  if (!limitSource || !limitSource.rateLimits) {
    return null;
  }

  const creditsSource = sortedSessions.find((session) => session.rateLimits?.credits != null);
  const selectedCredits = creditsSource?.rateLimits?.credits ?? limitSource.rateLimits.credits ?? null;
  const creditsSourceSessionFile = creditsSource?.sessionFile ?? (limitSource.rateLimits.credits ? limitSource.sessionFile : null);
  const creditsSourceUpdatedAt = creditsSource?.updatedAt ?? (limitSource.rateLimits.credits ? limitSource.updatedAt : null);

  return {
    limitSourceSessionFile: limitSource.sessionFile,
    limitSourceUpdatedAt: limitSource.updatedAt,
    rateLimits: limitSource.rateLimits,
    credits: selectedCredits,
    creditsSourceSessionFile,
    creditsSourceUpdatedAt,
    creditsAreFallback: Boolean(
      selectedCredits &&
      creditsSourceSessionFile &&
      creditsSourceSessionFile !== limitSource.sessionFile
    )
  };
}

export function buildTelemetryScanResult(
  sessions: SessionUsageSnapshot[],
  discoveredFileCount: number,
  scannedFileCount: number
): TelemetryScanResult {
  const sortedSessions = [...sessions].sort((left, right) => right.updatedAt - left.updatedAt);
  const lifetimeTotalTokens = sortedSessions.reduce(
    (total, session) => total + (session.totalTokenUsage?.totalTokens ?? 0),
    0
  );

  return {
    activeSession: sortedSessions[0] ?? null,
    accountSnapshot: buildAccountSnapshot(sortedSessions),
    sessions: sortedSessions,
    discoveredFileCount,
    scannedFileCount,
    lifetimeTotalTokens
  };
}
