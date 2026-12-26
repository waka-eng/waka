/**
 * WHAT HAS TO BE TRUE, COUNTED (goal `the-week-comes-home`, "What has to be
 * true"). Read-only, from stored rows, per cohort. Counts only: nothing here
 * returns a person, a name or a word anyone wrote.
 *
 * THE SMALL-NUMBER FLOOR (`ASSUMPTION_FLOOR`). A count of people between one
 * and the floor could be matched to a face by anyone who knows the group, so
 * it is held back (`null`, printed "fewer than 5"). When one part of a
 * split is held back the other parts are too, or it could be worked out by
 * taking away. A cohort with fewer students than the floor shows nothing.
 */
import { sql } from 'drizzle-orm';

import { MOMENT_FLOOR } from './cohort-baseline.js';
import { readOutcomesReport, renderOutcomesReport, type OutcomesReport } from './outcomes-report.js';

type Executor = { execute: (query: ReturnType<typeof sql>) => Promise<unknown> };
const rowsOf = <T>(result: unknown): T[] => (Array.isArray(result) ? result : (result as { rows?: T[] }).rows ?? []) as T[];

/** How many saves a reading was written from, in the goal's four steps. */
export const SAVES_READ_BUCKETS = ['3-4', '5-7', '8-14', '15+'] as const;
export type SavesReadBucket = typeof SAVES_READ_BUCKETS[number] | 'under-3';

export interface ReadingAccuracyRow {
  kind: 'week' | 'tonight'; bucket: SavesReadBucket; locale: string;
  written: number; answered: number; trueOrPartly: number; notTrue: number; hadNotSeen: number;
}

/**
 * Assumption 1: of the readings a cohort's students were given, how many
 * were answered True or Partly, by the saves each was written from and by
 * language. Every reading counts, not only a student's latest. A line that
 * stayed silent (no body) is not a reading. `unknown` is a reading older
 * than the language column.
 */
type ReadingRow = { kind: 'week' | 'tonight'; bucket: SavesReadBucket; locale: string; written: number; answered: number; true_or_partly: number; not_true: number; had_not_seen: number; people: number };

async function readingRows(db: Executor, groupId: string): Promise<ReadingRow[]> {
  return rowsOf<ReadingRow>(await db.execute(sql`
    WITH readings AS (
      SELECT 'week' AS kind, w.saves_read AS saves, w.locale, w.verdict, w.novelty, w.profile_id
      FROM week_readings w JOIN groups g ON g.id = w.group_id AND g.kind = 'cohort' WHERE w.group_id = ${groupId}::uuid
      UNION ALL
      SELECT 'tonight', jsonb_array_length(coalesce(t.trace->'read', '[]'::jsonb)), t.locale, t.verdict, t.novelty, t.profile_id
      FROM tonight_lines t JOIN groups g ON g.id = t.group_id AND g.kind = 'cohort' WHERE t.group_id = ${groupId}::uuid AND t.body IS NOT NULL
    )
    SELECT kind,
      CASE WHEN saves >= 15 THEN '15+' WHEN saves >= 8 THEN '8-14' WHEN saves >= 5 THEN '5-7' WHEN saves >= 3 THEN '3-4' ELSE 'under-3' END AS bucket,
      coalesce(locale, 'unknown') AS locale,
      count(*)::int AS written,
      count(verdict)::int AS answered,
      count(*) FILTER (WHERE verdict IN ('true', 'partly'))::int AS true_or_partly,
      count(*) FILTER (WHERE verdict = 'not_true')::int AS not_true,
      count(*) FILTER (WHERE novelty = 'new')::int AS had_not_seen,
      count(DISTINCT profile_id)::int AS people
    FROM readings GROUP BY 1, 2, 3 ORDER BY 1, min(saves), 3
  `));
}
const accuracyOf = (row: ReadingRow): ReadingAccuracyRow => ({ kind: row.kind, bucket: row.bucket, locale: row.locale, written: row.written, answered: row.answered,
  trueOrPartly: row.true_or_partly, notTrue: row.not_true, hadNotSeen: row.had_not_seen });

