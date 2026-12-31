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
 * mark the server refuses is said plainly. Since 2026-12-29: no older text
 * lands after a newer one, and nothing typed is wiped by a late answer.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: the three note calls in
 * `lib/api/notes` answer from an in-memory server so "the network is cut"
 * and "this write is slow" can be said, `Date.now` once, for a minute passed (`ApiError` from `lib/api/http` is
 * the real class); `noteExportPath`, the line arithmetic and the phone's storage
 * are real. Words mix Korean and English.
 */
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ up: true, text: null as string | null, marks: [] as Array<[number, number]>, puts: 0,
  day: '', ids: [] as string[], at: [] as Array<string | undefined>, refuse: 0, slow: null as null | Promise<void>, reading: null as null | Promise<void>, sent: [] as string[] }));
vi.mock('../src/lib/api/notes', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/notes')>(),
  readMomentNote: async () => {
    if (server.reading) await server.reading;
    if (!server.up) throw new TypeError('Failed to fetch');
    return server.text === null ? null : { id: 'note-1', momentId: 'm-1', text: server.text, updatedAt: server.day, marks: [] };
  },
  writeMomentNote: async (_momentId: string, { text, was }: { text: string; was: string }) => {
    if (!server.up) throw new TypeError('Failed to fetch');
    const slow = server.slow; server.slow = null;
    if (slow) await slow;
    if (server.text !== null && server.text !== text && server.text !== was) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 409, message: 'changed', code: 'changed_elsewhere', heldNote: { id: 'note-1', momentId: 'm-1', text: server.text, updatedAt: '', marks: [] } }); }
    server.text = text; server.puts += 1; server.sent.push(text);
    return { id: 'note-1', momentId: 'm-1', text, updatedAt: '', marks: [] };
  },
  markNoteLines: async (_id: string, mark: { lineStart: number; lineEnd: number; expected?: string; clientMarkId?: string; markedAt?: string }, _as: string) => {
    if (!server.up) throw new TypeError('Failed to fetch');
    if (server.refuse) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: server.refuse, message: 'refused' }); }
    const onServer = (server.text ?? '').split('\n').slice(mark.lineStart, mark.lineEnd + 1).join('\n').trim();
    if (mark.clientMarkId && server.ids.includes(mark.clientMarkId)) return { inspirationId: 'again', text: '' };
    if (mark.expected !== undefined && onServer !== mark.expected) { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 409, message: 'changed' }); }
    if (mark.clientMarkId) server.ids.push(mark.clientMarkId);
    server.at.push(mark.markedAt);
    server.marks.push([mark.lineStart, mark.lineEnd]);
    return { inspirationId: `save-${server.marks.length}`, text: '' };
  },
}));

import { flushTalkNotes } from '../src/lib/talk-notes';
import { MomentNote, NOTE_AGAIN_MS, NOTE_SEND_PAUSE_MS } from '../src/components/MomentNote';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  Object.assign(server, { up: true, text: null, marks: [], puts: 0, reading: null, sent: [], refuse: 0, slow: null, ids: [] });
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.useRealTimers(); vi.restoreAllMocks(); });

const settle = async () => { for (let i = 0; i < 40; i += 1) await act(async () => { await Promise.resolve(); }); };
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
  expect(host.querySelector<HTMLAnchorElement>('[data-act="export"]')!.getAttribute('href')).toBe('/api/notes/note-1/export?as=profile-a'); /* REPLACES the link with no `as`: it says whose note it is (2026-12-29) */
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
    expect(host.querySelector('[data-note-waiting]')?.textContent).toBe('아직 못 보냈어요. 알아서 다시 보낼게요.' /* REPLACES '…이 화면을 열어 두면 알아서 보낼게요.': it goes from any page now (`WeekOutboxFlush`), and says so (2026-12-29) */);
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

/* ═══ REVIEWED 2026-12-29: AN OLDER TEXT LANDED OVER A NEWER ONE, AND WHAT WAS
   TYPED WHILE THE NOTE WAS BEING READ WAS WIPED. ═══ */
