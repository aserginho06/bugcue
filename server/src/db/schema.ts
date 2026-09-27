import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

export const users = sqliteTable(
  "users",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull(),
    passwordHash: text("password_hash").notNull(),
    emailVerifiedAt: integer("email_verified_at", {
      mode: "timestamp_ms",
    }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [uniqueIndex("users_email_unique").on(table.email)],
);

export const accountCodes = sqliteTable(
  "account_codes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    purpose: text("purpose", {
      enum: ["recovery", "verification"],
    }).notNull(),
    codeHash: text("code_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("account_codes_user_purpose_idx").on(table.userId, table.purpose),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_unique").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
  ],
);

export const projects = sqliteTable(
  "projects",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    publicKey: text("public_key").notNull(),
    language: text("language", { enum: ["en", "pt"] }).notNull(),
    position: text("position", {
      enum: ["bottom-right", "bottom-left"],
    }).notNull(),
    color: text("color").notNull(),
    collectConsole: integer("collect_console", { mode: "boolean" }).notNull(),
    collectNetwork: integer("collect_network", { mode: "boolean" }).notNull(),
    active: integer("active", { mode: "boolean" }).notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    uniqueIndex("projects_public_key_unique").on(table.publicKey),
    index("projects_owner_id_idx").on(table.ownerId),
  ],
);

export const reports = sqliteTable(
  "reports",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull(),
    page: text("page").notNull(),
    browser: text("browser").notNull(),
    os: text("os").notNull(),
    resolution: text("resolution").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    priority: text("priority", {
      enum: ["Low", "Medium", "High", "Critical"],
    }).notNull(),
    status: text("status", {
      enum: ["New", "Investigating", "Fixed", "Closed"],
    }).notNull(),
    consoleErrors: text("console_errors", { mode: "json" })
      .$type<string[]>()
      .notNull(),
    failedRequests: text("failed_requests", { mode: "json" })
      .$type<string[]>()
      .notNull(),
  },
  (table) => [index("reports_project_id_idx").on(table.projectId)],
);

export const comments = sqliteTable(
  "comments",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    text: text("text").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [
    index("comments_report_id_idx").on(table.reportId),
    index("comments_user_id_idx").on(table.userId),
  ],
);

export const screenshots = sqliteTable(
  "screenshots",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  },
  (table) => [uniqueIndex("screenshots_report_id_unique").on(table.reportId)],
);

export const schema = {
  users,
  accountCodes,
  sessions,
  projects,
  reports,
  comments,
  screenshots,
};
