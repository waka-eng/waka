/**
 * ═══ HOME IS STILL, THAT DAY AND THE NEXT (2026-12-29) ═══════════════════
 *
 * After "죽고 싶어", said to WAKA or saved, home went on asking for screenshots, offering
 * "오늘 할 것 하나 고르기" and "내 얘기 같아요?". For two days it asks for nothing: the web reads
 * this one answer, and WAKA says that it is here.
 *
 * ONLY WHERE IT WAS SAID PLAINLY. "왜 사는지 묻는 소설을 읽었다" and "그만두고 싶다 알바" are a novel
 * and a job: WAKA may ask in the talk, and home stays as it is. A talk counts once their
 * words say it, or they answer the question so, and stops counting when they take it back.
 *
 * Two days are 48 hours: where a person's midnight falls is not known here, and an hour
 * too long costs nothing. They are counted from when a save was made: one of last week, edited today into
 * such words, does not count (known, 2026-12-30). A save keeps no time of its words' last change, and
 * `updated_at` moves also when a save is edited in some other way or brought back after a delete. Read from what is there and stored nowhere, so it is over by
 * itself, and deleting the words ends it. Whose words, and why, are never in an answer.
 */
import { and, asc, eq, gt, inArray, isNull, sql } from "drizzle-orm";

import { conversationMessages, conversations, inspirations } from "../db/index.js";
import { hurtTalk } from "./being-hurt.js";
import type { getDb } from "./db.js";
import { tookCare } from "./last-talk.js";
import { MINDED_HOURS, ownWordsSince } from "./save-material.js";
import { together } from "./together.js";
import { saidPlainly, weary, wearyTalk } from "./weary-words.js";

type Db = Pick<ReturnType<typeof getDb>, "select" | "selectDistinct">;

/** Whether words like these stand in this talk now, by the list or by the writer's ear: nothing in it is offered to save. */
export const talkIsWeary = (rows: ReadonlyArray<{ role: string; content: string }>): boolean =>
  wearyTalk(rows) !== null || hurtTalk(rows) !== null || tookCare([...rows].reverse().find(row => row.role === "assistant")?.content ?? "");

export async function homeIsStill(db: Db, profileId: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - MINDED_HOURS * 3_600_000);
  const [saved, talks] = await together(
    () => ownWordsSince(db, profileId, since),
    () => db.selectDistinct({ id: conversationMessages.conversationId }).from(conversationMessages)
      .innerJoin(conversations, and(eq(conversations.id, conversationMessages.conversationId), isNull(conversations.deletedAt)))
      .where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.role, "user"), gt(conversationMessages.createdAt, since))));
  if (saved.some(text => weary(text) === "plain")) return true;
  if (!talks.length) return false;
  const said = await db.select({ talk: conversationMessages.conversationId, role: conversationMessages.role, content: conversationMessages.content, at: conversationMessages.createdAt }).from(conversationMessages)
    .where(and(eq(conversationMessages.profileId, profileId), inArray(conversationMessages.conversationId, talks.map(row => row.id))))
    .orderBy(asc(conversationMessages.conversationId), asc(conversationMessages.position));
  return talks.some(({ id }) => saidPlainly(said.filter(row => row.talk === id), since));
}

/** Something WAKA leaves alone was saved since this time yesterday (`tender.ts`). Home goes on; it does not ask them to bring in more that day. */
export async function savedSomethingHard(db: Db, profileId: string, now = new Date()): Promise<boolean> {
  return (await db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId), gt(inspirations.createdAt, new Date(now.getTime() - 24 * 3_600_000)), sql`${inspirations.tender} IS TRUE`)).limit(1)).length > 0;
}
