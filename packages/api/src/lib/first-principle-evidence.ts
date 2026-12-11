import { createHash } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { principles } from '../db/index.js';
import type { getDb } from './db.js';
import { FIRST_PRINCIPLE_EXCERPT_LIMITS } from './principle-input.js';
import { evidenceSupportCurrent } from './signal-support-state.js';

export const FIRST_PRINCIPLE_SIGNAL_COUNT = 2;

export interface FirstPrincipleOrigin {
  id: string;
  fingerprint: string;
  revision: string;
  /** A save with no words of their own: only a page they kept (`savedPage`). */
  page?: boolean;
}

export interface FirstPrincipleSignal {
  id: string;
  wording: string;
  origins: FirstPrincipleOrigin[];
}

export function firstPrincipleWording(statement: SQL) {
  return sql`regexp_replace(lower(normalize(${statement}, NFKC) COLLATE pg_catalog."und-x-icu"), '[^[:alnum:]]', '', 'g')`;
}

/** The only aliases `ownWords` is built for: it is raw SQL, so never a caller's string. */
const OWN_WORDS_ALIASES = new Set(['i', '"inspirations"']);

/** A SAVE'S OWN WORDS: what they typed, or, for a voice note with nothing
 * typed, what they said (their correction first). A recording in the app is
 * the person speaking (`gemini.ts`, signal extraction); without this a voice
 * note, often the most candid save, could never stand behind a principle. */
/* A line quoted with `>` is someone else's (a pasted AI reply, a passage from
   a book; `unquoted` in save-reaction-material.ts does the same for the
   stance): it never counts as the person's words, here or in what is built on
   them (first-principle excerpts, direct-evidence quotes, principle examples). */
export function ownWords(i: string) {
  if (!OWN_WORDS_ALIASES.has(i)) throw new Error(`ownWords: unknown alias ${i}`);
  return sql.raw(`coalesce(nullif(btrim(regexp_replace(${i}.text, '(^|\\n)>[^\\n]*', '', 'g')), ''), (SELECT coalesce(a.transcript_correction, a.enrichment_text) FROM attachments a
    WHERE a.inspiration_id=${i}.id AND a.profile_id=${i}.profile_id AND a.type='audio' AND a.enrichment_status='ready'
    ORDER BY a.created_at, a.id LIMIT 1), '')`);
}

/* THE SAVE IS THE SIGNAL (Form S, 2026-12-11). A page saved with nothing
   said about it is still an act: they kept it. Maren's turn toward midwifery
   lived only in two such saves, so no principle could ever name it. The act
   stands in, and only where the save holds no words of theirs: the page's
   TITLE (never its body, which is someone else's argument), clipped, flat,
   and labelled so no reader takes it for their words. Its host stands in for
   a missing title. The title is written by a stranger's web page, so control
   characters, line breaks and quote marks come out before it is fenced in
   quotes. It is never their words: `ownWords` stays theirs alone, a page is
   never direct evidence, and never half of a first principle on its own
   (`assignFirstPrincipleOrigins`). */
export const SAVED_PAGE_PREFIX = 'Saved a page: ';
const SAVED_PAGE_TITLE_CHARACTERS = 120;
export function savedPage(i: string) {
  if (!OWN_WORDS_ALIASES.has(i)) throw new Error(`savedPage: unknown alias ${i}`);
  return sql.raw(`coalesce((SELECT nullif(btrim(regexp_replace(left(coalesce(nullif(btrim(a.title), ''), a.hostname, ''), ${SAVED_PAGE_TITLE_CHARACTERS * 2}),
      '[[:cntrl:][:space:]"\\u201c\\u201d\\u00ab\\u00bb\\u200b-\\u200f\\u202a-\\u202e\\u2066-\\u2069]+', ' ', 'g')), '') FROM attachments a
    WHERE a.inspiration_id=${i}.id AND a.profile_id=${i}.profile_id AND a.type='link'
    ORDER BY a.created_at, a.id LIMIT 1), '')`);
}

/** What a save keeps for a principle: their own words, else the page they kept. */
export function keptWords(i: string) {
  return sql`(CASE WHEN ${ownWords(i)} <> '' THEN ${ownWords(i)}
    WHEN ${savedPage(i)} <> '' THEN ${sql.raw(`'${SAVED_PAGE_PREFIX}"'`)} || left(${savedPage(i)}, ${sql.raw(String(SAVED_PAGE_TITLE_CHARACTERS))}) || '"'
    ELSE '' END)`;
}

