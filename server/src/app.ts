import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import bcrypt from "bcryptjs";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { ZodError, z } from "zod";
import type { ServerConfig } from "./config.js";
import { loadConfig } from "./config.js";
import type { DatabaseAdapter, ProjectRow, UserRow } from "./db/adapter.js";
import { createDatabase } from "./db/client.js";
import { runMigrations } from "./db/migrations.js";
import { createPostgresDatabase } from "./db/postgres.js";
import { ensureDemoProject } from "./demo.js";
import {
  createEmailSender,
  emailDeliveryDiagnostic,
  type EmailSender,
} from "./email.js";
import {
  createConfirmationCode,
  createId,
  createPublicKey,
  createSessionToken,
  hashToken,
  normalizeEmail,
  sanitizeTelemetry,
  strictOrigin,
} from "./security.js";
import { decodeScreenshot } from "./screenshot.js";
import type { ScreenshotStorage } from "./storage/adapter.js";
import { createLocalScreenshotStorage } from "./storage/local.js";
import { createSupabaseScreenshotStorage } from "./storage/supabase.js";
import { startupLog } from "./startup-log.js";

const sessionCookie = "bugcue_session";
const priorities = ["Low", "Medium", "High", "Critical"] as const;
const statuses = ["New", "Investigating", "Fixed", "Closed"] as const;
const languages = ["en", "pt"] as const;
const positions = ["bottom-right", "bottom-left"] as const;
const limits = { projects: 3, reports: 100, comments: 20 } as const;
const codeTtlMs = 15 * 60 * 1000;
const codeCooldownMs = 60 * 1000;
const maxCodeAttempts = 5;
const recoveryResponse =
  "If an account exists for this email, we sent a recovery code.";
const dummyPasswordHash =
  "$2b$12$J6h.9j0OzU86EerVG2FxYe3tUDs6e1Ui50WPhM9BveMntkOK6IqWO";

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});
const registerSchema = credentialsSchema.extend({
  name: z.string().trim().min(1).max(100),
});
const emailSchema = z.object({ email: z.string().trim().email().max(254) });
const codeSchema = z.string().regex(/^\d{6}$/);
const resetPasswordSchema = emailSchema.extend({
  code: codeSchema,
  password: z.string().min(8).max(128),
});
const verificationSchema = z.object({ code: codeSchema });
const projectSchema = z.object({
  name: z.string().trim().min(1).max(120),
  url: z
    .string()
    .url()
    .max(2048)
    .refine((value) => ["http:", "https:"].includes(new URL(value).protocol)),
  language: z.enum(languages).default("en"),
  position: z.enum(positions).default("bottom-right"),
  color: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#7c5cff"),
  collectConsole: z.boolean().default(true),
  collectNetwork: z.boolean().default(true),
  active: z.boolean().default(true),
});
const reportPatchSchema = z
  .object({
    status: z.enum(statuses).optional(),
    priority: z.enum(priorities).optional(),
  })
  .refine(
    (value) => value.status !== undefined || value.priority !== undefined,
  );
const publicReportSchema = z.object({
  projectKey: z.string().min(1).max(100),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(8).max(4000),
  priority: z.enum(priorities).default("Medium"),
  screenshot: z.string().max(1_200_000).optional(),
  page: z.string().url().max(2048),
  browser: z.string().max(100).default("Unknown"),
  os: z.string().max(100).default("Unknown"),
  resolution: z.string().max(40).default("Unknown"),
  consoleErrors: z.array(z.unknown()).max(20).default([]),
  failedRequests: z.array(z.unknown()).max(20).default([]),
});
const reportListSchema = z.object({
  projectId: z.string().min(1).max(100).optional(),
  status: z.enum(statuses).optional(),
  priority: z.enum(priorities).optional(),
  search: z.string().trim().max(200).optional(),
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
  sort: z.enum(["newest", "oldest", "priority"]).default("newest"),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

function publicUser(user: UserRow) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    emailVerifiedAt: user.emailVerifiedAt,
    createdAt: user.createdAt,
  };
}

function publicProject(project: ProjectRow) {
  const { ownerId: _ownerId, ...value } = project;
  void _ownerId;
  return value;
}

