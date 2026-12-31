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
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { actName, underWaka } from './helpers/under-waka';
import { act } from 'react';
import { useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, pressHomeBar, type MountedWorld } from './helpers/render-home';
import { answerFeedbackNovelty, createFeedback, updatePrinciple, type ApiPrinciple } from '../src/lib/api';
import { IDBFactory } from 'fake-indexeddb';
import { renderToStaticMarkup } from 'react-dom/server';
import { BubbleOf, fromRow } from '../src/components/ReadingBubbleText';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
const server = vi.hoisted(() => ({ rows: [] as ApiPrinciple[] }));
const READING = vi.hoisted(() => ({ lines: [] as string[] }));
vi.mock('../src/lib/data', async original => { const theirs = dataMockFrom(FACTS);
  return { ...await original<typeof import('../src/lib/data')>(), ...theirs,
    loadTopOfMind: async (...args: never[]) => READING.lines.length ? { id: 'reading', version: 1, reason: 'initial', createdMs: Date.now(), lineReports: true, entries: READING.lines.map((body, sortOrder) => ({
      id: `line-${sortOrder}`, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1 })) } : (theirs as { loadTopOfMind: (...args: never[]) => Promise<unknown> }).loadTopOfMind(...args) }; });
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
beforeEach(() => { READING.lines = []; vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); vi.clearAllMocks(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); });
async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
/** What the creature's bubble asks, by the sentence's id. */
const askedOnHome = () => [...world!.container.querySelectorAll<HTMLElement>('.jar-char-bubble [data-principle-question]')].map(node => node.dataset.principleQuestion);
const askedInPrinciples = () => [...world!.container.querySelectorAll<HTMLElement>('.waka-held-asks [data-principle-question]')].map(node => node.dataset.principleQuestion);
const press = async (selector: string) => { await act(async () => { world!.container.querySelector<HTMLButtonElement>(selector)!.click(); }); await settle(); };
/** What the bubble says after the second answer, and the rows under it. */
const onward = () => { const node = world!.container.querySelector('.jar-char-bubble [data-principle-onward]');
  return node && { says: node.querySelector('.jar-char-bubble-reading')!.textContent, rows: underWaka(world!.container).map(actName) }; };
const elsewhere = async () => { await act(async () => { document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })); }); await settle(); };
it('keeps its name on the page of what it came from (walked, 2026-12-31)', async () => {
  server.rows = [strained()];
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelector('.jar-char-bubble-of')!.textContent).toBe('Is this you?');
  await press('.jar-char-bubble-door');
  const page = document.querySelector('.waka-over--line')!;
  expect(page.querySelector('.waka-line-said')!.textContent).toBe('Sentence eat.');
  expect(page.querySelector('.jar-char-bubble-of')?.textContent, 'on its own page the question had no name').toBe('Is this you?');
});

/** Home opened again: back from the background. */
const waka = async () => { await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(); };
const reopen = async () => { await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); await settle(); };

it('asks one sentence at a time in the bubble, and the next only on a later opening of home', async () => {
  server.rows = [row('held', 1, false), row('a', 2), row('b', 3)];
  world = await mountWorld(FACTS); await settle();
  expect(askedOnHome(), 'both waiting sentences were asked at once').toEqual(['a']);
  const bubble = world.container.querySelector('.jar-char-bubble [data-principle-question]')!;
  expect(bubble.textContent).toContain('Is this you?');
  expect(underWaka(world.container).map(actName)).toEqual(['Yes', 'Not quite', 'No']);

  await press('.waka-under [data-answer="yes"]');
  expect(createFeedback).toHaveBeenCalledWith(expect.objectContaining({ targetType: 'principle', targetId: 'a', value: 'true' }));
  expect(askedOnHome(), 'the next question came up right after the answer').toEqual([]);

  /* 2026-12-31: what stood when they looked away stands until they press, the ask for screenshots too; their next presses go past it, to the held one, and round to the next sentence. */
  await reopen(); expect(askedOnHome(), 'it took the place of what they were reading').toEqual([]); await waka(); await waka();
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
  await press('.waka-under [data-answer="yes"]');
  const bubble = world.container.querySelector('.jar-char-bubble [data-principle-question]')!;
  expect(askedOnHome()).toEqual(['sharp']);
  expect(underWaka(world.container).map(actName)).toEqual(['I knew this', "I hadn't seen this"]);
  await press('.waka-under [data-answer="new"]');
  expect(answerFeedbackNovelty).toHaveBeenCalledWith('verdict-1', 'new');
  /* 2026-12-28: that answer is a measure of ours, so the bubble goes on once more; no question is written yet, so it offers the talk. */
  expect(onward()).toEqual({ says: 'Sentence sharp.', rows: ['Talk about this'] });
  await elsewhere();
  expect(askedOnHome()).toEqual([]);
  await reopen(); expect(askedOnHome()).toEqual([]); await waka(); await waka();
  expect(askedOnHome()).toEqual(['a']);
});

