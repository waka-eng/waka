// @vitest-environment jsdom
/**
 * A HUNCH FROM THE FIRST SAVES (insight goal, phase 3, 2026-11-26; canvas
 * board "A hunch").
 *
 * Before a reading exists the creature's main bubble guesses and asks "Am I
 * close?". REPLACED 2026-12-28: it asked for a "Yes" and gave nothing back. At
 * its foot is the person's next question, as under a line of the reading; Not
 * quite is a row of the ⋯. Not quite asks "What's closer?", the answer is typed in the home
 * bar, the old line stands struck through while it rethinks, and the new
 * hunch takes its place.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (two saves and no reading yet), `lib/api` (the verbs a mounted
 * world asks for on boot, `fetchSaveReaction`, what is said of a save, and `fetchHunch` / `answerHunch`, the hunch's read
 * and its one write, and the patterns that wait to be asked about), `lib/auth-context` (a signed-in owner) and the canvas
 * (`helpers/canvas-stub`). The page, the bar and the bubble are the shipped ones.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { actName, underWaka, wayOn } from './helpers/under-waka';
import { act } from 'react';
import { useLocation, useNavigate, type NavigateFunction } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, closeOverlay, pressHomeBar, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { createInspiration, answerHunch, fetchAnotherHunch, fetchHunch, fetchSaveReaction, listClaims } from '../src/lib/api';
import en from '../src/lib/i18n/messages/en-US.json';
import { SHARED_KEY } from '../src/components/ShareArrival';
import { lineMark } from '../src/lib/line-mark';
import { openingDay } from '../src/lib/opening-day';
import { heardResting } from '../src/lib/resting';
import { forgetStill, heardStill } from '../src/lib/still-days';
import { noteChatOn } from '../src/lib/chat-subjects';

const FACTS = vi.hoisted(() => ({ inspirations: [
  { id: 'river', text: 'Walked home the long way to hear the river.', daysAgo: 1 },
  { id: 'quit', text: 'I want to quit my job and build something of my own.', daysAgo: 2 },
] }));
const HUNCH = vi.hoisted(() => ({ now: { id: 'h1', body: 'Two of your saves are about leaving somewhere. Am I close?', inspirationIds: ['river', 'quit'], status: 'pending' as const } as { id: string; body: string; inspirationIds: string[]; status: 'pending'; asks?: string[] } | null }));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })), fetchHunch: vi.fn(async () => HUNCH.now), listClaims: vi.fn(async () => ({ claims: [], more: false })),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError: E } = await import('../src/lib/api/http'); throw new E({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  createInspiration: vi.fn(async (input: { text: string }) => ({ id: 'new-save', profileId: 'profile-viewer', text: input.text, kind: 'note', source: 'app',
    visibility: 'private', attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
  createFeedback: vi.fn(async () => ({})), answerHunch: vi.fn(async () => undefined), fetchAnotherHunch: vi.fn(async () => HUNCH.now),
  fetchInspiration: vi.fn(async (id: string) => ({ mayRecall: true, id, text: FACTS.inspirations.find(row => row.id === id)?.text ?? '' })) }));
const AUTH = vi.hoisted(() => ({ failed: false, heard: () => {} }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { get signOutFailed() { return AUTH.failed; }, signOutHeard: () => AUTH.heard(), status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

let world: MountedWorld | undefined, location: ReturnType<typeof useLocation>, navigate: NavigateFunction;
function Where() { location = useLocation(); navigate = useNavigate(); return null; }
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear(); vi.mocked(answerHunch).mockClear(); vi.mocked(listClaims).mockResolvedValue({ claims: [], more: false });
  /* Each case begins with the same answers, whichever ran before it: what one left standing failed another in any other order. */
  vi.mocked(fetchSaveReaction).mockReset().mockResolvedValue({ phase: 'none' }); vi.mocked(fetchHunch).mockReset().mockImplementation(async () => HUNCH.now as never);
  HUNCH.now = { id: 'h1', body: 'Two of your saves are about leaving somewhere. Am I close?', inspirationIds: ['river', 'quit'], status: 'pending' };
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { world?.unmount(); world = undefined; forgetStill(); vi.useRealTimers(); });
async function settle(ms = 100) { for (let turn = 0; turn < 8; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
const bubble = () => world!.container.querySelector('.jar-char-bubble')?.textContent ?? '';
const row_ = (label: string) => [...world!.container.querySelectorAll<HTMLButtonElement>('.waka-line-more [role="menuitem"]')].find(b => b.textContent === label);
/** The ⋯ of the page the line's row opens (`LinePage`). */
const more = async () => {
  if (!world!.container.querySelector('.waka-over--line')) { await act(async () => wayOn(world!.container)!.click()); await settle(); }
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-line-more > button')!.click()); await settle();
};
const act_ = (label: string) => underWaka(world!.container).find(b => actName(b) === label);

it('says the hunch before any reading, and Not quite takes the answer in the bar, then shows the new hunch', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain('Two of your saves are about leaving somewhere. Am I close?');
  expect(act_('Yes') ?? act_('Not quite'), 'the guess still asks to be marked').toBeUndefined();
  await more(); await act(async () => row_('Not quite')!.click()); await settle();
  /* 2026-12-28: asked once, by the field; the line being corrected stays to be looked at */
  expect(bubble()).toContain('Two of your saves are about leaving somewhere. Am I close?'); expect(bubble()).not.toContain('What fits better?');
  expect(world.container.querySelector('.waka-reading-old')).toBeNull();
  const field = world.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field');
  expect(field, 'the bar did not become the answer box').not.toBeNull();
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'It is about room to grow.');
    field!.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit());
  await settle();
  expect(vi.mocked(answerHunch)).toHaveBeenCalledWith('h1', { answer: 'not_quite', correction: 'It is about room to grow.' }, { profile: VIEWER_ID });
  expect(world.container.querySelector('.waka-reading-old')?.textContent).toBe('Two of your saves are about leaving somewhere. Am I close?');
  expect(bubble()).toContain('Rethinking');
  HUNCH.now = { id: 'h2', body: 'You keep saving places with room to grow. Am I close?', inspirationIds: ['quit'], status: 'pending' };
  await settle(1000);
  expect(bubble(), 'the new hunch did not take its place').toContain('You keep saving places with room to grow. Am I close?');
  expect(world.container.querySelector('.waka-reading-old')).toBeNull();
});

