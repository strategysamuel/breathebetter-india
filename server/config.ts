import crypto from 'crypto';

export type ProxyTrustMode = 'direct' | 'trusted_proxies';
export type NonBillableOutagePolicy = 'allow_degraded' | 'fail_closed';

export interface RateLimitRule {
  windowMs: number;
  maxRequests: number;
}

export interface BudgetConfig {
  /** Conservative abstract usage units (token-equivalent units) per UTC day */
  dailyLimitUnits: number;
  /** Conservative abstract usage units (token-equivalent units) per UTC month */
  monthlyLimitUnits: number;
  /** Conservative pre-call reservation for /api/ai/briefing */
  briefingReservationUnits: number;
  /** Conservative pre-call reservation for /api/ai/ask */
  askReservationUnits: number;
  /** Maximum concurrent in-flight Gemini calls globally across all instances */
  maxGlobalConcurrency: number;
  /** Maximum concurrent in-flight Gemini calls per anonymous session */
  maxSessionConcurrency: number;
  /** Maximum characters allowed in serialized Gemini input payload */
  maxInputChars: number;
  /** Lease duration for concurrency slots (ms) to self-heal after crashes */
  concurrencyLeaseMs: number;
  /** Cooldown window (ms) blocking identical repeat AI requests per session */
  duplicateRequestCooldownMs: number;
}

export interface ServerSecurityConfig {
  nodeEnv: string;
  isProduction: boolean;
  /** True ONLY inside Google AI Studio's managed ais-pre/ais-pub/*.ai.studio preview sandboxes */
  isAiStudioPreview: boolean;
  /**
   * When true (STRICT_PRODUCTION_SECURITY=true), production fails closed unless explicit
   * SESSION_SIGNING_SECRET (>=32 chars) and REDIS_URL are both configured.
   */
  strictProductionSecurity: boolean;
  port: number;

  // Proxy trust (P0-B)
  proxyTrustMode: ProxyTrustMode;
  trustedProxyCidrs: string[];
  maxTrustedProxyHops: number;

  // Distributed security store (P0-C)
  redisUrl: string | null;
  nonBillableOutagePolicy: NonBillableOutagePolicy;
  devMaxTrackedKeys: number;

  // Anonymous signed sessions (P0-A)
  sessionSigningSecret: string | null;
  sessionSecretEphemeral: boolean;
  sessionTtlSeconds: number;
  allowedOrigins: string[];

  // Rate limits (P0-C)
  rateLimits: {
    sessionIssuePerIp: RateLimitRule;
    airQualityPerIp: RateLimitRule;
    aiPerIp: RateLimitRule;
    aiBriefingPerSession: RateLimitRule;
    aiAskPerSession: RateLimitRule;
    aiGlobal: RateLimitRule;
  };

  // Spending & concurrency controls (P0-A)
  budget: BudgetConfig;

  // CSP & headers (P1-B)
  cspReportOnly: boolean;
  cspFrameAncestors: string;

  // Open-Meteo cache (P1-C)
  openMeteoCacheTtlMs: number;
  openMeteoCacheMaxEntries: number;
  openMeteoTimeoutMs: number;

  // Gemini timeouts (P1-D)
  geminiDeadlineMs: number;
  geminiFirstAttemptTimeoutMs: number;
  geminiRetryDelayMs: number;

  // Lifecycle & HTTP timeouts (P2)
  httpKeepAliveTimeoutMs: number;
  httpHeadersTimeoutMs: number;
  httpRequestTimeoutMs: number;
  shutdownGraceMs: number;
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  min: number,
  max: number
): number {
  if (!raw || !raw.trim()) return fallback;
  const parsed = Number.parseInt(raw.trim(), 10);
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    return fallback;
  }
  return parsed;
}

