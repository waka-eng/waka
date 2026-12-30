/**
 * ═══ AN ANSWER IS SHOWN WHEN BOTH HAVE GIVEN ONE ═══
 *
 * One table (`people_asks`, `people_answers`) and one rule for everything WAKA asks
 * in a talk between people, so no press ever stands visibly unanswered:
 *
 *   first, small   each sees another's words once they gave their own. In a group
 *                  that is the same rule between every two of them.
 *   names          shown to both when both said yes.
 *   times          only the times both picked, once both picked.
 *   meet, again    known only when both said yes.
 *   after          a line of one's own. Nobody else ever sees it, or that it is there.
 *
 * WHAT IS NEVER SAID: that the other answered, has not, said no, picked times that
 * did not meet, or would rather wait. All of those read the same: one's own answer,
 * and nothing beside it. An ask that is never met goes quietly after some days.
 * Once met it stands, and a later press the other way is quietly not taken
 * (`meetings.ts` holds the same).
 *
 * WAKA'S TURNS (`takeTurn`) ARE CODE. A question from a fixed set, and one
 * suggestion to meet, only between people who share a program (decided 2026-12-29).
 * Never twice in a row (the database holds it), never while it is night for either.
 */
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";

import { peopleAnswers, peopleAsks, peopleOwnLines, peopleChatMembers, peopleChats, peopleMessages, PEOPLE_ANSWER_MAX, type PeopleAnswerValue, type PeopleAskAbout, type PeopleAskKind, type PeopleAskOutcome } from "../db/index.js";
import { clockAhead, dayThere, all, GONE, holdChat, inOne, isNight, iso, nightOf, no, one, WINDOW_DAYS, type Db, type Reader, type Refusal, type Tx } from "./people-base.js";
import { checkWords, readWords } from "./people-held.js";
import { tell, tellOnTheDay, untellDay } from "./people-tellings.js";
import { CHANCE_HOURS, whenTogether } from "./people-week.js";
import { askText, PEOPLE_QUESTIONS, PEOPLE_SLOTS, placeView, plainWords, questionText, slotView, type PeopleLocale } from "./people-words.js";

export type Ask = typeof peopleAsks.$inferSelect;
export type Answer = typeof peopleAnswers.$inferSelect;
export type Member = typeof peopleChatMembers.$inferSelect;
export type Chat = typeof peopleChats.$inferSelect;

/** What meetings left with somebody, for them alone; and taking one away. */
export const ownLines = async (db: Reader, profileId: string): Promise<Array<{ id: string; text: string; at: string }>> =>
  (await db.select().from(peopleOwnLines).where(eq(peopleOwnLines.profileId, profileId)).orderBy(asc(peopleOwnLines.createdAt), asc(peopleOwnLines.id))).map((line) => ({ id: line.id, text: line.body, at: iso(line.createdAt) }));
export const dropOwnLine = async (db: Db, profileId: string, id: string): Promise<{ ok: true } | Refusal> =>
  (await db.delete(peopleOwnLines).where(and(eq(peopleOwnLines.id, id), eq(peopleOwnLines.profileId, profileId))).returning({ id: peopleOwnLines.id })).length ? { ok: true } : GONE;

/** An ask nobody else met goes after this long. */
export const ASK_OPEN_DAYS = 7;
/** The opening question steps aside after a day nobody else met it: then there is a talk and nothing in the middle of it, and nothing says whose answer never came. Met, it stands. */
export const FIRST_OPEN_DAYS = 1;
const DAY = 86_400_000;
const later = (now: Date, days: number) => new Date(now.getTime() + days * DAY);

/* ── the rule ──────────────────────────────────────────────────────────── */

const yes = (value: PeopleAnswerValue) => value.yes === true;
const sharedSlots = (values: readonly PeopleAnswerValue[]): string[] => values.length < 2 ? []
  : Object.keys(PEOPLE_SLOTS).filter((key) => values.every((value) => value.slots?.includes(key)));

