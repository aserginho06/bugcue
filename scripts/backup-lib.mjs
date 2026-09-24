import Database from "better-sqlite3";
import { createHash } from "node:crypto";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";

function hash(path) {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function files(root) {
  if (!existsSync(root)) return [];
  return readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
}

function assertInside(root, path) {
  const child = relative(resolve(root), resolve(path));
  if (!child || child.startsWith("..") || child.includes(`..${sep}`)) {
    throw new Error("Backup contains an invalid path.");
  }
}

function checkDatabase(path) {
  const database = new Database(path, { readonly: true });
  try {
    const result = database.pragma("integrity_check", { simple: true });
    if (result !== "ok") throw new Error("SQLite integrity check failed.");
  } finally {
    database.close();
  }
}

export async function createBackup({ databasePath, uploadDir, destination }) {
  const target = resolve(destination);
  if (!existsSync(databasePath)) throw new Error("SQLite database not found.");
  if (existsSync(target)) throw new Error("Backup destination already exists.");
  mkdirSync(target, { recursive: true });
  try {
    const backupDatabase = join(target, "database.sqlite");
    const database = new Database(databasePath, { readonly: true });
    try {
      await database.backup(backupDatabase);
    } finally {
      database.close();
    }
    checkDatabase(backupDatabase);
    const backupUploads = join(target, "uploads");
    if (existsSync(uploadDir))
      cpSync(uploadDir, backupUploads, { recursive: true });
    const uploadFiles = files(backupUploads).map((path) => ({
      path: relative(backupUploads, path).replaceAll("\\", "/"),
      sha256: hash(path),
      size: statSync(path).size,
    }));
    writeFileSync(
      join(target, "manifest.json"),
      JSON.stringify(
        {
          version: 1,
          database: {
            sha256: hash(backupDatabase),
            size: statSync(backupDatabase).size,
          },
          uploads: uploadFiles,
        },
        null,
        2,
      ),
    );
  } catch (error) {
    rmSync(target, { recursive: true, force: true });
    throw error;
  }
}

export function restoreBackup({ source, databasePath, uploadDir }) {
  const root = resolve(source);
  const sourceDatabase = join(root, "database.sqlite");
  const manifestPath = join(root, "manifest.json");
  if (!existsSync(sourceDatabase) || !existsSync(manifestPath)) {
    throw new Error("Backup is incomplete.");
  }
  if (existsSync(databasePath) || existsSync(uploadDir)) {
    throw new Error("Restore target must be empty.");
  }
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (
    manifest.version !== 1 ||
    manifest.database?.sha256 !== hash(sourceDatabase)
  ) {
    throw new Error("Backup validation failed.");
  }
  checkDatabase(sourceDatabase);
  const sourceUploads = join(root, "uploads");
  for (const file of manifest.uploads ?? []) {
    const path = join(sourceUploads, file.path);
    assertInside(sourceUploads, path);
    if (
      !existsSync(path) ||
      hash(path) !== file.sha256 ||
      statSync(path).size !== file.size
    ) {
      throw new Error("Backup upload validation failed.");
    }
  }
  mkdirSync(dirname(databasePath), { recursive: true });
  cpSync(sourceDatabase, databasePath);
  if (existsSync(sourceUploads)) {
    mkdirSync(dirname(uploadDir), { recursive: true });
    const temporaryUploads = join(
      dirname(uploadDir),
      `.${basename(uploadDir)}-restore`,
    );
    rmSync(temporaryUploads, { recursive: true, force: true });
    cpSync(sourceUploads, temporaryUploads, { recursive: true });
    renameSync(temporaryUploads, uploadDir);
  }
}
