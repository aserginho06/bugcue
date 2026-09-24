CREATE TABLE IF NOT EXISTS "users" (
  "id" text PRIMARY KEY NOT NULL, "name" text NOT NULL, "email" text NOT NULL,
  "password_hash" text NOT NULL, "created_at" timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "users_email_unique" ON "users" ("email");
CREATE TABLE IF NOT EXISTS "sessions" (
  "id" text PRIMARY KEY NOT NULL, "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash" text NOT NULL, "expires_at" timestamptz NOT NULL, "created_at" timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "sessions_token_hash_unique" ON "sessions" ("token_hash");
CREATE INDEX IF NOT EXISTS "sessions_user_id_idx" ON "sessions" ("user_id");
CREATE TABLE IF NOT EXISTS "projects" (
  "id" text PRIMARY KEY NOT NULL, "owner_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "name" text NOT NULL, "url" text NOT NULL, "public_key" text NOT NULL, "language" text NOT NULL,
  "position" text NOT NULL, "color" text NOT NULL, "collect_console" boolean NOT NULL,
  "collect_network" boolean NOT NULL, "active" boolean NOT NULL, "created_at" timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "projects_public_key_unique" ON "projects" ("public_key");
CREATE INDEX IF NOT EXISTS "projects_owner_id_idx" ON "projects" ("owner_id");
CREATE TABLE IF NOT EXISTS "reports" (
  "id" text PRIMARY KEY NOT NULL, "project_id" text NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "title" text NOT NULL, "description" text NOT NULL, "page" text NOT NULL, "browser" text NOT NULL,
  "os" text NOT NULL, "resolution" text NOT NULL, "created_at" timestamptz NOT NULL,
  "priority" text NOT NULL, "status" text NOT NULL, "console_errors" jsonb NOT NULL, "failed_requests" jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS "reports_project_id_idx" ON "reports" ("project_id");
CREATE TABLE IF NOT EXISTS "comments" (
  "id" text PRIMARY KEY NOT NULL, "report_id" text NOT NULL REFERENCES "reports"("id") ON DELETE CASCADE,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE, "text" text NOT NULL, "created_at" timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS "comments_report_id_idx" ON "comments" ("report_id");
CREATE INDEX IF NOT EXISTS "comments_user_id_idx" ON "comments" ("user_id");
CREATE TABLE IF NOT EXISTS "screenshots" (
  "id" text PRIMARY KEY NOT NULL, "report_id" text NOT NULL REFERENCES "reports"("id") ON DELETE CASCADE,
  "path" text NOT NULL, "mime_type" text NOT NULL, "size" integer NOT NULL, "created_at" timestamptz NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS "screenshots_report_id_unique" ON "screenshots" ("report_id");
