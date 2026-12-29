// @vitest-environment jsdom
/**
 * HOME IS HOME FOR EVERYONE, AND TOGETHER IS ONE QUIET WORD AWAY
 * (updated for goal `broadcast-lists`, Phase 4; preserves docs/six-laws.md
 * Law 2 "home is home for everyone" and Law 5 "one bar").
 *
 * Home at rest for someone with 0 cohorts AND 0 published global lists draws
 * NOTHING in the top-left corner across from the cog, and the note screen
 * has no cohort choice. When the person has 1+ cohorts OR 1+ published global
 * lists, the corner holds one word — `Together` / `함께` — linking to
 * `/together`, with a warm dot (and accessible label, never a number) when an
 * unread list exists.
 *
 * The corner is drawn here exactly as Home draws it: the real `Menu`, fed
 * by the real `useCohortSeat` and `useTogetherDoor` hooks through the same
 * expression. Home's own file is then inspected to verify every cohort and
 * Together surface stays behind those guards and private-by-default rules.
 *
 * WHAT THIS MOCKS, AND WHY (gate G6). HTTP only: `listMyCohorts` and
 * `listCohortMoments` in `lib/api/cohorts`, plus `fetchReadableLists` and
 * `dismissListCue` in `lib/api/lists`. The menu, seats, Together door hook,
 * caches, and profile storage are the real modules. Words mix Korean and
 * English.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { Link, MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import type { ApiReaderBroadcastListSummary } from '../src/lib/api/lists';

const net = vi.hoisted(() => ({
  cohorts: [] as Array<{ id: string; name: string; timezone: string }>,
  lists: [] as ApiReaderBroadcastListSummary[],
  askedCohorts: 0,
  askedLists: 0,
}));

vi.mock('../src/lib/api/cohorts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/cohorts')>(),
  listMyCohorts: async () => { net.askedCohorts += 1; return net.cohorts; },
  listCohortMoments: async () => [],
}));

vi.mock('../src/lib/api/lists', async (importOriginal) => ({
  ...await importOriginal<typeof import('../src/lib/api/lists')>(),
  fetchReadableLists: async () => { net.askedLists += 1; return net.lists; },
  dismissListCue: async () => undefined,
}));

import { Menu } from '../src/components/Menu';
import { forgetCohortMembership } from '../src/lib/cohort-membership';
import { t, type SupportedLocale } from '../src/lib/i18n';
import { useCohortSeat } from '../src/lib/use-cohort-seat';
import { forgetTogetherLists, useTogetherDoor } from '../src/lib/use-together-door';

const scope = { accountId: 'account-a', profileId: 'profile-a' };

/** Home's corner, as Home writes it. */
function Corner({ locale }: { locale: SupportedLocale }) {
  const cohort = useCohortSeat(scope);
  const together = useTogetherDoor(scope, cohort.seats.length, cohort.asked);
  return (
    <Menu
      locale={locale}
      items={[]}
      current={null as never}
      left={
        together.showDoor ? (
          <Link
            to="/together"
            className="waka-corner waka-corner-word"
            data-door="together"
            {...(together.hasUnread ? { 'data-unread': '' } : {})}
          >
            <span>{t(locale, 'togetherDoor')}</span>
            {together.hasUnread ? (
              <span className="waka-door-dot" role="img" aria-label={t(locale, 'togetherNewListLabel')} />
            ) : null}
          </Link>
        ) : undefined
      }
    />
  );
}

const sampleGlobalList: ApiReaderBroadcastListSummary = {
  id: '22222222-2222-4222-8222-222222222222',
  audience: 'everyone',
  groupId: null,
  groupName: null,
  groupMomentId: null,
  momentTitle: null,
  title: 'Notes from WAKA',
  intro: null,
  revision: 1,
  publishedAt: '2026-12-29T01:00:00.000Z',
  preview: 'Keep small things.',
  itemCount: 2,
  isNew: true,
  cueEligible: true,
  openedAt: null,
};

let host: HTMLDivElement, root: Root;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  localStorage.clear();
  forgetCohortMembership();
  forgetTogetherLists();
  net.cohorts = [];
  net.lists = [];
  net.askedCohorts = 0;
  net.askedLists = 0;
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

const open = async (locale: SupportedLocale) => {
  await act(async () => root.render(<MemoryRouter><Corner locale={locale} /></MemoryRouter>));
  for (let i = 0; i < 12; i += 1) {
    await act(async () => { await new Promise((done) => setTimeout(done, 0)); });
  }
};

it('with 0 cohorts and 0 published global lists, Home draws nothing in the top-left corner', async () => {
  for (const locale of ['ko-KR', 'en-US'] as const) {
    await open(locale);
    expect(net.askedCohorts).toBeGreaterThan(0);
    expect(net.askedLists).toBeGreaterThan(0);
    expect(host.querySelector('[data-door="together"], a[href="/together"]')).toBeNull();
    const corner = host.querySelector('.waka-corners')!.firstElementChild!;
    expect(corner.getAttribute('aria-hidden')).toBe('true');
    expect(corner.textContent).toBe('');
    expect(host.textContent).not.toMatch(/기수|cohort/i);
    await act(async () => root.unmount());
    root = createRoot(host);
    forgetCohortMembership();
    forgetTogetherLists();
  }
});

