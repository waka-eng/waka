/**
 * ═══ WAKA FINDS SOMEBODY ═══ (docs/goals/people-you-share-it-with.md)
 *
 * TURNED ON BY THE PERSON, with the one line others may see (`people-lines.ts`).
 * Only people who turned it on are read, and only as numbers: the vectors of the
 * patterns their live top of mind stands on. No model is asked about a person.
 *
 * WHAT IS OLD AND WHAT IS NEW. Closeness, the floor, the themes and who may have
 * one named, the check against everything somebody wrote, the space and its
 * readiness, and the person locks are the introductions' own (`introductions.ts`,
 * `introduction-meaning.ts`), used and not copied. The rows are new: an
 * introduction is a light, two hellos and an approved sentence of WAKA's between
 * exactly two, and its database rules hold it to that; here a person reads the
 * other's own line and presses once, and up to five can be asked together.
 *
 * WHAT THE OTHERS LEARN: nothing until enough said yes. A no, silence, a yes
 * waiting and a block leave the others' page byte for byte as
 * it was, and it goes on the same day whatever happened (`closes_at`). Erasing an
 * account takes the person's words with it, so their LINE goes from the page; that
 * is also exactly what a person who takes their line away looks like, and one with
 * no line leaves no difference at all.
 *
 * ONCE A PAIR. Two brought up to each other as two never are again, whatever came
 * of it. After a no to a group, or leaving one, those two are not either.
 *
 * ONE AT A TIME, ONE A DAY, TWO A WEEK, so finding cannot be turned on to read
 * people's lines (decided 2026-12-29).
 */
import { and, asc, eq, inArray, sql } from "drizzle-orm";

import { peopleFinding, peopleFound, peopleFoundSides, peoplePairs, PEOPLE_LINE_MAX, topOfMindEntries, topOfMinds, type PeopleKind, type PeopleReportReason } from "../db/index.js";
import { EMBEDDING_2_SPACE } from "./embedding-2-space.js";
import { unshownLiveLines } from "./unshown-lines.js";
import { checkThemeLine, namePartsOf, themeTouchesName, type MaterialIndex } from "./introduction-leak-check.js";
import { closeness, MATCH_FLOOR, MIN_SIGNALS, preparePerson, prepareThemes, themeHolderCounts, type PreparedPerson, type Vector } from "./introduction-meaning.js";
import { INTRODUCTION_THEMES, introductionsK, writeIntroductionLine } from "./introduction-themes.js";
import { everIntroduced, lockPeople, meaningReady, POOL_LIMIT, readMaterialIndex, readNames, readThemeVectors, VECTORS_PER_PERSON, type ThemeEmbedder } from "./introductions.js";
import { comeIn, openChat, turnAwayFound } from "./people-chats.js";
import { all, DEALT_DAYS, drawColour, GONE, HELD_DAYS, holdChat, inOne, no, one, peopleAvailable, REPORT_DAYS, uuids, WINDOW_DAYS, type Db, type Reader, type Refusal, type Tx } from "./people-base.js";
import { checkWords, nameShown } from "./people-held.js";
import { standingLines } from "./people-lines.js";
import { clearOfTender } from "./tender.js";
import { tell } from "./people-tellings.js";
import { colourView, plainWords, topicView, type ColourView, type PeopleLocale } from "./people-words.js";
import { signalRefused } from "./signal-refusal.js";

export const FOUND_PER_DAY = 1, FOUND_PER_WEEK = 2;
/** A group opens when this many said yes, and WAKA asks at most this many. */
export const GROUP_OPENS_AT = 3, GROUP_ASKED = 5;
const DAYS = (n: number) => sql.raw(`interval '${n} days'`);

/* ── turning it on, and the line ───────────────────────────────────────── */

export interface FindingView {
  on: boolean;
  /** Exactly what others may see. Null: nothing is shown. */
  line: string | null;
  /** Send this back when changing it: two phones cannot write over each other. */
  revision: number;
  /** The line went, because the thought it came from did. */
  lineGone: boolean;
  /** The thought it came from is not what is on their mind now: "보이는 줄도 바꿀까요?" */
  thoughtChanged: boolean;
}
export interface FindingState { finding: FindingView; /** Never asked yet, and somebody could be found: say it once. */ offer: boolean; /** What is on their mind now, to begin a line from. */ thoughts: Array<{ id: string; line: string }>;
  /** What stands beside the line for somebody else: a colour that changes from talk to talk, and for people in their program the name. */
  seenAs: { colours: ColourView[]; name: string | null } }
