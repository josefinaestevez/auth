/**
 * Returns `next` only if it is a same-origin relative path, otherwise "/".
 * Parsing against a base catches tricks like "//evil.com", "/\evil.com"
 * or "/\t/evil.com" that a plain startsWith("/") check would let through.
 */
export function safeRedirectPath(next: string | null): string {
  if (!next?.startsWith("/")) return "/";

  const base = "http://localhost";
  const url = new URL(next, base);
  if (url.origin !== base) return "/";

  return `${url.pathname}${url.search}${url.hash}`;
}
