/**
 * ═══ A HUNCH FROM THE FIRST SAVES (insight goal, phase 3, 2026-11-26) ═══
 *
 * Before a reading can be published (two distinct saves and the reviewer),
 * a person with one save heard "Nothing to say yet". Now the creature
 * guesses out loud from what is there and asks "Am I close?": Yes affirms
 * the saves' patterns and asks for the reading; Not quite records what the
 * person said instead and asks for a new hunch that must honour it.
 *
 * Only while there is no live reading: once one exists, the reading is what
 * the creature says, and no more hunches are written.
 */
import { profileIsGuest } from './guest-profile.js';
import { and, desc, eq, inArray, isNotNull, isNull, sql } from 'drizzle-orm';

import { paraphrasesRefusedLine } from './person-answers.js';
import { asksOrOffers } from '../../../web/src/lib/line-asks.js';
import { isRefused, saidNo, saysItAgain } from './said-no.js';
import { signalRefused } from './signal-refusal.js';
import { hunches, inspirations, lineReactions, profiles, saveReactions, signalEvidence, signals, topOfMindEntries, topOfMinds } from '../db/index.js';
import type { getDb } from './db.js';
import { hasSaveMaterial, renderSaveMaterial } from './save-material.js';
import { feltTrue } from './person-answers.js';
import { MAY_CLAIM_FEELING } from './borrowed-feeling.js';
import { isUntrue, wordsOf } from './untrue-lines.js';
import { beingRead, loadLiftable, noneTender, notForNow, notTender, reactionSayable } from './tender.js';
import { goneQuiet, mayComeBack } from './brought-back.js';
import { isSupportedLocale } from './locales.js';
import { draftHunchOpening, openingSubjectHash, readStandingOpenings, standingChatFor, writeHunchOpening, type OpenerWork } from './chat-openings.js';
import type { HunchInput, HunchResult, ModelProvider } from './model-provider.js';
import { placeFor, type LineReaction } from '../../../web/src/lib/line-reactions.js';
import { isTheSameSentence } from '../../../web/src/lib/same-thought.js';
import { asFelt, keptByReaction, readLineReactions, type GivenReaction } from './felt-thoughts.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** How many recent saves a hunch reads. */
export const HUNCH_SAVES = 10;

/** A reading counts as live only when it shows something: a live version
 * whose every entry was dismissed (or that has none) says nothing, and must
 * not silence the hunch for good (2026-11-28). */
export async function hasLiveReading(db: Pick<Db, 'select'>, profileId: string): Promise<boolean> {
  const [row] = await db.select({ id: topOfMinds.id }).from(topOfMinds)
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'),
      sql`EXISTS (SELECT 1 FROM ${topOfMindEntries} WHERE ${topOfMindEntries.topOfMindId} = ${topOfMinds.id}
        AND ${topOfMindEntries.dismissedAt} IS NULL AND btrim(${topOfMindEntries.body}) <> '')`)).limit(1);
  return Boolean(row);
}

/** How much of one save a hunch reads, rendered by `renderSaveMaterial`. */
export const HUNCH_SAVE_CHARS = 500;

/** The saves a hunch reads, newest first: of the newest `HUNCH_SAVES * 2`
 * memory-included saves, the first `HUNCH_SAVES` with anything to read. One
 * definition for the writer and for whether a read landing asks for a run. */
/** `byItself`: nothing new was saved and nothing was asked, so none they said has gone quiet (`goneQuiet`). */
/** `leftOut`: filled with the ones a reader still has (`beingRead`), which are then not among them. */
async function hunchWindow(db: Pick<Db, 'select'>, profileId: string, byItself = false, leftOut?: string[]) {
  const newest = (read = false) => db.select({ id: inspirations.id, text: inspirations.text, prompt: inspirations.prompt, createdAt: inspirations.createdAt }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), byItself ? mayComeBack(profileId) : notTender(), read ? sql`NOT ${beingRead()}` : undefined))
    .orderBy(desc(inspirations.createdAt), desc(inspirations.id)).limit(HUNCH_SAVES * 2);
  const windowOf = async (recent: Awaited<ReturnType<typeof newest>>) => {
    const materials = await loadLiftable(db, profileId, recent.map(row => row.id));
    return recent.flatMap(row => {
      const material = materials.get(row.id);
      return material && hasSaveMaterial(material) ? [{ ...row, material }] : [];
    }).slice(0, HUNCH_SAVES);
  };
  const window = await windowOf(await newest()), waits = leftOut ? await notForNow(db, profileId, window.map(row => row.id)) : new Set<string>();
  leftOut?.push(...window.flatMap(row => waits.has(row.id) ? [row.id] : []));
  if (!waits.size) return window;
  /* Hundreds brought in wait for days, each in its turn: the ones read before them are what there is. */
  const known = await windowOf(await newest(true)), late = await notForNow(db, profileId, known.map(row => row.id));
  return known.filter(row => !late.has(row.id));
}

