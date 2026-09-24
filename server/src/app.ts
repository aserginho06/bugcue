import cookie from "@fastify/cookie";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import bcrypt from "bcryptjs";
import { and, count, desc, eq, gt } from "drizzle-orm";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import { existsSync, unlinkSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { ZodError, z } from "zod";
import type { ServerConfig } from "./config.js";
import { loadConfig } from "./config.js";
import { createDatabase, type DatabaseContext } from "./db/client.js";
import { runMigrations } from "./db/migrations.js";
import {
  comments,
  projects,
  reports,
  screenshots,
  sessions,
  users,
} from "./db/schema.js";
import {
  createId,
  createPublicKey,
  createSessionToken,
  hashToken,
  normalizeEmail,
  sanitizeTelemetry,
  strictOrigin,
} from "./security.js";
import {
  decodeScreenshot,
  safeScreenshotPath,
  saveScreenshot,
} from "./screenshot.js";

const sessionCookie = "bugcue_session";
const priorities = ["Low", "Medium", "High", "Critical"] as const;
const statuses = ["New", "Investigating", "Fixed", "Closed"] as const;
const languages = ["en", "pt"] as const;
const positions = ["bottom-right", "bottom-left"] as const;
const limits = { projects: 3, reports: 100, comments: 20 } as const;

const credentialsSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});
const registerSchema = credentialsSchema.extend({
  name: z.string().trim().min(1).max(100),
});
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

type UserRow = typeof users.$inferSelect;

function publicUser(user: UserRow) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}

function publicProject(project: typeof projects.$inferSelect) {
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
  database: DatabaseContext,
) {
  const token = request.cookies[sessionCookie];
  if (!token) {
    reply.code(401).send({ error: "Authentication required." });
    return undefined;
  }
  const tokenHash = hashToken(token);
  const rows = await database.db
    .select({ user: users })
    .from(sessions)
    .innerJoin(users, eq(sessions.userId, users.id))
    .where(
      and(
        eq(sessions.tokenHash, tokenHash),
        gt(sessions.expiresAt, new Date()),
      ),
    )
    .limit(1);
  if (!rows[0]) {
    await database.db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    reply.clearCookie(sessionCookie, { path: "/" });
    reply.code(401).send({ error: "Authentication required." });
    return undefined;
  }
  return rows[0].user;
}

async function ownedProject(
  database: DatabaseContext,
  id: string,
  ownerId: string,
) {
  const rows = await database.db
    .select()
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)))
    .limit(1);
  return rows[0];
}

async function ownedReport(
  database: DatabaseContext,
  id: string,
  ownerId: string,
) {
  const rows = await database.db
    .select({ report: reports })
    .from(reports)
    .innerJoin(projects, eq(reports.projectId, projects.id))
    .where(and(eq(reports.id, id), eq(projects.ownerId, ownerId)))
    .limit(1);
  return rows[0]?.report;
}

function projectOrigin(url: string) {
  return new URL(url).origin;
}

function removeScreenshotFiles(uploadDir: string, paths: string[]) {
  const safePaths = paths.map((path) => safeScreenshotPath(uploadDir, path));
  for (const path of safePaths) {
    if (existsSync(path)) unlinkSync(path);
  }
}

