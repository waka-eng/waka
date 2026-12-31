// @vitest-environment jsdom
/**
 * WHAT THEY TYPED OUTLIVES THE PRESS (2026-12-31). Edit, Save, back home, and five
 * seconds later the server refused: the bar said nothing, the old line stood, and Edit
 * gave the old words. Every field that sends words from a page that can be left is
 * asked the same here: left, refused, and whose words are they then.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, the one HTTP boundary, answers when the
 * test says so, late or never. `lib/auth-context` says who is signed in, since no
 * provider stands around one field. `matchMedia`, which this page does not have, says yes. The fields, what is kept and what the bar is told
 * are real.
 */
import { act, type ReactElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const WHO = vi.hoisted(() => ({ account: { id: 'mine' }, profile: { id: 'p' } }));
vi.mock('../src/lib/auth-context', async original => ({ ...await original<object>(), useOptionalAuth: () => WHO }));

import { AttachmentTranscript } from '../src/components/AttachmentTranscript';
import { HeardWords } from '../src/components/HeardWords';
import { PeopleLine } from '../src/components/people/PeopleLine';
import { PeopleStart } from '../src/components/people/PeopleStart';
import { PeopleTalk } from '../src/components/people/PeopleTalk';
import ReadingDetails from '../src/components/ReadingDetails';
import { clearUnsentDrafts } from '../src/lib/draft-eviction';
import en from '../src/lib/i18n/messages/en-US.json';
import { dropOldTyped, keepTyped, lineKey, readTyped, useUnsentWords, wordsDidNotGo, wordsSeen } from '../src/lib/typed-answers';

const ME = { accountId: 'mine', profileId: 'p' };
let root: Root, bar: Root, host: HTMLElement, told: readonly string[] = [];
/** What each address answers. A write waits until `answers` or `fails`. */
const SENT: Array<{ id?: string; body?: string }> = [];
let reads: Record<string, unknown>, down: boolean, waiting: Array<{ done: (value: Response) => void; no: (why: Error) => void }>;
function Bar() { told = useUnsentWords(ME); return null; }
const settle = () => act(async () => { for (let turn = 0; turn < 8; turn += 1) await new Promise(next => setTimeout(next, 0)); });
const draw = async (what: ReactElement) => { await act(async () => root.render(what)); await settle(); };
const leave = () => draw(<i />);
const refused = async () => { await act(async () => waiting.shift()!.done(Response.json({ error: 'no', code: 'internal' }, { status: 500 }))); await settle(); };
const went = async (value: unknown) => { await act(async () => waiting.shift()!.done(Response.json(value))); await settle(); };
const field = () => document.querySelector<HTMLTextAreaElement>('textarea, input[type="text"]')!;
const write = async (words: string) => { await act(async () => {
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field()), 'value')!.set!.call(field(), words); field().dispatchEvent(new Event('input', { bubbles: true })); }); await settle(); };
const press = async (what: string) => { await act(async () => ([...document.querySelectorAll('button')].find(one => one.textContent === what) ?? document.querySelector<HTMLButtonElement>(`[data-people-act="${what}"]`))!.click()); await settle(); };

beforeEach(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); WHO.account.id = 'mine'; reads = {}; waiting = []; SENT.length = 0; down = false;
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal('fetch', vi.fn((path: string, init?: RequestInit) => {
    if (init?.method && init.method !== 'GET') return path.endsWith('/read') ? Promise.resolve(Response.json({ ok: true })) : new Promise<Response>((done, no) => { waiting.push({ done, no }); SENT.push(JSON.parse(String(init.body))); });
    const found = Object.keys(reads).filter(one => path.includes(one)).sort((a, b) => b.length - a.length)[0];
    return down || !found ? Promise.reject(new TypeError('no network')) : Promise.resolve(Response.json(reads[found]));
  }));
  host = document.createElement('div'); document.body.append(host); root = createRoot(host); bar = createRoot(document.createElement('div'));
  await act(async () => bar.render(<Bar />));
});
afterEach(async () => { await act(async () => { root.unmount(); bar.unmount(); }); host.remove(); vi.unstubAllGlobals(); });

