import crypto from 'crypto';
import Redis from 'ioredis';

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  count: number;
  remaining: number;
  resetEpochSeconds: number;
  retryAfterSeconds: number;
}

export interface BudgetReservationResult {
  allowed: boolean;
  reason?: 'DAILY_BUDGET_EXHAUSTED' | 'MONTHLY_BUDGET_EXHAUSTED';
  dailyUsed: number;
  monthlyUsed: number;
  dailyLimit: number;
  monthlyLimit: number;
}

export interface ConcurrencySlotResult {
  allowed: boolean;
  current: number;
  releaseToken: string | null;
}

export interface SecurityStore {
  readonly mode: 'redis' | 'dev_memory' | 'unavailable';
  isAvailable(): Promise<boolean>;
  checkAndIncrementRateLimit(params: {
    key: string;
    limit: number;
    windowMs: number;
  }): Promise<RateLimitDecision>;
  checkAndSetDuplicateCooldown(params: { key: string; ttlMs: number }): Promise<boolean>;
  acquireConcurrencySlot(params: {
    key: string;
    maxConcurrent: number;
    leaseMs: number;
  }): Promise<ConcurrencySlotResult>;
  releaseConcurrencySlot(params: { key: string; releaseToken: string }): Promise<void>;
  reserveBudget(params: {
    dailyKey: string;
    monthlyKey: string;
    units: number;
    dailyLimit: number;
    monthlyLimit: number;
    dailyTtlSeconds: number;
    monthlyTtlSeconds: number;
  }): Promise<BudgetReservationResult>;
  reconcileBudget(params: {
    dailyKey: string;
    monthlyKey: string;
    reservedUnits: number;
    actualUnits: number;
  }): Promise<void>;
  getBudgetUsage(params: {
    dailyKey: string;
    monthlyKey: string;
  }): Promise<{ dailyUsed: number; monthlyUsed: number }>;
  close(): Promise<void>;
}

export class SecurityStoreUnavailableError extends Error {
  constructor(message = 'Distributed security storage is unavailable.') {
    super(message);
    this.name = 'SecurityStoreUnavailableError';
  }
}

// Atomic Redis Lua Scripts (zero read-modify-write race conditions across instances)

const LUA_RATE_LIMIT = `
local key = KEYS[1]
local limit = tonumber(ARGV[1])
local windowMs = tonumber(ARGV[2])
local current = redis.call('INCR', key)
if current == 1 then
  redis.call('PEXPIRE', key, windowMs)
end
local pttl = redis.call('PTTL', key)
if pttl < 0 then
  redis.call('PEXPIRE', key, windowMs)
  pttl = windowMs
end
return { current, pttl }
`;

const LUA_ACQUIRE_CONCURRENCY = `
local key = KEYS[1]
local nowMs = tonumber(ARGV[1])
local maxConcurrent = tonumber(ARGV[2])
local leaseMs = tonumber(ARGV[3])
local token = ARGV[4]
redis.call('ZREMRANGEBYSCORE', key, '-inf', nowMs)
local count = redis.call('ZCARD', key)
if count >= maxConcurrent then
  return { 0, count }
end
local expiresAt = nowMs + leaseMs
redis.call('ZADD', key, expiresAt, token)
redis.call('PEXPIRE', key, leaseMs + 5000)
return { 1, count + 1 }
`;

const LUA_RELEASE_CONCURRENCY = `
local key = KEYS[1]
local token = ARGV[1]
redis.call('ZREM', key, token)
return 1
`;

