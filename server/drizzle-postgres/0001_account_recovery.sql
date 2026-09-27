ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamptz;
CREATE TABLE IF NOT EXISTS "account_codes" (
  "id" text PRIMARY KEY NOT NULL,
  "user_id" text NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "purpose" text NOT NULL,
  "code_hash" text NOT NULL,
  "expires_at" timestamptz NOT NULL,
  "attempts" integer DEFAULT 0 NOT NULL,
  "used_at" timestamptz,
  "created_at" timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS "account_codes_user_purpose_idx" ON "account_codes" ("user_id", "purpose");
