/**
 * Sanitize a user-supplied post-auth "return to" target into a safe,
 * same-origin, relative path. Returns "/" for anything that isn't an
 * unambiguous in-app path.
 *
 * It resolves the value against a fixed dummy origin using the WHATWG URL parser
 * — the same parser the eventual `NextResponse.redirect(new URL(returnTo,
 * origin))` uses — and rejects it unless it stays on that origin. This closes
 * the bypasses a naive `startsWith("/") && !startsWith("//")` prefix check
 * misses, where the parser later resolves the value to an off-site host:
 *   - embedded tab/newline/CR ("/\t//evil.com") that the parser strips,
 *   - protocol-relative ("//evil.com"),
 *   - backslash and dot-segment tricks ("/.//evil.com"),
 *   - absolute and non-http schemes ("https://evil.com", "javascript:…").
 */

const DUMMY_ORIGIN = "https://tripplanner.invalid";

export const safeReturnPath = (value: string | null | undefined): string => {
  if (!value) return "/";

  let resolved: URL;
  try {
    resolved = new URL(value, DUMMY_ORIGIN);
  } catch {
    return "/";
  }
  // Any value that escapes the dummy origin (absolute URL, protocol-relative,
  // control-char host confusion, opaque scheme) is rejected outright.
  if (resolved.origin !== DUMMY_ORIGIN) return "/";

  const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
  // Belt-and-suspenders for the second resolution at redirect time: "//x" would
  // be read as protocol-relative, and a stray backslash can be normalised into a
  // path separator by some parsers.
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return "/";
  return path;
};
