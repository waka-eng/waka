/**
 * HOW PEOPLE MOVE THROUGH WAKA (goal `admin-console`): who comes, what they do
 * first, whether they come back, and what they say of WAKA's lines.
 *
 * COUNTED SO THAT EVERYTHING ADDS UP. Each number is a count for one week and one
 * of two groups that share nobody (in a program, or not), so the page can add
 * weeks and groups without asking again. A share is always worked out from two
 * counts, at the end. What cannot be added (people over several weeks) is not here.
 *
 * TWO KINDS OF WEEK. `weeks` are the last whole seven days, the seven before
 * them, and so on, the same for everybody. A person's OWN first week is the
 * seven days that began the day they joined: somebody who joined on the last day
 * of a week must not be read as having had one day of it.
 *
 * A WEEK THAT IS NOT OVER HAS NO NUMBER. People who joined this week have had no
 * whole first week, so nothing is said of what they did in it.
 */
import { sql } from 'drizzle-orm';

import type { SeoulDayBounds } from './admin-analytics.js';
import type { Asker } from './analytics-queries.js';
import {
  answerAbout, answerSaid, eligibleAccountsCte, rowsOf, whatTheyAnswered, whatTheyDid,
  type AnswerAbout, type AnswerSaid,
} from './analytics-people.js';

const DAY_MS = 86_400_000;
/** Twelve weeks can be looked at, and each is compared with the one before. */
export const JOURNEY_WEEKS = 13;
/** Joining weeks go back four more: "came back" twelve weeks ago is asked of people who joined before that. */
export const JOURNEY_JOINING_WEEKS = 17;
/** How far one person is followed. */
const OWN_WEEKS = 8;

export const journeyWays = ['words', 'photo', 'link', 'voice', 'file', 'chat', 'share', 'list'] as const;
export type JourneyWay = (typeof journeyWays)[number];
/** Where a person's first week stopped: they saved nothing, saw no line, answered nothing, or answered. */
export const journeyStops = ['save', 'line', 'answer', 'answered'] as const;
export const journeyHabits = ['answered', 'savedThree', 'chatted', 'share', 'photo', 'voice'] as const;
export type JourneyHabit = (typeof journeyHabits)[number];
export const journeyGroups = ['program', 'other'] as const;
export type JourneyGroupName = (typeof journeyGroups)[number];

export interface JourneyWeek {
  /** People who saved, wrote to WAKA or answered something: stayed + fresh + back. */
  took: number;
  /** Took part the week before as well. */
  stayed: number;
  /** Joined this week. */
  fresh: number;
  /** Joined earlier and did nothing the week before. */
  back: number;
  /** Took part the week before, and nothing this week. */
  quiet: number;
  /** How many of them did something on one day, on two, up to seven. */
  days: number[];
  /** People who saved in each way; one person can use several. */
  ways: Record<JourneyWay, number>;
  /** Answers, not people. */
  answers: Record<AnswerAbout, Record<AnswerSaid, number>>;
  /** Saves and messages: Monday to Sunday, each in eight parts of three hours. */
  times: number[];
}

export interface JourneyStop {
  people: number;
  /** Saves in the first week, all together. */
  saves: number;
  did: Record<JourneyHabit, number>;
  /** Null until everybody who joined that week has had a whole second week. */
  cameBack: number | null;
  didAndCameBack: Record<JourneyHabit, number> | null;
}

export interface JourneyJoiners {
  joined: number;
  /** People still taking part in their own first week, second, and on; only whole ones. */
  kept: number[];
  /** Null until everybody who joined that week has had a whole first week. In the order of `journeyStops`. */
  stops: JourneyStop[] | null;
}

export interface JourneyGroup { weeks: JourneyWeek[]; joiners: JourneyJoiners[] }

export interface AdminJourneySection {
  /** The newest first, as in both lists of a group. */
  weeks: Array<{ from: string; to: string }>;
  groups: Record<JourneyGroupName, JourneyGroup>;
}

const zeros = <K extends string>(keys: readonly K[]) => Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;
const emptyStop = (whole: boolean): JourneyStop => ({
  people: 0, saves: 0, did: zeros(journeyHabits), cameBack: whole ? 0 : null, didAndCameBack: whole ? zeros(journeyHabits) : null,
});
const emptyGroup = (): JourneyGroup => ({
  weeks: Array.from({ length: JOURNEY_WEEKS }, () => ({
    took: 0, stayed: 0, fresh: 0, back: 0, quiet: 0, days: Array<number>(7).fill(0), ways: zeros(journeyWays),
    answers: Object.fromEntries(answerAbout.map((about) => [about, zeros(answerSaid)])) as JourneyWeek['answers'],
    times: Array<number>(56).fill(0),
  })),
  joiners: Array.from({ length: JOURNEY_JOINING_WEEKS }, (_, week) => ({
    joined: 0, kept: Array<number>(Math.min(week, OWN_WEEKS)).fill(0),
    stops: week < 1 ? null : journeyStops.map(() => emptyStop(week > 1)),
  })),
});

