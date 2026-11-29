import { normalizeOpenMeteoResponse } from '../src/lib/aqi.ts';
import type { NormalizedAirQuality } from '../src/types/airQuality.ts';

export interface OpenMeteoCacheOptions {
  ttlMs: number;
  maxEntries: number;
  timeoutMs: number;
  fetchFn?: typeof fetch;
  nowFn?: () => number;
}

export interface OpenMeteoCacheResult {
  data: NormalizedAirQuality;
  cacheStatus: 'HIT' | 'MISS';
  cacheAgeSeconds: number;
  cacheKey: string;
}

export class OpenMeteoUpstreamError extends Error {
  readonly httpStatus: number;
  readonly errorCode: 'UPSTREAM_HTTP_ERROR' | 'UPSTREAM_TIMEOUT' | 'FETCH_OR_PARSE_ERROR';

  constructor(
    httpStatus: number,
    errorCode: 'UPSTREAM_HTTP_ERROR' | 'UPSTREAM_TIMEOUT' | 'FETCH_OR_PARSE_ERROR',
    message: string
  ) {
    super(message);
    this.name = 'OpenMeteoUpstreamError';
    this.httpStatus = httpStatus;
    this.errorCode = errorCode;
  }
}

interface CacheEntry {
  normalized: NormalizedAirQuality;
  cachedAtMs: number;
  expiresAtMs: number;
}

/**
 * Bounded LRU + TTL server-side Open-Meteo cache with single-flight stampede protection.
 * - Normalizes coordinates to a ~1.1km grid (2 decimal places) matching Open-Meteo CAMS resolution.
 * - Never caches upstream HTTP errors, timeouts, network failures, or malformed responses.
 * - Preserves original measurement & fetch timestamps and CPCB methodology attribution.
 */
export class OpenMeteoCache {
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly timeoutMs: number;
  private readonly fetchFn: typeof fetch;
  private readonly nowFn: () => number;
  private readonly entries = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<CacheEntry>>();

  constructor(options: OpenMeteoCacheOptions) {
    this.ttlMs = Math.max(1_000, options.ttlMs);
    this.maxEntries = Math.max(1, options.maxEntries);
    this.timeoutMs = Math.max(50, options.timeoutMs);
    this.fetchFn = options.fetchFn ?? fetch;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  static buildCacheKey(lat: number, lon: number): string {
    return `${lat.toFixed(2)},${lon.toFixed(2)}`;
  }

  size(): number {
    return this.entries.size;
  }

  clear(): void {
    this.entries.clear();
    this.inFlight.clear();
  }

  private pruneExpired(now: number): void {
    for (const [k, entry] of this.entries.entries()) {
      if (entry.expiresAtMs <= now) {
        this.entries.delete(k);
      }
    }
  }

  private put(key: string, entry: CacheEntry, now: number): void {
    this.entries.delete(key);
    if (this.entries.size >= this.maxEntries) {
      this.pruneExpired(now);
    }
    while (this.entries.size >= this.maxEntries) {
      const lruKey = this.entries.keys().next().value;
      if (lruKey === undefined) break;
      this.entries.delete(lruKey);
    }
    this.entries.set(key, entry);
  }

  private withLocationLabel(
    cached: NormalizedAirQuality,
    locationLabel: string
  ): NormalizedAirQuality {
    if (cached.locationName === locationLabel) {
      return cached;
    }
    return {
      ...cached,
      locationName: locationLabel,
    };
  }

  async getOrFetch(params: {
    lat: number;
    lon: number;
    cityLabel: string;
  }): Promise<OpenMeteoCacheResult> {
    const key = OpenMeteoCache.buildCacheKey(params.lat, params.lon);
    const now = this.nowFn();

    const existing = this.entries.get(key);
    if (existing && existing.expiresAtMs > now) {
      // Refresh LRU recency
      this.entries.delete(key);
      this.entries.set(key, existing);
      return {
        data: this.withLocationLabel(existing.normalized, params.cityLabel),
        cacheStatus: 'HIT',
        cacheAgeSeconds: Math.max(0, Math.floor((now - existing.cachedAtMs) / 1000)),
        cacheKey: key,
      };
    }

    if (existing) {
      this.entries.delete(key);
    }

    let pending = this.inFlight.get(key);
    const joinedExisting = pending !== undefined;

    if (!pending) {
      pending = this.fetchAndNormalize(params.lat, params.lon, params.cityLabel)
        .then((entry) => {
          this.put(key, entry, this.nowFn());
          return entry;
        })
        .finally(() => {
          this.inFlight.delete(key);
        });
      this.inFlight.set(key, pending);
    }

    const entry = await pending;
    const afterNow = this.nowFn();
    return {
      data: this.withLocationLabel(entry.normalized, params.cityLabel),
      cacheStatus: joinedExisting ? 'HIT' : 'MISS',
      cacheAgeSeconds: Math.max(0, Math.floor((afterNow - entry.cachedAtMs) / 1000)),
      cacheKey: key,
    };
  }

  private async fetchAndNormalize(
    lat: number,
    lon: number,
    cityLabel: string
  ): Promise<CacheEntry> {
    const params = new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      current:
        'pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ammonia,us_aqi,european_aqi',
      hourly:
        'pm2_5,pm10,ozone,nitrogen_dioxide,sulphur_dioxide,carbon_monoxide,ammonia,us_aqi,european_aqi',
      timezone: 'Asia/Kolkata',
      past_days: '1',
      forecast_days: '2',
    });

    const upstreamUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?${params.toString()}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), this.timeoutMs);

    try {
      const upstreamRes = await this.fetchFn(upstreamUrl, {
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'BreatheBetter-India/1.0',
        },
      });

      if (!upstreamRes.ok) {
        throw new OpenMeteoUpstreamError(
          502,
          'UPSTREAM_HTTP_ERROR',
          `Open-Meteo Air Quality API returned HTTP ${upstreamRes.status}. Live readings could not be retrieved.`
        );
      }

      const rawJson: unknown = await upstreamRes.json();
      const fetchedAtMs = this.nowFn();
      const normalized = normalizeOpenMeteoResponse(
        rawJson,
        cityLabel,
        new Date(fetchedAtMs).toISOString()
      );
      return {
        normalized,
        cachedAtMs: fetchedAtMs,
        expiresAtMs: fetchedAtMs + this.ttlMs,
      };
    } catch (err) {
      if (err instanceof OpenMeteoUpstreamError) {
        throw err;
      }
      const isTimeout = err instanceof Error && err.name === 'AbortError';
      if (isTimeout) {
        throw new OpenMeteoUpstreamError(
          504,
          'UPSTREAM_TIMEOUT',
          'Open-Meteo Air Quality API timed out before responding. Please retry.'
        );
      }
      const isValidationError =
        err instanceof Error && err.message.startsWith('Malformed air-quality response:');
      throw new OpenMeteoUpstreamError(
        502,
        'FETCH_OR_PARSE_ERROR',
        isValidationError
          ? err.message
          : 'Unable to fetch live air quality readings from Open-Meteo.'
      );
    } finally {
      clearTimeout(timeoutId);
    }
  }
}
