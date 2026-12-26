// @vitest-environment jsdom
/**
 * WHETHER A CHAT STILL STANDS, HEARD WITHOUT ASKING (2026-12-26). Home draws
 * its round Chat with nothing saved only when an earlier chat can be reached
 * through it, and it makes no request of its own to find out: `/auth/me`
 * carries it, the cached viewer carries it across a reload, starting a chat
 * or sending into one makes it true, and a chat's delete answers with
 * whether one is left. These pin each of those, per profile.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `fetch` only, the network under the
 * real `lib/api` functions, answering as the server does (`/auth/me` with
 * `hasChat`, a created conversation, a delete with `hasChat`). The store,
 * the API layer and `AuthProvider` are the shipped ones; `localStorage` is
 * jsdom's own.
 */
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fetchCurrentViewer } from '../src/lib/api';
import { createConversation, deleteConversation, openConversationWithQuestion, saveConversationMessage } from '../src/lib/api/conversations';
import { AuthProvider } from '../src/lib/auth-context';
import { chatStands, forgetChatStands, useChatStands } from '../src/lib/chat-stands';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const ME = '11111111-1111-4111-8111-111111111111', AGENT = '22222222-2222-4222-8222-222222222222', CHAT = '33333333-3333-4333-8333-333333333333';
const viewer = (hasChat?: boolean) => ({
  account: { id: 'account-1', email: 'ada@example.test', onboardingCompletedAt: '2026-01-01T00:00:00.000Z', isAdmin: false },
  profile: { id: ME, accountId: 'account-1', type: 'human', name: 'Ada', avatarUrl: null, preferredLocale: 'en-US', publicHandle: null, publicProfileEnabled: false, publicTopOfMindEnabled: false },
  ...(hasChat === undefined ? {} : { hasChat }),
});
const now = '2026-12-26T00:00:00.000Z';
const conversation = (profileId: string, words: string | null) => ({ generationEnabled: false, conversation: { id: CHAT, profileId, revision: words ? 1 : 0, createdAt: now, updatedAt: now,
  messages: words ? [{ id: 'm1', profileId, conversationId: CHAT, position: 1, role: 'user', content: words, createdAt: now }] : [] } });
const answers = (body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => Response.json(body)));

beforeEach(() => { localStorage.clear(); forgetChatStands(); });
afterEach(() => { vi.unstubAllGlobals(); });

it('reads it off /auth/me, and an answer without it says nothing', async () => {
  answers(viewer(true));
  expect(await fetchCurrentViewer()).toMatchObject({ hasChat: true });
  answers(viewer());
  expect(await fetchCurrentViewer()).not.toHaveProperty('hasChat');
});

it('is true once a chat is started or words are sent into one, for that profile only', async () => {
  answers(conversation(ME, 'What do I keep coming back to?'));
  await createConversation(ME, CHAT, undefined, undefined, { id: 'm1', content: 'What do I keep coming back to?' });
  expect(chatStands(ME)).toBe(true);
  expect(chatStands(AGENT), "another profile's chat made it true").toBe(false);
  forgetChatStands();
  await saveConversationMessage(ME, CHAT, { id: 'm1', content: 'What do I keep coming back to?', revision: 0 });
  expect(chatStands(ME)).toBe(true);
});

it('an opening question nobody has answered is not a chat that stands', async () => {
  answers(conversation(ME, null));
  await openConversationWithQuestion(ME, CHAT, {});
  expect(chatStands(ME)).toBe(false);
});

it('a delete says whether one is left: the last one takes it to false, without a second request', async () => {
  answers(conversation(ME, 'One'));
  await createConversation(ME, CHAT, undefined, undefined, { id: 'm1', content: 'One' });
  answers({ deleted: true, hasChat: true });
  await deleteConversation(ME, CHAT);
  expect(chatStands(ME)).toBe(true);
  const fetched = vi.fn(async () => Response.json({ deleted: true, hasChat: false }));
  vi.stubGlobal('fetch', fetched);
  await deleteConversation(ME, CHAT);
  expect(chatStands(ME)).toBe(false);
  expect(fetched).toHaveBeenCalledTimes(1);
  /* an older server that does not say leaves what was known */
  answers(conversation(ME, 'Two'));
  await createConversation(ME, CHAT, undefined, undefined, { id: 'm1', content: 'Two' });
  answers({ deleted: true });
  await deleteConversation(ME, CHAT);
  expect(chatStands(ME)).toBe(true);
});

it('a signed-in page hears it from the one /auth/me it already makes, keeps it for the next load, and forgets it at sign-out', async () => {
  let seen: boolean | null = null;
  function Probe(): null { seen = useChatStands(ME); return null; }
  const mount = async (): Promise<Root> => {
    const root = createRoot(document.createElement('div'));
    await act(async () => { root.render(createElement(AuthProvider, null, createElement(Probe))); });
    await act(async () => { await Promise.resolve(); });
    return root;
  };
  const fetched = vi.fn(async () => Response.json(viewer(true)));
  vi.stubGlobal('fetch', fetched);
  let root = await mount();
  expect(seen).toBe(true);
  expect(fetched.mock.calls.map(call => String(call[0])).filter(url => !url.includes('/auth/me')), 'a request was made for it').toEqual([]);
  /* the last chat is deleted while the page is up: the next load must not paint the circle */
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ deleted: true, hasChat: false })));
  await act(async () => { await deleteConversation(ME, CHAT); });
  expect(seen).toBe(false);
  expect(JSON.parse(localStorage.getItem('waka.auth.viewer')!).hasChat).toBe(false);
  vi.stubGlobal('fetch', vi.fn(async () => Response.json(conversation(ME, 'Again'))));
  await act(async () => { await createConversation(ME, CHAT, undefined, undefined, { id: 'm1', content: 'Again' }); });
  expect(JSON.parse(localStorage.getItem('waka.auth.viewer')!).hasChat).toBe(true);
  await act(async () => root.unmount());
  /* the next load: known at first paint, before the server has answered */
  forgetChatStands();
  vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
  root = await mount();
  expect(seen, 'the circle would arrive a moment after the bar').toBe(true);
  await act(async () => root.unmount());
  /* the server no longer confirms a session: nothing is kept for the next person */
  vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'Authentication required' }, { status: 401 })));
  root = await mount();
  expect(seen).toBe(false);
  expect(localStorage.getItem('waka.auth.viewer')).toBeNull();
  await act(async () => root.unmount());
});
