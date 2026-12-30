/**
 * WHAT A SAVE IS CLOSE TO (founder, 2026-12-26: right after a save, "find
 * connections with other things that they saved throughout the week or in
 * the past"). The person's own earlier saves, to open from the one just made.
 *
 * First the ones the creature's line itself cited; then the nearest by
 * meaning, with the bar the pattern extractor uses for a related save
 * (`findRelatedInspirations`). That bar is a first choice, not calibrated on
 * real saves. No model is asked: a save whose vector is not made yet has only
 * what its line cited, and the web looks again a little later.
 */
import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';

import { attachments, inspirationEmbeddings, inspirations, saveMoments, saveReactions } from '../db/index.js';
import type { getDb } from './db.js';
import { together } from './together.js';
import { readEmbeddingIndexPolicy } from './embedding-index-coordination.js';
import type { LineWords } from './line-words.js';
import { FIRST_SAVES_TOGETHER, linkTier, SAME_SITTING_MINUTES } from './save-link.js';
import { loadSaveMaterials, type SaveMaterial } from './save-material.js';
import { isTender, loadLiftable } from './tender.js';
import { onlyLinkTitle, saveExcerptSource, saysNothing, shownExcerpt, SHOWN_SAVE_CHARS } from './save-reaction-material.js';
import { lineOverEarlier, linkStands, thoughtHolds } from './save-thought.js';
import { isRefused, saidNo, type SaidNo } from './said-no.js';
import { countEarlierSaves, earlierSaves, readSaveReaction } from './save-reactions.js';
import { eachOnce, litPair, oneWord, type LitSource, type LitSpan } from './shared-words.js';
import { findRelatedEachSide, findRelatedInspirations } from './signal-derivation.js';

type Db = ReturnType<typeof getDb>;

/** A few to follow, never a list to search. */
export const CLOSE_SAVES_SHOWN = 3;

/**
 * An earlier save, as the save it is, with everything its card needs so no
 * second request is made for it (lead, 2026-12-27: "the earlier save comes
 * from where it lives"): its id, the words shown for it, what it is, its
 * picture or its link's title and host, and the day it was saved.
 *
 * `kind`: 'note' when the person typed words (whatever else it carries),
 * else what its first attachment is. `words` is then the words read off the
 * picture (else its description), the link's title (else its page), or the
 * recording's transcript. `wordsAre` says whose they are: the person's
 * ('own'), words really in what they saved ('read'), or a machine's
 * description of a picture that holds no words ('scene', which a screen
 * may choose not to show as text, and which code never lights by matching).
 *
 * LIT (`shared-words.ts`): `lit` are spans of THIS save's `words`, `ownLit`
 * spans of the save it is shown beside (the response's `own.words`), both
 * JavaScript string indices, and `litFrom` says what they rest on. All three
 * are present together or absent together: a pair with no real basis in the
 * words shown is still a pair, and nothing in it is lit.
 */
export interface CloseSave {
  id: string; words: string; photoId: string | null; savedAt: string;
  kind: 'note' | 'image' | 'link' | 'audio' | 'file';
  wordsAre?: 'own' | 'read' | 'scene';
  link?: { title: string | null; host: string | null };
  lit?: LitSpan[]; ownLit?: LitSpan[]; litFrom?: LitSource;
}
/** The save the others are shown beside, in the words its spans index. */
export interface OwnShown { words: string }
/** A page of earlier saves with the save they are close to. */
export interface CloseSaves { saves: CloseSave[]; own: OwnShown | null }

