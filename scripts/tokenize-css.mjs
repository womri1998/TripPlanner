/**
 * One-shot migration: replaces the scattered raw colors in app/globals.css with
 * semantic CSS custom properties, and swaps in a tokenized :root (light) +
 * [data-theme="dark"] block. Idempotent enough to re-run (already-tokenized
 * var() refs are untouched). Reports any hex it didn't have a mapping for.
 */
import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../app/globals.css", import.meta.url);

// Colors intentionally left literal (light text on permanently-dark surfaces /
// decorative hero gradient) — they read correctly in both themes.
const KEEP = new Set(["#d6deef", "#cbd6ef", "#17233e", "#294377"]);

// Every distinct hex in the file → its semantic token.
const MAP = {
  // neutral surfaces
  "#ffffff": "--paper",
  "#f3f5f8": "--canvas",
  "#f7f9fc": "--surface-2", "#f5f7fb": "--surface-2", "#f5f7fa": "--surface-2", "#f8fafc": "--surface-2",
  "#f8faff": "--surface-2", "#fcfdff": "--surface-2", "#fffdfe": "--surface-2", "#f0f3f8": "--surface-2",
  "#f6f8fb": "--surface-2", "#faf7ef": "--surface-2",
  "#eef1f6": "--surface-3", "#edf1f6": "--surface-3", "#f1f4f9": "--surface-3", "#f3f5f9": "--surface-3",
  "#f1f5f9": "--surface-3", "#e6eaf1": "--surface-3", "#e8ebf0": "--surface-3", "#e8ebef": "--surface-3",
  "#e8edf5": "--surface-3", "#e6ecf6": "--surface-3", "#eef2fb": "--surface-3",
  "#0f1626": "--surface-inset",
  // neutral text
  "#172033": "--ink",
  "#657086": "--muted",
  "#4b566b": "--text-2", "#536076": "--text-2", "#4f5a6f": "--text-2", "#59657a": "--text-2",
  "#58647a": "--text-2", "#526078": "--text-2", "#4f5b70": "--text-2", "#41506b": "--text-2",
  "#354057": "--text-2", "#344159": "--text-2", "#5b667a": "--text-2",
  "#7a8498": "--text-3", "#778196": "--text-3", "#8a94a7": "--text-3", "#667186": "--text-3",
  "#9aa4b5": "--text-3", "#94a3b8": "--text-3", "#65718a": "--text-3", "#64748b": "--text-3",
  // borders
  "#dfe4ec": "--line",
  "#cfd6e2": "--line-2", "#c2cbd9": "--line-2", "#b9c2d0": "--line-2", "#c8d2e0": "--line-2", "#cbd5e1": "--line-2",
  // blue / brand
  "#3867f4": "--blue",
  "#315ed4": "--link", "#2854c7": "--link",
  "#254ebf": "--accent-ink", "#2b50c8": "--accent-ink", "#3156a7": "--accent-ink",
  "#1d4ed8": "--accent-strong", "#2563eb": "--accent-strong", "#3949ab": "--accent-strong",
  "#eaf0ff": "--blue-soft", "#e0ecff": "--blue-soft", "#edf3ff": "--blue-soft", "#eef2ff": "--blue-soft",
  "#8ba5f6": "--accent-line", "#6283ef": "--accent-line", "#587df0": "--accent-line", "#7e9cf8": "--accent-line",
  "#87a1f5": "--accent-line", "#9fb6f0": "--accent-line", "#cdd9fb": "--accent-line", "#bcd4fb": "--accent-line",
  "#c7d6f7": "--accent-line", "#94a9ea": "--accent-line", "#6f9bff": "--accent-line",
  "#16233d": "--navy",
  // green / success
  "#137a5a": "--green", "#157347": "--green",
  "#16a34a": "--green-strong", "#29a87f": "--green-mid",
  "#e6f6ef": "--green-soft", "#ecfdf3": "--green-soft", "#f6fbf8": "--green-soft",
  "#b6e3cd": "--green-line",
  // amber / warning + gold
  "#b45309": "--amber", "#92600a": "--amber", "#95610c": "--amber", "#845800": "--amber",
  "#8a5d00": "--amber", "#b07700": "--amber", "#6b4a08": "--amber",
  "#eab308": "--amber-strong", "#f59e0b": "--amber-strong", "#d97706": "--amber-strong",
  "#fef3c7": "--amber-soft", "#fff7e6": "--amber-soft", "#fff3e6": "--amber-soft", "#fff4dc": "--amber-soft",
  "#fff5e6": "--amber-soft", "#fff7e7": "--amber-soft", "#fff8ec": "--amber-soft",
  "#f6dd9a": "--amber-line", "#f4d790": "--amber-line", "#f3e2c2": "--amber-line",
  // orange / high
  "#c2410c": "--orange", "#ea580c": "--orange",
  "#ffedd5": "--orange-soft", "#ffe9dc": "--orange-soft",
  "#f97316": "--orange-strong",
  // red / danger / intense
  "#b42318": "--danger", "#8f1d15": "--danger", "#a13d36": "--danger",
  "#ffeded": "--danger-soft", "#ffe1de": "--danger-soft", "#fdecea": "--danger-soft",
  "#fee2e2": "--danger-soft", "#fff1f0": "--danger-soft", "#ffe9e6": "--danger-soft",
  "#f0b4ae": "--danger-line", "#f3b6ae": "--danger-line", "#f3c0b8": "--danger-line",
  "#dc2626": "--danger-strong", "#e11d48": "--danger-strong",
  "#ef4444": "--intense-fill",
  // violet
  "#6d28d9": "--violet", "#ede9fe": "--violet-soft", "#d3c8fb": "--violet-line",
  // pink / meals
  "#be185d": "--pink", "#fdf2f7": "--pink-soft", "#fce7f0": "--pink-soft",
  "#f3a8c6": "--pink-line", "#f0b5cf": "--pink-line"
};

