/**
 * ═══ LIVED OR REACHED FOR (docs/craft/ambition-context-explorations.md,
 * hypothesis A; research: docs/craft/ambition-as-data-research.md, rank 5,
 * "tighten held") ═══
 *
 * A save is cheap, so most saves are admiration: someone else's work, a
 * quote, a picture. A few record a cost the person paid ("Turned down the
 * platform-team offer", "Quit piano because practice felt like
 * performance"), and a few say what they mean to do. The save reaction call
 * already reads each save, so it also names the save's STANCE:
 *
 *   did      the person's own words record a choice, act or cost of theirs
 *   means    the person's own words say what they intend, plan or wish to do
 *   admires  anything else: someone else's thing, kept because it caught them
 *
 * A principle is then read by what its evidence is made of. Resting on what
 * the person did, it is LIVED: an agent may act as them on it. Resting on
 * what they admire, it is REACHED FOR: who they are becoming, the most
 * specific thing WAKA can say about an ambition, and the wrong thing for an
 * agent to impersonate them with. The gap between the two is the ambition,
 * as data.
 *
 * SHADOW: the stance is stored and each standing principle's reading logged
 * beside its assessment; nothing renders it until the founder's verdicts say
 * the readings are right.
 */

export const SAVE_STANCES = ['did', 'means', 'admires'] as const;
export type SaveStance = typeof SAVE_STANCES[number];

/** Words of the person's own that a did or a means must rest on: their
    text and answers with links taken out. A link, a picture or a pasted
    line with no words of theirs is admiration by construction. */
export function ownWordCount(voice: string): number {
  return voice.replace(/\bhttps?:\/\/\S+/gi, ' ').replace(/\bwww\.\S+/gi, ' ')
    .split(/\s+/).filter(word => /[\p{L}\p{N}]/u.test(word)).length;
}

/** The model's stance, held to what code can check: anything but the three
    words is no stance, and a did or a means needs three of their own words
    (a Korean clause such as "피아노 그만뒀다" is two, so Hangul counts by
    syllable blocks: three blocks of their own). */
export function gateStance(stance: unknown, voice: string): SaveStance | null {
  if (typeof stance !== 'string' || !(SAVE_STANCES as readonly string[]).includes(stance)) return null;
  if (stance === 'admires') return 'admires';
  const hangul = (voice.replace(/\bhttps?:\/\/\S+/gi, ' ').match(/[가-힣]/g) ?? []).length;
  return ownWordCount(voice) >= 3 || hangul >= 3 ? stance as SaveStance : 'admires';
}

/** Lived needs this many saves the person did, and at least this share of
    the stanced evidence; reached-for is a principle with none it did. */
export const LIVED = { minDid: 1, minShare: 0.34 } as const;

export type AmbitionReading = 'lived' | 'reaching' | 'unread';

export interface StanceCounts { did: number; means: number; admires: number }

/**
 * What a principle's evidence says of it. Unread when fewer than two of its
 * saves carry a stance (older saves were reacted to before stances were
 * named), so a principle is never called reached-for for want of reading.
 */
export function readAmbition(counts: StanceCounts): AmbitionReading {
  const total = counts.did + counts.means + counts.admires;
  if (total < 2) return 'unread';
  return counts.did >= LIVED.minDid && counts.did / total >= LIVED.minShare ? 'lived' : 'reaching';
}

export function countStances(stances: ReadonlyArray<string | null | undefined>): StanceCounts {
  const counts: StanceCounts = { did: 0, means: 0, admires: 0 };
  for (const stance of stances) if (stance === 'did' || stance === 'means' || stance === 'admires') counts[stance] += 1;
  return counts;
}
