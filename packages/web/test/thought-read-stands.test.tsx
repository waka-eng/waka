// @vitest-environment jsdom
/**
 * THE THOUGHT THEY READ IS THERE WHEN HOME IS OPENED AGAIN (walked, 2026-12-31).
 *
 * Somebody new saved once, read what WAKA thought of it, and opened WAKA again ten to
 * twenty seconds later, before any guess was written: "Is this you?" stood alone and the
 * thought was at no dot for the whole visit. What they read stands first; the question
 * is behind it.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): what `principle-question-home` mocks, for the same
 * reasons: `lib/data`, `lib/api`, `lib/api/principles` and `lib/api/conversations` (the reads
 * a mounted world makes on boot, through `helpers/render-home`), `lib/auth-context` (the
 * sign-in), `indexedDB` and the canvas (`helpers/canvas-stub`). The save's own answer is served here as the server serves one
 * already said: ready, and offered no second time.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, type MountedWorld } from './helpers/render-home';
import { fetchHunch, fetchSaveReaction, type ApiPrinciple } from '../src/lib/api';
import { IDBFactory } from 'fake-indexeddb';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
const THOUGHT = vi.hoisted(() => 'Whoever bakes it greets it first.');
const server = vi.hoisted(() => ({ rows: [] as ApiPrinciple[] }));
/** When the save was made: just now, unless a test says otherwise. */
const when = vi.hoisted(() => ({ ago: 0 }));
vi.mock('../src/lib/data', async original => { const theirs = dataMockFrom(FACTS);
  return { ...await original<typeof import('../src/lib/data')>(), ...theirs, loadInspirations: async () => { const all = await theirs.loadInspirations();
    return { ...all, inspirations: all.inspirations.map(row => ({ ...row, capturedMs: Date.now() - when.ago, updatedMs: Date.now() - when.ago })) }; } }; });
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  createInspiration: vi.fn(async (input: { text: string }) => ({ id: 'new-save', profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app',
    visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  /* The server's side of the three answers: yes holds it, no takes it away. */
  fetchPrinciples: vi.fn(async () => server.rows),
  createFeedback: vi.fn(async (input: { targetId: string }) => {
    server.rows = server.rows.map(row => row.id === input.targetId ? { ...row, proposed: undefined, heldSince: '2026-12-26T00:00:00Z' } : row); return {};
  }),
  answerFeedbackNovelty: vi.fn(async () => ({})),
  disputePrinciple: vi.fn(async (id: string) => { server.rows = server.rows.filter(row => row.id !== id); }),
  updatePrinciple: vi.fn(async () => ({})),
  fetchSaveReaction: vi.fn(async () => ({ phase: 'ready', thought: THOUGHT, does: 'idea' })),
  fetchCloseSaves: vi.fn(async () => []),
  fetchUnsaidReaction: vi.fn(async () => null),
  fetchHunch: vi.fn(async () => null),
  markReactionSaid: vi.fn(async () => {}),
  answerSaveReaction: vi.fn(async () => {}),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'ask-owner', email: 'ask@example.test' },
    profile: { id: 'profile-viewer', name: 'Owner', type: 'human' }, profiles: [], refresh: async () => {}, signOut: async () => {} };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: server.rows, status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(),
  prepareConversationOpening: vi.fn(),
  listConversations: vi.fn(async (profileId: string) => ({ profileId, conversations: [], generationEnabled: false })) }));

const row = (id: string, rank: number, proposed = true): ApiPrinciple => ({ id, statement: `Sentence ${id}.`, statementRevision: '1', type: 'maxim',
  state: 'held', origin: 'minted', rank, locked: false, heldSince: proposed ? null : '2026-12-01T00:00:00Z', conflictsWithId: null,
  citedSignals: [], createdAt: '2026-12-26T00:00:00Z', ...(proposed ? { proposed: true } : {}) });

let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { when.ago = 15_000; vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle(ms = 100, turns = 14) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const all = (selector: string) => [...world!.container.querySelectorAll<HTMLElement>(selector)];
const bubble = () => all('.jar-char-bubble')[0]?.textContent ?? '', asked = () => all('.jar-char-bubble [data-principle-question]').length;
const go = async (at: number) => { await act(async () => all('.jar-char-line-go')[at]!.click()); await settle(); };

it('the thought they read stands first, and "Is this you?" is one press behind it', async () => {
  server.rows = [row('a', 1)];
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain(THOUGHT); expect(asked()).toBe(0);
  expect(all('.jar-char-line-go')).toHaveLength(2);
  await go(1); expect(asked()).toBe(1);
  await go(0); expect(bubble()).toContain(THOUGHT);
});
it('the question is never drawn first and then taken away', async () => {
  server.rows = [row('a', 1)];
  let answer: (value: unknown) => void = () => {}; vi.mocked(fetchSaveReaction).mockImplementationOnce(() => new Promise(done => { answer = done as typeof answer; }) as never);
  world = await mountWorld(FACTS); await settle(100, 6);
  expect(asked(), 'it asked before it knew what they had read').toBe(0);
  await act(async () => answer({ phase: 'ready', thought: THOUGHT })); await settle();
  expect(bubble()).toContain(THOUGHT);
});
it('nor before it is known whether there is a guess', async () => {
  server.rows = [row('a', 1)];
  let guess: (value: null) => void = () => {}; vi.mocked(fetchHunch).mockImplementationOnce(() => new Promise(done => { guess = done; }));
  world = await mountWorld(FACTS); await settle(100, 6);
  expect(asked()).toBe(0);
  await act(async () => guess(null)); await settle();
  expect(bubble()).toContain(THOUGHT);
});
it('not known in time, or a thought of yesterday: the question stands, as it did', async () => {
  server.rows = [row('a', 1)];
  vi.mocked(fetchSaveReaction).mockImplementationOnce(() => new Promise(() => {}) as never);
  world = await mountWorld(FACTS); await settle(200, 20);
  expect(asked()).toBe(1);
  world.unmount(); when.ago = 2 * 86_400_000; vi.mocked(fetchSaveReaction).mockClear();
  world = await mountWorld(FACTS); await settle(200, 20);
  expect(asked()).toBe(1); expect(vi.mocked(fetchSaveReaction)).not.toHaveBeenCalled();
});
