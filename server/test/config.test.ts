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
    expect(() =>
      loadConfig({
        NODE_ENV: "production",
        APP_ORIGIN: "https://app.example.com",
        DATABASE_PATH: "./data/app.sqlite",
        UPLOAD_DIR: "./data/uploads",
      }),
    ).not.toThrow();
  });
});
