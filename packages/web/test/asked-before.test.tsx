// @vitest-environment jsdom
/**
 * A QUESTION OF MONTHS AGO, ANSWERED BY SOMETHING THEY SAVED SINCE (2026-12-29).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data` (the
 * saves and the reading each case is about) and `lib/api` (what a mounted home asks
 * for); `lib/api/top-of-mind`'s reports and correction, to see what is sent and to make
 * one fail; `lib/auth-context` (a signed-in owner, in each language) and the canvas (`helpers/canvas-stub`).
 * The dots, the bubble, the page and the answer bar are the shipped ones. What may be
 * served at all is the server's (`asked-before.db.test.ts`).
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { actName } from './helpers/under-waka';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { listClaims } from '../src/lib/api';
import { correctAsked, markAskedSaid, reportLineMet, type ApiAsked } from '../src/lib/api/top-of-mind';
import type { Entry } from '../src/lib/data';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'sign', text: '간판 글씨가 하나 떨어진 채로 십 년째인 세탁소', daysAgo: 150 }, { id: 'bench', text: 'A bench by the canal.', daysAgo: 30 }] }));
const STATE = vi.hoisted(() => ({ locale: 'ko-KR', entries: [] as unknown[], more: {} as object }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS),
  loadTopOfMind: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: false, entries: STATE.entries, ...STATE.more }),
  loadTopOfMindVersion: async () => ({ id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: false, entries: STATE.entries, ...STATE.more }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(),
  reportLineMet: vi.fn(async () => undefined), markAskedSaid: vi.fn(async () => undefined), correctAsked: vi.fn(async () => undefined) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchHunch: vi.fn(async () => null), createFeedback: vi.fn(async () => ({})), listClaims: vi.fn(async () => ({ claims: [], more: false })), fetchUnsaidReaction: vi.fn(async () => null), fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })) }));
vi.mock('../src/lib/auth-context', async original => {
  const session = () => ({ status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human', preferredLocale: STATE.locale }, profiles: [], refresh: async () => undefined, signOut: async () => undefined });
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: session, useAuth: session };
});

const SAYS = {
  'ko-KR': { top: '요즘 드는 생각', in: '6월에 물어본 것', then: '6월에 WAKA가 물어본 말', opens: '그때 물어본 말 보기', notQuite: '조금 달라요', lead: '한 사람 목소리가 들릴 만큼 작은 자리를 찾고 있어요.', asks: '그 방을 비우면 뭐가 남아요?' },
  'en-US': { top: 'Top of Mind', in: 'Asked in June', then: 'WAKA asked in June', opens: 'See what I asked then', notQuite: 'Not quite', lead: 'You are after rooms small enough to hear one person.', asks: 'What stays when the room is empty?' },
} as const;
type Locale = keyof typeof SAYS;
const JUNE = new Date(new Date().getFullYear(), 5, 12, 12).toISOString();
const ASKED: ApiAsked = { id: 'old-question', askedAt: JUNE, question: '지금 동네에서 사라지면 제일 먼저 알아챌 글씨는 뭐예요?', sentence: '사라지면 제일 먼저 알아챌 글씨는, 세탁소 간판이었네요.',
  save: { id: 'sign', words: FACTS.inspirations[0]!.text, photoId: null, savedAt: new Date(Date.now() - 30 * 86_400_000).toISOString() }, span: '십 년째인 세탁소', next: '그 글자를 다시 달면 못 알아볼 수도 있어요?' };
const entry = (id: string, body: string, sortOrder: number) => ({ id, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1 }) as unknown as Entry;

let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  for (const mock of [reportLineMet, markAskedSaid, correctAsked]) vi.mocked(mock).mockReset().mockResolvedValue(undefined);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
async function settle(turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); } }
const open = async (locale: Locale, more: object = { questionReports: true, asked: ASKED }) => {
  Object.assign(STATE, { locale, more, entries: [entry('lead', SAYS[locale].lead, 0), entry('second', SAYS[locale].asks, 1)] }); world = await mountWorld(FACTS); await settle(); };
const $ = <E extends HTMLElement = HTMLElement>(query: string) => document.querySelector<E>(query);
const label = () => $('.jar-char-bubble .jar-char-bubble-of')?.textContent ?? null, words = () => $('.jar-char-bubble .jar-char-bubble-reading')?.textContent ?? null;
const dots = () => [...document.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];
const at = () => dots().findIndex(one => one.getAttribute('aria-current') === 'true');
const dot = async (index: number) => { await act(async () => dots()[index]!.click()); await settle(); };
const pressed = async (text: string) => { const found = [...document.querySelectorAll<HTMLButtonElement>('button,[role=menuitem]')].filter(one => actName(one) === text); expect(found.length, text).toBeGreaterThan(0); await act(async () => found.at(-1)!.click()); await settle(); };
const page = () => $('.waka-over--line');

describe.each<Locale>(['ko-KR', 'en-US'])('what answered it, on home (%s)', locale => {
  const S = SAYS[locale];
  it('stands on the dot behind the first, named by its month, and home still opens on their top of mind', async () => {
    await open(locale); expect([at(), label(), words()]).toEqual([0, S.top, S.lead]); expect(dots()).toHaveLength(3); expect(markAskedSaid).not.toHaveBeenCalled();
    await dot(1); expect([label(), words()]).toEqual([S.in, ASKED.sentence]);
    expect($('.jar-char-bubble')!.textContent, 'nothing of the inspiration or the question on home').not.toContain(ASKED.question);
    expect($('.jar-char-bubble [data-ground-save]')).toBeNull();
  });
  it('opens the question with its month, what answered it with those words lit, the sentence, and the next question', async () => {
    await open(locale); await dot(1); await pressed(S.opens);
    const column = [...page()!.querySelectorAll('.waka-line-asked,.waka-line-from,.waka-line-said')].map(node => node.classList[0]);
    expect(column).toEqual(['waka-line-said', 'waka-line-asked', 'waka-line-from']);
    expect($('.waka-line-asked')!.textContent).toBe(S.then + ASKED.question);
    expect($('.waka-line-from')!.dataset.groundSave).toBe('sign'); expect($('.waka-line-from .waka-lit')!.textContent).toBe(ASKED.span);
    expect($('.waka-line-said')!.textContent).toBe(ASKED.sentence); expect($('.waka-line-ask')!.textContent).toBe(ASKED.next);
  });
});

describe('it is said, and put right', () => {
  it('says it was said once it has stood in front of them, and not before', async () => {
    await open('ko-KR'); await dot(1); expect(markAskedSaid).not.toHaveBeenCalled();
    await settle(20); expect(vi.mocked(markAskedSaid).mock.calls).toEqual([['old-question']]);
  });
  const answer = async (text: string) => {
    await dot(1); await pressed(SAYS['ko-KR'].opens); await act(async () => page()!.querySelector<HTMLButtonElement>('.chat-bar [aria-haspopup]')!.click()); await settle(3); await pressed(SAYS['ko-KR'].notQuite);
    expect(page()).toBeNull(); expect(words()).toBe(ASKED.sentence);
    const field = $<HTMLInputElement>('.waka-home-bar-answer-field')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, text); field.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => $<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
  };
  it('takes "Not quite" in their words, which stand in its place with the old ones crossed out', async () => {
    await open('ko-KR'); await answer('세탁소보다 그 옆 열쇠집이에요.');
    expect(correctAsked).toHaveBeenCalledWith('old-question', ASKED.sentence, '세탁소보다 그 옆 열쇠집이에요.');
    expect($('.jar-char-bubble')!.textContent).toContain('세탁소보다 그 옆 열쇠집이에요.'); expect($('.jar-char-bubble del')!.textContent).toContain(ASKED.sentence);
  });
  it('gives their words back when they did not go', async () => {
    vi.mocked(correctAsked).mockRejectedValue(new Error('offline')); await open('ko-KR'); await answer('열쇠집이에요.');
    expect($<HTMLInputElement>('.waka-home-bar-answer-field')!.value).toBe('열쇠집이에요.');
  });
  it('once put right, asks nothing written for the sentence they crossed out', async () => {
    await open('ko-KR', { questionReports: true, asked: { ...ASKED, closer: '열쇠집이에요.' } }); await dot(1); await pressed(SAYS['ko-KR'].opens);
    expect($('.waka-line-said')!.textContent).toBe('열쇠집이에요.'); expect($('.waka-line-bubble > .waka-reading-old')!.textContent).toBe(ASKED.sentence); expect($('.waka-line-ask')).toBeNull();
  });
});

describe('beside what else home says today', () => {
  it('is not there while one of today\'s lines says it, or asks that question, already', async () => {
    await open('ko-KR', { questionReports: true, asked: { ...ASKED, closer: SAYS['ko-KR'].lead } }); expect(dots()).toHaveLength(2);
    world!.unmount(); await open('ko-KR', { questionReports: true, asked: { ...ASKED, question: SAYS['ko-KR'].asks } }); expect(dots()).toHaveLength(2);
  });
});

describe('a question about the same sentence', () => {
  it('waits for another day', async () => {
    const claim = { id: 'c', statement: ASKED.sentence, status: 'active', confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-12-01T00:00:00Z' };
    vi.mocked(listClaims).mockResolvedValue({ claims: [claim], more: false } as never); await open('ko-KR'); expect(dots()).toHaveLength(3);
    world!.unmount(); vi.mocked(listClaims).mockResolvedValue({ claims: [{ ...claim, statement: '새 연필보다 짧아진 연필을 아껴요.' }], more: false } as never); await open('ko-KR');
    /* and a question of the reading waits for the pattern: home asks one thing (`one-ask.test`) */
    const all: string[] = []; for (let at = 0; at < dots().length; at += 1) { await dot(at); all.push($('.jar-char-bubble')!.textContent!); }
    expect(all.filter(one => one.includes('새 연필보다')), all.join(' / ')).toHaveLength(1); expect(all.join()).toContain(ASKED.sentence); expect(all.join()).not.toContain(SAYS['ko-KR'].asks); expect(dots()).toHaveLength(3);
    vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
  });
});

