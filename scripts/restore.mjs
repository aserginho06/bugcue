import "dotenv/config";
import { resolve } from "node:path";
import { restoreBackup } from "./backup-lib.mjs";

const source = process.argv[2];
if (!source) throw new Error("Usage: npm run restore -- <backup-directory>");

restoreBackup({
  source,
  databasePath: resolve(process.env.DATABASE_PATH ?? "./data/bugcue.sqlite"),
  uploadDir: resolve(process.env.UPLOAD_DIR ?? "./data/uploads"),
});
console.log(`Backup restored from ${resolve(source)}`);
