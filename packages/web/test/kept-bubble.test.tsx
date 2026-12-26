// @vitest-environment jsdom
/**
 * "KEPT" STAYS LONG ENOUGH TO USE (design E4; code review, 2026-11-08).
 *
 * The bubble's longer stay was keyed to "I'm inspired!", a line nothing says
 * any more, so "Saved" — with Talk about it, See all and a screenshot's words —
 * went after the four seconds every whisper gets, and the words' read was
 * abandoned before the server could land it.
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
import { bubbleStayMs, KEPT_STAY_MS, KEPT_WORDS_CAP_MS, LINE_STAY_MS } from '../src/lib/kept-bubble';
import { answerSaveReaction, ApiError, fetchCloseSaves, fetchSaveReaction, fetchUnsaidReaction, markReactionSaid } from '../src/lib/api';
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
  /* The creature's line back to this save: still being written, then ready. */
  fetchSaveReaction: vi.fn(),
  /* The earlier save a line cites, read for its "Close to" (2026-11-30). */
  fetchCloseSaves: vi.fn(async () => []),
  fetchUnsaidReaction: vi.fn(async () => null),
  markReactionSaid: vi.fn(async () => {}),
  answerSaveReaction: vi.fn(async () => {}),
  fetchTheWeather: vi.fn(async () => ({ told: null, antechamber: [], days: [] })),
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
const REACTION = 'Glued the chair yourself. What was it like?';
beforeEach(() => {
  vi.mocked(fetchSaveReaction).mockReset();
  vi.mocked(fetchUnsaidReaction).mockReset().mockResolvedValue(null);
  vi.mocked(markReactionSaid).mockReset().mockResolvedValue();
  vi.mocked(fetchSaveReaction).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'ready', line: REACTION, connectsTo: [] });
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

/* IT REACTS TO WHAT WAS SAVED (founder, 2026-11-28: "when I save something
   this is so generic I think it should have like a reaction to what I saved
   and prompt me to chat about it"): "Saved" at once, then the creature's
   line back about this save in its place, with the chat under it. */
it('answers a save with its reaction, which stays long enough to be taken, then lets it go', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble(), 'the save was not said at once').toContain('Saved');
  await settle(400, 6); // two seconds on: the line lands
  expect(bubble(), 'the save got no reaction').toBe(REACTION);
  expect(world.container.querySelector('.jar-char-bubble-reaction')?.textContent, 'the line came in without its light').toBe(REACTION);
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0]), 'said in time, it would be said again on the next visit').toEqual(['new-save']);
  const acts = world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '';
  expect(acts, 'the reaction has no chat under it').toContain('Chat about this');
  expect(acts, 'See all came back').not.toContain('See all');
  await settle(500, 4); // five seconds on
  expect(bubble(), 'the reaction went with the whispers, at four seconds').toBe(REACTION);
  await settle(500, 34); // twenty one seconds on
  expect(bubble(), 'the reaction never left').not.toBe(REACTION);
});

/* ONE QUESTION, OR NONE (founder, 2026-12-06): when the server asked one,
   its readings are the foot row, one press keeps the pick, and the row then
   shows only what was kept. Nothing else asks for a chat. */
it('asks the one question under the reaction, and one press keeps the reading', async () => {
  const ask = { question: 'The chair itself, or gluing it yourself?', options: ['The chair itself', 'Gluing it myself'] };
  vi.mocked(answerSaveReaction).mockReset().mockResolvedValue();
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', line: 'A chair, glued by hand.', connectsTo: [], ask });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 6);
  expect(world.container.querySelector('.jar-char-bubble-ask')?.textContent, 'the question was not asked').toBe(ask.question);
  const row = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts--ask .jar-char-bubble-act')];
  expect(row().map(b => b.textContent), 'the readings are not the foot row').toEqual(['The chair itself', 'Gluing it myself', 'Something else']);
  expect(world.container.textContent, 'a generic chat stood beside the question').not.toContain('Chat about this');
  await act(async () => row()[1]!.click());
  await settle(50, 2);
  expect(vi.mocked(answerSaveReaction).mock.calls[0]?.slice(0, 2), 'the press kept nothing').toEqual(['new-save', 1]);
  expect(row().map(b => [b.textContent, b.getAttribute('aria-pressed'), b.disabled]), 'the row did not show what was kept').toEqual([['Gluing it myself', 'true', true]]);
});