/** A few of the colours a talk may give, far apart on the wheel. */
const SEEN_AS = ["lilac", "apricot", "sky", "mint", "rose", "lemon"] as const;
/** Never asked yet, allowed here, and there is something to go by. */
export async function finderOffer(db: Db, profileId: string): Promise<boolean> {
  const [said] = [...await db.execute(sql`SELECT 1 FROM people_finding WHERE profile_id = ${profileId}::uuid UNION ALL SELECT 1 FROM people_stopped WHERE profile_id = ${profileId}::uuid LIMIT 1`)];
  return !said && await meaningReady(db, profileId);
}


/** `shown`: whether home says it. One it does not is held out to nobody, and still is what a line of theirs was begun from. */
async function liveThoughts(db: Db, profileId: string): Promise<Array<{ id: string; line: string; shown: boolean }>> {
  const unshown = await unshownLiveLines(db, profileId), hidden = new Set(unshown.filter((row) => row.hidden).map((row) => row.id)), behind = new Set(unshown.map((row) => row.id));
  const rows = await db.select({ id: topOfMindEntries.id, line: topOfMindEntries.body, pinned: topOfMindEntries.pinnedAt }).from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, "live"), sql`${topOfMindEntries.dismissedAt} IS NULL`)).orderBy(sql`${topOfMindEntries.pinnedAt} IS NULL`, asc(topOfMindEntries.sortOrder), asc(topOfMindEntries.id));
  return rows.filter((row) => !hidden.has(row.id)).map(({ id, line }) => ({ id, line, shown: !behind.has(id) }));
}
/** Of these, the ones WAKA may hold out as a line for others: every save under it judged, and none a tender one. They may type what they like. */
async function offeredThoughts(db: Db, profileId: string, thoughts: Array<{ id: string; line: string }>): Promise<Array<{ id: string; line: string }>> {
  if (!thoughts.length) return [];
  const clear = new Set(all<{ id: string }>(await db.execute(sql`SELECT e.id FROM top_of_mind_entries e WHERE e.id = ANY(${uuids(thoughts.map((one) => one.id))})
    AND NOT EXISTS (SELECT 1 FROM inspirations i WHERE i.profile_id = ${profileId}::uuid AND NOT ${clearOfTender("i")} AND CASE WHEN jsonb_typeof(e.ground_save_ids) = 'array' AND jsonb_array_length(e.ground_save_ids) > 0
      THEN e.ground_save_ids ? i.id::text ELSE EXISTS (SELECT 1 FROM top_of_mind_entry_signals c JOIN signal_evidence ev ON ev.signal_id = c.signal_id WHERE c.entry_id = e.id AND ev.inspiration_id = i.id) END)`)).map((row) => row.id));
  return thoughts.filter((one) => clear.has(one.id));
}
/** The name a one-to-one match in their program may read, which is the one on their profile; null for somebody in none. */
const nameInProgram = async (db: Db, profileId: string): Promise<string | null> =>
  all<{ name: string }>(await db.execute(sql`SELECT p.name FROM profiles p WHERE p.id = ${profileId}::uuid AND EXISTS (SELECT 1 FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort' WHERE gm.profile_id = p.id)`))[0]?.name ?? null;
