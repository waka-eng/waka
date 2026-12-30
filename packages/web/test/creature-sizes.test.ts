/**
 * THE CREATURE HAS TWO SIZES (the second whole-flow walk, 2026-12-26).
 * Founder, 2026-08-28: "character shouldnt be responsive to screensize. it
 * should always be consistent size". The walk found nine sizes, three of
 * them chosen from the window. The rule is `src/character/sizes.ts`: PRESENT
 * where the page is the creature's and it speaks, MARK where it heads
 * something else. This holds every place a creature is drawn to it, and
 * holds the pages before home to home's own spot, so arriving home moves
 * nothing (Law 6).
 *
 * WHAT THIS MOCKS, AND WHY (gate G6): nothing. Sources and stylesheets are
 * read as text.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { expect, it } from 'vitest';
import { CREATURE_MARK, CREATURE_PRESENT } from '../src/character/sizes';
import { FOOTPRINT } from '../src/components/onboarding/CreatureStage';

const SRC = resolve(__dirname, '../src');
const read = (path: string) => readFileSync(join(SRC, path), 'utf8');
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => { const at = join(dir, name); return statSync(at).isDirectory() ? files(at) : /\.tsx$/.test(name) ? [at] : []; });
}

/* A creature drawn as one of a pair, or inside a control, is sized by that
   pair or control (`sizes.ts`). Each is named here, so a new number has to
   be argued for rather than typed. */
const SIZED_BY_SOMETHING_ELSE: Record<string, string[]> = {
  'components/people/PeopleAround.tsx': ['size={size}'], // whoever asks, beside WAKA
  'components/people/PeopleDoor.tsx': ['size={guest}'], // a guest beside yours
  'components/people/PeopleSeats.tsx': ['size={seat}', 'size={waka}'], // up to seven in one row, WAKA the largest
  'components/ListeningView.tsx': ['size={size}'],                     // one of the two, by the height there is, held below
  'components/IntroductionVisit.tsx': ['size={guest}', 'size={PAIR_SIZE}', 'size={Math.round(PAIR_SIZE * 0.86)}'], // a guest beside yours
  'components/onboarding/CreatureStage.tsx': ['size={DRAWN}'],         // DRAWN is the large footprint's body, held below
  'components/LoadingHome.tsx': ['size={CREATURE}'],                   // CREATURE is the present size, held below
};

it('draws the creature at one of its two sizes wherever it stands', () => {
  const strays: string[] = [];
  for (const file of files(SRC)) {
    const name = relative(SRC, file).replace(/\\/g, '/');
    for (const tag of read(name).match(/<Companion\b[^>]*>/g) ?? []) {
      const size = /size=\{[^}]*(?:\{[^}]*\}[^}]*)*\}/.exec(tag)?.[0];
      if (!size) { strays.push(`${name}: a creature with no size`); continue; }
      if (size === 'size={CREATURE_PRESENT}' || size === 'size={CREATURE_MARK}') continue;
      if (SIZED_BY_SOMETHING_ELSE[name]?.includes(size)) continue;
      strays.push(`${name}: ${size}`);
    }
  }
  expect(strays).toEqual([]);
  expect(read('components/ListeningView.tsx')).toContain('? CREATURE_MARK : CREATURE_PRESENT');
  expect(CREATURE_MARK * 2).toBe(CREATURE_PRESENT);
});

it('is the same number on home, on the wait before home and on the pages before home', () => {
  expect(read('canvas/simulation.ts')).toContain('const CHAR_SIZE = CREATURE_PRESENT;');
  expect(read('components/LoadingHome.tsx')).toContain('const CREATURE = CREATURE_PRESENT;');
  expect(read('components/onboarding/CreatureStage.tsx')).toContain('const DRAWN = FOOTPRINT.large.body;');
  expect(FOOTPRINT.large.body).toBe(CREATURE_PRESENT);
  const system = read('styles/system.css');
  expect(system).toContain(`--creature-present: ${CREATURE_PRESENT}px;`);
  expect(system).toContain(`--creature-mark: ${CREATURE_MARK}px;`);
});

it('never chooses the size from the window', () => {
  for (const name of ['pages/Login.tsx', 'components/ConversationPanel.tsx']) {
    expect(read(name), `${name} sizes the creature from the window again`).not.toMatch(/<Companion size=\{[^}]*\?/);
  }
});

it('stands the creature before home where home stands it: the middle of the window', () => {
  const onb = read('styles/onboarding.css');
  const lead = /\.onb-lead \{([^}]*)\}/.exec(onb)?.[1] ?? '';
  expect(lead).toContain(`width: ${FOOTPRINT.large.w}px;`);
  expect(lead).toContain(`height: ${FOOTPRINT.large.h}px;`);
  /* the column's top padding (--sp-56), the tail's gap, half the slot */
  const gap = Number(/\.onb-tail-gap \{ height: (\d+)px;/.exec(onb)?.[1]);
  expect(/\.onb-entry \.onb-stage \{ padding: calc\(var\(--sp-56\) \+ env\(safe-area-inset-top\)\)/.test(onb), 'the column no longer starts 56px down').toBe(true);
  const above = 56 + gap + FOOTPRINT.large.h / 2;
  expect(onb).toContain(`--onb-say-floor: max(96px, calc(50dvh - ${above}px - env(safe-area-inset-top)));`);
});