export async function readReadingAccuracy(db: Executor, groupId: string): Promise<ReadingAccuracyRow[]> {
  return (await readingRows(db, groupId)).map(accuracyOf);
}

/* ── ALL FOUR, IN ONE PLACE (`cohort-baseline.ts --assumptions <groupId>`) ── */

export const ASSUMPTION_FLOOR = MOMENT_FLOOR;
/** A count of people, or null when it is held back by the floor. */
export type Held = number | null;
const held = (count: number): Held => (count === 0 || count >= ASSUMPTION_FLOOR ? count : null);
/** Parts of one whole: if any is held back, all are. */
const split = <K extends string>(parts: Record<K, number>): Record<K, Held> => {
  const hide = Object.values<number>(parts).some((count) => held(count) === null);
  return Object.fromEntries(Object.entries<number>(parts).map(([key, count]) => [key, hide ? null : count])) as Record<K, Held>;
};

export interface SharingCounts {
  /** Everyone who said yes to this cohort's notice and still has an account. */
  students: number;
  /** Students by how much of what they saved while in the cohort they put in it. `noSaves` saved nothing. */
  byShare: Record<'noSaves' | 'none' | 'underHalf' | 'halfOrMore', Held>;
  /** Sums over all students. */
  saves: number;
  putIn: number;
  /** Of the saves put in, where each stands now. */
  stillIn: number;
  takenOutByChoice: number;
  takenOutByLeaving: number;
  takenOutByDeleting: number;
  /** Students who took at least one save out by choice. */
  studentsWhoTookOut: Held;
  /** Around the first time a student was answered with a classmate's name. Null when fewer than the floor have been. */
  aroundFirstWhoElse: { students: number; savesBefore: number; putInBefore: number; savesAfter: number; putInAfter: number } | null;
  studentsShownWhoElse: Held;
  consent: { accepted: Held; withdrawn: Held; declinedPresses: Held; erased: Held };
}

export interface LastingCounts {
  pods: number;
  membersInPods: number;
  /** Null when the pods in question hold fewer people than the floor; with `meetingDays` null, all the pods together do (printed "—"). */
  podsMetTwice: Held;
  podsMadeSomething: Held;
  meetingDays: { inPerson: number; online: number; notSaid: number } | null;
}

export interface Assumptions {
  groupId: string;
  found: boolean;
  /** Fewer students than the floor: nothing else is filled. */
  belowFloor: boolean;
  readings: { rows: ReadingAccuracyRow[]; heldBackRows: number };
  sharing: SharingCounts | null;
  lasting: LastingCounts | null;
  paying: PayingCounts | null;
}

/** One door of the read ledger, by the seat of whoever read through it. */
export interface LedgerRow {
  door: string; readBy: 'organizer' | 'member';
  /** People whose data was read through it. Null when fewer than the floor; then `lines` is null too. */
  peopleRead: Held;
  /** One line is one person read by one reader through this door on one day. */
  lines: number | null;
}
export interface PayingCounts {
  /** The program's outcomes report, with its own floor (`lib/outcomes-report.ts`). */
  report: OutcomesReport;
  ledger: LedgerRow[];
}

const int = (value: unknown) => Number(value ?? 0);

/**
 * Assumption 2: what students did with their own sharing. Read from the
 * record of each put-in and take-out (`group_placement_events`), the first
 * showing of who else (`who_else_first_shown`), the yeses
 * (`group_consents`) and the two nameless counts (`group_tallies`).
 *
 * A student's saves are the ones made from their yes until they withdrew it,
 * together with any save they put in. A save counts as put in if it ever was.
 * BEFORE / AFTER: of the saves made before the first showing, those put in
 * before it; of the saves made after, those put in at all. Who else is only
 * shown to a student who has already put a save in, so "before" is never
 * nothing: it is a guide, not proof.
 */
