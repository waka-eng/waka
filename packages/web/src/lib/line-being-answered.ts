/**
 * THE LINE LEFT WORDS ANSWER, READ AGAIN (2026-12-28). What was half typed
 * under "Not quite" about an inspiration is kept on the device without the
 * sentence it answers (`typed-answers`), so that sentence is read here, once,
 * when home opens on the words. Plain reads: nothing is written or made.
 * Null when it is gone, or was put right since: the words answer nothing then.
 */
import { fetchSaveDrawing, fetchSaveReaction } from './api';

export async function lineBeingAnswered({ of, id }: { of: 'save' | 'drawn' | 'pair'; id: string }, profile?: string): Promise<string | null> {
  if (of === 'drawn') { const look = await fetchSaveDrawing(id); return look.phase === 'ready' ? look.drawing.sentence : null; }
  const read = await fetchSaveReaction(id, { profile });
  if (read.phase !== 'ready' || read.old) return null;
  return (of === 'pair' ? null : read.thought) ?? read.link?.why ?? null;
}
