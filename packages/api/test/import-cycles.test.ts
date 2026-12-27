/**
 * `lib/` DOES NOT IMPORT A ROUTE, AND NO IMPORT CYCLE RUNS THROUGH ONE.
 *
 * Why this exists (2026-12-26): `lib/lead-collision.ts` imported
 * `lib/ground-saves.ts`, which imported `routes/signals.ts`, which reaches
 * the queue, which reaches the top of mind refresh, which imports
 * `lead-collision.ts`. Node resolved the cycle by handing one module a
 * half-built other, and the signals route was silently left UNMOUNTED. No
 * test of the pieces saw it; two unrelated MCP tests happened to.
 *
 * So the import graph of `src/` is read here, from the source text:
 *   1. the runtime imports from `lib/` into `routes/` are exactly the frozen
 *      list below, each with its reason. A new one fails; so does a listed
 *      one that is gone (delete its line, the list only ever shrinks);
 *   2. none of them closes a cycle: the route cannot reach back to the `lib/`
 *      module that imports it;
 *   3. no runtime cycle anywhere in `src/` passes through a `routes/` file.
 *
 * `import type` is erased when the file is compiled and cannot make a cycle,
 * so it is not an edge. A lazy `import()` inside a function is not an edge
 * either: it runs after every module has finished loading.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the source files.
 */
import { dirname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import { listSourceFiles, readListedFile } from "./helpers/source-walk.js";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "../src");

/**
 * TODAY'S EXCEPTIONS, FROZEN. Each is a `lib/` module that reads a function
 * a route file still owns. Moving the function into `lib/` removes the line.
 * (Moved out on 2026-12-26: the inspiration serializers, the evidence read
 * under a signal, and the save text limit.)
 */
const LIB_IMPORTS_ROUTE: Record<string, string> = {
  "lib/pick-of-three.ts -> routes/top-of-mind.ts":
    "reads the live reading through `getLiveTopOfMind`, the one projection the home screen is served; " +
    "the route file owns it together with the entry writes, about 400 lines that would move with it",
  "lib/review-sessions.ts -> routes/attachments.ts":
    "serializes a review's attachments with `serializeAttachment`, which signs read links with the " +
    "upload route's own storage helpers",
};

/** Every runtime import of a `src/` file, as `src`-relative paths. */
function runtimeImports(file: string, text: string): string[] {
  const out: string[] = [];
  const statements = text.matchAll(/^\s*(import|export)\s+(type\s+)?([^;'"]*?)\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/gmu);
  for (const [, , typeOnly, names, specifier] of statements) {
    if (typeOnly) continue;
    /* `import { type A, type B } from`: every name is a type, so it is erased too. */
    const braced = /^\{([^}]*)\}$/u.exec((names ?? "").trim());
    if (braced && braced[1]!.split(",").map(name => name.trim()).filter(Boolean).every(name => name.startsWith("type "))) continue;
    out.push(specifier!);
  }
  for (const [, specifier] of text.matchAll(/^\s*import\s*['"](\.{1,2}\/[^'"]+)['"]/gmu)) out.push(specifier!);
  return out.flatMap(specifier => {
    if (!/\.js$/u.test(specifier)) return [];
    const target = relative(SRC, resolve(dirname(file), specifier.replace(/\.js$/u, ".ts")));
    return target.startsWith("..") ? [] : [target];
  });
}

function importGraph(): Map<string, string[]> {
  const graph = new Map<string, string[]>();
  const files = listSourceFiles(SRC, path => path.endsWith(".ts") && !/\.(?:test|probe|smoke|d)\.ts$/u.test(path));
  for (const file of files) {
    const text = readListedFile(file);
    if (text !== null) graph.set(relative(SRC, file), runtimeImports(file, text));
  }
  return graph;
}

/** The shortest runtime import path from `from` to `to`, or null. */
function pathBetween(graph: Map<string, string[]>, from: string, to: string): string[] | null {
  const before = new Map<string, string | null>([[from, null]]);
  const queue = [from];
  while (queue.length) {
    const at = queue.shift()!;
    if (at === to) {
      const path: string[] = [];
      for (let step: string | null = at; step !== null; step = before.get(step) ?? null) path.unshift(step);
      return path;
    }
    for (const next of graph.get(at) ?? []) if (!before.has(next)) { before.set(next, at); queue.push(next); }
  }
  return null;
}

describe("the import graph of src/", () => {
  const graph = importGraph();

  it("reads a graph worth checking", () => {
    /* A walk that silently found nothing would pass every check below. */
    expect(graph.size).toBeGreaterThan(300);
    expect(graph.get("index.ts")).toContain("routes/signals.ts");
    expect(graph.get("lib/ground-saves.ts")).toContain("lib/signal-evidence-read.ts");
    /* A type-only import is not an edge, a value import beside a type is. */
    expect(runtimeImports(resolve(SRC, "lib/a.ts"), [
      "import type { A } from '../routes/a.js';",
      "import { type B, type C } from '../routes/b.js';",
      "import { type D, e } from '../routes/c.js';",
      "export * from './d.js';",
      "import {\n  f,\n  g,\n} from \"./e.js\";",
      "const lazy = () => import('../routes/f.js');",
    ].join("\n"))).toEqual(["routes/c.ts", "lib/d.ts", "lib/e.ts"]);
  });

  it("lib/ imports a route only where the frozen list says so, with a reason", () => {
    const found = [...graph].flatMap(([file, imports]) => file.startsWith("lib/")
      ? imports.filter(target => target.startsWith("routes/")).map(target => `${file} -> ${target}`) : []);
    expect([...new Set(found)].sort(), "a lib/ module imports a route. Move what it needs into lib/ (the route can " +
      "re-export it), or, if it is listed and now gone, delete its line from LIB_IMPORTS_ROUTE").toEqual(Object.keys(LIB_IMPORTS_ROUTE).sort());
    for (const reason of Object.values(LIB_IMPORTS_ROUTE)) expect(reason.length).toBeGreaterThan(40);
  });

  it("none of those imports closes a cycle through its route", () => {
    for (const edge of Object.keys(LIB_IMPORTS_ROUTE)) {
      const [lib, route] = edge.split(" -> ") as [string, string];
      expect(pathBetween(graph, route, lib), `${route} reaches back to ${lib}: an import cycle through a route`).toBeNull();
    }
  });

  it("no import cycle anywhere passes through a routes/ file", () => {
    const cycles: string[] = [];
    for (const [file, imports] of graph) {
      if (!file.startsWith("routes/")) continue;
      for (const next of imports) {
        const back = pathBetween(graph, next, file);
        if (back) { cycles.push([file, ...back].join(" -> ")); break; }
      }
    }
    expect(cycles, "each line is one import cycle through a route file").toEqual([]);
  });
});
