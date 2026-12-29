/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The app is built four times, as a
 * deploy builds it, into memory: `NODE_ENV` is set as there, and the switch
 * (`VITE_FILM_TRY`) says what each build is told. No page runs here: the question is
 * what is in the files.
 */
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { build } from "vite";

const ROOT = resolve(__dirname, "..");
afterEach(() => vi.unstubAllEnvs());

/** Every file of the build: its name, and all that is written in it. */
async function files(says: string | undefined): Promise<string> {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VITE_FILM_TRY", says);
  const made = await build({ root: ROOT, configFile: resolve(ROOT, "vite.config.ts"), mode: "production", logLevel: "silent", build: { write: false, reportCompressedSize: false } });
  return [made].flat().flatMap(one => "output" in one ? one.output : []).map(file => `${file.fileName}\n${file.type === "chunk" ? file.code : typeof file.source === "string" ? file.source : ""}`).join("\n");
}
/** What only that page says or carries, and what only a film does. */
const TRY = ["이 폰에서 해 본 결과", "season-film/try", "FilmTry", "assets/pool", "assets/wash", "assets/vend", "make-film", "avc1.640028", "waka.mp4"];
const found = (all: string) => TRY.filter(word => all.includes(word));

it("production does not have it, whether nothing is said of it or it is said to be off", async () => {
  for (const says of [undefined, "", "0"]) {
    const all = await files(says);
    expect(all.length).toBeGreaterThan(1_000_000);
    expect(found(all)).toEqual([]);
  }
}, 180_000);

it("dev has it, so what is looked for above is what is really written", async () => {
  expect(found(await files("1"))).toEqual(TRY);
}, 120_000);