/** Whether an ask is met by these answers (of people who are in the talk). */
export function isMet(kind: PeopleAskKind, values: readonly PeopleAnswerValue[]): boolean {
  switch (kind) {
    case "first": case "small": return values.length >= 2;
    case "names": case "meet": case "again": return values.length >= 2 && values.every(yes);
    case "times": return sharedSlots(values).length > 0;
    case "after": return false;
  }
}

export interface AskView {
  id: string; kind: PeopleAskKind; text: string; at: string;
  /** Times to pick from. */
  slots?: Array<{ key: string; text: string }>;
  /** When and where, for a suggestion to meet. Never why these two. */
  meet?: { at: string; place: { key: string; text: string }; label: string | null };
  /** My own answer, or null. */
  mine: PeopleAnswerValue | null;
  /** The others' words, by who. Absent until I may see them; absent is all that is ever said before. */
  answers?: Array<{ by: string; value: PeopleAnswerValue }>;
  /** Names, meet, again: true when both said yes. Absent otherwise. */
  both?: true;
}
export interface PlanView { id: string; state: "set" | "met"; day: string | null; at: string | null; slot: { key: string; text: string } | null; place: { key: string; text: string }; label: string | null }

/** An answer to names that nobody met for two weeks is as if it was not given. */
const fresh = (ask: Ask, answer: Answer, now: Date) => ask.kind !== "names" || ask.metAt !== null || answer.answeredAt.getTime() > now.getTime() - WINDOW_DAYS * DAY;
const open = (ask: Ask, now: Date) => ask.done === null && (ask.metAt !== null || ask.closesAt === null || ask.closesAt.getTime() > now.getTime());
const isPlan = (ask: Ask) => (ask.kind === "times" || ask.kind === "meet") && ask.metAt !== null;

/** What one person sees of a talk's asks. `seen`: the members this one may see now (nobody apart from them, nobody gone). */
export async function viewAsks(db: Reader, chat: Chat, me: Member, seen: ReadonlyMap<string, { profileId: string }>, locale: PeopleLocale, now: Date): Promise<{ asks: AskView[]; plan: PlanView | null }> {
  const asks = await db.select().from(peopleAsks).where(eq(peopleAsks.chatId, chat.id)).orderBy(asc(peopleAsks.createdAt), asc(peopleAsks.id));
  const answers = asks.length ? await db.select().from(peopleAnswers).where(eq(peopleAnswers.chatId, chat.id)).orderBy(asc(peopleAnswers.answeredAt), asc(peopleAnswers.memberId)) : [];
  const own = asks.some((ask) => ask.kind === "after") ? await db.select().from(peopleOwnLines).where(eq(peopleOwnLines.profileId, me.profileId)) : [];
  const shown: AskView[] = [];
  let plan: PlanView | null = null;
  for (const ask of asks) {
    const stands = await chanceAt(db, ask, [...seen.values()].map((one) => one.profileId));
    if (isPlan(ask)) { plan = stands === null && ask.done !== "met" ? null : planView(ask, stands, locale, now); continue; }
    if (stands === null || !open(ask, now)) continue;
    const given = answers.filter((answer) => answer.askId === ask.id && fresh(ask, answer, now));
    const kept = ask.kind === "after" ? own.find((line) => line.askId === ask.id) : undefined;
    const mine = kept ? { text: kept.body } : given.find((answer) => answer.memberId === me.id)?.value ?? null;
    /* A name already shown (a shared program, or both chose) is not asked about. */
    if (ask.kind === "names" && ask.metAt !== null) continue;
    const view: AskView = { id: ask.id, kind: ask.kind, text: textOf(ask, chat, locale), at: iso(ask.createdAt), mine };
    if (ask.kind === "times") view.slots = (ask.about.slots ?? []).map((key) => slotView(key, locale));
    if (ask.kind === "meet" && ask.about.chance) view.meet = { at: stands?.at ?? ask.about.chance.at, place: placeView(ask.about.chance.kind, locale), label: stands?.label ?? ask.about.chance.label ?? null };
    if ((ask.kind === "first" || ask.kind === "small") && mine) {
      const theirs = given.filter((answer) => answer.memberId !== me.id && seen.has(answer.memberId));
      if (theirs.length) view.answers = theirs.map((answer) => ({ by: answer.memberId, value: answer.value }));
    }
    if (ask.kind === "again" && ask.metAt !== null) view.both = true;
    shown.push(view);
  }
  return { asks: shown, plan };
}

