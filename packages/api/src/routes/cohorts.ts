/**
 * `/api/groups` for cohorts, and the per-save door under `/api/inspirations`
 * (goal `the-week-comes-home`, task group C).
 *
 * Rules in front of every handler, in this order:
 *
 *   1. THE FLAG. With `WAKA_COHORTS` unset every route answers 404 "not
 *      available" before reading anything. Leaving is the one exception:
 *      getting out must never depend on a flag.
 *   2. SIGNED IN, AS A PERSON. Every route but the join preview needs a
 *      session, and `humanSessionsOnly` refuses agents, keeper keys (and so
 *      MCP clients holding one) and unkept first visits.
 *   3. MEMBERSHIP FIRST. A group-scoped route resolves the caller's seat in a
 *      COHORT before anything else; a non-member, or a room or pod id, gets
 *      404, never 403, so an id is never confirmed to exist.
 *   4. THE ORGANIZER IS THE OWNER. Creating needs the account on
 *      `WAKA_COHORT_ORGANIZERS`; replacing the schedule needs the owner seat.
 *   5. A READ OF ANOTHER PERSON IS WRITTEN DOWN. An answer that holds anyone
 *      but the asker gets its line in the read ledger before it is served,
 *      and is not served without one (`lib/read-ledger.ts`).
 *
 * Responses are `Cache-Control: private, no-store`.
 */
import { cohortSpendStep } from '../lib/cohort-spend.js';
import { PRINCIPLE_SHARE_CONSENT_VERSION, readSharedPrinciples, sharePrinciple, sharedPrinciplesAvailable, unsharePrinciple } from '../lib/cohort-principles.js';
import { createHash } from 'node:crypto';
import { bodyLimit } from 'hono/body-limit';
import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { z } from 'zod';
import { and, eq, sql } from 'drizzle-orm';
import { accounts, cohortGroupingKindValues, profiles } from '../db/index.js';
import { readWhoElse } from '../lib/who-else.js';
import { countDecline, noteWhoElseShown } from '../lib/cohort-sharing-record.js';
import { readLedger } from '../lib/read-ledger.js';
import { getAdminEmailAllowlist, isAdminUser } from '../lib/admin-auth.js';
import { readOutcomesReport } from '../lib/outcomes-report.js';
import { readProgramMonthOn } from '../lib/program-month-on.js';
import { readCohortAfter, readCohortPeople } from '../lib/cohort-place.js';
import { findLostPodStep, answerPodStep, podsWithoutStep } from '../lib/pod-steps.js';
import { together } from '../lib/together.js';
import { answerTonightLine, readTonightLine, readTonightTotals } from '../lib/tonight-line.js';
import { answerWeekReading, readWeekReading, readWeekReadingTotals, readWeekReadingAndWriting, weekReadingDue, weekReadingOffered } from '../lib/week-reading.js';
import { lostPodStepAsked } from '../lib/pod-lasting.js';
import { enqueueMarkQuotes, enqueuePodSteps, enqueueWeekReading } from '../lib/queue.js';
import { quoteFromTranscript, takeInTalkTranscript, lineIsTheSpeakers, talkTranscriptWords, transcriptFits, TRANSCRIPT_LINE_MAX_CHARS, TRANSCRIPT_MAX_BYTES, TRANSCRIPT_MAX_LINES } from '../lib/talk-transcript.js';
import { askTalkRecording, takeDownTalkRecording, talkRecordingArrived, talkStore, TALK_MAX_SECONDS, type TalkStore } from '../lib/talk-recordings.js';
import { answerMeeting, readMeetingTotals, readMyMeetings, suggestMeetings } from '../lib/meetings.js';
import { noticeCoversGroupings } from '../lib/cohort-notice.js';
import { listGroupings, readGroupingTotals, replaceGroupings, setOwnGroupings } from '../lib/cohort-groupings.js';
import { clearPodOptIn, decidePodProposal, listPodProposals, POD_EDIT_MAX, POD_LINE_MAX, proposePods, readPodStanding, setPodMet, setPodOptIn } from '../lib/pods.js';
import {
  adminHubAvailable,
  archiveBroadcastList,
  createBroadcastList,
  createBroadcastListSchema,
  listAuthoredLists,
  publishBroadcastList,
  publishBroadcastListSchema,
  revisionActionSchema,
  updateBroadcastList,
  updateBroadcastListSchema,
  takeBackWhatWasSaid,
} from '../lib/broadcast-lists.js';

import {
  cohortsAvailable,
  createCohort,
  joinCohort,
  fieldStands,
  firstOf,
  leaveCohort,
  listCohortsFor,
  listMoments,
  loadCohortMembership,
  mayOrganizeCohorts,
  placeInCohort,
  readCohortField,
  readCohortRoster,
  readJoinPreview,
  replaceMoments,
  readOwnPlacement, takeOutOfCohort,
} from '../lib/cohorts.js';
import { getDb } from '../lib/db.js';
import { cohortNotice } from '../lib/cohort-notice.js';
import { normalizeSupportedLocale } from '../lib/locales.js';
import { humanSessionsOnly, onlyWhoPressed, requireAuth, type AuthEnv } from '../lib/middleware.js';

const NOT_AVAILABLE = { error: 'Cohorts are not available' } as const;
const NOT_FOUND = { error: 'Cohort not found' } as const;

const uuid = z.string().uuid();
const isTimezone = (zone: string) => { try { new Intl.DateTimeFormat('en-US', { timeZone: zone }); return true; } catch { return false; } };
const createSchema = z.object({
  name: z.string().trim().min(1).max(120),
  timezone: z.string().trim().min(1).max(64).refine(isTimezone, 'Unknown timezone'),
}).strict();
const joinSchema = z.object({ code: z.string().trim().min(4).max(64), noticeVersion: z.string().min(1).max(64), locale: z.enum(['en-US', 'ko-KR']).optional(),
  /** The name classmates will see, when the profile has none yet. */
  name: z.string().trim().min(1).max(120).optional() }).strict();
