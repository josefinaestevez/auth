/**
 * Returns `next` only if it is a same-origin relative path, otherwise "/".
 * Parsing against a base catches tricks like "//evil.com", "/\evil.com"
 * or "/\t/evil.com" that a plain startsWith("/") check would let through.
 * The normalized path is checked too: dot segments can collapse "/.//evil.com"
 * into "//evil.com", which a browser follows to another site.
 */
export function safeRedirectPath(next: string | null): string {
  if (!next?.startsWith("/")) return "/";

  const base = "http://localhost";
  let url: URL;
  try {
    url = new URL(next, base);
  } catch {
    // "//" and "/\" have no host, so they don't parse.
    return "/";
  }
  if (url.origin !== base || url.pathname.startsWith("//")) return "/";

  return `${url.pathname}${url.search}${url.hash}`;
}
