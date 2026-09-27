import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildServer } from "../src/app.js";
import { createDatabase, type DatabaseContext } from "../src/db/client.js";
import { runMigrations } from "../src/db/migrations.js";
import {
  accountCodes,
  comments,
  projects,
  reports,
  screenshots,
  sessions,
  users,
} from "../src/db/schema.js";
import { eq } from "drizzle-orm";
import { createId } from "../src/security.js";
import { createLocalScreenshotStorage } from "../src/storage/local.js";
import { ensureDemoProject } from "../src/demo.js";

const appOrigin = "http://dashboard.test";
const widgetOrigin = "https://client.example";

describe("BugCue server", () => {
  let temporaryDirectory: string;
  let database: DatabaseContext;
  let server: Awaited<ReturnType<typeof buildServer>>;
  let recoveryCode: string | undefined;
  let verificationCode: string | undefined;

  beforeEach(async () => {
    temporaryDirectory = mkdtempSync(join(tmpdir(), "bugcue-server-"));
    database = createDatabase(":memory:");
    runMigrations(database);
    server = await buildServer({
      database,
      emailSender: {
        sendRecoveryCode: async (_email, code) => {
          recoveryCode = code;
        },
        sendVerificationCode: async (_email, code) => {
          verificationCode = code;
        },
      },
      config: {
        port: 3001,
        host: "127.0.0.1",
        databasePath: ":memory:",
        uploadDir: join(temporaryDirectory, "uploads"),
        appOrigin,
        sessionTtlMs: 60 * 60 * 1000,
        production: false,
        environment: "test",
        logLevel: "silent",
        bcryptRounds: 4,
        staticDir: join(temporaryDirectory, "dist"),
      },
    });
  });

  async function requestRecovery(email = "owner@example.com") {
    return server.app.inject({
      method: "POST",
      url: "/api/auth/recovery/request",
      payload: { email },
    });
  }

  async function resetPassword(
    code: string,
    email = "owner@example.com",
    password = "new-password-123",
  ) {
    return server.app.inject({
      method: "POST",
      url: "/api/auth/recovery/reset",
      payload: { email, code, password },
    });
  }

  afterEach(async () => {
    await server.app.close();
    database.close();
    rmSync(temporaryDirectory, { recursive: true, force: true });
  });

  async function register(
    email = "owner@example.com",
    password = "password123",
  ) {
    return server.app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { name: "Owner", email, password },
    });
  }

  async function login(email = "owner@example.com", password = "password123") {
    const response = await server.app.inject({
      method: "POST",
      url: "/api/auth/login",
      payload: { email, password },
    });
    return {
      response,
      cookie: String(response.headers["set-cookie"] ?? "").split(";", 1)[0],
    };
  }

  async function authenticated(email = "owner@example.com") {
    await register(email);
    return (await login(email)).cookie;
  }

  async function createProject(
    cookie: string,
    overrides: Record<string, unknown> = {},
  ) {
    const response = await server.app.inject({
      method: "POST",
      url: "/api/projects",
      headers: { cookie, origin: appOrigin },
      payload: {
        name: "Client site",
        url: `${widgetOrigin}/allowed/path`,
        language: "en",
        position: "bottom-right",
        color: "#7c5cff",
        collectConsole: true,
        collectNetwork: true,
        active: true,
        ...overrides,
      },
    });
    expect(response.statusCode).toBe(201);
    return response.json().project as {
      id: string;
      publicKey: string;
      url: string;
    };
  }

  function publicReport(projectKey: string, screenshot?: string) {
    return {
      projectKey,
      title: "Checkout failed",
      description: "The checkout button did not respond.",
      priority: "High",
      screenshot,
      page: `${widgetOrigin}/checkout?secret=value`,
      browser: "Chrome",
      os: "Windows",
      resolution: "1440 x 900",
      consoleErrors: ["user@example.com password=hunter2"],
      failedRequests: ["GET https://client.example/api?token=secret — 500"],
    };
  }

  it("registers, normalizes email, logs in, reports the session and logs out", async () => {
    const registration = await register(" Owner@Example.COM ");
    expect(registration.statusCode).toBe(201);
    expect(registration.json().user.email).toBe("owner@example.com");
    expect(registration.body).not.toContain("passwordHash");
    const { response, cookie } = await login();
    expect(response.statusCode).toBe(200);
    expect(cookie).toContain("bugcue_session=");
    expect(response.headers["set-cookie"]).toContain("HttpOnly");
    expect(response.headers["set-cookie"]).toContain("SameSite=Lax");
    const stored = await database.db.select().from(sessions);
    expect(stored[0].tokenHash).not.toBe(cookie.split("=")[1]);
    const me = await server.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie },
    });
    expect(me.statusCode).toBe(200);
    const logout = await server.app.inject({
      method: "POST",
      url: "/api/auth/logout",
      headers: { cookie, origin: appOrigin },
    });
    expect(logout.statusCode).toBe(204);
    const afterLogout = await server.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it("rejects expired sessions", async () => {
    const cookie = await authenticated();
    await database.db.update(sessions).set({ expiresAt: new Date(0) });
    const response = await server.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie },
    });
    expect(response.statusCode).toBe(401);
  });

  it("rejects duplicate email and invalid passwords", async () => {
    expect((await register()).statusCode).toBe(201);
    expect((await register("OWNER@example.com")).statusCode).toBe(409);
    expect((await register("new@example.com", "short")).statusCode).toBe(400);
    expect(
      (await login("missing@example.com", "password123")).response.json(),
    ).toEqual({
      error: "Invalid email or password.",
    });
    expect(
      (await login("owner@example.com", "wrongpass")).response.json(),
    ).toEqual({
      error: "Invalid email or password.",
    });
  });

  it("rate limits authentication attempts", async () => {
    const statuses = [];
    for (let index = 0; index < 6; index += 1) {
      statuses.push(
        (await login("missing@example.com", "password123")).response.statusCode,
      );
    }
    expect(statuses.at(-1)).toBe(429);
  });

  it("returns the same recovery response for existing and unknown emails", async () => {
    await register();
    const existing = await requestRecovery();
    const missing = await requestRecovery("missing@example.com");
    expect(existing.statusCode).toBe(200);
    expect(missing.statusCode).toBe(200);
    expect(existing.json()).toEqual(missing.json());
    expect(existing.json().message).toBe(
      "If an account exists for this email, we sent a recovery code.",
    );
  });

  it("resets a password once and invalidates existing sessions", async () => {
    await register();
    const { cookie } = await login();
    await requestRecovery();
    expect(recoveryCode).toMatch(/^\d{6}$/);
    const storedCode = (await database.db.select().from(accountCodes))[0];
    expect(storedCode.codeHash).not.toBe(recoveryCode);
    expect((await resetPassword(recoveryCode!)).statusCode).toBe(200);
    expect((await resetPassword(recoveryCode!)).statusCode).toBe(400);
    expect((await login()).response.statusCode).toBe(401);
    expect(
      (await login("owner@example.com", "new-password-123")).response
        .statusCode,
    ).toBe(200);
    const oldSession = await server.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie },
    });
    expect(oldSession.statusCode).toBe(401);
  });

  it("rejects invalid and expired recovery codes", async () => {
    await register();
    await requestRecovery();
    expect((await resetPassword("111111")).statusCode).toBe(400);
    await database.db
      .update(accountCodes)
      .set({ expiresAt: new Date(0) })
      .where(eq(accountCodes.purpose, "recovery"));
    expect((await resetPassword(recoveryCode!)).statusCode).toBe(400);
  });

  it("verifies email once and persists its status", async () => {
    const cookie = await authenticated();
    const requested = await server.app.inject({
      method: "POST",
      url: "/api/account/email-verification/request",
      headers: { cookie, origin: appOrigin },
    });
    expect(requested.statusCode).toBe(200);
    expect(verificationCode).toMatch(/^\d{6}$/);
    const confirmed = await server.app.inject({
      method: "POST",
      url: "/api/account/email-verification/confirm",
      headers: { cookie, origin: appOrigin },
      payload: { code: verificationCode },
    });
    expect(confirmed.statusCode).toBe(200);
    expect(confirmed.json().user.emailVerifiedAt).toBeTruthy();
    const reused = await server.app.inject({
      method: "POST",
      url: "/api/account/email-verification/confirm",
      headers: { cookie, origin: appOrigin },
      payload: { code: verificationCode },
    });
    expect(reused.statusCode).toBe(400);
    const me = await server.app.inject({
      method: "GET",
      url: "/api/auth/me",
      headers: { cookie },
    });
    expect(me.json().user.emailVerifiedAt).toBeTruthy();
  });

  it("rejects expired verification codes and enforces resend cooldown", async () => {
    const cookie = await authenticated();
    const headers = { cookie, origin: appOrigin };
    expect(
      (
        await server.app.inject({
          method: "POST",
          url: "/api/account/email-verification/request",
          headers,
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await server.app.inject({
          method: "POST",
          url: "/api/account/email-verification/request",
          headers,
        })
      ).statusCode,
    ).toBe(429);
    await database.db
      .update(accountCodes)
      .set({ expiresAt: new Date(0) })
      .where(eq(accountCodes.purpose, "verification"));
    const expired = await server.app.inject({
      method: "POST",
      url: "/api/account/email-verification/confirm",
      headers,
      payload: { code: verificationCode },
    });
    expect(expired.statusCode).toBe(400);
  });

  it("rejects authenticated routes without a session", async () => {
    const response = await server.app.inject({
      method: "GET",
      url: "/api/projects",
    });
    expect(response.statusCode).toBe(401);
  });

  it("rejects missing or different origins on authenticated mutations", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    for (const origin of [undefined, "https://attacker.test"]) {
      const headers = origin ? { cookie, origin } : { cookie };
      const created = await server.app.inject({
        method: "POST",
        url: "/api/projects",
        headers,
        payload: {
          name: "Blocked project",
          url: widgetOrigin,
          language: "en",
          position: "bottom-right",
          color: "#7c5cff",
          collectConsole: true,
          collectNetwork: true,
          active: true,
        },
      });
      expect(created.statusCode).toBe(403);
      const updated = await server.app.inject({
        method: "PATCH",
        url: `/api/projects/${project.id}`,
        headers,
        payload: { name: "Blocked update" },
      });
      expect(updated.statusCode).toBe(403);
      const removed = await server.app.inject({
        method: "DELETE",
        url: `/api/projects/${project.id}`,
        headers,
      });
      expect(removed.statusCode).toBe(403);
      const logout = await server.app.inject({
        method: "POST",
        url: "/api/auth/logout",
        headers,
      });
      expect(logout.statusCode).toBe(403);
    }
  });

  it("supports project CRUD", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    expect(project.url).toBe(`${widgetOrigin}/allowed/path`);
    const list = await server.app.inject({
      method: "GET",
      url: "/api/projects",
      headers: { cookie },
    });
    expect(list.json().projects).toHaveLength(1);
    const updated = await server.app.inject({
      method: "PATCH",
      url: `/api/projects/${project.id}`,
      headers: { cookie, origin: appOrigin },
      payload: { name: "Updated site", active: false },
    });
    expect(updated.json().project).toMatchObject({
      name: "Updated site",
      active: false,
    });
    const removed = await server.app.inject({
      method: "DELETE",
      url: `/api/projects/${project.id}`,
      headers: { cookie, origin: appOrigin },
    });
    expect(removed.statusCode).toBe(204);
    const missing = await server.app.inject({
      method: "GET",
      url: `/api/projects/${project.id}`,
      headers: { cookie },
    });
    expect(missing.statusCode).toBe(404);
  });

  it("prevents user A from accessing user B projects and reports", async () => {
    const cookieA = await authenticated("a@example.com");
    const project = await createProject(cookieA);
    const createdReport = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey),
    });
    const reportId = createdReport.json().report.id;
    const cookieB = await authenticated("b@example.com");
    const searched = await server.app.inject({
      method: "GET",
      url: "/api/reports?search=checkout",
      headers: { cookie: cookieB },
    });
    expect(searched.json().reports).toHaveLength(0);
    expect(
      (
        await server.app.inject({
          method: "GET",
          url: `/api/projects/${project.id}`,
          headers: { cookie: cookieB },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await server.app.inject({
          method: "DELETE",
          url: `/api/projects/${project.id}`,
          headers: { cookie: cookieB, origin: appOrigin },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await server.app.inject({
          method: "GET",
          url: `/api/reports/${reportId}`,
          headers: { cookie: cookieB },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await server.app.inject({
          method: "PATCH",
          url: `/api/reports/${reportId}`,
          headers: { cookie: cookieB, origin: appOrigin },
          payload: { status: "Closed" },
        })
      ).statusCode,
    ).toBe(404);
    expect(
      (
        await server.app.inject({
          method: "DELETE",
          url: `/api/reports/${reportId}`,
          headers: { cookie: cookieB, origin: appOrigin },
        })
      ).statusCode,
    ).toBe(404);
  });

  it("filters, searches, sorts and paginates owned reports", async () => {
    const cookie = await authenticated();
    const firstProject = await createProject(cookie, { name: "First" });
    const secondProject = await createProject(cookie, { name: "Second" });
    const fixtures = [
      [
        "Alpha title",
        "Login button broke",
        `${widgetOrigin}/login`,
        "New",
        "Low",
        firstProject.id,
        "2026-01-01T10:00:00Z",
      ],
      [
        "Beta",
        "Checkout phrase here",
        `${widgetOrigin}/checkout`,
        "Investigating",
        "Critical",
        firstProject.id,
        "2026-01-02T10:00:00Z",
      ],
      [
        "Gamma",
        "Resolved item",
        `${widgetOrigin}/products/123`,
        "Fixed",
        "High",
        secondProject.id,
        "2026-01-03T10:00:00Z",
      ],
      [
        "Delta",
        "Closed item",
        `${widgetOrigin}/archive`,
        "Closed",
        "Medium",
        secondProject.id,
        "2026-01-04T10:00:00Z",
      ],
      [
        "Epsilon",
        "Newest item",
        `${widgetOrigin}/newest`,
        "New",
        "High",
        firstProject.id,
        "2026-01-05T10:00:00Z",
      ],
    ] as const;
    const ids: string[] = [];
    for (const [
      title,
      description,
      page,
      status,
      priority,
      projectId,
      date,
    ] of fixtures) {
      const id = createId("rep");
      ids.push(id);
      await database.insertReport({
        id,
        projectId,
        title,
        description,
        page,
        browser: "Chrome",
        os: "Windows",
        resolution: "1440 x 900",
        createdAt: new Date(date),
        priority,
        status,
        consoleErrors: [],
        failedRequests: [],
      });
    }
    const list = async (query: Record<string, string | number>) => {
      const search = new URLSearchParams(
        Object.entries(query).map(([key, value]) => [key, String(value)]),
      );
      const response = await server.app.inject({
        method: "GET",
        url: `/api/reports?${search}`,
        headers: { cookie },
      });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    expect((await list({ projectId: secondProject.id })).pagination.total).toBe(
      2,
    );
    expect(
      (await list({ status: "Fixed" })).reports.map(
        (item: { title: string }) => item.title,
      ),
    ).toEqual(["Gamma"]);
    expect((await list({ priority: "High" })).pagination.total).toBe(2);
    expect(
      (await list({ from: "2026-01-04T00:00:00.000Z" })).pagination.total,
    ).toBe(2);
    expect(
      (await list({ to: "2026-01-02T23:59:59.999Z" })).pagination.total,
    ).toBe(2);
    for (const [search, title] of [
      ["Alpha", "Alpha title"],
      ["checkout phrase", "Beta"],
      ["products/123", "Gamma"],
    ]) {
      expect((await list({ search })).reports[0].title).toBe(title);
    }
    expect((await list({ sort: "newest" })).reports[0].title).toBe("Epsilon");
    expect((await list({ sort: "oldest" })).reports[0].title).toBe(
      "Alpha title",
    );
    expect((await list({ sort: "priority" })).reports[0].title).toBe("Beta");
    const firstPage = await list({ limit: 2, page: 1 });
    const secondPage = await list({ limit: 2, page: 2 });
    expect(firstPage.pagination).toMatchObject({ total: 5, hasMore: true });
    expect(
      new Set(
        [...firstPage.reports, ...secondPage.reports].map(
          (item: { id: string }) => item.id,
        ),
      ).size,
    ).toBe(4);
    expect(firstPage.summary).toMatchObject({
      total: 5,
      active: 3,
      resolved: 2,
    });
    await server.app.inject({
      method: "PATCH",
      url: `/api/reports/${ids[2]}`,
      headers: { cookie, origin: appOrigin },
      payload: { status: "New" },
    });
    expect((await list({ limit: 1 })).summary).toMatchObject({
      active: 4,
      resolved: 1,
    });
  });

  it("rejects paused projects and unknown public keys", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie, { active: false });
    const paused = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey),
    });
    expect(paused.statusCode).toBe(403);
    const pausedConfiguration = await server.app.inject({
      method: "GET",
      url: `/api/public/projects/${project.publicKey}`,
      headers: { origin: widgetOrigin },
    });
    expect(pausedConfiguration.statusCode).toBe(403);
    const missing = await server.app.inject({
      method: "GET",
      url: "/api/public/projects/pk_test_missing",
      headers: { origin: widgetOrigin },
    });
    expect(missing.statusCode).toBe(404);
  });

  it("enforces allowed, missing and forged origins", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    const allowed = await server.app.inject({
      method: "GET",
      url: `/api/public/projects/${project.publicKey}`,
      headers: { origin: widgetOrigin },
    });
    expect(allowed.statusCode).toBe(200);
    expect(allowed.json().url).toBe(`${widgetOrigin}/allowed/path`);
    for (const path of ["/", "/login", "/products/123"]) {
      const sameOrigin = await server.app.inject({
        method: "POST",
        url: "/api/public/reports",
        headers: { origin: widgetOrigin },
        payload: {
          ...publicReport(project.publicKey),
          page: `${widgetOrigin}${path}`,
        },
      });
      expect(sameOrigin.statusCode).toBe(201);
      expect(sameOrigin.json().report.projectId).toBe(project.id);
    }
    const persisted = await server.app.inject({
      method: "GET",
      url: "/api/reports",
      headers: { cookie },
    });
    expect(persisted.json().reports).toHaveLength(3);
    expect(
      persisted
        .json()
        .reports.every(
          (report: { projectId: string }) => report.projectId === project.id,
        ),
    ).toBe(true);
    const missing = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      payload: publicReport(project.publicKey),
    });
    expect(missing.statusCode).toBe(403);
    const forged = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: "https://client.example.attacker.test" },
      payload: {
        ...publicReport(project.publicKey),
        page: "https://client.example.attacker.test/page",
      },
    });
    expect(forged.statusCode).toBe(403);
    const mismatchedPage = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: {
        ...publicReport(project.publicKey),
        page: "https://attacker.test/page",
      },
    });
    expect(mismatchedPage.statusCode).toBe(403);
  });

  it("creates a public report and sanitizes telemetry", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    const response = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey),
    });
    expect(response.statusCode).toBe(201);
    expect(response.json().report.consoleErrors[0]).not.toContain("hunter2");
    expect(response.json().report.failedRequests[0]).not.toContain("secret");
    expect(response.json().report.page).toBe(`${widgetOrigin}/checkout`);
    const reportId = response.json().report.id;
    const reportsResponse = await server.app.inject({
      method: "GET",
      url: "/api/reports",
      headers: { cookie },
    });
    expect(reportsResponse.json().reports).toHaveLength(1);
    const detail = await server.app.inject({
      method: "GET",
      url: `/api/reports/${reportId}`,
      headers: { cookie },
    });
    expect(detail.statusCode).toBe(200);
    const updated = await server.app.inject({
      method: "PATCH",
      url: `/api/reports/${reportId}`,
      headers: { cookie, origin: appOrigin },
      payload: { status: "Investigating", priority: "Critical" },
    });
    expect(updated.json().report).toMatchObject({
      status: "Investigating",
      priority: "Critical",
    });
    const removed = await server.app.inject({
      method: "DELETE",
      url: `/api/reports/${reportId}`,
      headers: { cookie, origin: appOrigin },
    });
    expect(removed.statusCode).toBe(204);
  });

  it("accepts valid screenshots and rejects invalid or oversized images", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString(
      "base64",
    );
    const valid = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey, `data:image/png;base64,${png}`),
    });
    expect(valid.statusCode).toBe(201);
    expect(valid.json().report.screenshotId).toMatch(/^shot_/);
    const screenshot = await server.app.inject({
      method: "GET",
      url: `/api/reports/${valid.json().report.id}/screenshot`,
      headers: { cookie },
    });
    expect(screenshot.statusCode).toBe(200);
    expect(screenshot.headers["content-type"]).toBe("image/png");
    expect(screenshot.headers["x-content-type-options"]).toBe("nosniff");
    const foreignCookie = await authenticated("screenshot-other@example.com");
    const foreignScreenshot = await server.app.inject({
      method: "GET",
      url: `/api/reports/${valid.json().report.id}/screenshot`,
      headers: { cookie: foreignCookie },
    });
    expect(foreignScreenshot.statusCode).toBe(404);
    const invalid = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(
        project.publicKey,
        "data:image/gif;base64,R0lGODlh",
      ),
    });
    expect(invalid.statusCode).toBe(400);
    const oversizedBytes = Buffer.alloc(800 * 1024 + 1, 1);
    oversizedBytes[0] = 0xff;
    oversizedBytes[1] = 0xd8;
    const oversized = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(
        project.publicKey,
        `data:image/jpeg;base64,${oversizedBytes.toString("base64")}`,
      ),
    });
    expect(oversized.statusCode).toBe(413);
  });

  it("returns a safe error when screenshot storage fails", async () => {
    await server.app.close();
    server = await buildServer({
      database,
      screenshotStorage: {
        async save() {
          throw new Error("SCREENSHOT_STORAGE_FAILED");
        },
        async read() {
          throw new Error("SCREENSHOT_NOT_FOUND");
        },
        async delete() {},
      },
      config: {
        port: 3001,
        host: "127.0.0.1",
        databasePath: ":memory:",
        uploadDir: join(temporaryDirectory, "uploads"),
        appOrigin,
        sessionTtlMs: 60 * 60 * 1000,
        production: false,
        environment: "test",
        logLevel: "silent",
        bcryptRounds: 4,
        staticDir: join(temporaryDirectory, "dist"),
      },
    });
    const cookie = await authenticated();
    const project = await createProject(cookie);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString(
      "base64",
    );
    const response = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey, `data:image/png;base64,${png}`),
    });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: "Screenshot could not be stored. Try again without it.",
    });
    expect(await database.db.select().from(reports)).toHaveLength(0);
  });

  it("binds comments to the report owner", async () => {
    const cookieA = await authenticated("a@example.com");
    const project = await createProject(cookieA);
    const publicResponse = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey),
    });
    const reportId = publicResponse.json().report.id;
    const own = await server.app.inject({
      method: "POST",
      url: `/api/reports/${reportId}/comments`,
      headers: { cookie: cookieA, origin: appOrigin },
      payload: { text: "Investigating now." },
    });
    expect(own.statusCode).toBe(201);
    const cookieB = await authenticated("b@example.com");
    const foreign = await server.app.inject({
      method: "POST",
      url: `/api/reports/${reportId}/comments`,
      headers: { cookie: cookieB, origin: appOrigin },
      payload: { text: "I should not write here." },
    });
    expect(foreign.statusCode).toBe(404);
  });

  it("exposes a minimal health response and security headers", async () => {
    const response = await server.app.inject({ method: "GET", url: "/health" });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    expect(response.body).not.toContain("database");
  });

  it("bootstraps the same-origin demo project idempotently", async () => {
    await ensureDemoProject(database, appOrigin);
    await ensureDemoProject(database, appOrigin);
    const demoUsers = (await database.db.select().from(users)).filter(
      (user) => user.id === "usr_bugcue_demo",
    );
    const demoProjects = (await database.db.select().from(projects)).filter(
      (project) => project.publicKey === "pk_demo_bugcue",
    );
    expect(demoUsers).toHaveLength(1);
    expect(demoProjects).toHaveLength(1);
    expect(demoProjects[0]).toMatchObject({
      active: true,
      url: `${appOrigin}/demo`,
    });
  });

  it("serves frontend, widget and SPA fallback without swallowing API 404s", async () => {
    const staticDir = join(temporaryDirectory, "cloud-dist");
    mkdirSync(staticDir);
    writeFileSync(join(staticDir, "index.html"), "<main>BugCue cloud</main>");
    writeFileSync(join(staticDir, "widget.js"), "window.cloudWidget=true");
    const cloud = await buildServer({
      database,
      screenshotStorage: createLocalScreenshotStorage(
        join(temporaryDirectory, "cloud-uploads"),
      ),
      config: {
        ...server.config,
        production: true,
        environment: "production",
        staticDir,
      },
    });
    expect((await cloud.app.inject({ url: "/" })).body).toContain(
      "BugCue cloud",
    );
    const widgetResponse = await cloud.app.inject({ url: "/widget.js" });
    expect(widgetResponse.statusCode).toBe(200);
    expect(widgetResponse.body).toContain("cloudWidget");
    expect(widgetResponse.headers["content-type"]).toMatch(
      /^application\/javascript(?:;|$)/,
    );
    expect(widgetResponse.headers["cross-origin-resource-policy"]).toBe(
      "cross-origin",
    );
    expect(widgetResponse.headers["x-content-type-options"]).toBe("nosniff");
    const privateResponse = await cloud.app.inject({ url: "/api/auth/me" });
    expect(privateResponse.headers["cross-origin-resource-policy"]).toBe(
      "same-site",
    );
    expect((await cloud.app.inject({ url: "/app/reports" })).body).toContain(
      "BugCue cloud",
    );
    const missingApi = await cloud.app.inject({ url: "/api/missing" });
    expect(missingApi.statusCode).toBe(404);
    expect(missingApi.json()).toEqual({ error: "Not found." });
    await cloud.app.close();
  });

  it("enforces free project, report and comment limits", async () => {
    const cookie = await authenticated();
    const first = await createProject(cookie);
    await createProject(cookie, { name: "Second" });
    await createProject(cookie, { name: "Third" });
    const fourth = await server.app.inject({
      method: "POST",
      url: "/api/projects",
      headers: { cookie, origin: appOrigin },
      payload: {
        name: "Fourth",
        url: widgetOrigin,
        language: "en",
        position: "bottom-right",
        color: "#7c5cff",
        collectConsole: true,
        collectNetwork: true,
        active: true,
      },
    });
    expect(fourth.statusCode).toBe(409);

    const now = new Date();
    await database.db.insert(reports).values(
      Array.from({ length: 100 }, (_, index) => ({
        id: `rep_limit_${index}`,
        projectId: first.id,
        title: "Limit",
        description: "Limit report",
        page: widgetOrigin,
        browser: "Test",
        os: "Test",
        resolution: "1 x 1",
        createdAt: now,
        priority: "Medium" as const,
        status: "New" as const,
        consoleErrors: [],
        failedRequests: [],
      })),
    );
    const extraReport = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(first.publicKey),
    });
    expect(extraReport.statusCode).toBe(409);

    await database.db.insert(comments).values(
      Array.from({ length: 20 }, (_, index) => ({
        id: `com_limit_${index}`,
        reportId: "rep_limit_0",
        userId: (
          database.sqlite.prepare("SELECT id FROM users LIMIT 1").get() as {
            id: string;
          }
        ).id,
        text: "Limit comment",
        createdAt: now,
      })),
    );
    const extraComment = await server.app.inject({
      method: "POST",
      url: "/api/reports/rep_limit_0/comments",
      headers: { cookie, origin: appOrigin },
      payload: { text: "One too many" },
    });
    expect(extraComment.statusCode).toBe(409);
  });

  it("cascades project and report deletion without orphaning screenshot files", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString(
      "base64",
    );
    const created = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey, `data:image/png;base64,${png}`),
    });
    const reportId = created.json().report.id;
    await server.app.inject({
      method: "POST",
      url: `/api/reports/${reportId}/comments`,
      headers: { cookie, origin: appOrigin },
      payload: { text: "Cascade me" },
    });
    const second = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey, `data:image/png;base64,${png}`),
    });
    const secondId = second.json().report.id;
    await server.app.inject({
      method: "POST",
      url: `/api/reports/${secondId}/comments`,
      headers: { cookie, origin: appOrigin },
      payload: { text: "Delete with report" },
    });
    const stored = await database.db.select().from(screenshots);
    const firstFile = stored.find((file) => file.reportId === reportId)!;
    const secondFile = stored.find((file) => file.reportId === secondId)!;
    const removedReport = await server.app.inject({
      method: "DELETE",
      url: `/api/reports/${secondId}`,
      headers: { cookie, origin: appOrigin },
    });
    expect(removedReport.statusCode).toBe(204);
    expect(existsSync(secondFile.path)).toBe(false);
    expect(
      (await database.db.select().from(comments)).map((item) => item.reportId),
    ).not.toContain(secondId);
    expect(
      (await database.db.select().from(screenshots)).map(
        (item) => item.reportId,
      ),
    ).not.toContain(secondId);
    expect(existsSync(firstFile.path)).toBe(true);
    const removed = await server.app.inject({
      method: "DELETE",
      url: `/api/projects/${project.id}`,
      headers: { cookie, origin: appOrigin },
    });
    expect(removed.statusCode).toBe(204);
    expect(existsSync(firstFile.path)).toBe(false);
    expect(await database.db.select().from(reports)).toHaveLength(0);
    expect(await database.db.select().from(comments)).toHaveLength(0);
    expect(await database.db.select().from(screenshots)).toHaveLength(0);
  });

  it("rejects screenshot paths outside the upload directory", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    const created = await server.app.inject({
      method: "POST",
      url: "/api/public/reports",
      headers: { origin: widgetOrigin },
      payload: publicReport(project.publicKey),
    });
    const outside = join(temporaryDirectory, "outside.png");
    writeFileSync(outside, "private");
    await database.db.insert(screenshots).values({
      id: createId("shot"),
      reportId: created.json().report.id,
      path: outside,
      mimeType: "image/png",
      size: 7,
      createdAt: new Date(),
    });
    const response = await server.app.inject({
      method: "GET",
      url: `/api/reports/${created.json().report.id}/screenshot`,
      headers: { cookie },
    });
    expect(response.statusCode).toBe(404);
    expect(response.body).not.toContain("private");
  });

  it("rate limits public report submission", async () => {
    const cookie = await authenticated();
    const project = await createProject(cookie);
    const statuses = [];
    for (let index = 0; index < 21; index += 1) {
      statuses.push(
        (
          await server.app.inject({
            method: "POST",
            url: "/api/public/reports",
            headers: { origin: widgetOrigin },
            payload: publicReport(project.publicKey),
          })
        ).statusCode,
      );
    }
    expect(statuses.slice(0, 20)).toEqual(Array(20).fill(201));
    expect(statuses[20]).toBe(429);
  });
});
