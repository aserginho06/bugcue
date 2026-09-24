import { createId } from "../security.js";
import type { ScreenshotStorage } from "./adapter.js";

function objectUrl(baseUrl: string, bucket: string, path: string) {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return new URL(
    `/storage/v1/object/${encodeURIComponent(bucket)}/${encoded}`,
    baseUrl,
  ).toString();
}

export function createSupabaseScreenshotStorage(options: {
  url: string;
  serviceRoleKey: string;
  bucket: string;
  fetch?: typeof fetch;
}): ScreenshotStorage {
  const request = options.fetch ?? fetch;
  const headers = {
    apikey: options.serviceRoleKey,
    authorization: `Bearer ${options.serviceRoleKey}`,
  };
  return {
    async save(decoded) {
      const id = createId("shot");
      const path = `screenshots/${id}.${decoded.extension}`;
      try {
        const response = await request(
          objectUrl(options.url, options.bucket, path),
          {
            method: "POST",
            headers: {
              ...headers,
              "content-type": decoded.mimeType,
              "x-upsert": "false",
            },
            body: decoded.data,
          },
        );
        if (!response.ok) throw new Error("SCREENSHOT_STORAGE_FAILED");
      } catch {
        throw new Error("SCREENSHOT_STORAGE_FAILED");
      }
      return {
        id,
        path,
        mimeType: decoded.mimeType,
        size: decoded.data.length,
      };
    },
    async read(path) {
      if (!path.startsWith("screenshots/") || path.includes(".."))
        throw new Error("INVALID_SCREENSHOT_PATH");
      const response = await request(
        objectUrl(options.url, options.bucket, path),
        { headers },
      );
      if (!response.ok) throw new Error("SCREENSHOT_NOT_FOUND");
      return Buffer.from(await response.arrayBuffer());
    },
    async delete(paths) {
      for (const path of paths) {
        if (!path.startsWith("screenshots/") || path.includes(".."))
          throw new Error("INVALID_SCREENSHOT_PATH");
        const response = await request(
          objectUrl(options.url, options.bucket, path),
          { method: "DELETE", headers },
        );
        if (!response.ok && response.status !== 404)
          throw new Error("SCREENSHOT_DELETE_FAILED");
      }
    },
  };
}
