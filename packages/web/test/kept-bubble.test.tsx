// @vitest-environment jsdom
/**
 * "KEPT" STAYS LONG ENOUGH TO USE (design E4; code review, 2026-11-08).
 *
 * The bubble's longer stay was keyed to "I'm inspired!", a line nothing says
 * any more, so "Saved" — with Talk about it, See all and a screenshot's words —
 * went after the four seconds every whisper gets, and the words' read was
 * abandoned before the server could land it.
 *
 * WHAT FOLLOWS "SAVED" (founder, 2026-12-26: "find connections with other
 * things that they saved throughout the week or in the past"; and of the
 * wait, "Light while it looks, but also if it found nothing, make clear what
 * happened"): the earlier save itself, drawn as a save, with one line why
 * when one stood; or one plain line that there is nothing like it yet. The
 * lights come on only when there are earlier saves to look through, and a
 * looking always ends in one of them. The reaction's own line (2026-11-28)
 * is no longer said, so the cases that held it now hold the link.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` (the three layers, the seam
 * `helpers/render-home` names), `lib/api`'s save, the question asked about it
 * and the verbs a mounted world asks for on boot, `lib/api/principles` and `lib/api/conversations` (the
 * reads a mounted world makes), `lib/auth-context` (a signed-in owner, so the
 * save has a scope), `indexedDB` (fake-indexeddb, the draft store) and the
 * canvas (`helpers/canvas-stub`) — the world outside the page. The page, its
 * timers and the save pipeline are the shipped ones.
 */
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, pressHomeBar, type MountedWorld } from './helpers/render-home';
import { bubbleStayMs, KEPT_STAY_MS, KEPT_WORDS_CAP_MS, LINE_STAY_MS, momentSettled, savedMoment } from '../src/lib/kept-bubble';
import { answerSaveReaction, ApiError, fetchCloseSaves, fetchHunch, fetchSaveReaction, listClaims, fetchUnsaidReaction, markLinkOpened, markReactionSaid, type SaveReaction } from '../src/lib/api';
import { prepareConversationOpening } from '../src/lib/api/conversations';
import { IDBFactory } from 'fake-indexeddb';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }] }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async original => ({
  ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  /* "SCREENSHOT" stands in for a picture saved with no words of its own:
     the server answers with an empty text and the image, its words read. */
  createInspiration: vi.fn(async (input: { text: string }) => ({ id: 'new-save', profileId: 'profile-viewer', text: input.text === 'SCREENSHOT' ? '' : input.text.replace(/^SCREENSHOT /, ''), kind: 'note', source: 'app',
    visibility: 'private', attachments: input.text.startsWith('SCREENSHOT') ? [{ id: '66666666-6666-4666-8666-666666666666', inspirationId: 'new-save', type: 'image', url: '/api/attachments/shot', name: 'shot.png',
      contentType: 'image/png', size: 4, createdAt: new Date().toISOString(), enrichment: { status: 'ready', kind: 'image_description', text: 'Words: Rent a studio with one chair.\nImage: A post.', errorReason: null,
        updatedAt: new Date().toISOString(), link: null, image: { width: 10, height: 10 },
        words: { status: 'ready', text: 'Rent a studio with one chair.', read: 'Rent a studio with one chair.', correction: null, revision: '1' } } }] : [],
    reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  fetchPrinciples: vi.fn(async () => []),
  /* What the moment after this save comes to: still being written, then ready. */
  fetchSaveReaction: vi.fn(),
  /* The opened note's list of near saves: never asked for by the bubble. */
  fetchCloseSaves: vi.fn(async () => []),
  markLinkOpened: vi.fn(async () => {}),
  fetchUnsaidReaction: vi.fn(async () => null),
  markReactionSaid: vi.fn(async () => {}),
  answerSaveReaction: vi.fn(async () => {}),
  /* A pattern still forming and an early guess: none, unless a case has them. */
  listClaims: vi.fn(async () => ({ claims: [], more: false })),
  fetchHunch: vi.fn(async () => null),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'kept-owner', email: 'kept@example.test' },
    profile: { id: 'profile-viewer', name: 'Owner', type: 'human' }, profiles: [], refresh: async () => {}, signOut: async () => {} };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/api/principles', async original => ({ ...await original<typeof import('../src/lib/api/principles')>(),
  fetchPrincipleRead: vi.fn(async () => ({ principles: [], status: { phase: 'ready', eligible: false } })) }));
