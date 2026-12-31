// @vitest-environment jsdom
/** /support: WHERE A STORE SENDS SOMEBODY WHO NEEDS US OR WANTS TO LEAVE.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The page, its two texts and the words of
 * Settings are the shipped ones; the address is set with `history.replaceState`. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import Support from '../src/pages/Support';
import { LOCALE_STORAGE_KEY, t } from '../src/lib/i18n';

let host: HTMLDivElement, root: Root;
beforeEach(() => { (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; host = document.createElement('div'); document.body.append(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); window.localStorage.clear(); window.history.replaceState(null, '', '/'); });
const open = async (locale: string, query = '') => { window.localStorage.setItem(LOCALE_STORAGE_KEY, locale); window.history.replaceState(null, '', `/support${query}`); await act(async () => root.render(<Support key={locale + query} />)); };

it.each(['ko-KR', 'en-US'] as const)('%s: how to write, and how to delete an account by the very words Settings has', async (locale) => {
  await open(locale);
  expect(host.querySelector('a[href="mailto:team@waka.im"]')).not.toBeNull();
  for (const word of ['worldSettingsOpen', 'settingsGroupAccount', 'profileDelete', 'worldDeleteItAnyway', 'profileExportPrepare', 'worldDeletedShelf'] as const) expect(host.textContent, word).toContain(t(locale, word));
  expect(host.textContent).not.toMatch(/\]\(|^#/m);
});
it('whatever the browser speaks, the other language is one press away', async () => {
  await open('ko-KR'); expect(host.querySelector('a[href="?text=en"]')?.textContent).toBe('English');
  await open('ko-KR', '?text=en'); expect(host.querySelector('h1')?.textContent).toBe('Help and contact'); expect(host.querySelector('a[href="?text=ko"]')).not.toBeNull();
});
it('it has its own address, before anybody is asked to sign in', () => {
  const main = readFileSync(resolve(__dirname, '../src/main.tsx'), 'utf8');
  expect(main).toMatch(/path="\/support"/); expect(main.indexOf('path="/support"')).toBeLessThan(main.indexOf('path="/join/:code"'));
});
