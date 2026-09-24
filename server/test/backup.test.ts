import Database from "better-sqlite3";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createBackup, restoreBackup } from "../../scripts/backup-lib.mjs";

describe("backup and restore", () => {
  const directories: string[] = [];

  afterEach(() => {
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("validates and restores SQLite with uploads", async () => {
    const root = mkdtempSync(join(tmpdir(), "bugcue-backup-"));
    directories.push(root);
    const databasePath = join(root, "source.sqlite");
    const uploadDir = join(root, "uploads");
    const database = new Database(databasePath);
    database.exec(
      "CREATE TABLE sample (value TEXT); INSERT INTO sample VALUES ('kept')",
    );
    database.close();
    await import("node:fs/promises").then(({ mkdir }) => mkdir(uploadDir));
    writeFileSync(join(uploadDir, "shot.webp"), "image");

    const backup = join(root, "backup");
    await createBackup({ databasePath, uploadDir, destination: backup });
    const restoredDatabase = join(root, "restored", "bugcue.sqlite");
    const restoredUploads = join(root, "restored", "uploads");
    restoreBackup({
      source: backup,
      databasePath: restoredDatabase,
      uploadDir: restoredUploads,
    });

    const restored = new Database(restoredDatabase, { readonly: true });
    expect(restored.prepare("SELECT value FROM sample").pluck().get()).toBe(
      "kept",
    );
    restored.close();
    expect(readFileSync(join(restoredUploads, "shot.webp"), "utf8")).toBe(
      "image",
    );
  });

  it("rejects a tampered backup", async () => {
    const root = mkdtempSync(join(tmpdir(), "bugcue-backup-"));
    directories.push(root);
    const databasePath = join(root, "source.sqlite");
    const database = new Database(databasePath);
    database.exec("CREATE TABLE sample (value TEXT)");
    database.close();
    const backup = join(root, "backup");
    await createBackup({
      databasePath,
      uploadDir: join(root, "uploads"),
      destination: backup,
    });
    writeFileSync(join(backup, "database.sqlite"), "tampered");
    expect(() =>
      restoreBackup({
        source: backup,
        databasePath: join(root, "restored.sqlite"),
        uploadDir: join(root, "restored-uploads"),
      }),
    ).toThrow("Backup validation failed");
    expect(existsSync(join(root, "restored.sqlite"))).toBe(false);
  });
});
