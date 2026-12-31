/**
 * WHO ELSE KEPT THIS (goal `the-week-comes-home`, task D2).
 *
 * After a student keeps something in the cohort, the classmates who kept
 * something like it: a save close in meaning, the same link, or the same talk,
 * each weighted by how FEW in the cohort share it. Everyone in one hall keeps
 * the same talks, so what all share names no one (`WHO_ELSE_MIN_SCORE`).
 * Names and a hue each, never a count: states render, numerals never.
 *
 * TWO STATEMENTS, EACH STARTING FROM `group_inspirations`. Another person's
 * save is a candidate only through a row its owner put in this cohort, so a
 * save kept privately cannot be read here, compared or named. Its words are
 * joined only to that row, by id and owner, and never returned. The asking
 * student's own save must be in the cohort too: a private save asks nobody.
 *
 * NOTHING WAKA LEAVES ALONE (`tender.ts`, 2026-12-30). Two who each placed a save about a
 * loss are not pointed out to each other for it: such a save asks nobody, names nobody and
 * weighs nothing. It stays placed, and is seen in the cohort as its owner chose.
 * `who-else.db.test.ts` records every statement this runs and holds it to
 * that shape.
 */
import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';

import { noAnswerUnder, placedReadings, placedWords, type PlacedReading } from './placed-words.js';

import type { getDb } from './db.js';
import { notTender } from './tender.js';
import { together } from './together.js';

type Db = ReturnType<typeof getDb>;
type Reader = Pick<Db, 'execute'>;

/** At most this many names come back. Eight was a roster, and in the pretend
    cohort three in four of them wanted something else; the first three are
    right about half the time (2026-12-25). A guide, not proof. */
export const WHO_ELSE_LIMIT = 3;

export interface WhoElsePerson { profileId: string; name: string; hue: number }

/** A person's hue, stable across every surface that names them. */
export function hueOf(profileId: string): number {
  return parseInt(createHash('sha256').update(profileId).digest('hex').slice(0, 8), 16) % 360;
}

/**
 * The canonical link: no fragment, no scheme, no `www.`, no tracking
 * parameters (`utm_*`, `fbclid`, `gclid`, `igshid`, `si`), no trailing `/`, `?`
 * or `&`, lower case. The rest of the query stays: `watch?v=` names the video.
 */
const LINK = (column: string) => sql.raw(`lower(regexp_replace(regexp_replace(regexp_replace(regexp_replace(
  split_part(${column}, '#', 1),
  '^[a-z]+://(www\\.)?', '', 'i'),
  '([?&])(utm_[a-z_]+|fbclid|gclid|igshid|si)=[^&]*', '\\1', 'gi'),
  '([?&])[?&]+', '\\1', 'g'),
  '[/?&]+$', ''))`);

/** At most this many of the cohort's placed saves, the newest, are read for meaning: a week of 150 students. */
const MEANING_CANDIDATES = 2000;

/**
 * How rare a shared talk or link must be to name anyone. Everyone in one hall
 * keeps the same talks, so the talk alone is worth almost nothing (audit
 * 2026-12-23, finding 2: the bare same-talk rule named 82 to 101 of 149 per
 * save, and its precision was chance).
 */
export const WHO_ELSE_MIN_SCORE = 0.3;

/** Words in common name someone only when they add up to one that just two
    people hold: "team" and "customer" are in everyone's week. */
const RARE_WORDS = 1;
/** One save against one save counts as the same thought only this close, the
    cohort's common ground taken out: what carries Korean to English. */
const SAVE_CLOSE = 0.5;
/** The very same rare link is the surest thing two people can share. */
const LINK_FIRST = 1000;

/** A number in [0, 1) fixed for one asker and one classmate: breaks ties, never the alphabet. */
export function pairDraw(askerId: string, otherId: string): number {
  return parseInt(createHash('sha256').update(`${askerId}:${otherId}`).digest('hex').slice(0, 8), 16) / 0x1_0000_0000;
}