export async function readFinding(db: Db, profileId: string, locale: PeopleLocale): Promise<FindingState> {
  const [row] = await db.select().from(peopleFinding).where(eq(peopleFinding.profileId, profileId));
  const thoughts = await liveThoughts(db, profileId);
  const standing = row?.line ? (await standingLines(db, [profileId])).get(profileId) ?? null : null;
  const from = row?.entryId ? (await db.select({ body: topOfMindEntries.body }).from(topOfMindEntries).where(eq(topOfMindEntries.id, row.entryId)))[0]?.body : undefined;
  return { finding: { on: row?.enabled ?? false, line: standing, revision: row?.lineRevision ?? 0, lineGone: Boolean(row && row.lineRevision > 0 && !standing && (row.line || row.lineFell)),
    thoughtChanged: Boolean(standing && from !== undefined && thoughts.length && !thoughts.some((thought) => thought.line === from)) },
  offer: !row && await meaningReady(db, profileId), thoughts: (await offeredThoughts(db, profileId, thoughts.filter((row) => row.shown))).map(({ id, line }) => ({ id, line })).slice(0, 5),
  seenAs: { colours: SEEN_AS.map((key) => colourView(key, locale)), name: await nameInProgram(db, profileId) } };
}
export interface FindingChange { on: boolean; /** Absent: leave the line as it is. */ line?: string | null; /** The thought it was begun from. */ from?: string | null; revision: number; nightFrom: number | null }
/** The thought under the line is one they refused, or its inspirations are gone. */
class ThoughtFell extends Error {}
export async function setFinding(db: Db, profileId: string, change: FindingChange): Promise<{ ok: true; look: boolean; help: boolean } | Refusal> {
  const line = change.line === undefined || change.line === null ? change.line : plainWords(change.line, PEOPLE_LINE_MAX);
  if (change.line && !line) return no(400, "line_invalid");
  /* Read by people who have never written to them. */
  const said = line ? checkWords(line, false) : { ok: true as const, help: false };
  if (!said.ok) return said;
  let entryId: string | null = null;
  if (line) {
    /* A line that says a thought of theirs is that thought's, whether or not the page said so. */
    const [entry] = await db.select({ id: topOfMindEntries.id }).from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
      .where(and(eq(topOfMinds.profileId, profileId), change.from ? eq(topOfMindEntries.id, change.from) : and(eq(topOfMinds.status, "live"), eq(topOfMindEntries.body, line)))).limit(1);
    if (change.from && !entry) return no(400, "thought_not_found");
    entryId = entry?.id ?? null;
  }
  return inOne(db, async (tx) => {
    await lockPeople(tx, profileId);
    const [row] = await tx.select().from(peopleFinding).where(eq(peopleFinding.profileId, profileId)).for("update");
    if ((row?.lineRevision ?? 0) !== change.revision) return no(409, "line_changed_elsewhere");
    const next = { enabled: change.on, updatedAt: sql`now()`, ...(line === undefined ? {} : { line, entryId, lineFell: false, lineRevision: change.revision + 1 }), ...(change.nightFrom === null ? {} : { nightFrom: change.nightFrom }) };
    await tx.insert(peopleFinding).values({ profileId, enabled: change.on, line: line ?? null, entryId, lineRevision: line === undefined ? 0 : change.revision + 1, nightFrom: change.nightFrom }).onConflictDoUpdate({ target: peopleFinding.profileId, set: next });
    if (line && !(await standingLines(tx, [profileId])).has(profileId)) throw new ThoughtFell();
    /* Turned off: whatever was open is a no, which nobody is told, and their line goes from it. What the other sees then is what a line taken away looks like; the number below nought says which line stood there, so that turning off is no way round a report. Talks they are in go on. Turning on again also discards any stale pending rows from before the earlier opt-out. */
    if (!change.on || row?.enabled === false) await tx.execute(sql`UPDATE people_found_sides s SET answer = 'no', answered_at = CASE WHEN s.answer = 'no' THEN s.answered_at ELSE now() END, line_until = CASE WHEN s.line_until < 0 THEN s.line_until ELSE -1 - coalesce(s.line_until, ${change.revision}) END
      FROM people_found f WHERE f.id = s.found_id AND s.profile_id = ${profileId}::uuid
        AND (f.opened_at IS NULL OR (f.kind = 'group' AND NOT EXISTS (
          SELECT 1 FROM people_chat_members m WHERE m.chat_id = f.chat_id AND m.profile_id = s.profile_id)))`);
    return { ok: true as const, help: said.help, look: change.on && !row?.enabled };
  }).catch((error: unknown) => { if (error instanceof ThoughtFell) return no(400, "thought_not_found"); throw error; });
}

/* ── what was found ────────────────────────────────────────────────────── */

export interface FoundView {
  id: string; kind: PeopleKind;
  /** 'waiting': I said yes. The same for as long as it lasts, whatever the others did. */
  state: "asked" | "waiting";
  /** How I look to whoever is asked beside me: my colour in that talk. My line is in `finding`. */
  me: ColourView;
  /** Two: their colour here, their name where we share a program, and their line or nothing. */
  person: { colour: ColourView; name: string | null; line: string | null } | null;
  /** Group: what it is about (WAKA's words, or nothing), and how many were asked beside me. */
  topic: string | null; others: number;
}
type Side = typeof peopleFoundSides.$inferSelect;
type Found = typeof peopleFound.$inferSelect;