it('stops saying it is rethinking when no other guess comes', async () => {
  world = await mountWorld(FACTS); await settle();
  await more(); await act(async () => row_('Not quite')!.click()); await settle();
  const field = world.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'Room to grow.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
  expect(bubble()).toContain('Rethinking');
  await settle(10_000);
  expect(bubble()).not.toContain('Rethinking');
  /* The guess they put right does not come back: their words stand where it was. */
  expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-reading')?.textContent).toBe('Room to grow.');
  expect(world.container.querySelector('.jar-char-bubble del')).not.toBeNull();
  /* ...under the name every line of theirs has: a sentence they wrote is no guess (2026-12-29). */
  expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-of')?.textContent).toBe('Top of Mind');
});

/* 2026-12-30: up to a minute with no dots, and a WAKA that did nothing when pressed. */
it('while a guess is thought about again they can go on, and what they read then stays', async () => {
  vi.mocked(listClaims).mockResolvedValue({ claims: [{ id: 'pattern-one', statement: 'You like work you can finish alone.', status: 'active', confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-08-01T00:00:00Z' }], more: false } as never);
  world = await mountWorld(FACTS); await settle();
  await more(); await act(async () => row_('Not quite')!.click()); await settle();
  const field = world.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field, 'Room to grow.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
  expect(bubble()).toContain('Rethinking');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  expect(world.container.querySelector('.jar-pick'), 'a press did not go on').not.toBeNull();
  HUNCH.now = { id: 'h2', body: 'You keep saving places with room to grow. Am I close?', inspirationIds: ['quit'], status: 'pending' }; await settle(1000);
  expect(world.container.querySelector('.jar-pick'), 'what they were reading was taken').not.toBeNull();
  await act(async () => world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')[0]!.click()); await settle();
  expect(bubble()).toContain('You keep saving places with room to grow. Am I close?');
});

it('gives the words back when the correction of a guess does not go', async () => {
  vi.mocked(answerHunch).mockRejectedValueOnce(new Error('down'));
  world = await mountWorld(FACTS); await settle();
  await more(); await act(async () => row_('Not quite')!.click()); await settle();
  const field = () => world!.container.querySelector<HTMLInputElement>('.waka-home-bar-answer-field');
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(field(), 'Room to grow.'); field()!.dispatchEvent(new Event('input', { bubbles: true })); });
  await act(async () => world!.container.querySelector<HTMLFormElement>('.waka-home-bar-answer')!.requestSubmit()); await settle();
  expect(field()?.value).toBe('Room to grow.');
  expect(world.container.querySelector('.waka-home-bar-notice')?.textContent).toContain('Your words aren’t saved yet.');
  expect(bubble()).not.toContain('Rethinking');
});

/* A chat begun on the guess, and Back to its page (review, 2026-12-28): the
   page was the copy it was opened with, so it asked again and began a second. */
it('goes on with the chat begun on a guess when its page is come back to', async () => {
  HUNCH.now = { ...HUNCH.now!, asks: ['Where was I trying to go?'] };
  world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle();
  await act(async () => wayOn(world!.container)!.click()); await settle();
  expect(world.container.querySelector('.waka-line-ask')?.textContent).toBe('Where was I trying to go?');
  noteChatOn(VIEWER_ID, HUNCH.now!.body, 'begun-chat');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-over--line [data-ground-save]')!.click()); await settle();
  await act(async () => navigate(-1)); await settle();
  expect(world.container.querySelector('.waka-line-ask')?.textContent).toBe('Keep talking');
});

/* AN EARLY GUESS (founder, 2026-12-26): before there is a top of mind, home
   says its first guess, marked as one.
   REWRITTEN 2026-12-27 (founder: "I feel like showing these preview of the
   inspirations make it more confusing… now two things to read"; "didnt we
   decide this is too noisy"): this pinned the one or two saves standing
   under the guess at rest. The guess stands alone, as the top of mind does
   (Law 7), and its row opens the page of what it rests on (2026-12-28). */
it('marks the hunch as an early guess that stands alone, and its row opens what it rests on', async () => {
  world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle();
  const said = world.container.querySelector('.jar-char-bubble .jar-char-bubble-body')!;
  expect(said.querySelector('.jar-char-bubble-of')?.textContent).toBe('An early guess');
  expect(said.querySelectorAll('[data-ground-save]')).toHaveLength(0);
  await act(async () => wayOn(world!.container)!.click()); await settle();
  const cards = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-over--line [data-ground-save]')];
  expect(cards.map(card => [card.dataset.groundSave, card.querySelector('.jar-char-bubble-close-to-words')?.textContent])).toEqual([
    ['quit', 'I want to quit my job and build something of my own.'], ['river', 'Walked home the long way to hear the river.']]); // the earliest first
  await act(async () => cards[1]!.click()); await settle();
  const address = new URLSearchParams(location.search);
  expect([address.get('open'), address.get('note')]).toEqual(['saves', 'river']);
});

it('leads on with their next question on its page, and a press opens the chat on the guess with it said', async () => {
  HUNCH.now = { ...HUNCH.now!, asks: ['Where was I trying to go?', 'What would staying look like?'] };
  world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle();
  expect(bubble(), 'a second question under the guess').not.toContain('Where was I trying to go?');
  await act(async () => wayOn(world!.container)!.click()); await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-line-ask')!.click()); await settle();
  expect(new URLSearchParams(location.search).get('chat') ?? location.pathname).toMatch(/new|conversations/);
});

/* CODE REVIEW, 2026-11-26: the first save asked once, before the job had
   written anything, and the hunch never showed until another save or a
   reload. A save keeps asking while the job writes. */
it('shows the hunch that lands a few seconds after a save', async () => {
  HUNCH.now = null;
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).not.toContain('Am I close?');
  await pressHomeBar(world.container, 'New inspiration'); await settle();
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'Glued the chair myself.');
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  await settle(200);
  HUNCH.now = { id: 'h3', body: 'You keep fixing things by hand. Am I close?', inspirationIds: ['new-save'], status: 'pending' };
  await settle(3000); // the job writes while "Saved" stands (its 20 seconds)
  expect(vi.mocked(fetchHunch).mock.calls.length, 'nothing asked again after the save').toBeGreaterThan(2);
  await settle(3000);
  /* It is made from that save, so it comes by itself in place of "Saved" (2026-12-30). */
  expect(bubble(), 'the hunch written after the save never showed').toContain('You keep fixing things by hand. Am I close?');
});

/* WHAT IS MADE FROM THE SAVE THEY JUST MADE ANSWERS IT (2026-12-30): on January 10 the first minute is one save and
   what WAKA says of it, and behind a press nobody told them about it was lost. What is about earlier saves waits. */
describe('a guess after a save whose own line did not come', () => {
  const press = () => act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click());
  const saves = async (words = 'The river again.') => {
    await pressHomeBar(world!.container, 'New inspiration'); await settle();
    const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
    await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); });
    await settle(); await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click()); await settle(20);
  };
  const OF_IT = { id: 'h9', body: 'You go back to the water when it is loud.', inspirationIds: ['new-save'], status: 'pending' as const };
  const OLD = { id: 'h1', body: 'Two of your saves are about leaving somewhere. Am I close?', inspirationIds: ['river', 'quit'], status: 'pending' as const };
  const lands = (row: typeof OF_IT, more: object = {}) => { HUNCH.now = { ...row, newest: row.id, others: [], ...more } as never; };
  const kept = FACTS.inspirations;
  afterEach(() => { FACTS.inspirations = kept; });

  it('the very first save: it comes by itself, once "Saved" could be read, and stays', async () => {
    FACTS.inspirations = []; HUNCH.now = null; world = await mountWorld(FACTS); await settle();
    await saves(); expect(bubble()).toContain('put it in here'); lands(OF_IT);
    /* No moment with no bubble, or with an empty one (founder, 2026-12-30). */
    const empty: string[] = [], watch = new MutationObserver(() => { if (!bubble().trim()) empty.push(world!.container.querySelector('.jar-char-bubble')?.outerHTML ?? 'none'); });
    watch.observe(world.container, { childList: true, subtree: true, characterData: true });
    await settle(1_000); watch.disconnect(); expect(bubble(), 'it waits behind a press').toContain(OF_IT.body);
    expect(empty, 'the place of the bubble was empty between them').toEqual([]);
    expect(world.container.querySelector('.jar-char-bubble')?.hasAttribute('data-in-place'), 'the bubble comes anew').toBe(true);
    await settle(3_000); expect(bubble()).toContain(OF_IT.body);
  });
  it('a later save, with an older guess standing: the one that rests on it comes, whichever home would say first', async () => {
    world = await mountWorld(FACTS); await settle(); expect(bubble()).toContain('Two of your saves');
    await saves(); expect(bubble()).not.toContain('Two of your saves');
    lands(OF_IT, { others: [{ ...OLD, reaction: { kind: 'me', at: new Date().toISOString(), days: [] } }] });
    await settle(1_000); expect(bubble()).toContain(OF_IT.body);
  });
  it('it comes though it took the server most of a minute', async () => {
    FACTS.inspirations = []; HUNCH.now = null; world = await mountWorld(FACTS); await settle(); await saves();
    await settle(5_000); expect(bubble()).toContain('put it in here'); lands(OF_IT);
    await settle(1_000); expect(bubble()).toContain(OF_IT.body);
  });
  /* WRITTEN AFTER THE FIRST MINUTE (2026-12-31): behind a slow reader the guess was ready at about
     the minute home stopped asking, so it waited for the next visit. */
  describe('written after the first minute', () => {
    /* The page's clock moves with its frames, so the waits are let by at the same pace, half a second at a time. */
    const goesBy = async (seconds: number) => { for (let half = 0; half < seconds * 2; half += 1) { await world!.step(30); await act(async () => { await vi.advanceTimersByTimeAsync(500); }); } };
    /* Each look is a little sooner or later than its time: here at its time. */
    let evenly: ReturnType<typeof vi.spyOn>;
    beforeEach(() => { FACTS.inspirations = []; HUNCH.now = null; evenly = vi.spyOn(Math, 'random').mockReturnValue(0.5); });
    afterEach(() => { evenly.mockRestore(); });
    const asked = () => vi.mocked(fetchHunch).mock.calls.length;
    it('it still comes in place of "Saved", and is asked for no more', async () => {
      world = await mountWorld(FACTS); await settle(); await saves(); await goesBy(60);
      expect(bubble()).toContain('put it in here'); lands(OF_IT);
      await goesBy(25); expect(bubble()).toContain(OF_IT.body);
      const was = asked(); await goesBy(300); expect(asked()).toBe(was); expect(bubble()).toContain(OF_IT.body);
    });
    it('one that never comes is asked for a few more times and no more, and "Saved" stays', async () => {
      world = await mountWorld(FACTS); await settle(); await saves(); await goesBy(60); const was = asked();
      await goesBy(500); /* six, `slow-looks.test`; the first may be before `was` */ expect(asked() - was).toBeGreaterThanOrEqual(5); expect(asked() - was).toBeLessThanOrEqual(6); expect(bubble()).toContain('put it in here');
    });
    it('once they pressed on it is not looked for', async () => {
      FACTS.inspirations = kept; HUNCH.now = OLD; world = await mountWorld(FACTS); await settle(); await saves(); await goesBy(60); await press(); await settle();
      const was = asked(); lands(OF_IT); await goesBy(300); expect(asked()).toBe(was); expect(bubble()).toContain('Two of your saves');
    });
    it('nor after words of pain', async () => {
      world = await mountWorld(FACTS); await settle(); await saves('할머니 장례를 치르고 왔다.'); await goesBy(60);
      const was = asked(); lands(OF_IT); await goesBy(300); expect(asked()).toBe(was); expect(bubble()).not.toContain(OF_IT.body);
    });
    it('nor once danger was heard late', async () => {
      world = await mountWorld(FACTS); await settle(); await saves(); await goesBy(60); await act(async () => heardStill(VIEWER_ID, true, 0)); await settle();
      const was = asked(); lands(OF_IT); await goesBy(300); expect(asked()).toBe(was); expect(bubble()).toContain('put it in here'); expect(world.container.textContent).toContain('See who you can call');
    });
    it('a phone in a pocket asks nothing, and asks once when it is out again', async () => {
      world = await mountWorld(FACTS); await settle(); await saves(); await goesBy(60);
      const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden'), was = asked();
      try {
        await goesBy(80); expect(asked()).toBe(was); lands(OF_IT); seen.mockReturnValue('visible');
        await act(async () => { document.dispatchEvent(new Event('visibilitychange')); await vi.advanceTimersByTimeAsync(0); });
        expect(asked()).toBe(was + 1); await settle(); expect(bubble()).toContain(OF_IT.body);
      } finally { seen.mockRestore(); }
    });
  });
  it('one that does not rest on it waits for a press', async () => {
    world = await mountWorld(FACTS); await settle(); await saves();
    lands({ ...OF_IT, inspirationIds: ['quit'] });
    await settle(3_000); expect(bubble()).toContain('put it in here');
    await press(); await settle(); expect(bubble()).not.toContain('put it in here');
  });
  it('not once they pressed on, nor over a note they began since', async () => {
    world = await mountWorld(FACTS); await settle(); await saves(); await press(); await settle();
    lands(OF_IT); await settle(1_000); expect(bubble()).toContain('Two of your saves');
    world.unmount(); HUNCH.now = OLD; world = await mountWorld(FACTS); await settle(); await saves();
    await pressHomeBar(world.container, 'New inspiration'); await settle(); lands(OF_IT); await settle(1_000);
    await closeOverlay(world.container); await settle(1_000); expect(bubble()).toContain('Two of your saves');
  });
  it('not once danger was heard late: "Saved" stays, with the way to somebody under it', async () => {
    FACTS.inspirations = []; HUNCH.now = null; world = await mountWorld(FACTS); await settle(); await saves();
    await act(async () => heardStill(VIEWER_ID, true, 0)); lands(OF_IT); await settle(3_000);
    expect(bubble()).toContain('put it in here'); expect(world.container.textContent).toContain('See who you can call'); expect(world.container.textContent).not.toContain(OF_IT.body);
  });
  it('the line of the save itself goes first, and a guess waits for it', async () => {
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'pending', candidates: [] });
    world = await mountWorld(FACTS); await settle(); await saves(); lands(OF_IT);
    /* a drawn frame is seconds of the clock here, so only the waits are let by */
    const passes = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
    for (let turn = 0; turn < 10; turn += 1) await passes(500);
    expect(vi.mocked(fetchHunch).mock.results.length).toBeGreaterThan(2); expect(bubble()).not.toContain(OF_IT.body);
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'ready', outcome: null, link: null, thought: 'A river does not repeat itself.', ask: null });
    for (let turn = 0; turn < 10; turn += 1) await passes(500);
    await settle(); expect(bubble()).toContain('A river does not repeat itself.');
    await settle(3_000); expect(bubble(), 'a second answer over the first').toContain('A river does not repeat itself.');
  });
  it('nor over words of pain', async () => {
    vi.mocked(fetchSaveReaction).mockResolvedValue({ phase: 'none', still: true } as never);
    world = await mountWorld(FACTS); await settle(); await saves(); lands(OF_IT); await settle(2_000);
    expect(bubble()).not.toContain(OF_IT.body);
  });
});