it('for a cohort member the corner is Together / 함께 linking to /together, never a count', async () => {
  net.cohorts = [{ id: 'cohort-1', name: 'SNUTI 2027 기수', timezone: 'Asia/Seoul' }];
  for (const [locale, word] of [['ko-KR', '함께'], ['en-US', 'Together']] as const) {
    await open(locale);
    const doors = host.querySelectorAll<HTMLAnchorElement>('[data-door="together"]');
    expect(doors.length).toBe(1);
    expect(doors[0]!.textContent).toBe(word);
    expect(doors[0]!.getAttribute('href')).toBe('/together');
    expect(doors[0]!.textContent).not.toMatch(/\d/);
    expect(host.querySelector('.waka-corners')!.firstElementChild).toBe(doors[0]);
    expect(host.querySelector('.waka-door-dot')).toBeNull();
    await act(async () => root.unmount());
    root = createRoot(host);
  }
});

it('for a solo user with an unread global list, Together appears with a warm dot and accessible label, never a number', async () => {
  net.lists = [sampleGlobalList];
  await open('en-US');
  const door = host.querySelector<HTMLAnchorElement>('[data-door="together"]')!;
  expect(door).not.toBeNull();
  expect(door.textContent).toBe('Together');
  expect(door.textContent).not.toMatch(/\d/);
  const dot = door.querySelector('.waka-door-dot')!;
  expect(dot).not.toBeNull();
  expect(dot.getAttribute('aria-label')).toBe('New shared list');
});

it('a Together door this phone has seen draws immediately on first paint before the network answers', async () => {
  net.lists = [sampleGlobalList];
  await open('ko-KR');
  await act(async () => root.unmount());
  root = createRoot(host);
  forgetTogetherLists();
  /* first paint, before any answer */
  await act(async () => root.render(<MemoryRouter><Corner locale="ko-KR" /></MemoryRouter>));
  expect(host.querySelector('[data-door="together"]')?.textContent).toBe('함께');
});

it('in Home’s own file every cohort & Together surface stays behind its guard and private-by-default rules', () => {
  const home = readFileSync(resolve(__dirname, '../src/pages/Home.tsx'), 'utf8');
  /* the door: one link to /together behind together.showDoor && self wall; out of reach while settings stands over it */
  expect(home.match(/to="\/together"/g)?.length).toBe(1);
  expect(home).toContain(`left={together.showDoor && atWall.kind === 'self' ? <Link to="/together" className="waka-corner waka-corner-word" data-door="together"`);
  /* the note screen's choice: behind the seat, and off for every save until chosen */
  expect(home).toContain(`cohort={activeCohortSeat && atWall.kind === 'self' ? { on: noteInCohort, onChange: setNoteInCohort, scope: storageScope`);
  expect(home).toMatch(/const \[noteInCohort, setNoteInCohort\] = useState\(false\);/);
  /* a save is placed only by the choice its own press wrote, for this profile, with a seat */
  expect(home).toContain('(noteInCohort && activeCohortSeat ? {');
  expect(home).toContain('if (storageScope) chooseCohortForSave(storageScope, submittedReference, inCohort);');
  expect(home).toContain('if (storageScope && intent.profileId === storageScope.profileId) void placeChosenSave(storageScope, intent.draft, made.id)');
  expect(home.match(/placeChosenSave\(/g)?.length).toBe(1);
  expect(home).not.toContain('placeSaveInCohort');
  /* Week, Together, and ListDetail are prefetched when reachable */
  expect(home).toMatch(/if \(seated\) void import\(.\.\/Week.\)\.catch\(\(\) => undefined\); \}, \[seated\]\);/);
  expect(home).toMatch(/void import\(.\.\/Together.\)\.catch\(\(\) => undefined\);/);
  expect(home).toMatch(/void import\(.\.\/ListDetail.\)\.catch\(\(\) => undefined\);/);
  /* no redirect to the week is left anywhere a signed-in person passes */
  const gate = readFileSync(resolve(__dirname, '../src/components/RequireAuth.tsx'), 'utf8');
  expect(gate).not.toMatch(/Navigate to="\/week"/);
  /* the note screen draws the choice only when it is handed one */
  const note = readFileSync(resolve(__dirname, '../src/components/InspirationComposer.tsx'), 'utf8');
  expect(note.match(/<PublicChoice /g)?.length).toBe(1);
  expect(note).toMatch(/\{props\.cohort \? <div className="waka-compose-top">/);
  for (const [locale, word] of [['ko-KR', '비공개'], ['en-US', 'Private']] as const) expect(t(locale, 'publicOff')).toBe(word);
});
