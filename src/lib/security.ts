import { getCloudflareContext } from "@opennextjs/cloudflare";

/**
 * Zero-dependency production security primitives:
 * - Client IP extraction (Cloudflare / proxy headers)
 * - Upstash Redis REST sliding-window rate limiter with bounded in-memory fallback
 */

function readSecurityEnv(key: string): string | undefined {
  const fromProcess = process.env[key]?.trim();
  if (fromProcess) return fromProcess;

  try {
    const cfEnv = getCloudflareContext().env as
      | Record<string, unknown>
      | undefined;
    const raw = cfEnv?.[key];
    if (typeof raw === "string" && raw.trim()) {
      return raw.trim();
    }
  } catch {
    // Outside Cloudflare request context (e.g. build time or plain Node)
  }

  return undefined;
}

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

const MAX_MEMORY_BUCKETS = 2000;
const memoryBuckets = new Map<string, { count: number; resetAt: number }>();

function pruneMemoryBuckets(now: number): void {
  if (memoryBuckets.size < 256) return;
  for (const [k, v] of memoryBuckets) {
    if (now >= v.resetAt) {
      memoryBuckets.delete(k);
    }
  }
  while (memoryBuckets.size >= MAX_MEMORY_BUCKETS) {
    const oldestKey = memoryBuckets.keys().next().value;
    if (oldestKey === undefined) break;
    memoryBuckets.delete(oldestKey);
  }
}

/**
 * Rate-limits requests by key (`limit` requests per `windowSec` seconds).
 * Uses Upstash Redis REST when `UPSTASH_REDIS_REST_URL` & `UPSTASH_REDIS_REST_TOKEN` are set,
 * otherwise falls back cleanly to a bounded in-memory fixed window.
 */
export async function checkRateLimit(params: {
  key: string;
  limit: number;
  windowSec: number;
}): Promise<RateLimitResult> {
  const { key, limit, windowSec } = params;
  const redisUrl = readSecurityEnv("UPSTASH_REDIS_REST_URL");
  const redisToken = readSecurityEnv("UPSTASH_REDIS_REST_TOKEN");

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
  pruneMemoryBuckets(now);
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