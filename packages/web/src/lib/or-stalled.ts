/** A connection that stalls answers neither way: what was sent and not answered for
    by then did not go, and its words come back (review, 2026-12-28). */
const SEND_MS = 30_000;
export function orStalled<T>(sent: Promise<T>): Promise<T> {
  let timer = 0;
  return Promise.race([sent, new Promise<never>((_, no) => { timer = window.setTimeout(() => no(new Error('stalled')), SEND_MS); })]).finally(() => window.clearTimeout(timer));
}