function textOf(ask: Ask, chat: Chat, locale: PeopleLocale): string {
  if (ask.kind === "first") return ask.about.own ? chat.topic ?? "" : questionText(ask.about.question, locale) ?? "";
  if (ask.kind === "times") return askText(ask.about.because ?? "times", locale);
  if (ask.kind === "meet") return askText(`meet_${ask.about.chance?.kind}`, locale);
  return askText(ask.kind, locale);
}
/** The time and the name of a suggestion that stands on the program's schedule, as the schedule has them now; null when it does not stand any more; undefined where there is none to ask. */
const chanceAt = async (db: Reader, ask: Ask, people: readonly string[]): Promise<{ at: string; label: string } | null | undefined> => {
  const chance = ask.kind === "meet" ? ask.about.chance : undefined;
  return chance?.momentId ? whenTogether(db, chance.momentId, people) : undefined;
};
function planView(ask: Ask, stands: { at: string; label: string } | null | undefined, locale: PeopleLocale, now: Date): PlanView | null {
  const made = ask.outcome && stands && stands.at !== ask.outcome.at ? { ...ask.outcome, at: stands.at, day: undefined } : ask.outcome;
  if (!made || ask.done === "cannot") return null;
  /* A day that passed with nothing said of it is let go. */
  const when = made.at ?? (made.day ? `${made.day}T23:59:59Z` : null);
  if (when && new Date(when).getTime() + 3 * DAY < now.getTime()) return null;
  return { id: ask.id, state: ask.done === "met" ? "met" : "set", day: made.day ?? null, at: made.at ?? null, slot: made.slot ? slotView(made.slot, locale) : null, place: placeView(made.place, locale), label: stands?.label ?? made.label ?? null };
}

/* ── answering ─────────────────────────────────────────────────────────── */

const words = z.object({ text: z.string().max(PEOPLE_ANSWER_MAX * 4) }).strict();
const hello = z.object({ hello: z.literal(true) }).strict();
const slots = z.object({ slots: z.array(z.string().max(40)).min(1).max(8) }).strict();
const wait = z.object({ later: z.literal(true) }).strict();
const press = z.object({ yes: z.boolean() }).strict();
export const answerValueSchema = z.union([words, hello, slots, wait, press]);

function readValue(ask: Ask, raw: PeopleAnswerValue): PeopleAnswerValue | null {
  switch (ask.kind) {
    case "first": case "small": case "after": {
      if (raw.hello && ask.kind !== "after") return { hello: true };
      const text = raw.text === undefined ? null : plainWords(raw.text, PEOPLE_ANSWER_MAX);
      return text ? { text } : null;
    }
    case "times": {
      if (raw.later) return { later: true };
      const picked = Object.keys(PEOPLE_SLOTS).filter((key) => raw.slots?.includes(key) && ask.about.slots?.includes(key));
      return picked.length && picked.length === new Set(raw.slots).size ? { slots: picked } : null;
    }
    case "names": case "meet": case "again": return raw.yes === undefined ? null : { yes: raw.yes };
  }
}

export interface TurnOptions { now?: Date; chanceFor?: ChanceFor }