const reopen = async () => { await act(async () => root.unmount()); root = createRoot(host); await open(); };
const stored = (name: string) => JSON.parse(localStorage.getItem(`waka.profile:account-a:profile-a:${name}:m-1`) ?? 'null');
const caretAtEnd = () => field().setSelectionRange(field().value.length, field().value.length);

it('a line saved with no network, then more typed: the newest words are what the server ends with', async () => {
  await open();
  server.up = false;
  await type('첫 줄 first'); caretAtEnd(); await press('mark');
  await type('앞에 넣은 줄\n첫 줄 first\n둘째 줄 typed after');
  server.up = true;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.sent).toEqual(['앞에 넣은 줄\n첫 줄 first\n둘째 줄 typed after']);
  /* and the line saved is the one it was saved for, where it stands now */
  expect(server.marks).toEqual([[1, 1]]);
  await reopen();
  expect(field().value).toBe('앞에 넣은 줄\n첫 줄 first\n둘째 줄 typed after');
});
it('and after a reload with lines waiting, one of them kept by the build before this one', async () => {
  localStorage.setItem('waka.profile:account-a:profile-a:weekNote:m-1', JSON.stringify({ text: 'A line\nB line\nC newest', unsent: true }));
  localStorage.setItem('waka.profile:account-a:profile-a:weekNoteMarks:m-1', JSON.stringify([
    { clientMarkId: 'k-1', text: 'A line', lineStart: 0, lineEnd: 0, expected: 'A line', inCohort: false },
    { clientMarkId: 'k-2', text: 'A line\nB line', lineStart: 1, lineEnd: 1, expected: 'B line', inCohort: false }]));
  await open();
  expect(server.sent).toEqual(['A line\nB line\nC newest']);
  expect(server.marks).toEqual([[0, 0], [1, 1]]);
});
it('a waiting line reworded since is saved as the words it was saved for', async () => {
  await open(); server.up = false;
  await type('처음 쓴 말 as first said'); caretAtEnd(); await press('mark');
  await type('고친 말 reworded');
  server.up = true;
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.text).toBe('고친 말 reworded');
  const waits = JSON.parse(localStorage.getItem('waka.profile:account-a:profile-a:weekOutbox') ?? '[]');
  expect(waits.map((row: { input: { text: string } }) => row.input.text)).toEqual(['처음 쓴 말 as first said']);
  expect(stored('weekNoteMarks')).toBeNull();
});
it('what is typed while the note is read stays, with what the server held before it', async () => {
  let go!: () => void; server.reading = new Promise((done) => { go = done; }); server.text = '노트북에서 쓴 줄';
  await open(); await type('what the speaker just said');
  await act(async () => { go(); }); await settle();
  expect(field().value).toBe('노트북에서 쓴 줄\nwhat the speaker just said');
  expect(server.text).toBe('노트북에서 쓴 줄\nwhat the speaker just said');
});
it('and stays when the read fails', async () => {
  let go!: () => void; server.reading = new Promise((done) => { go = done; });
  await open(); await type('지금 들은 말'); server.up = false;
  await act(async () => { go(); }); await settle();
  expect(field().value).toBe('지금 들은 말');
  expect(host.querySelector('[data-note-waiting]')).not.toBeNull();
});
it('lines another device wrote while this one had no network are not written over', async () => {
  server.text = '함께 아는 줄'; await open();
  server.up = false; await type('함께 아는 줄\nphone line');
  server.text = '함께 아는 줄\nlaptop line'; server.up = true;
  const later = Date.now() + 60_000; vi.spyOn(Date, 'now').mockReturnValue(later);
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.text).toBe('함께 아는 줄\nphone line\nlaptop line');
  expect(field().value).toBe(server.text);
});
it('an answer that was lost does not come back as another device\'s words', async () => {
  await open(); await type('half a wo');
  server.slow = Promise.reject(new TypeError('Failed to fetch')); server.slow.catch(() => undefined);
  await press('mark'); server.text = 'half a wo'; /* it arrived; the answer did not */
  await type('half a word');
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.text).toBe('half a word');
});
it('put away in the middle of a syllable, what is on the screen goes', async () => {
  await open(); await type('빨리 배');
  await act(async () => { field().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); });
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), '빨리 배운');
  const shown = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle();
  shown.mockRestore();
  expect(server.text).toBe('빨리 배운');
});
it('another device\'s line waits for a syllable to end', async () => {
  let go!: () => void; server.reading = new Promise((done) => { go = done; }); server.text = 'laptop line';
  await open(); await type('빨리 배');
  await act(async () => { field().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); });
  await act(async () => { go(); }); await settle();
  expect(field().value).toBe('빨리 배');
  await type('빨리 배운');
  await act(async () => { field().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })); }); await settle();
  expect(field().value).toBe('laptop line\n빨리 배운');
  await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.text).toBe('laptop line\n빨리 배운');
});
it('one talk opened after another: each keeps its own words', async () => {
  await open(); server.up = false; await type('첫 강연 words');
  await act(async () => root.render(<MomentNote scope={scope} momentId="m-2" locale="ko-KR" />)); await settle();
  expect(field().value).toBe('');
  await type('둘째 강연 words');
  expect(stored('weekNote').text).toBe('첫 강연 words');
  expect(JSON.parse(localStorage.getItem('waka.profile:account-a:profile-a:weekNote:m-2')!).text).toBe('둘째 강연 words');
});
it('typed in another tab, it stands here, and this tab does not send its older words', async () => {
  await open(); await type('탭 하나');
  const key = 'waka.profile:account-a:profile-a:weekNote:m-1';
  localStorage.setItem(key, JSON.stringify({ text: '탭 하나\nfrom the other tab', unsent: true }));
  await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) })); }); /* a browser says what was written, always */
  expect(field().value).toBe('탭 하나\nfrom the other tab');
  await press('mark');
  expect(server.sent).toEqual(['탭 하나\nfrom the other tab']);
});
it('typed in another tab while a syllable is being composed here: both stand, there and here', async () => {
  await open(); await type('탭 하나');
  await act(async () => { field().dispatchEvent(new CompositionEvent('compositionstart', { bubbles: true })); });
  const key = 'waka.profile:account-a:profile-a:weekNote:m-1';
  localStorage.setItem(key, JSON.stringify({ text: '탭 하나\nfrom the other tab', unsent: true }));
  await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key, newValue: localStorage.getItem(key) })); }); /* a browser says what was written, always */
  await type('탭 하나 빨'); await type('탭 하나 빨리');
  expect(field().value).toBe('탭 하나 빨리');
  await act(async () => { field().dispatchEvent(new CompositionEvent('compositionend', { bubbles: true })); }); await settle();
  expect(field().value).toBe('탭 하나 빨리\nfrom the other tab');
  await press('mark');
  expect(server.text).toBe('탭 하나 빨리\nfrom the other tab');
});
it('typed in both tabs at the same instant: what the other tab wrote over is put back, and what it deleted is not', async () => {
  await open(); await type('함께'); await type('함께\nmine 내 줄');
  const key = 'waka.profile:account-a:profile-a:weekNote:m-1';
  const from = async (before: string, now: string) => { const row = JSON.stringify({ text: now, unsent: true, over: before }); localStorage.setItem(key, row); await act(async () => { window.dispatchEvent(new StorageEvent('storage', { key, newValue: row })); }); };
  await from('함께', '함께\ntheirs 저 줄'); /* it had not seen mine */
  expect(field().value).toBe('함께\ntheirs 저 줄\nmine 내 줄'); expect(stored('weekNote').text).toBe(field().value);
  await from('함께\ntheirs 저 줄\nmine 내 줄', '함께\ntheirs 저 줄'); /* it had, and took it out */
  expect(field().value).toBe('함께\ntheirs 저 줄');
});
it('another device sends while this page is open and typing: its lines come in under these', async () => {
  await open(); await type('처음 first'); await press('mark');
  server.text = '처음 first\nlaptop line';
  await type('처음 first\nphone line'); await press('mark');
  expect(server.text).toBe('처음 first\nphone line\nlaptop line');
  expect(field().value).toBe(server.text);
});
it('goes from any page once the talk is closed, and never as somebody else', async () => {
  await open(); server.up = false; await type('닫고 나간 메모');
  await act(async () => root.unmount()); root = createRoot(host); await settle();
  server.up = true;
  localStorage.setItem('waka.auth.viewer', JSON.stringify({ profile: { id: 'somebody-else' } }));
  await flushTalkNotes(scope); expect(server.sent).toEqual([]);
  localStorage.setItem('waka.auth.viewer', JSON.stringify({ profile: { id: 'profile-a' } }));
  await flushTalkNotes(scope); expect(server.sent).toEqual(['닫고 나간 메모']);
});

