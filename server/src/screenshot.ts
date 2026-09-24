import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createId } from "./security.js";

const maxScreenshotBytes = 800 * 1024;
const imagePattern =
  /^data:image\/(webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/;

const definitions = {
  webp: { mimeType: "image/webp", extension: "webp" },
  jpeg: { mimeType: "image/jpeg", extension: "jpg" },
  png: { mimeType: "image/png", extension: "png" },
} as const;

function hasExpectedSignature(kind: keyof typeof definitions, data: Buffer) {
  if (kind === "jpeg") return data[0] === 0xff && data[1] === 0xd8;
  if (kind === "png")
    return data
      .subarray(0, 8)
      .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return (
    data.subarray(0, 4).toString("ascii") === "RIFF" &&
    data.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

export function decodeScreenshot(dataUrl: string) {
  const match = imagePattern.exec(dataUrl);
  if (!match) throw new Error("INVALID_SCREENSHOT");
  const kind = match[1] as keyof typeof definitions;
  const data = Buffer.from(match[2], "base64");
  if (
    !data.length ||
    data.length > maxScreenshotBytes ||
    !hasExpectedSignature(kind, data)
  ) {
    throw new Error(
      data.length > maxScreenshotBytes
        ? "SCREENSHOT_TOO_LARGE"
        : "INVALID_SCREENSHOT",
    );
  }
  return { data, ...definitions[kind] };
}

export function saveScreenshot(
  uploadDir: string,
  decoded: ReturnType<typeof decodeScreenshot>,
) {
  mkdirSync(uploadDir, { recursive: true });
  const id = createId("shot");
  const path = join(uploadDir, `${id}.${decoded.extension}`);
  writeFileSync(path, decoded.data, { flag: "wx" });
  return { id, path, mimeType: decoded.mimeType, size: decoded.data.length };
}

export function safeScreenshotPath(uploadDir: string, storedPath: string) {
  const root = resolve(uploadDir);
  const candidate = resolve(storedPath);
  const child = relative(root, candidate);
  if (!child || child.startsWith("..") || resolve(root, child) !== candidate) {
    throw new Error("INVALID_SCREENSHOT_PATH");
  }
  return candidate;
}