/** How rare a thing is among `total` people when `holders` of them hold it: 1 when two people share it, 0 when everyone does. */
export function rareWeight(holders: number, total: number): number {
  if (total <= 2 || holders <= 1) return holders <= 1 ? 0 : 1;
  return Math.max(0, Math.log(total / holders) / Math.log(total / 2));
}

/** Closeness in meaning counts this much against one shared rare word. */
const MEANING_WEIGHT = 2;
/** And this much more between someone who writes only in Korean and someone
    who writes only in English: they cannot share a word, however alike they
    are, so what they mean is all there is to go by. */
const MEANING_ACROSS = 6;

/** How much of what someone kept is in Hangul, from 0 to 1. */
function hangulShare(words: ReadonlySet<string>): number {
  let hangul = 0;
  for (const word of words) if (/\p{Script=Hangul}/u.test(word)) hangul += 1;
  return words.size ? hangul / words.size : 0;
}

/** What closeness in meaning is worth between two people with these words. */
export function meaningWeight(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  return MEANING_WEIGHT + (a.size && b.size ? MEANING_ACROSS * Math.abs(hangulShare(a) - hangulShare(b)) : 0);
}

/** What `readFacts` brings of one save somebody put in the cohort. */
interface Placed {
  profile_id: string; inspiration_id: string; group_moment_id: string | null; created_at: string; left_alone: boolean;
  text: string | null; arrived_via: string | null; links: string[] | null; readings: PlacedReading[] | null;
  /** By the model that made each, and none for a save with an answer under it or past `MEANING_CANDIDATES`. */
  vectors: Array<{ model: string; vector: number[] | null }> | null;
}

/** The dot product and the length are taken apart here, so a length is worked out once and not for every pair. */
const dot = (a: readonly number[], b: readonly number[]): number => { let sum = 0; for (let i = 0; i < a.length; i += 1) sum += a[i]! * b[i]!; return sum; };
interface Direction { vector: number[]; square: number }
const direction = (vector: number[]): Direction => ({ vector, square: dot(vector, vector) });
const cosine = (a: Direction, b: Direction): number =>
  a.vector.length !== b.vector.length || !a.vector.length || !a.square || !b.square ? 0 : dot(a.vector, b.vector) / Math.sqrt(a.square * b.square);

/**
 * WHO KEPT THE SAME, FOR EVERYBODY AT ONCE. Given the placed saves of people none of whom is apart from the one asking,
 * the ids to name under each of a person's own saves. The words are parsed, the cohort's common ground taken out and
 * each person's centre found once, however many ask: that was the whole cost, and it was paid again for each of 150.
 * Pure: `who-else-same.db.test.ts` holds it to what the reading for one person said before it.
 */
