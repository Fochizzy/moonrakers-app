/**
 * The auth callback reads `next` from the query string and redirects to it, so
 * any value it accepts is a redirect anyone can put in a link. Only same-site
 * paths survive: a single leading `/`, never `//` (protocol-relative) or `/\`
 * (browsers read the backslash as a slash).
 *
 * The prefix check is not enough by itself. URL parsers drop tabs and newlines
 * before parsing, so `"/\t/evil.example"` passes it and still resolves to
 * `//evil.example`. The value is therefore also resolved against a placeholder
 * origin and kept only if it stayed there.
 */
const PLACEHOLDER_ORIGIN = "http://dashboard.invalid";

export function safeNextPath(
  raw: string | null | undefined,
  fallback = "/",
): string {
  if (
    !raw ||
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.startsWith("/\\")
  ) {
    return fallback;
  }

  let resolved: URL;
  try {
    resolved = new URL(raw, PLACEHOLDER_ORIGIN);
  } catch {
    return fallback;
  }

  if (resolved.origin !== PLACEHOLDER_ORIGIN) {
    return fallback;
  }

  return `${resolved.pathname}${resolved.search}${resolved.hash}`;
}
