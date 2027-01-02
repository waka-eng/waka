// @vitest-environment jsdom
/**
 * BRING THEM IN ON DAY ONE (founder, 2026-11-27, "Day 1 import", flow A).
 *
 * A new person is asked once, in the creature's bubble, for what they
 * already saved in other apps: Photos, Files, Not now. Not now is remembered
 * per profile. Each picked item becomes its own save through the usual
 * upload and save, and as it lands it is born on the field. An item that
 * fails is tried once more, quietly, then left out, and the bubble says a few
 * did not come in and where the door is. Never a count on screen.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): through `helpers/render-home`,
 * `lib/data` (an empty archive, no reading), `lib/api` (the boot verbs, and
 * the three upload steps: `presignAttachment`, `uploadToPresignedUrl`,
 * `createInspiration`; `fetchHunch` answers nothing; `listClaims` asks no
 * question unless a test gives it one), `lib/auth-context` (a
 * signed-in owner), `lib/inspiration-photo` (the sniffer passes a file
 * through, so the test needs no real image bytes) and the canvas
 * (`helpers/canvas-stub`). The page, the bubble and the queue are the
 * shipped ones. For the real draft case, fake-indexeddb supplies `indexedDB`
 * and Node supplies a cloneable `Blob`; the ordinary draft store still runs.
 * `helpers/under-waka` replaces nothing: it finds what can be pressed under WAKA.
 */
import { actName, underWaka } from './helpers/under-waka';
import { lineMark } from '../src/lib/line-mark';
import { openingDay } from '../src/lib/opening-day';
import { act } from 'react';
import { IDBFactory } from 'fake-indexeddb';
import { Blob } from 'node:buffer';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { createFeedback, createInspiration, fetchHunch, listClaims, presignAttachment, uploadToPresignedUrl } from '../src/lib/api';
import { newInspirationDraft, writeInspirationDraft, loadInspirationDraft } from '../src/lib/inspiration-draft-store';

const FACTS = vi.hoisted(() => ({ inspirations: [] as Array<{ id: string; text: string; daysAgo: number }> }));
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS) }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS),
  fetchHunch: vi.fn(async () => null),
  listClaims: vi.fn(async () => ({ claims: [], more: false })),
  createFeedback: vi.fn(async () => ({})),
  fetchInspirationSaveRequest: vi.fn(async () => { const { ApiError } = await import('../src/lib/api/http'); throw new ApiError({ status: 404, code: 'save_not_found', message: 'Not saved yet' }); }),
  fetchSaveReaction: vi.fn(async () => ({ phase: 'none' })),
  fetchUnsaidReaction: vi.fn(async () => null), markReactionSaid: vi.fn(async () => undefined),
  presignAttachment: vi.fn(async (input: { filename: string }) => ({ profileId: 'profile-viewer', uploadUrl: `https://bucket.test/${input.filename}`,
    key: `uploads/${input.filename}`, expiresAt: new Date(Date.now() + 60_000).toISOString(), headers: { 'Content-Type': 'image/png', 'Content-Length': '8' } })),
  uploadToPresignedUrl: vi.fn(async () => undefined),
  createInspiration: vi.fn(async (input: { text: string; kind: string; attachments: Array<{ key: string }> }) => ({
    id: `saved-${input.attachments[0]!.key}`, profileId: 'profile-viewer', text: input.text, kind: input.kind, source: 'app', visibility: 'private',
    attachments: [], reflections: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() })),
}));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' },
    profile: { id: VIEWER_ID, name: 'You', type: 'human' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});
vi.mock('../src/lib/inspiration-photo', async original => {
  const actual = await original<typeof import('../src/lib/inspiration-photo')>();
  return { ...actual, inspectInspirationPhoto: async (file: File) => file };
});

let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => {
  localStorage.clear();
  vi.mocked(createInspiration).mockClear(); vi.mocked(presignAttachment).mockClear(); vi.mocked(uploadToPresignedUrl).mockClear();
  vi.mocked(uploadToPresignedUrl).mockImplementation(async () => undefined);
  vi.mocked(fetchHunch).mockReset().mockImplementation(async () => null);
  vi.mocked(listClaims).mockReset().mockImplementation(async () => ({ claims: [], more: false }));
  FACTS.inspirations = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});
