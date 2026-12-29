/** NOTHING ABOUT OTHER PEOPLE REACHES AN AGENT, AN MCP KEY OR A KEEPER KEY.
 *
 * Introductions are the only place one person's existence touches another's,
 * so the tables that hold them are read in exactly one module and served
 * through exactly one door (`routes/introductions.ts`, human sessions only).
 * This reads the sources as text: a module that does not name the tables
 * cannot read them, so the agent's context, the MCP routes and every other
 * reader are shown to be unable to reach anything about another person. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { expect, it } from "vitest";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const path = join(dir, name);
  return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : [];
});
/* The tables, by their SQL names and their schema names. */
const NAMES = /\bintroduction_(?:messages|consents|theme_vectors)\b|\bintroductions\s+(?:i\b|WHERE|SET|\()|\bintroductionMessages\b|\bintroductionConsents\b|\bintroductionThemeVectors\b|\bfrom\(introductions\)|FROM introductions\b/;

/** Each module allowed to name them, and why. */
const ALLOWED: Record<string, string> = {
  "db/schema-introductions.ts": "declares them",
  "lib/introductions.ts": "the one module that reads and writes them",
  "lib/profile-export.ts": "a person's own file: their side only, never the other's words, id, answer or when they gave it (`routes/export.db.test.ts`), to their own session at a browser",
};

it("only the introductions module names the introduction tables", () => {
  const naming = walk(SRC).filter((path) => NAMES.test(readFileSync(path, "utf8"))).map((path) => relative(SRC, path)).sort();
  expect(naming).toEqual(Object.keys(ALLOWED).sort());
});

it("the routes that serve it refuse every session that is not the person at a browser", () => {
  const routes = readFileSync(join(SRC, "routes/introductions.ts"), "utf8");
  expect(routes).toMatch(/routes\.use\("\*", humanSessionsOnly\)/);
  expect(routes, "no query parameters: no profile to name, nothing to search").not.toMatch(/c\.req\.query\(/);
});