const LUA_RESERVE_BUDGET = `
local dailyKey = KEYS[1]
local monthlyKey = KEYS[2]
local units = tonumber(ARGV[1])
local dailyLimit = tonumber(ARGV[2])
local monthlyLimit = tonumber(ARGV[3])
local dailyTtl = tonumber(ARGV[4])
local monthlyTtl = tonumber(ARGV[5])

local dailyUsed = tonumber(redis.call('GET', dailyKey) or '0')
local monthlyUsed = tonumber(redis.call('GET', monthlyKey) or '0')

if (dailyUsed + units) > dailyLimit then
  return { 0, 1, dailyUsed, monthlyUsed }
end
if (monthlyUsed + units) > monthlyLimit then
  return { 0, 2, dailyUsed, monthlyUsed }
end

local newDaily = redis.call('INCRBY', dailyKey, units)
if newDaily == units then
  redis.call('EXPIRE', dailyKey, dailyTtl)
end
local newMonthly = redis.call('INCRBY', monthlyKey, units)
if newMonthly == units then
  redis.call('EXPIRE', monthlyKey, monthlyTtl)
end
return { 1, 0, newDaily, newMonthly }
`;

const LUA_RECONCILE_BUDGET = `
local dailyKey = KEYS[1]
local monthlyKey = KEYS[2]
local delta = tonumber(ARGV[1])
if delta == 0 then
  return 1
end
for i = 1, 2 do
  local k = KEYS[i]
  if redis.call('EXISTS', k) == 1 then
    local cur = tonumber(redis.call('GET', k) or '0')
    local nextVal = cur + delta
    if nextVal < 0 then nextVal = 0 end
    local ttl = redis.call('TTL', k)
    if ttl > 0 then
      redis.call('SET', k, tostring(nextVal), 'EX', ttl)
    else
      redis.call('SET', k, tostring(nextVal))
    end
  end
end
return 1
`;

export class RedisSecurityStore implements SecurityStore {
  readonly mode = 'redis' as const;
  private readonly client: Redis;
  private closed = false;

  constructor(redisUrl: string) {
    this.client = new Redis(redisUrl, {
      lazyConnect: false,
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      connectTimeout: 3_000,
      commandTimeout: 2_500,
      retryStrategy: (times) => Math.min(times * 250, 3_000),
    });
    this.client.on('error', (err) => {
      console.error(`[security-store] Redis connection error: ${err.message}`);
    });
  }

  private assertOpen(): void {
    if (this.closed) {
      throw new SecurityStoreUnavailableError('Redis security store has been closed.');
    }
  }

  async isAvailable(): Promise<boolean> {
    if (this.closed) return false;
    try {
      const pong = await this.client.ping();
      return pong === 'PONG';
    } catch {
      return false;
    }
  }

  async checkAndIncrementRateLimit(params: {
    key: string;
    limit: number;
    windowMs: number;
  }): Promise<RateLimitDecision> {
    this.assertOpen();
    try {
      const raw = (await this.client.eval(
        LUA_RATE_LIMIT,
        1,
        params.key,
        String(params.limit),
        String(params.windowMs)
      )) as [number, number];
      const count = Number(raw[0]);
      const pttl = Math.max(1, Number(raw[1]));
      const now = Date.now();
      const allowed = count <= params.limit;
      return {
        allowed,
        limit: params.limit,
        count,
        remaining: Math.max(0, params.limit - count),
        resetEpochSeconds: Math.ceil((now + pttl) / 1000),
        retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
      };
    } catch {
      throw new SecurityStoreUnavailableError('Redis rate-limit check failed.');
    }
  }

  async checkAndSetDuplicateCooldown(params: { key: string; ttlMs: number }): Promise<boolean> {
    this.assertOpen();
    if (params.ttlMs <= 0) return false;
    try {
      const result = await this.client.set(params.key, '1', 'PX', params.ttlMs, 'NX');
      // Returns 'OK' if newly set (not duplicate), null if key already exists (duplicate)
      return result === null;
    } catch {
      throw new SecurityStoreUnavailableError('Redis duplicate-cooldown check failed.');
    }
  }

  async acquireConcurrencySlot(params: {
    key: string;
    maxConcurrent: number;
    leaseMs: number;
  }): Promise<ConcurrencySlotResult> {
    this.assertOpen();
    const token = crypto.randomBytes(12).toString('hex');
    try {
      const raw = (await this.client.eval(
        LUA_ACQUIRE_CONCURRENCY,
        1,
        params.key,
        String(Date.now()),
        String(params.maxConcurrent),
        String(params.leaseMs),
        token
      )) as [number, number];
      const allowed = Number(raw[0]) === 1;
      return {
        allowed,
        current: Number(raw[1]),
        releaseToken: allowed ? token : null,
      };
    } catch {
      throw new SecurityStoreUnavailableError('Redis concurrency acquisition failed.');
    }
  }

