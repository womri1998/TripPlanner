import { randomUUID } from "node:crypto";
import { Database, NotificationRecord, readStore, updateStore } from "./store";

/**
 * Fan a single group event out to one notification per trip member. Called from
 * within an `updateStore` transaction (it mutates `database` directly) so delivery
 * is atomic with the change that triggered it.
 */
export const notifyTripMembers = (
  database: Database,
  input: { tripId: string; type: string; title: string; body?: string; url?: string; actorId?: string; excludeActor?: boolean }
): void => {
  const now = new Date().toISOString();
  for (const member of database.memberships) {
    if (member.tripId !== input.tripId) continue;
    if (input.excludeActor && member.userId === input.actorId) continue;
    const record: NotificationRecord = {
      id: randomUUID(),
      userId: member.userId,
      tripId: input.tripId,
      type: input.type,
      title: input.title,
      body: input.body,
      url: input.url,
      actorId: input.actorId,
      createdAt: now
    };
    database.notifications.push(record);
  }
};

/** A user's notifications, most recent first. */
export const listNotifications = async (userId: string, limit = 50): Promise<NotificationRecord[]> =>
  readStore((database) =>
    database.notifications
      .filter((notification) => notification.userId === userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit)
  );

/** Mark the given notifications read (or all of the user's unread when `ids` is omitted). */
export const markNotificationsRead = async (userId: string, ids?: string[]): Promise<{ updated: number }> =>
  updateStore((database) => {
    const now = new Date().toISOString();
    const target = ids ? new Set(ids) : null;
    let updated = 0;
    for (const notification of database.notifications) {
      if (notification.userId !== userId || notification.readAt) continue;
      if (target && !target.has(notification.id)) continue;
      notification.readAt = now;
      updated += 1;
    }
    return { updated };
  });
