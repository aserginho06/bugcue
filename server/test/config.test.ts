import { describe, expect, it } from "vitest";
import { loadConfig } from "../src/config.js";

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
      }),
    ).toThrow();
  });
});
