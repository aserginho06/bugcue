import { createId } from "../security.js";
import { sanitizeTelemetry } from "../security.js";
import type { ScreenshotStorage } from "./adapter.js";

export type SupabaseStorageDiagnostic = {
  status: number;
  code: string;
  message: string;
  bucket: string;
  path: string;
};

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
  logDiagnostic?: (diagnostic: SupabaseStorageDiagnostic) => void;
}): ScreenshotStorage {
  const request = options.fetch ?? fetch;
  const logDiagnostic =
    options.logDiagnostic ??
    ((diagnostic: SupabaseStorageDiagnostic) => {
      process.stderr.write(
        `${JSON.stringify({ event: "supabase-storage-upload-failed", ...diagnostic })}\n`,
      );
    });
  const headers: Record<string, string> = {
    apikey: options.serviceRoleKey,
  };
  if (options.serviceRoleKey.startsWith("eyJ")) {
    headers.authorization = `Bearer ${options.serviceRoleKey}`;
  }
  return {
    async save(decoded) {
      const id = createId("shot");
      const path = `screenshots/${id}.${decoded.extension}`;
      let response: Response;
      try {
        response = await request(objectUrl(options.url, options.bucket, path), {
          method: "POST",
          headers: {
            ...headers,
            "content-type": decoded.mimeType,
            "x-upsert": "false",
          },
          body: decoded.data,
        });
      } catch {
        logDiagnostic({
          status: 0,
          code: "NETWORK_ERROR",
          message: "Supabase Storage request failed.",
          bucket: options.bucket,
          path,
        });
        throw new Error("SCREENSHOT_STORAGE_FAILED");
      }
      if (!response.ok) {
        const payload = (await response
          .clone()
          .json()
          .catch(() => undefined)) as
          | {
              code?: unknown;
              statusCode?: unknown;
              error?: unknown;
              message?: unknown;
            }
          | undefined;
        logDiagnostic({
          status: response.status,
          code: sanitizeTelemetry(
            payload?.code ?? payload?.statusCode ?? payload?.error ?? "UNKNOWN",
          ),
          message: sanitizeTelemetry(
            payload?.message ?? response.statusText ?? "Upload rejected.",
          ),
          bucket: options.bucket,
          path,
        });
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
