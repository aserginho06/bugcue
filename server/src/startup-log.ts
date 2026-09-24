export function startupLog(
  stage: string,
  values: {
    host?: string;
    port?: number;
    error?: string;
    configIssues?: { field: string; message: string }[];
  } = {},
) {
  process.stdout.write(`${JSON.stringify({ stage, ...values })}\n`);
}

export function safeErrorName(error: unknown) {
  return error instanceof Error ? error.name : "UnknownError";
}
