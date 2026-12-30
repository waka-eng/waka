/**
 * WHETHER MORE MAY BE ASKED FOR IS ASKED AGAIN ONCE THEIR NEWEST WAS READ (2026-12-30;
 * `lib/still-days`): the server says "later" while nobody has read it, and home must not
 * stay so for the visit.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/api/still` is the one request, which this
 * counts. The holding of the answer is the real one.
 */
import { afterEach, expect, it, vi } from 'vitest';

const API = vi.hoisted(() => ({ still: vi.fn(async () => false as boolean | 'later') }));
vi.mock('../src/lib/api/still', () => ({ fetchStill: API.still }));
import { forgetStill, heardStill, newestRead } from '../src/lib/still-days';

afterEach(() => { forgetStill(); API.still.mockClear(); });

it('asks once after "later", and then no more', async () => {
  heardStill('p', 'later'); newestRead('p'); newestRead('p');
  expect(API.still).toHaveBeenCalledTimes(1);
  await vi.waitFor(() => { newestRead('p'); expect(API.still).toHaveBeenCalledTimes(1); });
});
it('asks nothing where nothing was put off', () => {
  heardStill('p', false); newestRead('p'); newestRead('someone');
  expect(API.still).not.toHaveBeenCalled();
});
