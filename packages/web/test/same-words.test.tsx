// @vitest-environment jsdom
/* ══ WHAT THIS MOCKS, AND WHY (gate G6) ══
   Nothing. The words, the bubble's rule and the cards are read as they are,
   from invented inspirations. */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';

import { GroundSaves, type GroundSaveCard } from '../src/components/GroundSaves';
import { LinePage } from '../src/components/LinePage';
import type { CloseSave, SaveReaction } from '../src/lib/api';
import { savedMoment, wroteThen } from '../src/lib/kept-bubble';
import { citedOnce, eachOnce, sameWords, wroteBefore } from '../src/lib/same-words';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let root: Root | null = null, host: HTMLElement | null = null;
const draw = (node: JSX.Element) => { host = document.createElement('div'); document.body.append(host); root = createRoot(host); act(() => root!.render(node)); return host; };
afterEach(() => { act(() => root?.unmount()); host?.remove(); root = null; });

/** The page a line opens, where its inspirations stand (2026-12-28; REPLACES the cards under the bubble). */
const Page = ({ saves }: { saves: readonly GroundSaveCard[]; locale: 'ko-KR' }) => <LinePage content={{ id: 'line', line: '소리로 시작해요.', saves }} locale="ko-KR" onOpen={() => {}} onBack={() => {}} />;
const SEA = '겨울 바다는 소리가 먼저 온다';
const earlier = (over: Partial<CloseSave> = {}): CloseSave => ({ id: 'old', words: `${SEA}.`, photoId: null, savedAt: '2020-10-14T03:00:00Z', kind: 'note', ...over });
const answer = (over: Partial<SaveReaction> = {}) => ({ phase: 'ready', outcome: 'link_only', own: { words: SEA }, link: { save: earlier(), why: null }, thought: '기다리던 소리일지도 몰라요.', ask: null, ...over }) as SaveReaction;

describe('the same words are said once', () => {
  it('knows them past spaces and marks, and never by an empty string', () => {
    expect(sameWords('작게 시작하고 매일 고친다', '작게 시작하고  매일 고친다.')).toBe(true);
    expect(sameWords('작게 시작한다', '크게 시작한다')).toBe(false);
    expect(sameWords('', '')).toBe(false);
    expect(sameWords('...', '?')).toBe(false);
  });

  it('keeps the first of each, and every picture', () => {
    expect(eachOnce([{ id: 1, words: SEA }, { id: 2, words: SEA }, { id: 3, words: SEA, photoId: 'p' }, { id: 4, words: '', photoId: 'q' }, { id: 5, words: '', photoId: 'r' }]).map(row => row.id)).toEqual([1, 3, 4, 5]);
  });

  it.each([['in the bubble', GroundSaves], ['on the line’s page', Page]] as const)('stands once %s', (_, Cards) => {
    const view = draw(<Cards locale="ko-KR" saves={[{ id: 'a', words: SEA }, { id: 'b', words: SEA }, { id: 'c', words: '다른 말' }]} />);
    expect([...view.querySelectorAll('[data-ground-save]')].map(card => card.getAttribute('data-ground-save'))).toEqual(['a', 'c']);
  });
});

it('a deleted source, or a chat with the same words, never hides one that can be opened', () => {
  const row = (id: string, over = {}) => ({ id, kind: 'inspiration', available: true, preview: SEA, ...over });
  expect(citedOnce([row('gone', { available: false }), row('chat', { kind: 'conversation' }), row('here'), row('again'), row('here')]).map(one => one.id)).toEqual(['here']);
});

describe('written again on another day', () => {
  it('is said when WAKA has no thought of its own, never in place of one', () => {
    expect(savedMoment(answer({ thought: undefined }))).toMatchObject({ kind: 'link', again: true, why: null });
    expect(savedMoment(answer())).toMatchObject({ kind: 'thought' });
    expect(savedMoment(answer({ thought: undefined, own: { words: '다른 말' } }))).not.toHaveProperty('again');
  });

  it('never says it of today, a link, a picture, or other words, and a line that joins them still leads', () => {
    const now = Date.parse('2026-12-28T03:00:00Z');
    expect(wroteBefore(SEA, earlier(), now)).toBe(true);
    expect(wroteBefore(SEA, earlier({ savedAt: '2026-12-28T02:00:00Z' }), now)).toBe(false);
    expect(wroteBefore(SEA, earlier({ kind: 'link' }), now)).toBe(false);
    expect(wroteBefore(SEA, earlier({ photoId: 'p' }), now)).toBe(false);
    expect(wroteBefore('다른 말', earlier(), now)).toBe(false);
    expect(savedMoment(answer({ outcome: 'link_with_why', link: { save: earlier(), why: '두 번 다 소리로 시작해요.' } } as Partial<SaveReaction>))).toMatchObject({ kind: 'link', why: '두 번 다 소리로 시작해요.' });
  });

  it('says the day in both languages, and nothing else', () => {
    expect(wroteThen(earlier(), 'ko-KR')).toMatch(/^2020년 10월 14일에도 이렇게 적었어요\.$/);
    expect(wroteThen(earlier(), 'en-US')).toBe('You wrote this on Oct 14, 2020, too.');
  });

  /* The sentence says the day; its row opens the earlier one itself (`kept-bubble.test.tsx`). */

  it('two different ones still meet, both standing', () => {
    const view = draw(<Page saves={[{ id: 'old', words: SEA }, { id: 'new', words: '다른 말' }]} locale="ko-KR" />);
    expect(view.querySelectorAll('[data-ground-save]')).toHaveLength(2);
    expect(view.querySelectorAll('.waka-line-light')).toHaveLength(1);
  });
});
