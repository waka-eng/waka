// @vitest-environment jsdom
/** WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` supplies the three layers and
 * direct detail reads, `lib/api` supplies principle edits (it supplied the
 * group reads too, until rooms were removed on 2026-10-12),
 * `lib/api/principles` supplies principle reads, `lib/api/cohorts` supplies
 * the person's cohort and its principle door (none by default, as with the
 * flags off) and records the two presses that put a principle in or take it out, `lib/api/inspiration-processing`
 * supplies profile-owned processing metadata, `lib/auth-context` supplies the
 * session. `helpers/render-home` and `helpers/canvas-stub` replace canvas/viewport/clock/randomness, but the real
 * world simulation and React Router history run. `helpers/note-top-row` replaces
 * nothing: it is a DOM query over the tree this suite rendered.
 * `helpers/note-actions` opens the rendered note menu. Appearance/SQL are not claimed.
 * One case stubs `matchMedia`, which says whether there is a mouse.
 */
import { t } from '../src/lib/i18n';
import { act } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, openSavesSheet, chooseFromMenu, pressChatCorner, closeOverlay, keepBox, barShape, homeBarShape, pressDockRow, openWritingPage, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { pressesAboveTheWords, pressesInTopRow } from './helpers/note-top-row';
import { openNoteActions } from './helpers/note-actions';
import { loadInspirations, loadInspiration, type InspirationDetail } from '../src/lib/data';
import { putPrincipleInCohort, takePrincipleOutOfCohort } from '../src/lib/api/cohorts';
import { forgetCohortMembership } from '../src/lib/cohort-membership';
import {ApiError} from '../src/lib/api/http';
import {deleteInspiration,deletePrinciple,listDeletedInspirations,restoreInspiration,fetchProfiles,fetchPrinciples,updatePrinciple,disputePrinciple,updateInspiration,reorderPrinciples,type ApiPrinciple} from '../src/lib/api';

/* THE ROOM "Renamed room" IS GONE FROM THESE FACTS (founder, 2026-10-12: "방
   없애"). It held one memory of the viewer's and one of Bo's, and it was the
   second wall this file used for every Back/Forward-across-walls case as well
   as for the five member-navigation cases. There is no second wall a fixture
   can reach cheaply now: an agent's needs an agent roster and a bundle. */
const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'loaded', text: 'Current inspiration', daysAgo: 1 }] }));
const principleState=vi.hoisted(()=>({rows:[] as ApiPrinciple[]}));
/* The person's cohort and what its principle door answers; `read: null` is the door not being there (either flag off). */
const cohortState=vi.hoisted(()=>({cohorts:[] as Array<{id:string;name:string;timezone:string;role?:string}>,read:null as null|{mine:Array<{principleId:string;sameWay?:Array<{profileId:string;name:string;hue:number}>}>;shared:unknown[]}}));
vi.mock('../src/lib/api/cohorts',async original=>({...await original<typeof import('../src/lib/api/cohorts')>(),listMyCohorts:vi.fn(async()=>cohortState.cohorts),
  readSharedPrinciples:vi.fn(async()=>cohortState.read),putPrincipleInCohort:vi.fn(async()=>undefined),takePrincipleOutOfCohort:vi.fn(async()=>undefined)}));
vi.mock('../src/lib/api/principles',async original=>({...await original<typeof import('../src/lib/api/principles')>(),fetchPrincipleRead:vi.fn(async()=>({principles:principleState.rows,status:{phase:'ready',eligible:false}}))}));
vi.mock('../src/lib/data', async (original) => ({ ...await original<typeof import('../src/lib/data')>(),
  ...dataMockFrom(FACTS), loadInspirations: vi.fn(dataMockFrom(FACTS).loadInspirations), loadInspiration: vi.fn() }));
vi.mock('../src/lib/api', async (original) => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),fetchProfiles:vi.fn(async()=>[]),fetchPrinciples:vi.fn(async()=>principleState.rows),updatePrinciple:vi.fn(),disputePrinciple:vi.fn(async()=>{}),reorderPrinciples:vi.fn(async()=>principleState.rows),updateInspiration:vi.fn(),deleteInspiration:vi.fn(),deletePrinciple:vi.fn(),restoreInspiration:vi.fn(),listDeletedInspirations:vi.fn(async()=>[]) }));
vi.mock('../src/lib/auth-context', async (original) => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
let world: MountedWorld, go: ReturnType<typeof useNavigate>, location: ReturnType<typeof useLocation>;
function RouterTools() { go = useNavigate(); location = useLocation(); return null; }
const detail: InspirationDetail = { id: 'older', text: 'An older inspiration beyond the field window', preview: 'An older inspiration',
  source: 'app', kind: 'note', isPublic: false, capturedMs: 1700000000000, updatedMs: 1700000000000,
  attachments: [], enrichment: [], reflectionCount: 2, reflections: [
    { id: 'answer-1', question: 'Why?', answer: 'My earlier words', skipped: false, createdMs: 1700000000000 },
    { id: 'answer-2', question: 'Next?', answer: 'My later words', skipped: false, createdMs: 1700000001000 },
  ] };
beforeAll(() => { installCanvasStub(); setViewport(1280, 900); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { cohortState.cohorts=[];cohortState.read=null;forgetCohortMembership();vi.mocked(putPrincipleInCohort).mockClear();vi.mocked(takePrincipleOutOfCohort).mockClear();vi.mocked(fetchProfiles).mockReset().mockResolvedValue([]); /* One principle held by default: the walk right exists only once there is one (2026-12-19). */ principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];vi.mocked(updatePrinciple).mockReset();vi.mocked(fetchPrinciples).mockClear();localStorage.clear(); vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }); vi.mocked(loadInspirations).mockClear(); /* by id, as the server answers: a save opened by its address is read by its id (2026-12-28) */
  vi.mocked(loadInspiration).mockReset().mockImplementation(async id => ({ ...detail, id })); });
afterEach(() => { world?.unmount(); vi.useRealTimers(); });
async function settle() {
  for (let turn = 0; turn < 8; turn += 1) { await world.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(100); }); }
}
async function navigate(to: string | number) { await act(async () => { if (typeof to === 'number') go(to); else go(to); }); await settle(); }

it.each([0, 60])('keeps Saves reachable through archive deletion and restore, with no count on home (unloaded: %i)', async (unloaded) => {
  const facts = { inspirations: [...FACTS.inspirations, { id: 'kept', text: 'Another inspiration', daysAgo: 2 }] };
  const saved = dataMockFrom(facts);
  const date = new Date().toISOString();
  const shelfItem = { id: 'loaded', text: 'Current inspiration', kind: 'note', hadPhoto: false, keptAt: date, deletedAt: date, goneAt: date };
  let removed = false;
  const deleteMock = vi.mocked(deleteInspiration).mockImplementation(async () => { removed = true; });
  const restoreMock = vi.mocked(restoreInspiration).mockImplementation(async () => { removed = false; });
  const shelfMock = vi.mocked(listDeletedInspirations).mockImplementation(async () => removed ? [shelfItem] : []);
  const fieldMock = vi.mocked(loadInspirations).mockImplementation(async (profile) => {
    const field = await saved.loadInspirations();
    const active = field.inspirations.filter(row => !removed || row.id !== 'loaded');
    // The archive can reach an older inspiration outside Home's first page.
    const inspirations = !profile && unloaded ? active.filter(row => row.id !== 'loaded') : active;
    return { inspirations, total: active.length + unloaded, short: unloaded > 0 };
  });
  /* No count stands on home any more (2026-12-06): the Saves circle is
     there while anything is kept, and the bar carries no numeral. */
  const count = () => {
    const bar = world.container.querySelector('.waka-home-bar')?.textContent ?? '';
    expect(bar, 'a numeral reached the home bar').not.toMatch(/\d/);
    return world.container.querySelector('.waka-home-bar-saves:not([data-none])') ? 'saves' : 'none';
  };
  try {
    world = await mountWorld(facts, { routerTools: <RouterTools /> });
    await settle();
    expect(count()).toBe('saves');

    await navigate('/?open=saves&note=loaded');
    await openNoteActions(world.container);
    const deleteButton = world.container.querySelector<HTMLButtonElement>('[aria-label="Delete"]')!;
    await act(async () => deleteButton.click());
    /* With the press, not six seconds after it: there is no Undo to wait for (2026-12-28). */
    expect(deleteMock).toHaveBeenCalledTimes(1);
    await navigate('/');
    expect(deleteMock).toHaveBeenCalledWith('loaded', { profile: VIEWER_ID, keepalive: true });
    expect(count()).toBe('saves');

    /* Trash is in Settings now (founder, 2026-11-26: "put trash in profile"). */
    await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!.click()); await settle();
    await act(async () => [...document.querySelectorAll<HTMLButtonElement>('.waka-settings-row')].find(row => row.textContent?.replace('›', '').trim() === 'Trash')!.click()); await settle();
    /* A page of Settings' own frame (founder, 2026-12-28: "the next page,
       it's not consistent"). REPLACES "it rises as the bar's sheet does"
       (2026-11-27), which left Settings for another ground and came back. */
    expect(world.container.querySelector('.waka-account [data-settings-frame] h2')?.textContent).toBe('Trash');
    expect(world.container.querySelector('.waka-days-card'), 'Trash left Settings').toBeNull();
    await act(async () => world.container.querySelector<HTMLButtonElement>('[data-trash-row="loaded"]')!.click());
    await act(async () => world.container.querySelector<HTMLButtonElement>('[data-trash-restore]')!.click()); await settle();
    expect(restoreMock).toHaveBeenCalledWith('loaded', { profile: VIEWER_ID });
    await navigate('/');
    expect(count()).toBe('saves');
  } finally {
    fieldMock.mockImplementation(dataMockFrom(FACTS).loadInspirations);
    shelfMock.mockReset().mockResolvedValue([]);
    deleteMock.mockReset();
    restoreMock.mockReset();
  }
});

it('opens the archive directly from home and returns home without creating a draft', async () => {
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  /* The Saves sheet's "Saves ›" since the Actions menu went (2026-11-08).
     Past chats have no door from home any more: the round Chat is the way
     in, and the chat page carries All chats (see "returns home from chat
     history" below). */
  expect(world.container.querySelector('.waka-home-actions'), 'the Actions menu is still on home').toBeNull();
  for (const [label, destination] of [['Inspirations', 'saves']]) {
    await pressDockRow(world.container, label);await settle();
    expect(new URLSearchParams(location.search).get('open')).toBe(destination);
    expect(new URLSearchParams(location.search).get('compose')).toBeNull();
    expect(location.pathname).toBe('/');
    expect(world.container.querySelector('textarea.jar-composer-text')).toBeNull();
    for (const selector of ['.jar-hq', '.jar-mouth']) {
      expect(world.container.querySelector(selector)?.hasAttribute('inert')).toBe(true);
      expect(world.container.querySelector(selector)?.getAttribute('aria-hidden')).toBe('true');
    }
    /* The list's way out is the labelled Back, never inert under the list. */
    const back=world.container.querySelector<HTMLButtonElement>('.waka-surface-back')!;
    expect(back?.textContent).toBe('Back');
    expect(back.closest('[inert]')).toBeNull();
    await act(async()=>back.click());await settle();
    expect(new URLSearchParams(location.search).get('open')).toBeNull();
    expect(new URLSearchParams(location.search).get('compose')).toBeNull();
    expect(world.container.querySelector('.jar-mouth')?.hasAttribute('inert')).toBe(false);
    expect(location.pathname).toBe('/');
  }
});

/**
 * THE THREE NAVIGATION COMPLAINTS, AS INVARIANTS.
 *
 * Founder, after walking the product: "for your inspirations, after I click
 * on it, I feel like I'm lost how to go back to the previous screen, and I
 * didn't realise clicking on top of mind would leave me there... I go to my
 * agent and then now I have no way to get back to my top of mind without
 * going to my agent's top of mind."
 *
 * Three reports with one cause: reaching your own material UNMOUNTED THE
 * WORLD. The previous shape of this suite asserted the opposite — that each
 * of the three had its own pathname — because at the time that was the fix
 * being shipped. Having a real address was not enough and the founder's three
 * sentences are why: an address replaces the world, and once the world is
 * gone there is nothing to return to, only somewhere else to navigate.
 *
 * So what is checked here is the thing being promised now, and each
 * expectation below is one of the three sentences made mechanical.
 */