vi.mock('../src/lib/api/conversations', async original => ({ ...await original<typeof import('../src/lib/api/conversations')>(),
  prepareConversationOpening: vi.fn(),
  listConversations: vi.fn(async (profileId: string) => ({ profileId, conversations: [], generationEnabled: false })) }));

void ApiError;
let world: MountedWorld | undefined;
let address = '';
function Address() { address = useLocation().search; return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
/* The earlier save, and the one line why, as the server would send them. */
const EARLIER = { id: 'kept', words: 'The moon on the lake, quiet again', photoId: null, savedAt: new Date(Date.now() - 9 * 86_400_000).toISOString() };
const OTHER = { id: 'other', words: '의자를 고치던 할아버지', photoId: null, savedAt: new Date(Date.now() - 40 * 86_400_000).toISOString() };
const REACTION = 'Gluing the chair and the quiet lake, both slow work.';
const linked = (why: string | null = REACTION): SaveReaction => why
  ? { phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why }, ask: null }
  : { phase: 'none', outcome: 'link_only', link: { save: EARLIER, why: null } };
const card = () => world!.container.querySelector<HTMLButtonElement>('.jar-char-bubble button.waka-line-save--earlier');
beforeEach(() => {
  vi.mocked(fetchSaveReaction).mockReset();
  vi.mocked(fetchUnsaidReaction).mockReset().mockResolvedValue(null);
  vi.mocked(markReactionSaid).mockReset().mockResolvedValue();
  vi.mocked(markLinkOpened).mockReset().mockResolvedValue();
  vi.mocked(fetchCloseSaves).mockClear();
  vi.mocked(fetchSaveReaction).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue(linked());
});
beforeEach(() => { vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); sessionStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const bubble = () => [...world!.container.querySelectorAll('.jar-char-bubble .jar-char-bubble-reading')].map(n => n.textContent?.trim()).join(' | ');
/** The bubble with its small label too ("Saved" over the save's own words). */
const said = () => [...world!.container.querySelectorAll('.jar-char-bubble .jar-char-bubble-of, .jar-char-bubble .jar-char-bubble-reading')].map(n => n.textContent?.trim()).join(' | ');

describe('how long the bubble stays', () => {
  it('gives a whisper four seconds and "Saved" eight', () => {
    expect(bubbleStayMs({ kept: false, waitingForWords: false, elapsedMs: 0 })).toBe(LINE_STAY_MS);
    expect(bubbleStayMs({ kept: true, waitingForWords: false, elapsedMs: 0 })).toBe(KEPT_STAY_MS);
  });
  it('waits for a screenshot\'s words up to the cap, then gives them four seconds', () => {
    expect(bubbleStayMs({ kept: true, waitingForWords: true, elapsedMs: 5_000 })).toBe(KEPT_WORDS_CAP_MS - 5_000);
    expect(bubbleStayMs({ kept: true, waitingForWords: true, elapsedMs: KEPT_WORDS_CAP_MS + 1 })).toBe(0);
    expect(bubbleStayMs({ kept: true, waitingForWords: false, elapsedMs: 20_000 })).toBe(LINE_STAY_MS);
  });
});

/* One answer of the server, read one way by the bubble and the week page. */
describe('what follows "Saved"', () => {
  /* 2026-12-28. REPLACES "lights only when there are earlier saves to go
     through; none found is said at once" (2026-12-26): the check lands before
     the thought about this save is written, and saying it stopped the looking,
     so on a first day the thought was never heard. */
  it('has lights once the check came back, or while a picture is read, and says "first" only when nothing is still being written', () => {
    expect(savedMoment(null)).toBeNull();
    expect(savedMoment({ phase: 'pending' }), 'lights before the check came back').toBeNull();
    expect(savedMoment({ phase: 'pending' }, false, true), 'a picture being read shows nothing').toEqual({ kind: 'looking', saves: [] });
    expect(savedMoment({ phase: 'pending', candidates: [] })).toEqual({ kind: 'looking', saves: [] });
    expect(savedMoment({ phase: 'pending', candidates: [] }, true), 'given up on, it was marked as said and the late thought lost').toBeNull();
    expect(savedMoment({ phase: 'pending', candidates: [EARLIER, OTHER] })).toEqual({ kind: 'looking', saves: [EARLIER, OTHER] });
  });
  it('ends a looking in a save: with its line, alone, or (given up on) the first one it went through', () => {
    expect(savedMoment(linked())).toEqual({ kind: 'link', save: EARLIER, why: REACTION, kept: false });
    expect(savedMoment(linked(null))).toEqual({ kind: 'link', save: EARLIER, why: null, kept: false });
    /* The promise kept (2026-12-26): the server says the earlier save was the first of its kind. */
    expect(savedMoment({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null, keptPromise: true }, ask: null })).toEqual({ kind: 'link', save: EARLIER, why: null, kept: true });
    expect(savedMoment({ phase: 'pending', candidates: [OTHER, EARLIER] }, true)).toEqual({ kind: 'link', save: OTHER, why: null, kept: false });
  });
  it('never asks beside a save, and says "first" only when the server did', () => {
    const ask = { question: 'The chair, or the gluing?', options: ['The chair', 'The gluing'] };
    expect(savedMoment({ phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why: REACTION }, ask })?.kind).toBe('link');
    expect(savedMoment({ phase: 'ready', outcome: null, link: null, ask })).toEqual({ kind: 'ask', ask });
    /* WAKA's own thought: before a bare earlier save and before the question, never before a line why or a kept promise */
    expect(savedMoment({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null }, thought: 'A thought.', ask })).toEqual({ kind: 'thought', line: 'A thought.' });
    expect(savedMoment({ phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why: REACTION }, thought: 'A thought.' })?.kind).toBe('link');
    expect(savedMoment({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null, keptPromise: true }, thought: 'A thought.' })?.kind).toBe('link');
    expect(savedMoment({ phase: 'none', outcome: 'first_of_kind', link: null })).toEqual({ kind: 'first' });
    expect(savedMoment({ phase: 'none' })).toBeNull();
    expect(momentSettled({ phase: 'pending', candidates: [] })).toBe(false);
    expect(momentSettled({ phase: 'pending', candidates: [EARLIER] })).toBe(false);
    expect(momentSettled({ phase: 'none' })).toBe(true);
  });
});

