import "dotenv/config";
import { resolve } from "node:path";
import postgres from "postgres";
import { loadConfig } from "../config.js";
import { createDatabase } from "./client.js";
import { runMigrations } from "./migrations.js";
import {
  loadPostgresMigrations,
  safeMigrationError,
} from "./postgres-migrations.js";

function migrationLog(
  stage: "start" | "applied" | "skipped" | "success" | "failure",
  details: {
    migration?: string;
    error?: { name: string; message: string };
  } = {},
) {
  process.stdout.write(
    `${JSON.stringify({
      event: "database-migration",
      stage,
      ...details,
    })}\n`,
  );
}

const config = loadConfig();
if (config.production) {
  const client = postgres(config.databaseUrl!, {
    max: 1,
    prepare: false,
    connect_timeout: 8,
    idle_timeout: 2,
    max_lifetime: 30,
    onnotice: () => undefined,
  });
  migrationLog("start");
  try {
    const migrationDirectory = resolve("server/drizzle-postgres");
    const migrations = await loadPostgresMigrations(migrationDirectory);
    const appliedMigrations: string[] = [];
    const skippedMigrations: string[] = [];
    await client.begin(async (transaction) => {
      await transaction.unsafe("SET LOCAL statement_timeout = '15s'");
      await transaction.unsafe("SET LOCAL lock_timeout = '5s'");
      await transaction.unsafe(
        "SET LOCAL idle_in_transaction_session_timeout = '20s'",
      );
      await transaction.unsafe("SELECT pg_advisory_xact_lock(987654321)");
      await transaction.unsafe(`
        CREATE TABLE IF NOT EXISTS "_bugcue_migrations" (
          "name" text PRIMARY KEY NOT NULL,
          "applied_at" timestamptz NOT NULL DEFAULT now()
        )
      `);
      const applied = await transaction<{ name: string }[]>`
        SELECT "name" FROM "_bugcue_migrations"
      `;
      const appliedNames = new Set(applied.map((entry) => entry.name));
      for (const migration of migrations) {
        if (appliedNames.has(migration.name)) {
          skippedMigrations.push(migration.name);
          continue;
        }
        await transaction.unsafe(migration.sql);
        await transaction`
          INSERT INTO "_bugcue_migrations" ("name")
          VALUES (${migration.name})
        `;
        appliedMigrations.push(migration.name);
      }
    });
    for (const migration of skippedMigrations) {
      migrationLog("skipped", { migration });
    }
    for (const migration of appliedMigrations) {
      migrationLog("applied", { migration });
    }
    migrationLog("success");
  } catch (error) {
    migrationLog("failure", {
      error: safeMigrationError(error, config.databaseUrl),
    });
    process.exitCode = 1;
  } finally {
    await client.end({ timeout: 1 }).catch(() => undefined);
  }
} else {
  migrationLog("start");
  const database = createDatabase(resolve(config.databasePath));
  try {
    runMigrations(database);
    migrationLog("success");
  } catch (error) {
    migrationLog("failure", { error: safeMigrationError(error) });
    process.exitCode = 1;
  } finally {
    database.close();
  }
}
