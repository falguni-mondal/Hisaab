import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { db } from "@/db";

const baseURL = (
  process.env.BETTER_AUTH_URL || "https://hisaab.byfalguni.com"
).replace(/\/+$/, "");

const trustedOrigins = Array.from(
  new Set([
    "http://localhost:3000",
    "https://hisaab.byfalguni.com",
    "https://hisaab.falgunimondal-job-388.workers.dev",
    "capacitor://localhost",
    "https://localhost",
    baseURL,
  ])
);

export const auth = betterAuth({
  baseURL,
  database: drizzleAdapter(db, { provider: "pg" }),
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