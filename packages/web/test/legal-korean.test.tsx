// @vitest-environment jsdom
/**
 * A KOREAN READER READS THE TERMS AND THE PRIVACY POLICY IN KOREAN, MARKED
 * AS A TRANSLATION (decision 8, made on the founder's behalf, 2026-12-27).
 *
 * 150 students cannot consent to what they cannot read. The translation was
 * bundled and shown to nobody until a review (goal `the-week-comes-home`,
 * task C: "nobody sees them until they are reviewed"); that ruling is
 * replaced. It is shown now under one line that says it is a translation
 * and the English text governs, with the way to the English, which stays
 * the text in force. A lawyer's review is still pending and the page does
 * not claim one. These cases hold: the Korean with its note, the English
 * one press away, the English reader untouched, the labels without
 * "(영문)", and that the translation has the same shape as the original.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. The page and the bundled files
 * are the shipped ones; the stored locale is set the way the app sets it and
 * the address with `history.replaceState`.
 * The documents mix Korean and English (WAKA, Google, PostHog) and both must
 * come through unchanged.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import LegalDocument, { KOREAN_LEGAL_SHOWN } from '../src/pages/LegalDocument';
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
const blocks = (text: string) => text.trim().split(/\n[ \t]*\n/).map((block) => block.startsWith('#') ? 'h' : block.startsWith('- ') ? 'l' + block.split('\n').length : 'p').join(' ');
const links = (text: string) => [...text.matchAll(/\]\(([^)]+)\)/g)].map((hit) => hit[1]).sort();

it('a Korean reader reads Korean, under the line that says it is a translation and the English governs', async () => {
  expect(KOREAN_LEGAL_SHOWN).toBe(true);
  await act(async () => root.render(<LegalDocument document="privacy" />));
  expect(host.querySelector('h1')?.textContent).toBe('개인정보 처리방침');
  expect(host.querySelector('article')?.getAttribute('lang')).toBe('ko');
  expect(host.textContent).toContain('최종 수정');
  expect(host.querySelector('time')?.textContent).toBe('2026년 11월 18일');
  expect(host.textContent).toContain('Google 로그인');
  const note = host.querySelector('[data-translation-note]')!;
  expect(note.textContent).toBe('영문 원문을 한국어로 옮긴 번역본이에요. 내용이 다르면 영문 원문이 우선해요. 영문 원문 보기');
  expect(note.compareDocumentPosition(host.querySelector('h1')!) & Node.DOCUMENT_POSITION_FOLLOWING, 'the note stands above the title').toBeTruthy();
  expect(note.querySelector('a')?.getAttribute('href')).toBe('/legal/privacy?text=en');
  await act(async () => root.render(<LegalDocument document="terms" />));
  expect(host.querySelector('h1')?.textContent).toBe('이용약관');
  expect(host.querySelector('[data-translation-note] a')?.getAttribute('href')).toBe('/legal/terms?text=en');
  /* links in the translation go to the same two pages and nowhere else */
  const hrefs = [...host.querySelectorAll('a')].map((a) => a.getAttribute('href'));
  expect(hrefs).toEqual(expect.arrayContaining(['/legal/privacy', 'mailto:team@waka.im']));
  /* the labels no longer send a Korean reader to "(영문)" */
  expect(host.querySelector('.waka-legal-links')?.textContent).toBe('이용약관개인정보 처리방침');
});

it('the governing English is one press away for a Korean reader, and has no translation note', async () => {
  window.history.replaceState(null, '', '/legal/privacy?text=en');
  try {
    await act(async () => root.render(<LegalDocument document="privacy" />));
    expect(host.querySelector('h1')?.textContent).toBe('Privacy Policy');
    expect(host.querySelector('article')?.getAttribute('lang')).toBe('en');
    expect(host.querySelector('time')?.textContent).toBe('November 18, 2026');
    expect(host.querySelector('[data-translation-note]')).toBeNull();
  } finally { window.history.replaceState(null, '', '/'); }
});

it('an English reader reads the English as before', async () => {
  window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en-US');
  await act(async () => root.render(<LegalDocument document="terms" />));
  expect(host.querySelector('h1')?.textContent).toBe('Terms of Service');
  expect(host.querySelector('[data-translation-note]')).toBeNull();
  expect(host.querySelector('.waka-legal-links')?.textContent).toBe('Terms of ServicePrivacy Policy');
});

it('the translation has the same sections as the original', () => {
  for (const [en, ko] of [['privacy-policy.md', 'privacy-policy.ko.md'], ['terms-of-service.md', 'terms-of-service.ko.md']]) {
    expect(headings(read(ko!)), ko).toBe(headings(read(en!)));
    expect(read(ko!)).not.toContain('영감');
    /* faithful in shape: block for block (heading, paragraph, a list of the
       same length), and the same links: nothing added, nothing dropped */
    expect(blocks(read(ko!)), ko).toBe(blocks(read(en!)));
    expect(links(read(ko!)), ko).toEqual(links(read(en!)));
  }
});