async function saveWords(words: string) {
  await pressHomeBar(world!.container, 'Save an inspiration'); await settle();
  const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
}

/* THE EARLIER SAVE ITSELF (founder, 2026-12-26): "Saved" at once, then the
   one line why in its place and, under it, the earlier save drawn as a save,
   with the chat under both. No label says they are related. */
it('answers a save with the earlier save and its one line, which stay long enough to be taken, then go', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble(), 'the save was not said at once').toContain('Saved');
  expect(world.container.querySelector('.jar-char-bubble-thinking'), 'lights came on with nothing to look through').toBeNull();
  await settle(400, 6); // two seconds on: it lands
  expect(bubble(), 'the line why was not said').toBe(REACTION);
  expect(world.container.querySelector('.jar-char-bubble-reaction')?.textContent, 'the line came in without its light').toBe(REACTION);
  expect(card()?.getAttribute('data-ground-save'), 'the earlier save was not shown').toBe('kept');
  expect(card()!.className, 'it is not the card every line\'s saves are').toContain('waka-line-save');
  expect(card()!.querySelector('.jar-char-bubble-close-to-words')?.textContent).toBe(EARLIER.words);
  expect(world.container.querySelector('.jar-char-bubble')?.textContent, 'a label stood over the save').not.toMatch(/close to|related|connected/i);
  expect(world.container.querySelectorAll('.jar-char-bubble .waka-line-save--earlier'), 'more than one thing was shown').toHaveLength(1);
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0]), 'said in time, it would be said again on the next visit').toEqual(['new-save']);
  const acts = world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '';
  expect(acts, 'a chat with no next move of its own stood under the link').not.toContain('Chat about this');
  expect(acts, 'See all came back').not.toContain('See all');
  expect(vi.mocked(fetchCloseSaves), 'the bubble asked for a list of near saves').not.toHaveBeenCalled();
  await settle(500, 4); // five seconds on
  expect(bubble(), 'it went with the whispers, at four seconds').toBe(REACTION);
  await settle(500, 34); // twenty one seconds on
  expect(bubble(), 'it never left').not.toBe(REACTION);
});

/* ONE QUESTION, OR NONE (founder, 2026-12-06): when the server asked one,
   its readings are the foot row, one press keeps the pick, and the row then
   shows only what was kept. Nothing else asks for a chat. */
