import { expect, it } from "vitest";
import { authCookieOptions } from "../src/cookie-options";

it.each([
  ["http://localhost:3000", false],
  ["http://127.0.0.1:3000", false],
  ["http://[::1]:3000", false],
  ["https://localhost:3000", true],
  ["https://app.example", true],
  ["http://app.example", true],
])("sets the secure cookie flag for %s to %s", (url, secure) => {
  expect(authCookieOptions(new URL(url))).toEqual({ secure });
});
