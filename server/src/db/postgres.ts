import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  gt,
  ilike,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { DatabaseAdapter } from "./adapter.js";
import {
  accountCodes,
  comments,
  projects,
  reports,
  screenshots,
  sessions,
  users,
} from "./schema.pg.js";

export function createPostgresDatabase(databaseUrl: string): DatabaseAdapter {
  const client = postgres(databaseUrl, { max: 5, prepare: false });
  const db = drizzle(client);
  return {
    async findUserByEmail(email) {
      return (
        await db.select().from(users).where(eq(users.email, email)).limit(1)
      )[0];
    },
    async insertUser(user) {
      await db.insert(users).values(user);
    },
    async findSessionUser(tokenHash, now) {
      return (
        await db
          .select({ user: users })
          .from(sessions)
          .innerJoin(users, eq(sessions.userId, users.id))
          .where(
            and(eq(sessions.tokenHash, tokenHash), gt(sessions.expiresAt, now)),
          )
          .limit(1)
      )[0]?.user;
    },
    async insertSession(session) {
      await db.insert(sessions).values(session);
    },
    async deleteSession(tokenHash) {
      await db.delete(sessions).where(eq(sessions.tokenHash, tokenHash));
    },
    async deleteUserSessions(userId) {
      await db.delete(sessions).where(eq(sessions.userId, userId));
    },
    async insertAccountCode(code) {
      await db.insert(accountCodes).values(code);
    },
    async latestAccountCode(userId, purpose) {
      return (
        await db
          .select()
          .from(accountCodes)
          .where(
            and(
              eq(accountCodes.userId, userId),
              eq(accountCodes.purpose, purpose),
            ),
          )
          .orderBy(desc(accountCodes.createdAt))
          .limit(1)
      )[0];
    },
    async incrementCodeAttempts(id) {
      await db
        .update(accountCodes)
        .set({ attempts: sql`${accountCodes.attempts} + 1` })
        .where(and(eq(accountCodes.id, id), isNull(accountCodes.usedAt)));
    },
    async consumeRecoveryCode(id, userId, passwordHash, usedAt) {
      return db.transaction(async (tx) => {
        const consumed = await tx
          .update(accountCodes)
          .set({ usedAt })
          .where(
            and(
              eq(accountCodes.id, id),
              eq(accountCodes.userId, userId),
              isNull(accountCodes.usedAt),
            ),
          )
          .returning({ id: accountCodes.id });
        if (consumed.length !== 1) return false;
        await tx
          .update(users)
          .set({ passwordHash })
          .where(eq(users.id, userId));
        await tx.delete(sessions).where(eq(sessions.userId, userId));
        return true;
      });
    },
    async verifyEmail(id, userId, verifiedAt) {
      return db.transaction(async (tx) => {
        const consumed = await tx
          .update(accountCodes)
          .set({ usedAt: verifiedAt })
          .where(
            and(
              eq(accountCodes.id, id),
              eq(accountCodes.userId, userId),
              isNull(accountCodes.usedAt),
            ),
          )
          .returning({ id: accountCodes.id });
        if (consumed.length !== 1) return false;
        await tx
          .update(users)
          .set({ emailVerifiedAt: verifiedAt })
          .where(eq(users.id, userId));
        return true;
      });
    },
    async listProjects(ownerId) {
      return db
        .select()
        .from(projects)
        .where(eq(projects.ownerId, ownerId))
        .orderBy(desc(projects.createdAt));
    },
    async countProjects(ownerId) {
      return Number(
        (
          await db
            .select({ value: count() })
            .from(projects)
            .where(eq(projects.ownerId, ownerId))
        )[0].value,
      );
    },
    async findOwnedProject(id, ownerId) {
      return (
        await db
          .select()
          .from(projects)
          .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)))
          .limit(1)
      )[0];
    },
    async findProjectByKey(publicKey) {
      return (
        await db
          .select()
          .from(projects)
          .where(eq(projects.publicKey, publicKey))
          .limit(1)
      )[0];
    },
    async insertProject(project) {
      await db.insert(projects).values(project);
    },
    async ensureDemoProject(user, project) {
      await db.transaction(async (tx) => {
        await tx.insert(users).values(user).onConflictDoNothing();
        await tx
          .insert(projects)
          .values(project)
          .onConflictDoUpdate({
            target: projects.publicKey,
            set: {
              url: project.url,
              active: true,
              language: project.language,
              position: project.position,
              color: project.color,
              collectConsole: project.collectConsole,
              collectNetwork: project.collectNetwork,
            },
          });
      });
    },
    async updateProject(id, ownerId, changes) {
      await db
        .update(projects)
        .set(changes)
        .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)));
    },
    async screenshotPathsForProject(projectId) {
      return (
        await db
          .select({ path: screenshots.path })
          .from(screenshots)
          .innerJoin(reports, eq(screenshots.reportId, reports.id))
          .where(eq(reports.projectId, projectId))
      ).map((item) => item.path);
    },
    async deleteProject(id, ownerId) {
      await db.transaction(async (tx) => {
        await tx
          .delete(projects)
          .where(and(eq(projects.id, id), eq(projects.ownerId, ownerId)));
      });
    },
    async listReports(ownerId, query) {
      const search = query.search ? `%${query.search}%` : undefined;
      const conditions = [
        eq(projects.ownerId, ownerId),
        query.projectId ? eq(reports.projectId, query.projectId) : undefined,
        query.status ? eq(reports.status, query.status) : undefined,
        query.priority ? eq(reports.priority, query.priority) : undefined,
        query.from ? gte(reports.createdAt, query.from) : undefined,
        query.to ? lte(reports.createdAt, query.to) : undefined,
        search
          ? or(
              ilike(reports.title, search),
              ilike(reports.description, search),
              ilike(reports.page, search),
            )
          : undefined,
      ].filter((value) => value !== undefined);
      const where = and(...conditions);
      const priorityOrder = sql`case ${reports.priority}
        when 'Critical' then 4 when 'High' then 3
        when 'Medium' then 2 else 1 end`;
      const order =
        query.sort === "oldest"
          ? [asc(reports.createdAt)]
          : query.sort === "priority"
            ? [desc(priorityOrder), desc(reports.createdAt)]
            : [desc(reports.createdAt)];
      const values = await db
        .select({ report: reports })
        .from(reports)
        .innerJoin(projects, eq(reports.projectId, projects.id))
        .where(where)
        .orderBy(...order)
        .limit(query.limit)
        .offset(query.offset);
      const total = Number(
        (
          await db
            .select({ value: count() })
            .from(reports)
            .innerJoin(projects, eq(reports.projectId, projects.id))
            .where(where)
        )[0].value,
      );
      return { reports: values.map((item) => item.report), total };
    },
    async reportSummary(ownerId) {
      const value = (
        await db
          .select({
            total: count(),
            active: sql<number>`sum(case when ${reports.status} in ('New', 'Investigating') then 1 else 0 end)`,
            new: sql<number>`sum(case when ${reports.status} = 'New' then 1 else 0 end)`,
            investigating: sql<number>`sum(case when ${reports.status} = 'Investigating' then 1 else 0 end)`,
            resolved: sql<number>`sum(case when ${reports.status} in ('Fixed', 'Closed') then 1 else 0 end)`,
            low: sql<number>`sum(case when ${reports.priority} = 'Low' and ${reports.status} in ('New', 'Investigating') then 1 else 0 end)`,
            medium: sql<number>`sum(case when ${reports.priority} = 'Medium' and ${reports.status} in ('New', 'Investigating') then 1 else 0 end)`,
            high: sql<number>`sum(case when ${reports.priority} = 'High' and ${reports.status} in ('New', 'Investigating') then 1 else 0 end)`,
            critical: sql<number>`sum(case when ${reports.priority} = 'Critical' and ${reports.status} in ('New', 'Investigating') then 1 else 0 end)`,
          })
          .from(reports)
          .innerJoin(projects, eq(reports.projectId, projects.id))
          .where(eq(projects.ownerId, ownerId))
      )[0];
      return {
        total: Number(value.total),
        active: Number(value.active ?? 0),
        new: Number(value.new ?? 0),
        investigating: Number(value.investigating ?? 0),
        resolved: Number(value.resolved ?? 0),
        activeByPriority: {
          Low: Number(value.low ?? 0),
          Medium: Number(value.medium ?? 0),
          High: Number(value.high ?? 0),
          Critical: Number(value.critical ?? 0),
        },
      };
    },
    async countReports(projectId) {
      return Number(
        (
          await db
            .select({ value: count() })
            .from(reports)
            .where(eq(reports.projectId, projectId))
        )[0].value,
      );
    },
    async findOwnedReport(id, ownerId) {
      return (
        await db
          .select({ report: reports })
          .from(reports)
          .innerJoin(projects, eq(reports.projectId, projects.id))
          .where(and(eq(reports.id, id), eq(projects.ownerId, ownerId)))
          .limit(1)
      )[0]?.report;
    },
    async insertReport(report, screenshot) {
      await db.transaction(async (tx) => {
        await tx.insert(reports).values(report);
        if (screenshot) await tx.insert(screenshots).values(screenshot);
      });
    },
    async updateReport(id, changes) {
      await db.update(reports).set(changes).where(eq(reports.id, id));
    },
    async screenshotPathsForReport(reportId) {
      return (
        await db
          .select({ path: screenshots.path })
          .from(screenshots)
          .where(eq(screenshots.reportId, reportId))
      ).map((item) => item.path);
    },
    async deleteReport(id) {
      await db.transaction(async (tx) => {
        await tx.delete(reports).where(eq(reports.id, id));
      });
    },
    async listComments(reportId) {
      return db.select().from(comments).where(eq(comments.reportId, reportId));
    },
    async countComments(reportId) {
      return Number(
        (
          await db
            .select({ value: count() })
            .from(comments)
            .where(eq(comments.reportId, reportId))
        )[0].value,
      );
    },
    async insertComment(comment) {
      await db.insert(comments).values(comment);
    },
    async findScreenshot(reportId) {
      return (
        await db
          .select()
          .from(screenshots)
          .where(eq(screenshots.reportId, reportId))
          .limit(1)
      )[0];
    },
    async close() {
      await client.end();
    },
  };
}
