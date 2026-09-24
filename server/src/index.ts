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

try {
  await app.listen({ port: config.port, host: "127.0.0.1" });
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
