const ALLOWED_ORIGINS = new Set<string>([
  "http://localhost:3000",
  "https://hisaab.byfalguni.com",
  "https://hisaab.falgunimondal-job-388.workers.dev",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost",
]);

function resolveAllowedOrigin(request: Request): string | null {
  const origin = request.headers.get("origin");
  if (!origin) return null;
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  const configuredBase = process.env.BETTER_AUTH_URL?.replace(/\/+$/, "");
  if (configuredBase && origin === configuredBase) return origin;
  return null;
}

export function buildCorsHeaders(request: Request): Headers {
  const headers = new Headers();
  const allowedOrigin = resolveAllowedOrigin(request);

  if (allowedOrigin) {
    headers.set("Access-Control-Allow-Origin", allowedOrigin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set("Vary", "Origin");
  }

  headers.set("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, X-Requested-With"
  );
  headers.set("Access-Control-Expose-Headers", "set-auth-token");
  return headers;
}

export function withCors(response: Response, request: Request): Response {
  const corsHeaders = buildCorsHeaders(request);
  const merged = new Headers(response.headers);
  corsHeaders.forEach((value, key) => {
    merged.set(key, value);
  });

  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers: merged,
  });
}

export function corsPreflight(request: Request): Response {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(request),
  });
}