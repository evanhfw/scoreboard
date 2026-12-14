import { mockApi, mockPostSSE, mockSubscribeSSE } from "./mock-api";

export const isDemoMode = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

type ApiOptions = Omit<RequestInit, "body"> & { body?: unknown };

export async function api<T = unknown>(path: string, options: ApiOptions = {}): Promise<T> {
  if (isDemoMode) {
    return mockApi<T>(path, options);
  }
  const { body, headers, ...rest } = options;
  const res = await fetch(path, {
    credentials: "include",
    ...rest,
    headers: {
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (!res.ok) {
    let code = "request_failed";
    let message = res.statusText || "Request failed";
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      code = data.error ?? code;
      message = data.message ?? message;
    } catch {
      // Non-JSON error body; keep status text.
    }
    // Staging reserves HTTP 401 for the proxy's Basic Auth challenge.
    const status = res.status === 403 && code === "unauthorized" ? 401 : res.status;
    throw new ApiError(status, code, message);
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export function isUnauthorized(err: unknown): boolean {
  return err instanceof ApiError && err.status === 401;
}

/** Subscribe to the same-origin SSE stream. Returns a cleanup function. */
export function subscribeSSE(
  path: string,
  handlers: Record<string, (data: unknown) => void>,
  onConnection?: (connected: boolean) => void,
): () => void {
  if (isDemoMode) {
    return mockSubscribeSSE(path, handlers, onConnection);
  }
  const source = new EventSource(path, { withCredentials: true });
  source.onopen = () => onConnection?.(true);
  source.onerror = () => onConnection?.(false);
  for (const [event, handler] of Object.entries(handlers)) {
    source.addEventListener(event, (e) => {
      const data = (e as MessageEvent<string>).data;
      try {
        handler(JSON.parse(data));
      } catch {
        // Ignore malformed frames; heartbeat comments never reach here.
      }
    });
  }
  return () => source.close();
}

/** POST a JSON body and consume a same-origin SSE response without EventSource. */
export async function postSSE(
  path: string,
  body: unknown,
  onEvent: (event: string, data: unknown) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (isDemoMode) {
    return mockPostSSE(path, body, onEvent, signal);
  }
  const res = await fetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json", Accept: "text/event-stream" },
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok || !res.body) {
    let message = res.statusText || "Stream failed";
    let status = res.status;
    try {
      const data = (await res.json()) as { error?: string; message?: string };
      if (status === 403 && data.error === "unauthorized") status = 401;
      message = data.message ?? message;
    } catch {
      // Keep status text.
    }
    throw new ApiError(status, "stream_failed", message);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sep: number;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const frame = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      let event = "message";
      const dataLines: string[] = [];
      for (const line of frame.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) dataLines.push(line.slice(5).trimStart());
      }
      if (dataLines.length === 0) continue;
      const raw = dataLines.join("\n");
      let parsed: unknown = raw;
      try {
        parsed = JSON.parse(raw);
      } catch {
        // Plain-text token payload.
      }
      onEvent(event, parsed);
    }
  }
}
