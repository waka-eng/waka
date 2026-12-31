import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { fetchSaveReaction, type SaveReaction } from './api';
import { REACTION_WAIT_MS, lookedEnough, momentSays, momentSettled, reactionLooks, readFor, saidAtOnce, savedMoment, type SavedMoment } from './kept-bubble';
import { helpIn, orHeard, type Help } from './help-heard';
import { useVisitRef, type HomeVisit } from './home-visit';
import { isHard } from './hard-words';
import { sameWords } from './same-words';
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
  attachments: InspirationDetail['attachments']; /** Its "Saved" says that what waited is saved. */ came?: true; /** So much of the time it is looked for was gone before home was opened. */ waited?: number; /** What it holds is not here yet: it is looked for all the same. */ unheld?: true };
export type KeptLine = KeptSave & { /** Which saying of it this is: the same save may be said twice. */ beat: number;
  moment: SavedMoment | null; done: boolean; /** It landed while they were away: the next dot, never what home opens on, and nothing is looked for. */ late?: true; /** The server asks for quiet over it: "Saved", and none of their words back. */ quiet?: true;
  /** It came by itself, or too late: behind the lines that were there. */ after?: true; /** The day it was first in front of them. */ seenOn?: string; /** No longer said by the server: it goes when they press on. */ over?: true; /** Not answered yet when they saved again: it is still looked for, behind the newer one. */ owed?: true; /** When it was saved, by this device's clock. */ savedAt?: number; /** When it was first looked for: home left and come back to goes on from there. */ from?: number; /** It stood when they saved again: it goes once that save has a line. */ before?: true;
  /** Heard in its words on this device, before the server answers (`help-heard`): the way to somebody stands from the first, and no answer takes it away before they press on. */ heard?: Help };
export type KeptKey = `kept:${string}`;
export const keptKey = (line: { id: string }): KeptKey => `kept:${line.id}`;

const readFirst = (item: { type: string }) => item.type === 'image' || item.type === 'link' || item.type === 'audio';
const hasMedia = (line: KeptLine) => line.attachments.some(readFirst);
const sameSaying = (one: SavedMoment | null, other: SavedMoment | null) => one?.kind === other?.kind && (one?.kind !== 'looking' || one.at === (other as typeof one).at);
const stands = (line: KeptLine) => line.done && line.moment !== null;
/** Being looked at, or waiting its turn to be. */
const waits = (line: KeptLine) => !line.done && !line.late && Boolean(line.own.trim() || hasMedia(line) || line.unheld);
/** A request that fails this many times in a row ends the looking; fewer are a bad moment on a train. */
export const MISSES = 3;

