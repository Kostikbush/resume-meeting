export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface SlidingWindowOptions {
  windowMs: number;
  maxRequests: number;
  maxTrackedKeys?: number;
}

export class SlidingWindowRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxTrackedKeys: number;
  private readonly hits = new Map<string, number[]>();

  constructor(options: SlidingWindowOptions) {
    this.windowMs = options.windowMs;
    this.maxRequests = options.maxRequests;
    this.maxTrackedKeys = options.maxTrackedKeys ?? 2_000;
  }

  public consume(key: string, now: number = Date.now()): RateLimitResult {
    const windowStart = now - this.windowMs;
    const existing = this.hits.get(key) ?? [];
    const activeTimestamps = existing.filter((ts) => ts > windowStart);

    if (activeTimestamps.length >= this.maxRequests) {
      const oldestInWindow = activeTimestamps[0] ?? now;
      const retryAfterMs = Math.max(1_000, oldestInWindow + this.windowMs - now);

      this.hits.set(key, activeTimestamps);
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.ceil(retryAfterMs / 1_000),
      };
    }

    activeTimestamps.push(now);
    this.hits.set(key, activeTimestamps);

    if (this.hits.size > this.maxTrackedKeys) {
      this.prune(windowStart);
    }

    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - activeTimestamps.length),
      retryAfterSeconds: 0,
    };
  }

  public reset(): void {
    this.hits.clear();
  }

  private prune(windowStart: number): void {
    for (const [key, timestamps] of this.hits.entries()) {
      const active = timestamps.filter((ts) => ts > windowStart);
      if (active.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, active);
      }
    }
  }
}

export const summarizeRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxRequests: 15,
});

export function extractClientIdentifier(headers: Headers): string {
  const forwardedFor = headers.get("x-forwarded-for");
  if (forwardedFor) {
    const firstIp = forwardedFor.split(",")[0]?.trim();
    if (firstIp) {
      return firstIp;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }

  return "anonymous";
}
