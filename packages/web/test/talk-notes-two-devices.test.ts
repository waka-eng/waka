// @vitest-environment jsdom
/**
 * ONE TALK'S NOTE, WRITTEN ON TWO DEVICES AT ONCE (2026-12-29): every line of
 * either stands in the end, whatever the timing.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `fetch` only: a server that keeps the
 * rules of `routes/notes.ts` (`was` that is not what is held is 409
 * `changed_elsewhere` with what is held; `?as=` of somebody else is 409
 * `another_account`), that answers late, loses requests and loses answers.
 * `Date.now`, so seconds can pass. The two devices are two accounts' drawers
 * of one phone (the drawer is named by the account, the note by the person):
 * everything else, the client, the sender and the storage, is real.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { flushTalkNotes, keepTalkMark, keepTalkText, sendTalk, talkMarks, talkNotesWaiting, talkText, watchTalkNotes } from '../src/lib/talk-notes';

const phone = { accountId: 'on-the-phone', profileId: 'person' }, laptop = { accountId: 'on-the-laptop', profileId: 'person' };
const server = { text: null as string | null, session: 'person', saved: [] as string[], wire: async () => {}, /** what another device writes just before a write is compared */ before: [] as string[], fate: (): 'ok' | 'lost' | 'unanswered' => 'ok', asked: [] as string[] };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let clock = 0;
beforeEach(() => {
  localStorage.clear(); clock = 1_800_000_000_000;
  Object.assign(server, { text: null, session: 'person', saved: [], before: [], asked: [], wire: async () => {}, fate: () => 'ok' });
  vi.spyOn(Date, 'now').mockImplementation(() => clock);
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const url = new URL(path, 'http://waka.test'), method = init.method ?? 'GET', fate = server.fate();
    server.asked.push(`${method} ${url.pathname}${url.search}`);
    await server.wire();
    if (fate === 'lost') throw new TypeError('Failed to fetch');
    const note = () => (server.text === null ? null : { id: 'note-1', momentId: 'm-1', text: server.text, updatedAt: '', marks: [] });
    const answer = (() => {
      if (url.searchParams.get('as') !== server.session) return json(409, { error: 'Sent by somebody else', code: 'another_account' });
      if (method === 'GET') return json(200, { note: note() });
      const body = JSON.parse(String(init.body)) as { text: string; was?: string; expected: string };
      if (method === 'POST') { if ((server.text ?? '').includes(body.expected)) { server.saved.push(body.expected); return json(201, { inspirationId: `s-${server.saved.length}`, text: body.expected, inCohort: false }); } return json(409, { error: 'The note changed', reason: 'changed' }); }
      const theirs = server.before.shift();
      if (theirs !== undefined) server.text = theirs;
      if (server.text !== null && server.text !== body.text && body.was !== undefined && body.was !== server.text) return json(409, { error: 'changed', code: 'changed_elsewhere', note: note() });
      server.text = body.text;
      return json(200, { note: note() });
    })();
    await server.wire();
    if (fate === 'unanswered') throw new TypeError('Failed to fetch');
    return answer;
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });
const lines = (text: string | null) => (text ?? '').split('\n').filter(Boolean).sort();
const write = (on: typeof phone, line: string) => keepTalkText(on, 'm-1', [talkText(on, 'm-1')?.text, line].filter(Boolean).join('\n'));