/* 2026-12-28: a newer guess waits while one is being read, and is there the next
   time home is come to. */
it('does not swap a guess being read for a newer one', async () => {
  world = await mountWorld(FACTS); await settle();
  await pressHomeBar(world.container, 'New inspiration'); await settle();
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'The river again.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  /* past "Saved", the guess is being read again while home is still asking */
  await settle(300); /* "Saved" stands until they press (2026-12-30) */
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  expect(bubble()).toContain('Two of your saves');
  const asked = vi.mocked(fetchHunch).mock.calls.length;
  HUNCH.now = { id: 'h4', body: 'You keep going back to the water. Am I close?', inspirationIds: ['river'], status: 'pending' };
  await settle(1000); await settle(1000);
  expect(vi.mocked(fetchHunch).mock.calls.length, 'nothing was asked, so this proves nothing').toBeGreaterThan(asked);
  expect(bubble(), 'it changed under them').toContain('Two of your saves are about leaving somewhere');
  /* a page opened and closed again is no press on (founder, 2026-12-30) */
  await pressHomeBar(world.container, 'New inspiration'); await settle();
  await closeOverlay(world.container); await settle();
  expect(bubble(), 'closing a page changed it').toContain('Two of your saves are about leaving somewhere');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  expect(bubble()).toContain('You keep going back to the water');
});

