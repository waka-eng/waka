// @vitest-environment jsdom
/**
 * SAVES PAST THE LOADED WINDOW ARE NOT DROPPED (code review, 2026-11-08).
 *
 * The field loads the newest saves; the archive holds the rest. "See all
 * saves" listed only what was loaded (the notepad said "200 inspirations",
 * the list showed 60), and "Why?" dropped a cited save it had not loaded.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): `lib/data` — the three layers, with a
 * read whose cited signal rests on a save outside the loaded window and an
 * archive that says it holds more than it sent — plus the boot verbs of
 * `lib/api` and the canvas (`helpers/canvas-stub`), as `helpers/render-home`
 * does. The page itself is the shipped one.
 */
import { act } from 'react';
import { useLocation } from 'react-router-dom';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { installCanvasStub, setViewport } from './helpers/canvas-stub';
import { mountWorld, dataMockFrom, apiMockFrom, type MountedWorld } from './helpers/render-home';

const FACTS = vi.hoisted(() => ({ inspirations: [{ id: 'near', text: 'A save in the window', daysAgo: 1 }] }));
const ASKED = vi.hoisted(() => ({ far: 0, further: 0 }));
vi.mock('../src/lib/data', async original => {
  const base = dataMockFrom(FACTS);
  return { ...await original<typeof import('../src/lib/data')>(), ...base,
    loadInspirations: async () => ({ ...await base.loadInspirations(), total: 200, short: true }),
    loadInspiration: async (id: string) => {
      if (id !== 'far' && id !== 'further') return base.loadInspiration(id);
      ASKED[id] += 1;
      /* The two land at different times, so the first changes what is
         missing while the second is still in flight. */
      await new Promise(resolve => setTimeout(resolve, id === 'far' ? 5 : 40));
      const text = id === 'far' ? 'An older save, outside the window' : 'Another, older still';
      return { id, preview: text, text, isPublic: false, kind: 'note', source: 'app', category: null,
        capturedMs: 0, updatedMs: 0, attachments: [], reflectionCount: 0, reflections: [], conversationOrigin: null };
    },
    loadSignals: async () => [{ id: 'sig', statement: 'You keep the quiet hours.', status: 'active', inspirationIds: ['near', 'far', 'further'], lastEvidenceMs: 0 }],
    loadTopOfMind: async () => ({ id: 'tom', version: 1, reason: 'initial', createdMs: 0, entries: [{ id: 'lead', type: 'hypothesis', body: 'You guard your quiet hours.',
      belief: null, prompt: null, locked: false, pinned: true, dismissed: false, sortOrder: 0, createdMs: 0,
      citedSignals: [{ id: 'sig', statement: 'You keep the quiet hours.', answered: false, locked: false, contested: false }],
      groundSaves: [{ inspirationId: 'near', preview: 'A save in the window', quote: null, attachments: [], savedAt: '2026-12-25T00:00:00.000Z' },
        { inspirationId: 'far', preview: 'An older save, outside the window', quote: null, attachments: [], savedAt: '2026-06-01T00:00:00.000Z' }] }] }),
  };
});
vi.mock('../src/lib/api', async original => ({ ...await original<typeof import('../src/lib/api')>(), ...apiMockFrom(FACTS) }));

let world: MountedWorld | undefined;
beforeAll(() => { installCanvasStub(); setViewport(390, 844); (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true; });
beforeEach(() => { localStorage.clear(); });
afterEach(() => { world?.unmount(); world = undefined; });
async function settle() { for (let turn = 0; turn < 6; turn += 1) { await world!.step(20); await act(async () => { await Promise.resolve(); }); } }

/* "From your inspirations" was the Why (2026-11-26) and opened the sheet on
   the saves the read rests on, the ones outside the loaded window included.
   REPLACED 2026-12-26 (founder: "this current top of mind feels so complex
   and not wow"): the saves stand under the sentence as cards, sent by the
   server with their own words (`groundSaves`), so one outside the loaded
   window is shown without being fetched, and a press opens it. What this
   guards is unchanged: a save the field had not loaded is not dropped.
   REWRITTEN 2026-12-27 (founder: "showing these preview of the inspirations
   make it more confusing… now two things to read"): the saves no longer
   stand under the sentence at rest; a press on the sentence opens the page they are on (2026-12-28). */
const press = async (node: Element) => act(async () => {
  node.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('pointerup', { bubbles: true, clientX: 5, clientY: 5 }));
  node.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: 5, clientY: 5 }));
});
it('keeps a save the field had not loaded among the saves a press on the read opens, and opens it', async () => {
  let here = '', query = '';
  function Where() { const at = useLocation(); here = at.pathname; query = at.search; return null; }
  world = await mountWorld(FACTS, { routerTools: <Where /> }); await settle();
  expect([...world.container.querySelectorAll('.jar-char-bubble-act')].some(b => b.textContent === 'From your inspirations'), 'the cards and an act both say it').toBe(false);
  expect(world.container.querySelector('.jar-char-bubble [data-ground-save]'), 'the saves stood under the read at rest').toBeNull();
  await press(world.container.querySelector('.jar-char-bubble .jar-char-bubble-reading')!); await settle();
  const cards = [...world.container.querySelectorAll<HTMLButtonElement>('.waka-over--line [data-ground-save]')];
  expect(cards.map(card => card.querySelector('.jar-char-bubble-close-to-words')?.textContent), 'a save outside the window was dropped').toEqual(['An older save, outside the window', 'A save in the window']);
  await act(async () => cards[0]!.click());
  for (let turn = 0; turn < 6; turn += 1) { await settle(); await act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); }); }
  expect(here, 'it opened a chat').not.toBe('/chat/new');
  expect([new URLSearchParams(query).get('open'), new URLSearchParams(query).get('note')], 'the save did not open').toEqual(['saves', 'far']);
});

it('reads each cited save outside the window once, however the answers land', async () => {
  ASKED.far = 0; ASKED.further = 0;
  world = await mountWorld(FACTS);
  for (let turn = 0; turn < 10; turn += 1) { await settle(); await act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); }); }
  expect(ASKED, 'a read was asked for again while another was in flight').toEqual({ far: 1, further: 1 });
});

it('opens the archive that pages the whole field in from the Saves circle', async () => {
  world = await mountWorld(FACTS); await settle();
  await act(async () => world!.container.querySelector<HTMLButtonElement>('.waka-home-bar-saves')!.click()); await settle();
  /* One Saved page (founder, 2026-11-10): the handle goes straight to the
     archive, its labelled way home up and the home bar gone. */
  expect(world.container.querySelector('.waka-stream'), 'a second Saved sheet came up').toBeNull();
  expect(world.container.querySelector('.waka-surface-back')?.textContent, 'it did not open the archive').toBe('Back');
  expect(world.container.querySelector('.waka-home-bar'), 'the home bar stood on the sheet').toBeNull();
});
