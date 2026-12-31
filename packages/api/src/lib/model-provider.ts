/**
 * The seam between WAKA's generation pipeline and whichever model runs it.
 *
 * Two calls, one per generated layer:
 *
 *   extractSignalCandidates — layer 2, per inspiration. Reads one capture
 *     (its text, its reflections, its attachment enrichment) and proposes at
 *     most a handful of distilled statements, each grounded in a span it can
 *     quote. Matching, minting, and lifecycle are pure code downstream; the
 *     model's only job is to say what pattern this capture is evidence of.
 *
 *   synthesizeTopOfMind — layer 3, per refresh. Reads the profile's selected
 *     signals and the saves behind them, and returns the WHOLE artifact. The
 *     artifact is the unit: a model asked to patch entries has to reason
 *     about diffs it cannot see, and every incremental variant of this call
 *     in practice drifted into appending. The personal prompt no longer
 *     offers "nothing changed" (2026-11-28); a legacy `noChange` is still
 *     parsed as an advisory hint. `judgeTopOfMindCandidates` (optional) ranks
 *     and critiques candidate readings for the harness in
 *     lib/top-of-mind-harness.ts.
 *
 * Everything below the interface is deliberately shallow. Selection, ranking,
 * validation, versioning, and the lock rule live in lib/signal-match-or-mint.ts
 * and the lib/top-of-mind-* stage modules, where they are testable without a
 * model.
 */

import type { Named } from "../../../web/src/lib/line-does.js";
import type { ConversationPerspective, PrincipleType, TopOfMindEntryType } from "../db/index.js";
import type { SupportedLocale } from "./locales.js";
import {timeModelProvider} from './performance-stages.js';
import {configuredGenerationProvider,type GenerationProvider} from './model-routing.js';

// ---------------------------------------------------------------------------
// Layer 2 — signal candidate extraction
// ---------------------------------------------------------------------------

/** Machine-derived context about something the human saved, not typed. */
export interface AttachmentEnrichmentContext {
  kind: "page_body" | "image_description" | "audio_transcription";
  /** For a link, its hostname; for an image, its file name when known. */
  label: string | null;
  text: string;
}

/**
 * An earlier capture of the same profile, offered to extraction because its
 * vector sits near the current capture's. Context the model may CITE, never
 * material it may derive from alone: every statement must be grounded in the
 * current capture first, and a citation survives only with a verbatim quote
 * from this capture's own text, verified in code downstream.
 */
export interface RelatedInspirationContext {
  id: string;
  text: string;
  createdAt: Date;
}

export interface SignalCandidateExtractionInput {
  profileId: string;
  /** Statements come back in the profile owner's language, not the prompt's. */
  preferredLocale: SupportedLocale;
  inspiration: {
    id: string;
    text: string;
    /** "app" when the words are the human's, "agent" when an agent observed. */
    source: "app" | "agent";
    createdAt: Date;
    /** The question this capture answered (onboarding asks three), if any. */
    prompt?: string | null;
    /** The words in it the person pressed as what reached them, when it is a program's line. */
    pressed?: string | null;
  };
  /** The human's own answers — the strongest context a capture carries. */
  reflections: Array<{ question: string; answer: string }>;
  attachments: AttachmentEnrichmentContext[];
  /**
   * Categories this profile has already used.
   *
   * THE WHOLE DIFFERENCE BETWEEN A USEFUL ROW OF TABS AND A USELESS ONE.
   * Asked cold, a model names each capture with a fresh phrase, and fifty
   * saves become fifty categories of one — a filter where every option shows
   * you one thing, which is worse than no filter. Shown what already exists,
   * it reuses, and the vocabulary converges on the handful of things a person
   * actually keeps about.
   */
  existingCategories: string[];
  /**
   * Statements the profile already holds. Passed so the model can phrase a
   * candidate the same way it phrased the pattern before; the actual
   * match-or-mint decision is made by cosine distance, not by the model.
   */
  existingStatements: Array<{ id: string; statement: string }>;
  /** Nearest earlier captures by embedding, strongest first. Often empty. */
  relatedInspirations: RelatedInspirationContext[];
}

export interface SignalCandidate {
  statement: string;
  /** Why this capture is evidence of that pattern. */
  reason?: string;
  /** A verbatim span. Absent is honest; invented is not. */
  quote?: string;
  /**
   * Earlier captures that independently witness this same pattern — each an
   * id from `relatedInspirations` plus a verbatim span of THAT capture's text.
   * Code validates both halves: unknown ids are dropped, and a quote that is
   * not genuinely in the cited capture drops the citation with it.
   */
  relatedEvidence?: Array<{ inspirationId: string; quote: string }>;
}

export interface SignalCandidateExtractionResult {
  statements: SignalCandidate[];
  /** It speaks of something WAKA leaves alone (`tender.ts`). Null or absent: it did not answer. */
  tender?: boolean | null;
  /**
   * WHAT THIS CAPTURE IS ABOUT, in a word or two — or null when nothing fits.
   *
   * It rides on this call rather than getting one of its own because this
   * call already reads the whole capture, its reflections and its
   * attachments. A second model round-trip per save, to answer a smaller
   * question about material already in front of a model, would be paid on
   * the one act the product promises costs nothing.
   *
   * It is a fact about the CAPTURE (layer 1), not about the statements
   * (layer 2), which is why it sits beside `statements` rather than inside
   * one — a capture that yields no statement still has a subject.
   */
  category: string | null;
}

/** A separate, exhaustive question about existing links, not new discovery.
 * Only current material from one inspiration is supplied; related memories
 * cannot lend this inspiration support it does not have. */