async function readSharing(db: Executor, groupId: string): Promise<SharingCounts> {
  const [row] = rowsOf<Record<string, unknown>>(await db.execute(sql`
    WITH students AS (
      SELECT gc.profile_id, min(gc.accepted_at) AS joined,
        CASE WHEN bool_or(gc.withdrawn_at IS NULL) THEN NULL ELSE max(gc.withdrawn_at) END AS gone
      FROM group_consents gc WHERE gc.group_id = ${groupId}::uuid GROUP BY gc.profile_id),
    events AS (
      SELECT e.profile_id, e.inspiration_id,
        min(e.at) FILTER (WHERE e.act = 'put_in') AS first_in,
        (array_agg(e.act ORDER BY e.at DESC, e.id DESC))[1] AS last_act,
        (array_agg(e.cause ORDER BY e.at DESC, e.id DESC))[1] AS last_cause
      FROM group_placement_events e WHERE e.group_id = ${groupId}::uuid GROUP BY e.profile_id, e.inspiration_id),
    made AS (
      SELECT i.profile_id, i.id AS inspiration_id, i.created_at
      FROM inspirations i JOIN students s ON s.profile_id = i.profile_id
      WHERE i.created_at >= s.joined AND (s.gone IS NULL OR i.created_at <= s.gone)),
    saves AS (
      SELECT coalesce(m.profile_id, e.profile_id) AS profile_id, coalesce(m.created_at, e.first_in) AS created_at,
        e.first_in, e.last_act, e.last_cause
      FROM made m FULL JOIN (SELECT * FROM events WHERE first_in IS NOT NULL) e
        ON e.profile_id = m.profile_id AND e.inspiration_id = m.inspiration_id
      WHERE coalesce(m.profile_id, e.profile_id) IN (SELECT profile_id FROM students)),
    per AS (
      SELECT s.profile_id, f.shown_at,
        count(v.profile_id)::int AS saves,
        count(v.first_in)::int AS put_in,
        count(*) FILTER (WHERE v.last_act = 'taken_out' AND v.last_cause = 'chosen')::int AS out_chosen,
        count(*) FILTER (WHERE v.created_at < f.shown_at)::int AS saves_before,
        count(*) FILTER (WHERE v.created_at < f.shown_at AND v.first_in < f.shown_at)::int AS in_before,
        count(*) FILTER (WHERE v.created_at >= f.shown_at)::int AS saves_after,
        count(*) FILTER (WHERE v.created_at >= f.shown_at AND v.first_in IS NOT NULL)::int AS in_after
      FROM students s
      LEFT JOIN who_else_first_shown f ON f.group_id = ${groupId}::uuid AND f.profile_id = s.profile_id
      LEFT JOIN saves v ON v.profile_id = s.profile_id
      GROUP BY s.profile_id, f.shown_at)
    SELECT (SELECT count(*) FROM per)::int AS students,
      (SELECT count(*) FROM per WHERE saves = 0)::int AS no_saves,
      (SELECT count(*) FROM per WHERE saves > 0 AND put_in = 0)::int AS none,
      (SELECT count(*) FROM per WHERE put_in > 0 AND put_in * 2 < saves)::int AS under_half,
      (SELECT count(*) FROM per WHERE put_in > 0 AND put_in * 2 >= saves)::int AS half_or_more,
      (SELECT coalesce(sum(saves), 0) FROM per)::int AS saves,
      (SELECT coalesce(sum(put_in), 0) FROM per)::int AS put_in,
      (SELECT count(*) FROM saves WHERE last_act = 'put_in')::int AS still_in,
      (SELECT count(*) FROM saves WHERE last_act = 'taken_out' AND last_cause = 'chosen')::int AS out_chosen,
      (SELECT count(*) FROM saves WHERE last_act = 'taken_out' AND last_cause = 'left')::int AS out_left,
      (SELECT count(*) FROM saves WHERE last_act = 'taken_out' AND last_cause = 'save_deleted')::int AS out_deleted,
      (SELECT count(*) FROM per WHERE out_chosen > 0)::int AS took_out,
      (SELECT count(*) FROM per WHERE shown_at IS NOT NULL)::int AS shown,
      (SELECT coalesce(sum(saves_before), 0) FROM per WHERE shown_at IS NOT NULL)::int AS saves_before,
      (SELECT coalesce(sum(in_before), 0) FROM per WHERE shown_at IS NOT NULL)::int AS in_before,
      (SELECT coalesce(sum(saves_after), 0) FROM per WHERE shown_at IS NOT NULL)::int AS saves_after,
      (SELECT coalesce(sum(in_after), 0) FROM per WHERE shown_at IS NOT NULL)::int AS in_after,
      (SELECT count(*) FROM group_consents WHERE group_id = ${groupId}::uuid)::int AS accepted,
      (SELECT count(*) FROM group_consents WHERE group_id = ${groupId}::uuid AND withdrawn_at IS NOT NULL)::int AS withdrawn,
      (SELECT coalesce(sum(count), 0) FROM group_tallies WHERE group_id = ${groupId}::uuid AND kind = 'declined')::int AS declined,
      (SELECT coalesce(sum(count), 0) FROM group_tallies WHERE group_id = ${groupId}::uuid AND kind = 'erased')::int AS erased
  `));
  const shown = int(row?.shown);
  return {
    students: int(row?.students),
    byShare: split({ noSaves: int(row?.no_saves), none: int(row?.none), underHalf: int(row?.under_half), halfOrMore: int(row?.half_or_more) }),
    saves: int(row?.saves), putIn: int(row?.put_in), stillIn: int(row?.still_in),
    takenOutByChoice: int(row?.out_chosen), takenOutByLeaving: int(row?.out_left), takenOutByDeleting: int(row?.out_deleted),
    studentsWhoTookOut: held(int(row?.took_out)),
    studentsShownWhoElse: held(shown),
    aroundFirstWhoElse: shown >= ASSUMPTION_FLOOR
      ? { students: shown, savesBefore: int(row?.saves_before), putInBefore: int(row?.in_before), savesAfter: int(row?.saves_after), putInAfter: int(row?.in_after) }
      : null,
    consent: { accepted: held(int(row?.accepted)), withdrawn: held(int(row?.withdrawn)), declinedPresses: held(int(row?.declined)), erased: held(int(row?.erased)) },
  };
}

