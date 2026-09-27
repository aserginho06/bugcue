import { z } from "zod";
import { resolve, sep } from "node:path";

const configSchema = z.object({
  API_PORT: z.coerce.number().int().min(1).max(65535).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).optional(),
  API_HOST: z.string().min(1).default("127.0.0.1"),
  DATABASE_PATH: z.string().min(1).default("./data/bugcue.sqlite"),
  UPLOAD_DIR: z.string().min(1).default("./data/uploads"),
  APP_ORIGIN: z.string().url().default("http://localhost:5173"),
  SESSION_TTL_HOURS: z.coerce.number().positive().default(168),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  DATABASE_URL: z.string().url().optional(),
  SUPABASE_URL: z
    .string()
    .trim()
    .url()
    .transform((value) => value.replace(/\/+$/, ""))
    .optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().trim().min(20).optional(),
  SUPABASE_BUCKET: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
    .optional(),
  RESEND_API_KEY: z.string().trim().min(10).optional(),
  EMAIL_FROM: z.string().trim().min(3).regex(/@/).optional(),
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
  databaseUrl?: string;
  supabaseUrl?: string;
  supabaseServiceRoleKey?: string;
  supabaseBucket?: string;
  resendApiKey?: string;
  emailFrom?: string;
  staticDir: string;
};

export type SafeConfigIssue = { field: string; message: string };

export function safeConfigIssues(
  error: unknown,
): SafeConfigIssue[] | undefined {
  if (!(error instanceof z.ZodError)) return undefined;
  return error.issues.map((issue) => {
    const field = issue.path.map(String).join(".") || "environment";
    let message = "Invalid value.";
    if (issue.code === "invalid_type") {
      message = `Expected ${issue.expected}.`;
    } else if (issue.code === "invalid_format") {
      message = `Invalid ${issue.format} format.`;
    } else if (issue.code === "too_small") {
      message = "Value is below the allowed minimum.";
    } else if (issue.code === "too_big") {
      message = "Value exceeds the allowed maximum.";
    } else if (issue.code === "invalid_value") {
      message = "Value is not an allowed option.";
    }
    return { field, message };
  });
}

export function loadConfig(
  environment: NodeJS.ProcessEnv = process.env,
): ServerConfig {
  const value = configSchema.parse(environment);
  if (value.NODE_ENV === "production") {
    for (const name of [
      "APP_ORIGIN",
      "DATABASE_URL",
      "SUPABASE_URL",
      "SUPABASE_SERVICE_ROLE_KEY",
      "SUPABASE_BUCKET",
      "RESEND_API_KEY",
      "EMAIL_FROM",
    ] as const) {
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
    port: value.API_PORT ?? value.PORT ?? 3001,
    host: value.API_HOST,
    databasePath: value.DATABASE_PATH,
    uploadDir,
    appOrigin: new URL(value.APP_ORIGIN).origin,
    sessionTtlMs: value.SESSION_TTL_HOURS * 60 * 60 * 1000,
    production: value.NODE_ENV === "production",
    environment: value.NODE_ENV,
    logLevel: value.LOG_LEVEL,
    bcryptRounds: 12,
    databaseUrl: value.DATABASE_URL,
    supabaseUrl: value.SUPABASE_URL,
    supabaseServiceRoleKey: value.SUPABASE_SERVICE_ROLE_KEY,
    supabaseBucket: value.SUPABASE_BUCKET,
    resendApiKey: value.RESEND_API_KEY,
    emailFrom: value.EMAIL_FROM,
    staticDir: resolve("dist"),
  };
}
