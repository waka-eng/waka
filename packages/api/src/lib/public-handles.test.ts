/** WHAT THIS MOCKS, AND WHY: nothing. `validatePublicHandle` is a pure rule.
 * A public page lives at `/<handle>`, and the web's own top-level pages are
 * matched before it — so a handle spelled like one of those pages would make
 * its owner's public page unreachable. Each must be reserved. */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

import { validatePublicHandle } from "./public-handles.js";

/* The web's static top-level paths (packages/web/src/main.tsx) that a handle
   could spell — 3 to 24 letters, digits, hyphens or underscores — plus
   brand/security-sensitive slugs (security review, 2027-01-02, M7). */
const WEB_PAGES = [
  "about",
  "admin",
  "card",
  "chat",
  "cohort-console",
  "connect",
  "contact",
  "days",
  "docs",
  "help",
  "home-screen",
  "inspirations",
  "join",
  "legal",
  "lists",
  "login",
  "mcp",
  "mobile-check",
  "oauth",
  "official",
  "onboarding",
  "principles",
  "privacy",
  "root",
  "season-film",
  "secret",
  "security",
  "share",
  "share-setup",
  "sit",
  "staff",
  "status",
  "support",
  "team",
  "terms",
  "together",
  "week",
];

it.each(WEB_PAGES)("reserves %s, a page of the web app or trust slug", (page) => {
  expect(validatePublicHandle(page)).toBe("That handle is reserved");
  expect(validatePublicHandle(`@${page.toUpperCase()}`)).toBe("That handle is reserved");
});

it("reserves every static top-level route segment declared in packages/web/src/main.tsx", () => {
  const mainTsxPath = fileURLToPath(new URL("../../../web/src/main.tsx", import.meta.url));
  const source = readFileSync(mainTsxPath, "utf8");
  const segments = new Set<string>();
  for (const match of source.matchAll(/<Route\s+path="\/([A-Za-z0-9_-]{3,24})(?:\/|")/g)) {
    segments.add(match[1]!.toLowerCase());
  }
  expect(segments.size).toBeGreaterThanOrEqual(15);
  for (const segment of segments) {
    expect(validatePublicHandle(segment), `top-level web route /${segment} must be reserved`).toBe(
      "That handle is reserved",
    );
  }
});

it("still lets an ordinary handle through", () => {
  expect(validatePublicHandle("mina_kim")).toBeNull();
});

it("lets a profile keep a handle that was reserved after it claimed it", () => {
  expect(validatePublicHandle("share", { keeping: "share" })).toBeNull();
  expect(validatePublicHandle("@SHARE", { keeping: "share" })).toBeNull();
  expect(validatePublicHandle("share", { keeping: "mina" })).toBe("That handle is reserved");
});
