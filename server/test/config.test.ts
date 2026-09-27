import { describe, expect, it } from "vitest";
import { loadConfig, safeConfigIssues } from "../src/config.js";

describe("server configuration", () => {
  it("rejects invalid environment values", () => {
    expect(() => loadConfig({ API_PORT: "70000" })).toThrow();
    expect(() => loadConfig({ APP_ORIGIN: "not-a-url" })).toThrow();
    expect(() => loadConfig({ NODE_ENV: "staging" })).toThrow();
  });

  it("requires explicit storage and origin settings in production", () => {
    expect(() => loadConfig({ NODE_ENV: "production" })).toThrow(
      "APP_ORIGIN is required in production",
    );
    const config = loadConfig({
      NODE_ENV: "production",
      APP_ORIGIN: "https://app.example.com",
      DATABASE_URL: "postgresql://user:password@db.example.com:5432/app",
      SUPABASE_URL: "https://project.supabase.co/",
      SUPABASE_SERVICE_ROLE_KEY: " service-role-key-with-enough-length ",
      SUPABASE_BUCKET: " private-screenshots ",
      RESEND_API_KEY: "re_test_key_123456789",
      EMAIL_FROM: "BugCue <account@example.com>",
    });
    expect(config.supabaseUrl).toBe("https://project.supabase.co");
    expect(config.supabaseBucket).toBe("private-screenshots");
    expect(config.supabaseServiceRoleKey).toBe(
      "service-role-key-with-enough-length",
    );
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        APP_ORIGIN: "https://app.example.com",
        DATABASE_URL: "postgresql://user:password@db.example.com:5432/app",
        SUPABASE_URL: "https://project.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "service-role-key-with-enough-length",
        SUPABASE_BUCKET: "invalid/bucket",
        RESEND_API_KEY: "re_test_key_123456789",
        EMAIL_FROM: "account@example.com",
      }),
    ).toThrow();
  });

  it("reports invalid fields without exposing their values", () => {
    let failure: unknown;
    try {
      loadConfig({
        API_PORT: "70000-secret-port",
        APP_ORIGIN: "https://secret.example invalid",
        SUPABASE_BUCKET: "secret/bucket",
      });
    } catch (error) {
      failure = error;
    }
    const issues = safeConfigIssues(failure);
    expect(issues?.map((issue) => issue.field)).toEqual([
      "API_PORT",
      "APP_ORIGIN",
      "SUPABASE_BUCKET",
    ]);
    expect(issues?.every((issue) => issue.message.length > 0)).toBe(true);
    const output = JSON.stringify(issues);
    expect(output).not.toContain("70000-secret-port");
    expect(output).not.toContain("secret.example");
    expect(output).not.toContain("secret/bucket");
    expect(safeConfigIssues(new Error("DATABASE_URL=secret"))).toBeUndefined();
  });
});
