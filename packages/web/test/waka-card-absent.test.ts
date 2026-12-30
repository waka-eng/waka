/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The app is built twice, as a deploy builds it,
 * into memory: `NODE_ENV` is set as there, and `VITE_WAKA_CARD` is what the build is told. No
 * page runs here: the question is what is in the files. Its words and its rules of dress are in
 * every build, as the film's are; no page wears them.
 */
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { build } from "vite";

const ROOT = resolve(__dirname, "..");
afterEach(() => vi.unstubAllEnvs());
async function files(says: string | undefined): Promise<string> {
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("VITE_WAKA_CARD", says);
  const made = await build({ root: ROOT, configFile: resolve(ROOT, "vite.config.ts"), mode: "production", logLevel: "silent", build: { write: false, reportCompressedSize: false } });
  return [made].flat().flatMap(one => "output" in one ? one.output : []).map(file => `${file.fileName}\n${file.type === "chunk" ? file.code : ""}`).join("\n");
}
/** The two pages by their files' names, what the held one is made of, and the sensor only it listens to. */
const CARD = ["WakaCard", "HeldCard", "card-asks", "waka-card-side", "deviceorientation"];
const found = (all: string) => CARD.filter(word => all.includes(word));

it("production does not have it, whether nothing is said of it or it is said to be off", async () => {
  for (const says of [undefined, "0"]) {
    const all = await files(says);
    expect(all.length).toBeGreaterThan(1_000_000); expect(found(all)).toEqual([]);
  }
}, 180_000);
it("where it is asked for it is there, so what is looked for above is what is really written", async () => {
  expect(found(await files("1"))).toEqual(CARD);
}, 120_000);
