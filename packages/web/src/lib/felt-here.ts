import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';

import { useVisitRef, type HomeVisit } from './home-visit';
import { ApiError } from './api/http';
import { reactToLine, reportReactionDay } from './api/top-of-mind';
import type { Entry } from './data';
import type { Answered } from './line-does';
import { LINE_MET_MS, whenInFront } from './line-met';
import { placeFor, type LineReaction, type LineReactionKind } from './line-reactions';
import { keepUnsent, letOldGo, unsentFelt } from './felt-unsent';
import { daysStood } from './lines-read';
import { openingDay } from './opening-day';
import { orStalled } from './or-stalled';
import type { ProfileStorageScope } from './profile-storage';

/**
 * WHAT THEY FELT AT A LINE, AS THIS PAGE KNOWS IT (founder, 2026-12-29: "so reacting is
 * so easy"). The press is shown at once and sent behind it. Pressed again before the
 * answer is back, only the last press is sent. One that did not go is sent again by itself
 * (`AGAIN_MS`, and with no network once there is one); one that still did not is taken off
 * and said wherever they are by then (`onLost`), so nothing is shown that is not kept
 * (2026-12-30: pressed on from, it was gone and nobody was told). Closed before it went, it
 * is on this device (`felt-unsent`) and goes when home is opened next.
 *
 * The caller may move to the next line after the latest press is acknowledged; a failed
 * or superseded press never moves the reading.
 */
interface Here { /** What was pressed, while it is on its way. */ sent?: { id: string; kind: LineReactionKind | null; to?: Answered; /** What stands if it never goes. */ sure: LineReaction | null; /** When it was pressed, and over what still on its way. */ pressed: number; over?: LineReactionKind | null }; reaction: LineReaction | null; /** When it was settled; null while it is on its way. */ at: number | null }
/** A reading asked for this long before a press can still land after it. */
export const LANDING_MS = 5_000;
const NONE: ReadonlyMap<string, Here> = new Map();
/** One that did not go is sent again after this long, and after this long once more. */
export const AGAIN_MS = [2_000, 8_000] as const;
/** The server heard it and will not have it: the same again is the same answer. Not while it is writing that very line. */
const refused = (error: unknown) => error instanceof ApiError && error.code !== 'line_busy' && error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429;
/** The session had just ended: it is asked again for the same person, once they are signed in. */
const signedOut = (error: unknown) => error instanceof ApiError && error.status === 401;
/** The page of home that sends now: one opened since sends what was still on its way, and the old one stops. */
let sender: object | null = null;

export interface FeltHere {
  /** What they feel at these words now; `was`: what the server said of them. */
  of: (body: string, was?: LineReaction | null) => LineReaction | null;
  give: (line: { id: string; body: string; reaction?: LineReaction | null }, kind: LineReactionKind | null, to?: Answered) => Promise<boolean> | undefined;
  /** Whatever stands at a no now, by its words. */
  noes: readonly string[];
  /** Once the last press at these words has arrived, or was lost. */
  landed: (body: string) => Promise<unknown>;
  /** The reading with what was pressed here. */
  entries: (rows: Entry[] | null) => Entry[] | null;
}

