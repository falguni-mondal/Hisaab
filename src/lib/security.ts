/**
 * Zero-dependency production security primitives:
 * - Client IP extraction (Cloudflare / proxy headers)
 * - Upstash Redis REST sliding-window rate limiter with automatic in-memory fallback
 */

export function getClientIp(request: Request): string {
  const cfIp = request.headers.get("cf-connecting-ip");
  if (cfIp) return cfIp.trim();
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "127.0.0.1";
  return "127.0.0.1";
}

interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

/**
 * Rate-limits requests by key (`limit` requests per `windowSec` seconds).
 * Uses Upstash Redis REST when `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` are set,
 * otherwise falls back cleanly to an in-memory fixed window for local development.
 */
export async function checkRateLimit(params: {
  key: string;
  limit: number;
  windowSec: number;
}): Promise<RateLimitResult> {
  const { key, limit, windowSec } = params;
  const redisUrl = process.env.UPSTASH_REDIS_REST_URL;
  const redisToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (redisUrl && redisToken) {
    try {
      const fullKey = `hisaab:rl:${key}`;
      const res = await fetch(`${redisUrl}/pipeline`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${redisToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify([
          ["INCR", fullKey],
          ["EXPIRE", fullKey, String(windowSec), "NX"],
          ["TTL", fullKey],
        ]),
      });

      if (res.ok) {
        const data = (await res.json()) as { result?: number }[];
        const count = Number(data[0]?.result ?? 1);
        const ttl = Math.max(1, Number(data[2]?.result ?? windowSec));
        return {
          allowed: count <= limit,
          remaining: Math.max(0, limit - count),
          retryAfterSec: count <= limit ? 0 : ttl,
        };
      }
    } catch {
      // Fail open to memory fallback if Redis is transiently unreachable
    }
  }

  const now = Date.now();
  const existing = memoryBuckets.get(key);

  if (!existing || now >= existing.resetAt) {
    memoryBuckets.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    return { allowed: true, remaining: limit - 1, retryAfterSec: 0 };
  }

  existing.count += 1;
  const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
  return {
    allowed: existing.count <= limit,
    remaining: Math.max(0, limit - existing.count),
    retryAfterSec: existing.count <= limit ? 0 : retryAfterSec,
  };
}