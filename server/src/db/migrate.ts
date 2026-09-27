import "dotenv/config";
import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";
import { loadConfig } from "../config.js";
import { createDatabase } from "./client.js";
import { runMigrations } from "./migrations.js";

const migrationTimeoutMs = 20_000;

function migrationLog(stage: "start" | "success" | "failure", error?: unknown) {
  process.stdout.write(
    `${JSON.stringify({
      event: "database-migration",
      stage,
      ...(error
        ? { error: error instanceof Error ? error.name : "UnknownError" }
        : {}),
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
  let timeout: NodeJS.Timeout | undefined;
  migrationLog("start");
  try {
    const migrationDirectory = resolve("server/drizzle-postgres");
    const migrationFiles = (await readdir(migrationDirectory))
      .filter((file) => file.endsWith(".sql"))
      .sort();
    const migration = (
      await Promise.all(
        migrationFiles.map((file) =>
          readFile(resolve(migrationDirectory, file), "utf8"),
        ),
      )
    ).join("\n");
    await Promise.race([
      client.unsafe(
        `SET statement_timeout = '15s'; SET lock_timeout = '5s'; ${migration}`,
      ),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error("MIGRATION_TIMEOUT")),
          migrationTimeoutMs,
        );
      }),
    ]);
    migrationLog("success");
  } catch (error) {
    migrationLog("failure", error);
    process.exitCode = 1;
  } finally {
    if (timeout) clearTimeout(timeout);
    await client.end({ timeout: 1 }).catch(() => undefined);
  }
} else {
  migrationLog("start");
  const database = createDatabase(resolve(config.databasePath));
  try {
    runMigrations(database);
    migrationLog("success");
  } catch (error) {
    migrationLog("failure", error);
    process.exitCode = 1;
  } finally {
    database.close();
  }
}
