/**
 * ═══ THE SAVES A TOP-OF-MIND ENTRY RESTS ON (founder, 2026-12-26) ═════════
 *
 * "this current top of mind feels so complex and not wow". The sentence was
 * carrying everything in words, so it read like the summary of a post. The
 * ruling: one short sentence, and under it the two or three of the person's
 * OWN saves it rests on, shown as saves. They see their saves collide and
 * judge with their own eyes.
 *
 * STORED FIRST (2026-12-26, later the same day). A lead is now written FROM
 * a pair of saves code chose before the writer was called
 * (`lib/lead-collision.ts`), and that pair is stored with the entry
 * (`top_of_mind_entries.ground_save_ids`). When an entry carries stored
 * ids, the saves shown are exactly those, in the stored order, so the proof
 * under the line is what the line was written from. A stored id is only an
 * id: it is served only while that save still stands as evidence under a
 * signal the entry cites, read through the same profile-scoped evidence
 * read as everything else here. So another profile's id stored by mistake
 * is never served, and a deleted, hidden or withdrawn save drops out. With
 * fewer than two left, the entry falls back to the serve-time choice below.
 *
 * Entries with nothing stored (every entry written before the column, and
 * every entry no pair was chosen for) are chosen here, in code, each time
 * the reading is served. No model call: the grounds are whatever evidence
 * stands NOW under the signals the entry cites, so a deleted or hidden save
 * leaves the moment it goes. The evidence is read through
 * `loadProfileSignalEvidence`, the same profile-scoped read a signal's own
 * page uses.
 *
 * The rules, in the order they apply:
 *   - only evidence that currently stands (never a deleted or hidden save);
 *   - a save from EACH cited signal before a second from any one of them:
 *     two saves behind different signals are the collision;
 *   - within a signal, a save with the person's own quoted words first,
 *     then the one farthest in time from the saves already chosen (a
 *     collision across months says more than one inside a week), then the
 *     newest;
 *   - never two saves made within the same half hour (one sitting told
 *     twice is one moment, as `WEEK_RETURN_GAP_MS` says of the week card);
 *   - at most three; fewer than two is none, and the sentence stands alone.
 */
import { and, eq, inArray, isNull } from "drizzle-orm";
import { inspirations } from "../db/index.js";
import { notTender } from './tender.js';
import type { AttachmentSummaryEntry } from "./inspiration-serialization.js";
import { loadAttachmentSummaries } from "./inspiration-serialization.js";
import { loadProfileSignalEvidence, type SignalEvidenceItem } from "./signal-evidence-read.js";
import type { getDb } from "./db.js";
import { litGroup, type LitSource, type LitSpan } from "./shared-words.js";

export const GROUND_SAVES_MAX = 3;
/** One save is not a collision. */
export const GROUND_SAVES_MIN = 2;
/* Lives in a leaf module: `lead-collision.ts` reads it without importing
   this file. (This file used to reach the signals route, and that import
   cycle left the route unmounted in tests; it imports no route now.) */
export { GROUND_SAVES_SITTING_MS } from './signal-derivation-thresholds.js';
import { besideAddress, onlyAddress } from './quoted-save.js';
import { GROUND_SAVES_SITTING_MS } from './signal-derivation-thresholds.js';

export interface GroundSave {
  inspirationId: string;
  /** A bounded excerpt of the save's own text; empty for a wordless save. */
  preview: string;
  /** The person's own words the signal quoted from this save, when it did. */
  quote: string | null;
  /** Pictures and links, as a saves-list row carries them. */
  attachments: AttachmentSummaryEntry[];
  savedAt: string;
  /** WHAT IS LIT IN THIS SAVE (`shared-words.ts`, lead 2026-12-27): spans of
      `preview`, as JavaScript string indices. The person's own quoted words
      when they stand verbatim in the preview (`litFrom` 'quote'), and the
      content words this save shares with another save under the same entry
      ('overlap' when there is no quote). Absent when neither is there: the
      save is shown, and nothing in it is lit. */
  lit?: LitSpan[];
  litFrom?: LitSource;
}

type Candidate = Pick<SignalEvidenceItem, "inspirationId" | "preview" | "quote" | "createdAt">;

/** The person's own words only: a line lifted from a link's page or read
    off a picture is not something they said. */
function ownQuote(item: SignalEvidenceItem): string | null {
  /* An address is nobody's words (`quoted-save.ts`). */
  return item.quoteSource === "own" && item.quote && !onlyAddress(item.quote) ? besideAddress(item.quote) : null;
}

/**
 * Pure choice: `bySignal` holds each cited signal's standing evidence, and
 * `citedSignalIds` gives the order the entry cites them in. The result is in
 * the order chosen, which depends only on its inputs.
 */
export function chooseGroundSaves(citedSignalIds: readonly string[], bySignal: ReadonlyMap<string, readonly Candidate[]>, min = GROUND_SAVES_MIN): Candidate[] {
  const queues = [...new Set(citedSignalIds)].map((id) => [...(bySignal.get(id) ?? [])]);
  const chosen: Candidate[] = [];
  const at = (candidate: Candidate) => Date.parse(candidate.createdAt);
  /** How far in time a save stands from the nearest one already chosen. */
  const apart = (candidate: Candidate) => chosen.length ? Math.min(...chosen.map((held) => Math.abs(at(held) - at(candidate)))) : 0;
  const fits = (candidate: Candidate) => chosen.every((held) => held.inspirationId !== candidate.inspirationId) && (!chosen.length || apart(candidate) >= GROUND_SAVES_SITTING_MS);
  let took = true;
  while (took && chosen.length < GROUND_SAVES_MAX) {
    took = false;
    for (const queue of queues) {
      if (chosen.length >= GROUND_SAVES_MAX) break;
      /* quoted first; then the one farthest in time from what is already
         chosen (months apart is the stronger collision); then the newest */
      const next = queue.filter(fits).sort((a, b) => Number(Boolean(b.quote)) - Number(Boolean(a.quote))
        || apart(b) - apart(a) || at(b) - at(a) || a.inspirationId.localeCompare(b.inspirationId))[0];
      if (!next) continue;
      queue.splice(queue.indexOf(next), 1);
      chosen.push(next);
      took = true;
    }
  }
  return chosen.length >= min ? chosen : [];
}

