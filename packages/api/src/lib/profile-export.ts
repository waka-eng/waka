/**
 * THE EXPORT: everything of theirs, from one list, in as many parts as it takes.
 *
 * goal: no-quiet-corners, Phase 3 (register item 6). A person can leave with
 * all of it: what they saved and answered, what WAKA made of it, what they
 * chose, and the record of who read it.
 *
 * "EVERYTHING" IS CHECKED, NOT CLAIMED (review, 2026-12-29: this header said it
 * was everything while two dozen tables of theirs were missing). Every table of
 * the database is either in `SECTIONS` below or in `LEFT_OUT` with the reason,
 * and `profile-export.test.ts` fails on a new table that is in neither.
 *
 * THEIR OWN ROWS, NEVER ANOTHER PERSON'S. Each section is held to this profile.
 * Where a row stands between two people (a suggested meeting, an introduction)
 * only this side of it is written: not who the other is, not what they said.
 *
 * NO SIZE IS TOO MUCH (review, 2026-12-29: past 2 MB or 4,000 rows, about 700
 * inspirations, the door refused and the person could take nothing out). The
 * answer of one request is bounded by the server it runs on (about 6 MB, thirty
 * seconds), so it is read in PARTS: `readExportPart` reads on from where the
 * last one ended, by the last row's own key and never by counting, so nothing
 * is skipped or said twice however long it takes. A part is one unchanging view
 * of the database; the whole is as of the minutes it was read in.
 *
 * NO PILE-UP: one part at a time for one profile (`export_busy`), each bounded
 * in bytes, rows held and time.
 *
 * DETERMINISTIC. Same rows in, same bundle out: every list has a fixed order.
 */
import { and, asc, eq, getTableColumns, gte, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AnyPgColumn as Column, PgTable } from "drizzle-orm/pg-core";

import * as table from "../db/index.js";
import type { getDb } from "./db.js";
import { deletedShelfCutoff } from "./deleted-shelf.js";
import { isPrincipleProposed } from "./principle-proposal.js";

type WakaDb = ReturnType<typeof getDb>;
type Reader = Pick<WakaDb, "select" | "execute">;

/** What one part may hold, and how long it may read. Room is left for the envelope of the answer. */
export interface ExportPartLimits { bytes: number; ms: number }
export const EXPORT_PART: ExportPartLimits = { bytes: 2 * 1024 * 1024, ms: 8_000 };
const PAGE_ROWS = 64;

export class ProfileExportError extends Error {
  constructor(readonly code: "export_busy" | "export_cursor_invalid") { super(code); }
}

type Fields = Record<string, Column | SQL | SQL.Aliased>;
type Said<T> = T extends bigint ? string : T;
type Row<F extends Fields> = { [K in keyof F]: F[K] extends Column<infer C> ? Said<C["data"]> | (C["notNull"] extends true ? never : null)
  : F[K] extends SQL<infer T> ? Said<T> : F[K] extends SQL.Aliased<infer T> ? Said<T> : never };
interface Section<Out> {
  /** Every table this section speaks for. */
  of: PgTable;
  fields: Fields;
  where: (profileId: string, now: Date) => SQL | undefined;
  /** What orders it, and names each row once: columns that never change. */
  by: Column[];
  groupBy?: Column[];
  map: (row: never, now: Date) => Out;
  /** Not in the file at all when there is none. */
  quietWhenEmpty?: true;
}
/** A part of WAKA that is not there for everybody: somebody with nothing in it reads nothing of it. */
const quiet = <T extends object>(section: T) => ({ ...section, quietWhenEmpty: true as const });
const plain = <T>(row: Record<string, unknown>) => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, typeof value === "bigint" ? value.toString() : value])) as T;

/** A section whose rows are written as they stand, but for the columns named in `without`. */
function whole<T extends PgTable, W extends keyof T["_"]["columns"] = never, Out = Row<Omit<T["_"]["columns"], W>>>(of: T, spec: {
  where: Section<Out>["where"]; by: Column[]; without?: readonly W[]; map?: (row: Row<Omit<T["_"]["columns"], W>>, now: Date) => Out;
}): Section<Out> {
  const fields = Object.fromEntries(Object.entries(getTableColumns(of)).filter(([name]) => !(spec.without as readonly string[] | undefined)?.includes(name)));
  return { of, fields, where: spec.where, by: spec.by, map: (spec.map ?? ((row: unknown) => row)) as Section<Out>["map"] };
}
/** A section with its own fields: a row that stands between people, or a sum. */
function some<F extends Fields, Out = Row<F>>(of: PgTable, spec: {
  fields: F; where: Section<Out>["where"]; by: Column[]; groupBy?: Column[]; map?: (row: Row<F>, now: Date) => Out;
}): Section<Out> {
  return { of, fields: spec.fields, where: spec.where, by: spec.by, ...(spec.groupBy ? { groupBy: spec.groupBy } : {}), map: (spec.map ?? ((row: unknown) => row)) as Section<Out>["map"] };
}
const mine = (column: Column) => (profileId: string) => eq(column, profileId);

/** This side of a row two people share: `a` when they are its first person. */
const mySide = (a: Column, b: Column) => (profileId: string) => sql`CASE WHEN ${table.introductions.profileAId} = ${profileId} THEN ${a} ELSE ${b} END`.mapWith(a);

const t = table;
const LEFT_ALONE = "WAKA does not bring this one up by itself.";
/* The order here is the order of the file and of the parts. A new section goes
   where it reads best; an export under way when it lands still finishes. */
