import { spawnSync } from "node:child_process";
import process from "node:process";

const result = spawnSync(
  process.execPath,
  ["node_modules/playwright/cli.js", "install", "chromium-headless-shell"],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT: "120000",
    },
  },
);

process.exit(result.status ?? 1);
