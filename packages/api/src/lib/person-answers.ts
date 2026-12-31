/**
 * ═══ THE PERSON'S ANSWERS STEER WHAT IS WRITTEN NEXT (founder, 2026-12-26) ═══
 *
 * "We did a lot of explorations on creating the top of minds but why are
 * they still not wow-inducing?" One reason: a person's answers are the only
 * ground truth in the system, and they changed almost nothing downstream.
 * A "not quite" reached the writer as one unlabelled line among twenty
 * verdicts; a dismissal reached nobody but an exact-wording check; neither
 * moved which signals or which pair of saves the next line is built on.
 *
 * This module reads the person's OWN answers about lines of their top of
 * mind, once per refresh, and hands them to three places:
 *
 *   SELECTION   a signal or a save that stood under a line they said no to
 *               in the last `ANSWER_WINDOW_DAYS` is down-weighted. Never
 *               excluded: fading never deletes, and the person may be wrong
 *               about a line without being wrong about the save. One that
 *               also stood under a line they accepted or corrected is not
 *               penalised at all.
 *   THE WRITER  their latest corrections as before -> after pairs, and the
 *               lines they said no to, in one bounded block with what was
 *               already said (`renderPersonAnswers`). No model call is added.
 *   THE GATE    a newly written entry that is a near-paraphrase of a line
 *               they said no to is refused in code (`paraphrasesRefusedLine`)
 *               and repaired by the writer's one existing retry.
 *
 * WHAT COUNTS AS AN ANSWER, read from rows that already exist (no migration):
 *   said no     the entry is dismissed in the live reading
 *               (`top_of_mind_entries.dismissed_at`), or their latest verdict
 *               on that wording is `not_true` (`feedback`).
 *   corrected   their latest verdict on that wording carries their own words
 *               (`feedback.correction_text`; home's "Not quite" files it as
 *               `partly`). The line is the "before", their words the "after".
 *               A pattern home said in the first line's place (`states`) is a
 *               line here too: put right, it is a correction like any other.
 *   accepted    their latest verdict is `true`, or the entry is kept in the
 *               live reading (locked or pinned).
 * The latest answer on a wording wins, so restoring a dismissed line or
 * saying yes after a no lifts the penalty at the next refresh.
 *
 * WHAT EACH ANSWER DOES TO THE LINE ITSELF (founder, 2026-12-26: a person
 * who says "yes, that's me" and then watches the line get replaced has been
 * punished for the best answer they can give):
 *   no          the line is rewritten: it is never held, and never said again.
 *   corrected   the line is rewritten using their words, once from the same
 *               saves (`goBack`); when no line good enough comes of it,
 *               home crosses it out and says their words (`theirWordsFor`).
 *   yes         THE LINE HOLDS. A plain `true` on the live lead keeps that
 *               sentence where it is for up to `ACCEPTED_LEAD_HOLD_MAX_DAYS`
 *               from the yes; later refreshes may write the entries under
 *               it, never replace it (`acceptedLeadHold`, read by the
 *               refresh). It lets go sooner when a save it was written from
 *               is deleted or left out, or when they answer it again with a
 *               no, a correction, a dismissal or an edit.
 *
 * ONLY THIS PERSON'S ANSWERS, EVER. Every row is read through
 * `feedback.profile_id` AND the owning reading's `top_of_minds.profile_id`;
 * a verdict filed by anyone else, or about anyone else's line, cannot match.
 * Words leave for the model only while the line's support still stands
 * (`personalEntryReadable`, the rule the earlier verdict block used) and
 * every save it was written from still exists and is in memory. Ids used
 * for weighting never leave the process.
 */
