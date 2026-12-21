import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";

const rootDir = process.cwd();
const apiDir = path.join(rootDir, "src", "app", "api");
const backupDir = path.join(rootDir, ".api-backup-mobile");
const nextCacheDir = path.join(rootDir, ".next");

const apiBaseUrl =
  process.env.NEXT_PUBLIC_API_BASE_URL || "https://hisaab.byfalguni.com";

if (fs.existsSync(backupDir)) {
  console.error(
    "[build-mobile] Found leftover .api-backup-mobile directory. Restoring or aborting to prevent data loss."
  );
  process.exit(1);
}

let movedApi = false;

try {
  if (fs.existsSync(nextCacheDir)) {
    fs.rmSync(nextCacheDir, { recursive: true, force: true });
  }

  if (fs.existsSync(apiDir)) {
    fs.renameSync(apiDir, backupDir);
    movedApi = true;
    console.log("[build-mobile] Temporarily moved src/app/api for static export.");
  }

  const npxCmd = process.platform === "win32" ? "npx.cmd" : "npx";
  const result = spawnSync(npxCmd, ["next", "build"], {
    cwd: rootDir,
    stdio: "inherit",
    shell: process.platform === "win32",
    env: {
      ...process.env,
      BUILD_TARGET: "mobile",
      NEXT_PUBLIC_API_BASE_URL: apiBaseUrl,
    },
  });

  if (result.status !== 0) {
    process.exitCode = result.status ?? 1;
  } else {
    console.log(
      `[build-mobile] Static mobile bundle ready in /out (API: ${apiBaseUrl}).`
    );
  }
} finally {
  if (movedApi && fs.existsSync(backupDir)) {
    fs.renameSync(backupDir, apiDir);
    console.log("[build-mobile] Restored src/app/api.");
  }
}