/* ═══ 2026-12-31: A LINE, ENTER, "이 순간 저장": IT SAID "저장했어요" AND THEIR WORDS WERE IN NO SAVE. ═══ */
const act_ = () => host.querySelector<HTMLElement>('[data-act="mark"]')!;
const later = (ms = 5_000) => { const now = performance.now(); vi.spyOn(performance, 'now').mockReturnValue(now + ms); };
it('a line and then Enter: the press saves the line, and says so before it', async () => {
  await open(); await type('옆자리 사람은 매일 첫차를 탄대\n'); caretAtEnd();
  expect(act_().textContent).toBe('이 줄 저장');
  await press('mark');
  expect(server.marks).toEqual([[0, 0]]);
  expect([...host.querySelectorAll('[data-lit] li')].map((li) => li.textContent)).toEqual(['옆자리 사람은 매일 첫차를 탄대']);
  /* A thumb that landed twice; and then, meant: there is nothing new, so it is the moment. */
  expect(act_().textContent).toBe('이 순간 저장');
  await press('mark'); expect(server.marks).toEqual([[0, 0]]);
  later(); await press('mark'); expect(server.marks).toEqual([[0, 0], [1, 1]]);
});
it('the same words written twice are two saves, and one of them is never saved twice', async () => {
  await open(); await type('첫차 first train\n'); caretAtEnd(); await press('mark');
  await type('첫차 first train\n첫차 first train\n'); caretAtEnd(); await press('mark');
  expect(server.marks).toEqual([[0, 0], [1, 1]]);
});
it('with no network: the line waits once, is not called saved, and a second press is the moment', async () => {
  await open(); await type('지하 강의실 underground\n'); caretAtEnd(); server.up = false;
  await press('mark'); later(); await press('mark');
  expect(stored('weekNoteMarks').map((one: { expected: string }) => one.expected)).toEqual(['지하 강의실 underground', '']);
  await act(async () => { field().focus(); field().setSelectionRange(2, 2); field().dispatchEvent(new KeyboardEvent('keyup', { bubbles: true })); });
  expect(act_().getAttribute('aria-disabled')).toBe('true'); expect(act_().textContent, 'said to be saved, and it is not').toBe('이 줄 저장');
  later(10_000); await press('mark'); expect(stored('weekNoteMarks')).toHaveLength(2);
  server.up = true; await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.marks).toEqual([[0, 0], [1, 1]]); expect(act_().textContent).toBe('저장했어요');
});
it('with the next mark of a list begun: the line above it is saved, and then the moment, never the mark', async () => {
  await open(); await type('- 첫차 first train\n- '); caretAtEnd(); expect(act_().textContent).toBe('이 줄 저장');
  await press('mark'); expect(server.marks).toEqual([[0, 0]]); expect(act_().textContent).toBe('이 순간 저장');
  server.up = false; later(); await press('mark'); expect(stored('weekNoteMarks').map((one: { expected: string }) => one.expected)).toEqual(['']);
  server.up = true; await act(async () => { window.dispatchEvent(new Event('online')); }); await settle();
  expect(server.marks).toEqual([[0, 0], [2, 2]]); expect(host.querySelector('[data-not-kept]')).toBeNull();
});
it('the caret dragged to another line, with no key and no tap: the act is about the line it is on', async () => {
  await open(); await type('첫 줄 first\n둘째 second'); caretAtEnd(); await press('mark'); expect(act_().textContent).toBe('저장했어요');
  await act(async () => { field().focus(); });
  /* Only what a browser sends then: `selectionchange`, from the field, and no `select`. */
  Object.defineProperty(field(), 'selectionStart', { value: 1, configurable: true }); Object.defineProperty(field(), 'selectionEnd', { value: 1, configurable: true });
  await act(async () => { field().dispatchEvent(new Event('selectionchange', { bubbles: true })); });
  expect(act_().textContent).toBe('이 줄 저장'); expect(act_().getAttribute('aria-disabled')).toBeNull();
});
it('a line further off than the one above the caret stands in light while it is what a press takes; the one right above does not', async () => {
  await open(); const next = () => [...host.querySelectorAll('.waka-moment-note-next')].map((line) => line.textContent!.trim());
  await type('첫 줄 first\n'); caretAtEnd(); expect(next()).toEqual([]);
  await type('첫 줄 first\n\n\n'); caretAtEnd(); expect(act_().textContent).toBe('이 줄 저장'); expect(next()).toEqual(['첫 줄 first']);
  await press('mark'); expect(server.marks).toEqual([[0, 0]]); expect(next()).toEqual([]); expect(host.querySelectorAll('.waka-moment-note-lit')).toHaveLength(1);
});

