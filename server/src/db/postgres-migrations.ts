import { readFile, readdir } from "node:fs/promises";
import { resolve } from "node:path";

export type PostgresMigration = { name: string; sql: string };

export async function loadPostgresMigrations(directory: string) {
  const files = (await readdir(directory))
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort((left, right) => left.localeCompare(right));
  return Promise.all(
    files.map(async (name): Promise<PostgresMigration> => ({
      name,
      sql: await readFile(resolve(directory, name), "utf8"),
    })),
  );
}

export function safeMigrationError(error: unknown, databaseUrl?: string) {
  const name = error instanceof Error ? error.name : "UnknownError";
  const raw =
    error instanceof Error ? error.message : "Unknown migration error.";
  let message = raw;
  if (databaseUrl) message = message.replaceAll(databaseUrl, "[redacted]");
  message = message
    .replace(/postgres(?:ql)?:\/\/[^\s]+/gi, "[redacted-database-url]")
    .replace(/(password|token|apikey|api_key)=?[^\s,;]+/gi, "$1=[redacted]")
    .slice(0, 500);
  return { name, message };
}
