import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer, emailOTP } from "better-auth/plugins";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { fullSchema, getDb } from "@/db";
import { sendHisaabOtpEmail } from "@/lib/email-sender";

/**
 * Reads an env var from `process.env` first, then falls back to Cloudflare Worker
 * runtime bindings (`getCloudflareContext().env`, which covers `.dev.vars` in local
 * dev and `wrangler secret put` in production).
 */
export function readServerEnv(key: string): string | undefined {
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

/**
 * Instantiates Better Auth at request time so Cloudflare Worker runtime secrets
 * (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `RESEND_API_KEY`,
 * `EMAIL_FROM`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) are always resolved.
 */
export function getAuth() {
  const defaultBaseUrl =
    process.env.NODE_ENV === "development"
      ? "http://localhost:3000"
      : "https://hisaab.byfalguni.com";

  const baseURL = (
    process.env.BETTER_AUTH_URL?.trim() ||
    (process.env.NODE_ENV === "development"
      ? defaultBaseUrl
      : readServerEnv("BETTER_AUTH_URL") || defaultBaseUrl)
  ).replace(/\/+$/, "");

  const secret = readServerEnv("BETTER_AUTH_SECRET");
  if (!secret || secret.length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET is missing or shorter than 32 characters in Worker runtime secrets."
    );
  }

  const googleClientId = readServerEnv("GOOGLE_CLIENT_ID");
  const googleClientSecret = readServerEnv("GOOGLE_CLIENT_SECRET");

  if (!googleClientId || !googleClientSecret) {
    console.warn(
      "[auth] Google OAuth provider not registered: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is missing in .env.local / .dev.vars / Worker secrets."
    );
  }

  const trustedOrigins = Array.from(
    new Set([
      "http://localhost:3000",
      "https://hisaab.byfalguni.com",
      "https://hisaab.falgunimondal-job-388.workers.dev",
      "capacitor://localhost",
      "https://localhost",
      "http://localhost",
      baseURL,
    ])
  );

  return betterAuth({
    baseURL,
    secret,
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      schema: fullSchema,
    }),
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      autoSignIn: true,
    },
    emailVerification: {
      autoSignInAfterVerification: true,
      sendOnSignUp: true,
      sendOnSignIn: true,
    },
    ...(googleClientId && googleClientSecret
      ? {
          socialProviders: {
            google: {
              clientId: googleClientId,
              clientSecret: googleClientSecret,
            },
          },
        }
      : {}),
    user: {
      deleteUser: {
        enabled: true,
      },
    },
    trustedOrigins,
    plugins: [
      bearer(),
      emailOTP({
        otpLength: 6,
        expiresIn: 600, // 10 minutes
        allowedAttempts: 5,
        overrideDefaultEmailVerification: true,
        sendVerificationOnSignUp: true,
        async sendVerificationOTP({ email, otp, type }) {
          await sendHisaabOtpEmail({ to: email, otp, type });
        },
      }),
    ],
  });
}
