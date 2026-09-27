export interface EmailSender {
  sendRecoveryCode(email: string, code: string): Promise<void>;
  sendVerificationCode(email: string, code: string): Promise<void>;
}

type ResendOptions = { apiKey?: string; from?: string };

export function createEmailSender(options: ResendOptions): EmailSender {
  const send = async (to: string, subject: string, code: string) => {
    if (!options.apiKey || !options.from) {
      throw new Error("EMAIL_PROVIDER_NOT_CONFIGURED");
    }
    const response = await fetch("https://api.resend.com/emails", {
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
    if (!response.ok) throw new Error("EMAIL_DELIVERY_FAILED");
  };
  return {
    sendRecoveryCode: (email, code) =>
      send(email, "Reset your BugCue password", code),
    sendVerificationCode: (email, code) =>
      send(email, "Verify your BugCue email", code),
  };
}