/**
 * Assumption 3, as far as it is recorded today: pods, the ones that met on
 * two or more days, the ones that made something (`pod_steps.answer`), and
 * meeting days by in person or online. A pod's origin and its members'
 * cities are not stored in a form that can be counted yet.
 */
async function readLasting(db: Executor, groupId: string): Promise<LastingCounts> {
  const [row] = rowsOf<Record<string, unknown>>(await db.execute(sql`
    WITH pods AS (SELECT g.id FROM groups g WHERE g.parent_group_id = ${groupId}::uuid AND g.kind = 'pod'),
    seats AS (SELECT gm.group_id, gm.profile_id FROM group_members gm JOIN pods ON pods.id = gm.group_id),
    days AS (SELECT pm.group_id, (pm.met_at AT TIME ZONE 'UTC')::date AS day,
        CASE WHEN bool_or(pm.how = 'in_person') THEN 'in_person' WHEN bool_or(pm.how = 'online') THEN 'online' ELSE 'not_said' END AS how
      FROM pod_meetings pm JOIN pods ON pods.id = pm.group_id GROUP BY 1, 2),
    twice AS (SELECT group_id FROM days GROUP BY group_id HAVING count(*) >= 2),
    made AS (SELECT ps.pod_group_id AS group_id FROM pod_steps ps JOIN pods ON pods.id = ps.pod_group_id WHERE ps.answer = 'done')
    SELECT (SELECT count(*) FROM pods)::int AS pods,
      (SELECT count(DISTINCT profile_id) FROM seats)::int AS members,
      (SELECT count(*) FROM twice)::int AS twice,
      (SELECT count(DISTINCT profile_id) FROM seats WHERE group_id IN (SELECT group_id FROM twice))::int AS twice_members,
      (SELECT count(*) FROM made)::int AS made,
      (SELECT count(DISTINCT profile_id) FROM seats WHERE group_id IN (SELECT group_id FROM made))::int AS made_members,
      (SELECT count(*) FROM days WHERE how = 'in_person')::int AS in_person,
      (SELECT count(*) FROM days WHERE how = 'online')::int AS online,
      (SELECT count(*) FROM days WHERE how = 'not_said')::int AS not_said
  `));
  const members = int(row?.members), enough = members >= ASSUMPTION_FLOOR;
  const pods = (count: number, people: number): Held => (count === 0 ? 0 : enough && people >= ASSUMPTION_FLOOR ? count : null);
  return {
    pods: enough ? int(row?.pods) : 0, membersInPods: enough ? members : 0,
    podsMetTwice: enough ? pods(int(row?.twice), int(row?.twice_members)) : null,
    podsMadeSomething: enough ? pods(int(row?.made), int(row?.made_members)) : null,
    meetingDays: enough ? { inPerson: int(row?.in_person), online: int(row?.online), notSaid: int(row?.not_said) } : null,
  };
}

