// @vitest-environment jsdom
/**
 * WHAT WAKA SAYS BY ITSELF COMES AS IT IS READ, ON A MEMO AND AT HOME (founder, 2026-12-30:
 * "not show the full message from 0 to 1"; docs/six-laws.md, Law 6). The page stands first, then
 * WAKA, then its words, and nothing that was there moves. Painful, heard before, quick, or with
 * less motion asked for, it stands whole.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `lib/api`: only the two reads an opened memo makes, so an
 * answer comes when a test says so. `lib/cohort-membership`: nobody here is in a cohort. `matchMedia`
 * says whether less motion is asked for. `helpers/canvas-stub` draws WAKA on a canvas that is not
 * there, and `helpers/whole-words` holds both languages. Timers are faked so a slow read is slow without waiting. Every line is invented.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { creatureLayer } from '../src/canvas/creature-layer';
import { ComesIn } from '../src/components/BreathWords';
import { SaveBecame } from '../src/components/SaveBecame';
import { UntilDrawn } from '../src/components/UntilDrawn';
import { forgetHeard } from '../src/lib/answer-comes';
import { installCanvasStub } from './helpers/canvas-stub';
import './helpers/whole-words';

const reads = vi.hoisted(() => ({ reaction: vi.fn(), close: vi.fn() }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), fetchSaveReaction: () => reads.reaction(), fetchCloseSaves: () => reads.close() }));
vi.mock('../src/lib/cohort-membership', () => ({ inACohort: async () => false }));

const LINE = '가마도 오븐도 모두 잠든 시간에 켜져요. 아무도 안 보는 시간에 시작하는 사람을 자꾸 눈여겨보네요.';
const OLDER = { id: 'oven', words: '새벽 세 시에 오븐을 켜는 빵집', photoId: null, savedAt: '2026-11-02T00:00:00Z' };
let host: HTMLElement, root: Root, lessMotion = false;
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
beforeEach(() => {
  installCanvasStub(); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; forgetHeard(); lessMotion = false;
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduced-motion') && lessMotion, media: query, addEventListener() {}, removeEventListener() {} }));
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  reads.close.mockReset().mockResolvedValue([]); reads.reaction.mockReset();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.unstubAllGlobals(); });

/** A memo is opened, and the server takes this long to say `answer`. */
async function opened(ms: number, theirs = '작게 시작하고 매일 고친다', answer: object = { phase: 'ready', outcome: 'link_with_why', link: { save: OLDER, why: LINE }, ask: null }) {
  reads.reaction.mockImplementation(() => new Promise(done => { setTimeout(() => done(answer), ms); }));
  await act(async () => root.render(<SaveBecame key={`${ms} ${theirs}`} id="memo" profileId="me" locale="ko-KR" theirs={theirs} onAsk={() => undefined} onOpen={() => undefined} onSomebody={() => undefined} saved={'help' in answer} />));
  await wait(ms + 1); await wait(1);
}
const section = () => host.querySelector<HTMLElement>('.waka-became'), line = () => host.querySelector('.waka-became-says .jar-char-bubble-reading');
const pieces = () => [...host.querySelectorAll<HTMLElement>('.waka-became-says .chat-piece')];

it('a slow read is said a few words at a time, all of it laid out from the first', async () => {
  await opened(2600);
  expect(section()!.hasAttribute('data-comes')).toBe(true);
  expect(line()!.textContent, 'a word was lost').toBe(LINE);
  const at = pieces().map(piece => Number(piece.dataset.at));
  expect(at.length).toBeGreaterThan(2); expect(at[0]).toBe(0); expect(at).toEqual([...at].sort((a, b) => a - b));
  expect(host.querySelector('.waka-became-waka'), 'nobody is saying it').not.toBeNull();
  /* The same words stay: nothing is drawn again as it ends. */
  const words = pieces(); await wait(12_000); expect(pieces()).toEqual(words);
});