it('asks the one question under "Saved" when there is no earlier save, and one press keeps the reading', async () => {
  const ask = { question: 'The chair itself, or gluing it yourself?', options: ['The chair itself', 'Gluing it myself'] };
  vi.mocked(answerSaveReaction).mockReset().mockResolvedValue();
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, ask });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 6);
  expect(world.container.querySelector('.jar-char-bubble-ask')?.textContent, 'the question was not asked').toBe(ask.question);
  expect(bubble(), 'something else was said over the question').toBe('Saved');
  expect(card(), 'a save stood beside the question').toBeNull();
  const row = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts--ask .jar-char-bubble-act')];
  expect(row().map(b => b.textContent), 'the readings are not the foot row').toEqual(['The chair itself', 'Gluing it myself', 'Something else']);
  expect(world.container.textContent, 'a generic chat stood beside the question').not.toContain('Chat about this');
  await act(async () => row()[1]!.click());
  await settle(50, 2);
  expect(vi.mocked(answerSaveReaction).mock.calls[0]?.slice(0, 2), 'the press kept nothing').toEqual(['new-save', 1]);
  expect(row().map(b => [b.textContent, b.getAttribute('aria-pressed'), b.disabled]), 'the row did not show what was kept').toEqual([['Gluing it myself', 'true', true]]);
});

it('asks nothing when the server asked nothing: the link keeps its chat', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 6);
  expect(world.container.querySelector('.jar-char-bubble-ask')).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble-acts--ask')).toBeNull();
});

/* Nothing known, a failed read, or an answer that never comes while the
   server has not yet said what it is looking through: "Saved" stays, alone.
   NO LIGHTS: they come on only when there are earlier saves to go through,
   so they never end in nothing (founder, 2026-12-26). */
it.each([
  ['none is coming', () => vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' })],
  ['the read fails', () => vi.mocked(fetchSaveReaction).mockReset().mockRejectedValue(new Error('offline'))],
  ['it is still being written after twenty seconds', () => vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending' })],
])('stays "Saved", with no lights, when %s', async (_name, arrange) => {
  arrange();
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 14); // five and a half seconds on
  expect(said()).toBe('Saved');
  expect(world.container.querySelector('.jar-char-bubble-thinking'), 'lights with nothing to look through').toBeNull();
  expect(world.container.querySelector('.jar-char-bubble .waka-saves-meet')).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '').toBe('');
  /* It keeps looking for as long as "Saved" stands, twenty seconds
     (2026-12-06: three missed nearly every real line; 2026-12-15: fifteen cut
     off the second ask a refused line gets), then stops. */
  await settle(500, 34); // past twenty seconds
  const looked = vi.mocked(fetchSaveReaction).mock.calls.length;
  expect(looked).toBeLessThanOrEqual(21);
  await settle(500, 8);
  expect(vi.mocked(fetchSaveReaction).mock.calls.length).toBe(looked);
});

/* NOTHING LIKE IT YET (founder, 2026-12-26: "if it found nothing, make clear
   what happened"): the check found no earlier save and no thought came, so
   one plain line, as a beginning. Nothing more is asked. */
it('says plainly that nothing is like this yet, once nothing is still being written', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none', outcome: 'first_of_kind', link: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble()).toBe("Nothing like this yet. I’ll tell you when something connects.");
  expect(world.container.querySelector('.jar-char-bubble-thinking'), 'the lights were shown though the check found nothing').toBeNull();
  expect(world.container.querySelector('.jar-char-bubble .waka-saves-meet')).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '').toBe('');
  await settle(500, 8);
  expect(vi.mocked(fetchSaveReaction), 'it kept looking after saying there is nothing').toHaveBeenCalledTimes(1);
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0]), 'the outcome was not counted').toEqual(['new-save']);
});

/* WAKA'S THOUGHT IS HEARD (2026-12-28). The check comes back in two seconds
   with no earlier save; the thought is still being written. It used to say
   "Nothing like this yet" then and stop asking. */
it('keeps its lights while the thought is written, with no pair drawn, and then says the thought', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending', candidates: [] }).mockResolvedValueOnce({ phase: 'pending', candidates: [] })
    .mockResolvedValue({ phase: 'ready', outcome: 'first_of_kind', link: null, thought: 'Maybe the glue taught you more than the chair.', ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble()).toBe('Saved');
  expect(world.container.querySelector('.jar-char-bubble-thinking'), 'nothing says a thought is coming').not.toBeNull();
  expect(world.container.querySelector('.jar-char-bubble .waka-saves-meet'), 'their own words read back alone').toBeNull();
  await settle(400, 6);
  expect(bubble()).toBe('Maybe the glue taught you more than the chair.');
});