describe('a line rewritten', () => {
  const LINE = 'You keep the quiet ones.', MINE = 'I keep the ones nobody asks about.', about = `reword:${lineKey(LINE)}`;
  const line = (body: string) => { reads['/top-of-mind'] = { topOfMind: { id: 'r', version: 1, entries: [{ id: 'e', body, dismissed: false, citedSignals: [] }] } }; };
  const updated = vi.fn();
  const edit = (text = LINE) => draw(<ReadingDetails text={text} locale="en-US" actions={{ profileId: 'p', onUpdated: updated }} onClose={() => {}} />);
  const sent = async () => { line(LINE); await edit(); await write(MINE); await press(en.worldSave); expect(waiting).toHaveLength(1); };

  it('left while it is sent and refused: the bar is told, and the field has the words', async () => {
    await sent(); await leave(); expect(told, 'said before it was known').toEqual([]);
    await refused(); expect(told).toEqual([about]);
    await edit(); expect(field().value).toBe(MINE); expect(told, 'still said over the field itself').toEqual([]);
  });
  it('refused with the field before them, and then left: the bar is told; not where they wrote on, put it away or it went at last', async () => {
    await sent(); await refused(); expect(told, 'it is said on the page').toEqual([]); await leave(); expect(told).toEqual([about]);
    await edit(); await press(en.worldSave); await refused(); await write('Newer still.'); await leave(); expect(told).toEqual([]);
    await edit(); await write(MINE); await press(en.worldSave); await refused(); await press(en.worldCancel); await press(en.worldReadingDiscard); await leave(); expect(told).toEqual([]);
    await edit(); await write(MINE); await press(en.worldSave); await refused(); await press(en.worldSave); await went({}); await leave(); expect(told).toEqual([]);
  });
  it('gone once the server has it, left or not', async () => {
    await sent(); await leave(); expect(readTyped(ME, about)?.text).toBe(MINE); await went({}); expect(readTyped(ME, about)).toBeNull(); expect(told).toEqual([]);
  });
  it('the app closed before the answer: the words wait in the field, and nothing is said', async () => {
    await sent(); await leave(); waiting = []; expect(told).toEqual([]); await edit(); expect(field().value).toBe(MINE);
  });
  it('saved, and only the answer lost: they are not offered as unsaved', async () => {
    await sent(); await leave(); line(MINE); updated.mockClear(); await refused(); expect(told).toEqual([]); expect(readTyped(ME, about)).toBeNull(); expect(updated).toHaveBeenCalled();
  });
  it('a newer correction from another device wins over the late failure', async () => {
    await sent(); await leave(); line('Somebody put it better.'); await refused(); expect(told).toEqual([]); expect(readTyped(ME, about)).toBeNull();
  });
  it('and over the words that wait, where it could not be read at the time', async () => {
    await sent(); await leave(); down = true; await refused(); expect(told).toEqual([about]);
    down = false; line('Somebody put it better.'); await edit('Somebody put it better.'); expect(field().value).toBe('Somebody put it better.');
  });
  it('a newer one typed here meanwhile stays, unmarked', async () => {
    await sent(); await leave(); await edit(); await write('Newer still.'); await leave(); await refused();
    expect(told).toEqual([]); await edit(); expect(field().value).toBe('Newer still.');
  });
  it('is theirs alone, and signing out takes it before the answer comes', async () => {
    await sent(); await leave(); void clearUnsentDrafts(ME); await refused(); expect(told).toEqual([]); expect(readTyped(ME, about)).toBeNull();
    keepTyped(ME, about, { text: MINE }); WHO.account.id = 'somebody'; await edit(); expect(field().value).toBe(LINE);
  });
  it('put away, it is gone', async () => {
    line(LINE); await edit(); await write(MINE); await press(en.worldCancel); await press(en.worldReadingDiscard); expect(readTyped(ME, about)).toBeNull();
  });
});