export function whoElseAmong(facts: readonly Placed[], models: ReadonlyMap<string, string>): (askerId: string, asked?: readonly string[]) => Map<string, string[]> {
  const placed = facts.filter((row) => !row.left_alone);
  const people = new Set(placed.map((row) => row.profile_id));
  /* How many people hold each talk, link and word. */
  const holders = new Map<string, Set<string>>();
  const hold = (key: string, who: string) => { const set = holders.get(key) ?? new Set<string>(); set.add(who); holders.set(key, set); };
  const words = new Map<Placed, Set<string>>();
  const rowsOf = new Map<string, Placed[]>();
  const wordsOf = new Map<string, Set<string>>();
  /* Exclude pairs where both saves arrived via a shared list from person-to-person
     week affinity, so identical list wording never inflates matching. */
  const ownWordsOf = new Map<string, Set<string>>();
  const arrivalByInsp = new Map<string, string | null>();
  for (const row of placed) {
    if (row.group_moment_id) hold(`m:${row.group_moment_id}`, row.profile_id);
    for (const link of row.links ?? []) if (link) hold(`l:${link}`, row.profile_id);
    arrivalByInsp.set(row.inspiration_id, row.arrived_via);
    const said = placedWords(row.text, row.readings);
    words.set(row, said);
    rowsOf.set(row.profile_id, [...rowsOf.get(row.profile_id) ?? [], row]);
    const theirs = wordsOf.get(row.profile_id) ?? new Set<string>();
    const own = ownWordsOf.get(row.profile_id) ?? new Set<string>();
    for (const word of said) {
      theirs.add(word);
      if (row.arrived_via !== 'list') own.add(word);
      hold(`w:${word}`, row.profile_id);
    }
    wordsOf.set(row.profile_id, theirs);
    ownWordsOf.set(row.profile_id, own);
  }
  const weights = new Map<string, number>();
  const weight = (key: string) => {
    const known = weights.get(key);
    if (known !== undefined) return known;
    const found = rareWeight(holders.get(key)?.size ?? 0, people.size);
    weights.set(key, found);
    return found;
  };

  /* Close in meaning, person to person: the centre of my saves in this
     cohort against the centre of each classmate's, after the cohort's common
     ground is taken out. One save is too little to know a person by (audit
     2026-12-23: save to save matched at chance); a week of them is not. Only
     placed saves, the newest first, bounded. */
  const grounds = new Map<string, ReturnType<typeof ground>>();
  function ground(model: string) {
    const newest = [...placed].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.inspiration_id < b.inspiration_id ? -1 : 1)).slice(0, MEANING_CANDIDATES);
    const seen = new Set<string>(), vectors: Array<{ profileId: string; inspirationId: string; vector: number[] }> = [];
    for (const row of newest) {
      const vector = row.vectors?.find((one) => one.model === model)?.vector;
      if (seen.has(row.inspiration_id) || !Array.isArray(vector) || !vector.length) continue;
      seen.add(row.inspiration_id);
      vectors.push({ profileId: row.profile_id, inspirationId: row.inspiration_id, vector });
    }
    vectors.sort((a, b) => (a.inspirationId < b.inspirationId ? -1 : 1));
    const width = vectors[0]?.vector.length ?? 0, mean = new Array<number>(width).fill(0);
    const centres = new Map<string, number[]>(), apart = new Map<string, Direction>(), of = new Map<string, Direction[]>(), hasOwnVector = new Set<string>();
    for (const row of vectors) for (let i = 0; i < width; i += 1) mean[i]! += (row.vector[i] ?? 0) / vectors.length;
    for (const row of vectors) {
      if (arrivalByInsp.get(row.inspirationId) !== 'list') hasOwnVector.add(row.profileId);
      const centre = centres.get(row.profileId) ?? new Array<number>(width).fill(0);
      for (let i = 0; i < width; i += 1) centre[i]! += (row.vector[i] ?? 0) - mean[i]!;
      centres.set(row.profileId, centre);
      /* Each save's vector with the cohort's common ground taken out. */
      const own = direction(row.vector.map((value, i) => value - mean[i]!));
      apart.set(row.inspirationId, own);
      of.set(row.profileId, [...of.get(row.profileId) ?? [], own]);
    }
    return { apart, of, hasOwnVector, centres: new Map([...centres].map(([id, centre]) => [id, direction(centre)])) };
  }

  return (askerId, asked) => {
    const said = new Map<string, string[]>();
    const mine = rowsOf.get(askerId) ?? [];
    const anchors = asked ? asked.flatMap((id) => mine.find((row) => row.inspiration_id === id) ?? []) : mine;
    if (!anchors.length) return said;
    const model = models.get(askerId);
    if (model !== undefined && !grounds.has(model)) grounds.set(model, ground(model));
    const near = model === undefined ? undefined : grounds.get(model);
    const me = near?.centres.get(askerId);

    /* Two questions. Did they keep something like THIS: a rare talk or link, a
       rare word, or a save close in meaning. And who are they to me across the
       week: the rare words all my cohort saves share with all theirs, and
       closeness in meaning. Named are my closest few who kept this; the very
       same rare link names someone even from outside them.
       My people this week: the classmates I share the most with, rare words
       and meaning, across all my cohort saves. Under this save, those of them
       who kept something like it. One save alone is too little to know a
       person by: matched save to save, the pretend cohort named at chance. */
    const myWeek = wordsOf.get(askerId)!, myOwnWeek = ownWordsOf.get(askerId)!;
    const week = new Map<string, number>();
    for (const id of people) {
      if (id === askerId) continue;
      const centre = me && (near!.hasOwnVector.has(askerId) || near!.hasOwnVector.has(id)) ? near!.centres.get(id) : undefined;
      week.set(id, meaningWeight(myWeek, wordsOf.get(id)!) * (centre ? Math.max(0, cosine(me!, centre)) : 0));
    }
    for (const word of myWeek) {
      const worth = weight(`w:${word}`) ** 2, own = myOwnWeek.has(word);
      if (worth) for (const id of holders.get(`w:${word}`)!) if (id !== askerId && (own || ownWordsOf.get(id)!.has(word))) week.set(id, week.get(id)! + worth);
    }
    const draws = new Map<string, number>();
    const draw = (id: string) => { const known = draws.get(id) ?? pairDraw(askerId, id); draws.set(id, known); return known; };
    const circle = new Set([...week.entries()].sort((a, b) => b[1] - a[1] || draw(a[0]) - draw(b[0])).slice(0, WHO_ELSE_LIMIT).map(([id]) => id));

    for (const anchor of anchors) {
      const myWords = words.get(anchor)!, here = near?.apart.get(anchor.inspiration_id);
      /* The rarest talk and the rarest link of this save each of them kept too. */
      const sameLink = new Map<string, number>();
      for (const link of new Set((anchor.links ?? []).filter(Boolean))) for (const id of holders.get(`l:${link}`)!) if (id !== askerId) sameLink.set(id, Math.max(sameLink.get(id) ?? 0, weight(`l:${link}`)));
      const talk = anchor.group_moment_id ? `m:${anchor.group_moment_id}` : null;
      const ranked: Array<{ id: string; score: number }> = [];
      for (const id of new Set([...circle, ...sameLink.keys()])) {
        const link = sameLink.get(id) ?? 0, sameRareLink = link >= WHO_ELSE_MIN_SCORE;
        if (!circle.has(id) && !sameRareLink) continue;
        const shares = Math.max(link, talk && holders.get(talk)!.has(id) ? weight(talk) : 0);
        /* "Also kept by" is a claim about THIS save, so something in it must be
           theirs too. A week alike is who they are to me, not what they kept. */
        let rare = 0;
        for (const word of myWords) if (holders.get(`w:${word}`)!.has(id)) rare += weight(`w:${word}`) ** 2;
        /* The nearest single save of theirs to this one, in meaning. */
        const close = () => here !== undefined && circle.has(id) && (near!.of.get(id) ?? []).some((there) => cosine(here, there) >= SAVE_CLOSE);
        if (shares < WHO_ELSE_MIN_SCORE && rare < RARE_WORDS && !close()) continue;
        ranked.push({ id, score: (sameRareLink ? LINK_FIRST : 0) + (week.get(id) ?? 0) });
      }
      /* The few with the most in common, ties by a draw fixed per pair. */
      said.set(anchor.inspiration_id, ranked.sort((a, b) => b.score - a.score || draw(a.id) - draw(b.id)).slice(0, WHO_ELSE_LIMIT).map(({ id }) => id));
    }
    return said;
  };
}

