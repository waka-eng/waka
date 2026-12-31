/**
 * THE EVENING'S LINES (goal `broadcast-lists`, "Lines from a talk"). After the
 * last session of a program's day WAKA brings two or three lines that were said
 * in it, once: "오늘 들은 말 몇 개를 들고 왔어요."
 *
 *   WHOSE   a student's own sessions only. One of a team, bus or tour that is
 *           not theirs, or that they have not said is theirs, is not.
 *   WHICH   lines chosen from a talk and published with the speaker's yes; one
 *           a session, three at most. Nearest their own 메모 first, by the words
 *           both hold (`shared-words.ts`): no model is asked. Then the sessions
 *           they saved something in. One they added, passed or let go is not
 *           offered again.
 *   NONE    before the day's last session ends, after five the next morning,
 *           where fewer than two sessions have a line, once it was shown, and
 *           on the days home asks for nothing, or opens quietly because the
 *           newest thing they saved is hard (`still-days.ts`).
 *   WAITS   for what is their own. While home has something of theirs to bring
 *           back (`brought-back.ts`), and for the rest of the night they answered
 *           it, no line is brought: the lines stand in the program's place. On
 *           the program's last evening that is only known once its last talk has
 *           ended, whoever it was for, so nothing is brought before then.
 *
 * It is the only place home offers a line of a talk: the lines handed one at a
 * time (`readBroadcastFeedForProfile`) leave them out.
 */
import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm';

import { broadcastItemDismissals, broadcastItems, broadcastItemSaves, broadcastLists, groupMoments, inspirations, programEvenings } from '../db/index.js';
import { theirOwnFirst } from './brought-back.js';
import { whoseMoments } from './cohort-groupings.js';
import type { getDb } from './db.js';
import { overlapSpans } from './shared-words.js';
import { speakerSentence } from './speaker-yes.js';
import { homeIsStill, newestIsHard } from './still-days.js';
import { notTender } from './tender.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;

const LINES = 3;
/** Fewer are not "몇 개". */
const FEWEST = 2;
/** How many of their own newest saves, of these days, a line is held beside. */
const OWN_SAVES = 40, OWN_DAYS = 14;

export interface EveningLine {
  id: string; listId: string; groupId: string; revision: number; saveTimes: number;
  body: string;
  /** What was said, where the line is its Korean. */
  original: string | null;
  attribution: string | null;
  /** The line in the pieces that can be pressed; one piece is the whole line. */
  phrases: string[];
  session: { id: string; title: string; startsAt: string };
}
export interface ProgramEvening { night: string; lines: EveningLine[] }

interface Day { groupId: string; night: string; /** Midnight where the program is, and the five in the morning its day began at. */ today: Date; began: Date; /** The program's own last talk is still to end this evening. */ waits: boolean; sessions: Array<{ id: string; startsAt: Date; endsAt: Date }> }

/** The program of theirs whose day ended last, once all of theirs in it has. A day runs to five the next morning, where the program is. */
async function dayThatEnded(db: Db, profileId: string, now: Date): Promise<Day | null> {
  const rows = await db.execute<{ groupId: string; night: string; id: string; startsAt: string; endsAt: string; groupingId: string | null; today: string; began: string; waits: boolean }>(sql`
    SELECT p.id AS "groupId", p.night::text AS night, date_trunc('day', ${now.toISOString()}::timestamptz AT TIME ZONE p.zone) AT TIME ZONE p.zone AS today,
        (p.night + time '05:00') AT TIME ZONE p.zone AS began,
        EXISTS (SELECT 1 FROM (SELECT max(e.ends_at) AS ends FROM group_moments e WHERE e.group_id = p.id AND e.removed_at IS NULL) over_all
          WHERE over_all.ends > ${now.toISOString()}::timestamptz AND ((over_all.ends - interval '5 hours') AT TIME ZONE p.zone)::date = p.night) AS waits, m.id, m.starts_at AS "startsAt", m.ends_at AS "endsAt", m.grouping_id AS "groupingId"
      FROM (SELECT g.id, coalesce(g.timezone, 'Asia/Seoul') AS zone, ((${now.toISOString()}::timestamptz - interval '5 hours') AT TIME ZONE coalesce(g.timezone, 'Asia/Seoul'))::date AS night
        FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort' WHERE gm.profile_id = ${profileId}::uuid AND gm.role = 'member') p
      JOIN group_moments m ON m.group_id = p.id AND m.removed_at IS NULL
        AND ((m.starts_at - interval '5 hours') AT TIME ZONE p.zone)::date = p.night
      ORDER BY m.starts_at, m.id`);
  const days = new Map<string, Day>();
  const whose = new Map<string, Awaited<ReturnType<typeof whoseMoments>>>();
  for (const row of rows) {
    if (row.groupingId) {
      if (!whose.has(row.groupId)) whose.set(row.groupId, await whoseMoments(db, row.groupId, profileId));
      if (whose.get(row.groupId)!(row.groupingId) !== true) continue;
    }
    const day = days.get(row.groupId) ?? { groupId: row.groupId, night: row.night, today: new Date(row.today), began: new Date(row.began), waits: row.waits, sessions: [] };
    day.sessions.push({ id: row.id, startsAt: new Date(row.startsAt), endsAt: new Date(row.endsAt) });
    days.set(row.groupId, day);
  }
  const last = (day: Day) => Math.max(...day.sessions.map((one) => one.endsAt.getTime()));
  return [...days.values()].filter((day) => last(day) <= now.getTime() && !day.waits).sort((a, b) => last(b) - last(a))[0] ?? null;
}

