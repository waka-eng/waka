/**
 * ═══ HOME IS STILL, THAT DAY AND THE NEXT (2026-12-29) ═══════════════════
 *
 * After "죽고 싶어", said to WAKA or saved, home went on asking for screenshots, offering
 * "오늘 할 것 하나 고르기" and "내 얘기 같아요?". For two days it asks for nothing: the web reads
 * this one answer, and WAKA says that it is here.
 *
 * The same after they said that somebody hurts them, saved or in a chat.
 *
 * NOT OVER PILLS WITH NO SIGN OF HARM (`onlyPills`): "약 다 먹었으니까 이제 병원 안 가도 된다" has the way to somebody where it is saved, and home goes on.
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
import { and, asc, desc, eq, gt, inArray, isNull, sql } from "drizzle-orm";

import { conversationMessages, conversations, inspirations, saveReactions } from "../db/index.js";
import { hurtSaid, hurtTalk, saveSaysHurt } from "./being-hurt.js";
import type { getDb } from "./db.js";
import { tookCare } from "./last-talk.js";
import { loadSaveMaterials, MINDED_HOURS, ownWordsDated, ownWordsIn, ownWordsSince, wornAmong } from "./save-material.js";
import { isTender } from "./tender.js";
import { onlyPills, saysTender } from "./tender-words.js";
import { together } from "./together.js";
import { plainlySaid, weary, wearyTalk } from "./weary-words.js";

type Db = Pick<ReturnType<typeof getDb>, "select" | "selectDistinct">;

/** Whether words like these stand in this talk now, by the list or by the writer's ear: nothing in it is offered to save. */
export const talkIsWeary = (rows: ReadonlyArray<{ role: string; content: string }>): boolean =>
  wearyTalk(rows) !== null || hurtTalk(rows) !== null || tookCare([...rows].reverse().find(row => row.role === "assistant")?.content ?? "");

/** A save that says plainly they do not want to live, or that somebody hurts them: the same as its own page asks before it shows the way to somebody. */
const saysHelp = (text: string): boolean => weary(text) === "plain" && !onlyPills(text) || saveSaysHurt(text);

/** The same of a talk, since then: "아빠가 어제 또 때렸어" said in a chat had been answered with care, and home went on as on any day
    (2026-12-31). Each is ended by the words that end its care in the chat, said while it has it. Read once for all the times asked. */
const talkSaysHelp = (rows: Parameters<typeof plainlySaid>[0]) => { const dying = plainlySaid(rows), hurt = hurtSaid(rows); return (since: Date, until?: Date): boolean => dying(since, until) || hurt(since, until); };

export async function homeIsStill(db: Db, profileId: string, now = new Date()): Promise<boolean> {
  const since = new Date(now.getTime() - MINDED_HOURS * 3_600_000);
  const [saved, talks] = await together(
    () => ownWordsSince(db, profileId, since),
    () => db.selectDistinct({ id: conversationMessages.conversationId }).from(conversationMessages)
      .innerJoin(conversations, and(eq(conversations.id, conversationMessages.conversationId), isNull(conversations.deletedAt)))
      .where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.role, "user"), gt(conversationMessages.createdAt, since))));
  /* Or that somebody is hurting them (2026-12-30): the way to somebody who answers stood there, and an hour later home went on. */
  if (saved.some(saysHelp)) return true;
  if (!talks.length) return false;
  const said = await saidIn(db, profileId, talks.map(row => row.id));
  return talks.some(({ id }) => talkSaysHelp(said.filter(row => row.talk === id))(since));
}
const saidIn = (db: Db, profileId: string, talks: string[]) => db.select({ talk: conversationMessages.conversationId, role: conversationMessages.role, content: conversationMessages.content, at: conversationMessages.createdAt }).from(conversationMessages)
  .where(and(eq(conversationMessages.profileId, profileId), inArray(conversationMessages.conversationId, talks)))
  .orderBy(asc(conversationMessages.conversationId), asc(conversationMessages.position));

