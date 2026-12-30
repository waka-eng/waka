/**
 * WHAT EVERY PART OF "PEOPLE" STANDS ON (docs/goals/people-you-share-it-with.md):
 * the flag, the locks and their one order, colours, and when it is night.
 *
 * LOCKS, IN ONE ORDER: people first (`lockPeople`, sorted by key), then a found
 * row, then a talk's row (`holdChat`; more than one in id order), then what hangs
 * from it. Whatever changes a talk holds its row, so leaving, sending, answering
 * and joining happen one after the other. Erasing an account keeps the same order
 * (`holdEverythingOf`), and anything that still meets another way is tried again
 * (`inOne`).
 */
import { createHmac, randomInt } from "node:crypto";
import { sql } from "drizzle-orm";

import { peopleChats } from "../db/index.js";
import { getJwtSecret } from "./auth.js";
import type { getDb } from "./db.js";
import { eq } from "drizzle-orm";
import { lockPeople } from "./introductions.js";
import { PEOPLE_COLOURS, PEOPLE_SHADES } from "./people-words.js";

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
/** How long the words of an ended talk are held where only a report can copy them, and how long somebody who went may still report. */
export const HELD_DAYS = 7;
/** The words of a report nobody dealt with go after this. The report itself stands, empty, until somebody has seen it. */
export const REPORT_DAYS = 90;
/** And what is left of one that was dealt with (which act, who, when, about whom), after this. */
export const DEALT_DAYS = 365;
export const MESSAGES_PER_MINUTE = 12, MESSAGES_PER_DAY = 300, GROUPS_PER_DAY = 3, LINKS_PER_DAY = 10, REPORTS_PER_DAY = 20;

export const one = <T>(rows: unknown): T | undefined => (rows as T[])[0];
export const all = <T>(rows: unknown): T[] => rows as unknown as T[];
export const iso = (at: Date | string): string => new Date(at).toISOString();
export const uuids = (ids: readonly string[]) => sql`ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::uuid[]`;

/** One act, whole or not at all. Two acts the database could not order are tried again: neither had done anything. */
export async function inOne<T>(db: Db, act: (tx: Tx) => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try { return await db.transaction(act); } catch (error) {
      const failure = error as { code?: string; cause?: { code?: string } };
      if ((failure.cause?.code ?? failure.code) !== "40P01" || attempt >= 2) throw error;
      await new Promise((resolve) => setTimeout(resolve, 20 * (attempt + 1) + randomInt(20)));
    }
  }
}
/** Before an account's own rows are held to be erased: the person, then every talk they are or were in, in the one order. */
export async function holdEverythingOf(tx: Tx, profileIds: readonly string[]): Promise<void> {
  if (!profileIds.length) return;
  await lockPeople(tx, ...profileIds);
  await tx.execute(sql`SELECT c.id FROM people_chats c WHERE c.maker_id = ANY(${uuids(profileIds)}) OR EXISTS (SELECT 1 FROM people_chat_members m WHERE m.chat_id = c.id AND m.profile_id = ANY(${uuids(profileIds)})) ORDER BY c.id FOR UPDATE`);
}

/** The talk's own row, held to the end of the transaction. */
export async function holdChat(tx: Tx, chatId: string) {
  const [chat] = await tx.select().from(peopleChats).where(eq(peopleChats.id, chatId)).for("update");
  return chat ?? null;
}

/**
 * A colour nobody in this talk has had. WAKA draws it by chance. Where a link's page
 * has to say beforehand which one somebody will have (`of`), the draw is keyed with
 * the server's own secret: from ids alone nobody can work out whose a colour is. A
 * colour stays with who had it, so once all are given the same ones come paler,
 * then deeper.
 */
export function drawColour(taken: ReadonlySet<string>, of?: { chatId: string; profileId: string }): string | null {
  for (const shade of PEOPLE_SHADES) {
    const free = Object.keys(PEOPLE_COLOURS).map((key) => `${key}${shade}`).filter((key) => !taken.has(key));
    if (!free.length) continue;
    if (!of) return free[randomInt(free.length)]!;
    const at = (key: string) => createHmac("sha256", getJwtSecret()).update(`waka.people-colour.v1\0${of.chatId}\0${of.profileId}\0${key}`).digest("hex");
    return free.map((key) => [at(key), key] as const).sort(([a], [b]) => (a < b ? -1 : 1))[0]![1];
  }
  return null;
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
