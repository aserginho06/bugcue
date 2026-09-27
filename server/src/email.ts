export interface EmailSender {
  sendRecoveryCode(email: string, code: string): Promise<void>;
  sendVerificationCode(email: string, code: string): Promise<void>;
}

type ResendOptions = { apiKey?: string; from?: string };

export class EmailDeliveryError extends Error {
  readonly provider = "resend" as const;

  constructor(
    readonly status: number | undefined,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export function emailDeliveryDiagnostic(error: unknown) {
  if (error instanceof EmailDeliveryError) {
    return {
      provider: error.provider,
      ...(error.status ? { status: error.status } : {}),
      code: error.code,
      message: error.message,
    };
  }
  return {
    provider: "resend" as const,
    code: "email_delivery_failed",
    message: "Email delivery failed.",
  };
}

function sanitizeProviderText(value: unknown, secrets: string[]) {
  let text = typeof value === "string" ? value : "";
  for (const secret of secrets) {
    if (secret) text = text.replaceAll(secret, "[redacted]");
  }
  return text
    .replace(/\bre_[A-Za-z0-9_-]+\b/g, "[redacted-api-key]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(/\bbearer\s+[^\s,;]+/gi, "Bearer [redacted]")
    .replace(/\b\d{6}\b/g, "[redacted-code]")
    .slice(0, 300);
}

async function resendError(response: Response, secrets: string[]) {
  const raw = await response.text().catch(() => "");
  let body: Record<string, unknown> | undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      body = parsed as Record<string, unknown>;
    }
  } catch {
    return new EmailDeliveryError(
      response.status,
      "invalid_provider_response",
      "Resend returned a non-JSON error response.",
    );
  }
  const providerCode = body?.code ?? body?.type ?? body?.name;
  const code =
    sanitizeProviderText(providerCode, secrets) || "resend_request_failed";
  const message =
    sanitizeProviderText(body?.message, secrets) || "Resend request failed.";
  return new EmailDeliveryError(response.status, code, message);
}

export function createEmailSender(options: ResendOptions): EmailSender {
  const send = async (to: string, subject: string, code: string) => {
    if (!options.apiKey || !options.from) {
      throw new EmailDeliveryError(
        undefined,
        "email_provider_not_configured",
        "Resend email delivery is not configured.",
      );
    }
    const secrets = [options.apiKey, to, code];
    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${options.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: options.from,
          to: [to],
          subject,
          text: `Your BugCue confirmation code is ${code}. It expires in 15 minutes. If you did not request it, ignore this email.`,
        }),
      });
    } catch {
      throw new EmailDeliveryError(
        undefined,
        "network_error",
        "Resend request failed.",
      );
    }
    if (!response.ok) throw await resendError(response, secrets);
  };
  return {
    sendRecoveryCode: (email, code) =>
      send(email, "Reset your BugCue password", code),
    sendVerificationCode: (email, code) =>
      send(email, "Verify your BugCue email", code),
  };
}