  async releaseConcurrencySlot(params: { key: string; releaseToken: string }): Promise<void> {
    if (this.closed) return;
    try {
      await this.client.eval(LUA_RELEASE_CONCURRENCY, 1, params.key, params.releaseToken);
    } catch {
      // Slot automatically expires at leaseMs; swallow cleanup error to avoid masking response
    }
  }

  async reserveBudget(params: {
    dailyKey: string;
    monthlyKey: string;
    units: number;
    dailyLimit: number;
    monthlyLimit: number;
    dailyTtlSeconds: number;
    monthlyTtlSeconds: number;
  }): Promise<BudgetReservationResult> {
    this.assertOpen();
    try {
      const raw = (await this.client.eval(
        LUA_RESERVE_BUDGET,
        2,
        params.dailyKey,
        params.monthlyKey,
        String(params.units),
        String(params.dailyLimit),
        String(params.monthlyLimit),
        String(params.dailyTtlSeconds),
        String(params.monthlyTtlSeconds)
      )) as [number, number, number, number];
      const allowed = Number(raw[0]) === 1;
      const reasonCode = Number(raw[1]);
      return {
        allowed,
        reason:
          reasonCode === 1
            ? 'DAILY_BUDGET_EXHAUSTED'
            : reasonCode === 2
              ? 'MONTHLY_BUDGET_EXHAUSTED'
              : undefined,
        dailyUsed: Number(raw[2]),
        monthlyUsed: Number(raw[3]),
        dailyLimit: params.dailyLimit,
        monthlyLimit: params.monthlyLimit,
      };
    } catch {
      throw new SecurityStoreUnavailableError('Redis budget reservation failed.');
    }
  }

  async reconcileBudget(params: {
    dailyKey: string;
    monthlyKey: string;
    reservedUnits: number;
    actualUnits: number;
  }): Promise<void> {
    if (this.closed) return;
    const delta = Math.round(params.actualUnits - params.reservedUnits);
    if (delta === 0) return;
    try {
      await this.client.eval(LUA_RECONCILE_BUDGET, 2, params.dailyKey, params.monthlyKey, String(delta));
    } catch {
      console.error('[security-store] Failed to reconcile Redis budget reservation.');
    }
  }

  async getBudgetUsage(params: {
    dailyKey: string;
    monthlyKey: string;
  }): Promise<{ dailyUsed: number; monthlyUsed: number }> {
    this.assertOpen();
    try {
      const [d, m] = await this.client.mget(params.dailyKey, params.monthlyKey);
      return {
        dailyUsed: Number(d || '0'),
        monthlyUsed: Number(m || '0'),
      };
    } catch {
      throw new SecurityStoreUnavailableError('Redis budget read failed.');
    }
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    let quitTimer: ReturnType<typeof setTimeout> | undefined;
    try {
      const quitPromise = this.client.quit();
      quitPromise.catch(() => {
        // Prevent unhandled rejection if quit settles after timeout race
      });
      await Promise.race([
        quitPromise,
        new Promise<void>((resolve) => {
          quitTimer = setTimeout(resolve, 1_500);
          quitTimer.unref?.();
        }),
      ]);
    } catch {
      // fallback to disconnect
    } finally {
      if (quitTimer) clearTimeout(quitTimer);
      this.client.disconnect();
    }
  }
}

/**
 * Production fail-closed store used when NODE_ENV=production and REDIS_URL is unconfigured.
 * Guarantees production NEVER silently falls back to uncontrolled in-memory rate limiting or budgets.
 */
export class UnavailableSecurityStore implements SecurityStore {
  readonly mode = 'unavailable' as const;
  private readonly reason: string;