export async function readCloseSaves(db: Db, profileId: string, inspirationId: string): Promise<CloseSaves> {
  const [[own], reaction, ground, early] = await together(() => inMemory(db, profileId, inspirationId), () => readSaveReaction(db, profileId, inspirationId),
    () => placeByMeaning(db, profileId, inspirationId), () => amongFirst(db, profileId, inspirationId));
  if (!own) return { saves: [], own: null };
  const cited = reaction?.connectsTo ?? [];
  const ids = [...new Set([...cited, ...await nearest(db, profileId, inspirationId, own.createdAt, ground) ?? []])];
  if (!ids.length) return { saves: [], own: null };
  const [materials, photos] = await together(() => loadSaveMaterials(db, profileId, [inspirationId, ...ids]), () => firstPhotos(db, profileId, ids));
  const opened = materials.get(inspirationId);
  /* Nothing is laid beside one WAKA leaves alone, and none of those is laid beside another (`tender.ts`). */
  if (opened && isTender(opened)) return { saves: [], own: null };
  /* The stored line is the basis only for the one save it is about, and only
     while it still stands as a link between the two (`judgeSaveLink`). */
  const stands = opened && reaction && cited[0] && materials.get(cited[0]) ? linkStands(opened, materials.get(cited[0])!, reaction.line, early) : null;
  const saves = eachOnce(ids.flatMap((id) => {
    const save = materials.get(id), shown = save && !isTender(save) ? asShown(save, photos.get(id) ?? null) : null;
    return shown ? [opened ? litBeside(opened, save!, shown, id === cited[0] ? stands : null, id === cited[0] ? reaction?.standsOn : null) : shown] : [];
  }), wordsAlone).slice(0, CLOSE_SAVES_SHOWN);
  return { saves, own: opened && saves.length ? { words: shownWords(opened) } : null };
}

/** What makes a shown save another's double: its words, unless it has a picture. */
const wordsAlone = (save: CloseSave) => save.photoId ? null : save.words;

/** One of their first few, which may meet each other within one sitting. */
export const amongFirst = async (db: Db, profileId: string, id: string) => await countEarlierSaves(db, profileId, id) < FIRST_SAVES_TOGETHER;
/** One of their first, or brought in from another app, with another before it: the
    reaction being written looks at the two together however close in time (`linkTier`),
    so home may say so (2026-12-29). */
const comparesNow = (before: { all: number; held: number }, broughtIn = false) => before.held > 0 && (before.all < FIRST_SAVES_TOGETHER || broughtIn);
const inMemory = (db: Db, profileId: string, id: string) => db.select({ createdAt: inspirations.createdAt }).from(inspirations)
  .where(and(eq(inspirations.profileId, profileId), eq(inspirations.id, id), isNull(inspirations.memoryExcludedAt))).limit(1);

/** The first picture of each save that has one. */
export async function firstPhotos(db: Db, profileId: string, ids: string[]): Promise<Map<string, string>> {
  const rows = await db.select({ id: attachments.id, inspirationId: attachments.inspirationId }).from(attachments)
    .where(and(eq(attachments.profileId, profileId), inArray(attachments.inspirationId, ids), eq(attachments.type, 'image'))).orderBy(asc(attachments.createdAt), asc(attachments.id));
  const first = new Map<string, string>();
  for (const row of rows) if (row.inspirationId && !first.has(row.inspirationId)) first.set(row.inspirationId, row.id);
  return first;
}

/** The words shown for a save, the same wherever it is shown. */
export const shownWords = (save: SaveMaterial) => shownExcerpt(save, SHOWN_SAVE_CHARS);

/** A save as it is shown from another: its own words, or its picture. */
export function asShown(save: SaveMaterial, photoId: string | null): CloseSave | null {
  const words = shownWords(save);
  if (!words && !photoId) return null;
  const linked = save.attachments.find(row => row.type === 'link');
  /* What its card is: the person's words; else its picture, its link, its
     recording, in that order whatever order the rows were read in. */
  const kind = save.text.trim() && !onlyLinkTitle(save) ? 'note' as const : photoId ? 'image' as const : linked ? 'link' as const
    : save.attachments.some(row => row.type === 'audio') ? 'audio' as const : save.attachments[0]?.type ?? 'note' as const;
  const wordsAre = words ? saveExcerptSource(save) : null;
  return { id: save.id, words, photoId, savedAt: save.createdAt.toISOString(), kind, ...(wordsAre ? { wordsAre } : {}),
    ...(linked ? { link: { title: linked.title?.replace(/\s+/g, ' ').trim() || null, host: linked.hostname || null } } : {}) };
}