/** The ids of the saves a hunch reads now. */
export async function hunchWindowIds(db: Pick<Db, 'select'>, profileId: string): Promise<string[]> {
  return (await hunchWindow(db, profileId)).map(row => row.id);
}

/** Holds the profile's hunch lock for the transaction: the writer's commit
 * and an answer to a hunch never interleave. */
export async function lockProfileHunches(tx: Pick<Db, 'execute'>, profileId: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`waka.hunch:${profileId}`}, 0))`);
}

/** The latest answer so far (Yes or Not quite): its stamp, written by the
 * answer route under the hunch lock with the clock at that moment, so a later
 * answer always stamps later. A hunch the forget trigger deletes with its
 * save can only lower it, and is never read as a new answer. */
async function answerMark(db: Pick<Db, 'execute'>, profileId: string): Promise<string | null> {
  const [row] = await db.execute(sql`SELECT max(updated_at)::text AS mark FROM hunches
    WHERE profile_id = ${profileId}::uuid AND status IN ('affirmed', 'declined')`) as unknown as Array<{ mark: string | null }>;
  return row?.mark ?? null;
}

/** Whether a hunch was answered after `mark`: one EXISTS, read under the lock. */
async function answeredSince(db: Pick<Db, 'execute'>, profileId: string, mark: string | null): Promise<boolean> {
  const [row] = await db.execute(sql`SELECT EXISTS (SELECT 1 FROM hunches WHERE profile_id = ${profileId}::uuid
    AND status IN ('affirmed', 'declined') AND updated_at > coalesce(${mark}::timestamptz, '-infinity'::timestamptz)) AS answered`) as unknown as Array<{ answered: boolean }>;
  return Boolean(row?.answered);
}

/** What a hunch is written from: the newest saves (typed or not), and what was declined. `another`: with nothing new
    saved, so what was guessed already is also told as said. */
export async function loadHunchInput(db: Pick<Db, 'select'>, profileId: string, another = false, /** Filled with what a reader still has, and is not read here. */ leftOut: string[] = []): Promise<HunchInput | null> {
  const [profile] = await db.select({ preferredLocale: profiles.preferredLocale }).from(profiles).where(eq(profiles.id, profileId)).limit(1);
  if (!profile) return null;
  /* An image, link or recording saved without typed words is a save like any
     other (2026-11-28): it used to be skipped for having empty text, so a
     person whose first saves were photos heard nothing. A save counts when
     its rendering carries anything at all; one still being read is skipped
     until its reading is ready. */
  const saves = (await hunchWindow(db, profileId, another, leftOut)).map(row =>
    ({ id: row.id, text: row.text, prompt: row.prompt, material: renderSaveMaterial(row.material, HUNCH_SAVE_CHARS) }));
  if (!saves.length) return null;
  /* WHAT A FAR LINK IS FOUND WITH (founder, 2026-12-22: inventing links is
     how people meet their unknown unknowns). Each save's why, with its
     domain taken out, lets a cabin and a bakery meet; the signals' groups are
     the links already known. Which pair is joined stays the writer's, but it
     must point at the shared thing in each save's own words (`parseHunch`). */
  const ids = saves.map(save => save.id);
  const whys = new Map((await db.select({ id: saveReactions.inspirationId, why: saveReactions.why }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), inArray(saveReactions.inspirationId, ids)))).map(row => [row.id, row.why]));
  const said = (await db.select({ line: saveReactions.line, id: saveReactions.inspirationId }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), inArray(saveReactions.inspirationId, ids), reactionSayable(profileId))))
    .sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id)).map(row => row.line).slice(0, HUNCH_SAID);
  if (another) said.unshift(...(await db.select({ body: hunches.body }).from(hunches).where(and(eq(hunches.profileId, profileId), guessGrounds(profileId))).orderBy(desc(hunches.createdAt)).limit(HUNCH_GUESSED)).map(row => row.body));
  for (const save of saves) { const why = whys.get(save.id); if (why) Object.assign(save, { why }); }
  const held = await db.select({ signalId: signals.id, statement: signals.statement, inspirationId: signalEvidence.inspirationId })
    .from(signalEvidence).innerJoin(signals, eq(signals.id, signalEvidence.signalId))
    .where(and(eq(signalEvidence.profileId, profileId), eq(signals.profileId, profileId), inArray(signalEvidence.inspirationId, ids),
      inArray(signals.status, ['emerging', 'active']), isNull(signals.dismissedAt), sql`NOT ${signalRefused()}`));
  const bySignal = new Map<string, { statement: string; saveIds: Set<string> }>();
  for (const row of held) {
    if (!row.inspirationId) continue;
    const group = bySignal.get(row.signalId) ?? { statement: row.statement, saveIds: new Set<string>() };
    group.saveIds.add(row.inspirationId);
    bySignal.set(row.signalId, group);
  }
  const kin = [...bySignal.values()].filter(group => group.saveIds.size >= 2)
    .map(group => ({ statement: group.statement, saveIds: ids.filter(id => group.saveIds.has(id)) }));
  /* One they felt was them is a link they know of too (2026-12-30): "I’ll look at this when I write the next one". */
  const felt = await db.select({ statement: hunches.body, saveIds: hunches.inspirationIds }).from(hunches)
    .innerJoin(lineReactions, and(eq(lineReactions.hunchId, hunches.id), eq(lineReactions.kind, 'me'))).where(eq(hunches.profileId, profileId)).orderBy(desc(lineReactions.createdAt)).limit(2);
  for (const { statement, saveIds } of felt) if (saveIds.length > 1 && saveIds.every(id => ids.includes(id))) kin.push({ statement, saveIds });
  const declined = await db.select({ body: hunches.body, correction: hunches.correction }).from(hunches)
    .where(and(eq(hunches.profileId, profileId), eq(hunches.status, 'declined'), noneTender(profileId, sql`${hunches.inspirationIds}`)))
    .orderBy(desc(hunches.updatedAt)).limit(2);
  /* A thought about one of these they put right counts as a guess they did. */
  const right = await db.select({ body: saveReactions.closerTo, correction: saveReactions.closer }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), inArray(saveReactions.inspirationId, ids), isNotNull(saveReactions.closerAt), reactionSayable(profileId))).orderBy(desc(saveReactions.closerAt)).limit(2);
  const agreed = await feltTrue(db, profileId, new Date());
  return {
    preferredLocale: isSupportedLocale(profile.preferredLocale) ? profile.preferredLocale : 'en-US',
    saves,
    declined: [...declined, ...right].filter((row): row is { body: string; correction: string } => Boolean(row.body && row.correction)),
    kin,
    ...(said.length ? { said } : {}),
    ...(agreed.length ? { agreed } : {}),
  };
}

/** How many of its own lines about these saves a guess is told not to say again. */
const HUNCH_SAID = 3;
/** And of its guesses, when another is asked for with nothing new saved. */
const HUNCH_GUESSED = 6;

/**
 * ONE INSPIRATION, ONE THOUGHT (2026-12-28). With a single one there is
 * nothing to guess across, and WAKA has already said its thought about it
 * right after the save. A guess written apart from that said a second,
 * different thing about the same few words twenty seconds later, in the same
 * bubble, for two more calls. The thought itself stands now, with the
 * questions and answers it already has, and no model is asked. Null when none
 * was written or it no longer stands: then the guess is written as before.
 */
async function theOneThoughtSaid(db: Db, profileId: string, material: HunchInput): Promise<{ body: string; inspirationIds: string[]; opening: Parameters<typeof writeHunchOpening>[2] } | null> {
  const [only, another] = material.saves;
  if (!only || another || material.declined.length) return null;
  const [{ standingThought }, [row]] = await Promise.all([import('./save-close.js'),
    db.select({ line: saveReactions.line, cites: saveReactions.connectsTo }).from(saveReactions).where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, only.id), isNull(saveReactions.closerAt))).limit(1)]);
  /* One resting on another save too is not about this one alone: the guess names only what it cites, so it could outlive that save. */
  const body = row && !row.cites.length ? await standingThought(db, profileId, only.id, row) : null;
  if (!body) return null;
  const [asked] = await readStandingOpenings(db, profileId, [openingSubjectHash('inspiration', only.id, '')]);
  return { body, inspirationIds: [only.id], opening: asked?.line === body ? { line: body, asks: asked.asks, answers: asked.answers, inspirationId: only.id, otherInspirationId: null } : null };
}

/**
 * Writes one hunch from the profile's newest saves, or nothing. Called by
 * the profile's ONE hunch job (`enqueueProfileHunch`), so a burst of saves
 * is read once (code review rounds 4 and 5, 2026-11-29). The commit re-checks
 * that no reading went live and no hunch was answered meanwhile, then
 * replaces any pending hunch with the new one. The profile's hunch lock
 * keeps one pending hunch even when two writers overlap (a reclaimed lease,
 * a direct caller).
 */
export async function writeHunchForProfile(db: Db, provider: Pick<ModelProvider, 'writeHunch' | 'askNextQuestions'>, input: {
  profileId: string; beforeCommit?: (tx: Tx) => Promise<void>;
  /** What the guess's next questions are written from (`conversation-replies.ts`); without it the guess stands alone. */
  openerWork?: OpenerWork;
  /** Home has said all it has, and nothing new was saved (`anotherGuess`): never one it said before. */
  another?: boolean;
  /** What this run leaves out because a reader still has it, told before the call, so that its end can ask again; and whether nothing else was there. */
  leavesOut?: (ids: readonly string[], nothingElse: boolean) => Promise<void>;
}): Promise<'written' | 'skipped'> {
  if (!provider.writeHunch) return 'skipped';
  /* the backstop: a job queued for a first visit (by any path) writes nothing */
  if (await profileIsGuest(db, input.profileId)) return 'skipped';
  // Taken first, before anything this run reads: every later answer is after it.
  const mark = await answerMark(db, input.profileId);
  if (await hasLiveReading(db, input.profileId)) return 'skipped';
  /* Told, and looked at once more: a reading that ended in between is in this run, one that ends later finds what was told. */
  let leftOut: string[] = [], material = await loadHunchInput(db, input.profileId, input.another, leftOut);
  await input.leavesOut?.(leftOut, !material);
  if (leftOut.length) {
    const told = leftOut.length;
    material = await loadHunchInput(db, input.profileId, input.another, leftOut = []);
    /* One that this run has after all is not left out: its end would ask for the same guess again. */
    if (leftOut.length !== told) await input.leavesOut?.(leftOut, !material);
  }
  if (!material) return 'skipped';
  const said = input.another ? null : await theOneThoughtSaid(db, input.profileId, material);
  const wrote = said ? { hunch: said.body, inspirationIds: said.inspirationIds } as HunchResult : await provider.writeHunch(material);
  /* What they said no to, or put right, is not guessed again, here or in other
     words (`said-no.ts`): the next thought of the same call, else no guess. */
  const no = await saidNo(db, input.profileId), before = input.another ? await db.select({ words: hunches.body }).from(hunches).where(eq(hunches.profileId, input.profileId)).orderBy(desc(hunches.createdAt)).limit(GUESSES_READ) : [];
  const result = [wrote, ...(wrote.others ?? [])].find(draft => !saysItAgain(draft.hunch, no) && !paraphrasesRefusedLine(draft.hunch, before.map(row => row.words)));
  if (!result) return 'skipped';
  /* Several thoughts in one call, the best marked first (`parseHunchDrafts`,
     2026-12-28); when even that one is under the bar there is no guess. */
  if (result.belowBar) return 'skipped';
  const opening = said ? said.opening : input.openerWork ? await draftHunchOpening(db, input.profileId, { body: result.hunch, inspirationIds: result.inspirationIds }, { provider, openerWork: input.openerWork }) : null;
  return db.transaction(async (tx) => {
    await lockProfileHunches(tx, input.profileId);
    if (await hasLiveReading(tx, input.profileId)) return 'skipped';
    /* Answered since this run started: a Yes asked for the reading (it is
       coming, so no new guess), a Not quite asked for its own run, which
       reads the correction. The answer commits under the same lock, so this
       read cannot miss it. */
    if (await answeredSince(tx, input.profileId, mark)) return 'skipped';
    const cited = await tx.select({ id: inspirations.id }).from(inspirations)
      .where(and(eq(inspirations.profileId, input.profileId), inArray(inspirations.id, result.inspirationIds), isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`)).for('share');
    if (cited.length !== result.inspirationIds.length) return 'skipped';
    await tx.update(hunches).set({ status: 'replaced', updatedAt: sql`now()` })
      .where(and(eq(hunches.profileId, input.profileId), eq(hunches.status, 'pending')));
    await tx.insert(hunches).values({ profileId: input.profileId, body: result.hunch, inspirationIds: result.inspirationIds, does: result.does ?? null });
    await writeHunchOpening(tx, input.profileId, opening);
    await input.beforeCommit?.(tx); // last: an edit that holds one of these waits for what this holds (`holdSaves`)
    return 'written';
  });
}

