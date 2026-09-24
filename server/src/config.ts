import { z } from "zod";
import { resolve, sep } from "node:path";

const configSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_PATH: z.string().min(1).default("./data/bugcue.sqlite"),
  UPLOAD_DIR: z.string().min(1).default("./data/uploads"),
  APP_ORIGIN: z.string().url().default("http://localhost:5173"),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(168),
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export type ServerConfig = {
  port: number;
  databasePath: string;
  uploadDir: string;
  appOrigin: string;
  sessionTtlMs: number;
  production: boolean;
  bcryptRounds: number;
};

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  const value = configSchema.parse(environment);
  const uploadDir = resolve(value.UPLOAD_DIR);
  const publicDir = `${resolve("public")}${sep}`;
  if (`${uploadDir}${sep}`.startsWith(publicDir)) {
    throw new Error("UPLOAD_DIR must be outside the public directory.");
  }
  return {
    port: value.API_PORT,
    databasePath: value.DATABASE_PATH,
    uploadDir,
    appOrigin: new URL(value.APP_ORIGIN).origin,
    sessionTtlMs: value.SESSION_TTL_HOURS * 60 * 60 * 1000,
    production: value.NODE_ENV === "production",
    bcryptRounds: 12,
  };
}