export async function readFound(db: Reader, profileId: string, locale: PeopleLocale): Promise<FoundView[]> {
  const rows = await db.select({ side: peopleFoundSides, found: peopleFound }).from(peopleFoundSides).innerJoin(peopleFound, eq(peopleFound.id, peopleFoundSides.foundId))
    .where(and(eq(peopleFoundSides.profileId, profileId), sql`${peopleFoundSides.answer} IS DISTINCT FROM 'no' AND ${peopleFound.closesAt} > now()
      AND EXISTS (SELECT 1 FROM people_finding f WHERE f.profile_id = ${peopleFoundSides.profileId} AND f.enabled)`)).orderBy(asc(peopleFound.createdAt), asc(peopleFoundSides.id));
  const views: FoundView[] = [];
  for (const { side, found } of rows) {
    /* I am in it now: it is a talk, and stands in that list. */
    if (found.openedAt && side.answer === "yes" && await inChat(db, found, profileId)) continue;
    views.push(await foundView(db, side, found, locale));
  }
  return views;
}
/** Who stands at the door of home: a talk that opened and was never looked at (`chat`), or the oldest one not answered. Only a colour, and never one already answered: a yes is said once and then waits in silence. */
export async function atDoor(db: Db, profileId: string, locale: PeopleLocale): Promise<{ id: string; kind: PeopleKind; colour: ColourView | null; topic: string | null; chat?: string } | null> {
  if (one(await db.execute(sql`SELECT 1 FROM people_stopped WHERE profile_id = ${profileId}::uuid`))) return null;
  const opened = one<{ id: string; kind: PeopleKind; facing: string | null; topicKey: string | null }>(await db.execute(sql`SELECT c.id, c.kind, m.facing, c.topic_key AS "topicKey" FROM people_chat_members m JOIN people_chats c ON c.id = m.chat_id
    WHERE m.profile_id = ${profileId}::uuid AND m.left_at IS NULL AND m.read_at IS NULL AND c.ended_at IS NULL AND c.maker_id IS NULL AND c.topic IS NULL ORDER BY m.joined_at, c.id LIMIT 1`));
  if (opened) return { id: opened.id, kind: opened.kind, colour: opened.kind === "two" && opened.facing ? colourView(opened.facing, locale) : null, topic: topicView(null, opened.topicKey, locale), chat: opened.id };
  const found = (await readFound(db, profileId, locale)).find((view) => view.state === "asked");
  return found ? { id: found.id, kind: found.kind, colour: found.person?.colour ?? null, topic: found.topic } : null;
}
const inChat = async (db: Reader, found: Found, profileId: string) => found.kind === "two" || Boolean(found.chatId === null || one(await db.execute(sql`SELECT 1 FROM people_chat_members WHERE chat_id = ${found.chatId}::uuid AND profile_id = ${profileId}::uuid`)));
async function foundView(db: Reader, side: Side, found: Found, locale: PeopleLocale): Promise<FoundView> {
  const view: FoundView = { id: side.id, kind: found.kind, state: side.answer === "yes" ? "waiting" : "asked", me: colourView(side.colour, locale), person: null, topic: topicView(null, found.topicKey, locale), others: found.asked - 1 };
  if (found.kind === "two") {
    /* Their line as it is now, unless they turned away from this one: then only the writing that was there at that moment, for as long as it stands. */
    const other = one<{ id: string; name: string; mayRead: boolean }>(await db.execute(sql`SELECT p.id, p.name, (s.line_until IS NULL OR s.line_until = (SELECT f.line_revision FROM people_finding f WHERE f.profile_id = p.id)) AS "mayRead"
      FROM people_found_sides s JOIN profiles p ON p.id = s.profile_id WHERE s.found_id = ${found.id}::uuid AND s.id <> ${side.id}::uuid`));
    const line = other?.mayRead ? (await standingLines(db, [other.id])).get(other.id) ?? null : null;
    /* A name stands beside a line, and only while both are in the program: with the line gone, an account erased and a line taken away are one page. */
    const named = other && line && await stillShare(db, found.programId, [side.profileId, other.id]) ? nameShown(other.name) : null;
    view.person = { colour: colourView(side.facing!, locale), name: named, line };
  }
  return view;
}

/** Whether all of these are in that program now. */
async function stillShare(db: Reader, programId: string | null, profileIds: readonly string[]): Promise<boolean> {
  return programId !== null && one<{ n: number }>(await db.execute(sql`SELECT count(*)::int AS n FROM group_members gm JOIN groups g ON g.id = gm.group_id AND g.kind = 'cohort' WHERE gm.group_id = ${programId}::uuid AND gm.profile_id = ANY(${uuids(profileIds)})`))!.n === profileIds.length;
}

/** Everybody a found row is between, then their locks, then the row itself, read again under them. */
async function holdFound(tx: Tx, profileId: string, handle: string): Promise<{ found: Found; mine: Side; sides: Side[] } | null> {
  const [seen] = await tx.select({ foundId: peopleFoundSides.foundId }).from(peopleFoundSides).where(and(eq(peopleFoundSides.id, handle), eq(peopleFoundSides.profileId, profileId)));
  if (!seen) return null;
  await lockPeople(tx, ...(await tx.select({ id: peopleFoundSides.profileId }).from(peopleFoundSides).where(eq(peopleFoundSides.foundId, seen.foundId))).map((row) => row.id));
  const [found] = await tx.select().from(peopleFound).where(eq(peopleFound.id, seen.foundId)).for("update");
  const sides = await tx.select().from(peopleFoundSides).where(eq(peopleFoundSides.foundId, seen.foundId)).orderBy(asc(peopleFoundSides.id));
  const mine = sides.find((side) => side.id === handle);
  return found && mine ? { found, mine, sides } : null;
}
const isOpen = async (tx: Tx, found: Found) => Boolean(one(await tx.execute(sql`SELECT 1 FROM people_found WHERE id = ${found.id}::uuid AND closes_at > now()`)));

