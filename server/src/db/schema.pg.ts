import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
});

export const accountCodes = pgTable(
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
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("account_codes_user_purpose_idx").on(table.userId, table.purpose),
  ],
);

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("sessions_token_hash_unique").on(table.tokenHash),
    index("sessions_user_id_idx").on(table.userId),
  ],
);

export const projects = pgTable(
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
    collectConsole: boolean("collect_console").notNull(),
    collectNetwork: boolean("collect_network").notNull(),
    active: boolean("active").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    uniqueIndex("projects_public_key_unique").on(table.publicKey),
    index("projects_owner_id_idx").on(table.ownerId),
  ],
);

export const reports = pgTable(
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    priority: text("priority", {
      enum: ["Low", "Medium", "High", "Critical"],
    }).notNull(),
    status: text("status", {
      enum: ["New", "Investigating", "Fixed", "Closed"],
    }).notNull(),
    consoleErrors: jsonb("console_errors").$type<string[]>().notNull(),
    failedRequests: jsonb("failed_requests").$type<string[]>().notNull(),
  },
  (table) => [index("reports_project_id_idx").on(table.projectId)],
);

export const comments = pgTable(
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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("comments_report_id_idx").on(table.reportId),
    index("comments_user_id_idx").on(table.userId),
  ],
);

export const screenshots = pgTable(
  "screenshots",
  {
    id: text("id").primaryKey(),
    reportId: text("report_id")
      .notNull()
      .references(() => reports.id, { onDelete: "cascade" }),
    path: text("path").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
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