import { and, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm';

import { askedBefore, feedback, hunches, inspirations, lineReactions, saveReactions, signals, tonightLines, topOfMindEntries, topOfMindEntrySignals, topOfMinds } from '../db/index.js';
import { askedBeforeAvailable } from './asked-before-flag.js';
import type { getDb } from './db.js';
import { feedbackWordingCurrent } from './feedback-revisions.js';
import type { SupportedLocale } from './locales.js';
import { personalEntryReadable, personalSignalReadable } from './personal-output.js';
import { fence } from './prompt-fence.js';
import { answerLineKey, SAME_SENTENCE_MIN_WORDS } from '../../../web/src/lib/same-thought.js';
import { beingRead, noneTender, notTender, reactionSayable } from './tender.js';
import { readingWords, sameStem } from './top-of-mind-quality.js';

/* Home asks the same of what it says (`just-refused`), so the rule lives there. */
export { answerLineKey, isTheSameSentence } from '../../../web/src/lib/same-thought.js';

type Db = Pick<ReturnType<typeof getDb>, 'select'>;

/** How long an answer about a line steers what is chosen and written. After
 * it the answer is still stored; it only stops weighing. A first choice,
 * not calibrated on real people. */
export const ANSWER_WINDOW_DAYS = 30;
/** How long a yes holds the lead it was said to, counted from the yes. Twice
 * `COLLISION_HOLD_MAX_DAYS` (7), the longest an UNANSWERED lead may be held:
 * an accepted line has earned more than one nobody answered. It is also the
 * line this code already draws for "recent" (`COMEBACK_MAX_RETURN_AGE_DAYS`),
 * and it must stay inside `ANSWER_WINDOW_DAYS`, the only span a yes is read
 * in. Not longer, because a top of mind that cannot move for a month has
 * stopped being about now. A first choice, not calibrated on real people. */
export const ACCEPTED_LEAD_HOLD_MAX_DAYS = 14;
/** How many corrections, and how many refused lines, the writer is shown. */
export const ANSWER_PROMPT_LINES = 3;
/** How many refused lines the paraphrase gate compares a new entry against. */
export const ANSWER_GATE_LINES = 12;
/** Characters of one line, or one answer, shown to the writer. */
export const ANSWER_LINE_CHARS = 240;
/** Selection score factor for a signal that stood under a refused line. Milder
 * than `SELECTION_DISPUTED_MULTIPLIER` (0.4): the person refused a sentence,
 * not the signal itself. */
export const SELECTION_REFUSED_LINE_MULTIPLIER = 0.7;
/** Lead-pair score factor for each save of the pair that stood under a refused line. */
export const COLLISION_REFUSED_SAVE_WEIGHT = 0.5;
/** A new entry is a paraphrase of a refused line when at least this share of
 * the shorter one's concrete words is in the other... */
export const REFUSED_PARAPHRASE_MIN_OVERLAP = 0.7;
/** ...and at least this many concrete words are shared. */
export const REFUSED_PARAPHRASE_MIN_SHARED = SAME_SENTENCE_MIN_WORDS;

const MS_PER_DAY = 24 * 60 * 60 * 1000;
/** Rows read per refresh; newest first, so the window's latest answers always fit. */
const ANSWER_ROWS = 200;

export interface PersonAnswers {
  /** Newest first, at most `ANSWER_PROMPT_LINES`: the line, and what they said is closer. */
  corrections: Array<{ before: string; after: string }>;
  /** Lines they said no to, newest first, at most `ANSWER_GATE_LINES`. */
  refused: string[];
  /** Signals cited by a refused line, and by no accepted one or one put right since. Ids only. */
  refusedSignalIds: ReadonlySet<string>;
  /** Saves a refused line was written from, and no accepted one or one put right since. Ids only. */
  refusedSaveIds: ReadonlySet<string>;
  /** Lines whose latest answer is a plain yes (`true`, no words of their own),
   * newest first, with when they said it. Compared in code only (the hold);
   * never sent to a model. */
  affirmed: ReadonlyArray<{ body: string; at: Date }>;
  /** What WAKA said of one inspiration, of an old question, of a day, or guessed, that they
   * felt was them (`line-reactions.ts`), newest first. No line of a reading: its yes holds it. */
  agreed?: readonly string[];
  /** The newest correction, with what its line was written from: the next
   * writing goes back there once (`findLeadCollision`). */
  goBack: { before: string; at: Date; saveIds: readonly string[]; signalIds: readonly string[] } | null;
  /** Every line and pattern they put right with "Not quite" and their own words, newest first (`putRight`). */
  corrected: readonly CorrectedLine[];
}
export interface CorrectedLine { kind: 'line' | 'signal'; id: string; before: string; after: string; at: Date; signalIds: readonly string[];
  /** What it was written from; for a pattern, every save under it. */
  saveIds: readonly string[] }

export const NO_ANSWERS: PersonAnswers = { corrections: [], refused: [], refusedSignalIds: new Set(), refusedSaveIds: new Set(), affirmed: [], goBack: null, corrected: [] };

/**
 * THE CODE GATE, pure. True when `text` says a refused line again: the same
 * wording, or a near-paraphrase by the reading gates' own word comparison
 * (`readingWords` drops abstractions and function words, `sameStem` absorbs
 * inflections and Korean particles). Overlap is measured on the shorter of
 * the two, so padding a refused line with new words does not launder it.
 * A line in another script than the text shares no words and never matches:
 * that case is left to the writer's instruction.
 */
export function paraphrasesRefusedLine(text: string, refused: readonly string[]): boolean {
  if (!refused.length) return false;
  const key = answerLineKey(text);
  const words = [...new Set(readingWords(text))];
  return refused.some(line => {
    if (answerLineKey(line) === key) return true;
    const own = [...new Set(readingWords(line))];
    const [shorter, longer] = words.length <= own.length ? [words, own] : [own, words];
    if (shorter.length < REFUSED_PARAPHRASE_MIN_SHARED) return false;
    const shared = shorter.filter(word => longer.some(other => sameStem(word, other))).length;
    return shared >= REFUSED_PARAPHRASE_MIN_SHARED && shared / shorter.length >= REFUSED_PARAPHRASE_MIN_OVERLAP;
  });
}

/**
 * TRUE WHEN `text` ONLY SAYS THEIR OWN CORRECTION BACK (first-week audit,
 * 2026-12-28). Measured on the new line's own concrete words, so a line that
 * uses what they said and brings something of the saves to it is not one.
 */
export function onlySaysTheirWords(text: string, theirs: readonly string[]): boolean {
  const key = answerLineKey(text), words = [...new Set(readingWords(text))];
  return theirs.some(line => {
    if (answerLineKey(line) === key) return true;
    const own = [...new Set(readingWords(line))];
    const shared = words.filter(word => own.some(other => sameStem(word, other))).length;
    return shared >= 2 && shared / words.length >= REFUSED_PARAPHRASE_MIN_OVERLAP;
  });
}

type Standing = 'refused' | 'corrected' | 'accepted';

/**
 * The person's answers about their own top-of-mind lines inside the window.
 * Reads only; four bounded queries and one membership check. `now` is the
 * refresh's clock. `since` is how far back an answer is read: the window,
 * unless a caller asks what they ever said (`hidden-lines.ts`).
 */
export async function loadPersonAnswers(db: Db, profileId: string, now: Date,
  since = new Date(now.getTime() - ANSWER_WINDOW_DAYS * MS_PER_DAY)): Promise<PersonAnswers> {
  /* Verdicts: the person's own (feedback.profile_id), about a line of their
     own reading (top_of_minds.profile_id), still bound to the words they
     judged (target_revision), newest first. */
  const verdicts = await db.select({ entryId: topOfMindEntries.id, body: topOfMindEntries.body, groundSaveIds: topOfMindEntries.groundSaveIds,
    value: feedback.value, correction: feedback.correctionText, at: feedback.createdAt })
    .from(feedback)
    .innerJoin(topOfMindEntries, eq(topOfMindEntries.id, feedback.targetId))
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(feedback.profileId, profileId), eq(topOfMinds.profileId, profileId), eq(feedback.targetType, 'top_of_mind_entry'),
      sql`coalesce(${feedback.targetRevision}, 1) = ${topOfMindEntries.bodyRevision}`, gte(feedback.createdAt, since)))
    .orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(ANSWER_ROWS);
  /* Entry state lives on the live reading only: an older version's row keeps
     a dismissal the person has since taken back. */
  const live = await db.select({ entryId: topOfMindEntries.id, body: topOfMindEntries.body, groundSaveIds: topOfMindEntries.groundSaveIds,
    dismissedAt: topOfMindEntries.dismissedAt, lockedAt: topOfMindEntries.lockedAt, pinnedAt: topOfMindEntries.pinnedAt })
    .from(topOfMindEntries).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), eq(topOfMinds.status, 'live'),
      sql`(${topOfMindEntries.dismissedAt} IS NOT NULL OR ${topOfMindEntries.lockedAt} IS NOT NULL OR ${topOfMindEntries.pinnedAt} IS NOT NULL)`));

  interface Line { key: string; body: string; entryId: string; standing: Standing; after: string | null; at: Date; saveIds: string[];
    /** When they said a plain yes to these words, if that is still their latest answer. */
    yesAt: Date | null;
    /** A pattern said in the first line's place, and every save under it. */
    under?: string[]; value?: string }
  const lines = new Map<string, Line>();
  const savesOf = (value: unknown) => Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : [];
  // The latest verdict on a wording wins: rows arrive newest first.
  for (const row of verdicts) {
    const key = answerLineKey(row.body);
    if (!key || lines.has(key)) continue;
    const after = row.correction?.trim() || null;
    const standing: Standing | null = row.value === 'not_true' ? 'refused' : after ? 'corrected' : row.value === 'true' ? 'accepted' : null;
    // A bare "partly" says neither yes nor no; it still settles which verdict is latest.
    lines.set(key, { key, body: row.body, entryId: row.entryId, standing: standing ?? 'accepted', after, at: row.at, saveIds: savesOf(row.groundSaveIds),
      yesAt: standing === 'accepted' ? row.at : null, value: row.value });
  }
  /* What the live reading says now outranks an older verdict on the same
     words: a dismissal is a no, a kept line is a yes. */
  for (const row of live) {
    const key = answerLineKey(row.body);
    if (!key) continue;
    if (row.dismissedAt !== null) {
      if (row.dismissedAt < since) { lines.delete(key); continue; }
      const earlier = lines.get(key);
      lines.set(key, { key, body: row.body, entryId: row.entryId, standing: 'refused', after: earlier?.after ?? null, at: row.dismissedAt, saveIds: savesOf(row.groundSaveIds), yesAt: null });
    } else if (lines.get(key)?.standing !== 'corrected') {
      // Kept words they also corrected stay a correction: the pair is still worth showing.
      lines.set(key, { key, body: row.body, entryId: row.entryId, standing: 'accepted', after: null, at: row.lockedAt ?? row.pinnedAt ?? now, saveIds: savesOf(row.groundSaveIds),
        yesAt: lines.get(key)?.yesAt ?? null });
    }
  }
  /* A PATTERN THEY PUT RIGHT IS A LINE THEY PUT RIGHT (2026-12-29). Home says one
     when every line asks. Its yes and its no already weigh on the pattern itself;
     what they said is closer reached the writer as one verdict among twenty. */
  const signalVerdicts = await db.select({ id: signals.id, statement: signals.statement, value: feedback.value, correction: feedback.correctionText, at: feedback.createdAt,
    under: sql<string[]>`ARRAY(SELECT proof.inspiration_id::text FROM signal_evidence proof WHERE proof.signal_id = ${signals.id} AND proof.profile_id = ${profileId}::uuid AND proof.owner_profile_id = ${profileId}::uuid)` })
    .from(feedback).innerJoin(signals, and(eq(signals.id, feedback.targetId), eq(signals.profileId, profileId)))
    .where(and(eq(feedback.profileId, profileId), eq(feedback.targetType, 'signal'), feedbackWordingCurrent(), gte(feedback.createdAt, since),
      isNull(signals.lockedAt), personalSignalReadable(profileId)))
    .orderBy(desc(feedback.createdAt), desc(feedback.id)).limit(ANSWER_ROWS);
  const answeredSignals = new Set<string>();
  for (const row of signalVerdicts) {
    if (answeredSignals.has(row.id)) continue;
    answeredSignals.add(row.id);
    const key = answerLineKey(row.statement), after = row.correction?.trim(), said = lines.get(key);
    if (!key || row.value !== 'partly' || !after || said && said.at > row.at) continue;
    lines.set(key, { key, body: row.statement, entryId: row.id, standing: 'corrected', after, at: row.at, saveIds: [], yesAt: null, under: row.under, value: row.value });
  }
  if (lines.size === 0) return NO_ANSWERS;

  const all = [...lines.values()].sort((a, b) => b.at.getTime() - a.at.getTime() || (a.entryId < b.entryId ? -1 : 1));
  const entryIds = all.map(line => line.entryId);
  const cited = await db.select({ entryId: topOfMindEntrySignals.entryId, signalId: topOfMindEntrySignals.signalId }).from(topOfMindEntrySignals)
    .innerJoin(topOfMindEntries, eq(topOfMindEntries.id, topOfMindEntrySignals.entryId))
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), inArray(topOfMindEntrySignals.entryId, entryIds)));
  const signalsOf = new Map<string, string[]>();
  for (const row of cited) {
    if (!row.signalId) continue;
    const list = signalsOf.get(row.entryId);
    if (list) list.push(row.signalId); else signalsOf.set(row.entryId, [row.signalId]);
  }

  for (const line of all) if (line.under) signalsOf.set(line.entryId, [line.entryId]);

  /* Down-weighted: under a refused line, and under no accepted one, nor one put right
     SINCE. A line written from the saves they went back to, and refused, is the newest
     word on those saves: the correction before it no longer speaks for them. */
  const refusedLines = all.filter(line => line.standing === 'refused');
  const weighed = (idsOf: (line: Line) => readonly string[]) => new Set(refusedLines.flatMap(no => idsOf(no).filter(id =>
    !all.some(line => (line.standing === 'accepted' || line.standing === 'corrected' && line.at > no.at) && idsOf(line).includes(id)))));
  const refusedSignalIds = weighed(line => signalsOf.get(line.entryId) ?? []);
  const refusedSaveIds = weighed(line => line.saveIds);

  /* WHICH WORDS MAY LEAVE. A line is shown to the writer (and compared by
     the gate) only while its support stands or the person kept it, and
     every save it was written from is still theirs and still in memory. */
  const worded = all.filter(line => line.standing === 'refused' || (line.standing === 'corrected' && line.after));
  const readable = worded.length ? new Set((await db.select({ id: topOfMindEntries.id }).from(topOfMindEntries)
    .innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(topOfMinds.profileId, profileId), inArray(topOfMindEntries.id, worded.map(line => line.entryId)),
      personalEntryReadable(profileId)))).map(row => row.id)) : new Set<string>();
  const groundIds = [...new Set(worded.flatMap(line => line.saveIds))];
  const standingSaves = groundIds.length ? new Set((await db.select({ id: inspirations.id }).from(inspirations)
    .where(and(eq(inspirations.profileId, profileId), inArray(inspirations.id, groundIds), isNull(inspirations.memoryExcludedAt), notTender(), sql`NOT ${beingRead()}`))).map(row => row.id)) : new Set<string>();
  const sayable = worded.filter(line => (line.under || readable.has(line.entryId)) && line.saveIds.every(id => standingSaves.has(id)));

  const back = sayable.find(line => line.standing === 'corrected');
  return {
    goBack: back ? { before: back.body, at: back.at, saveIds: back.saveIds, signalIds: signalsOf.get(back.entryId) ?? [] } : null,
    corrected: sayable.flatMap(line => line.standing === 'corrected' && line.after && line.value === 'partly' ? [{ kind: line.under ? 'signal' as const : 'line' as const, id: line.entryId,
      before: line.body, after: line.after, at: line.at, saveIds: line.under ?? line.saveIds, signalIds: signalsOf.get(line.entryId) ?? [] }] : []),
    corrections: sayable.filter(line => line.after).slice(0, ANSWER_PROMPT_LINES).map(line => ({ before: line.body, after: line.after! })),
    refused: sayable.filter(line => line.standing === 'refused').slice(0, ANSWER_GATE_LINES).map(line => line.body),
    refusedSignalIds, refusedSaveIds,
    affirmed: all.flatMap(line => line.yesAt ? [{ body: line.body, at: line.yesAt }] : []),
  };
}

