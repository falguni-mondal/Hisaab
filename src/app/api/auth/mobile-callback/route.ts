import { getAuth } from "@/lib/auth";

export const dynamic = "force-dynamic";

const APP_SCHEME_CALLBACK = "com.byfalguni.hisaab://auth/callback";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildHandoffPage(deepLink: string, failed: boolean): Response {
  const safeHref = escapeHtml(deepLink);
  const safeJsUrl = JSON.stringify(deepLink);
  const title = failed ? "Sign-in incomplete" : "Returning to Hisaab";
  const body = failed
    ? "Google sign-in could not be completed. Tap below to return to Hisaab and try again."
    : "You're signed in. Tap below if Hisaab doesn't open automatically.";

  const html = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${escapeHtml(title)}</title>
  <style>
    body { margin:0; font-family:system-ui,-apple-system,sans-serif; background:#f8f7f4; color:#111827; display:flex; min-height:100vh; align-items:center; justify-content:center; padding:24px; }
    .card { max-width:360px; width:100%; background:#fff; border:1px solid #e5e7eb; border-radius:20px; padding:28px 24px; text-align:center; box-shadow:0 8px 24px rgba(0,0,0,.06); }
    h1 { margin:0 0 8px; font-size:20px; }
    p { margin:0 0 20px; font-size:14px; color:#6b7280; line-height:1.5; }
    a { display:inline-block; width:100%; box-sizing:border-box; padding:12px 16px; border-radius:12px; background:#095851; color:#fff; text-decoration:none; font-weight:600; font-size:14px; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${escapeHtml(title)}</h1>
    <p>${escapeHtml(body)}</p>
    <a href="${safeHref}">Open Hisaab</a>
  </div>
  <script>
    setTimeout(function() { window.location.replace(${safeJsUrl}); }, 150);
  </script>
</body>
</html>`;

  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function GET(request: Request): Promise<Response> {
  const reqUrl = new URL(request.url);
  const errorParam = reqUrl.searchParams.get("error");
  if (errorParam) {
    return buildHandoffPage(
      `${APP_SCHEME_CALLBACK}?error=${encodeURIComponent(errorParam)}`,
      true
    );
  }

  try {
    const auth = getAuth();
    const session = await auth.api.getSession({
      headers: request.headers,
    });
    const token = session?.session?.token;
    if (!token) {
      return buildHandoffPage(
        `${APP_SCHEME_CALLBACK}?error=no_session`,
        true
      );
    }

    return buildHandoffPage(
      `${APP_SCHEME_CALLBACK}?token=${encodeURIComponent(token)}`,
      false
    );
  } catch (err) {
    console.error("[mobile-callback] failed:", err);
    return buildHandoffPage(
      `${APP_SCHEME_CALLBACK}?error=session_lookup_failed`,
      true
    );
  }
}
