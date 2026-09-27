import type {
  accountCodes,
  comments,
  projects,
  reports,
  screenshots,
  sessions,
  users,
} from "./schema.js";

export type UserRow = typeof users.$inferSelect;
export type AccountCodeRow = typeof accountCodes.$inferSelect;
export type AccountCodeInsert = typeof accountCodes.$inferInsert;
export type SessionRow = typeof sessions.$inferInsert;
export type ProjectRow = typeof projects.$inferSelect;
export type ProjectInsert = typeof projects.$inferInsert;
export type ReportRow = typeof reports.$inferSelect;
export type ReportInsert = typeof reports.$inferInsert;
export type CommentRow = typeof comments.$inferSelect;
export type CommentInsert = typeof comments.$inferInsert;
export type ScreenshotRow = typeof screenshots.$inferSelect;
export type ScreenshotInsert = typeof screenshots.$inferInsert;
export type ReportQuery = {
  projectId?: string;
  status?: ReportRow["status"];
  priority?: ReportRow["priority"];
  search?: string;
  from?: Date;
  to?: Date;
  sort: "newest" | "oldest" | "priority";
  limit: number;
  offset: number;
};
export type ReportSummary = {
  total: number;
  active: number;
  new: number;
  investigating: number;
  resolved: number;
  activeByPriority: Record<ReportRow["priority"], number>;
};

export interface DatabaseAdapter {
  findUserByEmail(email: string): Promise<UserRow | undefined>;
  insertUser(user: UserRow): Promise<void>;
  findSessionUser(tokenHash: string, now: Date): Promise<UserRow | undefined>;
  insertSession(session: SessionRow): Promise<void>;
  deleteSession(tokenHash: string): Promise<void>;
  deleteUserSessions(userId: string): Promise<void>;
  insertAccountCode(code: AccountCodeInsert): Promise<void>;
  latestAccountCode(
    userId: string,
    purpose: AccountCodeRow["purpose"],
  ): Promise<AccountCodeRow | undefined>;
  incrementCodeAttempts(id: string): Promise<void>;
  consumeRecoveryCode(
    id: string,
    userId: string,
    passwordHash: string,
    usedAt: Date,
  ): Promise<boolean>;
  verifyEmail(id: string, userId: string, verifiedAt: Date): Promise<boolean>;
  listProjects(ownerId: string): Promise<ProjectRow[]>;
  countProjects(ownerId: string): Promise<number>;
  findOwnedProject(
    id: string,
    ownerId: string,
  ): Promise<ProjectRow | undefined>;
  findProjectByKey(publicKey: string): Promise<ProjectRow | undefined>;
  insertProject(project: ProjectInsert): Promise<void>;
  ensureDemoProject(user: UserRow, project: ProjectInsert): Promise<void>;
  updateProject(
    id: string,
    ownerId: string,
    changes: Partial<ProjectInsert>,
  ): Promise<void>;
  screenshotPathsForProject(projectId: string): Promise<string[]>;
  deleteProject(id: string, ownerId: string): Promise<void>;
  listReports(
    ownerId: string,
    query: ReportQuery,
  ): Promise<{ reports: ReportRow[]; total: number }>;
  reportSummary(ownerId: string): Promise<ReportSummary>;
  countReports(projectId: string): Promise<number>;
  findOwnedReport(id: string, ownerId: string): Promise<ReportRow | undefined>;
  insertReport(
    report: ReportInsert,
    screenshot?: ScreenshotInsert,
  ): Promise<void>;
  updateReport(id: string, changes: Partial<ReportInsert>): Promise<void>;
  screenshotPathsForReport(reportId: string): Promise<string[]>;
  deleteReport(id: string): Promise<void>;
  listComments(reportId: string): Promise<CommentRow[]>;
  countComments(reportId: string): Promise<number>;
  insertComment(comment: CommentInsert): Promise<void>;
  findScreenshot(reportId: string): Promise<ScreenshotRow | undefined>;
  close(): Promise<void> | void;
}