/** `closer`: they put this very line right here, and their words stand over it. */
interface StoredLine { line: string; /** The words its writer said it stands on (`line-words.ts`). */ standsOn?: LineWords | null; closer?: string; /** What they said no to, when it has been read already. */ no?: readonly SaidNo[] }
/** What they said no to, for a stored line nobody has answered on its own page (`said-no.ts`). */
const refusedElsewhere = (db: Db, profileId: string, reaction: StoredLine) => reaction.closer ? [] : reaction.no ?? saidNo(db, profileId);

/** Read by a reader and no. That a new save goes with an earlier one is said only where both are (2026-12-30): when
    the call that writes the line failed nobody had judged it, and home joined it to another all the same. */
const judgedNo = (...saves: readonly SaveMaterial[]) => saves.every(save => save.tender === false);
/** From here every save is judged as its line is written (migration 0158, live by this hour). What was made before is
    read again by nobody, so it is never judged no: held to that, every pair people already had lost its light. */
const JUDGED_SINCE = new Date('2026-12-30T03:00:00Z');
/** Whether a line may name these together: judged no, or from before anybody was asked. `loadLiftable` has already
    left out a yes, and one our own lists find something in. */
const maySayTogether = (...saves: readonly SaveMaterial[]) => saves.every(save => save.tender === false || save.tender === undefined && save.createdAt < JUDGED_SINCE);

/** The stored line when it is a thought about this save alone: what the
    bubble says when no earlier save is shown with it. A line that rested on
    a save since deleted or left out of memory may repeat that save's words,
    so it is not said at all: the stored citations are read, not the ones
    still held. */
export async function standingThought(db: Db, profileId: string, inspirationId: string, reaction: StoredLine | null): Promise<string | null> {
  if (!reaction) return null;
  if (isRefused(reaction.line, await refusedElsewhere(db, profileId, reaction))) return null;
  const [row] = await db.select({ cited: saveReactions.connectsTo }).from(saveReactions)
    .where(and(eq(saveReactions.profileId, profileId), eq(saveReactions.inspirationId, inspirationId))).limit(1);
  if (!row) return null;
  const materials = await loadLiftable(db, profileId, [inspirationId, ...row.cited]);
  const rests = [inspirationId, ...row.cited].map(id => materials.get(id));
  if (!rests.every(save => save !== undefined)) return null;
  /* A line about two is about two said as a thought, too: with the pair hidden, its sentence was not. */
  return row.cited.length && !maySayTogether(...rests as SaveMaterial[]) ? null : thoughtHolds(rests as SaveMaterial[], reaction.line);
}

/**
 * The earlier save with what is lit in the pair (`shared-words.ts`): what
 * the standing line names in both, else the words both hold, else nothing.
 * Computed from the two saves' displayed words alone, both read for this
 * profile by `loadSaveMaterials` (owned, in memory), with no model and no
 * vector. A picture's machine description is never matched by code.
 */
export function litBeside(own: SaveMaterial, earlier: SaveMaterial, shown: CloseSave, line: string | null, named?: LineWords | null): CloseSave {
  const pair = litPair({ displayed: shownWords(own), matchable: saveExcerptSource(own) !== 'scene' },
    { displayed: shown.words, matchable: saveExcerptSource(earlier) !== 'scene' }, line, named);
  return pair.from ? { ...shown, lit: pair.earlier, ownLit: pair.own, litFrom: pair.from } : shown;
}

