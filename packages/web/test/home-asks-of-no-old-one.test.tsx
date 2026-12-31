// @vitest-environment jsdom
/**
 * HOME ASKS OF NO OLD INSPIRATION WHETHER IT STILL MATTERS (2026-12-29).
 *
 * A month after it was written, home asked "이 메모, 지금도 중요해요?" of anything:
 * a death, an illness, abuse, a wish to die. Age was all it went by, and no
 * list of words closes that, so nothing of theirs is lifted for that question.
 * What the agent picked and what WAKA reads are still asked, one at a time.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`, `lib/data`
 * (what is saved) and `lib/api` (what a mounted home asks for); `fetch`, an old
 * server that still offers every one of them, so a home that asks again by any
 * road fails here; `lib/api/principles` (the principles held); `lib/auth-context`
 * (a signed-in owner); and the canvas (`helpers/canvas-stub`). The dots, the
 * card and its answers are the shipped ones.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, closeOverlay, dataMockFrom, diveIntoReview, mountWorld, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { listClaims, listHarvest } from '../src/lib/api';
import { fetchPrincipleRead } from '../src/lib/api/principles';
import { t } from '../src/lib/locales';

/* Invented, every one. The last is an ordinary one: it is not asked about either. */
const OLD = vi.hoisted(() => [
  ['할머니가 새벽에 돌아가셨다. 아직 전화번호를 못 지우겠다.', 31], ['죽고 싶다', 45], ['검사 결과가 나왔다. 다음 주부터 병원에 다닌다.', 90],
  ['He threw the plate again. I said I fell.', 200], ['We lost the baby on a Tuesday.', 364], ['가게는 혼자 할 수 있는 만큼만.', 400],
].map(([text, daysAgo], at) => ({ id: `66666666-6666-4666-8666-66666666666${at}`, text: text as string, daysAgo: daysAgo as number })));
const FACTS = vi.hoisted(() => ({ inspirations: OLD }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), listClaims: vi.fn(), listHarvest: vi.fn(), createFeedback: vi.fn(async () => ({})), keepHarvest: vi.fn(async () => undefined),
  createInspiration: vi.fn(async (input: { text: string }) => ({ id: 'new-save', profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app', visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })), fetchHunch: vi.fn(async () => null) }));
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(), fetchPrincipleRead: vi.fn() }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/auth-context', async original => ({ ...await original<typeof import('../src/lib/auth-context')>(),
  useOptionalAuth: () => ({ status: 'authenticated', account: { id: 'account', email: 'owner@example.test' }, profile: { id: VIEWER_ID, name: 'Owner', type: 'human' }, profiles: [] }) }));

const claim = (n: number) => ({ id: `pattern-${n}`, statement: `You finish small things first, ${n}.`, status: 'active' as const, confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-08-01T00:00:00Z' });
const pick = { id: 'picked-1', text: 'Ship the smallest true thing.', tool: 'claude', createdAt: new Date().toISOString() };
const asked: string[] = [];
let world: MountedWorld;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); asked.length = 0;
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input instanceof Request ? input.url : input); asked.push(url);
    if (!url.includes('/inspiration-relevance')) return new Response('{}', { status: 404, headers: { 'content-type': 'application/json' } });
    return new Response(JSON.stringify({ items: OLD.map(row => ({ id: row.id, text: row.text, kind: 'note', createdAt: new Date(Date.now() - row.daysAgo * 86_400_000).toISOString(), sourceRevision: '1', reviewVersion: 0, memoryExcludedAt: null, reviewAfter: null, attachmentLabel: null, photoId: null, labelType: null })) }), { headers: { 'content-type': 'application/json' } });
  }));
  vi.mocked(fetchPrincipleRead).mockResolvedValue({ principles: [], status: { phase: 'ready', eligible: false } } as never);
  vi.mocked(listHarvest).mockResolvedValue([]); vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
});
afterEach(() => { world?.unmount(); vi.clearAllMocks(); vi.unstubAllGlobals(); });
const settle = async () => { await act(async () => { await new Promise(done => setTimeout(done, 330)); }); await world.step(5); };
const press = async (node: HTMLElement) => { await act(async () => node.click()); await settle(); };
const creature = () => world.container.querySelector<HTMLButtonElement>('.jar-char-press')!;
const button = (text: string) => [...world.container.querySelectorAll<HTMLButtonElement>('.waka-under button')].find(one => one.textContent?.trim() === text)!;
const card = () => world.container.querySelector('.jar-pick');
const ASKS = [t('ko-KR', 'worldInspirationReviewQuestion'), t('en-US', 'worldInspirationReviewQuestion')];
const lifted = () => { const says = document.body.textContent ?? ''; return ASKS.some(ask => says.includes(ask)) || OLD.some(row => card()?.textContent?.includes(row.text)); };

