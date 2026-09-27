import { createHash, randomBytes, randomInt, randomUUID } from "node:crypto";

const maxMessageLength = 500;

export const createId = (prefix: string) => `${prefix}_${randomUUID()}`;
export const createPublicKey = () =>
  `pk_test_${randomBytes(18).toString("base64url")}`;
export const createSessionToken = () => randomBytes(32).toString("base64url");
export const createConfirmationCode = () =>
  String(randomInt(0, 1_000_000)).padStart(6, "0");
export const hashToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

export function sanitizeTelemetry(value: unknown): string {
  return String(value)
    .replace(/([?&])[^\s]+/g, "$1[redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(
      /\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
      "[redacted-jwt]",
    )
    .replace(/\bbearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
    .replace(
      /\b(password|senha|token|api[\s_-]?key|apikey|x-api-key)\s*[:=]?\s*[^\s,;]+/gi,
      "$1 [redacted]",
    )
    .slice(0, maxMessageLength);
}

export function strictOrigin(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== value)
      return undefined;
    return url.origin;
  } catch {
    return undefined;
  }
}