afterEach(() => { world?.unmount(); world = undefined; vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
async function settle(ms = 100) { for (let turn = 0; turn < 8; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); } }
/* NOT BEFORE THE FIRST SAVE (2026-12-27, "onboarding도 더 공감되고 이쁘고 좋게
   만들 수 있으면 고쳐봐"). This REPLACES "a new person is asked on landing":
   with nothing saved the creature asks for the first save in one sentence,
   and its photo suggestion opens the same capture picker as the bar
   (`empty-home-asks.test.tsx`). The bring-in ask is the same ask, once, from
   the first save on; so the tests of the ask itself start with one save. */
const ASK = 'Got screenshots, or things you wrote in other apps?';
const ONE = { id: 'river', text: 'Walked home the long way to hear the river.', daysAgo: 1 };
const notice = () => world!.container.querySelector('.waka-home-bar-notice')?.textContent ?? '';
const bubble = () => world!.container.querySelector('.jar-char-bubble')?.textContent ?? '';
const act_ = (label: string) => underWaka(world!.container).find(b => actName(b) === label);
const photo = (name: string) => new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], name, { type: 'image/png' });
const draftStore = () => { vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('Blob', Blob); };
async function keepPickedPicture() {
  await settle(400);
  const save = world!.container.querySelector<HTMLButtonElement>('.waka-compose-save');
  expect(save, 'the picker did not open the ordinary notepad').not.toBeNull();
  expect(save!.disabled, 'the chosen image was not retained').toBe(false);
  await act(async () => save!.click());
  await settle(400);
}
async function pick(door: 'photos' | 'files', files: File[]) {
  const input = world!.container.querySelector<HTMLInputElement>(`input[data-import-door="${door}"]`)!;
  expect(input.multiple, 'the picker takes one at a time').toBe(true);
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
}

it('asks a new person once, and Not now is remembered for this profile', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain(ASK);
  expect(act_('Photos') && act_('Words') && act_('Not now'), 'the ask has no Photos, Words and Not now').toBeTruthy();
  expect(world.container.querySelector('.jar-char-bubble')?.getAttribute('data-invites'), 'a tap on the creature would light the notepad').toBeNull();
  /* One line, and what kind of thing it is (founder, 2026-12-30: "still label this as like what type of thing it is"). */
  expect(world.container.querySelector('.jar-char-bubble .jar-char-bubble-of')?.textContent).toBe('WAKA asks');
  expect(world.container.querySelector('.waka-home-bar-glyph--lit'), 'ordinary capture is not the bulk import picker').toBeNull();
  await act(async () => act_('Not now')!.click()); await settle();
  expect(bubble()).not.toContain(ASK);
  expect(world.container.querySelector('.waka-home-bar-glyph--lit')).toBeNull();
  world.unmount();
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'Not now was forgotten on the next visit').not.toContain(ASK);
});

it('left unanswered, it is first on three days and then lets home say what is so', async () => {
  const day = (ago: number) => openingDay(Date.now() - ago * 86_400_000), key = `waka:guess-stood:${VIEWER_ID}`;
  FACTS.inspirations = [ONE]; world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain(ASK); await settle(2000);
  expect(JSON.parse(localStorage.getItem(key) ?? '[]')).toEqual([[lineMark('import-ask'), [day(0)]]]);
  world.unmount(); localStorage.setItem(key, JSON.stringify([[lineMark('import-ask'), [day(5), day(3), day(1)]]]));
  world = await mountWorld(FACTS); await settle();
  /* one is held, on every day; with more, a day with nothing new is said to be one */
  expect(bubble()).not.toContain(ASK); expect(bubble()).not.toContain('Nothing new today'); expect(bubble().replace(/\s+/g, ' ')).toContain('It’s safe with me');
  world.unmount(); FACTS.inspirations = [ONE, { ...ONE, id: `${ONE.id}-two` }];
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).not.toContain(ASK); expect(bubble()).toContain('Nothing new today');
});
it('routes the first screenshot suggestion through a draft, without importing or uploading before Save', async () => {
  vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('Blob', Blob);
  world = await mountWorld(FACTS); await settle();
  const input = world.container.querySelector<HTMLInputElement>('input[data-capture-door="photos"]')!;
  const opened = vi.spyOn(input, 'click').mockImplementation(() => undefined);
  await act(async () => act_('Choose a screenshot')!.click());
  expect(opened).toHaveBeenCalledOnce();
  await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: [photo('first.png')] });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await settle(400);
  expect(world.container.querySelector('textarea.jar-composer-text')).not.toBeNull();
  expect(world.container.querySelector('.waka-compose-save')).not.toBeNull();
  expect(vi.mocked(presignAttachment)).not.toHaveBeenCalled();
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
});