const momentSchema = z.object({
  id: uuid.optional(),
  title: z.string().trim().min(1).max(200),
  speaker: z.string().trim().max(200).nullable().optional(),
  startsAt: z.string().datetime({ offset: true }),
  endsAt: z.string().datetime({ offset: true }),
  groupingId: uuid.nullable().optional(),
}).strict().refine((m) => Date.parse(m.endsAt) > Date.parse(m.startsAt), 'A moment ends after it starts');
/** `speakerSaidYes` is the organizer's word that the speaker agreed (ruling 7); without it there is no recording. */
const recordingSchema = z.object({ startedAt: z.string().datetime(), seconds: z.number().int().min(1).max(TALK_MAX_SECONDS), speakerSaidYes: z.literal(true) }).strict();
/** The same yes. Timed lines only: a speaker's name has nowhere to go in it, and is refused. */
const second = z.number().int().min(0).max(TALK_MAX_SECONDS + 60);
const transcriptSchema = z.object({ startedAt: z.string().datetime(), speakerSaidYes: z.literal(true),
  lines: z.array(z.object({ from: second, to: second, text: z.string().trim().min(1).max(TRANSCRIPT_LINE_MAX_CHARS), bySpeaker: z.boolean().optional() }).strict()).min(1).max(TRANSCRIPT_MAX_LINES) }).strict()
  .refine((body) => transcriptFits(body.lines));
const momentsSchema = z.object({ moments: z.array(momentSchema).max(200) }).strict();
/** The week's teams, buses and tours: a kind and a label, and nowhere to put a name. No two of a kind are called the same. */
const groupingsSchema = z.object({ groupings: z.array(z.object({ id: uuid.optional(), kind: z.enum(cohortGroupingKindValues), label: z.string().trim().min(1).max(60) }).strict()).max(100) }).strict()
  .refine(({ groupings }) => new Set(groupings.map((one) => `${one.kind}:${one.label}`)).size === groupings.length && new Set(groupings.flatMap((one) => one.id ?? [])).size === groupings.filter((one) => one.id).length);
const ownGroupingsSchema = z.object({ groupingIds: z.array(uuid).max(100) }).strict();
/** The yes to sharing one principle: the revision of the sentence they were reading, and the wording they were shown. */
const sharePrincipleSchema = z.object({ statementRevision: z.string().regex(/^[1-9][0-9]{0,18}$/),
  consentVersion: z.literal(PRINCIPLE_SHARE_CONSENT_VERSION), locale: z.enum(['en-US', 'ko-KR']) }).strict();
const placeSchema = z.object({ momentId: uuid.nullable().optional() }).strict();
const podYesSchema = z.object({ city: z.string().trim().max(80).nullable().optional() }).strict();
const podMetSchema = z.object({ met: z.boolean(), how: z.enum(['in_person', 'online']).optional() }).strict();
const podStepAnswerSchema = z.object({ answer: z.enum(['done', 'not_for_me']) }).strict();
const weekAnswerSchema = z.object({ verdict: z.enum(['true', 'partly', 'not_true']), novelty: z.enum(['knew', 'new']).nullable().optional() }).strict();
const meetingAnswerSchema = z.object({ answer: z.enum(['keep_talking', 'not_now']) }).strict();
const decisionSchema = z.object({
  approve: z.boolean(),
  line: z.string().trim().max(POD_LINE_MAX).nullable().optional(),
  members: z.array(uuid).min(1).max(POD_EDIT_MAX).optional(),
}).strict();

export interface CohortRouteDependencies {
  getDatabase?: typeof getDb;
  authMiddleware?: MiddlewareHandler<AuthEnv>;
  available?: () => boolean;
  /** The second flag, for a principle its owner puts in the cohort; off unless both are on. */
  sharedPrinciples?: () => boolean;
  mayOrganize?: (email: string) => boolean;
  /** Whether the notice in force names teams, buses and tours. Until it does none can be added; a test says it does. */
  groupingsCovered?: () => boolean;
  /** Asks the queue for a student's week reading; a test runs it in place. */
  askWeekReading?: (profileId: string, groupId: string) => Promise<unknown>;
  /** Where a talk's recording is kept, and who asks for the words behind a student's marks (F3). */
  store?: TalkStore;
  askMarkQuotes?: (profileId: string, momentId: string) => Promise<unknown>;
  /** Asks the queue for the pods' steps; a test runs it in place. */
  askPodSteps?: (organizerProfileId: string, groupId: string) => Promise<unknown>;
}

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T | null> {
  try { const parsed = schema.safeParse(await c.req.json()); return parsed.success ? parsed.data : null; } catch { return null; }
}

/** How many of the others' saves a page shows before "more": only those are read and sent. Not said, everything is. */
const firstAsked = (c: Context): number | undefined => { const first = c.req.query('first'); return first !== undefined && /^\d{1,2}$/.test(first) ? Number(first) : undefined; };
/** What a page was sent, as it says it back to ask whether that still stands. A day has its own: the first look of a day is sent whole, and so is written down as a read of that day. */
const pageSeen = (c: Context<AuthEnv>, what: string) => createHash('sha256').update(`${new Date().toISOString().slice(0, 10)}\n${c.get('session').profile.id}\n${what}`).digest('base64url').slice(0, 22);
/** The answer with what to say back, or only that it is the same, which names nobody and sends nothing again. */
function sameAsSeen<T extends object>(c: Context<AuthEnv>, answer: T): (T & { seen: string }) | T | { same: true } {
  const had = c.req.query('seen');
  if (had === undefined) return answer;
  const seen = pageSeen(c, JSON.stringify(answer));
  return seen === had ? { same: true } : { ...answer, seen };
}

const podStepNotAsked = (error: unknown) => console.error('a lost pod step was not asked for', error instanceof Error ? error.name : 'error');

/** Keeping the first showing never costs the student their answer: a write that does not go through is logged and the names are still served. */
async function whoElseShown(db: Parameters<typeof noteWhoElseShown>[0], input: Parameters<typeof noteWhoElseShown>[1]): Promise<void> {
  try { await noteWhoElseShown(db, input); } catch (error) { console.error('who-else first showing was not recorded', error instanceof Error ? error.name : 'error'); }
}