export interface SignalSupportAssessmentInput {
  sources: Array<{ id: string; kind: "inspiration" | "reflection" | "attachment"; text: string }>;
  claims: Array<{ signalId: string; statement: string }>;
}

export interface SignalSupportAssessmentResult {
  assessments: Array<{
    signalId: string;
    verdict: "supported" | "unsupported" | "unresolved";
    sourceIds: string[];
  }>;
}

// ---------------------------------------------------------------------------
// Layer 3 — whole-artifact synthesis
// ---------------------------------------------------------------------------

export interface TopOfMindSynthesisSignal {
  id: string;
  statement: string;
  /** Current original inspiration IDs, deduplicated across signal citations. */
  inspirationIds?: string[];
  /** Personal selection may mix new interests and established patterns. */
  status?: 'active' | 'emerging';
  confidence: number;
  evidenceCount: number;
  lastEvidenceAt: Date | null;
  /**
   * Which member holds this signal — set only on group synthesis, where the
   * cross-member reading is the whole point. Never set on personal passes.
   */
  ownerName?: string;
  /**
   * Open contested pairs: ids of signals IN THIS SAME LIST that this one
   * pulls against, per the owner's unarbitrated record. Selection guarantees
   * both voices are present before either is marked, so every id here is
   * citable. Personal passes only — contested pairs are one person's.
   */
  contestedWithIds?: string[];
  /**
   * The pattern's life in time, worded — "held for 4 months; last fed 2
   * weeks ago", "returning after 5 weeks quiet", "new this week". Personal
   * passes set it; the prompt renders it so the synthesis can tell an
   * anchor from an arrival. English tokens by design: prompt-internal
   * metadata, while the Locale line governs what the artifact speaks.
   */
  timeShape?: string;
  /**
   * ACROSS TIME (insight goal, phase 4): the earliest and the latest save
   * behind this signal when they are 60 or more days apart, so the change
   * candidate can name what moved. Set only when distant groups are offered
   * and the change candidate will run; both saves are in `saves` (reserved
   * inside its budget), so the judge reads them too. Rendered only in the
   * change draft's prompt.
   */
  span?: {
    firstSavedAt: Date;
    latestSavedAt: Date;
    early?: { saveId: string };
    recent?: { saveId: string };
  };
}

/**
 * An entry the human has edited. It is sent so the model can build around it
 * — and it must come back byte-identical. The caller enforces that rather
 * than trusting it; see `countLockViolations` in
 * `lib/top-of-mind-synthesis.ts` for the check, and `assembleEntries` in the
 * same file for the copy that makes it true regardless.
 */
export interface TopOfMindLockedEntry {
  id: string;
  type: TopOfMindEntryType;
  body: string;
  belief: string | null;
  prompt: string | null;
  citedSignalIds: string[];
  /** Keep the person's wording without treating it as additional evidence. */
  supportChanged?: boolean;
}

/**
 * A verdict the person gave on something WAKA previously generated. Sent to
 * synthesis because a reader who says "this is not true" and is then shown
 * the same sentence again has been told their judgement does not count.
 */
export interface TopOfMindRecentFeedback {
  target: "signal" | "entry";
  /** What the verdict was about, so the model can recognise it. */
  about: string;
  value: "true" | "partly" | "not_true";
  /** The person's own words about what is wrong, when they gave any. */
  correction: string | null;
}

export interface TopOfMindSynthesisInput {
  profileId: string;
  preferredLocale: SupportedLocale;
  /** Ranked by the deterministic selector, strongest first. */
  signals: TopOfMindSynthesisSignal[];
  lockedEntries: TopOfMindLockedEntry[];
  /** The live artifact's generated entries, so "no change" is answerable. */
  currentEntries: Array<{
    type: TopOfMindEntryType;
    body: string;
    citedSignalIds: string[];
  }>;
  /** Newest first, bounded by the caller. */
  recentFeedback: TopOfMindRecentFeedback[];
  /**
   * THE PERSON'S OWN ANSWERS ABOUT EARLIER LINES (`lib/person-answers.ts`):
   * their latest corrections as before -> after pairs and the lines they
   * said no to, each bounded by the caller. Rendered in one block with the
   * lead's `alreadySaid`. Only ever this profile's own answers.
   */
  answers?: { corrections: Array<{ before: string; after: string }>; refused: string[] };
  /**
   * True when emerging signals are included, by cold-start backfill or the
   * bounded recent-focus allowance. Status is per signal; only forming
   * interests are tentative, not established patterns elsewhere in the read.
   */
  provisional: boolean;
  /**
   * Present when the artifact belongs to a group rather than a profile. The
   * signals then carry `ownerName`s, and the synthesis speaks in the group's
   * shared voice rather than to one person.
   */
  group?: { name: string; memberNames: string[] };
  /**
   * THE MATERIAL ITSELF. The supporting saves of the selected signals, each
   * rendered by `renderSaveMaterial` (bounded), newest and most cited first.
   * Signals are the index the entries cite; these are what the reading is
   * written from. Absent on legacy callers, which then read statements only.
   */
  saves?: Array<{ id: string; savedAt: Date; signalIds: string[]; material: string }>;
  /** Of `saves`, the ones nobody has judged yet (`tender-in-reading.ts`): the reply also says, by place in
   * this list from 1, which of them are to be left alone. Only the first draft of a reading carries it. */
  toJudge?: string[];
  /**
   * DISTANT SAVES THAT MEET (insight goal, phase 4): pairs and triads of
   * saves far apart in context or in time that share one concrete hook,
   * picked deterministically by `selectDistantGroups`. Every save named here
   * is also in `saves`; `signalIds` together cover all of them and are the
   * citations an entry built on the group uses. `reason` is prompt-internal.
   */
  distantGroups?: Array<{ saveIds: string[]; signalIds: string[]; reason: string }>;
  /**
   * Nothing new since the live reading was written: one write that may say
   * nothing meaningfully changed (`noChange`) and keep the reading.
   */
  maintain?: boolean;
  /**
   * THE SAVES THE LEAD IS WRITTEN FROM (founder, 2026-12-26): one pair of
   * the person's own saves, chosen by code before this call
   * (`lib/lead-collision.ts`). The lead is one sentence about the pull
   * between them, carrying a concrete detail from each, and cites exactly
   * `signalIds`. `hint` is one cited statement, a label only. `alreadySaid`
   * are the person's last leads, never to be said again. Absent: the lead is
   * written as before.
   */
  collision?: { saves: Array<{ id: string; material: string }>; signalIds: string[]; hint?: string; alreadySaid: string[];
    /** They put right a line written from these: written from them again, once. */
    back?: true };
  /** Harness only: the angle one candidate looks from first. */
  angle?: TopOfMindCandidateAngle;
  /**
   * Harness only: a draft to improve and the concrete reasons it fell short
   * (a judge's critique, or the publication checks' rejection reasons).
   */
  revision?: { draft: TopOfMindSynthesisEntry[]; reasons: string[];
    /** Phase 4: the angle of the draft being revised, so a change draft's revision keeps its span lines. */
    angle?: TopOfMindCandidateAngle };
}