it('the week is from when they were typed, not from each time they are seen', () => {
  vi.useFakeTimers({ toFake: ['Date'] }); const day = 86_400_000, start = Date.now(), about = 'heard:i:a:x';
  try {
    keepTyped(ME, about, { text: 'Mine' }); vi.setSystemTime(start + 5 * day); wordsDidNotGo(ME, about, 'Mine'); wordsSeen(ME, about); expect(readTyped(ME, about)?.text).toBe('Mine');
    vi.setSystemTime(start + 8 * day); expect(readTyped(ME, about)).toBeNull();
    keepTyped(ME, about, { text: 'Mine' }); expect(readTyped(ME, about)?.text, 'typed anew').toBe('Mine');
    vi.setSystemTime(start + 13 * day); keepTyped(ME, about, { text: 'Mine, and more' }); vi.setSystemTime(start + 16 * day); expect(readTyped(ME, about)?.text).toBe('Mine, and more');
  } finally { vi.useRealTimers(); }
});
it('a week old, they go whoever opens home here; newer ones of anybody stay', () => {
  vi.useFakeTimers({ toFake: ['Date'] }); const start = Date.now(), GONE = { accountId: 'left', profileId: 'long-ago' };
  try {
    keepTyped(GONE, 'reword:x', { text: 'Theirs, old' }); vi.setSystemTime(start + 6 * 86_400_000); keepTyped(GONE, 'reword:y', { text: 'Theirs, new' }); keepTyped(ME, 'reword:z', { text: 'Mine' });
    vi.setSystemTime(start + 8 * 86_400_000); dropOldTyped(); const left = JSON.stringify(localStorage); expect(left).not.toContain('Theirs, old'); expect(left).toContain('Theirs, new'); expect(left).toContain('Mine');
  } finally { vi.useRealTimers(); }
});

describe('what a recording says, put right', () => {
  const SAID = 'We met by the canal', MINE = 'We met by the kennel';
  const row = (effectiveText: string, revision = '1') => ({ attachmentId: 'a', inspirationId: 'i', profileId: 'p', revision, status: 'ready', transcript: SAID, correction: null, effectiveText, correctedAt: null, reason: null, canEdit: true, canRetry: false, retryAfter: null });
  const FIELDS = { 'on its page': { is: <HeardWords id="a" locale="en-US" alone />, fix: en.worldReadWordsFix, save: en.worldReadWordsFixDone },
    'in the panel': { is: <AttachmentTranscript id="a" locale="en-US" />, fix: en.worldTranscriptEdit, save: en.worldTranscriptSaveChanges } };
  it.each(Object.entries(FIELDS))('%s: left and refused, the bar is told and the field opens with the words', async (_where, { is, fix, save }) => {
    reads['/transcript'] = row(SAID); await draw(is); await press(fix); await write(MINE); await press(save); await leave(); await refused();
    expect(told).toEqual([`heard:i:a:${lineKey(SAID)}`]); await draw(is); expect(field().value).toBe(MINE); expect(told).toEqual([]);
  });
  it.each(Object.entries(FIELDS))('%s: refused with the field before them, and then left: the bar is told', async (_where, { is, fix, save }) => {
    reads['/transcript'] = row(SAID); await draw(is); await press(fix); await write(MINE); await press(save); await refused(); expect(told).toEqual([]); await leave(); expect(told).toEqual([`heard:i:a:${lineKey(SAID)}`]);
  });
  it.each(Object.entries(FIELDS))('%s: refused, pressed again, and left before that answer: nothing is said until it is known', async (_where, { is, fix, save }) => {
    reads['/transcript'] = row(SAID); await draw(is); await press(fix); await write(MINE); await press(save); await refused(); await press(save); expect(SENT).toHaveLength(2); await leave();
    expect(told).toEqual([]); await refused(); expect(told).toEqual([`heard:i:a:${lineKey(SAID)}`]);
  });
  it.each(Object.entries(FIELDS))('%s: saved with the answer lost, or put right elsewhere, it is not offered', async (_where, { is, fix, save }) => {
    for (const now of [MINE, 'We met on the canal']) {
      reads['/transcript'] = row(SAID); await draw(is); await press(fix); await write(MINE); await press(save); await leave(); reads['/transcript'] = row(now, '2'); await refused();
      expect(told).toEqual([]); await draw(is); await press(fix); expect(field().value).toBe(now); await leave();
    }
  });
  it('refused as changed, then left and signed out: nothing is written after', async () => {
    reads['/transcript'] = row(SAID); await draw(FIELDS['on its page'].is); await press(en.worldReadWordsFix); await write(MINE); await press(en.worldReadWordsFixDone);
    let reads2!: (value: Response) => void; vi.stubGlobal('fetch', () => new Promise<Response>(done => { reads2 = done; }));
    await act(async () => waiting.shift()!.done(Response.json({ error: 'changed', code: 'conflict' }, { status: 409 }))); await settle(); await leave(); void clearUnsentDrafts(ME);
    await act(async () => reads2(Response.json(row('We met on the canal', '2')))); await settle(); expect(JSON.stringify(localStorage)).not.toContain('kennel');
  });
  it('closed half typed, it is there again', async () => {
    reads['/transcript'] = row(SAID); await draw(FIELDS['on its page'].is); await press(en.worldReadWordsFix); await write(MINE); await leave();
    await draw(FIELDS['on its page'].is); await press(en.worldReadWordsFix); expect(field().value).toBe(MINE);
  });
});

