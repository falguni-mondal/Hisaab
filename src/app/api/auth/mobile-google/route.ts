import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(request: Request): Promise<Response> {
  try {
    const auth = getAuth();
    const requestUrl = new URL(request.url);
    const origin = requestUrl.origin.replace(/\/+$/, "");
    const callbackURL = `${origin}/api/auth/mobile-callback`;

    const headers = new Headers(request.headers);
    headers.set("Content-Type", "application/json");
    headers.set("Origin", origin);

    const syntheticRequest = new Request(`${origin}/api/auth/sign-in/social`, {
      method: "POST",
      headers,
      body: JSON.stringify({
        provider: "google",
        callbackURL,
      }),
    });

    const authResponse = await auth.handler(syntheticRequest);
    const contentType = authResponse.headers.get("content-type") || "";
    if (!authResponse.ok || !contentType.includes("application/json")) {
      const errorRedirect = `${origin}/api/auth/mobile-callback?error=oauth_start_failed`;
      return Response.redirect(errorRedirect, 302);
    }

    const payload = (await authResponse.json()) as { url?: string };
    if (!payload?.url) {
      return Response.redirect(
        `${origin}/api/auth/mobile-callback?error=missing_provider_url`,
        302
      );
    }

    const responseHeaders = new Headers();
    responseHeaders.set("Location", payload.url);
    const setCookies =
      typeof authResponse.headers.getSetCookie === "function"
        ? authResponse.headers.getSetCookie()
        : [];
    for (const cookie of setCookies) {
      responseHeaders.append("Set-Cookie", cookie);
    }
    const singleCookie = authResponse.headers.get("set-cookie");
    if (setCookies.length === 0 && singleCookie) {
      responseHeaders.append("Set-Cookie", singleCookie);
    }

    return new Response(null, {
      status: 302,
      headers: responseHeaders,
    });
  } catch (err) {
    console.error("[mobile-google] failed:", err);
    const origin = new URL(request.url).origin.replace(/\/+$/, "");
    return Response.redirect(
      `${origin}/api/auth/mobile-callback?error=server_error`,
      302
    );
  }
}
