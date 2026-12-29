/**
 * THE DOWNLOAD IS THE WHOLE, OR IT IS NOT HANDED OVER.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` alone, answering each part from a
 * list, because the parts themselves are proven on a real database
 * (`packages/api/src/routes/export.db.test.ts`). The clock is faked only where
 * a turn is waited for.
 */
import { afterEach, expect, it, vi } from "vitest";

import { readWholeExport } from "../src/lib/whole-export";

const answers: Array<{ status?: number; body: unknown }> = [];
const asked: string[] = [];
const serve = (...rows: typeof answers) => {
  answers.splice(0, answers.length, ...rows); asked.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => { asked.push(String(input)); const one = answers.shift()!; return new Response(JSON.stringify(one.body), { status: one.status ?? 200 }); }));
};
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });
const never = new AbortController().signal;

it("puts the parts together in their order, a list going on where the last part left it", async () => {
  serve({ body: { export: { profile: { id: "p" }, inspirations: [1, 2] }, next: "a" } }, { body: { export: { inspirations: [3] }, next: "b" } }, { body: { export: { inspirations: [], notes: [4] }, next: null } });
  let parts = 0;
  expect(await readWholeExport(never, () => { parts += 1; })).toEqual({ profile: { id: "p" }, inspirations: [1, 2, 3], notes: [4] });
  expect([asked, parts]).toEqual([["/api/export?after=", "/api/export?after=a&as=p", "/api/export?after=b&as=p"], 3]);
});

it("half of it is never handed over as the whole", async () => {
  serve({ body: { export: { inspirations: [1] }, next: "a" } }, { status: 503, body: { error: "no", code: "export_timed_out" } });
  await expect(readWholeExport(never)).rejects.toThrow();
  /* an answer that does not say whether there is more, and one that goes round in a circle */
  serve({ body: { export: { inspirations: [1] } } });
  await expect(readWholeExport(never)).rejects.toThrow("Invalid profile export");
  serve({ body: { export: {}, next: "a" } }, { body: { export: {}, next: "a" } });
  await expect(readWholeExport(never)).rejects.toThrow("Invalid profile export");
});

it("somebody else signing in between two parts ends it: never two people in one file", async () => {
  serve({ body: { export: { profile: { id: "p" }, inspirations: [1] }, next: "a" } }, { status: 409, body: { error: "Sent by somebody else", code: "another_account" } });
  await expect(readWholeExport(never)).rejects.toThrow();
  expect(asked).toHaveLength(2);
});

it("while another page is reading a part it waits its turn, and then goes on", async () => {
  vi.useFakeTimers();
  serve({ status: 429, body: { error: "busy", code: "export_busy" } }, { body: { export: { notes: [1] }, next: null } });
  const whole = readWholeExport(never);
  await vi.advanceTimersByTimeAsync(2_000);
  expect(await whole).toEqual({ notes: [1] });
  expect(asked).toHaveLength(2);
});