it('makes one save per picked photo, each with its own upload, and lands them all', async () => {
  world = await mountWorld(FACTS); await settle();
  await pick('photos', [photo('a.png'), photo('b.png'), photo('c.png')]);
  await act(async () => { await vi.advanceTimersByTimeAsync(0); });
  expect(bubble()).toContain('Bringing them in');
  await settle(400);
  const saves = vi.mocked(createInspiration).mock.calls;
  expect(saves, 'not one save per photo').toHaveLength(3);
  for (const [input, options] of saves) {
    expect(input.attachments, 'a save carried more than its own photo').toHaveLength(1);
    expect(input).toMatchObject({ text: '', kind: 'image', source: 'app' });
    expect(options).toMatchObject({ profile: VIEWER_ID });
  }
  expect(new Set(saves.map(([input]) => input.attachments![0]!.type === 'image' && input.attachments![0]!.key))).toEqual(new Set(['uploads/a.png', 'uploads/b.png', 'uploads/c.png']));
  expect(vi.mocked(uploadToPresignedUrl)).toHaveBeenCalledTimes(3);
  expect(bubble()).toContain('Reading them now');
  // Drawn, not printed: the words are a screen reader's only (2026-12-22).
  expect(world.container.querySelector('.jar-char-bubble .sr-only')?.textContent).toBe('Reading them now…');
  expect(world.container.querySelectorAll('.jar-char-bubble .chat-thinking-dots i')).toHaveLength(3);
  expect(bubble(), 'a count reached the bubble').not.toMatch(/\d/);
  expect(world.container.querySelector('.waka-home-bar-saves:not([data-none])'), 'the saves did not reach the field').not.toBeNull();
  expect(bubble()).not.toContain(ASK);
});

it('tries a failed upload once more, quietly, then leaves it out and says where the door is', async () => {
  const tries = new Map<string, number>();
  vi.mocked(uploadToPresignedUrl).mockImplementation(async (url: string) => {
    const n = (tries.get(url) ?? 0) + 1; tries.set(url, n);
    if (url.endsWith('broken.png')) throw new Error('Network unreachable while uploading attachment');
    if (url.endsWith('flaky.png') && n === 1) throw new Error('Network unreachable while uploading attachment');
  });
  world = await mountWorld(FACTS); await settle();
  await pick('photos', [photo('fine.png'), photo('broken.png'), photo('flaky.png')]);
  await settle(400);
  await settle(400); // one settling ended on the very turn the notice came in
  expect(tries.get('https://bucket.test/broken.png'), 'the broken one was not tried exactly twice').toBe(2);
  expect(tries.get('https://bucket.test/flaky.png')).toBe(2);
  const kept = vi.mocked(createInspiration).mock.calls.map(([input]) => input.attachments![0]!.type === 'image' && input.attachments![0]!.key);
  expect(kept.sort()).toEqual(['uploads/fine.png', 'uploads/flaky.png']);
  expect(notice(), 'what did not come in was not said').toBe('A few didn’t come in. The photo button can add them again.');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-notice-close')!.click()); // the notice stands in the pull's place
  expect(world.container.querySelector('.waka-home-bar-saves:not([data-none])'), 'the two that came in did not reach the field').not.toBeNull();
});

/* CODE REVIEW, 2026-11-27: with nothing landed the bubble said "Reading them
   now…" over nothing. It goes straight back to its own line, and the bar says
   plainly that none came in, with the door that works. */
it('says plainly that none came in, and never that it is reading them', async () => {
  vi.mocked(uploadToPresignedUrl).mockImplementation(async () => { throw new Error('Network unreachable while uploading attachment'); });
  world = await mountWorld(FACTS); await settle();
  await pick('photos', [photo('one.png'), photo('two.png')]);
  await settle(400);
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
  expect(bubble()).not.toContain('Reading them now');
  expect(notice()).toBe('None of them came in. The photo button can add them again.');
  const said = world.container.querySelector('.waka-home-bar-notice')!;
  expect(said.getAttribute('aria-live'), 'the notice is not a polite live region').toBe('polite');
  const close = said.querySelector('button')!;
  expect(close.getAttribute('role')).toBeNull();
  expect(close.getAttribute('aria-label'), 'the press does not say it dismisses').toBe('Close');
});

it('does not send files to the photo button', async () => {
  vi.mocked(uploadToPresignedUrl).mockImplementation(async () => { throw new Error('Network unreachable while uploading attachment'); });
  world = await mountWorld(FACTS); await settle();
  await pick('files', [new File([new Uint8Array(8)], 'letter.pdf', { type: 'application/pdf' }), new File([new Uint8Array(8)], 'second.pdf', { type: 'application/pdf' })]);
  await settle(400);
  expect(notice()).toBe('None of them came in.');
});