/* THE VERY FIRST SAVE (2026-12-27, "onboarding도 더 공감되고 이쁘고 좋게 만들 수
   있으면 고쳐봐"; "post saving experiences are wow-inducing"). "Nothing like
   this yet" is true of a first save and says nothing: there is nothing for it
   to be unlike, and that it is the first they know already. What is true
   and new to them is what a second one makes possible. Said only when it is
   the person's one save. */
it('says of the very first save what another one would do', async () => {
  const had = FACTS.inspirations;
  FACTS.inspirations = [];
  try {
    vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none', outcome: 'first_of_kind', link: null });
    world = await mountWorld(FACTS); await settle();
    await saveWords('Glued the chair myself.');
    await settle(50, 6);
    expect(bubble()).toBe('Save one more and I’ll see if they connect.');
    expect(world.container.querySelector('.jar-char-bubble-thinking')).toBeNull();
  } finally { FACTS.inspirations = had; }
});

/* THE PROMISE KEPT (founder, 2026-12-26: "i dont want to kill those
   expectations and anticipation with nothing found every time"). A save that
   was told "I'll keep it close" is come back to by a later one: the same
   earlier-save row, lit, and where "Saved" would stand alone, the one line
   that answers that promise. With a why, the why is the line and the light
   alone says the rest. An ordinary earlier save is never lit. */
it('shows the first-of-its-kind save come back to as the promise kept: lit, and one line in the promise\'s words', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null, keptPromise: true }, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble()).toBe('Something connects to this one now.');
  expect(card()?.closest('.waka-saves-meet')?.hasAttribute('data-kept')).toBe(true);
  expect(world.container.querySelectorAll('.jar-char-bubble .waka-line-save--earlier'), 'one save, nothing beside it').toHaveLength(1);
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0])).toEqual(['new-save']);
});

it('keeps the why as the one line when the promise kept has one, and never lights an ordinary earlier save', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why: REACTION, keptPromise: true }, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble()).toBe(REACTION);
  expect(card()?.closest('.waka-saves-meet')?.hasAttribute('data-kept')).toBe(true);
  world.unmount();
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue(linked(null));
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  /* "Saved" over another save read as if that one had just been saved (2026-12-28). */
  expect(bubble()).toBe('This one came to mind.');
  expect(card()?.closest('.waka-saves-meet')?.hasAttribute('data-kept')).toBe(false);
});

/* WAKA BRINGS THE THOUGHT (founder, 2026-12-28): said alone, with no card, no
   question, and no chat act, because it has no next move of its own. */
it('says its own thought about the save alone, once, with nothing under it', async () => {
  const thought = 'A mended chair says someone stayed.';
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null }, thought, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble()).toBe(thought);
  expect(card()).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble-act')).toBeNull();
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0])).toEqual(['new-save']);
});

/* REHEARSED AS FIVE PEOPLE (2026-12-28). A first save leaves a pattern forming
   AND an early guess. Opened again, the guess stands and the pattern is not
   asked, yet the save was answered as if a question were up: "Saved" by the
   bar, and its thought never said that visit. */
it('says the thought about a save made while an early guess stands, with a pattern forming behind it', async () => {
  const thought = 'A mended chair says someone stayed.';
  vi.mocked(listClaims).mockResolvedValue({ claims: [{ id: 'c1', statement: 'Keeps returning to repair.', statementRevision: '1', status: 'emerging', evidenceCount: 1, contested: false, examples: [] }], more: false } as never);
  vi.mocked(fetchHunch).mockResolvedValue({ id: 'h1', body: 'Two of your saves are about leaving.', inspirationIds: ['kept'], status: 'pending' } as never);
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought, ask: null });
  try {
    world = await mountWorld(FACTS); await settle();
    expect(bubble(), 'the guess is not what stands').toContain('Two of your saves are about leaving.');
    await saveWords('Glued the chair myself.');
    await settle(50, 6);
    expect(bubble()).toBe(thought);
    expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0])).toEqual(['new-save']);
  } finally { vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false }); vi.mocked(fetchHunch).mockResolvedValue(null); }
});