/** Why an accepted lead is, or is no longer, held. Labels only: safe for the trace. */
export type AcceptedLeadHold =
  | { status: 'held'; days: number; maxDays: number }
  | { status: 'released'; reason: 'ground_save_gone' | 'max_age' | 'support_gone'; days: number; maxDays: number };

/**
 * SAYING YES TO THE LEAD HOLDS IT, pure. `lead` is the standing reading's
 * first visible line as the machine wrote it (a line the person edited,
 * pinned or dismissed is theirs already and never reaches here), with the
 * saves it was written from and which of those still stand (exist, and are
 * in memory). Null when they have not said a plain yes to these words: the
 * latest answer on a wording wins, so a later no or correction ends the hold
 * by no longer being a yes.
 */
export function acceptedLeadHold(lead: { body: string; groundSaveIds: readonly string[]; standingSaveIds: ReadonlySet<string>; supported: boolean } | null,
  answers: Pick<PersonAnswers, 'affirmed'>, now: Date): AcceptedLeadHold | null {
  if (!lead) return null;
  const key = answerLineKey(lead.body);
  const yes = answers.affirmed.find(line => answerLineKey(line.body) === key);
  if (!yes) return null;
  const days = Math.max(0, Math.floor((now.getTime() - yes.at.getTime()) / MS_PER_DAY));
  const base = { days, maxDays: ACCEPTED_LEAD_HOLD_MAX_DAYS };
  if (now.getTime() - yes.at.getTime() >= ACCEPTED_LEAD_HOLD_MAX_DAYS * MS_PER_DAY) return { status: 'released', reason: 'max_age', ...base };
  if (lead.groundSaveIds.some(id => !lead.standingSaveIds.has(id))) return { status: 'released', reason: 'ground_save_gone', ...base };
  if (!lead.supported) return { status: 'released', reason: 'support_gone', ...base };
  return { status: 'held', ...base };
}