/* WHAT A YES LEADS TO IS THEIRS (first-week audit, 2026-12-28). */
const strained = (over: Partial<ApiPrinciple> = {}): ApiPrinciple => ({ ...row('eat', 1), chosenOver: 'the counter', unlessWhen: 'when I am starving', citedSignals: [{ id: 's', statement: 'Meals',
  examples: [{ text: 'Set the table for one tonight.', createdAt: '2026-12-02T00:00:00Z', inspirationId: 'table' }, { text: 'Starving, so I ate at the counter.', createdAt: '2026-12-09T00:00:00Z', inspirationId: 'counter' }] }], ...over });
const sayYes = async (then: 'knew' | 'new' = 'knew') => {
  vi.mocked(createFeedback).mockImplementationOnce(async input => {
    server.rows = server.rows.map(item => item.id === input.targetId ? { ...item, proposed: undefined, heldSince: '2026-12-27T00:00:00Z' } : item);
    return { id: 'verdict-3' } as never;
  });
  await press('.waka-under [data-answer="yes"]'); await press(`.waka-under [data-answer="${then}"]`);
};
it('a yes is followed by the one day of theirs that went another way, in its own words, and the row puts it beside the principle', async () => {
  server.rows = [strained()];
  world = await mountWorld(FACTS); await settle(); await sayYes();
  expect(onward()).toEqual({ says: 'Starving, so I ate at the counter.', rows: ['See it beside the principle'] });
  expect(world.container.querySelector('.jar-char-bubble [data-ground-save]'), 'the bubble held a card').toBeNull();
  await press('.waka-under button');
  const page = document.querySelector('.waka-over--line')!;
  expect(page.querySelector('.waka-line-said')?.textContent).toBe('Sentence eat.');
  expect([...page.querySelectorAll('[data-against], [data-ground-save]')].map(node => node.getAttribute('data-ground-save') ?? node.textContent)).toEqual(['table', 'But this day went another way', 'counter']);
});
it.each([
  ['no exception was ever shown', { unlessWhen: null }],
  ['none of theirs says it', { unlessWhen: 'when guests come over' }],
  ['the words are their own', { chosenOverByOwner: true }],
  ['its support changed', { supportChanged: true }],
])('WAKA stays quiet about another way when %s, and their next question comes instead', async (_why, over) => {
  server.rows = [strained({ asks: ['What does a table change?'], ...over })];
  world = await mountWorld(FACTS); await settle(); await sayYes('new');
  expect(onward()).toEqual({ says: 'What does a table change?', rows: ['Hear the answer'] });
});

it('never asks right after a save: the question waits for the next time home is opened', async () => {
  server.rows = [row('a', 1)];
  world = await mountWorld(FACTS); await settle();
  expect(askedOnHome()).toEqual(['a']);

  await pressHomeBar(world.container, 'New inspiration'); await settle();
  expect(askedOnHome(), 'the question stood over the person typing').toEqual([]);
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Glued the chair myself.');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  await settle();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent, 'the after-save moment did not have the bubble').toContain('Glued the chair myself');
  expect(askedOnHome()).toEqual([]);

  /* However long they stay, the visit is done asking. */
  await settle(2_000, 45);
  expect(askedOnHome(), 'the question came back in the same visit as the save').toEqual([]);

  /* The next opening; "Saved" itself stands until they press (2026-12-30). */
  await reopen();
  await press('.jar-char-press');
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
  await press('.waka-under-flow [data-answer="no"]');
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
  await press('.waka-under-flow [data-answer="yes"]');
  expect(askedInPrinciples()).toEqual(['a']);
  expect(world.container.querySelector('.waka-under-flow [data-answer="knew"]'), 'the second step did not show').not.toBeNull();
  expect(listed(), 'the sentence stood in the bubble and in the list at once').toEqual(['Sentence held.']);
  await press('.waka-under-flow [data-answer="knew"]');
  expect(answerFeedbackNovelty).toHaveBeenCalledWith('verdict-2', 'knew');
  expect(world.container.querySelector('.waka-held-asks [data-principle-onward]'), 'the yes led nowhere').not.toBeNull();
  expect(listed(), 'the sentence stood in the bubble and in the list at once').toEqual(['Sentence held.']);
  await elsewhere();
  expect(askedInPrinciples()).toEqual([]);
  expect(listed()).toEqual(['Sentence held.', 'Sentence a.']);
});

