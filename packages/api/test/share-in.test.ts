/**
 * A PICTURE SHARED WITH NO SHARE WORKER ON THE PHONE (`infra/share-in.mjs`).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The edge rule is run as the
 * router's function runs it, first and with an event; the hosting config is
 * read as text, because loading it starts a deploy tool. That the deployed
 * edge answers so is only knowable after a deploy.
 */
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { expect, it } from "vitest";

import { SHARE_IN_INJECTION, WEB_FILE_OPTIONS } from "../../../infra/share-in.mjs";
import { createLocalWebApp } from "../src/local-web.js";

const config = readFileSync(resolve(__dirname, "../../../sst.config.ts"), "utf8");
const edge = new Function("event", `${SHARE_IN_INJECTION}; return "goes on";`) as (event: unknown) => unknown;
const ask = (method: string, uri: string) => edge({ request: { method, uri } });

it("sends that one POST to the page that says so, and lets everything else on", () => {
  expect(ask("POST", "/share/in")).toMatchObject({ statusCode: 303, headers: { location: { value: "/share?missed=1" } } });
  for (const [method, uri] of [["GET", "/share/in"], ["POST", "/share"], ["POST", "/share/in/x"], ["POST", "/api/inspirations"], ["GET", "/"]] as const) {
    expect(ask(method, uri), `${method} ${uri}`).toBe("goes on");
  }
});

it("answers the same when WAKA is served locally", async () => {
  const dist = await mkdtemp(join(tmpdir(), "waka-share-in-"));
  await writeFile(join(dist, "index.html"), "<main>WAKA</main>");
  const app = createLocalWebApp(new Hono(), dist);
  const answer = await app.request("/share/in", { method: "POST", body: new FormData() });
  expect([answer.status, answer.headers.get("location")]).toEqual([303, "/share?missed=1"]);
  expect((await app.request("/share/in")).status).toBe(200);
});

it("never holds the worker's file, and still holds every fingerprinted one", () => {
  /* the last rule that names a file wins */
  expect(WEB_FILE_OPTIONS.at(-1)).toEqual({ files: "share-worker.js", cacheControl: "max-age=0,no-cache,no-store,must-revalidate" });
  expect(WEB_FILE_OPTIONS.slice(0, -1)).toEqual([
    { files: "**", cacheControl: "max-age=0,no-cache,no-store,must-revalidate" },
    { files: ["**/*.js", "**/*.css"], cacheControl: "max-age=31536000,public,immutable" },
  ]);
  /* deleting it would leave every phone with the worker it has, for good */
  expect(readFileSync(resolve(__dirname, "../../web/public/share-worker.js"), "utf8")).toContain("const ON = ");
});

it("is what the hosting uses", () => {
  expect(config).toContain("edge: { viewerRequest: { injection: SHARE_IN_INJECTION } }");
  expect(config).toContain("assets: { fileOptions: [...WEB_FILE_OPTIONS] }");
});