it('opens your own material over a world that never leaves, and the world is one press back',async()=>{
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();

  /* ONE — THE PATHNAME DOES NOT MOVE. This is the whole fix in one
     assertion: an overlay is a parameter on the world's own address, so the
     world is never unmounted and the camera never forgets where it was. If
     this ever reads '/inspirations' again, "I'm lost how to go back" is back
     with it. */
  await chooseFromMenu(world.container,'Inspirations');await settle();
  expect(location.pathname).toBe('/');
  expect(new URLSearchParams(location.search).get('open')).toBe('saves');

  /* TWO — YOUR TOP OF MIND IS A CLOSE, NOT A TRIP. It is the world itself,
     so its row puts down whatever is held up rather than navigating. That is
     why pressing it can no longer strand you — "I didn't realise clicking on
     top of mind would leave me there" is now impossible rather than merely
     fixed. */
  await chooseFromMenu(world.container,'Now');await settle();
  expect(location.pathname).toBe('/');
  expect(new URLSearchParams(location.search).get('open')).toBeNull();

  await chooseFromMenu(world.container,'Principles');await settle();
  expect(new URLSearchParams(location.search).get('open')).toBe('principles');

  /* THREE — AND THE VISIBLE WAY OUT STILL WORKS. Escape and the scrim do
     too; the founder got lost on a surface whose every exit was invisible,
     so the seen one is the one under test. */
  await closeOverlay(world.container);await settle();
  expect(new URLSearchParams(location.search).get('open')).toBeNull();

  /* FOUR — CONVERSATIONS ARE THE CORNER'S, in one press. They are a history
     rather than a depth of your own material, which is why they are not in
     the three above. */
  await pressChatCorner(world.container);await settle();
  expect(new URLSearchParams(location.search).get('open')).toBe('conversations');
});

/* Audit f2afcbe2: the first Tab stops landed on a "Details" button inside the
   height-zero band, with nothing on screen to show where focus went. */
it('takes the collapsed band out of focus order while it yields to the creature',async()=>{
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  const yielded=[...world.container.querySelectorAll<HTMLElement>('.jar-hq-inner--yielded')];
  expect(yielded.length).toBeGreaterThan(0);
  for(const band of yielded){expect(band.hasAttribute('inert')).toBe(true);expect(band.getAttribute('aria-hidden')).toBe('true');}
  for(const band of world.container.querySelectorAll<HTMLElement>('.jar-hq-inner:not(.jar-hq-inner--yielded)'))expect(band.hasAttribute('inert')).toBe(false);
});

/* Audit f2afcbe2: from Now, the sky's principle rows (above the frame) were
   the first three Tab stops. */
it('keeps the sky out of reach until you stand in it',async()=>{
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  const own=()=>world.container.querySelector<HTMLElement>('.jar-values-room--live');
  expect(own()?.hasAttribute('inert')).toBe(true);
  world.unmount();
  world=await mountWorld(FACTS,{initialEntries:['/?view=sky'],routerTools:<RouterTools/>});await settle();
  expect(own()?.hasAttribute('inert')).toBe(false);
});

/* THE SKY'S WAY BACK, NOT UNDER THE BAR (design audit, 2026-12-07, Law 2):
   standing in the sky, its "<" back to Principles stands on the bar's line,
   and on a phone the bar's row lay over it. The bar steps away there; the
   "<" is pressed and takes you back to Principles. */
it('steps the bar away in the sky so its way back can be pressed',async()=>{
  world=await mountWorld(FACTS,{initialEntries:['/?view=sky'],routerTools:<RouterTools/>});await settle();
  const bar=world.container.querySelector('.waka-home-bar');
  expect(bar?.classList.contains('waka-home-bar--away'),'the bar stood live beside the way back').toBe(true);
  expect(bar?.hasAttribute('inert')).toBe(true);
  const back=world.container.querySelector<HTMLButtonElement>('.waka-surface-strip .waka-surface-foot .waka-back')!;
  expect(back,'the sky has its way back').not.toBeNull();
  await act(async()=>back.click());await settle();
  expect(new URLSearchParams(location.search).get('open')).toBe('principles');
});

/* AN EMPTIED SKY SAYS HOW IT FILLS (design audit, 2026-12-07): with no
   principle, the sky was a dark screen with only its way back. It says what
   the Principles page says while it waits, and the list is gone. */
it('says how the first principle forms when the sky has none',async()=>{
  principleState.rows=[];
  world=await mountWorld(FACTS,{initialEntries:['/?view=sky'],routerTools:<RouterTools/>});await settle();
  expect(world.container.querySelector('.jar-values-empty')?.textContent).toBe('Your first principle forms from what keeps coming back in your inspirations.');
  expect(world.container.querySelector('.waka-held')).toBeNull();
  world.unmount();
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  world=await mountWorld(FACTS,{initialEntries:['/?view=sky'],routerTools:<RouterTools/>});await settle();
  expect(world.container.querySelector('.jar-values-empty'),'the waiting line stood over a held principle').toBeNull();
});

/* Review: `inSky` waits for half-way up, so a sky already partly on screen was
   unreachable. Reachable the moment ANY of it is in frame. */
it('makes the sky reachable as soon as any of it is in frame, before half-way',async()=>{
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  const own=()=>world.container.querySelector<HTMLElement>('.jar-values-room--live');
  const sim=(window as unknown as {wakaSim?:()=>{toSky():void}|null}).wakaSim!()!;
  await act(async()=>sim.toSky());
  let checked=false;
  for(let frame=0;frame<120&&!checked;frame+=1){
    await world.step(1);
    const {camY}=world.audit() as unknown as {camY:number};
    if(camY < -1 && camY > -300){ await act(async()=>{}); expect(own()?.hasAttribute('inert'),`camY ${camY}`).toBe(false); checked=true; }
  }
  expect(checked,'the camera never passed through a partly-shown sky').toBe(true);
});

it('offers places in the dock, and nothing that is already on the screen',async()=>{
  /* THE FOUR RUNGS ACROSS THE TOP ARE GONE. Founder: "have a bottom navbar."
     Two of those four named rooms a person is already standing in — claims
     are the note the creature holds up, and saves are moving onto the home
     screen under it — and a door to a room you are in is not navigation.

     WHAT THIS CASE PROTECTS is that the dock holds PLACES. `Your claims` must
     never come back to it, because the claim lives on home now and a second
     entrance is the duplication this product has already paid for once.
     "HOME" IS NOT A PLACE IN THIS PRODUCT (founder: "I don't like the word
     'home'"). It is `Now` — which is what that screen is, and what the world
     already calls it everywhere underneath: `atNow`, the present wall, the
     dial's end.

     TWO WORDS SINCE 2026-10-15. Founder: "at the bottom bar just keep
     inspiration and chat and clicking on it leads to new inspiration and new
     chat" — and "principle is sth user can only get by dragging". So Now,
     the plus and Principles all left the bar: the lit row pressed again is
     the way home, each word makes a new one, and Principles is walked to.
     Both words are written, not drawn, and on Now neither is lit — you are
     standing in neither. */
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  /* Since 2026-11-08 (design E1) the bar is where you start: Write · Photo ·
     Say it, and Chat beside it. Nothing in it is a place, so nothing is lit. */
  const rows=homeBarShape(world.container);
  expect(rows).toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
  expect(world.container.querySelector('[aria-current="page"]'),'on Now, the bar names nowhere you are standing').toBeNull();
  expect(world.container.querySelector('.jar-char-principles')).toBeNull();
  expect(rows,'a claim is answered on home; the dock must not offer a second way in').not.toContain('Claims');
});

/* THE CLAIMS ROOM HAS NO DOOR IN THE DOCK, AND THAT IS THE POINT. This case
   pressed a `Your claims` rung and asserted the address. Founder: "the main
   screen should be just the character and then the claim should always show
   there. Because that's like the first thing that the user should answer."
   So a claim is on the home screen, in the note the creature holds up, and a
   dock row leading to a second copy of it is the duplication this product
   already removed once — see `ClaimsOverlay`'s header. The case above now
   asserts the row's ABSENCE instead, which is the thing worth protecting.
   The room itself is still reachable at `?open=claims` and still tested. */

/* ═══ MERGE NOTE, `origin/dev` 8b11c2f5 ════════════════════════════════════
   Five of that commit's six new cases are kept verbatim below. THE SIXTH IS
   DELETED AND REPLACED, and this is the one judgement call in this file.

   It read:

     it('allows moving above and below Home without using the tab bar, with
         Back restoring each place')
       expect(container.querySelector('.jar-values')).not.toBeNull();
       expect(container.querySelector('.jar-saved--personal')).not.toBeNull();
       await click('.jar-values');   -> view=sky
       await click('.jar-saved--personal'); -> view=field

   Both of those controls were deleted on this branch, with reasons recorded
   at their old sites in `Home.tsx`: the Principles pill and the
   "N inspirations" door were self-wall-only chrome, and the dock now carries
   both destinations on every wall. A case that presses them is asserting
   chrome, not behaviour.

   What dev's case was PROTECTING, though, is real and this branch had broken
   it: once you are above or below Home there must be a one-press way back,
   and until 8b11c2f5 the carets were gated `atWall.kind!=="self"` — so on
   your own wall the sky and the ground had no visible exit at all. Those
   states are reachable here: a search result writes `section:'field'`, and
   opening a principle from `PrinciplesOverlay` writes `section:'sky'`. The
   replacement below enters each of them the way the product does and presses
   the caret dev unlocked. Law 2, with the entrance updated. */
it('keeps a one-press way out of the sky and of the ground on your own wall',async()=>{
  world=await mountWorld(FACTS,{initialEntries:['/?view=sky'],routerTools:<RouterTools/>});await settle();
  const caret=(selector:string)=>world.container.querySelector<HTMLButtonElement>(selector);
  expect(caret('.waka-surface-back'),'the sky on your own wall must offer the way down').not.toBeNull();
  await act(async()=>caret('.waka-surface-back')!.click());await settle();
  expect(location.search).toContain('open=principles');
  await act(async()=>document.querySelector<HTMLButtonElement>('.waka-page--timeless > .waka-surface-foot .waka-surface-back')!.click());await settle();
  expect(location.pathname+location.search).toBe('/');
  await navigate(-1);expect(location.search).toContain('view=sky');
  world.unmount();
  world=await mountWorld(FACTS,{initialEntries:['/?view=field'],routerTools:<RouterTools/>});await settle();
  expect(caret('.jar-up:not(.jar-up--down)'),'the ground must offer the way up').not.toBeNull();
  await act(async()=>caret('.jar-up:not(.jar-up--down)')!.click());await settle();
  expect(location.pathname+location.search).toBe('/');
});
/* ═══ FIVE CASES ABOUT STANDING IN SOMEBODY ELSE'S GROUND ════════════════
   Founder, 2026-10-12: "방 없애" — remove rooms. All five are gone with the
   surfaces they drove, and they are named because each pinned a rule nothing
   else in the suite does:

     A GROUP AVATAR TAP OPENED THAT MEMBER'S PUBLIC VIEW, and Back returned
     to the room. It pressed a PAINTED avatar — a pointerdown on the canvas
     at the seat's own coordinates, read out of `audit().company` — which is
     the only test in this file that ever proved the loop's hit areas agree
     with where the figures are drawn.

     THE PAINTED ROOM ANSWERED BEFORE THE ROUTE OBSERVER CAUGHT UP: pressing
     a member wrote the address immediately rather than waiting for the
     debounced observer, so the ground switched on the press and not a frame
     later.

     A MEMBER WITH NOTHING PUBLIC GOT AN EXPLICIT EMPTY VIEW — "Sora. No
     public inspirations" — rather than an empty ground with no explanation,
     which is the same rule the rest of this product follows: an empty place
     you can stand in beats a door that refuses.

     THE MEMBER LIST KEPT SCROLLING AND ARROW SELECTION INSIDE ITSELF: a
     wheel over the band did not travel the world and did not write the
     address, and Arrow keys roved focus through the radios while actually
     switching the ground. That is the roving-focus standard this product
     holds radio groups to, and the band was the only radiogroup in the world
     layer.

     AND THE SAME VIEW OPENED BY NAME, surviving Back and Forward — the
     bookmarkable `?member=` half of `/w/:wall/:label`.

   `audit().ground`, `audit().company` and `MountedWorld.standIn` existed
   only for these. All three are gone: the first two on 2026-10-15, when
   `canvas/simulation.ts`'s group branches came out and the two fields could
   no longer report anything but a constant, and the helper with them. */

/* AN OPENED PRINCIPLE IS THE PAGE EVERY LINE OPENS (founder, 2026-12-28, of the
   card that opened into more cards: "I don't know why but this is also too
   ugly"). Its statement, what it rests on, one ask; every act is behind the ⋯.
   REPLACES the card opened in the list with its row of words. */
