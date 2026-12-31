import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchSaveReaction, type SaveReaction } from './api';
import { lookedEnough, momentSays, momentSettled, reactionLooks, readFor, saidAtOnce, savedMoment, type SavedMoment } from './kept-bubble';
import { useVisitRef, type HomeVisit } from './home-visit';
import { sameWords } from './same-words';
import { AGAIN_MS, useSlowLooks } from './slow-looks';
import type { InspirationDetail } from './data';

/**
 * ═══ WHAT WAKA SAYS OF THE SAVES JUST MADE (2026-12-28) ═══════════════════
 * A short list, in the order it is said, kept out of `Home`: one place held one
 * save, so a save that arrived by itself threw out the line being read, for good.
 *
 *   put      the person's own act (they saved again), or what landed while
 *            they were away (`late`): what was said before it is over once this one
 *            has a line. One that comes to nothing leaves the last of them where it
 *            was, a press away and never by itself (2026-12-30). Its dot
 *            is the one after their top of mind, which is always the first and
 *            always what home opens on (founder, 2026-12-29)
 *   join     it came by itself: one more line behind, taking nothing's place
 *   arrive   its line was written after the looking gave up (`lib/slow-looks`): one more
 *            dot behind. "Saved", or the earlier save on screen for it, stays until they press on
 *   changed  a save was edited, left out or deleted. A line about a deleted one
 *            goes; every other is read again and stays only if the server still
 *            says the same
 *   look     home was come back to: one the server no longer says goes when they press
 *            on (`pressedOn`), never from under them (founder, 2026-12-30)
 *   passDay  a later day: what was SEEN on an earlier one is over. What was
 *            never on a screen they were looking at is not
 *
 * A line dropped without having been seen is not lost: it is not marked as said,
 * so the server offers it again (`fetchUnsaidReaction`).
 */
export type KeptSave = { owner: string; id: string; text: string; /** The person's own words; `text` may be a label such as Photo. */ own: string;
  attachments: InspirationDetail['attachments']; /** Its "Saved" says that what waited is saved. */ came?: true };
export type KeptLine = KeptSave & { /** Which saying of it this is: the same save may be said twice. */ beat: number;
  moment: SavedMoment | null; done: boolean; /** It landed while they were away: the next dot, never what home opens on, and nothing is looked for. */ late?: true; /** The server asks for quiet over it: "Saved", and none of their words back. */ quiet?: true;
  /** It came by itself, or too late: behind the lines that were there. */ after?: true; /** The day it was first in front of them. */ seenOn?: string; /** No longer said by the server: it goes when they press on. */ over?: true; /** It stood when they saved again: it goes once that save has a line. */ before?: true;
  /** Its line came late, and "Saved" of it may still be up: that stays as it is until they press on. */ under?: true; /** What came late for the line they are reading: said here once they have pressed on from it. */ next?: SavedMoment };
export type KeptKey = `kept:${string}`;
export const keptKey = (line: { id: string }): KeptKey => `kept:${line.id}`;

const readFirst = (item: { type: string }) => item.type === 'image' || item.type === 'link' || item.type === 'audio';
const hasMedia = (line: KeptLine) => line.attachments.some(readFirst);
const sameSaying = (one: SavedMoment | null, other: SavedMoment | null) => one?.kind === other?.kind && (one?.kind !== 'looking' || one.at === (other as typeof one).at);
const stands = (line: KeptLine) => line.done && line.moment !== null;
/** Being looked at, or waiting its turn to be. */
const waits = (line: KeptLine) => !line.done && !line.late && Boolean(line.own.trim() || hasMedia(line));
/** A request that fails this many times in a row ends the looking; fewer are a bad moment on a train. */
export const MISSES = 3;

/** That long, or until they come back to the page: a phone in a pocket stops its clock. Only a glance away is not that:
    each used up one of the looks, and it gave up in seconds. */
