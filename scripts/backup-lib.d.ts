export function createBackup(options: {
  databasePath: string;
  uploadDir: string;
  destination: string;
}): Promise<void>;

export function restoreBackup(options: {
  source: string;
  databasePath: string;
  uploadDir: string;
}): void;