/**
 * WHAT THE NAMES REST ON, all of it, so that a kept answer stands only while every part of it does (`alikeStands`).
 * Raise it with any change to `whoElseAmong` or to what `placedWords` counts: what was kept under the old rule is
 * then never used again.
 */
export const WHO_ELSE_RULE = 1;

/** Which of the asker's saves are asked about: these ids, or a query for them. */
type Asked = readonly string[] | SQL;
const among = (asked: Asked): SQL => (Array.isArray(asked) ? sql.join(asked.map((id: string) => sql`${id}::uuid`), sql`, `) : asked as SQL);

/**
 * Who may be named to the asker, and the fingerprint of every save that is compared for them. One text for the check
 * and for the working out, so the two cannot come to mean different things.
 *
 *   mine    the asker's own saves that are asked about, in a cohort: the anchor of everything here. A private save
 *           has no row, so it asks nobody.
 *   people  everybody with a seat in it. `outside`: never named to this asker nor weighed for them: another of their
 *           own profiles, somebody nameless, and whoever is apart from them (`people_apart`).
 *   facts   what was put in the cohort by everybody who is not outside, read only through its placement row. A save
 *           judged tender is a row that says so and carries nothing.
 */
const compared = (input: { asked: Asked; profileId: string; groupId?: string }) => sql`mine AS (
      SELECT gi.group_id, gi.inspiration_id
      FROM group_inspirations gi
      JOIN groups g ON g.id = gi.group_id AND g.kind = 'cohort'
      JOIN inspirations own ON own.id = gi.inspiration_id AND own.profile_id = gi.profile_id
      WHERE ${notTender('own')} AND gi.inspiration_id IN (${among(input.asked)}) AND gi.profile_id = ${input.profileId}
        ${input.groupId ? sql`AND gi.group_id = ${input.groupId}` : sql``}
    ),
    people AS MATERIALIZED (
      SELECT p.id AS profile_id, p.name, p.id <> ${input.profileId}::uuid AND (p.account_id = (SELECT me.account_id FROM profiles me WHERE me.id = ${input.profileId})
        OR coalesce(btrim(p.name), '') = '' OR people_apart(p.id, ${input.profileId}::uuid)) AS outside
      FROM profiles p WHERE p.id IN (SELECT gm.profile_id FROM group_members gm WHERE gm.group_id IN (SELECT group_id FROM mine))
    ),
    facts AS MATERIALIZED (
      SELECT gi.group_id, gi.profile_id, gi.inspiration_id, gi.group_moment_id, gi.created_at, NOT ${notTender('i')} AS left_alone, i.tender_revision,
        CASE WHEN ${notTender('i')} THEN i.text END AS text, i.arrived_via,
        CASE WHEN ${notTender('i')} THEN (SELECT array_agg(DISTINCT ${LINK('coalesce(a.final_url, a.url)')}) FROM attachments a
          WHERE a.inspiration_id = gi.inspiration_id AND a.profile_id = gi.profile_id AND a.type = 'link') END AS links,
        CASE WHEN ${notTender('i')} THEN ${placedReadings('gi')} END AS readings,
        ${noAnswerUnder('gi')} AS unanswered
      FROM group_inspirations gi
      JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
      WHERE gi.group_id IN (SELECT group_id FROM mine) AND gi.profile_id IN (SELECT profile_id FROM people WHERE NOT outside)
    ),
    made AS MATERIALIZED (
      SELECT md5(concat_ws('/', ${WHO_ELSE_RULE}::int,
        (SELECT string_agg(g.id::text || g.kind || g.updated_at::text, '' ORDER BY g.id) FROM groups g WHERE g.id IN (SELECT group_id FROM mine)),
        (SELECT string_agg(md5(f::text), '' ORDER BY f.group_id, f.inspiration_id) FROM facts f),
        (SELECT md5(string_agg(e.inspiration_id::text || e.model || e.input_hash || e.updated_at::text, '' ORDER BY e.inspiration_id, e.model))
          FROM group_inspirations gi JOIN inspiration_embeddings e ON e.inspiration_id = gi.inspiration_id AND e.profile_id = gi.profile_id AND e.input_scope = 'personal'
          WHERE gi.group_id IN (SELECT group_id FROM mine) AND gi.profile_id IN (SELECT profile_id FROM people WHERE NOT outside)),
        (SELECT md5(string_agg(gc.profile_id::text || gc.notice_version || coalesce(gc.withdrawn_at::text, ''), '' ORDER BY gc.profile_id, gc.accepted_at, gc.id))
          FROM group_consents gc WHERE gc.group_id IN (SELECT group_id FROM mine) AND gc.profile_id IN (SELECT profile_id FROM people WHERE NOT outside)))) AS "from",
        /* Everybody apart from nobody is answered from one row, and so is everybody apart from the same people. */
        coalesce((SELECT md5(string_agg(profile_id::text, '' ORDER BY profile_id)) FROM people WHERE outside), '') AS without
    )`;