export type TopOfMindCandidateAngle = 'cross_context' | 'tension' | 'change';

export interface TopOfMindSynthesisEntry {
  type: TopOfMindEntryType;
  body: string;
  belief?: string;
  prompt?: string;
  citedSignalIds: string[];
  /** What the sentence does, from the fixed list, in its writer's own word (`line-answers.ts`). */
  does?: Named;
}

export interface TopOfMindSynthesisResult {
  entries: TopOfMindSynthesisEntry[];
  /** Entries rejected by parsing, before publication validation can see them. */
  rejectedEntries?: number;
  /**
   * The model's read that the current artifact still holds. Advisory: the
   * caller decides, and records the decision either way.
   */
  noChange?: boolean;
  /** The saves the writer says its lead rests on. The caller checks every id. */
  leadSaveIds?: string[];
  /** Numbers of `toJudge`, from 1. Absent: it did not say, and nothing is judged. */
  leaveAlone?: number[];
}

/** Independent publication review, using only this profile's current sources. */
export interface TopOfMindReviewInput {
  preferredLocale: SupportedLocale;
  /** Evaluation-only comparison, disabled in ordinary refreshes pending the
   * novelty gate. Entries start with the proposal, then the current reading. */
  comparison?: { proposedCount: number };
  entries: Array<{
    type?: TopOfMindSynthesisEntry['type'];
    body: string;
    belief?: string | null;
    prompt?: string | null;
    inspirationIds: string[];
  }>;
  inspirations: Array<{ id: string; text: string; truncated: boolean }>;
}

export interface TopOfMindReviewResult {
  entries: Array<{
    index: number;
    languageMatches: boolean;
    grounded: boolean;
    synthesized: boolean;
    /** False when the entry would be true of most people who save anything:
     * a horoscope, not a reading (insight goal, phase 2). Absent counts as
     * specific, for verdicts recorded before the check existed. */
    specific?: boolean;
    supportingInspirationIds: string[];
    /** One short sentence naming what is wrong, when something is. It is
     * fed back to the writer on the one retry, never shown or logged. */
    problem?: string | null;
    /** Smallest opposite-reading set covering this entry's complete meaning.
     * [] means uncovered. Required on both sides during an evaluation. */
    coveredByIndices?: number[];
    /** Whether the opposite reading's first accepted entry alone covers it. */
    coveredByLeadingEntry?: boolean;
    /** Index of the specific leading entry the comparison actually saw. */
    leadingEntryIndex?: number;
  }>;
}

/**
 * The candidate judge: scores lead entries on the six things a reading that
 * lands does, and says concretely what each one gets wrong. Used twice per
 * refresh: to critique the candidates (its reasons drive one revision) and to
 * choose between the best candidate and its revision. Fact checks stay with
 * the publication reviewer; this call only ranks and critiques.
 */
export interface TopOfMindJudgeInput {
  preferredLocale: SupportedLocale;
  candidates: Array<{ body: string; belief?: string | null; prompt?: string | null; saveIds: string[] }>;
  saves: Array<{ id: string; material: string }>;
  /** The distant groups the writer was given, so a lead that explains one is
   * judged on what that pairing reveals (surprise, connection). */
  groups?: Array<{ saveIds: string[]; reason: string }>;
}

/** The most candidates one judge call scores. */
export const MAX_TOP_OF_MIND_JUDGE_CANDIDATES = 4;
export const TOP_OF_MIND_JUDGE_CRITERIA = ['next', 'stance', 'new', 'matters', 'evidenced', 'clear'] as const;
export type TopOfMindJudgeCriterion = (typeof TOP_OF_MIND_JUDGE_CRITERIA)[number];

export interface TopOfMindJudgeResult {
  candidates: Array<{
    index: number;
    /** 1..5 per criterion. */
    scores: Record<TopOfMindJudgeCriterion, number>;
    /** States an event, person, action or habit no save shows. */
    inventsFacts: boolean;
    /** False: not a sentence anyone would say, or not understood in one
     * reading. Never shown, whatever it scores (founder, 2026-12-28). */
    readsOnce?: boolean;
    /** Concrete, short: what to fix. Fed back to the writer, never logged. */
    reasons: string[];
  }>;
}

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Layer 2 — the merge judge
// ---------------------------------------------------------------------------