export type HunchView = { id: string; body: string; inspirationIds: string[]; status: 'pending' | 'affirmed' | 'declined';
  /** The person's next questions, written ahead with it; and the chat that already stands on it. */
  asks: string[]; chatId: string | null; reaction?: LineReaction; /** What it does, in its writer's word. */ does?: string;
  /** When these very words were said of one of its saves, right after it was made: the next day they are no news. */
  said?: string };
/** The guess to say, and what home needs to choose for itself: which days a guess stood only their device knows. */
export type HunchTurns = HunchView & { /** The newest one written and not answered, whether or not it is the one said. */ newest: string | null; /** The other guesses that still hold, the newest first. */ others: HunchView[] };

/** The words under a guess, only when its wording may give one a feeling (`untrue-lines.ts`). */
const guessWords = (profileId: string) => sql<string[] | null>`CASE WHEN "hunches"."body" ~* ${MAY_CLAIM_FEELING} THEN ${wordsOf(profileId, sql.raw('"hunches"."inspiration_ids"'))} END`;
/** How many guesses are looked at, and how many of them are sent. */
const GUESSES_READ = 24, GUESSES_OFFERED = 10;
const guessRow = { id: hunches.id, body: hunches.body, inspirationIds: hunches.inspirationIds, does: hunches.does };
/** Every inspiration a guess rests on is still in memory, none is one WAKA leaves alone (`tender.ts`), and none has gone quiet by their own word (`brought-back.ts`); one deleted or edited took the guess with it. */
const guessGrounds = (profileId: string) => sql`NOT EXISTS (SELECT 1 FROM unnest("hunches"."inspiration_ids") AS ground(id) WHERE NOT EXISTS (SELECT 1 FROM inspirations own WHERE own.id = ground.id AND own.profile_id = "hunches"."profile_id" AND own.memory_excluded_at IS NULL AND ${notTender('own')} AND NOT ${goneQuiet(profileId, sql`own.id`)}))`;
/** The guesses a reaction keeps or brings back (`felt-thoughts.ts`), the newest press first, whether or not a newer
    one was written: 💓 says it stays a few days, and the next save must not make that untrue. None they refused or put right. */
