import { describe, expect, it } from "vitest";
import { safeRedirectPath } from "../src/safe-redirect";

describe("safeRedirectPath", () => {
  it.each(["/", "/people", "/people/abc?tab=1#top"])(
    "keeps same-origin path %s",
    (path) => {
      expect(safeRedirectPath(path)).toBe(path);
    }
  );

  it.each([null, "", "people", "https://evil.com", "//evil.com", "/\\evil.com", "/\t/evil.com"])(
    "falls back to / for %j",
    (next) => {
      expect(safeRedirectPath(next)).toBe("/");
    }
  );
});
