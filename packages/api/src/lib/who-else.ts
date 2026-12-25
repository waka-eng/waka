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
 * `who-else.db.test.ts` records every statement this runs and holds it to
 * that shape.
 */
import { createHash } from 'node:crypto';
import { sql } from 'drizzle-orm';

import { placedReadings, placedWords, type PlacedReading } from './placed-words.js';

import type { getDb } from './db.js';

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
  /* The asker's own save must be in a cohort; it is the anchor of both
     statements. Another of the asker's own profiles is never named, nor a
     nameless profile. */
  const mine = sql`mine AS (
      SELECT gi.group_id, gi.group_moment_id, gi.inspiration_id
      FROM group_inspirations gi
      JOIN groups g ON g.id = gi.group_id AND g.kind = 'cohort'
      WHERE gi.inspiration_id = ${input.inspirationId} AND gi.profile_id = ${input.profileId}
    ),
    others AS (
      SELECT gi.profile_id, gi.inspiration_id, gi.group_moment_id, mine.group_moment_id AS my_moment, gi.created_at
      FROM group_inspirations gi
      JOIN mine ON mine.group_id = gi.group_id
      JOIN profiles p ON p.id = gi.profile_id
      WHERE gi.profile_id <> ${input.profileId}
        AND p.account_id <> (SELECT account_id FROM profiles WHERE id = ${input.profileId})
        AND coalesce(btrim(p.name), '') <> ''
    )`;

  /* 1. Every classmate's placements in this cohort, with their words and
     links, and mine: to weigh what is rare. Words are read only through a
     placement row (`group_inspirations`), so only what its owner put in the
     cohort. What was read off a placed photo or voice note counts too
     (`placed-words.ts`). They are compared here and never returned. */
  const placed = await db.execute(sql`
    WITH ${mine}
    SELECT o.profile_id, p.name, o.inspiration_id, o.group_moment_id, o.my_moment, false AS mine, i.text,
      (SELECT array_agg(DISTINCT ${LINK('coalesce(a.final_url, a.url)')}) FROM attachments a
        WHERE a.inspiration_id = o.inspiration_id AND a.profile_id = o.profile_id AND a.type = 'link') AS links,
      ${placedReadings('o')} AS readings
    FROM others o
    JOIN inspirations i ON i.id = o.inspiration_id AND i.profile_id = o.profile_id
    JOIN profiles p ON p.id = o.profile_id
    UNION ALL
    SELECT gi.profile_id, NULL, gi.inspiration_id, gi.group_moment_id, mine.group_moment_id, gi.inspiration_id = mine.inspiration_id, i.text,
      (SELECT array_agg(DISTINCT ${LINK('coalesce(a.final_url, a.url)')}) FROM attachments a
        WHERE a.inspiration_id = gi.inspiration_id AND a.profile_id = gi.profile_id AND a.type = 'link'),
      ${placedReadings('gi')}
    FROM mine
    JOIN group_inspirations gi ON gi.group_id = mine.group_id AND gi.profile_id = ${input.profileId}
    JOIN inspirations i ON i.id = gi.inspiration_id AND i.profile_id = gi.profile_id
  `) as unknown as Array<{ profile_id: string; name: string | null; inspiration_id: string; group_moment_id: string | null; my_moment: string | null; mine: boolean; text: string | null; links: string[] | null; readings: PlacedReading[] | null }>;
  const anchor = placed.find((row) => row.mine);
  if (!anchor) return [];

  /* How many people hold each talk and each link, me included. */
  const people = new Set(placed.map((row) => row.profile_id));
  const holders = new Map<string, Set<string>>();
  const hold = (key: string, who: string) => { const set = holders.get(key) ?? new Set<string>(); set.add(who); holders.set(key, set); };
  for (const row of placed) {
    if (row.group_moment_id) hold(`m:${row.group_moment_id}`, row.profile_id);
    for (const link of row.links ?? []) if (link) hold(`l:${link}`, row.profile_id);
  }
  const wordsOf = new Map<string, Set<string>>();
  for (const row of placed) {
    const words = placedWords(row.text, row.readings);
    const theirs = wordsOf.get(row.profile_id) ?? new Set<string>();
    for (const word of words) { theirs.add(word); hold(`w:${word}`, row.profile_id); }
    wordsOf.set(row.profile_id, theirs);
  }
  const weight = (key: string) => rareWeight(holders.get(key)?.size ?? 0, people.size);
  const myLinks = new Set((anchor.links ?? []).filter(Boolean));
  const myWords = placedWords(anchor.text, anchor.readings);
  /* Words this save shares with a classmate's cohort saves, the rarer the more. */
  const sharedWords = (profileId: string) => {
    const theirs = wordsOf.get(profileId);
    let sum = 0;
    if (theirs) for (const word of myWords) if (theirs.has(word)) sum += weight(`w:${word}`) ** 2;
    return sum;
  };

  /* 2. Close in meaning, person to person: the centre of my saves in this
     cohort against the centre of each classmate's, after the cohort's common
     ground is taken out. One save is too little to know a person by (audit
     2026-12-23: save to save matched at chance); a week of them is not. Only
     placed saves, the newest first, bounded. */
  const far = await db.execute(sql`
    WITH ${mine},
    my_vector AS (
      SELECT e.model
      FROM mine JOIN inspiration_embeddings e ON e.inspiration_id = mine.inspiration_id AND e.profile_id = ${input.profileId} AND e.input_scope = 'personal'
      ORDER BY e.updated_at DESC LIMIT 1
    ),
    candidates AS (
      SELECT gi.profile_id, gi.inspiration_id FROM group_inspirations gi
      JOIN mine ON mine.group_id = gi.group_id
      WHERE EXISTS (SELECT 1 FROM my_vector)
        AND (gi.profile_id = ${input.profileId} OR gi.profile_id IN (SELECT profile_id FROM others))
      ORDER BY gi.created_at DESC LIMIT ${MEANING_CANDIDATES}
    )
    SELECT DISTINCT ON (c.inspiration_id) c.profile_id, c.inspiration_id, e.embedding AS vector
    FROM candidates c
    JOIN inspiration_embeddings e ON e.inspiration_id = c.inspiration_id AND e.profile_id = c.profile_id
      AND e.input_scope = 'personal' AND e.model = (SELECT model FROM my_vector)
    ORDER BY c.inspiration_id, e.updated_at DESC
  `) as unknown as Array<{ profile_id: string; inspiration_id: string; vector: number[] | null }>;
  const meaning = new Map<string, number>();
  const near = new Map<string, number>();
  const vectors = far.filter((row): row is { profile_id: string; inspiration_id: string; vector: number[] } => Array.isArray(row.vector) && row.vector.length > 0);
  const width = vectors[0]?.vector.length ?? 0;
  if (width && vectors.some((row) => row.profile_id === input.profileId)) {
    const mean = new Array<number>(width).fill(0);
    for (const row of vectors) for (let i = 0; i < width; i += 1) mean[i]! += (row.vector[i] ?? 0) / vectors.length;
    const centres = new Map<string, number[]>();
    for (const row of vectors) {
      const centre = centres.get(row.profile_id) ?? new Array<number>(width).fill(0);
      for (let i = 0; i < width; i += 1) centre[i]! += (row.vector[i] ?? 0) - mean[i]!;
      centres.set(row.profile_id, centre);
    }
    const off = (vector: number[]) => vector.map((value, i) => value - mean[i]!);
    const anchorVector = vectors.find((row) => row.inspiration_id === input.inspirationId);
    if (anchorVector) {
      const here = off(anchorVector.vector);
      for (const row of vectors) if (row.profile_id !== input.profileId) near.set(row.profile_id, Math.max(near.get(row.profile_id) ?? 0, cosine(here, off(row.vector))));
    }
    const me = centres.get(input.profileId)!;
    for (const [profileId, centre] of centres) if (profileId !== input.profileId) meaning.set(profileId, Math.max(0, cosine(me, centre)));
  }

  /* Two questions. Did they keep something like THIS: a rare talk or link, a
     rare word, or a save close in meaning. And who are they to me across the
     week: the rare words all my cohort saves share with all theirs, and
     closeness in meaning. Named are my closest few who kept this; the very
     same rare link names someone even from outside them. */
  const myWeek = wordsOf.get(input.profileId) ?? new Set<string>();
  const best = new Map<string, { name: string; score: number; link: number }>();
  for (const row of placed) {
    if (row.profile_id === input.profileId) continue;
    const sameTalk = row.group_moment_id && row.group_moment_id === anchor.group_moment_id ? weight(`m:${row.group_moment_id}`) : 0;
    const sameLink = Math.max(0, ...(row.links ?? []).filter((link) => link && myLinks.has(link)).map((link) => weight(`l:${link}`)));
    const was = best.get(row.profile_id);
    best.set(row.profile_id, { name: row.name ?? '', score: Math.max(sameTalk, sameLink, was?.score ?? 0), link: Math.max(sameLink, was?.link ?? 0) });
  }
  /* My people this week: the classmates I share the most with, rare words
     and meaning, across all my cohort saves. Under this save, those of them
     who kept something like it. One save alone is too little to know a
     person by: matched save to save, the pretend cohort named at chance. */
  const week = new Map<string, number>();
  for (const profileId of best.keys()) {
    const theirs = wordsOf.get(profileId);
    let score = meaningWeight(myWeek, theirs ?? new Set()) * (meaning.get(profileId) ?? 0);
    if (theirs) for (const word of myWeek) if (theirs.has(word)) score += weight(`w:${word}`) ** 2;
    week.set(profileId, score);
  }
  const circle = new Set([...week.entries()]
    .sort((a, b) => b[1] - a[1] || pairDraw(input.profileId, a[0]) - pairDraw(input.profileId, b[0]))
    .slice(0, WHO_ELSE_LIMIT).map(([profileId]) => profileId));
  const ranked: Array<[string, { name: string; score: number }]> = [];
  for (const [profileId, row] of best) {
    /* "Also kept by" is a claim about THIS save, so something in it must be
       theirs too. A week alike is who they are to me, not what they kept. */
    const close = near.get(profileId) ?? 0;
    const keptThis = row.score >= WHO_ELSE_MIN_SCORE || sharedWords(profileId) >= RARE_WORDS || close >= SAVE_CLOSE;
    const sameRareLink = row.link >= WHO_ELSE_MIN_SCORE;
    if (!keptThis || !(circle.has(profileId) || sameRareLink)) continue;
    ranked.push([profileId, { name: row.name, score: (sameRareLink ? LINK_FIRST : 0) + (week.get(profileId) ?? 0) }]);
  }

  /* The few with the most in common, ties by a draw fixed per pair; shown by name. */
  return ranked
    .sort((a, b) => b[1].score - a[1].score || pairDraw(input.profileId, a[0]) - pairDraw(input.profileId, b[0]))
    .slice(0, WHO_ELSE_LIMIT)
    .map(([profileId, row]) => ({ profileId, name: row.name, hue: hueOf(profileId) }))
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'));
}