it('is said aloud once, whole, and in one piece', async () => {
  await opened(2600);
  const ear = () => [...host.querySelectorAll('[role="status"], [aria-live]')];
  expect(ear().map(one => one.textContent), 'a place that arrives full is silence').toEqual(['']);
  await wait(100); expect(ear().map(one => one.textContent)).toEqual([LINE]);
  expect(line()!.querySelector('[role="text"]')?.textContent, 'the sentence is a stop for every piece').toBe(LINE);
  await wait(9_000); expect(ear(), 'a second copy for a finger to land on').toHaveLength(0);
});

it('stands whole when it is as quick as the page, was heard before, or less motion is asked for', async () => {
  await opened(120); expect(line()!.textContent).toBe(LINE); expect(pieces()).toHaveLength(0);
  await opened(2600); expect(pieces(), 'said a second time').toHaveLength(0);
  forgetHeard(); lessMotion = true; await opened(2601);
  expect(pieces()).toHaveLength(0); expect(section()!.hasAttribute('data-late'), 'no soft fade').toBe(true);
});

it('stands whole under something painful, and the way to somebody is never held back', async () => {
  await opened(2600, '요즘 너무 힘들어'); expect(line()!.textContent).toBe(LINE); expect(pieces()).toHaveLength(0);
  await opened(2602, '작게 시작하고', { phase: 'none', help: 'any' });
  expect(host.querySelector('.waka-became-helps button')).not.toBeNull(); expect(section()!.hasAttribute('data-comes')).toBe(false);
});

it('at home a line that came by itself is said once, and stands when it is seen again', async () => {
  await act(async () => root.render(<ComesIn key="a" text={LINE} />)); expect(host.querySelectorAll('.chat-piece').length).toBeGreaterThan(2); expect(host.textContent).toBe(LINE);
  await act(async () => root.render(<ComesIn key="b" text={LINE} />)); expect(host.querySelectorAll('.chat-piece')).toHaveLength(0); expect(host.textContent).toBe(LINE);
  forgetHeard(); await act(async () => root.render(<ComesIn key="c" text={LINE} theirs="요즘 너무 힘들어" />)); expect(host.querySelectorAll('.chat-piece')).toHaveLength(0);
});

it('the waiting screen’s WAKA stays until home’s own is drawn, and goes in that moment', async () => {
  await act(async () => root.render(<div className="jar"><UntilDrawn /><canvas id="world" /></div>));
  await wait(900); expect(host.querySelector('.waka-until-drawn .waka-companion'), 'its thought stood over nobody').not.toBeNull();
  const layer = creatureLayer(host.querySelector<HTMLCanvasElement>('#world')!);
  await act(async () => { layer.begin(195, 332, 120, 0, 0); });
  expect(host.querySelector('.waka-until-drawn'), 'two of them').toBeNull(); layer.dispose();
});

it('and goes by itself if home’s own never says so', async () => {
  await act(async () => root.render(<div className="jar"><UntilDrawn /></div>)); await wait(3_100);
  expect(host.querySelector('.waka-until-drawn')).toBeNull();
});

/* jsdom lays nothing out: what holds the page still is written in the sheets, and was measured on film. */
const css = (name: string) => readFileSync(resolve(__dirname, `../src/styles/${name}.css`), 'utf8');
it('nothing already there moves for it', () => {
  const opened = css('opened');
  // The stable reserved frame replaced the old data-has gate, which hid
  // existing content until unrelated AI or text responded.
  expect(opened, 'their words must remain at the top beside a picture').toMatch(/\[data-beside\] > \.waka-note-two \{ align-items: start; \}/);
  expect(opened, 'the picture or words must not disappear while a response is pending').not.toMatch(/\[data-(?:has|measuring)\][^{]*\{[^}]*visibility:\s*hidden/);
  expect(opened, 'decoded pixels must not resize or animate the reserved frame').toMatch(/\.waka-note-picture-open > img \{[^}]*position: absolute;[^}]*width: 100%; height: 100%;[^}]*transition: none;/);
  const photos = [...css('chat').matchAll(/\.chat-attachment-photos(?:\[data-cols="\d"\])? \{([^}]*)\}/g)].map(rule => rule[1]!.replace(/\/\*[\s\S]*?\*\//g, ''));
  expect(photos.length).toBeGreaterThan(3);
  for (const rule of photos) expect(rule, 'a picture not there yet takes no room').not.toMatch(/(?<!-)width:[^;]*%/);
});
