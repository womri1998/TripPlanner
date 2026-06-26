import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { decryptSecret, encryptSecret } from "../auth/secretCrypto";
import { TripPlan, TripRequest } from "@tripplanner/core/schemas";
import { BlobRef, TripPhoto } from "../photos/schemas";
import { MemberRole, Poll, PreferenceSet, TripVisibility, UserProfile } from "./schemas";

export type UserRecord = {
  id: string;
  email: string;
  name: string;
  image?: string;
  passwordHash?: string;
  passwordSalt?: string;
  googleSub?: string;
  googleEmail?: string;
  createdAt: string;
  updatedAt: string;
};

export type SessionRecord = {
  tokenHash: string;
  userId: string;
  expiresAt: string;
  createdAt: string;
};

export type OAuthStateRecord = {
  stateHash: string;
  codeVerifier: string;
  nonce: string;
  mode: "login" | "link";
  userId?: string;
  returnTo: string;
  redirectUri: string;
  expiresAt: string;
};

export type TripRecord = {
  id: string;
  title: string;
  destination: string;
  ownerId: string;
  inviteCode: string;
  /** Public trips surface in the social feed; defaults to public for new trips. */
  visibility?: TripVisibility;
  plan?: TripPlan;
  /** The traveler's request the plan was generated from — kept so refine/regeneration stay preference-faithful. */
  request?: TripRequest;
  /** Owner-owns photo accounting (ADR-0001 D5); defaults to `ownerId` when unset. */
  billingOwnerId?: string;
  /** Free-tier photo path (ADR-0001 D7): a linked Google Photos shared album. */
  googlePhotosAlbumUrl?: string;
  /** Who opened the shared album, and when (the album opens once per group). */
  albumOpenedBy?: string;
  albumOpenedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type MembershipRecord = {
  tripId: string;
  userId: string;
  role: MemberRole;
  joinedAt: string;
  preferences: PreferenceSet;
};

/** A social follow edge: `followerId` follows `followeeId`. */
export type FollowRecord = {
  followerId: string;
  followeeId: string;
  createdAt: string;
};

/** A traveller's GPS trail + inferred/manual visits for one trip. */
export type TripProgressRecord = {
  tripId: string;
  userId: string;
  trail: Array<{ lat: number; lng: number; t: number; accuracy?: number }>;
  visits: Array<{ stopId: string; dayNumber: number; arrivedAt: string; dwellMinutes: number; source: "inferred" | "manual"; departedAt?: string }>;
  /** Manual overrides keyed by stopId: true = confirm visited, false = clear. */
  overrides: Record<string, boolean>;
  /** Explicit departure times keyed by stopId ("I'm leaving now"), ISO strings. */
  departures: Record<string, string>;
  updatedAt: string;
};

/** A point-in-time snapshot of a trip's plan, for the version timeline. */
export type TripVersionRecord = {
  id: string;
  tripId: string;
  plan: TripPlan;
  authorId: string;
  label: string;
  createdAt: string;
};

export type ProposalComment = { id: string; userId: string; text: string; createdAt: string };

/** A proposed change to a trip's plan, awaiting owner/editor approval. */
export type ProposalRecord = {
  id: string;
  tripId: string;
  authorId: string;
  title: string;
  message: string;
  plan: TripPlan;
  status: "open" | "approved" | "rejected";
  comments: ProposalComment[];
  createdAt: string;
  decidedBy?: string;
  decidedAt?: string;
};

/** A user's Google Calendar authorization (calendar.events scope, offline). */
export type CalendarConnectionRecord = {
  userId: string;
  refreshToken: string;
  accessToken?: string;
  accessTokenExpiresAt?: string;
  calendarId: string;
  scope: string;
  googleEmail?: string;
  connectedAt: string;
  updatedAt: string;
};

/** Per (user, trip) mapping from our stable event keys to Google event ids. */
export type CalendarEventMapRecord = {
  userId: string;
  tripId: string;
  events: Record<string, { eventId: string; hash: string }>;
  updatedAt: string;
};

export type CalendarOAuthStateRecord = {
  stateHash: string;
  codeVerifier: string;
  userId: string;
  returnTo: string;
  redirectUri: string;
  expiresAt: string;
};

/** A user's Gmail read authorization (gmail.readonly, offline) for booking auto-fill. */
export type GmailConnectionRecord = {
  userId: string;
  refreshToken: string;
  accessToken?: string;
  accessTokenExpiresAt?: string;
  scope: string;
  googleEmail?: string;
  connectedAt: string;
  updatedAt: string;
};

export type GmailOAuthStateRecord = CalendarOAuthStateRecord;

/** An in-app notification delivered to one user (e.g. a group event on a trip). */
export type NotificationRecord = {
  id: string;
  /** Recipient. */
  userId: string;
  tripId?: string;
  type: string;
  title: string;
  body?: string;
  /** Where clicking the notification navigates. */
  url?: string;
  /** Who triggered it. */
  actorId?: string;
  createdAt: string;
  readAt?: string;
};

export type Database = {
  users: UserRecord[];
  profiles: UserProfile[];
  sessions: SessionRecord[];
  oauthStates: OAuthStateRecord[];
  trips: TripRecord[];
  memberships: MembershipRecord[];
  follows: FollowRecord[];
  tripProgress: TripProgressRecord[];
  tripVersions: TripVersionRecord[];
  proposals: ProposalRecord[];
  polls: Poll[];
  calendarConnections: CalendarConnectionRecord[];
  calendarEventMaps: CalendarEventMapRecord[];
  calendarOAuthStates: CalendarOAuthStateRecord[];
  gmailConnections: GmailConnectionRecord[];
  gmailOAuthStates: GmailOAuthStateRecord[];
  tripPhotos: TripPhoto[];
  blobRefs: BlobRef[];
  notifications: NotificationRecord[];
};

const emptyDatabase = (): Database => ({
  users: [],
  profiles: [],
  sessions: [],
  oauthStates: [],
  trips: [],
  memberships: [],
  follows: [],
  tripProgress: [],
  tripVersions: [],
  proposals: [],
  polls: [],
  calendarConnections: [],
  calendarEventMaps: [],
  calendarOAuthStates: [],
  gmailConnections: [],
  gmailOAuthStates: [],
  tripPhotos: [],
  blobRefs: [],
  notifications: []
});

let queue = Promise.resolve();
let memoryDatabase: Database | null = null;

const dataFile = (): string =>
  process.env.TRIPPLANNER_DATA_FILE
  ?? path.join(process.cwd(), ".tripplanner", "data.json");

/**
 * Apply `transform` to every secret token field (Google OAuth refresh/access
 * tokens) on the connection records, returning a copy. Used to encrypt on the
 * way to disk and decrypt on the way back, so the in-memory {@link Database}
 * always holds plaintext and the rest of the code is unaffected.
 */
const mapConnectionSecrets = (database: Database, transform: (value: string) => string): Database => {
  const apply = <T extends { refreshToken: string; accessToken?: string }>(record: T): T => ({
    ...record,
    refreshToken: transform(record.refreshToken),
    ...(record.accessToken !== undefined ? { accessToken: transform(record.accessToken) } : {})
  });
  return {
    ...database,
    calendarConnections: database.calendarConnections.map(apply),
    gmailConnections: database.gmailConnections.map(apply)
  };
};

const readDatabase = async (): Promise<Database> => {
  if (dataFile() === ":memory:") return structuredClone(memoryDatabase ?? emptyDatabase());
  try {
    const parsed = { ...emptyDatabase(), ...JSON.parse(await readFile(dataFile(), "utf8")) } as Database;
    return mapConnectionSecrets(parsed, decryptSecret);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyDatabase();
    throw error;
  }
};

const writeDatabase = async (database: Database): Promise<void> => {
  if (dataFile() === ":memory:") {
    memoryDatabase = structuredClone(database);
    return;
  }
  const file = dataFile();
  await mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.${Date.now()}.tmp`;
  const serializable = mapConnectionSecrets(database, encryptSecret);
  await writeFile(temporary, JSON.stringify(serializable, null, 2), { encoding: "utf8", mode: 0o600 });
  try {
    await rename(temporary, file);
  } catch (error) {
    if (!["EEXIST", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
    await rm(file, { force: true });
    await rename(temporary, file);
  }
};

export const resetMemoryStore = (): void => {
  memoryDatabase = null;
  queue = Promise.resolve();
};

export const readStore = async <T>(reader: (database: Database) => T | Promise<T>): Promise<T> => {
  await queue;
  return reader(await readDatabase());
};

export const updateStore = async <T>(updater: (database: Database) => T | Promise<T>): Promise<T> => {
  let resolveQueue: () => void = () => undefined;
  const previous = queue;
  queue = new Promise<void>((resolve) => {
    resolveQueue = resolve;
  });
  await previous;
  try {
    const database = await readDatabase();
    const result = await updater(database);
    await writeDatabase(database);
    return result;
  } finally {
    resolveQueue();
  }
};