/**
 * WHETHER HOME WAS STILL AT EACH OF THESE TIMES, by what had been said until then and stands today. What they
 * save in those two days is answered with "저장했어요" alone, and what WAKA thought of it is on that save's own page.
 * Nothing marks it so: asked for here, it is never a dot a day for a week once the two days are over. Words
 * deleted since count for nothing, as above.
 */
export async function wasStillAt(db: Db, profileId: string, times: readonly Date[]): Promise<(at: Date) => boolean> {
  if (!times.length) return () => false;
  const before = (at: Date) => new Date(at.getTime() - MINDED_HOURS * 3_600_000), first = before(new Date(Math.min(...times.map(Number))));
  const [saved, talks] = await together(() => ownWordsDated(db, profileId, first),
    () => db.selectDistinct({ id: conversationMessages.conversationId }).from(conversationMessages)
      .innerJoin(conversations, and(eq(conversations.id, conversationMessages.conversationId), isNull(conversations.deletedAt)))
      .where(and(eq(conversationMessages.profileId, profileId), eq(conversationMessages.role, "user"), gt(conversationMessages.createdAt, first))));
  const plain = saved.filter(row => saysHelp(row.text)), said = talks.length ? await saidIn(db, profileId, talks.map(row => row.id)) : [];
  const heard = talks.map(({ id }) => talkSaysHelp(said.filter(row => row.talk === id)));
  return at => plain.some(row => row.at > before(at) && row.at <= at)
    || heard.some(says => says(before(at), at));
}

/** Of the ones that say so (`saysHelp`), the last: the way to somebody who answers stands on its page while it is. */
export async function lastToSayHelp(db: Db, profileId: string, id: string): Promise<boolean> {
  const [own] = await db.select({ at: inspirations.createdAt }).from(inspirations).where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, id))).limit(1);
  return Boolean(own) && !(await ownWordsSince(db, profileId, own!.at, undefined, id)).some(saysHelp);
}
/**
 * HOME DOES NOT ASK FOR MORE JUST NOW, and goes on otherwise. For a day after something WAKA leaves alone
 * (`tender.ts`); for a week while that is the last thing they saved, since "캡처나 카톡에 적어 둔 메모도 있죠?" was what
 * met somebody three days after a death (2026-12-30). And while the newest has not been read by anyone: with
 * the reader down home asked for more twenty seconds after it, and could not have read that either.
 * `only`: that week is over and everything they ever saved is as hard, be it one or five; the first ordinary one ends it. Home goes on not asking for more, and a chat
 * opens with a hello: a week after a death it had said "아직 꺼낼 말이 없어요. 먼저 말해 줄래요?".
 */
export async function savedSomethingHard(db: Db, profileId: string, now = new Date()): Promise<false | "week" | "only"> {
  const since = (days: number) => new Date(now.getTime() - days * 86_400_000), mine = eq(inspirations.profileId, profileId);
  const [[hard], [newest]] = await together(
    () => db.select({ id: inspirations.id }).from(inspirations).where(and(mine, gt(inspirations.createdAt, since(1)), sql`${inspirations.tender} IS TRUE`)).limit(1),
    () => db.select({ id: inspirations.id, tender: inspirations.tender, at: inspirations.createdAt, answered: saveReactions.inspirationId }).from(inspirations)
      .leftJoin(saveReactions, and(eq(saveReactions.profileId, inspirations.profileId), eq(saveReactions.inspirationId, inspirations.id)))
      .where(mine).orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(1));
  if (hard) return "week";
  if (!newest) return false;
  if (newest.tender === null && !newest.answered && newest.at > since(1)) return "week";
  if (!newest.tender && !await allHard(db, profileId, [newest.id])) return false;
  if (newest.at > since(7)) return "week";
  /* The ones with no yes, newest first, and no further than the first ordinary one. */
  for (let skip = 0; ; skip += SOME) {
    const rest = await db.select({ id: inspirations.id }).from(inspirations).where(and(mine, sql`${inspirations.tender} IS NOT TRUE`)).orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(SOME).offset(skip);
    if (!await allHard(db, profileId, rest.map(row => row.id))) return false;
    if (rest.length < SOME) return "only";
  }
}
const SOME = 20;
/**
 * HOME OPENS QUIETLY WHILE THE NEWEST THING THEY SAVED IS HARD, and for two days at most (2026-12-30). After
 * "할머니가 지난밤에 돌아가셨다" WAKA said only that it was saved, and an hour later home stood on a guess about songs.
 * Judged so by a reader, or by our own lists while no reader has judged it. The next ordinary save ends it. Only what
 * they saved themselves counts, not what an agent kept, nor what they brought in: an old diary is dated the day it came, and
 * would have ended these days, or begun them. Told as yes or no, and never why.
 */