it('asks nothing when the server asked nothing: the reaction keeps its chat', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 6);
  expect(world.container.querySelector('.jar-char-bubble-ask')).toBeNull();
  expect(world.container.querySelector('.jar-char-bubble-acts--ask')).toBeNull();
});

/* No line, a failed read, or a line that only lands after the wait: "Saved"
   stays, and nothing generic stands in for the reaction. Once it knows no
   line is coming, "Saved" shows the save's own words (journeys audit M3). */
it.each([
  ['none is coming', () => vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' })],
  ['the read fails', () => vi.mocked(fetchSaveReaction).mockReset().mockRejectedValue(new Error('offline'))],
  ['it is still being written after twenty seconds', () => vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending' })],
])('stays "Saved" when %s', async (_name, arrange) => {
  arrange();
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 14); // five and a half seconds on
  /* Still looking, it says it is thinking; once none is coming, "Saved"
     alone. Never the person's own words read back (founder, 2026-12-14). */
  expect(said()).toBe(_name === 'it is still being written after twenty seconds' ? 'Saved' : 'Saved');
  expect(world.container.querySelector('.jar-char-bubble-thinking')?.textContent ?? null).toBe(_name === 'it is still being written after twenty seconds' ? 'Thinking about it…' : null);
  expect(world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '').toContain('Chat about this');
  /* It keeps looking for as long as "Saved" stands, twenty seconds
     (2026-12-06: three missed nearly every real line; 2026-12-15: fifteen cut
     off the second ask a refused line gets), then stops. */
  await settle(500, 34); // past twenty seconds
  const looked = vi.mocked(fetchSaveReaction).mock.calls.length;
  expect(looked).toBeLessThanOrEqual(21);
  await settle(500, 8);
  expect(vi.mocked(fetchSaveReaction).mock.calls.length).toBe(looked);
});

/* Chat about this opens on the reaction: the creature's first turn is the
   line it said, bound to the save it said it about. */
it('opens the chat with the reaction as its first message, bound to the save', async () => {
  vi.mocked(prepareConversationOpening).mockResolvedValue({ available: true, provenance: 'application', quote: 'Glued the chair myself.', ask: REACTION, sources: [],
    binding: { version: 1, locale: 'en-US', kind: 'source', source: { kind: 'inspiration', id: 'new-save', hash: 'synthetic-current-proof' }, why: false, supports: [], reaction: 'a'.repeat(64), hash: '1'.repeat(64) } });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 6);
  expect(bubble()).toBe(REACTION);
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-bubble-act[data-invites="chat"]')!.click());
  for (let i = 0; i < 20 && !world.container.querySelector('.chat-message--shared'); i++) await settle();
  expect(vi.mocked(prepareConversationOpening).mock.calls[0]?.[1], 'the chat was not bound to the save and its reaction')
    .toEqual({ locale: 'en-US', text: 'Glued the chair myself.', source: { kind: 'inspiration', id: 'new-save', reaction: true } });
  const turns = [...world.container.querySelectorAll('.chat-message')];
  expect(turns[0]?.getAttribute('data-role')).toBe('assistant');
  expect(turns[0]?.textContent).toContain('Glued the chair myself.');
  expect(turns[1]?.getAttribute('data-role')).toBe('assistant');
  expect(turns[1]?.textContent, 'the chat did not open on the reaction').toContain(REACTION);
});

/* A SCREENSHOT SAVED WITHOUT WORDS (coordinator, 2026-11-28: most saves are
   screenshots). Its line is asked for only once the picture is read, so the
   bubble holds "Saved" (not the picture's raw words) and keeps looking for
   up to fifteen seconds; the reaction then takes the line. */
const SHOT_REACTION = 'A studio with one chair. Wanting to work alone?';
it('holds a screenshot on "Saved" while its line is coming, then says the reaction, not its raw words', async () => {
  vi.mocked(fetchSaveReaction).mockReset()
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' })
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'ready', line: SHOT_REACTION, connectsTo: [] });
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT');
  await settle(400, 6); // more than three seconds on: a worded save would have stopped looking
  expect(bubble(), 'the picture\'s raw words stood in for its reaction').toBe('Saved');
  await settle(500, 8); // about seven seconds on
  expect(bubble()).toBe(SHOT_REACTION);
  expect(world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '').toContain('Chat about this');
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