it('keeps the notice when a hunch takes the bubble, until it is pressed', async () => {
  vi.mocked(uploadToPresignedUrl).mockImplementation(async (url: string) => { if (url.endsWith('broken.png')) throw new Error('Network unreachable'); });
  vi.mocked(fetchHunch).mockImplementation(async () => vi.mocked(createInspiration).mock.calls.length
    ? { id: 'h1', body: 'You keep saving quiet rooms. Am I close?', inspirationIds: [], status: 'pending' as const } : null);
  world = await mountWorld(FACTS); await settle();
  await pick('photos', [photo('fine.png'), photo('broken.png')]);
  await settle(1000);
  expect(bubble(), 'the hunch did not come').toContain('Am I close?');
  expect(notice(), 'the hunch took the notice away').toBe('A few didn’t come in. The photo button can add them again.');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-notice-close')!.click());
  expect(world.container.querySelector('.waka-home-bar-notice')).toBeNull();
});

/* CODE REVIEW, 2026-11-27: the inputs lived inside the ask, so a pick that
   came back after the ask had gone was lost. They live with the page now. */
it('opens an ordinary draft for a pick that comes back after the ask has gone', async () => {
  draftStore();
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle();
  expect(world.container.querySelector('.jar-char-bubble input[type="file"]'), 'a picker still lives in the bubble').toBeNull();
  await act(async () => act_('Not now')!.click()); await settle();
  await pick('photos', [photo('late.png')]);
  await settle(400);
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
  await keepPickedPicture();
  expect(vi.mocked(createInspiration)).toHaveBeenCalledTimes(1);
});

it('waits for another day when the server says so, and until it has said', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS, { still: 'later' }); await settle();
  expect(bubble()).not.toContain(ASK);
  world.unmount(); world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain(ASK);
});

it('waits for the first ask for a hunch before asking for imports', async () => {
  FACTS.inspirations = [ONE];
  let answer!: (value: null) => void;
  vi.mocked(fetchHunch).mockImplementation(() => new Promise(resolve => { answer = resolve; }));
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'the ask stood before the hunch was asked for').not.toContain(ASK);
  await act(async () => answer(null)); await settle();
  expect(bubble()).toContain(ASK);
});

/* FINAL REVIEW, 2026-11-27: an account that started empty asked for the hunch
   once on its first landing, found the job not done yet, and stopped. */
it('keeps asking for the hunch after an empty account brings its first saves in', async () => {
  let asked = 0;
  vi.mocked(fetchHunch).mockImplementation(async () => vi.mocked(createInspiration).mock.calls.length && ++asked > 3
    ? { id: 'h1', body: 'You keep saving quiet rooms. Am I close?', inspirationIds: [], status: 'pending' as const } : null);
  world = await mountWorld(FACTS); await settle();
  await pick('photos', [photo('one.png'), photo('two.png')]);
  await settle(400);
  await settle(2000);
  /* 2026-12-28: one photo is answered as a save written here is, so "Saved" stands until they press (2026-12-30). */
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  expect(bubble(), 'the hunch written after the import never showed').toContain('You keep saving quiet rooms. Am I close?');
});

it('never stands in front of a pattern the bubble is already asking about', async () => {
  vi.mocked(listClaims).mockImplementation(async () => ({ more: false, claims: [{
    id: 'claim-1', statement: 'You keep saving rooms with one big window.', status: 'emerging', confidence: 24, evidenceCount: 1,
    lastEvidenceAt: '2026-10-01T00:00:00.000Z', locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-10-01T00:00:00.000Z',
    statementRevision: '1', from: [] }] }) as unknown as Awaited<ReturnType<typeof listClaims>>);
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain('You keep saving rooms with one big window.');
  expect(bubble(), 'the ask hid the question').not.toContain(ASK);
  expect(world.container.querySelector('.waka-home-bar-glyph--lit'), 'the ask stood behind the question').toBeNull();
});

/* The answer goes first; the next invitation follows without filler or another tap. */
it.each([['Yes', 'true'], ['Not really', 'not_true']])('answers %s before it advances automatically', async (answer, value) => {
  vi.mocked(createFeedback).mockClear();
  vi.mocked(listClaims).mockImplementation(async () => ({ more: false, claims: [{
    id: 'claim-1', statement: 'You keep saving rooms with one big window.', status: 'emerging', confidence: 24, evidenceCount: 1,
    lastEvidenceAt: '2026-10-01T00:00:00.000Z', locked: false, unsupported: false, sharedGroupIds: [], createdAt: '2026-10-01T00:00:00.000Z',
    statementRevision: '1', from: [] }] }) as unknown as Awaited<ReturnType<typeof listClaims>>);
  world = await mountWorld(FACTS); await settle();
  await act(async () => underWaka(world!.container).find(row => actName(row) === answer)!.click());
  await settle(400);
  expect(createFeedback).toHaveBeenCalledWith(expect.objectContaining({ targetId: 'claim-1', value }));
  expect(bubble()).toContain('save just one?');
  expect(bubble()).not.toContain('You keep saving rooms with one big window.');
});