/** Mounted at `/api/groups`. */
export function createCohortRoutes(deps: CohortRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const available = deps.available ?? (() => cohortsAvailable());
  const groupingsCovered = deps.groupingsCovered ?? noticeCoversGroupings;
  const store = deps.store ?? talkStore, askMarkQuotes = deps.askMarkQuotes ?? enqueueMarkQuotes;
  const mayOrganize = deps.mayOrganize ?? ((email: string) => mayOrganizeCohorts(email));
  const auth = deps.authMiddleware ?? requireAuth;
  const isPreview = (c: Context) => c.req.method === 'GET' && /\/join\/[^/]+$/.test(c.req.path);

  routes.use('*', async (c, next) => { c.header('Cache-Control', 'private, no-store'); await next(); });
  routes.use('*', async (c, next) => (isPreview(c) ? next() : auth(c, next)));
  routes.use('*', async (c, next) => (isPreview(c) ? next() : humanSessionsOnly(c, next)));
  routes.use('*', async (c, next) => (isPreview(c) ? next() : onlyWhoPressed(c, next)));
  /* THE READ LEDGER ("what has to be true", 4): every answer of this router
     that holds another person is written down before it leaves, or it does
     not leave (`lib/read-ledger.ts`). */
  routes.use('*', readLedger({ getDatabase, readerOf: (c) => (c as Context<AuthEnv>).get('session')?.profile.id ?? null }));

  const me = (c: Context<AuthEnv>) => c.get('session').profile.id;
  const seat = async (c: Context<AuthEnv>) => {
    const id = uuid.safeParse(c.req.param('groupId'));
    if (!id.success) return null;
    return loadCohortMembership(getDatabase(), id.data, me(c));
  };
  /* A page asks whether they sit here and for what it shows in one trip.
     Without the seat nothing that was read is looked at: the same 404. */
  const seatAnd = async <T>(c: Context<AuthEnv>, read: (groupId: string) => Promise<T>) => {
    const id = uuid.safeParse(c.req.param('groupId'));
    if (!id.success) return null;
    const [membership, value] = await together(() => loadCohortMembership(getDatabase(), id.data, me(c)), () => read(id.data));
    return membership ? { ...membership, value } : null;
  };

  /* Signed out too: the cohort's name and the notice, in the reader's language. */
  routes.get('/join/:code', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const preview = await readJoinPreview(getDatabase(), c.req.param('code'), normalizeSupportedLocale(c.req.query('locale')));
    return preview ? c.json(preview) : c.json(NOT_FOUND, 404);
  });

  /* "Not now" on the notice: counted for the cohort, with nobody in the
     count ("what has to be true", 2). The answer says nothing either way. */
  routes.post('/join/:code/decline', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    return await countDecline(getDatabase(), c.req.param('code')) ? c.body(null, 204) : c.json(NOT_FOUND, 404);
  });

  routes.get('/', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const code = c.req.query('code'), cohorts = await listCohortsFor(getDatabase(), me(c), code);
    /* asked with a link, by somebody already in: the notice too, for one an admin
       seated who has yet to read it, and whose link has since been closed */
    return c.json(code !== undefined && cohorts.length ? { cohorts, notice: cohortNotice(normalizeSupportedLocale(c.req.query('locale'))) } : { cohorts });
  });

  /* WHY THE CONSOLE DOES NOT OPEN, for the person it will not open for: which
     of the two lists their own address is not on. It says nothing of anybody
     else, and nothing of an address that is not proven to be theirs. */
  routes.get('/console', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const mine = c.get('session').account.id;
    const [account] = await getDatabase().select({ email: accounts.email, verified: accounts.emailVerifiedAt }).from(accounts).where(eq(accounts.id, mine)).limit(1);
    const proven = Boolean(account?.verified);
    return c.json({ proven, admin: proven && isAdminUser({ email: account!.email, emailVerified: true }), organizer: proven && mayOrganize(account!.email) });
  });

  routes.post('/', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    /* The allow-list names an email, so the email must be proven: a password
       sign-up has a session before it has a verified address, and whoever
       signed up first with an organizer's address would otherwise own the
       cohort (security audit, 2026-12-23). */
    const [account] = await getDatabase().select({ verified: accounts.emailVerifiedAt }).from(accounts)
      .where(eq(accounts.id, c.get('session').account.id)).limit(1);
    if (!account?.verified || !mayOrganize(c.get('session').account.email)) return c.json({ error: 'Only an organizer may create a cohort' }, 403);
    const body = await readBody(c, createSchema);
    if (!body) return c.json({ error: 'Invalid cohort' }, 400);
    return c.json({ cohort: await createCohort(getDatabase(), { ...body, ownerProfileId: me(c) }) }, 201);
  });

  routes.post('/join', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const body = await readBody(c, joinSchema);
    if (!body) return c.json({ error: 'Invalid join' }, 400);
    /* The language recorded is the one the notice was read in, sent by the
       page that showed it; the profile's preference only when it says none. */
    /* A cohort names its people to each other (who else, the field), so
       nobody joins nameless: a profile with no name gives one here, and the
       one it gives fills only an empty name, never replaces a chosen one. */
    const db = getDatabase();
    const [current] = await db.select({ name: profiles.name }).from(profiles).where(eq(profiles.id, me(c)));
    if (!current?.name.trim()) {
      if (!body.name) return c.json({ error: 'A name classmates can call you is needed', code: 'name_required' }, 400);
      await db.update(profiles).set({ name: body.name, updatedAt: new Date() }).where(and(eq(profiles.id, me(c)), sql`btrim(${profiles.name}) = ''`));
    }
    const result = await joinCohort(db, { code: body.code, noticeVersion: body.noticeVersion, profileId: me(c), locale: body.locale ?? c.get('session').profile.preferredLocale });
    if (!result.ok) return result.reason === 'not_found' ? c.json(NOT_FOUND, 404) : c.json({ error: 'The notice has changed; read it again' }, 409);
    return c.json({ cohort: { id: result.groupId, name: result.name }, alreadyMember: result.alreadyMember });
  });

  /* Leaving works with the flag off: getting out never depends on a flag. */
  routes.post('/:groupId/leave', async (c) => {
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    /* The organizer is the only one who can change the schedule, and nobody
       is promoted into that seat, so the organizer does not leave; erasing
       the account still ends the seat (security audit, 2026-12-23). */
    if (membership.role === 'owner') return c.json({ error: 'The organizer cannot leave the cohort' }, 409);
    await leaveCohort(getDatabase(), membership.groupId, me(c));
    return c.json({ left: true });
  });

  routes.get('/:groupId/moments', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const seen = await seatAnd(c, (groupId) => listMoments(getDatabase(), groupId, me(c)));
    if (!seen) return c.json(NOT_FOUND, 404);
    return c.json({ moments: seen.value });
  });

  routes.put('/:groupId/moments', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    if (membership.role !== 'owner') return c.json({ error: 'Only the organizer may change the schedule' }, 403);
    const body = await readBody(c, momentsSchema);
    if (!body) return c.json({ error: 'Invalid schedule' }, 400);
    const result = await replaceMoments(getDatabase(), membership.groupId, body.moments);
    if (!result.ok) return c.json({ error: { moment_has_saves: 'These moments hold saves and stay', unknown_moment: 'Unknown moment', unknown_grouping: 'Unknown team, bus or tour' }[result.reason], ids: result.ids }, 409);
    return c.json({ moments: await listMoments(getDatabase(), membership.groupId, me(c)) });
  });

  /* The place's people (task E4): names and hues, never a count. */
  routes.get('/:groupId/people', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const seen = await seatAnd(c, (groupId) => readCohortPeople(getDatabase(), groupId, me(c)));
    if (!seen) return c.json(NOT_FOUND, 404);
    return c.json({ people: seen.value });
  });

  /* The program's recording of a talk (plan F3, ruling 7): the organizer's
     seat, and only once they say the speaker agreed. Nothing here says who
     marked what, or when. */
  const recordingOf = async (c: Context<AuthEnv>) => {
    const membership = await organizer(c), momentId = uuid.safeParse(c.req.param('momentId'));
    return membership && momentId.success ? { groupId: membership.groupId, momentId: momentId.data } : null;
  };
  routes.post('/:groupId/moments/:momentId/recording', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const target = await recordingOf(c);
    if (!target) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, recordingSchema);
    if (!body) return c.json({ error: 'Invalid recording' }, 400);
    const ticket = await askTalkRecording(getDatabase(), store, { ...target, organizerProfileId: me(c), startedAt: new Date(body.startedAt), seconds: body.seconds });
    return ticket ? c.json(ticket, 201) : c.json(NOT_FOUND, 404);
  });
  routes.post('/:groupId/moments/:momentId/recording/arrived', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const target = await recordingOf(c);
    if (!target) return c.json(NOT_FOUND, 404);
    const waiting = await talkRecordingArrived(getDatabase(), store, target);
    if (!waiting) return c.json({ error: 'The recording is not all there' }, 409);
    for (const profileId of waiting) await askMarkQuotes(profileId, target.momentId);
    return c.json({ recording: true });
  });
  /* Or a transcript with times, in place of the sound: the words are on the
     marks before this answers, and only their Korean is left to the queue. */
  routes.post('/:groupId/moments/:momentId/recording/transcript', bodyLimit({ maxSize: TRANSCRIPT_MAX_BYTES, onError: (c) => c.json({ error: 'The transcript is too large' }, 413) }), async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const target = await recordingOf(c);
    if (!target) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, transcriptSchema);
    if (!body) return c.json({ error: 'Invalid transcript' }, 400);
    if (!await takeInTalkTranscript(getDatabase(), { ...target, startedAt: new Date(body.startedAt), lines: body.lines })) return c.json(NOT_FOUND, 404);
    for (const profileId of await quoteFromTranscript(getDatabase(), target) ?? []) await askMarkQuotes(profileId, target.momentId);
    return c.json({ recording: true }, 201);
  });
  /* The transcript's own lines, for choosing what to share from it. Its organizer's alone: another
     admin, and every student, gets the 404 that a talk without one gets. Nothing of who marked it. */
  routes.get('/:groupId/moments/:momentId/recording/lines', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const target = await recordingOf(c);
    const lines = target && await talkTranscriptWords(getDatabase(), target, new Date());
    return lines ? c.json({ lines }) : c.json(NOT_FOUND, 404);
  });
  /* "This is the speaker too": the file put a line under another name. Said once, for the line. */
  routes.put('/:groupId/moments/:momentId/recording/lines/:position/speaker', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const target = await recordingOf(c), position = z.coerce.number().int().min(0).max(TRANSCRIPT_MAX_LINES).safeParse(c.req.param('position'));
    return target && position.success && await lineIsTheSpeakers(getDatabase(), { ...target, position: position.data }, new Date()) ? c.json({ bySpeaker: true }) : c.json(NOT_FOUND, 404);
  });
  /* Taking it down works with the flag off, like leaving. The lines shared from it go with it. */
  routes.delete('/:groupId/moments/:momentId/recording', async (c) => {
    const target = await recordingOf(c);
    if (!target) return c.json(NOT_FOUND, 404);
    await getDatabase().transaction(async (tx) => { await takeDownTalkRecording(tx, target); await takeBackWhatWasSaid(tx, target); });
    return c.json({ recording: false });
  });

  /* After a talk (task E4): my marks with who else kept the same, and the
     classmates' saves under it. Before it ends, nothing. */
  routes.get('/:groupId/moments/:momentId/after', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const momentId = uuid.safeParse(c.req.param('momentId'));
    const membership = momentId.success ? await seatAnd(c, (groupId) => readCohortAfter(getDatabase(), { groupId, momentId: momentId.data, profileId: me(c), first: firstAsked(c) })) : null;
    if (!membership) return c.json(NOT_FOUND, 404);
    const after = membership.value;
    const named = after?.mine.filter((mark) => mark.alsoBy.length).map((mark) => mark.inspirationId) ?? [];
    if (named.length) await whoElseShown(getDatabase(), { profileId: me(c), inspirationIds: named, groupId: membership.groupId });
    if (!after) return c.json(NOT_FOUND, 404);
    /* A page from before this asks for neither: it is answered as it was. */
    return c.json(firstAsked(c) === undefined && c.req.query('seen') === undefined ? { ended: after.ended, mine: after.mine, others: after.others } : sameAsSeen(c, after));
  });

  /* Pods (task F4, ruling 2). A student's own yes, and their pod once the
     organizer approved it: names only. */
  routes.get('/:groupId/pod', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seatAnd(c, (groupId) => together(
      () => findLostPodStep(getDatabase(), { cohortId: groupId, profileId: me(c) }).catch((error: unknown) => { podStepNotAsked(error); return null; }),
      () => readPodStanding(getDatabase(), groupId, me(c))));
    if (!membership) return c.json(NOT_FOUND, 404);
    const [lost, standing] = membership.value;
    if (!lost) return c.json(standing);
    /* A step lost with a member or a save is asked for again, once, when one of
       those who stayed looks. No model call here: the queue writes it, under
       the organizer's budget. It never costs them the answer. */
    try {
      await (deps.askPodSteps ?? enqueuePodSteps)(lost.organizerProfileId, membership.groupId);
      await lostPodStepAsked(getDatabase(), lost);
    } catch (error) { podStepNotAsked(error); }
    return c.json(await readPodStanding(getDatabase(), membership.groupId, me(c)));
  });

  routes.put('/:groupId/pod-yes', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    if (membership.role === 'owner') return c.json({ error: 'The organizer forms the pods' }, 409);
    const body = await readBody(c, podYesSchema);
    if (!body) return c.json({ error: 'Invalid' }, 400);
    await setPodOptIn(getDatabase(), { groupId: membership.groupId, profileId: me(c), city: body.city || null });
    return c.json(await readPodStanding(getDatabase(), membership.groupId, me(c)));
  });

  /* The pod's step (plan F5): Done / Not for me, the pod's, by any member. */
  routes.put('/:groupId/pod-step/answer', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, podStepAnswerSchema);
    if (!body) return c.json({ error: 'Invalid answer' }, 400);
    if (!await answerPodStep(getDatabase(), { cohortId: membership.groupId, profileId: me(c), answer: body.answer })) return c.json(NOT_FOUND, 404);
    return c.json(await readPodStanding(getDatabase(), membership.groupId, me(c)));
  });

  /* We met today: the pod's, by any member; pressed again it is taken back. */
  routes.put('/:groupId/pod-met', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, podMetSchema);
    if (!body) return c.json({ error: 'Invalid' }, 400);
    if (!await setPodMet(getDatabase(), { cohortId: membership.groupId, profileId: me(c), met: body.met, how: body.how })) return c.json(NOT_FOUND, 404);
    return c.json(await readPodStanding(getDatabase(), membership.groupId, me(c)));
  });

  /* Saying no again is never behind the flag, like leaving. */
  routes.delete('/:groupId/pod-yes', async (c) => {
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    await clearPodOptIn(getDatabase(), { groupId: membership.groupId, profileId: me(c) });
    return c.body(null, 204);
  });

  /* The week's reading (plan F2): mine only, with the saves it rests on, and whether the one
     asked for is still being written. */
  routes.get('/:groupId/week-reading', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const seen = await seatAnd(c, (groupId) => readWeekReadingAndWriting(getDatabase(), me(c), groupId));
    if (!seen) return c.json(NOT_FOUND, 404);
    return c.json(seen.value);
  });

  /* Asked right after a save: is there a reading to offer? No model call. */
  routes.get('/:groupId/week-reading/offer', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const seen = await seatAnd(c, (groupId) => weekReadingOffered(getDatabase(), { profileId: me(c), groupId }));
    if (!seen) return c.json(NOT_FOUND, 404);
    return c.json({ offered: seen.role !== 'owner' && seen.value });
  });

  routes.post('/:groupId/week-reading', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    if (membership.role === 'owner') return c.json({ error: 'The organizer has no week to read' }, 409);
    /* No model call here: the drain writes it, where the budget counts it
       (`write_week_reading`). Too few saves, or nothing new since the last
       reading, is answered at once. */
    const input = { profileId: me(c), groupId: membership.groupId };
    const due = await weekReadingDue(getDatabase(), input);
    if (due === 'due') await (deps.askWeekReading ?? enqueueWeekReading)(input.profileId, input.groupId);
    return c.json({ outcome: due === 'due' ? 'asked' : due, reading: await readWeekReading(getDatabase(), me(c), membership.groupId) }, due === 'due' ? 202 : 200);
  });

  routes.put('/:groupId/week-reading/:readingId/answer', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    const readingId = uuid.safeParse(c.req.param('readingId'));
    if (!membership || !readingId.success) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, weekAnswerSchema);
    if (!body) return c.json({ error: 'Invalid answer' }, 400);
    const ok = await answerWeekReading(getDatabase(), { profileId: me(c), groupId: membership.groupId, readingId: readingId.data, verdict: body.verdict, novelty: body.novelty ?? null });
    if (!ok) return c.json(NOT_FOUND, 404);
    return c.json({ reading: await readWeekReading(getDatabase(), me(c), membership.groupId) });
  });

  /* Tonight's line (plan F1): mine only, written by the queue in the evening. */
  routes.get('/:groupId/tonight', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const seen = await seatAnd(c, (groupId) => readTonightLine(getDatabase(), me(c), groupId));
    if (!seen) return c.json(NOT_FOUND, 404);
    return c.json({ line: seen.value });
  });

  routes.put('/:groupId/tonight/:lineId/answer', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    const lineId = uuid.safeParse(c.req.param('lineId'));
    if (!membership || !lineId.success) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, weekAnswerSchema);
    if (!body) return c.json({ error: 'Invalid answer' }, 400);
    const ok = await answerTonightLine(getDatabase(), { profileId: me(c), groupId: membership.groupId, lineId: lineId.data, verdict: body.verdict, novelty: body.novelty ?? null });
    if (!ok) return c.json(NOT_FOUND, 404);
    return c.json({ line: await readTonightLine(getDatabase(), me(c), membership.groupId) });
  });

  /* Meetings during the week (Phase 9): mine, with my own press only. */
  routes.get('/:groupId/meetings', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const seen = await seatAnd(c, (groupId) => readMyMeetings(getDatabase(), groupId, me(c)));
    if (!seen) return c.json(NOT_FOUND, 404);
    return c.json({ meetings: seen.value });
  });

  routes.put('/:groupId/meetings/:meetingId/answer', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    const meetingId = uuid.safeParse(c.req.param('meetingId'));
    if (!membership || !meetingId.success) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, meetingAnswerSchema);
    if (!body) return c.json({ error: 'Invalid answer' }, 400);
    const ok = await answerMeeting(getDatabase(), { groupId: membership.groupId, meetingId: meetingId.data, profileId: me(c), answer: body.answer });
    if (!ok) return c.json(NOT_FOUND, 404);
    return c.json({ meetings: await readMyMeetings(getDatabase(), membership.groupId, me(c)) });
  });

  /* The organizer's console (task G1): the owner seat only. */
  const organizer = async (c: Context<AuthEnv>) => {
    const membership = await seat(c);
    return membership?.role === 'owner' ? membership : null;
  };

  /* The week's teams, buses and tours (`lib/cohort-groupings.ts`). The list is
     the organizer's; which of it a student is in is that student's own word,
     read back to them and to nobody else. None is added before the notice
     students say yes to names them; one already there can be renamed or removed. */
  routes.get('/:groupId/groupings', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const seen = await seatAnd(c, (groupId) => listGroupings(getDatabase(), groupId, me(c)));
    if (!seen) return c.json(NOT_FOUND, 404);
    return c.json({ groupings: seen.value });
  });
  routes.put('/:groupId/groupings/mine', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    if (membership.role === 'owner') return c.json({ error: 'The organizer is in none of these' }, 409);
    const body = await readBody(c, ownGroupingsSchema);
    if (!body) return c.json({ error: 'Invalid choice' }, 400);
    const kept = await setOwnGroupings(getDatabase(), { groupId: membership.groupId, profileId: me(c), groupingIds: body.groupingIds });
    if (kept !== 'ok') return c.json({ error: kept === 'one_of_a_kind' ? 'One team and one bus at most' : 'Unknown team, bus or tour', code: kept }, 409);
    return c.json({ groupings: await listGroupings(getDatabase(), membership.groupId, me(c)) });
  });
  routes.put('/:groupId/groupings', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, groupingsSchema);
    if (!body) return c.json({ error: 'Invalid list' }, 400);
    if (body.groupings.some((one) => !one.id) && !groupingsCovered()) return c.json({ error: 'The notice does not name teams, buses and tours yet', code: 'notice_does_not_cover' }, 409);
    const result = await replaceGroupings(getDatabase(), membership.groupId, body.groupings);
    if (!result.ok) return c.json({ error: result.reason === 'grouping_has_moments' ? 'These have moments on the schedule and stay' : 'Unknown team, bus or tour', code: result.reason, ids: result.ids }, 409);
    return c.json({ groupings: await readGroupingTotals(getDatabase(), membership.groupId) });
  });
  routes.get('/:groupId/grouping-totals', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    return c.json({ groupings: await readGroupingTotals(getDatabase(), membership.groupId), open: groupingsCovered() });
  });

  routes.get('/:groupId/roster', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    const [roster, spent] = await Promise.all([readCohortRoster(getDatabase(), membership.groupId),
      /* the roster is never late or missing for a line about the month */
      cohortSpendStep(getDatabase(), membership.groupId, new Date()).catch(() => null)]);
    /* The link is closed at the admin hub's door (`PUT /api/admin/cohorts/:groupId/join-link`), which asks for more
       than this seat. Said here, so the console shows no button that door would refuse. */
    return c.json({ ...roster, spent, linkCloses: adminHubAvailable() && isAdminUser(c.get('session').account) });
  });

  /* Cohort shared lists (goal `broadcast-lists`, Phase 2): organizer seat only,
     counts only (heldBack floor, no author id, no reader/saver ids). Audience
     is fixed to `'cohort'` and never read from the body. */
  routes.get('/:groupId/lists', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    return c.json({ lists: await listAuthoredLists(getDatabase(), { groupId: membership.groupId }) });
  });

  routes.post('/:groupId/lists', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, createBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid list' }, 400);
    const created = await createBroadcastList(getDatabase(), {
      target: { groupId: membership.groupId },
      authorProfileId: me(c),
      title: body.title,
      intro: body.intro ?? null,
      groupMomentId: body.groupMomentId ?? null,
      sourceKind: body.sourceKind,
      items: body.items,
    });
    if (!created.ok) return c.json({ error: created.reason === 'invalid_moment' ? 'Invalid talk for this cohort' : 'The speaker did not say this in the talk', code: created.reason }, 400);
    return c.json({ list: created.list }, 201);
  });

  routes.put('/:groupId/lists/:listId', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!membership || !listId.success) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, updateBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid list update' }, 400);
    const updated = await updateBroadcastList(getDatabase(), {
      target: { groupId: membership.groupId },
      listId: listId.data,
      expectedRevision: body.expectedRevision,
      title: body.title,
      intro: body.intro,
      groupMomentId: body.groupMomentId,
      items: body.items,
      speakerYes: body.speakerYes,
      speakerSelf: body.speakerSelf,
    });
    if (!updated.ok) {
      if (updated.reason === 'not_found') return c.json(NOT_FOUND, 404);
      if (updated.reason === 'conflict' || updated.reason === 'archived') {
        return c.json({ error: updated.reason === 'archived' ? 'List has been taken down' : 'List has changed', code: updated.reason }, 409);
      }
      if (updated.reason === 'speaker_self') return c.json({ error: 'Nobody has said the speaker said this', code: 'speaker_self' }, 409);
      if (updated.reason === 'speaker_yes') return c.json({ error: 'The speaker has not said yes to this', code: 'speaker_yes' }, 409);
      return c.json({ error: 'Invalid list update', code: updated.reason }, 400);
    }
    return c.json({ list: updated.list });
  });

  routes.post('/:groupId/lists/:listId/publish', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!membership || !listId.success) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, publishBroadcastListSchema);
    if (!body) return c.json({ error: 'Invalid publish request' }, 400);
    const result = await publishBroadcastList(getDatabase(), {
      target: { groupId: membership.groupId },
      listId: listId.data,
      expectedRevision: body.expectedRevision,
      speakerYes: body.speakerYes,
      speakerSelf: body.speakerSelf,
    });
    if (!result.ok) {
      if (result.reason === 'not_found') return c.json(NOT_FOUND, 404);
      if (result.reason === 'empty_list') return c.json({ error: 'Add at least one item before publishing', code: 'empty_list' }, 400);
      return c.json({ error: 'List cannot be published in its current state', code: result.reason }, 409);
    }
    return c.json({ list: result.list });
  });

  routes.post('/:groupId/lists/:listId/archive', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    const listId = uuid.safeParse(c.req.param('listId'));
    if (!membership || !listId.success) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, revisionActionSchema);
    if (!body) return c.json({ error: 'Invalid take-down request' }, 400);
    const result = await archiveBroadcastList(getDatabase(), {
      target: { groupId: membership.groupId },
      listId: listId.data,
      expectedRevision: body.expectedRevision,
    });
    if (!result.ok) {
      if (result.reason === 'not_found') return c.json(NOT_FOUND, 404);
      return c.json({ error: 'List cannot be taken down in its current state', code: result.reason }, 409);
    }
    return c.json({ list: result.list });
  });

  /* A round of meeting suggestions, and the totals for outcome 2: never a person's answer. */
  /* The organizer asks for the pods' steps: one for each approved pod that has none. */
  routes.post('/:groupId/pod-steps', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    /* No model call here: the drain writes them (`write_pod_steps`), where
       the budget counts it. `asked` is how many pods are waiting for one. */
    const asked = await podsWithoutStep(getDatabase(), membership.groupId);
    if (asked) await (deps.askPodSteps ?? enqueuePodSteps)(me(c), membership.groupId);
    return c.json({ asked }, asked ? 202 : 200);
  });

  routes.get('/:groupId/reading-totals', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    return c.json({ ...await readWeekReadingTotals(getDatabase(), membership.groupId), ...await readTonightTotals(getDatabase(), membership.groupId) });
  });

  /* The program's outcomes report ("what has to be true", 4): counts of
     students only, and no figure about fewer than five. */
  routes.get('/:groupId/outcomes', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    return c.json(
      await readOutcomesReport(getDatabase(), membership.groupId, {
        excludeAdminEmails: [...getAdminEmailAllowlist()],
        requireConsent: true,
      }),
    );
  });

  /* What stayed of the program: five counts of students, taken once when the question has closed. */
  routes.get('/:groupId/month-on', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    return c.json(await readProgramMonthOn(getDatabase(), membership.groupId));
  });

  routes.get('/:groupId/meeting-totals', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    return c.json(await readMeetingTotals(getDatabase(), membership.groupId));
  });

  routes.post('/:groupId/meetings', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    const round = await suggestMeetings(getDatabase(), membership.groupId);
    return c.json({ ...round, totals: await readMeetingTotals(getDatabase(), membership.groupId) }, 201);
  });

  routes.get('/:groupId/pod-proposals', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    return c.json(await listPodProposals(getDatabase(), membership.groupId));
  });

  routes.post('/:groupId/pod-proposals', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    await proposePods(getDatabase(), membership.groupId);
    return c.json(await listPodProposals(getDatabase(), membership.groupId), 201);
  });

  routes.post('/:groupId/pod-proposals/:proposalId/decision', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const membership = await organizer(c);
    const proposalId = uuid.safeParse(c.req.param('proposalId'));
    if (!membership || !proposalId.success) return c.json(NOT_FOUND, 404);
    const body = await readBody(c, decisionSchema);
    if (!body) return c.json({ error: 'Invalid decision' }, 400);
    const decided = await decidePodProposal(getDatabase(), { groupId: membership.groupId, proposalId: proposalId.data, decidedBy: me(c), ...body });
    if (!decided.ok) return decided.reason === 'not_found' ? c.json(NOT_FOUND, 404) : c.json({ error: decided.reason === 'decided' ? 'Already decided' : 'Those members cannot form a pod', reason: decided.reason }, 409);
    return c.json(await listPodProposals(getDatabase(), membership.groupId));
  });

  /* A PRINCIPLE ITS OWNER PUT IN THE COHORT (`lib/cohort-principles.ts`).
     Behind both flags: with either unset each of the three doors is not
     there. The organizer's seat neither shares nor is shown. */
  const sharing = deps.sharedPrinciples ?? (() => sharedPrinciplesAvailable());
  routes.get('/:groupId/principles', async (c) => {
    if (!available() || !sharing()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c);
    if (!membership) return c.json(NOT_FOUND, 404);
    if (membership.role === 'owner') return c.json({ mine: [], shared: [] });
    return c.json(await readSharedPrinciples(getDatabase(), membership.groupId, me(c)));
  });
  const principleOf = (c: Context<AuthEnv>) => { const id = uuid.safeParse(c.req.param('principleId')); return id.success ? id.data : null; };
  routes.put('/:groupId/principles/:principleId', async (c) => {
    if (!available() || !sharing()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c), principleId = principleOf(c);
    if (!membership || !principleId) return c.json(NOT_FOUND, 404);
    if (membership.role === 'owner') return c.json({ error: 'The organizer does not share a principle here' }, 403);
    const body = await readBody(c, sharePrincipleSchema);
    if (!body) return c.json({ error: 'Invalid share' }, 400);
    const outcome = await sharePrinciple(getDatabase(), { groupId: membership.groupId, profileId: me(c), principleId, statementRevision: body.statementRevision, locale: body.locale });
    if (outcome === 'missing') return c.json({ error: 'Principle not found' }, 404);
    if (outcome === 'changed') return c.json({ error: 'This principle changed. Read it again before sharing.', code: 'principle_revision_conflict' }, 409);
    return c.json({ shared: true });
  });
  routes.delete('/:groupId/principles/:principleId', async (c) => {
    if (!available() || !sharing()) return c.json(NOT_AVAILABLE, 404);
    const membership = await seat(c), principleId = principleOf(c);
    if (!membership || !principleId) return c.json(NOT_FOUND, 404);
    await unsharePrinciple(getDatabase(), { groupId: membership.groupId, profileId: me(c), principleId });
    return c.json({ shared: false });
  });

  routes.get('/:groupId/field', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const moment = c.req.query('moment'), unknown = moment !== undefined && !uuid.safeParse(moment).success;
    const first = firstAsked(c), had = c.req.query('seen');
    /* The whole field is long: somebody who has it is asked whether it changed before it leaves the database. */
    const seen = await seatAnd(c, async (groupId) => {
      if (unknown) return null;
      /* Before the field, never after: a save put in between is then asked for again, not missed. */
      const now = first === undefined && had !== undefined ? pageSeen(c, await fieldStands(getDatabase(), { groupId, momentId: moment })) : null;
      if (now !== null && now === had) return { same: true as const };
      const saves = await readCohortField(getDatabase(), { groupId, viewerProfileId: me(c), momentId: moment, first });
      return { ...firstOf(saves, first), ...(now === null ? {} : { seen: now }) };
    });
    if (!seen) return c.json(NOT_FOUND, 404);
    if (!seen.value) return c.json({ error: 'Invalid moment' }, 400);
    if ('same' in seen.value || (first === undefined && had !== undefined)) return c.json(seen.value);
    /* A page from before this asks for neither: it is answered as it was. */
    return c.json(first === undefined ? { saves: seen.value.saves } : sameAsSeen(c, seen.value));
  });

  return routes;
}