/* ── HELP NEVER WAITS HERE EITHER (2026-12-31): on this page they read only "저장했어요". ── */
const way = () => host.querySelector<HTMLButtonElement>('[data-help-here] button');
const pause = async () => { await act(async () => { vi.advanceTimersByTime(NOTE_SEND_PAUSE_MS); }); await settle(); };

it('a line pressed that says they want to die has the way to somebody under it, as it is pressed and with no network; it stays', async () => {
  await open(); server.up = false;
  await type('첫 talk notes\n나 진짜 죽고 싶어');
  expect(way()).toBeNull();
  await act(async () => host.querySelector<HTMLElement>('[data-act="mark"]')!.click());
  expect(way()?.textContent).toBe('사람이 받는 전화 보기');
  await settle(); server.up = true;
  await type('첫 talk notes\n나 진짜 죽고 싶어\n다음 줄'); await press('mark');
  expect(way(), 'it went as they wrote on').not.toBeNull();
  expect(server.sent.join(), 'something of it was sent').not.toContain('사람이');
});
it('the note itself is heard as it is put down, a line of a film or a hard day is not, nor what stood there before', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  server.text = '나 진짜 죽고 싶어';
  await open(); await pause();
  await type('나 진짜 죽고 싶어\n영화에서 남편이 아내를 때리는 장면\n오늘 너무 힘들었다'); await pause();
  expect(way()).toBeNull();
  await type('나 진짜 죽고 싶어\n영화에서 남편이 아내를 때리는 장면\n남편이 나를 때렸어'); expect(way()).toBeNull(); await pause();
  expect(way()).not.toBeNull();
});
it('opens the page with the calls over the talk, "<" is back to the note, and where something was just done 119 is first', async () => {
  await open(); await type('약 한 움큼 먹었어'); await press('mark');
  await act(async () => way()!.click());
  const calls = () => [...document.querySelectorAll('.waka-there a')].map((one) => one.getAttribute('href'));
  expect(calls()).toEqual(['tel:119', 'tel:109']);
  await act(async () => { document.querySelector<HTMLButtonElement>('.chat-back-now')!.click(); await new Promise((done) => setTimeout(done, 50)); });
  expect(calls()).toEqual([]); expect(field().value).toBe('약 한 움큼 먹었어'); expect(way()).not.toBeNull();
});
it('opened again within two days it still has it, with nothing pressed; a note from last month has not', async () => {
  server.text = '첫 talk notes\n나 진짜 죽고 싶어'; const moved = vi.fn(); Element.prototype.scrollIntoView = moved;
  server.day = new Date(Date.now() - 3 * 3_600_000).toISOString();
  await open(); expect(way()?.textContent).toBe('사람이 받는 전화 보기'); expect(moved, 'the page moved by itself').not.toHaveBeenCalled();
  await act(async () => root.unmount()); root = createRoot(host); localStorage.clear();
  server.day = new Date(Date.now() - 30 * 86_400_000).toISOString();
  await open(); expect(way()).toBeNull(); server.day = '';
});
it('typed with no network and loaded again before it went, it is there', async () => {
  await open(); server.up = false; await type('나 진짜 죽고 싶어');
  await act(async () => root.unmount()); root = createRoot(host);
  await open(); expect(way()).not.toBeNull();
});
