import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";
import { corsPreflight, withCors } from "@/lib/cors";

const handler = toNextJsHandler(auth);

export async function GET(request: Request) {
  const res = await handler.GET(request);
  return withCors(res, request);
}

export async function POST(request: Request) {
  const res = await handler.POST(request);
  return withCors(res, request);
}

export async function OPTIONS(request: Request) {
  return corsPreflight(request);
}