/** One meaning check for a candidate. The optional second statement is the
 * next eligible target in scan order after similarity ranking. */
export interface SignalMatchJudgementInput {
  preferredLocale: SupportedLocale;
  candidateStatement: string;
  existingStatement: string;
  alternativeStatement?: string;
}

/** A paired same/opposed verdict names its target (1 or 2). Single-target
 * callers retain the existing shape. Unusable replies are never independent. */
export type SignalMatchJudgement =
  | { relation: "independent" }
  | { relation: "same" | "opposed"; target?: 1 | 2 };

// ---------------------------------------------------------------------------
// Layer 4 — principles
// ---------------------------------------------------------------------------

/** One signal with its longevity stats, as distillation reads it. */
export interface PrincipleDistillSignal {
  id: string;
  statement: string;
  evidenceCount: number;
  firstEvidenceAt: Date | null;
  lastEvidenceAt: Date | null;
  tomAppearances: number;
  /** THE TIME AXIS (`signal-trajectory.ts`): separate stretches the signal
      was fed in, and how many times it came back after going quiet while
      the person kept saving other things. Endurance, not volume. */
  episodes?: number;
  returns?: number;
}

export interface DistillPrinciplesInput {
  profileId: string;
  firstPrinciple?: true;
  ordinaryAvailable?: true;
  preferredLocale: SupportedLocale;
  signals: PrincipleDistillSignal[];
  /** A first review may see bounded original app text tied to its selected signals. */
  firstSaveExcerpts?: Array<{ sourceNumber?: number; signalIds: string[]; text: string; partial: boolean;
    /** What the save is to them by their own words (`save-stance.ts`): a
        choice they made, what they mean to do, or something they admire. */
    stance?: 'did' | 'means' | 'admires' }>;
  /** The saves behind the offered signals, each rendered by
   * `renderSaveMaterial` (insight goal, phase 5): a principle is said in the
   * person's own nouns, so distillation reads what they saved. */
  saves?: Array<{ signalIds: string[]; material: string }>;
  /** Only on the one repair call: why the last candidates were refused,
   * built from controlled codes and the candidates' own offending words. */
  repair?: string[];
  /** The standing set — context for no-duplication; matching is the judge's job. */
  currentPrinciples: Array<{ id: string; statement: string; state: string;
    /** The person answered No to this proposal ("Is this you?"). It is not a
     * principle they hold: shown apart, as a sentence never to propose again. */
    refused?: boolean;
    /** The sentence the system wrote, when the person rewrote it in their own
     * words (`statement` is theirs): the proposer reads the pair to write
     * the next proposal in their register. */
    was?: string }>;
  /** Live top-of-mind entries — what a principle must generalize beyond, never echo. */
  currentEntries: Array<{ body: string }>;
}

export interface PrincipleCandidate {
  statement: string;
  type: PrincipleType;
  citedSignalIds: string[];
  directEvidence?: FirstPrincipleDirectEvidence;
  /** What the rule is chosen over, as the cited saves or signals show it;
   * null when they show no passed-over option and the rule stays one-sided.
   * Absent from replies written before the trade-off form (audit P0-5). */
  over?: string | null;
  /** An exception a cited save shows, or null. */
  unless?: string | null;
}

export interface FirstPrincipleDirectEvidence {
  sourceNumber: number;
  quote: string;
}

export interface DistillPrinciplesResult {
  candidates: PrincipleCandidate[];
}

export interface PrincipleGroundingInput {
  preferredLocale: SupportedLocale;
  signals: Array<{id:string;statement:string}>;
  candidates: Array<{id:string;statement:string;citedSignalIds:string[];firstPrinciple?:true;directEvidence?:FirstPrincipleDirectEvidence;
    /** The passed-over option the guide names, for the grounding check. */
    over?:string;unless?:string}>;
  originals?: Array<{
    signalIds: string[];
    sourceNumber?: number;
    kind: string | null;
    inspirationText?: string;
    reflection?: string;
    partial: boolean;
  }>;
}
export interface PrincipleGroundingResult {
  assessments: Array<{candidateId:string;supported:boolean}>;
}

/**
 * Asked per candidate against a bounded batch of standing principles. Conservative toward
 * `independent`: a duplicate is visible and mergeable; a silent merge or a
 * phantom conflict is not.
 */
export interface PrincipleRelationInput {
  preferredLocale: SupportedLocale;
  candidateStatement: string;
  existingPrinciples: Array<{id:string;statement:string}>;
}

export interface PrincipleRelation {
  relations: Array<{principleId:string;relation:"same" | "independent" | "conflicting"}>;
}

/**
 * Internal routing for an owner declaration — context, directive, and
 * completion applied quietly. The outcome is a destination, never a verdict
 * shown to the owner.
 */
export interface DeclarationRouteInput {
  preferredLocale: SupportedLocale;
  statement: string;
}

export interface DeclarationRoute {
  route: "principle" | "inspiration";
  /** Classified shape when the route is principle; maxim when unsure. */
  type: PrincipleType;
}