/* Its page is still looking at it (review, 2026-12-28): the newer one took its place there, and "Not quite" went. */
it('keeps a guess while its page is open and while it is being corrected, and does not put the newer one up to be corrected', async () => {
  world = await mountWorld(FACTS); await settle();
  await pressHomeBar(world.container, 'New inspiration'); await settle();
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'The river again.'); field.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  await settle(300); /* "Saved" stands until they press (2026-12-30) */
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  HUNCH.now = { id: 'h4', body: 'You keep going back to the water. Am I close?', inspirationIds: ['river'], status: 'pending' };
  await settle(1000); await settle(1000);
  await act(async () => wayOn(world!.container)!.click()); await settle();
  expect(world.container.querySelector('.waka-over--line')?.textContent).toContain('Two of your saves are about leaving somewhere');
  const more = world.container.querySelector<HTMLButtonElement>('.waka-line-more > button');
  expect(more, 'what can be done with it left its page').not.toBeNull();
  await act(async () => more!.click()); await settle();
  const notQuite = [...document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')].find(one => one.textContent?.trim() === 'Not quite')!;
  await act(async () => notQuite.click()); await settle();
  expect(bubble(), 'another guess was put up to be corrected').not.toContain('You keep going back to the water');
});

it('a newer guess that lands while they say what is closer does not take the question away', async () => {
  world = await mountWorld(FACTS); await settle();
  await pressHomeBar(world.container, 'New inspiration'); await settle();
  const words = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(words, 'The river again.'); words.dispatchEvent(new Event('input', { bubbles: true })); });
  await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  await settle(300); /* "Saved" stands until they press (2026-12-30) */
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  await more(); await act(async () => row_('Not quite')!.click()); await settle();
  const asked = vi.mocked(fetchHunch).mock.calls.length;
  HUNCH.now = { id: 'h4', body: 'You keep going back to the water. Am I close?', inspirationIds: ['river'], status: 'pending' };
  await settle(1000);
  expect(vi.mocked(fetchHunch).mock.calls.length, 'nothing was asked, so this proves nothing').toBeGreaterThan(asked);
  expect(world.container.querySelector('.waka-home-bar-answer-field'), 'the answer they were writing was taken away').not.toBeNull();
  expect(bubble()).toContain('Two of your saves are about leaving somewhere');
});

