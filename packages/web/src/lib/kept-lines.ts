import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchSaveReaction, type SaveReaction } from './api';
import { lookedEnough, momentSays, momentSettled, reactionLooks, savedMoment, type SavedMoment } from './kept-bubble';
import { sameWords } from './same-words';
import type { InspirationDetail } from './data';

/**
 * ═══ WHAT WAKA SAYS OF THE SAVES JUST MADE (2026-12-28) ═══════════════════
 * A short list, in the order it is said, kept out of `Home`: one place held one
 * save, so a save that arrived by itself threw out the line being read, for good.
 *
 *   put      the person's own act (they saved again), or what landed while
 *            they were away (`late`): what was said before it is over. Its dot
 *            is the one after their top of mind, which is always the first and
 *            always what home opens on (founder, 2026-12-29)
 *   join     it came by itself: one more line behind, taking nothing's place
 *   clear    they left home another way, or began to write
 *   changed  a save was edited, left out or deleted. A line about a deleted one
 *            goes; every other is read again and stays only if the server still
 *            says the same
 *   passDay  a later day: what was SEEN on an earlier one is over. What was
 *            never on a screen they were looking at is not
 *
 * A line dropped without having been seen is not lost: it is not marked as said,
 * so the server offers it again (`fetchUnsaidReaction`).
 */
export type KeptSave = { owner: string; id: string; text: string; /** The person's own words; `text` may be a label such as Photo. */ own: string;
  attachments: InspirationDetail['attachments']; /** Its "Saved" says that what waited is saved. */ came?: true };
export type KeptLine = KeptSave & { /** Which saying of it this is: the same save may be said twice. */ beat: number;
  moment: SavedMoment | null; done: boolean; /** It landed while they were away: the next dot, never what home opens on, and nothing is looked for. */ late?: true;
  /** It came by itself, or too late: behind the lines that were there. */ after?: true; /** The day it was first in front of them. */ seenOn?: string };
export type KeptKey = `kept:${string}`;
export const keptKey = (line: { id: string }): KeptKey => `kept:${line.id}`;

const hasMedia = (line: KeptLine) => line.attachments.some(item => item.type === 'image' || item.type === 'link' || item.type === 'audio');
const stands = (line: KeptLine) => line.done && line.moment !== null;
/** Being looked at, or waiting its turn to be. */
const waits = (line: KeptLine) => !line.done && !line.late && Boolean(line.own.trim() || hasMedia(line));
/** A request that fails this many times in a row ends the looking; fewer are a bad moment on a train. */
const MISSES = 3;

export function useKeptLines(state: { owner: string | null; profileId: string | null; /** Whether anything may be asked now. */ online: boolean; /** Whether "Saved" is still up over the newest. */ saying: () => boolean }) {
  const [all, setAll] = useState<KeptLine[]>([]);
  const now = useRef(all);
  const beats = useRef(0);
  /** Whose run of saves with nothing like them has been told so. Said of each one,
      "nothing like this yet" stopped being news and became a refrain (2026-12-29):
      once read, the next ones are only "Saved", until something else is said. */
  const toldFirst = useRef<string | null>(null);
  const saying = useRef(state.saying); saying.current = state.saying;
  const profile = useRef(state.profileId); profile.current = state.profileId;
  const change = useCallback((next: (lines: KeptLine[]) => KeptLine[]) => { const to = next(now.current); if (to !== now.current) { now.current = to; setAll(to); } }, []);
  const fresh = (line: KeptSave & Partial<KeptLine>): KeptLine => ({ moment: null, done: false, ...line, beat: beats.current += 1 });

  const put = useCallback((line: KeptSave & Partial<KeptLine>) => change(() => [fresh(line)]), [change]);
  const join = useCallback((line: KeptSave) => change(lines => [...lines.filter(row => row.id !== line.id && (stands(row) || waits(row))), fresh({ ...line, after: true })]), [change]);
  const clear = useCallback(() => change(lines => lines.length ? [] : lines), [change]);
  /** Whether a line is being read or awaited: nothing that comes by itself is said over it. */
  const holds = useCallback(() => now.current.some(row => stands(row) || waits(row)), []);
  const seen = useCallback((id: string, day: string) => {
    const line = now.current.find(row => row.id === id);
    if (line?.moment) toldFirst.current = line.moment.kind === 'first' ? line.owner : null;
    change(lines => lines.some(row => row.id === id && !row.seenOn) ? lines.map(row => row.id === id ? { ...row, seenOn: row.seenOn ?? day } : row) : lines);
  }, [change]);
  const passDay = useCallback((day: string) => { change(lines => lines.filter(row => waits(row) || stands(row) && (!row.seenOn || row.seenOn >= day))); return now.current.length > 0; }, [change]);

  const ask = (id: string) => fetchSaveReaction(id, profile.current ? { profile: profile.current } : {});
  const changed = useCallback((id: string, gone = false) => {
    if (gone) change(lines => lines.filter(row => row.id !== id && !(row.moment?.kind === 'link' && row.moment.save.id === id)));
    for (const line of now.current.filter(stands)) {
      const drop = () => change(lines => lines.filter(row => row.beat !== line.beat));
      void ask(line.id).then(answer => {
        const moment = savedMoment(answer);
        if (!momentSettled(answer) || !moment || momentSays(moment) !== momentSays(line.moment!)) drop();
      }).catch((error: { status?: number }) => { if (error?.status === 404) drop(); /* not known: it stays as it was */ });
    }
  }, [change]);

  const lines = useMemo(() => all.filter(row => row.owner === state.owner), [all, state.owner]);
  /** One at a time, in order. */
  const looking = state.online ? lines.find(waits) ?? null : null;
  const beat = looking?.beat ?? null;
  useEffect(() => {
    const line = now.current.find(row => row.beat === beat);
    if (!line) return undefined;
    let live = true;
    const media = hasMedia(line);
    void (async () => {
      let answer: SaveReaction | null = null, waited = 0, misses = 0;
      const show = (over: boolean) => {
        if (!live) return;
        const done = over || Boolean(answer && momentSettled(answer));
        const found = savedMoment(answer, over, media, waited), moment = found?.kind === 'first' && toldFirst.current === line.owner ? null : found;
        change(rows => rows.map(row => row.beat !== beat ? row : { ...row, moment, done, ...(done && !saying.current() ? { after: true as const } : {}) }));
      };
      for (const wait of [...reactionLooks(media), null]) {
        try { answer = await ask(line.id); misses = 0; } catch { misses += 1; }
        if (!live || wait === null || misses === MISSES || answer && (momentSettled(answer) || lookedEnough(answer, waited))) break;
        show(false);
        await new Promise(resolve => window.setTimeout(resolve, wait));
        if (!live) return;
        waited += wait;
      }
      show(true);
    })();
    return () => { live = false; };
  }, [beat, change]);

  /** What stands, each thing said once. */
  const standing = useMemo(() => lines.filter(stands).filter((row, at, rows) => rows.findIndex(other => other === row || sameWords(momentSays(other.moment!), momentSays(row.moment!))) === at), [lines]);
  return { lines, standing, looking, /** The one "Saved" is about. */ newest: lines.find(row => !row.after) ?? null, put, join, clear, holds, seen, passDay, changed };
}