const clip = (text: string) => { const flat = text.replace(/\s+/gu, ' ').trim(); return flat.length > ANSWER_LINE_CHARS ? `${flat.slice(0, ANSWER_LINE_CHARS - 1)}…` : flat; };

/** The labels of the two halves of a correction, in the language the person reads. */
const CORRECTION_LABELS: Record<SupportedLocale, { before: string; after: string }> = {
  'en-US': { before: 'you wrote', after: 'they answered' },
  'ko-KR': { before: '전에 쓴 문장', after: '이 사람이 고쳐 준 말' },
};

/**
 * ONE BLOCK FOR EVERYTHING ALREADY SAID AND ANSWERED. It extends the lead
 * writer's "already said" list rather than standing beside it: what was said
 * before, what they said no to, and how they corrected it are one subject.
 * Bounded: at most `COLLISION_RECENT_LEADS` earlier leads, `ANSWER_PROMPT_LINES`
 * refused lines and `ANSWER_PROMPT_LINES` corrections, each side clipped to
 * `ANSWER_LINE_CHARS`. Everything a person or a model wrote is fenced as data.
 * Returns '' when there is nothing to say.
 */
export function renderPersonAnswers(input: { alreadySaid?: readonly string[]; answers?: Pick<PersonAnswers, 'corrections' | 'refused' | 'agreed'>; locale: SupportedLocale }): string {
  const parts: string[] = [];
  const refused = (input.answers?.refused ?? []).slice(0, ANSWER_PROMPT_LINES);
  const corrections = (input.answers?.corrections ?? []).slice(0, ANSWER_PROMPT_LINES);
  // A line they answered is shown once, with its answer, not also as "already said".
  const answered = new Set([...refused, ...corrections.map(pair => pair.before)].map(answerLineKey));
  const alreadySaid = (input.alreadySaid ?? []).filter(line => !answered.has(answerLineKey(line)));
  if (alreadySaid.length) parts.push('Already said to this person. Never say any of these again, in these words or in others:\n' +
    fence('already said', alreadySaid.map(line => `- ${line}`).join('\n')));
  if (refused.length) parts.push('This person said no to these lines. Never say any of them again, and never a paraphrase of one:\n' +
    fence('they said no', refused.map(line => `- ${clip(line)}`).join('\n')));
  const agreed = (input.answers?.agreed ?? []).slice(0, ANSWER_PROMPT_LINES);
  if (agreed.length) parts.push('This person said these lines are true of them, newest first. Take them as known about the person and go on from them; do not say any of them again:\n' +
    fence('they said that is me', agreed.map(line => `- ${clip(line)}`).join('\n')));
  if (corrections.length) {
    const label = CORRECTION_LABELS[input.locale] ?? CORRECTION_LABELS['en-US'];
    parts.push('This person corrected these lines, newest first. Their answer is the truth about them and outranks your phrasing: ' +
      'never return to the first line, let what they answered change what you write, and write in the plain register their answer is written in.\n' +
      fence('they corrected', corrections.map(pair => `${label.before}: ${clip(pair.before)}\n${label.after}: ${clip(pair.after)}`).join('\n\n')));
  }
  return parts.join('\n');
}