const SECTIONS = {
  conversations: whole(t.conversations, { where: (id) => and(eq(t.conversations.profileId, id), isNull(t.conversations.deletedAt)), by: [t.conversations.createdAt, t.conversations.id] }),
  conversationMessages: whole(t.conversationMessages, { where: mine(t.conversationMessages.profileId), by: [t.conversationMessages.conversationId, t.conversationMessages.position] }),
  conversationReplyRequests: whole(t.conversationReplyRequests, { where: mine(t.conversationReplyRequests.profileId), by: [t.conversationReplyRequests.createdAt, t.conversationReplyRequests.id] }),
  /* What WAKA wrote ahead under a line of the reading: what they might ask, and what it would say. */
  chatOpenings: whole(t.chatOpenings, { where: mine(t.chatOpenings.profileId), by: [t.chatOpenings.createdAt, t.chatOpenings.id], without: ["subjectHash"] }),
  principleGenerationSteps: whole(t.principleGenerationSteps, { where: mine(t.principleGenerationSteps.profileId), by: [t.principleGenerationSteps.startedAt, t.principleGenerationSteps.id] }),
  /* The named grounds (2026-08-17): the person's own words for their stretches
     of work. The inspirations name them by id. */
  experiences: whole(t.experiences, { where: mine(t.experiences.profileId), by: [t.experiences.createdAt, t.experiences.id] }),
  /* The digest and the search index are made from the words, which are here. */
  /* One WAKA leaves alone (`tender.ts`) says so in words: it is something WAKA made of theirs. Which state of the words was read is not. */
  inspirations: whole(t.inspirations, { where: mine(t.inspirations.profileId), by: [t.inspirations.createdAt, t.inspirations.id], without: ["evidenceTextHash", "textSearchVector", "textSearchVectorPolicy", "tenderRevision", "tenderTextHash"],
    map: ({ tender, ...row }) => ({ ...row, ...(tender ? { leftAlone: LEFT_ALONE } : {}) }) }),
  /* Only what is still on the shelf: a copy past its month is gone, even if no
     sweep has reached it yet. */
  deletedInspirations: whole(t.deletedInspirations, { where: (id, now) => and(eq(t.deletedInspirations.profileId, id), gte(t.deletedInspirations.deletedAt, deletedShelfCutoff(now))), by: [t.deletedInspirations.deletedAt, t.deletedInspirations.id] }),
  /* A candidate past its week has lapsed whether or not the basket was opened
     since, so its words are not exported as if they were waiting. */
  harvestCandidates: whole(t.harvestCandidates, { where: mine(t.harvestCandidates.profileId), by: [t.harvestCandidates.createdAt, t.harvestCandidates.id], without: ["profileId", "sourceHash"],
    map: (row, now) => row.status === "pending" && now.getTime() - row.createdAt.getTime() >= t.HARVEST_LAPSE_DAYS * 86_400_000 ? { ...row, status: "lapsed" as const, text: null, title: null } : row }),
  inspirationConversationOrigins: whole(t.inspirationConversationOrigins, { where: mine(t.inspirationConversationOrigins.profileId), by: [t.inspirationConversationOrigins.createdAt, t.inspirationConversationOrigins.inspirationId] }),
  notes: whole(t.notes, { where: mine(t.notes.profileId), by: [t.notes.createdAt, t.notes.id] }),
  inspirationNoteOrigins: whole(t.inspirationNoteOrigins, { where: mine(t.inspirationNoteOrigins.profileId), by: [t.inspirationNoteOrigins.markedAt, t.inspirationNoteOrigins.inspirationId] }),
  /* The small picture is the picture itself again, made for lists. */
  attachments: whole(t.attachments, { where: mine(t.attachments.profileId), by: [t.attachments.createdAt, t.attachments.id], without: ["smallPicture"] }),
  reflections: whole(t.reflections, { where: mine(t.reflections.profileId), by: [t.reflections.createdAt, t.reflections.id] }),
  /* WAKA's line about an inspiration, what it asked, why it thought it mattered,
     and what they said was closer. The vector of the why is not words. */
  saveReactions: whole(t.saveReactions, { where: mine(t.saveReactions.profileId), by: [t.saveReactions.createdAt, t.saveReactions.inspirationId], without: ["whyEmbedding", "whyEmbeddingModel"] }),
  saveMoments: whole(t.saveMoments, { where: mine(t.saveMoments.profileId), by: [t.saveMoments.createdAt, t.saveMoments.inspirationId] }),
  /* Two of their own WAKA thought were alike. It has never been said to them. */
  saveTwins: whole(t.saveTwins, { where: mine(t.saveTwins.profileId), by: [t.saveTwins.createdAt, t.saveTwins.inspirationId] }),
  hunches: whole(t.hunches, { where: mine(t.hunches.profileId), by: [t.hunches.createdAt, t.hunches.id] }),
  /* What WAKA drew of the inspirations they opened: its words, and which of
     their own things it shows. And of the replies they asked to see. */
  saveDrawings: whole(t.saveDrawings, { where: (id) => and(eq(t.saveDrawings.profileId, id), eq(t.saveDrawings.outcome, "drawn")), by: [t.saveDrawings.createdAt, t.saveDrawings.inspirationId] }),
  conversationDrawings: whole(t.conversationDrawings, { where: (id) => and(eq(t.conversationDrawings.profileId, id), eq(t.conversationDrawings.outcome, "drawn")), by: [t.conversationDrawings.createdAt, t.conversationDrawings.messageId] }),
  /* Which questions of WAKA's were on their screen, and what answered one later. */
  askedBefore: { ...whole(t.askedBefore, { where: mine(t.askedBefore.profileId), by: [t.askedBefore.shownAt, t.askedBefore.entryId] }), quietWhenEmpty: true as const },
  reviewSessions: whole(t.reviewSessions, { where: mine(t.reviewSessions.profileId), by: [t.reviewSessions.createdAt, t.reviewSessions.id] }),
  reviewItems: whole(t.reviewItems, { where: mine(t.reviewItems.profileId), by: [t.reviewItems.sessionId, t.reviewItems.position] }),
  reviewAnswers: whole(t.reviewAnswers, { where: (id) => and(eq(t.reviewAnswers.profileId, id), isNull(t.reviewAnswers.deletedAt)), by: [t.reviewAnswers.createdAt, t.reviewAnswers.id] }),
  reviewAnswerSources: whole(t.reviewAnswerSources, { where: mine(t.reviewAnswerSources.profileId), by: [t.reviewAnswerSources.answerId, t.reviewAnswerSources.inspirationId] }),
  signals: whole(t.signals, { where: mine(t.signals.profileId), by: [t.signals.createdAt, t.signals.id] }),
  signalEvidence: whole(t.signalEvidence, { where: mine(t.signalEvidence.profileId), by: [t.signalEvidence.createdAt, t.signalEvidence.id] }),
  signalReviewEvidence: whole(t.signalReviewEvidence, { where: mine(t.signalReviewEvidence.profileId), by: [t.signalReviewEvidence.signalId, t.signalReviewEvidence.answerId] }),
  signalReviewEvidenceSources: whole(t.signalReviewEvidenceSources, { where: mine(t.signalReviewEvidenceSources.profileId), by: [t.signalReviewEvidenceSources.signalId, t.signalReviewEvidenceSources.answerId, t.signalReviewEvidenceSources.inspirationId] }),
  /* Whether an inspiration was found to hold up a signal, each time it was looked at. */
  signalSupportReviews: whole(t.signalSupportReviews, { where: mine(t.signalSupportReviews.profileId), by: [t.signalSupportReviews.createdAt, t.signalSupportReviews.reviewId, t.signalSupportReviews.signalId], without: ["reviewHash", "statementHash", "material"] }),
  reviewSignalSupport: whole(t.reviewSignalSupport, { where: mine(t.reviewSignalSupport.profileId), by: [t.reviewSignalSupport.answerId, t.reviewSignalSupport.signalId] }),
  reviewAnswerProcessing: whole(t.reviewAnswerProcessing, { where: mine(t.reviewAnswerProcessing.profileId), by: [t.reviewAnswerProcessing.answerId] }),
  reviewModelRuns: whole(t.reviewModelRuns, { where: mine(t.reviewModelRuns.profileId), by: [t.reviewModelRuns.startedAt, t.reviewModelRuns.id] }),
  signalStatements: whole(t.signalStatements, { where: mine(t.signalStatements.profileId), by: [t.signalStatements.createdAt, t.signalStatements.id] }),
  signalShares: whole(t.signalShares, { where: mine(t.signalShares.profileId), by: [t.signalShares.createdAt, t.signalShares.id] }),
  signalContradictions: whole(t.signalContradictions, { where: mine(t.signalContradictions.profileId), by: [t.signalContradictions.createdAt, t.signalContradictions.id] }),
  signalDuplicates: whole(t.signalDuplicates, { where: mine(t.signalDuplicates.profileId), by: [t.signalDuplicates.createdAt, t.signalDuplicates.id] }),
  topOfMinds: whole(t.topOfMinds, { where: mine(t.topOfMinds.profileId), by: [t.topOfMinds.createdAt, t.topOfMinds.id] }),
  topOfMindEntries: whole(t.topOfMindEntries, { where: (id) => sql`${t.topOfMindEntries.topOfMindId} IN (SELECT m.id FROM top_of_minds m WHERE m.profile_id = ${id})`, by: [t.topOfMindEntries.createdAt, t.topOfMindEntries.id] }),
  topOfMindEntrySignals: whole(t.topOfMindEntrySignals, { where: (id) => sql`${t.topOfMindEntrySignals.entryId} IN (SELECT e.id FROM top_of_mind_entries e JOIN top_of_minds m ON m.id = e.top_of_mind_id WHERE m.profile_id = ${id})`, by: [t.topOfMindEntrySignals.createdAt, t.topOfMindEntrySignals.id] }),
  /* Every row leaves with the person, a question they have not answered
     included, and says which it is: `proposed` is "Is this you?" still open or
     refused (principle-proposal.ts), never a principle they hold. */
  principles: whole(t.principles, { where: mine(t.principles.profileId), by: [t.principles.createdAt, t.principles.id], map: (row) => ({ ...row, proposed: isPrincipleProposed(row) }) }),
  principleSignals: whole(t.principleSignals, { where: mine(t.principleSignals.profileId), by: [t.principleSignals.createdAt, t.principleSignals.id] }),
  principleStatements: whole(t.principleStatements, { where: mine(t.principleStatements.profileId), by: [t.principleStatements.createdAt, t.principleStatements.id] }),
  decisionPrincipleCitations: whole(t.decisionPrincipleCitations, { where: mine(t.decisionPrincipleCitations.profileId), by: [t.decisionPrincipleCitations.createdAt, t.decisionPrincipleCitations.id] }),
  /* Which kind of line home chose, which kind their own reactions would have
     put first, and when the line was seen and opened. */
  homeLineChoices: whole(t.homeLineChoices, { where: mine(t.homeLineChoices.profileId), by: [t.homeLineChoices.createdAt, t.homeLineChoices.id] }),
  /* What they felt at a line, by name, and the days it stood since. */
  lineReactions: whole(t.lineReactions, { where: mine(t.lineReactions.profileId), by: [t.lineReactions.createdAt, t.lineReactions.id] }),
  suppressions: whole(t.suppressions, { where: mine(t.suppressions.profileId), by: [t.suppressions.suppressedAt, t.suppressions.id] }),
  feedback: whole(t.feedback, { where: mine(t.feedback.profileId), by: [t.feedback.createdAt, t.feedback.id] }),
  /* Who read what WAKA knows of them, and what each key they gave out read. */
  consultations: whole(t.consultations, { where: mine(t.consultations.profileId), by: [t.consultations.servedAt, t.consultations.id] }),
  mcpReads: whole(t.mcpReads, { where: mine(t.mcpReads.profileId), by: [t.mcpReads.readAt, t.mcpReads.id] }),

  /* ── WITH OTHER PEOPLE: their own part only ─────────────────────────── */
  /* The places they made, and the ones they are in. A pod's name is a line an
     organizer wrote about several people, so it is not here. */
  groupsMade: some(t.groups, { fields: { id: t.groups.id, name: t.groups.name, kind: t.groups.kind, timezone: t.groups.timezone, createdAt: t.groups.createdAt },
    where: (id) => and(eq(t.groups.createdByProfileId, id), sql`${t.groups.kind}::text <> 'pod'`), by: [t.groups.createdAt, t.groups.id] }),
  groupMemberships: some(t.groupMembers, { fields: { groupId: t.groupMembers.groupId, role: t.groupMembers.role, joinedAt: t.groupMembers.createdAt,
    name: sql<string | null>`(SELECT g.name FROM groups g WHERE g.id = "group_members"."group_id" AND g.kind::text <> 'pod')`,
    kind: sql<string>`(SELECT g.kind::text FROM groups g WHERE g.id = "group_members"."group_id")` },
    where: mine(t.groupMembers.profileId), by: [t.groupMembers.createdAt, t.groupMembers.id] }),
  groupMembershipEvents: whole(t.groupMembershipEvents, { where: mine(t.groupMembershipEvents.profileId), by: [t.groupMembershipEvents.occurredAt, t.groupMembershipEvents.id] }),
  /* What they proposed for a room's shared page, and their own yes or no to one. */
  groupTopOfMindProposals: some(t.groupTopOfMindProposals, { fields: { id: t.groupTopOfMindProposals.id, groupId: t.groupTopOfMindProposals.groupId, kind: t.groupTopOfMindProposals.kind, body: t.groupTopOfMindProposals.body,
    rationale: t.groupTopOfMindProposals.rationale, status: t.groupTopOfMindProposals.status, createdAt: t.groupTopOfMindProposals.createdAt, resolvedAt: t.groupTopOfMindProposals.resolvedAt },
    where: mine(t.groupTopOfMindProposals.proposedByProfileId), by: [t.groupTopOfMindProposals.createdAt, t.groupTopOfMindProposals.id] }),
  groupTopOfMindAnswers: whole(t.groupTopOfMindAffirmations, { where: mine(t.groupTopOfMindAffirmations.profileId), by: [t.groupTopOfMindAffirmations.createdAt, t.groupTopOfMindAffirmations.id] }),
  cohortConsents: whole(t.groupConsents, { where: mine(t.groupConsents.profileId), by: [t.groupConsents.acceptedAt, t.groupConsents.id] }),
  cohortPlacements: whole(t.groupInspirations, { where: mine(t.groupInspirations.profileId), by: [t.groupInspirations.createdAt, t.groupInspirations.inspirationId, t.groupInspirations.groupId] }),
  /* Which of their principles sit in a cohort, with the yes each was shared
     under (goal `principles-find-people`, phase 5). */
  cohortPrinciples: whole(t.groupPrinciples, { where: mine(t.groupPrinciples.profileId), by: [t.groupPrinciples.createdAt, t.groupPrinciples.principleId, t.groupPrinciples.groupId] }),
  /* What they did with their own sharing: each put-in and take-out, and when
     they were first shown a classmate's name ("what has to be true", 2). */
  cohortPlacementEvents: whole(t.groupPlacementEvents, { where: mine(t.groupPlacementEvents.profileId), by: [t.groupPlacementEvents.at, t.groupPlacementEvents.id] }),
  cohortWhoElseFirstShown: whole(t.whoElseFirstShown, { where: mine(t.whoElseFirstShown.profileId), by: [t.whoElseFirstShown.shownAt, t.whoElseFirstShown.groupId] }),
  weekReadings: whole(t.weekReadings, { where: mine(t.weekReadings.profileId), by: [t.weekReadings.writtenAt, t.weekReadings.id] }),
  /* Which of their own was brought back to them, and what they pressed. */
  broughtBack: whole(t.broughtBack, { where: mine(t.broughtBack.profileId), by: [t.broughtBack.shownAt, t.broughtBack.id] }),
  tonightLines: whole(t.tonightLines, { where: mine(t.tonightLines.profileId), by: [t.tonightLines.writtenAt, t.tonightLines.id] }),
  /* The team, bus and tours they said they are in, by the organizer's names for them. */
  cohortGroupings: some(t.cohortGroupingMembers, { fields: { groupId: t.cohortGroupingMembers.groupId, kind: t.cohortGroupingMembers.kind, pickedAt: t.cohortGroupingMembers.createdAt,
    label: sql<string>`(SELECT g.label FROM cohort_groupings g WHERE g.id = ${t.cohortGroupingMembers.groupingId})` },
    where: mine(t.cohortGroupingMembers.profileId), by: [t.cohortGroupingMembers.createdAt, t.cohortGroupingMembers.groupingId] }),
  /* That somebody was suggested to them, and when. Not who, and not the chance
     to meet it was chosen for: that is where the other one will be too. */
  cohortMeetings: some(t.cohortMeetings, { fields: { groupId: t.cohortMeetings.groupId, suggestedAt: t.cohortMeetings.suggestedAt },
    where: (id) => or(eq(t.cohortMeetings.firstProfileId, id), eq(t.cohortMeetings.secondProfileId, id)), by: [t.cohortMeetings.suggestedAt, t.cohortMeetings.id] }),
  /* Their own answer after one. Not what the other said, nor whether both said yes. */
  cohortMeetingAnswers: some(t.cohortMeetingAnswers, { fields: { groupId: t.cohortMeetingAnswers.groupId, answer: t.cohortMeetingAnswers.answer, answeredAt: t.cohortMeetingAnswers.answeredAt },
    where: mine(t.cohortMeetingAnswers.profileId), by: [t.cohortMeetingAnswers.answeredAt, t.cohortMeetingAnswers.meetingId] }),
  podOptIns: whole(t.podOptIns, { where: mine(t.podOptIns.profileId), by: [t.podOptIns.optedAt, t.podOptIns.groupId] }),
  podMeetings: whole(t.podMeetings, { where: mine(t.podMeetings.profileId), by: [t.podMeetings.metAt, t.podMeetings.id] }),
  introductionConsents: whole(t.introductionConsents, { where: mine(t.introductionConsents.profileId), by: [t.introductionConsents.answeredAt, t.introductionConsents.profileId], without: ["lastPassAt"] }),
  /* The line is WAKA's own words, there from when either side could read it. */
  introductions: some(t.introductions, { fields: { createdAt: t.introductions.createdAt, line: sql<string | null>`CASE WHEN ${t.introductions.bothHelloAt} IS NOT NULL THEN ${t.introductions.themeKey} END`,
    endedAt: t.introductions.endedAt, lapsedAt: t.introductions.lapsedAt },
    where: (id) => or(eq(t.introductions.profileAId, id), eq(t.introductions.profileBId, id)), by: [t.introductions.createdAt, t.introductions.id] }),
  introductionMessages: some(t.introductionMessages, { fields: { body: t.introductionMessages.body, createdAt: t.introductionMessages.createdAt },
    where: (id) => sql`EXISTS (SELECT 1 FROM introductions i WHERE i.id = ${t.introductionMessages.introductionId} AND ((i.profile_a_id = ${id} AND ${t.introductionMessages.side} = 'a') OR (i.profile_b_id = ${id} AND ${t.introductionMessages.side} = 'b')))`,
    by: [t.introductionMessages.createdAt, t.introductionMessages.id] }),
  /* People who find each other (goal `people-you-share-it-with`): their own side of it,
     their own words. Never the other's words, id, colour, answer, or when they gave it. */
  peopleFinding: quiet(whole(t.peopleFinding, { where: mine(t.peopleFinding.profileId), by: [t.peopleFinding.createdAt, t.peopleFinding.profileId], without: ["lastPassAt", "nightFrom", "lineFell"] })),
  peopleFound: quiet(some(t.peopleFoundSides, { fields: { answer: t.peopleFoundSides.answer, answeredAt: t.peopleFoundSides.answeredAt, foundAt: t.peopleFoundSides.createdAt },
    where: mine(t.peopleFoundSides.profileId), by: [t.peopleFoundSides.createdAt, t.peopleFoundSides.id] })),
  peopleChats: quiet(some(t.peopleChatMembers, { fields: { chatId: t.peopleChatMembers.chatId, colour: t.peopleChatMembers.colour, showsName: t.peopleChatMembers.showsName, muted: t.peopleChatMembers.muted, joinedAt: t.peopleChatMembers.joinedAt, readAt: t.peopleChatMembers.readAt, leftAt: t.peopleChatMembers.leftAt,
    topicIWrote: sql<string | null>`(SELECT c.topic FROM people_chats c WHERE c.id = ${t.peopleChatMembers.chatId} AND c.maker_id = ${t.peopleChatMembers.profileId})` },
    where: mine(t.peopleChatMembers.profileId), by: [t.peopleChatMembers.joinedAt, t.peopleChatMembers.id] })),
  peopleMessages: quiet(some(t.peopleMessages, { fields: { chatId: t.peopleMessages.chatId, body: t.peopleMessages.body, takenBackAt: t.peopleMessages.takenBackAt, createdAt: t.peopleMessages.createdAt },
    where: (id) => sql`EXISTS (SELECT 1 FROM people_chat_members m WHERE m.id = ${t.peopleMessages.memberId} AND m.profile_id = ${id})`, by: [t.peopleMessages.createdAt, t.peopleMessages.id] })),
  peopleAnswers: quiet(some(t.peopleAnswers, { fields: { chatId: t.peopleAnswers.chatId, value: t.peopleAnswers.value, answeredAt: t.peopleAnswers.answeredAt,
    asked: sql<string>`(SELECT a.kind FROM people_asks a WHERE a.id = ${t.peopleAnswers.askId})` },
    where: (id) => sql`EXISTS (SELECT 1 FROM people_chat_members m WHERE m.id = ${t.peopleAnswers.memberId} AND m.profile_id = ${id})`, by: [t.peopleAnswers.answeredAt, t.peopleAnswers.askId, t.peopleAnswers.memberId] })),
  peopleOwnLines: quiet(some(t.peopleOwnLines, { fields: { body: t.peopleOwnLines.body, createdAt: t.peopleOwnLines.createdAt }, where: mine(t.peopleOwnLines.profileId), by: [t.peopleOwnLines.createdAt, t.peopleOwnLines.id] })),
  /* That they blocked somebody, and when. Not whom: they never had more than a colour. */
  peopleBlocks: quiet(some(t.peopleBlocks, { fields: { blockedAt: t.peopleBlocks.createdAt }, where: mine(t.peopleBlocks.blockerId), by: [t.peopleBlocks.createdAt, t.peopleBlocks.blockedId] })),
  /* What they reported, in their words. The copy holds the other's words, so it is not theirs to take. */
  peopleReports: quiet(some(t.peopleReports, { fields: { reason: t.peopleReports.reason, words: t.peopleReports.words, reportedAt: t.peopleReports.createdAt },
    where: mine(t.peopleReports.reporterId), by: [t.peopleReports.createdAt, t.peopleReports.id] })),
  /** That they may not use people and chats any more, and since when. */
  peopleStopped: quiet(some(t.peopleStopped, { fields: { stoppedAt: t.peopleStopped.createdAt }, where: mine(t.peopleStopped.profileId), by: [t.peopleStopped.createdAt, t.peopleStopped.profileId] })),
  peopleDevices: quiet(some(t.peopleDevices, { fields: { platform: t.peopleDevices.platform, lastSeenAt: t.peopleDevices.lastSeenAt }, where: mine(t.peopleDevices.profileId), by: [t.peopleDevices.lastSeenAt, t.peopleDevices.installationId] })),
  pushDevices: quiet(some(t.pushDevices, { fields: { platform: t.pushDevices.platform, locale: t.pushDevices.locale, lastSeenAt: t.pushDevices.lastSeenAt }, where: mine(t.pushDevices.profileId), by: [t.pushDevices.lastSeenAt, t.pushDevices.installationId] })),
  /* The ledger of reads by someone else ("what has to be true", 4): every day a
     cohort door answered other people with this one in the answer: the cohort,
     the door, the day, the seat of whoever read (the organizer or a member) and
     how many readers that was. Which classmate it was is not here: that would
     tell this person what a classmate looked at. Summed by day so a week among
     150 classmates still fits. And their own reads of others, without whom. */
  cohortReadsOfMe: some(t.groupReadLedger, { fields: { groupId: t.groupReadLedger.groupId, door: t.groupReadLedger.door, readBy: t.groupReadLedger.readerSeat, day: t.groupReadLedger.day,
    readers: sql<number>`count(*)::int`, firstAt: sql<Date>`min(${t.groupReadLedger.at})` },
    where: mine(t.groupReadLedger.readProfileId), by: [t.groupReadLedger.day, t.groupReadLedger.groupId, t.groupReadLedger.door, t.groupReadLedger.readerSeat], groupBy: [t.groupReadLedger.groupId, t.groupReadLedger.door, t.groupReadLedger.readerSeat, t.groupReadLedger.day] }),
  cohortReadsByMe: some(t.groupReadLedger, { fields: { groupId: t.groupReadLedger.groupId, door: t.groupReadLedger.door, day: t.groupReadLedger.day, people: sql<number>`count(*)::int` },
    where: mine(t.groupReadLedger.readerProfileId), by: [t.groupReadLedger.day, t.groupReadLedger.groupId, t.groupReadLedger.door], groupBy: [t.groupReadLedger.groupId, t.groupReadLedger.door, t.groupReadLedger.day] }),
  broadcastListsAuthored: some(t.broadcastLists, { fields: { id: t.broadcastLists.id, groupId: t.broadcastLists.groupId, title: t.broadcastLists.title, intro: t.broadcastLists.intro, status: t.broadcastLists.status, createdAt: t.broadcastLists.createdAt, publishedAt: t.broadcastLists.publishedAt },
    where: mine(t.broadcastLists.createdByProfileId), by: [t.broadcastLists.createdAt, t.broadcastLists.id] }),
  broadcastItemSaves: whole(t.broadcastItemSaves, { where: mine(t.broadcastItemSaves.profileId), by: [t.broadcastItemSaves.savedAt, t.broadcastItemSaves.itemId] }),
  broadcastItemDismissals: whole(t.broadcastItemDismissals, { where: mine(t.broadcastItemDismissals.profileId), by: [t.broadcastItemDismissals.dismissedAt, t.broadcastItemDismissals.itemId] }),
  broadcastListReads: whole(t.broadcastListReads, { where: mine(t.broadcastListReads.profileId), by: [t.broadcastListReads.listId] }),
};
/** An introduction's own side depends on who is asking, so it is added when the section is read. */
const OWN_SIDE = {
  saidHelloAt: mySide(t.introductions.helloAAt, t.introductions.helloBAt), approved: mySide(t.introductions.answerA, t.introductions.answerB),
  approvedAt: mySide(t.introductions.answeredAAt, t.introductions.answeredBAt), notNowAt: mySide(t.introductions.declinedAAt, t.introductions.declinedBAt),
};

