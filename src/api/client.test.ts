// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest } from "./client";

const originalFetch = window.fetch;

afterEach(() => {
  window.fetch = originalFetch;
  vi.restoreAllMocks();
});

describe("API client", () => {
  it("sends cookies and JSON through the centralized client", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    window.fetch = fetchMock;
    await apiRequest("/api/example", {
      method: "POST",
      body: JSON.stringify({ value: 1 }),
    });
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/api/example"),
      expect.objectContaining({ credentials: "include" }),
    );
    const options = fetchMock.mock.calls[0][1] as RequestInit;
    expect(new Headers(options.headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("throws typed API errors", async () => {
    window.fetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "Authentication required." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(apiRequest("/api/auth/me")).rejects.toMatchObject<ApiError>({
      name: "ApiError",
      status: 401,
      message: "Authentication required.",
    });
  });
});