export async function buildServer(
  options: {
    config?: ServerConfig;
    database?: DatabaseContext;
  } = {},
) {
  const config = options.config ?? loadConfig();
  const database = options.database ?? createDatabase(config.databasePath);
  if (!options.database) runMigrations(database);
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
  const dummyPasswordHash = await bcrypt.hash(
    "invalid-password",
    config.bcryptRounds,
  );

  await app.register(cookie);
  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "same-site" },
  });
  await app.register(rateLimit, { global: false });
  app.addHook("onClose", async () => {
    if (!options.database) database.close();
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
      const existing = await database.db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      if (existing.length)
        return reply.code(409).send({ error: "Email is already registered." });
      const user = {
        id: createId("usr"),
        name: body.name,
        email,
        passwordHash: await bcrypt.hash(body.password, config.bcryptRounds),
        createdAt: new Date(),
      };
      await database.db.insert(users).values(user);
      return reply.code(201).send({ user: publicUser(user) });
    },
  );

  app.post(
    "/api/auth/login",
    { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const body = credentialsSchema.parse(request.body);
      const email = normalizeEmail(body.email);
      const rows = await database.db
        .select()
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      const valid = await bcrypt.compare(
        body.password,
        rows[0]?.passwordHash ?? dummyPasswordHash,
      );
      if (!rows[0] || !valid)
        return reply.code(401).send({ error: "Invalid email or password." });
      const token = createSessionToken();
      const now = new Date();
      await database.db.insert(sessions).values({
        id: createId("ses"),
        userId: rows[0].id,
        tokenHash: hashToken(token),
        expiresAt: new Date(now.getTime() + config.sessionTtlMs),
        createdAt: now,
      });
      setSessionCookie(reply, token, config);
      return { user: publicUser(rows[0]) };
    },
  );

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[sessionCookie];
    if (token)
      await database.db
        .delete(sessions)
        .where(eq(sessions.tokenHash, hashToken(token)));
    reply.clearCookie(sessionCookie, { path: "/" });
    return reply.code(204).send();
  });

  app.get("/api/auth/me", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    return { user: publicUser(user) };
  });

  app.get("/api/projects", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    const values = await database.db
      .select()
      .from(projects)
      .where(eq(projects.ownerId, user.id))
      .orderBy(desc(projects.createdAt));
    return { projects: values.map(publicProject) };
  });

  app.post("/api/projects", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    const body = projectSchema.parse(request.body);
    const [{ value: projectCount }] = await database.db
      .select({ value: count() })
      .from(projects)
      .where(eq(projects.ownerId, user.id));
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
    await database.db.insert(projects).values(project);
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
      await database.db
        .update(projects)
        .set(changes)
        .where(
          and(eq(projects.id, existing.id), eq(projects.ownerId, user.id)),
        );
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
      const files = await database.db
        .select({ path: screenshots.path })
        .from(screenshots)
        .innerJoin(reports, eq(screenshots.reportId, reports.id))
        .where(eq(reports.projectId, existing.id));
      removeScreenshotFiles(
        config.uploadDir,
        files.map((file) => file.path),
      );
      database.sqlite.transaction(() => {
        database.db
          .delete(projects)
          .where(
            and(eq(projects.id, existing.id), eq(projects.ownerId, user.id)),
          )
          .run();
      })();
      return reply.code(204).send();
    },
  );

  app.get("/api/reports", async (request, reply) => {
    const user = await authenticatedUser(request, reply, database);
    if (!user) return;
    const values = await database.db
      .select({ report: reports })
      .from(reports)
      .innerJoin(projects, eq(reports.projectId, projects.id))
      .where(eq(projects.ownerId, user.id))
      .orderBy(desc(reports.createdAt));
    return { reports: values.map((value) => value.report) };
  });

  app.get<{ Params: { id: string } }>(
    "/api/reports/:id",
    async (request, reply) => {
      const user = await authenticatedUser(request, reply, database);
      if (!user) return;
      const report = await ownedReport(database, request.params.id, user.id);
      if (!report) return reply.code(404).send({ error: "Report not found." });
      const reportComments = await database.db
        .select()
        .from(comments)
        .where(eq(comments.reportId, report.id));
      const screenshot = await database.db
        .select({ id: screenshots.id })
        .from(screenshots)
        .where(eq(screenshots.reportId, report.id))
        .limit(1);
      return {
        report: {
          ...report,
          comments: reportComments,
          screenshotId: screenshot[0]?.id,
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
      const files = await database.db
        .select()
        .from(screenshots)
        .where(eq(screenshots.reportId, report.id))
        .limit(1);
      if (!files[0])
        return reply.code(404).send({ error: "Screenshot not found." });
      let path: string;
      try {
        path = safeScreenshotPath(config.uploadDir, files[0].path);
      } catch {
        return reply.code(404).send({ error: "Screenshot not found." });
      }
      return reply
        .type(files[0].mimeType)
        .header("Cache-Control", "private, no-store")
        .header("X-Content-Type-Options", "nosniff")
        .send(await readFile(path));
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
      await database.db
        .update(reports)
        .set(changes)
        .where(eq(reports.id, report.id));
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
      const files = await database.db
        .select({ path: screenshots.path })
        .from(screenshots)
        .where(eq(screenshots.reportId, report.id));
      removeScreenshotFiles(
        config.uploadDir,
        files.map((file) => file.path),
      );
      database.sqlite.transaction(() => {
        database.db.delete(reports).where(eq(reports.id, report.id)).run();
      })();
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
      const [{ value: commentCount }] = await database.db
        .select({ value: count() })
        .from(comments)
        .where(eq(comments.reportId, report.id));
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
      await database.db.insert(comments).values(comment);
      return reply.code(201).send({ comment });
    },
  );

  app.get<{ Params: { publicKey: string } }>(
    "/api/public/projects/:publicKey",
    async (request, reply) => {
      const values = await database.db
        .select()
        .from(projects)
        .where(eq(projects.publicKey, request.params.publicKey))
        .limit(1);
      const project = values[0];
      if (!project)
        return reply.code(404).send({ error: "Project not found." });
      if (!project.active)
        return reply.code(403).send({ error: "Project is paused." });
      const requestOrigin = strictOrigin(request.headers.origin);
      if (!requestOrigin || requestOrigin !== projectOrigin(project.url)) {
        return reply.code(403).send({ error: "Origin is not allowed." });
      }
      reply
        .header("Access-Control-Allow-Origin", requestOrigin)
        .header("Vary", "Origin");
      return publicProject(project);
    },
  );

  app.post(
    "/api/public/reports",
    { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } },
    async (request, reply) => {
      const body = publicReportSchema.parse(request.body);
      const values = await database.db
        .select()
        .from(projects)
        .where(eq(projects.publicKey, body.projectKey))
        .limit(1);
      const project = values[0];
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
      const [{ value: reportCount }] = await database.db
        .select({ value: count() })
        .from(reports)
        .where(eq(reports.projectId, project.id));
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
        page: body.page,
        browser: body.browser,
        os: body.os,
        resolution: body.resolution,
        createdAt: new Date(),
        priority: body.priority,
        status: "New" as const,
        consoleErrors: body.consoleErrors.map(sanitizeTelemetry),
        failedRequests: body.failedRequests.map(sanitizeTelemetry),
      };
      const file = decoded
        ? saveScreenshot(config.uploadDir, decoded)
        : undefined;
      try {
        database.sqlite.transaction(() => {
          database.db.insert(reports).values(report).run();
          if (file) {
            database.db
              .insert(screenshots)
              .values({ ...file, reportId: report.id, createdAt: new Date() })
              .run();
          }
        })();
      } catch (error) {
        if (file) unlinkSync(file.path);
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

  return { app, database, config };
}