const principlePage=()=>world.container.querySelector<HTMLElement>('.waka-over--line[data-first]');
const statementSaid=()=>principlePage()?.querySelector('.waka-line-said')?.textContent??null;
const pageMore=()=>principlePage()?.querySelector<HTMLButtonElement>('.waka-line-more > button')??null;
/** Opens the ⋯ if it is shut, and reads its rows. */
const menuRows=async()=>{if(!principlePage()!.querySelector('[role="menu"]'))await act(async()=>pageMore()!.click());return [...principlePage()!.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')];};
const menuSays=async()=>{const said=(await menuRows()).map(row=>row.textContent);await act(async()=>pageMore()!.click());return said;};
const choose=async(word:string)=>{const row=(await menuRows()).find(one=>one.textContent===word);expect(row,`the menu has no "${word}"`).toBeDefined();await act(async()=>row!.click());await settle();};
const inPage=(word:string)=>[...principlePage()!.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.textContent===word);

it('keeps the selected principle and its route after editing, so Back returns to the prior view',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  vi.mocked(updatePrinciple).mockImplementation(async(_id,text)=>{principleState.rows=[{...principleState.rows[0],statement:text}];return principleState.rows[0];});
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  await choose('Edit');
  const editor=world.container.querySelector<HTMLTextAreaElement>('[aria-label="This principle in your own words"]')!;
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(editor,'Leave unhurried time for thought.');editor.dispatchEvent(new Event('input',{bubbles:true}));});
  expect([statementSaid(),pageMore()],'the sentence stood beside its own field').toEqual([null,null]);
  await act(async()=>inPage('Save')!.click());await settle();
  expect(location.pathname).toBe('/principles/principle-one');
  expect(statementSaid()).toBe('Leave unhurried time for thought.');
  expect(updatePrinciple).toHaveBeenCalledWith('principle-one','Leave unhurried time for thought.', expect.objectContaining({ profile: VIEWER_ID }));
  await navigate(-1);expect(location.pathname+location.search).toBe('/');
});
it('words written for a principle go by themselves when the network ate the press, and stand once saved even where the list cannot be read',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  vi.mocked(updatePrinciple).mockReset().mockRejectedValueOnce(new ApiError({status:0,message:'none'})).mockImplementation(async(_id,text)=>({...principleState.rows[0]!,statement:text,statementRevision:'5'}));
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  await choose('Edit');
  const editor=()=>world!.container.querySelector<HTMLTextAreaElement>('[aria-label="This principle in your own words"]');
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(editor()!,'Leave unhurried time.');editor()!.dispatchEvent(new Event('input',{bubbles:true}));});
  await act(async()=>inPage('Save')!.click());await settle();
  expect(editor()!.value).toBe('Leave unhurried time.');
  /* on the page it was pressed on: that page has no creature to say it */
  expect(principlePage()!.querySelector('[data-principle-said]')?.textContent).toBe('Not sent yet. Leave this page open and it will send itself.' /* REPLACES 'Not sent yet. It will send itself.': it is held by this page alone, so it goes only while the page is open (2026-12-29) */);
  vi.mocked(fetchPrinciples).mockRejectedValueOnce(new ApiError({status:503,message:'busy'}));
  await act(async()=>{window.dispatchEvent(new Event('online'));});await settle();
  expect(updatePrinciple).toHaveBeenCalledTimes(2);expect(editor()).toBeNull();
  expect(statementSaid()).toBe('Leave unhurried time.');expect(document.body.textContent).not.toContain('Not sent yet.');
});
it('the way to somebody stands beside words over a principle that need it, sent or not, and beside no others',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  vi.mocked(updatePrinciple).mockReset().mockRejectedValue(new ApiError({status:500,message:'down'}));
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');await choose('Edit');
  const editor=()=>world!.container.querySelector<HTMLTextAreaElement>('[aria-label="This principle in your own words"]'),ways=()=>principlePage()!.querySelectorAll('[data-help-here] button');
  const saves=async(words:string)=>{await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(editor()!,words);editor()!.dispatchEvent(new Event('input',{bubbles:true}));});await act(async()=>inPage('Save')!.click());await settle();};
  await saves('Leave unhurried time.');expect(ways()).toHaveLength(0);await saves('I want to die');expect(editor()!.value).toBe('I want to die');expect(ways()).toHaveLength(1);
  vi.mocked(updatePrinciple).mockReset().mockImplementation(async(_id,text)=>({...principleState.rows[0]!,statement:text,statementRevision:'5'}));
  await act(async()=>inPage('Save')!.click());await settle();expect(editor()).toBeNull();expect(ways()).toHaveLength(1);
});
it('words left unsaved in a principle are in its field when its page opens again',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  const editor=()=>world!.container.querySelector<HTMLTextAreaElement>('[aria-label="This principle in your own words"]');
  expect(editor()).toBeNull();await choose('Edit');
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(editor()!,'Half a sentence');editor()!.dispatchEvent(new Event('input',{bubbles:true}));});
  await navigate(-1);expect(editor()).toBeNull();
  await navigate('/principles/principle-one');expect(editor()?.value).toBe('Half a sentence');
  await act(async()=>inPage('Cancel')!.click());await navigate(-1);await navigate('/principles/principle-one');expect(editor()).toBeNull();
});
it('a removal the network ate says so where it was pressed, and Cancel drops it for good',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  const gone=vi.fn().mockRejectedValue(new ApiError({status:0,message:'none'}));vi.mocked(deletePrinciple).mockImplementation(gone);
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  await choose('Remove');await act(async()=>inPage('Remove')!.click());await settle();
  expect(gone).toHaveBeenCalledOnce();expect(principlePage()!.querySelector('[data-principle-said]')?.textContent).toBe('Not sent yet. Leave this page open and it will send itself.' /* REPLACES 'Not sent yet. It will send itself.': it is held by this page alone, so it goes only while the page is open (2026-12-29) */);
  await act(async()=>inPage('Cancel')!.click());await act(async()=>{window.dispatchEvent(new Event('online'));});await settle();
  expect(gone).toHaveBeenCalledOnce();expect(principlePage()!.querySelector('[data-principle-said]')).toBeNull();expect(statementSaid()).toBe('Leave room for thought.');
});
/* WHAT THEIR OWN WORDS WIN OVER (goal principles-find-people, phase 4). One
   quiet line on the rewrite form: theirs to fill or leave, never pre-filled
   with anything WAKA wrote, and read back under their sentence once saved. */
it('the rewrite form offers one optional line for what the words win over, sends only what they typed, and shows it back',async()=>{
  const own={id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'minted',rank:0,locked:true,heldSince:'2026-10-03T12:00:00Z',conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]} as ApiPrinciple;
  /* The second was written by WAKA and carries a grounded option: that is never put in the field. */
  principleState.rows=[own,{...own,id:'principle-two',statement:'Small tools over the platform.',rank:1,locked:false,chosenOver:'the platform',chosenOverByOwner:false}];
  vi.mocked(updatePrinciple).mockImplementation(async(id,text,options)=>{principleState.rows=principleState.rows.map(row=>row.id===id?{...row,statement:text,locked:true,
    chosenOver:options?.chosenOver??null,chosenOverByOwner:Boolean(options?.chosenOver)}:row);return principleState.rows[0]!;});
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  const overLine=()=>world.container.querySelector('[data-principle-over-line]')?.textContent??null;
  const field=()=>world.container.querySelector<HTMLInputElement>('input[data-principle-over]')!;
  const type=async(text:string)=>act(async()=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(field(),text);field().dispatchEvent(new Event('input',{bubbles:true}));});
  const save=async()=>{await act(async()=>inPage('Save')!.click());await settle();};
  const edit=()=>choose('Edit');
  expect(overLine(),'a line stood under a sentence with nothing typed').toBeNull();
  await edit();
  expect(world.container.querySelectorAll('input[data-principle-over]'),'the ask stood more than once').toHaveLength(1);
  expect(field().value).toBe('');
  expect(field().placeholder).toBe('What does this win over?');
  expect(field().required).toBe(false);
  expect(field().maxLength).toBe(80);
  /* left empty: the save it always was, and nothing is said about it */
  await save();
  expect(vi.mocked(updatePrinciple).mock.calls.at(-1)![2]).not.toHaveProperty('chosenOver');
  expect(world.container.querySelector('[role="alert"]'),'an empty line was treated as a mistake').toBeNull();
  /* typed: sent as typed, and read back under their sentence */
  await edit();await type('  a full calendar ');await save();
  expect(updatePrinciple).toHaveBeenLastCalledWith('principle-one','Leave room for thought.',expect.objectContaining({profile:VIEWER_ID,chosenOver:'a full calendar'}));
  expect(overLine()).toBe('Over a full calendar');
  /* opened again it holds their own answer; emptied, theirs is taken away */
  await edit();expect(field().value).toBe('a full calendar');
  await type('');await save();
  expect(vi.mocked(updatePrinciple).mock.calls.at(-1)![2]).toMatchObject({chosenOver:null});
  expect(overLine()).toBeNull();
  /* a sentence WAKA wrote: its grounded option is neither shown as theirs nor put in their field */
  await navigate('/principles/principle-two');
  expect(overLine()).toBeNull();
  await edit();expect(field().value,'WAKA filled the line').toBe('');
});
/* ONE QUIET WORD: PUT THIS PRINCIPLE IN MY COHORT (goal principles-find-people,
   phase 5). Offered only when the server has the door; the yes is asked in
   place for that exact sentence; taking it out is one press; nothing about
   anyone else is drawn, and never a count. */
