import { randomUUID } from "node:crypto";
import { profileSchema, PublicUser, UserProfile } from "../collaboration/schemas";
import { readStore, updateStore, UserRecord } from "../collaboration/store";
import { hashPassword, verifyDecoyPassword, verifyPassword } from "./crypto";
import { toPublicUser } from "./session";

const normalizeEmail = (email: string): string => email.trim().toLowerCase();
const emptyPreferences = () => ({
  interests: [],
  foodPreferences: [],
  accessibilityNeeds: [],
  mustSee: [],
  exclusions: []
});

export const registerLocalUser = async (input: { email: string; password: string; name: string }): Promise<UserRecord> => {
  const email = normalizeEmail(input.email);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw Object.assign(new Error("Enter a valid email address."), { status: 400, code: "INVALID_EMAIL", logContext: { email } });
  if (input.password.length < 12) throw Object.assign(new Error("Password must contain at least 12 characters."), { status: 400, code: "WEAK_PASSWORD", logContext: { email, passwordLength: input.password.length } });
  if (input.name.trim().length < 2) throw Object.assign(new Error("Name must contain at least 2 characters."), { status: 400, code: "INVALID_NAME", logContext: { email } });
  const credentials = await hashPassword(input.password);
  return updateStore((database) => {
    if (database.users.some((user) => user.email === email)) throw Object.assign(new Error("An account already exists for this email."), { status: 409, code: "EMAIL_TAKEN", logMessage: `Registration blocked: ${email} already has an account.`, logContext: { email } });
    const now = new Date().toISOString();
    const user: UserRecord = {
      id: randomUUID(),
      email,
      name: input.name.trim(),
      passwordHash: credentials.hash,
      passwordSalt: credentials.salt,
      createdAt: now,
      updatedAt: now
    };
    database.users.push(user);
    database.profiles.push(profileSchema.parse({
      userId: user.id,
      displayName: user.name,
      bio: "",
      homeCity: "",
      defaultPreferences: emptyPreferences()
    }));
    return user;
  });
};

export const authenticateLocalUser = async (emailInput: string, password: string): Promise<UserRecord> => {
  const email = normalizeEmail(emailInput);
  const user = await readStore((database) => database.users.find((candidate) => candidate.email === email) ?? null);

  // Always perform exactly one scrypt verification — against a constant decoy
  // credential when the account is missing or has no local password — so the
  // response time is identical in all three cases and can't be timed to discover
  // whether an email is registered (user enumeration). The generic message +
  // status below already hide the reason from the response body; this closes the
  // remaining side channel.
  const hasLocalPassword = Boolean(user?.passwordHash && user?.passwordSalt);
  const passwordMatches = hasLocalPassword
    ? await verifyPassword(password, user!.passwordHash!, user!.passwordSalt!)
    : await verifyDecoyPassword(password);

  const reason = !user
    ? "USER_NOT_FOUND"
    : !hasLocalPassword
      ? "NO_LOCAL_PASSWORD"
      : !passwordMatches
        ? "WRONG_PASSWORD"
        : undefined;

  if (reason) {
    throw Object.assign(new Error("Email or password is incorrect."), {
      status: 401,
      code: "INVALID_CREDENTIALS",
      reason,
      logMessage: `Local sign-in failed for ${email} (${reason}).`,
      logContext: { email, reason, googleLinked: Boolean(user?.googleSub) }
    });
  }
  return user!;
};

export const getProfile = async (userId: string): Promise<UserProfile> =>
  readStore((database) => {
    const user = database.users.find((candidate) => candidate.id === userId);
    if (!user) throw Object.assign(new Error("User not found."), { status: 404 });
    return database.profiles.find((profile) => profile.userId === userId)
      ?? profileSchema.parse({ userId, displayName: user.name, defaultPreferences: emptyPreferences() });
  });

export const updateProfile = async (userId: string, input: unknown): Promise<UserProfile> => {
  const parsed = profileSchema.omit({ userId: true }).partial().parse(input);
  return updateStore((database) => {
    const current = database.profiles.find((profile) => profile.userId === userId);
    const user = database.users.find((candidate) => candidate.id === userId);
    if (!user) throw Object.assign(new Error("User not found."), { status: 404 });
    const next = profileSchema.parse({
      userId,
      displayName: parsed.displayName ?? current?.displayName ?? user.name,
      bio: parsed.bio ?? current?.bio ?? "",
      homeCity: parsed.homeCity ?? current?.homeCity ?? "",
      avatarUrl: parsed.avatarUrl ?? current?.avatarUrl,
      defaultPreferences: {
        ...emptyPreferences(),
        ...current?.defaultPreferences,
        ...parsed.defaultPreferences
      }
    });
    database.profiles = database.profiles.filter((profile) => profile.userId !== userId);
    database.profiles.push(next);
    user.name = next.displayName;
    user.image = next.avatarUrl ?? user.image;
    user.updatedAt = new Date().toISOString();
    return next;
  });
};

export const setLocalPassword = async (userId: string, password: string): Promise<void> => {
  if (password.length < 12) throw Object.assign(new Error("Password must contain at least 12 characters."), { status: 400 });
  const credentials = await hashPassword(password);
  await updateStore((database) => {
    const user = database.users.find((candidate) => candidate.id === userId);
    if (!user) throw Object.assign(new Error("User not found."), { status: 404 });
    user.passwordHash = credentials.hash;
    user.passwordSalt = credentials.salt;
    user.updatedAt = new Date().toISOString();
  });
};

export const findPublicUser = async (userId: string): Promise<PublicUser | null> =>
  readStore((database) => {
    const user = database.users.find((candidate) => candidate.id === userId);
    return user ? toPublicUser(user) : null;
  });
