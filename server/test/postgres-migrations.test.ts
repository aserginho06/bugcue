import { describe, expect, it } from "vitest";
import { resolve } from "node:path";
import {
  loadPostgresMigrations,
  safeMigrationError,
} from "../src/db/postgres-migrations.js";

describe("PostgreSQL production migrations", () => {
  it("loads every migration in order and keeps them idempotent", async () => {
    const migrations = await loadPostgresMigrations(
      resolve("server/drizzle-postgres"),
    );
    expect(migrations.map((migration) => migration.name)).toEqual([
      "0000_initial.sql",
      "0001_account_recovery.sql",
    ]);
    expect(
      migrations.every((migration) => /IF NOT EXISTS/i.test(migration.sql)),
    ).toBe(true);
  });

  it("reports safe errors without database credentials", () => {
    const databaseUrl =
      "postgresql://private-user:private-password@db.example.com/app";
    const diagnostic = safeMigrationError(
      new Error(`connection failed for ${databaseUrl} password=more-secret`),
      databaseUrl,
    );
    expect(diagnostic.name).toBe("Error");
    expect(diagnostic.message).toContain("connection failed");
    expect(JSON.stringify(diagnostic)).not.toContain("private-password");
    expect(JSON.stringify(diagnostic)).not.toContain("more-secret");
  });
});