interface Standing { arrived: string; groups: string[]; without: string; made_from: string; kept_from: string | null; people: Said | null }
type Said = Record<string, Array<{ profileId: string; name: string }>>;

/**
 * The names under a kept row, read through who they are NOW: somebody who has left, is apart from the asker, lost
 * their name or has nothing in the cohort that may be spoken of is not among them, whatever the row says. So a row
 * can only ever show fewer. `k` is the row; the asker's own saves are the ones asked about.
 */
const namesNow = (profileId: string): SQL => sql`(SELECT jsonb_object_agg(m.inspiration_id, (
      SELECT coalesce(jsonb_agg(jsonb_build_object('profileId', p.profile_id, 'name', p.name)), '[]'::jsonb)
      FROM jsonb_array_elements_text(k.said->'saves'->(m.inspiration_id::text)) named(at) JOIN people p ON p.profile_id = (k.said->'people'->>(named.at::int))::uuid
      WHERE NOT p.outside AND p.profile_id <> ${profileId}::uuid AND EXISTS (SELECT 1 FROM group_inspirations gi JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
          WHERE gi.group_id = k.group_id AND gi.profile_id = p.profile_id AND ${notTender('i')})))
    FROM mine m WHERE k.said->'saves' ? (m.inspiration_id::text))`;

