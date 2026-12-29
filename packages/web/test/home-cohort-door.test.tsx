// @vitest-environment jsdom
/**
 * HOME IS HOME FOR EVERYONE, AND THE WEEK IS ONE QUIET WORD AWAY
 * (2026-12-28; docs/six-laws.md, Law 2 "home is home for everyone" and Law 5
 * "one bar"). Home at rest for someone outside a cohort draws NOTHING about
 * cohorts: the corner across from the cog stays empty and the note screen
 * has no cohort choice. That is also everyone while `WAKA_COHORTS` is off,
 * because the cohort door then answers "none". For a member the corner
 * holds one word, a link to the week, and never a count; the note screen
 * says Private, until it is changed (`PublicChoice`).
 *
 * The corner is drawn here exactly as home draws it: the real `Menu`, fed
 * by the real `useCohortSeat` (the seat) through the same expression.
 * Home's own file is then read to see that every cohort thing in it stands
 * behind that one seat, since home itself is too large to stand up here.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `listMyCohorts` and
 * `listCohortMoments` in `lib/api/cohorts` (the cohort door; an empty list
 * is what the server says with the flag off). The menu, the seat, the
 * membership cache and profile storage are the real modules. Words mix
 * Korean and English.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const net = vi.hoisted(() => ({ cohorts: [] as Array<{ id: string; name: string; timezone: string }>, asked: 0 }));
vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => { net.asked += 1; return net.cohorts; },
  listCohortMoments: async () => [],
}));

import { Menu } from '../src/components/Menu';
import { forgetCohortMembership } from '../src/lib/cohort-membership';
import { t, type SupportedLocale } from '../src/lib/i18n';
import { useCohortSeat } from '../src/lib/use-cohort-seat';

const scope = { accountId: 'account-a', profileId: 'profile-a' };
/** Home's corner, as home writes it. */
function Corner({ locale }: { locale: SupportedLocale }) {
  const cohort = useCohortSeat(scope);
  return <Menu locale={locale} items={[]} current={null as never}
    left={cohort.seat ? <Link to="/week" className="waka-corner waka-corner-word" data-door="week">{t(locale, 'weekPlaceCohort')}</Link> : undefined} />;
}

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear(); forgetCohortMembership(); net.cohorts = []; net.asked = 0;
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); });
const open = async (locale: SupportedLocale) => {
  await act(async () => root.render(<MemoryRouter><Corner locale={locale} /></MemoryRouter>));
  for (let i = 0; i < 12; i += 1) await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
};

it('outside a cohort (and with the flag off) home\'s corner draws nothing about cohorts, in either language', async () => {
  for (const locale of ['ko-KR', 'en-US'] as const) {
    await open(locale);
    expect(net.asked).toBeGreaterThan(0);
    expect(host.querySelector('[data-door="week"], a[href="/week"]')).toBeNull();
    /* the corner is the empty one home always had: nothing to read in it */
    const corner = host.querySelector('.waka-corners')!.firstElementChild!;
    expect(corner.getAttribute('aria-hidden')).toBe('true');
    expect(corner.textContent).toBe('');
    expect(host.textContent).not.toMatch(/기수|cohort/i);
    await act(async () => root.unmount()); root = createRoot(host); forgetCohortMembership();
  }
});

it('for a member the corner is one word, a link to the week, never a count', async () => {
  net.cohorts = [{ id: 'cohort-1', name: 'SNUTI 2027 기수', timezone: 'Asia/Seoul' }];
  for (const [locale, word] of [['ko-KR', '강연'], ['en-US', 'Talks']] as const) {
    await open(locale);
    const doors = host.querySelectorAll<HTMLAnchorElement>('[data-door="week"]');
    expect(doors.length).toBe(1);
    expect(doors[0]!.textContent).toBe(word);
    expect(doors[0]!.getAttribute('href')).toBe('/week');
    expect(doors[0]!.textContent).not.toMatch(/\d/);
    expect(host.querySelector('.waka-corners')!.firstElementChild).toBe(doors[0]);
    await act(async () => root.unmount()); root = createRoot(host);
  }
});

it('a seat this phone has seen draws the word at once; leaving the profile draws nothing of it', async () => {
  net.cohorts = [{ id: 'cohort-1', name: 'SNUTI 2027', timezone: 'Asia/Seoul' }];
  await open('ko-KR');
  await act(async () => root.unmount()); root = createRoot(host);
  /* first paint, before any answer */
  await act(async () => root.render(<MemoryRouter><Corner locale="ko-KR" /></MemoryRouter>));
  expect(host.querySelector('[data-door="week"]')?.textContent).toBe('강연');
});

it('in home\'s own file every cohort thing stands behind the seat, and only on the person\'s own ground', () => {
  const home = readFileSync(resolve(__dirname, '../src/pages/Home.tsx'), 'utf8');
  /* the door: the one link to the week, one word, behind the seat; out of reach while settings stands over it (2026-12-29) */
  expect(home.match(/to="\/week"/g)?.length).toBe(1);
  expect(home).toContain(`left={cohort.seat && atWall.kind === 'self' ? <Link to="/week" className="waka-corner waka-corner-word" data-door="week" {...(settingsUp ? { inert: '' } : {})}>{say('weekPlaceCohort')}</Link> : undefined}`);
  /* the note screen's choice: behind the seat, and off for every save until chosen */
  expect(home).toContain(`cohort={cohort.seat && atWall.kind === 'self' ? { on: noteInCohort, onChange: setNoteInCohort, scope: storageScope } : undefined}`);
  expect(home).toMatch(/const \[noteInCohort, setNoteInCohort\] = useState\(false\);/);
  /* a save is placed only by the choice its own press wrote, for this profile, with a seat */
  expect(home).toContain('(noteInCohort && cohort.seat ? {');
  expect(home).toContain('if (storageScope) chooseCohortForSave(storageScope, submittedReference, inCohort);');
  expect(home).toContain('if (storageScope && intent.profileId === storageScope.profileId) void placeChosenSave(storageScope, intent.draft, made.id)');
  expect(home.match(/placeChosenSave\(/g)?.length).toBe(1);
  expect(home).not.toContain('placeSaveInCohort');
  /* and for someone with a seat, only them, the talks' page is fetched before a hall's network can go */
  expect(home).toMatch(/if \(seated\) void import\(.\.\/Week.\)\.catch\(\(\) => undefined\); \}, \[seated\]\);/);
  expect(home).toContain('const seated = Boolean(cohort.seat);');
  /* no redirect to the week is left anywhere a signed-in person passes */
  const gate = readFileSync(resolve(__dirname, '../src/components/RequireAuth.tsx'), 'utf8');
  expect(gate).not.toMatch(/Navigate to="\/week"/);
  /* the note screen draws the choice only when it is handed one */
  const note = readFileSync(resolve(__dirname, '../src/components/InspirationComposer.tsx'), 'utf8');
  expect(note.match(/<PublicChoice /g)?.length).toBe(1);
  expect(note).toMatch(/\{props\.cohort \? <div className="waka-compose-top">/);
  for (const [locale, word] of [['ko-KR', '비공개'], ['en-US', 'Private']] as const) expect(t(locale, 'publicOff')).toBe(word);
});
