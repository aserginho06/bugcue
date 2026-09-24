import "dotenv/config";
import { resolve } from "node:path";
import { createDatabase } from "./client.js";
import { runMigrations } from "./migrations.js";

const database = createDatabase(
  resolve(process.env.DATABASE_PATH ?? "./data/bugcue.sqlite"),
);
runMigrations(database);
database.close();
console.log("Database migrations completed.");
