import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "../src/safe-redirect";

describe("safeRedirectPath", () => {
  it.each(["/", "/people", "/people/abc?tab=1#top"])("keeps same-origin path %s", (path) => {
    expect(safeRedirectPath(path)).toBe(path);
  });

  it.each([
    null,
    "",
    "people",
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "javascript:alert(1)",
    "/\\/evil.com",
    "///evil.com",
    " /people",
    "/.//evil.com",
    "/people/..//evil.com",
    "/%2e//evil.com",
    "/.\\/evil.com",
    "//",
    "/\\",
  ])("falls back to / for %j", (next) => {
    expect(safeRedirectPath(next)).toBe("/");
  });

  it.each([
    ["/%2F%2Fevil.com", "/%2F%2Fevil.com"],
    ["/people/../journal", "/journal"],
    ["/%5Cevil.com", "/%5Cevil.com"],
  ])("keeps encoded or dot segments on this origin: %s", (next, expected) => {
    expect(safeRedirectPath(next)).toBe(expected);
  });
});
