/**
 * Zero-dependency production security primitives:
 * - Upstash Redis REST sliding-window rate limiter (with automatic in-memory dev fallback)
 * - Cloudflare Turnstile verification
 * - Resend transactional email helper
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

/** Verifies a Cloudflare Turnstile token when `TURNSTILE_SECRET_KEY` is configured. */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  ip?: string
): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true; // Not configured in local dev
  if (!token) return false;

  try {
    const form = new URLSearchParams({ secret, response: token });
    if (ip) form.set("remoteip", ip);

    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        body: form,
      }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as { success?: boolean };
    return Boolean(data.success);
  } catch {
    return false;
  }
}

/** Sends a transactional email via Resend REST API when `RESEND_API_KEY` is configured. */
export async function sendTransactionalEmail(params: {
  to: string;
  subject: string;
  html: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.RESEND_FROM_EMAIL || "Hisaab <noreply@hisaab.app>";
  if (!apiKey) return false;

  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: params.subject,
        html: params.html,
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}