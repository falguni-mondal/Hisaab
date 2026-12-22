import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { fullSchema, getDb } from "@/db";

/**
 * Instantiates Better Auth at request time so Cloudflare Worker runtime secrets
 * (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`) are always resolved.
 */
export function getAuth() {
  const baseURL = (
    process.env.BETTER_AUTH_URL || "https://hisaab.byfalguni.com"
  ).replace(/\/+$/, "");

  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) {
    throw new Error(
      "BETTER_AUTH_SECRET is missing or shorter than 32 characters in Worker runtime secrets."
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
      autoSignIn: true,
    },
    user: {
      deleteUser: {
        enabled: true,
      },
    },
    trustedOrigins,
    plugins: [bearer()],
  });
}