async function alikeStands(db: Reader, input: { asked: Asked; profileId: string; groupId?: string }): Promise<Standing> {
  const [row] = await db.execute(sql`WITH ${compared(input)}
    SELECT statement_timestamp()::text AS arrived, ARRAY(SELECT DISTINCT group_id::text FROM mine) AS groups, made.without, made."from" AS made_from, k.made_from AS kept_from,
      CASE WHEN k.made_from = made."from" THEN ${namesNow(input.profileId)} END AS people
    FROM made LEFT JOIN group_alike k ON k.group_id IN (SELECT group_id FROM mine) AND k.without = made.without`) as unknown as Standing[];
  return row!;
}

const shown = (said: Said): Map<string, WhoElsePerson[]> => new Map(Object.entries(said).map(([id, people]) => [id,
  people.map(({ profileId, name }) => ({ profileId, name, hue: hueOf(profileId) })).sort((a, b) => a.name.localeCompare(b.name, 'ko') || (a.profileId < b.profileId ? -1 : 1))]));

/** Everything compared, out of the database once: the one read that is large. */
async function readFacts(db: Reader, input: { asked: Asked; profileId: string; groupId?: string }) {
  const rows = await db.execute(sql`WITH ${compared(input)},
    newest AS (SELECT f.group_id, f.inspiration_id FROM facts f WHERE NOT f.left_alone ORDER BY f.created_at DESC, f.inspiration_id LIMIT ${MEANING_CANDIDATES})
    SELECT f.profile_id, f.inspiration_id, f.group_moment_id, f.created_at::text AS created_at, f.left_alone, f.text, f.arrived_via, f.links, f.readings,
      CASE WHEN f.unanswered AND n.inspiration_id IS NOT NULL THEN (SELECT json_agg(json_build_object('model', e.model, 'vector', e.embedding)) FROM inspiration_embeddings e
        WHERE e.inspiration_id = f.inspiration_id AND e.profile_id = f.profile_id AND e.input_scope = 'personal') END AS vectors,
      (SELECT json_build_object('model', e.model, 'at', e.updated_at::text) FROM inspiration_embeddings e
        WHERE e.inspiration_id = f.inspiration_id AND e.profile_id = f.profile_id AND e.input_scope = 'personal' ORDER BY e.updated_at DESC LIMIT 1) AS latest,
      statement_timestamp()::text AS read_at, made."from" AS made_from, made.without
    FROM facts f CROSS JOIN made LEFT JOIN newest n ON n.group_id = f.group_id AND n.inspiration_id = f.inspiration_id
    ORDER BY f.created_at, f.inspiration_id, f.group_id`) as unknown as Array<Placed & { latest: { model: string; at: string } | null; read_at: string; made_from: string; without: string }>;
  /* The model of each person's newest vector: theirs are compared with others of the same. */
  const last = new Map<string, { model: string; at: string }>();
  for (const { profile_id, latest } of rows) if (latest && !(last.get(profile_id) && last.get(profile_id)!.at >= latest.at)) last.set(profile_id, latest);
  return { rows, models: new Map([...last].map(([id, { model }]) => [id, model])) };
}

