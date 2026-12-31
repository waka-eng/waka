/**
 * AN ANSWER BELONGS TO WHOEVER ASKED FOR IT (2026-12-31).
 *
 * The database does not say which question it is answering. The driver
 * (`postgres` 3.4.9) goes by order: the oldest question still waiting gets the
 * next answer. A function has one connection, so when that order slips, one
 * person can be given what another asked for. Measured, it slips or stands
 * still for good in these ways:
 *
 *  - a kept statement went stale, and the driver asks it again by itself behind
 *    the questions that left after it (and a yes, asked again, as a no);
 *  - a connection closed half way, and the driver opens it again with what was
 *    left half read, half written and half asked;
 *  - a question that could not be written (a value left undefined) still takes
 *    a place in the line;
 *  - a transaction whose connection closed goes on, on the next connection,
 *    outside any transaction;
 *  - no answer ever comes, and nothing ends the wait.
 *
 * SO ONE LINE IS ONE CONNECTION, ONCE. Each connection gets a driver of its
 * own. When anything goes wrong with the connection itself, everything waiting
 * on it fails, plainly, and the line is gone: the next question opens another.
 * A failure is better than somebody else's answer, and better than a hang.
 *
 * WHAT IS ASKED AGAIN, on another line, is only what is surely safe, and no
 * more often than there are lines, and once:
 *  - what never ran: a question that had not left when its line closed, one the
 *    database refused because its statement was stale, or a transaction that
 *    had got no further than BEGIN;
 *  - what changes nothing, whose line closed before it was answered: a
 *    `select` made by drizzle's own builder, as it was; a SELECT we wrote
 *    ourselves in a transaction that may only read, so that it is the database
 *    that says whether it changes nothing.
 * Never a write that had left, never anything inside a transaction, and never
 * after a long silence: that person has waited long enough.
 *
 * A LINE THAT STOOD QUIET SHOWS FIRST THAT IT LIVES. A function sleeps, the
 * database goes away meanwhile, and the function wakes with ten questions. If
 * the first answer after such a quiet is late, they are asked elsewhere, as
 * long as all of them may be. Nothing extra is asked of the database for it.
 */
import type net from 'node:net';
import type { Sql } from 'postgres';

/** How long a question may stay unanswered while nothing else is heard either.
 * Longer than any limit our own statements set themselves, shorter than a page waits. */
export const SILENT_MS = 25_000;
/** For the queue and the night, which have fourteen minutes and nobody waiting at a page. */
export const JOB_SILENT_MS = 120_000;
/** After this much quiet the first answer is owed within `FIRST_MS`: longer than
 * a database that is waking takes as a rule, and if it takes longer, what is
 * asked again has the whole of `SILENT_MS`. */
export const QUIET_MS = 30_000, FIRST_MS = 3_000;
/** The driver retires a connection after 30 to 60 minutes, and by a timer that can go off under a question. Ours is looked at between questions. */
const LINE_AGE_MS = 45 * 60_000;

type Handler = (query: Question) => unknown;
/** The driver's own Query, as far as this file reads it. */
interface Question extends Promise<unknown> {
  args: unknown[]; strings: string[]; tagged: boolean; options: Record<string, unknown>; isRaw?: unknown;
  forEachFn?: unknown; cursorFn?: unknown; onlyDescribe?: unknown; streaming?: unknown;
  /** Set once the question is on a connection. */ state: object | null; cancelled: unknown; executed: boolean;
  handler: Handler; canceller: ((query: Question) => unknown) | null;
  resolve: (value: unknown) => void; reject: (reason: unknown) => void;
}
interface Connection { terminate(): void }
interface Client {
  (...args: unknown[]): unknown;
  options: { parsers: Record<string, unknown>; serializers: Record<string, unknown>; shared: { typeArrayMap: object }; debug?: unknown };
  unsafe(text: string, args?: unknown[], options?: object): Question;
  begin(...args: unknown[]): Promise<unknown>;
  savepoint(...args: unknown[]): Promise<unknown>;
  reserve(): Promise<Client & { release(): void }>;
  end(options?: { timeout?: number }): Promise<void>;
}
type Socketed = { socket?: (options: never) => net.Socket };
interface Waiting {
  since: number; again?: (onlyReading?: boolean) => void;
  /** The database would not run it. */ refused?: boolean;
  /** It is BEGIN: what comes after it has not started. */ opening?: boolean;
}

