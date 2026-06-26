import { NextResponse } from "next/server";
import { PublicUser } from "../collaboration/schemas";
import { readStore, updateStore, UserRecord } from "../collaboration/store";
import { hashToken, randomToken } from "./crypto";

const SESSION_COOKIE = "tripplanner_session";
const SESSION_DAYS = 30;

const cookieValue = (request: Request, name: string): string | undefined => {
  const header = request.headers.get("cookie") ?? "";
  return header.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`))?.slice(name.length + 1);
};

/**
 * The bearer token from the `Authorization` header, used by native/in-car clients that
 * cannot rely on the cookie (ADR-0003 §D5). It is the same opaque session token the cookie
 * carries — just presented explicitly instead of ambiently.
 */
export const bearerToken = (request: Request): string | undefined => {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "");
  return match ? match[1].trim() : undefined;
};

/** The raw session token for this request: a bearer token (native) takes precedence over the cookie (browser). */
const sessionToken = (request: Request): string | undefined => {
  const bearer = bearerToken(request);
  if (bearer) return bearer;
  const cookie = cookieValue(request, SESSION_COOKIE);
  return cookie ? decodeURIComponent(cookie) : undefined;
};

export const toPublicUser = (user: UserRecord): PublicUser => ({
  id: user.id,
  email: user.email,
  name: user.name,
  image: user.image,
  googleLinked: Boolean(user.googleSub),
  localPasswordEnabled: Boolean(user.passwordHash)
});

export const createSession = async (userId: string): Promise<string> => {
  const token = randomToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + SESSION_DAYS * 86_400_000).toISOString();
  await updateStore((database) => {
    database.sessions = database.sessions.filter((session) => new Date(session.expiresAt) > now);
    database.sessions.push({ tokenHash: hashToken(token), userId, createdAt: now.toISOString(), expiresAt });
  });
  return token;
};

export const setSessionCookie = (response: NextResponse, token: string): void => {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_DAYS * 86_400
  });
};

export const clearSessionCookie = (response: NextResponse): void => {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0
  });
};

export const getSessionUser = async (request: Request): Promise<UserRecord | null> => {
  const token = sessionToken(request);
  if (!token) return null;
  const tokenHash = hashToken(token);
  return readStore((database) => {
    const session = database.sessions.find((candidate) => candidate.tokenHash === tokenHash && new Date(candidate.expiresAt) > new Date());
    return session ? database.users.find((user) => user.id === session.userId) ?? null : null;
  });
};

export const destroySession = async (request: Request): Promise<void> => {
  const token = sessionToken(request);
  if (!token) return;
  const tokenHash = hashToken(token);
  await updateStore((database) => {
    database.sessions = database.sessions.filter((session) => session.tokenHash !== tokenHash);
  });
};

export const requireUser = async (request: Request): Promise<UserRecord> => {
  const user = await getSessionUser(request);
  if (!user) throw Object.assign(new Error("Authentication required."), { status: 401, code: "UNAUTHENTICATED" });
  return user;
};