/* NO LINE CAME: "Saved" stands alone with its chat. It used to show the
   save's own opening words (journeys audit M3); founder, 2026-12-14:
   "instead of rereading what I say maybe it should kind of process it and
   ask me follow-up questions". While it looks, it says it is thinking. */
it('thinks while it looks, and never reads the save back when no line comes', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'none' });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(10, 1);
  expect(said()).toBe('Saved');
  expect(world.container.querySelector('.jar-char-bubble-thinking')?.textContent).toBe('Thinking about it…');
  // The wait is drawn as light; its words are for a screen reader only (2026-12-22, "so ugly").
  expect(world.container.querySelectorAll('.jar-char-bubble-thinking .chat-thinking-dots i')).toHaveLength(3);
  expect(world.container.querySelector('.jar-char-bubble-thinking .sr-only')?.textContent).toBe('Thinking about it…');
  await settle(400, 4);
  expect(said()).toBe('Saved');
  expect(world.container.querySelector('.jar-char-bubble')?.textContent ?? '').not.toContain('Glued the chair');
  expect(world.container.textContent).not.toMatch(/save (?:a few )?more/i);
});

/* A CAPTIONED screenshot is answered after the read too, so the bubble
   waits for it the same way (code review, 2026-11-28). */
it('waits for a captioned screenshot\'s line as long as for a bare one', async () => {
  vi.mocked(fetchSaveReaction).mockReset()
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' })
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'ready', line: SHOT_REACTION, connectsTo: [] });
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT my next room');
  await settle(500, 16); // eight seconds on: a caption alone would have stopped at three
  expect(bubble()).toBe(SHOT_REACTION);
});

it('opens the chat about a screenshot on its reaction, bound to the save', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', line: SHOT_REACTION, connectsTo: [] });
  vi.mocked(prepareConversationOpening).mockClear().mockResolvedValue({ available: true, provenance: 'application', quote: '', wordless: true, ask: SHOT_REACTION, sources: [],
    binding: { version: 1, locale: 'en-US', kind: 'source', source: { kind: 'inspiration', id: 'new-save', hash: 'synthetic-current-proof' }, why: false, supports: [], reaction: 'a'.repeat(64), hash: '1'.repeat(64) } });
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT');
  await settle(400, 4);
  expect(bubble()).toBe(SHOT_REACTION);
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-bubble-act[data-invites="chat"]')!.click());
  for (let i = 0; i < 20 && !world.container.querySelector('.chat-message'); i++) await settle();
  expect(vi.mocked(prepareConversationOpening).mock.lastCall?.[1]).toEqual({ locale: 'en-US', text: '', source: { kind: 'inspiration', id: 'new-save', reaction: true } });
  expect(world.container.textContent, 'the chat did not open on the reaction').toContain(SHOT_REACTION);
});

/* A LINE THAT LANDED AFTER THEY MOVED ON (founder, 2026-11-28): said once,
   the next time they are home, as the same bubble with "Chat about this". */
const LATE = { inspirationId: '55555555-5555-4555-8555-555555555555', line: 'Herbs on a fire escape. Which ones?', text: 'A garden of herbs on a fire escape.' };
it('says a reaction that landed after they left, once, on the next visit home, and marks it said', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'the late line was not said on the visit home').toBe(LATE.line);
  expect(world.container.querySelector('.jar-char-bubble-acts')?.textContent ?? '').toContain('Chat about this');
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0]), 'it was not marked said').toEqual([LATE.inspirationId]);
  expect(vi.mocked(fetchSaveReaction), 'it asked again for a line it already had').not.toHaveBeenCalled();
  await settle(500, 44); // twenty two seconds on: it passed, like every line said over the bubble
  expect(bubble()).not.toBe(LATE.line);
  expect(vi.mocked(fetchUnsaidReaction), 'it asked more than once in one visit').toHaveBeenCalledTimes(1);
});

/* A line that lands after the bubble stopped looking is said once the
   bubble is free again, in the same visit (code review round 4). */