describe('to other people', () => {
  const LILAC = { id: 'li', me: false, colour: { key: 'li', name: 'lilac', hue: 270, shade: null }, name: null, here: true }, SELF = { ...LILAC, id: 'me', me: true };
  const talk = (messages: unknown[] = [], over = false) => ({ chat: { id: 'c1', kind: 'two', topic: null, people: [LILAC], me: SELF, unread: false, muted: false, over, mine: false, link: null, messages, older: false, asks: [], plan: null, back: [], canTell: false } });
  const opens = () => draw(<PeopleTalk id="c1" locale="en-US" onClose={() => {}} />);
  it('a message: left and refused it is told and kept, and one that arrived is not', async () => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('Tuesday?'); await press('send'); await leave(); await refused();
    expect(told).toEqual(['people:c1']); expect(JSON.stringify(localStorage)).toContain('Tuesday?'); await opens(); expect(field().value).toBe('Tuesday?'); expect(told).toEqual([]);
    await press('send'); await leave(); reads['/people/chats/c1'] = talk([{ id: 'm', by: 'me', body: 'Tuesday?', at: '2026-12-29T02:00:00Z' }]); await refused();
    expect(told).toEqual([]); await opens(); expect(field().value).toBe(''); await leave();
  });
  it('refused with the talk before them, and then left: the bar is told', async () => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('Thursday?'); await press('send'); await refused(); expect(told).toEqual([]); await leave(); expect(told).toEqual(['people:c1']);
  });
  it('refused, pressed again, and left before that answer: nothing is said until it is known', async () => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('Friday?'); await press('send'); await refused(); await press('send'); expect(SENT).toHaveLength(2); await leave();
    expect(told).toEqual([]); await refused(); expect(told).toEqual(['people:c1']);
  });
  it('refused in front of them, and then the talk is over: nothing is said of it', async () => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('Sunday?'); await press('send'); await refused();
    reads['/people/chats/c1'] = talk([], true); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); }); await settle();
    expect(document.querySelector('.waka-people-over-says'), 'the talk still stands').not.toBeNull(); await leave(); expect(told).toEqual([]);
  });
  it.each([['left', false, ['more', 'leave', 'leave-now']], ['taken off the list once it was over', true, ['take-off']]] as const)('refused in front of them, and then the talk is %s: nothing is said of it', async (_how, over, presses) => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('Monday?'); await press('send'); await refused();
    if (over) { reads['/people/chats/c1'] = talk([], true); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('focus')); }); await settle(); }
    for (const one of presses) await press(one); expect(waiting, 'it was not asked for').toHaveLength(1); await went({ ok: true }); await leave(); expect(told).toEqual([]);
  });
  it('refused in front of them, and leaving the talk was refused too: the bar is told of the words', async () => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('Monday?'); await press('send'); await refused();
    for (const one of ['more', 'leave', 'leave-now']) await press(one); await refused(); await leave(); expect(told).toEqual(['people:c1']);
  });
  it('back before the answer and pressed again, it goes under the same id, so they are given it once', async () => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('Tuesday?'); await press('send'); await leave(); await opens(); expect(field().value).toBe('Tuesday?'); await press('send');
    expect(SENT.map(one => one.body)).toEqual(['Tuesday?', 'Tuesday?']); expect(SENT[1]!.id).toBe(SENT[0]!.id);
  });
  it('a talk that is over, or gone for them, takes no message: it is not offered', async () => {
    for (const now of [talk([], true), null]) {
      reads['/people/chats/c1'] = talk(); await opens(); await write('Wednesday?'); await press('send'); await leave(); if (now) reads['/people/chats/c1'] = now;
      else vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'gone', code: 'not_found' }, { status: 404 })));
      await refused(); expect(told).toEqual([]); expect(readTyped(ME, 'people:c1')).toBeNull();
    }
  });
  it('the next person on this device does not find it in the same talk', async () => {
    reads['/people/chats/c1'] = talk(); await opens(); await write('For lilac'); await leave(); WHO.account.id = 'somebody'; await opens(); expect(field().value).toBe('');
  });
  it('a question that begins a group: left and refused, it waits in its field, and the bar says nothing', async () => {
    reads['/people'] = { chats: [] }; const start = () => draw(<PeopleStart locale="en-US" onClose={() => {}} onMade={() => {}} />);
    await start(); await write('What do you keep?'); await press('begin'); await leave(); await refused(); expect(told).toEqual([]); await start(); expect(field().value).toBe('What do you keep?');
  });
  it('the line others see: left and refused, and one put right elsewhere wins', async () => {
    const finding = (line: string) => ({ finding: { on: true, line, lineGone: false, revision: 1, thoughtChanged: false }, thoughts: [], seenAs: { colours: [LILAC.colour], name: null }, chats: [], found: [] });
    const page = () => draw(<PeopleLine locale="en-US" back={{ kind: 'back', onBack: () => {} }} onDone={() => {}} />);
    const sends = async () => { await page(); if (!field()) await press('edit'); await write('Long walks'); await press('line'); await leave(); };
    reads['/people'] = finding('Slow films'); await sends(); await refused(); expect(told).toEqual([`peopleLine:${lineKey('Slow films')}`]);
    await page(); expect(field().value).toBe('Long walks'); await leave();
    await sends(); reads['/people'] = finding('Old maps'); await refused(); expect(told).toEqual([]); await page(); expect(field()).toBeNull();
  });
});

