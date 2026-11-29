import type {
  AiBriefingResult,
  AiQuestionResult,
  AqiIndexType,
  CityLocation,
  NormalizedAirQuality,
  PersonalRiskAssessment,
  UserProfile,
} from '../types/airQuality.ts';
import { normalizeOpenMeteoResponse } from './aqi.ts';
import { buildLocalFallbackAnswer, buildLocalFallbackBriefing } from './localFallback.ts';

async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs: number = 9500
): Promise<Response> {
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(id);
  }
}

/**
 * Fetches live air quality data from our server proxy (/api/air-quality) backed by Open-Meteo.
 * If the local proxy is unreachable (e.g., static preview), falls back to direct Open-Meteo HTTPS fetch.
 * Never fabricates readings on failure.
 */
export async function fetchLiveAirQuality(city: CityLocation): Promise<NormalizedAirQuality> {
  const query = new URLSearchParams({
    lat: city.latitude.toFixed(4),
    lon: city.longitude.toFixed(4),
    city: city.name,
  });

  try {
    const res = await fetchWithTimeout(`/api/air-quality?${query.toString()}`, {
      credentials: 'same-origin',
      headers: { Accept: 'application/json' },
    });

    if (res.ok) {
      const json: unknown = await res.json();
      const data = json as Partial<NormalizedAirQuality>;
      if (
        data &&
        typeof data.locationName === 'string' &&
        typeof data.measurementTimeIstLabel === 'string' &&
        data.current &&
        data.indices
      ) {
        return data as NormalizedAirQuality;
      }
      throw new Error('Received malformed air-quality payload from server.');
    }

    const errBody = (await res.json().catch(() => null)) as { message?: string } | null;
    // Only fall back to direct Open-Meteo when the local proxy route does not exist (HTTP 404).
    // Respect server validation (400), rate limits (429), and upstream proxy errors (502/504/503).
    if (res.status !== 404) {
      const httpErr = new Error(
        errBody?.message || `Live air-quality service returned HTTP ${res.status}.`
      );
      httpErr.name = 'ProxyHttpError';
      throw httpErr;
    }
  } catch (proxyErr) {
    if (proxyErr instanceof Error && proxyErr.name === 'ProxyHttpError') {
      throw proxyErr;
    }
    // Network error reaching /api/air-quality (e.g., static preview without Express server) — fall through
  }

  // Direct Open-Meteo fallback (public CORS-enabled API, no secrets required)
  const omParams = new URLSearchParams({
    latitude: city.latitude.toFixed(4),
    longitude: city.longitude.toFixed(4),
    current:
      'pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ammonia,us_aqi,european_aqi',
    hourly:
      'pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ammonia,us_aqi,european_aqi',
    timezone: 'Asia/Kolkata',
    past_days: '1',
    forecast_days: '2',
  });
  const directUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?${omParams.toString()}`;

  const directRes = await fetchWithTimeout(directUrl, {
    headers: { Accept: 'application/json' },
  });
  if (!directRes.ok) {
    throw new Error(
      `Open-Meteo Air Quality API returned HTTP ${directRes.status}. Live readings could not be retrieved.`
    );
  }
  const rawJson: unknown = await directRes.json();
  return normalizeOpenMeteoResponse(rawJson, city.name, new Date().toISOString());
}

// Allow the server's worst-case serial path: Open-Meteo cache miss (8.5s),
// Gemini deadline (25s), and network/serialization overhead.
const AI_CLIENT_TIMEOUT_MS = 40_000;
const SESSION_TIMEOUT_MS = 8_000;

interface ServerErrorPayload {
  error?: string;
  message?: string;
  requestId?: string;
  retryable?: boolean;
}

interface CachedSessionState {
  token: string;
  expiresAtMs: number;
}

// Strictly in-memory anonymous session token cache (NEVER persisted to localStorage or sessionStorage)
let inMemorySession: CachedSessionState | null = null;
let inFlightSessionRequest: Promise<string | null> | null = null;

/** Test helper to clear the in-memory anonymous session cache cleanly between test runs */
export function resetInMemoryAiSession(): void {
  inMemorySession = null;
  inFlightSessionRequest = null;
}

function isJsonContentType(res: Response): boolean {
  const contentType = res.headers.get('content-type')?.toLowerCase() ?? '';
  return contentType.includes('application/json') || contentType.includes('+json');
}

async function acquireAnonymousSessionToken(forceRefresh = false): Promise<string | null> {
  const now = Date.now();
  if (!forceRefresh && inMemorySession && inMemorySession.expiresAtMs - 15_000 > now) {
    return inMemorySession.token;
  }

  if (inFlightSessionRequest) {
    return inFlightSessionRequest;
  }

  inFlightSessionRequest = (async () => {
    try {
      const res = await fetchWithTimeout(
        '/api/session',
        {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Accept: 'application/json' },
        },
        SESSION_TIMEOUT_MS
      );

      if (!res.ok || !isJsonContentType(res)) {
        inMemorySession = null;
        return null;
      }

      const payload = (await res.json().catch(() => null)) as {
        token?: string;
        expiresAt?: string;
        ttlSeconds?: number;
      } | null;

      if (!payload || typeof payload.token !== 'string' || !payload.token.trim()) {
        inMemorySession = null;
        return null;
      }

      const parsedExp =
        typeof payload.expiresAt === 'string' ? Date.parse(payload.expiresAt) : Number.NaN;
      const ttlMs =
        typeof payload.ttlSeconds === 'number' && Number.isFinite(payload.ttlSeconds)
          ? payload.ttlSeconds * 1000
          : 1_800_000;
      const expiresAtMs = Number.isFinite(parsedExp) ? parsedExp : Date.now() + ttlMs;

      inMemorySession = {
        token: payload.token,
        expiresAtMs,
      };
      return inMemorySession.token;
    } catch {
      inMemorySession = null;
      return null;
    } finally {
      inFlightSessionRequest = null;
    }
  })();

  return inFlightSessionRequest;
}

function extractReadableError(
  payload: ServerErrorPayload | null,
  status: number,
  wasJsonResponse: boolean
): string {
  const raw = payload?.message?.trim();
  if (raw && !raw.startsWith('{')) {
    return raw;
  }
  if (raw && raw.startsWith('{')) {
    try {
      const nested = JSON.parse(raw) as { error?: { message?: string } };
      if (nested?.error?.message) {
        return nested.error.message;
      }
    } catch {
      // fall through
    }
  }
  if (status >= 200 && status < 300) {
    return wasJsonResponse
      ? 'Gemini service returned an incomplete response payload. Please retry.'
      : 'Backend AI API endpoint returned a non-JSON response. Please ensure the app server is running and retry.';
  }
  return `Gemini service returned HTTP ${status}.`;
}

/**
 * Sends ONLY validated location selection and household profile settings to the backend.
 * Environmental air-quality readings and personal risk scores are reconstructed authoritatively
 * on the server (never trusted from the client).
 */
function buildAuthoritativeAiRequestPayload(
  air: NormalizedAirQuality,
  profile: UserProfile,
  selectedIndex: AqiIndexType
) {
  return {
    location: {
      cityId: profile.cityId,
      latitude: air.latitude,
      longitude: air.longitude,
    },
    isDemoData: air.isDemoData,
    selectedIndex,
    profile: {
      cityId: profile.cityId,
      householdMembers: profile.householdMembers,
      commuteMode: profile.commuteMode,
      commuteDurationMin: profile.commuteDurationMin,
      outdoorActivities: profile.outdoorActivities,
      workSchoolTiming: profile.workSchoolTiming,
      indoorResources: profile.indoorResources,
      budget: profile.budget,
    },
  };
}

async function postAuthenticatedAiJson(url: string, bodyObj: unknown): Promise<Response> {
  const token = await acquireAnonymousSessionToken(false);
  const buildHeaders = (sessionToken: string | null): Record<string, string> => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (sessionToken) {
      // Send app session token in a dedicated header so Cloud Run IAM / AI Studio proxies
      // never mistake it for a Google OIDC Authorization Bearer token and reject with HTTP 403.
      headers['X-BB-Session'] = sessionToken;
    }
    return headers;
  };

  let res = await fetchWithTimeout(
    url,
    {
      method: 'POST',
      credentials: 'same-origin',
      headers: buildHeaders(token),
      body: JSON.stringify(bodyObj),
    },
    AI_CLIENT_TIMEOUT_MS
  );

  // If the short-lived anonymous session expired or IP changed, refresh once cleanly
  if (res.status === 401 && isJsonContentType(res)) {
    const errPayload = (await res.clone().json().catch(() => null)) as ServerErrorPayload | null;
    if (
      errPayload?.error === 'SESSION_EXPIRED' ||
      errPayload?.error === 'SESSION_INVALID' ||
      errPayload?.error === 'SESSION_IP_MISMATCH' ||
      errPayload?.error === 'SESSION_MISSING'
    ) {
      inMemorySession = null;
      const refreshedToken = await acquireAnonymousSessionToken(true);
      if (refreshedToken) {
        res = await fetchWithTimeout(
          url,
          {
            method: 'POST',
            credentials: 'same-origin',
            headers: buildHeaders(refreshedToken),
            body: JSON.stringify(bodyObj),
          },
          AI_CLIENT_TIMEOUT_MS
        );
      }
    }
  }

  return res;
}

export async function requestPersonalizedBriefing(
  air: NormalizedAirQuality,
  profile: UserProfile,
  risk: PersonalRiskAssessment,
  selectedIndex: AqiIndexType
): Promise<AiBriefingResult> {
  try {
    const res = await postAuthenticatedAiJson(
      '/api/ai/briefing',
      buildAuthoritativeAiRequestPayload(air, profile, selectedIndex)
    );

    const hasJsonHeader = isJsonContentType(res);
    const payload = hasJsonHeader
      ? ((await res.json().catch(() => null)) as (AiBriefingResult & ServerErrorPayload) | null)
      : null;

    if (
      !res.ok ||
      !payload ||
      payload.source !== 'gemini' ||
      typeof payload.briefing !== 'string' ||
      !payload.briefing.trim() ||
      !Array.isArray(payload.prioritySteps) ||
      payload.prioritySteps.length === 0
    ) {
      const reason = extractReadableError(payload, res.status, hasJsonHeader && payload !== null);
      return buildLocalFallbackBriefing(air, profile, risk, selectedIndex, reason, {
        requestId: payload?.requestId,
        retryable: payload?.retryable ?? (res.status >= 500 || res.ok),
      });
    }

    return payload;
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? 'Gemini briefing request timed out after 28 seconds.'
        : 'Unable to reach the Gemini briefing service.';
    return buildLocalFallbackBriefing(air, profile, risk, selectedIndex, reason, {
      retryable: true,
    });
  }
}

export async function requestConstrainedAnswer(
  question: string,
  air: NormalizedAirQuality,
  profile: UserProfile,
  risk: PersonalRiskAssessment,
  selectedIndex: AqiIndexType
): Promise<AiQuestionResult> {
  try {
    const res = await postAuthenticatedAiJson('/api/ai/ask', {
      question,
      ...buildAuthoritativeAiRequestPayload(air, profile, selectedIndex),
    });

    const hasJsonHeader = isJsonContentType(res);
    const payload = hasJsonHeader
      ? ((await res.json().catch(() => null)) as (AiQuestionResult & ServerErrorPayload) | null)
      : null;

    if (
      !res.ok ||
      !payload ||
      payload.source !== 'gemini' ||
      typeof payload.answer !== 'string' ||
      !payload.answer.trim()
    ) {
      const reason = extractReadableError(payload, res.status, hasJsonHeader && payload !== null);
      return buildLocalFallbackAnswer(question, air, profile, risk, selectedIndex, reason, {
        requestId: payload?.requestId,
        retryable: payload?.retryable ?? (res.status >= 500 || res.ok),
      });
    }

    return payload;
  } catch (err) {
    const reason =
      err instanceof Error && err.name === 'AbortError'
        ? 'Gemini Q&A request timed out after 28 seconds.'
        : 'Unable to reach the Gemini Q&A service.';
    return buildLocalFallbackAnswer(question, air, profile, risk, selectedIndex, reason, {
      retryable: true,
    });
  }
}
