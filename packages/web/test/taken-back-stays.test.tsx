// @vitest-environment jsdom
/**
 * A NO TAKEN BACK LEAVES THEIR THOUGHT WHERE IT WAS (walked, 2026-12-31). They pressed "No" and thought about it for
 * longer than the half minute after which home looks again. The server said the thought no more, as asked, so the
 * press that took the No back took the thought away too, and another stood in its place.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): the server, as one that hears a No at once: whatever has one is in none of its
 * answers until it is taken back. So `lib/data` (the reading), `lib/api` (guesses, principles, what is said of a
 * save), `lib/api/top-of-mind` (the press), `lib/last-night`'s hook (it needs a program), `components/ConversationPanel` (no chat is opened), `lib/auth-context` (a
 * signed-in owner) and the canvas (`helpers/canvas-stub`); the rest is home through `helpers/render-home`.
 */
import { act } from 'react';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { apiMockFrom, dataMockFrom, mountWorld, VIEWER_ID, type MountedWorld } from './helpers/render-home';
import { feltSave } from '../src/lib/line-reactions';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'table', text: 'A small table by the window.', daysAgo: 0 }, { id: 'bench', text: 'A bench by the canal.', daysAgo: 30 }] }));
const REPLIES = vi.hoisted(() => ({ hold: false, no: [] as Array<() => void> }));
const SAYS = vi.hoisted(() => ({ no: new Set<string>(), heard: 0, guessed: 0, version: 1, supportChanged: false, rows: [] as Array<Record<string, unknown>>, near: [] as Array<Record<string, unknown>>, guesses: [] as Array<Record<string, unknown>>, principles: [] as Array<{ statement: string }>, asked: null as null | { sentence: string }, night: null as null | { body: string }, unsaid: null as unknown }));
/** The reading as the server gives it now: nothing they say no to is in it. */
const reading = vi.hoisted(() => () => { SAYS.heard += 1; const ok = (words: unknown) => !SAYS.no.has(String(words));
  const rows = SAYS.rows.filter(row => ok(row.body)).map(row => ({ ...row, also: (row.also as Array<{ text: string }> | undefined)?.filter(one => ok(one.text)) }));
  return SAYS.rows.length ? { id: `r${SAYS.version}`, version: SAYS.version, reason: 'initial', createdMs: 1, lineReports: false, supportChanged: SAYS.supportChanged && SAYS.no.size > 0, entries: rows, questionReports: true, asked: SAYS.asked && ok(SAYS.asked.sentence) ? SAYS.asked : null,
    felt: { told: [...SAYS.no].map(text => ({ text, reaction: { kind: 'no', at: new Date(Date.now()).toISOString(), days: [] } })), near: SAYS.near.filter(row => ok(row.text)) } } : null; });
vi.mock('../src/lib/data', async original => ({ ...await original<typeof import('../src/lib/data')>(), ...dataMockFrom(FACTS), loadTopOfMind: async () => reading(), loadTopOfMindVersion: async (id: string) => ({ ...reading()!, id }) }));
vi.mock('../src/lib/api/top-of-mind', async original => ({ ...await original<typeof import('../src/lib/api/top-of-mind')>(), reportLineMet: async () => undefined, markAskedSaid: async () => undefined, reportReactionDay: async () => undefined, leftPrinciple: async () => true,
  reactToLine: async (_id: string, words: string, kind: string | null) => {
    if (kind === 'no') SAYS.no.add(words); else SAYS.no.delete(words);
    SAYS.near = SAYS.near.filter(row => row.text !== words);
    if (kind === 'no' && REPLIES.hold) await new Promise<void>(resolve => REPLIES.no.push(resolve));
    return kind && { kind, at: new Date(Date.now()).toISOString(), days: [] }; } }));
vi.mock('../src/lib/last-night', async original => ({ ...await original<typeof import('../src/lib/last-night')>(), useLastNight: () => SAYS.night && !SAYS.no.has(SAYS.night.body) ? SAYS.night : null }));
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS), fetchPrinciples: async () => SAYS.principles.filter(row => !SAYS.no.has(row.statement)), listClaims: async () => ({ claims: [], more: false }),
  fetchHunch: async () => { SAYS.guessed += 1; const [first, ...others] = SAYS.guesses.filter(row => !SAYS.no.has(String(row.body))); return first ? { ...first, newest: first.id, others } : null; }, fetchUnsaidReaction: async () => SAYS.unsaid, fetchSaveReaction: async () => ({ phase: 'none' }) }));
vi.mock('../src/components/ConversationPanel', () => ({ ConversationPanel: () => null }));
vi.mock('../src/lib/auth-context', async original => {
  const session = { status: 'authenticated', account: { id: 'account-1', email: 'you@example.test' }, profile: { id: VIEWER_ID, name: 'You', type: 'human', preferredLocale: 'en-US' }, profiles: [], refresh: async () => undefined, signOut: async () => undefined };
  return { ...await original<typeof import('../src/lib/auth-context')>(), useOptionalAuth: () => session, useAuth: () => session };
});