/** The answer for one person, worked out for them alone and kept nowhere. */
async function alone(db: Reader, input: { asked: readonly string[]; profileId: string; groupId?: string }): Promise<Map<string, WhoElsePerson[]>> {
  const { rows, models } = await readFacts(db, input), said = whoElseAmong(rows, models)(input.profileId, input.asked);
  const ids = [...new Set([...said.values()].flat())];
  const names = ids.length ? await db.execute(sql`SELECT p.id, p.name FROM group_inspirations gi JOIN profiles p ON p.id = gi.profile_id WHERE gi.profile_id IN (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)}) GROUP BY p.id, p.name`) as unknown as Array<{ id: string; name: string }> : [];
  const nameOf = new Map(names.map((row) => [row.id, row.name]));
  return shown(Object.fromEntries([...said].map(([id, people]) => [id, people.filter((one) => nameOf.has(one)).map((profileId) => ({ profileId, name: nameOf.get(profileId)! }))])));
}

const WAIT_MS = 10_000;
const isBusy = (error: unknown) => { const at = error as { code?: string; cause?: { code?: string } }; return (at?.code ?? at?.cause?.code) === '55P03'; };

/**
 * ONE WORKS IT OUT FOR ALL OF THEM. After a talk a whole hall opens the same page at once. Whoever comes first and
 * finds nothing that stands takes the lock, reads the cohort once and keeps the answer for everybody in it. The
 * others wait for that together, not in a line (a shared lock lets all of them through at the same moment), and take
 * it if it was read after they asked, or of the very same: it is then as new as their own reading would have been.
 */
async function workOut(db: Db, input: { asked: readonly string[]; profileId: string; groupId: string }, first: Standing): Promise<Map<string, WhoElsePerson[]>> {
  const lock = sql`hashtextextended(${`waka.group-alike.v1:${input.groupId}:${first.without}`}, 0)`;
  for (let turn = 0; turn < 3; turn += 1) {
    const mine = await db.transaction(async (tx) => {
      const [got] = await tx.execute(sql`SELECT pg_try_advisory_xact_lock(${lock}) AS got`) as unknown as Array<{ got: boolean }>;
      if (!got!.got) return null;
      /* Somebody may have finished between this person's look and this lock. */
      const kept = await since(tx, input, first);
      if (kept) return kept;
      const { rows, models } = await readFacts(tx, input);
      if (!rows.length) return new Map<string, WhoElsePerson[]>();
      const says = whoElseAmong(rows, models), people = [...new Set(rows.map((row) => row.profile_id))], at = new Map(people.map((id, index) => [id, index]));
      const saves = Object.fromEntries(people.flatMap((id) => [...says(id)].filter(([, named]) => named.length).map(([save, named]) => [save, named.map((one) => at.get(one)!)])));
      const { read_at, made_from, without } = rows[0]!;
      await tx.execute(sql`INSERT INTO group_alike (group_id, without, made_from, read_at, said)
        SELECT g.id, ${without}, ${made_from}, ${read_at}::timestamptz, ${JSON.stringify({ people, saves })}::text::jsonb FROM groups g WHERE g.id = ${input.groupId}::uuid
        ON CONFLICT (group_id, without) DO UPDATE SET made_from = excluded.made_from, read_at = excluded.read_at, said = excluded.said`);
      return await since(tx, input, { ...first, without }) ?? new Map<string, WhoElsePerson[]>();
    });
    if (mine) { await forgetWhoLeftMeanwhile(db, input.groupId); return mine; }
    try {
      await db.transaction((tx) => together(() => tx.execute(sql`SELECT set_config('lock_timeout', ${`${WAIT_MS}ms`}, true)`), () => tx.execute(sql`SELECT pg_advisory_xact_lock_shared(${lock})`)));
    } catch (error) { if (!isBusy(error)) throw error; break; }
    const kept = await since(db, input, first);
    if (kept) return kept;
  }
  return alone(db, input);
}

