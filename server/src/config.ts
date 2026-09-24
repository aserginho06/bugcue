import { z } from "zod";
import { resolve, sep } from "node:path";

const configSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  API_HOST: z.string().min(1).default("127.0.0.1"),
  DATABASE_PATH: z.string().min(1).default("./data/bugcue.sqlite"),
  UPLOAD_DIR: z.string().min(1).default("./data/uploads"),
  APP_ORIGIN: z.string().url().default("http://localhost:5173"),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(168),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export type ServerConfig = {
  port: number;
  host: string;
  databasePath: string;
  uploadDir: string;
  appOrigin: string;
  sessionTtlMs: number;
  production: boolean;
  environment: "development" | "test" | "production";
  logLevel: "fatal" | "error" | "warn" | "info" | "debug" | "trace" | "silent";
  bcryptRounds: number;
};

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  const value = configSchema.parse(environment);
  if (value.NODE_ENV === "production") {
    for (const name of ["APP_ORIGIN", "DATABASE_PATH", "UPLOAD_DIR"] as const) {
      if (!environment[name]) {
        throw new Error(`${name} is required in production.`);
      }
    }
  }
  const uploadDir = resolve(value.UPLOAD_DIR);
  const publicDir = `${resolve("public")}${sep}`;
  if (`${uploadDir}${sep}`.startsWith(publicDir)) {
    throw new Error("UPLOAD_DIR must be outside the public directory.");
  }
  return {
    port: value.API_PORT,
    host: value.API_HOST,
    databasePath: value.DATABASE_PATH,
    uploadDir,
    appOrigin: new URL(value.APP_ORIGIN).origin,
    sessionTtlMs: value.SESSION_TTL_HOURS * 60 * 60 * 1000,
    production: value.NODE_ENV === "production",
    environment: value.NODE_ENV,
    logLevel: value.LOG_LEVEL,
    bcryptRounds: 12,
  };
}
