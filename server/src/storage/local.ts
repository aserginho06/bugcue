import { existsSync, unlinkSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { ScreenshotStorage } from "./adapter.js";
import { safeScreenshotPath, saveScreenshot } from "../screenshot.js";

export function createLocalScreenshotStorage(
  uploadDir: string,
): ScreenshotStorage {
  return {
    async save(decoded) {
      return saveScreenshot(uploadDir, decoded);
    },
    async read(path) {
      return readFile(safeScreenshotPath(uploadDir, path));
    },
    async delete(paths) {
      const safePaths = paths.map((path) =>
        safeScreenshotPath(uploadDir, path),
      );
      for (const path of safePaths) if (existsSync(path)) unlinkSync(path);
    },
  };
}