/* THE LASTING DOOR (goal: principles-as-context, Phase 5), FINISHED WHERE IT
   BEGINS (founder, 2026-12-28: "Some of these are dead ends, such as like
   bring from a different app"). REPLACES "Settings closes and the creature
   asks again": the bubble says a reading, a first guess and a forming pattern
   before it says that ask, so for anybody who had one the press did nothing.
   What the old case held is held here: a pick makes one save per photo. */
const inSettings = <E extends HTMLElement>(selector: string) => document.querySelector<E>(`.waka-account ${selector}`);
async function openBringIn() {
  await act(async () => document.querySelector<HTMLButtonElement>('button[aria-label="Settings"]')!.click()); await settle();
  await act(async () => inSettings<HTMLButtonElement>('[data-settings-target="bring"]')!.click()); await settle();
}
it.each(['photos', 'pdf', 'text'] as const)('one %s selected in Settings opens the ordinary notepad without a network write', async kind => {
  draftStore();
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle(); await openBringIn();
  const file = kind === 'photos' ? photo('single.png') : kind === 'pdf'
    ? new File(['%PDF-1.4'], 'single.pdf', { type: 'application/pdf' })
    : new File(['One quiet thought from a walk.'], 'single.txt', { type: 'text/plain' });
  await pick(kind === 'photos' ? 'photos' : 'files', [file]); await settle(400);
  expect(inSettings('*')).toBeNull();
  const field = world.container.querySelector<HTMLTextAreaElement>('.waka-compose-field');
  expect(field).not.toBeNull();
  expect(world.container.querySelector<HTMLButtonElement>('.waka-compose-save')?.disabled).toBe(false);
  if (kind === 'text') expect(field?.value).toBe('One quiet thought from a walk.');
  else expect(world.container.querySelector('.waka-compose-paper')?.textContent).toContain(kind === 'pdf' ? 'single.pdf' : '');
  expect(vi.mocked(presignAttachment)).not.toHaveBeenCalled();
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
});

it('keeps an unfinished draft intact when a single file opens from Settings', async () => {
  draftStore();
  const scope = { accountId: 'account-1', profileId: VIEWER_ID };
  const previous = { ...newInspirationDraft(), revision: 1, text: 'An earlier unfinished idea.' };
  await writeInspirationDraft(scope, previous, 0);
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle(); await openBringIn();
  await pick('photos', [photo('new.png')]); await settle(400);
  expect(world.container.querySelector<HTMLTextAreaElement>('.waka-compose-field')?.value).toBe('');
  expect((await loadInspirationDraft(scope, previous.id))?.text).toBe(previous.text);
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
});
it('does not silently import a single photo when the ordinary draft store is unavailable', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle(); await openBringIn();
  await pick('photos', [photo('single.png')]); await settle();
  expect(inSettings('[role="alert"]')?.textContent).toContain('Choose it again');
  expect(world.container.querySelector('.waka-compose-field')).toBeNull();
  expect(vi.mocked(presignAttachment)).not.toHaveBeenCalled();
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
});
it('brings saves in from its own page in Settings, over a bubble with something else to say, and shows them', async () => {
  FACTS.inspirations = [ONE];
  vi.mocked(fetchHunch).mockResolvedValue({ id: 'h1', body: 'You keep saving quiet rooms. Am I close?', inspirationIds: [], status: 'pending' as const });
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).toContain('Am I close?');
  await openBringIn();
  const opened: string[] = [];
  const click = vi.spyOn(HTMLInputElement.prototype, 'click').mockImplementation(function (this: HTMLInputElement) { opened.push(this.dataset.importDoor ?? ''); });
  await act(async () => inSettings<HTMLButtonElement>('[data-bring="photos"]')!.click());
  await act(async () => inSettings<HTMLButtonElement>('[data-bring="files"]')!.click());
  click.mockRestore();
  expect(opened, 'a row does not open its picker').toEqual(['photos', 'files']);
  await pick('photos', [photo('d.png'), photo('e.png')]);
  await settle(400);
  expect(vi.mocked(createInspiration).mock.calls, 'not one save per photo').toHaveLength(2);
  expect(inSettings('.waka-settings-line')?.textContent, 'the page does not say it is done').toBe('Saved. See it');
  await act(async () => inSettings<HTMLButtonElement>('[data-bring-see]')!.click()); await settle();
  expect(inSettings('*'), 'Settings stands over the saves').toBeNull();
  expect(document.querySelector('.waka-days-card'), 'the saves did not open').not.toBeNull();
});