/**
 * THE LINES THEY PUT RIGHT, AND THE WORDS THEY PUT THERE. For these wordings
 * of their own reading: what they last said was closer, when that is still
 * their latest answer. One read, by wording, because every version of a
 * reading writes its lines on new rows.
 */
export async function theirWordsFor(db: Db, profileId: string, rows: ReadonlyArray<{ body: string; lockedAt?: Date | null; pinnedAt?: Date | null }>): Promise<ReadonlyMap<string, string>> {
  const bodies = [...new Set(rows.filter(row => !row.lockedAt && !row.pinnedAt).map(row => row.body))];
  if (!bodies.length) return new Map();
  const said = await db.select({ body: topOfMindEntries.body, value: feedback.value, words: feedback.correctionText })
    .from(feedback).innerJoin(topOfMindEntries, eq(topOfMindEntries.id, feedback.targetId)).innerJoin(topOfMinds, eq(topOfMinds.id, topOfMindEntries.topOfMindId))
    .where(and(eq(feedback.profileId, profileId), eq(topOfMinds.profileId, profileId), eq(feedback.targetType, 'top_of_mind_entry'),
      inArray(topOfMindEntries.body, bodies), sql`coalesce(${feedback.targetRevision}, 1) = ${topOfMindEntries.bodyRevision}`))
    .orderBy(desc(feedback.createdAt), desc(feedback.id));
  const latest = new Map<string, (typeof said)[number]>();
  for (const row of said) if (!latest.has(row.body)) latest.set(row.body, row);
  return new Map([...latest].flatMap(([body, row]) => row.value === 'partly' && row.words?.trim() ? [[body, row.words.trim()] as const] : []));
}