  constructor(reason = 'REDIS_URL is required in production for distributed rate limiting and AI budget enforcement.') {
    this.reason = reason;
  }

  async isAvailable(): Promise<boolean> {
    return false;
  }

  async checkAndIncrementRateLimit(_params?: {
    key: string;
    limit: number;
    windowMs: number;
  }): Promise<RateLimitDecision> {
    throw new SecurityStoreUnavailableError(this.reason);
  }

  async checkAndSetDuplicateCooldown(_params?: { key: string; ttlMs: number }): Promise<boolean> {
    throw new SecurityStoreUnavailableError(this.reason);
  }

  async acquireConcurrencySlot(_params?: {
    key: string;
    maxConcurrent: number;
    leaseMs: number;
  }): Promise<ConcurrencySlotResult> {
    throw new SecurityStoreUnavailableError(this.reason);
  }

  async releaseConcurrencySlot(_params?: { key: string; releaseToken: string }): Promise<void> {
    // no-op
  }

  async reserveBudget(_params?: {
    dailyKey: string;
    monthlyKey: string;
    units: number;
    dailyLimit: number;
    monthlyLimit: number;
    dailyTtlSeconds: number;
    monthlyTtlSeconds: number;
  }): Promise<BudgetReservationResult> {
    throw new SecurityStoreUnavailableError(this.reason);
  }

  async reconcileBudget(_params?: {
    dailyKey: string;
    monthlyKey: string;
    reservedUnits: number;
    actualUnits: number;
  }): Promise<void> {
    // no-op
  }

  async getBudgetUsage(_params?: {
    dailyKey: string;
    monthlyKey: string;
  }): Promise<{ dailyUsed: number; monthlyUsed: number }> {
    throw new SecurityStoreUnavailableError(this.reason);
  }

  async close(): Promise<void> {
    // no-op
  }
}

/**
 * Strictly non-production atomic store (for local development and multi-instance unit tests).
 * - Prohibited in NODE_ENV=production unless explicitly instantiated with allowInTest=true.
 * - Does NOT perform FIFO eviction of active rate-limited keys: when maxTrackedKeys is reached
 *   after sweeping expired keys, new keys fail closed (SecurityStoreUnavailableError) instead of
 *   evicting active rate-limited entries.
 */
export class LocalAtomicSecurityStore implements SecurityStore {
  readonly mode = 'dev_memory' as const;
  private readonly rateLimits = new Map<string, { count: number; expiresAt: number }>();
  private readonly cooldowns = new Map<string, number>();
  private readonly concurrency = new Map<string, Map<string, number>>();
  private readonly budgets = new Map<string, { used: number; expiresAt: number }>();
  private readonly maxTrackedKeys: number;
  private readonly nowFn: () => number;
  private simulatedOutage = false;
  private closed = false;

  constructor(options: {
    maxTrackedKeys?: number;
    nowFn?: () => number;
    allowInTest?: boolean;
    allowInManagedPreview?: boolean;
  } = {}) {
    if (
      process.env.NODE_ENV === 'production' &&
      !options.allowInTest &&
      !options.allowInManagedPreview
    ) {
      throw new Error(
        'LocalAtomicSecurityStore is strictly prohibited in production. Configure REDIS_URL.'
      );
    }
    this.maxTrackedKeys = options.maxTrackedKeys ?? 5_000;
    this.nowFn = options.nowFn ?? (() => Date.now());
  }

  /** Test helper to simulate Redis outage & restoration cleanly */
  setSimulatedOutage(isDown: boolean): void {
    this.simulatedOutage = isDown;
  }

  private assertHealthy(): void {
    if (this.closed || this.simulatedOutage) {
      throw new SecurityStoreUnavailableError('Security storage is currently unavailable.');
    }
  }

  private sweepExpiredRateLimits(now: number): void {
    for (const [k, v] of this.rateLimits.entries()) {
      if (v.expiresAt <= now) {
        this.rateLimits.delete(k);
      }
    }
  }

