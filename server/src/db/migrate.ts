import "dotenv/config";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import postgres from "postgres";
import { loadConfig } from "../config.js";
import { createDatabase } from "./client.js";
import { runMigrations } from "./migrations.js";

const config = loadConfig();
if (config.production) {
  const client = postgres(config.databaseUrl!, { max: 1, prepare: false });
  try {
    const migration = await readFile(
      resolve("server/drizzle-postgres/0000_initial.sql"),
      "utf8",
    );
    await client.unsafe(migration);
  } finally {
    await client.end();
  }
} else {
  const database = createDatabase(resolve(config.databasePath));
  try {
    runMigrations(database);
  } finally {
    database.close();
  }
}
console.log("Database migrations completed.");
