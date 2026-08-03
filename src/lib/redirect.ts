export const DEFAULT_REDIRECT = "/board";

/**
 * `?redirect=` comes from the URL, so it is attacker-controlled. Only same-site
 * paths are honoured — anything else (an absolute URL, a protocol-relative
 * `//evil.example`) falls back to the board.
 */
export function safeRedirect(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return DEFAULT_REDIRECT;
  if (!raw.startsWith("/") || raw.startsWith("//")) return DEFAULT_REDIRECT;
  return raw;
}