it('a pasted single link is handed to the ordinary inspiration composer, not saved from Settings', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle();
  await openBringIn();
  expect(inSettings('textarea, [data-settings-commit]')).toBeNull();
  // The system paste fallback supplies the editable field if no clipboard API is available.
  await act(async () => inSettings<HTMLButtonElement>('[data-bring="paste"]')!.click()); await settle();
  const field = () => inSettings<HTMLTextAreaElement>('textarea')!;
  const next = () => inSettings<HTMLButtonElement>('[data-settings-commit]')!;
  expect(next().disabled, 'offers to save nothing').toBe(true);
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field(), 'try this https://example.test/p/abc');
    field().dispatchEvent(new Event('input', { bubbles: true }));
  });
  expect(next().textContent).toBe('New inspiration');
  expect(inSettings('.waka-settings-line')?.textContent).toBe('For one item, use New inspiration.');
  await act(async () => next().click()); await settle();
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled();
  expect(inSettings('*')).toBeNull();
  const area = document.querySelector<HTMLTextAreaElement>('.waka-compose-field');
  expect(area?.value).toBe('try this https://example.test/p/abc');
});

it('does not ask before the first save: the first ask stands, and photos picked then are brought in the same way', async () => {
  world = await mountWorld(FACTS); await settle();
  expect(bubble()).not.toContain(ASK);
  expect(bubble()).toContain('A screenshot, something someone said: save just one?');
  await pick('photos', [photo('first.png'), photo('second.png')]);
  await settle(400);
  expect(vi.mocked(createInspiration).mock.calls, 'not one save per photo').toHaveLength(2);
  /* bringing photos in on day one answers the bring-in ask too: it is not asked afterwards */
  world.unmount();
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle();
  expect(bubble(), 'asked to bring in after bringing in').not.toContain(ASK);
});

/* REHEARSED AS THE DAY OF FIVE (2026-12-28): "put today's ten in at once".
   They opened one note, a note takes six, and Save stood dead without a word. */
it('brings ten screenshots from the bar in as ten saves, never as one note that cannot be saved', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle();
  const input = world.container.querySelector<HTMLInputElement>('input[data-capture-door="photos"]')!;
  const choose = async (files: File[]) => { await act(async () => {
    Object.defineProperty(input, 'files', { configurable: true, value: files });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }); await settle(400); };
  await choose(Array.from({ length: 10 }, (_, i) => photo(`day-${i}.png`)));
  expect(vi.mocked(createInspiration).mock.calls.filter(([made]) => made.attachments?.length === 1)).toHaveLength(10);
  expect(world.container.querySelector('.waka-compose-save'), 'a note opened over the ten').toBeNull();
  expect(notice()).toBe('');
});

/* ═══ MANY NOTES AT ONCE (2026-12-29) ═══ What leaves the phone is the app
   shell's (`WeekOutboxFlush`), so here what is chosen is read off the line. */
const waiting = () => JSON.parse(Object.entries(localStorage).find(([key]) => key.endsWith(':weekOutbox'))?.[1] ?? '[]') as Array<{ input: { text: string; oneOfMany?: true }; placement: unknown }>;
const typeInto = async (field: HTMLTextAreaElement, words: string) => { await act(async () => {
  Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, words); field.dispatchEvent(new Event('input', { bubbles: true })); }); };
const NOTES = 'Interview\nThey listen to the end when I speak slowly, even with a shaking voice\n\nSoup\nMy grandmother closes her eyes to taste it, and now I do the same\n\nTo read\n- The keeper of the lighthouse\n- Old kitchens';
async function pasteFromClipboard(text: string) {
  const before = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: vi.fn(async () => text) } });
  try { await press(inSettings<HTMLButtonElement>('[data-bring="paste"]')); }
  finally { if (before) Object.defineProperty(navigator, 'clipboard', before); else delete (navigator as Partial<Navigator>).clipboard; }
}
const onTop = <T extends Element>(what: string) => document.querySelector<T>(`.waka-bring ${what}`);
const press = async (button: HTMLElement | null) => { await act(async () => button!.click()); await settle(); };