/**
 * Assumption 4: the outcomes report a program would be given, and the ledger
 * of every read of a person's data by someone else (`group_read_ledger`),
 * counted by door and by the reader's seat. No reader and nobody read is
 * returned, only how many.
 */
async function readPaying(db: Executor, groupId: string): Promise<PayingCounts> {
  const rows = rowsOf<{ door: string; reader_seat: 'organizer' | 'member'; people: number; lines: number }>(await db.execute(sql`
    SELECT l.door, l.reader_seat, count(DISTINCT l.read_profile_id)::int AS people, count(*)::int AS lines
    FROM group_read_ledger l WHERE l.group_id = ${groupId}::uuid
    GROUP BY l.door, l.reader_seat ORDER BY l.reader_seat DESC, l.door`));
  return {
    report: await readOutcomesReport(db, groupId),
    ledger: rows.map((row) => {
      const peopleRead = held(int(row.people));
      return { door: row.door, readBy: row.reader_seat, peopleRead, lines: peopleRead === null ? null : int(row.lines) };
    }),
  };
}

/** The four assumptions for one cohort, as far as each is recorded. Counts only, the floor applied. */
export async function readAssumptions(db: Executor, groupId: string): Promise<Assumptions> {
  const [cohort] = rowsOf<{ students: number }>(await db.execute(sql`
    SELECT (SELECT count(DISTINCT gc.profile_id) FROM group_consents gc WHERE gc.group_id = g.id)::int AS students
    FROM groups g WHERE g.id = ${groupId}::uuid AND g.kind = 'cohort'`));
  const empty = { groupId, readings: { rows: [], heldBackRows: 0 }, sharing: null, lasting: null, paying: null };
  if (!cohort) return { ...empty, found: false, belowFloor: false };
  if (int(cohort.students) < ASSUMPTION_FLOOR) return { ...empty, found: true, belowFloor: true };
  const readings = await readingRows(db, groupId);
  const shownRows = readings.filter((row) => row.people >= ASSUMPTION_FLOOR);
  return {
    groupId, found: true, belowFloor: false,
    readings: { rows: shownRows.map(accuracyOf), heldBackRows: readings.length - shownRows.length },
    sharing: await readSharing(db, groupId),
    lasting: await readLasting(db, groupId),
    paying: await readPaying(db, groupId),
  };
}

