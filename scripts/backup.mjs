import "dotenv/config";
import { resolve } from "node:path";
import { createBackup } from "./backup-lib.mjs";

const destination = process.argv[2];
if (!destination) throw new Error("Usage: npm run backup -- <destination>");

await createBackup({
  databasePath: resolve(process.env.DATABASE_PATH ?? "./data/bugcue.sqlite"),
  uploadDir: resolve(process.env.UPLOAD_DIR ?? "./data/uploads"),
  destination,
});
console.log(`Backup created at ${resolve(destination)}`);