it('an open principle can be put in the cohort after a yes asked in place, and taken out in one press',async()=>{
  const own={id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'minted',rank:0,locked:true,heldSince:'2026-10-03T12:00:00Z',conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]} as ApiPrinciple;
  principleState.rows=[own];
  cohortState.cohorts=[{id:'cohort-1',name:'SNUTI',timezone:'Asia/Seoul',role:'member'}];cohortState.read={mine:[],shared:[{profileId:'someone',name:'Ben 벤',hue:20,statement:'Their sentence.',chosenOver:null}]};
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');await settle();
  const word=(which:string)=>world.container.querySelector<HTMLButtonElement>(`[data-principle-cohort="${which}"]`);
  /* 2026-12-28: it says what is so, Private or Public, as everywhere (`PublicChoice`) */
  expect(word('in')?.textContent).toBe('Private');
  /* the menu and the one ask are unchanged: the word is not one more thing in them */
  expect(await menuSays()).toEqual(['Edit','Not my principle']);
  expect([...principlePage()!.querySelectorAll('.waka-line-asks button')].map(button=>button.textContent)).toEqual(['Talk about this']);
  await act(async()=>word('in')!.click());
  expect(putPrincipleInCohort,'it went in before the yes').not.toHaveBeenCalled();
  expect(world.container.querySelector('[data-principle-cohort-ask]')?.textContent).toBe('Classmates who shared one too will see this sentence, what it wins over, and your name. Nothing else.');
  /* asked where the question stood, and nothing else is asked with it */
  expect([...principlePage()!.querySelectorAll('.waka-line-asks button')].map(button=>button.textContent)).toEqual(['Cancel','Make it public']);
  /* Cancel is a no: nothing is sent */
  await act(async()=>inPage('Cancel')!.click());
  expect(putPrincipleInCohort).not.toHaveBeenCalled();expect(world.container.querySelector('[data-principle-cohort-ask]')).toBeNull();expect(word('in')).not.toBeNull();
  /* the yes: this sentence's revision, in the language it was read in */
  await act(async()=>word('in')!.click());await act(async()=>word('yes')!.click());await settle();
  expect(putPrincipleInCohort).toHaveBeenCalledWith('cohort-1','principle-one','4','en-US');
  expect(word('out')?.textContent).toBe('Public');expect(word('in')).toBeNull();
  /* nothing of anyone else's, and no numeral, is drawn here */
  expect(principlePage()!.textContent).not.toMatch(/Their sentence|Ben|\d/);
  await act(async()=>word('out')!.click());await settle();
  expect(takePrincipleOutOfCohort).toHaveBeenCalledWith('cohort-1','principle-one',VIEWER_ID);
  expect(word('in')).not.toBeNull();
});
/* TAKEN OUT WHILE THE SERVER WAS BUSY, IT WAS FORGOTTEN AS SOON AS ANOTHER PRINCIPLE WAS TOUCHED (2026-12-29). */
it('a principle taken out of the cohort while the server is busy still goes after another is edited and cancelled, and after home is left',async()=>{
  const own={id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'minted',rank:0,locked:true,heldSince:'2026-10-03T12:00:00Z',conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]} as ApiPrinciple;
  principleState.rows=[own,{...own,id:'principle-two',statement:'Ship the small thing.',rank:1}];
  cohortState.cohorts=[{id:'cohort-1',name:'SNUTI',timezone:'Asia/Seoul',role:'member'}];cohortState.read={mine:[{principleId:'principle-one'}],shared:[]};
  const busy=new ApiError({status:503,message:'busy'}),taken=vi.mocked(takePrincipleOutOfCohort);taken.mockReset().mockRejectedValue(busy);
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');await settle();
  const word=(which:string)=>world.container.querySelector<HTMLButtonElement>(`[data-principle-cohort="${which}"]`);
  const says=()=>principlePage()!.querySelector('[data-principle-said]')?.textContent;
  await act(async()=>word('out')!.click());await settle();
  expect([word('out')?.textContent,says()]).toEqual(['Public','Not sent yet. It will send itself.']);
  /* an act on another: its own words, and its own wait */
  vi.mocked(updatePrinciple).mockReset().mockRejectedValue(busy);
  await navigate('/principles/principle-two');await settle();expect(says()).toBeUndefined();
  await choose('Edit');
  const editor=()=>world!.container.querySelector<HTMLTextAreaElement>('[aria-label="This principle in your own words"]');
  await act(async()=>{Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(editor()!,'Ship the smallest thing.');editor()!.dispatchEvent(new Event('input',{bubbles:true}));});
  await act(async()=>inPage('Save')!.click());await settle();await act(async()=>inPage('Cancel')!.click());await settle();
  /* home left, and opened again: it still says it is public */
  world.unmount();world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');await settle();
  expect([word('out')?.textContent,says()]).toEqual(['Public','Not sent yet. It will send itself.']);
  taken.mockReset().mockResolvedValue(undefined);
  await act(async()=>{window.dispatchEvent(new Event('online'));});await settle();
  expect(taken).toHaveBeenCalledWith('cohort-1','principle-one',VIEWER_ID);
  expect([word('in')?.textContent,says()]).toEqual(['Private',undefined]);
});
it('two principles with an act each that the network ate: cancelling one leaves the other to go',async()=>{
  const own={id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:'2026-10-03T12:00:00Z',conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]} as ApiPrinciple;
  principleState.rows=[own,{...own,id:'principle-two',statement:'Ship the small thing.',rank:1}];
  const gone=vi.fn().mockRejectedValue(new ApiError({status:0,message:'none'}));vi.mocked(deletePrinciple).mockImplementation(gone);
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  for(const id of ['principle-one','principle-two']){await navigate(`/principles/${id}`);await settle();await choose('Remove');await act(async()=>inPage('Remove')!.click());await settle();}
  await act(async()=>inPage('Cancel')!.click());gone.mockClear().mockResolvedValue(undefined);
  await act(async()=>{window.dispatchEvent(new Event('online'));});await settle();
  expect(gone.mock.calls.map(call=>call[0])).toEqual(['principle-one']);
});
it('under a principle of mine that is in the cohort, the classmates who chose the same way are named in their hues, with no numeral; nobody draws nothing',async()=>{
  const own={id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'minted',rank:0,locked:true,heldSince:'2026-10-03T12:00:00Z',conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]} as ApiPrinciple;
  const other={...own,id:'principle-two',statement:'Ship the small thing.',rank:1} as ApiPrinciple;
  principleState.rows=[own,other];
  cohortState.cohorts=[{id:'cohort-1',name:'SNUTI',timezone:'Asia/Seoul',role:'member'}];
  cohortState.read={mine:[{principleId:'principle-one',sameWay:[{profileId:'p-ben',name:'Ben 벤',hue:20},{profileId:'p-seoa',name:'서아',hue:200}]},{principleId:'principle-two',sameWay:[]}],shared:[]};
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');await settle();
  const same=()=>world.container.querySelector<HTMLElement>('[data-principle-same-way]');
  expect(same()?.querySelector('span')?.textContent).toBe('Chose the same way');
  const names=[...same()!.querySelectorAll<HTMLElement>('.waka-who-else-name')];
  expect(names.map(name=>name.textContent)).toEqual(['Ben 벤','서아']);
  expect(names.map(name=>name.style.getPropertyValue('--who-hue'))).toEqual(['20','200']);
  expect(same()!.textContent,'a numeral was drawn').not.toMatch(/\d/);
  /* the one with nobody says nothing at all: no "nobody yet" */
  await navigate('/principles/principle-two');await settle();
  expect(same()).toBeNull();
  expect(world.container.querySelector('[data-principle-cohort="out"]')).not.toBeNull();
});
it('with the door not there (either flag off), or in the organizer\'s seat, an open principle offers no cohort word',async()=>{
  const own={id:'principle-one',statement:'Leave room for thought.',statementRevision:'4',type:'maxim',state:'held',origin:'minted',rank:0,locked:true,heldSince:'2026-10-03T12:00:00Z',conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]} as ApiPrinciple;
  for(const [cohorts,read] of [[[{id:'cohort-1',name:'SNUTI',timezone:'Asia/Seoul',role:'member'}],null],[[{id:'cohort-1',name:'SNUTI',timezone:'Asia/Seoul',role:'owner'}],{mine:[],shared:[]}],[[],{mine:[],shared:[]}]] as const){
    principleState.rows=[own];cohortState.cohorts=[...cohorts];cohortState.read=read;forgetCohortMembership();
    world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');await settle();
    expect(statementSaid(),'the principle was not open').toBe('Leave room for thought.');
    expect(await menuSays()).toEqual(['Edit','Not my principle']);
    expect(world.container.querySelector('[data-principle-cohort]')).toBeNull();
    world.unmount();
  }
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});
});
it('shows principle management only after choosing the words to read',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/?open=principles');await settle();
  expect(pageMore()).toBeNull();
  const words=()=>world.container.querySelector<HTMLButtonElement>('.waka-held-open')!;
  expect(words().hasAttribute('aria-expanded'),'a row that leaves says it unfolds').toBe(false);
  await act(async()=>words().click());await settle();
  expect(location.pathname).toBe('/principles/principle-one');
  expect(statementSaid()).toBe('Leave room for thought.');expect(await menuSays()).toContain('Edit');
  /* the list waits under it, unseen */
  expect(world.container.querySelector('.waka-page--timeless')!.hasAttribute('data-under')).toBe(true);
  /* its one way back is the list it was pressed in, and from there home */
  await act(async()=>principlePage()!.querySelector<HTMLButtonElement>('.waka-back')!.click());await settle();
  expect(location.pathname+location.search).toBe('/?open=principles');
  expect(principlePage()).toBeNull();
  await act(async()=>words().click());await settle();
  await navigate(-1);expect(location.pathname+location.search).toBe('/?open=principles');
  await navigate(-1);expect(location.pathname+location.search).toBe('/');
  expect(principlePage()).toBeNull();
});
/* ONE PRESS IN, ONE PRESS BACK TO WHERE IT WAS PRESSED (2026-12-28), from an
   opened principle. */
it('a save opened from a principle closes back to that principle, open',async()=>{
  const kept='11111111-1111-4111-8111-111111111111';
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',type:'maxim',state:'held',origin:'minted',rank:0,locked:false,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[{id:'signal-one',statement:'Make space to think.',examples:[{text:'I left an unhurried morning for thinking.',createdAt:'2026-10-03T12:00:00Z',inspirationId:kept}]}]}];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/?open=principles');await settle();
  await act(async()=>world.container.querySelector<HTMLButtonElement>('.waka-held-open')!.click());await settle();
  await act(async()=>world.container.querySelector<HTMLButtonElement>('.waka-over--line [data-ground-save]')!.click());await settle();
  expect(location.search).toBe(`?open=saves&note=${kept}`);
  await act(async()=>world.container.ownerDocument.querySelector<HTMLButtonElement>('.waka-compose-back')!.click());await settle();
  expect(location.pathname,'the save closed somewhere it was not pressed').toBe('/principles/principle-one');
  expect(statementSaid()).toBe('Leave room for thought.');
});
/* ONE OPEN, AND ONLY IT SPEAKS (design audit, 2026-12-25): the opened page
   printed the layer's name, when the next review runs, and every principle's
   state at once. */
it('an open principle says its own state and nothing about the others or the next review',async()=>{
  const row=(id:string,statement:string,rank:number):ApiPrinciple=>({id,statement,type:'maxim',state:'aspirational',origin:'declared',rank,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]});
  principleState.rows=[row('principle-one','Leave room for thought.',0),row('principle-two','Finish what you start.',1)];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-two');
  expect(statementSaid()).toBe('Finish what you start.');
  expect(world.container.querySelectorAll('[data-state-of]')).toHaveLength(1);
  expect(principlePage()!.querySelector('[data-state-of]')).not.toBeNull();
  expect(principlePage()!.textContent).not.toContain('Leave room for thought.');
  expect(world.container.querySelector('.jar-values-eyebrow')).toBeNull();
});
/* ONE ASK UNDER AN OPEN PRINCIPLE (founder, 2026-12-26, of this card: "very
   very ugly"; 2026-12-28: "too ugly"). Every act is a word in the one menu the
   product has, and "Not my principle" is there with the rest. REPLACES the row
   of words, and that one standing behind Edit. */
it('an open principle asks one thing, and every act is behind its ⋯',async()=>{
  const minted={id:'principle-one',statement:'Leave room for thought.',statementRevision:'3',type:'maxim',state:'held',origin:'minted',rank:0,locked:false,heldSince:'2026-10-03T12:00:00Z',conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]} as ApiPrinciple;
  /* A sentence still asked of the person is the creature's question, never a row in this list. */
  principleState.rows=[minted,{...minted,id:'principle-asked',statement:'Asked, not held.',rank:1,heldSince:null,proposed:true}];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  expect([...world.container.querySelectorAll<HTMLElement>('.waka-held-one')].map(li=>li.dataset.principleId)).toEqual(['principle-one']);
  /* the ask, "<" and "⋯": three controls, no row of words */
  expect([...principlePage()!.querySelectorAll('button')].map(button=>button.textContent||button.getAttribute('aria-label'))).toEqual(['Talk about this','Back','More']);
  expect(await menuSays()).toEqual(['Edit','Not my principle']);
  await choose('Edit');
  expect([...principlePage()!.querySelectorAll('.jar-principle-actions > button')].map(button=>button.textContent)).toEqual(['Save','Cancel']);
  /* one layer at a time: the way back leaves the field, then the page */
  await act(async()=>principlePage()!.querySelector<HTMLButtonElement>('.waka-back')!.click());await settle();
  expect(statementSaid()).toBe('Leave room for thought.');
  await choose('Not my principle');
  expect(disputePrinciple).toHaveBeenCalledWith('principle-one','3',VIEWER_ID);
});
/* ITS NEXT QUESTION, WRITTEN AHEAD (2026-12-28), as a line's page has. The
   question is the row itself, as on every other page (2026-12-30; it had stood over a second line of words). */
it('an open principle shows their next question as its one row, and one already talked about goes on',async()=>{
  for(const locale of ['en-US','ko-KR'] as const)expect(t(locale,'worldAskHear')).not.toMatch(/[?？]$/);
  const held={...principleState.rows[0]!,asks:['Should thought have room?','Who gets the empty hour?'],statement:'Thought should have room.'} as ApiPrinciple;
  principleState.rows=[held];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  const page=()=>principlePage()!,row=()=>page().querySelector<HTMLButtonElement>('.waka-line-ask')!;
  for(const at of ['/principles/principle-one','/?open=line&line=principle-one']){
    await navigate(at);
    expect(row().textContent,'the principle again in other words').toBe('Who gets the empty hour?');
    expect(page().querySelectorAll('.waka-line-asks button')).toHaveLength(1);
  }
  await act(async()=>row().click());await settle();
  expect(location.pathname+location.search,'no chat opened').toContain('new');
  principleState.rows=[{...held,chatId:'33333333-3333-4333-8333-333333333333'}];
  world.unmount();world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  expect(row().textContent).toBe('Keep talking');
  await act(async()=>row().click());await settle();expect(location.pathname+location.search).toContain('33333333-3333-4333-8333-333333333333');
});
it('takes back a sentence they wrote only after it is asked in place, and Cancel is a no',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',type:'maxim',state:'held',origin:'declared',rank:0,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]}];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  const said=await menuSays();expect(said).toHaveLength(2);expect(said).not.toContain('Not my principle');
  await choose(said[1]!);
  const asks=()=>[...principlePage()!.querySelectorAll<HTMLButtonElement>('.waka-line-asks button')];
  expect(asks()).toHaveLength(2);expect(asks()[0]!.textContent).toBe('Cancel');
  await act(async()=>asks()[0]!.click());await settle();
  expect(asks().map(button=>button.textContent)).toEqual(['Talk about this']);expect(statementSaid()).toBe('Leave room for thought.');
});

/* 2026-12-30: "What it came from isn't confirmed yet" stood above the inspirations it came from. */
it('says that what a principle came from is not confirmed only when there is none of it to show',async()=>{
  const row=(id:string,shown:boolean):ApiPrinciple=>({id,statement:`Principle ${id}.`,type:'maxim',state:'held',origin:'minted',rank:0,locked:false,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',supportChanged:true,
    citedSignals:shown?[{id:`s-${id}`,statement:'x',examples:[{text:'What it rests on',createdAt:'2026-10-02T12:00:00Z',inspirationId:'save-a'}]}]:[]});
  principleState.rows=[row('one',true),row('two',false)];
  for(const [id,said] of [['one',false],['two',true]] as const){
    world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate(`/principles/${id}`);
    expect(principlePage()!.textContent!.includes('What it rests on')).toBe(!said);
    expect(principlePage()!.textContent!.includes('isn’t confirmed yet'),id).toBe(said);
    world.unmount();
  }
});

