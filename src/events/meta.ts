import { EventCategory } from "./types";

/** Presentation language for event categories (UI-only). */
export const EVENT_CATEGORY_META: Record<EventCategory, { label: string; glyph: string; color: string }> = {
  concert: { label: "Concert", glyph: "🎵", color: "#c026d3" },
  festival: { label: "Festival", glyph: "🎉", color: "#db2777" },
  performing_arts: { label: "Performing arts", glyph: "🎭", color: "#7c3aed" },
  sports: { label: "Sports", glyph: "🏟️", color: "#16a34a" },
  holiday: { label: "Holiday", glyph: "📅", color: "#d97706" },
  expo: { label: "Expo", glyph: "🖼️", color: "#0891b2" },
  community: { label: "Community", glyph: "🤝", color: "#2563eb" },
  other: { label: "Event", glyph: "✨", color: "#64748b" }
};