/** What was kept from a reading begun after this person asked, or of exactly what stood when they did. */
async function since(db: Reader, input: { asked: readonly string[]; profileId: string; groupId: string }, first: Standing): Promise<Map<string, WhoElsePerson[]> | null> {
  const [row] = await db.execute(sql`WITH ${compared(input)}
    SELECT ${namesNow(input.profileId)} AS people FROM group_alike k WHERE k.group_id = ${input.groupId}::uuid AND k.without = ${first.without} AND (k.read_at >= ${first.arrived}::timestamptz OR k.made_from = ${first.made_from})`) as unknown as Array<{ people: Said | null }>;
  return row ? shown(row.people ?? {}) : null;
}

/**
 * Somebody leaves, or is erased: what was kept with their id in it goes too. It would not be used again without this
 * (its fingerprint no longer stands); this is so that no id of theirs is left lying. Called LAST in the transaction
 * that takes the seat: the row is one for the whole cohort, and whoever holds it then waits for nobody.
 */
export async function forgetAlike(tx: Reader, profileIds: readonly string[]): Promise<void> {
  if (profileIds.length) await tx.execute(sql`DELETE FROM group_alike WHERE (group_id, without) IN (SELECT k.group_id, k.without FROM group_alike k
    WHERE k.said->'people' ?| ARRAY[${sql.join(profileIds.map((id) => sql`${id}`), sql`, `)}]::text[] ORDER BY k.group_id, k.without FOR UPDATE)`);
}

/** Somebody who left or was erased between the reading and the keeping found no row to delete yet: it goes now. */
const forgetWhoLeftMeanwhile = (db: Reader, groupId: string) => db.execute(sql`DELETE FROM group_alike k WHERE k.group_id = ${groupId}::uuid
  AND EXISTS (SELECT 1 FROM jsonb_array_elements_text(k.said->'people') who(id) WHERE NOT EXISTS (SELECT 1 FROM group_members gm WHERE gm.group_id = k.group_id AND gm.profile_id = who.id::uuid))`);

export async function readWhoElse(db: Db, input: { inspirationId: string; profileId: string }): Promise<WhoElsePerson[]> {
  return (await readWhoElseEach(db, { inspirationIds: [input.inspirationId], profileId: input.profileId })).get(input.inspirationId) ?? [];
}

/**
 * The same, for several of the asker's saves at once. A save that names nobody, or asks nobody (private, judged
 * tender, somebody else's), may be missing from the answer. `groupId` keeps to one cohort.
 * `askWhoElse` is the look alone, for a page that asks it beside its other questions; `answerWhoElse` is what is
 * said from it, and works it out first when nothing kept stands.
 */
export async function readWhoElseEach(db: Db, input: { inspirationIds: readonly string[]; profileId: string; groupId?: string }): Promise<Map<string, WhoElsePerson[]>> {
  const asked = [...new Set(input.inspirationIds)];
  if (!asked.length) return new Map();
  return answerWhoElse(db, { ...input, inspirationIds: asked }, await alikeStands(db, { asked, profileId: input.profileId, groupId: input.groupId }));
}
export const askWhoElse = (db: Reader, input: { asked: SQL; profileId: string; groupId: string }): Promise<Standing> => alikeStands(db, input);
export async function answerWhoElse(db: Db, input: { inspirationIds: readonly string[]; profileId: string; groupId?: string }, seen: Standing): Promise<Map<string, WhoElsePerson[]>> {
  if (!seen.groups.length) return new Map();
  if (seen.kept_from === seen.made_from) return shown(seen.people ?? {});
  /* A save that stands in two cohorts is compared across both, and that is kept for nobody. */
  const one = { asked: input.inspirationIds, profileId: input.profileId };
  return seen.groups.length > 1 ? alone(db, one) : workOut(db, { ...one, groupId: seen.groups[0]! }, seen);
}