const JUNE = '2026-06-12T12:00:00.000Z', WORDS = 'You kept the seat by the door.', LEAD = 'You are after rooms small enough to hear one person.', OTHER = 'You trust whoever finishes early.';
const bench = { id: 'bench', words: 'A bench by the canal.', photoId: null, savedAt: JUNE };
const row = (id: string, body: string, sortOrder: number, more = {}) => ({ id, type: 'pattern', body, belief: null, prompt: null, locked: false, pinned: false, dismissed: false, sortOrder, citedSignals: [], groundSaves: [], asks: [], chatId: null, createdMs: 1, ...more });
const near = (of: string, id: string, text: string) => () => { SAYS.near = [{ near: of, id, text, reaction: { kind: 'moved', at: JUNE, days: [] }, saves: [bench] }]; };
/** Every kind that home says and that can be told No: how it comes, and the words it stands with. */
const KINDS: Record<string, { set: () => void; shows?: string; opens?: true; /** Kept near by its face alone: without one it goes when they press on. */ near?: true }> = {
  'their first thought': { opens: true, set: () => { SAYS.rows = [row('own', WORDS, 0), row('other', OTHER, 1)]; } },
  'the thought behind the first': { set: () => { SAYS.rows = [row('lead', LEAD, 0), row('own', WORDS, 1), row('other', OTHER, 2)]; } },
  'one that gives something to do': { shows: 'Try one evening with the phone off.', set: () => { SAYS.rows = [row('lead', LEAD, 0), row('own', 'Try one evening with the phone off.', 1)]; } },
  'a pattern in the first place': { opens: true, set: () => { SAYS.rows = [row('lead', 'What do you keep the door for?', 0, { also: [{ signalId: 'own', text: WORDS, groundSaves: [] }, { signalId: 'two', text: OTHER, groundSaves: [] }] })]; } },
  'an early guess': { opens: true, set: () => { SAYS.rows = []; SAYS.guesses = [{ id: 'g1', body: WORDS, inspirationIds: ['table'], status: 'pending' }, { id: 'g2', body: OTHER, inspirationIds: ['bench'], status: 'pending' }]; } },
  'a thought about one save': { set: () => { SAYS.unsaid = { inspirationId: 'table', text: 'A small table by the window.', thought: WORDS }; } },
  'one from before': { shows: bench.words, set: () => { SAYS.unsaid = { inspirationId: 'table', text: 'A small table by the window.', link: { save: bench, why: null } }; } },
  'their own principle': { set: () => { SAYS.principles = [{ id: 'own', statement: WORDS, type: 'maxim', state: 'held', origin: 'declared', rank: 0, locked: true, heldSince: JUNE, conflictsWithId: null, createdAt: JUNE, citedSignals: [] } as never]; } },
  'what was asked in June': { set: () => { SAYS.asked = { id: 'question', askedAt: JUNE, question: 'Which seat would you miss?', sentence: WORDS, save: bench, span: 'bench', next: null } as never; } },
  'last night': { set: () => { SAYS.night = { groupId: 'c1', id: 'night', body: WORDS, evening: '2026-12-29' } as never; } },
  'a thought kept near': { set: near('thought', 'song', WORDS), near: true },
  'a memo kept near': { shows: bench.words, set: near('save', 'bench', feltSave('bench')), near: true },
  'an answer kept near': { set: near('asked', 'question', WORDS), near: true },
  'an evening kept near': { set: near('night', 'night', WORDS), near: true },
};
let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { REPLIES.hold = false; REPLIES.no = []; localStorage.clear(); sessionStorage.clear(); localStorage.setItem(`waka.profile:account-1:${VIEWER_ID}:line:said`, '1'); vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
  Object.assign(SAYS, { heard: 0, version: 1, supportChanged: false, rows: [row('lead', LEAD, 0)], near: [], guesses: [], principles: [], asked: null, night: null, unsaid: null }); SAYS.no.clear();
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] }); });
afterEach(() => { world?.unmount(); world = undefined; vi.restoreAllMocks(); vi.useRealTimers(); });
const settle = async (turns = 6) => { for (let turn = 0; turn < turns; turn += 1) { await world!.step(100); await act(async () => { await vi.advanceTimersByTimeAsync(200); }); } };
const all = (query: string) => [...document.querySelectorAll<HTMLElement>(query)];
const words = () => all('.jar-char-bubble')[0]?.textContent ?? '', corner = () => all('.jar-char-bubble .waka-felt')[0], faces = () => all('.waka-feel-one').length, dots = () => all('.jar-char-line-go');
const click = async (node: HTMLElement | undefined) => { expect(node).toBeTruthy(); await act(async () => node!.click()); await settle(); };
/** One a face keeps near has that face on it: it is taken off first. */
const no = async (pending = true) => { if (corner()) await click(corner()); REPLIES.hold = pending; await click(all('.waka-feel-one').find(one => one.dataset.feel === 'no')); };
/** The press taking the optimistic No back supersedes all pending acknowledgements. */
const takeBack = async () => { await click(corner()); REPLIES.hold = false; await act(async () => REPLIES.no.splice(0).forEach(land => land())); await settle(); };
const goTo = async (text: string) => { for (let at = 0; at < Math.max(1, dots().length) && !words().includes(text); at += 1) if (dots()[at]) await click(dots()[at]); expect(words()).toContain(text); };
/** Home looks again by itself, twice: at the reading it holds, and at whatever else it asks for. */
const looksAgain = async () => { const before = SAYS.heard; for (let turn = 0; turn < 3; turn += 1) { await act(async () => { await vi.advanceTimersByTimeAsync(31_000); }); await settle(2); } if (SAYS.rows.length) expect(SAYS.heard, 'home did not look').toBeGreaterThan(before); };

