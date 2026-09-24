export type TechnicalTelemetry = {
  consoleErrors: string[];
  failedRequests: string[];
  stop: () => void;
};

type Subscriber = TechnicalTelemetry & {
  collectConsole: boolean;
  collectNetwork: boolean;
};

const MAX_ENTRIES = 20;
const MAX_MESSAGE_LENGTH = 500;
const subscribers = new Set<Subscriber>();
let restoreInstrumentation: (() => void) | undefined;

function sanitize(value: unknown): string {
  const message = value instanceof Error ? value.message : String(value);
  return message
    .replace(/([?&])[^\s]+/g, "$1[redacted]")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[redacted-email]")
    .replace(
      /\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g,
      "[redacted-jwt]",
    )
    .replace(/\bbearer\s+[A-Za-z0-9._~+/-]+=*/gi, "Bearer [redacted]")
    .replace(
      /\b(password|senha|token|api[_-]?key|apikey|x-api-key)\s*[:=]?\s*[^\s,;]+/gi,
      "$1 [redacted]",
    )
    .slice(0, MAX_MESSAGE_LENGTH);
}

function safePath(rawUrl: string): string {
  try {
    const url = new URL(rawUrl, location.href);
    return `${url.origin}${url.pathname}`;
  } catch {
    return "unknown URL";
  }
}

function append(buffer: string[], message: string) {
  buffer.push(message);
  if (buffer.length > MAX_ENTRIES)
    buffer.splice(0, buffer.length - MAX_ENTRIES);
}

function publishConsole(message: string) {
  subscribers.forEach((subscriber) => {
    if (subscriber.collectConsole) append(subscriber.consoleErrors, message);
  });
}

function publishNetwork(message: string) {
  subscribers.forEach((subscriber) => {
    if (subscriber.collectNetwork) append(subscriber.failedRequests, message);
  });
}

function installInstrumentation() {
  const originalConsoleError = console.error;
  const originalFetch = window.fetch;
  const onError = (event: ErrorEvent) => {
    publishConsole(sanitize(event.error ?? event.message));
  };
  const onUnhandledRejection = (event: PromiseRejectionEvent) => {
    publishConsole(`Unhandled rejection: ${sanitize(event.reason)}`);
  };

  console.error = (...values: unknown[]) => {
    publishConsole(values.map(sanitize).join(" ").slice(0, MAX_MESSAGE_LENGTH));
    originalConsoleError(...values);
  };
  window.fetch = async (input, init) => {
    const method = (
      init?.method ?? (input instanceof Request ? input.method : "GET")
    ).toUpperCase();
    const rawUrl = input instanceof Request ? input.url : String(input);
    try {
      const response = await originalFetch(input, init);
      if (!response.ok) {
        publishNetwork(`${method} ${safePath(rawUrl)} — ${response.status}`);
      }
      return response;
    } catch (error) {
      publishNetwork(`${method} ${safePath(rawUrl)} — network error`);
      throw error;
    }
  };
  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onUnhandledRejection);

  restoreInstrumentation = () => {
    console.error = originalConsoleError;
    window.fetch = originalFetch;
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onUnhandledRejection);
    restoreInstrumentation = undefined;
  };
}

export function startTechnicalTelemetry(options: {
  collectConsole: boolean;
  collectNetwork: boolean;
}): TechnicalTelemetry {
  if (!restoreInstrumentation) installInstrumentation();
  const subscriber: Subscriber = {
    consoleErrors: [],
    failedRequests: [],
    collectConsole: options.collectConsole,
    collectNetwork: options.collectNetwork,
    stop: () => {
      subscribers.delete(subscriber);
      if (subscribers.size === 0) restoreInstrumentation?.();
    },
  };
  subscribers.add(subscriber);
  return subscriber;
}