it('answering on home clears it from the Principles place', async () => {
  server.rows = [row('held', 1, false), row('a', 2)];
  world = await mountWorld(FACTS); await settle();
  await press('.waka-under [data-answer="yes"]');
  /* The star at home's edge walks to the Principles place. */
  await act(async () => { world!.container.querySelector<HTMLButtonElement>('.waka-principles-spark')!.click(); }); await settle(300, 20);
  expect(world.container.querySelector('.waka-over--principles'), 'the Principles place did not open').not.toBeNull();
  expect(askedInPrinciples()).toEqual([]);
  expect([...world.container.querySelectorAll('.waka-held .waka-held-words')].map(node => node.textContent)).toEqual(['Sentence held.', 'Sentence a.']);
});

/* ═══ WHAT THE SENTENCE CAME FROM IS ITS OWN PAGE (founder, 2026-12-28: "too
   much going on") ═══ The bubble holds the sentence and its answers, on home and on
   Principles; the sentence is the way to the saves behind it. */
const cited = (id: string, rank: number): ApiPrinciple => ({ ...row(id, rank), citedSignals: [{ id: 'g', statement: 'A note the machine wrote', reviewExamples: [],
  examples: [{ text: 'Glued the chair myself.', createdAt: '2026-11-02T03:00:00Z', inspirationId: 'glue' }, { text: 'Baked it from the starter.', createdAt: '2026-10-02T03:00:00Z', inspirationId: 'bread' }] }] } as unknown as ApiPrinciple);
const linePage = () => document.querySelector<HTMLElement>('.waka-over--line');
const onIt = () => [...linePage()!.querySelectorAll<HTMLElement>('[data-ground-save]')].map(node => node.dataset.groundSave);
const leave = async () => { await act(async () => linePage()!.querySelector<HTMLButtonElement>('.chat-back-now, .waka-surface-back')!.click()); await settle(); };
const noSaveIn = (bubble: Element) => { expect(bubble.querySelector('[data-ground-save], img')).toBeNull(); expect(bubble.textContent).not.toMatch(/Glued|Baked|machine/); };

it.each([['home', '/', '.jar-char-bubble'], ['Principles', '/?open=principles', '.waka-held-asks']])('asks with the sentence alone on %s; pressed, it opens where it came from, and "<" is back at the same question', async (_, href, place) => {
  server.rows = [cited('a', 1)];
  world = await mountWorld(FACTS, { initialEntries: [href] }); await settle();
  const bubble = () => world!.container.querySelector<HTMLElement>(`${place} [data-principle-question]`)!;
  noSaveIn(bubble());
  expect(bubble().querySelectorAll('button:not(.jar-char-bubble-door)'), 'an answer stands in the bubble').toHaveLength(0);
  const under = [...world.container.querySelectorAll<HTMLButtonElement>(`${place === '.jar-char-bubble' ? '.waka-under' : '.waka-under-flow'} button`)], opens = bubble().querySelector<HTMLButtonElement>('.jar-char-bubble-door');
  expect(opens?.title).toBe('See where this came from');
  expect(under.map(button => button.textContent)).toEqual(['Yes', 'Not quite', 'No']);

  await act(async () => opens!.click()); await settle();
  expect(onIt(), 'not what it came from, the earliest first').toEqual(['bread', 'glue']);
  expect(linePage()!.querySelector('.waka-line-said')?.textContent).toBe('Sentence a.');
  expect(linePage()!.querySelector('.waka-line-asks, .waka-line-more'), 'the page asks a second time').toBeNull();
  expect(createFeedback, 'opening it was taken for an answer').not.toHaveBeenCalled();

  await leave();
  expect(linePage()).toBeNull();
  expect(bubble()?.textContent, 'the question was lost on the way back').toContain('Sentence a.');
  await press(`${place === '.jar-char-bubble' ? '.waka-under' : '.waka-under-flow'} [data-answer="no"]`);
  expect(bubble()).toBeNull();
});

it('an address of its own: opened cold it reads, and leads home to the question', async () => {
  server.rows = [cited('a', 1)];
  world = await mountWorld(FACTS, { initialEntries: ['/?open=line&line=a'] }); await settle();
  expect(onIt()).toEqual(['bread', 'glue']);
  await leave();
  expect(askedOnHome()).toEqual(['a']);
});

it('a sentence with nothing to show has no mark and opens nothing', async () => {
  server.rows = [row('a', 1)];
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelector('.jar-char-bubble [data-opens], .jar-char-bubble-door')).toBeNull();
});

it('their own words are given back when they do not go, and the sentence is not a way out of them', async () => {
  server.rows = [cited('a', 1)];
  vi.mocked(updatePrinciple).mockRejectedValueOnce(new Error('offline'));
  world = await mountWorld(FACTS); await settle();
  await press('.waka-under [data-answer="not-quite"]');
  const field = () => world!.container.querySelector<HTMLTextAreaElement>('.jar-char-bubble textarea.waka-ask-edit')!;
  expect(world.container.querySelector('.jar-char-bubble')!.textContent, 'two questions in one bubble').not.toContain('Is this you?');
  expect(world.container.querySelector('.jar-char-bubble [data-opens], .jar-char-bubble-door'), 'a press would have thrown the words away').toBeNull();
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), 'I trust what I made.'); field().dispatchEvent(new Event('input', { bubbles: true })); });
  await press('.waka-under [data-answer="save"]');
  expect(field().value).toBe('I trust what I made.');
  expect(world.container.querySelector('.jar-char-bubble [role="alert"]')?.textContent).toBeTruthy();
  noSaveIn(world.container.querySelector('.jar-char-bubble')!);
});