export async function feltGuesses(db: Pick<Db, 'select'>, profileId: string, felt: ReadonlyMap<string, GivenReaction>, no: Awaited<ReturnType<typeof saidNo>>): Promise<Array<{ id: string; body: string; inspirationIds: string[]; does: string | null }>> {
  const ids = keptByReaction(felt, 'guess');
  if (!ids.length) return [];
  const rows = await db.select(guessRow).from(hunches).where(and(eq(hunches.profileId, profileId), inArray(hunches.id, ids), inArray(hunches.status, ['pending', 'replaced']), guessGrounds(profileId)));
  return ids.flatMap(id => rows.find(row => row.id === id && !isRefused(row.body, no)) ?? []);
}

/** The hunch the creature says now, while no reading is live: one that moved them, for its days, or that they are
    trying today; else the newest pending one. One they are thinking over gives its place at once (2026-12-30: 🤔 said
    "a few days" and the guess stood there the next morning) to another that still holds, and comes back when its days
    are over and the newest is a day old: by then it was read. */
export async function readCurrentHunch(db: Pick<Db, 'select' | 'execute'>, profileId: string): Promise<HunchTurns | null> {
  if (await hasLiveReading(db, profileId)) return null;
  const [rows, no, felt] = await together(() => db.select({ ...guessRow, status: hunches.status, createdAt: hunches.createdAt, words: guessWords(profileId) })
    .from(hunches).where(and(eq(hunches.profileId, profileId), inArray(hunches.status, ['pending', 'replaced']), guessGrounds(profileId)))
    .orderBy(sql`${hunches.status} = 'pending' DESC`, desc(hunches.createdAt), desc(hunches.id)).limit(GUESSES_READ), () => saidNo(db, profileId), () => readLineReactions(db, profileId));
  const kept = await feltGuesses(db, profileId, felt, no), newest = rows[0]?.status === 'pending' ? rows[0] : undefined;
  const read = !newest || Date.now() - newest.createdAt.getTime() > 86_400_000;
  const held: Array<{ id: string; body: string; inspirationIds: string[]; does: string | null }> = [];
  /* Untrue of an inspiration it is said neither first nor as another, unless they felt something at it (`untrue-lines.ts`). */
  const untrue = new Set(rows.filter(row => !felt.has(row.body) && isUntrue(row.body, row.words)).map(row => row.id));
  for (const row of [...kept, ...rows]) if (!untrue.has(row.id) && !isRefused(row.body, no) && !isTheSameSentence(row.body, held.map(one => one.body))) held.push(row);
  const rests = (one: { body: string }) => { const given = felt.get(one.body); return Boolean(given) && placeFor(given, '') === 'rests'; };
  /* Whose today it is only their phone knows; a day from the press is never less than theirs. */
  const stays = (one: { body: string }) => { const given = felt.get(one.body); return given?.kind === 'moved' || given?.kind === 'try' && Date.now() - Date.parse(given.at) < 86_400_000; };
  const row = kept.find(stays) ?? (read ? kept.find(one => felt.get(one.body)?.kind === 'think') : undefined) ?? held.find(one => one.id === newest?.id && !rests(one)) ?? held.find(one => !rests(one));
  if (!row) return null;
  const offered = [row, ...held.filter(one => one.id !== row.id)].slice(0, GUESSES_OFFERED);
  const replies = await db.select({ id: saveReactions.inspirationId, line: saveReactions.line, does: saveReactions.does, at: saveReactions.createdAt }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), inArray(saveReactions.inspirationId, [...new Set(offered.flatMap(one => one.inspirationIds))])));
  /* Said of one of its saves already: the same sentence, with the name its writer gave it and the questions written after it. */
  const replyOf = (one: { body: string; inspirationIds: string[] }) => replies.find(row => one.inspirationIds.includes(row.id) && isTheSameSentence(one.body, [row.line]));
  const hashes = new Map(offered.map(one => [one.id, openingSubjectHash('hunch', '', one.body)])), saidHash = (id: string) => openingSubjectHash('inspiration', id, '');
  const openings = await readStandingOpenings(db, profileId, [...hashes.values(), ...offered.flatMap(one => { const reply = replyOf(one); return reply ? [saidHash(reply.id)] : []; })]);
  const chats = await standingChatFor(db, profileId, offered.map(one => ({ kind: 'hunch' as const, id: one.id, text: one.body })));
  const view = (one: (typeof offered)[number]): HunchView => { const reaction = felt.get(one.body), reply = replyOf(one), does = one.does ?? reply?.does;
    const asks = openings.find(opening => opening.subjectHash === hashes.get(one.id))?.asks ?? (reply && openings.find(opening => opening.subjectHash === saidHash(reply.id) && opening.line === reply.line)?.asks) ?? [];
    return { id: one.id, body: one.body, inspirationIds: one.inspirationIds, status: 'pending', asks, chatId: chats.get(one.id) ?? null, ...(reply ? { said: reply.at.toISOString() } : {}), ...(does ? { does } : {}), ...(reaction ? { reaction: asFelt(reaction) } : {}) }; };
  return { ...view(row), newest: newest?.id ?? null, others: offered.slice(1).map(view) };
}

