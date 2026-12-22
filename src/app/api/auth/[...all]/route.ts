import { NextResponse } from "next/server";
import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/auth";
import { corsPreflight, withCors } from "@/lib/cors";
import { validateEmailForAuth } from "@/lib/email-guard";

const EMAIL_GUARDED_PATHS = new Set([
  "/api/auth/sign-up/email",
  "/api/auth/email-otp/send-verification-otp",
  "/api/auth/email-otp/request-password-reset",
]);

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
    const pathname = new URL(request.url).pathname.replace(/\/+$/, "");

    if (EMAIL_GUARDED_PATHS.has(pathname)) {
      const cloned = request.clone();
      const body = (await cloned.json().catch(() => null)) as {
        email?: unknown;
      } | null;

      if (body && typeof body.email === "string") {
        const check = await validateEmailForAuth(body.email);
        if (!check.valid) {
          return withCors(
            NextResponse.json(
              {
                code: check.code ?? "INVALID_EMAIL_DOMAIN",
                message: check.reason ?? "Please enter a valid email address.",
                error: check.reason ?? "Please enter a valid email address.",
              },
              { status: 400 }
            ),
            request
          );
        }
      }
    }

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