export async function readProgramEvening(db: Db, input: { profileId: string; cohortsOn: boolean; now?: Date }): Promise<ProgramEvening | null> {
  /* A list published under an older sentence stands, but until the sentence is settled nobody is brought a speaker's words. */
  if (!input.cohortsOn || !speakerSentence.settled) return null;
  const { profileId, now = new Date() } = input;
  const day = await dayThatEnded(db, profileId, now);
  if (!day) return null;
  const moments = day.sessions.map((one) => one.id);
  const [[shown], said, still, hard, theirs] = await together(
    () => db.select({ night: programEvenings.night }).from(programEvenings).where(and(eq(programEvenings.profileId, profileId), eq(programEvenings.night, day.night))),
    () => db.select({ id: broadcastItems.id, listId: broadcastLists.id, revision: broadcastItems.revision, body: broadcastItems.body, original: broadcastItems.secondaryText, attribution: broadcastItems.attribution,
      phrases: broadcastItems.phrases, session: groupMoments.id, title: groupMoments.title, startsAt: groupMoments.startsAt, endsAt: groupMoments.endsAt })
      .from(broadcastItems).innerJoin(broadcastLists, eq(broadcastLists.id, broadcastItems.listId)).innerJoin(groupMoments, eq(groupMoments.id, broadcastItems.saidIn))
      .leftJoin(broadcastItemSaves, and(eq(broadcastItemSaves.itemId, broadcastItems.id), eq(broadcastItemSaves.profileId, profileId)))
      .leftJoin(broadcastItemDismissals, and(eq(broadcastItemDismissals.itemId, broadcastItems.id), eq(broadcastItemDismissals.profileId, profileId)))
      .where(and(inArray(broadcastItems.saidIn, moments), eq(broadcastItems.kind, 'text'), isNull(broadcastItems.removedAt), eq(broadcastLists.groupId, day.groupId), eq(broadcastLists.audience, 'cohort'),
        eq(broadcastLists.status, 'published'), isNotNull(broadcastLists.publishedAt), isNotNull(broadcastLists.speakerYesAt), isNull(broadcastItemSaves.itemId), isNull(broadcastItemDismissals.itemId)))
      .orderBy(asc(broadcastLists.publishedAt), asc(broadcastLists.id), asc(broadcastItems.position), asc(broadcastItems.id)),
    () => homeIsStill(db, profileId, now),
    () => newestIsHard(db, profileId, now),
    () => theirOwnFirst(db, profileId, { today: day.today, began: day.began, now }));
  if (shown || still || hard || theirs || new Set(said.map((line) => line.session)).size < FEWEST) return null;

  const own = await db.select({ text: inspirations.text, createdAt: inspirations.createdAt }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), eq(inspirations.source, 'app'), or(isNull(inspirations.arrivedVia), eq(inspirations.arrivedVia, 'chat')),
      isNull(inspirations.memoryExcludedAt), notTender(), gt(inspirations.createdAt, new Date(now.getTime() - OWN_DAYS * 86_400_000))))
    .orderBy(desc(inspirations.createdAt)).limit(OWN_SAVES);
  const near = (body: string) => Math.max(0, ...own.map((save) => overlapSpans(body, save.text).a.reduce((sum, span) => sum + span.text.length, 0)));

  const best = new Map<string, { line: (typeof said)[number]; near: number; wrote: boolean }>();
  for (const line of said) {
    const score = near(line.body), held = best.get(line.session);
    if (!held || score > held.near) best.set(line.session, { line, near: score, wrote: own.some((save) => line.startsAt <= save.createdAt && save.createdAt <= line.endsAt) });
  }
  const chosen = [...best.values()].sort((a, b) => b.near - a.near || Number(b.wrote) - Number(a.wrote)).slice(0, LINES)
    .map((one) => one.line).sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  return {
    night: day.night,
    lines: chosen.map(({ session, title, startsAt, endsAt: _ends, phrases, ...line }) => ({
      ...line, groupId: day.groupId, saveTimes: 0, phrases: phrases ?? [line.body], session: { id: session, title, startsAt: startsAt.toISOString() },
    })),
  };
}

/** It was brought: that night is over, whatever they pressed. */
export async function markProgramEvening(db: Db, input: { profileId: string; night: string; now?: Date }): Promise<void> {
  await db.insert(programEvenings).values({ profileId: input.profileId, night: input.night, shownAt: input.now ?? new Date() }).onConflictDoNothing();
}