export function useFeltHere(scope: string | null, notes: Entry[] | null, onLost: (body: string, stands: LineReaction | null, again: () => void) => void, told?: ReadonlyArray<{ text: string; reaction: LineReaction }>, visit?: HomeVisit, device: ProfileStorageScope | null = null): FeltHere {
  // Distinguish accounts even if the profile-shaped id happens to match.
  const owner = scope && (!device || device.profileId === scope) ? JSON.stringify([device?.accountId ?? null, scope]) : null;
  const ownerNow = useRef({ key: owner, epoch: 0 });
  if (ownerNow.current.key !== owner) ownerNow.current = { key: owner, epoch: ownerNow.current.epoch + 1 };
  const epoch = ownerNow.current.epoch;
  const sendKey = (body: string) => JSON.stringify([owner, epoch, body]);
  const stood = useVisitRef<{ scope: string | null; by: ReadonlyMap<string, Here> }>(visit, 'felt', () => ({ scope: null, by: NONE }));
  const [held, setHeld] = useState(stood.current); stood.current = held;
  // Never bring an optimistic mark into a different owner, including A → B → A.
  if (held.scope !== owner) setHeld({ scope: owner, by: NONE });
  const by = held.scope === owner ? held.by : NONE;
  const sending = useRef(new Map<string, { turn: object; sure: LineReaction | null; last: Promise<unknown>; /** What was handed to the network last, here or by the press before. */ out?: LineReactionKind | null; /** Ends the wait before it is sent again. */ wake?: () => void }>());
  const self = useRef({});
  const lost = useRef(onLost); lost.current = onLost;
  const mineHere = useRef(device); mineHere.current = device?.profileId === scope ? device : null;
  const put = useCallback((body: string, here: Here) => setHeld(was => ({ scope: owner, by: new Map(was.scope === owner ? was.by : NONE).set(body, here) })), [owner]);
  const server = useMemo(() => new Map([...(told ?? []).map(one => [one.text, one.reaction] as const), ...(notes ?? []).flatMap(row => [[row.body, row.reaction ?? null] as const, ...[...(row.also ?? []), ...(row.states ? [row.states] : [])].flatMap(one => one.principleId && !one.reaction ? [] : [[one.text, one.reaction ?? null] as const])])]), [notes, told]);
  /* The server's own word again, once a reading asked for after the press has landed. */
  useEffect(() => setHeld(was => {
    const still = [...was.by].filter(([body, here]) => here.at === null || Date.now() - here.at < LANDING_MS || !server.has(body));
    return still.length === was.by.size ? was : { ...was, by: new Map(still) };
  }), [server]);
  const of = useCallback((body: string, was?: LineReaction | null) => by.has(body) ? by.get(body)!.reaction : server.has(body) ? server.get(body)! : was ?? null, [by, server]);
  /** `pressed`: before this page of home was open, at this time, over `over`. */
  const opened = useRef<string | null>(null), read = notes !== null;
  const send = useCallback((line: Parameters<FeltHere['give']>[0], kind: LineReactionKind | null, to?: Answered, pressed?: number, over?: LineReactionKind | null) => {
    if (!scope || !owner || ownerNow.current.key !== owner) return;
    const ownerTurn = ownerNow.current;
    const here = mineHere.current;
    const { id, body } = line, key = sendKey(body), before = sending.current.get(key), turn = {}, from = self.current;
    const days = kind === 'moved' ? daysStood(scope, body) : [];
    const mine = () => sending.current.get(key)?.turn === turn;
    const owns = () => sender === from && ownerNow.current === ownerTurn;
    const dropOld = () => { if (mine()) sending.current.delete(key); };
    const wait = (ms: number) => new Promise<void>(done => {
      const over = () => { window.clearTimeout(timer); window.removeEventListener('online', over); done(); };
      const timer = window.setTimeout(() => { if (navigator.onLine !== false) over(); }, ms);
      if (navigator.onLine === false) window.addEventListener('online', over);
      const now = sending.current.get(key); if (now?.turn === turn) now.wake = over; else over();
    });
    const at = pressed ?? Date.now(), under = before ? before.out : over;
    const go = async () => {
      for (let tried = 0; ; tried += 1) {
        if (!mine() || !owns()) throw new Error('superseded');
        const out = sending.current.get(key); if (out?.turn === turn) out.out = kind;
        /* One from before, or sent again after a wait, says how long ago it was pressed: what they answered since stands. */
        try { return await orStalled(pressed === undefined && !tried ? reactToLine(id, body, kind, days, to) : reactToLine(id, body, kind, days, to, { ago: Date.now() - at, over: under })); } catch (error) {
          if (tried >= AGAIN_MS.length || refused(error) || !mine()) throw error;
          await wait(AGAIN_MS[tried]!);
          if (!mine() || !owns()) throw error;
        }
      }
    };
    const last = (before?.last ?? Promise.resolve()).then(async () => {
      if (!owns()) { dropOld(); return false; }
      if (!mine()) return false;
      try {
        const kept = await go();
        if (!owns()) { dropOld(); return false; }
        if (!mine()) { const next = sending.current.get(key); if (next) next.sure = kept; return false; }
        sending.current.delete(key); keepUnsent(here, body, at); put(body, { reaction: kept, at: Date.now() });
        return kind === null ? kept === null : kept?.kind === kind;
      } catch (error) {
        if (!owns()) { dropOld(); return false; }
        if (!mine()) return false;
        /* It stays on this device and stands as it was pressed; the next reading they are given takes it (`opened`). */
        if (here && signedOut(error)) { sending.current.delete(key); opened.current = null; return false; }
        const stands = sending.current.get(key)!.sure;
        sending.current.delete(key); keepUnsent(here, body, at); put(body, { reaction: stands, at: Date.now() });
        /* The line was refused or deleted since: there is nothing to tell them about it. */
        if (pressed === undefined || !refused(error)) lost.current(body, stands, () => { if (owns()) again.current(line, kind, to); });
        return false;
      }
    });
    before?.wake?.();
    const left = stood.current.scope === owner ? stood.current.by.get(body)?.sent : undefined, sure = before ? before.sure : left ? left.sure : of(body, line.reaction);
    sending.current.set(key, { turn, sure, last, out: under });
    keepUnsent(here, body, { id, kind, at, ...(to ? { to } : {}), ...(sure ? { stood: true } : {}), ...(under !== undefined ? { over: under } : {}) });
    put(body, { reaction: kind && { kind, at: new Date(at).toISOString(), days: [...days], ...(to ? { to } : {}) }, at: null, sent: { id, kind, sure, pressed: at, over: under, ...(to ? { to } : {}) } });
    return last;
  }, [scope, owner, epoch, of, put, stood]);
  const again = useRef(send); again.current = send;
  const give = useCallback<FeltHere['give']>((line, kind, to) => send(line, kind, to), [send]);
  /* Home was left while one was on its way: it is sent from here. */
  useLayoutEffect(() => {
    const home = self.current;
    sender = home;
    return () => { if (sender === home) sender = null; };
  }, []);
  useEffect(() => {
    for (const [body, here] of stood.current.scope === owner ? stood.current.by : NONE) if (here.sent && !sending.current.has(sendKey(body))) again.current({ id: here.sent.id, body }, here.sent.kind, here.sent.to, here.sent.pressed, here.sent.over);
  }, [owner, epoch, stood]);
  /* WAKA was closed while one was on its way: it goes once, now that what the server knows is here to
     say whether they have answered since, on another device, or taken it back there. */
  useEffect(() => {
    const visitKey = JSON.stringify([owner, epoch]);
    if (!read || !owner || opened.current === visitKey || !mineHere.current) return;
    opened.current = visitKey; letOldGo();
    for (const { id, body, kind, to, at, stood: some, over } of unsentFelt(mineHere.current)) {
      if (sending.current.has(sendKey(body))) continue;
      const now = server.get(body);
      if (server.has(body) && (now ? Date.parse(now.at) > at && now.kind !== over : some && over !== null)) keepUnsent(mineHere.current, body, at);
      else again.current({ id, body, reaction: now }, kind, to, at, over);
    }
  }, [read, owner, epoch, server]);
  const entries = useCallback((rows: Entry[] | null) => rows && by.size ? rows.map(row => {
    const here = <One extends { text: string }>(one: One) => by.has(one.text) ? { ...one, reaction: by.get(one.text)!.reaction ?? undefined } : one;
    const also = row.also?.some(one => by.has(one.text)) ? row.also.map(here) : row.also, states = row.states && here(row.states);
    return by.has(row.body) || also !== row.also || states !== row.states ? { ...row, also, states, reaction: of(row.body, row.reaction) } : row;
  }) : rows, [by, of]);
  const noes = useMemo(() => [...new Set([...server.keys(), ...by.keys()])].filter(body => of(body)?.kind === 'no'), [server, by, of]);
  const landed = useCallback((body: string) => sending.current.get(sendKey(body))?.last ?? Promise.resolve(), [owner, epoch]);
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
