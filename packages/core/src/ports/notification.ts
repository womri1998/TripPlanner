import type { PermissionState } from "./types";

export interface LocalNotification {
  id: string;
  title: string;
  body: string;
  /** When to fire, epoch milliseconds. Omit to fire immediately. */
  when?: number;
  /** Opaque payload routed back to the app on tap (e.g. a trip/day deep link). */
  data?: Record<string, string>;
}

/**
 * Local + scheduled notifications. Drives the re-fetch-on-approach weather nudge and
 * "leave now" reminders. Web → Notifications API/service worker; Expo → `expo-notifications`;
 * Tauri → notification plugin. Push (remote) is a later concern tied to hosted storage (T-007).
 */
export interface NotificationPort {
  requestPermission(): Promise<PermissionState>;
  schedule(notification: LocalNotification): Promise<void>;
  cancel(id: string): Promise<void>;
}