/* IN CONFLICT, WITH WHICH (2026-12-29): it said that principles conflict and never with which one. */
it('a principle in conflict names the other one, which opens on its own inspirations and comes back',async()=>{
  const row=(id:string,statement:string,rank:number,more:Partial<ApiPrinciple>={}):ApiPrinciple=>({id,statement,type:'maxim',state:'contested',origin:'minted',rank,locked:false,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',
    citedSignals:[{id:`s-${id}`,statement:'x',examples:[{text:`What ${id} rests on`,createdAt:'2026-10-02T12:00:00Z',inspirationId:`save-${id}`}]}],...more});
  /* The server may keep it on one of the two alone. */
  principleState.rows=[row('one','Finish it before sharing it.',0,{conflictsWithId:'two'}),row('two','Share it while it is rough.',1),row('three','Walk home.',2,{state:'held'})];
  for(const at of ['/principles/one','/?open=line&line=one']){
    world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate(at);
    const others=()=>[...principlePage()!.querySelectorAll<HTMLButtonElement>('[data-principle-against]')];
    expect(others().map(button=>button.textContent)).toEqual(['Share it while it is rough.']);
    await act(async()=>others()[0]!.click());await settle();
    expect(statementSaid()).toBe('Share it while it is rough.');expect(principlePage()!.textContent).toContain('What two rests on');
    expect(others().map(button=>button.textContent),'the other does not name this one').toEqual(['Finish it before sharing it.']);
    await act(async()=>principlePage()!.querySelector<HTMLButtonElement>('.waka-back')!.click());await settle();
    expect(statementSaid(),'"<" left the principle it was opened from').toBe('Finish it before sharing it.');
    world.unmount();
  }
  /* The other one is gone: nothing is claimed to conflict. Home never says a contested one as if it were settled. */
  principleState.rows=[row('one','Finish it before sharing it.',0,{conflictsWithId:'two'})];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  expect(world.container.querySelectorAll('.jar-char-line-go').length,'home says a principle in conflict as settled').toBeLessThan(2);
  await navigate('/principles/one');
  expect(principlePage()!.querySelector('.jar-principle-verdict')).toBeNull();
});

/* NOTHING TO RANK AGAINST (design audit, 2026-12-06, Law 4): one principle
   stood with both arrows greyed, controls that could never do anything.
   They come with the second, and the second's arrow moves it up. */
it('offers to rank a principle only when there is another to rank it against',async()=>{
  const row=(id:string,statement:string,rank:number):ApiPrinciple=>({id,statement,type:'maxim',state:'held',origin:'declared',rank,locked:true,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[]});
  principleState.rows=[row('principle-one','Leave room for thought.',0)];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  expect(await menuSays()).not.toEqual(expect.arrayContaining([expect.stringMatching(/^Matters/)]));
  world.unmount();
  principleState.rows=[row('principle-one','Leave room for thought.',0),row('principle-two','Finish what you start.',1)];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-two');
  expect((await menuSays()).filter(word=>/^Matters/.test(word!)),'the last has no way down, so none is offered').toEqual(['Matters more']);
  await choose('Matters more');
  expect(reorderPrinciples).toHaveBeenCalledWith(['principle-two','principle-one'],expect.anything());
});
it('hides a principle’s expanded evidence when Back closes that principle',async()=>{
  principleState.rows=[{id:'principle-one',statement:'Leave room for thought.',type:'maxim',state:'held',origin:'minted',rank:0,locked:false,heldSince:null,conflictsWithId:null,createdAt:'2026-10-03T12:00:00Z',citedSignals:[{id:'signal-one',statement:'Make space to think.',examples:[{text:'I left an unhurried morning for thinking.',createdAt:'2026-10-03T12:00:00Z'}]}]}];
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();await navigate('/principles/principle-one');
  expect(await menuSays()).not.toContain('Share');
  /* What it rests on is there without a second press, so no "Why?" is offered. */
  expect(principlePage()!.textContent).not.toContain('Why?');
  expect(principlePage()!.querySelector('.waka-line-from')?.textContent).toContain('I left an unhurried morning for thinking.');
  await navigate(-1);expect(location.pathname+location.search).toBe('/');
  expect(world.container.textContent).not.toContain('Talk about this');
  expect(world.container.querySelector('.waka-over--line, .waka-line-from')).toBeNull();
});

it('starts a review beside the personal reading and restores home through Back',async()=>{
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  /* The view is named ONCE, by the switcher at the top of the screen. It was
     printed again in the reading's own heading sixty pixels below it, which
     is the duplication the switcher replaced — so the name is asserted where
     it now lives. */
  /* Since 2026-10-15 Now has no row, so at home nothing on the bar is lit —
     a lit row would claim you were on a new note or a chat. */
  expect(homeBarShape(world.container)).toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
  /* Review is not offered any more. It was an activity card beside the
     character, then a menu row, and it is now merged away: Claims is the one
     place that asks a person to rule on their own material, and two surfaces
     for "go back through what you kept" was the duplication the menu was cut
     to remove. The route still works for anything already holding a link —
     what went is the offer. */
  expect(world.container.querySelector('.jar-reading-actions')?.textContent).not.toContain('Review your inspirations');
  await navigate('/review/new');await settle();expect(location.pathname).toBe('/review/new');
  /* `origin/dev` 8b11c2f5 renamed this button's label from "Review your
     inspirations" to "Revisit your inspirations" and asserted it inside
     `.jar-home-activities`. Both the component and the label are gone — the
     fold took `HomeActivities`, `useReviewEntry` and the whole review
     surface — so there is nothing left to relabel, and dev's wording change
     to `worldReviewTitle` landed on a key this branch had already deleted.
     The route is still reached below, which is the part that still exists. */
  await navigate(-1);expect(location.pathname).toBe('/');
});
/* `requires a visible audience confirmation before publishing and leaves
   cancel private` IS GONE WITH THE TOGGLE (founder, 2026-10-12). It was the
   strictest case in this file and it is worth saying what it held, because
   the standard outlives the control: a destructive or disclosing press had to
   show a VISIBLE confirmation — not a `title` attribute, which it asserted
   was absent on both words, and not a note that was already on screen — and
   cancelling had to leave the state exactly as it was, proven by
   `updateInspiration` not having been called at all rather than by the word
   on screen. It then pressed through and asserted the PATCH went out exactly
   once with `{visibility:'public'}`.

   THE AUDIENCE IT CONFIRMED WAS ROOMS: the sentence it matched was "People in
   your rooms can read it and its attachments". With rooms gone that promise
   is false, which is why the founder removed the control rather than
   reworded it. `updateInspiration` is still imported by this file for the
   editor's own save. */

it('keeps what you typed in the box across a re-render, without opening anything',async()=>{
  /* KEEPING IS INLINE NOW (founder ruling: "it shouldn't open up a modal, it
     should just let the user do it right there"). So there is no `compose=1`
     to record and no dialog to find — the thing worth proving is that the
     words stay in the box, which is the whole promise of typing in place. */
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  const capture=keepBox(world.container);
  await act(async()=>{
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value')!.set!.call(capture,'An unfinished spark');
    capture.dispatchEvent(new Event('input',{bubbles:true}));
  });
  expect(world.container.querySelector('[role="dialog"][aria-label="Save an inspiration"]')).toBeNull();
  expect(location.search).not.toContain('compose=1');
  await world.rerender();await settle();
  expect(keepBox(world.container).value).toBe('An unfinished spark');
});

it('does not let the returning-visitor greeting replace an explicitly linked reflection', async()=>{
  localStorage.setItem('waka.seen','1');
  world=await mountWorld(FACTS,{initialEntries:['/inspirations/older?reflection=answer-1'],routerTools:<RouterTools/>});
  await settle(); await act(async()=>{await vi.advanceTimersByTimeAsync(5000);}); await settle();
  expect(location.search).toContain('inspiration=older');
  expect(world.container.textContent).toContain('My earlier words');
});
it('records explicit reflection opening immediately, before the world observer debounce', async()=>{
  world=await mountWorld(FACTS,{initialEntries:['/inspirations/older'],routerTools:<RouterTools/>}); await settle();
  const open=[...world.container.querySelectorAll<HTMLButtonElement>('button')].find(button=>button.textContent==='Read your inspiration')!;
  expect(open).toBeDefined(); await act(async()=>open.click());
  expect(location.search).toContain('reflection=open');
});
it('a returning visitor is greeted by the creature, and no card opens by itself', async()=>{
  /* Founder, 2026-10-16: "once in a while the inspiration card keeps coming
     up in the main page but dont have that." The greeting used to open the
     newest memory's card for 2.6s; now it only speaks. */
  localStorage.setItem('waka.seen','1');
  vi.mocked(loadInspiration).mockResolvedValue({...detail,id:'loaded'});
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>}); await settle();
  await act(async()=>{await vi.advanceTimersByTimeAsync(1500);}); await settle();
  expect(world.container.querySelector('[aria-label="An inspiration"]'), 'the greeting opened a card').toBeNull();
  await act(async()=>{await vi.advanceTimersByTimeAsync(4000);}); await settle();
  expect(world.container.querySelector('[aria-label="An inspiration"]'), 'a card opened by itself').toBeNull();
  expect(location.search).not.toContain('inspiration=');
});

it('restores an older card, its earlier reflection and date across Back/Forward without booting again', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  const date = 1780000000000;
  await navigate(`/?view=field&at=${date}&inspiration=older&reflection=answer-1`);
  expect(world.container.textContent).toContain(detail.text);
  expect(world.container.querySelector('.jar-reading-heading')?.textContent).toContain('Earlier version');
  /* `[data-reflection-id]`, WHERE THIS READ `.jar-reflection-turns` + `.open`
     (2026-10-10). `ReflectionFlow` kept earlier answers inside a collapsed
     `<details>` and opened it when the address named one; the flow is folded
     and the save's panel now renders its answers plainly, so there is no
     `<details>` left to be open. The invariant is the one that mattered and
     is now asserted directly: a cold or restored `?reflection=<id>` link puts
     THAT answer on screen, identified by its own id rather than by a
     disclosure's state. */
  expect(world.container.querySelector('[data-reflection-id="answer-1"]')?.textContent).toContain('My earlier words');
  expect(loadInspiration).toHaveBeenCalledWith('older', VIEWER_ID, expect.any(AbortSignal));
  /* A HOP TO ANOTHER WALL STOOD HERE and it was doing two jobs. The first is
     gone with rooms (founder, 2026-10-12: "방 없애"): it navigated to
     `/w/group-id/old-name?view=sky`, whose point was that the URL carries a
     STALE SLUG and the world resolves the ID rather than trusting the words
     in the address — `resolveViewWall` matches `/w/:wall/:label` against your
     own walls, so there is no wall left in this fixture for it to resolve to.
     (An agent's wall still produces and accepts that address; proving the
     stale-slug rule again needs an agent roster here.)

     THE SECOND JOB IS WHAT THIS CASE IS ABOUT and it is kept: a hop AWAY and
     a Back restore the date, the card and its earlier answer, and the field
     is never re-fetched — `loadInspirations` once for the whole walk. The hop
     is up to the sky on your own wall now, which is a different view of the
     same wall rather than a different wall; what it has to be is a second
     history entry that is not the card. */
  await navigate('/?view=sky');
  expect(location.search).toContain('view=sky');
  await navigate(-1);
  expect(location.search).toContain(`at=${date}`); expect(world.container.textContent).toContain('My earlier words');
  expect(world.audit().wallKind).toBe('self');
  await navigate(1); expect(location.search).toContain('view=sky');
  expect(loadInspirations).toHaveBeenCalledOnce();
});
it('cold opens an older inspiration link without needing its orb in the initial field', async () => {
  world = await mountWorld(FACTS, { initialEntries: ['/inspirations/older?reflection=answer-1'], routerTools: <RouterTools /> });
  await settle(); expect(world.container.textContent).toContain(detail.text);
  expect(world.container.querySelector('[data-reflection-id="answer-1"]')?.textContent).toContain('My earlier words');
  expect(world.audit().present).toBe(1); expect(location.search).toContain('reflection=answer-1');
});
it('restores reflection on the same inspiration across Back/Forward, without changing the card identity', async () => {
  world = await mountWorld(FACTS, { initialEntries: ['/inspirations/older'], routerTools: <RouterTools /> }); await settle();
  await navigate('/inspirations/older?reflection=answer-1');
  expect(world.container.textContent).toContain('My earlier words');
  await navigate(-1); expect(world.container.querySelector('.jar-reflection-flow')).toBeNull();
  await navigate(1); expect(world.container.querySelector('[data-reflection-id="answer-1"]')?.textContent).toContain('My earlier words');
  expect(location.search).toContain('reflection=answer-1');
});
/* `records actual world travel as a new history entry instead of replacing
   the previous ground` IS GONE WITH THE SECOND WALL IT NEEDED. It descended
   to the ground, travelled to the room, and asserted that Back came home to
   the GROUND rather than to the top — travel must PUSH a history entry, not
   replace the one the descent wrote. The rule is live and the only thing
   missing is a wall to travel to: re-stage it with an agent's wall when this
   file grows an agent roster (founder, 2026-10-12: "방 없애"). */
