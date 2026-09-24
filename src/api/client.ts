const defaultApiUrl = import.meta.env.PROD
  ? window.location.origin
  : "http://127.0.0.1:3001";
const apiUrl = (import.meta.env.VITE_API_URL ?? defaultApiUrl).replace(
  /\/$/,
  "",
);

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly issues?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => undefined)) as
      { error?: string; issues?: unknown } | undefined;
    throw new ApiError(
      payload?.error ?? `Request failed with status ${response.status}.`,
      response.status,
      payload?.issues,
    );
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export async function apiBlob(path: string): Promise<Blob> {
  const response = await fetch(`${apiUrl}${path}`, { credentials: "include" });
  if (!response.ok)
    throw new ApiError("Screenshot is unavailable.", response.status);
  return response.blob();
}

export const API_URL = apiUrl;
