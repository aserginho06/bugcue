// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { startTechnicalTelemetry } from "./telemetry";

const originalFetch = window.fetch;

afterEach(() => {
  window.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("technical telemetry", () => {
  it("limits each buffer to 20 messages", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const telemetry = startTechnicalTelemetry({
      collectConsole: true,
      collectNetwork: false,
    });
    for (let index = 0; index < 25; index += 1) console.error(`error ${index}`);
    expect(telemetry.consoleErrors).toHaveLength(20);
    expect(telemetry.consoleErrors[0]).toBe("error 5");
    telemetry.stop();
  });

  it.each([
    ["email", "user@example.com", "[redacted-email]"],
    ["password", "password=hunter2", "password [redacted]"],
    ["senha", "senha: segredo", "senha [redacted]"],
    [
      "JWT",
      "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjMifQ.signature",
      "[redacted-jwt]",
    ],
    ["Bearer token", "Bearer abc.def-123", "Bearer [redacted]"],
    ["API key", "x-api-key=sk_live_secret", "x-api-key [redacted]"],
  ])("masks %s values", (_label, secret, masked) => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const telemetry = startTechnicalTelemetry({
      collectConsole: true,
      collectNetwork: false,
    });
    console.error(`Failure ${secret}`);
    expect(telemetry.consoleErrors[0]).toContain(masked);
    expect(telemetry.consoleErrors[0]).not.toContain(secret);
    telemetry.stop();
  });

  it("removes query strings and detects the method from Request", async () => {
    window.fetch = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 500 }));
    const telemetry = startTechnicalTelemetry({
      collectConsole: false,
      collectNetwork: true,
    });
    await window.fetch(
      new Request("https://api.example.com/pay?token=secret", {
        method: "PATCH",
        body: "card=never-stored",
      }),
    );
    expect(telemetry.failedRequests).toEqual([
      "PATCH https://api.example.com/pay — 500",
    ]);
    expect(JSON.stringify(telemetry)).not.toMatch(/secret|card/);
    telemetry.stop();
  });

  it("captures window errors and unhandled rejections", () => {
    const telemetry = startTechnicalTelemetry({
      collectConsole: true,
      collectNetwork: false,
    });
    window.dispatchEvent(new ErrorEvent("error", { message: "window failed" }));
    const rejection = new Event("unhandledrejection");
    Object.defineProperty(rejection, "reason", {
      value: new Error("promise failed"),
    });
    window.dispatchEvent(rejection);
    try {
      expect(telemetry.consoleErrors).toEqual([
        "window failed",
        "Unhandled rejection: promise failed",
      ]);
    } finally {
      telemetry.stop();
    }
  });

  it("shares one instrumentation and restores only after the last instance", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const before = console.error;
    const first = startTechnicalTelemetry({
      collectConsole: true,
      collectNetwork: false,
    });
    const instrumented = console.error;
    const second = startTechnicalTelemetry({
      collectConsole: true,
      collectNetwork: false,
    });
    expect(console.error).toBe(instrumented);
    console.error("shared");
    expect(first.consoleErrors).toEqual(["shared"]);
    expect(second.consoleErrors).toEqual(["shared"]);
    first.stop();
    expect(console.error).toBe(instrumented);
    second.stop();
    expect(console.error).toBe(before);
  });
});