describe('a no to its sentence', () => {
  it('keeps it off home, though a reading that landed since still brings it', async () => {
    const claim = { id: 'c', statement: ASKED.sentence, status: 'active', confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-12-01T00:00:00Z' };
    for (const [no, stand] of [['no', 2], ['yes', 3]] as const) {
      vi.mocked(listClaims).mockResolvedValue({ claims: [claim], more: false } as never); await open('ko-KR', { questionReports: true, asked: null }); expect(dots()).toHaveLength(2); await dot(1);
      vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false }); STATE.more = { questionReports: true, asked: ASKED };
      await act(async () => $<HTMLButtonElement>(`[data-answer="${no}"]`)!.click()); await settle(20); await act(async () => { window.dispatchEvent(new Event('focus')); }); await settle();
      expect(dots(), no).toHaveLength(stand); world!.unmount(); localStorage.clear(); sessionStorage.clear();
    }
  });
});

describe('most days', () => {
  it('there is no such dot, and nothing is told of a question, unless the server keeps them', async () => {
    await open('ko-KR', {}); expect(dots()).toHaveLength(2); await dot(1); await settle(25); expect(reportLineMet).not.toHaveBeenCalled();
  });
  it('a question that really stood in front of them is told once, and a line that states is not', async () => {
    await open('ko-KR', { questionReports: true, asked: null }); await settle(25); expect(reportLineMet).not.toHaveBeenCalled();
    await dot(1); expect(words()).toBe(SAYS['ko-KR'].asks); await settle(25); await dot(0); await dot(1); await settle(25);
    expect(vi.mocked(reportLineMet).mock.calls).toEqual([['second', 'seen']]);
  });
});
