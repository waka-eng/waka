// @vitest-environment jsdom
/**
 * A WIFI'S LOGIN PAGE IS NOT WAKA SAYING "DONE" (2026-12-29).
 *
 * A venue's wifi answers every request with its own page and a 200. Reads knew
 * that; a write took it for success, so a delete was "deleted", an edit let
 * its draft go and a chat waited for a reply to a message never sent. Half an
 * answer is the same: nobody knows what happened, so nothing is let go.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch`, as such a wifi, a line cut in
 * the middle of an answer, and one that takes a request and never answers.
 * Timers are fake in the last. The client is the real one.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { deleteAccount, deleteInspiration, fetchCurrentViewer, updateInspiration } from '../src/lib/api';
import { uploadToPresignedUrl } from '../src/lib/api/attachments';
import { deleteConversation, saveConversationMessage } from '../src/lib/api/conversations';
import { updatePrinciple } from '../src/lib/api/principles';

const id = '33333333-3333-4333-8333-333333333333';
const page = () => new Response('<!doctype html><h1>Log in to this network</h1>', { status: 200, headers: { 'content-type': 'text/html' } });
const answers = (make: () => Response) => { vi.stubGlobal('fetch', vi.fn(async () => make())); };
beforeEach(() => { localStorage.clear(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

const writes: Array<[string, () => Promise<unknown>]> = [
  ['an edit', () => updateInspiration(id, { text: '고친 말' })],
  ['a delete', () => deleteInspiration(id)],
  ['a chat message', () => saveConversationMessage(id, id, { id, content: '안녕', revision: 0 })],
  ['a chat’s delete', () => deleteConversation(id, id)],
  ['a principle', () => updatePrinciple(id, { statement: '고친 원칙' })],
];
it.each(writes)('%s answered by a login page did not happen', async (_name, write) => {
  answers(page);
  await expect(write()).rejects.toMatchObject({ status: 0, unsaid: true });
});
it.each(writes)('%s answered by half an answer is not known', async (_name, write) => {
  answers(() => new Response('{"inspiration":{"id":"33', { status: 200, headers: { 'content-type': 'application/json' } }));
  await expect(write()).rejects.toMatchObject({ status: 0 });
});
it('an answer with nothing in it is still an answer', async () => {
  answers(() => new Response(null, { status: 204 }));
  await expect(deleteInspiration(id)).resolves.toBeUndefined();
});
it('the wifi does not sign anyone out, erase an account or keep a picture', async () => {
  answers(page);
  await expect(fetchCurrentViewer()).rejects.toMatchObject({ status: 0 });
  await expect(deleteAccount('longenough1')).rejects.toMatchObject({ status: 0 });
  await expect(uploadToPresignedUrl('https://bucket.example.test/a', new Blob(['x']), {})).rejects.toMatchObject({ status: 0 });
});
it('a write nobody answers ends in a minute, and what was sent is not called off', async () => {
  vi.useFakeTimers();
  const fetch = vi.fn((_url: string, _init?: RequestInit) => new Promise<Response>(() => undefined));
  vi.stubGlobal('fetch', fetch);
  const ended = expect(updateInspiration(id, { text: '고친 말' })).rejects.toMatchObject({ status: 0 });
  await vi.advanceTimersByTimeAsync(60_000);
  await ended;
  expect(fetch.mock.calls[0]?.[1]?.signal ?? undefined, 'one that may be committing was cut off').toBeUndefined();
});