/** Mounted at `/api/inspirations`: put one of your saves in a cohort, or take it out. */
export function createCohortPlacementRoutes(deps: CohortRouteDependencies = {}): Hono<AuthEnv> {
  const routes = new Hono<AuthEnv>();
  const getDatabase = deps.getDatabase ?? getDb;
  const available = deps.available ?? (() => cohortsAvailable());
  routes.use('/:id/groups/*', async (c, next) => { c.header('Cache-Control', 'private, no-store'); await next(); });
  routes.use('/:id/groups/*', deps.authMiddleware ?? requireAuth);
  routes.use('/:id/groups/*', humanSessionsOnly);
  routes.use('/:id/groups/*', onlyWhoPressed);
  routes.use('/:id/who-else', async (c, next) => { c.header('Cache-Control', 'private, no-store'); await next(); });
  routes.use('/:id/who-else', deps.authMiddleware ?? requireAuth);
  routes.use('/:id/who-else', humanSessionsOnly);
  routes.use('/:id/who-else', readLedger({ getDatabase, readerOf: (c) => (c as Context<AuthEnv>).get('session')?.profile.id ?? null }));

  /* Who else kept this (task D2): names and hues, never a count. Only saves
     their owners put in the cohort are read (`lib/who-else.ts`). */
  routes.get('/:id/who-else', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const id = c.req.param('id');
    if (!uuid.safeParse(id).success) return c.json(NOT_FOUND, 404);
    const profileId = c.get('session').profile.id;
    const people = await readWhoElse(getDatabase(), { inspirationId: id, profileId });
    /* the first time this student is answered with a name is kept, for them alone ("what has to be true", 2) */
    if (people.length) await whoElseShown(getDatabase(), { profileId, inspirationIds: [id] });
    return c.json({ people });
  });

  const ids = (c: Context<AuthEnv>) => {
    const inspirationId = uuid.safeParse(c.req.param('id'));
    const groupId = uuid.safeParse(c.req.param('groupId'));
    return inspirationId.success && groupId.success ? { inspirationId: inspirationId.data, groupId: groupId.data } : null;
  };

  /* An opened inspiration asks where it stands before it offers the choice. */
  routes.get('/:id/groups/:groupId', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const target = ids(c), profileId = c.get('session').profile.id;
    if (!target) return c.json(NOT_FOUND, 404);
    const [seat, placement] = await together(() => loadCohortMembership(getDatabase(), target.groupId, profileId), () => readOwnPlacement(getDatabase(), { ...target, profileId }));
    return seat && placement ? c.json(placement) : c.json(NOT_FOUND, 404);
  });

  routes.put('/:id/groups/:groupId', async (c) => {
    if (!available()) return c.json(NOT_AVAILABLE, 404);
    const target = ids(c);
    const body = await readBody(c, placeSchema);
    if (!target || !body) return c.json({ error: 'Invalid placement' }, 400);
    const profileId = c.get('session').profile.id;
    if (!await loadCohortMembership(getDatabase(), target.groupId, profileId)) return c.json(NOT_FOUND, 404);
    const placed = await placeInCohort(getDatabase(), { ...target, profileId, momentId: body.momentId ?? null });
    return placed === 'ok' ? c.json({ inCohort: true, momentId: body.momentId ?? null }) : c.json({ error: 'Save not found' }, 404);
  });

  /* Taking a save out works with the flag off, like leaving. */
  routes.delete('/:id/groups/:groupId', async (c) => {
    const target = ids(c);
    if (!target) return c.json({ error: 'Invalid placement' }, 400);
    await takeOutOfCohort(getDatabase(), { ...target, profileId: c.get('session').profile.id });
    return c.json({ inCohort: false });
  });

  return routes;
}