it('asks it of none of them, however old, whatever they say, and whatever a server offers', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(lifted()).toBe(false);
  /* round every line home has, and round again */
  for (let turn = 0; turn < 8; turn += 1) { await press(creature()); expect(lifted(), `press ${turn}`).toBe(false); expect(card(), 'a question came up with nothing waiting').toBeNull(); }
  for (const dot of [...world.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')]) if (dot.isConnected) { await press(dot); expect(lifted()).toBe(false); }
  expect(asked.filter(url => url.includes('/inspiration-relevance')), 'home went looking for one').toEqual([]);
}, 30_000);

it('asks what was picked, then what WAKA reads, and none of them between or after', async () => {
  vi.mocked(listHarvest).mockResolvedValue([pick] as never); vi.mocked(listClaims).mockResolvedValue({ claims: [claim(1), claim(2), claim(3), claim(4), claim(5)], more: false });
  world = await mountWorld(FACTS); await diveIntoReview(world.container, world.step);
  const seen: string[] = [];
  for (let turn = 0; turn < 9 && card(); turn += 1) { seen.push(card()!.textContent ?? ''); expect(lifted()).toBe(false); await press(world.container.querySelector<HTMLButtonElement>('.waka-under [data-answer="yes"]')!);
    /* What they kept is answered before WAKA asks of anything older (2026-12-31, `lib/save-first`). */
    if (!card()) for (let look = 0; look < 14 && !card(); look += 1) await press(creature()); }
  expect(seen[0]).toContain(pick.text); expect(seen[1]).toContain(claim(1).statement);
  expect(seen, 'five at the most, all of them these').toHaveLength(5);
  expect(asked.filter(url => url.includes('/inspiration-relevance'))).toEqual([]);
}, 30_000);

it('no part of home or what it draws holds the question; only a chat begun on it says it', () => {
  const src = resolve(__dirname, '../src');
  const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(one => one.isDirectory() ? files(join(dir, one.name)) : /\.tsx?$/.test(one.name) ? [join(dir, one.name)] : []);
  expect(files(src).filter(file => readFileSync(file, 'utf8').includes('worldInspirationReviewQuestion')).map(file => file.slice(src.length + 1))).toEqual(['lib/conversation-opening.ts']);
});

/* ═══ WHAT THE SITTING HELD, HELD STILL ═══ These were written on that
   question (2026-11 and 2026-12) and are about how home asks anything. */
it('wears the glasses only while it asks', async () => {
  vi.mocked(listClaims).mockResolvedValue({ claims: [claim(1)], more: false });
  world = await mountWorld(FACTS);
  const think = vi.spyOn((window as unknown as { wakaSim: () => { think(on: boolean): void } }).wakaSim(), 'think');
  await pressHomeBar(world.container, 'New inspiration'); await settle(); await closeOverlay(world.container); await settle();
  expect(think.mock.calls.some(([on]) => on), 'the glasses went on at rest').toBe(false);
  expect(card()).toBeNull();
  await diveIntoReview(world.container, world.step);
  expect(card()?.textContent).toContain(claim(1).statement); expect(think).toHaveBeenLastCalledWith(true);
  await press(button('Later'));
  expect(card()).toBeNull(); expect(think, 'the glasses stayed on').toHaveBeenLastCalledWith(false);
});
it('goes nowhere by itself after a press, from a question or from anything else (founder, 2026-12-30)', async () => {
  vi.mocked(listClaims).mockResolvedValue({ claims: [claim(1)], more: false });
  vi.mocked(fetchPrincipleRead).mockResolvedValue({ principles: [{ id: '11111111-1111-4111-8111-111111111111', statement: 'Mornings are for making.', status: 'accepted', source: 'authored', citedSignals: [], evidence: [] }], status: { phase: 'ready', eligible: true } } as never);
  world = await mountWorld(FACTS); await settle();
  const bubble = () => world.container.querySelector('.jar-char-bubble')?.textContent ?? '', stays = 'Mornings are for making.';
  const wait = async () => { await act(async () => { await new Promise(done => setTimeout(done, 6300)); }); await world.step(5); };
  await press(creature()); expect(card()).not.toBeNull();
  await wait(); expect(card(), 'the question left by itself').not.toBeNull();
  await press(creature()); expect(bubble()).toContain(stays);
  await wait(); expect(bubble(), 'it left by itself').toContain(stays);
}, 25_000);
it('says nothing where what waits cannot be read, and asks for it again at the next press', async () => {
  vi.mocked(listClaims).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ claims: [claim(1)], more: false });
  world = await mountWorld(FACTS); await settle();
  expect(world.container.textContent).not.toContain('Couldn’t load reviews');
  const before = vi.mocked(listClaims).mock.calls.length;
  await press(creature());
  expect(vi.mocked(listClaims).mock.calls.length, 'the press did not ask again').toBeGreaterThan(before);
  for (let turn = 0; turn < 4 && !card(); turn += 1) await press(creature());
  expect(card()?.textContent).toContain(claim(1).statement);
});
