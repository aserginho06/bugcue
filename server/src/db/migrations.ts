import { migrate } from "drizzle-orm/better-sqlite3/migrator";
import type { DatabaseContext } from "./client.js";

export function runMigrations(database: DatabaseContext) {
  migrate(database.db, { migrationsFolder: "server/drizzle" });
}
