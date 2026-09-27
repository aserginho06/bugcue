import { afterEach, describe, expect, it, vi } from "vitest";
import { createEmailSender } from "../src/email.js";

afterEach(() => vi.restoreAllMocks());

describe("Resend email delivery", () => {
  it("sends codes with server credentials", async () => {
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));
    const sender = createEmailSender({
      apiKey: "re_server_secret",
      from: "BugCue <account@example.com>",
    });
    await sender.sendRecoveryCode("owner@example.com", "123456");
    expect(request).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer re_server_secret",
        }),
      }),
    );
  });

  it("fails safely when configuration is missing or Resend rejects delivery", async () => {
    await expect(
      createEmailSender({}).sendVerificationCode("owner@example.com", "123456"),
    ).rejects.toThrow("EMAIL_PROVIDER_NOT_CONFIGURED");
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(null, { status: 401 }),
    );
    await expect(
      createEmailSender({
        apiKey: "secret",
        from: "account@example.com",
      }).sendVerificationCode("owner@example.com", "123456"),
    ).rejects.toThrow("EMAIL_DELIVERY_FAILED");
  });
});
