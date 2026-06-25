"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "./auth/AuthProvider";
import { NotificationsBell } from "./NotificationsBell";
import { ThemeToggle } from "./ThemeToggle";

type NavItem = { href: string; label: string; match: (pathname: string) => boolean };

const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Discover", match: (p) => p === "/" },
  { href: "/trips", label: "My trips", match: (p) => p.startsWith("/trips") },
  { href: "/feed", label: "Feed", match: (p) => p.startsWith("/feed") }
];

export function AppNav(): React.ReactElement {
  const pathname = usePathname() ?? "/";
  const { auth, openAccount } = useAuth();

  return (
    <header className="app-nav">
      <Link href="/" className="app-brand">
        <span className="brand-mark">◇</span>
        <span className="brand-text">TripPlanner</span>
      </Link>
      <nav className="app-nav-links" aria-label="Primary">
        {NAV_ITEMS.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={item.match(pathname) ? "active" : ""}
            aria-current={item.match(pathname) ? "page" : undefined}
          >
            {item.label}
          </Link>
        ))}
        {/* Maintainer-only telemetry dashboard; the route itself enforces access. */}
        {auth.user && (
          <Link
            href="/admin"
            className={pathname.startsWith("/admin") ? "active" : ""}
            aria-current={pathname.startsWith("/admin") ? "page" : undefined}
          >
            Admin
          </Link>
        )}
      </nav>
      <NotificationsBell />
      <ThemeToggle />
      <button type="button" className="account-button" onClick={openAccount}>
        <span className="avatar small">{auth.user ? auth.user.name.slice(0, 1).toUpperCase() : "?"}</span>
        <span className="account-name">{auth.user ? auth.user.name : "Log in"}</span>
      </button>
    </header>
  );
}