export function useKeptLines(state: { visit?: HomeVisit; owner: string | null; profileId: string | null; /** Whether anything may be asked now. */ online: boolean; /** Whether "Saved" is still up over the newest. */ saying: () => boolean;
  /** The still days (`lib/still-days`): what they save is answered with "Saved", and nothing is looked for in front of them or kept to say later. */ silent?: boolean; /** Home is their own, not an agent's of theirs. */ theirs?: boolean }) {
  const now = useVisitRef<KeptLine[]>(state.visit, 'kept', () => []), beats = useVisitRef(state.visit, 'kept beats', () => 0);
  const [all, setAll] = useState(now.current);
  const saying = useRef(state.saying); saying.current = state.saying;
  const silent = useRef(state.silent); silent.current = state.silent;
  const theirs = useRef(state.theirs); theirs.current = state.theirs;
  /** Where somebody answers is never held back. */
  const told = (moment: SavedMoment | null) => silent.current && moment?.kind !== 'help' ? null : moment;
  const profile = useRef(state.profileId); profile.current = state.profileId;
  const change = useCallback((next: (lines: KeptLine[]) => KeptLine[]) => { const to = next(now.current); if (to !== now.current) { now.current = to; setAll(to); } }, []);
  const fresh = (line: KeptSave & Partial<KeptLine>): KeptLine => { const heard = line.done || !theirs.current ? null : helpIn(line.own);
    return { moment: line.done ? null : heard ? { kind: 'help', now: heard === 'now' } : told(savedMoment(null, false, line.attachments.some(readFirst))), done: false, savedAt: Date.now() - (line.waited ?? 0), ...line, ...(heard ? { heard, quiet: true as const } : {}), beat: beats.current += 1 }; };

  const met = useVisitRef(state.visit, 'kept met', () => new Set<string>());
  const put = useCallback((line: KeptSave & Partial<KeptLine>) => { met.current.add(line.id); change(lines => {
    const last = lines.filter(row => stands(row) && row.id !== line.id && row.owner === line.owner && !row.late).at(-1), now = fresh(line);
    /* One they saved just before, not answered yet: what it is has still to be heard. */
    const owed = lines.filter(row => waits(row) && (!row.after || row.owed) && row.id !== line.id && row.owner === line.owner).map(row => ({ ...row, after: true as const, owed: true as const }));
    return [now, ...(last && !stands(now) ? [{ ...last, after: true as const, before: true as const }] : []), ...owed];
  }); }, [change, met]);
  const join = useCallback((line: KeptSave & Pick<KeptLine, 'owed'>) => { met.current.add(line.id); change(lines => [...lines.filter(row => row.id !== line.id && (stands(row) || waits(row))), fresh({ ...line, after: true })]); }, [change, met]);
  /** Said here already, or being looked for. */
  const knows = useCallback((id: string) => met.current.has(id), [met]);
  /** Whether a line is being read or awaited: nothing that comes by itself is said over it. */
  const holds = useCallback(() => now.current.some(row => stands(row) || waits(row)), []);
  const seen = useCallback((id: string, day: string) => {
    change(lines => lines.some(row => row.id === id && !row.seenOn) ? lines.map(row => row.id === id ? { ...row, seenOn: row.seenOn ?? day } : row) : lines);
  }, [change]);
  const passDay = useCallback((day: string) => { change(lines => lines.filter(row => waits(row) || stands(row) && (!row.seenOn || row.seenOn >= day))); return now.current.length > 0; }, [change]);

  const ask = (id: string) => fetchSaveReaction(id, profile.current ? { profile: profile.current } : {});
  const pressedOn = useCallback((stays: string | null) => change(lines => lines.some(row => row.over && row.id !== stays) ? lines.filter(row => !row.over || row.id === stays) : lines), [change]);
  const again = useCallback((id: string, gone: boolean, later: boolean) => {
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
  /** The newest saving of their own just now that has no answer yet. One saved before it holds home for as long as one save
      may, counted from its own saving, unless its words hurt: four that were never answered held it for four minutes. */
  const unanswered = state.online ? Math.max(0, ...lines.filter(row => waits(row) && (!row.after || row.owed && (isHard(row.own) || Date.now() - (row.savedAt ?? 0) < REACTION_WAIT_MS))).map(row => row.beat)) : 0;
  /** The last of theirs that is still being looked for, whatever stands. */
  const last = lines.filter(waits).reduce<KeptLine | null>((newer, row) => newer && newer.beat > row.beat ? newer : row, null), unread = last?.id ?? null, unreadAt = last?.savedAt ?? null;
  const beat = looking?.beat ?? null;
  useEffect(() => {
    const line = now.current.find(row => row.beat === beat);
    if (!line) return undefined;
    let live = true;
    line.from ??= Date.now() - (line.waited ?? 0);
    const media = hasMedia(line), gone = Math.max(0, Date.now() - line.from);
    void (async () => {
      let answer: SaveReaction | null = null, waited = gone, misses = 0, stands = line.moment, since = { waited, at: Date.now() };
      /* What this device heard stands beside whatever the server says: more of it, or the emergency number first, never less. */
      const said = (over: boolean): SavedMoment | null => { const moment = told(savedMoment(answer, over, media, waited)); if (!line.heard) return moment;
        return { kind: 'help', now: orHeard(line.heard, moment?.kind === 'help' ? moment.now ? 'now' : 'any' : null) === 'now' }; };
      const show = async (over: boolean) => {
        const next = said(over);
        if (!sameSaying(stands, next)) {
          /* only what is on the screen is read: a line behind another waits for nobody */
          const left = saying.current() && !saidAtOnce(next, answer) ? readFor(stands) - Math.max(waited - since.waited, Date.now() - since.at) : 0;
          if (left > 0) { await new Promise(resolve => window.setTimeout(resolve, left)); waited += left; }
          stands = next; since = { waited, at: Date.now() };
        }
        if (!live) return;
        const done = over || Boolean(answer && momentSettled(answer));
        const moment = said(over), no = done && line.heard && answer && momentSettled(answer) && !(answer.phase === 'none' && answer.help);
        change(rows => (moment && done && rows.some(row => row.beat === beat && !row.after) ? rows.filter(row => !row.before) : rows).map(row => row.beat !== beat ? row : { ...row, moment, done, ...(answer?.phase === 'none' && answer.still ? { quiet: true as const } : {}), ...(no ? { over: true as const } : {}), ...(done && !saying.current() ? { after: true as const } : {}) }));
      };
      for (const wait of [...reactionLooks(media), null]) {
        try { answer = await ask(line.id); misses = 0; } catch { misses += 1; }
        if (!live || wait === null || waited >= REACTION_WAIT_MS || misses === MISSES || answer && (momentSettled(answer) || lookedEnough(answer, waited))) break;
        await show(false);
        if (!live) return;
        await new Promise(resolve => window.setTimeout(resolve, wait));
        if (!live) return;
        waited += wait;
      }
      await show(true);
    })();
    return () => { live = false; };
  }, [beat, change]);

  /** What stands, each thing said once. */
  const standing = useMemo(() => lines.filter(stands).filter((row, at, rows) => rows.findIndex(other => other === row || sameWords(momentSays(other.moment!), momentSays(row.moment!))) === at), [lines]);
  return { lines, standing, looking, unread, unreadAt, unanswered, /** The one "Saved" is about. */ newest: lines.find(row => !row.after) ?? null, put, join, knows, holds, seen, passDay, changed, look, pressedOn };
}
