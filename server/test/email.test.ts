import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createEmailSender,
  emailDeliveryDiagnostic,
  EmailDeliveryError,
} from "../src/email.js";

const apiKey = "re_private_server_key";
const recipient = "owner@example.com";
const confirmationCode = "123456";
const sender = () =>
  createEmailSender({
    apiKey,
    from: "BugCue <account@example.com>",
  });

afterEach(() => vi.restoreAllMocks());

async function diagnosticFor(response: Response) {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(response);
  try {
    await sender().sendRecoveryCode(recipient, confirmationCode);
  } catch (error) {
    return emailDeliveryDiagnostic(error);
  }
  throw new Error("Expected delivery to fail.");
}

describe("Resend email delivery", () => {
  it("accepts a Resend 200 response", async () => {
    const request = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 200 }));
    await sender().sendRecoveryCode(recipient, confirmationCode);
    expect(request).toHaveBeenCalledWith(
      "https://api.resend.com/emails",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: `Bearer ${apiKey}` }),
      }),
    );
  });

  it("captures safe fields from a Resend 400 error", async () => {
    const diagnostic = await diagnosticFor(
      Response.json(
        {
          name: "validation_error",
          message: `Cannot send ${confirmationCode} to ${recipient} with ${apiKey}`,
        },
        { status: 400 },
      ),
    );
    expect(diagnostic).toMatchObject({
      provider: "resend",
      status: 400,
      code: "validation_error",
    });
    const output = JSON.stringify(diagnostic);
    expect(output).not.toContain(apiKey);
    expect(output).not.toContain(recipient);
    expect(output).not.toContain(confirmationCode);
  });

  it.each([401, 403])("preserves Resend HTTP %s safely", async (status) => {
    const diagnostic = await diagnosticFor(
      Response.json(
        { type: "authentication_error", message: "API key is invalid." },
        { status },
      ),
    );
    expect(diagnostic).toEqual({
      provider: "resend",
      status,
      code: "authentication_error",
      message: "API key is invalid.",
    });
  });

  it("handles a malformed provider response without logging its body", async () => {
    const diagnostic = await diagnosticFor(
      new Response(`bad response ${apiKey} ${recipient} ${confirmationCode}`, {
        status: 502,
      }),
    );
    expect(diagnostic).toEqual({
      provider: "resend",
      status: 502,
      code: "invalid_provider_response",
      message: "Resend returned a non-JSON error response.",
    });
  });

  it("uses a safe typed error when configuration is missing", async () => {
    await expect(
      createEmailSender({}).sendVerificationCode(recipient, confirmationCode),
    ).rejects.toBeInstanceOf(EmailDeliveryError);
  });
});
