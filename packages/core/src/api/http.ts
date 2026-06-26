/**
 * Minimal HTTP shapes so the API client stays free of DOM/Node types (the core boundary
 * guard forbids them). Every target runtime — browser, React Native/Hermes, Node 18+, the
 * Tauri webview — has a global `fetch` that is structurally compatible with {@link Fetcher},
 * so platforms simply pass their `fetch` in. This is the HTTP equivalent of a capability port.
 */
export interface HttpResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}

export interface HttpRequestInit {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
}

/** A `fetch`-compatible function. Pass the platform's global `fetch`. */
export type Fetcher = (url: string, init?: HttpRequestInit) => Promise<HttpResponse>;
