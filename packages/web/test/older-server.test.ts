/** A NEW PAGE AGAINST THE SERVER OF THE RELEASE BEFORE IT (2026-12-30, `lib/api/older-server.ts`).
 * For the minutes a release takes, a field the old server does not know had the whole save
 * refused, and a refused save is never sent again by itself.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). The network (`fetch`): a server that refuses what it
 * does not know in the very words the last release answers with (read from its own schema and
 * `validationDetails`). The client is the real one. */
import { afterEach, expect, it, vi } from 'vitest';
import { createInspiration, updateInspiration } from '../src/lib/api';
import { postJson } from '../src/lib/api/http';
import { reactToLine } from '../src/lib/api/top-of-mind';

type Sent = { url: string; body: Record<string, unknown>; key: string | null };
const sent: Sent[] = [];
/** `knows`: what it takes; anything else is refused, named where `names`. */
const server = (knows: string[], names = true, more: Record<string, string[]> = {}) => vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
  const body = JSON.parse(String(init.body)) as Record<string, unknown>, headers = init.headers as Record<string, string>;
  sent.push({ url, body, key: headers['Idempotency-Key'] ?? null });
  const strange = (of: object, at = '') => Object.keys(of).filter((key) => !knows.includes(at + key));
  const say = (keys: string[]) => (keys.length ? [`Unrecognized key${keys.length > 1 ? 's' : ''}: ${keys.map((key) => `"${key}"`).join(', ')}`] : []);
  const top = strange(body), list = body.fromList ? strange(body.fromList, 'fromList.') : [];
  if (top.length || list.length || Object.keys(more).length) return Response.json({ error: 'Invalid capture payload', ...(names ? { details: { ...more, ...(top.length ? { body: say(top) } : {}), ...(list.length ? { fromList: say(list) } : {}) } } : {}) }, { status: 400 });
  return Response.json({ inspiration: { id: 'made' }, reaction: { kind: 'moved' } });
}));
afterEach(() => { vi.unstubAllGlobals(); sent.length = 0; });
const OLD = ['text', 'kind', 'source', 'fromList', 'fromList.itemId', 'fromList.revision', 'fromList.times'];

it('a photo or a voice note from a talk’s page is saved by the server before, once, as the same save', async () => {
  server(OLD);
  const input = { text: '첫차 타는 사람들이 빵을 산대요', kind: 'note' as const, source: 'app' as const, fromMoment: 'talk-1' };
  await expect(createInspiration(input, { profile: 'p', requestId: 'one-id' })).resolves.toMatchObject({ id: 'made' });
  expect(sent.map((one) => one.body)).toEqual([input, { text: input.text, kind: 'note', source: 'app' }]);
  expect(new Set(sent.map((one) => one.key))).toEqual(new Set(['one-id']));
  expect(input.fromMoment, 'what waits on the device was changed').toBe('talk-1');
});
it('so is a line kept with the words that were pressed', async () => {
  server(OLD);
  const fromList = { itemId: 'i', revision: 1, times: 1 };
  await postJson('/api/inspirations?profile=p', { text: '', fromList: { ...fromList, pressed: '빵을 산대요' } }, 'x');
  expect(sent.at(-1)!.body).toEqual({ text: '', fromList });
});
it('a face is given though that server says nothing of why it refused', async () => {
  server(['kind', 'line'], false);
  await postJson('/api/top-of-mind/entries/e/reaction', { kind: 'moved', line: '말', to: 'idea' }, 'x');
  expect(sent.map((one) => one.body)).toEqual([{ kind: 'moved', line: '말', to: 'idea' }, { kind: 'moved', line: '말' }]);
  sent.length = 0; server(['line'], false);
  await expect(reactToLine('e', '말', 'moved')).rejects.toMatchObject({ status: 400 });
  expect(sent).toHaveLength(1);
});
it('a save refused with no reason given is not sent again without its talk: nothing says that was it', async () => {
  server(OLD, false);
  await expect(createInspiration({ text: '말', fromMoment: 'talk-1' }, { profile: 'p', requestId: 'one-id' })).rejects.toMatchObject({ status: 400 });
  expect(sent).toHaveLength(1);
});
it('today’s server is asked once, and what is really wrong is still refused', async () => {
  server([...OLD, 'fromMoment']);
  await createInspiration({ text: '말', fromMoment: 'talk-1' });
  expect(sent).toHaveLength(1);
  sent.length = 0; server([...OLD, 'fromMoment'], true, { fromMoment: ['Invalid UUID'] });
  await expect(createInspiration({ text: '말', fromMoment: 'talk-1' })).rejects.toMatchObject({ status: 400 });
  expect(sent).toHaveLength(1);
  sent.length = 0; server(OLD, true, { text: ['Too long'] });
  await expect(createInspiration({ text: '말', fromMoment: 'talk-1' })).rejects.toMatchObject({ status: 400 });
  expect(sent.length).toBeLessThanOrEqual(2);
});
it('words of theirs are never left out to get through', async () => {
  server(['token', 'as']);
  await expect(postJson('/api/people/links/join', { token: 't', as: 'name', answer: '저는 새벽에 걸어요' }, 'x')).rejects.toMatchObject({ status: 400 });
  expect(sent).toHaveLength(1);
  sent.length = 0; server(['text']);
  await expect(updateInspiration('one', { text: '고친 말', fromMoment: 'talk-1' } as never)).rejects.toMatchObject({ status: 400 });
  expect(sent).toHaveLength(1);
});