/** One person's answer. What comes of it is in the talk, read again by whoever looks. */
export async function giveAnswer(db: Db, profileId: string, chatId: string, askId: string, raw: PeopleAnswerValue, options: TurnOptions = {}): Promise<{ ok: true; help?: boolean } | Refusal> {
  const now = options.now ?? new Date();
  return inOne(db, async (tx): Promise<{ ok: true; help?: boolean } | Refusal> => {
    const chat = await holdChat(tx, chatId);
    const members = chat && !chat.endedAt ? await membersHere(tx, chatId) : [];
    const me = members.find((member) => member.profileId === profileId);
    if (!chat || !me) return GONE;
    const [ask] = await tx.select().from(peopleAsks).where(and(eq(peopleAsks.id, askId), eq(peopleAsks.chatId, chatId)));
    if (!ask || !open(ask, now)) return GONE;
    const stands = await chanceAt(tx, ask, members.map((member) => member.profileId));
    if (stands === null) return GONE;
    if (stands && ask.about.chance) Object.assign(ask.about.chance, { at: stands.at, label: stands.label.slice(0, 40) });
    const value = readValue(ask, raw);
    if (!value) return no(400, "answer_invalid");
    /* What stayed with them is theirs, not the talk's: it is there after the talk is over. Nobody else reads it, so nothing in it is held. */
    if (ask.kind === "after") {
      await tx.insert(peopleOwnLines).values({ profileId, askId: ask.id, body: value.text! }).onConflictDoUpdate({ target: [peopleOwnLines.profileId, peopleOwnLines.askId], set: { body: value.text! } });
      return { ok: true, help: readWords(value.text!).help };
    }
    const said = value.text ? checkWords(value.text, await wroteBack(tx, me)) : { ok: true as const, help: false };
    if (!said.ok) return said;
    const before = (await tx.select().from(peopleAnswers).where(and(eq(peopleAnswers.askId, ask.id), inArray(peopleAnswers.memberId, members.map((member) => member.id)))))
      .filter((answer) => fresh(ask, answer, now));
    /* Once met it stands: what is read back is what is true. */
    if (ask.metAt && (before.some((answer) => answer.memberId === me.id) || !["first", "small"].includes(ask.kind))) return { ok: true };
    await tx.insert(peopleAnswers).values({ askId: ask.id, chatId, memberId: me.id, value, answeredAt: now })
      .onConflictDoUpdate({ target: [peopleAnswers.askId, peopleAnswers.memberId], set: { value, answeredAt: now } });
    const values = [...before.filter((answer) => answer.memberId !== me.id).map((answer) => answer.value), value];
    /* A group's first question goes on being met by each who comes. */
    if (isMet(ask.kind, values)) {
      if (!ask.metAt) await meet(tx, chat, ask, values, members, now);
      await tx.update(peopleChats).set({ lastPersonAt: sql`clock_timestamp()` }).where(eq(peopleChats.id, chatId));
      if (chat.kind === "two") await tell(tx, chatId, members.filter((member) => member.id !== me.id).map((member) => member.profileId), "answered");
      await takeTurn(tx, chatId, options);
    }
    return { ok: true, help: said.help };
  });
}

/** My answer back, while nobody has met it. After that it is the talk's, as anything both have read. */
export async function takeAnswerBack(db: Db, profileId: string, chatId: string, askId: string): Promise<{ ok: true } | Refusal> {
  return inOne(db, async (tx): Promise<{ ok: true } | Refusal> => {
    const chat = await holdChat(tx, chatId), me = chat && !chat.endedAt ? (await membersHere(tx, chatId)).find((member) => member.profileId === profileId) : undefined;
    const [ask] = me ? await tx.select().from(peopleAsks).where(and(eq(peopleAsks.id, askId), eq(peopleAsks.chatId, chatId), isNull(peopleAsks.metAt))) : [];
    if (!ask || !me) return GONE;
    await tx.delete(peopleAnswers).where(and(eq(peopleAnswers.askId, ask.id), eq(peopleAnswers.memberId, me.id)));
    return { ok: true };
  });
}

