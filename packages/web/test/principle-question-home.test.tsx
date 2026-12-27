// @vitest-environment jsdom
/**
 * "IS THIS YOU?" ON HOME (founder, 2026-12-26). The creature asks it in its
 * bubble when home is opened, one sentence at a time; never right after a
 * save, when the after-save moment owns the bubble; and the Principles place
 * holds the same question, so answering in either place answers it in both.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` (the three layers, the seam
 * `helpers/render-home` names), `lib/api`'s save and the reads a mounted
 * world asks for on boot, its principle reads and the answers
 * (`createFeedback`, `answerFeedbackNovelty`, `disputePrinciple`,
 * `updatePrinciple`) served from one
 * small list this file owns, `lib/api/principles` and `lib/api/conversations`
 * (reads a mounted world makes), `lib/auth-context` (a signed-in owner),
 * `indexedDB` (fake-indexeddb, the draft store) and the canvas
 * (`helpers/canvas-stub`). The page, its bubble precedence, the Principles
 * place and the visit rules are the shipped ones.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, pressHomeBar, type MountedWorld } from './helpers/render-home';
import { answerFeedbackNovelty, createFeedback, type ApiPrinciple } from '../src/lib/api';
import { IDBFactory } from 'fake-indexeddb';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
const server = vi.hoisted(() => ({ rows: [] as ApiPrinciple[] }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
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
  fetchSaveReaction: vi.fn(async () => ({ phase: 'pending' })),
  fetchCloseSaves: vi.fn(async () => []),
  fetchUnsaidReaction: vi.fn(async () => null),
  markReactionSaid: vi.fn(async () => {}),
  answerSaveReaction: vi.fn(async () => {}),
  fetchTheWeather: vi.fn(async () => ({ told: null, antechamber: [], days: [] })),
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
beforeEach(() => { vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
/** What the creature's bubble asks, by the sentence's id. */
const askedOnHome = () => [...world!.container.querySelectorAll<HTMLElement>('.jar-char-bubble [data-principle-question]')].map(node => node.dataset.principleQuestion);
const askedInPrinciples = () => [...world!.container.querySelectorAll<HTMLElement>('.waka-held-asks [data-principle-question]')].map(node => node.dataset.principleQuestion);
const press = async (selector: string) => { await act(async () => { world!.container.querySelector<HTMLButtonElement>(selector)!.click(); }); await settle(); };
/** Home opened again: back from the background. */
const reopen = async () => { await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); };

it('asks one sentence at a time in the bubble, and the next only on a later opening of home', async () => {
  server.rows = [row('held', 1, false), row('a', 2), row('b', 3)];
  world = await mountWorld(FACTS); await settle();
  expect(askedOnHome(), 'both waiting sentences were asked at once').toEqual(['a']);
  const bubble = world.container.querySelector('.jar-char-bubble [data-principle-question]')!;
  expect(bubble.textContent).toContain('Is this you?');
  expect([...bubble.querySelectorAll('button')].map(button => button.textContent)).toEqual(['Yes', 'Not quite', 'No']);

  await press('.jar-char-bubble [data-answer="yes"]');
  expect(createFeedback).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'principle', targetId: 'a', value: 'true' }));
  expect(askedOnHome(), 'the next question came up right after the answer').toEqual([]);

  await reopen();
  expect(askedOnHome()).toEqual(['b']);
});

/* AFTER A YES (goal principles-find-people, phase 3). The server here answers
   the yes with a verdict that has an id, as the real one does. */
it('after a yes the bubble keeps the sentence for one optional press, then the visit is over; the next sentence waits', async () => {
  server.rows = [row('a', 2), { ...row('sharp', 3), chosenOver: 'the platform' }];
  vi.mocked(createFeedback).mockImplementationOnce(async input => {
    server.rows = server.rows.map(item => item.id === input.targetId ? { ...item, proposed: undefined, heldSince: '2026-12-27T00:00:00Z' } : item);
    return { id: 'verdict-1' } as never;
  });
  world = await mountWorld(FACTS); await settle();
  expect(askedOnHome(), 'the sentence that kept a trade-off was not asked first').toEqual(['sharp']);
  await press('.jar-char-bubble [data-answer="yes"]');
  const bubble = world.container.querySelector('.jar-char-bubble [data-principle-question]')!;
  expect(askedOnHome()).toEqual(['sharp']);
  expect([...bubble.querySelectorAll('button')].map(button => button.textContent)).toEqual(['I knew this', "I hadn't seen this"]);
  await press('.jar-char-bubble [data-answer="new"]');
  expect(answerFeedbackNovelty).toHaveBeenCalledWith('verdict-1', 'new');
  expect(askedOnHome()).toEqual([]);
  await reopen();
  expect(askedOnHome()).toEqual(['a']);
});