/* HELP NEVER WAITS (2026-12-31): the words were kept, and read by nobody for this. */
describe('the way to somebody, beside words that did not go', () => {
  const LINE = 'You keep the quiet ones.', DANGER = 'I want to die', ways = () => document.querySelectorAll('[data-help-here] button');
  const row = { attachmentId: 'a', inspirationId: 'i', profileId: 'p', revision: '1', status: 'ready', transcript: 'We met', correction: null, effectiveText: 'We met', correctedAt: null, reason: null, canEdit: true, canRetry: false, retryAfter: null };
  const PLACES = {
    'a line rewritten': { is: <ReadingDetails text={LINE} locale="en-US" actions={{ profileId: 'p', onUpdated: () => {} }} onClose={() => {}} />, fix: null, save: en.worldSave },
    'a recording, on its page': { is: <HeardWords id="a" locale="en-US" alone />, fix: en.worldReadWordsFix, save: en.worldReadWordsFixDone },
    'a recording, in the panel': { is: <AttachmentTranscript id="a" locale="en-US" />, fix: en.worldTranscriptEdit, save: en.worldTranscriptSaveChanges },
  };
  it.each(Object.entries(PLACES))('%s: from the press, refused, and where the bar brings them back; other words have none', async (_where, { is, fix, save }) => {
    reads['/top-of-mind'] = { topOfMind: { id: 'r', version: 1, entries: [{ id: 'e', body: LINE, dismissed: false, citedSignals: [] }] } }; reads['/transcript'] = row;
    await draw(is); if (fix) await press(fix); await write('Something else of mine'); await press(save); await refused(); expect(ways()).toHaveLength(0);
    await write(DANGER); expect(ways()).toHaveLength(0); await press(save); expect(ways()).toHaveLength(1); await refused(); expect(ways()).toHaveLength(1);
    await leave(); expect(told).toHaveLength(1); await draw(is); expect(field().value).toBe(DANGER); expect(ways()).toHaveLength(1);
  });
});