  async isAvailable(): Promise<boolean> {
    return !this.closed && !this.simulatedOutage;
  }

  async checkAndIncrementRateLimit(params: {
    key: string;
    limit: number;
    windowMs: number;
  }): Promise<RateLimitDecision> {
    this.assertHealthy();
    const now = this.nowFn();
    const existing = this.rateLimits.get(params.key);
    let entry: { count: number; expiresAt: number };

    if (existing && existing.expiresAt > now) {
      entry = existing;
    } else {
      if (existing) {
        this.rateLimits.delete(params.key);
      }
      if (this.rateLimits.size >= this.maxTrackedKeys) {
        this.sweepExpiredRateLimits(now);
      }
      // Critical anti-bypass guarantee: NEVER evict an active non-expired rate-limit entry!
      // Fail closed if capacity is genuinely exhausted by active entries.
      if (this.rateLimits.size >= this.maxTrackedKeys) {
        throw new SecurityStoreUnavailableError('Rate-limit store capacity exhausted.');
      }
      entry = { count: 0, expiresAt: now + params.windowMs };
      this.rateLimits.set(params.key, entry);
    }

    entry.count += 1;
    const pttl = Math.max(1, entry.expiresAt - now);
    return {
      allowed: entry.count <= params.limit,
      limit: params.limit,
      count: entry.count,
      remaining: Math.max(0, params.limit - entry.count),
      resetEpochSeconds: Math.ceil(entry.expiresAt / 1000),
      retryAfterSeconds: Math.max(1, Math.ceil(pttl / 1000)),
    };
  }

  async checkAndSetDuplicateCooldown(params: { key: string; ttlMs: number }): Promise<boolean> {
    this.assertHealthy();
    if (params.ttlMs <= 0) return false;
    const now = this.nowFn();
    const exp = this.cooldowns.get(params.key);
    if (exp && exp > now) {
      return true;
    }
    if (this.cooldowns.size >= this.maxTrackedKeys) {
      for (const [k, v] of this.cooldowns.entries()) {
        if (v <= now) this.cooldowns.delete(k);
      }
    }
    if (this.cooldowns.size >= this.maxTrackedKeys) {
      throw new SecurityStoreUnavailableError('Duplicate cooldown store capacity exhausted.');
    }
    this.cooldowns.set(params.key, now + params.ttlMs);
    return false;
  }

  async acquireConcurrencySlot(params: {
    key: string;
    maxConcurrent: number;
    leaseMs: number;
  }): Promise<ConcurrencySlotResult> {
    this.assertHealthy();
    const now = this.nowFn();
    let slots = this.concurrency.get(params.key);
    if (!slots) {
      slots = new Map<string, number>();
      this.concurrency.set(params.key, slots);
    }
    for (const [tok, exp] of slots.entries()) {
      if (exp <= now) slots.delete(tok);
    }
    if (slots.size >= params.maxConcurrent) {
      return { allowed: false, current: slots.size, releaseToken: null };
    }
    const token = crypto.randomBytes(12).toString('hex');
    slots.set(token, now + params.leaseMs);
    return { allowed: true, current: slots.size, releaseToken: token };
  }

  async releaseConcurrencySlot(params: { key: string; releaseToken: string }): Promise<void> {
    const slots = this.concurrency.get(params.key);
    if (!slots) return;
    slots.delete(params.releaseToken);
    if (slots.size === 0) {
      this.concurrency.delete(params.key);
    }
  }

