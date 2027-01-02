// @vitest-environment jsdom
/**
 * WHAT THIS MOCKS, AND WHY (gate G6)
 * `matchMedia` answers for a phone and then for a desk: jsdom has no pointer.
 *
 * An iPhone raises its keyboard only for a field that takes the caret inside
 * the tap (2026-12-29). The pencil opened the note a turn later: a caret, no
 * keys, and a second tap. Whether the keys really come is a phone's to say;
 * what is held here is where the caret is while the press is still running.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { handToHome, takeHandedToHome } from '../src/lib/bar-handoff';

const pointer = (desk: boolean) => vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse') !== desk }));
afterEach(() => { takeHandedToHome(); (document.activeElement as HTMLElement | null)?.blur(); vi.unstubAllGlobals(); document.body.replaceChildren(); });

it('holds the keyboard from the week\'s pencil until home\'s note takes the caret, and gives over what was typed', () => {
  pointer(false);
  handToHome({ kind: 'write' });
  const held = document.activeElement as HTMLInputElement;
  expect(held.tagName).toBe('INPUT');
  expect(held.style.fontSize).toBe('16px');
  held.value = '빵집 앞';
  expect(takeHandedToHome()).toEqual({ kind: 'write', words: '빵집 앞' });
  const note = document.body.appendChild(document.createElement('textarea'));
  note.focus();
  expect(document.activeElement).toBe(note);
  expect(document.querySelectorAll('input')).toHaveLength(0);
});
it('does nothing at a desk, nor for a press that writes nothing', () => {
  pointer(true);
  handToHome({ kind: 'write' });
  expect(document.querySelector('input')).toBeNull();
  pointer(false);
  handToHome({ kind: 'say' });
  expect(document.querySelector('input')).toBeNull();
});
it('opens home\'s own note in the press, and waits only for a wall still winding back', () => {
  const home = readFileSync(join(__dirname, '../src/pages/Home.tsx'), 'utf8');
  const press = home.slice(home.indexOf('const startNewInspiration = useCallback('));
  const now = press.indexOf('if (atNow && !inField && !inSky) { penInHand(); return; }');
  expect(now).toBeGreaterThan(0);
  expect(now).toBeLessThan(press.indexOf('setNewInspirationRequested(true)'));
});
it('gives over what was typed however long home took, and forgets a press with nothing typed', () => {
  pointer(false);
  const now = vi.spyOn(Date, 'now').mockReturnValue(1_000_000);
  handToHome({ kind: 'write' });
  (document.activeElement as HTMLInputElement).value = '빵집 앞';
  now.mockReturnValue(1_040_000);
  expect(takeHandedToHome()).toEqual({ kind: 'write', words: '빵집 앞' });
  handToHome({ kind: 'write' }); now.mockReturnValue(1_080_000);
  expect(takeHandedToHome()).toBeNull();
  now.mockRestore();
});

it('does not pass a group capture to a different account or profile', () => {
  const owner = { accountId: 'same', profileId: 'old' };
  handToHome({ kind: 'say', groupId: 'private-group' }, owner);
  expect(takeHandedToHome({ ...owner, profileId: 'new' })).toBeNull();
  expect(takeHandedToHome(owner)).toBeNull();
  handToHome({ kind: 'say', groupId: 'private-group' }, owner);
  expect(takeHandedToHome(owner)).toEqual({ kind: 'say', groupId: 'private-group' });
});