function parseCsvList(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

const PLACEHOLDER_SECRETS = new Set([
  'CHANGE_ME',
  'MY_SESSION_SIGNING_SECRET',
  'REPLACE_WITH_32_BYTE_RANDOM_HEX',
  'secret',
  'dev-secret',
]);

/**
 * Strictly detects Google AI Studio's managed preview/hosted sandboxes:
 *  1) `https://<app>.ai.studio` managed AI Studio app hosting, or
 *  2) `ais-pre-*` / `ais-pub-*` managed AI Studio Cloud Run preview containers.
 *
 * Uses server-side platform env vars (`APP_URL`, `K_SERVICE`) only — never HTTP headers.
 * Real Cloud Run production deployments (user-chosen service names/URLs) always return false
 * and therefore enforce strict fail-closed SESSION_SIGNING_SECRET + REDIS_URL requirements.
 */
export function detectAiStudioManagedPreview(
  env: Record<string, string | undefined>
): boolean {
  const kService = (env.K_SERVICE || '').trim();
  const appUrl = (env.APP_URL || '').trim();

  let parsedAppUrl: URL | null = null;
  if (appUrl && appUrl !== 'MY_APP_URL') {
    try {
      parsedAppUrl = new URL(appUrl);
    } catch {
      parsedAppUrl = null;
    }
  }

  // Case 1: Google AI Studio managed *.ai.studio domain (e.g. https://breathebetter-india.ai.studio)
  if (
    parsedAppUrl &&
    parsedAppUrl.protocol === 'https:' &&
    /^[a-z0-9][a-z0-9-]*\.ai\.studio$/i.test(parsedAppUrl.hostname)
  ) {
    return true;
  }

  // Case 2: Google AI Studio managed shared/published preview service (ais-pre-* / ais-pub-* / ais-*)
  if (/^ais-(?!dev-)[a-z0-9][a-z0-9-]{9,}$/i.test(kService)) {
    if (!parsedAppUrl) {
      return true;
    }
    return (
      parsedAppUrl.protocol === 'https:' &&
      (/^ais-(?!dev-)[a-z0-9-]+-\d+\.[a-z0-9-]+\.run\.app$/i.test(parsedAppUrl.hostname) ||
        /^[a-z0-9][a-z0-9-]*\.ai\.studio$/i.test(parsedAppUrl.hostname))
    );
  }

  return false;
}

export function loadServerConfig(
  env: Record<string, string | undefined> = process.env
): ServerSecurityConfig {
  const nodeEnv = (env.NODE_ENV || 'development').trim();
  const isProduction = nodeEnv === 'production';
  const isAiStudioPreview = detectAiStudioManagedPreview(env);
  const strictProductionSecurity =
    (env.STRICT_PRODUCTION_SECURITY || '').trim().toLowerCase() === 'true';

  const port = parseBoundedInt(env.PORT, 3000, 1, 65535);

  const rawProxyMode = (env.PROXY_TRUST_MODE || 'direct').trim().toLowerCase();
  const proxyTrustMode: ProxyTrustMode =
    rawProxyMode === 'trusted_proxies' ? 'trusted_proxies' : 'direct';
  const trustedProxyCidrs = parseCsvList(env.TRUSTED_PROXY_IPS);
  const maxTrustedProxyHops = parseBoundedInt(env.TRUSTED_PROXY_MAX_HOPS, 2, 1, 10);

  const rawRedisUrl = env.REDIS_URL?.trim() || '';
  const redisUrl =
    rawRedisUrl &&
    rawRedisUrl !== 'MY_REDIS_URL' &&
    (rawRedisUrl.startsWith('redis://') || rawRedisUrl.startsWith('rediss://'))
      ? rawRedisUrl
      : null;

  const rawOutagePolicy = (env.NON_BILLABLE_OUTAGE_POLICY || 'allow_degraded')
    .trim()
    .toLowerCase();
  const nonBillableOutagePolicy: NonBillableOutagePolicy =
    rawOutagePolicy === 'fail_closed' ? 'fail_closed' : 'allow_degraded';

  const rawSessionSecret = env.SESSION_SIGNING_SECRET?.trim() || '';
  const hasValidConfiguredSecret =
    rawSessionSecret.length >= 32 && !PLACEHOLDER_SECRETS.has(rawSessionSecret);

  const rawGeminiKey = env.GEMINI_API_KEY?.trim() || '';
  const hasUsableGeminiKey = rawGeminiKey.length >= 16 && rawGeminiKey !== 'MY_GEMINI_API_KEY';

  let sessionSigningSecret: string | null = null;
  let sessionSecretEphemeral = false;
  if (hasValidConfiguredSecret) {
    sessionSigningSecret = rawSessionSecret;
  } else if (!isProduction) {
    sessionSigningSecret = crypto.randomBytes(32).toString('hex');
    sessionSecretEphemeral = true;
  } else if (!strictProductionSecurity && hasUsableGeminiKey) {
    // One-click AI Studio Publish (*.ai.studio / Cloud Run) injects GEMINI_API_KEY without
    // SESSION_SIGNING_SECRET. Derive a 256-bit domain-separated HMAC-SHA256 signing key so
    // autoscaled instances verify each other's session tokens consistently without reusing
    // GEMINI_API_KEY directly. Setting STRICT_PRODUCTION_SECURITY=true disables this fallback.
    const scopeId = (env.K_SERVICE || env.APP_URL || 'breathebetter-india').trim();
    sessionSigningSecret = crypto
      .createHmac('sha256', rawGeminiKey)
      .update(`bb:derived-session-signing:v1:${scopeId}`)
      .digest('hex');
    sessionSecretEphemeral = true;
  } else if (!strictProductionSecurity && isAiStudioPreview) {
    sessionSigningSecret = crypto.randomBytes(32).toString('hex');
    sessionSecretEphemeral = true;
  }

  const sessionTtlSeconds = parseBoundedInt(env.SESSION_TTL_SECONDS, 1800, 60, 7200);
  const allowedOrigins = parseCsvList(env.ALLOWED_ORIGINS);
  const rawAppUrl = env.APP_URL?.trim() || '';
  if (allowedOrigins.length === 0 && rawAppUrl && rawAppUrl !== 'MY_APP_URL') {
    try {
      const parsedAppUrl = new URL(rawAppUrl);
      if (parsedAppUrl.protocol === 'http:' || parsedAppUrl.protocol === 'https:') {
        allowedOrigins.push(parsedAppUrl.origin);
      }
    } catch {
      // Ignore malformed APP_URL values safely
    }
  }

  const cspReportOnly = (env.CSP_REPORT_ONLY || '').trim().toLowerCase() === 'true';
  const defaultFrameAncestors =
    isProduction && !isAiStudioPreview
      ? "'none'"
      : "'self' https://aistudio.google.com https://*.google.com";
  const cspFrameAncestors = env.CSP_FRAME_ANCESTORS?.trim() || defaultFrameAncestors;

  const keepAliveTimeoutMs = parseBoundedInt(
    env.HTTP_KEEP_ALIVE_TIMEOUT_MS,
    65_000,
    5_000,
    600_000
  );
  const headersTimeoutMs = Math.max(
    keepAliveTimeoutMs + 1_000,
    parseBoundedInt(env.HTTP_HEADERS_TIMEOUT_MS, 66_000, 6_000, 610_000)
  );
  const requestTimeoutMs = parseBoundedInt(env.HTTP_REQUEST_TIMEOUT_MS, 35_000, 10_000, 120_000);
  // Default 7.5s fits inside Cloud Run's 10s SIGTERM window with headroom for store close and exit.
  const shutdownGraceMs = parseBoundedInt(env.SHUTDOWN_GRACE_MS, 7_500, 500, 120_000);

  return {
    nodeEnv,
    isProduction,
    isAiStudioPreview,
    strictProductionSecurity,
    port,
    proxyTrustMode,
    trustedProxyCidrs,
    maxTrustedProxyHops,
    redisUrl,
    nonBillableOutagePolicy,
    devMaxTrackedKeys: parseBoundedInt(env.DEV_MAX_TRACKED_KEYS, 5_000, 100, 50_000),
    sessionSigningSecret,
    sessionSecretEphemeral,
    sessionTtlSeconds,
    allowedOrigins,
    rateLimits: {
      sessionIssuePerIp: {
        windowMs: 3_600_000,
        maxRequests: parseBoundedInt(env.RATE_LIMIT_SESSION_PER_IP_HOUR, 30, 1, 500),
      },
      airQualityPerIp: {
        windowMs: 60_000,
        maxRequests: parseBoundedInt(env.RATE_LIMIT_AIR_QUALITY_PER_IP_MIN, 60, 1, 1000),
      },
      aiPerIp: {
        windowMs: 60_000,
        maxRequests: parseBoundedInt(env.RATE_LIMIT_AI_PER_IP_MIN, 12, 1, 200),
      },
      aiBriefingPerSession: {
        windowMs: 60_000,
        maxRequests: parseBoundedInt(env.RATE_LIMIT_AI_BRIEFING_PER_SESSION_MIN, 6, 1, 60),
      },
      aiAskPerSession: {
        windowMs: 60_000,
        maxRequests: parseBoundedInt(env.RATE_LIMIT_AI_ASK_PER_SESSION_MIN, 8, 1, 60),
      },
      aiGlobal: {
        windowMs: 60_000,
        maxRequests: parseBoundedInt(env.RATE_LIMIT_AI_GLOBAL_MIN, 120, 1, 10_000),
      },
    },
    budget: {
      dailyLimitUnits: parseBoundedInt(env.AI_DAILY_BUDGET_UNITS, 100_000, 1_000, 100_000_000),
      monthlyLimitUnits: parseBoundedInt(
        env.AI_MONTHLY_BUDGET_UNITS,
        2_000_000,
        1_000,
        1_000_000_000
      ),
      briefingReservationUnits: parseBoundedInt(
        env.AI_BRIEFING_RESERVATION_UNITS,
        2_500,
        100,
        100_000
      ),
      askReservationUnits: parseBoundedInt(env.AI_ASK_RESERVATION_UNITS, 1_800, 100, 100_000),
      maxGlobalConcurrency: parseBoundedInt(env.AI_MAX_GLOBAL_CONCURRENCY, 10, 1, 500),
      maxSessionConcurrency: parseBoundedInt(env.AI_MAX_SESSION_CONCURRENCY, 2, 1, 20),
      maxInputChars: parseBoundedInt(env.AI_MAX_INPUT_CHARS, 4_000, 500, 20_000),
      concurrencyLeaseMs: parseBoundedInt(env.AI_CONCURRENCY_LEASE_MS, 30_000, 5_000, 120_000),
      duplicateRequestCooldownMs: parseBoundedInt(
        env.AI_DUPLICATE_COOLDOWN_MS,
        5_000,
        0,
        60_000
      ),
    },
    cspReportOnly,
    cspFrameAncestors,
    openMeteoCacheTtlMs: parseBoundedInt(env.OPEN_METEO_CACHE_TTL_MS, 300_000, 10_000, 1_800_000),
    openMeteoCacheMaxEntries: parseBoundedInt(env.OPEN_METEO_CACHE_MAX_ENTRIES, 200, 10, 5_000),
    openMeteoTimeoutMs: parseBoundedInt(env.OPEN_METEO_TIMEOUT_MS, 8_500, 1_000, 30_000),
    geminiDeadlineMs: parseBoundedInt(env.GEMINI_DEADLINE_MS, 25_000, 2_000, 60_000),
    geminiFirstAttemptTimeoutMs: parseBoundedInt(
      env.GEMINI_FIRST_ATTEMPT_TIMEOUT_MS,
      12_000,
      1_000,
      30_000
    ),
    geminiRetryDelayMs: parseBoundedInt(env.GEMINI_RETRY_DELAY_MS, 800, 0, 5_000),
    httpKeepAliveTimeoutMs: keepAliveTimeoutMs,
    httpHeadersTimeoutMs: headersTimeoutMs,
    httpRequestTimeoutMs: requestTimeoutMs,
    shutdownGraceMs,
  };
}
