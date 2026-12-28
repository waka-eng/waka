/** WHAT THIS MOCKS, AND WHY (gate G6): nothing. The failures are made here, in
 * the shapes the driver and drizzle give them, so the order they are heard in is
 * certain; `postgres-transport.db.test.ts` asks a real database. */
import { expect, it } from 'vitest';
import { together } from './together.js';

const busy = { code: '55P03' }, followed = { code: '25P02' }, wrapped = (cause: object) => Object.assign(new Error('Failed query'), { cause });
const after = (ms: number, error: unknown) => () => new Promise<never>((_, no) => { setTimeout(() => no(error), ms); });

it('throws why it failed, not what was refused because of it, whichever is heard first', async () => {
  await expect(together(after(20, busy), after(1, followed))).rejects.toBe(busy);
  const why = wrapped(busy);
  await expect(together(after(20, why), after(1, wrapped(followed)), after(5, followed))).rejects.toBe(why);
});
it('otherwise throws the first, and one that only followed when there is no other', async () => {
  const first = new Error('first');
  await expect(together(after(1, first), after(20, busy))).rejects.toBe(first);
  await expect(together(after(1, busy), after(20, followed))).rejects.toBe(busy);
  await expect(together(after(1, followed), async () => 1)).rejects.toBe(followed);
  expect(await together(async () => 1, async () => 'two')).toEqual([1, 'two']);
});
