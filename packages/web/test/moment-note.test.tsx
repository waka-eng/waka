// @vitest-environment jsdom
/**
 * THE MOMENT'S NOTE, ON THE PHONE (goal `the-week-comes-home`, task E2):
 * typing is kept on the phone at once and sent a beat later; with the
 * network cut it waits and the phone's copy is what opens next time;
 * "Keep this line" marks exactly the line under the caret and lights it;
 * with nothing typed it still keeps one (the time); export is one link; a
 * tap during Korean composition keeps the syllable being typed.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: the three note calls in
 * `lib/api/notes` answer from an in-memory server so "the network is cut"
 * can be said; `noteExportPath`, the line arithmetic and the phone's storage
 * are real. Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ up: true, text: null as string | null, marks: [] as Array<[number, number]>, puts: 0 }));
vi.mock('../src/lib/api/notes', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/notes')>(),
  readMomentNote: async () => {
    if (!server.up) throw new TypeError('Failed to fetch');
    return server.text === null ? null : { id: 'note-1', momentId: 'm-1', text: server.text, updatedAt: '', marks: [] };
  },
  writeMomentNote: async (_momentId: string, text: string) => {
    if (!server.up) throw new TypeError('Failed to fetch');
    server.text = text; server.puts += 1;
    return { id: 'note-1', momentId: 'm-1', text, updatedAt: '', marks: [] };
  },
  markNoteLines: async (_id: string, lineStart: number, lineEnd: number) => {
    server.marks.push([lineStart, lineEnd]);
    return { inspirationId: `save-${server.marks.length}`, text: '' };
  },
}));

import { MomentNote, NOTE_SEND_PAUSE_MS } from '../src/components/MomentNote';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  Object.assign(server, { up: true, text: null, marks: [], puts: 0 });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); });

const settle = async () => { for (let i = 0; i < 10; i += 1) await act(async () => { await Promise.resolve(); }); };
const open = async () => { await act(async () => root.render(<MomentNote scope={scope} momentId="m-1" locale="ko-KR" />)); await settle(); };
const field = () => host.querySelector<HTMLTextAreaElement>('textarea')!;
const type = async (value: string) => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), value);
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
};
const press = async (act_: string) => { await act(async () => host.querySelector<HTMLElement>(`[data-act="${act_}"]`)!.click()); await settle(); };

it('sends a beat after typing stops, marks the line under the caret, lights only it, and offers export', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await open();
  await type('첫 talk notes\n작은 팀이 big company보다 빨리 배운다\nnot this line 이건 아님');
  expect(server.puts).toBe(0);
  await act(async () => { vi.advanceTimersByTime(NOTE_SEND_PAUSE_MS); });
  await settle();
  expect(server.puts).toBe(1);
  expect(server.text).toContain('빨리 배운다');

  const caret = '첫 talk notes\n작은'.length;
  field().setSelectionRange(caret, caret);
  await press('mark');
  expect(server.marks).toEqual([[1, 1]]);
  expect(host.querySelector('[data-kept]')?.textContent).toBe('저장했어요');
  expect([...host.querySelectorAll('[data-lit] li')].map((li) => li.textContent)).toEqual(['작은 팀이 big company보다 빨리 배운다']);
  expect(host.querySelector<HTMLAnchorElement>('[data-act="export"]')!.getAttribute('href')).toBe('/api/notes/note-1/export');
  expect(host.querySelector<HTMLAnchorElement>('[data-act="export"]')!.hasAttribute('download')).toBe(true);
});

it('with nothing typed, a press still keeps one: the time', async () => {
  await open();
  await press('mark');
  expect(server.text).toBe('');
  expect(server.marks).toEqual([[0, 0]]);
});

it('with the network cut the note stays on the phone, and the phone\'s copy opens next time and is sent', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  server.text = '서버 copy';
  await open();
  expect(field().value).toBe('서버 copy');
  server.up = false;
  await type('지하 강의실 note, no signal');
  await act(async () => { vi.advanceTimersByTime(NOTE_SEND_PAUSE_MS); });
  await settle();
  expect(host.querySelector('[data-note-waiting]')).not.toBeNull();
  expect(server.text).toBe('서버 copy');

  await act(async () => root.unmount());
  root = createRoot(host);
  server.up = true;
  await open();
  expect(field().value).toBe('지하 강의실 note, no signal');
  expect(server.text).toBe('지하 강의실 note, no signal');
});

it('a tap while Korean is still being composed keeps the syllable on screen', async () => {
  await open();
  await type('첫 줄\n빨리 배');
  /* the browser shows "배운" while composing; no change event has fired yet */
  await act(async () => { field().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); });
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), '첫 줄\n빨리 배운');
  field().setSelectionRange(field().value.length, field().value.length);
  await press('mark');
  expect(server.text).toBe('첫 줄\n빨리 배운');
  expect(server.marks).toEqual([[1, 1]]);
  expect(field().value).toBe('첫 줄\n빨리 배운');
});