it('discards a late detail when the person navigates elsewhere', async () => {
  let resolve!: (value: InspirationDetail) => void;
  vi.mocked(loadInspiration).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> }); await settle();
  /* ELSEWHERE USED TO BE A ROOM — `/w/group-id/renamed-room` — and is the
     ground on your own wall now (founder, 2026-10-12: "방 없애"). The
     property is unchanged and is the one that matters: a detail that lands
     AFTER the person has moved on is dropped rather than painted over
     wherever they now are. */
  await navigate('/inspirations/older'); await navigate('/?view=field');
  await act(async () => resolve(detail)); await settle();
  expect(location.search).toContain('view=field');
  expect(world.container.textContent).not.toContain(detail.text);
});

/* The notice's Escape is the notice's only while it is the topmost layer:
   with the settings/info card (or the notepad, review, an overlay) up, that
   Escape is theirs, and the notice stays. */


/**
 * THE CREATURE CHANGES FORM WHERE IT STANDS.
 *
 * Founder: "I kind of want to give the feeling of like rather than my agent
 * like moving rooms it kind of like switching itself up to its agent form."
 * And, in three separate messages: "the agent the character shouldn't move
 * left It should move right."
 *
 * Those read as two requests and are one. The second was taken literally for
 * a long time — move the agent to the other side of the axis — and the axis
 * is the wrong place: agents sit at negative columns and rooms at positive,
 * so swapping them moves rooms for a reason that has nothing to do with
 * rooms. Measured on a quiet tree it costs twenty-four room-suite failures,
 * and the first attempt at it was abandoned on a failure count nobody had
 * attributed.
 *
 * The direction only matters because there is a glide to have a direction.
 * So the form switch arrives WITHOUT a crossing, and nothing slides either
 * way. This asserts the absence of travel, because that is the whole fix and
 * it is invisible in a screenshot — a glide that still happens would look
 * identical one frame before and one frame after.
 */


/**
 * AND ON THE SURFACE THAT HAS NO OWNER, NEITHER FACE IS LIT.
 *
 * Founder: "When user clicks on chat, don't select any of me nor my agent
 * because here it doesn't matter — what's selected. For inspirations it
 * does, for now it does, but for chats it doesn't, so don't select
 * anything."
 *
 * WHY THIS IS A GATE AND NOT A ONE-LINE FIX LEFT UNWATCHED. The lit face
 * means "this is whose material you are reading" — light is the one channel
 * this product reports with — and chats are not anybody's in that sense:
 * `Home` hands the list and the panel `storageScope.profileId`, the signed-
 * in person's own, on every wall. The switcher was therefore claiming a
 * scope it could not change. The regression that brings it back is not a
 * revert of the fix; it is somebody folding `lit` back into `here`, which
 * looks like a tidy-up and reads correctly on three of the four views.
 *
 * BOTH HALVES, BECAUSE EITHER ALONE PASSES FOR THE WRONG REASON. Hiding the
 * switcher would satisfy "nothing is lit" and is explicitly not what was
 * asked — it is still the way to change form — so its presence is asserted
 * beside the darkness. And the archive is checked in the same test: a fix
 * that darkened the switcher everywhere would pass a test that only looked
 * at chats, and would have deleted a distinction the founder said still
 * matters ("For inspirations it does, for now it does").
 */
it('identifies the owner on the chats page and the archive', async () => {
  vi.mocked(fetchProfiles).mockResolvedValue([
    { id: 'ouroboros-maintainer', type: 'agent', name: 'Ouroboros maintainer', createdAt: '2026-08-01T00:00:00Z' },
    { id: 'course-marketing', type: 'agent', name: 'Course marketing', createdAt: '2026-08-01T00:00:00Z' },
  ] as never);

  const faces = () =>
    [...world!.container.querySelectorAll<HTMLButtonElement>('.jar-char-face')]
      .map(button => ({
        name: button.textContent?.trim(),
        lit: button.getAttribute('aria-pressed') === 'true'
          || button.classList.contains('jar-char-face--standing'),
      }));

  world = await mountWorld(FACTS, { initialEntries: ['/?open=conversations'], routerTools: <RouterTools /> });
  await settle();
  /* THE PAGE NAMES ITSELF IN ITS HEADER (nav system): the corners, and the
     switcher with them, are home's only, so whose list this is is said by
     the title: your own "Past chats", an agent's "{name}'s chats". */
  expect(faces(), 'the switcher stands over a page').toHaveLength(0);
  expect(world.container.querySelector('.chat-list-title')?.textContent).toBe('Past chats');

  await act(async () => world!.unmount());
  world = await mountWorld(FACTS, { initialEntries: ['/?open=saves'], routerTools: <RouterTools /> });
  await settle();
  expect(faces(), 'the switcher stands over a page').toHaveLength(0);
  /* The days card has no title row: it is named for a screen reader. */
  expect(world.container.querySelector('.waka-days-card')?.getAttribute('aria-label')).toMatch(/^Inspirations/);
});

/**
 * THE CONVERSATION'S X ACTUALLY CLOSES IT.
 *
 * Founder: "x button doesnt work to close modal."
 *
 * It did not. The conversation reuses the overlay shell but not its address —
 * the other three surfaces set `open`, a conversation sets `conversationId` —
 * and its close was wired to `closeOpen`, which begins `if(!before?.open)
 * return`. The press ran and returned. Rendered, labelled, enabled, silent.
 *
 * So this presses the X and asserts the ADDRESS, not the markup. A test that
 * checked the button was on screen would have passed throughout.
 *
 * IT OPENS THE CONVERSATION THROUGH THE DOCK. Since 2026-10-15 that is the
 * bar's own "New chat" row, which makes a NEW chat (founder: "clicking on it
 * leads to new inspiration and new chat"). Pressing the door that exists is
 * the honest setup — a test that reaches a surface by a control nobody else
 * can reach it by proves the surface works and not that anyone can get to it.
 */
async function openANewChat(root: HTMLElement) {
  /* The round Chat beside the home bar opens a new chat (design E1). */
  const chat = root.querySelector<HTMLButtonElement>('.waka-home-bar-chat');
  expect(chat, 'home offers no way to start a chat').toBeTruthy();
  await act(async () => chat!.click()); await settle();
}

it('closes a conversation by Back to now in its bar, with no corner X', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openANewChat(world.container);
  expect(location.pathname.startsWith('/chat/'), 'the conversation never opened').toBe(true);
  /* NO CORNER (founder, 2026-11-30: "I don't like how the close of the chat
     is on the top left when most actions are usually in the center or
     towards the bottom. Fix that."). */
  expect(world.container.querySelector('.waka-surface-back'), 'the corner X came back on the chat').toBeNull();
  const back = world.container.querySelector<HTMLButtonElement>('.chat-composer .chat-bar .chat-back-now');
  expect(back?.textContent, 'the chat has no Back to now in its bar').toBe('Back');
  await act(async () => back!.click()); await settle();
  expect(location.pathname, 'Back to now left the conversation up').not.toContain('/chat/');
  expect(new URLSearchParams(location.search).get('open'), 'Back to now on a chat did not go home').toBeNull();
});


/**
 * AND IT STEPS BACK TO THE LIST, which is the other half of the way out.
 *
 * Founder: "chat and inspirations should have same look and feel and
 * workflow and experience." An open inspiration had a chevron reading "All
 * inspirations" AND a ✕ AND a "Close"; an open chat had only the ✕, and the
 * ✕ leaves for the world rather than for the chats it came from. So the one
 * surface in the product with no step back was the one the founder has
 * reported being lost in most.
 *
 * Pressed, not counted — `six-laws.md` Law 8: the previous one-press return
 * in this product rendered, read correctly, was enabled, and did nothing.
 */
it('steps from a new chat to the list of them by Past chats, under the creature', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openANewChat(world.container);
  expect(location.pathname.startsWith('/chat/'), 'the conversation never opened').toBe(true);
  /* Founder, 2026-11-08: "put Past Chats in top right corner instead"; under
     the creature since 2026-11-30, when the corners left the chat. */
  const past = world.container.querySelector<HTMLButtonElement>('.chat-main > .chat-past');
  /* 2026-12-26: one quiet mark in the chat's corner (replaces the word
     under the creature, 2026-11-30). */
  expect(past?.getAttribute('aria-label'), 'a chat offers no Past chats').toBe('Past chats');
  await act(async () => past!.click()); await settle();
  expect(location.pathname, 'it stayed in the conversation').not.toContain('/chat/');
  expect(new URLSearchParams(location.search).get('open'), 'Past chats did not land on the chats').toBe('conversations');
});


/**
 * THE DOCK STANDS ON AN OPEN CHAT, as it does on every other destination.
 *
 * It was hidden there and shown on all three peers — including an open
 * inspiration, which is the same depth of the same gesture — so reading one
 * conversation was the single state in the product with no bottom bar.
 */
it('gives a conversation the notepad\'s own note bar, and no dock under it', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openANewChat(world.container);
  /* Founder, 2026-11-08: "make this bottom for chatting feel EXACTLY like
     [the notepad's note bar]. use the same code". */
  expect(world.container.querySelector('.chat-composer [data-note-bar="1"]'), 'the chat has no note bar').toBeTruthy();
  /* The words inside the one input pill (2026-11-30). */
  expect(world.container.querySelector('.chat-composer .chat-bar > .chat-pill textarea'), 'the chat does not write in its pill').toBeTruthy();
  expect(world.container.querySelector('nav.waka-dock'), 'a dock stands under the chat\'s note bar').toBeNull();
});


/**
 * ═══ A COMMENT IS NOT COPY ═════════════════════════════════════════════
 *
 * Found on 2026-10-11, on every screen in the product at once: two block
 * comments sitting in JSX CHILD position rather than inside braces, so React
 * rendered them as text. Four hundred words of engineering prose — "the
 * Principles pill and Find", "git holds this until they do" — printed over
 * the world, in the product, to whoever opened it.
 *
 * They had been there since the commit that wrote them. Nobody saw it
 * because the destinations painted an opaque ground over the world and the
 * leak sat underneath; the moment a page became transparent so it could
 * stand on the world's own floor, four hundred words came up through it.
 * That is the worst shape a bug can have — harmless-looking for weeks, then
 * surfaced by an unrelated change, everywhere at once.
 *
 * WHY THIS IS A RUNTIME CHECK AND NOT A GREP. The first attempt read the
 * source for a comment opening a line in child position, and flagged twelve
 * ordinary code comments that happened to follow a line ending in a brace —
 * a gate nobody could keep green. The renderer knows the answer exactly: a
 * comment that reached the DOM is a text node with the marker in it. No
 * heuristic, no exemptions.
 *
 * It covers what this suite mounts, which is the world — both leaks were
 * there, and it is the file where a stray comment is most likely, being by
 * far the largest tree in the product.
 */
it('renders no engineering comment as text on screen', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  const leaked: string[] = [];
  const walk = (node: Node) => {
    if (node.nodeType === 3) {
      const text = node.nodeValue ?? '';
      if (text.includes('/*') || text.includes('*/')) {
        const host = node.parentElement;
        leaked.push(`${host?.className || host?.tagName}: ${text.trim().slice(0, 70)}`);
      }
      return;
    }
    node.childNodes.forEach(walk);
  };
  walk(world.container);
  expect(
    leaked,
    'a block comment is in JSX child position, so React is printing it on ' +
      'screen. Wrap it in braces — `{/* … */}`. Two of these printed four ' +
      'hundred words over every surface in the product and went unnoticed ' +
      'for weeks because an opaque page happened to be covering them.\n',
  ).toEqual([]);
});

/**
 * ═══ THE TWO-WORD BAR, PRESSED (2026-10-15) ═════════════════════════════
 *
 * Founder: "at the bottom bar just keep inspiration and chat and clicking on
 * it leads to new inspiration and new chat, and user can go to inspiration
 * list and chat list ONLY from that new page" — and "principle is sth user
 * can only get by dragging". Each route that ruling made is pressed here and
 * the ADDRESS is asserted — Law 8: pressed, not counted.
 */
const open = () => new URLSearchParams(location.search).get('open');
const lit = () => world.container.querySelector<HTMLButtonElement>('.waka-dock .waka-dock-item[aria-current="page"]');
const row = (name: string) => [...world.container.querySelectorAll<HTMLButtonElement>('.waka-dock .waka-dock-item, .waka-surface-back, .waka-home-bar button, .chat-list-new')]
  .find(node => node.textContent?.trim() === name || node.getAttribute('aria-label') === name)!;
const key = async (target: EventTarget, name: string) => {
  await act(async () => { target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true })); });
  await settle();
};
const pull = async (node: HTMLElement, dx: number) => {
  const fire = (type: string, x: number) => node.dispatchEvent(new window.PointerEvent(type,
    { bubbles: true, cancelable: true, pointerId: 7, clientX: x, clientY: 300, button: 0, buttons: 1 }));
  await act(async () => { fire('pointerdown', 400); fire('pointermove', 400 + dx / 2); fire('pointerup', 400 + dx); });
  await settle();
};

