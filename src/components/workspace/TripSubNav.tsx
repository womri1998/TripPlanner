"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTripWorkspace } from "./TripWorkspaceProvider";

type Section = { slug: string; label: string; glyph: string; manageOnly?: boolean; memberOnly?: boolean };

export const WORKSPACE_SECTIONS: Section[] = [
  { slug: "overview", label: "Overview", glyph: "▦" },
  { slug: "activities", label: "Activities", glyph: "🧭" },
  { slug: "explore", label: "Explore", glyph: "📍" },
  { slug: "commodities", label: "Commodities", glyph: "🛏️" },
  { slug: "economy", label: "Economy", glyph: "💷" },
  { slug: "tasks", label: "Tasks", glyph: "✅" },
  { slug: "photos", label: "Photos", glyph: "📷", memberOnly: true },
  { slug: "routing", label: "Routing", glyph: "🗺️" },
  { slug: "versions", label: "Versions", glyph: "🕰️", memberOnly: true },
  { slug: "management", label: "Management", glyph: "⚙️", manageOnly: true }
];

export function TripSubNav(): React.ReactElement {
  const pathname = usePathname() ?? "";
  const { tripId, canManage, readOnly } = useTripWorkspace();

  return (
    <nav className="trip-subnav" aria-label="Trip sections">
      {WORKSPACE_SECTIONS.filter((section) => (!section.manageOnly || canManage) && (!section.memberOnly || !readOnly)).map((section) => {
        const href = `/trips/${tripId}/${section.slug}`;
        const active = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link key={section.slug} href={href} className={active ? "active" : ""} aria-current={active ? "page" : undefined}>
            <span className="subnav-glyph" aria-hidden>{section.glyph}</span>
            {section.label}
          </Link>
        );
      })}
    </nav>
  );
}