it('two devices sending within the same seconds: both stand', async () => {
  write(phone, 'phone 하나'); await sendTalk(phone, 'm-1');
  write(laptop, 'laptop 하나'); await sendTalk(laptop, 'm-1');
  write(phone, 'phone 둘'); await sendTalk(phone, 'm-1'); /* it was told what is held a moment ago */
  expect(lines(server.text)).toEqual(['laptop 하나', 'phone 둘', 'phone 하나']);
  expect(talkText(phone, 'm-1')).toMatchObject({ text: server.text, unsent: false });
});
it('the other device writes between each read and each write: this one joins and sends again', async () => {
  write(phone, 'mine 내 줄');
  server.text = 'a'; server.before = ['a\nb', 'a\nb\nc'];
  await sendTalk(phone, 'm-1');
  expect(lines(server.text)).toEqual(['a', 'b', 'c', 'mine 내 줄']);
  expect(talkText(phone, 'm-1')?.unsent).toBe(false);
});
it('one that never comes to rest is not asked for ever: it waits, whole, and goes later', async () => {
  write(phone, 'mine 내 줄'); server.text = '0';
  server.before = Array.from({ length: 50 }, (_, n) => `0\n${n + 1}`);
  await sendTalk(phone, 'm-1');
  expect(server.asked.length).toBeLessThan(20);
  expect(talkText(phone, 'm-1')).toMatchObject({ unsent: true, tried: true });
  server.before = [];
  await sendTalk(phone, 'm-1');
  expect(lines(server.text)).toContain('mine 내 줄');
});
it('a line the other device wrote twice stands twice', async () => {
  write(phone, '다시 again'); server.text = '다시 again\nbetween\n다시 again';
  await sendTalk(phone, 'm-1');
  expect(lines(server.text)).toEqual(['between', '다시 again', '다시 again']);
});
it('a line deleted here stays deleted, and one reworded there stands', async () => {
  write(phone, 'gone'); write(phone, 'stays'); await sendTalk(phone, 'm-1');
  keepTalkText(phone, 'm-1', 'stays'); server.text = 'gone\nstays, reworded';
  await sendTalk(phone, 'm-1');
  expect(lines(server.text)).toEqual(['stays', 'stays, reworded']);
});
it('nothing is read, written or saved as the person signed in now, and it is not called refused: it waits for its writer', async () => {
  write(phone, 'only mine 나만'); keepTalkMark(phone, 'm-1', { clientMarkId: 'k-1', lineStart: 0, lineEnd: 0, expected: 'only mine 나만', inCohort: false });
  server.session = 'another-person';
  await flushTalkNotes(phone);
  expect([server.text, server.saved]).toEqual([null, []]);
  expect(talkText(phone, 'm-1')).toMatchObject({ unsent: true }); expect(talkText(phone, 'm-1')?.refused).toBeUndefined();
  expect(talkNotesWaiting(phone)).toBe(true);
  server.session = 'person';
  await flushTalkNotes(phone);
  expect([server.text, server.saved, talkMarks(phone, 'm-1')]).toEqual(['only mine 나만', ['only mine 나만'], []]);
});

it('two hundred talks typed on both, with late, lost and unanswered requests: no line of either is ever lost', async () => {
  let seed = 7;
  const chance = () => { seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648; return seed / 2_147_483_648; };
  for (let talk = 0; talk < 200; talk += 1) {
    localStorage.clear(); clock += 3_600_000; server.text = null;
    let rough = true;
    server.wire = async () => { for (let n = Math.floor(chance() * 6); n > 0; n -= 1) await Promise.resolve(); };
    server.fate = () => { const at = chance(); return !rough ? 'ok' : at < 0.15 ? 'lost' : at < 0.3 ? 'unanswered' : 'ok'; };
    const typed: string[] = [], going: Array<Promise<void>> = [];
    for (let n = 0; n < 14; n += 1) {
      const on = chance() < 0.5 ? phone : laptop;
      if (chance() < 0.7) { const line = `${on === phone ? 'phone' : 'laptop'} ${talk}-${n}`; write(on, line); typed.push(line); }
      if (chance() < 0.7) going.push(sendTalk(on, 'm-1'));
      if (chance() < 0.3) clock += Math.floor(chance() * 20_000);
      for (let turns = Math.floor(chance() * 12); turns > 0; turns -= 1) await Promise.resolve();
    }
    await Promise.all(going); rough = false;
    for (let n = 0; n < 4; n += 1) { clock += 20_000; await flushTalkNotes(phone); await flushTalkNotes(laptop); }
    expect(lines(server.text), `talk ${talk}`).toEqual([...typed].sort());
    expect(talkNotesWaiting(phone) || talkNotesWaiting(laptop)).toBe(false);
  }
}, 60_000);

it('a save whose answer was lost, its words written over since: the line there now is not said to be saved', async () => {
  const told: unknown[] = [], stop = watchTalkNotes((news) => { if (news.kind === 'line') told.push(news.saved); });
  write(phone, '첫 줄 first'); keepTalkMark(phone, 'm-1', { clientMarkId: 'k-1', lineStart: 0, lineEnd: 0, expected: '첫 줄 first', inCohort: false });
  let posts = 0; server.fate = () => (server.asked.length === 2 && !posts++ ? 'unanswered' : 'ok');
  await sendTalk(phone, 'm-1'); expect([server.saved, talkMarks(phone, 'm-1').length]).toEqual([['첫 줄 first'], 1]);
  keepTalkText(phone, 'm-1', '다른 말 other');
  const plain = globalThis.fetch; /* the server knows the mark by its id */
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => (init.method === 'POST' ? json(201, { inspirationId: 's-1', text: '첫 줄 first', inCohort: false }) : plain(path, init)));
  await sendTalk(phone, 'm-1'); stop();
  expect(told).toEqual([{ inspirationId: 's-1', lineStart: -1, lineEnd: -1 }]);
});