type Sections = typeof SECTIONS;
type Name = keyof Sections;
type RowsOf<K extends Name> = Sections[K] extends Section<infer Out> ? Out[] : never;
const NAMES = Object.keys(SECTIONS) as Name[];

/** The tables the file speaks for: every section's, and the two it opens with. */
export const EXPORTED_TABLES: ReadonlySet<PgTable> = new Set<PgTable>([t.profiles, t.accounts, ...NAMES.map((name) => SECTIONS[name].of)]);

/** What each section writes of a row, for the test that reads them. */
export const EXPORTED_COLUMNS: Record<string, string[]> = Object.fromEntries(NAMES.map((name) => [name, Object.keys(SECTIONS[name].fields)]));

/** Every other table, and why it is not in the file. */
export const LEFT_OUT: Record<string, string> = {
  /* keys and signing in: whoever holds the file would hold these too */
  accountPasskeys: "a way in, not memory", sessions: "a way in, not memory", agentKeys: "a hash of a key", keeperKeys: "a hash of a key", agentReadGrants: "which key may read which companion: kept with the keys",
  appleUsedNonces: "signing in", cliLoginCodes: "signing in", mobileLoginCodes: "signing in", webauthnChallenges: "signing in", loginFailures: "signing in, by a hash and no person", signupAdmissions: "signing in, before there is a person",
  oauthClients: "OAuth 2.1 registered client metadata, not memory", oauthAuthRequests: "short-lived OAuth consent request state", oauthGrants: "OAuth connection grant, kept with keys and never memory", oauthCodes: "short-lived OAuth authorization code hash", oauthTokens: "OAuth access and refresh token hashes",
  guestStarts: "counts of first visits, no person", guestKeepAttempts: "a counter against misuse",
  /* counters and money */
  accountAttachmentUploadLimits: "a counter against misuse", accountChatLimits: "a counter against misuse", accountMcpLimits: "a counter against misuse", accountReactionLimits: "a counter against misuse", accountRecallLimits: "a counter against misuse", accountTranscriptionLimits: "a counter against misuse", accountActionLimits: "a counter against misuse", accountModelSpend: "what WAKA paid, no words", oauthRateLimits: "a counter against misuse, by a hash and no person", cohortModelSpend: "what WAKA paid, no words", programMonthOn: "a program's own counts, of nobody",
  /* made again from what is in the file */
  inspirationEmbeddings: "numbers made from their words", signalEmbeddings: "numbers made from their words", introductionThemeVectors: "numbers made from WAKA's own phrases",
  profileEmbeddingIndexes: "bookkeeping of those numbers", embeddingIndexWork: "bookkeeping of those numbers", embeddingIndexAttempts: "bookkeeping of those numbers",
  /* work in progress */
  backgroundJobs: "work waiting to be done", backgroundJobRuns: "work that was done", inspirationProcessing: "how far the reading of an inspiration got", inspirationRevisions: "how many times it changed, a number", generationRevisions: "how many times it changed, a number",
  profilePrincipleHistory: "a count of principles made", inspirationSaveRequests: "so one press is not saved twice: ids and hashes", attachmentObjects: "where files lie in storage",
  /* people who find each other: what stands between them, and what waits */
  peopleFound: "how many were asked and until when: their own side of it is in peopleFound", peopleChats: "the talk itself, no words but the topic, which is in peopleChats for whoever wrote it", peopleReportReads: "who of the two that read reports read one, and when: never whose", peoplePairs: "that WAKA once brought two people up: about both, told to neither", peopleAsks: "WAKA's own questions, with no person in them", peopleLinks: "a hash of a key", peopleLinkTries: "a counter against misuse, by a hash", peopleTellings: "a notice waiting to be sent, no words",
  /* other people's, or everybody's */
  groupMoments: "the program's own schedule", cohortGroupings: "the program's own list of teams, buses and tours", talkRecordings: "a speaker's words", talkPassages: "a speaker's words", talkTranscriptLines: "a speaker's words",
  podSteps: "written from several people's inspirations", podProposals: "an organizer's, about several people", podProposalMembers: "an organizer's, about several people", podLasting: "about a pod, no person in it", groupTallies: "a count, no person in it",
  broadcastItems: "authored list items belong to a shared list, not a profile", accountActivityDays: "daily aggregate activity date, no words",
  adminAnalyticsSnapshots: "daily suppressed aggregate counts, no person in it", adminDirectoryReads: "admin audit log of directory reads, no private memory",
  adminPushSends: "admin notification send ledger, aggregate counts only and no recipient identity",
};

