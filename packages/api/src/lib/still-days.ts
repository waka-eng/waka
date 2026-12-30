/**
 * ═══ HOME IS STILL, THAT DAY AND THE NEXT (2026-12-29) ═══════════════════
 *
 * After "다 끝내고 싶어", said to WAKA or saved, home went on asking for screenshots,
 * offering "오늘 할 것 하나 고르기" and "내 얘기 같아요?". For two days it asks for nothing:
 * the web reads this one answer and only a thought, or WAKA alone, stands there.
 *
 * Two days are 48 hours: where a person's midnight falls is not known here, and an hour
 * too long costs nothing. Read from what is there and stored nowhere, so it is over by
 * itself, and deleting the words ends it. Whose words, and why, are never in an answer.
 */
import { and, asc, desc, eq, gt, inArray } from "drizzle-orm";

import { conversationMessages, inspirations } from "../db/index.js";
import type { getDb } from "./db.js";
import { tookCare } from "./last-talk.js";
import { wornAmong } from "./save-material.js";
import { together } from "./together.js";
import { wearyTalk } from "./weary-words.js";

type Db = Pick<ReturnType<typeof getDb>, "select" | "selectDistinct">;
type Row = { role: string; content: string };
const HOURS = 48, SAVES_READ = 40, TALKS_READ = 12, TURNS_READ = 200;

/** Whether words like these stand in this talk now, by the list or by the writer's ear. */
export const talkIsWeary = (rows: readonly Row[]): boolean =>
  wearyTalk(rows) !== null || tookCare([...rows].reverse().find(row => row.role === "assistant")?.content ?? "");
/** Whether they stood in it at any turn, once it was not a thing they named. */
const stoodPlain = (rows: readonly Row[]) => rows.some((row, at) => row.role === "user" && wearyTalk(rows.slice(0, at + 1)) === "plain");

export async function homeIsStill(db: Db, profileId: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - HOURS * 3_600_000);
  const [saved, talks] = await together(
    () => db.select({ id: inspirations.id }).from(inspirations)
      .where(and(eq(inspirations.profileId, profileId), gt(inspirations.createdAt, since))).orderBy(desc(inspirations.createdAt)).limit(SAVES_READ),
    () => db.selectDistinct({ id: conversationMessages.conversationId }).from(conversationMessages)
      .where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.role, "user"), gt(conversationMessages.createdAt, since))).limit(TALKS_READ));
  if (await wornAmong(db, profileId, saved.map(row => row.id)) !== null) return true;
  if (!talks.length) return false;
  const said = await db.select({ talk: conversationMessages.conversationId, role: conversationMessages.role, content: conversationMessages.content }).from(conversationMessages)
    .where(and(eq(conversationMessages.profileId, profileId), inArray(conversationMessages.conversationId, talks.map(row => row.id)), gt(conversationMessages.createdAt, since)))
    .orderBy(asc(conversationMessages.conversationId), asc(conversationMessages.position)).limit(TURNS_READ);
  return talks.some(({ id }) => { const rows = said.filter(row => row.talk === id); return talkIsWeary(rows) || stoodPlain(rows); });
}