/* The choice outlived its dot (review, 2026-12-28): answered, and the guess read on its page, the next question was up with no press. */
it('does not put the next question up by itself after the one they chose was answered', async () => {
  const review = { id: 'pattern-one', statement: 'You like work you can finish alone.', status: 'active', confidence: 80, evidenceCount: 3, lastEvidenceAt: null, locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-08-01T00:00:00Z' };
  vi.mocked(listClaims).mockResolvedValue({ claims: [review], more: false } as never);
  world = await mountWorld(FACTS); await settle();
  await act(async () => world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')[1]!.click()); await settle();
  expect(world.container.querySelector('.jar-pick'), 'the question is not there to choose').not.toBeNull();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-under [data-answer="yes"]')!.click()); await settle(700);
  expect(bubble()).toContain('Two of your saves are about leaving somewhere');
  vi.mocked(listClaims).mockResolvedValue({ claims: [{ ...review, id: 'pattern-two', statement: 'You keep old tools.' }], more: false } as never);
  await act(async () => act_('See where this came from')!.click()); await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-over--line .chat-back-now')!.click()); await settle();
  expect(world.container.querySelectorAll('.jar-char-line-go'), 'no question came, so this proves nothing').toHaveLength(2);
  expect(world.container.querySelector('.jar-pick'), 'it asked with no press').toBeNull();
  expect(bubble()).toContain('Two of your saves are about leaving somewhere');
});

/* ═══ THE FIRST LINE WAITS FOR WHAT MAY TAKE ITS PLACE (founder law: "the
   world never moves unless the user moved it"; 2026-12-26) ═══ With saves and
   no reading, the bubble said "Nothing to say yet…" and then, with no press,
   the early guess its first read brought. Until that read answers the line
   (and its dots) is not drawn; it is said once. */
it('does not say "nothing to say yet" and then swap to the guess: the line waits for the first read', async () => {
  let answer!: (hunch: typeof HUNCH.now) => void;
  vi.mocked(fetchHunch).mockImplementationOnce(() => new Promise(resolve => { answer = resolve; }) as never);
  world = await mountWorld(FACTS);
  const seen: string[] = [];
  const note = () => { const now = world!.container.querySelector('.jar-char-bubble .jar-char-bubble-reading')?.textContent?.trim(); if (now && seen[seen.length - 1] !== now) seen.push(now); };
  const watcher = new MutationObserver(note); watcher.observe(world.container, { subtree: true, childList: true, characterData: true });
  try {
    await settle();
    expect(world.container.querySelector('.jar-char-bubble'), 'a line was drawn before the read answered').toBeNull();
    expect(world.container.querySelectorAll('.jar-char-line-go'), 'the dots came before the line').toHaveLength(0);
    await act(async () => { answer(HUNCH.now); }); await settle();
    expect(bubble()).toContain('Two of your saves are about leaving somewhere. Am I close?');
    expect(world.container.querySelectorAll('.jar-char-line-go'), 'a dot with nothing behind it').toHaveLength(0);
    expect(seen, 'the first line changed its words with no press').toEqual(['Two of your saves are about leaving somewhere. Am I close?']);
  } finally { watcher.disconnect(); }
});
it('never holds the first line for good: a read that does not answer gives the line back', async () => {
  vi.mocked(fetchHunch).mockImplementationOnce(() => new Promise(() => undefined) as never);
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelector('.jar-char-bubble')).toBeNull();
  await settle(500);
  expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-reading')?.textContent?.trim(), 'home stayed silent').toBeTruthy();
});

/* Found by walking twelve quiet days (2026-12-30): after 🙅 the same sentence stood on both dots, first bare
   with Yes and No, then under "Is this you?". */
const claim = (statement: string) => ({ claims: [{ id: 'c1', statement, statementRevision: '1', status: 'emerging', confidence: 24, evidenceCount: 1, locked: false, unsupported: false, sharedGroupIds: [],
  lastEvidenceAt: '2026-10-01T00:00:00.000Z', createdAt: '2026-10-01T00:00:00.000Z', from: [] }], more: false }) as unknown as Awaited<ReturnType<typeof listClaims>>;
const everyDot = async () => { const said = [bubble()];
  for (let turn = 1; turn < world!.container.querySelectorAll('.jar-char-line-go').length; turn += 1) { await act(async () => world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-line-go')[turn]!.click()); await settle(); said.push(bubble()); }
  return said; };
it('with no guess left, the pattern is asked once, under its own name, and stands on no other dot', async () => {
  HUNCH.now = null as never; vi.mocked(listClaims).mockResolvedValue(claim('You keep what is about to go quiet.'));
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain('Is this you?');
  expect((await everyDot()).filter(said => said.includes('You keep what is about to go quiet.'))).toHaveLength(1);
});
it('one put off does not bring the next one up in its place', async () => {
  const one = claim('You keep what is about to go quiet.'), two = claim('You finish what you start.');
  HUNCH.now = null as never; vi.mocked(listClaims).mockResolvedValue({ claims: [...one.claims, { ...two.claims[0]!, id: 'c2' }], more: false });
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain('You keep what is about to go quiet.');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-under [data-answer="later"]')!.click()); await settle();
  expect(bubble(), 'another question the moment they said Later').not.toContain('Is this you?');
});
it('what the guess says is not also asked about behind it', async () => {
  vi.mocked(listClaims).mockResolvedValue(claim('Two of your saves are about leaving somewhere. Am I close?'));
  world = await mountWorld(FACTS); await settle();
  expect((await everyDot()).filter(said => said.includes('about leaving somewhere'))).toHaveLength(1);
});
/* The same walk: day one's guess stood first on days 2, 5 and 12, word for word. */
const dayAgo = (days: number) => openingDay(Date.now() - days * 86_400_000);
const hadItsDays = (body: string) => localStorage.setItem(`waka:guess-stood:${VIEWER_ID}`, JSON.stringify([[lineMark(body), [dayAgo(6), dayAgo(5), dayAgo(4)]]]));
it('a guess that has had its days is not said again: home asks once for another, and says that one', async () => {
  const other = { id: 'h0', body: 'You go the long way when nobody waits.', inspirationIds: ['river'], status: 'pending' as const };
  HUNCH.now = { ...HUNCH.now, newest: 'h1', others: [] } as never; hadItsDays(HUNCH.now.body); vi.mocked(fetchAnotherHunch).mockClear();
  vi.mocked(fetchAnotherHunch).mockResolvedValueOnce({ ...HUNCH.now, newest: 'h1', others: [other] } as never);
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain(other.body); expect(bubble()).toContain('An early guess');
  expect(vi.mocked(fetchAnotherHunch)).toHaveBeenCalledTimes(1);
});
it('with nothing left it says so lightly, with one easy thing to do, and never the old sentence', async () => {
  HUNCH.now = { ...HUNCH.now, newest: 'h1', others: [] } as never; hadItsDays(HUNCH.now.body);
  localStorage.setItem(`waka.profile:account-1:${VIEWER_ID}:line:said`, '1');
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).not.toContain('about leaving somewhere'); expect(bubble()).not.toContain('looking at how these connect');
  expect(world.container.querySelectorAll('.jar-char-bubble-act').length).toBeGreaterThan(0);
  if (act_('Not now')) { await act(async () => act_('Not now')!.click()); await settle(); }
  expect(bubble()).toContain('Nothing to say today'); expect([...world.container.querySelectorAll('.jar-char-bubble-act')].map(row => row.textContent)).toEqual(['Pick my last screenshot']);
});
it('says nothing light, and offers nothing, on a day home is not to ask for more', async () => {
  HUNCH.now = { ...HUNCH.now, newest: 'h1', others: [] } as never; hadItsDays(HUNCH.now.body);
  localStorage.setItem(`waka.profile:account-1:${VIEWER_ID}:line:said`, '1');
  world = await mountWorld(FACTS, { still: 'later' } as never); await settle();
  expect(bubble()).not.toBe(''); expect(bubble()).not.toContain('Nothing to say today'); expect(act_('Pick my last screenshot')).toBeFalsy();
});
it('with nothing left while WAKA rests, it says that it rests, and not that it floats', async () => {
  HUNCH.now = { ...HUNCH.now, newest: 'h1', others: [] } as never; hadItsDays(HUNCH.now.body);
  localStorage.setItem(`waka.profile:account-1:${VIEWER_ID}:line:said`, '1'); heardResting(VIEWER_ID, true);
  try { world = await mountWorld(FACTS); await settle();
    expect(bubble()).toContain('WAKA is resting'); expect(bubble()).not.toContain('Nothing to say today'); expect(act_('Pick my last screenshot')).toBeFalsy();
  } finally { heardResting(VIEWER_ID, false); }
});
it('a question that has stood first for its three days is not first on a fourth, under any name', async () => {
  const asks = 'You keep what is about to go quiet.';
  HUNCH.now = null as never; vi.mocked(listClaims).mockResolvedValue(claim(asks)); hadItsDays(asks);
  localStorage.setItem(`waka.profile:account-1:${VIEWER_ID}:line:said`, '1');
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).not.toContain(asks);
  world.unmount();
  const next = 'You would rather listen than be heard.', two = claim(asks);
  vi.mocked(listClaims).mockResolvedValue({ ...two, claims: [...two.claims, { ...two.claims[0]!, id: 'c2', statement: next }] });
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain(next); expect(world.container.textContent).toContain('Later');
});
it('on the next day their own line goes before the reply WAKA gave it, and WAKA goes on to the reply', async () => {
  const mine = 'Walked home the long way to hear the river.', reply = 'A river is better company than a bus.';
  HUNCH.now = { id: 'h1', body: reply, inspirationIds: ['river'], status: 'pending', said: new Date(Date.now() - 86_400_000).toISOString(), newest: 'h1', others: [] } as never;
  vi.mocked(listClaims).mockResolvedValue(claim('You go the long way for a sound.'));
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain(mine); expect(bubble()).not.toContain(reply);
  /* The question behind it is next, then the reply. */
  for (let turn = 0; turn < 2; turn += 1) { await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(500); }
  expect(bubble()).toContain(reply);
});
/* 2026-12-30: the same sentence about one save was "From what you saved" with a way to hear more on the day of the save, and "An early guess" without one after. */
it.each([[['river'], 'From what you saved', 'Tell me more'], [['river', 'quit'], 'Two that connect', null]])('a reply said again as the guess keeps the name and the way on it had (%s)', async (inspirationIds, name, more) => {
  const reply = 'A river is better company than a bus.';
  HUNCH.now = { id: 'h1', body: reply, inspirationIds, status: 'pending', does: 'idea', asks: ['What does the river have?'], said: new Date(Date.now() - 86_400_000).toISOString(), newest: 'h1', others: [] } as never;
  world = await mountWorld(FACTS); await settle();
  for (let turn = 0; turn < 3 && !bubble().includes(reply); turn += 1) { await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(500); }
  expect(bubble()).toContain(reply); expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-of')?.textContent).toContain(name);
  if (more) expect(act_(more), 'the way on it had the day before').toBeTruthy();
});

/* WHAT CAME OF A SAVE, ONCE THEY HAVE PRESSED ON FROM IT (2026-12-30, `lib/since-press`). */
describe('a save they pressed on from', () => {
  const kept = FACTS.inspirations, made = vi.mocked(createInspiration).getMockImplementation()!; afterEach(() => { FACTS.inspirations = kept; AUTH.failed = false; vi.mocked(createInspiration).mockImplementation(made); vi.restoreAllMocks(); });
  const press = () => act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()), bar = () => world!.container.querySelector('.waka-home-bar-notice')?.textContent ?? '';
  const type = (words: string) => act(async () => { const field = world!.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); });
  const write = async (words: string) => { await pressHomeBar(world!.container, 'New inspiration'); await settle(); await type(words); await settle(); };
  const save = () => act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-dock-save')!.click());
  /** Everything said, in the bubble and on the bar, while this passes. */
  const heard = async (turns = 12) => { const seen = new Set<string>(); for (let turn = 0; turn < turns; turn += 1) { await settle(20); seen.add(bubble()); seen.add(bar()); } return [...seen].join(' | '); };
  const slow = () => { let go!: () => void; const held = new Promise<void>(done => { go = done; }); vi.mocked(createInspiration).mockImplementationOnce(async (...all) => { await held; return made(...all); }); return () => act(async () => { go(); }); };

  it.each(['first', 'later'])('the %s one, its note closed while it was sent: it is answered', async which => {
    if (which === 'first') { FACTS.inspirations = []; HUNCH.now = null; } const arrives = slow();
    world = await mountWorld(FACTS); await settle(); await write('The river again.'); await save(); await settle(10); await closeOverlay(world.container); await settle(20); await press(); await settle(50); const was = bubble();
    await arrives(); const said = await heard(); expect(said, 'it was met with silence').toMatch(/Saved|I’ll put it in here/); if (which === 'later') expect(bubble(), 'and it went over what they read').toBe(was);
  });
  it('several notes brought in after an earlier save was pressed on from: they are answered for themselves', async () => {
    world = await mountWorld(FACTS); await settle(); await write('The river again.'); await save(); await settle(20); await press(); await settle(); await press(); await settle();
    await write('x'); await type(Array.from({ length: 9 }, (_, at) => `Note ${at}\nSomething of day ${at}, long enough to be one of its own, with a few more words in it so that all of it is long.`).join('\n\n---\n\n')); await settle(100);
    const apart = world.container.querySelector<HTMLButtonElement>('[data-note-apart]'); expect(apart, 'they were not offered apart, so this proves nothing').toBeTruthy(); await act(async () => apart!.click()); await settle();
    await act(async () => document.querySelector<HTMLButtonElement>('[data-bring-save]')!.click()); await settle(); expect(bubble(), 'nothing said they are on their way').toMatch(/Bringing them in|sends? /i);
  });
  it('one from a page they shared, and then another of their own: the window stays', async () => {
    const closes = vi.spyOn(window, 'close').mockImplementation(() => undefined); Object.defineProperty(window, 'opener', { configurable: true, value: {} });
    try {
      sessionStorage.setItem(SHARED_KEY, JSON.stringify([{ id: 's1', title: '', text: 'A line from a page.', url: '', via: 'bookmarklet', at: Date.now() }]));
      world = await mountWorld(FACTS); await settle(); const add = [...world.container.querySelectorAll('button')].find(one => one.textContent === en.worldShareAddNote); expect(add, 'the share was not offered, so this proves nothing').toBeTruthy();
      const arrives = slow(); await act(async () => add!.click()); await settle(); await save(); await settle(10); await closeOverlay(world.container); await settle(20); await press(); await settle(20); await arrives(); await settle(300);
      await write('One of my own.'); await save(); await settle(400); expect(vi.mocked(createInspiration).mock.calls.at(-1)![0].text).toBe('One of my own.'); expect(closes).not.toHaveBeenCalled();
    } finally { Object.defineProperty(window, 'opener', { configurable: true, value: null }); sessionStorage.clear(); }
  });
  it('a sign-out that failed is on the bar whatever they press, until they close it', async () => {
    const closed = vi.fn(); AUTH.failed = true; AUTH.heard = closed; world = await mountWorld(FACTS); await settle(); expect(bar()).toContain(en.profileSignOutError); const was = bubble();
    await press(); await settle(200); await press(); await settle(200); expect(bar()).toContain(en.profileSignOutError); expect(bubble()).toBe(was);
    await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-notice button')!.click()); expect(closed).toHaveBeenCalledTimes(1);
  });
});
