import {setImmediate} from 'node:timers';
/**
 * READS THAT DO NOT NEED EACH OTHER, ASKED FOR TOGETHER (founder, 2026-12-28:
 * "답변 속도도 너무너무너무 느리고").
 *
 * The database is a long way from the server: each question asked of it costs
 * about sixty milliseconds of travel and next to nothing of work. A reply
 * asked its hundred-odd questions one at a time. Handed over together on one
 * connection they travel in one trip. (On a connection that prepares its
 * statements; on one that does not they go one by one, as before.)
 *
 * THE ORDER IS THE ORDER WRITTEN. Each piece of work is started only once the
 * piece before it has put its first question on the connection, and the
 * database answers one connection's questions strictly in turn. So a lock
 * written first is held before what it guards, written second, is read. Only
 * the FIRST question of each piece is ordered this way: a later one that
 * depends on another piece belongs after the `await`.
 *
 * It waits for all of them even when one fails, so nothing is still asking
 * after its transaction has ended, and then throws the failure that came first.
 *
 * THE FIRST TO HAPPEN IS NOT ALWAYS THE FIRST TO BE HEARD. When one question
 * fails, the database refuses the ones already behind it with "this
 * transaction is aborted" (25P02), and a shorter piece can report that before
 * the piece that truly failed has come back. It says nothing of why, and what
 * retries a busy row looks for the busy row (55P03): so it never stands in for
 * another failure (security review, 2026-12-28: a save read while its row was
 * held was given up on for good).
 */
const onlyFollowed = (error: unknown): boolean => {
  const { code, cause } = (error ?? {}) as { code?: unknown; cause?: { code?: unknown } | null };
  return code === '25P02' || cause?.code === '25P02';
};
export async function together<T extends readonly (() => unknown)[]>(...work: T): Promise<{ -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> }> {
  let failed = false, reason: unknown;
  const running: Array<Promise<unknown>> = [];
  for (const start of work) {
    /* Everything between a question asked and the connection is microtasks, so one turn of the loop puts it there. */
    if (running.length) await new Promise<void>(resolve => { setImmediate(resolve); });
    running.push((async () => await start())().catch(error => { if (!failed || onlyFollowed(reason) && !onlyFollowed(error)) { failed = true; reason = error; } }));
  }
  const values = await Promise.all(running);
  if (failed) throw reason;
  return values as { -readonly [K in keyof T]: Awaited<ReturnType<T[K]>> };
}

/** What one pass over a chat's memory has already read, for a second pass in the SAME transaction. */
export type AlreadyRead = Map<string, Promise<unknown>>;
export function once<T>(held: AlreadyRead | undefined, key: string, read: () => Promise<T>): Promise<T> {
  if (!held) return read();
  if (!held.has(key)) held.set(key, read());
  return held.get(key) as Promise<T>;
}