/**
 * THE JUDGE DID NOT SIT. NOT: THE JUDGE RULED AGAINST YOU.
 *
 * A declaration is routed, never refused — words that are really a rule or a
 * goal are kept as an inspiration, which is where they already belong, and no
 * verdict travels back. That silence is right when the tests actually ran.
 *
 * It was also, until 2026-08-22, what a person got when the tests could NOT
 * run. A missing key, a rate limit, a timeout and a considered rejection all
 * produced the same row and the same 201: the statement went in with the
 * inspirations and nothing anywhere recorded that nobody had looked at it.
 * They told WAKA how they choose, WAKA said nothing, and their words became a
 * note. Nothing downstream could tell the two apart either, because no state
 * distinguished them.
 *
 * So this exists to be the difference. "We could not consider this yet" is a
 * different sentence from a refusal, and the product rule forbids the second,
 * not the first.
 */
export class DeclarationNotConsideredError extends Error {
  readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "DeclarationNotConsideredError";
    this.cause = cause;
  }
}

/**
 * THE MODEL NEVER ANSWERED USABLY — a transport failure, a truncated body,
 * a malformed envelope. This is a different fact from "the model answered:
 * nothing here", and for a long time the two were recorded identically:
 * extraction mapped it to zero candidates (the capture was marked derived
 * and never read again — silent, permanent loss of what the person kept),
 * and the judges mapped it to "independent" (a bad provider hour minted
 * duplicate signals that nothing ever revisits). Observed live 2026-08-30,
 * when a routed backend spent minutes reasoning and returned JSON cut off
 * mid-key: a whole batch of captures recorded as having nothing to teach.
 *
 * Thrown instead, it fails the JOB ATTEMPT — the queue already retries up
 * to max_attempts and parks the row as `failed`, visible and re-runnable,
 * which is the honest ending. Derivation is safe to retry by construction:
 * evidence is unique per (signal, inspiration) and re-extracted statements
 * land in the dedupe band of anything already minted.
 */
/**
 * THE MODEL DECLINED — a considered refusal (a safety block, a content
 * filter). The transport distinguishes it from `null` (a failed request).
 * Callers choose the safe outcome: extraction returns no candidates, while
 * a relation/grounding operation requires a verdict and fails through the
 * bounded queue rather than inventing one. A decline is never a semantic
 * independent or unsupported verdict.
 */
export const MODEL_DECLINED: unique symbol = Symbol("the model declined to answer");

export class ModelDidNotAnswerError extends Error {
  constructor(task: string, cause?: unknown) {
    super(`the model did not answer usably: ${task}`);
    this.name = "ModelDidNotAnswerError";
    this.cause = cause;
  }
}

/**
 * The model answered, but not in the shape asked for. Not "nothing here" (that
 * would mark the capture derived-with-nothing for good), and not the ordinary
 * retry budget either: at temperature 0 one backend mostly repeats the same
 * reply, while a provider-routed retry may reach a backend that answers. The
 * drain gives it one retry per request version (`malformed_retry_version`),
 * then fails the job with `malformed_model_output`.
 */
export class MalformedModelOutputError extends ModelDidNotAnswerError {
  readonly reason = "malformed_model_output" as const;
  constructor(task: string, cause?: unknown) {
    super(task, cause);
    this.name = "MalformedModelOutputError";
    this.message = `malformed_model_output: ${this.message}`;
  }
}

/** One follow-up grounded in the inspiration and the person's saved answers. */
export interface ReflectionQuestionInput {
  preferredLocale: SupportedLocale;
  inspirationText: string;
  /** The question the inspiration answered, if it was an answer. */
  inspirationPrompt?: string | null;
  reflections: Array<{ question: string; answer: string }>;
  attachments?: Array<{ type: 'link' | 'image' | 'audio' | 'file'; status: string; kind: string | null; text: string | null }>;
}

export interface ReflectionQuestionResult {
  question: string;
}

/** A hunch: one tentative line from the first saves (insight goal, phase 3). */
export interface HunchInput {
  /** What WAKA said before that they felt was them, newest first (`feltTrue`). */
  agreed?: readonly string[];
  preferredLocale: SupportedLocale;
  /** Newest first, at most six. `material` is the save rendered by
   * `renderSaveMaterial`, so an image, link or recording saved without typed
   * words still counts; `text` alone is the legacy shape. */
  saves: Array<{ id: string; text: string; prompt: string | null; material?: string;
    /** One reason this kind of thing could matter, domain taken out
     * (`save_reactions.why`): a hint toward far pairs, never quotable. */
    why?: string | null;
    /** The talk it was saved in; null is their own time (`save-talks.ts`). */
    talk?: string | null }>;
  /** Week readings already said to them, newest first, with their answer. */
  earlier?: Array<{ body: string; answer: 'not_true' | 'knew' | 'new' | null }>;
  /** Earlier hunches the person said Not quite to, with what they said instead. */
  declined: Array<{ body: string; correction: string }>;
  /** What WAKA already said back about these saves as each was made, newest
   * first: the guess is the next thought, never one of them again. */
  said?: string[];
  /** Saves among these that one standing signal already holds together: a
   * known link, offered beside the far pairs a hunch may also join. */
  kin?: Array<{ statement: string; saveIds: string[] }>;
}
/** THE POD'S STEP (plan F5): the members' cohort saves, each with whose it is. */
/** One line back about a student's day (`tonight-line.ts`). */
export interface TonightLineInput {
  preferredLocale: SupportedLocale;
  /** Their own saves of that day, newest first, as plain labelled material. */
  saves: Array<{ id: string; material: string; talk?: string | null }>;
  /** The check the first line failed, on the one second ask: a code only. */
  refused?: string;
}
export interface TonightLineResult {
  /** Empty when there is nothing true and specific to say. */
  line: string;
  /** One to four words copied exactly from a cited save. */
  anchor: string;
  inspirationIds: string[];
}