/**
 * A THOUGHT ABOUT A SAVE THEY PUT RIGHT COUNTS AS A LINE THEY PUT RIGHT
 * (first-week audit, 2026-12-28): the writer reads it with the others, and
 * when that thought joined two saves, the next writing goes back to them once.
 */
export async function withSaveCorrections(db: Db, profileId: string, before: PersonAnswers, now: Date): Promise<PersonAnswers> {
  const agreed = await feltTrue(db, profileId, now), answers: PersonAnswers = agreed.length ? { ...before, agreed } : before;
  const rows = await db.select({ before: saveReactions.closerTo, after: saveReactions.closer, at: saveReactions.closerAt, id: saveReactions.inspirationId, joined: saveReactions.connectsTo })
    .from(saveReactions).innerJoin(inspirations, and(eq(inspirations.profileId, saveReactions.profileId), eq(inspirations.id, saveReactions.inspirationId)))
    .where(and(eq(saveReactions.profileId, profileId), isNull(inspirations.memoryExcludedAt), reactionSayable(profileId), gte(saveReactions.closerAt, new Date(now.getTime() - ANSWER_WINDOW_DAYS * MS_PER_DAY))))
    .orderBy(desc(saveReactions.closerAt)).limit(ANSWER_PROMPT_LINES);
  /* And of what answered a question from months ago (`asked-before.ts`). It joins no two inspirations to go back to. */
  const asked = !askedBeforeAvailable() ? [] : await db.select({ before: askedBefore.sentence, after: askedBefore.closer, at: askedBefore.closerAt, id: askedBefore.inspirationId })
    .from(askedBefore).where(and(eq(askedBefore.profileId, profileId), noneTender(profileId, sql`ARRAY[${askedBefore.inspirationId}]`), gte(askedBefore.closerAt, new Date(now.getTime() - ANSWER_WINDOW_DAYS * MS_PER_DAY))))
    .orderBy(desc(askedBefore.closerAt)).limit(ANSWER_PROMPT_LINES);
  rows.push(...asked.flatMap(row => row.id ? [{ ...row, id: row.id, joined: [] }] : []));
  rows.sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0));
  const said = rows.flatMap(row => row.before && row.after && row.at ? [{ ...row, before: row.before, after: row.after, at: row.at }] : []);
  if (!said.length) return answers;
  const joined = said.find(row => row.joined.length > 0), goBack = joined && (!answers.goBack || joined.at > answers.goBack.at)
    ? { before: joined.before, at: joined.at, saveIds: [joined.id, joined.joined[0]!], signalIds: [] } : answers.goBack;
  /* The newest of each, in turn: neither kind keeps the other out. */
  const mine = said.map(({ before, after }) => ({ before, after })), corrections: PersonAnswers['corrections'] = [];
  for (let at = 0; at < ANSWER_PROMPT_LINES; at += 1) corrections.push(...[answers.corrections[at], mine[at]].filter(row => row !== undefined));
  return { ...answers, corrections: corrections.slice(0, ANSWER_PROMPT_LINES), goBack };
}