/**
 * ═══ THE LINK THAT STANDS NOW (founder, 2026-12-26; `save-link.ts`) ═══
 * What the moment after a save shows: the ONE earlier save its stored line
 * is about, as that save, and the line as the why. Judged again as it is
 * read, against both saves as they are now, so an edit to either, a line
 * written before links were held to both saves, or a save since left out of
 * memory shows nothing rather than a line the person cannot check. No model
 * and no vectors: the closeness bar was decided when the line was written.
 */
export interface ShownSaveLink { save: CloseSave; why: string; own: OwnShown }

export async function readSaveLink(db: Db, profileId: string, inspirationId: string, reaction: StoredLine & { connectsTo: readonly string[] } | null): Promise<ShownSaveLink | null> {
  const to = reaction?.connectsTo[0];
  if (!reaction || !to) return null;
  const [materials, photos, early, no] = await together(() => loadLiftable(db, profileId, [inspirationId, to]), () => firstPhotos(db, profileId, [to]), () => amongFirst(db, profileId, inspirationId),
    () => refusedElsewhere(db, profileId, reaction));
  const own = materials.get(inspirationId), earlier = materials.get(to);
  if (!own || !earlier || !maySayTogether(own, earlier) || isRefused(reaction.line, no)) return null;
  const why = lineOverEarlier(own, earlier, reaction.line, early);
  const save = why ? asShown(earlier, photos.get(to) ?? null) : null;
  return save && why ? { save: litBeside(own, earlier, save, why, reaction.standsOn), why, own: { words: shownWords(own) } } : null;
}

/** The stored words a save's line would be shown as now: the line over an earlier
    save, else the thought alone, else the open question. Null: none of it stands. */
export async function saysNow(db: Db, profileId: string, inspirationId: string, reaction: StoredLine & { connectsTo: readonly string[]; ask: { question: string } | null }): Promise<string | null> {
  return (await readSaveLink(db, profileId, inspirationId, reaction))?.why ?? await standingThought(db, profileId, inspirationId, reaction) ?? reaction.ask?.question ?? null;
}

/** Earlier saves nearest this one by stored vectors, strongest first; null
    while this save's own vector is not made yet. */
export async function nearest(db: Db, profileId: string, inspirationId: string, savedBefore: Date, ground?: Awaited<ReturnType<typeof placeByMeaning>>): Promise<string[] | null> {
  const { policy, vector } = ground ?? await placeByMeaning(db, profileId, inspirationId);
  return vector ? (await findRelatedInspirations(db, { profileId, inspirationId, embedding: vector.embedding, model: vector.model, policy, savedBefore })).map((row) => row.id) : null;
}
/** What a nearest search starts from: the profile's policy, and this save's own vector in its space. */
async function placeByMeaning(db: Db, profileId: string, inspirationId: string) {
  const [policy, vectors] = await together(() => readEmbeddingIndexPolicy(db, profileId), () => db.select({ embedding: inspirationEmbeddings.embedding, model: inspirationEmbeddings.model }).from(inspirationEmbeddings)
    .where(and(eq(inspirationEmbeddings.profileId, profileId), eq(inspirationEmbeddings.inspirationId, inspirationId),
      eq(inspirationEmbeddings.inputScope, 'personal'))));
  return { policy, vector: vectors.find((row) => row.model === policy.activeSpace) };
}

/**
 * ═══ THE CHEAP CHECK, BEFORE ANY MODEL ANSWERS (founder, 2026-12-26: "Light
 * while it looks, but also if it found nothing, make clear what happened.
 * Also the light should make clear what its trying to do ... But i dont want
 * to kill those expectations and anticipation with nothing found every
 * time") ═══
 * The earlier saves nearest this one by meaning, from before this sitting
 * (`SAME_SITTING_MINUTES`), a few at most, the best placed first (`linkTier`:
 * an old one before a same-day one). Stored vectors only, no model.
 *
 *   null  not known yet: this save's meaning is not read. Nothing is shown.
 *   []    nothing like it: the web says so at once, with no lights, because
 *         there is nothing to look through.
 *   some  the web shows them passing while the line is written, and the
 *         looking ends in the first of them whatever the model says.
 */
