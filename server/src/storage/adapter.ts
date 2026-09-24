import type { decodeScreenshot } from "../screenshot.js";

export type DecodedScreenshot = ReturnType<typeof decodeScreenshot>;
export type StoredScreenshot = {
  id: string;
  path: string;
  mimeType: string;
  size: number;
};

export interface ScreenshotStorage {
  save(decoded: DecodedScreenshot): Promise<StoredScreenshot>;
  read(path: string): Promise<Buffer>;
  delete(paths: string[]): Promise<void>;
}