/** The fixed ICU root collation works on both CI PG16 and deployed PG17.
 * Direct, current, human-initiated original material. Compare the entire
 * capture, independent of its URL, quote, attached text or excerpt length. Two
 * distinct fingerprints per signal suffice for deciding a two-signal match. */
export function firstPrincipleOrigins(profileId: string, signal: SQL) {
  return sql`SELECT DISTINCT ON (origin.fingerprint) origin.id, origin.fingerprint, origin.revision, origin.page
    FROM (
      SELECT i.id,i.created_at,r.personal_revision::text AS revision,encode(sha256(convert_to(${firstPrincipleWording(keptWords('i'))}, 'UTF8')), 'hex') AS fingerprint,
        ${ownWords('i')} = '' AS page
      FROM signal_evidence e JOIN inspirations i ON i.id=e.inspiration_id AND i.profile_id=e.owner_profile_id
      JOIN inspiration_revisions r ON r.inspiration_id=i.id AND r.profile_id=i.profile_id
      WHERE e.signal_id=${signal} AND e.profile_id=${profileId}::uuid AND e.owner_profile_id=e.profile_id
        AND i.source='app' AND i.created_at<=now() AND ${evidenceSupportCurrent('e','signals')}
    ) origin
    WHERE origin.fingerprint <> 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
    ORDER BY origin.fingerprint,origin.created_at,origin.id LIMIT 2`;
}

/** Same origin-assignability rule for eligibility and for the chosen pair. */
export function assignFirstPrincipleOrigins(signals: readonly FirstPrincipleSignal[]) {
  for (const [index, left] of signals.entries()) {
    if (!left.wording) continue;
    for (const right of signals.slice(index+1)) {
      if (!right.wording || left.id===right.id || left.wording===right.wording) continue;
      for (const a of left.origins) {
        /* Two kept pages are a reading list, not a direction: one of the pair
           must be in their own words. */
        const b=right.origins.find(origin=>origin.id!==a.id && origin.fingerprint!==a.fingerprint && !(a.page && origin.page));
        if (b) return [{signalId:left.id,origin:a},{signalId:right.id,origin:b}];
      }
    }
  }
  return null;
}

/** Use the same whole-save identities as eligibility. Give each selected
 * signal one turn before taking its second origin. Rejoin current links so
 * a shared save carries every selected signal it actually supports. */
export async function loadFirstPrincipleExcerpts(
  db: Pick<ReturnType<typeof getDb>, 'execute'>, profileId: string,
  signalIds: string[], firstById: ReadonlyMap<string, FirstPrincipleSignal>,
) {
  const shortlist = new Map<string, FirstPrincipleOrigin>();
  for (const offset of [0, 1]) {
    for (const id of signalIds) {
      const origin = firstById.get(id)?.origins[offset];
      if (origin && !shortlist.has(origin.fingerprint) && shortlist.size < FIRST_PRINCIPLE_EXCERPT_LIMITS.sources) {
        shortlist.set(origin.fingerprint, origin);
      }
    }
  }
  if (!shortlist.size) return [];
  const origins = [...shortlist.values()];
  const entries = origins.map(({id, revision}) => sql`(${id}::uuid, ${revision}::bigint)`);
  const selectedSignals = sql.join(signalIds.map(id => sql`${id}::uuid`), sql`, `);
  const limit = FIRST_PRINCIPLE_EXCERPT_LIMITS.sourceCharacters;
  const rows = await db.execute<{id:string;text:string;partial:boolean;signalIds:string[]}>(sql`
    WITH requested(id, revision) AS (VALUES ${sql.join(entries, sql`, `)})
    SELECT i.id, left(${keptWords('i')}, ${limit}) AS text, char_length(${keptWords('i')}) > ${limit} AS partial,
      ARRAY(SELECT DISTINCT e.signal_id FROM signal_evidence e
        JOIN signals ON signals.id=e.signal_id AND signals.profile_id=e.profile_id
        WHERE e.inspiration_id=i.id AND e.owner_profile_id=i.profile_id AND e.profile_id=i.profile_id
          AND e.signal_id IN (${selectedSignals}) AND ${evidenceSupportCurrent('e','signals')}
        ORDER BY e.signal_id) AS "signalIds"
    FROM requested JOIN inspirations i ON i.id=requested.id
    JOIN inspiration_revisions r ON r.inspiration_id=i.id AND r.profile_id=i.profile_id
    WHERE i.profile_id=${profileId}::uuid AND i.source='app' AND i.memory_excluded_at IS NULL
      AND i.created_at<=now() AND r.personal_revision=requested.revision`);
  const byId = new Map(rows.map(({id, ...excerpt}) => [id, excerpt]));
  return origins.flatMap(origin => {
    const excerpt = byId.get(origin.id);
    return excerpt?.signalIds.length ? [{ ...excerpt, origin }] : [];
  });
}

