import { NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { corsPreflight, withCors } from "@/lib/cors";

export async function GET(request: Request) {
  try {
    const handler = toNextJsHandler(getAuth());
    const res = await handler.GET(request);
    return withCors(res, request);
  } catch (err) {
    console.error("[/api/auth GET] error:", err);
    return withCors(
      NextResponse.json(
        { error: err instanceof Error ? err.message : "Auth GET failed" },
        { status: 500 }
      ),
      request
    );
  }
}

export async function POST(request: Request) {
  try {
    const handler = toNextJsHandler(getAuth());
    const res = await handler.POST(request);
    return withCors(res, request);
  } catch (err) {
    console.error("[/api/auth POST] error:", err);
    return withCors(
      NextResponse.json(
        { error: err instanceof Error ? err.message : "Auth POST failed" },
        { status: 500 }
      ),
      request
    );
  }
}

export async function OPTIONS(request: Request) {
  return corsPreflight(request);
}