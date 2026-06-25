import { appendFile, mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { TelemetryEvent, TelemetryKind } from "./types";

/**
 * Append-only telemetry persistence.
 *
 * Events are written as newline-delimited JSON (one file per UTC day,
 * `YYYY-MM-DD.jsonl`) under `.tripplanner/telemetry/`. This keeps writes O(1)
 * and avoids rewriting the main data store on every request. Set
 * `TRIPPLANNER_TELEMETRY_DIR=:memory:` (used by tests) to keep everything in a
 * process-local array instead.
 */

const memory: TelemetryEvent[] = [];
let writeQueue: Promise<void> = Promise.resolve();

const telemetryDir = (): string =>
  process.env.TRIPPLANNER_TELEMETRY_DIR ?? path.join(process.cwd(), ".tripplanner", "telemetry");

const isInMemory = (): boolean => telemetryDir() === ":memory:";

const dayKey = (iso: string): string => iso.slice(0, 10);

const fileForDay = (day: string): string => path.join(telemetryDir(), `${day}.jsonl`);

/**
 * Record one event. Fire-and-forget: telemetry must never break a request, so
 * write failures are logged to the console and swallowed. Writes are serialized
 * through a promise queue to avoid interleaved appends.
 */
export const recordEvent = (event: TelemetryEvent): void => {
  if (isInMemory()) {
    memory.push(event);
    return;
  }
  const dir = telemetryDir();
  const file = fileForDay(dayKey(event.ts));
  const line = `${JSON.stringify(event)}\n`;
  writeQueue = writeQueue
    .then(async () => {
      await mkdir(dir, { recursive: true });
      await appendFile(file, line, "utf8");
    })
    .catch((error) => {
      console.error("[telemetry] failed to persist event", error);
    });
};

/** Resolve once all queued writes have flushed (used by tests and shutdown). */
export const flushTelemetry = (): Promise<void> => writeQueue;

/** Clear the in-memory store and reset the write queue (tests only). */
export const resetTelemetry = (): void => {
  memory.length = 0;
  writeQueue = Promise.resolve();
};

export interface ReadQuery {
  /** Inclusive lower bound (epoch ms). */
  sinceMs?: number;
  /** Inclusive upper bound (epoch ms). */
  untilMs?: number;
  kinds?: TelemetryKind[];
  userId?: string;
  /** Keep only the most recent N events after filtering. */
  limit?: number;
}

const parseLines = (raw: string): TelemetryEvent[] => {
  const events: TelemetryEvent[] = [];
  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      events.push(JSON.parse(trimmed) as TelemetryEvent);
    } catch {
      // A torn/partial final line should never abort aggregation.
    }
  }
  return events;
};

const dayStringsInRange = (sinceMs?: number, untilMs?: number): string[] | null => {
  if (sinceMs === undefined || untilMs === undefined) return null;
  const days: string[] = [];
  const start = new Date(sinceMs);
  start.setUTCHours(0, 0, 0, 0);
  for (let cursor = start.getTime(); cursor <= untilMs; cursor += 86_400_000) {
    days.push(new Date(cursor).toISOString().slice(0, 10));
  }
  return days;
};

const readFromDisk = async (query: ReadQuery): Promise<TelemetryEvent[]> => {
  const dir = telemetryDir();
  let files: string[];
  try {
    files = (await readdir(dir)).filter((name) => name.endsWith(".jsonl"));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  // When a date range is given, only open the files that can contain matches.
  const wanted = dayStringsInRange(query.sinceMs, query.untilMs);
  if (wanted) {
    const wantedSet = new Set(wanted.map((day) => `${day}.jsonl`));
    files = files.filter((name) => wantedSet.has(name));
  }
  const batches = await Promise.all(
    files.map(async (name) => parseLines(await readFile(path.join(dir, name), "utf8").catch(() => "")))
  );
  return batches.flat();
};

/** Read events matching `query`, sorted oldest → newest. */
export const readEvents = async (query: ReadQuery = {}): Promise<TelemetryEvent[]> => {
  const all = isInMemory() ? [...memory] : await readFromDisk(query);
  let filtered = all.filter((event) => {
    const ts = Date.parse(event.ts);
    if (query.sinceMs !== undefined && ts < query.sinceMs) return false;
    if (query.untilMs !== undefined && ts > query.untilMs) return false;
    if (query.kinds && !query.kinds.includes(event.kind)) return false;
    if (query.userId !== undefined && event.userId !== query.userId) return false;
    return true;
  });
  filtered.sort((a, b) => Date.parse(a.ts) - Date.parse(b.ts));
  if (query.limit !== undefined && filtered.length > query.limit) {
    filtered = filtered.slice(filtered.length - query.limit);
  }
  return filtered;
};
