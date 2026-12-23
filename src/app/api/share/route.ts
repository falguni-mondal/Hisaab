import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getAuth } from "@/lib/auth";
import { getDb } from "@/db";
import { publicShares } from "@/db/schema";
import { checkRateLimit, getClientIp } from "@/lib/security";
import { corsPreflight, withCors } from "@/lib/cors";

const createShareSchema = z.object({
  id: z.string().min(6).max(64).optional(),
  kind: z.enum(["chanda", "trip"]),
  title: z.string().min(1).max(140),
  totalAmountPaise: z.number().int(),
  snapshot: z.record(z.string(), z.unknown()),
});

export async function OPTIONS(request: Request) {
  return corsPreflight(request);
}

export async function GET(request: Request) {
  try {
    const rl = await checkRateLimit({
      key: `share:get:${getClientIp(request)}`,
      limit: 120,
      windowSec: 60,
    });
    if (!rl.allowed) {
      return withCors(
        NextResponse.json(
          { error: "Rate limit exceeded" },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        ),
        request
      );
    }

    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id")?.trim();

    if (!id) {
      return withCors(
        NextResponse.json({ error: "Missing share id" }, { status: 400 }),
        request
      );
    }

    const db = getDb();
    const rows = await db
      .select({
        id: publicShares.id,
        kind: publicShares.kind,
        title: publicShares.title,
        totalAmountPaise: publicShares.totalAmountPaise,
        snapshot: publicShares.snapshot,
        updatedAt: publicShares.updatedAt,
      })
      .from(publicShares)
      .where(eq(publicShares.id, id))
      .limit(1);

    if (rows.length === 0) {
      return withCors(
        NextResponse.json(
          { error: "Transparency link not found" },
          { status: 404 }
        ),
        request
      );
    }

    return withCors(
      NextResponse.json(rows[0], {
        headers: {
          "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
        },
      }),
      request
    );
  } catch (err) {
    console.error("[/api/share GET] error:", err);
    return withCors(
      NextResponse.json(
        { error: "Failed to load transparency link" },
        { status: 500 }
      ),
      request
    );
  }
}

export async function POST(request: Request) {
  try {
    const rl = await checkRateLimit({
      key: `share:post:${getClientIp(request)}`,
      limit: 20,
      windowSec: 60,
    });
    if (!rl.allowed) {
      return withCors(
        NextResponse.json(
          { error: "Too many share updates. Please wait." },
          { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
        ),
        request
      );
    }

    const auth = getAuth();
    const session = await auth.api.getSession({ headers: request.headers });
    const body = await request.json().catch(() => null);
    const parsed = createShareSchema.safeParse(body);

    if (!parsed.success) {
      return withCors(
        NextResponse.json(
          { error: "Invalid share snapshot" },
          { status: 400 }
        ),
        request
      );
    }

    const now = Date.now();
    const db = getDb();

    if (parsed.data.id) {
      if (!session?.user?.id) {
        return withCors(
          NextResponse.json(
            { error: "Sign in to update an existing transparency link" },
            { status: 401 }
          ),
          request
        );
      }

      const existing = await db
        .select({ id: publicShares.id, userId: publicShares.userId })
        .from(publicShares)
        .where(eq(publicShares.id, parsed.data.id))
        .limit(1);

      if (existing.length === 0) {
        return withCors(
          NextResponse.json(
            { error: "Transparency link not found" },
            { status: 404 }
          ),
          request
        );
      }

      if (existing[0].userId !== session.user.id) {
        return withCors(
          NextResponse.json(
            { error: "You do not have permission to update this link" },
            { status: 403 }
          ),
          request
        );
      }

      await db
        .update(publicShares)
        .set({
          title: parsed.data.title,
          totalAmountPaise: parsed.data.totalAmountPaise,
          snapshot: parsed.data.snapshot,
          updatedAt: now,
        })
        .where(eq(publicShares.id, parsed.data.id));

      return withCors(
        NextResponse.json({
          id: parsed.data.id,
          path: `/share?id=${encodeURIComponent(parsed.data.id)}`,
          updatedAt: now,
        }),
        request
      );
    }

    const id = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
    await db.insert(publicShares).values({
      id,
      userId: session?.user?.id ?? null,
      kind: parsed.data.kind,
      title: parsed.data.title,
      totalAmountPaise: parsed.data.totalAmountPaise,
      snapshot: parsed.data.snapshot,
      createdAt: now,
      updatedAt: now,
    });

    return withCors(
      NextResponse.json({
        id,
        path: `/share?id=${encodeURIComponent(id)}`,
        updatedAt: now,
      }),
      request
    );
  } catch (err) {
    console.error("[/api/share POST] error:", err);
    return withCors(
      NextResponse.json(
        { error: "Failed to publish transparency link" },
        { status: 500 }
      ),
      request
    );
  }
}