async function meet(tx: Tx, chat: Chat, ask: Ask, values: readonly PeopleAnswerValue[], members: readonly Member[], now: Date): Promise<void> {
  let outcome: PeopleAskOutcome | null = null;
  const night = members.map((member) => member.nightFrom).find((from) => from !== null) ?? 13 * 60;
  if (ask.kind === "times") {
    const slot = sharedSlots(values)[0]!, day = nextDay(slot, night, now);
    outcome = { slot, place: PEOPLE_SLOTS[slot]!.place, ...(day ? { day } : {}) };
  }
  if (ask.kind === "meet" && ask.about.chance) {
    const { at, kind, label } = ask.about.chance;
    outcome = { at, day: dayThere(night, new Date(at)), place: kind, ...(label ? { label } : {}) };
  }
  await tx.update(peopleAsks).set({ metAt: now, ...(outcome ? { outcome } : {}) }).where(eq(peopleAsks.id, ask.id));
  if (outcome?.day) await tellOnTheDay(tx, chat.id, members.map((member) => member.profileId), outcome.day);
  if (ask.kind === "names") await tx.update(peopleChatMembers).set({ showsName: true }).where(and(eq(peopleChatMembers.chatId, chat.id), isNull(peopleChatMembers.leftAt)));
  if (ask.kind === "again") await askTimes(tx, chat.id, now, false);
}

/** The next such day after today, where they are. Null: no day to it (online). */
export function nextDay(slot: string, nightFrom: number, now: Date): string | null {
  const days = PEOPLE_SLOTS[slot]?.days ?? [];
  if (!days.length) return null;
  const there = now.getTime() + clockAhead(nightFrom) * 60_000;
  for (let ahead = 1; ahead <= 7; ahead += 1) { const day = new Date(there + ahead * DAY); if (days.includes(day.getUTCDay())) return day.toISOString().slice(0, 10); }
  return null;
}

const askTimes = (tx: Tx, chatId: string, now: Date, byWaka: boolean, because?: "other_day") => tx.insert(peopleAsks)
  .values({ chatId, kind: "times", about: { slots: Object.keys(PEOPLE_SLOTS), ...(because ? { because } : {}) }, byWaka, closesAt: later(now, ASK_OPEN_DAYS) });

/**
 * Of a day they agreed on, by either: "만났어요", or that it cannot be. Both are for
 * both to know, since both agreed. After a meeting each may write a line only they
 * see, and is asked whether to meet again.
 */
export async function sayOfPlan(db: Db, profileId: string, chatId: string, planId: string, did: "met" | "cannot", options: TurnOptions = {}): Promise<{ ok: true } | Refusal> {
  const now = options.now ?? new Date();
  return inOne(db, async (tx): Promise<{ ok: true } | Refusal> => {
    const chat = await holdChat(tx, chatId);
    const members = chat && !chat.endedAt ? await membersHere(tx, chatId) : [];
    if (!chat || !members.some((member) => member.profileId === profileId)) return GONE;
    const [ask] = await tx.select().from(peopleAsks).where(and(eq(peopleAsks.id, planId), eq(peopleAsks.chatId, chatId)));
    if (!ask || !isPlan(ask)) return GONE;
    if (ask.done) return { ok: true };
    await tx.update(peopleAsks).set({ done: did, doneAt: now }).where(eq(peopleAsks.id, ask.id));
    await tx.update(peopleChats).set({ lastPersonAt: sql`clock_timestamp()` }).where(eq(peopleChats.id, chatId));
    await untellDay(tx, chatId);
    if (did === "cannot") await askTimes(tx, chatId, now, false, "other_day");
    else {
      await tx.insert(peopleAsks).values({ chatId, kind: "again", closesAt: later(now, ASK_OPEN_DAYS) });
      await tx.insert(peopleAsks).values({ chatId, kind: "after" });
    }
    return { ok: true };
  });
}

export const membersHere = (db: Reader, chatId: string): Promise<Member[]> =>
  db.select().from(peopleChatMembers).where(and(eq(peopleChatMembers.chatId, chatId), isNull(peopleChatMembers.leftAt))).orderBy(asc(peopleChatMembers.id));