export interface PodStepInput {
  preferredLocale: SupportedLocale;
  /** The pod's members, by an opaque key (`m1`, `m2`, ...): never a name. */
  saves: Array<{ id: string; member: string; material: string }>;
}
export interface PodStepResult {
  step: string;
  inspirationIds: string[];
}

export interface HunchResult {
  hunch: string;
  inspirationIds: string[];
  /** The other thoughts the same call wrote, each through the same checks, best first. */
  others?: Array<{ hunch: string; inspirationIds: string[]; belowBar?: boolean; does?: Named }>;
  /** What the sentence does, from the fixed list, in its writer's own word (`line-answers.ts`). */
  does?: Named;
  /** Its own checks marked it under the bar: not said. */
  belowBar?: boolean;
}

/** THE HIDDEN TWIN'S RELATION, in shadow (docs/craft/wow-moments-research.md,
    design 2 and gate G3): the one reason two far-apart saves share for this
    person, naming neither domain, with a detail copied from each to hold it
    to both. Nothing on a page says it; it is checked against random pairs. */
export interface TwinRelationInput {
  a: { material: string; why: string };
  b: { material: string; why: string };
}
export interface TwinRelationResult {
  /** At most fifteen words, in English, naming neither save's domain. */
  relation: string;
  /** Copied exactly from save a, and from save b: what grounds it in each. */
  detailA: string;
  detailB: string;
  /** Both details were found, as written, in their own saves. */
  held: boolean;
}

/** One line back to what was just saved (founder, 2026-11-28). */
export interface SaveReactionInput {
  preferredLocale: SupportedLocale;
  /** The save, rendered as plain labelled material (`renderSaveMaterial`). */
  save: { id: string; savedOn: string; material: string };
  /** The person's saves before it, newest first, at most eight short excerpts. */
  recent: Array<{ id: string; savedOn: string; excerpt: string; ago?: { en: string; ko: string }; season?: { en: string; ko: string } }>;
  /** OLDER saves nearest this one by meaning (`save-echoes.ts`): what may
      have come back after going quiet. `ago` is how long ago, in words code
      chose; the line may say when only with those words. */
  echoes?: Array<{ id: string; ago: { en: string; ko: string }; excerpt: string;
    /** The season it was saved in, in words code chose (`seasons.ts`), when
        that says something; the line may name a season only with these. */
    season?: { en: string; ko: string };
    /** It went quiet since, while the person saved other things (`cameBack`):
        only then may the line say it came back. */
    cameBack: boolean }>;
  /** How many saves this profile made before this one (all of them, read or
      not): what "one of their first saves" is decided from. */
  earlierCount: number;
  /** The check the first line failed, on the one second ask
      (`writeSaveReaction`): named so the second line avoids it. A code
      only, never the refused words. */
  refused?: string;
  /** Also name the words each line about two stands on (`line-words.ts`). */
  namesWords?: true;
}
export interface SaveReactionResult {
  /** It speaks of something WAKA leaves alone (`tender.ts`): `line` is empty then, and nothing is said. Null: it did not answer. */
  tender?: boolean | null;
  line: string;
  /** The words of this save, and of the first it cites, the line stands on. Only when asked for. */
  on?: { own: string; other: string };
  /** One to four words copied exactly from the save's material: the thing
      the line is about. A line with no valid anchor is dropped. */
  anchor: string;
  /** Ids from `recent` or `echoes` the line notices a connection with; empty when it speaks of the save alone. */
  connectsTo: string[];
  /** What the sentence does, from the fixed list, in its writer's own word (`line-answers.ts`). */
  does?: Named;
  /** The readings of WHY this save may have moved them that the model held
      apart: grounded guesses, never shown as such (founder, 2026-12-06). */
  readings?: string[];
  /** One reason with the domain taken out, in English: the save's why for
      the hidden-twin search (`save-twins.ts`), never shown. */
  why?: string | null;
  /** What the save is to them by their own words (`save-stance.ts`): a
      choice they made, what they mean to do, or something they admire. */
  stance?: 'did' | 'means' | 'admires' | null;
  /** ONE question that would tell those readings apart, with each reading
      as a one-press option, or null when the readings do not genuinely
      diverge. `gateSaveReactionAsk` decides whether it is asked. */
  ask?: { question: string; options: string[] } | null;
  /** Up to two earlier saves (ids from `recent` or `echoes`) that connect
      with this one, each with ONE short line saying what the two hold in
      common, copying a detail from each. `chooseSaveLink` decides whether
      any is shown (`save-link.ts`); the model's say-so is never enough. */
  links?: Array<{ to: string; line: string; on?: { own: string; other: string } }>;
  /** The other thoughts the same call wrote; `line` is the best marked. */
  others?: Array<Pick<SaveReactionResult, 'line' | 'anchor' | 'connectsTo' | 'next' | 'belowBar' | 'on' | 'does'>>;
  /** Its own checks marked it under the bar: not said. */
  belowBar?: boolean;
  /** What the person might ask next after `line` (2026-12-28): in the same
      call, optional, held by `gateOpeningAsks`. */
  next?: string[];
}

export interface ReviewQuestionInput {
  preferredLocale:SupportedLocale;
  contextChanged?:boolean;
  sources:Array<{text:string;reflections:Array<{question:string;answer:string}>;
    attachments:NonNullable<ReflectionQuestionInput['attachments']>}>;
  history:Array<{question:string;connection?:string|null;answer:string}>;
}
export interface ReviewQuestionResult {connection:string|null;question:string;sourceNumbers:number[]}
export interface ReviewAnswerDerivationInput {
  preferredLocale:SupportedLocale;
  answer:string;question:string|null;contextChanged:boolean;
  sources:ReviewQuestionInput['sources'];
  claims:Array<{signalId:string;statement:string}>;
  discover:boolean;
}
export interface ReviewAnswerDerivationResult {
  assessments:Array<{signalId:string;verdict:'supported'|'unsupported'|'unresolved';quote:string|null}>;
  statements:Array<{statement:string;quote:string}>;
}

