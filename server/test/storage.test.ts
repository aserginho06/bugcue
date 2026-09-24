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
      serviceRoleKey: "service-role-key-with-enough-length",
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
        apikey: "service-role-key-with-enough-length",
        authorization: "Bearer service-role-key-with-enough-length",
        "content-type": "image/png",
        "x-upsert": "false",
      }),
    });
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
    const storage = createSupabaseScreenshotStorage({
      url: "https://project.supabase.co",
      serviceRoleKey: "service-role-key-with-enough-length",
      bucket: "private-screenshots",
      fetch: request,
    });
    await expect(storage.save(png)).rejects.toThrow(
      "SCREENSHOT_STORAGE_FAILED",
    );
  });
});