it.each(Object.entries(KINDS))('%s: pending No stays with its mark while home looks again, and with its faces once taken back', async (_name, kind) => {
  const shows = kind.shows ?? WORDS; kind.set(); world = await mountWorld(FACTS); await settle(10);
  if (kind.opens) expect(words()).toContain(shows); else await goTo(shows);
  await no(); expect(corner()?.dataset.felt).toBe('no');
  await looksAgain(); expect(words(), 'it went from under the mark').toContain(shows); expect(corner()?.dataset.felt).toBe('no');
  await takeBack(); expect(words(), 'taken back, and another stood there').toContain(shows); expect(corner()).toBeUndefined(); expect(faces()).toBeGreaterThan(0);
  await looksAgain(); expect(words(), 'gone a while after').toContain(shows); expect(faces()).toBeGreaterThan(0);
  if (!kind.near && dots().length > 1) { await click(dots().find(one => one.getAttribute('aria-current') === null || one.getAttribute('aria-current') === 'false')); await goTo(shows); }
  if (!kind.opens) return;
  world.unmount(); world = await mountWorld(FACTS); await settle(10); expect(words(), 'loaded again').toContain(shows); expect(faces()).toBeGreaterThan(0);
});
it.each(['a newer reading', 'its ground is in doubt'])('and with %s come in between', async what => {
  KINDS['their first thought']!.set(); world = await mountWorld(FACTS); await settle(10); await no();
  if (what === 'a newer reading') SAYS.version = 2; else SAYS.supportChanged = true;
  await looksAgain(); expect(words()).toContain(WORDS); await takeBack(); expect(words()).toContain(WORDS); await looksAgain(); expect(words()).toContain(WORDS); expect(faces()).toBeGreaterThan(0);
});
it('pressed on before home has looked again, it is still behind its dot', async () => {
  for (const name of ['the thought behind the first', 'one that gives something to do']) { SAYS.rows = [row('lead', LEAD, 0)]; SAYS.near = []; KINDS[name]!.set(); world = await mountWorld(FACTS); await settle(10); const shows = KINDS[name]!.shows ?? WORDS; await goTo(shows); await no(); await looksAgain(); await takeBack();
    await click(dots()[0]); expect(words()).toContain(LEAD); await goTo(shows); await settle(); expect(faces(), `${name}: ${words()} ${corner()?.dataset.felt}`).toBeGreaterThan(0); world.unmount(); world = undefined; }
});
it('a guess, when home asked for guesses while the No stood: pressed on after it, it is there still', async () => {
  KINDS['an early guess']!.set(); world = await mountWorld(FACTS); await settle(10); expect(words()).toContain(WORDS); await no(false);
  FACTS.inspirations.unshift({ id: 'elsewhere', text: 'A stool under the stairs.', daysAgo: 0 });
  const seen = async (state: DocumentVisibilityState) => { vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state); await act(async () => { document.dispatchEvent(new Event('visibilitychange')); }); };
  try { const asked = SAYS.guessed; await looksAgain(); await seen('hidden'); await world.step(2_000); await looksAgain(); await seen('visible'); await act(async () => { window.dispatchEvent(new Event('focus')); }); await looksAgain(); expect(SAYS.guessed, 'it never asked again').toBeGreaterThan(asked);
    expect(words()).toContain(WORDS); await click(corner()); expect(words()).toContain(WORDS); await click(all('.jar-char-press')[0]); await settle(10); expect(words()).toContain(WORDS); expect(faces()).toBeGreaterThan(0);
  } finally { FACTS.inspirations.shift(); }
});
it('left with the No standing, it is not said again', async () => {
  KINDS['their first thought']!.set(); world = await mountWorld(FACTS); await settle(10); await no(false); await looksAgain();
  world.unmount(); world = await mountWorld(FACTS); await settle(10); expect(document.body.textContent).not.toContain(WORDS); expect(words()).toContain(OTHER);
});
