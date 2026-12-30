import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useVisitRef, type HomeVisit } from './home-visit';
import { reactToLine, reportReactionDay } from './api/top-of-mind';
import type { Entry } from './data';
import type { Answered } from './line-does';
import { LINE_MET_MS, whenInFront } from './line-met';
import { placeFor, type LineReaction, type LineReactionKind } from './line-reactions';
import { daysStood } from './lines-read';
import { openingDay } from './opening-day';

/**
 * WHAT THEY FELT AT A LINE, AS THIS PAGE KNOWS IT (founder, 2026-12-29: "so reacting is
 * so easy"). The press is shown at once and sent behind it. Pressed again before the
 * answer is back, only the last press is sent. One that did not go is taken off again and
 * said (`onLost`), so nothing is shown that is not kept.
 *
 * The line does not move under the press. What it changes about the line's place is seen
 * the next time home is come back to (`held-lead`).
 */
interface Here { reaction: LineReaction | null; /** When it was settled; null while it is on its way. */ at: number | null }
/** A reading asked for this long before a press can still land after it. */
const LANDING_MS = 5_000;
const NONE: ReadonlyMap<string, Here> = new Map();

export interface FeltHere {
  /** What they feel at these words now; `was`: what the server said of them. */
  of: (body: string, was?: LineReaction | null) => LineReaction | null;
  give: (line: { id: string; body: string; reaction?: LineReaction | null }, kind: LineReactionKind | null, to?: Answered) => void;
  /** Whatever stands at a no now, by its words. */
  noes: readonly string[];
  /** Once the last press at these words has arrived, or was lost. */
  landed: (body: string) => Promise<unknown>;
  /** The reading with what was pressed here. */
  entries: (rows: Entry[] | null) => Entry[] | null;
}

export function useFeltHere(scope: string | null, notes: Entry[] | null, onLost: (body: string, stands: LineReaction | null) => void, told?: ReadonlyArray<{ text: string; reaction: LineReaction }>, visit?: HomeVisit): FeltHere {
  const stood = useVisitRef<{ scope: string | null; by: ReadonlyMap<string, Here> }>(visit, 'felt', () => ({ scope: null, by: NONE }));
  const [held, setHeld] = useState(stood.current); stood.current = held;
  const by = held.scope === scope ? held.by : NONE;
  const sending = useRef(new Map<string, { turn: object; sure: LineReaction | null; last: Promise<unknown> }>());
  const lost = useRef(onLost); lost.current = onLost;
  const put = useCallback((body: string, here: Here) => setHeld(was => ({ scope, by: new Map(was.scope === scope ? was.by : NONE).set(body, here) })), [scope]);
  const server = useMemo(() => new Map([...(told ?? []).map(one => [one.text, one.reaction] as const), ...(notes ?? []).flatMap(row => [[row.body, row.reaction ?? null] as const, ...[...(row.also ?? []), ...(row.states ? [row.states] : [])].flatMap(one => one.principleId && !one.reaction ? [] : [[one.text, one.reaction ?? null] as const])])]), [notes, told]);
  /* The server's own word again, once a reading asked for after the press has landed. */
  useEffect(() => setHeld(was => {
    const still = [...was.by].filter(([body, here]) => here.at === null || Date.now() - here.at < LANDING_MS || !server.has(body));
    return still.length === was.by.size ? was : { ...was, by: new Map(still) };
  }), [server]);
  const of = useCallback((body: string, was?: LineReaction | null) => by.has(body) ? by.get(body)!.reaction : server.has(body) ? server.get(body)! : was ?? null, [by, server]);
  const give = useCallback<FeltHere['give']>((line, kind, to) => {
    if (!scope) return;
    const { id, body } = line, key = `${scope}:${body}`, before = sending.current.get(key), turn = {};
    const days = kind === 'moved' ? daysStood(scope, body) : [];
    const mine = () => sending.current.get(key)?.turn === turn;
    const last = (before?.last ?? Promise.resolve()).then(async () => {
      if (!mine()) return;
      try {
        const kept = await reactToLine(id, body, kind, days, to);
        if (!mine()) { const next = sending.current.get(key); if (next) next.sure = kept; return; }
        sending.current.delete(key); put(body, { reaction: kept, at: Date.now() });
      } catch {
        if (!mine()) return;
        const stands = sending.current.get(key)!.sure;
        sending.current.delete(key); put(body, { reaction: stands, at: Date.now() }); lost.current(body, stands);
      }
    });
    sending.current.set(key, { turn, sure: before ? before.sure : of(body, line.reaction), last });
    put(body, { reaction: kind && { kind, at: new Date(Date.now()).toISOString(), days: [...days], ...(to ? { to } : {}) }, at: null });
  }, [scope, of, put]);
  const entries = useCallback((rows: Entry[] | null) => rows && by.size ? rows.map(row => {
    const here = <One extends { text: string }>(one: One) => by.has(one.text) ? { ...one, reaction: by.get(one.text)!.reaction ?? undefined } : one;
    const also = row.also?.some(one => by.has(one.text)) ? row.also.map(here) : row.also, states = row.states && here(row.states);
    return by.has(row.body) || also !== row.also || states !== row.states ? { ...row, also, states, reaction: of(row.body, row.reaction) } : row;
  }) : rows, [by, of]);
  const noes = useMemo(() => [...new Set([...server.keys(), ...by.keys()])].filter(body => of(body)?.kind === 'no'), [server, by, of]);
  const landed = useCallback((body: string) => sending.current.get(`${scope}:${body}`)?.last ?? Promise.resolve(), [scope]);
  return useMemo(() => ({ of, give, entries, noes, landed }), [of, give, entries, noes, landed]);
}

/** A line a reaction keeps, or brought back, was in front of them today: said once, so every device counts the same days. */
export function useReactionDay(id: string | null, reaction: LineReaction | null): void {
  const day = openingDay(), place = placeFor(reaction, day);
  /* 🔥 is for its own day, and nothing is counted. */
  const wants = id !== null && reaction?.kind !== 'try' && (place === 'stays' || place === 'back') && !reaction!.days.includes(day);
  const told = useRef('');
  useEffect(() => {
    if (!wants || told.current === `${id}:${day}`) return undefined;
    return whenInFront(LINE_MET_MS, () => { told.current = `${id}:${day}`; void reportReactionDay(id!, day).catch(() => { told.current = ''; }); });
  }, [wants, id, day]);
}
