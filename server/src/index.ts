import "dotenv/config";
import { resolve } from "node:path";
import { buildServer } from "./app.js";
import { loadConfig } from "./config.js";

const loaded = loadConfig();
const config = {
  ...loaded,
  databasePath: resolve(loaded.databasePath),
  uploadDir: resolve(loaded.uploadDir),
};
const { app } = await buildServer({ config });

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  app.log.info({ signal }, "Shutting down");
  await app.close();
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

try {
  await app.listen({ port: config.port, host: config.host });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