/** "That is me", of what is no line of a reading. The next writer reads it, as WAKA says it will; never one resting on what it leaves alone. */
export async function feltTrue(db: Db, profileId: string, now: Date): Promise<string[]> {
  const told = askedBeforeAvailable() ? sql`(SELECT told.sentence FROM asked_before told WHERE told.profile_id = ${lineReactions.profileId} AND told.entry_id = ${lineReactions.askedEntryId} AND told.closer_at IS NULL AND ${noneTender(profileId, sql`ARRAY[told.inspiration_id]`)})` : sql`NULL::text`;
  const rows = await db.select({ line: sql<string | null>`coalesce(${saveReactions.line}, ${told}, ${tonightLines.body}, ${hunches.body})` }).from(lineReactions)
    .leftJoin(saveReactions, and(eq(saveReactions.profileId, lineReactions.profileId), eq(saveReactions.inspirationId, lineReactions.thoughtId), isNull(saveReactions.closerAt), reactionSayable(profileId)))
    .leftJoin(tonightLines, and(eq(tonightLines.id, lineReactions.nightId), noneTender(profileId, sql`${tonightLines.inspirationIds}`)))
    .leftJoin(hunches, and(eq(hunches.id, lineReactions.hunchId), noneTender(profileId, sql`${hunches.inspirationIds}`)))
    .where(and(eq(lineReactions.profileId, profileId), eq(lineReactions.kind, 'me'), sql`num_nonnulls(${lineReactions.thoughtId}, ${lineReactions.askedEntryId}, ${lineReactions.nightId}, ${lineReactions.hunchId}) = 1`,
      gte(lineReactions.createdAt, new Date(now.getTime() - ANSWER_WINDOW_DAYS * MS_PER_DAY)))).orderBy(desc(lineReactions.createdAt)).limit(ANSWER_PROMPT_LINES * 2);
  return rows.flatMap(row => row.line ? [row.line] : []).slice(0, ANSWER_PROMPT_LINES);
}