it('never asks right after a save: the question waits for the next time home is opened', async () => {
  server.rows = [row('a', 1)];
  world = await mountWorld(FACTS); await settle();
  expect(askedOnHome()).toEqual(['a']);

  await pressHomeBar(world.container, 'Save an inspiration'); await settle();
  expect(askedOnHome(), 'the question stood over the person typing').toEqual([]);
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Glued the chair myself.');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  await settle();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent, 'the after-save moment did not have the bubble').toContain('Saved');
  expect(askedOnHome()).toEqual([]);

  /* The after-save bubble has gone, and the visit is still done asking. */
  await settle(2_000, 20);
  expect(askedOnHome(), 'the question came back in the same visit as the save').toEqual([]);

  await reopen();
  expect(askedOnHome()).toEqual(['a']);
});

it('the Principles place holds the same question; answering there answers it on home', async () => {
  server.rows = [row('held', 1, false), row('a', 2), row('b', 3)];
  world = await mountWorld(FACTS, { initialEntries: ['/?open=principles'] }); await settle();
  expect(askedInPrinciples()).toEqual(['a']);
  expect(askedOnHome(), 'home and the Principles place asked different things').toEqual(['a']);
  /* What is held is listed; a sentence still asked is not among it. */
  expect([...world.container.querySelectorAll('.waka-held .waka-held-words')].map(node => node.textContent)).toEqual(['Sentence held.']);

  /* 2026-12-27: the question stands in the creature's bubble on this page too (it was `.waka-held-ask`, a card). */
  await press('.waka-held-asks [data-answer="no"]');
  expect(askedInPrinciples()).toEqual([]);
  expect(askedOnHome(), 'home still asked what was answered in Principles').toEqual([]);
  expect([...world.container.querySelectorAll('.waka-held .waka-held-words')].map(node => node.textContent)).toEqual(['Sentence held.']);
});

it('after a yes in the Principles place the sentence is shown once: in the bubble, then in the list when the second step ends', async () => {
  server.rows = [row('held', 1, false), row('a', 2)];
  vi.mocked(createFeedback).mockImplementationOnce(async input => {
    server.rows = server.rows.map(item => item.id === input.targetId ? { ...item, proposed: undefined, heldSince: '2026-12-27T00:00:00Z' } : item);
    return { id: 'verdict-2' } as never;
  });
  world = await mountWorld(FACTS, { initialEntries: ['/?open=principles'] }); await settle();
  const listed = () => [...world!.container.querySelectorAll('.waka-held .waka-held-words')].map(node => node.textContent);
  await press('.waka-held-asks [data-answer="yes"]');
  expect(askedInPrinciples()).toEqual(['a']);
  expect(world.container.querySelector('.waka-held-asks [data-answer="knew"]'), 'the second step did not show').not.toBeNull();
  expect(listed(), 'the sentence stood in the bubble and in the list at once').toEqual(['Sentence held.']);
  await press('.waka-held-asks [data-answer="knew"]');
  expect(answerFeedbackNovelty).toHaveBeenCalledWith('verdict-2', 'knew');
  expect(askedInPrinciples()).toEqual([]);
  expect(listed()).toEqual(['Sentence held.', 'Sentence a.']);
});

it('answering on home clears it from the Principles place', async () => {
  server.rows = [row('held', 1, false), row('a', 2)];
  world = await mountWorld(FACTS); await settle();
  await press('.jar-char-bubble [data-answer="yes"]');
  /* The star at home's edge walks to the Principles place. */
  await act(async () => { world!.container.querySelector<HTMLButtonElement>('.waka-principles-spark')!.click(); }); await settle(300, 20);
  expect(world.container.querySelector('.waka-over--principles'), 'the Principles place did not open').not.toBeNull();
  expect(askedInPrinciples()).toEqual([]);
  expect([...world.container.querySelectorAll('.waka-held .waka-held-words')].map(node => node.textContent)).toEqual(['Sentence held.', 'Sentence a.']);
});