/* ═══ "CLOSE TO" (founder, 2026-11-30: "after it saves, the creature reacts
   to it and says stuff like 'Oh, this is close to this'") ═══ The line the
   save's own queued job wrote may cite an earlier save; the bubble shows it
   under the line, and a press opens it. One read of that save, nothing more. */
it('shows the earlier save the reaction noticed, under the line, and opens it on a press', async () => {
  const EARLIER = 'The moon on the lake, quiet again';
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', line: 'The quiet again. Like the lake last week.', connectsTo: ['kept'] });
  vi.mocked(fetchCloseSaves).mockReset().mockResolvedValue([{ id: 'kept', words: EARLIER, photoId: null, savedAt: new Date(Date.now() - 86_400_000).toISOString() }]);
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('Sat by the water.');
  await settle(400, 6);
  const chip = world.container.querySelector<HTMLButtonElement>('.jar-char-bubble-close-to');
  expect(chip, 'the earlier save was not shown').not.toBeNull();
  expect(chip!.textContent).toContain('Close to');
  expect(chip!.textContent).toContain(EARLIER);
  expect(vi.mocked(fetchCloseSaves).mock.calls, 'it asked more than once').toHaveLength(1);
  await act(async () => chip!.click()); await settle();
  expect(world.container.querySelector('.jar-char-bubble-close-to'), 'the press did not open the save').toBeNull();
  /* It opens THAT save, at its own address, the way the days card opens one. */
  const at = new URLSearchParams(address);
  expect([at.get('open'), at.get('note')], 'the press did not open the save it names').toEqual(['saves', 'kept']);
});

it('shows no "close to" when nothing earlier is close, and the nearest even when no line came', async () => {
  vi.mocked(fetchCloseSaves).mockReset().mockResolvedValue([]);
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 6);
  expect(bubble()).toBe(REACTION);
  expect(world.container.querySelector('.jar-char-bubble-close-to')).toBeNull();
  /* founder, 2026-12-26: a save is met with what it is close to, line or no line */
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' });
  vi.mocked(fetchCloseSaves).mockResolvedValue([{ id: 'kept', words: '의자를 고치던 할아버지', photoId: null, savedAt: new Date(Date.now() - 86_400_000).toISOString() }]);
  await saveWords('Another chair.');
  await settle(400, 6);
  expect(world.container.querySelector('.jar-char-bubble-close-to')?.textContent).toContain('의자를 고치던 할아버지');
});

it('offers a line that landed after the bubble gave up, later in the same visit', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending' });
  vi.mocked(fetchUnsaidReaction).mockReset().mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(vi.mocked(fetchUnsaidReaction), 'home did not ask on arrival').toHaveBeenCalledTimes(1);
  await saveWords('Glued the chair myself.');
  await settle(400, 10); // four seconds on: the bubble stopped looking, still "Saved"
  expect(bubble()).toBe('Saved');
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'new-save', line: REACTION, text: 'Glued the chair myself.' });
  await settle(500, 40); // past the bubble's stay: free again, home asks once more
  expect(vi.mocked(fetchUnsaidReaction)).toHaveBeenCalledTimes(2);
  expect(bubble(), 'the late line was not offered in this visit').toBe(REACTION);
});

it('does not say it again on a later visit, once it has been said', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toBe(LATE.line);
  world.unmount();
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'a said line came back').not.toBe(LATE.line);
});

it('opens the chat on the late line, bound to its save', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  vi.mocked(prepareConversationOpening).mockClear().mockResolvedValue({ available: true, provenance: 'application', quote: LATE.text, ask: LATE.line, sources: [],
    binding: { version: 1, locale: 'en-US', kind: 'source', source: { kind: 'inspiration', id: LATE.inspirationId, hash: 'synthetic-current-proof' }, why: false, supports: [], reaction: 'a'.repeat(64), hash: '1'.repeat(64) } });
  world = await mountWorld(FACTS); await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-bubble-act[data-invites="chat"]')!.click());
  for (let i = 0; i < 20 && !world.container.querySelector('.chat-message'); i++) await settle();
  expect(vi.mocked(prepareConversationOpening).mock.lastCall?.[1]).toEqual({ locale: 'en-US', text: LATE.text, source: { kind: 'inspiration', id: LATE.inspirationId, reaction: true } });
  expect(world.container.textContent).toContain(LATE.line);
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