/**
 * The stored pair, as far as it still stands: each stored id once, in the
 * stored order, only when it is standing evidence under a cited signal.
 * Fewer than `GROUND_SAVES_MIN` left is none, and the caller falls back.
 */
export function standingStoredSaves(storedIds: readonly string[], citedSignalIds: readonly string[],
  bySignal: ReadonlyMap<string, readonly Candidate[]>, min = GROUND_SAVES_MIN): Candidate[] {
  const standing = new Map<string, Candidate>();
  for (const id of new Set(citedSignalIds)) for (const item of bySignal.get(id) ?? []) {
    // The person's own quoted words win when two cited signals hold the save.
    if (!standing.has(item.inspirationId) || (item.quote && !standing.get(item.inspirationId)!.quote)) standing.set(item.inspirationId, item);
  }
  const kept = [...new Set(storedIds)].flatMap(id => standing.has(id) ? [standing.get(id)!] : []).slice(0, GROUND_SAVES_MAX);
  return kept.length >= min ? kept : [];
}

/** Ground saves for each entry, keyed by entry id. One evidence read and one
    attachment read for the whole reading. */
export async function loadGroundSaves(
  db: Pick<ReturnType<typeof getDb>, "select">,
  profileId: string,
  entries: ReadonlyArray<{ id: string; signalIds: readonly string[];
    /** The pair the entry was written from, when one was stored. */
    storedSaveIds?: readonly string[] | null;
    /** One is enough for a pattern said by itself: it is not a collision. */
    min?: number;
    /** The stored ones as far as they stand, be it one or none, and never another in their place. */
    only?: boolean }>,
): Promise<Map<string, GroundSave[]>> {
  const result = new Map<string, GroundSave[]>();
  const signalIds = [...new Set(entries.flatMap((entry) => entry.signalIds))];
  if (signalIds.length === 0) return result;
  const evidence = await loadProfileSignalEvidence(db, { profileId, signalIds });
  const standing = new Map([...evidence].map(([id, items]) => [id, items.filter((item) => item.current)
    .map((item) => ({ inspirationId: item.inspirationId, preview: item.preview, quote: ownQuote(item), createdAt: item.createdAt }))]));
  const chosenByEntry = entries.map((entry) => {
    const stored = entry.storedSaveIds?.length ? standingStoredSaves(entry.storedSaveIds, entry.signalIds, standing, entry.only ? 1 : undefined) : [];
    return { id: entry.id, chosen: stored.length || entry.only ? stored : chooseGroundSaves(entry.signalIds, standing, entry.min) };
  });
  const attachments = await loadAttachmentSummaries(db, profileId,
    [...new Set(chosenByEntry.flatMap((entry) => entry.chosen.map((save) => save.inspirationId)))]);
  for (const entry of chosenByEntry) {
    /* From the previews and quotes this profile-scoped read already holds:
       no further read, no model. */
    const lit = litGroup(entry.chosen.map((save) => ({ displayed: save.preview, quote: save.quote })));
    result.set(entry.id, entry.chosen.map((save, at) => ({
      inspirationId: save.inspirationId,
      preview: save.preview,
      quote: save.quote,
      attachments: attachments.get(save.inspirationId) ?? [],
      savedAt: save.createdAt,
      ...(lit[at]!.from ? { lit: lit[at]!.lit, litFrom: lit[at]!.from! } : {}),
    })));
  }
  return result;
}

/**
 * WHAT THE SAVES UNDER A THOUGHT SHARE, in the one line kept with it (`top_of_mind_entries.common`), by entry.
 * It speaks of all of them, so it is said only while every save it was written from is shown under the line and may
 * be spoken of: one deleted, changed, put away or tender, and there is none. For the person's own reads only.
 */
export async function sharedLines(db: Pick<ReturnType<typeof getDb>, "select">, profileId: string,
  rows: ReadonlyArray<{ id: string; common: string | null; groundSaveIds: unknown }>, shown: (id: string) => readonly GroundSave[]): Promise<Map<string, string>> {
  const whole = rows.flatMap((row) => {
    const from = [...new Set(Array.isArray(row.groundSaveIds) ? row.groundSaveIds.filter((id): id is string => typeof id === "string") : [])];
    const under = new Set(shown(row.id).map((save) => save.inspirationId));
    return row.common?.trim() && from.length > 1 && from.length === under.size && from.every((id) => under.has(id)) ? [{ id: row.id, common: row.common.trim(), from }] : [];
  });
  if (!whole.length) return new Map();
  const may = new Set((await db.select({ id: inspirations.id }).from(inspirations).where(and(eq(inspirations.profileId, profileId),
    inArray(inspirations.id, [...new Set(whole.flatMap((row) => row.from))]), isNull(inspirations.memoryExcludedAt), notTender()))).map((row) => row.id));
  return new Map(whole.filter((row) => row.from.every((id) => may.has(id))).map((row) => [row.id, row.common]));
}