it('a thought with a next question of its own offers that question, never a bare chat', async () => {
  const thought = 'A mended chair says someone stayed.', asks = ['What did I stay for this year?', 'What would I mend next?'];
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought, asks, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect([...world.container.querySelectorAll('.jar-char-bubble-act')].map(act => act.textContent)).toEqual([asks[0]]);
  vi.mocked(prepareConversationOpening).mockReturnValue(new Promise(() => {}));
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-bubble-act')!.click());
  await settle(50, 2);
  /* the chat opens on that line, with their question already said */
  expect(vi.mocked(prepareConversationOpening).mock.calls[0]?.[1]).toMatchObject({ source: { kind: 'inspiration', id: 'new-save', reaction: true } });
  const page = world.container.textContent ?? ''; expect(page).toContain(thought); expect(page).toContain(asks[0]);
});

/* THE LIGHTS SAY WHAT THEY ARE DOING (the same day: "the light should make
   clear what its trying to do"): once there are earlier saves to go through,
   the three lights and those saves, dim, under them. The looking ends in a
   save: here the nearest one alone, because no line stood. */
it('shows the earlier saves it is going through under its lights, and ends in the nearest one alone', async () => {
  vi.mocked(fetchSaveReaction).mockReset()
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending', candidates: [EARLIER, OTHER] })
    .mockResolvedValueOnce({ phase: 'pending', candidates: [EARLIER, OTHER] }).mockResolvedValue(linked(null));
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(10, 1);
  expect(world.container.querySelector('.jar-char-bubble-thinking'), 'lights before anything to look through').toBeNull();
  await settle(100, 5); // the second look: there are saves to go through
  expect(said()).toBe('Saved');
  // The wait is drawn as light; its words are for a screen reader only (2026-12-22, "so ugly").
  expect(world.container.querySelectorAll('.jar-char-bubble-thinking .chat-thinking-dots i')).toHaveLength(3);
  expect(world.container.querySelector('.jar-char-bubble-thinking .sr-only')?.textContent).toBe('Looking through what you saved');
  const passing = world.container.querySelector('.jar-char-bubble .waka-meet-passing');
  expect(passing?.getAttribute('aria-hidden'), 'the passing saves were read aloud').toBe('true');
  expect([...passing!.querySelectorAll('.jar-char-bubble-close-to-words')].map(n => n.textContent)).toEqual([EARLIER.words, OTHER.words]);
  expect(passing!.querySelector('button'), 'a passing save could be pressed').toBeNull();
  await settle(400, 6);
  expect(world.container.querySelector('.jar-char-bubble-thinking'), 'the lights stayed on').toBeNull();
  expect(world.container.querySelector('.jar-char-bubble .waka-meet-passing')).toBeNull();
  expect(bubble(), 'an earlier save stood under "Saved"').toBe('This one came to mind.');
  expect(card()?.getAttribute('data-ground-save')).toBe('kept');
  /* REPLACED (founder meeting, 2026-12-28): its own words were never shown
     back; now they are one half of the pair, once, as a card, never in the sentence. */
  expect([...world.container.querySelectorAll('.waka-saves-meet .jar-char-bubble-close-to-words')].map(n => n.textContent)).toEqual(['Glued the chair myself.', EARLIER.words]);
  expect(bubble(), 'its own words were read back in the sentence').not.toContain('Glued the chair');
});

/* TWO SAVES MEET (founder meeting, 2026-12-28: "저장하자마자 … 이거랑 이거랑
   이런 연결점이 있어요"): both stand under the sentence, the words the server
   says they share lit in each, and a span that is not there lights nothing. */
it('stands the new save beside the earlier one, the words they share lit in both, and opens either', async () => {
  const word = (text: string, of: string) => ({ start: of.indexOf(text), end: of.indexOf(text) + text.length, text });
  const own = 'Glued the chair by the quiet window.', shared = 'quiet';
  const save = { ...EARLIER, words: 'A quiet lake.', lit: [word(shared, 'A quiet lake.'), { start: 0, end: 4, text: 'lake' }], ownLit: [word(shared, own)] };
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_with_why', own: { words: own }, link: { save, why: REACTION }, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords(own);
  await settle(50, 6);
  const cards = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-saves-meet button.waka-line-save')];
  expect(cards.map(one => one.getAttribute('data-ground-save'))).toEqual(['new-save', 'kept']);
  expect(cards.map(one => [...one.querySelectorAll('.waka-lit')].map(mark => mark.textContent))).toEqual([[shared], [shared]]);
  expect(world.container.querySelectorAll('.waka-saves-meet .waka-meet-light')).toHaveLength(1);
  await act(async () => { cards[0]!.click(); }); await settle();
  expect(vi.mocked(markLinkOpened), 'their own new save was counted as the earlier one opened').not.toHaveBeenCalled();
});