export async function readJourneySection(
  { ask }: Asker,
  opts: { bounds: SeoulDayBounds; adminEmails: readonly string[] },
): Promise<AdminJourneySection> {
  const { todayStart, toDay } = opts.bounds;
  const from = new Date(todayStart.getTime() - JOURNEY_JOINING_WEEKS * 7 * DAY_MS).toISOString();
  const to = todayStart.toISOString();
  /** `week`: 0 is the last seven finished days. `joined_week` is counted the same way. */
  const people = sql`eligible AS (${eligibleAccountsCte(opts.adminEmails)}),
      people AS (
        SELECT e.profile_id,
          CASE WHEN EXISTS (SELECT 1 FROM group_members gm JOIN groups g ON g.id = gm.group_id
            WHERE gm.profile_id = e.profile_id AND g.kind = 'cohort') THEN 'program' ELSE 'other' END AS grp,
          (e.created_at AT TIME ZONE 'Asia/Seoul')::date AS joined,
          (${toDay}::date - (e.created_at AT TIME ZONE 'Asia/Seoul')::date) / 7 AS joined_week
        FROM eligible e
        WHERE e.created_at < ${to}::timestamptz
      )`;
  const did = sql`acts AS (${whatTheyDid}),
      did AS (
        SELECT DISTINCT p.profile_id, p.grp, p.joined, p.joined_week, (a.at AT TIME ZONE 'Asia/Seoul')::date AS day
        FROM acts a
        JOIN people p ON p.profile_id = a.profile_id
        WHERE a.at >= ${from}::timestamptz AND a.at < ${to}::timestamptz
      )`;

  const groups = { program: emptyGroup(), other: emptyGroup() };

  const moved = rowsOf<{ grp: JourneyGroupName; week: number; took: number; stayed: number; fresh: number; back: number; gone: number; days: number[] }>(
    await ask('journeyWeeks', sql`
      WITH ${people},
      ${did},
      person_weeks AS (
        SELECT profile_id, grp, joined_week, (${toDay}::date - day) / 7 AS week, count(*) AS days
        FROM did
        GROUP BY 1, 2, 3, 4
      ),
      beside AS (
        SELECT *,
          lead(week) OVER (PARTITION BY profile_id ORDER BY week) IS NOT DISTINCT FROM week + 1 AS week_before,
          lag(week) OVER (PARTITION BY profile_id ORDER BY week) IS NOT DISTINCT FROM week - 1 AS week_after
        FROM person_weeks
      )
      SELECT grp, week, count(*)::int AS took,
        count(*) FILTER (WHERE week_before)::int AS stayed,
        count(*) FILTER (WHERE NOT week_before AND joined_week <= week)::int AS fresh,
        count(*) FILTER (WHERE NOT week_before AND joined_week > week)::int AS back,
        -- quiet in the week after this one
        count(*) FILTER (WHERE NOT week_after)::int AS gone,
        (SELECT jsonb_agg((SELECT count(*) FROM beside b WHERE b.grp = beside.grp AND b.week = beside.week AND b.days = n) ORDER BY n)
          FROM generate_series(1, 7) AS n) AS days
      FROM beside
      WHERE week <= ${JOURNEY_WEEKS}
      GROUP BY grp, week
      ORDER BY grp, week
    `),
  );
  for (const row of moved) {
    const week = groups[row.grp].weeks[row.week];
    if (week) Object.assign(week, { took: row.took, stayed: row.stayed, fresh: row.fresh, back: row.back, days: row.days });
    const next = groups[row.grp].weeks[row.week - 1];
    if (next) next.quiet = row.gone;
  }

  const joined = rowsOf<{ grp: JourneyGroupName; joined_week: number; joined: number; kept: number[] }>(
    await ask('journeyStays', sql`
      WITH ${people},
      ${did},
      own_weeks AS (SELECT DISTINCT profile_id, (day - joined) / 7 AS own_week FROM did WHERE day >= joined)
      SELECT p.grp, p.joined_week, count(DISTINCT p.profile_id)::int AS joined,
        jsonb_build_array(${sql.join(Array.from({ length: OWN_WEEKS }, (_, own) =>
          sql`count(DISTINCT p.profile_id) FILTER (WHERE o.own_week = ${sql.raw(String(own))})`), sql`, `)}) AS kept
      FROM people p
      LEFT JOIN own_weeks o ON o.profile_id = p.profile_id
      WHERE p.joined_week < ${JOURNEY_JOINING_WEEKS}
      GROUP BY p.grp, p.joined_week
      ORDER BY p.grp, p.joined_week
    `),
  );
  for (const row of joined) {
    const joiners = groups[row.grp].joiners[row.joined_week]!;
    joiners.joined = row.joined;
    joiners.kept = row.kept.slice(0, joiners.kept.length);
  }

  const flags = sql`jsonb_build_object('answered', count(*) FILTER (WHERE answered), 'savedThree', count(*) FILTER (WHERE saves > 2),
          'chatted', count(*) FILTER (WHERE chatted), 'share', count(*) FILTER (WHERE share), 'photo', count(*) FILTER (WHERE photo), 'voice', count(*) FILTER (WHERE voice))`;
  const flagsBack = sql`jsonb_build_object('answered', count(*) FILTER (WHERE answered AND came_back), 'savedThree', count(*) FILTER (WHERE saves > 2 AND came_back),
          'chatted', count(*) FILTER (WHERE chatted AND came_back), 'share', count(*) FILTER (WHERE share AND came_back),
          'photo', count(*) FILTER (WHERE photo AND came_back), 'voice', count(*) FILTER (WHERE voice AND came_back))`;
  const first = rowsOf<{ grp: JourneyGroupName; joined_week: number; stop: number; people: number; saves: number; came_back: number;
    did: Record<JourneyHabit, number>; did_back: Record<JourneyHabit, number> }>(
    await ask('journeyFirstWeek', sql`
      WITH ${people},
      ${did},
      answers AS (${whatTheyAnswered}),
      -- everybody whose own first week is over
      new_people AS (SELECT * FROM people WHERE joined_week BETWEEN 1 AND ${JOURNEY_JOINING_WEEKS - 1}),
      saves AS (
        SELECT p.profile_id, count(*) AS saves,
          bool_or(coalesce(i.arrived_via = 'share', false)) AS share,
          bool_or(EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'image')) AS photo,
          bool_or(EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'audio')) AS voice
        FROM new_people p
        JOIN inspirations i ON i.profile_id = p.profile_id
        WHERE i.source = 'app' AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
          AND (i.created_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN p.joined AND p.joined + 6
        GROUP BY p.profile_id
      ),
      firsts AS (
        SELECT p.grp, p.joined_week, coalesce(s.saves, 0) AS saves,
          coalesce(s.share, false) AS share, coalesce(s.photo, false) AS photo, coalesce(s.voice, false) AS voice,
          -- shown on a screen of theirs, not only written
          EXISTS (SELECT 1 FROM save_reactions r WHERE r.profile_id = p.profile_id
            AND (r.shown_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN p.joined AND p.joined + 6) AS saw,
          EXISTS (SELECT 1 FROM answers r WHERE r.profile_id = p.profile_id
            AND (r.at AT TIME ZONE 'Asia/Seoul')::date BETWEEN p.joined AND p.joined + 6) AS answered,
          EXISTS (SELECT 1 FROM conversation_messages m WHERE m.profile_id = p.profile_id AND m.role = 'user'
            AND (m.created_at AT TIME ZONE 'Asia/Seoul')::date BETWEEN p.joined AND p.joined + 6) AS chatted,
          EXISTS (SELECT 1 FROM did d WHERE d.profile_id = p.profile_id AND d.day BETWEEN p.joined + 7 AND p.joined + 13) AS came_back
        FROM new_people p
        LEFT JOIN saves s ON s.profile_id = p.profile_id
      )
      SELECT grp, joined_week,
        -- where they stopped: 0 saved nothing, 1 saw no line, 2 answered nothing, 3 answered
        CASE WHEN saves = 0 THEN 0 WHEN answered THEN 3 WHEN saw THEN 2 ELSE 1 END AS stop,
        count(*)::int AS people, sum(saves)::int AS saves, count(*) FILTER (WHERE came_back)::int AS came_back,
        ${flags} AS did,
        ${flagsBack} AS did_back
      FROM firsts
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3
    `),
  );
  for (const row of first) {
    const stop = groups[row.grp].joiners[row.joined_week]!.stops![row.stop]!;
    Object.assign(stop, { people: row.people, saves: row.saves, did: { ...stop.did, ...row.did } });
    if (row.joined_week > 1) Object.assign(stop, { cameBack: row.came_back, didAndCameBack: { ...stop.did, ...row.did_back } });
  }

  const recent = new Date(todayStart.getTime() - JOURNEY_WEEKS * 7 * DAY_MS).toISOString();
  const answered = rowsOf<{ grp: JourneyGroupName; week: number; about: AnswerAbout; said: AnswerSaid; answers: number }>(
    await ask('journeyAnswers', sql`
      WITH ${people},
      answers AS (${whatTheyAnswered})
      SELECT p.grp, (${toDay}::date - (a.at AT TIME ZONE 'Asia/Seoul')::date) / 7 AS week, a.about, a.said, count(*)::int AS answers
      FROM answers a
      JOIN people p ON p.profile_id = a.profile_id
      WHERE a.at >= ${recent}::timestamptz AND a.at < ${to}::timestamptz
        -- an answer picked to WAKA's own question judges no line
        AND a.said <> 'picked'
      GROUP BY 1, 2, 3, 4
      ORDER BY 1, 2, 3, 4
    `),
  );
  for (const row of answered) groups[row.grp].weeks[row.week]!.answers[row.about][row.said] = row.answers;

  const ways = rowsOf<{ grp: JourneyGroupName; week: number; way: JourneyWay; people: number }>(
    await ask('journeyWays', sql`
      WITH ${people}
      SELECT grp, week, way, count(DISTINCT profile_id)::int AS people
      FROM (
        SELECT p.profile_id, p.grp, (${toDay}::date - (i.created_at AT TIME ZONE 'Asia/Seoul')::date) / 7 AS week,
          CASE
            -- how it came was not written down before 9 December 2026
            WHEN i.arrived_via IN ('share', 'list') THEN i.arrived_via
            WHEN i.arrived_via = 'chat' OR i.text ~ '(^|\\n)>' THEN 'chat'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'link') THEN 'link'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'image') THEN 'photo'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'audio') THEN 'voice'
            WHEN EXISTS (SELECT 1 FROM attachments a WHERE a.inspiration_id = i.id AND a.type = 'file') THEN 'file'
            ELSE 'words'
          END AS way
        FROM inspirations i
        JOIN people p ON p.profile_id = i.profile_id
        WHERE i.source = 'app' AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
          AND i.created_at >= ${recent}::timestamptz AND i.created_at < ${to}::timestamptz
      ) AS saved
      GROUP BY grp, week, way
      ORDER BY grp, week, way
    `),
  );
  for (const row of ways) groups[row.grp].weeks[row.week]!.ways[row.way] = row.people;

  const times = rowsOf<{ grp: JourneyGroupName; week: number; at: number; acts: number }>(
    await ask('journeyTimes', sql`
      WITH ${people},
      written AS (
        SELECT i.profile_id, i.created_at AT TIME ZONE 'Asia/Seoul' AS at FROM inspirations i
        WHERE i.source = 'app' AND (i.arrived_via IS NULL OR i.arrived_via <> 'import')
          AND i.created_at >= ${recent}::timestamptz AND i.created_at < ${to}::timestamptz
        UNION ALL
        SELECT m.profile_id, m.created_at AT TIME ZONE 'Asia/Seoul' FROM conversation_messages m
        WHERE m.role = 'user' AND m.created_at >= ${recent}::timestamptz AND m.created_at < ${to}::timestamptz
      )
      SELECT p.grp, (${toDay}::date - w.at::date) / 7 AS week,
        -- eight parts of three hours in each day, from Monday
        ((extract(isodow FROM w.at) - 1) * 8 + floor(extract(hour FROM w.at) / 3))::int AS at,
        count(*)::int AS acts
      FROM written w
      JOIN people p ON p.profile_id = w.profile_id
      GROUP BY 1, 2, 3
      ORDER BY 1, 2, 3
    `),
  );
  for (const row of times) groups[row.grp].weeks[row.week]!.times[row.at] = row.acts;

  const lastDay = Date.parse(`${toDay}T00:00:00.000Z`);
  const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
  return {
    weeks: Array.from({ length: JOURNEY_JOINING_WEEKS }, (_, week) => ({
      from: dayOf(lastDay - (week * 7 + 6) * DAY_MS), to: dayOf(lastDay - week * 7 * DAY_MS),
    })),
    groups,
  };
}
