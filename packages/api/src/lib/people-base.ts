/**
 * WHAT EVERY PART OF "PEOPLE" STANDS ON (docs/goals/people-you-share-it-with.md):
 * the flag, the locks and their one order, colours, and when it is night.
 *
 * LOCKS, IN ONE ORDER: people first (`lockPeople`, sorted by key), then a found
 * row, then a talk's row (`holdChat`; more than one in id order), then what hangs
 * from it. Whatever changes a talk holds its row, so leaving, sending, answering
 * and joining happen one after the other.
 */
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";

import { peopleChats } from "../db/index.js";
import type { getDb } from "./db.js";
import { eq } from "drizzle-orm";
import { PEOPLE_COLOURS } from "./people-words.js";

export type Db = ReturnType<typeof getDb>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type Reader = Pick<Db, "select" | "execute">;

type Env = Record<string, string | undefined>;
const ADDRESS = /^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/;
/** Where somebody who was stopped may write. Null: not filled in, or not an address. */
export const peopleWriteTo = (env: Env = process.env): string | null => { const to = (env.WAKA_PEOPLE_WRITE_TO ?? "").trim(); return ADDRESS.test(to) ? to : null; };
/** Who reads reports: the founder and a second organizer, by account address (`people-reports.ts` also asks that each is an admin). */
export const reportReaders = (env: Env = process.env): Set<string> => new Set((env.WAKA_PEOPLE_REPORT_READERS ?? "").split(/[\s,;]+/).map((one) => one.trim().toLowerCase()).filter((one) => ADDRESS.test(one)));
/** What must be filled in before the flag does anything. Said once at start-up (`index.ts`, `background-worker.ts`). */
export function peopleSettingsProblem(env: Env = process.env): string | null {
  if (env.WAKA_PEOPLE !== "1") return null;
  const missing = [...(peopleWriteTo(env) ? [] : ["WAKA_PEOPLE_WRITE_TO must be the address somebody who was stopped can write to"]), ...(reportReaders(env).size >= 2 ? [] : ["WAKA_PEOPLE_REPORT_READERS must name two people who read reports"])];
  return missing.length ? `WAKA_PEOPLE is set but stays off: ${missing.join("; ")}.` : null;
}
/** Off unless the founder turned it on and its settings are filled in. Off: every route answers as if it were not there, and nothing is queued or told. */
export const peopleAvailable = (env: Env = process.env): boolean => env.WAKA_PEOPLE === "1" && peopleSettingsProblem(env) === null;

/** What an act answers when it is not taken. The route says it; no reason that is about somebody else is ever one. */
export type Refusal = { ok: false; status: 400 | 404 | 409 | 429; code: string };
export const no = (status: Refusal["status"], code: string): Refusal => ({ ok: false, status, code });
export const GONE = no(404, "not_found");

export const WINDOW_DAYS = 14;
export const MESSAGES_PER_MINUTE = 12, MESSAGES_PER_DAY = 300, GROUPS_PER_DAY = 3, LINKS_PER_DAY = 10, REPORTS_PER_DAY = 20;

export const one = <T>(rows: unknown): T | undefined => (rows as T[])[0];
export const all = <T>(rows: unknown): T[] => rows as unknown as T[];
export const iso = (at: Date | string): string => new Date(at).toISOString();
export const uuids = (ids: readonly string[]) => sql`ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]`;

/** The talk's own row, held to the end of the transaction. */
export async function holdChat(tx: Tx, chatId: string) {
  const [chat] = await tx.select().from(peopleChats).where(eq(peopleChats.id, chatId)).for("update");
  return chat ?? null;
}

/** The colours in an order of this talk's and this person's own, so the preview of a link shows the one they will have. */
export function drawColour(seed: string, taken: ReadonlySet<string>): string | null {
  const free = Object.keys(PEOPLE_COLOURS).filter((key) => !taken.has(key));
  if (!free.length) return null;
  const at = (key: string) => createHash("sha256").update(`${seed}:${key}`).digest("hex");
  return free.map((key) => [at(key), key] as const).sort(([a], [b]) => (a < b ? -1 : 1))[0]![1];
}

/* ── night ─────────────────────────────────────────────────────────────────
   22:00 to 09:00 where they are, from the one number kept: the UTC minute at
   which it is 22:00 there. */
const NIGHT_MINUTES = 11 * 60;
/** With no word from their phone: a Korean reader is taken to be in Korea. Anybody else is not known, and WAKA then says nothing. */
export const nightOf = (nightFrom: number | null, locale: string | null | undefined): number | null =>
  nightFrom ?? (locale?.toLowerCase().startsWith("ko") ? 13 * 60 : null);
export const isNight = (nightFrom: number, now: Date): boolean =>
  (now.getUTCHours() * 60 + now.getUTCMinutes() - nightFrom + 1440) % 1440 < NIGHT_MINUTES;
/** How many minutes their clock is ahead of UTC (from -11 to +13 hours). */
export const clockAhead = (nightFrom: number): number => { const ahead = 22 * 60 - nightFrom; return ahead > 13 * 60 ? ahead - 1440 : ahead; };
/** The date where they are. */
export const dayThere = (nightFrom: number, now: Date): string => new Date(now.getTime() + clockAhead(nightFrom) * 60_000).toISOString().slice(0, 10);
