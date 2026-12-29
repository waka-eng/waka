/**
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The app is built three times, as a
 * deploy builds it, into memory: `NODE_ENV` is set as there, and the two switches
 * (`VITE_SEASON_FILM`, `VITE_FILM_TRY`) say what each build is told. No page runs here: the question is what is in the files.
 */
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { build } from "vite";

const ROOT = resolve(__dirname, "..");
afterEach(() => vi.unstubAllEnvs());

/** Every file of the build: its name, and all that is written in it. */
async function files(says: Record<string, string>): Promise<string> {
  vi.stubEnv("NODE_ENV", "production");
  for (const key of ["VITE_SEASON_FILM", "VITE_FILM_TRY"]) vi.stubEnv(key, says[key]);
  const made = await build({ root: ROOT, configFile: resolve(ROOT, "vite.config.ts"), mode: "production", logLevel: "silent", build: { write: false, reportCompressedSize: false } });
  return [made].flat().flatMap(one => "output" in one ? one.output : []).map(file => `${file.fileName}\n${file.type === "chunk" ? file.code : typeof file.source === "string" ? file.source : ""}`).join("\n");
}
/** What only the page that tries it says or carries, then what only the film's own page does. */
const TRY = ["이 폰에서 해 본 결과", "season-film/try", "FilmTry", "assets/pool", "assets/wash", "assets/vend"], FILM = ["make-film", "avc1.640028", "waka.mp4"];
const found = (all: string, words: readonly string[]) => words.filter(word => all.includes(word));

it("production has neither page, whether nothing is said of them or they are said to be empty", async () => {
  for (const says of [{}, { VITE_SEASON_FILM: "", VITE_FILM_TRY: "" }, { VITE_SEASON_FILM: "0", VITE_FILM_TRY: "0" }]) {
    const all = await files(says);
    expect(all.length).toBeGreaterThan(1_000_000);
    expect(found(all, [...TRY, ...FILM])).toEqual([]);
  }
}, 120_000);

it("the day the film opens, the page that tries it stays out", async () => {
  const all = await files({ VITE_SEASON_FILM: "1" });
  expect(found(all, FILM)).toEqual(FILM);
  expect(found(all, TRY)).toEqual([]);
}, 120_000);

it("dev has both, so what is looked for above is what is really written", async () => {
  expect(found(await files({ VITE_SEASON_FILM: "1", VITE_FILM_TRY: "1" }), [...TRY, ...FILM])).toEqual([...TRY, ...FILM]);
}, 120_000);