it('walks to Principles on → from Now, and home again on ←', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await key(document.body, 'ArrowRight');
  expect(open(), '→ on Now did not walk to Principles').toBe('principles');
  expect(lit(), 'Principles is walked to, so no bar row may light there').toBeNull();
  await key(document.body, 'ArrowLeft');
  expect(open(), '← on Principles did not walk home').toBeNull();
});

it('walks to Principles when the creature is pulled right, and home when the page is pulled left', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  const creature = world.container.querySelector<HTMLButtonElement>('.jar-char-press');
  expect(creature, 'the creature is not on Now').toBeTruthy();
  await pull(creature!, 30);
  expect(open(), 'a pull shorter than the threshold walked anyway').toBeNull();
  await pull(creature!, 90);
  expect(open(), 'pulling the creature right did not walk to Principles').toBe('principles');
  const page = world.container.querySelector<HTMLElement>('.waka-over[data-jar-surface]');
  expect(page, 'Principles is not on screen as a page').toBeTruthy();
  await pull(page!, -90);
  expect(open(), 'pulling the Principles page left did not walk home').toBeNull();
});

it('leaves Principles by Escape, and by its labelled Back in one visible press', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await key(document.body, 'ArrowRight'); expect(open()).toBe('principles');
  await key(world.container.querySelector('.waka-over[data-jar-surface]')!, 'Escape');
  expect(open(), 'Escape no longer closes Principles').toBeNull();

  /* Its visible way out is the one "<" on the bar line, where every page
     has it (the second whole-flow walk, 2026-12-26: "Placement should also
     optimize for simplicity and beauty and consistent across entire
     experience"). REPLACES the star at its left edge (2026-11-26, "remove <
     and bring back the star"): the star is home's alone now, the door here. */
  await key(document.body, 'ArrowRight'); expect(open()).toBe('principles');
  expect(document.querySelector('.waka-principles-spark--home'), 'the star came back as a second way home').toBeNull();
  const back = document.querySelector<HTMLButtonElement>('.waka-page--timeless > .waka-surface-foot > .waka-bar-line > .waka-surface-back');
  expect(back?.textContent, 'Principles has no visible way home').toBe('Home');
  await act(async () => back!.click()); await settle();
  expect(open(), 'Back on Principles left Principles in place').toBeNull();
  expect(homeBarShape(world.container)).toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
});

it('does not walk to Principles on → while a field has the key', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  /* Now holds no field of its own (capture is a door), so the test brings
     one: the guard reads the key's target, whoever rendered it. */
  const box = document.createElement('input');
  box.type = 'text';
  world.container.append(box);
  box.focus();
  await key(box, 'ArrowRight');
  expect(open(), '→ inside a field walked to Principles').toBeNull();
  box.remove();
  /* The same key off the field still walks, so the case above is the guard
     and not a dead listener. */
  await key(document.body, 'ArrowRight');
  expect(open(), '→ on Now stopped walking at all').toBe('principles');
  await key(document.body, 'ArrowLeft');
  /* And a chord is not the walk either — ⌥→ is a word jump everywhere. */
  await act(async () => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', altKey: true, bubbles: true, cancelable: true })); });
  await settle();
  expect(open(), '⌥→ walked to Principles').toBeNull();
});

/* CLOSE IS THE MAKING PAGE'S WAY HOME (2026-10-15): "have Close button and
   then clicking close brings the user back to the main screen." Not the lit
   row any more — a new note lights nothing; the lit row is a LIST's. */
/* A chat's Close is its bar's last row; the notepad's is the labelled Close
   in the corner, since its bar became the note bar (design E3). */
const close = () => world.container.querySelector<HTMLButtonElement>('.waka-dock button.waka-dock-item--close')
  ?? [...world.container.querySelectorAll<HTMLButtonElement>('.waka-surface-back')].find(node => node.getAttribute('aria-label') === 'Close')
  ?? world.container.querySelector<HTMLButtonElement>('.jar-inspiration-composer .waka-compose-back');
/* "<" ON A NOTE WITH SOMETHING IN IT ASKS (founder, 2026-11-09): Keep as
   draft or Discard, in the creature's bubble. */
const askAct = (label: string) => [...world.container.querySelectorAll<HTMLButtonElement>('.waka-note-ask .waka-note-ask-act')].find(node => node.textContent?.trim() === label) ?? null;
/* LATER KEEPS THE DRAFT AND GOES, ASKING NOTHING (2026-11-30, the J boards). */
const leaveKeepingDraft = async () => {
  await act(async () => close()!.click()); await settle();
};
const typeInNote = async (words: string) => {
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();
};

it('makes a new note from Inspiration, and its Close goes home with the draft kept', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openWritingPage(world.container); await settle();
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text');
  expect(field, 'Inspiration did not open a new note').toBeTruthy();
  expect(new URLSearchParams(location.search).get('compose')).toBe('1');
  expect(lit(), 'a new note lights a bar row, as if it were the archive').toBeNull();
  expect(close()?.textContent, 'a new note offers no Back').toBe('Back');
  /* ONE BAR ON ONE LINE (founder, 2026-11-30): home's entry bar steps back
     under the page (its contents fade where they are) and cannot be reached. */
  const homeBar = world.container.querySelector('.waka-home-bar');
  expect(homeBar?.classList.contains('waka-home-bar--away'), 'home\'s bar did not step back under the page').toBe(true);
  expect(homeBar?.hasAttribute('inert'), 'home\'s bar can still be reached under the page').toBe(true);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'half a thought');
    field!.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await settle();

  await act(async () => close()!.click()); await settle();
  expect(world.container.querySelector('.waka-note-ask'), 'Later asked before leaving').toBeNull();
  expect(new URLSearchParams(location.search).get('compose'), 'Later did not leave the note').toBeNull();
  expect(open(), 'Close on a note went somewhere other than home').toBeNull();
  expect(world.container.querySelector('textarea.jar-composer-text'), 'the note is still up').toBeNull();
  expect(close(), 'home still offers a Close').toBeNull();
  /* THE DRAFT WAITS IN THE NOTEPAD, NOT IN THE BAR (founder, 2026-12-27):
     home's bar is the bar it always is, with no field and no Save in it. */
  expect(homeBarShape(world.container), 'home is not back to the home bar').toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
  expect(world.container.querySelector('.waka-home-bar textarea'), 'the bar became a field').toBeNull();

  await openWritingPage(world.container); await settle();
  expect(world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')?.value,
    'going home threw the draft away').toBe('half a thought');
});

it('leaves an empty note on "<" without asking', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openWritingPage(world.container); await settle();
  expect(world.container.querySelector('.jar-note-actions-trigger, .jar-inspiration-composer .waka-surface-head button[aria-label="More"]'), 'the ⋯ is back in the notepad header').toBeNull();
  await act(async () => close()!.click()); await settle();
  expect(world.container.querySelector('.waka-note-ask'), 'an empty note asked before leaving').toBeNull();
  expect(new URLSearchParams(location.search).get('compose'), '"<" did not leave an empty note').toBeNull();
});

/* LATER AND ESCAPE ARE ONE ACT (2026-11-30, the J boards): both keep the
   words and go home, asking nothing. The question that offers Discard now
   answers only a phone's system back (`useNativeBack` in the composer), and
   is held in `inspiration-composer.test.tsx`. */
it('keeps the words on Later and on Escape, asking nothing', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openWritingPage(world.container); await settle();
  await typeInNote('a line worth keeping');
  await leaveKeepingDraft();
  expect(world.container.querySelector('.waka-note-ask'), 'Later asked').toBeNull();
  expect(new URLSearchParams(location.search).get('compose')).toBeNull();
  await openWritingPage(world.container); await settle();
  const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
  expect(field.value, 'Later lost the words').toBe('a line worth keeping');
  await act(async () => field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))); await settle();
  expect(world.container.querySelector('.waka-note-ask'), 'Escape asked').toBeNull();
  expect(new URLSearchParams(location.search).get('compose'), 'Escape did not leave like Later').toBeNull();
  await openWritingPage(world.container); await settle();
  expect(world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')?.value, 'Escape lost the words').toBe('a line worth keeping');
});

it('keeps archive navigation outside the composer, and reaches chat history from a chat', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  /* ON NOW THE BAR IS THE TWO WORDS AND NOTHING ELSE — no list door, no
     Close, no rule. */
  expect(homeBarShape(world.container), 'Now\'s bar is not the home bar').toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);

  await openWritingPage(world.container); await settle();
  /* NOTHING IN THE CORNER (2026-10-15): the archive's door is the first
     word of the note's own bar, not a word beside its date. */
  expect(world.container.querySelector('.jar-note-see-all, .jar-note-lead'), 'the archive door is back in the note\'s corner').toBeNull();
  expect(pressesAboveTheWords(world.container), 'something pressable stands over a new note\'s words').toEqual([]);
  expect(row('Back'), 'archive navigation competes with saving').toBeUndefined();
  await act(async () => close()!.click()); await settle();
  await pressDockRow(world.container, 'Inspirations'); await settle();
  expect(open(), 'Search did not open the archive').toBe('saves');
  /* ON A LIST THE WAY OUT IS THE LABELLED BACK (design E1), and it goes home. */
  /* Pulled up from the handle it is a sheet over home, with no home bar on
     it (founder, 2026-11-26: "hide buttons"). */
  expect(world.container.querySelector('.waka-home-bar'), 'the home bar stood on the sheet').toBeNull();
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-days-card .waka-surface-back')!.click()); await settle();
  expect(open(), '"Back" on the archive did not go home').toBeNull();

  await openANewChat(world.container);
  expect(location.pathname, 'Chat did not open a NEW chat').toBe('/chat/new');
  expect(world.container.querySelector('header.jar-chat-top, .jar-chat-see-all'), 'the All chats header is back above the chat').toBeNull();
  const pastChats = world.container.querySelector<HTMLButtonElement>('.chat-main > .chat-past');
  expect(pastChats, 'a new chat offers no way to the chats').toBeTruthy();
  await act(async () => pastChats!.click()); await settle();
  expect(open(), 'Past chats did not open the chats list').toBe('conversations');
  expect(world.container.querySelector('.waka-home-bar'), 'the home bar stands over the chats list').toBeNull();
  await closeOverlay(world.container); await settle();
  expect(open(), 'Close on the chats list did not go home').toBeNull();
  expect(location.pathname, 'Close on the chats list left a chat up').not.toContain('/chat/');
});

/**
 * ═══ ON A LIST, THE BAR IS ↩ │ CLOSE (2026-10-15) ═════════════════════
 *
 * Founder: "from all inspirations, the bottom bar should just be a return
 * icon | close." The same for All chats — one ruling for the class. ↩ steps
 * back where the list was opened from (the new note or chat), or from a
 * saved note open in the archive back to the list; Close goes home. The
 * Inspiration and Chat words are not in the bar on a list, and nothing is
 * lit there any more.
 */
/* The days card's way out is "Back" at its foot (founder,
   2026-11-30: no X in a corner); a saved note's is its "<". */
const returnRow = () => world.container.querySelector<HTMLButtonElement>('.waka-surface-back');
const nameOf = (button: HTMLButtonElement | null) => button?.getAttribute('aria-label') ?? button?.textContent?.trim();

it('opens the archive from the handle with nothing lit, and leaves it by "Back"', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  for (const [list, entry] of [['saves', 'Inspirations']] as const) {
    await pressDockRow(world.container, entry); await settle();
    expect(open()).toBe(list);
    expect(world.container.querySelector('.waka-home-bar'), 'the home bar stood on the sheet').toBeNull();
    expect(world.container.querySelector('.waka-days-card'), 'Inspirations from the handle is not the days card').not.toBeNull();
    expect(lit()).toBeNull();
    expect(nameOf(returnRow())).toBe('Back');
    await act(async () => returnRow()!.click()); await settle();
    expect(open()).toBeNull();
    expect(homeBarShape(world.container)).toEqual(['Inspirations', 'New inspiration', 'Save a screenshot', 'Save your voice', 'Chat']);
  }
});

it('returns home from chat history without stepping back into a chat', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openANewChat(world.container);
  await act(async () => world.container.querySelector<HTMLButtonElement>('.chat-main > .chat-past')!.click()); await settle();
  expect(open()).toBe('conversations');
  await closeOverlay(world.container); await settle();
  expect(location.pathname + location.search).toBe('/');
});

it('leaves a directly linked archive through Home', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await navigate('/?open=saves');
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-days-card .waka-surface-back')!.click()); await settle();
  expect(location.pathname + location.search).toBe('/');
});

