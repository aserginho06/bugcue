import "dotenv/config";
import type { FastifyInstance } from "fastify";
import { resolve } from "node:path";
import { buildServer } from "./app.js";
import { loadConfig, safeConfigIssues } from "./config.js";
import { safeErrorName, startupLog } from "./startup-log.js";

let app: FastifyInstance | undefined;
let shuttingDown = false;

async function shutdown(stage: string, exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  startupLog(stage);
  process.exitCode = exitCode;
  if (app) await app.close();
}

process.once("SIGINT", () => void shutdown("signal:SIGINT"));
process.once("SIGTERM", () => void shutdown("signal:SIGTERM"));
process.once("uncaughtException", (error) => {
  startupLog("error:uncaughtException", { error: safeErrorName(error) });
  void shutdown("shutdown:uncaughtException", 1);
});
process.once("unhandledRejection", (error) => {
  startupLog("error:unhandledRejection", { error: safeErrorName(error) });
  void shutdown("shutdown:unhandledRejection", 1);
});

try {
  startupLog("config:loading");
  const loaded = loadConfig();
  const config = {
    ...loaded,
    databasePath: resolve(loaded.databasePath),
    uploadDir: resolve(loaded.uploadDir),
  };
  startupLog("config:loaded", { host: config.host, port: config.port });
  startupLog("server:building", { host: config.host, port: config.port });
  ({ app } = await buildServer({ config }));
  startupLog("server:built", { host: config.host, port: config.port });
  startupLog("listen:starting", { host: config.host, port: config.port });
  await app.listen({ port: config.port, host: config.host });
  startupLog("listen:ready", { host: config.host, port: config.port });
} catch (error) {
  startupLog("error:startup", {
    error: safeErrorName(error),
    configIssues: safeConfigIssues(error),
  });
  await shutdown("shutdown:startup", 1);
}
