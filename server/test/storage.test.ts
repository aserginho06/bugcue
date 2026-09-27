import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeScreenshot } from "../src/screenshot.js";
import { createLocalScreenshotStorage } from "../src/storage/local.js";
import { createSupabaseScreenshotStorage } from "../src/storage/supabase.js";

const png = decodeScreenshot(
  `data:image/png;base64,${Buffer.from([137, 80, 78, 71, 13, 10, 26, 10, 0]).toString("base64")}`,
);
const legacyServiceRoleKey = "eyJ.service-role.signature";

describe("screenshot storage adapters", () => {
  const directories: string[] = [];
  afterEach(() => {
    vi.restoreAllMocks();
    for (const directory of directories.splice(0)) {
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("stores, reads and deletes local screenshots", async () => {
    const directory = mkdtempSync(join(tmpdir(), "bugcue-storage-"));
    directories.push(directory);
    const storage = createLocalScreenshotStorage(directory);
    const stored = await storage.save(png);
    expect(await storage.read(stored.path)).toEqual(png.data);
    await storage.delete([stored.path]);
    await expect(storage.read(stored.path)).rejects.toThrow();
  });

  it("uses authenticated private Supabase Storage requests", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response(png.data, { status: 200 }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    const storage = createSupabaseScreenshotStorage({
      url: "https://project.supabase.co/",
      serviceRoleKey: legacyServiceRoleKey,
      bucket: "private-screenshots",
      fetch: request,
    });
    const stored = await storage.save(png);
    expect(stored).toMatchObject({
      path: expect.stringMatching(/^screenshots\/shot_.+\.png$/),
      mimeType: "image/png",
      size: png.data.length,
    });
    expect(await storage.read(stored.path)).toEqual(png.data);
    await storage.delete([stored.path]);
    expect(request).toHaveBeenCalledTimes(3);
    for (const call of request.mock.calls) {
      expect(call[0]).toContain(
        "/storage/v1/object/private-screenshots/screenshots/",
      );
      expect(call[0]).not.toContain("supabase.co//storage");
      expect(JSON.stringify(call[1])).not.toContain("password");
      expect(
        (call[1]?.headers as Record<string, string>).authorization,
      ).toContain("Bearer");
    }
    expect(request.mock.calls[0][1]).toMatchObject({
      method: "POST",
      body: png.data,
      headers: expect.objectContaining({
        apikey: legacyServiceRoleKey,
        authorization: `Bearer ${legacyServiceRoleKey}`,
        "content-type": "image/png",
        "x-upsert": "false",
      }),
    });
  });

  it("authenticates current Supabase secret keys without prefix inference", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 200 }));
    const secretKey = "sb_secret_server-only-key-value";
    const storage = createSupabaseScreenshotStorage({
      url: "https://project.supabase.co",
      serviceRoleKey: secretKey,
      bucket: "private-screenshots",
      fetch: request,
    });
    await storage.save(png);
    expect(request.mock.calls[0][1]?.headers).toEqual(
      expect.objectContaining({
        apikey: secretKey,
        authorization: `Bearer ${secretKey}`,
        "content-type": "image/png",
        "x-upsert": "false",
      }),
    );
  });

  it("rejects traversal before contacting Supabase", async () => {
    const request = vi.fn<typeof fetch>();
    const storage = createSupabaseScreenshotStorage({
      url: "https://project.supabase.co",
      serviceRoleKey: "service-role-key-with-enough-length",
      bucket: "private-screenshots",
      fetch: request,
    });
    await expect(storage.read("../secret")).rejects.toThrow(
      "INVALID_SCREENSHOT_PATH",
    );
    expect(request).not.toHaveBeenCalled();
  });

  it("maps Supabase upload failures to a safe storage error", async () => {
    const request = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("secret"));
    const logDiagnostic = vi.fn();
    const storage = createSupabaseScreenshotStorage({
      url: "https://project.supabase.co",
      serviceRoleKey: "service-role-key-with-enough-length",
      bucket: "private-screenshots",
      fetch: request,
      logDiagnostic,
    });
    await expect(storage.save(png)).rejects.toThrow(
      "SCREENSHOT_STORAGE_FAILED",
    );
    expect(logDiagnostic).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 0,
        code: "NETWORK_ERROR",
        bucket: "private-screenshots",
        path: expect.stringMatching(/^screenshots\/shot_.+\.png$/),
      }),
    );
  });

  it("logs safe diagnostics for a rejected Supabase upload", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json(
        {
          statusCode: "403",
          error: "Unauthorized",
          message: "Invalid API key: top-secret Bearer private-token",
        },
        { status: 403 },
      ),
    );
    const logDiagnostic = vi.fn();
    const storage = createSupabaseScreenshotStorage({
      url: "https://project.supabase.co",
      serviceRoleKey: "service-role-key-with-enough-length",
      bucket: "private-screenshots",
      fetch: request,
      logDiagnostic,
    });
    await expect(storage.save(png)).rejects.toThrow(
      "SCREENSHOT_STORAGE_FAILED",
    );
    const diagnostic = logDiagnostic.mock.calls[0][0];
    expect(diagnostic).toMatchObject({
      status: 403,
      code: "403",
      bucket: "private-screenshots",
      path: expect.stringMatching(/^screenshots\/shot_.+\.png$/),
    });
    expect(JSON.stringify(diagnostic)).not.toContain("top-secret");
    expect(JSON.stringify(diagnostic)).not.toContain("private-token");
    expect(JSON.stringify(diagnostic)).not.toContain(
      "service-role-key-with-enough-length",
    );
  });
});
