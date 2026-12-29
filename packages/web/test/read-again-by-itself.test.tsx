// @vitest-environment jsdom
/**
 * WHAT COULD NOT BE READ IS READ AGAIN, WITH NOBODY PRESSING (2026-12-29).
 *
 * Found by walking with the network gone for a moment: what was saved went
 * again by itself, and every page that had come to READ something stood on
 * "Try again" with the network back.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): global `fetch`, which is the network
 * that comes and goes, and timers. The pages, their reads and the clock run.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ConversationsOverlay } from '../src/components/ConversationsOverlay';
import { PrinciplesGround } from '../src/components/PrinciplesGround';
import { PrinciplesOverlay } from '../src/components/PrinciplesOverlay';
import { SavesOverlay } from '../src/components/SavesOverlay';
import { WeekSaid } from '../src/components/WeekSaid';
import { Days } from '../src/pages/Days';
import PublicProfile from '../src/pages/PublicProfile';
import { ArchiveRecorderProvider } from '../src/lib/archive-recorder';
import { cohortSeat, seatSeen } from '../src/lib/cohort-membership';
import { writeProfileText } from '../src/lib/profile-storage';
import { t, writeStoredLocale } from '../src/lib/locales';

let root: Root, host: HTMLDivElement, down: 'gone' | 500 | null;
const none = () => undefined;
const scope = { accountId: 'a', profileId: 'p' };
const read = vi.fn(async () => {
  if (down === 'gone') throw new TypeError('gone');
  if (down) return new Response('{"error":"x"}', { status: down, headers: { 'content-type': 'application/json' } });
  return Response.json({ profileId: 'p', generationEnabled: true, conversations: [], days: [], zone: 'UTC', signals: [], principles: [], inspirations: [], total: 0, categories: [], reading: null, line: null, tonight: null, enough: true, items: [],
    profile: { name: '서우', handle: 'seowoo' }, topOfMind: { entries: [] } });
});
beforeEach(() => {
  vi.useFakeTimers(); vi.stubGlobal('fetch', read); read.mockClear(); localStorage.clear(); writeStoredLocale('ko-KR');
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  Element.prototype.scrollIntoView ??= none;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

const pages: Array<[string, () => ReactElement, Parameters<typeof t>[1]]> = [
  ['days', () => <Days />, 'worldDaysFail'],
  ['a public page', () => <PublicProfile />, 'publicProfileFailedTitle'],
  ['the ground', () => <PrinciplesGround locale="ko-KR" profileId="p" />, 'worldGroundFailed'],
  ['chats', () => <ConversationsOverlay locale="ko-KR" profileId="p" onBack={none} onOpen={none} />, 'worldChatHistoryFailed'],
  ['principles', () => <PrinciplesOverlay locale="ko-KR" profileId="p" onBack={none} />, 'worldPrinciplesFailed'],
  ['saves', () => <ArchiveRecorderProvider><SavesOverlay locale="ko-KR" profileId="p" scope={scope} onBack={none} /></ArchiveRecorderProvider>, 'worldInspirationsFail'],
];
const flat = (s: string) => s.replace(/\s+/g, '');
it.each(pages)('%s: says so, keeps saying so while it asks again, and is there when it can be', async (_name, page, key) => {
  down = 500;
  await act(async () => root.render(<MemoryRouter initialEntries={['/@seowoo']}><Routes><Route path="/:handle" element={page()} /></Routes></MemoryRouter>));
  await wait(10);
  const says = () => flat(document.body.textContent ?? '').includes(flat(t(key === 'worldDaysFail' ? 'en-US' : 'ko-KR', key)));
  expect(says()).toBe(true);
  down = 'gone'; const before = read.mock.calls.length;
  await wait(4_000);
  expect(read.mock.calls.length, 'asked again with nobody pressing').toBeGreaterThan(before);
  expect(says(), 'the page does not blink while it asks').toBe(true);
  down = null;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await wait(10);
  expect(says(), 'the network returning is enough').toBe(false);
});
it('what there is to say about the week is asked for again', async () => {
  down = 'gone';
  await act(async () => root.render(<MemoryRouter><WeekSaid cohortId="c" profileId="p" locale="ko-KR" /></MemoryRouter>));
  await wait(2_100); const before = read.mock.calls.length;
  await wait(8_000);
  expect(read.mock.calls.length).toBeGreaterThan(before);
});
it('nothing is asked while nobody is looking', async () => {
  down = 'gone';
  await act(async () => root.render(<MemoryRouter><Days /></MemoryRouter>)); await wait(10);
  const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'); const before = read.mock.calls.length;
  await wait(600_000);
  expect(read.mock.calls.length).toBe(before);
  hidden.mockRestore(); down = null;
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  expect(read.mock.calls.length).toBeGreaterThan(before);
});
it('a phone told "later" still knows its week', async () => {
  writeProfileText(scope, 'weekSeat', JSON.stringify({ id: 'c', timezone: 'Asia/Seoul', moments: [] }));
  vi.stubGlobal('fetch', async () => new Response('{"error":"x"}', { status: 429, headers: { 'content-type': 'application/json' } }));
  expect((await cohortSeat(scope))?.id).toBe('c');
  expect(seatSeen(scope)?.id).toBe('c');
});