/** Yes, or not now. What comes back is one's own side; a talk only when enough said yes. */
export async function answerFound(db: Db, profileId: string, handle: string, answer: "yes" | "no", locale: PeopleLocale, now = new Date()): Promise<{ ok: true; found: FoundView | null; chatId: string | null } | Refusal> {
  return inOne(db, async (tx) => {
    const held = await holdFound(tx, profileId, handle);
    if (!held || !(await isOpen(tx, held.found))) return GONE;
    const { found, mine, sides } = held;
    if (mine.answer === "no") return answer === "no" ? { ok: true as const, found: null, chatId: null } : GONE;
    if (mine.answer === "yes" && found.openedAt && await inChat(tx, found, profileId)) return answer === "yes" && found.chatId ? { ok: true as const, found: null, chatId: found.chatId } : GONE;
    // A room may have opened before this person answered. Their current
    // matching preference still governs new admission, including old rows
    // left pending by the previous opt-out behavior. Existing chats continue.
    if (answer === "yes" && !(await tx.select({ enabled: peopleFinding.enabled }).from(peopleFinding).where(eq(peopleFinding.profileId, profileId)))[0]?.enabled) return GONE;
    await tx.update(peopleFoundSides).set({ answer, answeredAt: sql`now()` }).where(eq(peopleFoundSides.id, mine.id));
    if (answer === "no") {
      if (found.kind === "group") await partGroup(tx, profileId, sides.map((side) => side.profileId));
      return { ok: true as const, found: null, chatId: null };
    }
    mine.answer = "yes";
    const chatId = await openIfEnough(tx, found, mine, sides, now);
    return { ok: true as const, found: chatId ? null : await foundView(tx, mine, found, locale), chatId };
  });
}
const partGroup = (tx: Tx, me: string, others: readonly string[]) => tx.execute(sql`UPDATE people_pairs SET parted_at = coalesce(parted_at, now()) WHERE kind = 'group'
  AND ((first_id = ${me}::uuid AND second_id = ANY(${uuids(others)})) OR (second_id = ${me}::uuid AND first_id = ANY(${uuids(others)})))`);

async function openIfEnough(tx: Tx, found: Found, mine: Side, sides: readonly Side[], now: Date): Promise<string | null> {
  if (found.openedAt) {
    /* A group that opened already: come in, unless somebody in it and this one are apart. Then it is only still waiting. */
    const chat = found.chatId ? await holdChat(tx, found.chatId) : null;
    if (!chat || chat.endedAt || one(await tx.execute(sql`SELECT 1 FROM people_chat_members m WHERE m.chat_id = ${chat.id}::uuid AND m.left_at IS NULL AND people_apart(m.profile_id, ${mine.profileId}::uuid) LIMIT 1`))) return null;
    const night = (await tx.select({ nightFrom: peopleFinding.nightFrom }).from(peopleFinding).where(eq(peopleFinding.profileId, mine.profileId)))[0]?.nightFrom ?? null;
    return await comeIn(tx, chat, { profileId: mine.profileId, showsName: false, nightFrom: night }) ? chat.id : null;
  }
  const said = sides.filter((side) => side.answer === "yes");
  if (said.length < (found.kind === "two" ? 2 : GROUP_OPENS_AT)) return null;
  const nights = new Map((await tx.select().from(peopleFinding).where(inArray(peopleFinding.profileId, said.map((side) => side.profileId)))).map((row) => [row.profileId, row]));
  if (said.some((side) => !nights.get(side.profileId)?.enabled)) return null;
  if (one(await tx.execute(sql`SELECT 1 FROM unnest(${uuids(said.map((side) => side.profileId))}) a(id), unnest(${uuids(said.map((side) => side.profileId))}) b(id) WHERE a.id < b.id AND people_apart(a.id, b.id) LIMIT 1`))) return null;
  const chatId = await openChat(tx, { kind: found.kind, topicKey: found.topicKey, programId: await stillShare(tx, found.programId, said.map((side) => side.profileId)) ? found.programId : null, now, comes: said.map((side) => ({ profileId: side.profileId, colour: side.colour, facing: side.facing, nightFrom: nights.get(side.profileId)!.nightFrom })) });
  await tx.update(peopleFound).set({ chatId, openedAt: sql`now()` }).where(eq(peopleFound.id, found.id));
  await tell(tx, chatId, said.filter((side) => side.id !== mine.id).map((side) => side.profileId), "both");
  return chatId;
}