it('says where a press on the sentence goes in both languages, and Escape on the page is its "<"', async () => {
  for (const [locale, goes] of [['en-US', 'See where this came from'], ['ko-KR', '어디서 나온 생각인지 보기']] as const) expect(renderToStaticMarkup(<BubbleOf open={fromRow(locale, () => undefined)}>A.</BubbleOf>)).toContain(`title="${goes}"`);
  server.rows = [cited('a', 1)];
  world = await mountWorld(FACTS); await settle();
  await press('.jar-char-bubble-door');
  await act(async () => { linePage()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle();
  expect(linePage()).toBeNull();
  expect(askedOnHome()).toEqual(['a']);
});

/* An audit of a student's first week, 2026-12-28: the phone closed the app on it. */
it('what they were writing in the sentence is still in it when the app is opened again', async () => {
  server.rows = [row('p1', 1)];
  world = await mountWorld(FACTS); await settle();
  await press('.waka-under [data-answer="not-quite"]');
  const field = () => world!.container.querySelector<HTMLTextAreaElement>('.jar-char-bubble textarea.waka-ask-edit');
  const type = (words: string) => act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field()!, words); field()!.dispatchEvent(new Event('input', { bubbles: true })); });
  await type('I leave room, mostly on Sundays');
  world.unmount(); world = await mountWorld(FACTS); await settle();
  expect(field()?.value).toBe('I leave room, mostly on Sundays');
  /* put away, it is the question again, and stays so */
  await act(async () => { field()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle();
  expect(field()).toBeNull();
  world.unmount(); world = await mountWorld(FACTS); await settle();
  expect(field()).toBeNull();
});
/* THE SENTENCE THEY SAID YES TO STANDS ONCE (2026-12-29): its dot was still there for the second
   answer when the same words came up behind it as the principle of the day. */
let goHome: () => void; function Home() { const go = useNavigate(); goHome = () => go('/'); return null; }
const linesBehind = () => world!.container.querySelectorAll('.jar-char-line-go').length;
it.each([['on home', '/'], ['on its page', '/?open=principles'], ['on another device', '/']])('a yes given %s does not say the sentence on two dots', async (where, at) => {
  server.rows = [row('a', 2)]; READING.lines = ['You guard your evenings.'];
  vi.mocked(createFeedback).mockImplementationOnce(async input => {
    server.rows = server.rows.map(item => item.id === input.targetId ? { ...item, proposed: undefined, heldSince: '2026-12-27T00:00:00Z' } : item);
    return { id: 'verdict-9' } as never;
  });
  world = await mountWorld(FACTS, { initialEntries: [at], routerTools: <Home /> }); await settle();
  if (where === 'on another device') { server.rows = [{ ...row('a', 2, false) }]; await reopen(); await settle(1000); expect(linesBehind()).toBe(2); return; }
  if (at === '/') { expect(linesBehind(), 'the reading and the question').toBe(2); await act(async () => { world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')[1]!.click(); }); await settle(); }
  await press(at === '/' ? '.waka-under [data-answer="yes"]' : '.waka-under-flow [data-answer="yes"]');
  if (at !== '/') await act(async () => goHome());
  await settle(); expect(linesBehind(), 'the sentence stands on a second dot').toBeLessThanOrEqual(2);
});

/* HELP NEVER WAITS (2026-12-31). */
it('the way to somebody stands beside a changed sentence that needs it and did not go, and not beside another', async () => {
  server.rows = [cited('a', 1)];
  vi.mocked(updatePrinciple).mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(new Error('offline'));
  world = await mountWorld(FACTS); await settle(); await press('.waka-under [data-answer="not-quite"]');
  const says = async (words: string) => { const field = world!.container.querySelector<HTMLTextAreaElement>('.jar-char-bubble textarea.waka-ask-edit')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); }); await press('.waka-under [data-answer="save"]'); };
  await says('I trust what I made.'); expect(world.container.querySelector('[data-help-here], .waka-here-way')).toBeNull();
  await says('I want to die'); expect(world.container.querySelectorAll('.jar-char-bubble [data-help-here] button')).toHaveLength(1); expect(world.container.querySelector('.waka-here-way')).toBeNull();
  expect(world.container.querySelector('.waka-under [data-answer="save"]'), 'their Save went').not.toBeNull();
});