/** Somebody else has written here since this one came: from then on they may send a link. */
export const wroteBack = async (db: Reader, me: Member): Promise<boolean> => Boolean(one(await db.execute(sql`SELECT 1 FROM ${peopleMessages} WHERE chat_id = ${me.chatId}::uuid AND member_id <> ${me.id}::uuid AND place > ${me.joinedAfter} LIMIT 1`)));

/* ── WAKA's turns ──────────────────────────────────────────────────────── */

/** WHERE TWO PEOPLE WILL BOTH BE, SOON (`people-week.ts`). With none, WAKA asks for times instead. */
export interface MeetingChance { kind: "bus" | "tour" | "team" | "everyone"; at: Date; momentId: string | null; /** The program's own name for it, e.g. "2호차". */ label?: string }
export type ChanceFor = (db: Reader, between: { programId: string; first: string; second: string; now: Date }) => Promise<MeetingChance | null>;
/** Two have talked when each said this much. */
const TALKED = 2;
/** One suggestion to meet in this many days, whatever came of it. */
const MEET_EVERY_DAYS = 14;

/** A group somebody made asks what its maker asks. It stays: whoever comes by its link answers it as they come in. */
export async function openWithOwnQuestion(tx: Tx, chatId: string): Promise<void> {
  await tx.insert(peopleAsks).values({ chatId, kind: "first", about: { own: true } });
}
/** The opening question. It is there when the door opens, whatever the hour: two people just pressed yes. */
export async function openWithQuestion(tx: Tx, chatId: string, kind: "two" | "group", namesKnown: boolean, now: Date): Promise<void> {
  const keys = Object.keys(PEOPLE_QUESTIONS), at = parseInt(chatId.slice(0, 8), 16) % keys.length;
  await tx.insert(peopleAsks).values({ chatId, kind: "first", about: { question: keys[at]! }, byWaka: true, closesAt: later(now, FIRST_OPEN_DAYS) });
  if (kind === "two" && !namesKnown) await tx.insert(peopleAsks).values({ chatId, kind: "names" });
}

/**
 * WAKA's turn, if it has one: the talk's row is held by the caller. Called after
 * something both can see happened, and by the daily run. NEVER BY A READ: the turn
 * would come at the moment one of them looked, and the other would know.
 */