/** Their line should not be there: report it. They are apart from then on, and are not told. If a talk between the two opened in that moment the report holds all the same, and the talk is over. */
export async function reportFound(db: Db, profileId: string, handle: string, report: { reason: PeopleReportReason; words: string | null }): Promise<{ ok: true } | Refusal> {
  return inOne(db, async (tx) => {
    const held = await holdFound(tx, profileId, handle), other = held?.sides.find((side) => side.id !== held.mine.id);
    if (!held || held.found.kind !== "two" || held.mine.answer === "no") return GONE;
    if (!other) { await tx.update(peopleFoundSides).set({ answer: "no", answeredAt: sql`now()` }).where(eq(peopleFoundSides.id, handle)); return { ok: true as const }; }
    /* Only the line that stood on this page: never one written since they turned off, or turned away. */
    const until = other.lineUntil, now = (await tx.select({ revision: peopleFinding.lineRevision }).from(peopleFinding).where(eq(peopleFinding.profileId, other.profileId)))[0]?.revision;
    const stood = until === null || (until < 0 ? -1 - until : until) === now;
    return await turnAwayFound(tx, profileId, other.profileId, stood ? (await standingLines(tx, [other.profileId])).get(other.profileId) ?? null : null, report) ?? { ok: true as const };
  });
}

/* ── looking ───────────────────────────────────────────────────────────── */

export type LookResult = "off" | "not_on" | "not_ready" | "busy" | "none" | "two" | "group";
export interface LookOptions { available?: boolean; k?: number; themeEmbedder?: ThemeEmbedder | null; beforeCommit?: (tx: Tx) => Promise<void> }

/** Somebody has one of this kind open, or was shown as many as there may be lately. */
const FREE = (who: ReturnType<typeof sql>, kind: PeopleKind) => sql`(NOT EXISTS (SELECT 1 FROM people_found_sides s JOIN people_found w ON w.id = s.found_id
    WHERE s.profile_id = ${who} AND w.kind = ${kind} AND s.answer IS DISTINCT FROM 'no' AND w.opened_at IS NULL AND w.closes_at > now())
  AND (SELECT count(*) FROM people_found_sides s WHERE s.profile_id = ${who} AND s.created_at > now() - ${DAYS(1)}) < ${FOUND_PER_DAY}
  AND (SELECT count(*) FROM people_found_sides s WHERE s.profile_id = ${who} AND s.created_at > now() - ${DAYS(7)}) < ${FOUND_PER_WEEK})`;
interface PoolRow { id: string; accountId: string; two: boolean; group: boolean }

export async function lookForPeople(db: Db, profileId: string, options: LookOptions = {}): Promise<LookResult> {
  if (!(options.available ?? peopleAvailable())) return "off";
  const pool = all<PoolRow>(await db.execute(sql`SELECT p.id, p.account_id AS "accountId", ${FREE(sql`p.id`, "two")} AS two, ${FREE(sql`p.id`, "group")} AS "group"
    FROM profiles p JOIN people_finding f ON f.profile_id = p.id AND f.enabled WHERE p.type = 'human' AND p.account_id IS NOT NULL AND introduction_enrolled(p.id)
    ORDER BY (p.id = ${profileId}::uuid) DESC, f.updated_at DESC, p.id LIMIT ${POOL_LIMIT}`));
  const me = pool.find((row) => row.id === profileId);
  if (!me) return "not_on";
  if (!me.two && !me.group) return "busy";
  const vectors = await readTopOfMindVectors(db, pool.map((row) => row.id));
  const themes = prepareThemes(await readThemeVectors(db, options.themeEmbedder ?? null, () => {}));
  const people = pool.map((row) => preparePerson(row.id, vectors.get(row.id) ?? [], themes)).filter((person) => person.count >= MIN_SIGNALS);
  const mine = people.find((person) => person.profileId === profileId);
  if (!mine) return "not_ready";
  const byId = new Map(pool.map((row) => [row.id, row])), introduced = await everIntroduced(db, profileId);
  const near = people.filter((person) => person.profileId !== profileId && byId.get(person.profileId)!.accountId !== me.accountId && !introduced.has(person.profileId))
    .map((person) => ({ person, near: closeness(mine, person) })).filter((one) => one.near >= MATCH_FLOOR)
    .sort((a, b) => b.near - a.near || (a.person.profileId < b.person.profileId ? -1 : 1)).map((one) => one.person).slice(0, 200);
  const done = async (result: LookResult) => { await db.transaction(async (tx) => { await tx.update(peopleFinding).set({ lastPassAt: sql`now()` }).where(eq(peopleFinding.profileId, profileId)); await options.beforeCommit?.(tx); }); return result; };
  if (me.two) for (const other of near.filter((person) => byId.get(person.profileId)!.two).slice(0, 20)) {
    if (await bringUp(db, "two", [mine, other], null, options)) return "two";
  }
  if (me.group) {
    /* The nearest first, each near to all who are in it already. */
    const together: PreparedPerson[] = [mine], met = await metBefore(db, [profileId, ...near.map((person) => person.profileId)]);
    for (const other of near) {
      if (together.length >= GROUP_ASKED) break;
      if (byId.get(other.profileId)!.group && together.every((one) => byId.get(one.profileId)!.accountId !== byId.get(other.profileId)!.accountId && closeness(one, other) >= MATCH_FLOOR && !met.has(pairKey(one.profileId, other.profileId)))) together.push(other);
    }
    if (together.length >= GROUP_OPENS_AT && await bringUp(db, "group", together, await sayableTopic(db, together, themeHolderCounts(people), options.k ?? introductionsK()), options)) return "group";
  }
  return done("none");
}
const pairKey = (a: string, b: string) => (a < b ? `${a}:${b}` : `${b}:${a}`);
const metBefore = async (db: Reader, ids: readonly string[]) => new Set(all<{ a: string; b: string }>(await db.execute(sql`SELECT first_id AS a, second_id AS b FROM people_pairs WHERE first_id = ANY(${uuids(ids)}) AND second_id = ANY(${uuids(ids)})`)).map((row) => pairKey(row.a, row.b)));

