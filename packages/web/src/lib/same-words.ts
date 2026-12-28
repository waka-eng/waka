import type { CloseSave } from './api';

/**
 * ═══ THE SAME WORDS, ONCE (2026-12-28) ═══
 * Someone who wrote the same thing on two days saw it as two identical cards
 * under WAKA's sentence. Two cards that say one thing are one card: the
 * nearest stands, and it opens. A picture is never the same as another by
 * its words. Right after a save, when WAKA has no thought of its own, it
 * says the day the same words were written before.
 */
const plain = (words: string) => words.normalize('NFC').toLowerCase().replace(/[\s.,!?…~"'“”‘’。]+/gu, '');
export const sameWords = (a: string, b: string) => plain(a) !== '' && plain(a) === plain(b);

/** The rows with each thing said once, in their order. */
export function eachOnce<Row extends { words: string; photoId?: string | null }>(rows: readonly Row[]): Row[] {
  return rows.filter((row, at) => row.photoId || !rows.slice(0, at).some(before => !before.photoId && sameWords(before.words, row.words)));
}

/** The earlier inspiration is these very words, typed on another day. */
export function wroteBefore(own: string, save: CloseSave, now = Date.now()): boolean {
  return save.kind === 'note' && !save.photoId && sameWords(own, save.words) && new Date(save.savedAt).toDateString() !== new Date(now).toDateString();
}

/** What a chat reply used that can still be opened, each said once. Judged
    among those alone: a deleted one never hides one that is there. */
export function citedOnce<Row extends { id: string; kind: string; available?: boolean; preview?: string | null }>(rows: readonly Row[]): Row[] {
  const there = rows.filter(row => row.kind === 'inspiration' && row.available && Boolean(row.preview?.trim()));
  return there.filter((row, at) => there.findIndex(other => other.id === row.id || sameWords(other.preview!, row.preview!)) === at);
}