it('shows a paste that is plainly several before any of it goes, and sends only what is lit, once', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle(); await openBringIn();
  await pasteFromClipboard(NOTES);
  // One paste opens the selection dialog directly, with no intermediate Continue.
  expect(document.querySelector('.waka-bring[role="dialog"]')).not.toBeNull();
  const lit = [...document.querySelectorAll<HTMLButtonElement>('.waka-bring-note')];
  expect(lit.map(one => [one.textContent!.split('\n')[0], one.getAttribute('aria-pressed')])).toEqual([['Interview', 'true'], ['Soup', 'true'], ['To read', 'true']]);
  expect(document.querySelector('.waka-bring')!.textContent, 'says how many').not.toMatch(/\d/u);
  expect([createInspiration, presignAttachment].some(call => vi.mocked(call).mock.calls.length), 'something left before Save').toBe(false);
  await press(lit[2]!);
  /* Pressed twice before the page can go. */
  await act(async () => { const go = onTop<HTMLButtonElement>('[data-bring-save]')!; go.click(); go.click(); }); await settle();
  expect(waiting().map(row => [row.input.text.split('\n')[0], row.input.oneOfMany ?? false, row.placement])).toEqual([['Interview', true, null], ['Soup', false, null]]);
  expect(document.querySelector('.waka-bring')).toBeNull();
  expect(inSettings('*'), 'home is where the rest is said').toBeNull();
  expect(bubble()).toContain('Bringing them in');
});

it('saves the same paste as one when that is what they press, as it was', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle(); await openBringIn();
  await pasteFromClipboard(NOTES);
  await press(onTop<HTMLButtonElement>('.waka-line-aside'));
  expect(waiting().map(row => [row.input.text, row.input.oneOfMany ?? false])).toEqual([[NOTES, false]]);
});

it('takes nothing from a chat with somebody else, pasted or as a file, and says why', async () => {
  FACTS.inspirations = [ONE];
  const chat = 'KakaoTalk Chats with Robin\nDate Saved : Dec 20, 2026 2:11 PM\n\nMarch 1, 2026, 3:05 PM, You : the soup was so clear today\nMarch 1, 2026, 3:06 PM, Robin : I cannot sleep lately';
  world = await mountWorld(FACTS); await settle(); await openBringIn();
  await pick('files', [new File([chat], 'KakaoTalk_Chats.txt', { type: 'text/plain' })]); await settle();
  expect(inSettings('.waka-settings-line [role="alert"]')?.textContent).toContain('someone else’s words');
  await pasteFromClipboard(chat);
  expect(inSettings('.waka-settings-line [role="alert"]')?.textContent).toContain('someone else’s words');
  expect(inSettings<HTMLButtonElement>('[data-settings-commit]')!.disabled).toBe(true);
  /* a second file is told for itself, in the same words as the first */
  await typeInto(inSettings<HTMLTextAreaElement>('textarea')!, '');
  expect(inSettings('.waka-settings-line [role="alert"]')).toBeNull();
  await pick('files', [new File([chat], 'KakaoTalk_Chats_2.txt', { type: 'text/plain' })]); await settle();
  expect(inSettings('.waka-settings-line [role="alert"]')?.textContent, 'the second file was refused without a word').toContain('someone else’s words');
  expect(document.querySelector('.waka-bring')).toBeNull();
  expect(vi.mocked(createInspiration)).not.toHaveBeenCalled(); expect(vi.mocked(presignAttachment)).not.toHaveBeenCalled();
  expect(waiting()).toEqual([]);
});

it('asks whose words they are when only one other name wrote, and offers no Save until it is said', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle(); await openBringIn();
  await pick('files', [new File(['KakaoTalk Chats with Mum\n\nMarch 1, 2026, 3:05 PM, Mum : have you eaten yet\nMarch 2, 2026, 3:05 PM, Mum : take an umbrella'], 'chat.txt', { type: 'text/plain' })]); await settle();
  expect(onTop('h2')!.textContent).toBe('Did you write all of these?');
  expect(onTop('[data-bring-save]')).toBeNull();
  await press(onTop<HTMLButtonElement>('.chat-back-now'));
  expect(document.querySelector('.waka-bring')).toBeNull(); expect(waiting()).toEqual([]);
});

it('Words on home opens the page they are brought in on', async () => {
  FACTS.inspirations = [ONE];
  world = await mountWorld(FACTS); await settle();
  await act(async () => act_('Words')!.click()); await settle();
  expect(inSettings('[data-bring="paste"]')).not.toBeNull();
  expect(inSettings('textarea')).toBeNull();
});

/* REHEARSED AS JANUARY 10 (2026-12-30): ten pictures chosen while WAKA's line
   about the first one stood. The three lights had no bubble to be in, so
   nothing answered the press at all. */
