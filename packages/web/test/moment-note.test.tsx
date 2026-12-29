// @vitest-environment jsdom
/**
 * THE MOMENT'S NOTE, ON THE PHONE (goal `the-week-comes-home`, task E2):
 * typing is kept on the phone at once and sent a beat later; with the
 * network cut it waits and the phone's copy is what opens next time;
 * "Keep this line" marks exactly the line under the caret and lights it;
 * with nothing typed it still keeps one (the time); export is one link; a
 * tap during Korean composition keeps the syllable being typed. Writes go
 * in order (a slow older write never lands after a newer one); a mark made
 * with no network waits on the phone and is sent once when it returns; a
 * mark the server refuses is said plainly.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: the three note calls in
 * `lib/api/notes` answer from an in-memory server so "the network is cut"
 * and "this write is slow" can be said (`ApiError` from `lib/api/http` is
 * the real class); `noteExportPath`, the line arithmetic and the phone's storage
 * are real. Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ up: true, text: null as string | null, marks: [] as Array<[number, number]>, puts: 0,
  ids: [] as string[], at: [] as Array<string | undefined>, refuse: 0, slow: null as null | Promise<void> }));
vi.mock('../src/lib/api/notes', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/notes')>(),
  readMomentNote: async () => {
    if (!server.up) throw new TypeError('Failed to fetch');
    return server.text === null ? null : { id: 'note-1', momentId: 'm-1', text: server.text, updatedAt: '', marks: [] };
  },
  writeMomentNote: async (_momentId: string, text: string) => {
    if (!server.up) throw new TypeError('Failed to fetch');
    const slow = server.slow; server.slow = null;
    if (slow) await slow;
    server.text = text; server.puts += 1;
    return { id: 'note-1', momentId: 'm-1', text, updatedAt: '', marks: [] };
  },
  markNoteLines: async (_id: string, mark: { lineStart: number; lineEnd: number; expected?: string; clientMarkId?: string; markedAt?: string }) => {
    if (!server.up) throw new TypeError('Failed to fetch');
    if (server.refuse) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: server.refuse, message: 'refused' }); }
    const onServer = (server.text ?? '').split('\n').slice(mark.lineStart, mark.lineEnd + 1).join('\n').trim();
    if (mark.expected !== undefined && onServer !== mark.expected) throw new Error('the phone and the server disagree');
    if (mark.clientMarkId && server.ids.includes(mark.clientMarkId)) return { inspirationId: 'again', text: '' };
    if (mark.clientMarkId) server.ids.push(mark.clientMarkId);
    server.at.push(mark.markedAt);
    server.marks.push([mark.lineStart, mark.lineEnd]);
    return { inspirationId: `save-${server.marks.length}`, text: '' };
  },
}));

import { MomentNote, NOTE_AGAIN_MS, NOTE_SEND_PAUSE_MS } from '../src/components/MomentNote';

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
  /* "Save this moment" reveals once the field is touched, without layout shift. */
  expect(host.querySelector('[data-act="mark"]')).toBeNull();
  await act(async () => { field().focus(); });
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
  /* and it says when it was pressed, so a talk's recording is read at the right second (F3) */
  expect(server.at.length).toBeGreaterThan(0); expect(server.at.every((at) => Number.isFinite(Date.parse(at ?? '')))).toBe(true);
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

it('a slow older write never lands after the mark\'s newer one', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await open();
  await type('A 첫 줄 old');
  let release!: () => void;
  server.slow = new Promise((done) => { release = done; });
  await act(async () => { vi.advanceTimersByTime(NOTE_SEND_PAUSE_MS); });
  await type('A 첫 줄 old\nB 새 줄 new');
  field().setSelectionRange(field().value.length, field().value.length);
  await act(async () => host.querySelector<HTMLElement>('[data-act="mark"]')!.click());
  await act(async () => { release(); });
  await settle();
  expect(server.text).toBe('A 첫 줄 old\nB 새 줄 new');
  expect(server.marks).toEqual([[1, 1]]);
});

it('a mark made with no network waits on the phone and is sent once when it returns', async () => {
  await open();
  await type('강의 talk\n이 줄 keep this');
  server.up = false;
  field().setSelectionRange(field().value.length, field().value.length);
  await press('mark');
  expect(server.marks).toEqual([]);
  expect(host.querySelector('[data-note-waiting]')).not.toBeNull();
  server.up = true;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await settle();
  expect(server.marks).toEqual([[1, 1]]);
  expect(host.querySelector('[data-kept]')).not.toBeNull();
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await settle();
  expect(server.marks).toEqual([[1, 1]]);
});

it('a mark the server refuses is said plainly and not sent again', async () => {
  await open();
  await type('너무 긴 줄 too long');
  server.refuse = 413;
  await press('mark');
  expect(host.querySelector('[data-not-kept]')?.textContent).toBe('이 줄은 저장되지 않았어요');
  server.refuse = 0;
  await act(async () => { window.dispatchEvent(new Event('online')); });
  await settle();
  expect(server.marks).toEqual([]);
});

it('a server in trouble is not called the network, and the note goes when it is well, with nobody typing', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  try {
    await act(async () => root.render(<MomentNote scope={scope} momentId="m-1" locale="ko-KR" />));
    server.up = false;
    await act(async () => { const area = host.querySelector('textarea')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(area, '기다리는 메모'); area.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => { await vi.advanceTimersByTimeAsync(NOTE_SEND_PAUSE_MS); });
    expect(host.querySelector('[data-note-waiting]')?.textContent).toBe('아직 못 보냈어요. 알아서 다시 보낼게요.');
    server.up = true;
    await act(async () => { await vi.advanceTimersByTimeAsync(NOTE_AGAIN_MS); });
    expect(server.text).toBe('기다리는 메모');
    expect(server.puts).toBe(1);
    expect(host.querySelector('[data-note-waiting]')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(NOTE_AGAIN_MS * 4); });
    expect(server.puts, 'it goes on sending').toBe(1);
  } finally { vi.useRealTimers(); }
});

/* REHEARSED (2026-12-28): a line made public said nothing of it until the page
   was opened again. The talk is told when a line has LANDED, never at the press. */
it('says a line has landed, and whether it was made public, only once the server has it', async () => {
  const landed: boolean[] = [];
  const draw = async (inCohort: boolean) => { await act(async () => root.render(<MomentNote scope={scope} momentId="m-1" locale="ko-KR" inCohort={inCohort} onLanded={(is) => landed.push(is)} />)); await settle(); };
  await draw(true);
  await type('막차 놓친 사람이 the map을 제일 잘 안다');
  server.up = false;
  await press('mark');
  expect(landed).toEqual([]);
  server.up = true;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(landed).toEqual([true]);
  await draw(false);
  await type('다른 줄 another line');
  await press('mark');
  expect(landed).toEqual([true, false]);
});