export async function takeTurn(tx: Tx, chatId: string, options: TurnOptions = {}): Promise<"times" | "meet" | "quiet" | null> {
  const now = options.now ?? new Date();
  const [chat] = await tx.select().from(peopleChats).where(eq(peopleChats.id, chatId));
  if (!chat || chat.endedAt || !chat.lastPersonAt || (chat.lastWakaAt && chat.lastPersonAt <= chat.lastWakaAt)) return null;
  const members = await membersHere(tx, chatId);
  for (const member of members) {
    const night = nightOf(member.nightFrom, one<{ locale: string }>(await tx.execute(sql`SELECT preferred_locale AS locale FROM profiles WHERE id = ${member.profileId}::uuid`))?.locale);
    if (night === null || isNight(night, now)) return null;
  }
  if (await somebodyIsInPain(tx, chatId, now)) return null;
  if (chat.kind === "two" && members.length === 2 && await sharesProgram(tx, chat.programId, members)) {
    const suggested = one(await tx.execute(sql`SELECT 1 FROM people_asks WHERE chat_id = ${chatId}::uuid AND kind IN ('times', 'meet') AND created_at > now() - ${sql.raw(`interval '${MEET_EVERY_DAYS} days'`)} LIMIT 1`));
    if (!suggested) {
      const chance = await options.chanceFor?.(tx, { programId: chat.programId!, first: members[0]!.profileId, second: members[1]!.profileId, now });
      const hours = chance ? (chance.at.getTime() - now.getTime()) / 3_600_000 : -1;
      if (chance && hours > 0 && hours <= CHANCE_HOURS) {
        const about: PeopleAskAbout = { chance: { kind: chance.kind, at: chance.at.toISOString(), ...(chance.momentId ? { momentId: chance.momentId } : {}), ...(chance.label ? { label: chance.label.slice(0, 40) } : {}) } };
        await tx.insert(peopleAsks).values({ chatId, kind: "meet", about, byWaka: true, closesAt: chance.at });
        return "meet";
      }
      const talked = one<{ n: number }>(await tx.execute(sql`SELECT count(*)::int AS n FROM (SELECT member_id FROM people_messages WHERE chat_id = ${chatId}::uuid GROUP BY member_id HAVING count(*) >= ${TALKED}) said`))!.n;
      if (talked === 2) { await askTimes(tx, chatId, now, true); return "times"; }
    }
  }
  return quietTurn();
}
/** The daily run: talks where a turn was put off (it was night), each in its own transaction. */
export async function takeDueTurns(db: Db, options: TurnOptions = {}): Promise<number> {
  const due = all<{ id: string }>(await db.execute(sql`SELECT id FROM people_chats WHERE kind = 'two' AND program_id IS NOT NULL AND ended_at IS NULL AND last_person_at > coalesce(last_waka_at, '-infinity') AND last_person_at > now() - interval '3 days' ORDER BY id LIMIT 5000`));
  let taken = 0;
  for (const { id } of due) if (await inOne(db, async (tx) => (await holdChat(tx, id) ? takeTurn(tx, id, options) : null))) taken += 1;
  return taken;
}
/** How long WAKA proposes nothing after it: the rest of that day, wherever they are. */
const STEPS_ASIDE_HOURS = 24;
/**
 * SOMEBODY HERE WROTE THAT THEY WANT TO DIE OR ARE BEING HURT, not long ago. Then WAKA has
 * no turn, as it steps aside alone with somebody (`heavyTalk`). Read from the words
 * themselves each time: there is no mark of it to find, in a row, an answer or a log, and
 * the turn is not used up. To the others it is the silence of any talk in which WAKA has
 * nothing to say, also when what was written is something only its writer can see.
 */
async function somebodyIsInPain(tx: Tx, chatId: string, now: Date): Promise<boolean> {
  const said = await tx.select({ words: peopleMessages.body }).from(peopleMessages).where(and(eq(peopleMessages.chatId, chatId), sql`${peopleMessages.createdAt} > now() - ${sql.raw(`interval '${STEPS_ASIDE_HOURS} hours'`)}`));
  const given = await tx.select({ value: peopleAnswers.value }).from(peopleAnswers).where(and(eq(peopleAnswers.chatId, chatId), sql`${peopleAnswers.answeredAt} > ${new Date(now.getTime() - STEPS_ASIDE_HOURS * 3_600_000).toISOString()}::timestamptz`));
  /* What a meeting left with one of them, read by nobody else. */
  const kept = await tx.select({ words: peopleOwnLines.body }).from(peopleOwnLines).innerJoin(peopleAsks, eq(peopleAsks.id, peopleOwnLines.askId)).where(and(eq(peopleAsks.chatId, chatId), sql`${peopleOwnLines.createdAt} > now() - ${sql.raw(`interval '${STEPS_ASIDE_HOURS} hours'`)}`));
  return [...said, ...kept].map((row) => row.words).concat(given.flatMap((row) => row.value.text ?? [])).some((words) => readWords(words).help);
}

/** WHEN IT GOES QUIET, a model may one day find what two of them said that meets (docs/goals, "What WAKA says in it", 2). Off: nothing is read and nothing is asked. */
const quietTurn = (): "quiet" | null => null;

async function sharesProgram(tx: Tx, programId: string | null, members: readonly Member[]): Promise<boolean> {
  if (!programId) return false;
  return one<{ n: number }>(await tx.execute(sql`SELECT count(*)::int AS n FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort'
    WHERE gm.group_id = ${programId}::uuid AND gm.profile_id IN (${sql.join(members.map((member) => sql`${member.profileId}::uuid`), sql`, `)})`))!.n === members.length;
}