  async reserveBudget(params: {
    dailyKey: string;
    monthlyKey: string;
    units: number;
    dailyLimit: number;
    monthlyLimit: number;
    dailyTtlSeconds: number;
    monthlyTtlSeconds: number;
  }): Promise<BudgetReservationResult> {
    this.assertHealthy();
    const now = this.nowFn();

    const getBucket = (key: string, ttlSeconds: number) => {
      const existing = this.budgets.get(key);
      if (existing && existing.expiresAt > now) {
        return existing;
      }
      const created = { used: 0, expiresAt: now + ttlSeconds * 1000 };
      this.budgets.set(key, created);
      return created;
    };

    const daily = getBucket(params.dailyKey, params.dailyTtlSeconds);
    const monthly = getBucket(params.monthlyKey, params.monthlyTtlSeconds);

    if (daily.used + params.units > params.dailyLimit) {
      return {
        allowed: false,
        reason: 'DAILY_BUDGET_EXHAUSTED',
        dailyUsed: daily.used,
        monthlyUsed: monthly.used,
        dailyLimit: params.dailyLimit,
        monthlyLimit: params.monthlyLimit,
      };
    }

    if (monthly.used + params.units > params.monthlyLimit) {
      return {
        allowed: false,
        reason: 'MONTHLY_BUDGET_EXHAUSTED',
        dailyUsed: daily.used,
        monthlyUsed: monthly.used,
        dailyLimit: params.dailyLimit,
        monthlyLimit: params.monthlyLimit,
      };
    }

    daily.used += params.units;
    monthly.used += params.units;

    return {
      allowed: true,
      dailyUsed: daily.used,
      monthlyUsed: monthly.used,
      dailyLimit: params.dailyLimit,
      monthlyLimit: params.monthlyLimit,
    };
  }

  async reconcileBudget(params: {
    dailyKey: string;
    monthlyKey: string;
    reservedUnits: number;
    actualUnits: number;
  }): Promise<void> {
    if (this.closed || this.simulatedOutage) return;
    const delta = Math.round(params.actualUnits - params.reservedUnits);
    if (delta === 0) return;
    const now = this.nowFn();
    for (const key of [params.dailyKey, params.monthlyKey]) {
      const bucket = this.budgets.get(key);
      if (bucket && bucket.expiresAt > now) {
        bucket.used = Math.max(0, bucket.used + delta);
      }
    }
  }

  async getBudgetUsage(params: {
    dailyKey: string;
    monthlyKey: string;
  }): Promise<{ dailyUsed: number; monthlyUsed: number }> {
    this.assertHealthy();
    const now = this.nowFn();
    const d = this.budgets.get(params.dailyKey);
    const m = this.budgets.get(params.monthlyKey);
    return {
      dailyUsed: d && d.expiresAt > now ? d.used : 0,
      monthlyUsed: m && m.expiresAt > now ? m.used : 0,
    };
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

export function createSecurityStore(params: {
  isProduction: boolean;
  redisUrl: string | null;
  devMaxTrackedKeys: number;
  allowEphemeralPreviewStore?: boolean;
  allowSingleInstanceFallback?: boolean;
}): SecurityStore {
  if (params.redisUrl) {
    return new RedisSecurityStore(params.redisUrl);
  }
  const allowLocalFallback = Boolean(
    params.allowEphemeralPreviewStore || params.allowSingleInstanceFallback
  );
  if (params.isProduction && !allowLocalFallback) {
    return new UnavailableSecurityStore();
  }
  return new LocalAtomicSecurityStore({
    maxTrackedKeys: params.devMaxTrackedKeys,
    allowInManagedPreview: allowLocalFallback,
  });
}

export function getBudgetKeyDates(now = new Date()): {
  dailyKey: string;
  monthlyKey: string;
  dailyTtlSeconds: number;
  monthlyTtlSeconds: number;
} {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  const day = String(now.getUTCDate()).padStart(2, '0');

  const endOfDayUtc = Date.UTC(year, now.getUTCMonth(), now.getUTCDate() + 1, 0, 5, 0);
  const endOfMonthUtc = Date.UTC(year, now.getUTCMonth() + 1, 1, 0, 10, 0);

  return {
    dailyKey: `bb:budget:daily:${year}-${month}-${day}`,
    monthlyKey: `bb:budget:monthly:${year}-${month}`,
    dailyTtlSeconds: Math.max(300, Math.ceil((endOfDayUtc - now.getTime()) / 1000)),
    monthlyTtlSeconds: Math.max(3600, Math.ceil((endOfMonthUtc - now.getTime()) / 1000)),
  };
}
