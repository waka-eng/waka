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
import { sql } from 'drizzle-orm';

import { noAnswerUnder, placedReadings, placedWords, type PlacedReading } from './placed-words.js';

import type { getDb } from './db.js';
import { notTender } from './tender.js';

type Db = ReturnType<typeof getDb>;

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

function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i += 1) { dot += a[i]! * b[i]!; na += a[i]! * a[i]!; nb += b[i]! * b[i]!; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

export async function readWhoElse(db: Db, input: { inspirationId: string; profileId: string }): Promise<WhoElsePerson[]> {
  return (await readWhoElseEach(db, { inspirationIds: [input.inspirationId], profileId: input.profileId })).get(input.inspirationId) ?? [];
}

/**
 * The same, for several of the asker's saves at once: the cohort is read
 * ONCE, however many are asked about. A talk's page asks for up to forty,
 * and read one by one each of them read the whole cohort again (nine seconds
 * for 150 students, 2026-12-25). `groupId` keeps to one cohort.
 */
export async function readWhoElseEach(db: Db, input: { inspirationIds: readonly string[]; profileId: string; groupId?: string }): Promise<Map<string, WhoElsePerson[]>> {
  const said = new Map<string, WhoElsePerson[]>();
  const asked = [...new Set(input.inspirationIds)];
  if (!asked.length) return said;
  /* The asker's own saves must be in a cohort; they are the anchor of both
     statements. Another of the asker's own profiles is never named, nor a
     nameless profile. */
  const mine = sql`mine AS (
      SELECT gi.group_id, gi.group_moment_id, gi.inspiration_id
      FROM group_inspirations gi
      JOIN groups g ON g.id = gi.group_id AND g.kind = 'cohort'
      JOIN inspirations own ON own.id = gi.inspiration_id AND own.profile_id = gi.profile_id
      WHERE ${notTender('own')} AND gi.inspiration_id IN (${sql.join(asked.map((id) => sql`${id}::uuid`), sql`, `)}) AND gi.profile_id = ${input.profileId}
        ${input.groupId ? sql`AND gi.group_id = ${input.groupId}` : sql``}
    ),
    others AS (
      SELECT gi.profile_id, gi.inspiration_id, gi.group_moment_id
      FROM group_inspirations gi
      JOIN profiles p ON p.id = gi.profile_id
      JOIN inspirations kept ON kept.id = gi.inspiration_id AND kept.profile_id = gi.profile_id
      WHERE ${notTender('kept')} AND gi.group_id IN (SELECT group_id FROM mine) AND gi.profile_id <> ${input.profileId}
        AND p.account_id <> (SELECT account_id FROM profiles WHERE id = ${input.profileId})
        AND coalesce(btrim(p.name), '') <> ''
        AND NOT people_apart(p.id, ${input.profileId}::uuid)
      ORDER BY gi.created_at DESC LIMIT ${MEANING_CANDIDATES}
    )`;

  /* 1. Every classmate's placements in this cohort, with their words and
     links, and mine: to weigh what is rare. Words are read only through a
     placement row (`group_inspirations`), so only what its owner put in the
     cohort. What was read off a placed photo or voice note counts too
     (`placed-words.ts`). They are compared here and never returned. */
  const placed = await db.execute(sql`
    WITH ${mine}
    SELECT o.profile_id, p.name, o.inspiration_id, o.group_moment_id, i.text, i.arrived_via,
      (SELECT array_agg(DISTINCT ${LINK('coalesce(a.final_url, a.url)')}) FROM attachments a
        WHERE a.inspiration_id = o.inspiration_id AND a.profile_id = o.profile_id AND a.type = 'link') AS links,
      ${placedReadings('o')} AS readings
    FROM others o
    JOIN inspirations i ON i.id = o.inspiration_id AND i.profile_id = o.profile_id
    JOIN profiles p ON p.id = o.profile_id
    UNION ALL
    SELECT gi.profile_id, NULL, gi.inspiration_id, gi.group_moment_id, i.text, i.arrived_via,
      (SELECT array_agg(DISTINCT ${LINK('coalesce(a.final_url, a.url)')}) FROM attachments a
        WHERE a.inspiration_id = gi.inspiration_id AND a.profile_id = gi.profile_id AND a.type = 'link'),
      ${placedReadings('gi')}
    FROM (
      SELECT gi.profile_id, gi.inspiration_id, gi.group_moment_id
      FROM group_inspirations gi
      JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
      WHERE gi.group_id IN (SELECT group_id FROM mine) AND gi.profile_id = ${input.profileId} AND ${notTender('i')}
      ORDER BY (gi.inspiration_id IN (${sql.join(asked.map((id) => sql`${id}::uuid`), sql`, `)})) DESC, gi.created_at DESC
      LIMIT 500
    ) gi
    JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
  `) as unknown as Array<{ profile_id: string; name: string | null; inspiration_id: string; group_moment_id: string | null; text: string | null; arrived_via: string | null; links: string[] | null; readings: PlacedReading[] | null }>;
  const anchors = asked.flatMap((id) => placed.find((row) => row.profile_id === input.profileId && row.inspiration_id === id) ?? []);
  if (!anchors.length) return said;

  /* How many people hold each talk and each link, me included. */
  const people = new Set(placed.map((row) => row.profile_id));
  const holders = new Map<string, Set<string>>();
  const hold = (key: string, who: string) => { const set = holders.get(key) ?? new Set<string>(); set.add(who); holders.set(key, set); };
  for (const row of placed) {
    if (row.group_moment_id) hold(`m:${row.group_moment_id}`, row.profile_id);
    for (const link of row.links ?? []) if (link) hold(`l:${link}`, row.profile_id);
  }
  const wordsOf = new Map<string, Set<string>>();
  /* Exclude pairs where both saves arrived via a shared list from person-to-person
     week affinity, so identical list wording never inflates matching. */
  const ownWordsOf = new Map<string, Set<string>>();
  const arrivalByInsp = new Map<string, string | null>();
  for (const row of placed) {
    arrivalByInsp.set(row.inspiration_id, row.arrived_via);
    const words = placedWords(row.text, row.readings);
    const theirs = wordsOf.get(row.profile_id) ?? new Set<string>();
    const own = ownWordsOf.get(row.profile_id) ?? new Set<string>();
    for (const word of words) {
      theirs.add(word);
      if (row.arrived_via !== 'list') own.add(word);
      hold(`w:${word}`, row.profile_id);
    }
    wordsOf.set(row.profile_id, theirs);
    ownWordsOf.set(row.profile_id, own);
  }
  const weight = (key: string) => rareWeight(holders.get(key)?.size ?? 0, people.size);
  /* 2. Close in meaning, person to person: the centre of my saves in this
     cohort against the centre of each classmate's, after the cohort's common
     ground is taken out. One save is too little to know a person by (audit
     2026-12-23: save to save matched at chance); a week of them is not. Only
     placed saves, the newest first, bounded. */
  const far = await db.execute(sql`
    WITH ${mine},
    my_vector AS (
      SELECT e.model
      FROM group_inspirations gi JOIN inspiration_embeddings e ON e.inspiration_id = gi.inspiration_id AND e.profile_id = gi.profile_id AND e.input_scope = 'personal'
      WHERE gi.group_id IN (SELECT group_id FROM mine) AND gi.profile_id = ${input.profileId}
      ORDER BY e.updated_at DESC LIMIT 1
    ),
    candidates AS (
      SELECT gi.profile_id, gi.inspiration_id FROM group_inspirations gi
      JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
      WHERE ${notTender('i')} AND gi.group_id IN (SELECT group_id FROM mine) AND EXISTS (SELECT 1 FROM my_vector)
        AND (gi.profile_id = ${input.profileId} OR gi.profile_id IN (SELECT profile_id FROM others))
      ORDER BY gi.created_at DESC LIMIT ${MEANING_CANDIDATES}
    )
    SELECT DISTINCT ON (c.inspiration_id) c.profile_id, c.inspiration_id, e.embedding AS vector
    FROM candidates c
    JOIN inspiration_embeddings e ON e.inspiration_id = c.inspiration_id AND e.profile_id = c.profile_id
      AND e.input_scope = 'personal' AND e.model = (SELECT model FROM my_vector)
    WHERE ${noAnswerUnder('c')}
    ORDER BY c.inspiration_id, e.updated_at DESC
  `) as unknown as Array<{ profile_id: string; inspiration_id: string; vector: number[] | null }>;
  const meaning = new Map<string, number>();
  const vectors = far.filter((row): row is { profile_id: string; inspiration_id: string; vector: number[] } => Array.isArray(row.vector) && row.vector.length > 0);
  const width = vectors[0]?.vector.length ?? 0;
  /** Each save's vector with the cohort's common ground taken out. */
  const apart = new Map<string, { profileId: string; vector: number[] }>();
  const hasOwnVector = new Set<string>();
  if (width && vectors.some((row) => row.profile_id === input.profileId)) {
    const mean = new Array<number>(width).fill(0);
    for (const row of vectors) for (let i = 0; i < width; i += 1) mean[i]! += (row.vector[i] ?? 0) / vectors.length;
    const centres = new Map<string, number[]>();
    for (const row of vectors) {
      if (arrivalByInsp.get(row.inspiration_id) !== 'list') hasOwnVector.add(row.profile_id);
      const centre = centres.get(row.profile_id) ?? new Array<number>(width).fill(0);
      for (let i = 0; i < width; i += 1) centre[i]! += (row.vector[i] ?? 0) - mean[i]!;
      centres.set(row.profile_id, centre);
    }
    for (const row of vectors) apart.set(row.inspiration_id, { profileId: row.profile_id, vector: row.vector.map((value, i) => value - mean[i]!) });
    const me = centres.get(input.profileId)!;
    for (const [profileId, centre] of centres) {
      if (profileId !== input.profileId && (hasOwnVector.has(input.profileId) || hasOwnVector.has(profileId))) {
        meaning.set(profileId, Math.max(0, cosine(me, centre)));
      }
    }
  }

  /* Two questions. Did they keep something like THIS: a rare talk or link, a
     rare word, or a save close in meaning. And who are they to me across the
     week: the rare words all my cohort saves share with all theirs, and
     closeness in meaning. Named are my closest few who kept this; the very
     same rare link names someone even from outside them. */
  const myWeek = wordsOf.get(input.profileId) ?? new Set<string>();
  const myOwnWeek = ownWordsOf.get(input.profileId) ?? new Set<string>();
  const others = new Map(placed.filter((row) => row.profile_id !== input.profileId).map((row) => [row.profile_id, row.name ?? '']));
  /* My people this week: the classmates I share the most with, rare words
     and meaning, across all my cohort saves. Under this save, those of them
     who kept something like it. One save alone is too little to know a
     person by: matched save to save, the pretend cohort named at chance. */
  const week = new Map<string, number>();
  for (const profileId of others.keys()) {
    const theirs = wordsOf.get(profileId);
    const theirOwn = ownWordsOf.get(profileId);
    let score = meaningWeight(myWeek, theirs ?? new Set()) * (meaning.get(profileId) ?? 0);
    if (theirs) {
      for (const word of myWeek) {
        if (theirs.has(word) && (myOwnWeek.has(word) || theirOwn?.has(word))) {
          score += weight(`w:${word}`) ** 2;
        }
      }
    }
    week.set(profileId, score);
  }
  const circle = new Set([...week.entries()]
    .sort((a, b) => b[1] - a[1] || pairDraw(input.profileId, a[0]) - pairDraw(input.profileId, b[0]))
    .slice(0, WHO_ELSE_LIMIT).map(([profileId]) => profileId));

  for (const anchor of anchors) {
    const myLinks = new Set((anchor.links ?? []).filter(Boolean));
    const myWords = placedWords(anchor.text, anchor.readings);
    /* The rarest talk or link of this save each of them kept too. */
    const best = new Map<string, { score: number; link: number }>();
    for (const row of placed) {
      if (row.profile_id === input.profileId) continue;
      const sameTalk = row.group_moment_id && row.group_moment_id === anchor.group_moment_id ? weight(`m:${row.group_moment_id}`) : 0;
      const sameLink = Math.max(0, ...(row.links ?? []).filter((link) => link && myLinks.has(link)).map((link) => weight(`l:${link}`)));
      const was = best.get(row.profile_id);
      best.set(row.profile_id, { score: Math.max(sameTalk, sameLink, was?.score ?? 0), link: Math.max(sameLink, was?.link ?? 0) });
    }
    /* The nearest single save of theirs to this one, in meaning. */
    const near = new Map<string, number>();
    const here = apart.get(anchor.inspiration_id);
    if (here) for (const there of apart.values()) {
      if (circle.has(there.profileId)) near.set(there.profileId, Math.max(near.get(there.profileId) ?? 0, cosine(here.vector, there.vector)));
    }
    const ranked: Array<{ profileId: string; score: number }> = [];
    for (const [profileId, row] of best) {
      const sameRareLink = row.link >= WHO_ELSE_MIN_SCORE;
      if (!circle.has(profileId) && !sameRareLink) continue;
      /* "Also kept by" is a claim about THIS save, so something in it must be
         theirs too. A week alike is who they are to me, not what they kept. */
      let shared = 0;
      const theirs = wordsOf.get(profileId);
      if (theirs) for (const word of myWords) if (theirs.has(word)) shared += weight(`w:${word}`) ** 2;
      if (row.score < WHO_ELSE_MIN_SCORE && shared < RARE_WORDS && (near.get(profileId) ?? 0) < SAVE_CLOSE) continue;
      ranked.push({ profileId, score: (sameRareLink ? LINK_FIRST : 0) + (week.get(profileId) ?? 0) });
    }
    /* The few with the most in common, ties by a draw fixed per pair; shown by name. */
    said.set(anchor.inspiration_id, ranked
      .sort((a, b) => b.score - a.score || pairDraw(input.profileId, a.profileId) - pairDraw(input.profileId, b.profileId))
      .slice(0, WHO_ELSE_LIMIT)
      .map(({ profileId }) => ({ profileId, name: others.get(profileId)!, hue: hueOf(profileId) }))
      .sort((a, b) => a.name.localeCompare(b.name, 'ko')));
  }
  return said;
}