const isQuestion = (value: unknown): value is Question =>
  value instanceof Promise && typeof (value as Question).handler === 'function' && 'canceller' in value;
const codeOf = (error: unknown): string => String((error as { code?: unknown } | null)?.code ?? '');
/** The database said no to one question. Anything else is about the connection. */
const saidByTheDatabase = (error: unknown): boolean => (error as Error | null)?.name === 'PostgresError' || codeOf(error) === '57014';
const closedOnly = (reason: unknown): boolean => ['CONNECTION_CLOSED', 'ECONNRESET', 'EPIPE'].includes(codeOf(reason));
/** The line itself went, or said what makes no sense: not that it is slow, or that nobody is there. */
const brokenOff = (reason: unknown): boolean => closedOnly(reason) || /^(|ERR_.*)$/.test(codeOf(reason));
/** Drizzle's builder asks for rows as lists, and writes its reads this way. */
const changesNothing = (query: Question): boolean =>
  query.isRaw === 'values' && /^\(?select /.test(query.strings[0]!) && !/ for (update|no key update|share|key share)\b/.test(query.strings[0]!);
const refusedAsStale = (error: unknown): boolean =>
  ['FetchPreparedStatement', 'RevalidateCachedQuery', 'transformAssignedExpr'].includes(String((error as { routine?: unknown } | null)?.routine));
const looksLikeARead = (query: Question): boolean => /^\s*(select|with)\b/i.test(query.strings[0]!);
/** A new one for each: the driver writes a question's own values on the error it fails with. */
const lost = (reason: unknown): Error => Object.assign(
  new Error('The database connection was lost before this was answered', codeOf(reason) || !reason ? undefined : { cause: reason }),
  { code: /^(E[A-Z]{3,}|CONN[A-Z_]+)$/.test(codeOf(reason)) ? codeOf(reason) : 'CONNECTION_CLOSED' },
);
const unset = (): Error => Object.assign(new Error('UNDEFINED_VALUE: Undefined values are not allowed'), { code: 'UNDEFINED_VALUE' });

export interface AnswersOptions { max: number; silentMs?: number; quietMs?: number; firstMs?: number }

/** `make` opens the driver with the options given here added to its own. */
export function answersToTheirAskers<T extends object = Sql>(make: (options: object) => object, { max, silentMs = SILENT_MS, quietMs = QUIET_MS, firstMs = FIRST_MS }: AnswersOptions, transport: Socketed = {}): T {
  /* Never connects. It makes the questions, and holds the settings `drizzle` changes. */
  const maker = make({ max: 1, max_lifetime: null }) as Client;
  const lines: Line[] = [], queued: Array<() => void> = [];
  let ended = false;
  /** How often a kept statement was refused as stale. Twice means that a pooler in between goes on keeping the old one: from then on it is asked without being kept. */
  const refusals = new Map<string, number>();

  /* What is changed there later reaches the lines that are open, as it would with the driver itself. */
  for (const kind of ['parsers', 'serializers'] as const) maker.options[kind] = new Proxy(maker.options[kind], {
    set(held, type: string, how) { held[type] = how; for (const line of lines) line.client.options[kind][type] = how; return true; },
  });

  class Line {
    gone = false; opened = false; held = 0; reason: unknown; born = Date.now();
    waiting = new Map<object, Waiting>(); sockets: net.Socket[] = [];
    client: Client; root: Handler; private cancelRoot: (query: Question) => unknown;
    /** It went in a way that lets what is safe be asked again. */ askable = false;
    private connection?: Connection; private heard = 0; private timer?: NodeJS.Timeout; private late = false; private untried = false;

    constructor() {
      const socket = transport.socket && ((options: never) => {
        /* A line that closed is not opened again, whoever asks: the driver, which would, is left waiting for a socket for good.
           Said no to, it would fail its own question about types, which nobody listens to, and that ends the process. */
        if (this.gone || this.sockets[0]?.destroyed) { this.end(lost(null)); return new Promise<net.Socket>(() => undefined); }
        const one = transport.socket!(options); this.sockets.push(one); return one;
      });
      const client = make({ max: 1, max_lifetime: null, onclose: () => this.end(lost(null)), ...(socket ? { socket } : {}) }) as Client;
      Object.assign(client.options.parsers, maker.options.parsers); Object.assign(client.options.serializers, maker.options.serializers);
      client.options.shared.typeArrayMap = maker.options.shared.typeArrayMap;
      Object.defineProperty(client.options, 'debug', { get: () => maker.options.debug, configurable: true });
      const sample = client.unsafe(''); this.root = sample.handler; this.cancelRoot = sample.canceller!;
      /* A transaction's BEGIN is asked by the driver itself, and is the only place it names its connection. */
      const plain = client.unsafe;
      client.unsafe = (text, args, options) => {
        const opening = options as { onexecute?: (connection: Connection) => unknown } | undefined, onexecute = opening?.onexecute;
        if (!onexecute) return plain(text, args, options);
        const query = plain(text, args, { ...options, onexecute: (connection: Connection) => { this.connection = connection; return onexecute(connection); } });
        const run = query.handler; query.handler = one => this.ask(one, run, undefined, true);
        return query;
      };
      this.client = client;
    }

    /** One question, on this line. `again` says how to ask it on another. */
    ask(query: Question, run: Handler, again?: (onlyReading?: boolean) => void, opening = false): void {
      if (this.gone) { query.reject(lost(this.reason)); return; }
      if ((refusals.get(query.strings[0]!) ?? 0) > 1) query.options.prepare = false;
      const { resolve, reject } = query;
      const settled = (): boolean => { this.opened ||= query.state !== null; this.answered(); return this.waiting.delete(query); };
      query.resolve = value => { this.opened = true; settled(); resolve(value); };
      query.reject = error => {
        if (!this.waiting.has(query)) { reject(error); return; }
        if (!saidByTheDatabase(error)) this.end(error, { of: query });
        else if (refusedAsStale(error)) {
          /* New on this line and stale already: a pooler in between kept the old one. The order holds, and it never ran. */
          refusals.set(query.strings[0]!, 2); settled(); if (again) again(); else reject(error);
        }
        else { settled(); reject(error); }
      };
      /* The driver writes this just before it asks a stale one again, by itself. It does not. */
      Object.defineProperty(query, 'retried', { configurable: true, get: () => undefined, set: (error: unknown) => {
        query.cancelled = true;
        if (this.gone) return;
        if (this.waiting.size === 1 && again) { settled(); again(); return; }
        refusals.set(query.strings[0]!, (refusals.get(query.strings[0]!) ?? 0) + 1);
        const others = this.waiting.size > 1, own = this.waiting.get(query);
        if (others && again && own) own.refused = true; else { settled(); reject(error); }
        if (others) this.end(lost(null));
      } });
      this.wait(query, again, opening);
      run(query);
    }
    cancel(query: Question): unknown { return this.cancelRoot(query); }

    /** Something this line owes an answer to. */
    wait(key: object, again?: (onlyReading?: boolean) => void, opening = false): void {
      if (this.gone) return;
      if (this.waiting.size === 0 && this.opened && Date.now() - this.heard >= quietMs) {
        this.untried = true; clearTimeout(this.timer); this.timer = undefined;
      }
      this.waiting.set(key, { since: Date.now(), ...(again ? { again } : {}), ...(opening ? { opening } : {}) });
      this.watch(this.untried ? Math.min(firstMs, silentMs) : silentMs);
    }
    done(key: object): void { if (this.waiting.delete(key)) this.answered(); }
    private answered(): void { this.heard = Date.now(); this.untried = false; }
    private mayBeAskedAgain(key: object, { again, refused, opening }: Waiting): false | 'as it was' | 'only reading' {
      if (opening) return 'as it was';
      if (!isQuestion(key) || !again) return false;
      return key.state === null || refused || changesNothing(key) ? 'as it was' : looksLikeARead(key) ? 'only reading' : false;
    }
    private watch(after: number): void {
      if (this.timer || this.gone || !(silentMs > 0)) return;
      this.timer = setTimeout(() => { this.timer = undefined; this.look(); }, after); this.timer.unref();
    }
    private look(): void {
      if (this.waiting.size === 0) { this.late = false; return; }
      /* One still in the driver's queue waits for a transaction, not for an answer; before the line opened, for the line. */
      const asked = [...this.waiting].filter(([query]) => !this.opened || (query as Question).state !== null);
      const trying = this.untried && [...this.waiting].every(([key, held]) => this.mayBeAskedAgain(key, held)), limit = trying ? Math.min(firstMs, silentMs) : silentMs;
      const left = asked.length ? Math.max(this.heard, asked[0]![1].since) + limit - Date.now() : limit;
      if (left > 0) { this.late = false; this.watch(left); return; }
      /* A function that was asleep wakes with its clock run out and the answer unread at the door. One more look. */
      if (!this.late) { this.late = true; this.watch(Math.min(trying ? 200 : 1000, limit)); return; }
      this.end(Object.assign(new Error('The database did not answer'), { code: 'ETIMEDOUT' }), { elsewhere: trying });
    }

    /** Never used again. What waits on it is asked elsewhere, where that is safe, or told. `of`: whose failure this was. */
    end(reason: unknown, { of, elsewhere = false }: { of?: Question; elsewhere?: boolean } = {}): void {
      if (this.gone) return;
      this.gone = true; this.reason = reason; this.askable = elsewhere || brokenOff(reason); clearTimeout(this.timer);
      const at = lines.indexOf(this); if (at >= 0) lines.splice(at, 1);
      const left = [...this.waiting]; this.waiting.clear();
      const opened = this.opened || left.some(([key]) => isQuestion(key) && key.state !== null);
      for (const [key, held] of left) {
        if (!isQuestion(key)) continue;
        const { reject } = key, unsent = key.state === null, how = this.askable && this.mayBeAskedAgain(key, held);
        key.resolve = key.reject = () => undefined;
        if (unsent) void Promise.resolve(this.cancelRoot(key)).catch(() => undefined);
        if (how && held.again) held.again(how === 'only reading'); else reject(key === of && codeOf(reason) ? reason : lost(reason));
      }
      /* First the driver's own state, so that a transaction still speaking is refused and not carried over. */
      this.connection?.terminate();
      if (opened) void this.client.end({ timeout: 0 }).catch(() => undefined);
      for (const socket of this.sockets) socket.destroy();
      next();
    }
  }

  const next = (): void => { for (const start of queued.splice(0)) start(); };
  const fit = (line: Line): Line => {
    if (line.waiting.size || line.held || Date.now() - line.born < LINE_AGE_MS) return line;
    line.end(lost(null)); return open();
  };
  const open = (): Line => { const line = new Line(); lines.push(line); return line; };
  /** As the driver chooses: one at rest, a new one, one that is busy; one in a transaction only when there is a single line. */
  const choose = (): Line | undefined => {
    if (max === 1) return lines[0] ? fit(lines[0]) : open();
    const free = lines.filter(line => !line.held), rest = free.find(line => line.waiting.size === 0);
    if (rest) return fit(rest);
    if (lines.length < max) return open();
    return free.sort((a, b) => a.waiting.size - b.waiting.size)[0];
  };
  const withLine = (use: (line: Line) => void, refuse: (error: Error) => void): void => {
    if (ended) { refuse(Object.assign(new Error('The database client has ended'), { code: 'CONNECTION_ENDED' })); return; }
    const line = choose();
    if (line) use(line); else queued.push(() => withLine(use, refuse));
  };

  /** A question asked of whichever line is free, when it is asked for. */
  function anywhere(query: Question, asked = 1): Question {
    if (!isQuestion(query)) return query;
    let at: Line | undefined, dropped = false;
    /* As they were given: what is on its way may have been written another way. */
    const values = query.args;
    query.handler = one => {
      if (one.args.includes(undefined)) { one.reject(unset()); return; }
      const { resolve, reject } = one;
      /* One more than there are lines, for a statement that is refused on a new one too. */
      const plain = asked <= max + 1 && !one.tagged && !one.forEachFn && !one.cursorFn && !one.onlyDescribe && !one.streaming;
      const again = plain ? (onlyReading = false) => {
        const second = (on: Pick<Client, 'unsafe'>) => { const query = on.unsafe(one.strings[0]!, values, one.options); query.isRaw = one.isRaw; return query; };
        if (!onlyReading) { anywhere(second(maker), asked + 1).then(resolve, reject); return; }
        /* 25006: it was no read after all. It may have been done, so it is not said to have been refused. */
        begin(['read only', (inner: Client) => second(inner)], asked + 1).then(resolve, error => { reject(codeOf(error) === '25006' ? lost(null) : error); });
      } : undefined;
      withLine(line => { if (dropped) return; at = line; line.ask(one, line.root, again); }, one.reject);
    };
    query.canceller = one => {
      if (at) return at.cancel(one);
      dropped = true; one.cancelled = true; one.reject(Object.assign(new Error('canceling statement due to user request'), { code: '57014' }));
      return Promise.resolve();
    };
    return query;
  }

  /** The same client, inside a transaction or held: it stays on its line, and is refused once the line is gone. */
  function onLine<C extends Client>(line: Line, inner: C, refused: (error: Error) => void): C {
    const bind = (value: unknown): unknown => {
      if (!isQuestion(value)) return value;
      const run = value.handler;
      value.handler = one => {
        const error = one.args.includes(undefined) ? unset() : line.gone ? lost(line.reason) : undefined;
        if (error) { refused(error); one.reject(error); } else line.ask(one, run);
      };
      return value;
    };
    return new Proxy(inner, {
      apply: (target, self, args) => bind(Reflect.apply(target, self, args)),
      get(target, key, receiver) {
        const value = Reflect.get(target, key, receiver) as unknown;
        if (key === 'unsafe') return (...args: unknown[]) => bind((value as (...a: unknown[]) => unknown).apply(target, args));
        if (key === 'savepoint') return (...args: unknown[]) => scoped(line, all => (value as Client['savepoint']).apply(target, all), args, true);
        return value;
      },
    });
  }

  /** BEGIN or SAVEPOINT, the work, and what closes it. What the driver asks for itself there is `closing`: it is waited for like any question. */
  async function scoped(line: Line, start: (args: unknown[]) => Promise<unknown>, args: unknown[], nested: boolean): Promise<unknown> {
    const work = args.at(-1) as (inner: Client) => unknown, closing = {};
    let own: { error: unknown } | undefined, refusal: Error | undefined;
    if (nested) line.wait(closing);
    try {
      return await start([...args.slice(0, -1), async (inner: Client) => {
        line.done(closing);
        try {
          const value = work(onLine(line, inner, error => { refusal ??= error; }));
          const answer: unknown = Array.isArray(value) ? await Promise.all(value) : await value;
          if (refusal) throw refusal;
          return answer;
        } catch (error) { own = { error }; throw error; } finally { line.wait(closing); }
      }]);
    } catch (error) {
      /* Its connection went: nothing of it was kept, unless it was COMMIT that went unanswered. What the work itself failed with says more. */
      if (line.gone) throw own ? own.error : lost(line.reason);
      throw error;
    } finally { line.done(closing); }
  }

  /** One whose line went before its own work began has done nothing yet. */
  const begin = (args: unknown[], asked = 1): Promise<unknown> => {
    const work = args.at(-1) as (inner: Client) => unknown;
    let started = false, on: Line | undefined;
    const once = [...args.slice(0, -1), (inner: Client) => { started = true; return work(inner); }];
    return hold(line => { on = line; return scoped(line, all => line.client.begin(...all), once, false); })
      .catch(error => { if (!started && asked <= max && on?.gone && on.askable) return begin(args, asked + 1); throw error; });
  };
  const hold = <R>(use: (line: Line) => Promise<R>): Promise<R> => new Promise<R>((resolve, reject) => {
    withLine(line => {
      line.held += 1;
      void use(line).then(resolve, reject).finally(() => { line.held -= 1; if (!line.held) next(); });
    }, reject);
  });
  const api: Record<PropertyKey, unknown> = {
    unsafe: (...args: Parameters<Client['unsafe']>) => anywhere(maker.unsafe(...args)),
    begin: (...args: unknown[]) => begin(args),
    reserve: () => new Promise((resolve, reject) => {
      void hold(line => new Promise<void>(released => {
        line.client.reserve().then(inner => {
          const held = onLine(line, inner, () => undefined);
          resolve(new Proxy(held, { get: (target, key, receiver) => key === 'release'
            ? () => { if (!line.gone) inner.release(); released(); } : Reflect.get(target, key, receiver) as unknown }));
        }, error => { released(); reject(error as Error); });
      })).catch(reject);
    }),
    end: async (options?: { timeout?: number }) => {
      ended = true;
      await Promise.all([maker, ...lines.map(line => line.client)].map(client => client.end(options)));
    },
  };
  return new Proxy(maker, {
    apply: (target, self, args) => anywhere(Reflect.apply(target, self, args) as Question),
    get: (target, key, receiver) => key in api && typeof key === 'string' ? api[key] : Reflect.get(target, key, receiver) as unknown,
  }) as unknown as T;
}
