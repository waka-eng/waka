// @vitest-environment jsdom
/**
 * WORDS HALF TYPED, WHERE THE DEVICE HAS NO ROOM (2026-12-30): the older ones on it
 * came back in place of the newer, which had failed to be written.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing of ours. `Storage.setItem` refuses, as a
 * full device does; the storage is jsdom's own.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import { keepTyped, readTyped } from '../src/lib/typed-answers';

const ME = { accountId: 'a', profileId: 'p' }, put = Storage.prototype.setItem;
const room = (letters: number) => vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
  let used = value.length; for (const one of Object.keys(this)) if (one !== key) used += this.getItem(one)!.length;
  if (used > letters) throw new DOMException('full', 'QuotaExceededError'); put.call(this, key, value); });
beforeEach(() => { localStorage.clear(); keepTyped(ME, 'line:1', null); });
afterEach(() => { vi.restoreAllMocks(); });

it('the newest words win over older ones it could not replace, and the older stay on the device', () => {
  keepTyped(ME, 'line:1', { text: 'Older' }); room(50); keepTyped(ME, 'line:1', { text: 'Newer, and a good deal longer than the older words were' });
  expect(readTyped(ME, 'line:1')?.text).toMatch(/^Newer/); expect(Object.values({ ...localStorage }).join()).toContain('Older');
  expect(readTyped({ ...ME, accountId: 'b' }, 'line:1'), 'somebody else was given them').toBeNull();
  keepTyped(ME, 'line:1', null); expect(readTyped(ME, 'line:1')).toBeNull();
});
it('once there is room again they are on the device', () => {
  room(10); keepTyped(ME, 'line:1', { text: 'Newer' }); vi.restoreAllMocks(); keepTyped(ME, 'line:1', { text: 'Newest' });
  expect(readTyped(ME, 'line:1')?.text).toBe('Newest'); expect(Object.values({ ...localStorage }).join()).toContain('Newest');
});
it('signing out takes the words there was no room for too', () => {
  room(10); keepTyped(ME, 'line:1', { text: 'Newer' }); expect(readTyped(ME, 'line:1')?.text).toBe('Newer'); void clearUnsentDrafts(ME); expect(readTyped(ME, 'line:1')).toBeNull();
});
