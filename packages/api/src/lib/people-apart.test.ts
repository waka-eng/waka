/**
 * EVERY PLACE THAT PUTS ONE PERSON BEFORE ANOTHER ASKS WHETHER THEY ARE APART
 * (`people-apart.ts`). The places are found, not listed: whatever writes a pair or a
 * proposed group of people, and whatever measures how close two people are. A table
 * that can hold two people has to be said here to be one or not to be one.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. It reads the schema and the sources.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getTableName, is } from "drizzle-orm";
import { getTableConfig, PgTable } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";

import * as schema from "../db/index.js";

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const walk = (dir: string): string[] => readdirSync(dir).flatMap((name) => { const path = join(dir, name); return statSync(path).isDirectory() ? walk(path) : /\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name) ? [path] : []; });

/** Tables in which WAKA puts people beside each other. */
const PROPOSES = ["cohortMeetings", "introductions", "peoplePairs", "peopleFoundSides", "podProposalMembers"];
/** Tables with room for two people that propose nobody, and why. */
const NOT_A_PROPOSAL: Record<string, string> = {
  peopleBlocks: "the opposite", peopleReports: "one told on the other", groupReadLedger: "who read whom", profileReadGrants: "an agent's leave to read", agentReadGrants: "an agent's leave to read",
  consultations: "an agent that read a companion", conversations: "one person, and an agent of theirs", principleGenerationSteps: "one person's own work",
};
const people = Object.entries(schema).flatMap(([name, table]) => (is(table, PgTable) ? [{ name, table, config: getTableConfig(table) }] : []));
/** The columns that point at a person, straight or through a seat in a group. */
const pointing = ({ config }: (typeof people)[number]) => new Set(config.foreignKeys.flatMap((key) => { const of = key.reference(); return of.columns.filter((_, at) => /profile_id$|^id$/.test(of.foreignColumns[at]!.name) && (getTableName(of.foreignTable) === "profiles" || getTableName(of.foreignTable) === "group_members")).map((column) => column.name); }));
/** Who made, decided or keeps the row is not somebody proposed. */
const HANDS = /^(created_by|decided_by|proposed_by|granted_by|acted_by|updated_by|dealt_by)/;

it("a table with room for two people is said to propose them or not to", () => {
  const two = people.filter((one) => [...pointing(one)].filter((column) => !HANDS.test(column)).length > 1).map((one) => one.name);
  expect(two.length).toBeGreaterThan(3);
  expect(two.filter((name) => !PROPOSES.includes(name) && !(name in NOT_A_PROPOSAL)), "say which it is, and if it proposes anybody, ask people_apart").toEqual([]);
  for (const name of PROPOSES) expect(people.some((one) => one.name === name), name).toBe(true);
});

const ASKS = /\bapartAmong\(|people_apart\(/;
const writes = new RegExp(PROPOSES.map((name) => `insert\\(\\w*\\.?${name}\\)|INSERT INTO "?${getTableName((schema as unknown as Record<string, PgTable>)[name]!)}"?\\b`).join("|"));
/** How near two people are: whoever asks this is about to say one of them to the other. */
const MEASURES = /\b(?:readCohortAffinity|closeness|rareWeight|podAffinity|strongestRound|nearRound|formPods)\(/;
/** They hold a measure and no database, or give it to somebody who asks. */
const ONLY_MEASURES: Record<string, string> = {
  "lib/cohort-affinity.ts": "the measure itself: meetings and pods, which read it, ask", "lib/introduction-meaning.ts": "the measure itself: introductions and people ask",
  "lib/meeting-round.ts": "pure: a pair that is apart comes with nothing shared", "lib/pod-former.ts": "pure: given who is apart from whom",
};
it("whatever writes a proposal, or measures how near two people are, asks", () => {
  const places = walk(SRC).map((path) => ({ file: relative(SRC, path), source: readFileSync(path, "utf8") })).filter(({ file, source }) => !file.startsWith("db/") && (writes.test(source) || MEASURES.test(source)));
  expect(places.map((one) => one.file)).toEqual(expect.arrayContaining(["lib/introductions.ts", "lib/meetings.ts", "lib/people-found.ts", "lib/pods.ts", "lib/who-else.ts", "lib/cohort-principles.ts"]));
  expect(places.filter(({ file, source }) => !ASKS.test(source) && !(file in ONLY_MEASURES)).map((one) => one.file)).toEqual([]);
});