const PROFILE_FIELDS = { id: t.profiles.id, name: t.profiles.name, type: t.profiles.type, createdAt: t.profiles.createdAt, avatarUrl: t.profiles.avatarUrl, preferredLocale: t.profiles.preferredLocale, seasonZone: t.profiles.seasonZone,
  publicHandle: t.profiles.publicHandle, publicProfileEnabled: t.profiles.publicProfileEnabled, publicTopOfMindEnabled: t.profiles.publicTopOfMindEnabled };
/* How they sign in, as yes or no: never the hash, never what a provider calls them. */
const ACCOUNT_FIELDS = { email: t.accounts.email, emailVerifiedAt: t.accounts.emailVerifiedAt, onboardingCompletedAt: t.accounts.onboardingCompletedAt, createdAt: t.accounts.createdAt,
  termsVersion: t.accounts.termsVersion, privacyVersion: t.accounts.privacyVersion, legalAgreedAt: t.accounts.legalAgreedAt, ageAttestedAt: t.accounts.ageAttestedAt,
  hasPassword: sql<boolean>`${t.accounts.passwordHash} IS NOT NULL`, withGoogle: sql<boolean>`${t.accounts.googleSub} IS NOT NULL`, withApple: sql<boolean>`${t.accounts.appleSub} IS NOT NULL` };