function setSessionCookie(
  reply: FastifyReply,
  token: string,
  config: ServerConfig,
) {
  reply.setCookie(sessionCookie, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: config.production,
    priority: "high",
    maxAge: Math.floor(config.sessionTtlMs / 1000),
  });
}

async function authenticatedUser(
  request: FastifyRequest,
  reply: FastifyReply,
  database: DatabaseAdapter,
) {
  const token = request.cookies[sessionCookie];
  if (!token) {
    reply.code(401).send({ error: "Authentication required." });
    return undefined;
  }
  const tokenHash = hashToken(token);
  const user = await database.findSessionUser(tokenHash, new Date());
  if (!user) {
    await database.deleteSession(tokenHash);
    reply.clearCookie(sessionCookie, { path: "/" });
    reply.code(401).send({ error: "Authentication required." });
    return undefined;
  }
  return user;
}

async function ownedProject(
  database: DatabaseAdapter,
  id: string,
  ownerId: string,
) {
  return database.findOwnedProject(id, ownerId);
}

async function ownedReport(
  database: DatabaseAdapter,
  id: string,
  ownerId: string,
) {
  return database.findOwnedReport(id, ownerId);
}

function projectOrigin(url: string) {
  return new URL(url).origin;
}

function safePageUrl(value: string) {
  const url = new URL(value);
  return `${url.origin}${url.pathname}`;
}

