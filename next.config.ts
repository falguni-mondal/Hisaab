import type { NextConfig } from "next";
import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";

const isMobileBuild = process.env.BUILD_TARGET === "mobile";

const nextConfig: NextConfig = {
  ...(isMobileBuild
    ? {
        output: "export",
        images: { unoptimized: true },
      }
    : {}),
};

if (!isMobileBuild && process.env.NODE_ENV === "development") {
  initOpenNextCloudflareForDev();
}

export default nextConfig;