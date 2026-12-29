// @vitest-environment jsdom
/**
 * WHAT THE APP SENDS LATER BY ITSELF IS ITS WRITER'S (2026-12-29). The cookie
 * is the whole browser's: when what waited goes, another person may be signed
 * in. Then nothing of it is theirs, and "there is no such inspiration", which
 * is all their session is told, is not "it was deleted": it waits as it was.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). `fetch` only: a server that answers as
 * the person signed in now, 404 for anything of another's. The outboxes, the
 * client and the device's storage are real.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { answerPodStep, answerTonightLine, answerWeekReading, setPodMet } from '../src/lib/api/cohorts';
import { updateAuthPreferences, updateAuthProfile } from '../src/lib/api/auth';
import { flushChatMessages, forgetChatOutbox } from '../src/lib/chat-outbox';
import { pendingConversationDrafts, storeConversationDraft } from '../src/lib/conversation-drafts';
import { flushNoteEdits, noteEditsWaiting, readNoteEdit, sendNoteEditLater, writeNoteEdit } from '../src/lib/note-edit-drafts';
import { enqueueWeekSaves, flushWeekOutbox, inspirationBody, weekOutboxWaiting } from '../src/lib/week-outbox';

const writer = { accountId: '11111111-1111-4111-8111-111111111111', profileId: '22222222-2222-4222-8222-222222222222' };
const other = { accountId: '44444444-4444-4444-8444-444444444444', profileId: '55555555-5555-4555-8555-555555555555' };
let here: typeof writer, saveIsGone: boolean, asked: string[];
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
beforeEach(() => {
  localStorage.clear(); forgetChatOutbox(); here = other; saveIsGone = true; asked = [];
  vi.stubGlobal('fetch', async (path: string, init: RequestInit = {}) => {
    const url = new URL(path, 'http://waka.test'); asked.push(`${init.method ?? 'GET'} ${url.pathname}${url.search}`);
    if (url.pathname === '/api/auth/me') return json(200, { account: { id: here.accountId }, profile: { id: here.profileId } });
    if (url.pathname.includes('/save-requests/') || url.pathname.includes('save-request')) return json(200, { saveRequest: { requestId: '77777777-7777-4777-8777-777777777777', operation: 'inspiration', inspirationId: 's-1', reflectionId: null, processing: { inspirationId: 's-1', profileId: writer.profileId }, createdAt: '' } });
    return json(404, { error: 'Not found' });
  });
});
afterEach(() => { vi.unstubAllGlobals(); });
const signal = () => new AbortController().signal;

const edit = () => { const row = writeNoteEdit(writer, 'n-1', 'as it was', 'as edited 고친 말', null); sendNoteEditLater(writer, 'n-1', row!.revision); };
it('an edit: another person signed in, it waits as it is; its own writer told it is gone, it becomes a new one', async () => {
  edit(); await flushNoteEdits(writer.accountId, signal());
  expect([noteEditsWaiting(writer.accountId), weekOutboxWaiting(writer)]).toEqual([1, 0]);
  expect(readNoteEdit(writer, 'n-1')?.text).toBe('as edited 고친 말');
  here = writer; await flushNoteEdits(writer.accountId, signal());
  expect([noteEditsWaiting(writer.accountId), weekOutboxWaiting(writer)]).toEqual([0, 1]);
});

const chat = '33333333-3333-4333-8333-333333333333';
it('a chat message: another person signed in, it stays in its chat; its own writer told the chat is gone, it waits in a new one', async () => {
  storeConversationDraft(writer, chat, { id: '66666666-6666-4666-8666-666666666666', writer: '88888888-8888-4888-8888-888888888888', updatedAt: Date.now(), content: '보내던 말', revision: 0, pending: true } as never);
  await flushChatMessages(writer, signal());
  expect(pendingConversationDrafts(writer).map((row) => row.journal)).toEqual([chat]);
  here = writer; await flushChatMessages(writer, signal());
  expect(pendingConversationDrafts(writer)).toEqual([]);
  expect(Object.keys(localStorage).some((key) => key.includes('new:general'))).toBe(true);
});

it('a save whose answer was lost: the person changed between two questions, and it is not let go of as deleted', async () => {
  const requestId = '77777777-7777-4777-8777-777777777777';
  await enqueueWeekSaves(writer, [{ text: '아직 모르는 저장', media: [], sent: { requestId, input: inspirationBody('아직 모르는 저장', []) } }], null);
  await flushWeekOutbox(writer).catch(() => undefined);
  expect(weekOutboxWaiting(writer)).toBe(1);
});

it('a name, a language, and what a pod or a reading was told say whose they are', async () => {
  const all = [updateAuthProfile({ name: '이름', preferredLocale: 'ko-KR' }, writer.profileId), updateAuthPreferences({ preferredLocale: 'ko-KR' }, writer.profileId),
    answerPodStep('g', 'done', writer.profileId), setPodMet('g', true, 'online', writer.profileId),
    answerWeekReading('g', 'r', 'true', null, writer.profileId), answerTonightLine('g', 'l', 'true', null, writer.profileId)];
  await Promise.allSettled(all);
  expect(asked).toHaveLength(6);
  for (const one of asked) expect(one).toMatch(new RegExp(`\\?as=${writer.profileId}$`));
});