/**
 * ═══ HOME HAS SAID ALL THE GUESSES IT HAS (2026-12-30) ═══ Four things saved in one
 * sitting are no reading (two sittings are, and that rule stays), and home said the one
 * guess about them on every day after. So first what WAKA already said of each of these
 * saves, one at a time and never again to anybody, becomes a guess like any other: it can be
 * felt at, put right and asked about, and no model is asked. Only when every one of those is
 * a guess already does it say that a new one has to be written (`enqueueAnotherHunch`).
 * What is being saved now has its own guess coming.
 */
export async function offerWhatWasSaid(db: Db, profileId: string): Promise<'offered' | 'none' | 'not_now'> {
  if (await profileIsGuest(db, profileId) || await hasLiveReading(db, profileId)) return 'not_now';
  const window = await hunchWindow(db, profileId, true, []);
  if (!window.length || Date.now() - Math.max(...window.map(row => row.createdAt.getTime())) < SAVED_JUST_NOW_MS) return 'not_now';
  const { standingThought } = await import('./save-close.js');
  const [replies, no] = await together(() => db.select({ id: saveReactions.inspirationId, line: saveReactions.line, cites: saveReactions.connectsTo, does: saveReactions.does, at: saveReactions.createdAt }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), inArray(saveReactions.inspirationId, window.map(row => row.id)), isNull(saveReactions.closerAt), reactionSayable(profileId))).orderBy(desc(saveReactions.createdAt)), () => saidNo(db, profileId));
  const held: Array<{ body: string; inspirationIds: string[]; does: string | null; at: Date }> = [];
  for (const row of replies) {
    const body = asksOrOffers(row.line) ? null : await standingThought(db, profileId, row.id, { line: row.line, no });
    if (body) held.push({ body, inspirationIds: [row.id, ...row.cites.filter(id => id !== row.id)], does: row.does, at: row.at });
  }
  if (!held.length) return 'none';
  return db.transaction(async tx => {
    await lockProfileHunches(tx, profileId);
    if (await hasLiveReading(tx, profileId)) return 'not_now';
    const known = (await tx.select({ body: hunches.body }).from(hunches).where(eq(hunches.profileId, profileId))).map(row => row.body);
    let offered = false;
    for (const row of held) {
      if (isTheSameSentence(row.body, known)) continue;
      known.push(row.body); offered = true;
      /* Never the newest guess: that is the one written across them. */
      await tx.insert(hunches).values({ profileId, body: row.body, inspirationIds: row.inspirationIds, does: row.does, status: 'replaced', createdAt: row.at });
    }
    return offered ? 'offered' : 'none';
  });
}
/** A save this new still has a guess of its own coming. */
const SAVED_JUST_NOW_MS = 6 * 3_600_000;