const directPolicyPrefix = 'first-principle-direct-v1:';

export function directFirstPrinciplePolicy(signalId: string, origin: FirstPrincipleOrigin) {
  return directPolicyPrefix + createHash('sha256').update(`${signalId}:${origin.id}:${origin.revision}`).digest('hex');
}

export function isDirectFirstPrinciplePolicy(policy: string | null) {
  return policy?.startsWith(directPolicyPrefix) === true;
}

export function isDirectFirstPrinciple() {
  return sql<boolean>`coalesce(starts_with(${principles.inputPolicy},${directPolicyPrefix}),false)`;
}

export function directFirstPrincipleSourceMatches(signal: SQL, inspiration: SQL, owner: SQL) {
  return sql`${principles.inputPolicy} = ${directPolicyPrefix} || encode(sha256(convert_to(
    ${signal}::text || ':' || ${inspiration}::text || ':' || (SELECT dr.personal_revision::text
      FROM inspiration_revisions dr WHERE dr.inspiration_id=${inspiration} AND dr.profile_id=${owner}),
    'UTF8')), 'hex')`;
}

export function directFirstPrincipleCitationCurrent(profileId: string) {
  return sql<boolean>`EXISTS (
    SELECT 1 FROM signal_evidence direct_e
    JOIN inspirations direct_i ON direct_i.id=direct_e.inspiration_id AND direct_i.profile_id=direct_e.owner_profile_id
    WHERE direct_e.signal_id=signals.id AND direct_e.profile_id=${profileId}::uuid
      AND direct_e.owner_profile_id=direct_e.profile_id AND direct_i.source='app' AND direct_i.created_at<=now()
      AND ${evidenceSupportCurrent('direct_e','signals')}
      AND ${directFirstPrincipleSourceMatches(sql`signals.id`,sql`direct_i.id`,sql`direct_i.profile_id`)})`;
}

/* `profileId` stays for the callers' shape; the flag is on the row itself. */
export function usesFirstPrincipleBar(_profileId: string) {
  return sql<boolean>`${principles.deedBar}`;
}

/** How many principles the deed rule may mint for one person. One
 * covered too little of a life to help a decision (Phase 2, 2026-12-09). */
export const DEED_PRINCIPLE_LIMIT = 5;

/** The deed path is open to a person with no principle history, or
 * whose history began on it, while fewer than the limit were minted and none
 * of those was deleted: a deletion is the person's no, and closes it. */
export function deedPrincipleOpen(profileId: SQL) {
  return sql<boolean>`NOT EXISTS (SELECT 1 FROM profile_principle_history h WHERE h.profile_id=${profileId}
    AND NOT (h.first_principle_id IS NOT NULL AND h.deed_mints < ${DEED_PRINCIPLE_LIMIT}
      AND h.deed_mints=(SELECT count(*) FROM principles pp WHERE pp.profile_id=h.profile_id AND pp.deed_bar)))`;
}

/** All citations are checked by personal-output. Here prove that at least two
 * different current statements can still be assigned different owned origins. */
export function firstPrincipleCitationsIndependent(profileId: string) {
  return sql<boolean>`EXISTS (
    WITH origins AS MATERIALIZED (
      SELECT signals.id AS signal_id,${firstPrincipleWording(sql`signals.statement`)} AS wording,
        origin.id AS source_id,origin.fingerprint,origin.page
      FROM principle_signals pc JOIN signals ON signals.id=pc.signal_id AND signals.profile_id=pc.profile_id
      CROSS JOIN LATERAL (${firstPrincipleOrigins(profileId,sql`signals.id`)}) origin
      WHERE pc.principle_id=${principles.id} AND pc.profile_id=${profileId}::uuid
    ) SELECT 1 FROM origins a JOIN origins b ON a.signal_id<b.signal_id
      AND a.wording<>b.wording AND a.source_id<>b.source_id AND a.fingerprint<>b.fingerprint AND NOT (a.page AND b.page)
    WHERE a.wording<>'' AND b.wording<>'' LIMIT 1)`;
}
