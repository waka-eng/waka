/**
 * REPORTS ARE READ BY A PERSON (docs/goals/people-you-share-it-with.md, rule 4;
 * the founder: the founder and a second organizer, within a day).
 *
 * WHO MAY READ. An admin by the admin list's own rule (`admin-auth.ts`: a proven
 * address), who is also named in WAKA_PEOPLE_REPORT_READERS. Being an admin is not
 * enough: that list is for running programs, and this is what two people said to each
 * other. A report a reader is one of the two in is not shown to them: it waits for the
 * other reader, so nobody learns here who reported them.
 *
 * WHAT IS SHOWN is the copy made when it was reported, the reason, and the reporter's
 * own words. No name, address or id of either person: a reader decides on what was
 * said. Oldest first.
 *
 * WHAT IS KEPT once it is dealt with: which act, who, and when. The copy goes in the
 * same write (the database does it). Nobody reported is told, except somebody stopped,
 * and they are told only that (`PEOPLE_STOPPED`). The reporter is told nothing either.
 */
import { and, eq, isNull, sql } from "drizzle-orm";

import { peopleDevices, peopleReports, peopleStopped, type PeopleReportAct, type PeopleReportCopy, type PeopleReportReason } from "../db/index.js";
import { getAdminEmailAllowlist, isAdminUser } from "./admin-auth.js";
import { lockPeople } from "./introductions.js";
import { all, GONE, inOne, iso, no, one, peopleWriteTo, reportReaders, type Db, type Reader, type Refusal } from "./people-base.js";
import { endGroup, leaveEverything } from "./people-chats.js";
import { PEOPLE_STOPPED, type PeopleLocale } from "./people-words.js";

export const mayReadReports = (account: Parameters<typeof isAdminUser>[0]): boolean => isAdminUser(account) && reportReaders().has(account!.email.trim().toLowerCase());
/** Said at start-up where the admin list is: a named reader who is not an admin would find no page. */
export function reportReadersProblem(env: Record<string, string | undefined> = process.env): string | null {
  if (env.WAKA_PEOPLE !== "1") return null;
  const admins = getAdminEmailAllowlist();
  return [...reportReaders(env)].filter((one) => admins.has(one)).length >= 2 ? null : "Two of WAKA_PEOPLE_REPORT_READERS must also be on WAKA_ADMIN_EMAILS, or fewer than two people can open the reports.";
}

export interface ReportView {
  id: string; reason: PeopleReportReason; at: string;
  /** It has waited more than a day. */
  late: boolean;
  /** What the reporter wrote about it. */
  words: string | null;
  copy: PeopleReportCopy;
  /** open: a group that goes on, which can be ended. over: it ended (a talk of two ends when it is reported). none: a line was reported, before any talk. */
  talk: "open" | "over" | "none";
  /** can: they can be stopped. already: they were. gone: they erased their account. */
  person: "can" | "already" | "gone";
}
/** Whether any waits for this reader, and whether one has for more than a day: for the door, with nobody's words. */
export async function reportsWaiting(db: Reader, accountId: string): Promise<{ waiting: boolean; late: boolean }> {
  const row = one<{ n: number; late: boolean | null }>(await db.execute(sql`SELECT count(*)::int AS n, bool_or(r.created_at < now() - interval '1 day') AS late FROM people_reports r WHERE r.dealt_at IS NULL AND ${NOT_MINE(accountId)}`))!;
  return { waiting: row.n > 0, late: row.late === true };
}
const SHOWN = 50;
/** Neither of the two is this account's. */
const NOT_MINE = (accountId: string) => sql`NOT EXISTS (SELECT 1 FROM profiles p WHERE p.account_id = ${accountId}::uuid AND p.id IN (r.reporter_id, r.reported_id))`;

export async function readReports(db: Reader, accountId: string): Promise<{ reports: ReportView[]; more: boolean }> {
  const rows = all<{ id: string; reason: PeopleReportReason; created_at: string | Date; late: boolean; words: string | null; copy: PeopleReportCopy | null; talk: ReportView["talk"]; person: ReportView["person"] }>(await db.execute(sql`
    SELECT r.id, r.reason, r.created_at, r.created_at < now() - interval '1 day' AS late, r.words, r.copy,
      CASE WHEN r.copy ? 'line' OR NOT (r.copy ? 'said') THEN 'none' WHEN c.kind = 'group' AND c.ended_at IS NULL THEN 'open' ELSE 'over' END AS talk,
      CASE WHEN r.reported_id IS NULL THEN 'gone' WHEN EXISTS (SELECT 1 FROM people_stopped s WHERE s.profile_id = r.reported_id) THEN 'already' ELSE 'can' END AS person
    FROM people_reports r LEFT JOIN people_chats c ON c.id = r.chat_id
    WHERE r.dealt_at IS NULL AND ${NOT_MINE(accountId)} ORDER BY r.created_at, r.id LIMIT ${SHOWN + 1}`));
  return { more: rows.length > SHOWN, reports: rows.slice(0, SHOWN).map((row) => ({ id: row.id, reason: row.reason, at: iso(row.created_at), late: row.late, words: row.words, copy: row.copy ?? {}, talk: row.talk, person: row.person })) };
}

class DealtAlready extends Error {}
/** One act, once. Two readers at the same moment: the second is told it was dealt with, and nothing of theirs is done. */
export async function dealWithReport(db: Db, reader: { accountId: string; profileId: string }, id: string, act: PeopleReportAct): Promise<{ ok: true } | Refusal> {
  return inOne(db, async (tx): Promise<{ ok: true } | Refusal> => {
    const report = one<{ reported: string | null; chat: string | null; dealt: boolean }>(await tx.execute(sql`SELECT r.reported_id AS reported, r.chat_id AS chat, r.dealt_at IS NOT NULL AS dealt FROM people_reports r WHERE r.id = ${id}::uuid AND ${NOT_MINE(reader.accountId)}`));
    if (!report) return GONE;
    if (report.dealt) return no(409, "dealt_already");
    if (act === "ended" && !(report.chat && await endGroup(tx, report.chat))) return no(409, "nothing_to_end");
    if (act === "stopped") {
      if (!report.reported) return no(409, "person_gone");
      await lockPeople(tx, report.reported);
      await leaveEverything(tx, [report.reported]);
      await tx.delete(peopleDevices).where(eq(peopleDevices.profileId, report.reported));
      await tx.insert(peopleStopped).values({ profileId: report.reported }).onConflictDoNothing();
    }
    const dealt = await tx.update(peopleReports).set({ dealtAt: sql`now()`, act, dealtBy: reader.profileId }).where(and(eq(peopleReports.id, id), isNull(peopleReports.dealtAt))).returning({ id: peopleReports.id });
    if (!dealt.length) throw new DealtAlready();
    return { ok: true };
  }).catch((error: unknown) => { if (error instanceof DealtAlready) return no(409, "dealt_already"); throw error; });
}

/** What somebody who was stopped reads, wherever they come to people and chats. Null: they were not. */
export async function readStopped(db: Reader, profileId: string, locale: () => Promise<PeopleLocale>): Promise<{ text: string; writeTo: string } | null> {
  if (!one(await db.execute(sql`SELECT 1 FROM people_stopped WHERE profile_id = ${profileId}::uuid`))) return null;
  return { text: PEOPLE_STOPPED[await locale()], writeTo: peopleWriteTo() ?? "" };
}
