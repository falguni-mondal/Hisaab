import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as authSchema from "./auth-schema";
import * as appSchema from "./schema";

export const fullSchema = {
  ...authSchema,
  ...appSchema,
};

/**
 * Creates a stateless per-request Neon HTTP Drizzle client.
 * Required on Cloudflare Workers (`workerd`) where module-scope WebSocket Pools
 * fail cross-request I/O isolation and read env before secrets are bound.
 */
export function getDb() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error(
      "DATABASE_URL is missing in Worker runtime secrets. Add it as a Secret in Cloudflare Workers Settings."
    );
  }
  const sqlClient = neon(url);
  return drizzle(sqlClient, { schema: fullSchema });
}