export type ProfileExport = { profile: Row<typeof PROFILE_FIELDS> | null; account: Row<typeof ACCOUNT_FIELDS> | null }
  & { [K in Exclude<Name, "askedBefore">]: RowsOf<K> } & { askedBefore?: RowsOf<"askedBefore"> };
export interface ExportPart { export: Partial<ProfileExport>; /** Where the next part goes on from. Null: this was the last. */ next: string | null }

/** Where a part ended: a section, and the key of its last row. Null: at its first. */
interface Place { section: Name; key: string[] | null }
const say = (place: Place) => Buffer.from(JSON.stringify([place.section, place.key]), "utf8").toString("base64url");
function heard(raw: string): Place {
  try {
    const [section, key] = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as unknown[];
    if (typeof section === "string" && Object.hasOwn(SECTIONS, section)
      && (key === null || (Array.isArray(key) && key.length === SECTIONS[section as Name].by.length && key.every((part) => typeof part === "string" && part.length <= 200)))) return { section: section as Name, key: key as string[] | null };
  } catch { /* not one of ours */ }
  throw new ProfileExportError("export_cursor_invalid");
}

/** One page of a section after a row, each row with the key it is named by. The key is the database's own
 * text of it: a Date would drop the microseconds and read the last row twice. */
async function readPage(db: Reader, name: Name, profileId: string, now: Date, key: string[] | null) {
  const section = SECTIONS[name] as Section<unknown>;
  const row: Fields = name === "introductions" ? { ...section.fields, ...Object.fromEntries(Object.entries(OWN_SIDE).map(([field, side]) => [field, side(profileId)])) } : section.fields;
  const after = key ? sql`(${sql.join(section.by, sql`, `)}) > (${sql.join(section.by.map((column, at) => sql`${key[at]!}::${sql.raw(column.getSQLType())}`), sql`, `)})` : undefined;
  const asked = db.select({ row, key: sql<string[]>`ARRAY[${sql.join(section.by.map((column) => sql`${column}::text`), sql`, `)}]` }).from(section.of as typeof t.inspirations).where(and(section.where(profileId, now), after)).$dynamic();
  const rows = await (section.groupBy ? asked.groupBy(...section.groupBy) : asked).orderBy(...section.by.map((column) => asc(column))).limit(PAGE_ROWS);
  return rows.map((one) => ({ key: one.key, row: section.map(plain(one.row as Record<string, unknown>) as never, now) }));
}

