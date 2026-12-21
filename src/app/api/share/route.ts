import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { db } from "@/db";
import { publicShares } from "@/db/schema";
import { checkRateLimit, getClientIp } from "@/lib/security";

const createShareSchema = z.object({
  id: z.string().min(6).max(64).optional(),
  kind: z.enum(["chanda", "trip"]),
  title: z.string().min(1).max(140),
  totalAmountPaise: z.number().int(),
  snapshot: z.record(z.string(), z.unknown()),
});

export async function GET(request: Request) {
  const rl = await checkRateLimit({
    key: `share:get:${getClientIp(request)}`,
    limit: 120,
    windowSec: 60,
  });
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded" },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const id = searchParams.get("id")?.trim();

  if (!id) {
    return NextResponse.json({ error: "Missing share id" }, { status: 400 });
  }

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
    return NextResponse.json(
      { error: "Transparency link not found" },
      { status: 404 }
    );
  }

  return NextResponse.json(rows[0], {
    headers: {
      "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300",
    },
  });
}

export async function POST(request: Request) {
  try {
    const rl = await checkRateLimit({
      key: `share:post:${getClientIp(request)}`,
      limit: 20,
      windowSec: 60,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many share updates. Please wait." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const session = await auth.api.getSession({ headers: request.headers });
    const body = await request.json().catch(() => null);
    const parsed = createShareSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid share snapshot" },
        { status: 400 }
      );
    }

    const now = Date.now();
    const id =
      parsed.data.id ?? crypto.randomUUID().replace(/-/g, "").slice(0, 12);

    await db
      .insert(publicShares)
      .values({
        id,
        userId: session?.user?.id ?? null,
        kind: parsed.data.kind,
        title: parsed.data.title,
        totalAmountPaise: parsed.data.totalAmountPaise,
        snapshot: parsed.data.snapshot,
        createdAt: now,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: publicShares.id,
        set: {
          title: parsed.data.title,
          totalAmountPaise: parsed.data.totalAmountPaise,
          snapshot: parsed.data.snapshot,
          updatedAt: now,
        },
      });

    return NextResponse.json({
      id,
      path: `/share?id=${encodeURIComponent(id)}`,
      updatedAt: now,
    });
  } catch (err) {
    console.error("[/api/share] error:", err);
    return NextResponse.json(
      { error: "Failed to publish transparency link" },
      { status: 500 }
    );
  }
}