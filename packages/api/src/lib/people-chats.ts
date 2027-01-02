/**
 * TALKS BETWEEN PEOPLE: two, or a group of up to twelve
 * (docs/goals/people-you-share-it-with.md). A talk alone with WAKA is not here.
 *
 * WHO IS SHOWN. Everybody is an id and a colour drawn for this talk. A name is
 * there when that person shows it here: both chose (two), each for themselves
 * (group), or from the start where all of them share a program.
 *
 * WHO CANNOT BE SEEN. Two people apart (one blocked the other) in one group do not
 * see each other from then on: the one who blocked sees nothing of the other, and
 * to the other they look exactly as somebody who left. Nobody is told.
 *
 * LEAVING, BLOCKING, REPORTING AND ERASING an account end a talk of two in one way:
 * the words are gone from both pages at once, and the other reads that it is over,
 * never why. They are held a week where only a report can copy them, so nobody can
 * write abuse, leave, and be out of reach; then they are gone.
 */
import { createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import { peopleAnswers, peopleAsks, peopleBlocks, peopleChatMembers, peopleChats, peopleFinding, peopleFoundSides, peopleLinks, peopleLinkTries, peopleMessages, peopleReports, PEOPLE_GROUP_MAX, PEOPLE_MESSAGE_MAX, PEOPLE_TOPIC_MAX,
  profiles, type PeopleReportCopy, type PeopleReportReason } from "../db/index.js";
import { lockPeople } from "./introductions.js";
import { membersHere, openWithOwnQuestion, openWithQuestion, takeTurn, viewAsks, wroteBack, type AskView, type Chat, type Member, type PlanView, type TurnOptions } from "./people-answers.js";
import { all, drawColour, GONE, GROUPS_PER_DAY, HELD_DAYS, holdChat, inOne, iso, LINKS_PER_DAY, MESSAGES_PER_DAY, MESSAGES_PER_MINUTE, no, one, REPORTS_PER_DAY, uuids, type Db, type Reader, type Refusal, type Tx } from "./people-base.js";
import { checkWords, nameShown, readWords } from "./people-held.js";
import { tell, wasRead } from "./people-tellings.js";
import { colourView, peopleLocale, plainWords, topicView, type ColourView, type PeopleLocale } from "./people-words.js";

export interface PersonView { id: string; me: boolean; colour: ColourView; name: string | null; /** False: they left (or cannot be seen any more). */ here: boolean }
export interface MessageView { id: string; by: string; body: string; at: string }
export interface ChatRow {
  id: string; kind: "two" | "group"; topic: string | null;
  /** Everybody in it but the reader. Empty once it is over. */
  people: PersonView[];
  /** The newest thing in it. `by` null: WAKA. */
  last: { by: string | null; text: string; at: string } | null;
  unread: boolean; muted: boolean;
  /** The other left, or it was closed. Its words are gone. Leaving it takes it off the list. */
  over: boolean;
}
export interface ChatView extends Omit<ChatRow, "last"> {
  me: PersonView;
  /** I made this group: only then is there a link to send. */
  mine: boolean; link: { until: string } | null;
  messages: MessageView[]; /** Older ones are there: ask with `before`. */ older: boolean;
  asks: AskView[]; plan: PlanView | null;
  /** Taken back lately, by their ids and nothing else: a page that holds older words lets them go too. */
  back: string[];
  /** Over, and what was said is still there to report (a week). The same whoever ended it. */
  canTell: boolean;
}

const MESSAGES_SHOWN = 50;
export const LINK_DAYS = 7;
export const localeOf = async (db: Reader, profileId: string): Promise<PeopleLocale> =>
  peopleLocale((await db.select({ locale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, profileId)))[0]?.locale);

/* ── reading ───────────────────────────────────────────────────────────── */

type Everyone = Array<Member & { name: string }>;
const readEveryone = (db: Reader, chatIds: readonly string[]): Promise<Everyone> => chatIds.length
  ? db.select({ member: peopleChatMembers, name: profiles.name }).from(peopleChatMembers).innerJoin(profiles, eq(profiles.id, peopleChatMembers.profileId))
    .where(inArray(peopleChatMembers.chatId, [...chatIds])).orderBy(asc(peopleChatMembers.joinedAt), asc(peopleChatMembers.id)).then((rows) => rows.map((row) => ({ ...row.member, name: row.name })))
  : Promise.resolve([]);

/** Who is apart from this person, by profile: whom they blocked, and who blocked them. */
async function readApart(db: Reader, me: string): Promise<{ blocked: Set<string>; by: Map<string, Date> }> {
  const rows = await db.select().from(peopleBlocks).where(sql`${peopleBlocks.blockerId} = ${me}::uuid OR ${peopleBlocks.blockedId} = ${me}::uuid`);
  return { blocked: new Set(rows.filter((row) => row.blockerId === me).map((row) => row.blockedId)), by: new Map(rows.filter((row) => row.blockedId === me).map((row) => [row.blockerId, row.createdAt])) };
}
/** What of a talk's words this person may read: from when they came, nothing of somebody they blocked, and of somebody who blocked them only what was there before. */
const readable = (me: Member, everyone: Everyone, apart: { blocked: ReadonlySet<string>; by: ReadonlyMap<string, Date> }) => {
  const never = everyone.filter((one) => apart.blocked.has(one.profileId)).map((one) => one.id);
  const until = everyone.filter((one) => apart.by.has(one.profileId) && !apart.blocked.has(one.profileId));
  return and(eq(peopleMessages.chatId, me.chatId), isNull(peopleMessages.takenBackAt), sql`${peopleMessages.place} > ${me.joinedAfter}`,
    ...(never.length ? [sql`NOT (${peopleMessages.memberId} = ANY(${uuids(never)}))`] : []),
    ...until.map((one) => sql`NOT (${peopleMessages.memberId} = ${one.id}::uuid AND ${peopleMessages.createdAt} > ${apart.by.get(one.profileId)!.toISOString()}::timestamptz)`));
};
const personView = (one: Everyone[number], me: Member, apart: { by: ReadonlyMap<string, Date> }, locale: PeopleLocale): PersonView => {
  const here = one.leftAt === null && !apart.by.has(one.profileId);
  return { id: one.id, me: one.id === me.id, colour: colourView(one.colour, locale), name: here && one.showsName ? nameShown(one.name) : null, here };
};

/** The person's talks, the newest first by what they can see in them. */
export async function listChats(db: Reader, profileId: string, locale: PeopleLocale, now: Date): Promise<ChatRow[]> {
  const mine = await db.select({ chat: peopleChats, me: peopleChatMembers }).from(peopleChatMembers).innerJoin(peopleChats, eq(peopleChats.id, peopleChatMembers.chatId))
    .where(and(eq(peopleChatMembers.profileId, profileId), isNull(peopleChatMembers.leftAt)));
  const everyone = await readEveryone(db, mine.map((row) => row.chat.id)), apart = await readApart(db, profileId);
  const rows: Array<{ row: ChatRow; at: number }> = [];
  for (const { chat, me } of mine) {
    if (chat.endedAt) { rows.push({ row: overRow(chat, me, locale), at: chat.endedAt.getTime() }); continue; }
    const inIt = everyone.filter((one) => one.chatId === chat.id);
    const [last] = await db.select().from(peopleMessages).where(readable(me, inIt, apart)).orderBy(desc(peopleMessages.place)).limit(1);
    const { asks } = await viewAsks(db, chat, me, seenBy(inIt, apart), locale, now);
    const asked = asks.filter((ask) => ask.kind !== "names" && ask.kind !== "after").at(-1);
    const said = last && (!asked || last.createdAt.getTime() >= new Date(asked.at).getTime()) ? { by: last.memberId, text: last.body, at: iso(last.createdAt) } : asked ? { by: null, text: asked.text, at: asked.at } : null;
    const shown = inIt.filter((one) => one.id !== me.id && one.leftAt === null && !apart.blocked.has(one.profileId) && !apart.by.has(one.profileId));
    rows.push({ at: new Date(said?.at ?? me.joinedAt).getTime(), row: { id: chat.id, kind: chat.kind, topic: topicView(chat.topic, chat.topicKey, locale), people: shown.map((one) => personView(one, me, apart, locale)), last: said,
      unread: isUnread(me, last, asks, await metSince(db, chat, me)), muted: me.muted, over: false } });
  }
  return rows.sort((a, b) => b.at - a.at || (a.row.id < b.row.id ? -1 : 1)).map(({ row }) => row);
}
const seenBy = (everyone: Everyone, apart: { blocked: ReadonlySet<string>; by: ReadonlyMap<string, Date> }) =>
  new Map(everyone.filter((one) => one.leftAt === null && !apart.blocked.has(one.profileId) && !apart.by.has(one.profileId)).map((one) => [one.id, { profileId: one.profileId }]));
const isUnread = (me: Member, last: { place: bigint; memberId: string } | undefined, asks: readonly AskView[], met: boolean) =>
  Boolean(last && last.memberId !== me.id && last.place > me.readTo) || me.readAt === null || met || asks.some((ask) => new Date(ask.at) > me.readAt!);
/** Something both gave came to be since they last looked. What one side gave alone is never a reason. In a group it would say that two others answered, to somebody who has not. */
const metSince = async (db: Reader, chat: Chat, me: Member) =>
  chat.kind === "two" && Boolean(one(await db.execute(sql`SELECT 1 FROM people_asks WHERE chat_id = ${chat.id}::uuid AND greatest(met_at, done_at) > ${(me.readAt ?? me.joinedAt).toISOString()}::timestamptz LIMIT 1`)));
/** Over: the colour it was, and nothing of the other. The same whether they left, blocked, reported or erased themselves. */
const overRow = (chat: Chat, me: Member, locale: PeopleLocale): ChatRow =>
  ({ id: chat.id, kind: chat.kind, topic: null, people: me.facing ? [{ id: chat.id, me: false, colour: colourView(me.facing, locale), name: null, here: false }] : [], last: null, unread: false, muted: me.muted, over: true });

const myPlace = async (db: Reader, profileId: string, chatId: string): Promise<{ chat: Chat; me: Member } | null> => (await db.select({ chat: peopleChats, me: peopleChatMembers }).from(peopleChatMembers)
  .innerJoin(peopleChats, eq(peopleChats.id, peopleChatMembers.chatId)).where(and(eq(peopleChatMembers.chatId, chatId), eq(peopleChatMembers.profileId, profileId), isNull(peopleChatMembers.leftAt))))[0] ?? null;

/** One talk, to somebody who is in it now. Anybody else is answered as if there were none. */
export async function readChat(db: Reader, profileId: string, chatId: string, before: string | null, now: Date): Promise<ChatView | null> {
  const place = await myPlace(db, profileId, chatId);
  if (!place) return null;
  const { chat, me } = place, locale = await localeOf(db, profileId);
  const everyone = await readEveryone(db, [chatId]), mineRow = everyone.find((one) => one.id === me.id)!;
  const meView = personView(mineRow, me, { by: new Map() }, locale);
  if (chat.endedAt) { const { last: _none, ...over } = overRow(chat, me, locale); return { ...over, me: meView, mine: false, link: null, messages: [], older: false, asks: [], plan: null, back: [], canTell: chat.kind === "two" && chat.endedAt > new Date(Date.now() - HELD_DAYS * 86_400_000) }; }
  const apart = await readApart(db, profileId), may = readable(me, everyone, apart);
  const from = before ? (await db.select({ place: peopleMessages.place }).from(peopleMessages).where(and(may, eq(peopleMessages.id, before))))[0] : null;
  if (before && !from) return null;
  const page = await db.select().from(peopleMessages).where(and(may, ...(from ? [sql`${peopleMessages.place} < ${from.place}`] : []))).orderBy(desc(peopleMessages.place)).limit(MESSAGES_SHOWN + 1);
  const messages = page.slice(0, MESSAGES_SHOWN).reverse();
  const back = await db.select({ id: peopleMessages.id }).from(peopleMessages).where(and(eq(peopleMessages.chatId, chatId), sql`${peopleMessages.takenBackAt} IS NOT NULL AND ${peopleMessages.place} > ${me.joinedAfter}`));
  const wrote = new Set(messages.map((message) => message.memberId));
  const { asks, plan } = await viewAsks(db, chat, me, seenBy(everyone, apart), locale, now);
  const [link] = chat.makerId === profileId ? await db.select().from(peopleLinks).where(eq(peopleLinks.chatId, chatId)) : [];
  /* Everybody here, and whoever wrote something still on the page. */
  const people = everyone.filter((one) => one.id !== me.id && !apart.blocked.has(one.profileId) && ((one.leftAt === null && !apart.by.has(one.profileId)) || wrote.has(one.id)));
  return { id: chat.id, kind: chat.kind, topic: topicView(chat.topic, chat.topicKey, locale), me: meView, people: people.map((one) => personView(one, me, apart, locale)),
    unread: isUnread(me, page[0], asks, await metSince(db, chat, me)), muted: me.muted, over: false, mine: chat.makerId === profileId, link: link && link.expiresAt > now ? { until: iso(link.expiresAt) } : null,
    messages: messages.map((message) => ({ id: message.id, by: message.memberId, body: message.body, at: iso(message.createdAt) })), older: page.length > MESSAGES_SHOWN, asks, plan, back: back.map((one) => one.id), canTell: false };
}

/* ── opening ───────────────────────────────────────────────────────────── */

export interface Comes { profileId: string; colour: string | null; facing: string | null; nightFrom: number | null }
/** WAKA opens a talk between people who each said yes. Called with their locks held. */
export async function openChat(tx: Tx, input: { kind: "two" | "group"; topicKey: string | null; programId: string | null; comes: readonly Comes[]; now: Date }): Promise<string> {
  const [chat] = await tx.insert(peopleChats).values({ kind: input.kind, topicKey: input.topicKey, programId: input.programId }).returning({ id: peopleChats.id });
  // Matched groups start with colours, even within one program. A name in
  // a group must come from that member's explicit choice, not membership.
  const namesKnown = input.kind === "two" && input.programId !== null;
  const taken = new Set<string>();
  for (const who of input.comes) {
    const colour = who.colour ?? drawColour(taken)!;
    taken.add(colour);
    await tx.insert(peopleChatMembers).values({ chatId: chat!.id, profileId: who.profileId, colour, facing: who.facing, showsName: namesKnown, nightFrom: who.nightFrom });
  }
  await openWithQuestion(tx, chat!.id, input.kind, namesKnown, input.now);
  return chat!.id;
}
/** The last place there is in a talk now: somebody who comes reads from after it. */
const lastPlace = async (tx: Tx, chatId: string): Promise<bigint> => BigInt(one<{ last: string }>(await tx.execute(sql`SELECT coalesce(max(place), 0)::text AS last FROM people_messages WHERE chat_id = ${chatId}::uuid`))!.last);
const takenColours = async (db: Reader, chatId: string) => new Set((await db.select({ colour: peopleChatMembers.colour }).from(peopleChatMembers).where(eq(peopleChatMembers.chatId, chatId))).map((row) => row.colour));

/** One more into a group whose row is held. Null: it is full, or over. */
export async function comeIn(tx: Tx, chat: Chat, who: { profileId: string; showsName: boolean; nightFrom: number | null }): Promise<boolean> {
  if (chat.kind !== "group" || chat.endedAt) return false;
  const [was] = await tx.select().from(peopleChatMembers).where(and(eq(peopleChatMembers.chatId, chat.id), eq(peopleChatMembers.profileId, who.profileId)));
  if (was && was.leftAt === null) return true;
  if ((await membersHere(tx, chat.id)).length >= PEOPLE_GROUP_MAX) return false;
  const joinedAfter = await lastPlace(tx, chat.id), fresh = { showsName: who.showsName, nightFrom: who.nightFrom, joinedAfter, readTo: joinedAfter, readAt: null, muted: false, joinedAt: new Date(), leftAt: null };
  if (was) { await tx.update(peopleChatMembers).set(fresh).where(eq(peopleChatMembers.id, was.id)); return true; }
  const colour = drawColour(await takenColours(tx, chat.id), { chatId: chat.id, profileId: who.profileId });
  if (!colour) return false;
  await tx.insert(peopleChatMembers).values({ chatId: chat.id, profileId: who.profileId, colour, ...fresh });
  return true;
}

/** Anybody may begin a group: what it is about, and whether its invitation carries their name or their colour. */
export async function beginGroup(db: Db, profileId: string, input: { topic: string; as: "name" | "colour"; nightFrom: number | null }, now: Date): Promise<{ ok: true; chatId: string; token: string; until: string; help: boolean } | Refusal> {
  const topic = plainWords(input.topic, PEOPLE_TOPIC_MAX);
  if (!topic) return no(400, "topic_invalid");
  /* Whoever opens its link has not written back yet. */
  const said = checkWords(topic, false);
  if (!said.ok) return said;
  return inOne(db, async (tx) => {
    await lockPeople(tx, profileId);
    /* Each making, whether or not they are still in it. */
    if (!(await countTry(tx, `make:${profileId}`, now, GROUPS_PER_DAY, "day"))) return no(429, "too_many_today");
    const [chat] = await tx.insert(peopleChats).values({ kind: "group", topic, makerId: profileId }).returning();
    await comeIn(tx, chat!, { profileId, showsName: input.as === "name", nightFrom: input.nightFrom });
    await openWithOwnQuestion(tx, chat!.id);
    return { ok: true as const, help: said.help, chatId: chat!.id, ...await makeLink(tx, chat!.id, now) };
  });
}

/* ── the link ──────────────────────────────────────────────────────────── */

const hashOf = (token: string) => createHash("sha256").update(token, "utf8").digest("hex");
export const TOKEN = /^[A-Za-z0-9_-]{43}$/;
/** Kept as a hash, so it is said once, here. Making one again ends the one before. */
async function makeLink(tx: Tx, chatId: string, now: Date): Promise<{ token: string; until: string }> {
  const token = randomBytes(32).toString("base64url"), expiresAt = new Date(now.getTime() + LINK_DAYS * 86_400_000);
  await tx.insert(peopleLinks).values({ chatId, tokenHash: hashOf(token), expiresAt }).onConflictDoUpdate({ target: peopleLinks.chatId, set: { tokenHash: hashOf(token), expiresAt, createdAt: sql`now()` } });
  return { token, until: iso(expiresAt) };
}
export async function changeLink(db: Db, profileId: string, chatId: string, act: "renew" | "off", now: Date): Promise<{ ok: true; token?: string; until?: string } | Refusal> {
  return inOne(db, async (tx) => {
    const chat = await holdChat(tx, chatId);
    if (!chat || chat.kind !== "group" || chat.makerId !== profileId || !(await myPlace(tx, profileId, chatId))) return GONE;
    if (act === "off") { await tx.delete(peopleLinks).where(eq(peopleLinks.chatId, chatId)); return { ok: true as const }; }
    if (!(await countTry(tx, `renew:${profileId}`, now, LINKS_PER_DAY, "day"))) return no(429, "too_many_today");
    return { ok: true as const, ...await makeLink(tx, chatId, now) };
  });
}

/** One more try from here; false once there were too many. Counted before anything is looked up. */
export async function countTry(tx: Pick<Db, "insert">, source: string, now: Date, limit: number, per: "hour" | "day" = "hour"): Promise<boolean> {
  const span = per === "hour" ? 3_600_000 : 86_400_000, hour = new Date(Math.floor(now.getTime() / span) * span);
  const [row] = await tx.insert(peopleLinkTries).values({ source: hashOf(source), hour }).onConflictDoUpdate({ target: [peopleLinkTries.source, peopleLinkTries.hour], set: { tries: sql`${peopleLinkTries.tries} + 1` } }).returning({ tries: peopleLinkTries.tries });
  return row!.tries <= limit;
}
export const LINK_TRIES_PER_HOUR = 30;

export interface LinkView {
  topic: string | null;
  /** Who asks: their name, or their colour, as they chose. */
  by: { name: string | null; colour: ColourView };
  /** How the reader will be shown. Null with no account yet. */
  as: ColourView | null;
  /** WAKA is in it and reads it. Always true: it is here so that no page can leave it out. */
  wakaReads: true;
  /** Already in it: open this one. */
  chatId?: string;
}
/**
 * The group behind a link, or null: wrong, old, turned off, full, its maker gone, or
 * not for this person. All of them are one answer, and somebody already in the group
 * gets it too once they and its maker are apart: to them the maker looks as if they
 * left, and a maker who left has no link.
 *
 * WHAT CANNOT BE CLOSED: signed out, nobody is known, so the same link still opens.
 * Somebody who tries it both ways learns that it is closed to them and not to all.
 */
async function behindLink(db: Reader, token: string, profileId: string | null, now: Date): Promise<{ chat: Chat; maker: Everyone[number]; mine: Member | null; colours: Set<string> } | null> {
  if (!TOKEN.test(token)) return null;
  const [row] = await db.select({ chat: peopleChats }).from(peopleLinks).innerJoin(peopleChats, eq(peopleChats.id, peopleLinks.chatId)).where(and(eq(peopleLinks.tokenHash, hashOf(token)), sql`${peopleLinks.expiresAt} > ${now.toISOString()}::timestamptz`));
  if (!row || row.chat.kind !== "group" || row.chat.endedAt || !row.chat.makerId) return null;
  const everyone = await readEveryone(db, [row.chat.id]), here = everyone.filter((one) => one.leftAt === null), maker = here.find((one) => one.profileId === row.chat.makerId);
  if (!maker) return null;
  const mine = profileId ? here.find((one) => one.profileId === profileId) ?? null : null;
  if (!mine && here.length >= PEOPLE_GROUP_MAX) return null;
  if (profileId && one(await db.execute(sql`SELECT 1 WHERE people_apart(${profileId}::uuid, ${maker.profileId}::uuid)`))) return null;
  return { chat: row.chat, maker, mine, colours: new Set(everyone.map((one) => one.colour)) };
}
export async function openLink(db: Reader, token: string, profileId: string | null, locale: PeopleLocale, now: Date): Promise<LinkView | null> {
  const found = await behindLink(db, token, profileId, now);
  if (!found) return null;
  const { chat, maker, mine } = found;
  const was = profileId ? (await db.select({ colour: peopleChatMembers.colour }).from(peopleChatMembers).where(and(eq(peopleChatMembers.chatId, chat.id), eq(peopleChatMembers.profileId, profileId))))[0]?.colour : undefined;
  const as = profileId ? was ?? drawColour(found.colours, { chatId: chat.id, profileId }) : null;
  if (profileId && !as) return null;
  return { topic: chat.topic, by: { name: maker.showsName ? nameShown(maker.name) : null, colour: colourView(maker.colour, locale) }, as: as ? colourView(as, locale) : null, wakaReads: true, ...(mine ? { chatId: chat.id } : {}) };
}
export async function joinByLink(db: Db, profileId: string, input: { token: string; as: "name" | "colour"; nightFrom: number | null; answer?: string | null }, now: Date): Promise<{ ok: true; chatId: string; ask: string | null } | Refusal> {
  /* Words that are refused let nobody in: they are read before the door is. */
  if (input.answer) { const said = checkWords(input.answer, false); if (!said.ok) return said; }
  const seen = await behindLink(db, input.token, profileId, now);
  if (!seen) return no(404, "link_closed");
  const first = async (tx: Tx, chatId: string) => (await tx.select({ id: peopleAsks.id }).from(peopleAsks).where(and(eq(peopleAsks.chatId, chatId), eq(peopleAsks.kind, "first"))))[0]?.id ?? null;
  return inOne(db, async (tx) => {
    /* The two people first (a block between them holds the same), then the group. */
    await lockPeople(tx, profileId, seen.maker.profileId);
    await holdChat(tx, seen.chat.id);
    const found = await behindLink(tx, input.token, profileId, now);
    if (!found) return no(404, "link_closed");
    if (found.mine) return { ok: true as const, chatId: found.chat.id, ask: await first(tx, found.chat.id) };
    if (!(await comeIn(tx, found.chat, { profileId, showsName: input.as === "name", nightFrom: input.nightFrom }))) return no(404, "link_closed");
    await tell(tx, found.chat.id, [found.maker.profileId], "joined");
    return { ok: true as const, chatId: found.chat.id, ask: await first(tx, found.chat.id) };
  });
}

/* ── writing and reading ───────────────────────────────────────────────── */

export async function sendMessage(db: Db, profileId: string, chatId: string, input: { requestId: string; body: string }, options: TurnOptions = {}): Promise<{ ok: true; message: MessageView; help: boolean } | Refusal> {
  const body = plainWords(input.body, PEOPLE_MESSAGE_MAX, true);
  if (!body) return no(400, "message_invalid");
  return inOne(db, async (tx) => {
    await lockPeople(tx, profileId);
    const chat = await holdChat(tx, chatId), place = chat ? await myPlace(tx, profileId, chatId) : null;
    if (!chat || !place) return GONE;
    if (chat.endedAt) return no(409, "over");
    const [again] = await tx.select().from(peopleMessages).where(and(eq(peopleMessages.memberId, place.me.id), eq(peopleMessages.requestId, input.requestId)));
    /* Sent already: only what the writer is shown beside it is asked again. */
    if (again) return { ok: true as const, help: readWords(again.body).help, message: { id: again.id, by: again.memberId, body: again.body, at: iso(again.createdAt) } };
    const wrote = one<{ minute: number; day: number }>(await tx.execute(sql`SELECT count(*) FILTER (WHERE said.created_at > now() - interval '1 minute')::int AS minute, count(*)::int AS day
      FROM people_messages said JOIN people_chat_members m ON m.id = said.member_id WHERE m.profile_id = ${profileId}::uuid AND said.created_at > now() - interval '1 day'`))!;
    if (wrote.minute >= MESSAGES_PER_MINUTE || wrote.day >= MESSAGES_PER_DAY) return no(429, "slow_down");
    const said = checkWords(body, await wroteBack(tx, place.me));
    if (!said.ok) return said;
    const [message] = await tx.insert(peopleMessages).values({ chatId, memberId: place.me.id, requestId: input.requestId, body }).returning();
    /* What is mine is read. */
    await tx.update(peopleChatMembers).set({ readTo: message!.place, readAt: sql`clock_timestamp()` }).where(eq(peopleChatMembers.id, place.me.id));
    await wasRead(tx, chatId, profileId);
    const apart = await readApart(tx, profileId);
    await tell(tx, chatId, (await membersHere(tx, chatId)).filter((one) => one.profileId !== profileId && !one.muted && !apart.blocked.has(one.profileId) && !apart.by.has(one.profileId)).map((one) => one.profileId), "message");
    await takeTurn(tx, chatId, options);
    return { ok: true as const, help: said.help, message: { id: message!.id, by: message!.memberId, body: message!.body, at: iso(message!.createdAt) } };
  });
}

/**
 * What I wrote, off both pages. Nothing stands in its place: a mark that something was
 * there would ask what it was. Held a week, so that it is still there for a report.
 */
export async function takeBack(db: Db, profileId: string, chatId: string, messageId: string): Promise<{ ok: true } | Refusal> {
  return inOne(db, async (tx) => {
    const chat = await holdChat(tx, chatId), place = chat ? await myPlace(tx, profileId, chatId) : null;
    if (!chat || !place || chat.endedAt) return GONE;
    const taken = await tx.update(peopleMessages).set({ takenBackAt: sql`coalesce(${peopleMessages.takenBackAt}, now())` })
      .where(and(eq(peopleMessages.id, messageId), eq(peopleMessages.chatId, chatId), eq(peopleMessages.memberId, place.me.id))).returning({ id: peopleMessages.id });
    return taken.length ? { ok: true as const } : GONE;
  });
}

/** They looked: how far, kept for them alone. Nothing anybody else can see comes of it, now or later: when it is night for them is not taken from here, or a turn of WAKA's that waited for it would say they looked. */
export async function markRead(db: Db, profileId: string, chatId: string, upTo: string | null): Promise<{ ok: true } | Refusal> {
  return inOne(db, async (tx) => {
    const chat = await holdChat(tx, chatId), place = chat ? await myPlace(tx, profileId, chatId) : null;
    if (!chat || !place) return GONE;
    const [message] = upTo ? await tx.select({ place: peopleMessages.place }).from(peopleMessages).where(and(eq(peopleMessages.chatId, chatId), eq(peopleMessages.id, upTo))) : [];
    await tx.update(peopleChatMembers).set({ readAt: sql`clock_timestamp()`, ...(message ? { readTo: sql`greatest(${peopleChatMembers.readTo}, ${message.place})` } : {}) }).where(eq(peopleChatMembers.id, place.me.id));
    await wasRead(tx, chatId, profileId);
    return { ok: true as const };
  });
}

/** Muting (theirs alone to know), and in a group their own name. */
export async function changeMine(db: Db, profileId: string, chatId: string, change: { muted: boolean } | { showsName: boolean }): Promise<{ ok: true } | Refusal> {
  return inOne(db, async (tx) => {
    const chat = await holdChat(tx, chatId), place = chat ? await myPlace(tx, profileId, chatId) : null;
    if (!chat || !place || chat.endedAt) return GONE;
    /* Between two, a name is given by the ask both answer, never by one alone. */
    if ("showsName" in change && chat.kind === "two") return no(409, "both_choose");
    await tx.update(peopleChatMembers).set(change).where(eq(peopleChatMembers.id, place.me.id));
    if ("muted" in change && change.muted) await wasRead(tx, chatId, profileId);
    return { ok: true as const };
  });
}

/* ── going, blocking, reporting ────────────────────────────────────────── */

/** Out of a talk whose row is held. Two: it is over for both. A group goes on; one they made has no link any more. */
async function goFrom(tx: Tx, chat: Chat, me: Member): Promise<void> {
  if (chat.kind === "two") { if (!chat.endedAt) await tx.update(peopleChats).set({ endedAt: sql`now()` }).where(eq(peopleChats.id, chat.id)); }
  else {
    if (chat.makerId === me.profileId) { await tx.delete(peopleLinks).where(eq(peopleLinks.chatId, chat.id)); await tx.update(peopleChats).set({ makerId: null }).where(eq(peopleChats.id, chat.id)); }
    await tx.execute(sql`UPDATE people_pairs p SET parted_at = coalesce(p.parted_at, now()) FROM people_chat_members m WHERE m.chat_id = ${chat.id}::uuid AND p.kind = 'group'
      AND ((p.first_id = ${me.profileId}::uuid AND p.second_id = m.profile_id) OR (p.second_id = ${me.profileId}::uuid AND p.first_id = m.profile_id))`);
  }
  await tx.execute(sql`DELETE FROM people_tellings WHERE chat_id = ${chat.id}::uuid AND profile_id = ${me.profileId}::uuid`);
  await tx.update(peopleChatMembers).set({ leftAt: new Date(), showsName: false }).where(eq(peopleChatMembers.id, me.id));
}
/** Leaving; and taking a talk that is over off one's own list. */
export async function leaveChat(db: Db, profileId: string, chatId: string): Promise<{ ok: true } | Refusal> {
  return inOne(db, async (tx) => {
    const chat = await holdChat(tx, chatId), place = chat ? await myPlace(tx, profileId, chatId) : null;
    if (!chat || !place) return GONE;
    await goFrom(tx, chat, place.me);
    return { ok: true as const };
  });
}

/** From now on these two do not see each other: nothing of theirs stays open, and WAKA never brings them together. Their locks are held. */
async function setApart(tx: Tx, me: string, them: string): Promise<void> {
  await tx.insert(peopleBlocks).values({ blockerId: me, blockedId: them }).onConflictDoNothing();
  /* My side of anything found with them is a no, which nobody is told. Their card stays, and says nothing I write from now on. */
  await tx.execute(sql`UPDATE people_found_sides s SET answer = 'no', answered_at = now(), line_until = coalesce(s.line_until, (SELECT line_revision FROM people_finding WHERE profile_id = ${me}::uuid), 0)
    FROM people_found f WHERE f.id = s.found_id AND s.profile_id = ${me}::uuid AND f.opened_at IS NULL
    AND EXISTS (SELECT 1 FROM people_found_sides o WHERE o.found_id = f.id AND o.profile_id = ${them}::uuid)`);
  const shared = all<{ id: string }>(await tx.execute(sql`SELECT c.id FROM people_chats c JOIN people_chat_members a ON a.chat_id = c.id AND a.profile_id = ${me}::uuid AND a.left_at IS NULL
    JOIN people_chat_members b ON b.chat_id = c.id AND b.profile_id = ${them}::uuid WHERE c.kind = 'two' ORDER BY c.id`));
  for (const { id } of shared) { const chat = await holdChat(tx, id), place = chat ? await myPlace(tx, me, id) : null; if (chat && place) await goFrom(tx, chat, place.me); }
}

const REPORT_MESSAGES = 100;
/**
 * Block, or report (which blocks at once). `person` is an id from this talk; in a
 * talk of two there is one other, whatever id was shown. The other is told neither.
 * An id nobody has here any more (they erased their account) is answered as somebody
 * who left is, and a talk of two that is over goes off my list the same way.
 *
 * WHEN THE TALK IS OVER, OR I WENT MYSELF, both still work for a week: what was said
 * before that is what there is to report. A report keeps a copy of what was said by
 * the two of them (never by anybody else in a group), what they said to a page I had
 * already closed to them included. One report too many today is refused, and the
 * block holds all the same.
 */
export async function turnAway(db: Db, profileId: string, chatId: string, person: string, report: { reason: PeopleReportReason; words: string | null; /** What it is about, if they chose one: the copy is then taken around it. */ message?: string | null } | null): Promise<{ ok: true } | Refusal> {
  const held = new Date(Date.now() - HELD_DAYS * 86_400_000);
  const read = async (from: Reader) => {
    const [chat] = await from.select().from(peopleChats).where(eq(peopleChats.id, chatId)), seats = chat ? await from.select().from(peopleChatMembers).where(eq(peopleChatMembers.chatId, chatId)) : [];
    const mine = seats.find((seat) => seat.profileId === profileId);
    if (!chat || !mine || person === mine.id || (mine.leftAt && mine.leftAt < held)) return null;
    const them = seats.find((seat) => seat.id !== mine.id && (chat.kind === "two" || seat.id === person)) ?? null;
    return { chat, mine, them };
  };
  const seen = await read(db);
  if (!seen) return GONE;
  return inOne(db, async (tx) => {
    await lockPeople(tx, profileId, seen.them?.profileId ?? null);
    await holdChat(tx, chatId);
    const now = await read(tx);
    if (!now) return GONE;
    const { chat, mine, them } = now;
    const refused = report ? await keepReport(tx, profileId, them?.profileId ?? null, chatId, report, them && !(chat.endedAt && chat.endedAt < held) ? await copyOf(tx, chat, mine, them, report.message ?? null) : {}) : null;
    if (them) await setApart(tx, profileId, them.profileId);
    else if (chat.kind === "two" && !mine.leftAt) await goFrom(tx, chat, mine);
    return refused ?? { ok: true as const };
  });
}
async function copyOf(tx: Tx, chat: Chat, mine: Member, them: Member, about: string | null): Promise<PeopleReportCopy> {
  const by = (id: string) => (id === them.id ? "reported" as const : "reporter" as const), both = [mine.id, them.id];
  /* The last hundred, or a hundred that hold the one they chose, with some of what came after it. */
  const until = about ? one<{ place: string }>(await tx.execute(sql`SELECT max(place)::text AS place FROM (SELECT place FROM people_messages WHERE chat_id = ${chat.id}::uuid AND member_id = ANY(${uuids(both)})
    AND place >= (SELECT place FROM people_messages WHERE id = ${about}::uuid AND chat_id = ${chat.id}::uuid) ORDER BY place LIMIT ${REPORT_MESSAGES / 2}) after`))?.place ?? null : null;
  const said = await tx.select({ memberId: peopleMessages.memberId, body: peopleMessages.body, at: peopleMessages.createdAt }).from(peopleMessages)
    .where(and(eq(peopleMessages.chatId, chat.id), inArray(peopleMessages.memberId, both), sql`${peopleMessages.place} > ${mine.joinedAfter}`, ...(until ? [sql`${peopleMessages.place} <= ${until}::bigint`] : []), ...(mine.leftAt ? [sql`${peopleMessages.createdAt} <= ${mine.leftAt.toISOString()}::timestamptz`] : []))).orderBy(desc(peopleMessages.place)).limit(REPORT_MESSAGES);
  const given = await tx.select({ memberId: peopleAnswers.memberId, value: peopleAnswers.value }).from(peopleAnswers).innerJoin(peopleAsks, eq(peopleAsks.id, peopleAnswers.askId))
    .where(and(eq(peopleAnswers.chatId, chat.id), inArray(peopleAnswers.memberId, both), inArray(peopleAsks.kind, ["first", "small"]), sql`EXISTS (SELECT 1 FROM people_answers mine WHERE mine.ask_id = ${peopleAnswers.askId} AND mine.member_id = ${mine.id}::uuid)`));
  return { ...(chat.makerId === them.profileId && chat.topic ? { topic: chat.topic } : {}), said: said.reverse().map((row) => ({ by: by(row.memberId), body: row.body, at: iso(row.at) })),
    answers: given.flatMap((row) => (row.value.text ? [{ by: by(row.memberId), body: row.value.text }] : [])) };
}
async function keepReport(tx: Tx, me: string, them: string | null, chatId: string | null, report: { reason: PeopleReportReason; words: string | null }, copy: PeopleReportCopy): Promise<Refusal | null> {
  if (one<{ n: number }>(await tx.execute(sql`SELECT count(*)::int AS n FROM people_reports WHERE reporter_id = ${me}::uuid AND created_at > now() - interval '1 day'`))!.n >= REPORTS_PER_DAY) return no(429, "too_many_today");
  const words = report.words === null ? null : plainWords(report.words, 500, true);
  await tx.insert(peopleReports).values({ reporterId: me, reportedId: them, chatId, reason: report.reason, words, copy });
  return null;
}
/** The same for somebody WAKA found and there is no talk with yet: what can be reported is their line. */
export async function turnAwayFound(tx: Tx, me: string, them: string, line: string | null, report: { reason: PeopleReportReason; words: string | null }): Promise<Refusal | null> {
  const refused = await keepReport(tx, me, them, null, report, line ? { line } : {});
  await setApart(tx, me, them);
  return refused;
}
/** An address proven by somebody else than who made the account (`account-reproof.ts`): nothing said yes to stands, and every talk is left. */
export async function leaveEverything(tx: Tx, profileIds: readonly string[]): Promise<void> {
  if (!profileIds.length) return;
  await lockPeople(tx, ...profileIds);
  await tx.delete(peopleFinding).where(inArray(peopleFinding.profileId, [...profileIds]));
  await tx.update(peopleFoundSides).set({ answer: "no", answeredAt: sql`now()`, lineUntil: -1 }).where(and(inArray(peopleFoundSides.profileId, [...profileIds]), sql`EXISTS (SELECT 1 FROM people_found f WHERE f.id = ${peopleFoundSides.foundId} AND f.opened_at IS NULL)`));
  const seats = await tx.select().from(peopleChatMembers).where(and(inArray(peopleChatMembers.profileId, [...profileIds]), isNull(peopleChatMembers.leftAt))).orderBy(asc(peopleChatMembers.chatId));
  for (const seat of seats) { const chat = await holdChat(tx, seat.chatId); if (chat) await goFrom(tx, chat, seat); }
}

/** A group ended by whoever read a report about it: over for everybody in it, its words gone from every page (held a week as any ended talk's), its link closed, and nobody in it brought together again. A talk of two ended when it was reported. */
export async function endGroup(tx: Tx, chatId: string): Promise<boolean> {
  const chat = await holdChat(tx, chatId);
  if (!chat || chat.kind !== "group" || chat.endedAt) return false;
  await tx.execute(sql`UPDATE people_pairs p SET parted_at = coalesce(p.parted_at, now()) WHERE p.kind = 'group' AND EXISTS (SELECT 1 FROM people_chat_members m WHERE m.chat_id = ${chatId}::uuid AND m.profile_id = p.first_id)
    AND EXISTS (SELECT 1 FROM people_chat_members m WHERE m.chat_id = ${chatId}::uuid AND m.profile_id = p.second_id)`);
  await tx.update(peopleChats).set({ endedAt: sql`now()` }).where(eq(peopleChats.id, chatId));
  return true;
}
