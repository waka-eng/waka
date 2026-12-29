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

/** Pods of one kind: how many, and how many of them met on two or more days. Null where the people in them are fewer than the floor. */
export interface PodPart { pods: Held; metTwice: Held }
export const POD_CITIES = ['same', 'different', 'not_said', 'not_recorded'] as const;
export const POD_ORIGINS = ['mutual', 'shared_saves', 'not_recorded'] as const;
export const LASTING_WEEKS = [1, 4, 12] as const;

/** One read of the pods, as they stood at a time. */
export interface LastingRead {
  /** Weeks after the cohort's last talk ended. */
  week: typeof LASTING_WEEKS[number];
  /** False when that week has not come yet, or the cohort has no schedule: nothing else is filled. */
  due: boolean;
  /** Pods approved by then. */
  pods: number;
  /** Of those, met on two or more days between the cohort's end and then. */
  podsMetTwice: Held;
  /** Of those, had said they made something by then. */
  podsMadeSomething: Held;
  /** Null when one part of the split holds fewer people than the floor: every part is held back. */
  byCities: Record<typeof POD_CITIES[number], PodPart> | null;
  byOrigin: Record<typeof POD_ORIGINS[number], PodPart> | null;
}

export interface LastingCounts {
  pods: number;
  membersInPods: number;
  /** Null when the pods in question hold fewer people than the floor; with `meetingDays` null, all the pods together do (printed "—"). */
  podsMetTwice: Held;
  podsMadeSomething: Held;
  meetingDays: { inPerson: number; online: number; notSaid: number } | null;
  /** The same pods by whether their members gave one city or several, and by how they formed. Null when held back, or when all the pods together are. */
  byCities: Record<typeof POD_CITIES[number], PodPart> | null;
  byOrigin: Record<typeof POD_ORIGINS[number], PodPart> | null;
  /** When the cohort's last talk ended; null with no schedule. */
  ended: boolean;
  /** At weeks 1, 4 and 12 after that. */
  reads: LastingRead[];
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

interface PodRow {
  members: number; created: number; origin: typeof POD_ORIGINS[number]; cities: typeof POD_CITIES[number];
  madeAt: number | null; days: Array<{ at: number; how: 'in_person' | 'online' | 'not_said' }>;
}
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Assumption 3: pods, the ones that met on two or more days, the ones that
 * made something, and meeting days by in person or online; the same split by
 * same-city and different-city pods and by how each pod formed
 * (`pod_lasting`, written at approval); and all of it as it stood at weeks
 * 1, 4 and 12 after the cohort's last talk ended.
 *
 * A READ AT A WEEK is worked out from the times on stored rows: pods
 * approved by then, meeting days between the cohort's end and then, "made
 * something" said by then. It is not a copy taken that day: a "we met" that
 * later left with the member who pressed it is no longer counted, and the
 * people counted for the floor are the pod's members now.
 *
 * "Made something" is the lasting record, or for a pod older than it the
 * step's own "done" while the step still stands.
 */
async function readLasting(db: Executor, groupId: string, now: Date): Promise<LastingCounts> {
  const rows = rowsOf<Record<string, unknown>>(await db.execute(sql`
    SELECT p.created_at AS created,
      (SELECT count(*) FROM group_members gm WHERE gm.group_id = p.id)::int AS members,
      coalesce(l.origin, 'not_recorded') AS origin, coalesce(l.cities, 'not_recorded') AS cities,
      coalesce(l.made_something_at, (SELECT coalesce(ps.answered_at, ps.written_at) FROM pod_steps ps WHERE ps.pod_group_id = p.id AND ps.answer = 'done')) AS made_at,
      coalesce((SELECT jsonb_agg(jsonb_build_object('at', d.first_at, 'how', d.how) ORDER BY d.day) FROM (
        SELECT (pm.met_at AT TIME ZONE 'UTC')::date AS day, min(pm.met_at) AS first_at,
          CASE WHEN bool_or(pm.how = 'in_person') THEN 'in_person' WHEN bool_or(pm.how = 'online') THEN 'online' ELSE 'not_said' END AS how
        FROM pod_meetings pm WHERE pm.group_id = p.id GROUP BY 1) d), '[]'::jsonb) AS days
    FROM groups p LEFT JOIN pod_lasting l ON l.pod_group_id = p.id
    WHERE p.parent_group_id = ${groupId}::uuid AND p.kind = 'pod'`));
  const [cohort] = rowsOf<{ ended: string | Date | null }>(await db.execute(sql`SELECT max(m.ends_at) AS ended FROM group_moments m WHERE m.group_id = ${groupId}::uuid AND m.removed_at IS NULL`));
  const time = (value: unknown) => (value === null || value === undefined ? null : new Date(value as string).getTime());
  const all: PodRow[] = rows.map((row) => ({
    members: int(row.members), created: time(row.created) ?? 0, origin: row.origin as PodRow['origin'], cities: row.cities as PodRow['cities'], madeAt: time(row.made_at),
    days: (typeof row.days === 'string' ? JSON.parse(row.days) as unknown[] : row.days as unknown[]).map((day) => ({ at: time((day as { at: string }).at) ?? 0, how: (day as { how: PodRow['days'][number]['how'] }).how })),
  }));
  const ended = time(cohort?.ended);
  const people = (pods: PodRow[]) => pods.reduce((sum, pod) => sum + pod.members, 0);

  /** The pods as they stood: all of them now (`until` null), or at a time after the cohort's end. */
  const stand = (until: number | null) => {
    const pods = until === null ? all : all.filter((pod) => pod.created <= until);
    const twice = (pod: PodRow) => pod.days.filter((day) => until === null || (ended !== null && day.at >= ended && day.at <= until)).length >= 2;
    const made = (pod: PodRow) => pod.madeAt !== null && (until === null || pod.madeAt <= until);
    const enough = people(pods) >= ASSUMPTION_FLOOR;
    const count = (some: PodRow[]): Held => (some.length === 0 ? 0 : enough && people(some) >= ASSUMPTION_FLOOR ? some.length : null);
    const part = (some: PodRow[]): PodPart => ({ pods: count(some), metTwice: count(some.filter(twice)) });
    const by = <K extends string>(keys: readonly K[], of: (pod: PodRow) => K): Record<K, PodPart> | null => {
      const parts = keys.map((key) => pods.filter((pod) => of(pod) === key));
      if (!enough || parts.some((some) => some.length > 0 && people(some) < ASSUMPTION_FLOOR)) return null;
      return Object.fromEntries(keys.map((key, index) => [key, part(parts[index]!)])) as Record<K, PodPart>;
    };
    return {
      enough, pods: enough ? pods.length : 0, members: enough ? people(pods) : 0,
      podsMetTwice: enough ? count(pods.filter(twice)) : null, podsMadeSomething: enough ? count(pods.filter(made)) : null,
      byCities: by(POD_CITIES, (pod) => pod.cities), byOrigin: by(POD_ORIGINS, (pod) => pod.origin),
    };
  };
  const today = stand(null);
  const days = all.flatMap((pod) => pod.days);
  return {
    pods: today.pods, membersInPods: today.members, podsMetTwice: today.podsMetTwice, podsMadeSomething: today.podsMadeSomething,
    meetingDays: today.enough ? { inPerson: days.filter((day) => day.how === 'in_person').length, online: days.filter((day) => day.how === 'online').length,
      notSaid: days.filter((day) => day.how === 'not_said').length } : null,
    byCities: today.byCities, byOrigin: today.byOrigin,
    ended: ended !== null,
    reads: LASTING_WEEKS.map((week) => {
      const at = ended === null ? null : ended + week * WEEK_MS;
      if (at === null || at > now.getTime()) return { week, due: false, pods: 0, podsMetTwice: null, podsMadeSomething: null, byCities: null, byOrigin: null };
      const then = stand(at);
      return { week, due: true, pods: then.pods, podsMetTwice: then.podsMetTwice, podsMadeSomething: then.podsMadeSomething, byCities: then.byCities, byOrigin: then.byOrigin };
    }),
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
export async function readAssumptions(db: Executor, groupId: string, now: Date = new Date()): Promise<Assumptions> {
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
    lasting: await readLasting(db, groupId, now),
    paying: await readPaying(db, groupId),
  };
}

/** The columns of the pods table, in order: [where it is read from, its heading]. */
const POD_PARTS = [
  ['cities.same', 'Same city'], ['cities.different', 'Different cities'], ['cities.not_said', 'City not said'],
  ['origin.mutual', 'From both saying "keep talking"'], ['origin.shared_saves', 'From shared saves alone'],
  ['not_recorded', 'Older than the record'],
] as const;

function lastingRow(label: string, enough: boolean, read: Pick<LastingRead, 'pods' | 'podsMetTwice' | 'podsMadeSomething' | 'byCities' | 'byOrigin'>): string {
  const show = (value: Held) => (value === null ? `fewer than ${ASSUMPTION_FLOOR}` : String(value));
  const part = (value: PodPart | undefined) => (value ? `${show(value.pods)} / ${show(value.metTwice)}` : '—');
  const cells = POD_PARTS.map(([from]) => {
    if (from === 'not_recorded') return part(read.byOrigin?.not_recorded);
    const [split, key] = from.split('.') as ['cities' | 'origin', string];
    return part(split === 'cities' ? read.byCities?.[key as typeof POD_CITIES[number]] : read.byOrigin?.[key as typeof POD_ORIGINS[number]]);
  });
  return `| ${label} | ${read.pods} | ${enough ? show(read.podsMetTwice) : '—'} | ${enough ? show(read.podsMadeSomething) : '—'} | ${cells.join(' | ')} |`;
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
    'Pods, and of those the ones that met on two or more days, by city and by how each formed. "—" is a split held back because one part of it is fewer than 5 people.',
    'A read at a week counts meeting days from the cohort\'s last talk to that week, from the rows that still stand.',
    '',
    `| When | Pods | Met twice | Made something | ${POD_PARTS.map(([, label]) => label).join(' | ')} |`,
    `| --- | --- | --- | --- | ${POD_PARTS.map(() => '---').join(' | ')} |`,
    lastingRow('Now', l.meetingDays !== null, l),
    ...l.reads.map((read) => (read.due ? lastingRow(`Week ${read.week}`, true, read)
      : `| Week ${read.week} | ${l.ended ? 'not yet' : 'no schedule'} | | | ${POD_PARTS.map(() => '').join(' | ')} |`)),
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