export function renderAssumptions(a: Assumptions, now: Date): string {
  const head = `# What has to be true, ${now.toISOString().slice(0, 10)} (one cohort, counts only)`;
  if (!a.found) return `${head}\n\nNo cohort with that id.\n`;
  if (a.belowFloor || !a.sharing || !a.lasting || !a.paying) return `${head}\n\nFewer than ${ASSUMPTION_FLOOR} students: nothing is shown.\n`;
  const show = (value: Held) => (value === null ? `fewer than ${ASSUMPTION_FLOOR}` : String(value));
  const s = a.sharing, l = a.lasting, w = s.aroundFirstWhoElse, p = a.paying;
  return [
    head,
    '',
    `A count of people between 1 and ${ASSUMPTION_FLOOR - 1} is printed as "fewer than ${ASSUMPTION_FLOOR}".`,
    '',
    '## 1. What someone wants can be read from a few deliberate saves',
    '',
    '| Reading | Saves read | Language | Written | Answered | True or Partly | Not true | "I hadn\'t seen this" |',
    '| --- | --- | --- | --- | --- | --- | --- | --- |',
    ...a.readings.rows.map((row) => `| ${row.kind} | ${row.bucket} | ${row.locale} | ${row.written} | ${row.answered} | ${row.trueOrPartly} | ${row.notTrue} | ${row.hadNotSeen} |`),
    `| Rows held back (fewer than ${ASSUMPTION_FLOOR} students in them) | | | ${a.readings.heldBackRows} | | | | |`,
    '',
    '## 2. People share what they want when they control who sees it',
    '',
    '| Measure | Value |',
    '| --- | --- |',
    `| Students (said yes to the notice) | ${s.students} |`,
    `| Students who saved nothing | ${show(s.byShare.noSaves)} |`,
    `| Students who saved and put nothing in the cohort | ${show(s.byShare.none)} |`,
    `| Students who put in under half of what they saved | ${show(s.byShare.underHalf)} |`,
    `| Students who put in half or more | ${show(s.byShare.halfOrMore)} |`,
    `| Saves made while in the cohort | ${s.saves} |`,
    `| Of those, put in the cohort | ${s.putIn} |`,
    `| Put in and still in | ${s.stillIn} |`,
    `| Put in, then taken out by choice | ${s.takenOutByChoice} |`,
    `| Put in, then out because the student left | ${s.takenOutByLeaving} |`,
    `| Put in, then out because the save was deleted | ${s.takenOutByDeleting} |`,
    `| Students who took at least one out by choice | ${show(s.studentsWhoTookOut)} |`,
    `| Students shown who else at least once | ${show(s.studentsShownWhoElse)} |`,
    `| Their saves before the first showing: made / put in | ${w ? `${w.savesBefore} / ${w.putInBefore}` : '—'} |`,
    `| Their saves after it: made / put in | ${w ? `${w.savesAfter} / ${w.putInAfter}` : '—'} |`,
    `| Notice: said yes | ${show(s.consent.accepted)} |`,
    `| Notice: yes withdrawn (left) | ${show(s.consent.withdrawn)} |`,
    `| Notice: "Not now" pressed (presses, not people) | ${show(s.consent.declinedPresses)} |`,
    `| Accounts erased | ${show(s.consent.erased)} |`,
    '',
    '## 3. Groups formed this way last without living in the same place',
    '',
    '| Measure | Value |',
    '| --- | --- |',
    `| Pods | ${l.pods} |`,
    `| Members in a pod | ${l.membersInPods} |`,
    `| Pods that met on two or more days | ${l.meetingDays ? show(l.podsMetTwice) : '—'} |`,
    `| Pods that made something | ${l.meetingDays ? show(l.podsMadeSomething) : '—'} |`,
    `| Meeting days in person / online / not said | ${l.meetingDays ? `${l.meetingDays.inPerson} / ${l.meetingDays.online} / ${l.meetingDays.notSaid}` : '—'} |`,
    '',
    'Not recorded yet: same city or different, how each pod formed, a lasting "made something", the reads at weeks 1, 4 and 12.',
    '',
    '## 4. WAKA can be paid for without selling the people in it',
    '',
    'The outcomes report a program is given (students, counts only):',
    '',
    ...renderOutcomesReport(p.report, now).split('\n').slice(2),
    'The ledger of every read of a person\'s data by someone else (one line: one person, one reader, one door, one day):',
    '',
    '| Door | Read by | People read | Lines |',
    '| --- | --- | --- | --- |',
    ...p.ledger.map((row) => `| ${row.door} | ${row.readBy === 'organizer' ? 'the organizer' : 'a member'} | ${show(row.peopleRead)} | ${row.lines ?? '—'} |`),
    ...(p.ledger.length ? [] : ['| (no read by someone else yet) | | 0 | 0 |']),
    '',
    'Two of the organizer\'s doors name students today (roster, pod_proposals). They wait on the founder\'s ruling; every read through them is a line above.',
    '',
  ].join('\n');
}