/** Written only if it is still so, with everybody's lock held: all on, free, not apart, never brought up before, not in one talk already. */
async function bringUp(db: Db, kind: PeopleKind, people: readonly PreparedPerson[], topicKey: string | null, options: LookOptions): Promise<boolean> {
  const ids = people.map((person) => person.profileId).sort();
  return inOne(db, async (tx) => {
    await lockPeople(tx, ...ids);
    const [fit] = all<{ ok: boolean; program: string | null }>(await tx.execute(sql`SELECT
      (SELECT count(*) FROM people_finding f WHERE f.enabled AND f.profile_id = ANY(${uuids(ids)}) AND ${FREE(sql`f.profile_id`, kind)}) = ${ids.length}
      AND NOT EXISTS (SELECT 1 FROM unnest(${uuids(ids)}) a(id), unnest(${uuids(ids)}) b(id) WHERE a.id < b.id AND (people_apart(a.id, b.id)
        OR EXISTS (SELECT 1 FROM people_pairs p WHERE p.first_id = a.id AND p.second_id = b.id AND (${kind} = 'group' OR p.kind = 'two' OR p.parted_at IS NOT NULL))
        OR EXISTS (SELECT 1 FROM people_chat_members x JOIN people_chat_members y ON y.chat_id = x.chat_id AND y.profile_id = b.id AND y.left_at IS NULL WHERE x.profile_id = a.id AND x.left_at IS NULL))) AS ok,
      (SELECT g.id FROM groups g WHERE g.kind = 'cohort' AND (SELECT count(*) FROM group_members gm WHERE gm.group_id = g.id AND gm.profile_id = ANY(${uuids(ids)})) = ${ids.length} ORDER BY g.created_at DESC, g.id LIMIT 1) AS program`));
    if (!fit?.ok) { await options.beforeCommit?.(tx); return false; }
    const pairs = ids.flatMap((firstId, at) => ids.slice(at + 1).map((secondId) => ({ firstId, secondId, kind })));
    await tx.insert(peoplePairs).values(pairs);
    const [found] = await tx.insert(peopleFound).values({ kind, topicKey, programId: fit.program, asked: ids.length, closesAt: sql`now() + ${DAYS(WINDOW_DAYS)}` }).returning({ id: peopleFound.id });
    const taken = new Set<string>(), colours = ids.map(() => { const colour = drawColour(taken)!; taken.add(colour); return colour; });
    await tx.insert(peopleFoundSides).values(ids.map((profileId, at) => ({ foundId: found!.id, profileId, colour: colours[at]!, facing: kind === "two" ? colours[1 - at]! : null })));
    await tx.update(peopleFinding).set({ lastPassAt: sql`now()` }).where(eq(peopleFinding.profileId, people[0]!.profileId));
    await options.beforeCommit?.(tx);
    return true;
  });
}

/** What a group is about: a theme of WAKA's that everybody in it holds, that enough others hold too, and that says nothing any of them wrote. */
async function sayableTopic(db: Db, people: readonly PreparedPerson[], counts: ReadonlyMap<string, number>, k: number): Promise<string | null> {
  const ids = people.map((person) => person.profileId), names = await readNames(db, ids), parts = namePartsOf([...names.values()].flat());
  const keys = INTRODUCTION_THEMES.map((theme) => theme.key).filter((key) => (counts.get(key) ?? 0) >= k && people.every((person) => person.holds.has(key)) && !themeTouchesName(key, parts)).sort((a, b) => counts.get(b)! - counts.get(a)!);
  if (!keys.length) return null;
  const materials: MaterialIndex[] = [];
  for (const id of ids) { const material = await readMaterialIndex(db, id, names.get(id) ?? []); if (!material) return null; materials.push(material); }
  return keys.find((key) => (["en", "ko"] as const).every((locale) => checkThemeLine(key, writeIntroductionLine(key, locale)!, ...materials).ok)) ?? null;
}