export async function readLinkCandidates(db: Db, profileId: string, inspirationId: string): Promise<CloseSave[] | null> {
  return (await readLooking(db, profileId, inspirationId)).candidates;
}

/**
 * ═══ THE PAIR FIRST, THE SENTENCE WHEN IT IS READY (lead, 2026-12-27) ═══
 * The cheap check with what a screen needs to draw the pair before any line
 * exists: the candidates, each with the words it shares with the new save
 * lit (`shared-words.ts`, by code alone: there is no line yet), the new save
 * in the words those spans index, and the first candidate as the link the
 * looking ends in if no line stands (`link_only`), with whether it keeps a
 * promise. Stored vectors and the two saves' own words; no model.
 */
export interface Looking { candidates: CloseSave[] | null; /** One of their first: looked at with the ones before (`comparesNow`). */ comparing: boolean; own: OwnShown | null; link: { save: CloseSave; why: null; keptPromise?: true } | null;
  /** Something of theirs is near it, this sitting's included, shown or not: among the newest five hundred the scan reads. */ near: boolean }

export async function readLooking(db: Db, profileId: string, inspirationId: string): Promise<Looking> {
  const [[own], ground, mine, earlier] = await together(() => inMemory(db, profileId, inspirationId), () => placeByMeaning(db, profileId, inspirationId),
    () => loadSaveMaterials(db, profileId, [inspirationId]), () => earlierSaves(db, profileId, inspirationId));
  const made = mine.get(inspirationId), readable = Boolean(own && made && !saysNothing(made) && !isTender(made)), comparing = readable && comparesNow(earlier, made?.broughtIn);
  const nothing = (candidates: CloseSave[] | null, near = false): Looking => ({ candidates, comparing, own: null, link: null, near });
  if (!own || !made || !readable) return nothing(null);
  const { policy, vector } = ground;
  if (!vector) return nothing(null);
  /* Each side has its own few, so a run of saves from this sitting cannot
     crowd every earlier one out of the nearest. */
  const { before, since } = await findRelatedEachSide(db, { profileId, inspirationId, embedding: vector.embedding, model: vector.model, policy }, new Date(own.createdAt.getTime() - SAME_SITTING_MINUTES * 60_000 + 1));
  const ids = before.map((row) => row.id), near = before.length + since.length > 0;
  if (!ids.length) return nothing([], near);
  /* WAKA lifts these by itself: never one of what it leaves alone (`tender.ts`). */
  const [materials, photos] = await Promise.all([loadLiftable(db, profileId, ids), firstPhotos(db, profileId, ids)]);
  const candidates = eachOnce(ids.flatMap((id, at) => {
    const save = materials.get(id), tier = save ? linkTier({ savedAt: save.createdAt, sharesSignal: null }, own.createdAt) : null;
    const shown = save && tier !== null ? asShown(save, photos.get(id) ?? null) : null;
    return shown ? [{ shown: litBeside(made, save!, shown, null), tier: tier!, at }] : [];
  }).sort((a, b) => a.tier - b.tier || a.at - b.at), (row) => wordsAlone(row.shown)).slice(0, CLOSE_SAVES_SHOWN).map((row) => row.shown);
  /* What the looking may end in, with no line: `judgedNo`. */
  const first = candidates.find(row => judgedNo(made, materials.get(row.id)!));
  if (!first) return nothing(candidates, near);
  return { candidates, comparing, near, own: { words: shownWords(made) },
    link: { save: first, why: null, ...(await promiseKept(db, profileId, inspirationId, first.id) ? { keptPromise: true as const } : {}) } };
}