/**
 * WITH ONE INSPIRATION THE EARLY GUESS IS ITS THOUGHT (`theOneThoughtSaid`),
 * so an answer to either is an answer to both. Called where the thought was
 * put right on its own page.
 */
export async function declineTheSameGuess(tx: Tx, profileId: string, inspirationId: string, line: string, closer: string): Promise<void> {
  await lockProfileHunches(tx, profileId);
  await tx.update(hunches).set({ status: 'declined', correction: closer.slice(0, 600), updatedAt: sql`clock_timestamp()` })
    .where(and(eq(hunches.profileId, profileId), eq(hunches.status, 'pending'), eq(hunches.body, line), sql`${hunches.inspirationIds} = ARRAY[${inspirationId}]::uuid[]`));
}

/** Signals resting on the cited saves, for Yes to affirm. */
export async function signalsBehind(db: Pick<Db, 'selectDistinct'>, profileId: string, inspirationIds: string[]): Promise<string[]> {
  if (!inspirationIds.length) return [];
  /* Never through a save excluded from memory (code review, 2026-11-26), and
     never one they said no to: a yes to a guess is not a yes to that sentence. */
  const rows = await db.selectDistinct({ id: signals.id }).from(signalEvidence)
    .innerJoin(signals, eq(signals.id, signalEvidence.signalId))
    .innerJoin(inspirations, eq(inspirations.id, signalEvidence.inspirationId))
    .where(and(eq(signalEvidence.profileId, profileId), inArray(signalEvidence.inspirationId, inspirationIds), eq(signals.profileId, profileId),
      eq(inspirations.profileId, profileId), isNull(inspirations.memoryExcludedAt), sql`NOT ${signalRefused()}`))
    .limit(3);
  return rows.map(row => row.id);
}