/** The meaning of each one's top of mind: the vectors of the patterns its standing lines rest on. Numbers only. */
async function readTopOfMindVectors(db: Reader, ids: readonly string[]): Promise<Map<string, Vector[]>> {
  const out = new Map<string, Vector[]>();
  if (!ids.length) return out;
  const rows = all<{ profileId: string; embedding: unknown }>(await db.execute(sql`SELECT profile_id AS "profileId", embedding FROM (
    SELECT se.profile_id, se.embedding, row_number() OVER (PARTITION BY se.profile_id ORDER BY s.updated_at DESC, s.id) AS n
      FROM signal_embeddings se JOIN signals s ON s.id = se.signal_id AND s.profile_id = se.profile_id
     WHERE se.profile_id = ANY(${uuids(ids)}) AND se.model = ${EMBEDDING_2_SPACE.id} AND introduction_vector_counts(se.model, se.dimensions, se.input_hash, s.statement, s.status::text) AND NOT ${signalRefused("s")}
       AND EXISTS (SELECT 1 FROM top_of_mind_entry_signals c JOIN top_of_mind_entries e ON e.id = c.entry_id JOIN top_of_minds tm ON tm.id = e.top_of_mind_id
         WHERE c.signal_id = s.id AND tm.profile_id = s.profile_id AND tm.status = 'live' AND e.dismissed_at IS NULL
           AND coalesce((SELECT v.value <> 'not_true' FROM feedback v WHERE v.profile_id = s.profile_id AND v.target_type = 'top_of_mind_entry' AND v.target_id = e.id ORDER BY v.created_at DESC, v.id DESC LIMIT 1), true))) v
    WHERE n <= ${VECTORS_PER_PERSON}`));
  for (const row of rows) if (Array.isArray(row.embedding) && row.embedding.every((x) => typeof x === "number" && Number.isFinite(x))) out.set(row.profileId, [...(out.get(row.profileId) ?? []), row.embedding as number[]]);
  return out;
}

/** What has passed is let go. Whatever the switches say: the feature may close, and nobody's words are held longer for it. */
export async function clearPeople(db: Db): Promise<number> {
  const gone = all(await db.execute(sql`DELETE FROM people_found f WHERE f.closes_at < now() RETURNING f.id`)).length;
  await db.execute(sql`DELETE FROM people_link_tries WHERE hour < now() - interval '2 days'`);
  await db.execute(sql`DELETE FROM people_links WHERE expires_at < now()`);
  /* A year after it was dealt with, or after it was made if nobody ever did. A stop or a block it led to stands on its own. */
  await db.execute(sql`DELETE FROM people_reports WHERE coalesce(dealt_at, created_at) < ${sql.raw(`now() - interval '${DEALT_DAYS} days'`)}`);
  /* A talk that is over: its words after a week, itself once nobody has it on their list, or after a month. */
  const heldTo = sql.raw(`now() - interval '${HELD_DAYS} days'`);
  for (const table of ["people_messages", "people_asks"]) await db.execute(sql`DELETE FROM ${sql.raw(table)} w USING people_chats c WHERE c.id = w.chat_id AND c.ended_at < ${heldTo}`);
  await db.execute(sql`DELETE FROM people_messages WHERE taken_back_at < ${heldTo}`);
  await db.execute(sql`DELETE FROM people_chats c WHERE c.ended_at < ${heldTo} AND NOT EXISTS (SELECT 1 FROM people_chat_members m WHERE m.chat_id = c.id AND m.left_at IS NULL) AND NOT ${REPORTED}`);
  await db.execute(sql`UPDATE people_reports SET copy = NULL, words = NULL WHERE dealt_at IS NULL AND copy IS NOT NULL AND created_at < ${sql.raw(`now() - interval '${REPORT_DAYS} days'`)}`);
  await db.execute(sql`DELETE FROM people_chats c WHERE c.ended_at < now() - interval '30 days' AND NOT ${REPORTED}`);
  return gone;
}
/** A report about it waits: who was in it is still needed, so that none of them reads it. (Its words went after the week.) */
const REPORTED = sql`EXISTS (SELECT 1 FROM people_reports r WHERE r.chat_id = c.id AND r.dealt_at IS NULL)`;

/** The daily run: what has passed is let go, and who is due a look. */
export async function sweepPeople(db: Db, look: (profileId: string, tx: Pick<Db, "execute">) => Promise<unknown>): Promise<{ queued: number; gone: number }> {
  const gone = await clearPeople(db);
  const due = all<{ id: string }>(await db.execute(sql`SELECT f.profile_id AS id FROM people_finding f WHERE f.enabled AND (f.last_pass_at IS NULL OR f.last_pass_at < now() - interval '20 hours') AND (${FREE(sql`f.profile_id`, "two")} OR ${FREE(sql`f.profile_id`, "group")}) ORDER BY f.last_pass_at NULLS FIRST, f.profile_id LIMIT 5000`));
  for (const { id } of due) await look(id, db);
  return { queued: due.length, gone };
}
