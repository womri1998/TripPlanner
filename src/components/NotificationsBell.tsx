"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Notification } from "@/src/collaboration/schemas";
import { useAuth } from "./auth/AuthProvider";

const POLL_MS = 60_000;

export function NotificationsBell(): React.ReactElement | null {
  const { auth } = useAuth();
  const router = useRouter();
  const [items, setItems] = useState<Notification[]>([]);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement | null>(null);

  const load = useCallback(() => {
    fetch("/api/notifications")
      .then((response) => (response.ok ? response.json() : []))
      .then((data: Notification[]) => setItems(Array.isArray(data) ? data : []))
      .catch(() => undefined);
  }, []);

  // Poll while signed in; also refresh when the tab regains focus.
  useEffect(() => {
    if (!auth.user) {
      setItems([]);
      return;
    }
    load();
    const timer = window.setInterval(load, POLL_MS);
    const onFocus = (): void => load();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [auth.user, load]);

  // Close the dropdown on an outside click.
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent): void => {
      if (wrap.current && !wrap.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (!auth.user) return null;

  const unread = items.filter((item) => !item.readAt).length;

  const markAllRead = async (): Promise<void> => {
    setItems((current) => current.map((item) => (item.readAt ? item : { ...item, readAt: new Date().toISOString() })));
    await fetch("/api/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => undefined);
  };

  const openItem = async (item: Notification): Promise<void> => {
    if (!item.readAt) {
      setItems((current) => current.map((candidate) => (candidate.id === item.id ? { ...candidate, readAt: new Date().toISOString() } : candidate)));
      await fetch("/api/notifications/read", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: [item.id] })
      }).catch(() => undefined);
    }
    setOpen(false);
    if (item.url) router.push(item.url);
  };

  return (
    <div ref={wrap} style={{ position: "relative" }}>
      <button
        type="button"
        className="account-button"
        aria-label={`Notifications${unread > 0 ? ` — ${unread} unread` : ""}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        style={{ position: "relative" }}
      >
        <span aria-hidden style={{ fontSize: 18 }}>🔔</span>
        {unread > 0 && (
          <span
            aria-hidden
            style={{ position: "absolute", top: 0, right: 0, minWidth: 16, height: 16, padding: "0 4px", borderRadius: 999, background: "#dc2626", color: "#fff", fontSize: 10, fontWeight: 700, lineHeight: "16px", textAlign: "center" }}
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          role="menu"
          style={{ position: "absolute", right: 0, top: "calc(100% + 8px)", width: 320, maxHeight: 420, overflowY: "auto", background: "var(--color-background-primary, #fff)", border: "1px solid var(--border, #d5dae3)", borderRadius: 12, boxShadow: "0 12px 32px rgba(15,23,42,0.18)", zIndex: 50 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "10px 12px", borderBottom: "1px solid var(--border, #e5e7eb)" }}>
            <strong style={{ fontSize: 14 }}>Notifications</strong>
            {unread > 0 && (
              <button type="button" className="text-button" onClick={markAllRead}>Mark all read</button>
            )}
          </div>
          {items.length === 0 ? (
            <p style={{ padding: "16px 12px", margin: 0, color: "var(--muted, #6b7280)", fontSize: 13 }}>You’re all caught up.</p>
          ) : (
            <ul style={{ listStyle: "none", margin: 0, padding: 0 }}>
              {items.slice(0, 20).map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => openItem(item)}
                    style={{ display: "block", width: "100%", textAlign: "left", padding: "10px 12px", border: "none", borderBottom: "1px solid var(--border, #f1f5f9)", background: item.readAt ? "transparent" : "var(--surface-2, #eff4ff)", cursor: "pointer" }}
                  >
                    <span style={{ display: "block", fontSize: 13, fontWeight: item.readAt ? 500 : 700, color: "var(--color-text-primary, #111827)" }}>{item.title}</span>
                    {item.body && <span style={{ display: "block", fontSize: 12, color: "var(--muted, #6b7280)", marginTop: 2 }}>{item.body}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
