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
 * AND THE BUBBLE SAYS ONE THING (founder, 2026-12-28, of this moment: "I
 * don't know why but this design is a little ugly and weird"; of a line with
 * its saves under it: "too much going on"). REPLACES the earlier save drawn
 * under the sentence, the new one beside it with a light between, and the
 * passing cards under the lights. The bubble is the sentence and one row; the
 * two stand together on the page it opens (`LinePage`). Same words written
 * before: the row opens that earlier one itself.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/week-outbox`'s `watchOutbox` alone (the news that a
 * waiting save landed, which a network coming back would send); `lib/api/still` (whether home may ask); `lib/data` (the three layers, the seam
 * `helpers/render-home` names), `lib/api`'s save, the question asked about it
 * and the verbs a mounted world asks for on boot, `lib/api/principles` and `lib/api/conversations` (the
 * reads a mounted world makes), `lib/auth-context` (a signed-in owner, so the
 * save has a scope), `indexedDB` (fake-indexeddb, the draft store) and the
 * canvas (`helpers/canvas-stub`) — the world outside the page. The page, its
 * timers and the save pipeline are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { actName, underWaka, wayOn } from './helpers/under-waka';
import { forgetStill } from '../src/lib/still-days';
import { heardFrom } from '../src/components/BubbleHeard';
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, onTestFinished } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, closeOverlay, pressHomeBar, type MountedWorld } from './helpers/render-home';
import { comesToMind, KEPT_STAY_MS, lookedEnough, momentSettled, REACTION_WAIT_MS, reactionLooks, savedMoment } from '../src/lib/kept-bubble';
import { createInspiration, answerSaveReaction, ApiError, deleteInspiration, fetchCloseSaves, fetchHunch, fetchSaveReaction, listClaims, fetchUnsaidReaction, markLinkOpened, markReactionSaid, updateInspiration, type SaveReaction } from '../src/lib/api';
import { listConversations, prepareConversationOpening } from '../src/lib/api/conversations';
import { IDBFactory } from 'fake-indexeddb';

/* Somebody who has saved before: on a person's first three their own words are said
   back while WAKA thinks, which `last-words-home.test.tsx` holds. */
const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'kept', text: 'Something I kept', daysAgo: 1 }, ...[2, 3, 4].map(daysAgo => ({ id: `before-${daysAgo}`, text: `One from before, ${daysAgo}`, daysAgo }))] }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
/* Whether home may ask: no, unless the save said that they do not want to live. */
const STILL = vi.hoisted(() => ({ is: false }));
vi.mock('../src/lib/api/still', () => ({ fetchStill: vi.fn(async () => STILL.is) }));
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
  deleteInspiration: vi.fn(async () => {}), updateInspiration: vi.fn(async () => ({})),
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
const OUTBOX = vi.hoisted(() => ({ tell: null as null | ((news: unknown) => void) }));
vi.mock('../src/lib/week-outbox', async original => ({ ...await original<typeof import('../src/lib/week-outbox')>(), watchOutbox: (tell: (news: unknown) => void) => { OUTBOX.tell = tell; return () => {}; } }));
const OWNER = vi.hoisted(() => ({ id: 'profile-viewer', name: 'Owner', type: 'human', preferredLocale: undefined as string | undefined }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'kept-owner', email: 'kept@example.test' },
    profile: OWNER, profiles: [], refresh: async () => {}, signOut: async () => {} };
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
/** The earlier one alone, which the server names once both are judged. */
const ALONE = { save: EARLIER, why: null };
const linked = (why: string | null = REACTION): SaveReaction => why
  ? { phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why }, ask: null }
  : { phase: 'none', outcome: 'link_only', link: { save: EARLIER, why: null } };
/** The bubble's one row, where there is somewhere to go. */
const row = () => wayOn(world!.container);
const acts = () => underWaka(world!.container).map(one => actName(one));
/** Nothing that was saved is drawn in the bubble or under it, whatever it says. */
const bare = () => expect(world!.container.querySelector('.jar-char-bubble :is([data-ground-save], .waka-saved-photo, .jar-char-bubble-close-to-words)'), 'a save was drawn on home').toBeNull();
const page = () => document.querySelector<HTMLElement>('.waka-over--line');
const together = () => [...page()!.querySelectorAll<HTMLElement>('.waka-line-from')].map(one => one.dataset.groundSave);
async function openPage() { await act(async () => row()!.click()); await settle(); }
beforeEach(() => {
  vi.mocked(fetchSaveReaction).mockReset();
  vi.mocked(fetchUnsaidReaction).mockReset().mockResolvedValue(null);
  vi.mocked(markReactionSaid).mockReset().mockResolvedValue();
  vi.mocked(markLinkOpened).mockReset().mockResolvedValue();
  vi.mocked(fetchCloseSaves).mockClear(); vi.mocked(deleteInspiration).mockClear();
  vi.mocked(fetchSaveReaction).mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue(linked());
});
/* They have been back before: the first later day is `last-words-home.test.tsx`'s. */
beforeEach(() => { vi.stubGlobal('indexedDB', new IDBFactory()); localStorage.clear(); localStorage.setItem('waka.profile:kept-owner:profile-viewer:line:said', '1'); sessionStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function settle(ms = 100, turns = 8) { for (let turn = 0; turn < turns; turn += 1) { await world!.step(4); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const bubble = () => [...world!.container.querySelectorAll('.jar-char-bubble .jar-char-bubble-reading')].map(n => n.textContent?.trim()).join(' | ');
/** The bubble with its small label too ("Saved" over the save's own words). */
const said = () => [...world!.container.querySelectorAll('.jar-char-bubble .jar-char-bubble-of, .jar-char-bubble .jar-char-bubble-reading')].map(n => n.textContent?.trim()).join(' | ');

describe('how long the bubble stays', () => {
  it('looks for a minute and no longer, and with an earlier save in hand for twenty seconds', () => {
    for (const media of [true, false]) {
      const total = reactionLooks(media).reduce((sum, wait) => sum + wait, 0);
      expect(total).toBeGreaterThan(REACTION_WAIT_MS - 6_000); expect(total).toBeLessThanOrEqual(REACTION_WAIT_MS);
    }
    expect(lookedEnough({ phase: 'pending', candidates: [EARLIER], link: ALONE }, KEPT_STAY_MS)).toBe(true);
    expect(lookedEnough({ phase: 'pending', candidates: [EARLIER], link: ALONE }, KEPT_STAY_MS - 1)).toBe(false);
    /* Not both judged yet (2026-12-30): the server names none, and it waits on. */
    expect(lookedEnough({ phase: 'pending', candidates: [EARLIER] }, KEPT_STAY_MS)).toBe(false);
    expect(lookedEnough({ phase: 'pending', candidates: [] }, REACTION_WAIT_MS)).toBe(false);
  });
});

/* One answer of the server, read one way by the bubble and the week page. */
describe('what follows "Saved"', () => {
  /* 2026-12-28. REPLACES "lights only when there are earlier saves to go
     through; none found is said at once" (2026-12-26): the check lands before
     the thought about this save is written, and saying it stopped the looking,
     so on a first day the thought was never heard. The same day (founder: "이
     과정이 대체 뭘 위한 과정인지가 너무 뭐가 없어서"): it says what it is doing, so it
     has lights only while there is something to compare or to read. */
  /* 2026-12-28, later: a first save's words stood under a bare "Saved" for up
     to twenty seconds while its thought was written, so that wait is said too,
     and only while the server says it is being written. */
  it('says what it is doing only while the server says something is being written, and says "first" only when nothing is still being written', () => {
    expect(savedMoment(null)).toBeNull();
    expect(savedMoment({ phase: 'pending' }), 'lights before the check came back').toBeNull();
    expect(savedMoment({ phase: 'pending' }, false, true), 'a picture being read shows nothing').toEqual({ kind: 'looking', at: 'reading' });
    expect(savedMoment({ phase: 'pending', candidates: [] }), 'it said it was comparing with nothing to compare').toEqual({ kind: 'looking', at: 'thinking' });
    /* Their second and third (2026-12-29): the ones before are looked at with it, whenever they were made. */
    expect(savedMoment({ phase: 'pending', comparing: true })).toEqual({ kind: 'looking', at: 'comparing' });
    expect(savedMoment({ phase: 'pending', candidates: [], comparing: true })).toEqual({ kind: 'looking', at: 'comparing' });
    expect(savedMoment({ phase: 'pending', comparing: true }, false, true), 'a picture is read first').toEqual({ kind: 'looking', at: 'reading' });
    expect(savedMoment({ phase: 'pending', comparing: true }, true), 'given up on, nothing was found').toBeNull();
    expect(savedMoment({ phase: 'pending' }, false, false, 5_000), 'silent while the check never came back').toEqual({ kind: 'looking', at: 'thinking' });
    expect(savedMoment({ phase: 'none' }, false, false, 5_000), 'nothing is being written').toBeNull();
    expect(savedMoment({ phase: 'pending', candidates: [] }, true), 'given up on, it was marked as said and the late thought lost').toBeNull();
    expect(savedMoment({ phase: 'pending', candidates: [EARLIER, OTHER] })).toEqual({ kind: 'looking', at: 'comparing' });
    expect(savedMoment({ phase: 'pending', candidates: [EARLIER] }, false, true), 'read already, and still said to be read').toEqual({ kind: 'looking', at: 'comparing' });
  });
  it('ends a looking in a save: with its line, alone, or (given up on) the first one it went through', () => {
    expect(savedMoment(linked())).toEqual({ kind: 'link', save: EARLIER, why: REACTION, kept: false });
    expect(savedMoment(linked(null))).toEqual({ kind: 'link', save: EARLIER, why: null, kept: false });
    /* The promise kept (2026-12-26): the server says the earlier save was the first of its kind. */
    expect(savedMoment({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null, keptPromise: true }, ask: null })).toEqual({ kind: 'link', save: EARLIER, why: null, kept: true });
    expect(savedMoment({ phase: 'pending', candidates: [OTHER, EARLIER], link: { save: OTHER, why: null } }, true)).toEqual({ kind: 'link', save: OTHER, why: null, kept: false });
    /* 2026-12-30: nobody has said that it is nothing to leave alone, so it goes with nothing. */
    expect(savedMoment({ phase: 'pending', candidates: [OTHER, EARLIER] }, true)).toBeNull();
  });
  it('never asks beside a save, and says "first" only when the server did', () => {
    const ask = { question: 'The chair, or the gluing?', options: ['The chair', 'The gluing'] };
    expect(savedMoment({ phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why: REACTION }, ask })?.kind).toBe('link');
    expect(savedMoment({ phase: 'ready', outcome: null, link: null, ask })).toEqual({ kind: 'ask', ask });
    /* WAKA's own thought: before a bare earlier save and before the question, never before a line why or a kept promise */
    expect(savedMoment({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null }, thought: 'A thought.', ask })).toEqual({ kind: 'thought', line: 'A thought.' });
    expect(savedMoment({ phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why: REACTION }, thought: 'A thought.' })?.kind).toBe('link');
    expect(savedMoment({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null, keptPromise: true }, thought: 'A thought.' })?.kind).toBe('link');
    expect(savedMoment({ phase: 'none', outcome: 'first_of_kind', link: null }), 'nothing found was said').toBeNull();
    expect(savedMoment({ phase: 'none' })).toBeNull();
    expect(momentSettled({ phase: 'pending', candidates: [] })).toBe(false);
    expect(momentSettled({ phase: 'pending', candidates: [EARLIER] })).toBe(false);
    expect(momentSettled({ phase: 'none' })).toBe(true);
  });
});

it('says an earlier save by its own words, short, and a picture with none plainly', () => {
  expect(comesToMind({ ...EARLIER, words: '의자를 고치던 할아버지' }, false, 'ko-KR')).toBe('“의자를 고치던 할아버지”\n이게 떠올랐어요.');
  expect(comesToMind({ ...EARLIER, words: '의자를 고치던 할아버지' }, true, 'ko-KR')).toBe('“의자를 고치던 할아버지”\n전에 저장한 이것과 이어져요.');
  expect(comesToMind({ ...EARLIER, words: 'a b '.repeat(60) }, false, 'en-US').length).toBeLessThan(90);
  for (const words of ['', 'A dim room.']) expect(comesToMind({ ...EARLIER, words, wordsAre: 'scene' }, false, 'en-US')).toBe('This one came to mind.');
});

async function saveWords(words: string, door = 'New inspiration') {
  await pressHomeBar(world!.container, door); await settle();
  const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
}

/* THE EARLIER SAVE (founder, 2026-12-26): "Saved" at once, then the one line
   why in its place, and one row to the two of them. No label says they are
   related. */
it('answers a save with its one line and the way to the two of them, which stay until they press on', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(50, 6);
  expect(bubble(), 'the save was not said at once').toContain('Saved');
  expect(world.container.querySelector('.waka-kept-doing'), 'lights came on with nothing to look through').toBeNull();
  await settle(400, 6); // two seconds on: it lands
  expect(bubble(), 'the line why was not said').toBe(REACTION);
  expect(world.container.querySelector('.jar-char-bubble-reaction')?.textContent, 'the line came in without its light').toBe(REACTION);
  bare();
  expect(world.container.querySelector('.jar-char-bubble')?.textContent, 'a label stood over it').not.toMatch(/close to|related|connected/i);
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0]), 'said in time, it would be said again on the next visit').toEqual(['new-save']);
  expect(acts(), 'more than one way on').toEqual(['See the two together']);
  expect(vi.mocked(fetchCloseSaves), 'the bubble asked for a list of near saves').not.toHaveBeenCalled();
  await settle(500, 4); // five seconds on
  expect(bubble(), 'it went with the whispers, at four seconds').toBe(REACTION);
  /* REPLACES "then go" (twenty seconds), 2026-12-28: it went in the middle of being read. */
  await settle(500, 120); // a minute on, untouched
  expect(bubble(), 'it left by itself').toBe(REACTION);
  /* REPLACES "the one behind the first" (founder, 2026-12-30: "the first one should always say top of mind"): the ask for screenshots stood before it. */
  expect(dots().map(one => one.getAttribute('aria-current')), 'an ask stood before their own thought').toEqual(['true', null]);
  await act(async () => dots()[1]!.click()); await settle();
  expect(bubble(), 'pressing on did not move it').not.toBe(REACTION);
  await act(async () => dots()[0]!.click()); await settle();
  expect(bubble(), 'its dot does not bring it back').toBe(REACTION);
  expect(vi.mocked(markReactionSaid), 'read twice, it was reported twice').toHaveBeenCalledTimes(1);
});

const dots = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')];

/* 2026-12-29: how to keep WAKA on the phone, once, and never in front of what WAKA said of the save. */
it('on a phone, the way to keep WAKA on the home screen is the dot behind it, and "No thanks" is the last word', async () => {
  const agent = vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1');
  onTestFinished(() => agent.mockRestore());
  world = await mountWorld(FACTS); await settle();
  expect(dots(), 'it was offered before anything had landed').toHaveLength(0);
  await saveWords('Glued the chair myself.'); await settle(400, 6);
  expect(bubble(), 'it stood in front of the thought').toBe(REACTION);
  /* The ask for screenshots is an ask: the offer waits until it has its answer (founder, 2026-12-30: "NEVER two asks on home"). */
  expect(dots().map(one => one.getAttribute('aria-current'))).toEqual(['true', null]);
  await act(async () => dots()[1]!.click()); await settle();
  expect(bubble()).toContain('Got screenshots');
  await act(async () => [...world!.container.querySelectorAll<HTMLButtonElement>('button')].find(one => one.textContent === 'Not now')!.click()); await settle();
  expect(dots()).toHaveLength(2); await act(async () => dots()[1]!.click()); await settle();
  expect(bubble()).toContain('On your home screen, WAKA opens like an app.');
  await settle(500, 60);
  expect(bubble(), 'it left by itself').toContain('On your home screen');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('[data-home-screen="no"]')!.click()); await settle();
  expect(bubble()).not.toContain('home screen'); expect(bubble()).toBe(REACTION); expect(dots()).toHaveLength(0);
  world.unmount(); world = await mountWorld(FACTS); await settle();
  await saveWords('Sat by the water.'); await settle(400, 6);
  for (let turn = 0; turn < Math.max(1, dots().length); turn += 1) { if (dots().length) { await act(async () => dots()[turn]!.click()); await settle(); } expect(bubble(), 'asked again after a no').not.toContain('home screen'); }
});

it('comes back from the page it leads to, and from any other (founder, 2026-12-30)', async () => {
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('Sat by the water.');
  await settle(400, 6);
  await openPage(); await settle(500, 60);
  await act(async () => page()!.querySelector<HTMLButtonElement>('.chat-back-now')!.click()); await settle();
  expect(page()).toBeNull(); expect(bubble(), 'the page it opened lost it').toBe(REACTION);
  await pressHomeBar(world.container, 'Inspirations'); await settle();
  expect(new URLSearchParams(address).get('open')).toBe('saves');
  await closeOverlay(world.container); await settle();
  expect(new URLSearchParams(address).get('open')).toBeNull();
  expect(bubble(), 'another page closed threw them to the first line').toBe(REACTION);
});

/* From its own page either of the two can be opened and deleted: a line about a save that is gone is not said. */
it.each(['new-save', 'kept'])('goes with a save it is about: %s deleted from its page', async gone => {
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('Sat by the water.');
  await settle(400, 6);
  await openPage();
  if (gone === 'new-save') FACTS.inspirations.push({ id: gone, text: 'Sat by the water.', daysAgo: 0 });
  await act(async () => page()!.querySelector<HTMLButtonElement>(`[data-ground-save="${gone}"]`)!.click()); await settle();
  const named = (name: string) => [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')].filter(one => (one.getAttribute('aria-label') || one.textContent) === name).at(-1);
  await act(async () => named('More')!.click()); await settle();
  await act(async () => named('Delete')!.click()); await settle();
  expect(vi.mocked(deleteInspiration).mock.calls.map(call => call[0])).toEqual([gone]);
  for (let tries = 0; tries < 4 && new URLSearchParams(address).get('open'); tries += 1) { await closeOverlay(world.container); await settle(); }
  expect(new URLSearchParams(address).get('open')).toBeNull();
  expect(bubble()).toBeTruthy(); expect(bubble()).not.toBe(REACTION);
  FACTS.inspirations.splice(4);
});

it('comes back from the chat it opened', async () => {
  const thought = 'A mended chair says someone stayed.';
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought, asks: ['What would I mend next?'], ask: null });
  vi.mocked(prepareConversationOpening).mockReturnValue(new Promise(() => {}));
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.'); await settle(200, 8);
  await act(async () => row()!.click()); await settle(50, 4);
  expect(document.querySelector('.chat-back-now'), 'the chat did not open').not.toBeNull();
  await closeOverlay(world.container); await settle(50, 6);
  expect(bubble()).toBe(thought);
});

it('is one more dot, and takes nothing\'s place, when they pressed on before it landed', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [] });
  world = await mountWorld(FACTS); await settle();
  const before = bubble();
  await saveWords('Glued the chair myself.'); await settle(200, 8);
  expect(bubble()).toBe('Saved.\nLet me think about it.');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(100, 10);
  expect(bubble(), 'a press on "Saved" went past the first line').toBe(before);
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought: 'A thought of its own.', ask: null });
  await settle(400, 12);
  expect(bubble(), 'it took the place of what was being read').toBe(before);
  expect(dots().map(one => one.getAttribute('aria-current'))).toEqual(['true', null]);
  expect(vi.mocked(markReactionSaid), 'counted as said before it was read').not.toHaveBeenCalled();
  await act(async () => dots()[1]!.click()); await settle();
  expect(bubble()).toBe('A thought of its own.');
  expect(vi.mocked(markReactionSaid)).toHaveBeenCalledTimes(1);
});

it('a line whose words the first line now says too is one dot, not two', async () => {
  const thought = 'A mended chair says someone stayed.';
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought, ask: null });
  vi.mocked(fetchHunch).mockResolvedValue({ id: 'h1', body: thought, inspirationIds: ['new-save'], status: 'pending' } as never);
  try {
    world = await mountWorld(FACTS); await settle();
    await saveWords('Glued the chair myself.'); await settle(400, 8);
    expect(bubble()).toBe(thought);
    expect(dots()).toHaveLength(0);
  } finally { vi.mocked(fetchHunch).mockResolvedValue(null); }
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
  bare();
  const readings = () => [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-bubble-acts--ask .jar-char-bubble-act')];
  expect(readings().map(b => b.textContent), 'the readings are not the foot row').toEqual(['The chair itself', 'Gluing it myself', 'Something else']);
  expect(world.container.textContent, 'a generic chat stood beside the question').not.toContain('Chat about this');
  await act(async () => readings()[1]!.click());
  await settle(50, 2);
  expect(vi.mocked(answerSaveReaction).mock.calls[0]?.slice(0, 2), 'the press kept nothing').toEqual(['new-save', 1]);
  expect(readings().map(b => [b.textContent, b.getAttribute('aria-pressed'), b.disabled]), 'the row did not show what was kept').toEqual([['Gluing it myself', 'true', true]]);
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
])('stays "Saved", with no lights, when %s', async (_name, arrange) => {
  arrange();
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(400, 14); // five and a half seconds on
  expect(said()).toBe('Saved');
  expect(world.container.querySelector('.waka-kept-doing'), 'lights with nothing to look through').toBeNull();
  bare();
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

/* REPLACES the case that stood "Saved", silent, for twenty seconds and then
   stopped asking (2026-12-28): the wait is said for as long as the server says
   something is being written, a minute at most, and then "Saved" passes. */
it('says it is thinking while a thought is still being written, for a minute at most, and never after', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [] });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  expect(bubble()).toBe('Saved.\nLet me think about it.');
  await settle(500, 60);
  expect(bubble(), 'it gave up at half a minute').toBe('Saved.\nLet me think about it.');
  bare(); expect(acts()).toEqual([]);
  await settle(500, 68);
  expect(world.container.querySelector('.waka-kept-doing')).toBeNull();
  const looked = vi.mocked(fetchSaveReaction).mock.calls.length; expect(looked).toBeLessThanOrEqual(33);
  await settle(500, 50);
  /* REPLACES "not once more" (2026-12-31): a few slow looks go on, with no word and no light (`slow-looks.test.tsx`). */
  expect(vi.mocked(fetchSaveReaction).mock.calls.length).toBeLessThanOrEqual(looked + 1); expect(world.container.querySelector('.waka-kept-doing')).toBeNull();
  /* REPLACES "and then goes" (2026-12-30): it stands until they press. */
  expect(bubble()).toBe('Saved');
});

/* SOMEBODY WHO ANSWERS (2026-12-29): the save said plainly that they may not want to live. */
describe('the way to somebody who answers', () => {
  const calls = () => [...page()!.querySelectorAll<HTMLElement>('.waka-there li')].map(one => one.querySelector('a, strong')!.textContent);
  const shown = async (help: 'any' | 'now', locale?: string) => {
    OWNER.preferredLocale = locale; onTestFinished(() => { OWNER.preferredLocale = undefined; STILL.is = false; forgetStill(); });
    vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none', help, still: true });
    world = await mountWorld(FACTS); await settle(); STILL.is = true; await saveWords('I wish I would not wake up.', locale ? '영감 저장' : undefined); await settle(50, 6);
  };
  it('is one quiet row under "Saved", which does not go while it is read; nothing opens by itself and nothing is recorded', async () => {
    await shown('any');
    expect(bubble()).toBe('Saved'); expect(acts()).toEqual(['See who you can call']); expect(page()).toBeNull();
    await settle(1_000, 60);
    expect(bubble(), 'it went by itself').toBe('Saved'); expect(acts()).toEqual(['See who you can call']);
    expect(markReactionSaid).not.toHaveBeenCalled();
    await openPage();
    expect(calls()).toEqual(['A crisis line where you live', 'The emergency number where you live']);
    expect(page()!.querySelector('a'), 'a number was guessed for somebody somewhere').toBeNull(); expect(page()!.textContent).not.toContain('?');
    await act(async () => { page()!.querySelector<HTMLButtonElement>('.chat-back-now')!.click(); }); await settle();
    expect(page(), 'leaving took more than one press').toBeNull();
  });
  it('in Korean, 109 and 119 are each one press', async () => {
    await shown('any', 'ko-KR'); expect(bubble()).toBe('저장했어요'); await openPage();
    expect([...page()!.querySelectorAll('a')].map(one => [one.textContent, one.getAttribute('href')])).toEqual([['109에 전화하기', 'tel:109'], ['119에 전화하기', 'tel:119']]);
  });
  /* THE SAME ON AN OPENED INSPIRATION (2026-12-30), and "<" is back to it, where it still stands. */
  it('is there after new words are saved on an opened inspiration, and coming back is to that inspiration', async () => {
    onTestFinished(() => { STILL.is = false; forgetStill(); vi.mocked(updateInspiration).mockClear(); });
    vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' });
    world = await mountWorld(FACTS, { initialEntries: ['/?open=saves&note=kept'], routerTools: <Address /> }); await settle();
    const field = () => document.querySelector<HTMLTextAreaElement>('.waka-note-page'), helps = () => document.querySelector<HTMLButtonElement>('.waka-became-helps .jar-char-bubble-act');
    expect(field()?.value).toBe('Something I kept');
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'none', help: 'now', still: true });
    await act(async () => { field()!.focus(); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), 'I wish I would not wake up.'); field()!.dispatchEvent(new Event('input', { bubbles: true })); });
    await act(async () => document.querySelector<HTMLButtonElement>('.waka-dock-save')!.click()); await settle();
    expect(helps()?.textContent).toBe('See who you can call');
    await act(async () => helps()!.click()); await settle();
    expect(calls()).toEqual(['The emergency number where you live', 'A crisis line where you live']);
    await act(async () => { page()!.querySelector<HTMLButtonElement>('.chat-back-now')!.click(); }); await settle();
    expect(address, 'left somewhere else').toBe('?open=saves&note=kept');
    expect(helps(), 'gone when they came back from it').not.toBeNull();
  });
  it('puts the emergency number first where something was just done', async () => {
    await shown('now', 'ko-KR'); await openPage(); expect(calls()).toEqual(['119에 전화하기', '109에 전화하기']);
  });
});

/* REPLACES "says plainly that nothing is like this yet" (2026-12-29): that line fits anything, and so was said of
   the worst thing somebody ever wrote. Nothing found is "Saved", whatever was written, and nothing more is asked. */
it.each(['Glued the chair myself.', 'I do not see the point of any of it'])('says only "Saved" when nothing was found, of "%s"', async words => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none', outcome: 'first_of_kind', link: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords(words);
  await settle(50, 6);
  expect(said()).toBe('Saved');
  expect(world.container.querySelector('.waka-kept-doing'), 'it said it was looking though the check found nothing').toBeNull();
  bare(); expect(acts()).toEqual([]);
  await settle(500, 8);
  expect(vi.mocked(fetchSaveReaction), 'it kept looking').toHaveBeenCalledTimes(1);
});
it('closes from what it was doing to "Saved", once, when it looked and nothing came', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending', comparing: true }).mockResolvedValue({ phase: 'none', outcome: 'first_of_kind', link: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.'); await settle(200, 8);
  expect(world.container.querySelector('.waka-kept-doing')).not.toBeNull();
  await settle(400, 6);
  expect(said()).toBe('Saved'); expect(world.container.querySelector('.waka-kept-doing')).toBeNull(); expect(world.container.querySelector('.waka-kept-over')).not.toBeNull();
});

/* WAKA'S THOUGHT IS HEARD (2026-12-28). The check comes back in two seconds
   with no earlier save; the thought is still being written. It used to say
   "Nothing like this yet" then and stop asking. */
it('keeps asking while the thought is written, says that it is thinking meanwhile, and then says the thought', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending', candidates: [] }).mockResolvedValueOnce({ phase: 'pending', candidates: [] })
    .mockResolvedValue({ phase: 'ready', outcome: 'first_of_kind', link: null, thought: 'Maybe the glue taught you more than the chair.', ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  /* there is nothing to compare it with, so it does not say it is comparing */
  expect(bubble()).toBe('Saved.\nLet me think about it.');
  bare();
  await settle(400, 6);
  expect(bubble()).toBe('Maybe the glue taught you more than the chair.');
});

/* THE PROMISE KEPT (founder, 2026-12-26: "i dont want to kill those
   expectations and anticipation with nothing found every time"). A save that
   was told "I'll keep it close" is come back to by a later one: where "Saved"
   would stand alone, the one line that answers that promise. With a why, the
   why is the line. 2026-12-28: the light it was said in went with the card. */
it('says of the first-of-its-kind save come back to one line in the promise\'s words, and opens the two', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null, keptPromise: true }, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  /* 2026-12-28: "this one" was nowhere on the screen; its own words say which. */
  expect(bubble()).toBe(`“${EARLIER.words}”\nSomething connects to this one now.`);
  bare(); expect(acts()).toEqual(['See the two together']);
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0])).toEqual(['new-save']);
  await openPage();
  expect(together()).toEqual(['kept', 'new-save']);
});

it('keeps the why as the one line when the promise kept has one, and says an ordinary earlier save plainly', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_with_why', link: { save: EARLIER, why: REACTION, keptPromise: true }, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  expect(bubble()).toBe(REACTION); bare();
  world.unmount();
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue(linked(null));
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  /* "Saved" over another save read as if that one had just been saved (2026-12-28). */
  expect(bubble()).toBe(`“${EARLIER.words}”\nThis one came to mind.`);
  bare(); expect(acts()).toEqual(['See the two together']);
});

/* WRITTEN AGAIN ON ANOTHER DAY: one sentence with the day, and the way to that
   day's one. Never the same words twice on a page. */
it('says of the same words written before the day, and its row opens that earlier one', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_only', own: { words: 'The moon on the lake, quiet again.' },
    link: { save: { ...EARLIER, kind: 'note', savedAt: '2020-10-14T03:00:00Z' }, why: null }, ask: null });
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('The moon on the lake, quiet again.');
  await settle(200, 8);
  expect(bubble()).toBe('You wrote this on Oct 14, 2020, too.');
  bare(); expect(acts()).toEqual(['Open that one']);
  await openPage();
  const at = new URLSearchParams(address);
  expect([at.get('open'), at.get('note'), page()]).toEqual(['saves', 'kept', null]);
  expect(vi.mocked(markLinkOpened).mock.calls.map(call => call[0])).toEqual(['new-save']);
});

/* WAKA BRINGS THE THOUGHT (founder, 2026-12-28): said alone, with no card, no
   question, and no chat act, because it has no next move of its own. */
it('says its own thought about the save alone, once, with nothing under it', async () => {
  const thought = 'A mended chair says someone stayed.';
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_only', link: { save: EARLIER, why: null }, thought, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  expect(bubble()).toBe(thought);
  bare(); expect(acts()).toEqual([]);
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
    await settle(200, 8);
    expect(bubble()).toBe(thought);
    expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0])).toEqual(['new-save']);
  } finally { vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false }); vi.mocked(fetchHunch).mockResolvedValue(null); }
});

/* The same day, rehearsed again: with no guess and only the pattern asked, every
   save after the first pattern got "Saved" by the bar and its thought was never
   said. The save is answered, and the question is one dot away. */
it('says the thought about a save made while a pattern is being asked, and keeps the question a dot away', async () => {
  const thought = 'A mended chair says someone stayed.';
  vi.mocked(listClaims).mockResolvedValue({ claims: [{ id: 'c1', statement: 'Keeps returning to repair.', statementRevision: '1', status: 'emerging', evidenceCount: 1, contested: false, examples: [] }], more: false } as never);
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought, ask: null });
  try {
    world = await mountWorld(FACTS); await settle();
    expect(bubble(), 'the pattern is not what is asked').toContain('Keeps returning to repair.');
    await saveWords('Glued the chair myself.');
    await settle(200, 8);
    expect(bubble()).toBe(thought);
    expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0])).toEqual(['new-save']);
    await act(async () => dots()[1]!.click()); await settle();
    expect(bubble(), 'the question was lost to the save').toContain('Keeps returning to repair.');
  } finally { vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false }); }
});

/* 2026-12-28, founder, of a question with the same question reworded under it:
   "저걸 왜 눌러야 되는지 사실 감이 안 잡히거든". The row says what the press gives.
   REPLACED the same day (an audit of a student's first week): "their question is
   still what it says" put a question they had never seen in their mouth. */
it('a thought with a next question of its own offers more, and WAKA goes on: nothing is said for them', async () => {
  const thought = 'A mended chair says someone stayed.', asks = ['What did I stay for this year?', 'What would I mend next?'];
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought, asks, ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  expect(underWaka(world.container).map(act => actName(act))).toEqual(['Tell me more']);
  vi.mocked(prepareConversationOpening).mockReturnValue(new Promise(() => {}));
  vi.mocked(listConversations).mockResolvedValue({ profileId: 'profile-viewer', conversations: [], generationEnabled: true });
  await act(async () => wayOn(world!.container)!.click());
  await settle(50, 2);
  /* the chat opens on that line, and WAKA is the one who speaks */
  expect(vi.mocked(prepareConversationOpening).mock.calls[0]?.[1]).toMatchObject({ source: { kind: 'inspiration', id: 'new-save', reaction: true } });
  const page = world.container.textContent ?? ''; expect(page).toContain(thought); for (const ask of asks) expect(page).not.toContain(ask);
  expect(world.container.querySelector('.chat-message[data-role="user"]')).toBeNull(); expect(world.container.querySelector('.chat-waiting')).not.toBeNull();
  vi.mocked(listConversations).mockImplementation(async profileId => ({ profileId, conversations: [], generationEnabled: false }));
});

it('a thought that asks is answered: its one row is Answer, and their other question is not one more to read', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought: 'Who taught you to mend?', asks: ['What would I mend next?'], ask: null });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(200, 8);
  expect(bubble()).toContain('Who taught you to mend?');
  expect(underWaka(world.container).map(act => actName(act))).toEqual(['Answer']);
});

/* NOTHING IS LOOKED FOR WITHOUT A NETWORK (review, 2026-12-28), so nothing says it is. */
it('stops saying it is looking when the network goes, and is "Saved"', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'pending', candidates: [EARLIER, OTHER] });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(10, 1); await settle(200, 8);
  expect(bubble()).toBe('Saved.\nLet me see if it connects to anything.');
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  try {
    await act(async () => { window.dispatchEvent(new Event('offline')); });
    expect(bubble()).toBe('Saved');
    expect(world.container.querySelector('.waka-kept-doing')).toBeNull();
    /* "SAVED" OFFERS NO CHAT (founder, 2026-12-28): there is no thought of WAKA's to talk about. */
    expect(acts(), 'a chat stood under a bare "Saved"').toEqual([]);
  } finally { online.mockRestore(); }
});

/* THE LIGHTS SAY WHAT THEY ARE DOING (the same day: "the light should make
   clear what its trying to do"): once there are earlier saves to go through,
   the three lights. The looking ends in a save: here the nearest one alone,
   because no line stood. 2026-12-28: the saves it goes through are not drawn,
   and the reason is said, in the bubble's one ink ("뭘 위한 과정인지가 너무 뭐가
   없어서"). */
it('says what it is looking for while it goes through earlier saves, and ends in the nearest one', async () => {
  vi.mocked(fetchSaveReaction).mockReset()
    .mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValueOnce({ phase: 'pending', candidates: [EARLIER, OTHER] })
    .mockResolvedValueOnce({ phase: 'pending', candidates: [EARLIER, OTHER] }).mockResolvedValue(linked(null));
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(10, 1);
  expect(world.container.querySelector('.waka-kept-doing'), 'lights before anything to look through').toBeNull();
  await settle(200, 7); // the second look: there are saves to go through, once "Saved" has been read
  expect(said()).toBe('Saved.\nLet me see if it connects to anything.');
  /* one sentence in one voice, heard as it is read; never a second, greyer line (2026-12-22, "so ugly") */
  expect(world.container.querySelectorAll('.jar-char-bubble .jar-char-bubble-body > *')).toHaveLength(1);
  /* 2026-12-29: heard through the one region that stands before the words do (`BubbleHeard`), not one born holding them */
  expect(world.container.querySelector('[data-heard][role="status"]')).not.toBeNull();
  expect(heardFrom(world.container)).toBe('Saved. Let me see if it connects to anything.');
  await settle(100, 4);
  expect(world.container.querySelector('[data-heard]')!.textContent, 'the region on home listens to a place the bubble is not in').toBe('Saved. Let me see if it connects to anything.');
  expect(world.container.querySelector('.jar-char-bubble [role="status"]'), 'said twice').toBeNull();
  /* WAKA chews on it instead of three lights under the sentence (2026-12-30) */
  expect(world.container.querySelector('.chat-thinking-dots'), 'the lights and the chewing both').toBeNull();
  bare();
  expect(acts()).toEqual([]);
  await settle(400, 6);
  expect(world.container.querySelector('.waka-kept-doing'), 'the lights stayed on').toBeNull();
  expect(bubble(), 'an earlier save stood under "Saved"').toBe(`“${EARLIER.words}”\nThis one came to mind.`);
  bare(); await openPage();
  /* its own words are one half of the two, on the page, never read back in the sentence */
  expect([...page()!.querySelectorAll('.jar-char-bubble-close-to-words')].map(n => n.textContent)).toEqual([EARLIER.words, 'Glued the chair myself.']);
  expect(page()!.querySelector('.waka-line-said')?.textContent).toBe('This one came to mind.');
});

/* TWO SAVES MEET (founder meeting, 2026-12-28: "저장하자마자 … 이거랑 이거랑
   이런 연결점이 있어요"): both stand on the page the sentence opens, the words
   the server says they share lit in each, and a span that is not there lights
   nothing. */
it('stands the new save with the earlier one on its page, the words they share lit in both, and opens either', async () => {
  const word = (text: string, of: string) => ({ start: of.indexOf(text), end: of.indexOf(text) + text.length, text });
  const own = 'Glued the chair by the quiet window.', shared = 'quiet';
  const save = { ...EARLIER, words: 'A quiet lake.', lit: [word(shared, 'A quiet lake.'), { start: 0, end: 4, text: 'lake' }], ownLit: [word(shared, own)] };
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'ready', outcome: 'link_with_why', own: { words: own }, link: { save, why: REACTION }, ask: null });
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords(own);
  await settle(200, 8);
  bare(); await openPage();
  const cards = [...page()!.querySelectorAll<HTMLButtonElement>('.waka-line-from')];
  expect(cards.map(one => one.dataset.groundSave)).toEqual(['kept', 'new-save']);
  expect(cards.map(one => [...one.querySelectorAll('.waka-lit')].map(mark => mark.textContent))).toEqual([[shared], [shared]]);
  expect(page()!.querySelectorAll('.waka-line-from')).toHaveLength(2);
  expect(page()!.querySelector('.waka-line-said')?.textContent).toBe(REACTION);
  /* the moment passes on home while its page is being read; the page stays as it was opened */
  await settle(500, 50);
  expect(together()).toEqual(['kept', 'new-save']);
  /* the server has the new one by now */
  FACTS.inspirations.push({ id: 'new-save', text: own, daysAgo: 0 });
  try {
    await act(async () => page()!.querySelectorAll<HTMLButtonElement>('.waka-line-from')[1]!.click()); await settle();
    expect(new URLSearchParams(address).get('note')).toBe('new-save');
  } finally { FACTS.inspirations.pop(); }
});

it('ends a looking that outlasts the bubble\'s patience in the first save it was going through', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [OTHER, EARLIER], link: { save: OTHER, why: null } });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.');
  await settle(500, 8);
  expect(world.container.querySelector('.waka-kept-doing')).not.toBeNull();
  /* The model never answered. Once the last look is back the bubble has
     stood its twenty seconds; here the state is read before it goes. */
  for (let i = 0; i < 60 && !row(); i += 1) await settle(250, 2);
  expect(world.container.querySelector('.waka-kept-doing')).toBeNull();
  await openPage();
  expect(together(), 'the looking ended in nothing').toContain('other');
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
  expect(bubble(), 'the picture\'s raw words stood in for its reaction').toBe('Saved.\nLet me read it first.');
  await settle(500, 8); // about seven seconds on
  expect(bubble()).toBe(SHOT_REACTION);
  expect(acts()).toEqual(['See the two together']);
});

/* "none" means none is coming (its job ended without a line): it stops
   thinking at once, and does not read the picture's words back either
   (founder, 2026-12-14: process it, do not reread it). */
it('stops thinking as soon as the server says no line is coming, without reading the picture back', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending' }).mockResolvedValue({ phase: 'none' });
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT');
  await settle(400, 6); // as soon as the first sentence has been read
  expect(world.container.querySelector('.waka-kept-doing'), 'it kept waiting after "none"').toBeNull();
  expect(bubble()).toBe('Saved');
  expect(world.container.querySelector('.jar-char-bubble')?.textContent ?? '').not.toContain('Rent a studio');
  expect(vi.mocked(fetchSaveReaction)).toHaveBeenCalledTimes(2);
});

it('says it is reading a screenshot for as long as it is, a minute at most, without the screenshot\'s words', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending' });
  world = await mountWorld(FACTS); await settle();
  await saveWords('SCREENSHOT');
  await settle(500, 12); // six seconds on: still looking
  expect(bubble()).toBe('Saved.\nLet me read it first.');
  await settle(500, 34); // twenty-three seconds on: it used to give up here (until 2026-12-28)
  expect(bubble()).toBe('Saved.\nLet me read it first.');
  await settle(500, 84); // past a minute: it gave up
  expect(world.container.querySelector('.waka-kept-doing')).toBeNull();
  expect(bubble()).not.toContain('read it first');
  expect(world.container.querySelector('.jar-char-bubble')?.textContent ?? '').not.toContain('Rent a studio');
  const looked = vi.mocked(fetchSaveReaction).mock.calls.length;
  await settle(500, 6);
  expect(vi.mocked(fetchSaveReaction).mock.calls.length, 'it kept looking past a minute').toBe(looked);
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
   the next time they are home, as the same bubble. 2026-12-29, REPLACES "home opens on it": home always
   opens on its first line, the same day too, and this is the dot after it. */
const LATE_LINE = 'Herbs on a fire escape and the quiet lake, both small and tended.';
const LATE = { inspirationId: '55555555-5555-4555-8555-555555555555', text: 'A garden of herbs on a fire escape.', link: { save: EARLIER, why: LATE_LINE }, ask: null };
it('shows a link that landed after they left, once, on the next visit home, as the same save, and marks it said', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  /* REPLACES "home opened on it", where no top of mind stands (founder, 2026-12-30: "the first one should always say top
     of mind"): the ask for screenshots stood before their own thought. Behind a top of mind it still waits (`top-of-mind-first`). */
  expect(bubble(), 'an ask stood before their own thought').toBe(LATE_LINE);
  await settle(500, 20);
  expect(dots().map(one => one.getAttribute('aria-current')), 'it is not the first dot').toEqual(['true', null]);
  bare(); expect(acts(), 'there is no way to the earlier one').toEqual(['See the two together']);
  expect(vi.mocked(markReactionSaid).mock.calls.map(call => call[0]), 'it was not marked said').toEqual([LATE.inspirationId]);
  expect(vi.mocked(fetchSaveReaction), 'it asked again for a line it already had').not.toHaveBeenCalled();
  await settle(500, 120); // a minute on: nothing takes it away (it passed after twenty seconds until 2026-12-28)
  expect(bubble()).toBe(LATE_LINE);
  expect(vi.mocked(fetchUnsaidReaction), 'it asked more than once in one visit').toHaveBeenCalledTimes(1);
});

/* THE PRESS OPENS THE TWO, AND EACH ONE FROM THERE (founder, 2026-12-26: an
   immediate way "to follow up"), at their own addresses, and it is counted. */
it('opens the page of the two on a press, counts it, and each opens from there and comes back', async () => {
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('Sat by the water.');
  await settle(400, 6);
  await openPage();
  expect([new URLSearchParams(address).get('open'), new URLSearchParams(address).get('line')]).toEqual(['line', 'new-save']);
  expect(vi.mocked(markLinkOpened).mock.calls.map(call => call[0]), 'the press was not counted, or not for the save just made').toEqual(['new-save']);
  await act(async () => page()!.querySelector<HTMLButtonElement>('[data-ground-save="kept"]')!.click()); await settle();
  const at = new URLSearchParams(address);
  expect([at.get('open'), at.get('note')], 'the press did not open the save it names').toEqual(['saves', 'kept']);
  await act(async () => document.querySelector<HTMLButtonElement>('.waka-compose-back')!.click()); await settle();
  expect(together(), 'it closed somewhere it was not pressed').toEqual(['kept', 'new-save']);
});

/* REPLACES "opens a later day on a thought nobody has seen" (founder, 2026-12-29: "the first one should always
   say top of mind"): the day opens on the first line, and the thought, stated or asked, is the dot after it. */
it('opens on a thought nobody has seen on a later day, where no top of mind stands', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'kept', text: 'Something I kept', link: null, thought: 'A mended chair says someone stayed.', ask: null, before: true });
  world = await mountWorld(FACTS); await settle();
  expect(vi.mocked(fetchUnsaidReaction).mock.calls[0]![0], 'their day was not sent').toMatchObject({ today: new Date(new Date().setHours(0, 0, 0, 0)).toISOString() });
  expect(dots().map(one => one.getAttribute('aria-current'))).toEqual(['true', null]); await settle(500, 6);
  expect(said(), 'another line wore the first one\'s name').toBe('From what you saved | A mended chair says someone stayed.');
  expect(vi.mocked(markReactionSaid)).toHaveBeenCalledTimes(1);
  world.unmount();
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'kept', text: 'Something I kept', link: null, thought: 'What if the chair was never broken?', ask: null, before: true });
  world = await mountWorld(FACTS); await settle();
  expect(said()).toBe('From what you saved | What if the chair was never broken?');
});

/* A phone leaves home open overnight: no reload, and still a new day. */
it('asks again when home, left open, is come back to on a later day', async () => {
  world = await mountWorld(FACTS); await settle();
  const before = vi.mocked(fetchUnsaidReaction).mock.calls.length, today = Date.now();
  const back = () => act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
  await back(); await settle();
  expect(vi.mocked(fetchUnsaidReaction).mock.calls, 'asked again within the day').toHaveLength(before);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(today + 86_400_000);
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'kept', text: 'Something I kept', link: null, thought: 'A mended chair says someone stayed.', ask: null, before: true });
  await back(); await settle();
  expect(said()).toBe('From what you saved | A mended chair says someone stayed.');
  clock.mockRestore();
});

/* A line that lands after the bubble stopped looking is offered once the bubble
   is free again, in the same visit (code review round 4): as one more dot
   (2026-12-28), because by then something else is being read. */
it('offers a line that landed after the bubble gave up, later in the same visit, as one more dot', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending' });
  vi.mocked(fetchUnsaidReaction).mockReset().mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle();
  expect(vi.mocked(fetchUnsaidReaction), 'home did not ask on arrival').toHaveBeenCalledTimes(1);
  const before = bubble();
  await saveWords('Glued the chair myself.');
  await settle(500, 20);
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce({ inspirationId: 'new-save', text: 'Glued the chair myself.', link: { save: EARLIER, why: REACTION }, ask: null });
  await settle(500, 170); // past the look: "Saved" stands until they press (2026-12-30)
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(100, 10);
  expect(vi.mocked(fetchUnsaidReaction)).toHaveBeenCalledTimes(2);
  expect(bubble(), 'it took the place of what was being read').toBe(before);
  await act(async () => dots()[1]!.click()); await settle();
  expect(bubble()).toBe(REACTION);
});

/* A HALL SAVES AT ONCE AND THE LAST THOUGHT IS WRITTEN AFTER FOUR MINUTES (2026-12-31, `lib/slow-looks`). */
it('a thought written after the first minute is one more dot behind "Saved", which does not move, and is counted as said only when read', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [] });
  world = await mountWorld(FACTS); await settle(); const before = bubble();
  await saveWords('Glued the chair myself.'); await settle(500, 130);
  expect(bubble()).toBe('Saved'); const stood = world.container.querySelector('.jar-char-bubble')!.textContent, under = acts();
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought: 'A thought that took its time.', ask: null });
  await settle(500, 40);
  expect(world.container.querySelector('.jar-char-bubble')!.textContent, 'it moved under them').toBe(stood); expect(acts()).toEqual(under);
  expect(vi.mocked(markReactionSaid), 'counted as said before it was read').not.toHaveBeenCalled();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(100, 10);
  expect(bubble()).toBe(before); expect(dots().map(one => one.getAttribute('aria-current'))).toEqual(['true', null]);
  await act(async () => dots()[1]!.click()); await settle();
  expect(bubble()).toBe('A thought that took its time.'); expect(vi.mocked(markReactionSaid)).toHaveBeenCalledTimes(1);
});
it('and nothing over what they read, when they pressed on from "Saved" and wait at home', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [] });
  world = await mountWorld(FACTS); await settle(); const before = bubble();
  await saveWords('Glued the chair myself.'); await settle(500, 130);
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(100, 10);
  expect(bubble()).toBe(before); expect(dots()).toHaveLength(0);
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought: 'A thought that took its time.', ask: null });
  await settle(500, 40);
  expect(bubble(), 'it was said over what they read').toBe(before); expect(dots().map(one => one.getAttribute('aria-current'))).toEqual(['true', null]);
});

/* REPLACES "says nothing until it knows whether a line landed" (2026-12-29): what lands takes no place, so home
   waits for nothing, and nothing moves when it comes. */
it('speaks at once, whether or not a line landed while they were away, and does not move when one did', async () => {
  let answer: (late: typeof LATE) => void = () => {};
  vi.mocked(fetchUnsaidReaction).mockReturnValueOnce(new Promise(done => { answer = done as never; }));
  world = await mountWorld(FACTS); await settle();
  const first = bubble();
  expect(first, 'it waited to speak').toBeTruthy();
  await act(async () => answer(LATE)); await settle();
  expect(bubble(), 'it was spoken over').toBe(first); expect(dots()).toHaveLength(2);
  world.unmount();
  vi.mocked(fetchUnsaidReaction).mockReturnValueOnce(new Promise(() => {}));
  world = await mountWorld(FACTS); await settle(500, 8);
  expect(world.container.querySelector('.jar-char-bubble'), 'a read that never came back silenced home').not.toBeNull();
});

it('does not say it again on a later visit, once it has been said', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  world = await mountWorld(FACTS); await settle(); await settle(500, 6);
  expect(bubble()).toBe(LATE_LINE);
  world.unmount();
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'a said line came back').not.toBe(LATE_LINE);
});

/* REPLACES "gives a second save its own stay" (2026-12-30): "Saved" has no clock now. A save WAKA had no line
   for stood sixteen seconds, and then the sentence about the save BEFORE it came up by itself, as a guess, with
   faces: it read as the answer to what they had just written. */
it('a save with no line of its own never brings back the one before: "Saved" stays until they press, then what stood is there', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.'); await settle(400, 8);
  expect(bubble()).toBe(REACTION);
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' });
  vi.mocked(createInspiration).mockImplementationOnce(async input => ({ id: 'second-save', profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app', visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }) as never);
  await saveWords('Nobody stands up before the lights do.');
  for (let turn = 0; turn < 12; turn += 1) { await settle(700, 8); expect(bubble(), `after ${turn}`).toBe('Saved'); }
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(100, 10);
  expect(bubble(), 'what stood before is not one press away').toBe(REACTION);
});

/* A U+FFFC somebody wrote is their words (code review, 2026-11-30): the
   first writing page read one as a picture's mark and dropped it on save. */
/* A picture's "I'll put it in here." stood a tenth of a second under "Saved. Let me read it first." (2026-12-30). */
it('never says two sentences in the time it takes to read the first', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [EARLIER] });
  world = await mountWorld(FACTS); await settle();
  for (const [words, first] of [['SCREENSHOT', 'Saved.\nLet me read it first.'], ['Glued the chair myself.', 'Saved']] as const) {
    const saw: { line: string; for: number }[] = [];
    await saveWords(words); while (!bubble()) await settle(20, 1);
    expect(bubble(), 'the picture was not said to be read from the start').toBe(first);
    for (let tick = 0; tick < 50; tick += 1) { const line = bubble(); if (saw.at(-1)?.line !== line) saw.push({ line, for: 0 }); await settle(100, 1); saw.at(-1)!.for += 100; }
    expect(saw.map(one => one.line)).toEqual([first, 'Saved.\nLet me see if it connects to anything.']);
    expect(saw[0]!.for, JSON.stringify(saw)).toBeGreaterThanOrEqual(1_000);
  }
});
it('says where somebody answers at once, whatever was being said', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none', help: 'any' } as never);
  world = await mountWorld(FACTS); await settle(); await saveWords('A line of theirs.'); await settle(20, 4);
  expect(acts().length).toBeGreaterThan(0);
});

it('saves a U+FFFC somebody wrote as part of their words', async () => {
  world = await mountWorld(FACTS); await settle();
  await saveWords('a ￼ in the middle of a thought');
  await settle(100, 4);
  const { createInspiration } = await import('../src/lib/api');
  expect(vi.mocked(createInspiration).mock.calls.at(-1)?.[0]).toMatchObject({ text: 'a ￼ in the middle of a thought' });
});

/* ═══ THE WAYS A LINE WAS LOST (review, 2026-12-28) ═══ */
const LANDED = { id: 'was-waiting', profileId: 'profile-viewer', text: 'A waiting thing.', kind: 'note', source: 'app', visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
const lands = async () => { for (const news of [{ kind: 'landed', made: LANDED }, { kind: 'rested', newest: LANDED }]) { await act(async () => OUTBOX.tell!({ scope: { accountId: 'kept-owner', profileId: 'profile-viewer' }, ...news })); await settle(); } };
const reported = () => vi.mocked(markReactionSaid).mock.calls.map(call => call.slice(0, 2));
const thinks = (thought: string): SaveReaction => ({ phase: 'ready', outcome: null, link: null, thought, ask: null });
const visible = async (state: 'hidden' | 'visible') => { seen.mockReturnValue(state); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); };
let seen: { mockReturnValue: (state: 'hidden' | 'visible') => unknown };
beforeEach(() => { seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible'); });

it('a save that arrives by itself is one more dot behind the line being read, and is said when it is pressed', async () => {
  vi.mocked(fetchUnsaidReaction).mockResolvedValueOnce(LATE).mockResolvedValue(null);
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue(thinks('What waited was a chair by the door.'));
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toBe(LATE_LINE); expect(dots()).toHaveLength(2);
  await lands();
  expect(bubble(), 'it was said over a line nobody pressed away').toBe(LATE_LINE);
  await settle(500, 80);
  expect(bubble()).toBe(LATE_LINE);
  expect(dots().map(one => one.getAttribute('aria-current'))).toEqual(['true', null, null]);
  expect(reported()).toEqual([[LATE.inspirationId, LATE_LINE]]);
  await act(async () => dots()[2]!.click()); await settle();
  expect(bubble()).toBe('What waited was a chair by the door.');
  expect(reported().at(-1)).toEqual(['was-waiting', 'What waited was a chair by the door.']);
  await act(async () => dots()[0]!.click()); await settle();
  expect(bubble(), 'the line that stood was lost').toBe(LATE_LINE);
});

it('a save that arrives while their own is thought about waits for it, and is said of itself when nothing stands', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockImplementation(async id => id === 'was-waiting' ? thinks('Of the one that waited.') : { phase: 'pending', candidates: [] });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.'); await settle(50, 6);
  await lands();
  expect(bubble()).toBe('Saved.\nLet me think about it.');
  vi.mocked(fetchSaveReaction).mockImplementation(async id => thinks(id === 'was-waiting' ? 'Of the one that waited.' : 'Of their own.'));
  await settle(500, 12);
  expect(bubble()).toBe('Of their own.'); expect(dots(), 'that there is nothing to say has a dot beside two thoughts').toHaveLength(2);
  world.unmount();
  world = await mountWorld(FACTS); await settle(); await lands(); await settle(500, 8);
  expect(bubble(), 'with nothing standing it is said').toBe('Of the one that waited.');
});

it('a line that lands on a hidden page is not said, is said the next morning, and is over the morning after', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'pending', candidates: [] });
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.'); await settle(50, 6);
  await visible('hidden');
  vi.mocked(fetchSaveReaction).mockResolvedValue(thinks('A thought never seen.'));
  await settle(500, 8);
  expect(reported(), 'said to nobody').toEqual([]);
  const start = Date.now(), clock = vi.spyOn(Date, 'now');
  clock.mockReturnValue(start + 86_400_000); await visible('visible'); await settle();
  await settle(500, 6);
  expect(bubble(), 'it was cleared unseen').toBe('A thought never seen.');
  expect(reported()).toEqual([['new-save', 'A thought never seen.']]);
  await visible('hidden'); clock.mockReturnValue(start + 2 * 86_400_000); await visible('visible'); await settle();
  expect(bubble(), 'said yesterday, and still the first thing said').not.toBe('A thought never seen.');
});

it('a line that lands after the chosen one is gone does not come up without a press', async () => {
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('Sat by the water.'); await settle(400, 6);
  await openPage();
  FACTS.inspirations.push({ id: 'new-save', text: 'Sat by the water.', daysAgo: 0 });
  try {
    await act(async () => page()!.querySelector<HTMLButtonElement>('[data-ground-save="new-save"]')!.click()); await settle();
    const named = (name: string) => [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')].filter(one => (one.getAttribute('aria-label') || one.textContent) === name).at(-1);
    await act(async () => named('More')!.click()); await settle();
    await act(async () => named('Delete')!.click()); await settle();
    let answer: (late: unknown) => void = () => {};
    vi.mocked(fetchUnsaidReaction).mockReturnValueOnce(new Promise(done => { answer = done as never; }));
    for (let tries = 0; tries < 4 && new URLSearchParams(address).get('open'); tries += 1) { await closeOverlay(world.container); await settle(); }
    const before = bubble();
    await settle(500, 8);
    /* the same save's name on purpose: a dot of the kind that was chosen */
    await act(async () => answer({ ...LATE, inspirationId: 'new-save' })); await settle();
    expect(bubble(), 'it came up with no press').toBe(before);
    expect(dots()).toHaveLength(2);
  } finally { FACTS.inspirations.splice(4); }
});

it('a look that fails once or twice goes on, and a report says which words were on the screen', async () => {
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending', candidates: [EARLIER] })
    .mockRejectedValueOnce(new Error('blip')).mockRejectedValueOnce(new Error('blip')).mockResolvedValue(linked());
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.'); await settle(500, 12);
  expect(bubble(), 'one bad moment ended the looking').toBe(REACTION);
  expect(reported()).toEqual([['new-save', REACTION]]);
  world.unmount(); vi.mocked(markReactionSaid).mockClear();
  /* no answer again and again: the earlier save alone, and the report claims no line */
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValueOnce({ phase: 'pending', candidates: [EARLIER], link: ALONE }).mockRejectedValue(new Error('gone'));
  world = await mountWorld(FACTS); await settle();
  await saveWords('Glued the chair myself.'); await settle(500, 12);
  expect(bubble()).toContain('This one came to mind.');
  expect(reported()).toEqual([['new-save', null]]);
});

it('goes when one of the two is edited and the server no longer says it', async () => {
  world = await mountWorld(FACTS, { routerTools: <Address /> }); await settle();
  await saveWords('Sat by the water.'); await settle(400, 6);
  await openPage();
  await act(async () => page()!.querySelector<HTMLButtonElement>('[data-ground-save="kept"]')!.click()); await settle();
  const field = document.querySelector<HTMLTextAreaElement>('.waka-saves textarea, .waka-over textarea')!;
  vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'none' });
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Something else altogether'); field.dispatchEvent(new Event('input', { bubbles: true })); }); await settle();
  for (let tries = 0; tries < 4 && new URLSearchParams(address).get('open'); tries += 1) { await closeOverlay(world.container); await settle(); }
  expect(vi.mocked(updateInspiration).mock.calls.map(call => call[0])).toEqual(['kept']);
  expect(bubble()).toBeTruthy(); expect(bubble(), 'a line about words that are gone').not.toBe(REACTION);
});
