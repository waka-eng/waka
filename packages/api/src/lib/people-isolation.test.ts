/** WHAT PEOPLE SAY TO EACH OTHER GOES NOWHERE ELSE (goal `people-you-share-it-with`, rule 5).
 *
 * "What is said there does not become anybody's top of mind, signal or principle."
 * The tables are named by the people modules and by the export, and by nothing else,
 * so no reading, chat with WAKA, agent or MCP route can read them; and the people
 * modules write to no other table and ask no model, so nothing of it is carried out.
 * A module that begins to do either fails here until somebody reads it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing; the sources are read as text. That a
 * whole talk leaves every other table as it was is shown on real SQL in
 * `routes/people-notices.db.test.ts`. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { expect, it, vi } from "vitest";

import * as tables from "../db/schema-people.js";
import { isNight, peopleAvailable, peopleSettingsProblem } from "./people-base.js";
import { mayReadReports, reportReadersProblem } from "./people-reports.js";
import { enqueueLookForPeople, sweepPeopleScheduled, takePeopleTurnsScheduled } from "./queue.js";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []; });
const mine = Object.entries(tables).filter(([, value]) => is(value, PgTable)) as Array<[string, PgTable]>;
const NAMED = new RegExp(`\\b(?:${mine.flatMap(([name, table]) => [name, getTableName(table)]).join("|")})\\b`);
const PEOPLE = ["lib/people-answers.ts", "lib/people-base.ts", "lib/people-chats.ts", "lib/people-found.ts", "lib/people-lines.ts", "lib/people-reports.ts", "lib/people-tellings.ts", "lib/people-week.ts"];

it("only the people modules and a person's own export name the tables", () => {
  expect(mine).toHaveLength(17);
  const naming = walk(SRC).filter((path) => NAMED.test(readFileSync(path, "utf8").replace(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, ""))).map((path) => relative(SRC, path)).sort();
  expect(naming).toEqual(["db/schema-people.ts", "lib/profile-export.ts", ...PEOPLE].sort());
});

it("they write to no other table, and ask no model", () => {
  for (const file of [...PEOPLE, "lib/people-words.ts", "routes/people.ts", "routes/admin-people-reports.ts"]) {
    const source = readFileSync(join(SRC, file), "utf8");
    const written = [...source.matchAll(/\.(?:insert|update|delete)\((\w+)\)/g)].map((m) => m[1]!).filter((name) => !mine.some(([one]) => one === name));
    expect(written.filter((name) => name !== "hashOf"), file).toEqual([]);
    expect([...source.matchAll(/\b(?:INSERT INTO|UPDATE|DELETE FROM)\s+([a-z_]+)/g)].map((m) => m[1]!).filter((name) => !name.startsWith("people_")), file).toEqual([]);
    expect(source, file).not.toMatch(/from "[^"]*(?:model-provider|models?|anthropic|openrouter|openai|gemini|conversations|derive|signal-generation|top-of-mind-synthesis|principles?)[^"/]*\.js"/);
  }
});

it("no row of theirs points at an inspiration, a signal, a top of mind, a principle or a talk with WAKA", () => {
  const dir = resolve(SRC, "../../../drizzle/migrations"), files = readdirSync(dir).filter((name) => /_(people_and_chats|reports_are_read)\.sql$/.test(name)); expect(files).toHaveLength(2);
  const sql = files.map((name) => readFileSync(join(dir, name), "utf8")).join("\n");
  const to = [...sql.matchAll(/REFERENCES "public"\."([a-z_]+)"/g)].map((m) => m[1]!);
  expect([...new Set(to)].filter((name) => !name.startsWith("people_")).sort()).toEqual(["groups", "profiles", "sessions"]);
});

it("with WAKA_PEOPLE unset nothing is queued and nothing is swept, before any table is read", async () => {
  vi.stubEnv("WAKA_PEOPLE", undefined); vi.stubEnv("DB_CONNECTION_URL", undefined);
  try { expect([peopleAvailable(), await enqueueLookForPeople("10000000-0000-4000-8000-000000000001", "on"), await sweepPeopleScheduled(), await takePeopleTurnsScheduled()]).toEqual([false, null, null, null]); }
  finally { vi.unstubAllEnvs(); }
});

it("the flag alone turns nothing on: an address to write to and two readers come first, and the start-up check says which", () => {
  const full = { WAKA_PEOPLE: "1", WAKA_PEOPLE_WRITE_TO: "write@example.test", WAKA_PEOPLE_REPORT_READERS: "one@example.test, Two@example.test" };
  expect([peopleSettingsProblem({}), peopleSettingsProblem({ ...full, WAKA_PEOPLE: undefined })]).toEqual([null, null]);
  expect([peopleAvailable(full), peopleSettingsProblem(full)]).toEqual([true, null]);
  for (const [name, value] of [["WAKA_PEOPLE_WRITE_TO", undefined], ["WAKA_PEOPLE_WRITE_TO", " "], ["WAKA_PEOPLE_WRITE_TO", "to be filled in"], ["WAKA_PEOPLE_REPORT_READERS", ""], ["WAKA_PEOPLE_REPORT_READERS", "one@example.test"], ["WAKA_PEOPLE_REPORT_READERS", "one@example.test, ONE@example.test"]] as const) {
    const env = { ...full, [name]: value };
    expect(peopleAvailable(env), `${name}=${value}`).toBe(false); expect(peopleSettingsProblem(env)).toContain(name);
  }
});

it("a reader is a proven admin who is also named, and nobody by one of those alone", () => {
  vi.stubEnv("WAKA_ADMIN_EMAILS", "one@example.test,only-admin@example.test"); vi.stubEnv("WAKA_ADMIN_ALLOWLIST", ""); vi.stubEnv("WAKA_PEOPLE_REPORT_READERS", "One@example.test,two@example.test");
  try {
    const may = (email: string, emailVerified = true) => mayReadReports({ email, emailVerified });
    expect([may("one@example.test"), may("ONE@example.test"), may("one@example.test", false), may("only-admin@example.test"), may("two@example.test"), mayReadReports(null)]).toEqual([true, true, false, false, false, false]);
    expect(reportReadersProblem({ WAKA_PEOPLE: "1", WAKA_PEOPLE_REPORT_READERS: "one@example.test,two@example.test" })).toContain("WAKA_ADMIN_EMAILS");
    vi.stubEnv("WAKA_ADMIN_EMAILS", "one@example.test,two@example.test"); expect(reportReadersProblem({ WAKA_PEOPLE: "1", WAKA_PEOPLE_REPORT_READERS: "one@example.test,two@example.test" })).toBeNull(); expect(reportReadersProblem({})).toBeNull();
  } finally { vi.unstubAllEnvs(); }
});

it("turns that night put off are taken by the one daily run whose hour is fixed, and that hour is day in Seoul", () => {
  const config = readFileSync(resolve(SRC, "../../../sst.config.ts"), "utf8"), refresh = config.slice(config.indexOf('Cron("PrincipleRefresh"'));
  const [, minute, hour] = refresh.match(/schedule: "cron\((\d+) (\d+) \* \* \? \*\)"[\s\S]*?principle-refresh\.handler/)!;
  expect(isNight(13 * 60, new Date(Date.UTC(2027, 0, 11, Number(hour), Number(minute))))).toBe(false);
  expect(readFileSync(join(SRC, "principle-refresh.ts"), "utf8")).toContain("await takePeopleTurnsScheduled()");
  expect(readFileSync(join(SRC, "background-worker.ts"), "utf8")).not.toContain("takePeopleTurnsScheduled");
});