/**
 * One part, from where the last ended (`after`; null for the first). It holds at
 * least one row whatever its size, so it always goes on. Throws `export_busy`
 * while another part for the same profile is being read.
 */
export async function readExportPart(db: WakaDb, profileId: string, after: string | null, limits: ExportPartLimits = EXPORT_PART): Promise<ExportPart> {
  const place = after ? heard(after) : null;
  return db.transaction(async (tx) => {
    await tx.execute(sql`SET LOCAL statement_timeout = '5s'`);
    const [turn] = await tx.execute(sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${`profile-export:${profileId}`}, 0)) AS mine`) as unknown as Array<{ mine: boolean }>;
    if (!turn?.mine) throw new ProfileExportError("export_busy");
    const now = new Date(), started = performance.now(), part: Record<string, unknown> = {};
    let bytes = 16 * 1024, rows = 0;
    if (!place) {
      const [profile] = await tx.select(PROFILE_FIELDS).from(t.profiles).where(eq(t.profiles.id, profileId)).limit(1);
      const [account] = await tx.select(ACCOUNT_FIELDS).from(t.accounts).innerJoin(t.profiles, eq(t.profiles.accountId, t.accounts.id)).where(eq(t.profiles.id, profileId)).limit(1);
      part.profile = profile ?? null; part.account = account ?? null;
    }
    for (let at = place ? NAMES.indexOf(place.section) : 0; at < NAMES.length; at += 1) {
      const name = NAMES[at]!, said: unknown[] = [];
      let key = place && place.section === name ? place.key : null;
      const stop = (): ExportPart => { if (said.length || !(SECTIONS[name] as Section<unknown>).quietWhenEmpty) part[name] = said; return { export: part as Partial<ProfileExport>, next: say({ section: name, key }) }; };
      for (;;) {
        if (rows > 0 && performance.now() - started >= limits.ms) return stop();
        const page = await readPage(tx as unknown as Reader, name, profileId, now, key);
        for (const one of page) {
          bytes += Buffer.byteLength(JSON.stringify(one.row)) + 1;
          if (rows > 0 && bytes > limits.bytes) return stop();
          said.push(one.row); key = one.key; rows += 1;
        }
        if (page.length < PAGE_ROWS) break;
      }
      if (said.length || !(SECTIONS[name] as Section<unknown>).quietWhenEmpty) part[name] = said;
    }
    return { export: part as Partial<ProfileExport>, next: null };
  }, { isolationLevel: "repeatable read", accessMode: "read only" });
}

/** The parts put together, as the page puts them together (`lib/whole-export.ts` on the web). */
export async function assembleProfileExport(db: WakaDb, profileId: string, limits?: ExportPartLimits): Promise<ProfileExport> {
  const file: Record<string, unknown> = {};
  let next: string | null = null;
  do {
    const part: ExportPart = await readExportPart(db, profileId, next, limits);
    for (const [name, rows] of Object.entries(part.export)) file[name] = Array.isArray(rows) && Array.isArray(file[name]) ? [...file[name] as unknown[], ...rows] : rows;
    next = part.next;
  } while (next);
  return file as ProfileExport;
}