const NEW_TOKENS = `:root {
  color-scheme: light;
  /* surfaces */
  --canvas: #f3f5f8; --paper: #ffffff; --surface-2: #f7f9fc; --surface-3: #eef1f6; --surface-inset: #0f1626;
  /* text */
  --ink: #172033; --muted: #657086; --text-2: #4b566b; --text-3: #7a8498;
  /* borders */
  --line: #dfe4ec; --line-2: #cfd6e2;
  /* blue / brand */
  --blue: #3867f4; --link: #315ed4; --accent-ink: #254ebf; --accent-strong: #1d4ed8; --blue-soft: #eaf0ff; --accent-line: #8ba5f6; --navy: #16233d;
  /* green */
  --green: #137a5a; --green-strong: #16a34a; --green-mid: #29a87f; --green-soft: #e6f6ef; --green-line: #b6e3cd;
  /* amber */
  --amber: #b45309; --amber-strong: #eab308; --amber-soft: #fef3c7; --amber-line: #f6dd9a;
  /* orange */
  --orange: #c2410c; --orange-soft: #ffedd5; --orange-strong: #f97316;
  /* red */
  --danger: #b42318; --danger-soft: #ffeded; --danger-line: #f0b4ae; --danger-strong: #dc2626; --intense-fill: #ef4444;
  /* violet + pink */
  --violet: #6d28d9; --violet-soft: #ede9fe; --violet-line: #d3c8fb;
  --pink: #be185d; --pink-soft: #fdf2f7; --pink-line: #f3a8c6;
  /* effects */
  --shadow: 0 18px 50px rgba(31, 42, 68, 0.09);
  --nav-bg: rgba(255, 255, 255, 0.9); --overlay: rgba(255, 255, 255, 0.95);
}

:root[data-theme="dark"] {
  color-scheme: dark;
  --canvas: #0f1626; --paper: #1a2336; --surface-2: #212c42; --surface-3: #2a3650; --surface-inset: #0b1020;
  --ink: #e8edf6; --muted: #9aa7bd; --text-2: #b4c0d4; --text-3: #8493aa;
  --line: #313d57; --line-2: #3d4a68;
  --blue: #5b82ff; --link: #9db8ff; --accent-ink: #b9ccff; --accent-strong: #93b2ff; --blue-soft: #1e2c4d; --accent-line: #3a4f7d; --navy: #33457a;
  --green: #54d6a4; --green-strong: #2dbd83; --green-mid: #2dbd83; --green-soft: #15301f; --green-line: #245b41;
  --amber: #f0b757; --amber-strong: #d99a2a; --amber-soft: #352a12; --amber-line: #574521;
  --orange: #ff8a4d; --orange-soft: #3a2414; --orange-strong: #f97316;
  --danger: #ff8f82; --danger-soft: #3a1714; --danger-line: #5c2620; --danger-strong: #ef4444; --intense-fill: #ef4444;
  --violet: #c4b3ff; --violet-soft: #241a45; --violet-line: #3d2f66;
  --pink: #ff86b5; --pink-soft: #3a1626; --pink-line: #5c2540;
  --shadow: 0 18px 50px rgba(0, 0, 0, 0.5);
  --nav-bg: rgba(20, 28, 46, 0.85); --overlay: rgba(26, 35, 54, 0.95);
}`;

const applyReplacements = (css) => {
  const unmapped = new Set();
  let out = css.replace(/#[0-9a-fA-F]{3,8}\b/g, (hex) => {
    const key = hex.toLowerCase();
    if (KEEP.has(key)) return hex;
    const token = MAP[key];
    if (!token) {
      unmapped.add(key);
      return hex;
    }
    return `var(${token})`;
  });
  // surfaces expressed as the `white` keyword (but not `color: white`, which is
  // text on a colored/dark fill and should stay light in both themes).
  out = out.replace(/background:\s*white\b/g, "background: var(--paper)");
  out = out.replace(/rgba\(255,\s*255,\s*255,\s*0?\.9\)/g, "var(--nav-bg)");
  out = out.replace(/rgba\(255,\s*255,\s*255,\s*0?\.95\)/g, "var(--overlay)");
  return { out, unmapped: [...unmapped] };
};

const src = readFileSync(FILE, "utf8");
const rootStart = src.indexOf(":root {");
const rootEnd = src.indexOf("}", rootStart);
const rest = src.slice(rootEnd + 1);
const { out, unmapped } = applyReplacements(rest);
writeFileSync(FILE, `${NEW_TOKENS}\n${out}`, "utf8");

console.log("Tokenized globals.css.");
if (unmapped.length) console.log("UNMAPPED hexes (left literal):", unmapped.sort().join(", "));
else console.log("All hexes mapped or intentionally kept.");
