/**
 * ═══ THE NEXT DAY, WITH NOTHING WRITTEN YET (2026-12-29) ═══════════════════
 *
 * Somebody who came back met a question about their photos. The line they left
 * is here and is theirs, so home says it, under the day it is from. Once for a
 * person, not once a day (they asked for their words thought about, not read
 * back; it is remembered on this device), never over anything WAKA has to say
 * (a thought that landed overnight opens home, and this waits for another day), and never after a day with pain in it: not the line, and not the
 * cheerful one beside it either.
 *
 * WHAT PAIN IS, THE SERVER SAYS (2026-12-30). The lists here know words, and home opened on
 * "어제" over a line of loss that used none of them. So a line comes back only with every one of
 * that day judged by a reader as nothing to leave alone (`mayRecall`); not judged, not reached
 * or more than is read here, home opens as it would without it.
 *
 * The list holds only a short preview, which names a photo "Photo" and a link
 * by its title, so what is said is read whole, first.
 */
import { useEffect, useMemo, useRef, useState } from 'react';

import { fetchInspiration } from './api';
import type { Inspiration } from './data';
import { isHard } from './hard-words';
import { isALine, ownWords } from './own-words';
import { readProfileText, writeProfileText, type ProfileStorageScope } from './profile-storage';

const SAID = 'line:said';
/** So many of a day are read. One with more has nothing said of it. */
const READ = 8;
/** Home says its next line rather than wait longer than this for this one. */
const WAIT_MS = 3_000;

const day = (ms: number) => new Date(ms).toDateString();
/** Everything of theirs from the last day they saved, newest first; none when that is today. */
export function fromTheDayBefore(rows: readonly Inspiration[], now: number): Inspiration[] {
  const theirs = rows.filter(row => row.source === 'app').sort((a, b) => b.capturedMs - a.capturedMs), [newest] = theirs;
  return !newest || newest.capturedMs >= new Date(now).setHours(0, 0, 0, 0) ? [] : theirs.filter(row => day(row.capturedMs) === day(newest.capturedMs));
}
/** The line of that day worth saying, or none. */
export function lineOf(texts: ReadonlyArray<{ id: string; text: string; capturedMs: number; mayRecall: boolean }>): { id: string; words: string; at: number } | null {
  if (texts.some(row => !row.mayRecall || isHard(row.text))) return null;
  for (const row of texts) { const words = ownWords(row.text); if (isALine(words)) return { id: row.id, words, at: row.capturedMs }; }
  return null;
}

export interface LineFromBefore { id: string; words: string; at: number }
export function useLineFromBefore({ scope, rows, today, ask, thought }: { /** Whether a thought landed while they were away: not known yet, or it did, or none. */ thought: 'asked' | 'landed' | 'none'; scope: ProfileStorageScope | null; rows: readonly Inspiration[] | null; /** The day home stands on. */ today: string; ask: boolean }) {
  const owner = scope ? `${scope.accountId}:${scope.profileId}:${today}` : '';
  const [found, setFound] = useState<{ owner: string; of: string; line: LineFromBefore | null; preview: string } | null>(null);
  const [passed, setPassed] = useState('');
  const before = useMemo(() => rows ? fromTheDayBefore(rows, Date.now()) : [], [rows, today]);
  const newest = before[0]?.id ?? '';
  /* Read once a visit: said now, it stays until they go on. */
  const said = useRef({ owner: '', id: '' });
  if (said.current.owner !== owner) said.current = { owner, id: readProfileText(scope, SAID) };
  const due = ask && owner !== '' && newest !== '' && said.current.id === '' && passed !== newest;
  const known = found?.owner === owner && found.of === newest;
  const [late, setLate] = useState('');
  useEffect(() => {
    if (!due || known || !scope) return undefined;
    let live = true;
    const end = (line: LineFromBefore | null) => { if (live) setFound({ owner, of: newest, line, preview: before.find(row => row.id === line?.id)?.preview ?? '' }); };
    if (before.length > READ || before.some(row => isHard(row.preview))) { end(null); return undefined; }
    void Promise.all(before.map(row => fetchInspiration(row.id, { profile: scope.profileId }).then(one => ({ id: row.id, text: one.text, capturedMs: row.capturedMs, mayRecall: one.mayRecall === true }))))
      .then(texts => end(lineOf(texts)), () => end(null));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, known, owner, newest]);
  /* Neither read holds home's first line longer than this. */
  const wait = `${owner}:${newest}`, over = late === wait;
  useEffect(() => {
    if (!due || known && thought !== 'asked') return undefined;
    const timer = window.setTimeout(() => { setLate(wait); setFound(was => was?.owner === owner && was.of === newest ? was : { owner, of: newest, line: null, preview: '' }); }, WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [due, known, thought, wait]);
  const line = due && known && thought !== 'landed' && (thought === 'none' || over) && found.line && rows?.find(row => row.id === found.line!.id)?.preview === found.preview ? found.line : null;
  return { line, /** It is being read: home's first line waits for it. */ held: due && !over && (!known || thought === 'asked'), /** They have not been home on a later day, and it has not been said. */ first: due,
    wasSaid: () => writeProfileText(scope, SAID, '1'), pass: () => setPassed(newest) };
}