/* AND THE BUBBLE SAYS IT ITSELF (2026-12-30): ten together, with nothing saved before, were three lights and
   never a word that they were in. REPLACES "says over the bar": that is where it is said once they press on. */
it('says that ten pictures are coming in, and that they are saved, once', async () => {
  let go!: () => void; const held = new Promise<void>(done => { go = done; });
  vi.mocked(uploadToPresignedUrl).mockImplementation(async (url: string) => { if (!url.endsWith('p0.png')) await held; });
  world = await mountWorld(FACTS); await settle();
  const saw: string[] = [], watch = new MutationObserver(() => { const now = world!.container.querySelector('.jar-char-bubble-reading')?.textContent ?? ''; if (saw.at(-1) !== now) saw.push(now); });
  watch.observe(world.container, { subtree: true, childList: true, characterData: true });
  await pick('photos', Array.from({ length: 10 }, (_, at) => photo(`p${at}.png`))); await settle(400);
  expect(world.container.querySelector('.jar-char-bubble-reading')?.textContent).toBe('Bringing them in…');
  expect(world.container.querySelector('.jar-char-bubble .chat-thinking-dots'), 'lights where there are words').toBeNull();
  await act(async () => { go(); }); await settle(400); await settle(400); watch.disconnect();
  expect(vi.mocked(createInspiration)).toHaveBeenCalledTimes(10);
  expect(bubble(), 'nothing said they are saved').toContain('Saved'); expect(bubble()).not.toMatch(/\d/);
  expect(saw.filter(line => line.startsWith('Saved')), saw.join(' | ')).toHaveLength(1);
});

it('says that pictures are coming in, and that they are saved, where a line stands in the bubble', async () => {
  draftStore();
  let go!: () => void; const held = new Promise<void>(done => { go = done; });
  vi.mocked(uploadToPresignedUrl).mockImplementation(async (url: string) => { if (!url.endsWith('first.png')) await held; });
  FACTS.inspirations = [ONE];
  vi.mocked(fetchHunch).mockImplementation(async () => ({ id: 'h1', body: 'You keep saving quiet rooms. Am I close?', inspirationIds: [], status: 'pending' as const }));
  world = await mountWorld(FACTS); await settle();
  await pick('photos', [photo('first.png')]); await keepPickedPicture();
  expect(bubble(), 'the first one was not answered').toMatch(/Saved/);
  await pick('photos', [photo('a.png'), photo('b.png'), photo('c.png')]);
  await settle();
  expect(bubble(), 'nothing said the pictures were on their way').toContain('Bringing them in');
  expect(world.container.querySelector('.waka-home-bar-notice')?.getAttribute('data-waiting'), 'two places said it').toBe('light');
  /* They press on: the line is theirs again, and the bar says it instead. */
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle();
  expect(bubble()).not.toContain('Bringing them in'); expect(notice()).toBe('Bringing them in…');
  await act(async () => { go(); }); await settle(300);
  expect(vi.mocked(createInspiration)).toHaveBeenCalledTimes(4);
  expect(notice(), 'nothing said they are saved').toBe('Saved');
  expect(notice(), 'a count reached the page').not.toMatch(/\d/);
  expect(world.container.querySelector('.waka-home-bar-notice-close'), 'a passing word asks to be closed').toBeNull();
  await settle(700);
  expect(notice(), 'it stayed').toBe('');
});

it.each(['a guess', 'nothing'])('pictures come in after they pressed on, with %s to read: what they read stays, and nothing is lost', async what => {
  FACTS.inspirations = [ONE]; if (what === 'a guess') vi.mocked(fetchHunch).mockImplementation(async () => ({ id: 'h1', body: 'You keep saving quiet rooms.', inspirationIds: [], status: 'pending' as const }));
  let go!: () => void; const held = new Promise<void>(done => { go = done; }); vi.mocked(uploadToPresignedUrl).mockImplementation(async () => { await held; });
  world = await mountWorld(FACTS); await settle(); await pick('photos', [photo('first.png'), photo('second.png')]); await settle(); expect(bubble()).toContain('Bringing them in');
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.jar-char-press')!.click()); await settle(); const was = bubble();
  const saw: string[] = []; await act(async () => { go(); }); for (let turn = 0; turn < 16; turn += 1) { await settle(700); if (saw.at(-1) !== bubble()) saw.push(bubble()); }
  expect(vi.mocked(createInspiration)).toHaveBeenCalledTimes(2); if (what === 'a guess') expect(saw).toEqual([was]); else expect(saw.join(' | '), 'nothing was said of the completed import').toMatch(/Saved|safe with me|Nothing new today/);
});
