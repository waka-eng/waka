// @vitest-environment jsdom
/**
 * THE PROGRAM'S RECORDING OF A TALK, on the organizer's console (goal
 * `the-week-comes-home`, plan F3). Nothing can be sent before the organizer
 * says the speaker agreed; the start time counts to the second; a file that
 * cannot be read says so and sends nothing; taking it down is one press. The
 * sound sent is the exact shape the server counts bytes in. The same field
 * takes a transcript with times: only seconds and words are sent, never a name.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` (the server's side is proven in
 * `talk-recordings.db.test.ts`) and `OfflineAudioContext`, which jsdom does
 * not have. The converting after it, and the component, are the real ones.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { TalkRecording } from '../src/components/TalkRecording';
import { plainSound } from '../src/lib/talk-sound';
import { instantOfWallTime } from '../src/lib/words';

let host: HTMLDivElement, root: Root, calls: Array<[string, string, unknown]>, readable: boolean, words: Array<{ text: string; bySpeaker: boolean | null }> | null;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host); calls = []; readable = true;
  vi.stubGlobal('OfflineAudioContext', class { async decodeAudioData() { if (!readable) throw new Error('no'); return { numberOfChannels: 1, getChannelData: () => new Float32Array(16_000 * 2 + 500) }; } });
  words = null;
  vi.stubGlobal('fetch', vi.fn(async (path: string, init: RequestInit = {}) => {
    if (String(path).endsWith('/recording/lines')) return words ? Response.json({ lines: words }) : Response.json({ error: 'Not found' }, { status: 404 });
    calls.push([init.method ?? 'GET', String(path), init.body instanceof Blob ? init.body.size : init.body ? JSON.parse(String(init.body)) : undefined]);
    return String(path).endsWith('/recording') && init.method === 'POST' ? Response.json({ uploadUrl: 'https://store.test/x', headers: { 'Content-Type': 'audio/wav' } }, { status: 201 }) : Response.json({});
  }));
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });
const open = (there = false, speaker = '하늘봄 대표') => act(async () => root.render(<MemoryRouter><TalkRecording cohortId="c" momentId="m" there={there} starts="2027-01-24T10:00" speaker={speaker} timezone="Asia/Seoul" locale="ko-KR" /></MemoryRouter>));
const $ = <T extends HTMLElement>(selector: string) => host.querySelector<T>(selector)!;
const settle = () => act(async () => { await new Promise((done) => setTimeout(done, 20)); });
const choose = () => act(async () => {
  const input = $<HTMLInputElement>('input[type="file"]'), file = new File(['x'], 'talk.m4a', { type: 'audio/mp4' });
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new ArrayBuffer(1) });
  Object.defineProperty(input, 'files', { value: [file], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true }));
});
const time = (value: string) => act(async () => { const input = $<HTMLInputElement>('input[type="datetime-local"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true })); });

it('sends only after the speaker\'s yes, with the second the recorder was started', async () => {
  await open(); await choose(); await time('2027-01-24T10:03:27');
  const send = () => $<HTMLButtonElement>('[data-act="recording-send"]');
  expect(send().disabled).toBe(true);
  await act(async () => $('[data-act="speaker-yes"]').click());
  expect(send().disabled).toBe(false);
  await act(async () => send().click()); await settle();
  expect(calls).toEqual([
    ['POST', '/api/groups/c/moments/m/recording', { startedAt: '2027-01-24T01:03:27.000Z', seconds: 2, speakerSaidYes: true }],
    ['PUT', 'https://store.test/x', 44 + 2 * 32_000],
    ['POST', '/api/groups/c/moments/m/recording/arrived', {}],
  ]);
  expect($('[data-recording]').dataset.recording).toBe('in');
  /* Taking down requires two presses and explains the immediate effect. */
  await act(async () => $('[data-act="recording-down"]').click()); await settle();
  expect(host.querySelector('[data-recording-down-confirm]')).not.toBeNull();
  expect(calls.at(-1)![0]).not.toBe('DELETE');
  await act(async () => $('[data-act="confirm-recording-down"]').click()); await settle();
  expect(calls.at(-1)!.slice(0, 2)).toEqual(['DELETE', '/api/groups/c/moments/m/recording']);
  expect($('[data-recording]').dataset.recording).toBe('none');
  /* the next recording needs its own yes */
  expect($<HTMLInputElement>('[data-act="speaker-yes"]').checked).toBe(false);
});
it('a file it cannot read says so and sends nothing', async () => {
  readable = false; await open(); await choose(); await act(async () => $('[data-act="speaker-yes"]').click());
  await act(async () => $('[data-act="recording-send"]').click()); await settle();
  expect(calls).toEqual([]); expect($('[role="alert"]').textContent).toContain('보내지 못했어요');
});
const chooseText = (text: string, name = 'talk.md') => act(async () => {
  const input = $<HTMLInputElement>('input[type="file"]'), file = new File([text], name);
  Object.defineProperty(file, 'arrayBuffer', { value: async () => new TextEncoder().encode(text).buffer });
  Object.defineProperty(input, 'files', { value: [file], configurable: true }); input.dispatchEvent(new Event('change', { bubbles: true }));
});
it('a transcript goes in the same field, after the same yes, without who said it', async () => {
  await open(); await chooseText('### 00:12\n**하늘봄**: 작게 시작해요.\n'); await settle();
  await time('2027-01-24T10:03:27');
  const send = $<HTMLButtonElement>('[data-act="recording-send"]');
  expect(send.disabled).toBe(true);
  await act(async () => $('[data-act="speaker-yes"]').click()); await act(async () => send.click()); await settle();
  expect(calls).toEqual([['POST', '/api/groups/c/moments/m/recording/transcript', { startedAt: '2027-01-24T01:03:27.000Z', speakerSaidYes: true, lines: [{ from: 12, to: 46, text: '작게 시작해요.', bySpeaker: true }] }]]);
  expect($('[data-recording]').dataset.recording).toBe('in');
});
it('the organizer says which voice is the speaker, and no name goes with the words', async () => {
  await open(false, ''); await chooseText('00:01 Speaker 1\n작은 배로 시작했어요.\n00:30 Speaker 2\n얼마나 걸렸어요?\n00:40 Speaker 1\n일 년이요.\n'); await settle();
  const send = $<HTMLButtonElement>('[data-act="recording-send"]'), who = $<HTMLSelectElement>('[data-act="speaker-voice"]');
  await act(async () => $('[data-act="speaker-yes"]').click()); expect(send.disabled).toBe(true);
  expect([...who.options].map((one) => one.textContent)).toEqual(['연사 고르기', 'Speaker 1: 작은 배로 시작했어요.', 'Speaker 2: 얼마나 걸렸어요?']);
  await act(async () => { who.value = 'Speaker 1'; who.dispatchEvent(new Event('change', { bubbles: true })); });
  await act(async () => send.click()); await settle();
  expect((calls[0]![2] as { lines: Array<{ bySpeaker: boolean }> }).lines.map((line) => line.bySpeaker)).toEqual([true, false, true]);
  expect(JSON.stringify(calls)).not.toContain('Speaker 1');
});
it('one that names nobody says so, and goes without a guess', async () => {
  await open(); await chooseText('00:01 작은 배로 시작했어요.\n00:30 얼마나 걸렸어요?\n'); await settle();
  expect(host.querySelector('[data-act="speaker-voice"]')).toBeNull(); expect(host.textContent).toContain('누가 한 말인지');
  await act(async () => $('[data-act="speaker-yes"]').click()); await act(async () => $('[data-act="recording-send"]').click()); await settle();
  expect(JSON.stringify(calls)).not.toContain('bySpeaker');
});
it('one with no times is refused when it is chosen; one that says its own clock fills the time in', async () => {
  await open(); await chooseText('그냥 글이에요.', 'talk.txt'); await settle();
  expect($('[role="alert"]').textContent).toContain('시각이 없어서'); expect(calls).toEqual([]);
  expect($<HTMLButtonElement>('[data-act="recording-send"]').disabled).toBe(true);
  const said = (at: string) => JSON.stringify({ paragraphs: [{ timeFrom: at, timeTo: null, segments: [{ content: '작게 시작해요.', speaker: null }] }] });
  /* read the next evening: its clock is not the talk's */
  await chooseText(said('2027-01-25T11:00:00Z'), 'talk.json'); await settle();
  expect(host.querySelector('[role="alert"]')).toBeNull(); expect($<HTMLInputElement>('input[type="datetime-local"]').value).toBe('2027-01-24T10:00');
  await chooseText(said('2027-01-24T01:04:09Z'), 'talk.json'); await settle();
  expect($<HTMLInputElement>('input[type="datetime-local"]').value).toMatch(/^2027-01-24T10:04:09/); expect(host.textContent).toContain('첫 말이 나온 시각');
});
it('the sound is one channel, sixteen thousand a second, whole seconds', async () => {
  const left = new Float32Array(16_000 + 9).fill(0.5), right = new Float32Array(16_000 + 9).fill(-1.5);
  const { wav, seconds } = plainSound([left, right]);
  expect([seconds, wav.size]).toEqual([1, 44 + 32_000]);
  const bytes = await new Promise<ArrayBuffer>((done) => { const reader = new FileReader(); reader.onload = () => done(reader.result as ArrayBuffer); reader.readAsArrayBuffer(wav); });
  const view = new DataView(bytes);
  expect([view.getUint32(24, true), view.getUint16(22, true), view.getUint32(40, true), view.getInt16(44, true)]).toEqual([16_000, 1, 32_000, -16_383]);
  expect(() => plainSound([new Float32Array(100)])).toThrow();
});
it('a wall time may carry seconds', () => {
  expect(instantOfWallTime('2027-01-24T10:00:05', 'Asia/Seoul') - instantOfWallTime('2027-01-24T10:00', 'Asia/Seoul')).toBe(5000);
});
it('leads to choosing its words only while they can be read', async () => {
  await open(true); await settle();
  expect(host.querySelector('[data-act="choose-words"]')).toBeNull();
  await act(async () => root.unmount()); root = createRoot(host); words = [{ text: '작게 시작해요.', bySpeaker: true }];
  await open(true); await settle();
  expect($<HTMLAnchorElement>('[data-act="choose-words"]').getAttribute('href')).toBe('/cohort-console/c/c/lists?talk=m');
});