it('ends a looking that outlasts the bubble\'s patience in the first save it was going through', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [OTHER, EARLIER] });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(500, 8);
  expect(world.container.querySelector('.jar-char-bubble-thinking')).not.toBeNull();
  /* The model never answered. Once the last look is back the bubble has
     stood its twenty seconds, so the card is carried by the next bubble that
     stands; here the state is read before it goes. */
  let ended: string | null = null;
  for (let i = 0; i < 60 && !ended; i += 1) { await settle(250, 2); ended = card()?.getAttribute('data-ground-save') ?? null; }
  expect(ended, 'the looking ended in nothing').toBe('other');
  expect(world.container.querySelector('.jar-char-bubble-thinking')).toBeNull();
});

/* REPLACED, founder, 2026-12-28, of this bubble: "이걸로 대화하기는 너무 내가
   추구하는거랑 왜 다른지 너도 알지?". "Saved" offers no chat, and neither does
   a link's line until it has a next move of its own to offer (E4's "Chat about
   this", 2026-11-20 and 2026-11-28, and the three tests that pressed it). */
/* A SCREENSHOT SAVED WITHOUT WORDS (coordinator, 2026-11-28: most saves are
   screenshots). Its line is asked for only once the picture is read, so the
   bubble holds "Saved" (not the picture's raw words) and keeps looking for
   up to fifteen seconds; the reaction then takes the line. */
const SHOT_REACTION = 'A studio with one chair, and the lake with nobody on it.';
it('holds a screenshot on "Saved" while its line is coming, then says the line why, not its raw words', async () => {
  vi.mocked(fetchSaveReaction).mockReset()
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' })
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue(linked(SHOT_REACTION));
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT');
  await settle(400, 6); // more than three seconds on: a worded save would have stopped looking
  expect(bubble(), 'the picture\'s raw words stood in for its reaction').toBe('Saved');
  await settle(500, 8); // about seven seconds on
  expect(bubble()).toBe(SHOT_REACTION);
  expect(world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '').toBe('');
});

/* "none" means none is coming (its job ended without a line): it stops
   thinking at once, and does not read the picture's words back either
   (founder, 2026-12-14: process it, do not reread it). */
it('stops thinking as soon as the server says no line is coming, without reading the picture back', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'none' });
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT');
  await settle(400, 4); // under two seconds on
  expect(world.container.querySelector('.jar-char-bubble-thinking'), 'it kept waiting after "none"').toBeNull();
  expect(bubble()).toBe('Saved');
  expect(world.container.querySelector('.jar-char-bubble')?.textContent ?? '').not.toContain('Rent a studio');
  expect(vi.mocked(fetchSaveReaction)).toHaveBeenCalledTimes(2);
});

it('stops looking after twenty seconds and stays "Saved", without the screenshot\'s words', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending' });
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT');
  await settle(500, 12); // six seconds on: still looking
  expect(bubble()).toBe('Saved');
  await settle(500, 32); // twenty-two seconds on: it gave up
  expect(world.container.querySelector('.jar-char-bubble-thinking')).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent ?? '').not.toContain('Rent a studio');
  const looked = vi.mocked(fetchSaveReaction).mock.calls.length;
  await settle(500, 6);
  expect(vi.mocked(fetchSaveReaction).mock.calls.length, 'it kept looking past twenty seconds').toBe(looked);
});

/* A CAPTIONED screenshot is answered after the read too, so the bubble
   waits for it the same way (code review, 2026-11-28). */
it('waits for a captioned screenshot\'s line as long as for a bare one', async () => {
  vi.mocked(fetchSaveReaction).mockReset()
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' })
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue(linked(SHOT_REACTION));
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT my next room');
  await settle(500, 16); // eight seconds on: a caption alone would have stopped at three
  expect(bubble()).toBe(SHOT_REACTION);
});

/* A LINE THAT LANDED AFTER THEY MOVED ON (founder, 2026-11-28): said once,
   the next time they are home, as the same bubble. */