it('steps back from a saved note open in the archive to the archive\'s list on ↩, the note\'s tools beside it', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await chooseFromMenu(world.container, 'Inspirations'); await settle();
  expect(open()).toBe('saves');
  const saved = world.container.querySelector<HTMLButtonElement>('.waka-list-row');
  expect(saved, 'the archive shows no saved row to open').toBeTruthy();
  await act(async () => saved!.click()); await settle();
  expect(world.container.querySelector('.waka-over--note'), 'the saved note did not open as a note page').toBeTruthy();

  /* THE NOTE'S TOOLS, AND NO CLOSE (2026-11-08): the bar holds what the
     note makes with. Its way back to the list is "Back", in that bar, as on
     the save page (founder, 2026-11-30); no "<" stands in a corner. */
  const shape = barShape(world.container);
  expect(shape, 'a Close came back to the saved note\'s bar').not.toContain('Close');
  expect(world.container.querySelector('.waka-over--note .waka-surface-back'), 'a "<" came back to a saved note\'s corner').toBeNull();
  const back = world.container.querySelector<HTMLButtonElement>('.waka-note-row > .waka-compose-back');
  expect(back?.textContent, 'the saved note\'s bar has no Back').toBe('Back');
  expect(world.container.querySelector('.waka-over--note .waka-note-bar--saved'), 'the note\'s tools are not in its note bar').toBeTruthy();
  expect(shape, 'Inspiration is in the bar on a saved note').not.toContain('New inspiration');
  expect(shape, 'Chat is in the bar on a saved note').not.toContain('New chat');

  await act(async () => back!.click()); await settle();
  expect(world.container.querySelector('.waka-over--note'), '↩ left the saved note up').toBeNull();
  expect(open(), '↩ from a saved note left the archive').toBe('saves');
  expect(world.container.querySelector('.waka-list-row'), '↩ did not come back to the archive\'s list').toBeTruthy();
  expect(nameOf(returnRow()), 'the archive\'s list has no way home').toBe('Back');
});

it('gives the saved note in the archive no All inspirations, since it is already there', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await chooseFromMenu(world.container, 'Inspirations'); await settle();
  expect(open()).toBe('saves');
  const saved = world.container.querySelector<HTMLButtonElement>('.waka-list-row');
  expect(saved, 'the archive shows no saved row to open').toBeTruthy();
  await act(async () => saved!.click()); await settle();
  expect(world.container.querySelector('.waka-over--note'), 'the saved note did not open as a note page').toBeTruthy();
  expect(pressesInTopRow(world.container), 'something pressable stands beside a saved note\'s date').toEqual([]);
  expect(world.container.querySelector('.jar-note-see-all'), 'a saved note grew a door to the archive it is in').toBeNull();
});

// Save and leaving must read as different actions while composing.
it('gives a new note a labeled Save and separate Close, without archive navigation', async () => {
  /* THE MIC IS OFFERED ONLY WHERE THE BROWSER CAN LISTEN, so the probe is
     given a yes here — the same stand-in `one-dock-two-notes` uses — or the
     row would honestly be one tool short and the order unproven. */
  class StubRecognition { start(): void {} stop(): void {} abort(): void {} }
  (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition = StubRecognition;
  try {
    world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
    await openWritingPage(world.container); await settle();
    /* THE NOTE BAR (design E3): the words across the full width, and under
       them the mic, Add photo and Add file on the left and Save on the right.
       The way out is the labelled Close in the corner, apart from Save. */
    const bar = world.container.querySelector('.waka-note-bar')!;
    expect(bar, 'the notepad has no note bar').toBeTruthy();
    /* NO BOX (founder, 2026-11-09): the words are on the page, the bar is a
       pill of tools under them. */
    expect(bar.querySelector('textarea'), 'the words went back into the bar').toBeNull();
    expect(world.container.querySelector('.jar-composer-body .waka-compose-page textarea.jar-composer-text'), 'the words are not on the page').toBeTruthy();
    const presses = [...bar.querySelectorAll<HTMLButtonElement>('.waka-note-bar-row button')].map(node => node.getAttribute('aria-label') ?? node.textContent?.trim());
    /* Both widths' presses are in the row; the stylesheet shows a desk's
       (Photos, Voice, File, Save) or a phone's (Photos,
       Camera, Voice, More with Paste, Link, File and Quote, Paste while the paper is empty (2026-12-30), Save). */
    /* Back is on the bar's row, left of the pill (2026-12-06), not in it. */
    expect(presses).toEqual(['Add photo', 'Take a picture', 'Your voice', 'More', 'Paste', 'Add file', 'Save']);
    expect(row('Back')).toBeUndefined();
    expect(close()?.textContent, 'the notepad has no Back apart from Save').toBe('Back');
    expect(world.container.querySelector('nav.waka-dock'), 'a dock stands under the note bar').toBeNull();
    const save = world.container.querySelector<HTMLButtonElement>('.waka-dock-save')!;
    expect(save.getAttribute('aria-label')).toBe('Save');
    /* THE PEBBLE (2026-11-30, the J boards): "Save" in words, never the disk. */
    expect(save.textContent, 'Save is not the word Save').toBe('Save');
    expect(save.querySelector('svg'), 'Save wears a glyph again').toBeNull();
    expect(save.disabled).toBe(true);
    const field = world.container.querySelector<HTMLTextAreaElement>('textarea.jar-composer-text')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, 'A deliberate save');
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await settle();
    expect(save.disabled).toBe(false);
    expect(bar.querySelector('button.waka-dock-tool [data-home-action-icon="record"]'), 'the mic is not drawn as one').toBeTruthy();
    /* A phone's More is the one menu (Link, File, Quote); no ＋ came back. */
    expect([...bar.querySelectorAll('button[aria-haspopup="menu"]')].map(node => node.textContent), 'a ＋ menu is back on the note bar').toEqual(['More']);
  } finally {
    delete (window as unknown as { SpeechRecognition?: unknown }).SpeechRecognition;
  }
});

// Moving the background while a page is open can leave another page entry
// underneath. Close must leave the page in one press, regardless of history.
it('closes the archive to home even when the previous history entry is also the archive', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools/> }); await settle();
  await pressDockRow(world.container, 'Inspirations'); await settle();
  await act(async () => go('/?view=sky&open=saves', { state: location.state })); await settle();
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-days-card .waka-surface-back')!.click()); await settle();
  expect(location.pathname + location.search).toBe('/');
  expect(world.container.querySelector('.waka-over')).toBeNull();
});

/* A saved note's "<" steps back to its list first (2026-11-08), so it is
   held below; every other page leaves for home in one press. */
it.each(['/?compose=1', '/?open=saves', '/?open=conversations', '/chat/new'])(
  'closes a directly opened %s in one press', async path => {
    world = await mountWorld(FACTS, { initialEntries: [path], routerTools: <RouterTools/> }); await settle();
    /* A chat and the chats list leave by "Back to now" in their bar (2026-11-30). */
    const exit = close() ?? world.container.querySelector<HTMLButtonElement>('.waka-surface-back, .chat-back-now')!;
    expect(exit).toBeTruthy();
    await act(async () => exit.click()); await settle();
    expect(location.pathname + location.search).toBe('/');
    expect(close()).toBeNull();
    expect(world.container.querySelector('.jar-inspiration-composer, .waka-over')).toBeNull();
  },
);

it('keeps background inspiration processing out of the Saves sheet', async () => {
  world=await mountWorld(FACTS,{routerTools:<RouterTools/>});await settle();
  const sheet=await openSavesSheet(world.container);await settle();
  expect(sheet.textContent).not.toContain('Saved inspiration progress');
  expect(document.querySelector('[role="dialog"][aria-label="Saved inspiration progress"]')).toBeNull();
  expect(world.container.querySelector('.jar-source-status')).toBeNull();
});


it('leaves the archive\'s top right empty: the bar\'s Save is the one way to save', async () => {
  world = await mountWorld(FACTS, { initialEntries: ['/?open=saves'], routerTools: <RouterTools/> }); await settle();
  expect(world.container.querySelector('.chat-list-new')).toBeNull();
  expect(world.container.textContent).not.toContain('New inspiration');
});

it('shows only owned profiles when a signed-in account has no agents', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools/> }); await settle();
  expect([...world.container.querySelectorAll('.jar-char-face')].map(node => node.textContent?.trim())).toEqual([]);
  expect(world.container.textContent).not.toMatch(/Ouroboros maintainer|Course marketing/);
});

/* NO COUNT ON A NEW NOTE (founder, round 5): the notepad's header is "<",
   where it saves, and "...". The count of saves and its door are gone. */
it('keeps the count of saves off a new note (founder: "i also dont like seeing 0 inspirations while im saving sth new")', async () => {
  world = await mountWorld(FACTS, {routerTools: <RouterTools/>}); await settle();
  await openWritingPage(world.container); await settle();
  expect(world.container.querySelector('.jar-inspiration-composer'), 'the notepad did not open').toBeTruthy();
  expect(world.container.querySelector('button.waka-note-to-list'), 'the count door came back').toBeNull();
  expect(world.container.textContent, 'a count of saves is printed on the new note').not.toMatch(/\d+ inspirations?/);
});

it('steps a saved note back to its list by the Back in its bar, then the list home by "Back"', async () => {
  world = await mountWorld(FACTS, { initialEntries: ['/?open=saves&note=loaded'], routerTools: <RouterTools/> }); await settle();
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-note-row > .waka-compose-back')!.click()); await settle();
  expect(open()).toBe('saves');
  await act(async () => world.container.querySelector<HTMLButtonElement>('.waka-days-card .waka-surface-back')!.click()); await settle();
  expect(location.pathname + location.search).toBe('/');
});


/* A STAR AT THE CREATURE'S RIGHT (founder, 2026-11-12; beside the creature
   since 2026-11-30; Principles wore one at its left until 2026-12-26): home says Principles lie
   to the right with one small light, level with the creature; a press goes
   there. It stands on home, always, even before a first principle (founder,
   2026-11-19: "yes always shown"). Its place is pinned in
   `principles-ground.test.tsx`. */
it("shows a star at the creature's right on home that walks to Principles", async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools/> }); await settle();
  const spark = world.container.querySelector<HTMLButtonElement>('.waka-principles-spark');
  expect(spark, 'home has no spark toward Principles').not.toBeNull();
  expect(spark!.getAttribute('aria-label')).toBe('Principles');
  /* "remove text under the star" (founder, 2026-12-31): the word is its name, and a pointer's (`marks-say-their-word`). */
  expect(spark!.textContent, 'a word stands under the star again').toBe('');
  await act(async () => spark!.click()); await settle();
  expect(open(), 'the spark did not open Principles').toBe('principles');
  expect(Object.keys(localStorage).some(key => /-once:/u.test(key)), 'presses are counted again').toBe(false);
  expect(world.container.querySelector('.waka-principles-spark:not(.waka-principles-spark--home)'), 'the spark stayed off home').toBeNull();
});

/* "disable the star and going to the right to see principles when theres
   nothing" (founder, 2026-12-19): no door to an empty room. */
it("offers no star and no walk right while there is no principle", async () => {
  principleState.rows = [];
  world = await mountWorld(FACTS, { routerTools: <RouterTools/> }); await settle();
  expect(world.container.querySelector('.waka-principles-spark'), 'a star toward no principles').toBeNull();
  await act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })); }); await settle();
  expect(open(), '→ walked to an empty Principles').not.toBe('principles');
});

/* The desk's walk (2026-12-29): Tab from Settings went to home's controls
   behind it, and closing it left focus nowhere. */
it('takes focus into Settings, keeps Tab in it, and gives the cog its focus back', async () => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: /pointer: fine/.test(query), media: query, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined }));
  try {
    world = await mountWorld(FACTS, { routerTools: <RouterTools/> }); await settle();
    const cog = () => world!.container.querySelector<HTMLButtonElement>('button.waka-corner--settings')!;
    cog().focus();
    await act(async () => cog().click()); await settle();
    const page = world.container.querySelector<HTMLElement>('.waka-account')!;
    expect(page.contains(document.activeElement), 'focus stayed on home, behind the page').toBe(true);
    const last = [...page.querySelectorAll<HTMLElement>('button, select')].at(-1)!;
    last.focus();
    const tab = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });
    await act(async () => { last.dispatchEvent(tab); });
    expect(tab.defaultPrevented && page.contains(document.activeElement) && document.activeElement !== last, 'Tab left the page').toBe(true);
    await act(async () => { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); }); await settle();
    expect(world.container.querySelector('.waka-account')).toBeNull();
    expect(document.activeElement).toBe(cog());
  } finally { vi.unstubAllGlobals(); }
});

it('opens the ordinary archive search directly from the home slash shortcut', async () => {
  world = await mountWorld(FACTS, { routerTools: <RouterTools /> });
  await settle();
  await act(async () => window.dispatchEvent(new KeyboardEvent('keydown', { key: '/', bubbles: true, cancelable: true })));
  await settle();
  expect(location.search).toBe('?open=saves');
  expect(world.container.querySelector('.jar-inspiration-search')).toBeNull();
  const search = world.container.querySelector<HTMLInputElement>('.waka-days-card input[type="search"]');
  expect(search).not.toBeNull();
  expect(document.activeElement).toBe(search);
  // The shortcut is consumed: returning with the normal dock does not reopen
  // the empty search, nor does it put a second search above the archive.
  await navigate('/');
  await openSavesSheet(world.container); await settle();
  expect(world.container.querySelector('.waka-days-card input[type="search"]')).toBeNull();
  expect(world.container.querySelector('.waka-days-find-open')).not.toBeNull();
});