/**
 * ═══ WHAT THE MOMENT AFTER A SAVE COMES TO (founder, 2026-12-26) ═══
 * One of three, or nothing known:
 *
 *   link_with_why   the earlier save, and the one line held to both saves;
 *   link_only       the nearest earlier save alone, when no line stood (the
 *                   model said nothing usable, or was never reached): it is
 *                   really the nearest, and the person judges with their
 *                   own eyes;
 *   first_of_kind   nothing like it among their newest saves, this sitting's
 *                   too (`findRelatedEachSide`). Not said since 2026-12-29, only
 *                   known: one that comes back to it says so (`promiseKept`);
 *   null            its meaning was never read, it says too little to be a
 *                   kind of anything, or only this sitting holds one like
 *                   it: nothing can be said.
 */
export type SaveMomentOutcome = 'link_with_why' | 'link_only' | 'first_of_kind';
/** `keptPromise`: the earlier save was the first of its kind, and this is the save that comes back to it. */
export interface SaveMoment { outcome: SaveMomentOutcome | null; link: { save: CloseSave; why: string | null; keptPromise?: true } | null;
  /** The save itself, in the words `link.save.ownLit` indexes. Only with a link. */
  own?: OwnShown }

export async function readSaveMoment(db: Db, profileId: string, inspirationId: string, reaction: StoredLine & { connectsTo: readonly string[] } | null): Promise<SaveMoment> {
  const held = await readSaveLink(db, profileId, inspirationId, reaction);
  if (held) {
    const { own, ...link } = held;
    return { outcome: 'link_with_why', link: await promiseKept(db, profileId, inspirationId, link.save.id) ? { ...link, keptPromise: true as const } : link, own };
  }
  const looking = await readLooking(db, profileId, inspirationId);
  if (!looking.candidates) return { outcome: null, link: null };
  if (looking.link) return { outcome: 'link_only', link: looking.link, ...(looking.own ? { own: looking.own } : {}) };
  /* A bare word is not a kind of anything (2026-12-28), so nothing comes back to it. */
  const own = (await loadSaveMaterials(db, profileId, [inspirationId])).get(inspirationId);
  if (own && !own.attachments.length && oneWord(own.text)) return { outcome: null, link: null };
  /* THE LOOKING LEFT OUT THIS SITTING, SO IT CANNOT CALL THIS A FIRST
     (2026-12-28, walking a new student's first minutes: two thoughts on one
     thing, ten minutes apart, and the second was called the first of its kind).
     The same scan saw this sitting's too (the newest five hundred of theirs, as
     every search here). One made this sitting is still never shown as a link:
     there is just nothing to say. */
  return { outcome: looking.near ? null : 'first_of_kind', link: null };
}

/**
 * ═══ THE PROMISE KEPT (founder, 2026-12-26; `save-moment.ts`) ═══
 * True when the earlier save's own stored moment (`save_moments`) was
 * `first_of_kind`, whether or not a line was ever written for it, and no
 * OTHER save has already been shown as the one that kept it: said once, so
 * it stays a moment and never becomes a mark on that save. Both reads are
 * the person's own rows only; the earlier save is one this read already
 * found among their saves in memory, so a deleted or left-out save has no
 * link and no payoff.
 */
async function promiseKept(db: Db, profileId: string, inspirationId: string, earlierId: string): Promise<boolean> {
  const [[first], [taken]] = await together(() => db.select({ id: saveMoments.inspirationId }).from(saveMoments)
    .where(and(eq(saveMoments.profileId, profileId), eq(saveMoments.inspirationId, earlierId), eq(saveMoments.outcome, 'first_of_kind'))).limit(1),
    () => db.select({ id: saveMoments.inspirationId }).from(saveMoments)
    .where(and(eq(saveMoments.profileId, profileId), ne(saveMoments.inspirationId, inspirationId),
      eq(saveMoments.linkedId, earlierId), eq(saveMoments.kept, true))).limit(1));
  return Boolean(first) && !taken;
}