export async function buildServer(
  options: {
    config?: ServerConfig;
    database?: DatabaseAdapter;
    screenshotStorage?: ScreenshotStorage;
    emailSender?: EmailSender;
  } = {},
) {
  const config = options.config ?? loadConfig();
  const logStartup = (stage: string) => {
    if (config.environment !== "test") {
      startupLog(stage, { host: config.host, port: config.port });
    }
  };
  logStartup("database-storage:initializing");
  const database =
    options.database ??
    (config.production
      ? createPostgresDatabase(config.databaseUrl!)
      : createDatabase(config.databasePath));
  if (!options.database && !config.production)
    runMigrations(database as ReturnType<typeof createDatabase>);
  const screenshotStorage =
    options.screenshotStorage ??
    (config.production
      ? createSupabaseScreenshotStorage({
          url: config.supabaseUrl!,
          serviceRoleKey: config.supabaseServiceRoleKey!,
          bucket: config.supabaseBucket!,
        })
      : createLocalScreenshotStorage(config.uploadDir));
  const emailSender =
    options.emailSender ??
    createEmailSender({ apiKey: config.resendApiKey, from: config.emailFrom });
  if (config.environment !== "test") {
    await ensureDemoProject(database, config.appOrigin);
  }
  logStartup("database-storage:ready");
  const app = Fastify({
    logger:
      config.environment === "test"
        ? false
        : {
            level: config.logLevel,
            redact: {
              paths: [
                "req.headers.cookie",
                "req.headers.authorization",
                "req.body.password",
                "req.body.screenshot",
                "req.body.consoleErrors",
                "req.body.failedRequests",
                "res.headers.set-cookie",
              ],
              censor: "[REDACTED]",
            },
          },
    bodyLimit: 1_500_000,
  });
  logStartup("plugins:registering");
  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "same-site" },
  });
  await app.register(rateLimit, { global: false });
  if (config.production && existsSync(config.staticDir)) {
    await app.register(fastifyStatic, {
      root: config.staticDir,
      wildcard: false,
      setHeaders(response, filePath) {
        if (basename(filePath) === "widget.js") {
          response.header("Cross-Origin-Resource-Policy", "cross-origin");
          response.header(
            "Content-Type",
            "application/javascript; charset=utf-8",
          );
        }
      },
    });
  }
  logStartup("plugins:registered");
  app.addHook("onClose", async () => {
    if (!options.database) await database.close();
  });
  app.addHook("onRequest", async (request, reply) => {
    const requestOrigin = request.headers.origin;
    const isPublic = request.url.startsWith("/api/public/");
    const isAuthenticatedMutation =
      ["POST", "PATCH", "DELETE"].includes(request.method) &&
      !isPublic &&
      (!request.url.startsWith("/api/auth/") ||
        request.url.startsWith("/api/auth/logout"));
    if (request.method === "OPTIONS") {
      const allowed = isPublic
        ? strictOrigin(requestOrigin)
        : requestOrigin === config.appOrigin;
      if (!allowed)
        return reply.code(403).send({ error: "Origin is not allowed." });
      reply
        .header("Access-Control-Allow-Origin", requestOrigin)
        .header("Access-Control-Allow-Credentials", "true")
        .header("Access-Control-Allow-Headers", "Content-Type")
        .header(
          "Access-Control-Allow-Methods",
          "GET, POST, PATCH, DELETE, OPTIONS",
        )
        .header("Vary", "Origin");
      return reply.code(204).send();
    }
    if (isAuthenticatedMutation && requestOrigin !== config.appOrigin) {
      return reply.code(403).send({ error: "Origin is not allowed." });
    }
    if (!isPublic && requestOrigin && requestOrigin !== config.appOrigin) {
      return reply.code(403).send({ error: "Origin is not allowed." });
    }
    if (!isPublic && requestOrigin === config.appOrigin) {
      reply
        .header("Access-Control-Allow-Origin", config.appOrigin)
        .header("Access-Control-Allow-Credentials", "true")
        .header("Vary", "Origin");
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ZodError) {
      return reply
        .code(400)
        .send({ error: "Invalid request.", issues: error.issues });
    }
    const failure = error as { message?: string; statusCode?: number };
    if (
      failure.message &&
      ["INVALID_SCREENSHOT", "SCREENSHOT_TOO_LARGE"].includes(failure.message)
    ) {
      return reply
        .code(failure.message === "SCREENSHOT_TOO_LARGE" ? 413 : 400)
        .send({
          error:
            failure.message === "SCREENSHOT_TOO_LARGE"
              ? "Screenshot exceeds 800 KB."
              : "Screenshot is invalid.",
        });
    }
    if (failure.message === "SCREENSHOT_STORAGE_FAILED") {
      return reply.code(503).send({
        error: "Screenshot could not be stored. Try again without it.",
      });
    }
    if (failure.statusCode && failure.statusCode < 500) {
      return reply
        .code(failure.statusCode)
        .send({ error: failure.message ?? "Request failed." });
    }
    app.log.error(error);
    return reply.code(500).send({ error: "Internal server error." });
  });

  app.get("/health", async () => ({ status: "ok" }));

  app.post(
    "/api/auth/register",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const body = registerSchema.parse(request.body);
      const email = normalizeEmail(body.email);
      const existing = await database.findUserByEmail(email);
      if (existing)
        return reply.code(409).send({ error: "Email is already registered." });
      const user = {
        id: createId("usr"),
        name: body.name,
        email,
        passwordHash: await bcrypt.hash(body.password, config.bcryptRounds),
        emailVerifiedAt: null,
        createdAt: new Date(),
      };
      await database.insertUser(user);
      return reply.code(201).send({ user: publicUser(user) });
    },
  );

  app.post(
    "/api/auth/recovery/request",
    { config: { rateLimit: { max: 3, timeWindow: "15 minutes" } } },
    async (request) => {
      const body = emailSchema.parse(request.body);
      const user = await database.findUserByEmail(normalizeEmail(body.email));
      const code = createConfirmationCode();
      const codeHash = await bcrypt.hash(code, config.bcryptRounds);
      if (user) {
        const now = new Date();
        const latest = await database.latestAccountCode(user.id, "recovery");
        if (
          !latest ||
          now.getTime() - latest.createdAt.getTime() >= codeCooldownMs
        ) {
          try {
            await emailSender.sendRecoveryCode(user.email, code);
            await database.insertAccountCode({
              id: createId("code"),
              userId: user.id,
              purpose: "recovery",
              codeHash,
              expiresAt: new Date(now.getTime() + codeTtlMs),
              attempts: 0,
              usedAt: null,
              createdAt: now,
            });
            app.log.info(
              { event: "recovery-email-sent", provider: "resend" },
              "Recovery email sent.",
            );
          } catch (error) {
            app.log.error(
              {
                event: "recovery-email-failed",
                ...emailDeliveryDiagnostic(error),
              },
              "Email delivery failed.",
            );
          }
        }
      }
      return { message: recoveryResponse };
    },
  );

  app.post(
    "/api/auth/recovery/reset",
    { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } },
    async (request, reply) => {
      const body = resetPasswordSchema.parse(request.body);
      const user = await database.findUserByEmail(normalizeEmail(body.email));
      const entry = user
        ? await database.latestAccountCode(user.id, "recovery")
        : undefined;
      const now = new Date();
      const eligible =
        entry &&
        !entry.usedAt &&
        entry.expiresAt > now &&
        entry.attempts < maxCodeAttempts;
      const valid = await bcrypt.compare(
        body.code,
        eligible ? entry.codeHash : dummyPasswordHash,
      );
      if (!user || !entry || !eligible || !valid) {
        if (entry && !entry.usedAt && entry.expiresAt > now) {
          await database.incrementCodeAttempts(entry.id);
        }
        return reply
          .code(400)
          .send({ error: "Invalid or expired recovery code." });
      }
      const updated = await database.consumeRecoveryCode(
        entry.id,
        user.id,
        await bcrypt.hash(body.password, config.bcryptRounds),
        now,
      );
      if (!updated) {
        return reply
          .code(400)
          .send({ error: "Invalid or expired recovery code." });
      }
      return { message: "Password updated. You can now sign in." };
    },
  );

  app.post(
    "/api/auth/login",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const body = credentialsSchema.parse(request.body);
      const email = normalizeEmail(body.email);
      const user = await database.findUserByEmail(email);
      const valid = await bcrypt.compare(
        body.password,
        user?.passwordHash ?? dummyPasswordHash,
      );
      if (!user || !valid)
        return reply.code(401).send({ error: "Invalid email or password." });
      const token = createSessionToken();
      const now = new Date();
      await database.insertSession({
        id: createId("ses"),
        userId: user.id,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + config.sessionTtlMs),
        createdAt: now,
      });
      setSessionCookie(reply, token, config);
      return { user: publicUser(user) };
    },
  );

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[sessionCookie];
    if (token) await database.deleteSession(hashToken(token));
    reply.clearCookie(sessionCookie, { path: "/" });
    return reply.code(204).send();
  });

  app.get("/api/auth/me", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    return { user: publicUser(user) };
  });

  app.post(
    "/api/account/email-verification/request",
    { config: { rateLimit: { max: 3, timeWindow: "15 minutes" } } },
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      if (user.emailVerifiedAt)
        return { message: "Email is already verified." };
      const now = new Date();
      const latest = await database.latestAccountCode(user.id, "verification");
      if (
        latest &&
        now.getTime() - latest.createdAt.getTime() < codeCooldownMs
      ) {
        return reply
          .code(429)
          .send({ error: "Wait before requesting another code." });
      }
      const code = createConfirmationCode();
      try {
        await emailSender.sendVerificationCode(user.email, code);
        await database.insertAccountCode({
          id: createId("code"),
          userId: user.id,
          purpose: "verification",
          codeHash: await bcrypt.hash(code, config.bcryptRounds),
          expiresAt: new Date(now.getTime() + codeTtlMs),
          attempts: 0,
          usedAt: null,
          createdAt: now,
        });
      } catch {
        app.log.error(
          { event: "verification-email-failed" },
          "Email delivery failed.",
        );
        return reply
          .code(503)
          .send({ error: "Verification email could not be sent." });
      }
      return { message: "Verification code sent." };
    },
  );

  app.post(
    "/api/account/email-verification/confirm",
    { config: { rateLimit: { max: 10, timeWindow: "15 minutes" } } },
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const body = verificationSchema.parse(request.body);
      const entry = await database.latestAccountCode(user.id, "verification");
      const now = new Date();
      const eligible =
        entry &&
        !entry.usedAt &&
        entry.expiresAt > now &&
        entry.attempts < maxCodeAttempts;
      const valid = await bcrypt.compare(
        body.code,
        eligible ? entry.codeHash : dummyPasswordHash,
      );
      if (!entry || !eligible || !valid) {
        if (entry && !entry.usedAt && entry.expiresAt > now) {
          await database.incrementCodeAttempts(entry.id);
        }
        return reply
          .code(400)
          .send({ error: "Invalid or expired verification code." });
      }
      if (!(await database.verifyEmail(entry.id, user.id, now))) {
        return reply
          .code(400)
          .send({ error: "Invalid or expired verification code." });
      }
      const updated = await database.findUserByEmail(user.email);
      return { user: publicUser(updated!) };
    },
  );

  app.get("/api/projects", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    const values = await database.listProjects(user.id);
    return { projects: values.map(publicProject) };
  });

  app.post("/api/projects", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    const body = projectSchema.parse(request.body);
    const projectCount = await database.countProjects(user.id);
    if (projectCount >= limits.projects) {
      return reply.code(409).send({
        error: `Free plan allows up to ${limits.projects} projects.`,
      });
    }
    const project = {
      id: createId("prj"),
      ownerId: user.id,
      publicKey: createPublicKey(),
      createdAt: new Date(),
      ...body,
    };
    await database.insertProject(project);
    return reply.code(201).send({ project: publicProject(project) });
  });

  app.get<{ Params: { id: string } }>(
    "/api/projects/:id",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const project = await ownedProject(database, request.params.id, user.id);
      if (!project)
        return reply.code(404).send({ error: "Project not found." });
      return { project: publicProject(project) };
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/api/projects/:id",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const existing = await ownedProject(database, request.params.id, user.id);
      if (!existing)
        return reply.code(404).send({ error: "Project not found." });
      const changes = projectSchema
        .partial()
        .refine((value) => Object.keys(value).length > 0)
        .parse(request.body);
      await database.updateProject(existing.id, user.id, changes);
      const project = await ownedProject(database, existing.id, user.id);
      return { project: publicProject(project!) };
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/projects/:id",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const existing = await ownedProject(database, request.params.id, user.id);
      if (!existing)
        return reply.code(404).send({ error: "Project not found." });
      const paths = await database.screenshotPathsForProject(existing.id);
      await screenshotStorage.delete(paths);
      await database.deleteProject(existing.id, user.id);
      return reply.code(204).send();
    },
  );

  app.get("/api/reports", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    const query = reportListSchema.parse(request.query);
    const result = await database.listReports(user.id, {
      ...query,
      offset: (query.page - 1) * query.limit,
    });
    const summary = await database.reportSummary(user.id);
    return {
      reports: result.reports,
      pagination: {
        page: query.page,
        limit: query.limit,
        total: result.total,
        hasMore: query.page * query.limit < result.total,
      },
      summary,
    };
  });

  app.get<{ Params: { id: string } }>(
    "/api/reports/:id",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const report = await ownedReport(database, request.params.id, user.id);
      if (!report) return reply.code(404).send({ error: "Report not found." });
      const reportComments = await database.listComments(report.id);
      const screenshot = await database.findScreenshot(report.id);
      return {
        report: {
          ...report,
          comments: reportComments,
          screenshotId: screenshot?.id,
        },
      };
    },
  );

  app.get<{ Params: { id: string } }>(
    "/api/reports/:id/screenshot",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const report = await ownedReport(database, request.params.id, user.id);
      if (!report) return reply.code(404).send({ error: "Report not found." });
      const file = await database.findScreenshot(report.id);
      if (!file)
        return reply.code(404).send({ error: "Screenshot not found." });
      try {
        const contents = await screenshotStorage.read(file.path);
        return reply
          .type(file.mimeType)
          .header("Cache-Control", "private, no-store")
          .header("X-Content-Type-Options", "nosniff")
          .send(contents);
      } catch {
        return reply.code(404).send({ error: "Screenshot not found." });
      }
    },
  );

  app.patch<{ Params: { id: string } }>(
    "/api/reports/:id",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const report = await ownedReport(database, request.params.id, user.id);
      if (!report) return reply.code(404).send({ error: "Report not found." });
      const changes = reportPatchSchema.parse(request.body);
      await database.updateReport(report.id, changes);
      return { report: { ...report, ...changes } };
    },
  );

  app.delete<{ Params: { id: string } }>(
    "/api/reports/:id",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const report = await ownedReport(database, request.params.id, user.id);
      if (!report) return reply.code(404).send({ error: "Report not found." });
      const paths = await database.screenshotPathsForReport(report.id);
      await screenshotStorage.delete(paths);
      await database.deleteReport(report.id);
      return reply.code(204).send();
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/reports/:id/comments",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const report = await ownedReport(database, request.params.id, user.id);
      if (!report) return reply.code(404).send({ error: "Report not found." });
      const body = z
        .object({ text: z.string().trim().min(1).max(2000) })
        .parse(request.body);
      const commentCount = await database.countComments(report.id);
      if (commentCount >= limits.comments) {
        return reply.code(409).send({
          error: `Free plan allows up to ${limits.comments} comments per report.`,
        });
      }
      const comment = {
        id: createId("com"),
        reportId: report.id,
        userId: user.id,
        text: body.text,
        createdAt: new Date(),
      };
      await database.insertComment(comment);
      return reply.code(201).send({ comment });
    },
  );

  app.get<{ Params: { publicKey: string } }>(
    "/api/public/projects/:publicKey",
    async (request, reply) => {
      const requestOrigin = strictOrigin(request.headers.origin);
      if (requestOrigin) {
        reply
          .header("Access-Control-Allow-Origin", requestOrigin)
          .header("Vary", "Origin");
      }
      const project = await database.findProjectByKey(request.params.publicKey);
      if (!project)
        return reply.code(404).send({ error: "Project not found." });
      if (!project.active)
        return reply.code(403).send({ error: "Project is paused." });
      if (!requestOrigin || requestOrigin !== projectOrigin(project.url)) {
        return reply.code(403).send({ error: "Origin is not allowed." });
      }
      return publicProject(project);
    },
  );

  app.post(
    "/api/public/reports",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const body = publicReportSchema.parse(request.body);
      const project = await database.findProjectByKey(body.projectKey);
      if (!project)
        return reply.code(404).send({ error: "Project not found." });
      if (!project.active)
        return reply.code(403).send({ error: "Project is paused." });
      const requestOrigin = strictOrigin(request.headers.origin);
      if (
        !requestOrigin ||
        requestOrigin !== projectOrigin(project.url) ||
        new URL(body.page).origin !== requestOrigin
      ) {
        return reply.code(403).send({ error: "Origin is not allowed." });
      }
      const reportCount = await database.countReports(project.id);
      if (reportCount >= limits.reports) {
        return reply.code(409).send({
          error: `Free plan allows up to ${limits.reports} reports per project.`,
        });
      }
      const decoded = body.screenshot
        ? decodeScreenshot(body.screenshot)
        : undefined;
      const report = {
        id: createId("rep"),
        projectId: project.id,
        title: body.title,
        description: body.description,
        page: safePageUrl(body.page),
        browser: body.browser,
        os: body.os,
        resolution: body.resolution,
        createdAt: new Date(),
        priority: body.priority,
        status: "New" as const,
        consoleErrors: body.consoleErrors.map(sanitizeTelemetry),
        failedRequests: body.failedRequests.map(sanitizeTelemetry),
      };
      const file = decoded ? await screenshotStorage.save(decoded) : undefined;
      try {
        await database.insertReport(
          report,
          file
            ? { ...file, reportId: report.id, createdAt: new Date() }
            : undefined,
        );
      } catch (error) {
        if (file) await screenshotStorage.delete([file.path]);
        throw error;
      }
      reply
        .header("Access-Control-Allow-Origin", requestOrigin)
        .header("Vary", "Origin");
      return reply
        .code(201)
        .send({ report: { ...report, screenshotId: file?.id } });
    },
  );

  if (config.production && existsSync(config.staticDir)) {
    app.setNotFoundHandler((request, reply) => {
      if (request.method === "GET" && !request.url.startsWith("/api/")) {
        return reply.type("text/html").sendFile("index.html");
      }
      return reply.code(404).send({ error: "Not found." });
    });
  }

  return { app, database, config };
}