const untilLooked = (ms: number) => new Promise<void>(resolve => {
  const done = () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', back); resolve(); };
  let left = Date.now();
  const back = () => { if (document.visibilityState === 'hidden') left = Date.now(); else if (Date.now() - left > AGAIN_MS) done(); }, timer = window.setTimeout(done, ms);
  document.addEventListener('visibilitychange', back);
});

export function useKeptLines(state: { visit?: HomeVisit; owner: string | null; profileId: string | null; /** Whether anything may be asked now. */ online: boolean; /** Whether "Saved" is still up over the newest. */ saying: () => boolean;
  /** The still days (`lib/still-days`): what they save is answered with "Saved", and nothing is looked for in front of them or kept to say later. */ silent?: boolean;
  /** A quiet home, for whatever reason: nothing is looked for late. */ quiet?: boolean; /** Which of these is on the screen. */ reads?: () => string | null }) {
  const now = useVisitRef<KeptLine[]>(state.visit, 'kept', () => []), beats = useVisitRef(state.visit, 'kept beats', () => 0);
  const [all, setAll] = useState(now.current);
  const saying = useRef(state.saying); saying.current = state.saying;
  const silent = useRef(state.silent); silent.current = state.silent;
  /** Where somebody answers is never held back. */
  const told = (moment: SavedMoment | null) => silent.current && moment?.kind !== 'help' ? null : moment;
  const profile = useRef(state.profileId); profile.current = state.profileId;
  const change = useCallback((next: (lines: KeptLine[]) => KeptLine[]) => { const to = next(now.current); if (to !== now.current) { now.current = to; setAll(to); } }, []);
  const fresh = (line: KeptSave & Partial<KeptLine>): KeptLine => ({ moment: line.done ? null : told(savedMoment(null, false, line.attachments.some(readFirst))), done: false, ...line, beat: beats.current += 1 });

  const reads = useRef(state.reads); reads.current = state.reads;
  const arrive = useCallback((save: KeptSave, answer: SaveReaction) => {
    /* Danger heard since says no thought, however late this comes. Its own way to somebody is put under WAKA by `lib/still-days`. */
    const moment = told(savedMoment(answer));
    if (!moment || moment.kind === 'looking' || moment.kind === 'help') return;
    change(lines => {
      const row = lines.find(one => one.id === save.id);
      if (!row) return [...lines, fresh({ ...save, moment, done: true, after: true })];
      if (row.moment && momentSays(row.moment) === momentSays(moment)) return lines;
      return lines.map(one => one !== row ? one : !row.moment ? { ...row, moment, done: true, after: true as const, ...(row.after ? {} : { under: true as const }) }
        : reads.current?.() === row.id ? { ...row, next: moment } : { ...row, moment, seenOn: undefined });
    });
  }, [change]);
  const slow = useSlowLooks({ visit: state.visit, owner: state.owner, profileId: state.profileId, online: state.online, quiet: state.quiet === true,
    busy: id => now.current.some(row => row.id === id && waits(row)), arrive });
  const owes = (line: KeptSave & Partial<KeptLine>) => { if (line.done) slow.over(line.id); else if (line.own.trim() || line.attachments.some(readFirst)) slow.saved(line); };
  const put = useCallback((line: KeptSave & Partial<KeptLine>) => { owes(line); change(lines => {
    const last = lines.filter(row => stands(row) && row.id !== line.id && row.owner === line.owner && !row.late).at(-1), now = fresh(line);
    return last && !stands(now) ? [now, { ...last, after: true, before: true }] : [now];
  }); }, [change]);
  const join = useCallback((line: KeptSave) => { owes(line); change(lines => [...lines.filter(row => row.id !== line.id && (stands(row) || waits(row))), fresh({ ...line, after: true })]); }, [change]);
  /** Whether a line is being read or awaited: nothing that comes by itself is said over it. */
  const holds = useCallback(() => now.current.some(row => stands(row) || waits(row)), []);
  const seen = useCallback((id: string, day: string) => {
    change(lines => lines.some(row => row.id === id && !row.seenOn) ? lines.map(row => row.id === id ? { ...row, seenOn: row.seenOn ?? day } : row) : lines);
  }, [change]);
  const passDay = useCallback((day: string) => { change(lines => lines.filter(row => waits(row) || stands(row) && (!row.seenOn || row.seenOn >= day))); return now.current.length > 0; }, [change]);

  const ask = (id: string) => fetchSaveReaction(id, profile.current ? { profile: profile.current } : {});
  const pressedOn = useCallback((stays: string | null) => change(lines => lines.some(row => row.under || (row.over || row.next) && row.id !== stays)
    ? lines.filter(row => !row.over || row.id === stays).map(row => row.id !== stays && row.next ? { ...row, moment: row.next, next: undefined, seenOn: undefined, under: undefined } : row.under ? { ...row, under: undefined } : row) : lines), [change]);
  const again = useCallback((id: string, gone: boolean, later: boolean) => {
    if (gone) slow.over(id);
    if (gone) change(lines => lines.filter(row => row.id !== id && !(row.moment?.kind === 'link' && row.moment.save.id === id)));
    for (const line of now.current.filter(stands)) {
      const drop = () => change(lines => later ? lines.map(row => row.beat === line.beat ? { ...row, over: true as const } : row) : lines.filter(row => row.beat !== line.beat));
      void ask(line.id).then(answer => {
        const moment = savedMoment(answer);
        if (!momentSettled(answer) || !moment || momentSays(moment) !== momentSays(line.moment!)) drop();
      }).catch((error: { status?: number }) => { if (error?.status === 404) drop(); /* not known: it stays as it was */ });
    }
  }, [change]);
  const changed = useCallback((id: string, gone = false) => again(id, gone, false), [again]), look = useCallback(() => again('', false, true), [again]);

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
      let answer: SaveReaction | null = null, waited = 0, misses = 0, stands = line.moment, since = { waited, at: Date.now() };
      const show = async (over: boolean) => {
        const next = told(savedMoment(answer, over, media, waited));
        if (!sameSaying(stands, next)) {
          /* only what is on the screen is read: a line behind another waits for nobody */
          const left = saying.current() && !saidAtOnce(next, answer) ? readFor(stands) - Math.max(waited - since.waited, Date.now() - since.at) : 0;
          if (left > 0) { await new Promise(resolve => window.setTimeout(resolve, left)); waited += left; }
          stands = next; since = { waited, at: Date.now() };
        }
        if (!live) return;
        const done = over || Boolean(answer && momentSettled(answer));
        const moment = told(savedMoment(answer, over, media, waited));
        change(rows => (moment && done && rows.some(row => row.beat === beat && !row.after) ? rows.filter(row => !row.before) : rows).map(row => row.beat !== beat ? row : { ...row, moment, done, ...(answer?.phase === 'none' && answer.still ? { quiet: true as const } : {}), ...(done && !saying.current() ? { after: true as const } : {}) }));
      };
      for (const wait of [...reactionLooks(media), null]) {
        try { answer = await ask(line.id); misses = 0; slow.heard(line.id, answer); } catch { misses += 1; }
        if (!live || wait === null || misses === MISSES || answer && (momentSettled(answer) || lookedEnough(answer, waited))) break;
        await show(false);
        if (!live) return;
        await untilLooked(wait);
        if (!live) return;
        waited += wait;
      }
      await show(true);
    })();
    return () => { live = false; };
  }, [beat, change]);

  /** The one "Saved" is about, as it was said: what came late for it is a dot of its own. */
  const newest = useMemo(() => { const first = lines.find(row => !row.after), under = first ? undefined : lines.find(row => row.under); return first ?? (under ? { ...under, moment: null, after: undefined } : null); }, [lines]);
  /** What stands, each thing said once. */
  const standing = useMemo(() => lines.filter(stands).filter((row, at, rows) => rows.findIndex(other => other === row || sameWords(momentSays(other.moment!), momentSays(row.moment!))) === at), [lines]);
  return { lines, standing, looking, newest, put, join, holds, seen, passDay, changed, look, pressedOn };
}