export const newestIsHard = async (db: Db, profileId: string, now = new Date()): Promise<boolean> => await newestHardAt(db, profileId, now) !== null;
/** When that one was saved, or null. */
export const newestHardAt = async (db: Db, profileId: string, now = new Date()): Promise<Date | null> => (await newestOfTheirs(db, profileId, now)).hardAt;
/** How long home stays with a save nobody has read yet, from when it was saved (`REACTION_WAIT_MS`, `web/src/lib/kept-bubble.ts`). A reader that failed, or is down, holds home no longer. */
const UNREAD_MS = 60_000;
/**
 * `unread`: the newest of theirs that no reader has judged yet, and for how much longer home stays with it (2026-12-31).
 * Home opened again while a save was being read, or opened on another device, did not know of it, and asked about an
 * earlier one. Null as soon as it is known, hard or not: it says that a save is new, and nothing of what it is.
 */
export async function newestOfTheirs(db: Db, profileId: string, now = new Date()): Promise<{ hardAt: Date | null; unread: { id: string; for: number } | null }> {
  const [newest] = await db.select({ id: inspirations.id, tender: inspirations.tender, at: inspirations.createdAt, answered: saveReactions.inspirationId }).from(inspirations)
    .leftJoin(saveReactions, and(eq(saveReactions.profileId, inspirations.profileId), eq(saveReactions.inspirationId, inspirations.id)))
    .where(and(eq(inspirations.profileId, profileId), eq(inspirations.source, "app"), sql`${inspirations.arrivedVia} IS DISTINCT FROM 'import'`)).orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(1);
  if (!newest || newest.at <= new Date(now.getTime() - MINDED_HOURS * 3_600_000)) return { hardAt: null, unread: null };
  if (newest.tender ?? await allHard(db, profileId, [newest.id])) {
    /* Marked by the lists for pills, and nothing in it says harm: no quiet days over a cold (2026-12-31). */
    const own = await ownWordsIn(db as Parameters<typeof ownWordsIn>[0], profileId, newest.id);
    return { hardAt: own.some(onlyPills) && own.every(said => onlyPills(said) || weary(said) === null && !saysTender(said)) ? null : newest.at, unread: null };
  }
  const left = Math.min(UNREAD_MS, newest.at.getTime() + UNREAD_MS - now.getTime());
  return { hardAt: null, unread: newest.tender === null && !newest.answered && left > 0 ? { id: newest.id, for: left } : null };
}
/** By our own lists, for saves with no yes. One that says they cannot go on is handed to nobody who reads saves (`save-material.ts`), so it is asked for by itself. */
async function allHard(db: Db, profileId: string, ids: readonly string[]): Promise<boolean> {
  const reader = db as Parameters<typeof loadSaveMaterials>[0], saves = await loadSaveMaterials(reader, profileId, ids);
  for (const id of ids) { const save = saves.get(id); if (save ? !isTender(save) : await wornAmong(reader, profileId, [id]) === null) return false; }
  return true;
}
