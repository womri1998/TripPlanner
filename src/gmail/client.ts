import { ExternalServiceError } from "../tools/errors";

/**
 * Thin, read-only Gmail API client. Network-facing; pure parsing lives in
 * templates.ts / llmParser.ts. Not exercised by offline tests.
 */

const API = "https://gmail.googleapis.com/gmail/v1/users/me";

export type GmailMessage = {
  id: string;
  from: string;
  subject: string;
  date: string;
  /** Decoded plain-text body (HTML stripped when only HTML is present). */
  body: string;
  snippet: string;
};

type RawPart = { mimeType?: string; body?: { data?: string }; parts?: RawPart[] };
type RawMessage = { id?: string; snippet?: string; payload?: RawPart & { headers?: Array<{ name?: string; value?: string }> } };

const authHeaders = (accessToken: string): HeadersInit => ({ Authorization: `Bearer ${accessToken}` });

const get = async <T>(url: string, accessToken: string, label: string): Promise<T> => {
  const response = await fetch(url, { headers: authHeaders(accessToken) });
  if (!response.ok) {
    throw new ExternalServiceError("API_FAILURE", `${label} failed (${response.status}).`, response.status >= 500 ? 502 : response.status, await response.text().catch(() => undefined));
  }
  return (await response.json()) as T;
};

export const gmailGetProfile = async (accessToken: string): Promise<{ emailAddress?: string }> =>
  get<{ emailAddress?: string }>(`${API}/profile`, accessToken, "Gmail profile");

export const gmailListMessageIds = async (accessToken: string, query: string, maxResults = 15): Promise<string[]> => {
  const params = new URLSearchParams({ q: query, maxResults: String(maxResults) });
  const data = await get<{ messages?: Array<{ id?: string }> }>(`${API}/messages?${params.toString()}`, accessToken, "Gmail message list");
  return (data.messages ?? []).flatMap((message) => (message.id ? [message.id] : []));
};

const decodeBase64Url = (data?: string): string => (data ? Buffer.from(data, "base64url").toString("utf8") : "");

const stripHtml = (html: string): string =>
  html
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&[a-z]+;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

/** Depth-first collect of body text, preferring text/plain over stripped HTML. */
const extractBody = (part?: RawPart): string => {
  if (!part) return "";
  const plain: string[] = [];
  const html: string[] = [];
  const walk = (node: RawPart): void => {
    if (node.mimeType === "text/plain") plain.push(decodeBase64Url(node.body?.data));
    else if (node.mimeType === "text/html") html.push(stripHtml(decodeBase64Url(node.body?.data)));
    for (const child of node.parts ?? []) walk(child);
  };
  walk(part);
  const text = (plain.join("\n").trim() || html.join("\n").trim());
  return text.slice(0, 8000); // cap to keep LLM prompts bounded
};

export const gmailGetMessage = async (accessToken: string, id: string): Promise<GmailMessage> => {
  const data = await get<RawMessage>(`${API}/messages/${encodeURIComponent(id)}?format=full`, accessToken, "Gmail message");
  const headers = data.payload?.headers ?? [];
  const header = (name: string): string => headers.find((entry) => entry.name?.toLowerCase() === name.toLowerCase())?.value ?? "";
  return {
    id: data.id ?? id,
    from: header("from"),
    subject: header("subject"),
    date: header("date"),
    body: extractBody(data.payload),
    snippet: data.snippet ?? ""
  };
};
