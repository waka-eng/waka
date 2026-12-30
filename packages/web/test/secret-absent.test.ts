/**
 * WHERE THE SECRET IS NOT ASKED FOR IT IS NOT THERE: not its words, not its
 * file, not the address it is tried at. And where it is, what happens after the
 * press is a file of its own, so the first screen does not carry it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The app is built three times, as a
 * deploy builds it, into memory; `NODE_ENV` and the switch (`VITE_WAKA_SECRET`)
 * are set as a build is told them.
 */
import { resolve } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { build } from "vite";

const ROOT = resolve(__dirname, "..");
afterEach(() => vi.unstubAllEnvs());

async function files(says: string | undefined): Promise<Array<{ name: string; code: string }>> {
  vi.stubEnv("NODE_ENV", "production"); vi.stubEnv("VITE_WAKA_SECRET", says);
  const made = await build({ root: ROOT, configFile: resolve(ROOT, "vite.config.ts"), mode: "production", logLevel: "silent", build: { write: false, reportCompressedSize: false } });
  return [made].flat().flatMap(one => "output" in one ? one.output : []).map(file => ({ name: file.fileName, code: file.type === "chunk" ? file.code : "" }));
}
const WORDS = ["보여 주지 마세요", "제자리로", "혼자만 봐요", "secret/try", "SecretStage", "SecretTry"];
const found = (all: Array<{ name: string; code: string }>) => WORDS.filter(word => all.some(file => file.name.includes(word) || file.code.includes(word)));

it("elsewhere there is nothing of it", async () => {
  for (const says of [undefined, "0"]) { const all = await files(says); expect(all.length).toBeGreaterThan(20); expect(found(all)).toEqual([]); }
}, 180_000);

it("where it is asked for, home carries the offer and not what follows", async () => {
  const all = await files("1"); expect(found(all)).toEqual(WORDS);
  expect(all.filter(file => file.code.includes("제자리로")).map(file => file.name.replace(/-[\w-]{8}\.js$/, ""))).toEqual(["assets/SecretStage"]);
}, 120_000);