export interface ConversationReplyInput {
  preferredLocale:SupportedLocale;
  messageDate?:string;
  contextChanged?:boolean;
  focusSourceNumber?:number;
  /** Server-resolved application context, never a fabricated assistant turn. */
  applicationOpening?:{provenance:'application';available:boolean;why?:boolean;sourceNumbers?:number[];text?:string;observedAt?:string};
  /** Absent for a chat about the person's own memory — every chat before
      2026-10-15, and the prompt is byte-identical for them. 'agent' reads
      only the agent's memory; 'both' reads both, each source marked `owner`. */
  perspective?:Exclude<ConversationPerspective,'mine'>;
  /** The save this chat was opened on says they may not want to live, or may (`weary-words.ts`). */
  opened?:'plain'|'unsure';
  /** Something they saved is still being read and is not among the sources. That fact, and none of its words. */
  stillReading?:true;
  /** The two days after danger was said (`only-theirs.ts`): the sources are only what they brought up ('asked'), or there is nothing they brought up ('plain'). Never told to the writer as such. */
  onlyTheirs?:'asked'|'plain';
  history:Array<{role:'user'|'assistant';content:string;correction?:boolean}>;
  /** `savedAgo` ("months ago"): an inspiration saved three weeks or more
      before the latest message, so the reply can bring it back as an echo. */
  sources:Array<{kind:'principle'|'top_of_mind_entry'|'inspiration';text:string;owner?:'person'|'agent';recordedAt?:string;savedAgo?:string;artifactVersion?:number;historical?:boolean;state?:string;rank?:number;locked?:boolean;supportCurrent?:boolean;truncated:boolean;
    /** An earlier reply in this chat already stood on it. */
    used?:true}>;
  /** The chat was opened from a line, a principle or a save, or a saved
      inspiration came back close to the latest message: the reply is held
      to resting on at least one source (`conversation-reply-gates.ts`). */
  groundingExpected?:boolean;
  /** Asked once more: the reply that broke a rule, and the rules it broke.
      Never part of what is hashed or stored; set only for the second call. */
  repair?:{answer:string;followUpQuestion:string|null;problems:string[]};
}
export const CONVERSATION_REPLY_OUTPUT_TOKENS=1200;
/** `kind` 'decline': the message asked for something outside thinking with
    their saves, and the answer is one short line that brings it back.
    'care': the writer heard that they may not want to live, listed words or
    not (`weary-words.ts`); every rule about leading a talk steps aside. */
export interface ConversationReplyResult {kind?:'reply'|'decline'|'care';answer:string;followUpQuestion:string|null;citations:Array<{sourceNumber:number;quote:string}>;
  /** What the PERSON might ask WAKA next; only under a reply that asks them nothing. */
  nextAsks?:string[]}
/** THE OPENING QUESTION (founder, 2026-12-26): what the chat was opened from
    (a top of mind line, a principle, or one save) and the saves under it. */
export interface ConversationOpenerInput {
  preferredLocale:SupportedLocale;
  subject?:{kind:'top_of_mind_entry'|'principle'|'inspiration';text:string};
  saves:Array<{text:string;savedAgo?:string}>;
  /** Not a question for the person: the questions the PERSON might ask next
      under this line (`askNextQuestions`, founder, 2026-12-28). */
  asks?:true;
  /** The questions are written and shown already: answer these, in this order. */
  given?:string[];
  repair?:{question:string;problems:string[]};
}
/** `answers`, in the order of `asks`: what WAKA says when that one is pressed. */
export interface NextQuestionsResult {asks:string[];answers?:Array<{answer:string;citations:Array<{saveNumber:number;quote:string}>}>}
export interface ConversationOpenerResult {question:string;details:Array<{saveNumber:number;detail:string}>}

/** What the one check of an old question reads (`asked-before.ts`): the line as it was asked, and what they saved since. */
export interface AskedAnswerInput { preferredLocale: 'en-US' | 'ko-KR'; question: string; saved: string }
/** Null: it does not answer. */
export interface AskedAnswerResult { answer: { span: string; sentence: string; next: string | null } | null }

/** Source-agnostic talk/reading extraction into broadcast cards (`broadcast-extraction.ts`). */
export type BroadcastExtractionLanguage = 'source' | 'ko' | 'en' | 'en_ko';
/** `voice`: a label that names nobody ("Speaker 2"), kept so two unnamed people are not one. */
export interface ExtractionPassage { at: number; speaker: string | null; text: string; voice?: string }
export interface BroadcastExtractionModelInput {
  passages: ExtractionPassage[];
  language: BroadcastExtractionLanguage;
  speaker?: string | null;
  hint?: string | null;
  titleHint?: string | null;
}
export interface RawExtractedBroadcastCard {
  kind: 'text' | 'link';
  body: string;
  secondaryText: string | null;
  attribution: string | null;
  url: string | null;
  at: number;
  anchor: string;
  /** The idea in a few words: two cards with one idea are one card. */
  idea?: string;
  /** 1 to 5, the model's own judgement. Unsaid counts as 3. */
  strength?: number;
}
export interface BroadcastExtractionModelResult {
  title: string;
  intro: string | null;
  cards: RawExtractedBroadcastCard[];
  /** Cards in the answer that could not be read. */
  misshapen?: number;
}