const LATE_LINE = 'Herbs on a fire escape and the quiet lake, both small and tended.';
const LATE = { inspirationId: '55555555-5555-4555-8555-555555555555', text: 'A garden of herbs on a fire escape.', link: { save: EARLIER, why: LATE_LINE }, ask: null };
it('shows a link that landed after they left, once, on the next visit home, as the same save, and marks it said', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'the late line was not said on the visit home').toBe(LATE_LINE);
  expect(card()?.getAttribute('data-ground-save'), 'the earlier save was not shown with it').toBe('kept');
  expect(world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '').toBe('');
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0]), 'it was not marked said').toEqual([LATE.inspirationId]);
  expect(vi.mocked(fetchSaveReaction), 'it asked again for a line it already had').not.toHaveBeenCalled();
  await settle(500, 44); // twenty two seconds on: it passed, like every line said over the bubble
  expect(bubble()).not.toBe(LATE_LINE);
  expect(vi.mocked(fetchUnsaidReaction), 'it asked more than once in one visit').toHaveBeenCalledTimes(1);
});

/* A line that lands after the bubble stopped looking is said once the
   bubble is free again, in the same visit (code review round 4). */
/* THE PRESS OPENS THAT SAVE (founder, 2026-12-26: an immediate way "to
   follow up"), at its own address, the way the days card opens one, and the
   press is counted. */
it('opens the earlier save on a press, at its own address, and counts the press', async () => {
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('Sat by the water.');
  await settle(400, 6);
  expect(card(), 'the earlier save was not shown').not.toBeNull();
  await act(async () => card()!.click()); await settle();
  expect(card(), 'the press did not open the save').toBeNull();
  const at = new URLSearchParams(address);
  expect([at.get('open'), at.get('note')], 'the press did not open the save it names').toEqual(['saves', 'kept']);
  expect(vi.mocked(markLinkOpened).mock.calls.map(call => call[0]), 'the press was not counted, or not for the save just made').toEqual(['new-save']);
});

it('offers a line that landed after the bubble gave up, later in the same visit', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending' });
  vi.mocked(fetchUnsaidReaction).mockReset().mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(vi.mocked(fetchUnsaidReaction), 'home did not ask on arrival').toHaveBeenCalledTimes(1);
  await saveWords('Glued the chair myself.');
  await settle(400, 10); // four seconds on: the bubble stopped looking, still "Saved"
  expect(bubble()).toBe('Saved');
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'new-save', text: 'Glued the chair myself.', link: { save: EARLIER, why: REACTION }, ask: null });
  await settle(500, 40); // past the bubble's stay: free again, home asks once more
  expect(vi.mocked(fetchUnsaidReaction)).toHaveBeenCalledTimes(2);
  expect(bubble(), 'the late line was not offered in this visit').toBe(REACTION);
});

it('does not say it again on a later visit, once it has been said', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toBe(LATE_LINE);
  world.unmount();
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'a said line came back').not.toBe(LATE_LINE);
});

/* Code review, 2026-11-08: a second save while "Saved" stood said the same
   word, so its stay was measured from the first save and it left early. */
it('gives a second save its own stay, though it says the same word', async () => {
  /* The stay is measured with Date.now; the timers here are fake, so the
     clock is moved with them or every elapsed time would read as zero. */
  /* Plain "Saved" both times: this case is about the stay, not the line. */
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' });
  world = await mountWorld(FACTS); await settle();
  /* After the mount, which installs the world's own clock on Date.now. */
  const start = Date.now();
  let moved = 0;
  vi.spyOn(Date, 'now').mockImplementation(() => start + moved);
  const advance = vi.advanceTimersByTimeAsync.bind(vi);
  vi.spyOn(vi, 'advanceTimersByTimeAsync').mockImplementation(async (ms: number) => { moved += ms; return advance(ms); });
  const saveOne = async (words: string) => {
    await pressHomeBar(world!.container, 'Save an inspiration'); await settle();
    const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words);
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
    await settle(50, 6);
  };
  await saveOne('The first thing.');
  await settle(500, 10); // five seconds into the first "Saved"
  await saveOne('The second thing.');
  expect(said()).toContain('Saved');
  await settle(500, 10); // five seconds into the second, ten from the first
  expect(said(), 'the second "Saved" left on the first one\'s clock').toContain('Saved');
});

/* A U+FFFC somebody wrote is their words (code review, 2026-11-30): the
   first writing page read one as a picture's mark and dropped it on save. */
it('saves a U+FFFC somebody wrote as part of their words', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('a ￼ in the middle of a thought');
  await settle(100, 4);
  const { createInspiration } = await import('../src/lib/api');
  expect(vi.mocked(createInspiration).mock.calls.at(-1)?.[0]).toMatchObject({ text: 'a ￼ in the middle of a thought' });
});
