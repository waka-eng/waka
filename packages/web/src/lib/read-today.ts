/**
 * ═══ WHAT THEY READ TODAY STANDS WHEN HOME IS OPENED AGAIN (2026-12-31) ═══
 * WAKA's thought about a save is said once, and the server offers it no second
 * time. Somebody who saved their first inspiration, read the thought and opened
 * WAKA again before a guess was written met only "Is this you?": the thought was
 * at no dot. So with no reading and no guess, the newest of today's saves that
 * WAKA has something to say of is asked for once more, and that is the first
 * thing said. It is asked of the server, so it is there on another device too.
 */
import { fetchSaveReaction } from './api';
import type { Inspiration } from './data';
import { savedMoment, type SavedMoment } from './kept-bubble';
import { openingDay } from './opening-day';

/** So many of today's newest are asked about. */
const LOOKS = 3;
export interface ReadToday { id: string; text: string; moment: SavedMoment }

export const savedToday = (rows: readonly Inspiration[] | null, day: string): readonly Inspiration[] =>
  (rows ?? []).filter(row => row.source === 'app' && openingDay(row.capturedMs) === day).sort((a, b) => b.capturedMs - a.capturedMs).slice(0, LOOKS);

export async function readToday(rows: readonly Inspiration[], profile: string, waitMs: number): Promise<ReadToday | null> {
  const look = async () => {
    for (const row of rows) {
      const answer = await fetchSaveReaction(row.id, { profile });
      const moment = answer.phase === 'ready' ? savedMoment(answer) : null;
      if (moment?.kind === 'thought' || moment?.kind === 'link' && moment.why) return { id: row.id, text: row.preview, moment };
    }
    return null;
  };
  let timer = 0;
  try { return await Promise.race([look(), new Promise<null>(done => { timer = window.setTimeout(() => done(null), waitMs); })]); }
  catch { return null; } finally { window.clearTimeout(timer); }
}
