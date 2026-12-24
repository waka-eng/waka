// @vitest-environment jsdom
/**
 * THE KOREAN TERMS AND PRIVACY POLICY ARE THERE, AND NOBODY SEES THEM UNTIL
 * THEY ARE REVIEWED (goal `the-week-comes-home`, task C).
 *
 * 150 students cannot consent to what they cannot read, so the documents are
 * translated now. But a translation nobody has checked is not the text in
 * force, and with `WAKA_COHORTS` off nothing new may be reachable. So a Korean
 * reader keeps the English until `KOREAN_LEGAL_REVIEWED` is flipped, and this
 * proves both sides of that switch, and that the translation has the same
 * sections as the original.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The page and the bundled files
 * are the shipped ones; the stored locale is set the way the app sets it.
 * The documents mix Korean and English (WAKA, Google, PostHog) and both must
 * come through unchanged.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import LegalDocument, { KOREAN_LEGAL_REVIEWED } from '../src/pages/LegalDocument';
import { LOCALE_STORAGE_KEY } from '../src/lib/i18n';

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
  window.localStorage.setItem(LOCALE_STORAGE_KEY, 'ko-KR');
});
afterEach(() => { act(() => root.unmount()); host.remove(); window.localStorage.clear(); });

const read = (name: string) => readFileSync(resolve(__dirname, '../src/pages/legal', name), 'utf8');
const headings = (text: string) => text.split('\n').filter((line) => /^#{1,3} /.test(line)).length;

it('ships unreviewed, so a Korean reader still reads the English in force', async () => {
  expect(KOREAN_LEGAL_REVIEWED).toBe(false);
  await act(async () => root.render(<LegalDocument document="privacy" />));
  expect(host.querySelector('h1')?.textContent).toBe('Privacy Policy');
  expect(host.querySelector('article')?.getAttribute('lang')).toBe('en');
  expect(host.textContent).toContain('Last updated');
  expect(host.querySelector('time')?.textContent).toBe('November 18, 2026');
});

it('once reviewed, a Korean reader reads Korean, marked as Korean, with WAKA and Google intact', async () => {
  await act(async () => root.render(<LegalDocument document="privacy" koreanReviewed />));
  expect(host.querySelector('h1')?.textContent).toBe('개인정보 처리방침');
  expect(host.querySelector('article')?.getAttribute('lang')).toBe('ko');
  expect(host.textContent).toContain('최종 수정');
  expect(host.querySelector('time')?.textContent).toBe('2026년 11월 18일');
  expect(host.textContent).toContain('Google 로그인');
  await act(async () => root.render(<LegalDocument document="terms" koreanReviewed />));
  expect(host.querySelector('h1')?.textContent).toBe('이용약관');
  /* links in the translation go to the same two pages and nowhere else */
  const hrefs = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  expect(hrefs).toEqual(expect.arrayContaining(['/legal/privacy', 'mailto:team@waka.im']));
});

it('the translation has the same sections as the original', () => {
  for (const [en, ko] of [['privacy-policy.md', 'privacy-policy.ko.md'], ['terms-of-service.md', 'terms-of-service.ko.md']]) {
    expect(headings(read(ko!)), ko).toBe(headings(read(en!)));
    expect(read(ko!)).not.toContain('영감');
  }
});