export interface ModelProvider {
  readonly name: string;
  readonly pinnedModel?: string;
  answerConversation(input:ConversationReplyInput):Promise<ConversationReplyResult>;
  /** Optional so a provider without it opens every chat with no question. */
  openConversation?(input:ConversationOpenerInput):Promise<ConversationOpenerResult>;
  /** The questions the PERSON might ask next under a line WAKA has said (`input.asks`). Optional: without it a line offers none. */
  askNextQuestions?(input:ConversationOpenerInput):Promise<NextQuestionsResult>;
  askReflectionQuestion(input: ReflectionQuestionInput): Promise<ReflectionQuestionResult>;
  /** Optional so a provider without it simply writes no hunch. */
  writeHunch?(input: HunchInput): Promise<HunchResult>;
  /** The week's reading over all of a student's week saves (`week-reading.ts`).
   * Optional: without it the hunch writer is given the whole week instead. */
  writeWeekReading?(input: HunchInput): Promise<HunchResult>;
  /** One line about a student's day, or none. Optional: without it no evening is read. */
  writeTonightLine?(input: TonightLineInput): Promise<TonightLineResult>;
  /** One small thing a pod makes together (`pod-steps.ts`). Optional: without it no step is written. */
  writePodStep?(input: PodStepInput): Promise<PodStepResult>;
  /** Optional so a provider without it leaves the bubble at "Saved". */
  reactToSave?(input: SaveReactionInput): Promise<SaveReactionResult>;
  /** Whether a new inspiration answers a question asked months ago, and the sentence that says so (2026-12-29). Optional: without it none is ever said. */
  answerAsked?(input: AskedAnswerInput): Promise<AskedAnswerResult>;
  /** Optional so a provider without it leaves a twin unchecked (shadow only). */
  relateTwin?(input: TwinRelationInput): Promise<TwinRelationResult>;
  askReviewQuestion(input:ReviewQuestionInput):Promise<ReviewQuestionResult>;
  deriveReviewAnswer(input:ReviewAnswerDerivationInput):Promise<ReviewAnswerDerivationResult>;
  extractSignalCandidates(
    input: SignalCandidateExtractionInput,
  ): Promise<SignalCandidateExtractionResult>;
  assessSignalSupport(input: SignalSupportAssessmentInput): Promise<SignalSupportAssessmentResult>;
  judgeSignalMatch(input: SignalMatchJudgementInput): Promise<SignalMatchJudgement>;
  distillPrinciples(input: DistillPrinciplesInput): Promise<DistillPrinciplesResult>;
  assessPrincipleGrounding(input: PrincipleGroundingInput): Promise<PrincipleGroundingResult>;
  judgePrincipleRelation(input: PrincipleRelationInput): Promise<PrincipleRelation>;
  routeDeclaration(input: DeclarationRouteInput): Promise<DeclarationRoute>;
  synthesizeTopOfMind(
    input: TopOfMindSynthesisInput,
  ): Promise<TopOfMindSynthesisResult>;
  reviewTopOfMind(input: TopOfMindReviewInput): Promise<TopOfMindReviewResult>;
  /** Optional: a provider without it writes one candidate and no revision. */
  judgeTopOfMindCandidates?(input: TopOfMindJudgeInput): Promise<TopOfMindJudgeResult>;
  /** Optional: distill a talk transcript or notes into grounded broadcast cards (`broadcast-extraction.ts`). */
  extractBroadcastCards?(
    input: BroadcastExtractionModelInput,
    options?: { signal?: AbortSignal },
  ): Promise<BroadcastExtractionModelResult>;
}

let defaultProvider: ModelProvider | null = null;

/**
 * Resolved lazily and through a dynamic import so nothing that merely wants
 * the *type* of a provider drags the Gemini client (and its API-key check)
 * into a cold start.
 */
export async function getDefaultModelProvider(): Promise<ModelProvider> {
  return defaultProvider ??= await createModelProvider(configuredGenerationProvider());
}

/* An explicit closed provider choice wins, and its key is mandatory.
   Unset prefers OpenRouter when its key is present.
   Adding an OpenAI key alone cannot hijack an existing route; retained OR
   media credentials cannot hijack the selected native text provider.
   Stored embeddings remain on their separate calibrated route. */
async function createModelProvider(selected: GenerationProvider): Promise<ModelProvider> {
  if(selected==='openai'){
    if(!process.env.OPENAI_API_KEY?.trim())throw new Error('Selected OpenAI provider requires OPENAI_API_KEY');
    const {createOpenAiModelProvider}=await import('./openai-model-provider.js');
    return timeModelProvider(createOpenAiModelProvider());
  }
  if (selected==='anthropic') {
    const { createAnthropicModelProvider } = await import('./anthropic-model-provider.js');
    return timeModelProvider(createAnthropicModelProvider());
  }
  if (selected==='openrouter') {
    if(!process.env.OPENROUTER_API_KEY?.trim())throw new Error('Selected OpenRouter provider requires OPENROUTER_API_KEY');
    const { createOpenRouterModelProvider } = await import("./openrouter-model-provider.js");
    return timeModelProvider(createOpenRouterModelProvider());
  }
  if(!process.env.OPENROUTER_API_KEY?.trim())throw new Error('Selected Gemini model requires OPENROUTER_API_KEY');
  const { createGeminiModelProvider } = await import("./gemini-model-provider.js");
  return timeModelProvider(createGeminiModelProvider());
}

export function setDefaultModelProviderForTests(provider: ModelProvider | null): void {
  defaultProvider = provider;
}
